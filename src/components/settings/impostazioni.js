import { AppStorage } from '../../shared/storage.js';
import { AppSanitize } from '../../shared/sanitize.js';
import { AppIcons } from '../../shared/icons.js';
import { AppOAuth } from '../../shared/oauth.js';
import { AI_PROVIDERS, DEFAULT_RSS_FEEDS, anyLeftWidgetEnabled } from '../../shared/defaults.js';
import { DEFAULT_CATEGORIES } from './link_defaults.js';
import { CentralTabs } from '../central-tabs/central-tabs.js';
import { GoogleCalendarActions } from '../calendar/calendario.js';
import { SpotifyActions } from '../spotify/spotify.js';
import { getAppStore } from '../../core/store.js';
import { exportBackup, importBackup } from '../../core/backup.js';
import { requestRssPermissions } from '../../core/permissions.js';
import { renderSettingsModal } from './settings-schema.js';
import { showToast } from '../../ui/toast.js';

renderSettingsModal(document.getElementById('settings-modal-content'));

AppStorage.ready(() => {
    const store = getAppStore();

    // UI elements
    const settingsBtn = document.getElementById('settings-btn');
    const settingsModal = document.getElementById('settings-modal');
    const closeBtn = document.getElementById('settings-close');
    const saveBtn = document.getElementById('save-settings-btn');

    // Vertical Tab buttons and contents
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    // API & Weather inputs
    const chatKeyInput = document.getElementById('settings-chat-key');
    const chatEndpointInput = document.getElementById('settings-chat-endpoint');
    const chatModelInput = document.getElementById('settings-chat-model');
    const chatProviderSelect = document.getElementById('settings-chat-provider');
    const weatherInput = document.getElementById('settings-weather-key');
    const latInput = document.getElementById('settings-weather-lat');
    const lonInput = document.getElementById('settings-weather-lon');

    const PROVIDER_DEFAULTS = AI_PROVIDERS || {};

    if (chatProviderSelect) {
        chatProviderSelect.addEventListener('change', () => {
            const preset = PROVIDER_DEFAULTS[chatProviderSelect.value];
            if (preset) {
                if (chatEndpointInput) chatEndpointInput.value = preset.endpoint;
                if (chatModelInput) chatModelInput.value = preset.model;
            }
            showSaveButton();
        });
    }

    // Toggles and containers
    const weatherEnabledToggle = document.getElementById('settings-weather-enabled');
    const weatherDetails = document.getElementById('settings-weather-details');
    const chatEnabledToggle = document.getElementById('settings-chat-enabled');
    const chatDetails = document.getElementById('settings-chat-details');
    const spotifyEnabledToggle = document.getElementById('settings-spotify-enabled');
    const spotifyDetails = document.getElementById('settings-spotify-details');
    const pomodoroEnabledToggle = document.getElementById('settings-pomodoro-enabled');
    const countdownEnabledToggle = document.getElementById('settings-countdown-enabled');
    const sysmonitorEnabledToggle = document.getElementById('settings-sysmonitor-enabled');
    const stocksEnabledToggle = document.getElementById('settings-stocks-enabled');
    const converterEnabledToggle = document.getElementById('settings-converter-enabled');
    const aiSearchEnabledToggle = document.getElementById('settings-ai-search-enabled');
    const defaultSearchEngineSelect = document.getElementById('settings-default-search-engine');
    const saveSettingsContainer = document.getElementById('save-settings-container');

    // Tabella unica degli switch: chiave di storage e default. Usata sia per
    // caricare lo stato all'apertura sia per salvarlo, evitando 16 blocchi copiati.
    const WIDGET_TOGGLES = [
        { el: weatherEnabledToggle, key: 'weather_enabled', defaultOn: false },
        { el: chatEnabledToggle, key: 'chat_enabled', defaultOn: false },
        { el: spotifyEnabledToggle, key: 'spotify_enabled', defaultOn: true },
        { el: pomodoroEnabledToggle, key: 'pomodoro_enabled', defaultOn: false },
        { el: countdownEnabledToggle, key: 'countdown_enabled', defaultOn: false },
        { el: sysmonitorEnabledToggle, key: 'sysmonitor_enabled', defaultOn: false },
        { el: stocksEnabledToggle, key: 'stocks_enabled', defaultOn: false },
        { el: converterEnabledToggle, key: 'converter_enabled', defaultOn: false }
    ];

    function readToggleState(key) {
        return Boolean(store.get(key));
    }

    function showSaveButton() {
        if (saveSettingsContainer) {
            saveSettingsContainer.classList.add('visible');
        }
    }

    function hideSaveButton() {
        if (saveSettingsContainer) {
            saveSettingsContainer.classList.remove('visible');
        }
    }

    function getExtensionRedirectUri() {
        return (AppOAuth && AppOAuth.getRedirectUri()) || 'chrome.identity non disponibile';
    }

    function setupRedirectCopy(inputId) {
        const el = document.getElementById(inputId);
        if (!el || el.dataset.copyBound === 'true') return;
        el.dataset.copyBound = 'true';
        el.title = 'Clicca per copiare il Redirect URI';
        el.addEventListener('click', () => {
            try { el.select(); } catch (e) { /* ignore */ }
            const val = el.value || '';
            if (navigator.clipboard && val && val.indexOf('http') === 0) {
                navigator.clipboard.writeText(val).catch(() => {});
            }
        });
    }
    setupRedirectCopy('settings-spotify-redirect-uri');
    setupRedirectCopy('settings-google-redirect-uri');

    const settingsContentArea = document.querySelector('.settings-content-area');
    if (settingsContentArea) {
        settingsContentArea.addEventListener('input', showSaveButton);
        settingsContentArea.addEventListener('change', showSaveButton);
    }

    function setupToggleDetails(toggle, details) {
        if (toggle && details) {
            const updateDetailsVisibility = () => {
                if (toggle.checked) {
                    details.classList.remove('hidden');
                } else {
                    details.classList.add('hidden');
                }
            };
            toggle.addEventListener('change', updateDetailsVisibility);
            updateDetailsVisibility();
        }
    }
    setupToggleDetails(weatherEnabledToggle, weatherDetails);
    setupToggleDetails(chatEnabledToggle, chatDetails);
    setupToggleDetails(spotifyEnabledToggle, spotifyDetails);

    // Default coordinates
    const DEFAULT_LAT = "38.100470";
    const DEFAULT_LON = "13.353646";

    // Edit states & Dialog Elements for Right Column Edit Mode
    let isEditMode = false;
    const editDialogModal = document.getElementById('edit-dialog-modal');
    const editDialogClose = document.getElementById('edit-dialog-close');
    const editDialogCancel = document.getElementById('edit-dialog-cancel');
    const editDialogSave = document.getElementById('edit-dialog-save');
    const editDialogTitle = document.getElementById('edit-dialog-title');
    const editDialogFields = document.getElementById('edit-dialog-fields');
    let dialogCallback = null;

    let draggedLinkIndex = null;
    let draggedLinkCatId = null;
    let draggedCatIndex = null;

    // Helper condiviso: evita una seconda implementazione dell'escaping HTML.
    const escapeHtml = AppSanitize.escapeHtml;
    // Helper: dopo la rimozione di <all_urls> dal manifest, gli endpoint chat personalizzati
    // (non presenti in host_permissions) richiedono un permesso opzionale concesso dall'utente.
    function requestChatEndpointPermission(endpoint) {
        try {
            if (typeof chrome === 'undefined' || !chrome.permissions || !chrome.permissions.request) return;
            const url = new URL(endpoint);
            if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
            const origins = [`${url.protocol}//${url.hostname}/*`];
            chrome.permissions.request({ origins }, (granted) => {
                if (chrome.runtime.lastError) {
                    console.warn("Richiesta permesso endpoint chat fallita:", chrome.runtime.lastError.message);
                } else if (!granted) {
                    console.warn("Permesso per l'endpoint chat non concesso:", origins[0]);
                }
            });
        } catch (e) {
            console.warn("Endpoint chat non valido, permesso non richiesto:", e);
        }
    }


    // 1. Data Loading & Migration (supports old key-value object to categories array migration)
    function loadCategoriesData() {
        if (!AppStorage.getItem('custom_links')) {
            AppStorage.setItem('custom_links', JSON.stringify(DEFAULT_CATEGORIES));
            return DEFAULT_CATEGORIES;
        }

        let loaded = null;
        try {
            loaded = JSON.parse(AppStorage.getItem('custom_links'));
        } catch (e) {
            console.error("Errore nel parsing dei link salvati, ripristino di default", e);
            loaded = DEFAULT_CATEGORIES;
            AppStorage.setItem('custom_links', JSON.stringify(loaded));
            return loaded;
        }

        // Migration from old flat object format {apps: [], ai: [], others: []} to array of categories [{id, title, links}]
        if (!loaded) {
            loaded = DEFAULT_CATEGORIES;
            AppStorage.setItem('custom_links', JSON.stringify(loaded));
            return loaded;
        }

        if (!Array.isArray(loaded)) {
            console.log("Rilevato vecchio formato dati link: migrazione all'array di categorie dinamico...");
            const migrated = [
                { id: "apps", title: "Applicazioni Generali", links: loaded.apps || [] },
                { id: "ai", title: "Strumenti AI", links: loaded.ai || [] },
                { id: "others", title: "Altre Applicazioni", links: loaded.others || [] }
            ];
            AppStorage.setItem('custom_links', JSON.stringify(migrated));
            return migrated;
        }

        return loaded;
    }

    let currentCategories = loadCategoriesData();

    // Helper: get resolved icon URL (local path or fallback to Google Favicon Service)
    function getIconUrl(link) {
        if (link.icon && link.icon.trim() !== '') {
            return link.icon;
        }
        try {
            const urlObj = new URL(link.url);
            return `https://www.google.com/s2/favicons?sz=64&domain=${urlObj.hostname}`;
        } catch (e) {
            return 'images/icon128.png';
        }
    }

    // Custom dialog helper
    function showEditDialog(title, fieldsHtml, onSave) {
        if (!editDialogModal) return;
        editDialogTitle.textContent = title;
        editDialogFields.innerHTML = fieldsHtml;
        dialogCallback = onSave;
        editDialogModal.style.display = 'flex';
    }

    function optimizeImage(file, callback) {
        // Limite 5MB input per evitare OOM; output max ~100KB per non saturare lo storage
        if (file && file.size > 5 * 1024 * 1024) {
            showToast({ message: 'Immagine troppo grande (max 5MB). Scegli un file più piccolo.' });
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const maxDim = 96;
                let width = img.width;
                let height = img.height;
                
                if (width > maxDim || height > maxDim) {
                    if (width > height) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }
                }
                
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                
                let out = canvas.toDataURL('image/png');
                // Se PNG >100KB, ricomprimi in JPEG 0.8 (sfondo bianco per trasparenze)
                if (out.length > 100 * 1024) {
                    const bg = document.createElement('canvas');
                    bg.width = width;
                    bg.height = height;
                    const bctx = bg.getContext('2d');
                    bctx.fillStyle = '#ffffff';
                    bctx.fillRect(0, 0, width, height);
                    bctx.drawImage(canvas, 0, 0);
                    out = bg.toDataURL('image/jpeg', 0.8);
                }
                if (out.length > 150 * 1024) {
                    showToast({ message: 'Immagine ancora troppo pesante dopo ottimizzazione, usa un URL esterno.' });
                    return;
                }
                callback(out);
            };
            img.onerror = () => showToast({ message: 'File immagine non valido.' });
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }

    function setupFileDialogListeners() {
        const fileInput = document.getElementById('dialog-link-file');
        const fileBtn = document.getElementById('dialog-link-file-btn');
        const iconInput = document.getElementById('dialog-link-icon');
        
        if (fileInput && fileBtn && iconInput) {
            fileBtn.addEventListener('click', () => {
                fileInput.click();
            });
            
            fileInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (!file) return;
                
                fileBtn.innerHTML = AppIcons.getSvg('spinner', { width: 16, height: 16 });
                fileBtn.style.pointerEvents = 'none';
                
                optimizeImage(file, (optimizedBase64) => {
                    iconInput.value = optimizedBase64;
                    fileBtn.innerHTML = AppIcons.getSvg('upload', { width: 16, height: 16 });
                    fileBtn.style.pointerEvents = 'auto';
                });
            });
        }
    }

    if (editDialogClose) {
        editDialogClose.addEventListener('click', () => {
            editDialogModal.style.display = 'none';
        });
    }
    if (editDialogCancel) {
        editDialogCancel.addEventListener('click', () => {
            editDialogModal.style.display = 'none';
        });
    }
    if (editDialogSave) {
        editDialogSave.addEventListener('click', () => {
            if (dialogCallback) {
                dialogCallback();
            }
        });
    }
    window.addEventListener('click', (event) => {
        if (event.target === editDialogModal) {
            editDialogModal.style.display = 'none';
        }
    });

    function toggleEditModeHandler(e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        isEditMode = !isEditMode;
        renderSidebar();
    }

    function saveCategoriesAndRender() {
        AppStorage.setItem('custom_links', JSON.stringify(currentCategories));
        renderSidebar();
    }

    function animateFLIP(element, oldRect) {
        const newRect = element.getBoundingClientRect();
        const deltaX = oldRect.left - newRect.left;
        const deltaY = oldRect.top - newRect.top;
        
        if (deltaX !== 0 || deltaY !== 0) {
            element.style.transition = 'none';
            element.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
            
            // Force repaint
            element.offsetHeight;
            
            element.style.transition = 'transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1)';
            element.style.transform = 'translate(0, 0)';
            
            const onTransitionEnd = (e) => {
                if (e.propertyName === 'transform') {
                    element.style.transition = '';
                    element.style.transform = '';
                    element.removeEventListener('transitionend', onTransitionEnd);
                }
            };
            element.addEventListener('transitionend', onTransitionEnd);
        }
    }

    function saveCategoriesFromDOM() {
        const newCategories = [];
        const categoryWrappers = document.querySelectorAll('.sidebar-right-category-wrapper');
        
        categoryWrappers.forEach(wrapper => {
            const catId = wrapper.dataset.catId;
            const originalCat = currentCategories.find(c => c.id === catId);
            if (!originalCat) return;
            
            const appNodes = wrapper.querySelectorAll('.app:not(.add-link-trigger)');
            const newLinks = [];
            appNodes.forEach(node => {
                newLinks.push({
                    name: node.dataset.linkName,
                    url: node.dataset.linkUrl,
                    icon: node.dataset.linkIcon || ''
                });
            });
            
            newCategories.push({
                id: originalCat.id,
                title: originalCat.title,
                links: newLinks
            });
        });
        
        currentCategories = newCategories;
        AppStorage.setItem('custom_links', JSON.stringify(currentCategories));
        renderSidebar();
    }

    // 2. Render sidebar links in the page (Dynamically building categories and links)
    function renderSidebar() {
        const container = document.getElementById('sidebar-right-container');
        if (!container) return;
        container.innerHTML = '';

        if (currentCategories.length === 0) {
            // Render just the edit toggle button on the right so the user can start adding categories
            const emptyHeader = document.createElement('div');
            emptyHeader.className = 'category-header-non-edit';
            emptyHeader.style.justifyContent = 'flex-end';
            emptyHeader.style.width = '100%';
            emptyHeader.style.display = 'flex';

            const editToggleBtn = document.createElement('button');
            editToggleBtn.className = isEditMode ? 'edit-mode-btn active' : 'edit-mode-btn';
            editToggleBtn.innerHTML = isEditMode ? (AppIcons ? AppIcons.getSvg('check', { width: 14, height: 14 }) : '') : (AppIcons ? AppIcons.getSvg('editMode', { width: 14, height: 14 }) : '');
            editToggleBtn.title = isEditMode ? 'Esci dalla modifica' : 'Modifica collegamenti';
            editToggleBtn.addEventListener('click', toggleEditModeHandler);
            emptyHeader.appendChild(editToggleBtn);
            container.appendChild(emptyHeader);

            if (!isEditMode) {
                const emptyMsg = document.createElement('div');
                emptyMsg.style.padding = '20px';
                emptyMsg.style.color = '#888';
                emptyMsg.style.textAlign = 'center';
                emptyMsg.style.fontSize = '13px';
                emptyMsg.textContent = 'Nessun collegamento configurato.';
                container.appendChild(emptyMsg);
                return;
            }
        }

        // Create a single main wrapper block for all categories
        const sectionDiv = document.createElement('div');
        sectionDiv.className = 'sidebar-right-content';

        currentCategories.forEach((category, catIndex) => {
            const categoryWrapper = document.createElement('div');
            categoryWrapper.className = 'sidebar-right-category-wrapper';
            categoryWrapper.dataset.catId = category.id;

            // Drag and Drop for Categories
            if (isEditMode) {
                categoryWrapper.draggable = true;
                categoryWrapper.addEventListener('dragstart', (e) => {
                    if (e.target.closest('.app')) {
                        e.stopPropagation();
                        return;
                    }
                    draggedCatIndex = catIndex;
                    categoryWrapper.classList.add('dragging-cat');
                    e.dataTransfer.effectAllowed = 'move';
                });
                categoryWrapper.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    if (draggedLinkIndex !== null) return;
                    
                    const draggingCat = document.querySelector('.sidebar-right-category-wrapper.dragging-cat');
                    if (!draggingCat || draggingCat === categoryWrapper) return;
                    
                    const parent = categoryWrapper.parentNode;
                    const rect = categoryWrapper.getBoundingClientRect();
                    const next = (e.clientY - rect.top) / (rect.bottom - rect.top) > 0.5;
                    
                    const allCats = Array.from(document.querySelectorAll('.sidebar-right-category-wrapper:not(.dragging-cat)'));
                    const oldRects = allCats.map(el => ({ element: el, rect: el.getBoundingClientRect() }));
                    
                    if (next) {
                        parent.insertBefore(draggingCat, categoryWrapper.nextSibling);
                    } else {
                        parent.insertBefore(draggingCat, categoryWrapper);
                    }
                    
                    oldRects.forEach(({ element, rect }) => {
                        animateFLIP(element, rect);
                    });
                });
                categoryWrapper.addEventListener('dragend', () => {
                    categoryWrapper.classList.remove('dragging-cat');
                    draggedCatIndex = null;
                    saveCategoriesFromDOM();
                });
            }

            // Category Header
            const headerDiv = document.createElement('div');
            if (isEditMode) {
                headerDiv.className = 'category-header edit-state';
                
                const dragHandle = document.createElement('span');
                dragHandle.className = 'category-drag-handle';
                dragHandle.innerHTML = AppIcons.getSvg('drag', { width: 14, height: 14 });
                headerDiv.appendChild(dragHandle);

                const titleSpan = document.createElement('span');
                titleSpan.className = 'category-title-edit';
                titleSpan.textContent = category.title || '(Senza Titolo)';
                headerDiv.appendChild(titleSpan);

                const actionsDiv = document.createElement('div');
                actionsDiv.className = 'category-header-actions';

                // Edit Category
                const editCatBtn = document.createElement('button');
                editCatBtn.className = 'category-action-btn edit tooltip';
                editCatBtn.innerHTML = AppIcons.getSvg('edit', { width: 14, height: 14 }) + '<span class="tooltiptext">Rinomina</span>';
                editCatBtn.title = '';
                editCatBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    showEditDialog(
                        "Modifica Categoria",
                        `
                        <div class="dialog-field">
                            <label>Titolo Categoria</label>
                            <input type="text" id="dialog-category-title" class="dialog-input" value="${escapeHtml(category.title)}" />
                        </div>
                        `,
                        () => {
                            const newTitle = document.getElementById('dialog-category-title').value.trim();
                            if (!newTitle) {
                                showToast({ message: 'Inserisci un nome per la categoria!' });
                                return;
                            }
                            category.title = newTitle;
                            saveCategoriesAndRender();
                            editDialogModal.style.display = 'none';
                        }
                    );
                });
                actionsDiv.appendChild(editCatBtn);

                // Delete Category
                const deleteCatBtn = document.createElement('button');
                deleteCatBtn.className = 'category-action-btn delete tooltip';
                deleteCatBtn.innerHTML = AppIcons.getSvg('trash', { width: 14, height: 14 }) + '<span class="tooltiptext">Elimina Categoria</span>';
                deleteCatBtn.title = '';
                deleteCatBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const count = category.links ? category.links.length : 0;
                    let message = `Sei sicuro di voler eliminare la categoria "${category.title}"?`;
                    if (count > 0) {
                        message = `Attenzione: tutti i ${count} link all'interno saranno eliminati insieme alla categoria "${category.title}". Vuoi procedere?`;
                    }
                    if (confirm(message)) {
                        currentCategories.splice(catIndex, 1);
                        saveCategoriesAndRender();
                    }
                });
                actionsDiv.appendChild(deleteCatBtn);

                headerDiv.appendChild(actionsDiv);

                // If first category, also append toggle edit mode button (as checkmark) next to the other actions
                if (catIndex === 0) {
                    const editToggleBtn = document.createElement('button');
                    editToggleBtn.className = 'edit-mode-btn active';
                    editToggleBtn.innerHTML = AppIcons.getSvg('check', { width: 14, height: 14 });
                    editToggleBtn.title = 'Esci dalla modifica';
                    editToggleBtn.style.marginLeft = '8px';
                    editToggleBtn.addEventListener('click', toggleEditModeHandler);
                    headerDiv.appendChild(editToggleBtn);
                }
            } else {
                if ((category.title && category.title.trim() !== '') || catIndex === 0) {
                    headerDiv.className = 'category-header-non-edit';
                    headerDiv.style.marginTop = catIndex > 0 ? '20px' : '0px';
                    
                    if (category.title && category.title.trim() !== '') {
                        const h2 = document.createElement('h2');
                        h2.textContent = category.title;
                        h2.style.margin = '0';
                        h2.style.flexGrow = '1';
                        h2.style.fontSize = '14px';
                        headerDiv.appendChild(h2);
                    } else {
                        const spacer = document.createElement('div');
                        spacer.style.flexGrow = '1';
                        headerDiv.appendChild(spacer);
                    }

                    // If first category, append toggle edit mode button (pencil icon)
                    if (catIndex === 0) {
                        const editToggleBtn = document.createElement('button');
                        editToggleBtn.className = 'edit-mode-btn';
                        editToggleBtn.innerHTML = AppIcons.getSvg('editMode', { width: 14, height: 14 });
                        editToggleBtn.title = 'Modifica collegamenti';
                        editToggleBtn.style.marginLeft = '8px';
                        editToggleBtn.addEventListener('click', toggleEditModeHandler);
                        headerDiv.appendChild(editToggleBtn);
                    }
                }
            }
            categoryWrapper.appendChild(headerDiv);

            // Create grid container for links
            const appsGrid = document.createElement('div');
            appsGrid.className = 'apps';

            if (isEditMode) {
                appsGrid.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    if (draggedCatIndex !== null) return;
                    
                    const draggingNode = document.querySelector('.app.dragging');
                    if (!draggingNode) return;
                    
                    if (e.target === appsGrid || e.target.classList.contains('apps')) {
                        const allLinks = Array.from(document.querySelectorAll('.app:not(.dragging)'));
                        const oldRects = allLinks.map(el => ({ element: el, rect: el.getBoundingClientRect() }));
                        
                        const addLinkTrigger = appsGrid.querySelector('.add-link-trigger');
                        if (addLinkTrigger) {
                            appsGrid.insertBefore(draggingNode, addLinkTrigger);
                        } else {
                            appsGrid.appendChild(draggingNode);
                        }
                        
                        oldRects.forEach(({ element, rect }) => {
                            animateFLIP(element, rect);
                        });
                    }
                });
            }
            const links = category.links || [];
            links.forEach((link, linkIndex) => {
                const appDiv = document.createElement('div');
                appDiv.className = 'app';
                appDiv.dataset.linkName = link.name;
                appDiv.dataset.linkUrl = link.url;
                appDiv.dataset.linkIcon = link.icon || '';
                if (isEditMode) {
                    appDiv.classList.add('edit-state');
                    appDiv.draggable = true;

                    appDiv.addEventListener('dragstart', (e) => {
                        draggedLinkIndex = linkIndex;
                        draggedLinkCatId = category.id;
                        appDiv.classList.add('dragging');
                        e.dataTransfer.effectAllowed = 'move';
                    });
                    appDiv.addEventListener('dragover', (e) => {
                        e.preventDefault();
                        if (draggedCatIndex !== null) return;
                        
                        const draggingNode = document.querySelector('.app.dragging');
                        if (!draggingNode || draggingNode === appDiv) return;
                        
                        const parent = appDiv.parentNode;
                        const rect = appDiv.getBoundingClientRect();
                        const next = (e.clientY - rect.top) / (rect.bottom - rect.top) > 0.5;
                        
                        const allLinks = Array.from(document.querySelectorAll('.app:not(.dragging)'));
                        const oldRects = allLinks.map(el => ({ element: el, rect: el.getBoundingClientRect() }));
                        
                        if (next) {
                            parent.insertBefore(draggingNode, appDiv.nextSibling);
                        } else {
                            parent.insertBefore(draggingNode, appDiv);
                        }
                        
                        oldRects.forEach(({ element, rect }) => {
                            animateFLIP(element, rect);
                        });
                    });
                    appDiv.addEventListener('dragend', () => {
                        appDiv.classList.remove('dragging');
                        draggedLinkIndex = null;
                        draggedLinkCatId = null;
                        saveCategoriesFromDOM();
                    });

                    // Edit button on link overlay (three dots)
                    const editBtn = document.createElement('button');
                    editBtn.className = 'app-action-btn edit tooltip';
                    editBtn.innerHTML = AppIcons.getSvg('edit', { width: 14, height: 14 }) + '<span class="tooltiptext">Modifica</span>';
                    editBtn.title = '';
                    editBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        showEditDialog(
                            "Modifica Collegamento",
                            `
                            <div class="dialog-field">
                                <label>Nome Collegamento</label>
                                <input type="text" id="dialog-link-name" class="dialog-input" value="${escapeHtml(link.name)}" />
                            </div>
                            <div class="dialog-field">
                                <label>URL</label>
                                <input type="text" id="dialog-link-url" class="dialog-input" value="${escapeHtml(link.url)}" />
                            </div>
                            <div class="dialog-field">
                                <label>Icona Collegamento (URL o Carica File)</label>
                                <div style="display: flex; gap: 8px; align-items: center; width: 100%;">
                                    <input type="text" id="dialog-link-icon" class="dialog-input" style="flex-grow: 1;" value="${escapeHtml(link.icon || '')}" placeholder="Inserisci URL o carica file" />
                                    <input type="file" id="dialog-link-file" style="display: none;" accept="image/*" />
                                    <button type="button" id="dialog-link-file-btn" class="dialog-cancel-btn" style="margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 6px; box-sizing: border-box; flex-shrink: 0;" title="Carica file locale">
                                        ${AppIcons.getSvg('upload', { width: 16, height: 16 })}
                                    </button>
                                </div>
                            </div>
                            `,
                            () => {
                                const newName = document.getElementById('dialog-link-name').value.trim();
                                let newUrl = document.getElementById('dialog-link-url').value.trim();
                                const newIcon = document.getElementById('dialog-link-icon').value.trim();

                                if (!newName || !newUrl) {
                                    showToast({ message: 'Inserisci sia il nome che l\'URL del collegamento!' });
                                    return;
                                }

                                if (!/^https?:\/\//i.test(newUrl)) {
                                    newUrl = 'https://' + newUrl;
                                }

                                category.links[linkIndex] = {
                                    name: newName,
                                    url: newUrl,
                                    icon: newIcon
                                };
                                saveCategoriesAndRender();
                                editDialogModal.style.display = 'none';
                            }
                        );
                        setupFileDialogListeners();
                    });
                    appDiv.appendChild(editBtn);

                    // Delete button on link overlay (red X)
                    const deleteBtn = document.createElement('button');
                    deleteBtn.className = 'app-action-btn delete tooltip';
                    deleteBtn.innerHTML = (AppIcons ? AppIcons.getSvg('trash', { width: 14, height: 14 }) : '') + '<span class="tooltiptext">Elimina Link</span>';
                    deleteBtn.title = '';
                    deleteBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (confirm(`Sei sicuro di voler eliminare il collegamento "${link.name}"?`)) {
                            category.links.splice(linkIndex, 1);
                            saveCategoriesAndRender();
                        }
                    });
                    appDiv.appendChild(deleteBtn);
                }

                const a = document.createElement('a');
                a.href = link.url;
                a.rel = 'nofollow';
                a.target = '_blank';
                a.addEventListener('click', (e) => {
                    if (isEditMode) {
                        e.preventDefault(); // Prevention of navigation in edit mode
                    }
                });

                const img = document.createElement('img');
                img.src = getIconUrl(link);
                img.alt = link.name;
                img.style.width = '35%';

                a.appendChild(img);
                appDiv.appendChild(a);
                appsGrid.appendChild(appDiv);
            });

            // In edit mode: Add placeholder '+' at the end of the category grid
            if (isEditMode) {
                const addLinkDiv = document.createElement('div');
                addLinkDiv.className = 'app add-link-trigger';
                
                addLinkDiv.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    if (draggedCatIndex !== null) return;
                    
                    const draggingNode = document.querySelector('.app.dragging');
                    if (!draggingNode || draggingNode === addLinkDiv) return;
                    
                    const parent = addLinkDiv.parentNode;
                    const allLinks = Array.from(document.querySelectorAll('.app:not(.dragging)'));
                    const oldRects = allLinks.map(el => ({ element: el, rect: el.getBoundingClientRect() }));
                    
                    parent.insertBefore(draggingNode, addLinkDiv);
                    
                    oldRects.forEach(({ element, rect }) => {
                        animateFLIP(element, rect);
                    });
                });
                
                const plusBtn = document.createElement('div');
                plusBtn.className = 'add-link-btn-sidebar';
                plusBtn.innerHTML = AppIcons ? AppIcons.getSvg('plus', { width: 16, height: 16, strokeWidth: 3 }) : '';
                plusBtn.title = 'Aggiungi Link';
                plusBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    showEditDialog(
                        "Aggiungi Collegamento",
                        `
                        <div class="dialog-field">
                            <label>Nome Collegamento</label>
                            <input type="text" id="dialog-link-name" class="dialog-input" placeholder="es. Wikipedia" />
                        </div>
                        <div class="dialog-field">
                            <label>URL</label>
                            <input type="text" id="dialog-link-url" class="dialog-input" placeholder="es. https://it.wikipedia.org" />
                        </div>
                        <div class="dialog-field">
                            <label>Icona Collegamento (URL o Carica File)</label>
                            <div style="display: flex; gap: 8px; align-items: center; width: 100%;">
                                <input type="text" id="dialog-link-icon" class="dialog-input" style="flex-grow: 1;" placeholder="es. images/wikipedia.svg" />
                                <input type="file" id="dialog-link-file" style="display: none;" accept="image/*" />
                                <button type="button" id="dialog-link-file-btn" class="dialog-cancel-btn" style="margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 6px; box-sizing: border-box; flex-shrink: 0;" title="Carica file locale">
                                    ${AppIcons.getSvg('upload', { width: 16, height: 16 })}
                                </button>
                            </div>
                        </div>
                        `,
                        () => {
                            const newName = document.getElementById('dialog-link-name').value.trim();
                            let newUrl = document.getElementById('dialog-link-url').value.trim();
                            const newIcon = document.getElementById('dialog-link-icon').value.trim();

                            if (!newName || !newUrl) {
                                showToast({ message: 'Inserisci sia il nome che l\'URL del collegamento!' });
                                return;
                            }

                            if (!/^https?:\/\//i.test(newUrl)) {
                                newUrl = 'https://' + newUrl;
                            }

                            if (!category.links) category.links = [];
                            category.links.push({
                                name: newName,
                                url: newUrl,
                                icon: newIcon
                            });
                            saveCategoriesAndRender();
                            editDialogModal.style.display = 'none';
                        }
                    );
                    setupFileDialogListeners();
                });

                addLinkDiv.appendChild(plusBtn);
                appsGrid.appendChild(addLinkDiv);
            }

            categoryWrapper.appendChild(appsGrid);
            sectionDiv.appendChild(categoryWrapper);
        });

        // In edit mode: Add placeholder '+ Aggiungi Categoria' at the bottom of the categories list
        if (isEditMode) {
            const addCatWrapper = document.createElement('div');
            addCatWrapper.className = 'add-category-container';
            if (currentCategories.length === 0) {
                addCatWrapper.style.marginTop = '10px';
            }

            const addCatBtn = document.createElement('button');
            addCatBtn.className = 'add-category-btn-sidebar';
            addCatBtn.innerHTML = (AppIcons ? AppIcons.getSvg('plus', { width: 14, height: 14, strokeWidth: 3, style: 'vertical-align: middle; margin-right: 4px;' }) : '') + ' Aggiungi Categoria';
            addCatBtn.addEventListener('click', () => {
                showEditDialog(
                    "Aggiungi Categoria",
                    `
                    <div class="dialog-field">
                        <label>Nome Categoria</label>
                        <input type="text" id="dialog-category-title" class="dialog-input" placeholder="es. Studio" />
                    </div>
                    `,
                    () => {
                        const newTitle = document.getElementById('dialog-category-title').value.trim();
                        if (!newTitle) {
                            showToast({ message: 'Inserisci un nome per la categoria!' });
                            return;
                        }
                        const id = 'cat_' + Date.now();
                        currentCategories.push({
                            id: id,
                            title: newTitle,
                            links: []
                        });
                        saveCategoriesAndRender();
                        editDialogModal.style.display = 'none';
                    }
                );
            });

            addCatWrapper.appendChild(addCatBtn);
            sectionDiv.appendChild(addCatWrapper);
        }

        container.appendChild(sectionDiv);
    }

    // Render right sidebar immediately on page load
    renderSidebar();

    // 3. Tab switching logic (Vertical layout)
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.getAttribute('data-tab');

            // Toggle active classes
            tabButtons.forEach(b => b.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            btn.classList.add('active');
            const content = document.getElementById(targetTab);
            if (content) content.classList.add('active');
        });
    });

    // 4. Open Settings Modal logic
    settingsBtn.addEventListener('click', () => {
        // Load Widget toggles state
        WIDGET_TOGGLES.forEach(({ el, key, defaultOn }) => {
            if (!el) return;
            el.checked = readToggleState(key, defaultOn);
            el.dispatchEvent(new Event('change'));
        });

        if (chatProviderSelect) {
            chatProviderSelect.value = store.get('chat_provider') || 'openai';
        }

        if (chatModelInput) {
            chatModelInput.value = store.get('chat_model') || 'gpt-4o-mini';
        }

        if (chatEndpointInput) {
            chatEndpointInput.value = store.get('chat_endpoint') || 'https://api.openai.com/v1';
        }

        const profileNameInput = document.getElementById('settings-profile-name');
        if (profileNameInput) {
            profileNameInput.value = store.get('profile_name') || '';
            profileNameInput.placeholder = 'es. Mario';
        }

        if (chatKeyInput) {
            chatKeyInput.value = store.get('chat_api_key') || store.get('gemini_api_key') || '';
        }
        weatherInput.value = store.get('weather_api_key') || '';
        latInput.value = store.get('weather_lat') || DEFAULT_LAT;
        lonInput.value = store.get('weather_lon') || DEFAULT_LON;

        // Load Spotify fields
        const spotifyClientIdInput = document.getElementById('settings-spotify-client-id');
        if (spotifyClientIdInput) {
            spotifyClientIdInput.value = store.get('spotify_client_id') || '';
        }

        const spotifyRedirectUriInput = document.getElementById('settings-spotify-redirect-uri');
        if (spotifyRedirectUriInput) {
            spotifyRedirectUriInput.value = getExtensionRedirectUri();
        }

        const spotifyDisconnectContainer = document.getElementById('settings-spotify-disconnect-container');
        if (spotifyDisconnectContainer) {
            const hasRefreshToken = Boolean(store.get('spotify_refresh_token'));
            spotifyDisconnectContainer.style.display = hasRefreshToken ? 'block' : 'none';
        }


        // Load Google Calendar fields
        const googleClientIdInput = document.getElementById('settings-google-client-id');
        if (googleClientIdInput) {
            googleClientIdInput.value = store.get('google_client_id') || '';
        }

        const googleClientSecretInput = document.getElementById('settings-google-client-secret');
        if (googleClientSecretInput) {
            googleClientSecretInput.value = store.get('google_client_secret') || '';
        }

        const googleRedirectUriInput = document.getElementById('settings-google-redirect-uri');
        if (googleRedirectUriInput) {
            googleRedirectUriInput.value = getExtensionRedirectUri();
        }

        const googleDisconnectContainer = document.getElementById('settings-google-disconnect-container');
        if (googleDisconnectContainer) {
            // Usa l'helper esposto dal calendario per non disallinearsi dalla sidebar
            const connected = (typeof GoogleCalendarActions.isConnected === 'function')
                ? GoogleCalendarActions.isConnected()
                : Boolean(AppStorage.getItem('google_calendar_access_token'));
            googleDisconnectContainer.style.display = connected ? 'block' : 'none';
        }

        // Array vuoto = utente ha disattivato tutto: deve restare vuoto, niente fallback.
        const storedCentralTabs = store.get('central_tabs_enabled');
        const enabledCentralTabs = Array.isArray(storedCentralTabs) ? storedCentralTabs : [];
        
        const tabCalendarCheckbox = document.getElementById('settings-tab-calendar-enabled');
        if (tabCalendarCheckbox) tabCalendarCheckbox.checked = enabledCentralTabs.includes('calendar');
        
        const tabRssCheckbox = document.getElementById('settings-tab-rss-enabled');
        if (tabRssCheckbox) tabRssCheckbox.checked = enabledCentralTabs.includes('rss');

        // Riallineato come Calendar e RSS: senza questo lo switch ripartiva da "attivo"
        // (checked hardcoded in HTML) e il salvataggio successivo riaccendeva il Giochino.
        const tabGameCheckboxLoad = document.getElementById('settings-tab-game-enabled');
        if (tabGameCheckboxLoad) tabGameCheckboxLoad.checked = enabledCentralTabs.includes('game');
        
        if (defaultSearchEngineSelect) {
            defaultSearchEngineSelect.value = store.get('defaultSearchEngine') || 'google';
        }
        if (aiSearchEnabledToggle) {
            aiSearchEnabledToggle.checked = Boolean(store.get('aiSearchEnabled'));
        }

        renderIframeSitesList();
        renderRssFeedsList();

        hideSaveButton();
        settingsModal.style.display = 'flex';
    });

    // Close settings modal
    closeBtn.addEventListener('click', () => {
        settingsModal.style.display = 'none';
    });

    window.addEventListener('click', (event) => {
        if (event.target === settingsModal) {
            settingsModal.style.display = 'none';
        }
    });



    // 8. Save Settings globally (both API keys and Categories/Links structure)
    saveBtn.addEventListener('click', () => {
        // Save Widget states
        WIDGET_TOGGLES.forEach(({ el, key }) => {
            if (el) store.set(key, Boolean(el.checked));
        });

        // Save Central Column tab selections
        const enabledCentralTabs = [];
        const tabCalendarCheckbox = document.getElementById('settings-tab-calendar-enabled');
        const tabRssCheckbox = document.getElementById('settings-tab-rss-enabled');
        const tabGameCheckbox = document.getElementById('settings-tab-game-enabled');
        
        if (tabCalendarCheckbox && tabCalendarCheckbox.checked) enabledCentralTabs.push('calendar');
        if (tabRssCheckbox && tabRssCheckbox.checked) enabledCentralTabs.push('rss');
        if (tabGameCheckbox && tabGameCheckbox.checked) enabledCentralTabs.push('game');

        // Avvisa prima di salvare: senza tab (neanche iframe) la colonna centrale sparisce.
        // I link personalizzati non contano: sono tab a sé e vengono mostrati anche da sole.
        if (enabledCentralTabs.length === 0) {
            let hasIframeTabs = false;
            try {
                hasIframeTabs = Array.isArray(JSON.parse(AppStorage.getItem('central_tabs_iframes')))
                    && JSON.parse(AppStorage.getItem('central_tabs_iframes')).length > 0;
            } catch (e) {
                hasIframeTabs = false;
            }

            if (!hasIframeTabs) {
                const proceed = confirm(
                    'Attenzione: hai disattivato tutte le tab della Colonna Centrale.\n\n' +
                    'La colonna centrale (Calendario, Notizie, Giochino e To-Do) verrà rimossa dalla pagina ' +
                    'e le altre due colonne si espanderanno per occupare lo spazio.\n\n' +
                    'Il To-Do resta salvato, ma non sarà visibile finché non riattiverai una tab.\n\n' +
                    'Puoi sempre riattivarle da Impostazioni > Colonna Centrale.\n\n' +
                    'Vuoi continuare?'
                );
                if (!proceed) {
                    return;
                }
            }
        }

        store.set('central_tabs_enabled', enabledCentralTabs);

        // Se l'utente attiva almeno uno dei widget della colonna sinistra, salva widgets_activated_once
        if (anyLeftWidgetEnabled()) {
            store.set('widgets_activated_once', true);
        }

        if (chatProviderSelect) {
            store.set('chat_provider', chatProviderSelect.value);
        }
        if (chatModelInput) {
            store.set('chat_model', chatModelInput.value.trim() || 'gpt-4o-mini');
        }

        if (chatEndpointInput) {
            const savedChatEndpoint = chatEndpointInput.value.trim() || 'https://api.openai.com/v1';
            store.set('chat_endpoint', savedChatEndpoint);
            requestChatEndpointPermission(savedChatEndpoint);
        }

        const profileNameInputSave = document.getElementById('settings-profile-name');
        if (profileNameInputSave) {
            store.set('profile_name', profileNameInputSave.value.trim().slice(0, 30));
        }

        // Save API Keys
        const chatKey = chatKeyInput ? chatKeyInput.value.trim() : '';
        const weatherKey = weatherInput.value.trim();
        let lat = latInput.value.trim();
        let lon = lonInput.value.trim();

        if (!lat) lat = DEFAULT_LAT;
        if (!lon) lon = DEFAULT_LON;

        store.set('chat_api_key', chatKey);
        store.set('gemini_api_key', chatKey);
        store.set('weather_api_key', weatherKey);
        store.set('weather_lat', lat);
        store.set('weather_lon', lon);

        // Save Spotify Client ID
        const spotifyClientIdInput = document.getElementById('settings-spotify-client-id');
        if (spotifyClientIdInput) {
            store.set('spotify_client_id', spotifyClientIdInput.value.trim());
        }

        // Save Google Client ID (con validazione formato per anticipare redirect_uri_mismatch)
        const googleClientIdInput = document.getElementById('settings-google-client-id');
        if (googleClientIdInput) {
            const gid = googleClientIdInput.value.trim();
            if (gid && !/^.*\.apps\.googleusercontent\.com$/.test(gid)) {
                showToast({ message: 'Attenzione: il Google Client ID non sembra valido (deve terminare con .apps.googleusercontent.com). Salvato comunque, ma il login fallirà con redirect_uri_mismatch se sbagliato.' });
            }
            store.set('google_client_id', gid);
        }

        const googleClientSecretInput = document.getElementById('settings-google-client-secret');
        if (googleClientSecretInput) {
            store.set('google_client_secret', googleClientSecretInput.value.trim());
        }

        // Save Searchbar settings
        if (defaultSearchEngineSelect) {
            store.set('defaultSearchEngine', defaultSearchEngineSelect.value);
        }
        if (aiSearchEnabledToggle) {
            store.set('aiSearchEnabled', Boolean(aiSearchEnabledToggle.checked));
        }



        settingsModal.style.display = 'none';

        // Il reload applica tutte le modifiche: non serve un refresh intermedio
        // della colonna centrale, che verrebbe comunque ricostruita dal reload.
        AppStorage.flush().finally(() => window.location.reload());
    });

    // Handle Disconnect Spotify Click
    const disconnectSpotifyBtn = document.getElementById('disconnect-spotify-btn');
    if (disconnectSpotifyBtn) {
        disconnectSpotifyBtn.addEventListener('click', () => {
            if (confirm('Sei sicuro di voler scollegare il tuo account Spotify?')) {
                if (SpotifyActions.logout) {
                    SpotifyActions.logout();
                    showToast({ message: 'Account Spotify scollegato con successo.' });
                }
            }
        });
    }

    // Handle Disconnect Google Click
    const disconnectGoogleBtn = document.getElementById('disconnect-google-btn');
    if (disconnectGoogleBtn) {
        disconnectGoogleBtn.addEventListener('click', () => {
            if (confirm('Sei sicuro di voler scollegare il tuo account Google Calendar?')) {
                if (GoogleCalendarActions.logout) {
                    GoogleCalendarActions.logout();
                    // Il bottone non deve restare visibile dopo lo scollegamento
                    const container = document.getElementById('settings-google-disconnect-container');
                    if (container) container.style.display = 'none';
                    showToast({ message: 'Account Google Calendar scollegato con successo.' });
                }
            }
        });
    }
    // Render and manage custom iframe sites in settings
    function renderIframeSitesList() {
        const listContainer = document.getElementById('iframe-sites-list');
        if (!listContainer) return;
        listContainer.innerHTML = '';
        
        let iframes = [];
        try {
            iframes = JSON.parse(AppStorage.getItem('central_tabs_iframes')) || [];
        } catch (e) {
            iframes = [];
        }

        if (iframes.length === 0) {
            listContainer.innerHTML = '<div style="padding: 10px; color: #888; font-size: 12px; text-align: center;">Nessun sito configurato.</div>';
            return;
        }

        iframes.forEach((site, index) => {
            const item = document.createElement('div');
            item.className = 'link-manager-item';
            item.innerHTML = `
                <div class="link-item-info">
                    <div class="link-item-details">
                        <span class="link-item-name" style="font-size: 13px; font-weight: 500;">${escapeHtml(site.name)}</span>
                        <span class="link-item-url" style="font-size: 11px; color: #888;">${escapeHtml(site.url)}</span>
                    </div>
                </div>
                <div class="link-actions">
                    <button class="link-action-btn delete" style="font-size: 16px; font-weight: bold; background: none; border: none; color: #ff4444; cursor: pointer;">&times;</button>
                </div>
            `;
            
            item.querySelector('.delete').addEventListener('click', () => {
                iframes.splice(index, 1);
                AppStorage.setItem('central_tabs_iframes', JSON.stringify(iframes));
                renderIframeSitesList();
                if (typeof CentralTabs?.refresh === 'function') {
                    CentralTabs.refresh();
                }
            });
            
            listContainer.appendChild(item);
        });
    }

    // Legge i feed configurati o, se non esiste ancora la chiave, i default condivisi.
    // Restituisce sempre una copia per non mutare la lista globale.
    function getStoredRssFeeds() {
        try {
            const parsed = JSON.parse(AppStorage.getItem('rss_feeds'));
            if (Array.isArray(parsed)) return parsed;
        } catch (e) { /* fallback ai default */ }
        return (DEFAULT_RSS_FEEDS || []).map(feed => ({ ...feed }));
    }

    // Render and manage RSS feeds in settings
    function renderRssFeedsList() {
        const listContainer = document.getElementById('rss-feeds-list');
        if (!listContainer) return;
        listContainer.innerHTML = '';

        const feeds = getStoredRssFeeds();

        if (feeds.length === 0) {
            listContainer.innerHTML = '<div style="padding: 10px; color: #888; font-size: 12px; text-align: center;">Nessun feed RSS configurato.</div>';
            return;
        }

        feeds.forEach((feed, index) => {
            const item = document.createElement('div');
            item.className = 'link-manager-item';
            item.innerHTML = `
                <div class="link-item-info">
                    <div class="link-item-details">
                        <span class="link-item-name" style="font-size: 13px; font-weight: 500;">${escapeHtml(feed.name)}</span>
                        <span class="link-item-url" style="font-size: 11px; color: #888;">${escapeHtml(feed.url)}</span>
                    </div>
                </div>
                <div class="link-actions">
                    <button class="link-action-btn delete" style="font-size: 16px; font-weight: bold; background: none; border: none; color: #ff4444; cursor: pointer;">&times;</button>
                </div>
            `;
            
            item.querySelector('.delete').addEventListener('click', () => {
                feeds.splice(index, 1);
                AppStorage.setItem('rss_feeds', JSON.stringify(feeds));
                renderRssFeedsList();
                if (typeof CentralTabs?.refresh === 'function') {
                    CentralTabs.refresh();
                }
            });
            
            listContainer.appendChild(item);
        });
    }

    // Add iframe site button handler
    const addIframeBtn = document.getElementById('add-iframe-btn');
    if (addIframeBtn) {
        addIframeBtn.addEventListener('click', () => {
            const nameInput = document.getElementById('new-iframe-name');
            const urlInput = document.getElementById('new-iframe-url');
            const name = nameInput.value.trim();
            let url = urlInput.value.trim();

            if (!name || !url) {
                showToast({ message: 'Per favore inserisci sia il nome che l\'URL.' });
                return;
            }

            if (!/^https?:\/\//i.test(url)) {
                url = 'https://' + url;
            }

            let iframes = [];
            try {
                iframes = JSON.parse(AppStorage.getItem('central_tabs_iframes')) || [];
            } catch (e) {
                iframes = [];
            }

            iframes.push({
                id: 'site_' + Date.now(),
                name: name,
                url: url
            });

            AppStorage.setItem('central_tabs_iframes', JSON.stringify(iframes));
            nameInput.value = '';
            urlInput.value = '';
            renderIframeSitesList();
            if (typeof CentralTabs?.refresh === 'function') {
                CentralTabs.refresh();
            }
        });
    }

    // Add RSS feed button handler
    const addRssBtn = document.getElementById('add-rss-btn');
    if (addRssBtn) {
        addRssBtn.addEventListener('click', async () => {
            const nameInput = document.getElementById('new-rss-name');
            const urlInput = document.getElementById('new-rss-url');
            const name = nameInput.value.trim();
            let url = urlInput.value.trim();

            if (!name || !url) {
                showToast({ message: 'Per favore inserisci sia il nome che l\'URL.' });
                return;
            }

            if (!/^https?:\/\//i.test(url)) {
                url = 'https://' + url;
            }

            const feeds = getStoredRssFeeds();

            feeds.push({
                name: name,
                url: url
            });

            AppStorage.setItem('rss_feeds', JSON.stringify(feeds));
            nameInput.value = '';
            urlInput.value = '';
            renderRssFeedsList();

            // Permesso host on-demand per il nuovo feed (gesto utente sul click).
            try {
                const perm = await requestRssPermissions([{ name, url }]);
                if (perm.missing && perm.missing.includes(url)) {
                    console.warn('[RSS] Permesso host non concesso per', url);
                }
            } catch (err) {
                console.warn('[RSS] Richiesta permesso host fallita:', err && err.message ? err.message : err);
            }

            if (typeof CentralTabs?.refresh === 'function') {
                CentralTabs.refresh();
            }
        });
    }

    // Backup (Import / Export) logic
    const exportBtn = document.getElementById('export-settings-btn');
    const importFile = document.getElementById('import-settings-file');
    const importBtnTrigger = document.getElementById('import-settings-btn-trigger');
    const importFilenameDisplay = document.getElementById('import-filename-display');
    const importBtn = document.getElementById('import-settings-btn');

    if (exportBtn) {
        exportBtn.addEventListener('click', () => {
            try {
                const includeSecrets = confirm(
                    'Esportare anche le API key e i token OAuth?\n\n' +
                    'OK = includi tutto (comodo ma il file conterrà segreti in chiaro, non condividerlo).\n' +
                    'Annulla = escludi chiavi e token (consigliato per condivisioni/backup sicuri).'
                );
                const backup = exportBackup(store, { includeSecrets });

                const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `newtab-backup-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
            } catch (error) {
                console.error("Errore durante l'esportazione delle impostazioni:", error);
                showToast({ message: "Si è verificato un errore durante l'esportazione." });
            }
        });
    }

    function sanitizeImportedPayload(payload) {
        const target = payload && payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
            ? payload.data
            : payload;
        if (!target || typeof target !== 'object') return payload;
        if (Array.isArray(target.custom_links)) {
            target.custom_links = target.custom_links
                .filter((cat) => cat && typeof cat === 'object')
                .map((cat) => Object.assign({}, cat, {
                    links: Array.isArray(cat.links)
                        ? cat.links.filter((link) => link && typeof link.url === 'string' && /^https?:\/\//i.test(link.url.trim()))
                        : []
                }));
        }
        if (Array.isArray(target.central_tabs_iframes)) {
            target.central_tabs_iframes = target.central_tabs_iframes
                .filter((site) => site && typeof site.url === 'string' && /^https?:\/\//i.test(site.url.trim()));
        }
        if (Array.isArray(target.rss_feeds)) {
            target.rss_feeds = target.rss_feeds
                .filter((feed) => feed && typeof feed.url === 'string' && /^https?:\/\//i.test(feed.url.trim()));
        }
        return payload;
    }

    function processImportFile(file) {
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target.result);
                if (!data || typeof data !== 'object' || Array.isArray(data)) {
                    throw new Error('Il file selezionato non contiene un JSON valido.');
                }

                const entries = (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) ? data.data : data;
                const keys = Object.keys(entries).filter((k) => k !== '_meta');
                if (keys.length === 0) {
                    throw new Error('Il file di backup è vuoto.');
                }
                const meta = data._meta || {};
                const secretsNote = meta.secretsIncluded === false
                    ? '\nNota: questo backup NON contiene API key/token (dovrai reinserirli).'
                    : '\nAttenzione: questo backup contiene segreti in chiaro, non condividerlo.';

                const confirmImport = confirm(
                    `File di backup caricato: "${file.name}" (${keys.length} configurazioni trovate).${secretsNote}\n\n` +
                    'Sei sicuro di voler importare queste impostazioni? ' +
                    'Le voci presenti nel backup sovrascriveranno quelle corrispondenti; gli altri dati restano invariati.\n\n' +
                    'La pagina verrà ricaricata immediatamente al termine.'
                );

                if (confirmImport) {
                    const sanitized = sanitizeImportedPayload(data);
                    const validation = importBackup(store, sanitized, { validateOnly: true });
                    if (validation.errors.length > 0) {
                        const first = validation.errors[0];
                        throw new Error(`Backup non valido (${first.key}: ${first.error})`);
                    }
                    const result = importBackup(store, sanitized);
                    if (result.errors.length > 0) {
                        const first = result.errors[0];
                        throw new Error(`Import non riuscito (${first.key}: ${first.error})`);
                    }

                    AppStorage.flush().finally(() => {
                        showToast({ message: `Impostazioni importate con successo (${result.imported.length} voci)! Ricaricamento in corso...` });
                        window.location.reload();
                    });
                }
            } catch (error) {
                console.error("Errore durante l'importazione delle impostazioni:", error);
                showToast({ message: 'Errore nell\'importazione: ' + error.message });
            }
        };
        reader.readAsText(file);
    }

    if (importBtnTrigger && importFile) {
        importBtnTrigger.addEventListener('click', () => {
            importFile.value = ''; // Reset input to allow selecting the same file again
            importFile.click();
        });

        importFile.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                if (importFilenameDisplay) importFilenameDisplay.textContent = file.name;
                if (importBtn) importBtn.style.display = 'block';
            } else {
                if (importFilenameDisplay) importFilenameDisplay.textContent = 'Nessun file selezionato';
                if (importBtn) importBtn.style.display = 'none';
            }
        });
    }

    if (importBtn && importFile) {
        importBtn.addEventListener('click', () => {
            const file = importFile.files[0];
            if (file) {
                processImportFile(file);
            } else {
                showToast({ message: "Seleziona prima un file JSON da importare." });
            }
        });
    }
});
