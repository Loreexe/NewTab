# Tooling di sviluppo e test — Fase 0

Strumenti **dev-only** aggiunti alla radice del repository per test unitari, lint,
verifica sintattica e screenshot baseline dell'estensione MV3 caricata unpacked da `src/`.
Nessun file dentro `src/` è stato modificato: il runtime resta JavaScript vanilla senza
build né dipendenze.

## File aggiunti

| Percorso | Scopo |
| --- | --- |
| `package.json` / `package-lock.json` | Dipendenze dev e script npm (`private: true`, esclusi dal runtime) |
| `eslint.config.mjs` | Flat config ESLint per `src/` (browser + chrome + `AppStorage`) e per tooling/test Node |
| `vitest.config.mjs` | Configurazione Vitest (`tests/**/*.test.mjs`, ambiente Node) |
| `tools/check-syntax.mjs` | `node --check` su tutti i `.js` in `src/` |
| `tools/harness/extension.mjs` | Harness Playwright: estensione unpacked, seed storage, blocco rete, clock fisso, raccolta errori |
## Aggiornamento Fase 1-2
- Default output: `artifacts/visual/phase-1/` (o `VISUAL_PHASE=phase-N`); `VISUAL_EXT_DIR` permette di fotografare un'altra copia di `src/`.
- `npm run test:e2e` esegue `verify-phase1.mjs` (7 controlli) e `verify-phase2.mjs` (7 controlli: SW ping/alarm, `APP_SYNC_NOW`, RSS diretto, meteo/stocks da cache, refresh scheduler, migrazione token session).
- Stub rete Fase 2: feed RSS/Atom (`tests/fixtures/phase2/feed-*.xml`), OpenWeatherMap, CoinGecko, Yahoo chart, Spotify `me/player` 204. `rss2json` non è più usato né stubbato.

| `tools/screenshots.mjs` | Genera gli screenshot in `artifacts/visual/<fase>/` (fase da `VISUAL_PHASE`, default `phase-1`) |
| `tests/unit/manifest.test.mjs` | 5 smoke test su manifest MV3, CSP, newtab e assenza script inline |
| `tests/fixtures/baseline-storage.json` | Fixture storage baseline (default da codice + dati test To-Do/Calendario) |
| `tests/fixtures/README.md` | Documentazione chiave per chiave della fixture |
| `.github/workflows/ci.yml` | CI GitHub Actions su Node 22 e 24 |
| `docs/rewrite/tooling.md` | Questo documento |

## Versioni installate

Verificate con `npm ls --depth=0` (Node locale `v26.13.1`, npm `11.20.0`):

| Pacchetto | Versione |
| --- | --- |
| `vitest` | `5.1.2` |
| `playwright` | `1.65.1` (pinned: corrisponde a `chromium-1255` in `~/.cache/ms-playwright`) |
| `eslint` | `10.17.0` |
| `@eslint/js` | `10.0.1` |
| `globals` | `17.15.0` |
| `@axe-core/playwright` | `4.14.1` (installato, non ancora usato nei test) |

`npm install` ha completato con 0 vulnerabilità.

## Script npm

```bash
npm run lint          # eslint .
npm test              # vitest run
npm run test:visual   # node tools/screenshots.mjs
npm run check:syntax  # node --check su tutti i .js in src/
```

## Harness Playwright (`tools/harness/extension.mjs`)

- **Chromium full**: cerca `~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome`
  (escludendo `chromium_headless_shell`), con override via
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. In questo ambiente usa
  `/home/dev/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`.
- **Extension ID**: calcolato dalla chiave `key` (DER base64) di `src/manifest.json`
  con SHA-256 → primi 16 byte → nibble `0-f` mappati su `a-p`. Risultato verificato a
  runtime confrontandolo con `chrome.runtime.id`:
  `bpcgidbbmoafcgeojinfhjfeacnficll`.
- **Caricamento**: `chromium.launchPersistentContext` con
  `--disable-extensions-except=<src>` e `--load-extension=<src>`, poi navigazione su
  `chrome-extension://<id>/index.html`.
- **Seed storage**: `seedStorage(fixture)` esegue `chrome.storage.local.clear()`,
  imposta la fixture più `__appstorage_migrated_v1: 'true'`, ricarica la pagina e
  attende che la dashboard sia pronta (`window.AppStorage`, `window.CentralTabs`,
  orologio, sidebar destra, immagini e font).
- **Rete esterna**: tutte le richieste `http(s)://` sono intercettate e soddisfatte
  localmente (nessuna rete reale):
  - manifest GitHub → manifest locale;
  - `api.rss2json.com` → JSON deterministico con 3 notizie stub;
  - altro → HTTP 204.
- **Data/ora**: `page.clock.setFixedTime(new Date('2026-03-15T10:00:00Z'))` con
  `timezoneId: 'Europe/Rome'` (11:00 locali, `Dom-15-Mar`).
- **Errori**: raccoglie `console` di tipo `error` e `pageerror` in
  `ext.consoleErrors` / `ext.pageErrors` (esposti anche come `ext.errors`).

### Nota headless / display

Con Chromium full e `headless: true` (nuova modalità headless) l'estensione viene
caricata correttamente **senza xvfb e senza `DISPLAY`** (verificato in questo ambiente
con `DISPLAY` vuoto). Non serve quindi `xvfb-run` né in locale né in CI.
Fallback pronto se una futura versione di Chromium rompesse il supporto estensioni
in headless: `NEWTAB_HEADLESS=false xvfb-run -a npm run test:visual` (in CI `xvfb-run`
è già disponibile su `ubuntu-latest`).

### Workaround librerie di sistema (solo questo ambiente locale)

In questo container mancano `libatk-1.0.so.0`, `libatk-bridge-2.0.so.0`,
`libasound.so.2`, `libatspi.so.0`. Sono presenti copie in
`/tmp/opencode/chromelibs/root/usr/lib/x86_64-linux-gnu`. L'harness aggiunge
automaticamente a `LD_LIBRARY_PATH` le directory esistenti tra:
`NEWTAB_CHROMIUM_LIB_DIR`, `/tmp/opencode/chromelibs/root/usr/lib/x86_64-linux-gnu`,
`/tmp/opencode/libs/root/usr/lib/x86_64-linux-gnu`.
In CI le librerie sono installate da `npx playwright install --with-deps chromium`
e il workaround non si attiva.

## Fixture baseline

`tests/fixtures/baseline-storage.json` replica i default ricavati dal codice
(vedi `tests/fixtures/README.md` per la tabella completa) e aggiunge 3 todo e 4
eventi calendario nella settimana 9–15 marzo 2026 per rendere visibili gli stati
di To-Do e Calendario.

## Comandi eseguiti e risultati

```text
$ npm run lint
> eslint .
(nessun output, exit 0)

$ npm test
Test Files  1 passed (1)
     Tests  5 passed (5)
(exit 0)

$ npm run check:syntax
check:syntax: OK (26 file JS verificati in src/)
(exit 0)

$ npm run test:visual
[visual] fixture: tests/fixtures/baseline-storage.json
[visual] data fissata: 2026-03-15T10:00:00Z (Europe/Rome)
[visual] chromium: /home/dev/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome
[visual] extension id: bpcgidbbmoafcgeojinfhjfeacnficll
[visual] Totale file: 7
[visual] Richieste esterne intercettate: 4
[visual] Console errors: 0
[visual] Page errors: 0
(exit 0)
```

## Screenshot generati (`artifacts/visual/phase-0/`)

- `dashboard-1920x1080.png`
- `dashboard-1440x900.png`
- `dashboard-1280x720.png`
- `todo-expanded-1440x900.png`
- `todo-widget-1440x900.png`
- `calendar-tab-1440x900.png`
- `calendar-panel-1440x900.png`

La cartella `artifacts/` è già esclusa da Git tramite `.git/info/exclude`; in CI gli
screenshot vengono caricati come artifact `visual-baseline-node-<22|24>`.

## CI (`.github/workflows/ci.yml`)

Matrice Node `22` e `24`: `npm ci` → `npm run lint` → `npm test` →
`npm run check:syntax` → `npx playwright install --with-deps chromium` →
`npm run test:visual` (headless, senza xvfb) → upload artifact
`artifacts/visual/phase-0/`.

## Limitazioni note

- `playwright` è pinnato a `1.65.1` per allinearsi al Chromium `1255` già in cache;
  aggiornando Playwright va aggiornata anche la cache/installazione Chromium.
- Gli screenshot sono baseline visuali statiche: non c'è ancora un confronto pixel
  automatico né test di accessibilità con `@axe-core/playwright`.
- Le richieste esterne sono stub deterministici: i test visuali non verificano
  integrazioni reali (meteo, RSS, Spotify, Google Calendar, aggiornamenti).
- La fixture usa dati di esempio per To-Do e Calendario; il resto dei valori deriva
  dai default del codice.
- Il lint su `src/` usa regole minime compatibili con il codice storico
  (nessuna modifica a `src/` richiesta); regole più strict richiederebbero un
  intervento dedicato sul runtime.
- Nessun commit/push eseguito (vincolo del task); nessun file in `docs/rewrite/`
  diverso da questo è stato toccato.
