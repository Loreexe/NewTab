// Helper cache SWR sullo store applicativo.
// Le entry di cache sono oggetti `{ ...payload, ts }` con timestamp numerico (ms).
// Gli errori dello store (chiave dinamica non valida, JSON non serializzabile,
// quota, ecc.) non devono mai propagarsi ai chiamanti.

export function getCacheEntry(store, key) {
  if (!store || typeof store.get !== 'function') return null;
  let entry;
  try {
    entry = store.get(key);
  } catch (_err) {
    return null;
  }
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  if (typeof entry.ts !== 'number' || !Number.isFinite(entry.ts)) return null;
  return entry;
}

export function setCacheEntry(store, key, payload) {
  if (!store || typeof store.set !== 'function') return null;
  const base = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const entry = { ...base, ts: Date.now() };
  try {
    store.set(key, entry);
    return entry;
  } catch (err) {
    console.warn(`[cache] Impossibile salvare la cache "${key}":`, err);
    return null;
  }
}

export function ageMs(entry, now = Date.now()) {
  if (!entry || typeof entry !== 'object') return Infinity;
  if (typeof entry.ts !== 'number' || !Number.isFinite(entry.ts)) return Infinity;
  return Math.max(0, now - entry.ts);
}

export function isFresh(entry, maxAgeMs, now = Date.now()) {
  if (!entry || typeof entry !== 'object') return false;
  if (typeof entry.ts !== 'number' || !Number.isFinite(entry.ts)) return false;
  if (typeof maxAgeMs !== 'number' || !Number.isFinite(maxAgeMs) || maxAgeMs < 0) return false;
  return ageMs(entry, now) <= maxAgeMs;
}
