import { describe, it, expect } from 'vitest';
import { createAppStore } from '../../src/core/store.js';
import { exportBackup, importBackup } from '../../src/core/backup.js';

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

describe('backup v2 e import v1', () => {
  it('exportBackup esclude segreti, volatili e backup=false di default', () => {
    const storage = createMemoryStorage({
      weather_enabled: 'true',
      chat_api_key: 'sk-segreto',
      weather_api_key: 'w-segreto',
      spotify_refresh_token: 'refresh',
      chat_history: '[{"role":"user","content":"ciao"}]',
      weather_full_cache: '{"ts":1}',
      rss_cache_abc: '{"ts":1,"items":[]}',
      activeEngine: 'brave'
    });
    const store = createAppStore(storage);

    const backup = exportBackup(store);

    expect(backup._meta.app).toBe('custom-new-tab');
    expect(backup._meta.version).toBe(2);
    expect(backup._meta.schemaVersion).toBe(2);
    expect(backup._meta.secretsIncluded).toBe(false);
    expect(typeof backup._meta.exportedAt).toBe('string');

    expect(backup.data.weather_enabled).toBe(true);
    expect(backup.data).not.toHaveProperty('chat_api_key');
    expect(backup.data).not.toHaveProperty('weather_api_key');
    expect(backup.data).not.toHaveProperty('spotify_refresh_token');
    expect(backup.data).not.toHaveProperty('chat_history');
    expect(backup.data).not.toHaveProperty('weather_full_cache');
    expect(backup.data).not.toHaveProperty('rss_cache_abc');
    expect(backup.data).not.toHaveProperty('activeEngine');
    expect(backup.data).not.toHaveProperty('active_central_tab');
    expect(backup.data).not.toHaveProperty('__appstorage_migrated_v1');
  });

  it('exportBackup con includeSecrets include i segreti ma non i volatili', () => {
    const storage = createMemoryStorage({
      chat_api_key: 'sk-segreto',
      weather_api_key: 'w-segreto',
      spotify_refresh_token: 'refresh',
      chat_history: '[]',
      rss_cache_abc: '{"ts":1}'
    });
    const store = createAppStore(storage);

    const backup = exportBackup(store, { includeSecrets: true });

    expect(backup._meta.secretsIncluded).toBe(true);
    expect(backup.data.chat_api_key).toBe('sk-segreto');
    expect(backup.data.weather_api_key).toBe('w-segreto');
    expect(backup.data.spotify_refresh_token).toBe('refresh');
    expect(backup.data).not.toHaveProperty('chat_history');
    expect(backup.data).not.toHaveProperty('rss_cache_abc');
  });

  it('importBackup v2 applica valori tipizzati e supporta validateOnly', () => {
    const storage = createMemoryStorage();
    const store = createAppStore(storage);
    const payload = {
      _meta: { app: 'custom-new-tab', version: 2, schemaVersion: 2 },
      data: {
        weather_enabled: true,
        pomodoro_work_time: 45,
        central_tabs_enabled: ['calendar'],
        chat_model: 'deepseek-chat'
      }
    };

    const dryRun = importBackup(store, payload, { validateOnly: true });
    expect(dryRun.imported).toEqual([
      'weather_enabled',
      'pomodoro_work_time',
      'central_tabs_enabled',
      'chat_model'
    ]);
    expect(dryRun.errors).toEqual([]);
    expect(store.get('weather_enabled')).toBe(false);
    expect(store.get('pomodoro_work_time')).toBe(25);

    const applied = importBackup(store, payload);
    expect(applied.imported).toEqual([
      'weather_enabled',
      'pomodoro_work_time',
      'central_tabs_enabled',
      'chat_model'
    ]);
    expect(applied.errors).toEqual([]);
    expect(store.get('weather_enabled')).toBe(true);
    expect(store.get('pomodoro_work_time')).toBe(45);
    expect(store.get('central_tabs_enabled')).toEqual(['calendar']);
    expect(store.get('chat_model')).toBe('deepseek-chat');
    expect(storage.getItem('weather_enabled')).toBe('true');
    expect(storage.getItem('pomodoro_work_time')).toBe('45');
  });

  it('importBackup v2 riporta chiavi sconosciute e valori non validi', () => {
    const store = createAppStore(createMemoryStorage());
    const result = importBackup(store, {
      data: {
        weather_enabled: 'forse',
        defaultSearchEngine: 'sconosciuto',
        chiave_sconosciuta: 'x',
        countdowns: null,
        chat_model: 'gpt-4o-mini'
      }
    });

    expect(result.imported).toEqual(['chat_model']);
    expect(result.skipped).toEqual(expect.arrayContaining(['chiave_sconosciuta', 'countdowns']));
    expect(result.errors.map((e) => e.key)).toEqual(
      expect.arrayContaining(['weather_enabled', 'defaultSearchEngine'])
    );
    expect(store.get('chat_model')).toBe('gpt-4o-mini');
  });

  it('importBackup accetta backup v1 con valori stringa/JSON legacy', () => {
    const storage = createMemoryStorage();
    const store = createAppStore(storage);
    const v1Payload = {
      _meta: { app: 'custom-new-tab', version: 1, exportedAt: '2026-01-01T00:00:00.000Z' },
      weather_enabled: 'true',
      spotify_enabled: 'false',
      pomodoro_work_time: '30',
      weather_lat: '41.9028',
      central_tabs_enabled: '["calendar","game"]',
      custom_links: [{ id: 'apps', title: 'Apps', links: [] }],
      calendar_current_view: 'anno',
      chiave_ignota: 'valore',
      countdowns: null
    };

    const result = importBackup(store, v1Payload);

    expect(result.imported).toEqual(expect.arrayContaining([
      'weather_enabled',
      'spotify_enabled',
      'pomodoro_work_time',
      'weather_lat',
      'central_tabs_enabled',
      'custom_links'
    ]));
    expect(result.skipped).toEqual(expect.arrayContaining(['chiave_ignota', 'countdowns']));
    expect(result.errors.map((e) => e.key)).toContain('calendar_current_view');

    expect(store.get('weather_enabled')).toBe(true);
    expect(store.get('spotify_enabled')).toBe(false);
    expect(store.get('pomodoro_work_time')).toBe(30);
    expect(store.get('weather_lat')).toBe('41.9028');
    expect(store.get('central_tabs_enabled')).toEqual(['calendar', 'game']);
    expect(store.get('custom_links')).toEqual([{ id: 'apps', title: 'Apps', links: [] }]);
    expect(storage.getItem('weather_enabled')).toBe('true');
    expect(storage.getItem('pomodoro_work_time')).toBe('30');
  });

  it('roundtrip export v2 -> import v2 conserva le impostazioni', () => {
    const source = createAppStore(createMemoryStorage({
      weather_enabled: 'true',
      profile_name: 'Mario',
      todos: '[{"id":1,"text":"test","completed":false}]'
    }));
    const backup = exportBackup(source);

    const target = createAppStore(createMemoryStorage());
    const result = importBackup(target, backup);

    expect(result.errors).toEqual([]);
    expect(target.get('weather_enabled')).toBe(true);
    expect(target.get('profile_name')).toBe('Mario');
    expect(target.get('todos')).toEqual([{ id: 1, text: 'test', completed: false }]);
  });

  it('importBackup rifiuta payload non validi o vuoti', () => {
    const store = createAppStore(createMemoryStorage());
    expect(importBackup(store, null).errors.length).toBeGreaterThan(0);
    expect(importBackup(store, []).errors.length).toBeGreaterThan(0);
    expect(importBackup(store, { _meta: {} }).errors.length).toBeGreaterThan(0);
  });
});
