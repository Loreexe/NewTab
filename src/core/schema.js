// Schema unico delle chiavi di storage v2.
// I valori salvati restano stringhe compatibili con AppStorage v1; lo store
// traduce tra formato legacy e valori tipizzati.

export const SCHEMA_VERSION = 2;

export const KEY_PREFIXES = Object.freeze(['rss_cache_', 'widget-height-']);

const BACKUP_APP_ID = 'custom-new-tab';

const STATIC_DEFINITIONS = [
  // Stato widget colonna sinistra
  { key: 'weather_enabled', type: 'boolean', default: false },
  { key: 'chat_enabled', type: 'boolean', default: false },
  { key: 'spotify_enabled', type: 'boolean', default: true },
  { key: 'pomodoro_enabled', type: 'boolean', default: false },
  { key: 'countdown_enabled', type: 'boolean', default: false },
  { key: 'sysmonitor_enabled', type: 'boolean', default: false },
  { key: 'stocks_enabled', type: 'boolean', default: false },
  { key: 'converter_enabled', type: 'boolean', default: false },
  { key: 'widgets_activated_once', type: 'boolean', default: false },

  // Ricerca
  {
    key: 'defaultSearchEngine',
    type: 'string',
    default: 'google',
    enum: ['google', 'bing', 'duckduckgo', 'brave', 'ecosia', 'yahoo']
  },
  { key: 'aiSearchEnabled', type: 'boolean', default: true },
  { key: 'activeEngine', type: 'string', default: 'google', volatile: true },

  // Colonna centrale
  { key: 'central_tabs_enabled', type: 'json', default: ['calendar', 'rss', 'game'] },
  { key: 'central_tabs_iframes', type: 'json', default: [] },
  { key: 'active_central_tab', type: 'string', default: 'calendar', backup: false },

  // Meteo
  {
    key: 'weather_api_key',
    type: 'string',
    default: '',
    secret: true,
    backupDefaultExclude: true
  },
  { key: 'weather_lat', type: 'string', default: '38.100470' },
  { key: 'weather_lon', type: 'string', default: '13.353646' },
  { key: 'weather_full_cache', type: 'json', default: null, volatile: true },

  // Chat
  { key: 'profile_name', type: 'string', default: 'Utente' },
  { key: 'chat_provider', type: 'string', default: 'openai' },
  { key: 'chat_model', type: 'string', default: 'gpt-4o-mini' },
  { key: 'chat_endpoint', type: 'string', default: 'https://api.openai.com/v1' },
  {
    key: 'chat_api_key',
    type: 'string',
    default: '',
    secret: true,
    backupDefaultExclude: true
  },
  {
    key: 'gemini_api_key',
    type: 'string',
    default: '',
    secret: true,
    backupDefaultExclude: true,
    deprecated: 'alias legacy di chat_api_key; migrare e rimuovere'
  },
  { key: 'chat_history', type: 'json', default: [], volatile: true, backup: false },

  // Agente chat (Fasi 5-6)
  { key: 'agent_mode_enabled', type: 'boolean', default: false },
  { key: 'agent_action_log', type: 'json', default: [], volatile: true, backup: false },
  { key: 'agent_undo_stack', type: 'json', default: [], volatile: true, backup: false },

  // Spotify
  {
    key: 'spotify_client_id',
    type: 'string',
    default: '',
    secret: true,
    backupDefaultExclude: true
  },
  {
    key: 'spotify_access_token',
    type: 'string',
    default: '',
    secret: true,
    volatile: true,
    backupDefaultExclude: true
  },
  {
    key: 'spotify_refresh_token',
    type: 'string',
    default: '',
    secret: true,
    backupDefaultExclude: true
  },
  {
    key: 'spotify_expires_at',
    type: 'number',
    default: 0,
    secret: true,
    volatile: true,
    backupDefaultExclude: true
  },

  // Google Calendar
  {
    key: 'google_client_id',
    type: 'string',
    default: '',
    secret: true,
    backupDefaultExclude: true
  },
  {
    key: 'google_client_secret',
    type: 'string',
    default: '',
    secret: true,
    backupDefaultExclude: true
  },
  {
    key: 'google_calendar_access_token',
    type: 'string',
    default: '',
    secret: true,
    volatile: true,
    backupDefaultExclude: true
  },
  {
    key: 'google_calendar_refresh_token',
    type: 'string',
    default: '',
    secret: true,
    backupDefaultExclude: true
  },
  {
    key: 'google_calendar_expires_at',
    type: 'number',
    default: 0,
    secret: true,
    volatile: true,
    backupDefaultExclude: true
  },
  {
    key: 'calendar_current_view',
    type: 'string',
    default: 'week',
    enum: ['day', 'week', 'month']
  },
  { key: 'calendar_active_ids', type: 'json', default: null },
  { key: 'calendar_local_events', type: 'json', default: [] },

  // To-Do e countdown
  { key: 'todos', type: 'json', default: [] },
  { key: 'countdowns', type: 'json', default: [] },

  // Stocks
  {
    key: 'stocks_assets',
    type: 'json',
    default: [
      { symbol: 'BTC', name: 'Bitcoin', type: 'crypto', apiId: 'bitcoin' },
      { symbol: 'ETH', name: 'Ethereum', type: 'crypto', apiId: 'ethereum' },
      { symbol: 'AAPL', name: 'Apple Inc.', type: 'stock', yahooSymbol: 'AAPL' },
      { symbol: 'TSLA', name: 'Tesla Inc.', type: 'stock', yahooSymbol: 'TSLA' }
    ]
  },
  { key: 'stocks_cache', type: 'json', default: null, volatile: true },

  // System monitor
  { key: 'sys_show_cpu', type: 'boolean', default: true },
  { key: 'sys_show_ram', type: 'boolean', default: true },
  { key: 'sys_show_battery', type: 'boolean', default: true },

  // Pomodoro
  { key: 'pomodoro_work_time', type: 'number', default: 25 },
  { key: 'pomodoro_short_time', type: 'number', default: 5 },
  { key: 'pomodoro_long_time', type: 'number', default: 15 },

  // RSS
  {
    key: 'rss_feeds',
    type: 'json',
    default: [
      { name: 'ANSA', url: 'https://www.ansa.it/sito/ansait_rss.xml' },
      { name: 'Wired Italia', url: 'https://www.wired.it/feed/' },
      { name: 'Corriere della Sera', url: 'https://xml2.corriereobjects.it/rss/homepage.xml' }
    ]
  },
  { key: 'selected_rss_feed_url', type: 'string', default: '' },

  // Link rapidi e giochino
  {
    key: 'custom_links',
    type: 'json',
    default: [
      {
        id: 'apps',
        title: 'Applicazioni Generali',
        links: [
          { name: 'YouTube', url: 'https://www.youtube.com', icon: 'images/youtube.svg' },
          { name: 'Gmail', url: 'https://mail.google.com', icon: 'images/gmail.svg' },
          { name: 'Amazon', url: 'https://www.amazon.it/', icon: 'images/Amazon.png' }
        ]
      }
    ]
  },
  { key: 'dino_high_score', type: 'number', default: 0 },

  // Layout
  { key: 'sidebar-left-width', type: 'string', default: null },
  { key: 'sidebar-right-width', type: 'string', default: null },
  { key: 'todo-sidebar-width', type: 'string', default: '240px' },

  // Versione estensione
  { key: 'version_check_cache', type: 'json', default: null, volatile: true },

  // Flag interno di AppStorage v1 (escluso da backup e export utente)
  { key: '__appstorage_migrated_v1', type: 'boolean', default: false, backup: false }
];

const DYNAMIC_DEFINITIONS = [
  {
    key: 'rss_cache_<hash>',
    prefix: 'rss_cache_',
    type: 'json',
    default: null,
    volatile: true
  },
  {
    key: 'widget-height-<sectionId>',
    prefix: 'widget-height-',
    type: 'string',
    default: null,
    defaults: {
      'widget-height-weather-section': '230px',
      'widget-height-chat-section': '300px',
      'widget-height-pomodoro-section': '310px',
      'widget-height-countdown-section': '220px',
      'widget-height-sysmonitor-section': '220px',
      'widget-height-stocks-section': '220px',
      'widget-height-converter-section': '180px'
    }
  }
];

function freezeDef(def) {
  if (def.defaults) Object.freeze(def.defaults);
  if (Array.isArray(def.default)) Object.freeze(def.default);
  return Object.freeze(def);
}

const STATIC_BY_KEY = new Map(STATIC_DEFINITIONS.map((def) => [def.key, freezeDef(def)]));
const DYNAMIC_BY_PREFIX = DYNAMIC_DEFINITIONS.map((def) => [def.prefix, freezeDef(def)]);
const STATIC_KEYS = Object.freeze(STATIC_DEFINITIONS.map((def) => def.key));

function cloneValue(value) {
  if (value === null || typeof value !== 'object') return value;
  try {
    if (typeof structuredClone === 'function') return structuredClone(value);
  } catch (_err) {
    // fallback JSON sotto
  }
  return JSON.parse(JSON.stringify(value));
}

export function getKeyDef(key) {
  if (typeof key !== 'string') return null;
  const exact = STATIC_BY_KEY.get(key);
  if (exact) return exact;
  for (const [prefix, def] of DYNAMIC_BY_PREFIX) {
    if (key.startsWith(prefix)) {
      return Object.freeze({ ...def, key });
    }
  }
  return null;
}

export function isKnownKey(key) {
  return getKeyDef(key) !== null;
}

export function isSecret(key) {
  const def = getKeyDef(key);
  return Boolean(def && def.secret === true);
}

export function isVolatile(key) {
  const def = getKeyDef(key);
  return Boolean(def && def.volatile === true);
}

export function shouldExportInBackup(key, includeSecrets = false) {
  const def = getKeyDef(key);
  if (!def) return false;
  if (def.backup === false) return false;
  if (def.volatile === true) return false;
  if (!includeSecrets && (def.secret === true || def.backupDefaultExclude === true)) return false;
  return true;
}

export function getDefault(key) {
  const def = getKeyDef(key);
  if (!def) return undefined;
  if (def.defaults && Object.prototype.hasOwnProperty.call(def.defaults, key)) {
    return cloneValue(def.defaults[key]);
  }
  return cloneValue(def.default);
}

export function listKeys() {
  return [...STATIC_KEYS];
}

function fail(value, error) {
  return { ok: false, value, error };
}

function normalizeValue(def, value) {
  switch (def.type) {
    case 'boolean': {
      if (typeof value === 'boolean') return { ok: true, value };
      if (typeof value === 'string') {
        const lowered = value.trim().toLowerCase();
        if (lowered === 'true') return { ok: true, value: true };
        if (lowered === 'false') return { ok: true, value: false };
      }
      return fail(value, 'tipo non valido: atteso boolean');
    }
    case 'number': {
      if (typeof value === 'number') {
        if (!Number.isFinite(value)) return fail(value, 'numero non finito');
        return { ok: true, value };
      }
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed === '') return fail(value, 'numero vuoto');
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) return fail(value, 'numero non valido');
        return { ok: true, value: parsed };
      }
      return fail(value, 'tipo non valido: atteso number');
    }
    case 'string': {
      if (typeof value === 'string') return { ok: true, value };
      return fail(value, 'tipo non valido: atteso string');
    }
    case 'json': {
      if (value === null) {
        if (def.default === null) return { ok: true, value: null };
        return fail(value, 'valore null non consentito');
      }
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed === '') return fail(value, 'JSON vuoto');
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed === null && def.default !== null) {
            return fail(value, 'valore null non consentito');
          }
          return { ok: true, value: parsed };
        } catch (_err) {
          return fail(value, 'JSON non valido');
        }
      }
      if (typeof value === 'object') {
        try {
          JSON.stringify(value);
        } catch (_err) {
          return fail(value, 'oggetto non serializzabile in JSON');
        }
        return { ok: true, value };
      }
      return fail(value, 'tipo non valido: atteso oggetto/array JSON');
    }
    default:
      return fail(value, `tipo schema sconosciuto: ${def.type}`);
  }
}

export function validateValue(key, value) {
  const def = getKeyDef(key);
  if (!def) return fail(value, `chiave sconosciuta: ${key}`);

  const normalized = normalizeValue(def, value);
  if (!normalized.ok) return fail(value, normalized.error);

  let next = normalized.value;

  if (Array.isArray(def.enum) && !def.enum.includes(next)) {
    return fail(value, `valore non consentito per "${key}"`);
  }
  if (typeof next === 'number') {
    if (typeof def.min === 'number' && next < def.min) {
      return fail(value, `valore inferiore al minimo (${def.min})`);
    }
    if (typeof def.max === 'number' && next > def.max) {
      return fail(value, `valore superiore al massimo (${def.max})`);
    }
  }

  return { ok: true, value: next, error: null };
}

export { BACKUP_APP_ID };
