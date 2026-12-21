import { describe, it, expect } from 'vitest';
import { createAppStore } from '../../src/core/store.js';
import { migrateLegacyData, SCHEMA_VERSION_KEY } from '../../src/core/migrations.js';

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
    }
  };
}

describe('migrazioni legacy v1 -> v2', () => {
  it('migra gemini_api_key in chat_api_key senza cancellare l originale', () => {
    const storage = createMemoryStorage({
      gemini_api_key: 'AIza-segreto',
      chat_api_key: ''
    });
    const store = createAppStore(storage);

    const report = migrateLegacyData(store, storage);

    expect(report.warnings).toEqual([]);
    expect(report.migrated).toContain('chat_api_key');
    expect(store.get('chat_api_key')).toBe('AIza-segreto');
    expect(store.get('gemini_api_key')).toBe('AIza-segreto');
    expect(storage.getItem('gemini_api_key')).toBe('AIza-segreto');
    expect(storage.getItem(SCHEMA_VERSION_KEY)).toBe('2');
  });

  it('non sovrascrive chat_api_key se già valorizzata', () => {
    const storage = createMemoryStorage({
      gemini_api_key: 'vecchia',
      chat_api_key: 'nuova'
    });
    const store = createAppStore(storage);

    const report = migrateLegacyData(store, storage);

    expect(report.warnings).toEqual([]);
    expect(report.migrated).not.toContain('chat_api_key');
    expect(store.get('chat_api_key')).toBe('nuova');
  });

  it('normalizza JSON null/vuoti e stringhe vuote dove serve', () => {
    const storage = createMemoryStorage({
      central_tabs_enabled: 'null',
      chat_history: '',
      todos: '{rotto',
      chat_model: 'gemini-2.5-flash',
      profile_name: '',
      weather_lat: ''
    });
    const store = createAppStore(storage);

    const report = migrateLegacyData(store, storage);

    expect(report.warnings).toEqual([]);
    expect(store.get('central_tabs_enabled')).toEqual(['calendar', 'rss', 'game']);
    expect(storage.getItem('central_tabs_enabled')).toBe('["calendar","rss","game"]');
    expect(store.get('chat_history')).toEqual([]);
    expect(storage.getItem('chat_history')).toBe('[]');
    expect(store.get('todos')).toEqual([]);
    expect(store.get('chat_model')).toBe('gemini-1.5-flash');
    expect(store.get('profile_name')).toBe('Utente');
    expect(store.get('weather_lat')).toBe('38.100470');
    expect(report.migrated).toEqual(expect.arrayContaining([
      'central_tabs_enabled',
      'chat_history',
      'todos',
      'chat_model',
      'profile_name',
      'weather_lat'
    ]));
  });

  it('è idempotente: la seconda esecuzione non migra nulla', () => {
    const storage = createMemoryStorage({
      gemini_api_key: 'AIza-segreto',
      central_tabs_enabled: 'null'
    });
    const store = createAppStore(storage);

    const first = migrateLegacyData(store, storage);
    expect(first.warnings).toEqual([]);
    expect(first.migrated.length).toBeGreaterThan(0);

    const snapshot = {
      chat: storage.getItem('chat_api_key'),
      tabs: storage.getItem('central_tabs_enabled'),
      version: storage.getItem(SCHEMA_VERSION_KEY)
    };

    const second = migrateLegacyData(store, storage);
    expect(second).toEqual({ migrated: [], warnings: [] });
    expect(storage.getItem('chat_api_key')).toBe(snapshot.chat);
    expect(storage.getItem('central_tabs_enabled')).toBe(snapshot.tabs);
    expect(storage.getItem(SCHEMA_VERSION_KEY)).toBe(snapshot.version);
  });

  it('non lancia eccezioni bloccanti e riporta i problemi come warnings', () => {
    const brokenStorage = {
      getItem() {
        throw new Error('storage rotto');
      },
      setItem() {
        throw new Error('storage rotto');
      },
      removeItem() {}
    };
    const store = createAppStore(createMemoryStorage());

    const report = migrateLegacyData(store, brokenStorage);
    expect(report.migrated).toEqual([]);
    expect(report.warnings.length).toBeGreaterThan(0);

    const invalid = migrateLegacyData(null, null);
    expect(invalid.migrated).toEqual([]);
    expect(invalid.warnings.length).toBeGreaterThan(0);
  });
});
