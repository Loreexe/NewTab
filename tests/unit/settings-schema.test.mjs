import { beforeAll, describe, expect, it } from 'vitest';
import { buildSettingsModalHtml } from '../../src/components/settings/settings-schema.js';
import { getKeyDef } from '../../src/core/schema.js';
import { listWidgets } from '../../src/core/widgets.js';

const ESSENTIAL_IDS = [
  'settings-close',
  'save-settings-btn',
  'settings-weather-enabled',
  'settings-weather-key',
  'settings-weather-lat',
  'settings-weather-lon',
  'settings-chat-enabled',
  'settings-chat-key',
  'settings-chat-provider',
  'settings-chat-endpoint',
  'settings-chat-model',
  'settings-profile-name',
  'settings-spotify-enabled',
  'settings-spotify-client-id',
  'settings-spotify-redirect-uri',
  'settings-google-client-id',
  'settings-google-client-secret',
  'settings-google-redirect-uri',
  'settings-tab-calendar-enabled',
  'settings-tab-rss-enabled',
  'settings-tab-game-enabled',
  'iframe-sites-list',
  'rss-feeds-list',
  'new-iframe-name',
  'new-iframe-url',
  'add-iframe-btn',
  'new-rss-name',
  'new-rss-url',
  'add-rss-btn',
  'settings-default-search-engine',
  'settings-ai-search-enabled',
  'export-settings-btn',
  'import-settings-file',
  'import-settings-btn-trigger',
  'import-settings-btn',
  'version-current',
  'version-status',
  'version-status-detail',
  'check-updates-btn',
  'download-zip-btn',
  'github-repo-btn',
  'github-issues-btn',
  'github-star-btn',
  'disconnect-spotify-btn',
  'disconnect-google-btn'
];

const EXPECTED_SCHEMA_KEYS = [
  'weather_api_key',
  'weather_lat',
  'weather_lon',
  'profile_name',
  'chat_provider',
  'chat_endpoint',
  'chat_api_key',
  'chat_model',
  'spotify_client_id',
  'google_client_id',
  'google_client_secret',
  'defaultSearchEngine'
];

function countMatches(html, regex) {
  return [...html.matchAll(regex)].length;
}

describe('settings-schema: buildSettingsModalHtml', () => {
  let html;

  beforeAll(() => {
    html = buildSettingsModalHtml();
  });

  it('restituisce una stringa HTML non vuota', () => {
    expect(typeof html).toBe('string');
    expect(html.length).toBeGreaterThan(0);
  });

  it('contiene tutti gli id essentials usati dalla logica impostazioni', () => {
    for (const id of ESSENTIAL_IDS) {
      expect(html, `id mancante: ${id}`).toContain(`id="${id}"`);
    }
  });

  it('genera un toggle per ogni widget delle colonne sinistra e centrale', () => {
    for (const widget of listWidgets('left')) {
      expect(html, `toggle mancante per ${widget.id}`)
        .toContain(`id="settings-${widget.id}-enabled"`);
    }
    for (const widget of listWidgets('center')) {
      expect(html, `toggle mancante per ${widget.id}`)
        .toContain(`id="settings-tab-${widget.id}-enabled"`);
    }
  });

  it('non hardcoda checked sui checkbox generati', () => {
    expect(countMatches(html, /<input[^>]*type="checkbox"/g)).toBeGreaterThan(0);
    expect(html).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
  });

  it('il select del motore di ricerca contiene esattamente i value dell\'enum dello schema', () => {
    const select = html.match(
      /<select[^>]*id="settings-default-search-engine"[^>]*>([\s\S]*?)<\/select>/
    );
    expect(select, 'select settings-default-search-engine mancante').not.toBeNull();

    const values = [...select[1].matchAll(/<option value="([^"]*)"/g)].map((match) => match[1]);
    const expected = getKeyDef('defaultSearchEngine').enum;

    expect(values).toHaveLength(expected.length);
    expect([...values].sort()).toEqual([...expected].sort());
  });

  it('i campi data-schema-key coprono le chiavi principali', () => {
    const schemaKeys = [...html.matchAll(/data-schema-key="([^"]+)"/g)]
      .map((match) => match[1]);

    for (const key of EXPECTED_SCHEMA_KEYS) {
      expect(schemaKeys, `data-schema-key mancante: ${key}`).toContain(key);
    }
  });

  it('genera 7 tab e nessun codice inline incompatibile con la CSP', () => {
    expect(countMatches(html, /class="[^"]*\btab-btn\b[^"]*"/g)).toBe(7);
    expect(countMatches(html, /class="[^"]*\btab-content\b[^"]*"/g)).toBe(7);

    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });
});
