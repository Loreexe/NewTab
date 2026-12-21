# Inventario storage, globali `window.*` e API `chrome.*`

Base: branch `rewrite/v2`, codice attuale in `src/` (manifest v1.2.2).
Metodo: sola lettura con `rg`/`sed` su `src/**/*.js` e `src/index.html`. Le righe citate sono verificabili sul sorgente.

## 1. Chiavi di storage

Tutte le chiavi passano da `AppStorage` (`src/shared/storage.js`), che usa `chrome.storage.local` e delega a `window.localStorage` solo come fallback (`src/shared/storage.js:14-15`, `:25`, `:84-109`) e per la migrazione una tantum (`src/shared/storage.js:158-201`).
Nessun uso diretto di `localStorage` o `chrome.storage` è presente nei componenti; `src/index.html` non contiene accessi allo storage.

Legenda formati: **bool-string** = stringa `'true'`/`'false'`; **JSON-string** = `JSON.stringify(...)`; **num-string** = numero salvato come stringa (`String(value)`); **stringa** = testo semplice.

| Chiave | Formato valore osservato | File:riga lettura | File:riga scrittura | Default/fallback visibile | Segreto? | Cache/volatile? |
|---|---|---|---|---|---|---|
| `__appstorage_migrated_v1` (interna) | booleano `true` (scritto direttamente in `chrome.storage.local`) | `src/shared/storage.js:174` | `src/shared/storage.js:116`, `src/shared/storage.js:183` | assente = migrazione da localStorage ancora da eseguire | no | no |
| `activeEngine` | stringa (`google`, `perplexity`, …) | `src/components/searchbar/barradiricerca.js:104` | `src/components/searchbar/barradiricerca.js:136` | `null` → usa `defaultSearchEngine` (`barradiricerca.js:104`) | no | no |
| `active_central_tab` | stringa (id tab) | `src/components/central-tabs/central-tabs.js:241` | `src/components/central-tabs/central-tabs.js:168` | `null` (`central-tabs.js:241`) | no | no |
| `aiSearchEnabled` | bool-string | `src/components/searchbar/barradiricerca.js:100`, `src/components/settings/impostazioni.js:1019` | `src/components/settings/impostazioni.js:1151` | `true` (confronto `!== 'false'`, `barradiricerca.js:100`) | no | no |
| `calendar_active_ids` | JSON-string (array di id) | `src/components/calendar/calendario.js:27` | `src/components/calendar/calendario.js:895`, `src/components/calendar/calendario.js:1835` | `null` (`calendario.js:27-33`) | no | no |
| `calendar_current_view` | stringa (`week`, …) | `src/components/calendar/calendario.js:21` | `src/components/calendar/calendario.js:1595` | `'week'` (`calendario.js:21`) | no | no |
| `calendar_local_events` | JSON-string (array eventi) | `src/components/calendar/calendario.js:192` | `src/components/calendar/calendario.js:202` | `[]` (`calendario.js:192-194`) | no | no |
| `central_tabs_enabled` | JSON-string (array: `calendar`,`rss`,`game`) | `src/components/central-tabs/central-tabs.js:34` (chiamata `:51`), `src/components/settings/impostazioni.js:998`, `src/components/calendar/calendario.js:1857` | `src/components/central-tabs/central-tabs.js:37` (seed), `src/components/settings/impostazioni.js:1085` | `['calendar','rss','game']` (`central-tabs.js:51`, `impostazioni.js:999`, `:1001`) | no | no |
| `central_tabs_iframes` | JSON-string (array `{id,name,url}`) | `src/components/central-tabs/central-tabs.js:34` (chiamata `:52`), `src/components/settings/impostazioni.js:1064`, `:1065`, `:1199`, `:1308` | `src/components/central-tabs/central-tabs.js:37` (seed), `src/components/settings/impostazioni.js:1226`, `:1319` | `[]` (`central-tabs.js:52`, seed `:37`) | no | no |
| `chat_api_key` | stringa (API key) | `src/components/chat/chat.js:15`, `src/components/settings/impostazioni.js:946` | `src/components/settings/impostazioni.js:1119` | `''`; fallback a `gemini_api_key` (`chat.js:15`, `impostazioni.js:946`) | sì | no |
| `chat_enabled` | bool-string | `src/shared/script.js:114`, `src/components/chat/chat.js:6`, `src/shared/defaults.js:26`, `src/components/settings/impostazioni.js:64` | `src/components/settings/impostazioni.js:1046` | `false` (`impostazioni.js:54`, `script.js:114`) | no | no |
| `chat_endpoint` | stringa (URL) | `src/components/chat/chat.js:19`, `src/components/settings/impostazioni.js:936` | `src/components/settings/impostazioni.js:1101` | `'https://api.openai.com/v1'` (`impostazioni.js:936`) | no | no |
| `chat_history` | JSON-string (array messaggi) | `src/components/chat/chat.js:74` | `src/components/chat/chat.js:81`, `src/components/chat/chat.js:85` | `[]` (`chat.js:74`) | no | no (persistente; esclusa dal backup come volatile, `impostazioni.js:1383`) |
| `chat_model` | stringa (`gpt-4o-mini`, `gemini-1.5-flash`, …) | `src/components/chat/chat.js:10`, `:45`, `src/components/settings/impostazioni.js:932` | `src/components/chat/chat.js:11` (migrazione), `src/components/settings/impostazioni.js:1096` | `'gpt-4o-mini'` (`impostazioni.js:932`, `:1096`) | no | no |
| `chat_provider` | stringa (`openai`, `gemini`, `deepseek`, `openrouter`, `groq`, `ollama`) | `src/components/chat/chat.js:24`, `:50`, `src/components/settings/impostazioni.js:928` | `src/components/settings/impostazioni.js:1093` | `'openai'` (`impostazioni.js:928`) | no | no |
| `countdown_enabled` | bool-string | `src/shared/script.js:117`, `src/components/countdown/countdown.js:3`, `src/shared/defaults.js:26`, `src/components/settings/impostazioni.js:64` | `src/components/settings/impostazioni.js:1046` | `false` (`impostazioni.js:57`) | no | no |
| `countdowns` | JSON-string (array) | `src/components/countdown/countdown.js:14` | `src/components/countdown/countdown.js:71`, `:119`, `:179` | `[]` (`countdown.js:14`) | no | no |
| `converter_enabled` | bool-string | `src/shared/script.js:120`, `src/shared/defaults.js:26`, `src/components/settings/impostazioni.js:64` | `src/components/settings/impostazioni.js:1046` | `false` (`impostazioni.js:60`) | no | no |
| `custom_links` | JSON-string (array categorie/links) | `src/components/settings/impostazioni.js:169`, `:176` | `src/components/settings/impostazioni.js:170`, `:180`, `:187`, `:198`, `:342`, `:399` | `window.DEFAULT_CATEGORIES` (`impostazioni.js:170-171`, definito in `src/components/settings/link_defaults.js:2`) | no | no |
| `defaultSearchEngine` | stringa (`google`, …) | `src/components/searchbar/barradiricerca.js:97`, `src/components/settings/impostazioni.js:1016` | `src/components/settings/impostazioni.js:1148` | `'google'` (`barradiricerca.js:97`, `impostazioni.js:1016`) | no | no |
| `dino_high_score` | num-string | `src/components/central-tabs/dino-game.js:753` | `src/components/central-tabs/dino-game.js:613` | `parseInt(savedScore,10) \|\| 0` (`dino-game.js:754`) | no | no |
| `gemini_api_key` | stringa (API key) | `src/components/chat/chat.js:15`, `src/components/settings/impostazioni.js:946` | `src/components/settings/impostazioni.js:1120` | `''` | sì | no |
| `google_calendar_access_token` | stringa (token OAuth) | `src/components/calendar/calendario.js:235`, `:361`, `:373`, `:519`, `src/components/settings/impostazioni.js:991` | `src/components/calendar/calendario.js:288` (+ `removeItem` `:241`) | `null` | sì | no (scadenza in `google_calendar_expires_at`) |
| `google_calendar_expires_at` | num-string (timestamp ms) | `src/components/calendar/calendario.js:235`, `:374` | `src/components/calendar/calendario.js:294` (+ `removeItem` `:242`) | `parseInt(...)` → `NaN` se assente (`calendario.js:374`) | no (metadato; escluso dal backup con i token) | no |
| `google_calendar_refresh_token` | stringa (token OAuth) | `src/components/calendar/calendario.js:234`, `:328`, `:498`, `:520` | `src/components/calendar/calendario.js:291` (+ `removeItem` `:243`) | `null` | sì | no |
| `google_client_id` | stringa (OAuth client id) | `src/components/calendar/calendario.js:298`, `:326`, `:395`, `src/components/settings/impostazioni.js:973` | `src/components/settings/impostazioni.js:1138` | `''` (`calendario.js:298`) | sì (in `SENSITIVE_KEYS`, `impostazioni.js:1376`) | no |
| `google_client_secret` | stringa (OAuth client secret) | `src/components/calendar/calendario.js:299`, `:327`, `:396`, `src/components/settings/impostazioni.js:978` | `src/components/settings/impostazioni.js:1143` | `''` | sì | no |
| `pomodoro_enabled` | bool-string | `src/shared/script.js:116`, `src/shared/defaults.js:26`, `src/components/settings/impostazioni.js:64` | `src/components/settings/impostazioni.js:1046` | `false` (`impostazioni.js:56`) | no | no |
| `pomodoro_long_time` | num-string (minuti) | `src/components/pomodoro/pomodoro.js:22` | `src/components/pomodoro/pomodoro.js:127` | `15` (`pomodoro.js:22`) | no | no |
| `pomodoro_short_time` | num-string (minuti) | `src/components/pomodoro/pomodoro.js:21` | `src/components/pomodoro/pomodoro.js:126` | `5` (`pomodoro.js:21`) | no | no |
| `pomodoro_work_time` | num-string (minuti) | `src/components/pomodoro/pomodoro.js:20` | `src/components/pomodoro/pomodoro.js:125` | `25` (`pomodoro.js:20`) | no | no |
| `profile_name` | stringa | `src/components/chat/chat.js:91`, `src/components/settings/impostazioni.js:941` | `src/components/settings/impostazioni.js:1107` | `''` → `"Utente"` (`chat.js:91`) | no (dato personale) | no |
| `rss_cache_<hash>` (dinamica) | JSON-string `{ts, items}` | `src/components/central-tabs/central-tabs.js:569` | `src/components/central-tabs/central-tabs.js:543` | `null` (fallback solo se cache < 24h, `central-tabs.js:569-573`) | no | sì |
| `rss_feeds` | JSON-string (array `{name,url}`) | `src/components/settings/impostazioni.js:1241` | `src/components/settings/impostazioni.js:1277`, `:1354` | `window.DEFAULT_RSS_FEEDS` (`impostazioni.js:1244`, `src/shared/defaults.js:4`) | no | no |
| `selected_rss_feed_url` | stringa (URL) | `src/components/central-tabs/central-tabs.js:366` | `src/components/central-tabs/central-tabs.js:635` | `null` → primo feed (`central-tabs.js:372`) | no | no |
| `sidebar-left-width` | stringa CSS (`NNNpx`) | `src/shared/script.js:73` | `src/shared/script.js:335` | 20% di `mainWidth`, minimo 200px (`script.js:77`, `:80`, `:84-85`) | no | no |
| `sidebar-right-width` | stringa CSS (`NNNpx`) | `src/shared/script.js:74` | `src/shared/script.js:359` | 20% di `mainWidth`, minimo 200px (`script.js:80`, `:85`) | no | no |
| `spotify_access_token` | stringa (token OAuth) | `src/components/spotify/spotify.js:223`, `:325`, `:659`, `:689` | `src/components/spotify/spotify.js:175` (+ `removeItem` `:238`) | `null` | sì | no (scadenza in `spotify_expires_at`) |
| `spotify_client_id` | stringa (OAuth client id) | `src/components/spotify/spotify.js:66`, `:143`, `:185`, `src/components/settings/impostazioni.js:955` | `src/components/settings/impostazioni.js:1128` | `''` | sì (in `SENSITIVE_KEYS`, `impostazioni.js:1376`) | no |
| `spotify_enabled` | bool-string | `src/shared/script.js:115`, `src/components/spotify/spotify.js:659`, `:678`, `src/shared/defaults.js:26`, `src/components/settings/impostazioni.js:64` | `src/components/settings/impostazioni.js:1046` | `true` (`impostazioni.js:55`; `script.js:115` e `spotify.js:659` usano `!== 'false'`) | no | no |
| `spotify_expires_at` | num-string (timestamp ms) | `src/components/spotify/spotify.js:224` | `src/components/spotify/spotify.js:180` (+ `removeItem` `:240`) | `null` | no (metadato; escluso dal backup con i token) | no |
| `spotify_refresh_token` | stringa (token OAuth) | `src/components/spotify/spotify.js:186`, `src/components/settings/impostazioni.js:965` | `src/components/spotify/spotify.js:177` (+ `removeItem` `:239`) | `null` | sì | no |
| `stocks_assets` | JSON-string (array asset) | `src/components/stocks/stocks.js:14` | `src/components/stocks/stocks.js:71`, `:99`, `:347`, `:356` | `null` → 4 asset predefiniti (`stocks.js:15-18`) | no | no |
| `stocks_cache` | JSON-string `{ts, prices}` | `src/components/stocks/stocks.js:172` | `src/components/stocks/stocks.js:261` | `null`; valida 5 min (`stocks.js:174`) | no | sì |
| `stocks_enabled` | bool-string | `src/shared/script.js:119`, `src/components/stocks/stocks.js:3`, `src/shared/defaults.js:26`, `src/components/settings/impostazioni.js:64` | `src/components/settings/impostazioni.js:1046` | `false` (`impostazioni.js:59`) | no | no |
| `sys_show_battery` | bool-string | `src/components/sysmonitor/sysmonitor.js:20` | `src/components/sysmonitor/sysmonitor.js:45` | `true` (`!== 'false'`, `sysmonitor.js:20`) | no | no |
| `sys_show_cpu` | bool-string | `src/components/sysmonitor/sysmonitor.js:18` | `src/components/sysmonitor/sysmonitor.js:43` | `true` (`!== 'false'`, `sysmonitor.js:18`) | no | no |
| `sys_show_ram` | bool-string | `src/components/sysmonitor/sysmonitor.js:19` | `src/components/sysmonitor/sysmonitor.js:44` | `true` (`!== 'false'`, `sysmonitor.js:19`) | no | no |
| `sysmonitor_enabled` | bool-string | `src/shared/script.js:118`, `src/components/sysmonitor/sysmonitor.js:4`, `src/shared/defaults.js:26`, `src/components/settings/impostazioni.js:64` | `src/components/settings/impostazioni.js:1046` | `false` (`impostazioni.js:58`) | no | no |
| `todo-sidebar-width` | stringa CSS (`NNNpx`) | `src/shared/script.js:369`, `src/shared/script.js:396` | `src/shared/script.js:385` | `'220px'` (`script.js:396`) | no | no |
| `todos` | JSON-string (array) | `src/components/todo/todo.js:7` | `src/components/todo/todo.js:11` | `[]` (`todo.js:7`) | no | no |
| `version_check_cache` | JSON-string `{ts, remoteVersion}` | `src/components/settings/aggiornamenti.js:66` | `src/components/settings/aggiornamenti.js:76` | `null`; TTL 6h (`aggiornamenti.js:11-12`) | no | sì |
| `weather_api_key` | stringa (API key) | `src/components/meteo/meteo.js:145`, `src/components/settings/impostazioni.js:948` | `src/components/settings/impostazioni.js:1121` | `null` → nessuna chiamata meteo senza key | sì | no |
| `weather_enabled` | bool-string | `src/shared/script.js:113`, `src/components/meteo/meteo.js:142`, `src/shared/defaults.js:26`, `src/components/settings/impostazioni.js:64` | `src/components/settings/impostazioni.js:1046` | `false` (`impostazioni.js:53`) | no | no |
| `weather_full_cache` | JSON-string `{ts, lat, lon, data}` | `src/components/meteo/meteo.js:171`, `:192` | `src/components/meteo/meteo.js:214` | `null`; valida 30 min, fallback 24h (`meteo.js:174`, `:195`) | no | sì |
| `weather_lat` | num-string | `src/components/meteo/meteo.js:146`, `src/components/settings/impostazioni.js:949` | `src/components/settings/impostazioni.js:1122` | `38.100470` (`meteo.js:146`, `impostazioni.js:127`) | no | no |
| `weather_lon` | num-string | `src/components/meteo/meteo.js:147`, `src/components/settings/impostazioni.js:950` | `src/components/settings/impostazioni.js:1123` | `13.353646` (`meteo.js:147`, `impostazioni.js:128`) | no | no |
| `widget-height-<section.id>` (dinamica) | stringa CSS (`NNNpx`) | `src/shared/script.js:222` | `src/shared/script.js:297`; caso speciale `widget-height-pomodoro-section` a `src/shared/script.js:225` | `weather 230px`, `chat 300px`, `pomodoro 310px`, `countdown 220px`, `sysmonitor 220px`, `stocks 220px`, `converter 180px`, altrimenti `200px` (`script.js:209-217`, `:227`) | no | no |
| `widgets_activated_once` | bool-string | `src/shared/script.js:121` | `src/shared/script.js:126`, `src/components/settings/impostazioni.js:1089` | `false` (`script.js:121`) | no | no |

Accessi generici (non una chiave fissa): esportazione backup in `src/components/settings/impostazioni.js:1394-1397` (`AppStorage.key(i)` + `getItem`), import in `:1468` (`clear`) e `:1474-1476` (`setItem` per ogni chiave del file). Le chiavi presenti nel backup vengono quindi lette/scritte in modo dinamico.

## 2. Globali `window.*`

Definizioni trovate nei file JS di `src/` (esclusi i globali nativi come `window.localStorage`, `window.location`, `window.open`, `window.addEventListener`).

| Nome | Definito in | File consumatori |
|---|---|---|
| `window.AdjustLayout` | `src/shared/script.js:407` | `src/components/central-tabs/central-tabs.js:229-230` |
| `window.AI_PROVIDERS` | `src/shared/defaults.js:12` | `src/components/settings/impostazioni.js:21`, `src/components/chat/chat.js:22`, `:51` |
| `window.anyLeftWidgetEnabled` | `src/shared/defaults.js:23` | `src/shared/script.js:124`, `src/components/settings/impostazioni.js:1088` |
| `window.AppIcons` | `src/shared/icons.js:79` | `src/components/settings/impostazioni.js:297`, `:302`, `:419`, `:496`, `:510`, `:539`, `:561`, `:589`, `:679`, `:701`, `:736`, `:794`, `:815`, `:865`; `src/components/sysmonitor/sysmonitor.js:88`; `src/components/chat/chat.js:218`, `:319` |
| `window.AppNet` | `src/shared/net.js:16` | `src/components/stocks/stocks.js:83`, `:181`, `:210`; `src/components/chat/chat.js:362`; `src/components/spotify/spotify.js:190`, `:332`; `src/components/meteo/meteo.js:184` |
| `window.AppOAuth` | `src/shared/oauth.js:26` | `src/components/settings/impostazioni.js:84`; `src/components/calendar/calendario.js:209`, `:261`; `src/components/spotify/spotify.js:3`, `:101` |
| `window.AppPkce` | `src/shared/pkce.js:20` | `src/components/calendar/calendario.js:217`; `src/components/spotify/spotify.js:41` |
| `window.AppSanitize` | `src/shared/sanitize.js:93` | `src/components/settings/impostazioni.js:145`; `src/components/chat/chat.js:101-102` |
| `window.AppStorage` | `src/shared/storage.js:263` | tutti i componenti che leggono/scrivono storage (vedi tabella §1), es. `src/shared/script.js`, `src/shared/defaults.js:26`, `src/components/**` |
| `window.CentralTabs` | `src/components/central-tabs/central-tabs.js:327` | `src/components/settings/impostazioni.js:1228`, `:1279`, `:1323`, `:1358` |
| `window.DEFAULT_CATEGORIES` | `src/components/settings/link_defaults.js:2` | `src/components/settings/impostazioni.js:170`, `:171`, `:179`, `:186` |
| `window.DEFAULT_RSS_FEEDS` | `src/shared/defaults.js:4` | `src/components/central-tabs/central-tabs.js:7`; `src/components/settings/impostazioni.js:1244` |
| `window.DinoGame` | `src/components/central-tabs/dino-game.js:6` | `src/components/central-tabs/central-tabs.js:213`, `:215`, `:217`, `:301`, `:304`, `:308` |
| `window.isGoogleCalendarConnected` | `src/components/calendar/calendario.js:1904` | `src/components/settings/impostazioni.js:989-990` |
| `window.logoutGoogleCalendar` | `src/components/calendar/calendario.js:1903` | `src/components/settings/impostazioni.js:1181-1182` |
| `window.logoutSpotify` | `src/components/spotify/spotify.js:721` | `src/components/settings/impostazioni.js:1168-1169` |
| `window.marked` | `src/shared/marked.min.js:11` (UMD: `g["marked"]=f()`) | `src/components/chat/chat.js:101`, `:102`, `:244` |

Nota: `src/shared/script.js:407` espone anche il metodo `refresh`; `src/components/central-tabs/central-tabs.js:327` espone `refresh`.

## 3. API `chrome.*`

| API | File:riga | Permesso implicato nel manifest |
|---|---|---|
| `chrome.identity.getRedirectURL` | `src/shared/oauth.js:7-8` | `identity` (`src/manifest.json`) |
| `chrome.identity.launchWebAuthFlow` | `src/components/calendar/calendario.js:445`; `src/components/spotify/spotify.js:92` | `identity` |
| `chrome.storage.local.get` | `src/shared/storage.js:22`, `:187`, `:206` | `storage` |
| `chrome.storage.local.set` | `src/shared/storage.js:74`, `:116`, `:183` | `storage` |
| `chrome.storage.local.remove` | `src/shared/storage.js:73` | `storage` |
| `chrome.storage.local.clear` | `src/shared/storage.js:114` | `storage` |
| `chrome.storage.onChanged.addListener` | `src/shared/storage.js:217` | `storage` |
| `chrome.runtime.getManifest` | `src/components/settings/aggiornamenti.js:29-30`; `src/components/chat/chat.js:284-285` | nessun permesso (API `runtime` sempre disponibile) |
| `chrome.runtime.lastError` | `src/components/settings/impostazioni.js:155-156`; `src/components/sysmonitor/sysmonitor.js:149`; `src/components/calendar/calendario.js:446-447`; `src/components/spotify/spotify.js:96-97` | nessun permesso |
| `chrome.permissions.request` | `src/components/settings/impostazioni.js:150-154` | `optional_host_permissions` (`https://*/*`, `http://*/*`) richiesto a runtime |
| `chrome.system.cpu.getInfo` | `src/components/sysmonitor/sysmonitor.js:207-209` | `system.cpu` |
| `chrome.system.memory.getInfo` | `src/components/sysmonitor/sysmonitor.js:248-250` | `system.memory` |

Namespace distinti usati: `identity`, `storage`, `runtime`, `permissions`, `system`.

## 4. Chiavi duplicate o legacy

- **`chat_api_key` / `gemini_api_key`**: stessa API key scritta in entrambe le chiavi al salvataggio (`src/components/settings/impostazioni.js:1119-1120`) e letta con fallback incrociato (`src/components/chat/chat.js:15`, `src/components/settings/impostazioni.js:946`). `gemini_api_key` è il nome legacy.
- **`chat_model` legacy**: migrazione automatica da `gemini-2.5-flash` a `gemini-1.5-flash` all'avvio (`src/components/chat/chat.js:10-11`).
- **Token OAuth divisi su più chiavi**: Spotify `spotify_access_token` + `spotify_refresh_token` + `spotify_expires_at` (`src/components/spotify/spotify.js:175-180`, `:223-224`, `:238-240`); Google `google_calendar_access_token` + `google_calendar_refresh_token` + `google_calendar_expires_at` (`src/components/calendar/calendario.js:288-294`, `:234-243`, `:373-374`, `:519-520`). La presenza del refresh token è usata come indicatore di connessione (`calendario.js:234-235`, `spotify.js:185-186`).
- **Prefisso interno `__appstorage_`**: `__appstorage_migrated_v1` è una chiave di servizio esclusa dalla cache applicativa (`src/shared/storage.js:17-18`, `:35-37`, `:209`).
- **Chiavi dinamiche con prefisso**: `rss_cache_<hash>` (`src/components/central-tabs/central-tabs.js:403-410`) e `widget-height-<section.id>` (`src/shared/script.js:222`, `:297`), inclusa l'istanza letterale `widget-height-pomodoro-section` (`src/shared/script.js:225`).

## 5. Note e anomalie

1. `AppStorage` è l'unico punto di accesso a `chrome.storage.local`; i componenti non chiamano mai `chrome.storage` direttamente (unica eccezione: un commento in `src/components/central-tabs/dino-game.js:751`).
2. `localStorage` non è usato direttamente dai componenti: compare solo nel fallback e nella migrazione dentro `src/shared/storage.js:84-109`, `:158-201`.
3. `src/index.html` non contiene accessi a storage (`localStorage`, `chrome.storage` o `AppStorage`): solo tag `<script>` (`src/index.html:963-987`).
4. I valori booleani sono stringhe: `'true'`/`'false'`; Spotify (`spotify_enabled`) e `aiSearchEnabled`/`sys_show_*` usano la semantica opposta `!== 'false'` (default attivo), gli altri widget `=== 'true'` (default spento).
5. `weather_lat`/`weather_lon`, `pomodoro_*_time`, `dino_high_score`, `*_expires_at` sono numeri salvati come stringhe (`String(value)` in `src/shared/storage.js:92`).
6. `chat_history` è persistente ma esclusa dal backup come "volatile" (`src/components/settings/impostazioni.js:1383`), insieme a `weather_full_cache`, `stocks_cache`, `version_check_cache` e alle chiavi con prefisso `rss_cache_`.
7. Il backup esporta tutte le chiavi tranne segreti/volatili (`src/components/settings/impostazioni.js:1393-1410`) e l'import cancella lo storage prima di riscrivere (`:1468-1476`).
8. `spotify_client_id` e `google_client_id` sono trattati come sensibili dal backup (`src/components/settings/impostazioni.js:1374-1380`), anche se i client ID OAuth non sono segreti in senso stretto.
9. `central_tabs_enabled` viene inizializzata da `readStoredArray` con `['calendar','rss','game']` (`src/components/central-tabs/central-tabs.js:33-43`, `:51-52`), mentre `central_tabs_iframes` parte da `[]`.
10. `AppStorage.getJSON` restituisce il fallback anche per JSON corrotto, evitando il blocco del widget (`src/shared/storage.js:136-146`).

---

## Riepilogo

- **Chiavi storage**: 57 chiavi statiche + 2 pattern dinamici (`rss_cache_<hash>`, `widget-height-<section.id>`), per un totale di 59 voci in tabella; a queste si aggiungono gli accessi generici di backup/import.
- **Globali `window.*`**: 17 in tabella — 16 definiti nel codice del progetto più `window.marked`, definito dal bundle UMD `marked.min.js`.
- **API `chrome.*`**: 5 namespace (`identity`, `storage`, `runtime`, `permissions`, `system`) e 12 chiamate distinte in tabella.
- **Dubbi**: nessun dato lasciato "da verificare"; i valori di default sono ricavati dal codice. La formattazione esatta dei valori complessi (`stocks_assets`, `custom_links`, `central_tabs_iframes`, `calendar_local_events`) è JSON prodotto dai rispettivi `JSON.stringify`, non uno schema formalizzato.
