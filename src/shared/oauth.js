// AppOAuth: helper condivisi dai flussi OAuth (Google Calendar, Spotify).
// Centralizza redirect URI e riconoscimento dell'annullamento utente, così i due
// componenti non mantengono copie divergenti della stessa logica.
(function () {
    function getRedirectUri() {
        try {
            if (typeof chrome !== 'undefined' && chrome.identity && chrome.identity.getRedirectURL) {
                return chrome.identity.getRedirectURL();
            }
        } catch (e) { /* ignore */ }
        return '';
    }

    function isUserCancel(message) {
        const lower = String(message || '').toLowerCase();
        return lower.includes('did not approve')
            || lower.includes('access_denied')
            || lower.includes('access denied')
            || lower.includes('user cancel')
            || lower.includes('cancelled')
            || lower.includes('canceled')
            || lower.includes('window closed')
            || lower.includes('popup closed');
    }

    window.AppOAuth = {
        getRedirectUri,
        isUserCancel
    };
})();
