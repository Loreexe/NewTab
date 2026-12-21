# Report Fase 2 — Piattaforma servizi: SW, OAuth unico, provider, cache (Gate interno)

Branch: `rewrite/v2` — nessun commit/push. Data: 2026-12-21. Precedente: Gate 1 approvato dall'utente.

## Implementato
- **Service worker coordinatore** (`src/background/service-worker.js`, `scheduler.js`):
  - store proprio inizializzato su `AppStorage` ora **worker-safe** (nessun DOM/localStorage richiesto; `onExternalChange` per notificare le pagine);
  - allarme `newtab-provider-sync` ogni minuto (permesso `alarms`);
  - aggiornamento cache **meteo** (TTL 30 min) e **stocks** (TTL 5 min) con fetch dal SW, scrittura `weather_full_cache`/`stocks_cache` e notifica `APP_CACHE_UPDATED`; errori isolati;
  - tick `APP_SYNC_TICK` verso calendar/spotify throttlato a 5 minuti;
  - messaggi `APP_PING`, `APP_SYNC_NOW` (force) con summary.
- **Core**:
  - `src/core/oauth-client.js`: client PKCE+refresh single-flight condiviso Spotify/Google; access token + scadenza in `chrome.storage.session` (fallback memoria), refresh token/client/secret nello store locale; `migrateLegacyTokens()`, gestione `invalid_grant`/429 Retry-After, scope Google reali.
  - `src/core/cache.js` (helper SWR), `src/core/permissions.js` (host on-demand), provider in `src/core/providers/`: `weather.js`, `stocks.js` (CoinGecko+Yahoo forma compatibile renderer), `rss.js` (parser XML puro RSS/Atom, nessun DOMParser, hash cache storico), `ai.js` (endpoint, request, delta, parser SSE).
  - `src/core/messages.js`: aggiunti `SYNC_TICK`, `SYNC_NOW`, `CACHE_UPDATED`.
- **Widget**:
  - **Meteo**: niente più fetch/polling in pagina; rendering da cache SW, `onExternalChange`, stati `ui-notice` (loading/cache/errore + Riprova), solo icone SVG locali.
  - **Stocks**: niente polling/visibility fetch; rendering da cache SW e `SYNC_NOW`, provider per validazione simboli, stati loading/cache/errore; rimossi setInterval.
  - **RSS**: rimosso `rss2json`; fetch diretto con `fetchFeed` e cache compatibile; richiesta permesso host all'aggiunta di un feed; rimossi host statici rss2json, aggiunti domini dei feed di default.
  - **Spotify**: OAuth unico + sessione; tutte le fetch API via AppNet; refresh su 401 singolo; logout async; listener `SYNC_TICK`; polling 10s solo tab visibile/online.
  - **Google Calendar**: OAuth unico + sessione; rimossi PKCE/identity manuali e timer `setInterval`; refresh da `SYNC_TICK` con Web Locks (`newtab-calendar-sync`) + visibilitychange; tutte le fetch via AppNet; revoca/logout async; helper impostazioni sync compatibile (`refresh_token`).
  - **Chat**: streaming SSE incrementale con parser provider, fallback JSON non-stream, timeout 60s.
- **Design system stati** (Muse): `src/ui/states.css` + galleria `docs/rewrite/ui-states-preview.html` (notice info/success/warning/danger, badge cache, spinner, skeleton, offline banner, empty state). Collegato in `index.html`.
- **Fixture/test**: fixture provider deterministiche in `tests/fixtures/phase2/` (SubQ), 61 nuovi test unit (109 totali), `tools/verify-phase2.mjs` (7 controlli e2e), harness con stub feed/OWM/CoinGecko/Yahoo/Spotify; screenshot per fase.

## Verifiche (gate interno)
- `npm run lint` → OK
- `npm test` → **16 file, 109 test passati**
- `npm run check:syntax` → OK (46 file JS in `src/`)
- `npm run test:e2e` → **Fase 1 7/7 + Fase 2 7/7**:
  - SW ping + alarm `newtab-provider-sync`
  - `APP_SYNC_NOW` con provider disabilitati → skip/skip
  - RSS diretto ANSA parsato (incluso link CDATA/entità), nessuna richiesta rss2json
  - meteo+stocks da cache fresca con 0 fetch provider, icone locali
  - scheduler SW aggiorna cache stale meteo+stocks via fetch stub e la pagina si aggiorna
  - token Spotify legacy migrato da local a session, UI player visibile
  - 0 errori console/page
- `VISUAL_PHASE=phase-2 npm run test:visual` → 11 screenshot in `artifacts/visual/phase-2/` (baseline parità + provider-cache + weather/stocks widget + states-preview), 0 errori.

## File visuali da controllare
- [states-preview.png](/home/dev/progetti/NewTab/artifacts/visual/phase-2/states-preview.png)
- [providers-cache-1440x900.png](/home/dev/progetti/NewTab/artifacts/visual/phase-2/providers-cache-1440x900.png)
- [weather-cached-1440x900.png](/home/dev/progetti/NewTab/artifacts/visual/phase-2/weather-cached-1440x900.png), [stocks-cached-1440x900.png](/home/dev/progetti/NewTab/artifacts/visual/phase-2/stocks-cached-1440x900.png)
- [dashboard-1440x900.png](/home/dev/progetti/NewTab/artifacts/visual/phase-2/dashboard-1440x900.png) (parità baseline)

## Limiti consapevoli / rinvii
- **Permessi host**: rimossi `api.rss2json.com` e aggiunti permessi on-demand per feed custom/endpoint AI; gli host statici di meteo/stocks/Spotify/Google/AI restano in manifest e la loro riduzione a permessi opzionali è rimandata alla Fase 7 (per non rompere i flussi esistenti e la riproducibilità e2e).
- **Spotify polling**: resta un polling 10s in pagina (solo tab visibile/online) perché la riproduzione richiede aggiornamenti frequenti; il SW invia comunque tick 5 min.
- **Calendar**: il tick SW è ogni 5 minuti; nessun timer `setInterval` in pagina; sync iniziale e su visibilitychange restano.
- **Meteo/Stocks**: il refresh forzato avviene via `APP_SYNC_NOW` (aggiorna entrambi i provider abilitati) finché non ci sarà un comando per-provider in Fase 5/6.
- Restano da migrare `custom_links`/iframe/RSS settings a store tipizzato e il mount/unmount senza reload (Fase 7).
- Service worker non esegue ancora OAuth refresh in background (i client sono nei widget); refresh token in session/local gestito dai client condivisi. Eventuale centralizzazione nel SW in Fase 5/6 se necessaria per l'agente.
