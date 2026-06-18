document.addEventListener('DOMContentLoaded', () => {
    // --- STATE MANAGEMENT ---
    let currentConverter = 'pdf-to-jpg'; // Default tab
    let selectedFiles = []; // Holds file objects
    let userLoggedIn = false;
    let currentUsername = '';

    // --- DOM ELEMENTS ---
    const tabBtns = document.querySelectorAll('.tab-btn');
    const fileInput = document.getElementById('file-input');
    const dropzone = document.getElementById('dropzone');
    const dropzoneContent = document.querySelector('.dropzone-content');
    const dropzoneTitle = dropzoneContent.querySelector('h3');
    const browseBtn = dropzoneContent.querySelector('.browse-btn');
    const fileLimitsText = dropzoneContent.querySelector('.file-limits');
    
    const filePreviewContainer = document.getElementById('file-preview-container');
    const fileList = document.getElementById('file-list');
    const actionPanel = document.getElementById('action-panel');
    const submitBtn = document.getElementById('submit-btn');
    const btnText = submitBtn.querySelector('.btn-text');
    
    const loadingOverlay = document.getElementById('loading-overlay');
    const progressBarFill = document.querySelector('.progress-bar-fill');
    const statusCard = document.getElementById('status-card');
    const statusTitle = document.getElementById('status-title');
    const statusMessage = document.getElementById('status-message');
    const successIcon = document.querySelector('.success-icon');
    const errorIcon = document.querySelector('.error-icon');
    const resetBtn = document.getElementById('reset-btn');
    const convertForm = document.getElementById('convert-form');

    // User Profile Bar
    const userProfileBar = document.getElementById('user-profile-bar');

    // Auth Modal Elements
    const authModal = document.getElementById('auth-modal');
    const openAuthBtn = document.getElementById('open-auth-btn');
    const closeAuthModal = document.getElementById('close-auth-modal');
    const tabLoginBtn = document.getElementById('tab-login-btn');
    const tabSignupBtn = document.getElementById('tab-signup-btn');
    const loginForm = document.getElementById('login-form');
    const signupForm = document.getElementById('signup-form');
    const loginError = document.getElementById('login-error');
    const signupError = document.getElementById('signup-error');

    // History Elements
    const historySection = document.getElementById('history-section');
    const historyTbody = document.getElementById('history-tbody');
    const historyEmpty = document.getElementById('history-empty');
    const refreshHistoryBtn = document.getElementById('refresh-history-btn');

    // --- CONVERTER CONFIGURATIONS ---
    const config = {
        'pdf-to-jpg': {
            accept: '.pdf',
            multiple: false,
            dropzoneTitle: 'Drag & drop your PDF file here',
            limitsText: 'Only PDF format | Max size: 50MB',
            btnText: 'Convert PDF to JPG',
            allowedExts: ['pdf']
        },
        'jpg-to-pdf': {
            accept: '.jpg,.jpeg,.png',
            multiple: true,
            dropzoneTitle: 'Drag & drop JPG/JPEG/PNG images here',
            limitsText: 'Supports multiple images | Max size: 50MB total',
            btnText: 'Merge Images to PDF',
            allowedExts: ['jpg', 'jpeg', 'png']
        },
        'pdf-to-word': {
            accept: '.pdf',
            multiple: false,
            dropzoneTitle: 'Drag & drop your PDF file here',
            limitsText: 'Only PDF format | Max size: 50MB',
            btnText: 'Convert PDF to Word',
            allowedExts: ['pdf']
        },
        'word-to-pdf': {
            accept: '.docx,.doc',
            multiple: false,
            dropzoneTitle: 'Drag & drop your Word file (.docx / .doc) here',
            limitsText: 'DOCX or DOC formats | Max size: 50MB',
            btnText: 'Convert Word to PDF',
            allowedExts: ['docx', 'doc']
        }
    };

    // --- INITIALIZE ---
    function init() {
        updateConverterConfig();
        setupEventListeners();
        checkUserSession();
    }

    // --- EVENT LISTENERS ---
    function setupEventListeners() {
        // Tab switching
        tabBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const targetConverter = btn.getAttribute('data-converter');
                if (targetConverter !== currentConverter) {
                    tabBtns.forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    
                    currentConverter = targetConverter;
                    resetUI();
                    updateConverterConfig();
                }
            });
        });

        // Trigger file input click
        dropzone.addEventListener('click', (e) => {
            if (e.target.classList.contains('browse-btn') || e.target.parentElement.classList.contains('browse-btn')) {
                return;
            }
            fileInput.click();
        });

        browseBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            fileInput.click();
        });

        // File Selection from input
        fileInput.addEventListener('change', (e) => {
            handleSelectedFiles(Array.from(e.target.files));
        });

        // Drag and Drop
        ['dragenter', 'dragover'].forEach(eventName => {
            dropzone.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropzone.classList.add('dragover');
            }, false);
        });

        ['dragleave', 'drop'].forEach(eventName => {
            dropzone.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropzone.classList.remove('dragover');
            }, false);
        });

        dropzone.addEventListener('drop', (e) => {
            const dt = e.dataTransfer;
            const files = Array.from(dt.files);
            handleSelectedFiles(files);
        });

        // Form Submit
        convertForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (selectedFiles.length === 0) return;
            uploadAndConvert();
        });

        // Reset App State
        resetBtn.addEventListener('click', resetUI);

        // --- AUTH EVENTS ---
        if (openAuthBtn) {
            openAuthBtn.addEventListener('click', openModal);
        }
        
        closeAuthModal.addEventListener('click', closeModal);
        
        // Close modal on click outside card
        authModal.addEventListener('click', (e) => {
            if (e.target === authModal) closeModal();
        });

        // Switch tabs inside Auth Modal
        tabLoginBtn.addEventListener('click', () => {
            tabLoginBtn.classList.add('active');
            tabSignupBtn.classList.remove('active');
            loginForm.classList.remove('hidden');
            signupForm.classList.add('hidden');
            loginError.classList.add('hidden');
        });

        tabSignupBtn.addEventListener('click', () => {
            tabSignupBtn.classList.add('active');
            tabLoginBtn.classList.remove('active');
            signupForm.classList.remove('hidden');
            loginForm.classList.add('hidden');
            signupError.classList.add('hidden');
        });

        // Auth Form Submissions
        loginForm.addEventListener('submit', handleLoginSubmit);
        signupForm.addEventListener('submit', handleSignupSubmit);

        // Refresh History
        refreshHistoryBtn.addEventListener('click', fetchHistory);
    }

    // --- CONFIG UPDATE ---
    function updateConverterConfig() {
        const activeConfig = config[currentConverter];
        fileInput.accept = activeConfig.accept;
        fileInput.multiple = activeConfig.multiple;
        dropzoneTitle.textContent = activeConfig.dropzoneTitle;
        fileLimitsText.textContent = activeConfig.limitsText;
        btnText.textContent = activeConfig.btnText;
    }

    // --- FILE HANDLING & VALIDATION ---
    function handleSelectedFiles(files) {
        const activeConfig = config[currentConverter];
        const sizeLimit = 50 * 1024 * 1024;

        const validFiles = files.filter(file => {
            const ext = file.name.split('.').pop().toLowerCase();
            if (!activeConfig.allowedExts.includes(ext)) {
                alert(`Invalid file extension: .${ext}. Only ${activeConfig.allowedExts.join(', ').toUpperCase()} files are allowed.`);
                return false;
            }
            if (file.size > sizeLimit) {
                alert(`File ${file.name} is too large. Max allowed size is 50MB.`);
                return false;
            }
            return true;
        });

        if (activeConfig.multiple) {
            validFiles.forEach(file => {
                if (!selectedFiles.some(f => f.name === file.name && f.size === file.size)) {
                    selectedFiles.push(file);
                }
            });
        } else {
            if (validFiles.length > 0) {
                selectedFiles = [validFiles[0]];
            }
        }

        renderFileList();
    }

    function removeFile(index) {
        selectedFiles.splice(index, 1);
        renderFileList();
        fileInput.value = '';
    }

    function renderFileList() {
        fileList.innerHTML = '';
        
        if (selectedFiles.length === 0) {
            filePreviewContainer.classList.add('hidden');
            actionPanel.classList.add('hidden');
            dropzone.classList.remove('hidden');
            return;
        }

        if (!config[currentConverter].multiple) {
            dropzone.classList.add('hidden');
        }

        filePreviewContainer.classList.remove('hidden');
        actionPanel.classList.remove('hidden');

        selectedFiles.forEach((file, index) => {
            const fileItem = document.createElement('div');
            fileItem.className = 'file-item';
            
            const fileExt = file.name.split('.').pop().toLowerCase();
            const sizeStr = formatBytes(file.size);
            
            let iconSvg = '';
            if (fileExt === 'pdf') {
                iconSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="9" y1="15" x2="15" y2="15"></line></svg>`;
            } else if (['docx', 'doc'].includes(fileExt)) {
                iconSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`;
            } else {
                iconSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>`;
            }

            fileItem.innerHTML = `
                <div class="file-item-info">
                    <div class="file-icon">${iconSvg}</div>
                    <div class="file-details">
                        <div class="file-name" title="${file.name}">${file.name}</div>
                        <div class="file-size">${sizeStr}</div>
                    </div>
                </div>
                <button type="button" class="remove-file-btn" data-index="${index}">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            `;
            
            fileList.appendChild(fileItem);
        });

        fileList.querySelectorAll('.remove-file-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(btn.getAttribute('data-index'));
                removeFile(idx);
            });
        });
    }

    // --- AJAX UPLOAD & CONVERSION ---
    function uploadAndConvert() {
        loadingOverlay.classList.remove('hidden');
        progressBarFill.style.width = '0%';
        
        let currentProgress = 0;
        const progressInterval = setInterval(() => {
            if (currentProgress < 30) {
                currentProgress += 5;
            } else if (currentProgress < 75) {
                currentProgress += 2;
            } else if (currentProgress < 92) {
                currentProgress += 0.5;
            }
            progressBarFill.style.width = `${currentProgress}%`;
        }, 150);

        const formData = new FormData();
        const endpoint = `/convert/${currentConverter}`;
        
        if (config[currentConverter].multiple) {
            selectedFiles.forEach(file => {
                formData.append('files', file);
            });
        } else {
            formData.append('file', selectedFiles[0]);
        }

        fetch(endpoint, {
            method: 'POST',
            body: formData
        })
        .then(async response => {
            clearInterval(progressInterval);
            progressBarFill.style.width = '100%';

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error(errData.error || `Server returned error status code: ${response.status}`);
            }

            let filename = `converted_${Date.now()}`;
            const disposition = response.headers.get('Content-Disposition');
            if (disposition && disposition.indexOf('attachment') !== -1) {
                const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
                const matches = filenameRegex.exec(disposition);
                if (matches != null && matches[1]) { 
                    filename = matches[1].replace(/['"]/g, '');
                }
            } else {
                const ext = currentConverter === 'pdf-to-jpg' ? 'zip' : 
                            currentConverter === 'pdf-to-word' ? 'docx' : 'pdf';
                filename = `${selectedFiles[0].name.split('.')[0]}_converted.${ext}`;
            }

            return response.blob().then(blob => ({ blob, filename }));
        })
        .then(({ blob, filename }) => {
            const blobUrl = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(blobUrl);

            setTimeout(() => {
                loadingOverlay.classList.add('hidden');
                showStatusCard(true, 'Conversion Successful!', `Your file was converted and download has started as "${filename}".`);
                if (userLoggedIn) {
                    fetchHistory(); // Refresh history immediately
                }
            }, 500);
        })
        .catch(error => {
            clearInterval(progressInterval);
            console.error('Conversion error:', error);
            setTimeout(() => {
                loadingOverlay.classList.add('hidden');
                showStatusCard(false, 'Conversion Failed', error.message || 'An unexpected error occurred during conversion. Please try again.');
                if (userLoggedIn) {
                    fetchHistory(); // Refresh to log failure
                }
            }, 500);
        });
    }

    // --- UI ACTIONS ---
    function showStatusCard(isSuccess, title, message) {
        statusCard.classList.remove('hidden');
        dropzone.classList.add('hidden');
        filePreviewContainer.classList.add('hidden');
        actionPanel.classList.add('hidden');

        statusTitle.textContent = title;
        statusMessage.textContent = message;

        if (isSuccess) {
            successIcon.classList.remove('hidden');
            errorIcon.classList.add('hidden');
        } else {
            successIcon.classList.add('hidden');
            errorIcon.classList.remove('hidden');
        }
    }

    function resetUI() {
        selectedFiles = [];
        fileInput.value = '';
        
        statusCard.classList.add('hidden');
        filePreviewContainer.classList.add('hidden');
        actionPanel.classList.add('hidden');
        loadingOverlay.classList.add('hidden');
        
        dropzone.classList.remove('hidden');
        progressBarFill.style.width = '0%';
        
        updateConverterConfig();
    }

    // --- SESSION & USER ACTIONS ---
    function checkUserSession() {
        fetch('/auth/check')
            .then(res => res.json())
            .then(data => {
                if (data.logged_in) {
                    userLoggedIn = true;
                    currentUsername = data.username;
                    renderUserProfileBar();
                    historySection.classList.remove('hidden');
                    fetchHistory();
                } else {
                    userLoggedIn = false;
                    currentUsername = '';
                    renderUserProfileBar();
                    historySection.classList.add('hidden');
                }
            })
            .catch(err => console.error('Session check failed:', err));
    }

    function renderUserProfileBar() {
        if (userLoggedIn) {
            userProfileBar.innerHTML = `
                <div class="user-menu">
                    <span class="username-display">Welcome, <strong>${escapeHTML(currentUsername)}</strong></span>
                    <button type="button" class="logout-btn" id="logout-btn">Sign Out</button>
                </div>
            `;
            // Add click listener for logout
            document.getElementById('logout-btn').addEventListener('click', handleLogout);
        } else {
            userProfileBar.innerHTML = `
                <button type="button" class="login-btn" id="open-auth-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                    Sign In
                </button>
            `;
            document.getElementById('open-auth-btn').addEventListener('click', openModal);
        }
    }

    // --- AUTH MODAL FUNCTIONS ---
    function openModal() {
        authModal.classList.remove('hidden');
        loginForm.reset();
        signupForm.reset();
        loginError.classList.add('hidden');
        signupError.classList.add('hidden');
        tabLoginBtn.click(); // Default to login tab
    }

    function closeModal() {
        authModal.classList.add('hidden');
    }

    // LOGIN SUBMIT
    function handleLoginSubmit(e) {
        e.preventDefault();
        const username = document.getElementById('login-username').value;
        const password = document.getElementById('login-password').value;
        const submitButton = loginForm.querySelector('.auth-submit-btn');
        const submitText = submitButton.querySelector('.btn-text');
        const submitLoader = submitButton.querySelector('.btn-loader');

        submitText.classList.add('hidden');
        submitLoader.classList.remove('hidden');
        loginError.classList.add('hidden');

        fetch('/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        })
        .then(res => res.json())
        .then(data => {
            submitText.classList.remove('hidden');
            submitLoader.classList.add('hidden');
            
            if (data.error) {
                loginError.textContent = data.error;
                loginError.classList.remove('hidden');
            } else {
                userLoggedIn = true;
                currentUsername = data.username;
                renderUserProfileBar();
                historySection.classList.remove('hidden');
                closeModal();
                fetchHistory();
            }
        })
        .catch(err => {
            submitText.classList.remove('hidden');
            submitLoader.classList.add('hidden');
            loginError.textContent = 'Network error. Please try again.';
            loginError.classList.remove('hidden');
        });
    }

    // SIGNUP SUBMIT
    function handleSignupSubmit(e) {
        e.preventDefault();
        const username = document.getElementById('signup-username').value;
        const password = document.getElementById('signup-password').value;
        const submitButton = signupForm.querySelector('.auth-submit-btn');
        const submitText = submitButton.querySelector('.btn-text');
        const submitLoader = submitButton.querySelector('.btn-loader');

        submitText.classList.add('hidden');
        submitLoader.classList.remove('hidden');
        signupError.classList.add('hidden');

        fetch('/auth/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        })
        .then(res => res.json())
        .then(data => {
            submitText.classList.remove('hidden');
            submitLoader.classList.add('hidden');

            if (data.error) {
                signupError.textContent = data.error;
                signupError.classList.remove('hidden');
            } else {
                userLoggedIn = true;
                currentUsername = data.username;
                renderUserProfileBar();
                historySection.classList.remove('hidden');
                closeModal();
                fetchHistory();
            }
        })
        .catch(err => {
            submitText.classList.remove('hidden');
            submitLoader.classList.add('hidden');
            signupError.textContent = 'Network error. Please try again.';
            signupError.classList.remove('hidden');
        });
    }

    // LOGOUT
    function handleLogout() {
        fetch('/auth/logout')
            .then(res => res.json())
            .then(data => {
                userLoggedIn = false;
                currentUsername = '';
                renderUserProfileBar();
                historySection.classList.add('hidden');
                resetUI();
            })
            .catch(err => console.error('Logout failed:', err));
    }

    // --- CONVERSION HISTORY FETCHING ---
    function fetchHistory() {
        if (!userLoggedIn) return;
        
        historyTbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted);">Loading logs...</td></tr>';
        historyEmpty.classList.add('hidden');
        document.querySelector('.history-table-wrapper').classList.remove('hidden');

        fetch('/history')
            .then(res => res.json())
            .then(data => {
                if (data.error) {
                    historyTbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--error);">${escapeHTML(data.error)}</td></tr>`;
                    return;
                }

                historyTbody.innerHTML = '';
                const history = data.history || [];

                if (history.length === 0) {
                    historyEmpty.classList.remove('hidden');
                    document.querySelector('.history-table-wrapper').classList.add('hidden');
                    return;
                }

                history.forEach(item => {
                    const tr = document.createElement('tr');
                    const formattedDate = formatDate(item.created_at);
                    const isSuccess = item.status.toLowerCase() === 'success';
                    const badgeClass = isSuccess ? 'success' : 'failed';
                    
                    tr.innerHTML = `
                        <td>${escapeHTML(item.conversion_type)}</td>
                        <td title="${escapeHTML(item.filename)}">${escapeHTML(item.filename)}</td>
                        <td><span class="status-badge ${badgeClass}">${escapeHTML(item.status)}</span></td>
                        <td>${formattedDate}</td>
                    `;
                    historyTbody.appendChild(tr);
                });
            })
            .catch(err => {
                console.error('History fetching error:', err);
                historyTbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--error);">Failed to load conversion history.</td></tr>';
            });
    }

    // --- HELPER FUNCTIONS ---
    function formatBytes(bytes, decimals = 2) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
    }

    function escapeHTML(str) {
        return str.replace(/[&<>'"]/g, 
            tag => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                "'": '&#39;',
                '"': '&quot;'
            }[tag] || tag)
        );
    }

    function formatDate(dateString) {
        // SQLite stores as YYYY-MM-DD HH:MM:SS in UTC. 
        // We can parse or return clean relative format.
        try {
            // Replace space with T for valid ISO parsing
            const date = new Date(dateString.replace(' ', 'T') + 'Z');
            if (isNaN(date.getTime())) return dateString;
            
            return date.toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true
            });
        } catch (e) {
            return dateString;
        }
    }

    // Run Initialization
    init();
});
