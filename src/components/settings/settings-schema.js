// Genera il contenuto del modale Impostazioni a partire da schema, widget registry e i18n.
// Gli id restano quelli usati dalla logica esistente (impostazioni.js) per non rompere i flussi.
import { getKeyDef } from '../../core/schema.js';
import { listWidgets } from '../../core/widgets.js';
import { t } from '../../core/i18n.js';

const WIDGET_LABELS = {
    weather: 'Widget Meteo',
    chat: 'Widget Chat AI',
    pomodoro: 'Timer Pomodoro',
    countdown: 'Conti alla Rovescia',
    sysmonitor: 'Monitor Sistema',
    stocks: 'Prezzi Stocks & Crypto',
    converter: 'Convertitore Unità'
};

const CHAT_PROVIDER_LABELS = {
    openai: 'OpenAI (ChatGPT)',
    gemini: 'Google Gemini (OpenAI compatibile)',
    deepseek: 'DeepSeek',
    openrouter: 'OpenRouter',
    groq: 'Groq',
    ollama: 'Ollama (Locale: localhost:11434)',
    custom: 'Personalizzato'
};

const SEARCH_ENGINE_LABELS = {
    google: 'Google',
    bing: 'Bing',
    duckduckgo: 'DuckDuckGo',
    brave: 'Brave Search',
    ecosia: 'Ecosia',
    yahoo: 'Yahoo'
};

const CHAT_MODELS = [
    'gpt-4o-mini', 'gpt-4o', 'gemini-2.0-flash', 'gemini-1.5-flash',
    'deepseek-chat', 'deepseek-reasoner', 'llama-3.3-70b-versatile'
];

function switchContainer(id, label) {
    return `
            <div class="switch-container">
                <span class="switch-label">${label}</span>
                <label class="switch-input-wrapper">
                    <input type="checkbox" id="${id}">
                    <span class="switch-slider"></span>
                </label>
            </div>`;
}

function switchGroup(id, label, extraGroupStyle = '') {
    return `
        <div class="settings-group"${extraGroupStyle ? ` style="${extraGroupStyle}"` : ''}>${switchContainer(id, label)}
        </div>`;
}

function widgetToggle(widget, { id, style = '' }) {
    const label = WIDGET_LABELS[widget.id] || t(widget.labelKey);
    return switchGroup(id, label, style);
}

function field({ id, label, type = 'text', placeholder = '', schemaKey = '', extra = '', help = '', row = false }) {
    const dataAttr = schemaKey ? ` data-schema-key="${schemaKey}"` : '';
    return `
        <div class="settings-group">
            <label for="${id}">${label}</label>
            <input type="${type}" id="${id}" placeholder="${placeholder}"${dataAttr}${extra}>
            ${help}
        </div>`;
}

function renderLeftColumnWidgets() {
    const widgets = listWidgets('left');
    const byId = Object.fromEntries(widgets.map((widget) => [widget.id, widget]));

    const weather = byId.weather;
    const chat = byId.chat;
    const weatherLabel = weather ? (WIDGET_LABELS[weather.id] || t(weather.labelKey)) : WIDGET_LABELS.weather;
    const chatLabel = chat ? (WIDGET_LABELS[chat.id] || t(chat.labelKey)) : WIDGET_LABELS.chat;

    const others = widgets
        .filter((widget) => widget.id !== 'weather' && widget.id !== 'chat')
        .map((widget) => widgetToggle(widget, {
            id: `settings-${widget.id}-enabled`,
            style: widget.id === 'converter' ? 'margin-top: 25px; margin-bottom: 25px;' : 'margin-top: 25px;'
        }))
        .join('');

    const providerOptions = Object.keys(CHAT_PROVIDER_LABELS)
        .map((value) => `<option value="${value}">${CHAT_PROVIDER_LABELS[value]}</option>`)
        .join('\n');

    const modelOptions = CHAT_MODELS
        .map((model) => `<option value="${model}"></option>`)
        .join('\n');

    return `
        <div id="tab-widgets" class="tab-content active">
            <div class="settings-group" style="margin-bottom: 25px;">${switchContainer('settings-weather-enabled', weatherLabel)}
                <div id="settings-weather-details" class="nested-settings">
                    ${field({
                        id: 'settings-weather-key',
                        label: 'OpenWeatherMap API Key',
                        type: 'password',
                        placeholder: 'Inserisci la chiave OpenWeatherMap',
                        schemaKey: 'weather_api_key'
                    })}
                    <div class="settings-group-row">
                        ${field({
                            id: 'settings-weather-lat',
                            label: 'Latitudine',
                            placeholder: 'es. 38.100470',
                            schemaKey: 'weather_lat'
                        })}
                        ${field({
                            id: 'settings-weather-lon',
                            label: 'Longitudine',
                            placeholder: 'es. 13.353646',
                            schemaKey: 'weather_lon'
                        })}
                    </div>
                </div>
            </div>

            <div class="settings-group">${switchContainer('settings-chat-enabled', chatLabel)}
                <div id="settings-chat-details" class="nested-settings">
                    ${field({
                        id: 'settings-profile-name',
                        label: 'Nome profilo (usato dalla chat AI)',
                        placeholder: 'es. Mario',
                        schemaKey: 'profile_name',
                        extra: ' maxlength="30"'
                    })}
                    <div class="settings-group">
                        <label for="settings-chat-provider">Provider AI</label>
                        <select id="settings-chat-provider" class="settings-select" data-schema-key="chat_provider">
                            ${providerOptions}
                        </select>
                    </div>
                    ${field({
                        id: 'settings-chat-endpoint',
                        label: 'Endpoint API (OpenAI compatibile)',
                        placeholder: 'https://api.openai.com/v1',
                        schemaKey: 'chat_endpoint'
                    })}
                    ${field({
                        id: 'settings-chat-key',
                        label: 'API Key',
                        type: 'password',
                        placeholder: 'Inserisci la chiave API (es. sk-... o AIzaSy...)',
                        schemaKey: 'chat_api_key'
                    })}
                    ${field({
                        id: 'settings-chat-model',
                        label: 'Modello',
                        placeholder: 'es. gpt-4o-mini',
                        schemaKey: 'chat_model',
                        extra: ' list="chat-models-datalist"',
                        help: `<datalist id="chat-models-datalist">${modelOptions}</datalist>`
                    })}
                </div>
            </div>
            ${others}
        </div>`;
}

function renderSpotifyTab() {
    return `
        <div id="tab-spotify" class="tab-content">${switchContainer('settings-spotify-enabled', 'Attiva Spotify')}
            <div id="settings-spotify-details" class="nested-settings">
                ${field({
                    id: 'settings-spotify-client-id',
                    label: 'Spotify Client ID',
                    type: 'password',
                    placeholder: 'Inserisci lo Spotify Client ID',
                    schemaKey: 'spotify_client_id'
                })}
                <div class="settings-group">
                    <label for="settings-spotify-redirect-uri">Spotify Redirect URI (da copiare in Spotify Dev Console)</label>
                    <input type="text" id="settings-spotify-redirect-uri" readonly style="background-color: #222; color: #888; border: 1px solid #333; cursor: pointer; font-family: monospace; font-size: 11px;" title="Clicca per copiare">
                </div>
                <div class="settings-group" id="settings-spotify-disconnect-container" style="display: none;">
                    <button id="disconnect-spotify-btn" class="cancel-edit-btn" style="width: 100%; margin-top: 10px; border: 1px solid #e91429; color: #e91429; background: none; border-radius: 4px; padding: 6px; cursor: pointer;">Scollega account Spotify</button>
                </div>
            </div>
        </div>`;
}

function renderCalendarTab() {
    return `
        <div id="tab-calendar" class="tab-content">
            <div class="settings-group">
                <label for="settings-google-client-id">Google Client ID</label>
                <input type="password" id="settings-google-client-id" data-schema-key="google_client_id" placeholder="Inserisci il Google Client ID">
                <p style="margin: 6px 0 0; font-size: 11px; color: #888; line-height: 1.5;">
                    Crea un OAuth Client ID di tipo <strong>Applicazione web</strong> in Google Cloud Console.
                    L'ID dell'estensione è stabile grazie alla chiave <code>key</code> nel manifest.
                </p>
            </div>
            <div class="settings-group">
                <label for="settings-google-client-secret">Google Client Secret</label>
                <input type="password" id="settings-google-client-secret" data-schema-key="google_client_secret" placeholder="Inserisci il Google Client Secret (GOCSPX-...)">
                <p style="margin: 6px 0 0; font-size: 11px; color: #888; line-height: 1.5;">
                    Copia il <strong>Secret client</strong> dalla pagina del tuo Client ID in Google Cloud Console.
                </p>
            </div>
            <div class="settings-group">
                <label for="settings-google-redirect-uri">Google Redirect URI (da copiare in Google Cloud Console)</label>
                <input type="text" id="settings-google-redirect-uri" readonly style="background-color: #222; color: #888; border: 1px solid #333; cursor: pointer; font-family: monospace; font-size: 11px;" title="Clicca per copiare">
            </div>
            <div class="settings-group" id="settings-google-disconnect-container" style="display: none;">
                <button id="disconnect-google-btn" class="cancel-edit-btn" style="width: 100%; margin-top: 10px; border: 1px solid #e91429; color: #e91429; background: none; border-radius: 4px; padding: 6px; cursor: pointer;">Scollega account Google Calendar</button>
            </div>
        </div>`;
}

function renderCenterTab() {
    const centerWidgets = listWidgets('center');
    const toggles = centerWidgets
        .map((widget) => switchContainer(`settings-tab-${widget.id}-enabled`, WIDGET_LABELS[widget.id] || t(widget.labelKey)))
        .join('');
    return `
        <div id="tab-centro" class="tab-content">
            <h3 style="margin: 0 0 15px 0; font-size: 15px; color: #e6e6e6;">Visualizzazione Tab Colonna Centrale</h3>
            <div class="settings-group" style="margin-bottom: 25px;">${toggles}
            </div>

            <h3 style="margin: 0 0 5px 0; font-size: 15px; color: #e6e6e6;">Siti Web Personalizzati (IFrame)</h3>
            <p style="font-size: 11px; color: #888; margin: 0 0 15px 0; line-height: 1.4;">
                Aggiungi siti esterni da mostrare come tab. <em>Nota: molti siti non consentono l'inquadramento (iframe) per motivi di sicurezza (es. Google, YouTube, GitHub).</em>
            </p>
            <div class="settings-group">
                <div class="iframe-manager-list" id="iframe-sites-list"></div>
                <div class="add-iframe-form-row">
                    <input type="text" id="new-iframe-name" placeholder="Nome Tab (es. Wikipedia)">
                    <input type="text" id="new-iframe-url" placeholder="URL (es. https://it.m.wikipedia.org)">
                    <button type="button" class="add-link-btn" id="add-iframe-btn">Aggiungi</button>
                </div>
            </div>

            <h3 style="margin: 25px 0 5px 0; font-size: 15px; color: #e6e6e6;">Gestione Feed RSS</h3>
            <p style="font-size: 11px; color: #888; margin: 0 0 15px 0; line-height: 1.4;">
                Aggiungi o rimuovi feed RSS da visualizzare nella scheda Notizie.
            </p>
            <div class="settings-group">
                <div class="rss-manager-list" id="rss-feeds-list"></div>
                <div class="add-rss-form-row">
                    <input type="text" id="new-rss-name" placeholder="Nome Feed (es. ANSA)">
                    <input type="text" id="new-rss-url" placeholder="URL Feed RSS">
                    <button type="button" class="add-link-btn" id="add-rss-btn">Aggiungi</button>
                </div>
            </div>
        </div>`;
}

function renderSearchTab() {
    const engineDef = getKeyDef('defaultSearchEngine');
    const engines = engineDef && Array.isArray(engineDef.enum) ? engineDef.enum : ['google'];
    const options = engines
        .map((value) => `<option value="${value}">${SEARCH_ENGINE_LABELS[value] || value}</option>`)
        .join('\n');
    return `
        <div id="tab-searchbar" class="tab-content">
            <h3 style="margin: 0 0 15px 0; font-size: 15px; color: #e6e6e6;">Motore di Ricerca Standard</h3>
            <div class="settings-group" style="margin-bottom: 25px;">
                <label for="settings-default-search-engine" style="display: block; margin-bottom: 8px; font-size: 13px; color: #ccc;">Seleziona il motore di ricerca predefinito</label>
                <select id="settings-default-search-engine" class="settings-select" data-schema-key="defaultSearchEngine">
                    ${options}
                </select>
            </div>

            <h3 style="margin: 25px 0 15px 0; font-size: 15px; color: #e6e6e6;">Ricerca AI (Perplexity)</h3>
            ${switchGroup('settings-ai-search-enabled', 'Abilita pulsante Ricerca AI nella barra')}
        </div>`;
}

function renderBackupTab() {
    return `
        <div id="tab-backup" class="tab-content">
            <h3 style="margin: 0 0 5px 0; font-size: 15px; color: #e6e6e6;">Salvataggio e Ripristino Impostazioni</h3>
            <p style="font-size: 11px; color: #888; margin: 0 0 20px 0; line-height: 1.4;">
                Esporta tutte le preferenze, le chiavi API, le configurazioni dei widget e i tuoi link/categorie personalizzate in un file JSON per averne una copia di backup o sincronizzarle su un altro PC.
            </p>

            <div class="settings-group" style="display: flex; flex-direction: column; gap: 15px; margin-bottom: 25px;">
                <div class="backup-action-card">
                    <h4>Esporta Impostazioni</h4>
                    <p>Scarica un file di backup (.json) contenente tutte le tue impostazioni correnti.</p>
                    <button type="button" class="save-btn" id="export-settings-btn" style="width: auto; background-color: #1DB954;">Esporta Backup</button>
                </div>

                <div class="backup-action-card">
                    <h4>Importa Impostazioni</h4>
                    <p>
                        Carica un file di backup (.json) precedentemente esportato. <strong style="color: #e91429;">Le impostazioni presenti nel file sovrascriveranno quelle corrispondenti.</strong>
                    </p>
                    <div style="display: flex; gap: 10px; align-items: center;">
                        <input type="file" id="import-settings-file" accept=".json" style="display: none;">
                        <button type="button" class="save-btn" id="import-settings-btn-trigger" style="width: auto; background-color: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.15);">Seleziona File JSON</button>
                        <span id="import-filename-display" class="backup-file-display">Nessun file selezionato</span>
                    </div>
                    <div style="margin-top: 12px; display: flex; justify-content: flex-end;">
                        <button type="button" class="save-btn" id="import-settings-btn" style="width: auto; background-color: #e91429; display: none;">Carica e Applica</button>
                    </div>
                </div>
            </div>
        </div>`;
}

function renderVersionTab() {
    return `
        <div id="tab-version" class="tab-content">
            <h3 style="margin: 0 0 5px 0; font-size: 15px; color: #e6e6e6;">Versione Installata</h3>
            <p style="font-size: 11px; color: #888; margin: 0 0 15px 0; line-height: 1.4;">
                Controlla se su GitHub è disponibile una versione più recente del tuo Custom New Tab.
            </p>

            <div class="settings-group" style="margin-bottom: 25px;">
                <div class="backup-action-card">
                    <div class="version-headline">
                        <span class="version-label">Versione in uso</span>
                        <span id="version-current" class="version-number">v?</span>
                    </div>
                    <div class="version-headline" style="margin-top: 10px;">
                        <span class="version-label">Stato</span>
                        <span id="version-status" class="version-badge version-badge-stale">In verifica...</span>
                    </div>
                    <p id="version-status-detail" class="version-meta">Contattando GitHub...</p>
                    <div class="version-actions">
                        <button type="button" class="save-btn" id="check-updates-btn" style="width: auto;">Verifica ora</button>
                        <button type="button" class="save-btn" id="download-zip-btn" style="width: auto; display: none; background-color: #ffb020; box-shadow: 0 4px 12px rgba(255, 176, 32, 0.3);">Scarica nuova versione</button>
                    </div>
                </div>

                <p class="settings-help-text" style="margin-top: 12px;">
                    Per aggiornare: clicca <strong>Scarica nuova versione</strong>, estrai lo ZIP in una cartella e
                    apri <code>chrome://extensions</code> &rarr; attiva la <strong>Modalità sviluppatore</strong> &rarr;
                    <strong>Carica estensione non pacchettizzata</strong> &rarr; seleziona la cartella <code>src</code> estratta.
                    Le tue impostazioni sono salvate nel browser e non andranno perse.
                </p>
            </div>

            <div class="settings-group">
                <div class="backup-action-card version-star-card">
                    <div class="version-star-head">
                        <span class="version-star-icon" aria-hidden="true">★</span>
                        <div>
                            <h4 style="margin: 0 0 4px 0;">Ti piace Custom New Tab?</h4>
                            <p style="margin: 0;">Lascia una stella su GitHub: aiuta chi cerca un'alternativa alla nuova scheda di Chrome a trovarla.</p>
                        </div>
                    </div>
                    <div class="version-actions" style="margin-top: 15px;">
                        <button type="button" class="version-btn-star" id="github-star-btn">Metti una stella ★</button>
                    </div>
                </div>
            </div>

            <h3 style="margin: 25px 0 5px 0; font-size: 15px; color: #e6e6e6;">Repository GitHub</h3>
            <p style="font-size: 11px; color: #888; margin: 0 0 15px 0; line-height: 1.4;">
                Il codice sorgente è open source (GPL-3.0). Contributions, segnalazioni di bug e crash sono benvenuti.
            </p>

            <div class="settings-group">
                <div class="backup-action-card">
                    <h4>Loreexe/NewTab</h4>
                    <p>Dashboard personale per la nuova scheda del browser: chat AI, Spotify, Google Calendar, meteo, mercati, todo e molto altro.</p>
                    <div class="version-actions">
                        <button type="button" class="version-btn-secondary" id="github-repo-btn">Apri su GitHub</button>
                        <button type="button" class="version-btn-secondary" id="github-issues-btn">Segnala un problema</button>
                    </div>
                    <p class="version-meta" style="margin-top: 12px;">Autore: Lorenzo Geraci &middot; Licenza GNU General Public License v3.0</p>
                </div>
            </div>
        </div>`;
}

export function buildSettingsModalHtml() {
    return `
        <span class="close-btn" id="settings-close">&times;</span>
        <div class="settings-sidebar">
            <h3>${t('button.settings')}</h3>
            <button class="tab-btn active" data-tab="tab-widgets">Widget Sinistra</button>
            <button class="tab-btn" data-tab="tab-centro">Colonna Centrale</button>
            <button class="tab-btn" data-tab="tab-spotify">Spotify</button>
            <button class="tab-btn" data-tab="tab-calendar">Google Calendar</button>
            <button class="tab-btn" data-tab="tab-searchbar">Barra di ricerca</button>
            <button class="tab-btn" data-tab="tab-backup">Backup</button>
            <button class="tab-btn" data-tab="tab-version">Versione</button>
        </div>
        <div class="settings-content-area">
            <h2>Impostazioni Globali</h2>
            ${renderLeftColumnWidgets()}
            ${renderSpotifyTab()}
            ${renderCalendarTab()}
            ${renderCenterTab()}
            ${renderSearchTab()}
            ${renderBackupTab()}
            ${renderVersionTab()}
            <div class="save-settings-container" id="save-settings-container">
                <button id="save-settings-btn" class="save-btn">${t('button.save')} Impostazioni</button>
            </div>
        </div>`;
}

export function renderSettingsModal(container) {
    if (!container) return;
    container.innerHTML = buildSettingsModalHtml();
}
