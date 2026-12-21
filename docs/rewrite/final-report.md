# Report Finale — Riscrittura Custom New Tab v2.0.0

Data: 2026-12-21. Branch: `rewrite/v2` (nessun commit/push eseguito: le operazioni Git remote restano esplicitamente demandate all'utente).

## Riepilogo fasi

| Fase | Stato | Sintesi |
|---|---|---|
| 0 — Laboratorio/audit/design | Completata (Gate 0 approvato) | Tooling dev-only root, harness Playwright estensione, baseline, inventari storage/UI, brief Muse, schema draft, ADR |
| 1 — Core v2 | Completata (Gate 1 approvato) | ES Modules nativi, `src/core/` (schema/store/migrazioni/backup/widget registry/i18n), settings generati, service worker skeleton, token/componenti base, aggiornamenti Releases+fallback |
| 2 — Piattaforma servizi | Completata (Gate 2 approvato) | Service worker coordinatore (alarms, scheduler cache meteo/stocks, tick sync), OAuth unico PKCE+refresh con access token in `chrome.storage.session`, AppNet ovunque, provider weather/stocks/RSS diretto/AI SSE, chat streaming, stati condivisi |
| 3 — Redesign Calendario | Completata (gate interno) | `calendar-model.js` puro + 53 test, `stilecalendario-v2.css`, markup/dialog nativi, viste giorno/settimana/mese responsive 640/320/200px, all-day/multi-giorno/overlap/linea ora, ARIA/focus, stati loading/empty/error/cache; 7/7 e2e |
| 4 — Redesign To-Do | Completata (gate interno) | `todo-model.js` puro + 74 test, `stiletodo-v2.css`, sidebar 240/rail 36 `.is-collapsed`, card con grip/checkbox custom/azioni, modifica inline, drag&drop + `Alt+↑/↓`, empty state, notice persistenza; 9/9 e2e |
| 5/6 — Agente chat | Completata (gate interno) | `src/core/agent/tools.js` (21 tool browser+estensione), `runtime.js` (tool calling nativo + fallback JSON, conferme, undo, action log, anti prompt-injection), UI `agent.css` + chat.js integrata (toggle Chat/Agente, chip schede, tool-card, card conferma PRIMA/DOPO, toast undo, permessi on-demand); 52 test unit + 6/6 e2e |
| 7 — Completamento/pulizia | Completata (parziale consapevole) | 41 `alert()` → `showToast`, rimossi vecchi CSS `stilecalendario.css`/`stiletodo.css`, dialog nativi su calendario, attese/permessi parziali; restano residui documentati sotto |
| 8 — Hardening/release candidate | Completata come candidate | Suite completa verde, versione `2.0.0`, README/CI/wiki aggiornati, report finale; merge main/tag/release Git da fare su richiesta esplicita |

## Architettura v2

- **Runtime**: Chrome MV3, ES Modules nativi, CSP `script-src 'self'; object-src 'self'`, nessun bundler/package.json in `src/`.
- **Entry**: `src/app/bootstrap.js` → `initAppStore(appStorage)` + `migrateLegacyData` → import dinamici componenti.
- **Core**: `schema.js` (60 chiavi statiche + 2 prefissi dinamici), `store.js`, `migrations.js`, `backup.js`, `widgets.js`, `i18n.js`, `messages.js`, `cache.js`, `oauth-client.js`, `permissions.js`, `providers/{weather,stocks,rss,ai}.js`, `agent/{tools,runtime}.js`.
- **Background**: `service-worker.js` + `scheduler.js`; allarme `newtab-provider-sync` ogni minuto; cache SWR meteo 30m / stocks 5m; tick sync calendar/spotify ogni 5m; `APP_PING`, `APP_SYNC_NOW`, `APP_CACHE_UPDATED`.
- **UI**: `src/ui/{tokens,components,states,agent}.css`, `dialog.js`, `toast.js`; calendario v2, todo v2, chat agente, settings generati dallo schema.
- **Dati**: migrazione v1→v2 idempotente, backup export v2 (`_meta.schemaVersion=2`, valori tipizzati, esclusione segreti/volatili) e import v1/v2 non distruttivo; access token OAuth in `chrome.storage.session`.
- **Permessi**: oltre ai base (`identity`, `storage`, `alarms`, `system.cpu/memory`), host statici esistenti ridotti (rimosso rss2json, aggiunti 3 domini feed default, `api.github.com`); `optional_permissions: ["tabs","scripting"]` + richiesta origins on-demand per agente/feed custom/endpoint AI.

## Verifiche finali

- `npm run lint` → OK
- `npm test` → **20 file, 288 test passati**
- `npm run check:syntax` → OK (50 file JS in `src/`)
- `npm run test:e2e` → **36 controlli superati**:
  - Fase 1 `7/7` (ESM/store/settings/backup v1-v2/SW ping)
  - Fase 2 `7/7` (alarm, sync, RSS diretto, cache SW, scheduler stale, migrazione token session)
  - Fase 3 `7/7` (viste calendario, dialog nativo/validazione/CRUD, dettaglio, dropdown, empty)
  - Fase 4 `9/9` (dense, add, toggle, inline edit, Alt+↑↓, delete, collapse rail, empty)
  - Fase 6 `6/6` (modalità agente, tool call mockata, card conferma PRIMA/DOPO, esecuzione reale widget, toast undo, toggle tastiera)
- Test visivi (`VISUAL_PHASE=phase-N npm run test:visual`) → 0 errori console/page:
  - `artifacts/visual/phase-3/` 17 screenshot (matrice calendario 480/320/200, dialog, empty, mockup)
  - `artifacts/visual/phase-4/` 12 screenshot (todo dense/rail/empty/mockup)
  - `artifacts/visual/phase-6/` 10 screenshot (mockup agente, chat agente reale, dashboard)
  - baseline Fase 0 preservata/rigenerata da `main`; Fasi 1-2 archiviate.

## Limiti e residui consapevoli

1. **Permessi statici**: gli host di meteo/stocks/Spotify/Google/AI restano in `host_permissions`; la riduzione completa a richieste opzionali è rinviata (servono UX di richiesta per ogni funzione). Agente, feed RSS custom e endpoint AI personalizzati usano già richieste on-demand.
2. **Settings & dialog**: i modali Impostazioni e modifica link usano ancora overlay `.modal` custom (non `<dialog>` nativo); il calendario usa `<dialog>` nativi. Convertirli richiede riscrittura del wiring `style.display` in `impostazioni.js`.
3. **Store tipizzato**: `custom_links`, iframe, RSS in Impostazioni e alcune letture legacy usano ancora JSON raw su `AppStorage`; il resto passa da `AppStore`.
4. **Reload impostazioni**: salvare le Impostazioni ricarica ancora la pagina; il mount/unmount dinamico senza reload non è stato introdotto.
5. **Agente**: il grant reale dei permessi opzionali `tabs`/`scripting` + host in Chrome headless non è automatizzabile (prompt nativo); l'e2e copre modalità agente, tool estensione, conferme e undo; la lettura tab reale è verificata da unit test con mock e va provata a mano in Chrome concesso il permesso. La lettura tab non è testata end-to-end con contenuti web reali.
6. **Calendar/Spotify**: il polling Spotify resta in pagina ogni 10s solo tab visibile/online; Calendar riceve tick SW ogni 5 min.
7. **i18n**: catalogo base e uso in settings/registro; la maggior parte delle stringhe legacy è ancora hardcoded in italiano.
8. **Release**: nessun commit/push/tag/Release GitHub creato in questa sessione (regola locale: operazioni Git remote solo su richiesta esplicita). La versione manifest è stata portata a `2.0.0`; il controllo aggiornamenti userà Releases quando ne verrà creata una, con fallback manifest `main` attuale.

## Come testare manualmente in Chrome

1. `chrome://extensions` → Modalità sviluppatore → Carica non pacchettizzata → seleziona `src/`.
2. Nuova scheda: verifica dashboard, Calendario (viste/eventi/dialog), To-Do (aggiunta/modifica/drag/Alt+↑↓/collasso), Impostazioni generate, Esporta/Importa backup.
3. Chat → toggle **Agente** → abilita accesso schede dalla notice → allega una scheda → chiedi "riassumi questa pagina" o "accendi il widget meteo"; verifica card di conferma e undo.
4. `npm test`, `npm run lint`, `npm run test:e2e`, `VISUAL_PHASE=phase-6 npm run test:visual` dalla root.
