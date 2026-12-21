# Fixture di storage — baseline fase 0

`baseline-storage.json` è uno stato di `chrome.storage.local` che rispecchia i default
letti dal codice sorgente attuale, con l'aggiunta di dati di esempio per To-Do e
Calendario locale così da rendere verificabili gli screenshot baseline.

Tutti i valori sono stringhe (o JSON serializzato in stringa) perché `AppStorage`
legge e scrive con la stessa semantica di `localStorage`. Il flag interno
`__appstorage_migrated_v1` viene aggiunto dall'harness al momento del seed, non è
presente nel file.

## Chiavi e provenienza

| Chiave | Valore | Fonte nel codice |
| --- | --- | --- |
| `weather_enabled` | `"false"` | default `defaultOn: false` in `impostazioni.js`; `script.js` richiede `=== 'true'` |
| `chat_enabled` | `"false"` | idem; `chat.js` esce se non è `'true'` |
| `spotify_enabled` | `"true"` | default `defaultOn: true` in `impostazioni.js`; `script.js` attivo salvo `'false'` |
| `pomodoro_enabled` | `"false"` | default `defaultOn: false` in `impostazioni.js` |
| `countdown_enabled` | `"false"` | default `defaultOn: false`; `countdown.js` esce se non è `'true'` |
| `sysmonitor_enabled` | `"false"` | default `defaultOn: false`; `sysmonitor.js` esce se non è `'true'` |
| `stocks_enabled` | `"false"` | default `defaultOn: false`; `stocks.js` esce se non è `'true'` |
| `converter_enabled` | `"false"` | default `defaultOn: false` in `impostazioni.js` |
| `widgets_activated_once` | `"false"` | default assente/false in `script.js`: mostra il segnaposto "Aggiungi Widget" |
| `central_tabs_enabled` | `["calendar","rss","game"]` | fallback `readStoredArray('central_tabs_enabled', [...])` in `central-tabs.js` |
| `central_tabs_iframes` | `[]` | fallback `readStoredArray('central_tabs_iframes', [])` in `central-tabs.js` |
| `active_central_tab` | `"calendar"` | fallback alla prima tab disponibile in `central-tabs.js` |
| `calendar_current_view` | `"week"` | default in `calendario.js` |
| `calendar_active_ids` | `["local"]` | unico calendario locale (`LOCAL_CALENDAR_ID = 'local'`) |
| `calendar_local_events` | 4 eventi di esempio | **dati di test**, non default: eventi nella settimana 9–15 marzo 2026 |
| `todos` | 3 todo di esempio | **dati di test**, non default: `todo.js` usa `[]` come fallback |
| `countdowns` | `[]` | fallback `AppStorage.getJSON('countdowns', [])` in `countdown.js` |
| `custom_links` | `window.DEFAULT_CATEGORIES` | copiato da `src/components/settings/link_defaults.js` |
| `rss_feeds` | `window.DEFAULT_RSS_FEEDS` | copiato da `src/shared/defaults.js` |
| `selected_rss_feed_url` | URL ANSA | primo feed di default; in `central-tabs.js` fallback a `rssFeeds[0]` |
| `defaultSearchEngine` | `"google"` | default in `barradiricerca.js` / `impostazioni.js` |
| `activeEngine` | `"google"` | default in `barradiricerca.js` |
| `aiSearchEnabled` | `"true"` | default `!== 'false'` in `barradiricerca.js` |
| `dino_high_score` | `"0"` | default `0` in `dino-game.js` |

## Data/ora fissata

L'harness e `tools/screenshots.mjs` congelano l'orologio a
`2026-03-15T10:00:00Z` con timezone `Europe/Rome` (11:00 locali). Gli eventi del
calendario sono scelti nella settimana lunedì 9 – domenica 15 marzo 2026, così la
vista "Settimana" mostra sempre gli stessi eventi.

## Rete esterna

L'harness intercetta tutte le richieste `http(s)` esterne:
- `raw.githubusercontent.com/.../src/manifest.json` → manifest locale (nessuna rete reale);
- `api.rss2json.com/...` → risposta JSON deterministica con 3 notizie stub;
- qualsiasi altra richiesta esterna → HTTP 204 senza body.
