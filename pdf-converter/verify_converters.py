import os
import sys
import time
import zipfile
from PIL import Image

print("=" * 60)
print("OMNICONVERT - BACKEND CONVERSION DIAGNOSTIC SCRIPT")
print("=" * 60)

# Step 1: Check Library Imports
print("\n[1/5] Checking python dependencies...")
libraries = {
    "flask": "Flask",
    "fitz": "pymupdf",
    "pdf2docx": "pdf2docx",
    "docx2pdf": "docx2pdf",
    "PIL": "Pillow"
}

missing = False
for lib_import, lib_name in libraries.items():
    try:
        __import__(lib_import)
        print(f"  ✓ {lib_name} is installed.")
    except ImportError:
        print(f"  ✗ {lib_name} is NOT installed.")
        missing = True

if missing:
    print("\n[!] Warning: Some dependencies are missing. Please run: pip install -r requirements.txt")
else:
    print("  ✓ All python dependencies are installed.")

import fitz  # PyMuPDF
from pdf2docx import Converter

# Create test folder
TEST_DIR = "diagnostic_tests"
os.makedirs(TEST_DIR, exist_ok=True)
print(f"\nCreated test directory: {TEST_DIR}/")

# Step 2: Create a dummy PDF
print("\n[2/5] Creating a sample PDF using PyMuPDF...")
pdf_path = os.path.join(TEST_DIR, "sample.pdf")
try:
    doc = fitz.open()
    # Page 1
    page1 = doc.new_page(width=595, height=842) # A4 size
    page1.draw_rect(fitz.Rect(50, 50, 545, 792), color=(0.5, 0.3, 0.9), width=3)
    page1.insert_text((100, 150), "OmniConvert Diagnostic PDF", fontsize=24, color=(0.5, 0.3, 0.9))
    page1.insert_text((100, 200), "This PDF was programmatically generated to test your local converters.", fontsize=12, color=(0.2, 0.2, 0.2))
    page1.draw_circle((300, 450), 100, color=(0.9, 0.2, 0.6), fill=(0.9, 0.2, 0.6, 0.3))
    page1.insert_text((100, 750), "Page 1 of 2", fontsize=10, color=(0.5, 0.5, 0.5))

    # Page 2
    page2 = doc.new_page(width=595, height=842)
    page2.draw_rect(fitz.Rect(50, 50, 545, 792), color=(0.9, 0.2, 0.6), width=3)
    page2.insert_text((100, 150), "Page 2 - Layout & Formatting", fontsize=20, color=(0.9, 0.2, 0.6))
    page2.insert_text((100, 200), "This is the second page of the generated PDF.", fontsize=12, color=(0.2, 0.2, 0.2))
    
    # Draw simple table grid
    for i in range(4):
        y = 300 + i * 40
        page2.draw_line((100, y), (500, y), color=(0.7, 0.7, 0.7))
    for x in [100, 200, 350, 500]:
        page2.draw_line((x, 300), (x, 420), color=(0.7, 0.7, 0.7))
        
    page2.insert_text((110, 325), "ID", fontsize=11, color=(0.1, 0.1, 0.1))
    page2.insert_text((210, 325), "Tool Name", fontsize=11, color=(0.1, 0.1, 0.1))
    page2.insert_text((360, 325), "Status", fontsize=11, color=(0.1, 0.1, 0.1))
    
    page2.insert_text((110, 365), "01", fontsize=10, color=(0.3, 0.3, 0.3))
    page2.insert_text((210, 365), "PyMuPDF Renderer", fontsize=10, color=(0.3, 0.3, 0.3))
    page2.insert_text((360, 365), "Active", fontsize=10, color=(0, 0.6, 0.3))
    
    page2.insert_text((110, 405), "02", fontsize=10, color=(0.3, 0.3, 0.3))
    page2.insert_text((210, 405), "pdf2docx Converter", fontsize=10, color=(0.3, 0.3, 0.3))
    page2.insert_text((360, 405), "Active", fontsize=10, color=(0, 0.6, 0.3))

    page2.insert_text((100, 750), "Page 2 of 2", fontsize=10, color=(0.5, 0.5, 0.5))
    
    doc.save(pdf_path)
    doc.close()
    print(f"  ✓ Sample PDF created at '{pdf_path}'.")
except Exception as e:
    print(f"  ✗ Failed to create sample PDF: {e}")

# Step 3: Test PDF to JPG
print("\n[3/5] Testing PDF to JPG conversion...")
jpg_paths = []
try:
    doc = fitz.open(pdf_path)
    for page_num in range(len(doc)):
        page = doc.load_page(page_num)
        pix = page.get_pixmap(dpi=150)
        img_path = os.path.join(TEST_DIR, f"page_{page_num + 1}.jpg")
        pix.save(img_path)
        jpg_paths.append(img_path)
        print(f"  ✓ Rendered page {page_num + 1} to '{img_path}'.")
    doc.close()
    
    zip_path = os.path.join(TEST_DIR, "pages_archive.zip")
    with zipfile.ZipFile(zip_path, 'w') as zipf:
        for img in jpg_paths:
            zipf.write(img, os.path.basename(img))
    print(f"  ✓ Packaged JPEGs into zip: '{zip_path}'.")
except Exception as e:
    print(f"  ✗ PDF to JPG failed: {e}")

# Step 4: Test JPG to PDF
print("\n[4/5] Testing JPG to PDF conversion...")
try:
    if jpg_paths:
        images = []
        for p in jpg_paths:
            img = Image.open(p)
            if img.mode != 'RGB':
                img = img.convert('RGB')
            images.append(img)
            
        merged_pdf = os.path.join(TEST_DIR, "merged_images.pdf")
        images[0].save(merged_pdf, save_all=True, append_images=images[1:])
        for img in images:
            img.close()
        print(f"  ✓ Merged JPEGs back into a single PDF: '{merged_pdf}'.")
    else:
        print("  ✗ Skipped (no JPEGs generated).")
except Exception as e:
    print(f"  ✗ JPG to PDF failed: {e}")

# Step 5: Test PDF to Word
print("\n[5/5] Testing PDF to Word (docx) conversion...")
docx_path = os.path.join(TEST_DIR, "sample_converted.docx")
try:
    cv = Converter(pdf_path)
    cv.convert(docx_path, start=0, end=None)
    cv.close()
    print(f"  ✓ PDF successfully converted to Word at '{docx_path}'.")
except Exception as e:
    print(f"  ✗ PDF to Word failed: {e}")

# Step 6: Test Word to PDF (Conditional)
print("\n[Bonus] Testing Word (docx) to PDF conversion...")
try:
    from docx2pdf import convert as docx_to_pdf_convert
    output_pdf = os.path.join(TEST_DIR, "word_to_pdf.pdf")
    
    print("  Attempting Word to PDF conversion (requires Microsoft Word to be installed)...")
    start_time = time.time()
    docx_to_pdf_convert(docx_path, output_pdf)
    duration = time.time() - start_time
    
    if os.path.exists(output_pdf):
        print(f"  ✓ Word to PDF conversion completed in {duration:.1f}s at '{output_pdf}'.")
    else:
        print("  ✗ Conversion finished but output PDF file was not found.")
except Exception as e:
    print(f"  ✗ Word to PDF conversion skipped/failed.")
    print(f"    Reason: {e}")
    print("    Note: This is expected if MS Word is not installed on this system.")

print("\n" + "=" * 60)
print("DIAGNOSTIC COMPLETE")
print("Check the 'diagnostic_tests' folder for outputs.")
print("=" * 60)
