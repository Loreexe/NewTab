# Report Fase 1 — Core v2, shell, settings generati (Gate interno)

Branch: `rewrite/v2` — nessun commit/push. Data: 2026-12-21.

## Implementato
- **ES Modules nativi**: tutti i 26 file runtime convertiti a `import/export`; rimossi i globali `window.App*`, `window.DEFAULT_*`, `window.CentralTabs`, `window.DinoGame`, `window.AdjustLayout`, `window.logoutSpotify`, `window.logoutGoogleCalendar`, `window.isGoogleCalendarConnected`. Entry point unico [src/app/bootstrap.js](../src/app/bootstrap.js) con top-level await per l'ordine di inizializzazione. Resta solo `window.marked` (vendor UMD caricato on-demand).
- **Core v2** in `src/core/`:
  - `schema.js`: 57 chiavi statiche + 2 prefissi dinamici, flag secret/volatile/backup, validazione e default.
  - `store.js`: `createAppStore(storage)` + singleton `initAppStore/getAppStore`; valori tipizzati (boolean/number/string/json) con persistenza legacy-compatibile.
  - `migrations.js`: migrazione idempotente v1→v2 (`__appstore_schema_version`), alias `gemini_api_key`, normalizzazione JSON corrotti/stringhe vuote, modello legacy.
  - `backup.js`: export v2 (`_meta.version=2`, `schemaVersion=2`, `data` tipizzato) con esclusione segreti/volatili; import v2 e v1 legacy non distruttivo.
  - `widgets.js`: registry 10 widget (7 colonna sinistra + 3 tab centrali) con chiavi schema e default.
  - `i18n.js`: catalogo base italiano + `t(key, params)`.
  - `messages.js`: helper promise `sendMessage`.
- **Service worker skeleton** `src/background/service-worker.js` (ESM, `manifest.background`): risponde a `APP_PING` con `{ok:true, version}`.
- **Settings generati dallo schema**: nuovo `src/components/settings/settings-schema.js`; il markup del modale è rimosso da `index.html` (572 righe, da 988) e generato da schema/registry/i18n. La logica esistente ritrova gli stessi id; sync/save usano `AppStore` tipizzato. I toggle non hanno più stato `checked` hardcoded.
- **Backup UI**: export/import collegati a `exportBackup`/`importBackup`; l'import applica solo le chiavi presenti (non cancella più tutto lo storage) e preserva il filtro URL su link/iframe/feed.
- **Pilota**: searchbar su store tipizzato; layout flags su store; `anyLeftWidgetEnabled` usa il widget registry; settings/backup/aggiornamenti su nuovo core.
- **Aggiornamenti**: GitHub Releases API (`/releases/latest`, ZIP del tag) con fallback al manifest `main`; cache 6h; aggiunto `api.github.com` agli host permission.
- **Design system base** (Muse): `src/ui/tokens.css`, `components.css`, `dialog.js`, `toast.js`, anteprima `docs/rewrite/ui-preview.html`; tokens.css e components.css linkati in `index.html`.
- **Test/tooling**: root `package.json` dev-only con Vitest/Playwright/ESLint; `npm run test:e2e` (harness Chromium estensione) e `VISUAL_PHASE`/`VISUAL_EXT_DIR` per screenshot per fase e rigenerazione baseline da `main`.

## Verifiche (gate interno)
- `npm run lint` → OK
- `npm test` → **8 file, 48 test passati**
- `npm run check:syntax` → OK (38 file JS in `src/`)
- `npm run test:e2e` → **7/7 controlli**: appReady/no globali legacy, SW ping, settings generati, save tipizzato + reload, export backup v2 senza segreti/volatili, import backup v1 legacy non distruttivo, 0 errori console/page.
- `VISUAL_PHASE=phase-1 npm run test:visual` → 8 screenshot in `artifacts/visual/phase-1/`, 0 console/page errors.
- Baseline Fase 0 rigenerate dallo stato `main` in `artifacts/visual/phase-0/` (7 screenshot). Confronto: dashboard/Todo identiche (parità visiva voluta); differenze minime su tab Calendario (animazione/clock); aggiunti screenshot settings generato e galleria design system.

## File visuali da controllare
- `artifacts/visual/phase-1/design-system-preview.png`
- `artifacts/visual/phase-1/dashboard-1440x900.png` (parità con baseline)
- `artifacts/visual/phase-1/settings-modal-1440x900.png`, `settings-calendar-tab-1440x900.png`, `settings-center-tab-1440x900.png`

## Note / rinvii consapevoli
- **Nessun restyling visivo della dashboard in questa fase**: arriva con Fase 3 (Calendario), Fase 4 (Todo), Fase 5/6 (Chat agente), Fase 7 (altri widget). La Fase 1 garantisce parità funzionale e visiva + design system pronto.
- Il salvataggio impostazioni ricarica ancora la pagina: il mount/unmount dinamico dei widget senza reload arriva con il coordinatore di stato in Fase 2/7.
- `custom_links`, iframe e feed RSS nelle impostazioni usano ancora letture/scritture JSON dirette su AppStorage (migrazione a store tipizzato in Fase 2/7); il resto delle chiavi passa da AppStore.
- Backup import: chiavi sconosciute ignorate e segnalate come `skipped`; niente cancellazione globale.
- Service worker: solo ping, nessuno scheduling/OAuth (Fase 2).
- Aggiornamenti: il repository non ha ancora Release; a runtime il fallback manifest `main` resta attivo finché non verrà creato un tag/release.
