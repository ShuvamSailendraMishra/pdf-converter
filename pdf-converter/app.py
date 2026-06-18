import os
import time
import shutil
import zipfile
import sqlite3
from flask import Flask, request, render_template, send_file, jsonify, session
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash, check_password_hash
from PIL import Image
import fitz  # PyMuPDF
from pdf2docx import Converter

# Handle optional docx2pdf import and check for word availability
try:
    from docx2pdf import convert as docx_to_pdf_convert
    HAS_DOCX2PDF = True
except ImportError:
    HAS_DOCX2PDF = False

app = Flask(__name__)

# Folder Configuration
BASE_DIR = os.path.abspath(os.path.dirname(__file__))
UPLOAD_FOLDER = os.path.join(BASE_DIR, 'uploads')
OUTPUT_FOLDER = os.path.join(BASE_DIR, 'outputs')
DATABASE = os.path.join(BASE_DIR, 'database.db')

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['OUTPUT_FOLDER'] = OUTPUT_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50 MB limit
app.secret_key = os.environ.get('SECRET_KEY', 'shuvam_converter_ultra_secret_key_1337')

# Ensure folders exist
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(OUTPUT_FOLDER, exist_ok=True)

# Database Setup
def init_db():
    with sqlite3.connect(DATABASE) as conn:
        cursor = conn.cursor()
        # Create users table
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        # Create history table
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                conversion_type TEXT NOT NULL,
                filename TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id)
            )
        ''')
        conn.commit()

init_db()

def log_conversion(conversion_type, filename, status):
    """Log conversion to the SQLite database if the user is logged in."""
    user_id = session.get('user_id')
    if user_id:
        try:
            with sqlite3.connect(DATABASE) as conn:
                cursor = conn.cursor()
                cursor.execute('''
                    INSERT INTO history (user_id, conversion_type, filename, status)
                    VALUES (?, ?, ?, ?)
                ''', (user_id, conversion_type, filename, status))
                conn.commit()
        except Exception as e:
            print(f"Error logging conversion to history: {e}")

def clean_temp_files():
    """Delete files older than 10 minutes in uploads and outputs folders to save space."""
    now = time.time()
    for folder in [UPLOAD_FOLDER, OUTPUT_FOLDER]:
        if os.path.exists(folder):
            for filename in os.listdir(folder):
                file_path = os.path.join(folder, filename)
                try:
                    if os.stat(file_path).st_mtime < now - 600:
                        if os.path.isfile(file_path):
                            os.remove(file_path)
                        elif os.path.isdir(file_path):
                            shutil.rmtree(file_path)
                except Exception as e:
                    print(f"Error cleaning file {file_path}: {e}")

def allowed_file(filename, allowed_extensions):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in allowed_extensions

@app.route('/')
def index():
    return render_template('index.html')

# --- AUTHENTICATION ROUTES ---
@app.route('/auth/signup', methods=['POST'])
def auth_signup():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')
    
    if not username or not password:
        return jsonify({"error": "Username and password are required"}), 400
        
    if len(username) < 3 or len(password) < 6:
        return jsonify({"error": "Username must be at least 3 characters and password at least 6 characters"}), 400
        
    try:
        password_hash = generate_password_hash(password)
        with sqlite3.connect(DATABASE) as conn:
            cursor = conn.cursor()
            cursor.execute('INSERT INTO users (username, password_hash) VALUES (?, ?)', (username, password_hash))
            conn.commit()
            user_id = cursor.lastrowid
            
        session['user_id'] = user_id
        session['username'] = username
        return jsonify({"success": True, "username": username})
    except sqlite3.IntegrityError:
        return jsonify({"error": "Username already exists. Please choose another one."}), 400
    except Exception as e:
        return jsonify({"error": f"Signup failed: {str(e)}"}), 500

@app.route('/auth/login', methods=['POST'])
def auth_login():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')
    
    if not username or not password:
        return jsonify({"error": "Username and password are required"}), 400
        
    try:
        with sqlite3.connect(DATABASE) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute('SELECT * FROM users WHERE username = ?', (username,))
            user = cursor.fetchone()
            
        if user and check_password_hash(user['password_hash'], password):
            session['user_id'] = user['id']
            session['username'] = user['username']
            return jsonify({"success": True, "username": user['username']})
        
        return jsonify({"error": "Invalid username or password"}), 400
    except Exception as e:
        return jsonify({"error": f"Login failed: {str(e)}"}), 500

@app.route('/auth/logout', methods=['POST', 'GET'])
def auth_logout():
    session.clear()
    return jsonify({"success": True})

@app.route('/auth/check', methods=['GET'])
def auth_check():
    if session.get('user_id'):
        return jsonify({
            "logged_in": True,
            "username": session.get('username')
        })
    return jsonify({"logged_in": False})

@app.route('/history', methods=['GET'])
def get_history():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Authentication required to view history"}), 401
        
    try:
        with sqlite3.connect(DATABASE) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute('''
                SELECT id, conversion_type, filename, status, created_at 
                FROM history 
                WHERE user_id = ? 
                ORDER BY created_at DESC 
                LIMIT 50
            ''', (user_id,))
            rows = cursor.fetchall()
            
        history_list = []
        for row in rows:
            history_list.append({
                "id": row['id'],
                "conversion_type": row['conversion_type'],
                "filename": row['filename'],
                "status": row['status'],
                "created_at": row['created_at']
            })
        return jsonify({"history": history_list})
    except Exception as e:
        return jsonify({"error": f"Failed to fetch history: {str(e)}"}), 500

# --- CONVERSION ROUTES ---
@app.route('/convert/pdf-to-jpg', methods=['POST'])
def pdf_to_jpg():
    clean_temp_files()
    if 'file' not in request.files:
        log_conversion("PDF to JPG", "Unknown", "Failed")
        return jsonify({"error": "No file part in the request"}), 400
    
    file = request.files['file']
    if file.filename == '':
        log_conversion("PDF to JPG", "Unknown", "Failed")
        return jsonify({"error": "No file selected for upload"}), 400
    
    if not allowed_file(file.filename, {'pdf'}):
        log_conversion("PDF to JPG", file.filename, "Failed")
        return jsonify({"error": "Invalid file format. Please upload a PDF."}), 400
    
    filename = secure_filename(file.filename)
    timestamp = int(time.time())
    pdf_path = os.path.join(UPLOAD_FOLDER, f"{timestamp}_{filename}")
    file.save(pdf_path)
    
    try:
        doc = fitz.open(pdf_path)
        if len(doc) == 0:
            log_conversion("PDF to JPG", filename, "Failed")
            return jsonify({"error": "The uploaded PDF has no pages."}), 400
            
        zip_name = f"converted_pages_{timestamp}.zip"
        zip_path = os.path.join(OUTPUT_FOLDER, zip_name)
        
        with zipfile.ZipFile(zip_path, 'w') as zipf:
            for page_num in range(len(doc)):
                page = doc.load_page(page_num)
                pix = page.get_pixmap(dpi=150)
                img_name = f"page_{page_num + 1}.jpg"
                img_path = os.path.join(OUTPUT_FOLDER, img_name)
                pix.save(img_path)
                zipf.write(img_path, img_name)
                os.remove(img_path)  # Clean up the single image
                
        doc.close()
        # Delete upload file
        if os.path.exists(pdf_path):
            os.remove(pdf_path)
            
        log_conversion("PDF to JPG", filename, "Success")
        return send_file(zip_path, as_attachment=True, download_name=f"{filename.rsplit('.', 1)[0]}_images.zip")
        
    except Exception as e:
        if os.path.exists(pdf_path):
            os.remove(pdf_path)
        log_conversion("PDF to JPG", filename, f"Failed: {str(e)}")
        return jsonify({"error": f"Failed to convert PDF to JPG: {str(e)}"}), 500

@app.route('/convert/jpg-to-pdf', methods=['POST'])
def jpg_to_pdf():
    clean_temp_files()
    if 'files' not in request.files:
        log_conversion("JPG to PDF", "Unknown", "Failed")
        return jsonify({"error": "No files uploaded"}), 400
        
    files = request.files.getlist('files')
    if not files or files[0].filename == '':
        log_conversion("JPG to PDF", "Unknown", "Failed")
        return jsonify({"error": "No files selected"}), 400
        
    img_paths = []
    timestamp = int(time.time())
    
    try:
        for index, file in enumerate(files):
            if file and allowed_file(file.filename, {'jpg', 'jpeg', 'png'}):
                filename = secure_filename(file.filename)
                # Keep original order based on upload list
                path = os.path.join(UPLOAD_FOLDER, f"{timestamp}_{index}_{filename}")
                file.save(path)
                img_paths.append(path)
                
        if not img_paths:
            log_conversion("JPG to PDF", "Unknown", "Failed")
            return jsonify({"error": "No valid JPEG/JPG/PNG images were uploaded."}), 400
            
        # Merge images into a PDF
        images = []
        for path in img_paths:
            img = Image.open(path)
            if img.mode != 'RGB':
                img = img.convert('RGB')
            images.append(img)
            
        pdf_name = f"merged_images_{timestamp}.pdf"
        pdf_path = os.path.join(OUTPUT_FOLDER, pdf_name)
        
        # Save merged PDF
        images[0].save(pdf_path, save_all=True, append_images=images[1:])
        
        # Close handles and clean up uploads
        for img in images:
            img.close()
        for path in img_paths:
            if os.path.exists(path):
                os.remove(path)
                
        log_conversion("JPG to PDF", f"{len(img_paths)} images merged", "Success")
        return send_file(pdf_path, as_attachment=True, download_name="converted_images.pdf")
        
    except Exception as e:
        # Clean up images in case of failure
        for path in img_paths:
            if os.path.exists(path):
                os.remove(path)
        log_conversion("JPG to PDF", "Unknown", f"Failed: {str(e)}")
        return jsonify({"error": f"Failed to merge images to PDF: {str(e)}"}), 500

@app.route('/convert/pdf-to-word', methods=['POST'])
def pdf_to_word():
    clean_temp_files()
    if 'file' not in request.files:
        log_conversion("PDF to Word", "Unknown", "Failed")
        return jsonify({"error": "No file part in the request"}), 400
        
    file = request.files['file']
    if file.filename == '':
        log_conversion("PDF to Word", "Unknown", "Failed")
        return jsonify({"error": "No file selected for upload"}), 400
        
    if not allowed_file(file.filename, {'pdf'}):
        log_conversion("PDF to Word", file.filename, "Failed")
        return jsonify({"error": "Invalid file format. Please upload a PDF."}), 400
        
    filename = secure_filename(file.filename)
    timestamp = int(time.time())
    pdf_path = os.path.join(UPLOAD_FOLDER, f"{timestamp}_{filename}")
    file.save(pdf_path)
    
    output_docx_name = f"converted_{timestamp}.docx"
    output_docx_path = os.path.join(OUTPUT_FOLDER, output_docx_name)
    
    try:
        cv = Converter(pdf_path)
        cv.convert(output_docx_path, start=0, end=None)
        cv.close()
        
        if os.path.exists(pdf_path):
            os.remove(pdf_path)
            
        log_conversion("PDF to Word", filename, "Success")
        return send_file(output_docx_path, as_attachment=True, download_name=f"{filename.rsplit('.', 1)[0]}.docx")
        
    except Exception as e:
        if os.path.exists(pdf_path):
            os.remove(pdf_path)
        if os.path.exists(output_docx_path):
            os.remove(output_docx_path)
        log_conversion("PDF to Word", filename, f"Failed: {str(e)}")
        return jsonify({"error": f"Failed to convert PDF to Word: {str(e)}"}), 500

@app.route('/convert/word-to-pdf', methods=['POST'])
def word_to_pdf():
    clean_temp_files()
    if not HAS_DOCX2PDF:
        log_conversion("Word to PDF", "Unknown", "Failed: library unavailable")
        return jsonify({"error": "docx2pdf library is not installed or available on this backend."}), 500
        
    if 'file' not in request.files:
        log_conversion("Word to PDF", "Unknown", "Failed")
        return jsonify({"error": "No file part in the request"}), 400
        
    file = request.files['file']
    if file.filename == '':
        log_conversion("Word to PDF", "Unknown", "Failed")
        return jsonify({"error": "No file selected for upload"}), 400
        
    if not allowed_file(file.filename, {'docx', 'doc'}):
        log_conversion("Word to PDF", file.filename, "Failed")
        return jsonify({"error": "Invalid file format. Please upload a DOCX or DOC file."}), 400
        
    filename = secure_filename(file.filename)
    timestamp = int(time.time())
    word_path = os.path.join(UPLOAD_FOLDER, f"{timestamp}_{filename}")
    file.save(word_path)
    
    output_pdf_name = f"converted_{timestamp}.pdf"
    output_pdf_path = os.path.join(OUTPUT_FOLDER, output_pdf_name)
    
    try:
        # docx2pdf needs both input and output paths to convert
        docx_to_pdf_convert(word_path, output_pdf_path)
        
        if os.path.exists(word_path):
            os.remove(word_path)
            
        log_conversion("Word to PDF", filename, "Success")
        return send_file(output_pdf_path, as_attachment=True, download_name=f"{filename.rsplit('.', 1)[0]}.pdf")
        
    except Exception as e:
        if os.path.exists(word_path):
            os.remove(word_path)
        if os.path.exists(output_pdf_path):
            os.remove(output_pdf_path)
        
        error_msg = str(e)
        log_conversion("Word to PDF", filename, f"Failed: {error_msg}")
        
        # Check if the error is due to missing Microsoft Word
        if "word" in error_msg.lower() or "com_error" in error_msg.lower() or "coinitialize" in error_msg.lower():
            return jsonify({
                "error": "Word to PDF conversion failed because Microsoft Word is not installed (or not configured) on this computer. Word is required locally for docx-to-pdf rendering."
            }), 500
            
        return jsonify({"error": f"Failed to convert Word to PDF: {error_msg}"}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
