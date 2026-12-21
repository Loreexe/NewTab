// Store applicativo tipizzato sopra lo storage raw legacy di AppStorage.
import {
  getKeyDef,
  getDefault,
  listKeys,
  validateValue
} from './schema.js';

function storageKeys(storage) {
  if (typeof storage.keys === 'function') return storage.keys();
  if (typeof storage.key === 'function' && typeof storage.length === 'number') {
    const out = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null && key !== undefined) out.push(key);
    }
    return out;
  }
  return [];
}

function parseStored(def, raw) {
  switch (def.type) {
    case 'boolean': {
      if (typeof raw === 'boolean') return raw;
      if (typeof raw === 'string') {
        const lowered = raw.trim().toLowerCase();
        if (lowered === 'true') return true;
        if (lowered === 'false') return false;
      }
      return undefined;
    }
    case 'number': {
      if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed === '') return undefined;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : undefined;
      }
      return undefined;
    }
    case 'string': {
      if (typeof raw === 'string') return raw;
      if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
      return undefined;
    }
    case 'json': {
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed === '') return undefined;
        try {
          const parsed = JSON.parse(trimmed);
          return parsed === null ? undefined : parsed;
        } catch (_err) {
          return undefined;
        }
      }
      if (raw && typeof raw === 'object') return raw;
      return undefined;
    }
    default:
      return undefined;
  }
}

function serializeValue(def, value) {
  switch (def.type) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      return String(value);
    case 'string':
      return value;
    case 'json':
      return JSON.stringify(value);
    default:
      throw new Error(`Tipo schema non gestito: ${def.type}`);
  }
}

function assertStorage(storage) {
  if (!storage
    || typeof storage.getItem !== 'function'
    || typeof storage.setItem !== 'function'
    || typeof storage.removeItem !== 'function') {
    throw new TypeError('Storage non valido: servono getItem, setItem e removeItem');
  }
}

export function createAppStore(storage) {
  assertStorage(storage);

  const listeners = new Map();

  function notify(key, value) {
    const set = listeners.get(key);
    if (!set || set.size === 0) return;
    for (const listener of Array.from(set)) {
      try {
        listener(value, key);
      } catch (err) {
        console.error(`[AppStore] Errore in listener per "${key}":`, err);
      }
    }
  }

  function get(key) {
    const def = getKeyDef(key);
    if (!def) return undefined;
    const raw = storage.getItem(key);
    if (raw === null || raw === undefined) return getDefault(key);
    const parsed = parseStored(def, raw);
    if (parsed === undefined) return getDefault(key);
    return parsed;
  }

  function set(key, value) {
    const def = getKeyDef(key);
    if (!def) throw new Error(`Chiave sconosciuta: ${key}`);
    const validation = validateValue(key, value);
    if (!validation.ok) {
      throw new Error(`Valore non valido per "${key}": ${validation.error}`);
    }
    const normalized = validation.value;
    storage.setItem(key, serializeValue(def, normalized));
    notify(key, normalized);
    return normalized;
  }

  function remove(key) {
    const def = getKeyDef(key);
    if (!def) throw new Error(`Chiave sconosciuta: ${key}`);
    storage.removeItem(key);
    notify(key, undefined);
  }

  function getAll(prefix = '') {
    const result = {};
    const candidateKeys = new Set(listKeys());
    try {
      for (const key of storageKeys(storage)) {
        if (getKeyDef(key)) candidateKeys.add(key);
      }
    } catch (_err) {
      // Storage senza keys(): restano le chiavi statiche note.
    }
    for (const key of candidateKeys) {
      if (prefix && !key.startsWith(prefix)) continue;
      result[key] = get(key);
    }
    return result;
  }

  function subscribe(key, listener) {
    if (typeof listener !== 'function') throw new TypeError('Listener non valido');
    let set = listeners.get(key);
    if (!set) {
      set = new Set();
      listeners.set(key, set);
    }
    set.add(listener);
    return function unsubscribe() {
      const current = listeners.get(key);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) listeners.delete(key);
    };
  }

  function exportAll() {
    return getAll();
  }

  return { get, set, remove, getAll, subscribe, exportAll };
}

let singletonStore = null;

export function initAppStore(storage) {
  if (singletonStore) return singletonStore;
  singletonStore = createAppStore(storage);
  return singletonStore;
}

export function getAppStore() {
  if (!singletonStore) {
    throw new Error('AppStore non inizializzato: chiamare initAppStore(storage) prima.');
  }
  return singletonStore;
}
