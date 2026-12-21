import { describe, it, expect, vi } from 'vitest';
import { getCacheEntry, setCacheEntry, isFresh, ageMs } from '../../src/core/cache.js';

function createStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get(key) {
      return map.has(key) ? map.get(key) : null;
    },
    set(key, value) {
      map.set(key, value);
      return value;
    }
  };
}

describe('cache SWR', () => {
  it('getCacheEntry ritorna null per assenza, non-oggetto o ts non numerico', () => {
    const store = createStore({
      valid: { ts: 100, payload: 'ok' },
      stringTs: { ts: '100' },
      noTs: { payload: 1 },
      array: [1, 2],
      nil: null
    });
    expect(getCacheEntry(store, 'valid')).toEqual({ ts: 100, payload: 'ok' });
    expect(getCacheEntry(store, 'stringTs')).toBeNull();
    expect(getCacheEntry(store, 'noTs')).toBeNull();
    expect(getCacheEntry(store, 'array')).toBeNull();
    expect(getCacheEntry(store, 'nil')).toBeNull();
    expect(getCacheEntry(store, 'missing')).toBeNull();
  });

  it('getCacheEntry gestisce errori dello store senza lanciare', () => {
    const store = {
      get() {
        throw new Error('chiave sconosciuta');
      }
    };
    expect(getCacheEntry(store, 'rss_cache_x')).toBeNull();
    expect(getCacheEntry(null, 'x')).toBeNull();
  });

  it('setCacheEntry aggiunge ts e gestisce payload', () => {
    const spy = vi.spyOn(Date, 'now').mockReturnValue(5000);
    try {
      const store = createStore();
      const saved = setCacheEntry(store, 'weather_full_cache', { lat: 1, data: { list: [] } });
      expect(saved).toEqual({ lat: 1, data: { list: [] }, ts: 5000 });
      expect(store.map.get('weather_full_cache')).toEqual({ lat: 1, data: { list: [] }, ts: 5000 });

      const override = setCacheEntry(store, 'other', { ts: 1, items: [1] });
      expect(override).toEqual({ ts: 5000, items: [1] });
    } finally {
      spy.mockRestore();
    }
  });

  it('setCacheEntry non propaga eccezioni dello store', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const store = {
        set() {
          throw new Error('Valore non valido');
        }
      };
      expect(setCacheEntry(store, 'rss_cache_bad', { items: [] })).toBeNull();
      expect(setCacheEntry(null, 'x', {})).toBeNull();
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('isFresh e ageMs distinguono fresh, stale, assente e payload', () => {
    const now = 10_000;
    const entry = { ts: 9_000, data: 'payload' };
    expect(ageMs(entry, now)).toBe(1000);
    expect(ageMs({ ts: now + 500 }, now)).toBe(0);
    expect(ageMs(null, now)).toBe(Infinity);
    expect(ageMs({ ts: 'x' }, now)).toBe(Infinity);

    expect(isFresh(entry, 1000, now)).toBe(true);
    expect(isFresh(entry, 999, now)).toBe(false);
    expect(isFresh(null, 1000, now)).toBe(false);
    expect(isFresh({ ts: 'x' }, 1000, now)).toBe(false);
    expect(isFresh(entry, -1, now)).toBe(false);
    // Il payload non influenza la freschezza.
    expect(isFresh({ ts: 9_000, data: null }, 5000, now)).toBe(true);
  });
});
