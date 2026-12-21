import { describe, it, expect } from 'vitest';
import {
  createAppStore,
  initAppStore,
  getAppStore
} from '../../src/core/store.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(
    Object.entries(initial).map(([key, value]) => [String(key), String(value)])
  );
  return {
    getItem(key) {
      const k = String(key);
      return map.has(k) ? map.get(k) : null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    removeItem(key) {
      map.delete(String(key));
    },
    clear() {
      map.clear();
    },
    keys() {
      return Array.from(map.keys());
    },
    key(index) {
      return this.keys()[index] ?? null;
    },
    get length() {
      return map.size;
    },
    getJSON(key, fallback) {
      try {
        const raw = this.getItem(key);
        if (raw === null || raw === '') return fallback;
        const parsed = JSON.parse(raw);
        return parsed === null ? fallback : parsed;
      } catch (_err) {
        return fallback;
      }
    },
    flush() {
      return Promise.resolve();
    }
  };
}

describe('store tipizzato', () => {
  it('get restituisce default tipizzati e interpreta valori legacy', () => {
    const storage = createMemoryStorage({
      weather_enabled: 'true',
      spotify_enabled: 'false',
      pomodoro_work_time: '40',
      weather_lat: '41.9028',
      central_tabs_enabled: '["calendar"]',
      calendar_active_ids: 'null',
      chat_history: '{json corrotto'
    });
    const store = createAppStore(storage);

    expect(store.get('weather_enabled')).toBe(true);
    expect(store.get('spotify_enabled')).toBe(false);
    expect(store.get('pomodoro_work_time')).toBe(40);
    expect(store.get('weather_lat')).toBe('41.9028');
    expect(store.get('central_tabs_enabled')).toEqual(['calendar']);
    expect(store.get('calendar_active_ids')).toBeNull();
    expect(store.get('chat_history')).toEqual([]);
    expect(store.get('countdowns')).toEqual([]);
    expect(store.get('chat_model')).toBe('gpt-4o-mini');
    expect(store.get('chiave_inesistente')).toBeUndefined();
  });

  it('set valida, normalizza e salva nel formato legacy compatibile', () => {
    const storage = createMemoryStorage();
    const store = createAppStore(storage);

    store.set('weather_enabled', true);
    expect(storage.getItem('weather_enabled')).toBe('true');

    store.set('spotify_enabled', 'false');
    expect(storage.getItem('spotify_enabled')).toBe('false');

    store.set('pomodoro_work_time', '35');
    expect(storage.getItem('pomodoro_work_time')).toBe('35');

    store.set('profile_name', 'Lorenzo');
    expect(storage.getItem('profile_name')).toBe('Lorenzo');

    store.set('central_tabs_enabled', ['rss', 'game']);
    expect(storage.getItem('central_tabs_enabled')).toBe('["rss","game"]');

    expect(store.get('central_tabs_enabled')).toEqual(['rss', 'game']);
  });

  it('set lancia su chiave sconosciuta o valore invalido', () => {
    const store = createAppStore(createMemoryStorage());

    expect(() => store.set('chiave_inesistente', 'x')).toThrow(/Chiave sconosciuta/);
    expect(() => store.set('weather_enabled', 'non-boolean')).toThrow(/Valore non valido/);
    expect(() => store.set('defaultSearchEngine', 'sconosciuto')).toThrow(/Valore non valido/);
    expect(() => store.set('pomodoro_work_time', 'abc')).toThrow(/Valore non valido/);
    expect(() => store.set('todos', 'non-json')).toThrow(/Valore non valido/);
  });

  it('remove cancella la chiave e get torna al default', () => {
    const storage = createMemoryStorage({ weather_enabled: 'true' });
    const store = createAppStore(storage);

    expect(store.get('weather_enabled')).toBe(true);
    store.remove('weather_enabled');
    expect(storage.getItem('weather_enabled')).toBeNull();
    expect(store.get('weather_enabled')).toBe(false);
    expect(() => store.remove('chiave_inesistente')).toThrow(/Chiave sconosciuta/);
  });

  it('subscribe notifica set/remove e unsubscribe smette di notificare', () => {
    const store = createAppStore(createMemoryStorage());
    const events = [];
    const unsubscribe = store.subscribe('weather_enabled', (value, key) => {
      events.push([key, value]);
    });

    store.set('weather_enabled', true);
    store.set('weather_enabled', false);
    store.remove('weather_enabled');

    expect(events).toEqual([
      ['weather_enabled', true],
      ['weather_enabled', false],
      ['weather_enabled', undefined]
    ]);

    unsubscribe();
    store.set('weather_enabled', true);
    expect(events).toHaveLength(3);

    expect(() => store.subscribe('weather_enabled', 'non-funzione')).toThrow(TypeError);
  });

  it('getAll con prefisso ed exportAll includono statiche e dinamiche', () => {
    const storage = createMemoryStorage({
      rss_cache_abc: '{"ts":1,"items":[]}',
      'widget-height-weather-section': '280px',
      chiave_sconosciuta: 'ignora'
    });
    const store = createAppStore(storage);

    const all = store.getAll();
    expect(all.weather_enabled).toBe(false);
    expect(all.rss_cache_abc).toEqual({ ts: 1, items: [] });
    expect(all['widget-height-weather-section']).toBe('280px');
    expect(all.chiave_sconosciuta).toBeUndefined();

    const rssOnly = store.getAll('rss_cache_');
    expect(Object.keys(rssOnly)).toEqual(['rss_cache_abc']);

    const exported = store.exportAll();
    expect(exported).toEqual(all);
  });

  it('initAppStore è idempotente e getAppStore restituisce il singleton', () => {
    expect(() => getAppStore()).toThrow(/non inizializzato/);

    const storage = createMemoryStorage();
    const first = initAppStore(storage);
    const second = initAppStore(createMemoryStorage());

    expect(second).toBe(first);
    expect(getAppStore()).toBe(first);
  });
});
