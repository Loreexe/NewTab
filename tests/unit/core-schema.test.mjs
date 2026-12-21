import { describe, it, expect } from 'vitest';
import {
  SCHEMA_VERSION,
  KEY_PREFIXES,
  getKeyDef,
  isKnownKey,
  isSecret,
  isVolatile,
  shouldExportInBackup,
  getDefault,
  listKeys,
  validateValue
} from '../../src/core/schema.js';

describe('schema v2', () => {
  it('espone versione, prefissi dinamici e tutte le chiavi statiche', () => {
    expect(SCHEMA_VERSION).toBe(2);
    expect(KEY_PREFIXES).toEqual(['rss_cache_', 'widget-height-']);

    const keys = listKeys();
    expect(keys).toHaveLength(60);
    expect(new Set(keys).size).toBe(60);
    expect(keys).toContain('weather_enabled');
    expect(keys).toContain('chat_api_key');
    expect(keys).toContain('gemini_api_key');
    expect(keys).toContain('version_check_cache');
    expect(keys).toContain('__appstorage_migrated_v1');
    expect(keys).toContain('central_tabs_enabled');
  });

  it('getKeyDef gestisce chiavi statiche, dinamiche e sconosciute', () => {
    expect(getKeyDef('weather_enabled').type).toBe('boolean');
    expect(getKeyDef('central_tabs_enabled').type).toBe('json');

    const rss = getKeyDef('rss_cache_abc123');
    expect(rss).not.toBeNull();
    expect(rss.key).toBe('rss_cache_abc123');
    expect(rss.type).toBe('json');
    expect(rss.volatile).toBe(true);

    const height = getKeyDef('widget-height-weather-section');
    expect(height.type).toBe('string');

    expect(getKeyDef('chiave_inesistente')).toBeNull();
    expect(isKnownKey('chiave_inesistente')).toBe(false);
    expect(isKnownKey('rss_cache_xyz')).toBe(true);
  });

  it('getDefault restituisce default tipizzati e cloni indipendenti', () => {
    expect(getDefault('weather_enabled')).toBe(false);
    expect(getDefault('spotify_enabled')).toBe(true);
    expect(getDefault('pomodoro_work_time')).toBe(25);
    expect(getDefault('profile_name')).toBe('Utente');
    expect(getDefault('defaultSearchEngine')).toBe('google');
    expect(getDefault('central_tabs_enabled')).toEqual(['calendar', 'rss', 'game']);
    expect(getDefault('calendar_active_ids')).toBeNull();
    expect(getDefault('widget-height-weather-section')).toBe('230px');
    expect(getDefault('widget-height-pomodoro-section')).toBe('310px');
    expect(getDefault('rss_cache_abc')).toBeNull();
    expect(getDefault('chiave_inesistente')).toBeUndefined();

    const tabs = getDefault('central_tabs_enabled');
    tabs.push('mutata');
    expect(getDefault('central_tabs_enabled')).toEqual(['calendar', 'rss', 'game']);
  });

  it('segnala segreti e volatili secondo lo schema', () => {
    expect(isSecret('chat_api_key')).toBe(true);
    expect(isSecret('gemini_api_key')).toBe(true);
    expect(isSecret('weather_api_key')).toBe(true);
    expect(isSecret('spotify_client_id')).toBe(true);
    expect(isSecret('google_client_id')).toBe(true);
    expect(isSecret('google_client_secret')).toBe(true);
    expect(isSecret('spotify_refresh_token')).toBe(true);
    expect(isSecret('google_calendar_refresh_token')).toBe(true);
    expect(isSecret('weather_enabled')).toBe(false);

    expect(isVolatile('activeEngine')).toBe(true);
    expect(isVolatile('weather_full_cache')).toBe(true);
    expect(isVolatile('chat_history')).toBe(true);
    expect(isVolatile('stocks_cache')).toBe(true);
    expect(isVolatile('version_check_cache')).toBe(true);
    expect(isVolatile('rss_cache_abc')).toBe(true);
    expect(isVolatile('weather_enabled')).toBe(false);
    expect(isVolatile('widget-height-chat-section')).toBe(false);
  });

  it('shouldExportInBackup esclude segreti, volatili e backup=false', () => {
    expect(shouldExportInBackup('weather_enabled')).toBe(true);
    expect(shouldExportInBackup('todos')).toBe(true);
    expect(shouldExportInBackup('chat_api_key')).toBe(false);
    expect(shouldExportInBackup('chat_api_key', true)).toBe(true);
    expect(shouldExportInBackup('spotify_client_id')).toBe(false);
    expect(shouldExportInBackup('spotify_client_id', true)).toBe(true);
    expect(shouldExportInBackup('chat_history')).toBe(false);
    expect(shouldExportInBackup('chat_history', true)).toBe(false);
    expect(shouldExportInBackup('activeEngine', true)).toBe(false);
    expect(shouldExportInBackup('rss_cache_abc', true)).toBe(false);
    expect(shouldExportInBackup('active_central_tab', true)).toBe(false);
    expect(shouldExportInBackup('__appstorage_migrated_v1', true)).toBe(false);
    expect(shouldExportInBackup('chiave_inesistente', true)).toBe(false);
  });

  it('validateValue valida e converte valori legacy', () => {
    expect(validateValue('weather_enabled', true)).toEqual({ ok: true, value: true, error: null });
    expect(validateValue('weather_enabled', 'true')).toEqual({ ok: true, value: true, error: null });
    expect(validateValue('weather_enabled', 'false')).toEqual({ ok: true, value: false, error: null });
    expect(validateValue('weather_enabled', 'forse').ok).toBe(false);
    expect(validateValue('weather_enabled', 1).ok).toBe(false);

    expect(validateValue('pomodoro_work_time', 30)).toEqual({ ok: true, value: 30, error: null });
    expect(validateValue('pomodoro_work_time', '45')).toEqual({ ok: true, value: 45, error: null });
    expect(validateValue('pomodoro_work_time', 'abc').ok).toBe(false);
    expect(validateValue('pomodoro_work_time', Number.NaN).ok).toBe(false);

    expect(validateValue('profile_name', 'Mario').ok).toBe(true);
    expect(validateValue('profile_name', 123).ok).toBe(false);

    expect(validateValue('defaultSearchEngine', 'brave').ok).toBe(true);
    expect(validateValue('defaultSearchEngine', 'sconosciuto').ok).toBe(false);

    const jsonFromString = validateValue('central_tabs_enabled', '["calendar"]');
    expect(jsonFromString).toEqual({ ok: true, value: ['calendar'], error: null });
    expect(validateValue('central_tabs_enabled', ['rss'])).toEqual({
      ok: true,
      value: ['rss'],
      error: null
    });
    expect(validateValue('central_tabs_enabled', '{bad json').ok).toBe(false);
    expect(validateValue('central_tabs_enabled', null).ok).toBe(false);
    expect(validateValue('calendar_active_ids', null)).toEqual({
      ok: true,
      value: null,
      error: null
    });

    expect(validateValue('chiave_inesistente', 'x').ok).toBe(false);
  });
});
