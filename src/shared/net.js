// AppNet: fetch con timeout uniforme.
// Evita di duplicare AbortController + setTimeout + clearTimeout in ogni componente.
// Il timeout produce un AbortError, così i chiamanti possono distinguerlo da un
// errore di rete con lo stesso controllo già usato (`error.name === 'AbortError'`).
(function () {
    async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        try {
            return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
        } finally {
            clearTimeout(timeoutId);
        }
    }

    window.AppNet = { fetchWithTimeout };
})();
