// AppStorage: livello di storage unificato basato su chrome.storage.local.
//
// Espone la stessa API sincrona di localStorage (getItem/setItem/removeItem/clear/key/length)
// grazie a una cache in memoria precaricata all'avvio. Le scritture aggiornano subito la cache
// e vengono persistite in background (raggruppate in un unico batch per tick).
//
// Avvio dei componenti: usare AppStorage.ready(cb) al posto di
// document.addEventListener('DOMContentLoaded', cb). La callback parte quando il DOM è pronto
// E la cache è caricata; l'ordine di registrazione viene rispettato.
//
// Migrazione: al primo avvio copia tutte le chiavi da localStorage in chrome.storage.local,
// verifica la copia e solo allora rimuove le chiavi migrate da localStorage.
//
// Fallback: se chrome.storage non è disponibile (es. index.html aperto come file), delega
// direttamente a localStorage; in ambienti senza localStorage (service worker) usa la cache.
// Il modulo è sicuro anche nel service worker MV3: non richiede DOM né window.
const INTERNAL_PREFIX = '__appstorage_';
const MIGRATION_FLAG = INTERNAL_PREFIX + 'migrated_v1';

const hasChromeStorage = typeof chrome !== 'undefined'
    && chrome.storage && chrome.storage.local
    && typeof chrome.storage.local.get === 'function';

const cache = new Map();          // chiave -> stringa
let useLegacy = !hasChromeStorage; // true = delega a localStorage (o cache se assente)
const externalListeners = new Set();

function getLegacyStorage() {
    try {
        if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
    } catch (_err) { /* storage non accessibile */ }
    return null;
}

// Coda di scrittura: le modifiche dello stesso tick vengono raggruppate in un batch,
// e i batch vengono eseguiti in sequenza per preservare l'ordine (es. clear() poi set()).
let pendingSets = {};
let pendingRemoves = new Set();
let flushScheduled = false;
let writeChain = Promise.resolve();
const inFlight = new Map();       // chiave -> numero di scritture in corso

function isInternal(key) {
    return typeof key === 'string' && key.startsWith(INTERNAL_PREFIX);
}

function markInFlight(keys, delta) {
    keys.forEach((k) => {
        const n = (inFlight.get(k) || 0) + delta;
        if (n <= 0) inFlight.delete(k); else inFlight.set(k, n);
    });
}

function enqueue(op) {
    writeChain = writeChain.then(op).catch((err) => {
        console.error('[AppStorage] Errore di scrittura:', err);
    });
    return writeChain;
}

function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(flushPending);
}

function flushPending() {
    flushScheduled = false;
    const sets = pendingSets;
    const removes = Array.from(pendingRemoves);
    pendingSets = {};
    pendingRemoves = new Set();

    const setKeys = Object.keys(sets);
    if (setKeys.length === 0 && removes.length === 0) return writeChain;

    const touched = setKeys.concat(removes);
    markInFlight(touched, +1);
    return enqueue(async () => {
        try {
            if (removes.length) await chrome.storage.local.remove(removes);
            if (setKeys.length) await chrome.storage.local.set(sets);
        } finally {
            markInFlight(touched, -1);
        }
    });
}

// ── API pubblica (compatibile con localStorage) ──────────────────────────

function getItem(key) {
    if (useLegacy) {
        const ls = getLegacyStorage();
        if (!ls) {
            key = String(key);
            return cache.has(key) ? cache.get(key) : null;
        }
        return ls.getItem(key);
    }
    key = String(key);
    return cache.has(key) ? cache.get(key) : null;
}

function setItem(key, value) {
    if (useLegacy) {
        const ls = getLegacyStorage();
        if (!ls) {
            key = String(key);
            cache.set(key, String(value));
            return;
        }
        return ls.setItem(key, value);
    }
    key = String(key);
    const str = String(value);
    cache.set(key, str);
    pendingRemoves.delete(key);
    pendingSets[key] = str;
    scheduleFlush();
}

function removeItem(key) {
    if (useLegacy) {
        const ls = getLegacyStorage();
        if (!ls) {
            cache.delete(String(key));
            return;
        }
        return ls.removeItem(key);
    }
    key = String(key);
    cache.delete(key);
    delete pendingSets[key];
    pendingRemoves.add(key);
    scheduleFlush();
}

function clear() {
    if (useLegacy) {
        const ls = getLegacyStorage();
        if (!ls) {
            cache.clear();
            return;
        }
        return ls.clear();
    }
    cache.clear();
    pendingSets = {};
    pendingRemoves = new Set();
    enqueue(async () => {
        await chrome.storage.local.clear();
        // Mantiene il flag: evita di ri-migrare un localStorage ormai vuoto/obsoleto.
        await chrome.storage.local.set({ [MIGRATION_FLAG]: true });
    });
}

function keys() {
    if (useLegacy) {
        const ls = getLegacyStorage();
        if (!ls) return Array.from(cache.keys());
        const out = [];
        for (let i = 0; i < ls.length; i++) out.push(ls.key(i));
        return out;
    }
    return Array.from(cache.keys());
}

function key(index) {
    const k = keys()[index];
    return k === undefined ? null : k;
}

// Legge un valore JSON con fallback: un dato corrotto non deve bloccare
// l'inizializzazione di un intero widget.
function getJSON(key, fallback) {
    try {
        const raw = getItem(key);
        if (raw === null || raw === undefined || raw === '') return fallback;
        const parsed = JSON.parse(raw);
        return parsed === null ? fallback : parsed;
    } catch (err) {
        console.warn(`[AppStorage] Valore non JSON per "${key}", uso il fallback:`, err);
        return fallback;
    }
}

// Restituisce una Promise risolta quando tutte le scritture pendenti sono persistite.
// Da usare prima di window.location.reload() o di una navigazione.
function flush() {
    if (useLegacy) return Promise.resolve();
    flushPending();
    return writeChain;
}

// ── Avvio: migrazione + caricamento cache ────────────────────────────────

function readLegacyLocalStorage() {
    const out = {};
    const ls = getLegacyStorage();
    if (!ls) return out;
    try {
        for (let i = 0; i < ls.length; i++) {
            const k = ls.key(i);
            if (k === null || isInternal(k)) continue;
            const v = ls.getItem(k);
            if (v !== null) out[k] = v;
        }
    } catch (e) {
        console.warn('[AppStorage] localStorage non leggibile:', e);
    }
    return out;
}

async function migrateIfNeeded(stored) {
    if (stored[MIGRATION_FLAG]) return stored;

    const legacy = readLegacyLocalStorage();
    // In caso di conflitto prevalgono i valori già presenti in chrome.storage.
    const toWrite = {};
    Object.keys(legacy).forEach((k) => {
        if (!(k in stored)) toWrite[k] = legacy[k];
    });

    await chrome.storage.local.set(Object.assign({}, toWrite, { [MIGRATION_FLAG]: true }));

    // Verifica la copia prima di rimuovere i dati originali.
    const migratedKeys = Object.keys(toWrite);
    const check = migratedKeys.length ? await chrome.storage.local.get(migratedKeys) : {};
    const verified = migratedKeys.every((k) => check[k] === toWrite[k]);
    if (verified) {
        const ls = getLegacyStorage();
        migratedKeys.forEach((k) => {
            try { if (ls) ls.removeItem(k); } catch (e) { /* ignore */ }
        });
        if (migratedKeys.length) {
            console.info(`[AppStorage] Migrate ${migratedKeys.length} chiavi da localStorage a chrome.storage.local.`);
        }
    } else {
        console.warn('[AppStorage] Verifica migrazione fallita: localStorage conservato come copia di sicurezza.');
    }

    return Object.assign({}, stored, toWrite, { [MIGRATION_FLAG]: true });
}

async function init() {
    if (useLegacy) return;
    try {
        let stored = await chrome.storage.local.get(null);
        stored = await migrateIfNeeded(stored || {});
        Object.keys(stored).forEach((k) => {
            if (isInternal(k)) return;
            const v = stored[k];
            if (v === null || v === undefined) return;
            cache.set(k, typeof v === 'string' ? v : JSON.stringify(v));
        });

        // Sincronizzazione tra più contesti: applica le modifiche fatte altrove (altre
        // schede o service worker), ignorando le chiavi con scritture locali in sospeso.
        if (chrome.storage.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
            chrome.storage.onChanged.addListener((changes, area) => {
                if (area !== 'local') return;
                Object.keys(changes).forEach((k) => {
                    if (isInternal(k) || k in pendingSets || pendingRemoves.has(k) || inFlight.has(k)) return;
                    const { newValue, oldValue } = changes[k];
                    let storedNew = null;
                    if (newValue === undefined || newValue === null) {
                        cache.delete(k);
                    } else {
                        storedNew = typeof newValue === 'string' ? newValue : JSON.stringify(newValue);
                        cache.set(k, storedNew);
                    }
                    const storedOld = oldValue === undefined || oldValue === null
                        ? null
                        : (typeof oldValue === 'string' ? oldValue : JSON.stringify(oldValue));
                    notifyExternal(k, storedNew, storedOld);
                });
            });
        }
    } catch (err) {
        console.error('[AppStorage] chrome.storage non utilizzabile, uso localStorage:', err);
        cache.clear();
        useLegacy = true;
    }
}

// ── ready(): sostituto di DOMContentLoaded che attende anche lo storage ──

const readyQueue = [];
let isReady = false;

function runCallback(cb) {
    try { cb(); } catch (err) { console.error('[AppStorage] Errore in una callback ready():', err); }
}

function notifyExternal(key, newValue, oldValue) {
    for (const listener of Array.from(externalListeners)) {
        try {
            listener(key, newValue, oldValue);
        } catch (err) {
            console.warn('[AppStorage] Errore in listener esterno:', err);
        }
    }
}

// Sottoscrive le modifiche arrivate da altri contesti (altre tab / service worker).
function onExternalChange(listener) {
    if (typeof listener !== 'function') throw new TypeError('Listener non valido');
    externalListeners.add(listener);
    return function unsubscribe() {
        externalListeners.delete(listener);
    };
}

function ready(cb) {
    if (isReady) { queueMicrotask(() => runCallback(cb)); return; }
    readyQueue.push(cb);
}

const domReady = typeof document !== 'undefined'
    ? new Promise((resolve) => {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', resolve, { once: true });
        } else {
            resolve();
        }
    })
    : Promise.resolve();

Promise.all([init(), domReady]).then(() => {
    isReady = true;
    // Esecuzione in ordine di registrazione, come i listener DOMContentLoaded.
    while (readyQueue.length) runCallback(readyQueue.shift());
});

const api = { getItem, setItem, removeItem, clear, key, keys, getJSON, flush, ready, onExternalChange };
Object.defineProperty(api, 'length', { get: () => keys().length });
export const AppStorage = api;
