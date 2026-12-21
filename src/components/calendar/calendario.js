import { AppStorage } from '../../shared/storage.js';
import { AppOAuth } from '../../shared/oauth.js';
import { AppNet } from '../../shared/net.js';
import { createOAuthClient } from '../../core/oauth-client.js';
import { getAppStore } from '../../core/store.js';
import { MESSAGE_TYPES } from '../../core/messages.js';
import {
    LOCAL_CALENDAR_ID,
    addDays,
    endOfDay,
    formatAllDayRange,
    formatDateKey,
    formatDateRangeLabel,
    formatDayTitle,
    formatTime,
    getMonthGrid,
    getWeekDays,
    isSameDay,
    layoutAllDaySegments,
    layoutTimedEvents,
    normalizeEvent,
    parseEventDate,
    startOfDay,
    startOfWeek,
    eventsForDay
} from './calendar-model.js';
import { showToast } from '../../ui/toast.js';

export const GoogleCalendarActions = { logout: () => {}, isConnected: () => false };

const GOOGLE_CACHE_KEY = 'calendar_google_events_cache';
const SVG_NS = 'http://www.w3.org/2000/svg';
const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const VIEWS = ['day', 'week', 'month'];

const ICONS = {
    check: { strokeWidth: '1.8', shapes: [['path', { d: 'm5 12 4 4L19 6' }]] },
    warning: { strokeWidth: '1.8', shapes: [['path', { d: 'M12 3.5 2.5 20h19L12 3.5ZM12 10v4.5M12 17.2h.01' }]] },
    x: { strokeWidth: '1.8', shapes: [['path', { d: 'm6 6 12 12M18 6 6 18' }]] },
    clock: { strokeWidth: '1.6', shapes: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v5l3 2' }]] },
    calendar: { strokeWidth: '1.6', shapes: [['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }], ['path', { d: 'M3 10h18M8 3v4M16 3v4' }]] },
    pin: { strokeWidth: '1.6', shapes: [['path', { d: 'M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z' }], ['circle', { cx: 12, cy: 10, r: 2.5 }]] }
};

function createSvgIcon(iconName) {
    const def = ICONS[iconName] || ICONS.calendar;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', def.strokeWidth || '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const [tag, attrs] of def.shapes) {
        const child = document.createElementNS(SVG_NS, tag);
        for (const [key, value] of Object.entries(attrs)) {
            child.setAttribute(key, String(value));
        }
        svg.appendChild(child);
    }
    return svg;
}

function capitalize(text) {
    if (!text) return '';
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function isValidView(view) {
    return VIEWS.includes(view);
}

AppStorage.ready(async () => {
    const store = getAppStore();
    const oauth = createOAuthClient({ provider: 'google', store });
    await oauth.migrateLegacyTokens().catch((err) => {
        console.warn('[Calendar] Migrazione token legacy non riuscita:', err);
    });

    // ── Costanti & Configurazione ──
    const LOCAL_CALENDAR = {
        id: LOCAL_CALENDAR_ID,
        summary: 'Calendario Personale',
        backgroundColor: '#1DB954',
        primary: true
    };

    // ── Stato ──
    let currentView = isValidView(store.get('calendar_current_view'))
        ? store.get('calendar_current_view')
        : 'week';
    let currentDate = new Date();
    let calendars = [LOCAL_CALENDAR];
    let normalizedEvents = [];
    let activeCalendars = readActiveCalendars();
    let currentSelectedEvent = null;
    let googleLoading = false;
    let loadRequestId = 0;
    let successBannerTimer = null;
    let googleCache = loadGoogleCache();

    function readActiveCalendars() {
        try {
            const value = store.get('calendar_active_ids');
            return Array.isArray(value) ? value : null;
        } catch (_err) {
            return null;
        }
    }

    function persistActiveCalendars() {
        try {
            store.set('calendar_active_ids', activeCalendars);
        } catch (err) {
            console.warn('[Calendar] Salvataggio calendari attivi non riuscito:', err);
            try {
                AppStorage.setItem('calendar_active_ids', JSON.stringify(activeCalendars));
            } catch (_err) { /* ignore */ }
        }
    }

    function persistCurrentView(view) {
        try {
            store.set('calendar_current_view', view);
        } catch (err) {
            console.warn('[Calendar] Salvataggio vista calendario non riuscito:', err);
            try {
                AppStorage.setItem('calendar_current_view', view);
            } catch (_err) { /* ignore */ }
        }
    }

    // ── UI Elements ──
    const appContainer = document.getElementById('calendar-app-container');
    const toggleDropdownBtn = document.getElementById('calendar-toggle-dropdown');
    const calendarListEl = document.getElementById('calendar-dropdown-list');
    const calendarTitle = document.getElementById('calendar-title');
    const prevBtn = document.getElementById('calendar-prev-btn');
    const nextBtn = document.getElementById('calendar-next-btn');
    const todayBtn = document.getElementById('calendar-today-btn');
    const viewSwitch = document.querySelector('.view-switch');
    const viewButtons = Array.from(document.querySelectorAll('.view-switch .view-btn'));
    const viewContainer = document.getElementById('calendar-view-container');

    // Modale Nuovo Evento
    const addBtn = document.getElementById('calendar-add-btn');
    const eventModal = document.getElementById('event-modal');
    const modalClose = document.getElementById('event-modal-close');
    const cancelBtn = document.getElementById('event-cancel-btn');
    const eventForm = document.getElementById('event-form');
    const calendarSelectEl = document.getElementById('event-calendar-select');
    const eventTitleInput = document.getElementById('event-title');
    const eventStartDateInput = document.getElementById('event-start-date');
    const eventStartTimeInput = document.getElementById('event-start-time');
    const eventEndDateInput = document.getElementById('event-end-date');
    const eventEndTimeInput = document.getElementById('event-end-time');
    const eventEndTimeError = document.getElementById('event-end-time-error');
    const eventDescriptionInput = document.getElementById('event-description');

    // Modale Dettagli / Eliminazione Evento
    const detailModal = document.getElementById('event-detail-modal');
    const detailClose = document.getElementById('event-detail-close');
    const detailCloseBtn = document.getElementById('event-detail-close-btn');
    const deleteBtn = document.getElementById('event-delete-btn');
    const detailTitle = document.getElementById('event-detail-title');
    const detailDate = document.getElementById('event-detail-date');
    const detailTimeRow = document.getElementById('event-detail-time-row');
    const detailTime = document.getElementById('event-detail-time');
    const detailCalendar = document.getElementById('event-detail-calendar');
    const detailDescRow = document.getElementById('event-detail-desc-row');
    const detailDesc = document.getElementById('event-detail-desc');

    const syncBanner = document.getElementById('calendar-sync-banner');

    // ── Stato Google ──
    const googleState = {
        status: 'disconnected', // disconnected | syncing | success | connected | error
        message: '',
        action: null // 'retry' | 'connect' | null
    };

    // ── Cache Google (ultimo caricamento riuscito per calendario/periodo) ──
    function loadGoogleCache() {
        try {
            const raw = AppStorage.getItem(GOOGLE_CACHE_KEY);
            if (!raw) return { byCalendar: {}, updatedAt: 0 };
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && parsed.byCalendar && typeof parsed.byCalendar === 'object') {
                return {
                    byCalendar: parsed.byCalendar,
                    updatedAt: Number(parsed.updatedAt) || 0
                };
            }
        } catch (err) {
            console.warn('[Calendar] Cache Google non valida:', err);
        }
        return { byCalendar: {}, updatedAt: 0 };
    }

    function persistGoogleCache() {
        try {
            AppStorage.setItem(GOOGLE_CACHE_KEY, JSON.stringify(googleCache));
        } catch (err) {
            console.warn('[Calendar] Salvataggio cache Google non riuscito:', err);
        }
    }

    function cacheGoogleEvents(calendarId, range, events) {
        googleCache.byCalendar[calendarId] = {
            rangeStart: range.start.toISOString(),
            rangeEnd: range.end.toISOString(),
            updatedAt: Date.now(),
            events
        };
        googleCache.updatedAt = Date.now();
        persistGoogleCache();
    }

    function getCachedGoogleEvents(calendarIds, range) {
        const out = [];
        for (const id of calendarIds) {
            const entry = googleCache.byCalendar[id];
            if (!entry || !Array.isArray(entry.events)) continue;
            for (const raw of entry.events) {
                if (rawEventOverlapsRange(raw, range)) out.push(raw);
            }
        }
        return out;
    }

    function hasGoogleCacheFor(calendarIds, range) {
        if (!calendarIds || calendarIds.length === 0) return false;
        const startIso = range.start.toISOString();
        const endIso = range.end.toISOString();
        for (const id of calendarIds) {
            const entry = googleCache.byCalendar[id];
            if (!entry) continue;
            if (entry.rangeStart === startIso && entry.rangeEnd === endIso) return true;
            if (Array.isArray(entry.events) && entry.events.some((raw) => rawEventOverlapsRange(raw, range))) {
                return true;
            }
        }
        return false;
    }

    function getActiveGoogleIds() {
        return calendars
            .filter((cal) => cal.id !== LOCAL_CALENDAR_ID
                && (activeCalendars === null || activeCalendars.includes(cal.id)))
            .map((cal) => cal.id);
    }

    function hasCacheForCurrentView() {
        const range = getViewDateRange(currentView, currentDate);
        return hasGoogleCacheFor(getActiveGoogleIds(), range);
    }

    // ── Global singleton tooltip (appended to body, fixed-positioned) ──
    const globalTooltip = document.createElement('div');
    globalTooltip.className = 'event-tooltip';
    globalTooltip.setAttribute('role', 'tooltip');
    document.body.appendChild(globalTooltip);

    function showEventTooltip(event, anchorEl) {
        if (!event || !anchorEl) return;
        const start = event.start;
        const end = event.end;

        globalTooltip.replaceChildren();
        if (event.color) {
            globalTooltip.style.setProperty('--event-color', event.color);
        } else {
            globalTooltip.style.removeProperty('--event-color');
        }

        const header = document.createElement('div');
        header.className = 'event-tooltip-header';
        const dot = document.createElement('span');
        dot.className = 'event-tooltip-dot';
        dot.setAttribute('aria-hidden', 'true');
        const title = document.createElement('span');
        title.className = 'event-tooltip-title';
        title.textContent = event.title || '(Senza Titolo)';
        header.append(dot, title);
        globalTooltip.appendChild(header);

        const dateRow = document.createElement('div');
        dateRow.className = 'event-tooltip-row';
        const dateIcon = document.createElement('span');
        dateIcon.className = 'event-tooltip-icon';
        dateIcon.setAttribute('aria-hidden', 'true');
        dateIcon.appendChild(createSvgIcon('calendar'));
        const dateText = document.createElement('span');
        if (event.allDay) {
            dateText.textContent = capitalize(formatAllDayRange(start, end, { withYear: true }));
        } else if (isSameDay(start, end)) {
            dateText.textContent = formatDayTitle(start);
        } else {
            dateText.textContent = `${formatDayTitle(start)} → ${formatDayTitle(end)}`;
        }
        dateRow.append(dateIcon, dateText);
        globalTooltip.appendChild(dateRow);

        const timeRow = document.createElement('div');
        timeRow.className = 'event-tooltip-row';
        const timeIcon = document.createElement('span');
        timeIcon.className = 'event-tooltip-icon';
        timeIcon.setAttribute('aria-hidden', 'true');
        timeIcon.appendChild(createSvgIcon('clock'));
        const timeText = document.createElement('span');
        const calSuffix = event.calendarName ? ` · ${event.calendarName}` : '';
        if (event.allDay) {
            timeText.textContent = `Tutto il giorno${calSuffix}`;
        } else {
            timeText.textContent = `${formatTime(start)}–${formatTime(end)}${calSuffix}`;
        }
        timeRow.append(timeIcon, timeText);
        globalTooltip.appendChild(timeRow);

        if (event.location) {
            const locRow = document.createElement('div');
            locRow.className = 'event-tooltip-row';
            const locIcon = document.createElement('span');
            locIcon.className = 'event-tooltip-icon';
            locIcon.setAttribute('aria-hidden', 'true');
            locIcon.appendChild(createSvgIcon('pin'));
            const locText = document.createElement('span');
            locText.textContent = event.location;
            locRow.append(locIcon, locText);
            globalTooltip.appendChild(locRow);
        }

        if (event.description && event.description.trim()) {
            const desc = document.createElement('p');
            desc.className = 'event-tooltip-desc';
            desc.textContent = event.description;
            globalTooltip.appendChild(desc);
        }

        // Posizionamento fixed clampato al viewport.
        const rect = anchorEl.getBoundingClientRect();
        const ttW = globalTooltip.offsetWidth || Math.min(264, window.innerWidth - 16);
        const ttH = globalTooltip.offsetHeight || 200;
        const gap = 10;
        const margin = 8;

        let left = rect.right + gap;
        if (left + ttW > window.innerWidth - margin) {
            left = rect.left - ttW - gap;
        }
        if (left < margin) left = margin;
        if (left + ttW > window.innerWidth - margin) {
            left = Math.max(margin, window.innerWidth - margin - ttW);
        }

        let top = rect.top;
        if (top + ttH > window.innerHeight - margin) {
            top = window.innerHeight - margin - ttH;
        }
        if (top < margin) top = margin;

        globalTooltip.style.left = `${Math.round(left)}px`;
        globalTooltip.style.top = `${Math.round(top)}px`;
        globalTooltip.classList.add('visible', 'is-visible');
    }

    function hideEventTooltip() {
        globalTooltip.classList.remove('visible', 'is-visible');
    }

    window.addEventListener('resize', hideEventTooltip);

    // ── Local Storage Events ──
    function loadLocalEvents() {
        try {
            const value = store.get('calendar_local_events');
            return Array.isArray(value) ? value : [];
        } catch (err) {
            console.error('loadLocalEvents Error:', err);
            return [];
        }
    }

    function saveLocalEvents(items) {
        try {
            store.set('calendar_local_events', items);
        } catch (err) {
            console.error('saveLocalEvents Error:', err);
            try {
                AppStorage.setItem('calendar_local_events', JSON.stringify(items));
            } catch (_err) { /* ignore */ }
        }
    }

    // ── OAuth2 Google Calendar Helpers (client OAuth condiviso) ──
    const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';

    function setGoogleState(status, message = '', options = {}) {
        googleState.status = status;
        googleState.message = message || '';
        googleState.action = options && options.action ? options.action : null;
        renderSyncStatus();
    }

    // True se esiste una sessione utilizzabile (refresh token, o fallback legacy).
    // Deve restare sincrono: è usato anche dal modale Impostazioni.
    function isGoogleCalendarConnected() {
        try {
            return Boolean(store.get('google_calendar_refresh_token'))
                || Boolean(store.get('google_calendar_access_token'));
        } catch (_err) {
            return false;
        }
    }

    function buildAuthErrorMessage(errorMsg) {
        const redirectUri = AppOAuth.getRedirectUri() || '(chrome.identity non disponibile)';
        const lower = (errorMsg || '').toLowerCase();

        if (lower.includes('only one web auth flow')) {
            return 'Una finestra di autenticazione Google è già aperta in background.\n\n'
                + 'Controlla la barra delle applicazioni o riapri la scheda prima di riprovare.';
        }

        if (lower.includes('client_secret')) {
            return 'Google Client Secret mancante o non valido.\n\n'
                + 'Apri le Impostazioni (icona ⚙️ in alto a destra) -> scheda Google Calendar\n'
                + 'e incolla il Client Secret copiato da Google Cloud Console (inizia con GOCSPX-).';
        }

        if (AppOAuth.isUserCancel(errorMsg)) {
            return null;
        }
        const isMismatch = lower.includes('redirect_uri_mismatch')
            || lower.includes('redirect_uri')
            || lower.includes('not be loaded')
            || lower.includes('could not be loaded');
        if (isMismatch) {
            return 'Errore 400 redirect_uri_mismatch.\n\n'
                + 'Google rifiuta il login perché questo Redirect URI non è registrato nel tuo Client ID:\n\n'
                + redirectUri + '\n\n'
                + 'Soluzione:\n'
                + '1. Vai su https://console.cloud.google.com/ > API e servizi > Credenziali\n'
                + "2. Crea un OAuth Client ID di tipo 'Applicazione web' (non 'Estensione Chrome')\n"
                + "3. Aggiungi esattamente l'URI sopra tra gli URI di reindirizzamento autorizzati\n"
                + '4. In OAuth consent screen aggiungi la tua Gmail in Test users e abilita Google Calendar API\n'
                + "5. Se l'estensione è caricata come unpacked su un altro PC, la 'key' nel manifest mantiene l'ID stabile.\n\n"
                + 'Dettaglio tecnico: ' + errorMsg;
        }
        return 'Errore di autenticazione Google Calendar: ' + errorMsg
            + '\n\nVerifica Client ID e Redirect URI nelle Impostazioni.'
            + '\nRedirect atteso: ' + redirectUri;
    }

    let isGoogleAuthInProgress = false;

    async function getValidToken() {
        const token = await oauth.getAccessToken();
        if (!token) {
            const stillConnected = await oauth.isConnected();
            setGoogleState(
                'error',
                stillConnected
                    ? 'Collegamento a Google Calendar assente o non valido: ricollegati.'
                    : 'Sessione Google scaduta: ricollegati per continuare.',
                { action: 'connect' }
            );
            return null;
        }
        return token;
    }

    async function googleLogin() {
        if (isGoogleAuthInProgress) {
            console.warn('[Calendar] Login Google già in corso...');
            return null;
        }

        const clientId = (store.get('google_client_id') || '').trim();
        const clientSecret = (store.get('google_client_secret') || '').trim();

        if (!clientId) {
            showToast({ message: 'Per favore, configura prima il tuo Google Client ID nelle Impostazioni (icona ⚙️ in alto a destra).' });
            return null;
        }
        if (!/^.*\.apps\.googleusercontent\.com$/.test(clientId)) {
            showToast({ message: 'Il Google Client ID non sembra valido.\nDeve terminare con .apps.googleusercontent.com\nValore attuale: ' + clientId });
            return null;
        }
        if (!clientSecret) {
            showToast({ message: 'Per favore, configura anche il tuo Google Client Secret nelle Impostazioni (icona ⚙️ in alto a destra).\n\n'
                + "Lo trovi nella pagina del tuo Client ID (tipo 'Applicazione web') in Google Cloud Console (Secret client)." });
            return null;
        }
        if (typeof chrome === 'undefined' || !chrome.identity) {
            showToast({ message: "L'API chrome.identity non è disponibile nel browser corrente." });
            return null;
        }
        if (!AppOAuth.getRedirectUri()) {
            showToast({ message: 'Impossibile ottenere il Redirect URI da chrome.identity.' });
            return null;
        }

        isGoogleAuthInProgress = true;
        setGoogleState('syncing', '');

        try {
            const token = await oauth.launchAuthFlow({ interactive: true });
            if (!token) {
                console.warn("Google auth flow interrotto: annullato dall'utente o nessun URL restituito.");
                setGoogleState('disconnected', '');
                return null;
            }
            if (!store.get('google_calendar_refresh_token')) {
                setGoogleState('error', 'Google non ha rilasciato un refresh token: ricollegati.', { action: 'connect' });
                showToast({ message: 'Collegamento riuscito ma Google non ha rilasciato un refresh token.\n'
                    + "La sincronizzazione si arresterà a breve. Ricollegati e, se persiste, verifica\n"
                    + "l'OAuth consent screen del progetto in Google Cloud Console." });
                return null;
            }
            setGoogleState('connected', '');
            return token;
        } catch (error) {
            const errorMsg = error && error.message ? error.message : String(error);
            if (errorMsg === 'Risposta di autorizzazione non valida.') {
                setGoogleState('error', 'Risposta di autorizzazione non valida.', { action: 'connect' });
                return null;
            }
            if (errorMsg === 'Codice di autorizzazione mancante.') {
                setGoogleState('error', 'Google non ha restituito il codice di autorizzazione.', { action: 'connect' });
                return null;
            }
            console.warn('Google auth flow interrotto:', errorMsg);
            const friendly = buildAuthErrorMessage(errorMsg);
            if (friendly) {
                setGoogleState('error', 'Collegamento a Google Calendar non riuscito.', { action: 'connect' });
                showToast({ message: friendly });
            } else {
                setGoogleState('disconnected', '');
            }
            return null;
        } finally {
            isGoogleAuthInProgress = false;
        }
    }

    async function googleLogout() {
        let token = null;
        try {
            token = await oauth.getAccessToken();
        } catch (_err) {
            token = null;
        }
        if (!token) {
            token = store.get('google_calendar_refresh_token')
                || store.get('google_calendar_access_token')
                || null;
        }
        try {
            await oauth.clearCredentials();
        } catch (error) {
            console.warn('[Calendar] Pulizia credenziali non riuscita:', error);
        }
        googleCache = { byCalendar: {}, updatedAt: 0 };
        try {
            AppStorage.removeItem(GOOGLE_CACHE_KEY);
        } catch (_err) { /* ignore */ }
        setGoogleState('disconnected', '');

        // Revoca best-effort: se fallisce, la sessione locale è già stata rimossa
        if (token) {
            AppNet.fetchWithTimeout(REVOKE_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ token })
            }, 8000).catch(() => {});
        }
        await initCalendar();
    }

    async function connectGoogle() {
        try {
            const token = await googleLogin();
            if (token) await initCalendar();
        } catch (err) {
            console.error('Google connect error:', err);
        }
    }

    // ── Google Calendar API Calls ──
    async function describeApiError(response) {
        const errData = await response.json().catch(() => ({}));
        return (errData.error && errData.error.message) || `Errore HTTP ${response.status}`;
    }

    async function fetchCalendars() {
        const token = await getValidToken();
        if (!token) return null;

        try {
            const response = await AppNet.fetchWithTimeout('https://www.googleapis.com/calendar/v3/users/me/calendarList', {
                headers: { Authorization: `Bearer ${token}` }
            }, 15000);

            if (!response.ok) {
                const errMsg = await describeApiError(response);
                if (response.status === 401) {
                    await oauth.clearCredentials();
                    setGoogleState('error', 'Token Google non valido: ricollegati.', { action: 'connect' });
                } else if (response.status === 403) {
                    setGoogleState('error', 'Accesso negato (403): verifica che la Google Calendar API sia abilitata nel progetto.');
                } else {
                    setGoogleState('error', `Impossibile leggere l'elenco dei calendari (HTTP ${response.status}).`);
                }
                throw new Error(errMsg);
            }

            const data = await response.json();
            return data.items || [];
        } catch (error) {
            console.error('fetchCalendars Error:', error);
            if (googleState.status !== 'error') {
                setGoogleState('error', "Impossibile leggere l'elenco dei calendari.");
            }
            return null;
        }
    }

    async function fetchEventsForCalendar(calendarId, timeMin, timeMax) {
        const token = await getValidToken();
        if (!token) throw new Error('NOT_CONNECTED');

        const cal = calendars.find((c) => c.id === calendarId);
        const color = cal ? (cal.backgroundColor || cal.color || null) : null;
        const calName = cal ? cal.summary : 'Google Calendar';

        const collected = [];
        let pageToken = null;
        // Limite di pagine per evitare cicli infiniti su anomalie dell'API
        for (let page = 0; page < 20; page++) {
            const params = new URLSearchParams({
                timeMin: timeMin.toISOString(),
                timeMax: timeMax.toISOString(),
                singleEvents: 'true',
                orderBy: 'startTime',
                maxResults: '250'
            });
            if (pageToken) params.set('pageToken', pageToken);

            let response;
            try {
                response = await AppNet.fetchWithTimeout(
                    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?` + params.toString(), {
                        headers: { Authorization: `Bearer ${token}` }
                    }, 15000);
            } catch (error) {
                console.error(`fetchEvents for ${calendarId} Error:`, error);
                setGoogleState('error', 'Errore di rete nel caricamento degli eventi da Google Calendar.');
                throw error;
            }

            if (!response.ok) {
                const errMsg = await describeApiError(response);
                console.error(`fetchEvents for ${calendarId}: HTTP ${response.status}`, errMsg);
                if (response.status === 401) {
                    await oauth.clearCredentials();
                    setGoogleState('error', 'Token Google non valido: ricollegati.', { action: 'connect' });
                } else if (response.status === 403) {
                    setGoogleState('error', 'Accesso negato (403) su un calendario: verifica i permessi.');
                } else {
                    setGoogleState('error', `Errore nel caricamento degli eventi (HTTP ${response.status}).`);
                }
                throw new Error(errMsg);
            }

            const data = await response.json();
            (data.items || []).forEach((event) => {
                collected.push({
                    ...event,
                    calendarId,
                    calendarName: calName,
                    calendarColor: color
                });
            });

            pageToken = data.nextPageToken || null;
            if (!pageToken) break;
        }

        return collected;
    }

    async function saveGoogleEvent(calendarId, eventData) {
        const token = await getValidToken();
        if (!token) {
            showToast({ message: 'Accedi a Google Calendar per salvare questo evento sul cloud.' });
            return false;
        }

        try {
            const response = await AppNet.fetchWithTimeout(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(eventData)
            }, 15000);

            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error((err.error && err.error.message) || `Errore HTTP ${response.status}`);
            }

            return true;
        } catch (error) {
            console.error('saveGoogleEvent Error:', error);
            showToast({ message: "Errore durante il salvataggio dell'evento su Google Calendar: " + error.message });
            return false;
        }
    }

    async function deleteGoogleEvent(calendarId, eventId) {
        const token = await getValidToken();
        if (!token) return false;

        try {
            const response = await AppNet.fetchWithTimeout(
                `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
                    method: 'DELETE',
                    headers: { Authorization: `Bearer ${token}` }
                }, 15000);

            if (!response.ok && response.status !== 410) {
                throw new Error(`Errore HTTP ${response.status}`);
            }
            return true;
        } catch (error) {
            console.error('deleteGoogleEvent Error:', error);
            showToast({ message: "Errore durante l'eliminazione da Google Calendar: " + error.message });
            return false;
        }
    }

    // ── Date / Range Helpers (modello condiviso) ──
    function getViewDateRange(view, anchorDate) {
        const anchor = new Date(anchorDate);
        if (view === 'day') {
            return { start: startOfDay(anchor), end: endOfDay(anchor) };
        }
        if (view === 'week') {
            const start = startOfWeek(anchor);
            return { start: startOfDay(start), end: endOfDay(addDays(start, 6)) };
        }
        const grid = getMonthGrid(anchor, new Date());
        return {
            start: startOfDay(grid[0].date),
            end: endOfDay(grid[grid.length - 1].date)
        };
    }

    function rawEventOverlapsRange(raw, range) {
        if (!raw || typeof raw !== 'object' || !raw.start) return false;
        if (raw.start.date) {
            const start = parseEventDate(raw.start.date);
            const rawEndKey = raw.end && raw.end.date;
            let end = rawEndKey ? parseEventDate(rawEndKey) : null;
            if (!end || end.getTime() <= start.getTime()) end = addDays(start, 1);
            return start <= range.end && end > range.start;
        }
        const startVal = raw.start.dateTime;
        if (!startVal) return false;
        const endVal = (raw.end && (raw.end.dateTime || raw.end.date)) || startVal;
        const start = parseEventDate(startVal);
        const end = parseEventDate(endVal);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
        return start <= range.end && end >= range.start;
    }

    function normalizeEvents(rawList) {
        const metaById = new Map();
        for (const cal of calendars) {
            metaById.set(cal.id, {
                id: cal.id,
                summary: cal.summary,
                name: cal.summary,
                color: cal.backgroundColor || cal.color || null,
                backgroundColor: cal.backgroundColor || null,
                editable: cal.editable !== false,
                isLocal: cal.id === LOCAL_CALENDAR_ID
            });
        }
        return rawList
            .filter((raw) => raw && typeof raw === 'object')
            .map((raw) => {
                const meta = metaById.get(raw.calendarId) || {
                    id: raw.calendarId || (raw.isLocal ? LOCAL_CALENDAR_ID : undefined),
                    summary: raw.calendarName || '',
                    name: raw.calendarName || '',
                    color: raw.calendarColor || null,
                    editable: true,
                    isLocal: raw.calendarId === LOCAL_CALENDAR_ID || raw.isLocal === true
                };
                return normalizeEvent(raw, meta);
            });
    }

    // ── Caricamento eventi (Locale + Google con cache) ──
    async function loadEvents() {
        const requestId = ++loadRequestId;
        const range = getViewDateRange(currentView, currentDate);

        const activeIds = calendars
            .filter((cal) => activeCalendars === null || activeCalendars.includes(cal.id))
            .map((cal) => cal.id);
        const googleActiveIds = activeIds.filter((id) => id !== LOCAL_CALENDAR_ID);

        // 1. Eventi locali (sincroni)
        const localRaw = activeIds.includes(LOCAL_CALENDAR_ID)
            ? loadLocalEvents()
                .filter((item) => item && typeof item === 'object')
                .map((item) => ({
                    ...item,
                    calendarId: LOCAL_CALENDAR_ID,
                    calendarName: item.calendarName || LOCAL_CALENDAR.summary,
                    calendarColor: LOCAL_CALENDAR.backgroundColor
                }))
                .filter((item) => rawEventOverlapsRange(item, range))
            : [];

        // 2. Cache Google per il periodo corrente (visibile subito / in emergenza)
        const cachedGoogleRaw = getCachedGoogleEvents(googleActiveIds, range);
        normalizedEvents = normalizeEvents(localRaw.concat(cachedGoogleRaw));

        const connected = isGoogleCalendarConnected();
        if (googleActiveIds.length > 0 && connected) {
            googleLoading = true;
            googleState.status = 'syncing';
            googleState.message = '';
            googleState.action = null;
            renderSyncStatus();
            renderCalendar();

            const token = await getValidToken();
            if (requestId !== loadRequestId) return;
            if (!token) {
                googleLoading = false;
                renderSyncStatus();
                renderCalendar();
                return;
            }

            const results = await Promise.allSettled(
                googleActiveIds.map((id) => fetchEventsForCalendar(id, range.start, range.end))
            );
            if (requestId !== loadRequestId) return;
            googleLoading = false;

            const fetched = [];
            let hadFailure = false;
            results.forEach((result, index) => {
                const calendarId = googleActiveIds[index];
                if (result.status === 'fulfilled') {
                    const events = Array.isArray(result.value) ? result.value : [];
                    cacheGoogleEvents(calendarId, range, events);
                    fetched.push(...events);
                } else {
                    hadFailure = true;
                }
            });

            if (hadFailure) {
                normalizedEvents = normalizeEvents(localRaw.concat(getCachedGoogleEvents(googleActiveIds, range)));
                if (googleState.status !== 'error' || !googleState.message) {
                    setGoogleState('error', 'Errore durante il caricamento degli eventi da Google Calendar.');
                }
                renderSyncStatus();
                renderCalendar();
                return;
            }

            normalizedEvents = normalizeEvents(localRaw.concat(fetched));
            showSuccessBanner();
            renderCalendar();
            return;
        }

        // 3. Nessuna richiesta Google (non connesso o nessun calendario Google attivo)
        googleLoading = false;
        if (!connected) {
            if (googleState.status !== 'error') setGoogleState('disconnected', '');
        } else if (googleState.status === 'syncing') {
            googleState.status = 'connected';
            googleState.message = '';
            googleState.action = null;
        }
        renderSyncStatus();
        renderCalendar();
    }

    function showSuccessBanner() {
        if (successBannerTimer) {
            clearTimeout(successBannerTimer);
            successBannerTimer = null;
        }
        googleState.status = 'success';
        googleState.message = '';
        googleState.action = null;
        renderSyncStatus();
        successBannerTimer = setTimeout(() => {
            successBannerTimer = null;
            if (googleState.status === 'success') {
                googleState.status = 'connected';
                renderSyncStatus();
            }
        }, 3000);
    }

    // ── Banner di stato ──
    function hideSyncBanner() {
        if (!syncBanner) return;
        syncBanner.hidden = true;
        syncBanner.replaceChildren();
        syncBanner.className = 'ui-notice calendar-sync-banner';
        syncBanner.setAttribute('role', 'status');
        syncBanner.removeAttribute('title');
    }

    function buildSyncBanner(variant, text, options = {}) {
        if (!syncBanner) return;
        const children = [];
        if (options.spinner) {
            const spinner = document.createElement('span');
            spinner.className = 'ui-spinner';
            spinner.setAttribute('aria-hidden', 'true');
            children.push(spinner);
        } else if (options.icon) {
            const icon = createSvgIcon(options.icon);
            icon.classList.add('ui-notice__icon');
            children.push(icon);
        }
        const textEl = document.createElement('span');
        textEl.className = 'ui-notice__text';
        textEl.textContent = text;
        children.push(textEl);

        if (options.action && options.actionLabel) {
            const actionBtn = document.createElement('button');
            actionBtn.type = 'button';
            actionBtn.className = 'ui-notice-action';
            actionBtn.textContent = options.actionLabel;
            actionBtn.addEventListener('click', () => handleNoticeAction(options.action));
            children.push(actionBtn);
        }

        syncBanner.className = `ui-notice ui-notice-${variant} calendar-sync-banner`;
        syncBanner.replaceChildren(...children);
        syncBanner.hidden = false;
        syncBanner.setAttribute('role', options.role || 'status');
        if (options.title) {
            syncBanner.title = options.title;
        } else {
            syncBanner.removeAttribute('title');
        }
    }

    function formatCacheTimestamp() {
        if (!googleCache || !googleCache.updatedAt) return '';
        try {
            return new Intl.DateTimeFormat('it-IT', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit'
            }).format(new Date(googleCache.updatedAt));
        } catch (_err) {
            return '';
        }
    }

    function renderSyncStatus() {
        if (!syncBanner) return;

        if (googleLoading || googleState.status === 'syncing') {
            buildSyncBanner('info', 'Sincronizzazione in corso…', { spinner: true, role: 'status' });
            return;
        }

        if (googleState.status === 'error' && googleState.message) {
            const connected = isGoogleCalendarConnected();
            const action = googleState.action || (connected ? 'retry' : 'connect');
            const actionLabel = action === 'connect' ? 'Connetti' : 'Riprova';
            if (hasCacheForCurrentView()) {
                const ts = formatCacheTimestamp();
                const text = ts
                    ? `Dati non aggiornati. Ultimo aggiornamento: ${ts}.`
                    : 'Dati non aggiornati.';
                buildSyncBanner('warning', text, {
                    icon: 'warning',
                    action,
                    actionLabel,
                    role: 'status',
                    title: googleState.message
                });
                return;
            }
            if (normalizedEvents.length > 0) {
                buildSyncBanner('danger', googleState.message, {
                    icon: 'x',
                    action,
                    actionLabel,
                    role: 'alert'
                });
                return;
            }
            hideSyncBanner();
            return;
        }

        if (googleState.status === 'success') {
            buildSyncBanner('success', 'Aggiornato', { icon: 'check', role: 'status' });
            return;
        }

        hideSyncBanner();
    }

    async function retryCalendarLoad() {
        if (isGoogleCalendarConnected() && calendars.length > 1) {
            await loadEvents();
        } else {
            await initCalendar();
        }
    }

    function handleNoticeAction(action) {
        if (action === 'connect') {
            void connectGoogle();
            return;
        }
        void retryCalendarLoad();
    }

    // ── Dropdown calendari ──
    function isDropdownOpen() {
        return Boolean(calendarListEl && !calendarListEl.hidden);
    }

    function openDropdown() {
        if (!calendarListEl || !toggleDropdownBtn) return;
        calendarListEl.hidden = false;
        toggleDropdownBtn.setAttribute('aria-expanded', 'true');
    }

    function closeDropdown({ restoreFocus = false } = {}) {
        if (!calendarListEl || !toggleDropdownBtn) return;
        const wasOpen = !calendarListEl.hidden;
        calendarListEl.hidden = true;
        toggleDropdownBtn.setAttribute('aria-expanded', 'false');
        if (restoreFocus && wasOpen) toggleDropdownBtn.focus();
    }

    function renderSidebar() {
        if (!calendarListEl) return;
        calendarListEl.replaceChildren();

        calendars.forEach((cal) => {
            const isChecked = activeCalendars === null || activeCalendars.includes(cal.id);
            const color = cal.backgroundColor || cal.color || (cal.id === LOCAL_CALENDAR_ID ? LOCAL_CALENDAR.backgroundColor : '');

            const item = document.createElement('label');
            item.className = 'ui-checkbox cal-dropdown-item';
            if (color) item.style.setProperty('--event-color', color);

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'ui-checkbox__input';
            checkbox.checked = isChecked;
            checkbox.addEventListener('change', () => {
                if (activeCalendars === null) {
                    activeCalendars = calendars.map((c) => c.id);
                }
                if (checkbox.checked) {
                    if (!activeCalendars.includes(cal.id)) activeCalendars.push(cal.id);
                } else {
                    activeCalendars = activeCalendars.filter((id) => id !== cal.id);
                }
                persistActiveCalendars();
                void loadEvents();
            });

            const box = document.createElement('span');
            box.className = 'ui-checkbox__box';
            box.setAttribute('aria-hidden', 'true');

            const name = document.createElement('span');
            name.className = 'cal-dropdown-item__text';
            name.textContent = cal.summary;
            name.title = cal.summary;

            item.append(checkbox, box, name);
            calendarListEl.appendChild(item);
        });

        const divider = document.createElement('div');
        divider.className = 'cal-dropdown-divider';
        divider.setAttribute('aria-hidden', 'true');
        calendarListEl.appendChild(divider);

        if (isGoogleCalendarConnected()) {
            const disconnectBtn = document.createElement('button');
            disconnectBtn.type = 'button';
            disconnectBtn.className = 'cal-dropdown-action cal-dropdown-action--disconnect';
            disconnectBtn.textContent = 'Disconnetti Google';
            disconnectBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirm('Sei sicuro di voler scollegare il tuo account Google Calendar?')) {
                    closeDropdown();
                    void googleLogout();
                }
            });
            calendarListEl.appendChild(disconnectBtn);
        } else {
            const connectBtn = document.createElement('button');
            connectBtn.type = 'button';
            connectBtn.className = 'cal-dropdown-action';
            connectBtn.textContent = 'Connetti Google Calendar';
            connectBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeDropdown();
                void connectGoogle();
            });
            calendarListEl.appendChild(connectBtn);
        }
    }

    function updateEventCalendarSelect() {
        if (!calendarSelectEl) return;
        const previous = calendarSelectEl.value;
        calendarSelectEl.replaceChildren();
        calendars.forEach((cal) => {
            const option = document.createElement('option');
            option.value = cal.id;
            option.textContent = cal.summary;
            calendarSelectEl.appendChild(option);
        });
        if (previous && calendars.some((cal) => cal.id === previous)) {
            calendarSelectEl.value = previous;
        }
    }

    // ── Helpers eventi / date ──
    function getEventDayBounds(event) {
        if (event.allDay) {
            const startKey = event.rawStart || formatDateKey(event.start);
            const startDate = parseEventDate(startKey);
            let endKey = event.rawEnd;
            if (!endKey || endKey <= startKey) {
                endKey = formatDateKey(addDays(startDate, 1));
            }
            const endExclusive = parseEventDate(endKey);
            const lastDate = addDays(endExclusive, -1);
            return { startDate, lastDate };
        }
        const startDate = startOfDay(event.start);
        const endMinus = new Date(Math.max(event.start.getTime(), event.end.getTime() - 1));
        const lastDate = startOfDay(endMinus);
        return { startDate, lastDate };
    }

    function isMultiDayEvent(event) {
        const { startDate, lastDate } = getEventDayBounds(event);
        return !isSameDay(startDate, lastDate);
    }

    function getMonthMultiClass(event, date) {
        const { startDate, lastDate } = getEventDayBounds(event);
        if (isSameDay(startDate, lastDate)) return null;
        const day = startOfDay(date);
        if (isSameDay(day, startDate)) return 'cal-event--multi-start';
        if (isSameDay(day, lastDate)) return 'cal-event--multi-end';
        if (day > startDate && day < lastDate) return 'cal-event--multi-middle';
        return null;
    }

    function buildEventAriaLabel(event) {
        const title = event.title || '(Senza Titolo)';
        const calName = event.calendarName || (event.isLocal ? LOCAL_CALENDAR.summary : '');
        const calSuffix = calName ? `, ${calName}` : '';
        if (event.allDay) {
            const descriptor = isMultiDayEvent(event) ? 'evento di più giorni' : 'tutto il giorno';
            return `${title}, ${descriptor}${calSuffix}`;
        }
        return `${title}, dalle ${formatTime(event.start)} alle ${formatTime(event.end)}${calSuffix}`;
    }

    function createEventButton(event, options = {}) {
        const { variant = 'timed', multiClass = null, layout = null } = options;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cal-event';
        if (event.color) btn.style.setProperty('--event-color', event.color);

        if (variant === 'all-day') btn.classList.add('cal-event--all-day');
        if (variant === 'month') btn.classList.add('cal-event--month');
        if (multiClass) {
            btn.classList.add('cal-event--multi', multiClass);
        }

        const durationMinutes = Math.max(0, (event.end.getTime() - event.start.getTime()) / 60000);
        let isShort = false;
        let isTiny = false;

        if (variant === 'timed') {
            if (durationMinutes > 0 && durationMinutes < 15) {
                isTiny = true;
                btn.classList.add('cal-event--tiny');
            } else if (durationMinutes > 0 && durationMinutes < 30) {
                isShort = true;
                btn.classList.add('cal-event--short');
            }
            if (layout) {
                btn.style.setProperty('--event-top', `${layout.topPct}%`);
                btn.style.setProperty('--event-height', `${layout.heightPct}%`);
                btn.style.setProperty('--event-left', `${layout.leftPct}%`);
                btn.style.setProperty('--event-width', `${layout.widthPct}%`);
            }
        }

        const titleSpan = document.createElement('span');
        titleSpan.className = 'cal-event__title';
        titleSpan.textContent = event.title || '(Senza Titolo)';
        btn.appendChild(titleSpan);

        if (variant === 'timed') {
            const timeSpan = document.createElement('span');
            timeSpan.className = 'cal-event__time';
            if (isShort || isTiny) {
                timeSpan.textContent = formatTime(event.start);
            } else {
                timeSpan.textContent = `${formatTime(event.start)}–${formatTime(event.end)}`;
            }
            btn.appendChild(timeSpan);
        }

        btn.setAttribute('aria-label', buildEventAriaLabel(event));

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            openEventDetailModal(event, btn);
        });
        btn.addEventListener('mouseenter', () => showEventTooltip(event, btn));
        btn.addEventListener('mouseleave', hideEventTooltip);
        btn.addEventListener('focus', () => showEventTooltip(event, btn));
        btn.addEventListener('blur', hideEventTooltip);

        return btn;
    }

    // ── Riga all-day (settimana / giorno) ──
    function buildAllDayEntriesByDay(days, weekStart) {
        const entries = days.map(() => []);
        const weekDays = getWeekDays(weekStart);
        const colToDayIndex = new Map();
        days.forEach((day, idx) => {
            const col = weekDays.findIndex((weekDay) => isSameDay(weekDay, day));
            if (col >= 0) colToDayIndex.set(col, idx);
        });

        const segments = layoutAllDaySegments(normalizedEvents, weekStart);
        for (const segment of segments) {
            const isMultiSegment = segment.span > 1 || segment.continuesBefore || segment.continuesAfter;
            for (let offset = 0; offset < segment.span; offset++) {
                const col = segment.startCol + offset;
                const dayIndex = colToDayIndex.get(col);
                if (dayIndex === undefined) continue;
                let multiClass = null;
                if (isMultiSegment) {
                    if (offset === 0 && !segment.continuesBefore) {
                        multiClass = 'cal-event--multi-start';
                    } else if (offset === segment.span - 1 && !segment.continuesAfter) {
                        multiClass = 'cal-event--multi-end';
                    } else {
                        multiClass = 'cal-event--multi-middle';
                    }
                }
                entries[dayIndex].push({
                    event: segment.event,
                    row: segment.row,
                    multiClass
                });
            }
        }

        entries.forEach((list) => {
            list.sort((a, b) => {
                if (a.row !== b.row) return a.row - b.row;
                return a.event.start.getTime() - b.event.start.getTime();
            });
        });
        return entries;
    }

    function buildAllDayRow(days, entriesByDay) {
        let expanded = false;
        const row = document.createElement('div');
        row.className = 'cal-allday-row';

        const renderContent = () => {
            row.replaceChildren();
            row.classList.toggle('is-expanded', expanded);

            const label = document.createElement('div');
            label.className = 'cal-allday-label';
            label.appendChild(createSvgIcon('clock'));
            const srLabel = document.createElement('span');
            srLabel.className = 'sr-only';
            srLabel.textContent = 'Tutto il giorno';
            label.appendChild(srLabel);
            row.appendChild(label);

            days.forEach((day, dayIndex) => {
                const cell = document.createElement('div');
                cell.className = 'cal-allday-cell';
                const entries = entriesByDay[dayIndex] || [];
                const visible = expanded ? entries : entries.slice(0, 2);

                for (const entry of visible) {
                    const chip = createEventButton(entry.event, {
                        variant: 'all-day',
                        multiClass: entry.multiClass
                    });
                    cell.appendChild(chip);
                }

                if (!expanded && entries.length > 2) {
                    const hiddenCount = entries.length - 2;
                    const moreBtn = document.createElement('button');
                    moreBtn.type = 'button';
                    moreBtn.className = 'cal-allday-more';
                    moreBtn.textContent = `+${hiddenCount} ${hiddenCount === 1 ? 'altro' : 'altri'}`;
                    moreBtn.setAttribute('aria-label', `Mostra altri ${hiddenCount} ${hiddenCount === 1 ? 'evento' : 'eventi'} tutto il giorno`);
                    moreBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        expanded = true;
                        renderContent();
                    });
                    cell.appendChild(moreBtn);
                }

                cell.addEventListener('click', (e) => {
                    if (e.target.closest('.cal-event') || e.target.closest('.cal-allday-more')) return;
                    openAddEventModalWithDate(new Date(day));
                });

                row.appendChild(cell);
            });
        };

        renderContent();
        return row;
    }

    // ── Viste Giorno / Settimana ──
    function renderDayOrWeekView(mode) {
        if (!viewContainer) return;
        const isWeek = mode === 'week';
        const days = isWeek ? getWeekDays(currentDate) : [startOfDay(currentDate)];
        const weekStart = isWeek ? days[0] : startOfWeek(days[0]);
        const now = new Date();

        const root = document.createElement('div');
        root.className = isWeek ? 'cal-week' : 'cal-day';

        const scroll = document.createElement('div');
        scroll.className = 'cal-scroll ui-scrollable';
        const inner = document.createElement('div');
        inner.className = 'cal-scroll-inner';

        // Header giorni
        const dayHeader = document.createElement('div');
        dayHeader.className = 'cal-day-header';
        const gutter = document.createElement('div');
        gutter.className = 'cal-head-gutter';
        gutter.setAttribute('aria-hidden', 'true');
        dayHeader.appendChild(gutter);

        days.forEach((day) => {
            const head = document.createElement('div');
            head.className = 'cal-day-head';
            if (isSameDay(day, now)) head.classList.add('is-today');
            const name = document.createElement('span');
            name.className = 'cal-day-name';
            if (isWeek) {
                name.textContent = WEEKDAY_SHORT[(day.getDay() + 6) % 7];
            } else {
                name.textContent = capitalize(day.toLocaleDateString('it-IT', { weekday: 'long' }));
            }
            const num = document.createElement('span');
            num.className = 'cal-day-num';
            num.textContent = String(day.getDate());
            head.append(name, num);
            dayHeader.appendChild(head);
        });
        inner.appendChild(dayHeader);

        // Riga all-day
        const allDayEntries = buildAllDayEntriesByDay(days, weekStart);
        inner.appendChild(buildAllDayRow(days, allDayEntries));

        // Griglia oraria
        const timeGrid = document.createElement('div');
        timeGrid.className = 'cal-time-grid';
        const timeGutter = document.createElement('div');
        timeGutter.className = 'cal-time-gutter';
        timeGutter.setAttribute('aria-hidden', 'true');
        for (let hour = 0; hour < 24; hour++) {
            const hourRow = document.createElement('div');
            hourRow.className = 'cal-hour-row';
            hourRow.textContent = `${String(hour).padStart(2, '0')}:00`;
            timeGutter.appendChild(hourRow);
        }
        timeGrid.appendChild(timeGutter);

        days.forEach((day) => {
            const col = document.createElement('div');
            col.className = 'cal-day-col';
            const isToday = isSameDay(day, now);
            if (isToday) {
                col.classList.add('is-today');
                const nowLine = document.createElement('div');
                nowLine.className = 'cal-now-line';
                nowLine.setAttribute('aria-hidden', 'true');
                const nowMinutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
                nowLine.style.setProperty('--now-top', `${((nowMinutes / 1440) * 100).toFixed(2)}%`);
                col.appendChild(nowLine);
            }

            const dayEvents = eventsForDay(normalizedEvents, day);
            const timedEvents = dayEvents.filter((event) => !event.allDay);
            const dayStart = startOfDay(day);
            const dayEnd = addDays(dayStart, 1);
            const timedLayouts = layoutTimedEvents(timedEvents, dayStart, dayEnd);
            for (const layout of timedLayouts) {
                const btn = createEventButton(layout.event, { variant: 'timed', layout });
                col.appendChild(btn);
            }

            if (!isWeek && dayEvents.length === 0) {
                const hint = document.createElement('div');
                hint.className = 'cal-empty-hint';
                hint.textContent = 'Nessun evento. Usa + per aggiungerne uno.';
                col.appendChild(hint);
            }

            col.addEventListener('click', (e) => {
                if (e.target.closest('.cal-event')) return;
                const rect = col.getBoundingClientRect();
                const ratio = rect.height > 0
                    ? Math.min(0.9999, Math.max(0, (e.clientY - rect.top) / rect.height))
                    : 0;
                const hour = Math.min(23, Math.max(0, Math.floor(ratio * 24)));
                openAddEventModalWithDate(new Date(day), hour);
            });

            timeGrid.appendChild(col);
        });

        inner.appendChild(timeGrid);
        scroll.appendChild(inner);
        root.appendChild(scroll);
        viewContainer.replaceChildren(root);

        // Auto-scroll alle 08:00 (--cal-hour-h = 40px) dopo il layout della vista
        setTimeout(() => {
            if (!scroll.isConnected) return;
            const maxScroll = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
            scroll.scrollTop = Math.min(8 * 40, maxScroll);
        }, 50);
    }

    // ── Vista Mese ──
    function createMonthMoreButton(hiddenCount, date) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cal-more-btn';
        const dayLabel = date.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
        btn.setAttribute('aria-label', `Altri ${hiddenCount} ${hiddenCount === 1 ? 'evento' : 'eventi'} il ${dayLabel}`);

        const full = document.createElement('span');
        full.className = 'cal-more__full';
        full.setAttribute('aria-hidden', 'true');
        full.textContent = `+${hiddenCount} ${hiddenCount === 1 ? 'altro' : 'altri'}`;

        const short = document.createElement('span');
        short.className = 'cal-more__short';
        short.setAttribute('aria-hidden', 'true');
        short.textContent = `+${hiddenCount}`;

        btn.append(full, short);
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            currentDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
            setView('day');
        });
        return btn;
    }

    function fitMonthCell(record) {
        const { wrapper, date } = record;
        const pills = Array.from(wrapper.querySelectorAll('.cal-event'));
        if (pills.length === 0) return;
        const total = pills.length;
        let shown = Math.min(3, total);
        let moreBtn = null;
        const available = wrapper.clientHeight;

        if (available > 0) {
            const gap = parseFloat(getComputedStyle(wrapper).rowGap) || 4;
            const heights = pills.map((pill) => pill.offsetHeight || 20);
            const ensureMore = () => {
                if (!moreBtn) {
                    moreBtn = createMonthMoreButton(1, date);
                    wrapper.appendChild(moreBtn);
                }
                return moreBtn.offsetHeight || 20;
            };
            const fits = (count, moreHeight) => {
                const pillsHeight = heights.slice(0, count).reduce((sum, h) => sum + h, 0)
                    + gap * Math.max(0, count - 1);
                return pillsHeight + moreHeight <= available;
            };

            if (total > shown) {
                const moreH = gap + ensureMore();
                while (shown > 1 && !fits(shown, moreH)) shown--;
            } else if (!fits(shown, 0)) {
                shown = Math.max(1, shown - 1);
                const moreH = gap + ensureMore();
                while (shown > 1 && !fits(shown, moreH)) shown--;
            }
        }

        const hiddenCount = total - shown;
        for (let i = shown; i < total; i++) {
            pills[i].remove();
        }
        if (hiddenCount > 0) {
            if (moreBtn) moreBtn.remove();
            wrapper.appendChild(createMonthMoreButton(hiddenCount, date));
        } else if (moreBtn) {
            moreBtn.remove();
        }
    }

    function renderMonthView() {
        if (!viewContainer) return;
        const now = new Date();
        const cells = getMonthGrid(currentDate, now);

        const root = document.createElement('div');
        root.className = 'cal-month';

        const head = document.createElement('div');
        head.className = 'cal-month-head';
        head.setAttribute('aria-hidden', 'true');
        WEEKDAY_SHORT.forEach((name) => {
            const weekday = document.createElement('div');
            weekday.className = 'cal-weekday';
            weekday.textContent = name;
            head.appendChild(weekday);
        });
        root.appendChild(head);

        const grid = document.createElement('div');
        grid.className = 'cal-month-grid';
        const fitRecords = [];

        cells.forEach((cellInfo) => {
            const cellDate = cellInfo.date;
            const cell = document.createElement('div');
            cell.className = 'cal-month-cell';
            if (!cellInfo.inMonth) cell.classList.add('is-outside');
            if (cellInfo.isToday) cell.classList.add('is-today');

            const num = document.createElement('span');
            num.className = 'cal-month-num';
            num.textContent = String(cellDate.getDate());
            cell.appendChild(num);

            const wrapper = document.createElement('div');
            wrapper.className = 'cal-month-events';
            const dayEvents = eventsForDay(normalizedEvents, cellDate);
            dayEvents.forEach((event) => {
                const multiClass = getMonthMultiClass(event, cellDate);
                const pill = createEventButton(event, { variant: 'month', multiClass });
                wrapper.appendChild(pill);
            });
            cell.appendChild(wrapper);

            if (dayEvents.length > 0) {
                fitRecords.push({ wrapper, date: cellDate });
            }

            cell.addEventListener('click', (e) => {
                if (e.target.closest('.cal-event') || e.target.closest('.cal-more-btn')) return;
                openAddEventModalWithDate(new Date(cellDate));
            });

            grid.appendChild(cell);
        });

        root.appendChild(grid);
        viewContainer.replaceChildren(root);

        // Misura dopo l'inserimento nel DOM per mostrare +N solo quando serve.
        fitRecords.forEach(fitMonthCell);
    }

    // ── Stati contenitore viste ──
    function renderSkeleton() {
        if (!viewContainer) return;
        const skeleton = document.createElement('div');
        skeleton.className = 'cal-skeleton';
        const sr = document.createElement('span');
        sr.className = 'sr-only';
        sr.textContent = 'Caricamento calendario…';
        skeleton.appendChild(sr);

        const line = document.createElement('div');
        line.className = 'ui-skeleton ui-skeleton-line';
        line.setAttribute('aria-hidden', 'true');
        skeleton.appendChild(line);

        const grid = document.createElement('div');
        grid.className = 'cal-skeleton-grid';
        grid.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 14; i++) {
            const block = document.createElement('div');
            block.className = 'ui-skeleton ui-skeleton-block';
            grid.appendChild(block);
        }
        skeleton.appendChild(grid);
        viewContainer.replaceChildren(skeleton);
    }

    function renderErrorState() {
        if (!viewContainer) return;
        const state = document.createElement('div');
        state.className = 'ui-empty-state ui-empty-state--error';

        const icon = createSvgIcon('warning');
        icon.classList.add('ui-empty-state__icon');
        state.appendChild(icon);

        const title = document.createElement('h3');
        title.className = 'ui-empty-state__title';
        title.textContent = 'Impossibile caricare il calendario';
        state.appendChild(title);

        const text = document.createElement('p');
        text.className = 'ui-empty-state__text';
        text.textContent = 'Controlla la connessione e riprova. Nessun dato in cache è disponibile per questo periodo.';
        state.appendChild(text);

        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'ui-btn ui-btn--secondary ui-empty-state__action';
        retry.textContent = 'Riprova';
        retry.addEventListener('click', () => {
            if (!isGoogleCalendarConnected()) {
                void connectGoogle();
            } else {
                void retryCalendarLoad();
            }
        });
        state.appendChild(retry);

        viewContainer.replaceChildren(state);
    }

    // ── Header / Rendering ──
    function renderHeader() {
        if (calendarTitle) {
            calendarTitle.textContent = formatDateRangeLabel(currentView, currentDate);
        }
        if (viewSwitch) {
            viewSwitch.setAttribute('data-active-view', currentView);
        }
        viewButtons.forEach((btn) => {
            const isActive = btn.getAttribute('data-view') === currentView;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
            btn.tabIndex = isActive ? 0 : -1;
        });
        if (appContainer) appContainer.setAttribute('data-view', currentView);
    }

    function renderCalendar() {
        if (!viewContainer) return;
        renderHeader();

        if (googleLoading && normalizedEvents.length === 0) {
            renderSkeleton();
            return;
        }
        if (googleState.status === 'error' && !hasCacheForCurrentView() && normalizedEvents.length === 0) {
            renderErrorState();
            return;
        }

        if (currentView === 'day') {
            renderDayOrWeekView('day');
        } else if (currentView === 'week') {
            renderDayOrWeekView('week');
        } else {
            renderMonthView();
        }
    }

    // ── Navigazione e cambio vista ──
    function setView(view) {
        if (!isValidView(view)) return;
        currentView = view;
        persistCurrentView(view);
        renderHeader();
        void loadEvents();
    }

    function navigate(direction) {
        if (currentView === 'day') {
            currentDate = addDays(currentDate, direction);
        } else if (currentView === 'week') {
            currentDate = addDays(currentDate, direction * 7);
        } else if (currentView === 'month') {
            const targetMonth = currentDate.getMonth() + direction;
            const targetDay = currentDate.getDate();
            const base = new Date(currentDate.getFullYear(), targetMonth, 1,
                currentDate.getHours(), currentDate.getMinutes(), currentDate.getSeconds(), currentDate.getMilliseconds());
            const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
            currentDate = new Date(base.getFullYear(), base.getMonth(), Math.min(targetDay, daysInMonth),
                currentDate.getHours(), currentDate.getMinutes(), currentDate.getSeconds(), currentDate.getMilliseconds());
        }
        void loadEvents();
    }

    if (prevBtn) prevBtn.addEventListener('click', () => navigate(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => navigate(1));
    if (todayBtn) {
        todayBtn.addEventListener('click', () => {
            currentDate = new Date();
            void loadEvents();
        });
    }

    viewButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const view = btn.getAttribute('data-view');
            if (view === currentView) return;
            setView(view);
        });
    });

    if (viewSwitch) {
        viewSwitch.addEventListener('keydown', (e) => {
            const handled = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
            if (!handled.includes(e.key)) return;
            e.preventDefault();
            let index = VIEWS.indexOf(currentView);
            if (index < 0) index = 1;
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') index = (index + 1) % VIEWS.length;
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') index = (index - 1 + VIEWS.length) % VIEWS.length;
            else if (e.key === 'Home') index = 0;
            else if (e.key === 'End') index = VIEWS.length - 1;
            const nextView = VIEWS[index];
            if (nextView !== currentView) setView(nextView);
            const target = viewButtons.find((btn) => btn.getAttribute('data-view') === nextView);
            if (target) target.focus();
        });
    }

    // Dropdown: apertura/chiusura, click esterno, Esc con ritorno focus
    if (toggleDropdownBtn && calendarListEl) {
        toggleDropdownBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (isDropdownOpen()) closeDropdown();
            else openDropdown();
        });

        calendarListEl.addEventListener('click', (e) => {
            e.stopPropagation();
        });

        document.addEventListener('click', (e) => {
            if (!isDropdownOpen()) return;
            if (calendarListEl.contains(e.target) || toggleDropdownBtn.contains(e.target)) return;
            closeDropdown();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && isDropdownOpen()) {
                e.preventDefault();
                closeDropdown({ restoreFocus: true });
            }
        });
    }

    // ── Dialog nativi ──
    function openNativeDialog(dialog) {
        if (!dialog || dialog.open) return;
        if (typeof dialog.showModal === 'function') {
            try {
                dialog.showModal();
                return;
            } catch (_err) {
                // fallback sotto
            }
        }
        dialog.setAttribute('open', '');
    }

    function closeNativeDialog(dialog) {
        if (!dialog) return;
        if (typeof dialog.close === 'function' && dialog.open) {
            try {
                dialog.close();
                return;
            } catch (_err) { /* fallback */ }
        }
        dialog.removeAttribute('open');
    }

    function getFocusTrigger() {
        const active = document.activeElement;
        if (active && active !== document.body && active !== document.documentElement) {
            return active;
        }
        return null;
    }

    function restoreFocus(trigger, fallback) {
        const target = (trigger && trigger.isConnected && !trigger.disabled) ? trigger : fallback;
        if (target && typeof target.focus === 'function') {
            try {
                target.focus({ preventScroll: true });
            } catch (_err) {
                target.focus();
            }
        }
    }

    // ── Nuovo evento ──
    let eventModalOpen = false;
    let eventModalTrigger = null;

    function clearFormErrors() {
        if (eventEndTimeInput) {
            eventEndTimeInput.removeAttribute('aria-invalid');
            eventEndTimeInput.removeAttribute('aria-describedby');
        }
        if (eventEndTimeError) {
            eventEndTimeError.textContent = '';
            eventEndTimeError.hidden = true;
        }
        if (eventTitleInput) {
            eventTitleInput.removeAttribute('aria-invalid');
        }
    }

    function showEndTimeError(message) {
        clearFormErrors();
        if (eventEndTimeInput) {
            eventEndTimeInput.setAttribute('aria-invalid', 'true');
            eventEndTimeInput.setAttribute('aria-describedby', 'event-end-time-error');
        }
        if (eventEndTimeError) {
            eventEndTimeError.textContent = message;
            eventEndTimeError.hidden = false;
        }
        if (eventEndTimeInput) eventEndTimeInput.focus();
    }

    function openAddEventModalWithDate(targetDate, hour = null) {
        if (!eventModal) return;
        const d = targetDate ? new Date(targetDate) : new Date(currentDate);
        const dateStr = formatDateKey(d);

        if (eventStartDateInput) eventStartDateInput.value = dateStr;
        if (eventEndDateInput) eventEndDateInput.value = dateStr;

        const now = new Date();
        const startHour = Number.isInteger(hour) ? Math.min(23, Math.max(0, hour)) : now.getHours();
        if (startHour >= 23) {
            if (eventStartTimeInput) eventStartTimeInput.value = '23:00';
            if (eventEndTimeInput) eventEndTimeInput.value = '23:59';
        } else {
            if (eventStartTimeInput) eventStartTimeInput.value = `${String(startHour).padStart(2, '0')}:00`;
            if (eventEndTimeInput) eventEndTimeInput.value = `${String(startHour + 1).padStart(2, '0')}:00`;
        }

        updateEventCalendarSelect();
        clearFormErrors();
        eventModalTrigger = getFocusTrigger() || addBtn;
        eventModalOpen = true;
        openNativeDialog(eventModal);
        if (eventTitleInput) eventTitleInput.focus();
    }

    function handleEventModalClosed() {
        if (!eventModalOpen) return;
        eventModalOpen = false;
        if (eventForm) eventForm.reset();
        clearFormErrors();
        restoreFocus(eventModalTrigger, addBtn);
        eventModalTrigger = null;
    }

    function closeEventModal() {
        if (!eventModal) return;
        closeNativeDialog(eventModal);
        handleEventModalClosed();
    }

    if (addBtn) {
        addBtn.addEventListener('click', () => openAddEventModalWithDate(currentDate));
    }

    if (modalClose) modalClose.addEventListener('click', closeEventModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeEventModal);
    if (eventModal) {
        eventModal.addEventListener('click', (e) => {
            if (e.target === eventModal) closeEventModal();
        });
        eventModal.addEventListener('close', handleEventModalClosed);
    }

    if (eventEndTimeInput) {
        eventEndTimeInput.addEventListener('input', clearFormErrors);
        eventEndTimeInput.addEventListener('change', clearFormErrors);
    }
    if (eventEndDateInput) {
        eventEndDateInput.addEventListener('change', clearFormErrors);
    }
    if (eventTitleInput) {
        eventTitleInput.addEventListener('input', clearFormErrors);
    }

    let isSavingEvent = false;

    if (eventForm) {
        eventForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (isSavingEvent) return;

            const title = eventTitleInput ? eventTitleInput.value.trim() : '';
            if (!title) {
                if (eventTitleInput) {
                    eventTitleInput.value = '';
                    eventTitleInput.setAttribute('aria-invalid', 'true');
                    eventTitleInput.focus();
                    if (typeof eventForm.reportValidity === 'function') eventForm.reportValidity();
                }
                return;
            }

            const startDateVal = eventStartDateInput ? eventStartDateInput.value : '';
            const startTimeVal = eventStartTimeInput ? eventStartTimeInput.value : '';
            const endDateVal = eventEndDateInput ? eventEndDateInput.value : '';
            const endTimeVal = eventEndTimeInput ? eventEndTimeInput.value : '';
            const desc = eventDescriptionInput ? eventDescriptionInput.value.trim() : '';
            const targetCalId = calendarSelectEl && calendarSelectEl.value
                ? calendarSelectEl.value
                : LOCAL_CALENDAR_ID;

            const startDate = new Date(`${startDateVal}T${startTimeVal}`);
            const endDate = new Date(`${endDateVal}T${endTimeVal}`);
            if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
                showEndTimeError("L'ora di fine deve essere successiva all'ora di inizio.");
                return;
            }
            clearFormErrors();

            const newEvent = {
                summary: title,
                description: desc,
                start: { dateTime: startDate.toISOString() },
                end: { dateTime: endDate.toISOString() }
            };

            isSavingEvent = true;
            try {
                await saveNewEvent(newEvent, targetCalId);
            } finally {
                isSavingEvent = false;
            }
        });
    }

    async function saveNewEvent(eventData, targetCalId) {
        if (targetCalId === LOCAL_CALENDAR_ID) {
            const allLocal = loadLocalEvents();
            const newLocalEvent = {
                id: 'local_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
                summary: eventData.summary,
                description: eventData.description || '',
                calendarId: LOCAL_CALENDAR_ID,
                calendarName: LOCAL_CALENDAR.summary,
                calendarColor: LOCAL_CALENDAR.backgroundColor,
                start: eventData.start,
                end: eventData.end
            };
            allLocal.push(newLocalEvent);
            saveLocalEvents(allLocal);

            closeEventModal();
            await loadEvents();
        } else {
            const success = await saveGoogleEvent(targetCalId, eventData);
            if (success) {
                closeEventModal();
                await loadEvents();
            }
        }
    }

    // ── Dettaglio / eliminazione evento ──
    let detailModalOpen = false;
    let detailModalTrigger = null;

    function openEventDetailModal(event, triggerEl) {
        if (!event || !detailModal) return;
        currentSelectedEvent = event;
        hideEventTooltip();

        if (event.color) {
            detailModal.style.setProperty('--event-color', event.color);
        } else {
            detailModal.style.removeProperty('--event-color');
        }

        const start = event.start;
        const end = event.end;

        if (detailTitle) detailTitle.textContent = event.title || '(Senza Titolo)';

        if (detailDate) {
            if (event.allDay) {
                detailDate.textContent = capitalize(formatAllDayRange(start, end, { withYear: true }));
            } else if (isSameDay(start, end)) {
                detailDate.textContent = formatDayTitle(start);
            } else {
                detailDate.textContent = `${formatDayTitle(start)} → ${formatDayTitle(end)}`;
            }
        }

        if (detailTimeRow && detailTime) {
            if (event.allDay) {
                detailTimeRow.hidden = true;
                detailTime.textContent = '';
            } else {
                detailTimeRow.hidden = false;
                detailTime.textContent = `${formatTime(start)}–${formatTime(end)}`;
            }
        }

        if (detailCalendar) {
            detailCalendar.textContent = event.calendarName
                || (event.isLocal ? LOCAL_CALENDAR.summary : 'Google Calendar');
        }

        if (detailDescRow && detailDesc) {
            if (event.description && event.description.trim()) {
                detailDescRow.hidden = false;
                detailDesc.textContent = event.description;
            } else {
                detailDescRow.hidden = true;
                detailDesc.textContent = '';
            }
        }

        detailModalTrigger = triggerEl instanceof HTMLElement ? triggerEl : getFocusTrigger();
        detailModalOpen = true;
        openNativeDialog(detailModal);
        if (detailTitle) {
            detailTitle.setAttribute('tabindex', '-1');
            detailTitle.focus();
        }
    }

    function handleDetailModalClosed() {
        if (!detailModalOpen) return;
        detailModalOpen = false;
        currentSelectedEvent = null;
        restoreFocus(detailModalTrigger, addBtn);
        detailModalTrigger = null;
    }

    function closeDetailModal() {
        if (!detailModal) return;
        closeNativeDialog(detailModal);
        handleDetailModalClosed();
    }

    if (detailClose) detailClose.addEventListener('click', closeDetailModal);
    if (detailCloseBtn) detailCloseBtn.addEventListener('click', closeDetailModal);
    if (detailModal) {
        detailModal.addEventListener('click', (e) => {
            if (e.target === detailModal) closeDetailModal();
        });
        detailModal.addEventListener('close', handleDetailModalClosed);
    }

    if (deleteBtn) {
        deleteBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (!currentSelectedEvent) return;

            const ev = currentSelectedEvent;
            if (ev.calendarId === LOCAL_CALENDAR_ID || ev.isLocal) {
                let allLocal = loadLocalEvents();
                allLocal = allLocal.filter((item) => String(item.id) !== String(ev.id));
                saveLocalEvents(allLocal);
                closeDetailModal();
                await loadEvents();
            } else {
                const success = await deleteGoogleEvent(ev.calendarId, ev.id);
                if (success) {
                    closeDetailModal();
                    await loadEvents();
                }
            }
        });
    }

    // ── Lifecycle ──
    async function initCalendar() {
        renderHeader();

        // 1. Inizializza con Calendario Locale
        calendars = [LOCAL_CALENDAR];

        // 2. Sincronizza con Google Calendar solo se la tab è attiva
        const googleTabActive = isCalendarTabEnabled();
        if (!isGoogleCalendarConnected()) {
            googleLoading = false;
            if (googleState.status !== 'error') setGoogleState('disconnected', '');
        } else if (googleTabActive) {
            const gCals = await fetchCalendars();
            if (Array.isArray(gCals) && gCals.length > 0) {
                calendars = [LOCAL_CALENDAR, ...gCals];
            }
        }

        // 3. Riconcilia la selezione con i calendari effettivamente disponibili.
        if (activeCalendars !== null && (googleTabActive || !isGoogleCalendarConnected())) {
            const available = new Set(calendars.map((c) => c.id));
            const reconciled = activeCalendars.filter((id) => available.has(id));
            if (reconciled.length !== activeCalendars.length) {
                console.warn('[Calendar] Calendari attivi non disponibili, riconcilio:', {
                    salvati: activeCalendars,
                    disponibili: reconciled
                });
                activeCalendars = reconciled;
                persistActiveCalendars();
            }
        }

        // 4. Render dropdown e opzioni form
        renderSidebar();
        updateEventCalendarSelect();

        // 5. Carica e disegna gli eventi
        await loadEvents();
    }

    // ── Sincronizzazione (tick SW + visibilitychange + Web Locks) ──
    let refreshInFlight = false;
    let visibilityListenerBound = false;
    let syncTickListenerBound = false;

    function isCalendarTabEnabled() {
        try {
            const raw = AppStorage.getItem('central_tabs_enabled');
            if (raw === null) return true;
            const tabs = JSON.parse(raw);
            return !Array.isArray(tabs) || tabs.includes('calendar');
        } catch (_err) {
            return true;
        }
    }

    async function refreshGoogleData() {
        if (document.hidden) return;
        if (!isCalendarTabEnabled()) return;
        if (refreshInFlight) return;
        if (!isGoogleCalendarConnected()) return;
        if (getActiveGoogleIds().length === 0) return;

        refreshInFlight = true;
        try {
            const token = await oauth.getAccessToken();
            if (!token) {
                const stillConnected = await oauth.isConnected();
                googleLoading = false;
                setGoogleState(
                    'error',
                    stillConnected
                        ? 'Collegamento a Google Calendar assente o non valido: ricollegati.'
                        : 'Sessione Google scaduta: ricollegati per continuare.',
                    { action: 'connect' }
                );
                renderCalendar();
                return;
            }
            await loadEvents();
        } catch (e) {
            console.error('[Calendar] Auto-refresh fallito:', e);
        } finally {
            refreshInFlight = false;
        }
    }

    async function refreshGoogleDataWithLock() {
        if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
            try {
                await navigator.locks.request('newtab-calendar-sync', { ifAvailable: true }, async (lock) => {
                    if (!lock) return;
                    await refreshGoogleData();
                });
            } catch (err) {
                console.warn('[Calendar] Web Locks non disponibile, proseguo senza lock:', err);
                await refreshGoogleData();
            }
            return;
        }
        await refreshGoogleData();
    }

    function startAutoRefresh() {
        if (!visibilityListenerBound) {
            visibilityListenerBound = true;
            document.addEventListener('visibilitychange', () => {
                if (!document.hidden) {
                    void refreshGoogleDataWithLock();
                }
            });
        }

        if (!syncTickListenerBound
            && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage
            && typeof chrome.runtime.onMessage.addListener === 'function') {
            syncTickListenerBound = true;
            chrome.runtime.onMessage.addListener((message) => {
                if (!message || message.type !== MESSAGE_TYPES.SYNC_TICK) return;
                const providers = message.payload && Array.isArray(message.payload.providers)
                    ? message.payload.providers
                    : [];
                if (!providers.includes('calendar')) return;
                if (document.hidden || !isCalendarTabEnabled()) return;
                refreshGoogleDataWithLock().catch((err) => {
                    console.error('[Calendar] Sync tick fallito:', err);
                });
            });
        }
    }

    // Esponi helper per il logout dal modale impostazioni
    GoogleCalendarActions.logout = googleLogout;
    GoogleCalendarActions.isConnected = isGoogleCalendarConnected;

    // Avvia l'applicazione
    startAutoRefresh();
    void initCalendar();
});
