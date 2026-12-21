# ADR — Riscrittura v2 Custom New Tab

Stato: bozza approvata con il piano v2 (2026-12-21). Branch di lavoro: `rewrite/v2`.

## ADR-001 — ES Modules nativi, nessun bundler a runtime
- **Decisione**: `src/` usa `<script type="module">` e `import/export`; rimozione dei globali `window.App*`. Niente bundler né transpiler nel runtime. Il tooling di sviluppo (Vitest, Playwright, ESLint) vive solo nella root e non viene impacchettato.
- **Conseguenze**: la CSP resta `script-src 'self'`; l'ordine di caricamento non è più implicito; i widget spenti si caricano con `import()` dinamico. La regola "nessun package.json nel runtime" resta valida (`src/` non contiene package.json).

## ADR-002 — Schema dati versionato e settings generati
- **Decisione**: un'unica definizione di schema descrive ogni chiave (tipo, default, `secret`, `volatile`, `backup`, migrazione). Lo store espone valori tipizzati (non più `'true'`/`'false'`). Le impostazioni vengono generate dallo schema; il widget registry dichiara metadati e lifecycle.
- **Conseguenze**: migrazione da v1.2.2 tramite `schemaVersion`; backup v2 con esclusione automatica di segreti/volatili; import backup v1 preservato; eliminazione della classe di bug da input hardcoded (v1.1.4).

## ADR-003 — Service worker coordinatore
- **Decisione**: il service worker MV3 possiede store, timer di rete (`chrome.alarms`), refresh OAuth, sincronizzazioni e log azioni agente. Le pagine sono viste che ricevono aggiornamenti.
- **Conseguenze**: niente polling duplicato per ogni nuova scheda; scritture serializzate; le tab non accedono direttamente a `chrome.storage` per mutazioni di dominio.

## ADR-004 — OAuth e provider unificati
- **Decisione**: un solo client PKCE/refresh single-flight condiviso da Spotify e Google; tutte le richieste passano da un wrapper fetch con timeout/abort; cache SWR uniforme; adapter per provider.
- **Conseguenze**: RSS diretto con parser XML (nessuna dipendenza da rss2json), icone meteo solo locali, chat streaming SSE, adapter provider normalizzati. Access token in `chrome.storage.session`; refresh token e segreti isolati.

## ADR-005 — Permessi minimi e richiesti on-demand
- **Decisione**: gli host di servizi opzionali si richiedono quando l'utente attiva la funzione; per l'agente `tabs` + `scripting` + host permission opzionale sono richiesti esplicitamente all'attivazione con spiegazione.
- **Conseguenze**: prompt Chrome più chiari, principio di minimo privilegio; pagine `chrome://`, Web Store e viewer PDF non accessibili dall'agente.

## ADR-006 — Agente chat con conferme e undo
- **Decisione**: runtime agente con tool calling nativo per provider compatibili + fallback JSON. Il contenuto delle pagine è dato non attendibile (delimitato, anti prompt-injection). `list_tabs`/`read_tab` sono liberi; ogni azione con effetti richiede conferma esplicita con anteprima/diff. Le mutazioni passano da tool generati dallo schema (non storage grezzo), con `actionLog` e undo tramite snapshot. Bloccati: chiavi `secret`, permessi e prompt di sicurezza. Le scorciatoie sono i link rapidi (`custom_links`).
- **Conseguenze**: nessuna modifica silenziosa all'estensione; tracciabilità completa; possibile disattivare la modalità agente.

## ADR-007 — Aggiornamenti tramite GitHub Releases
- **Decisione**: controllo versione via API `/releases/latest` e download ZIP del tag; cache e fallback offline mantenuti.
- **Conseguenze**: versioni riproducibili; resta da creare release/tag in fase di rilascio.

## ADR-008 — Strategia incrementale e test visivi
- **Decisione**: riscrittura progressiva con adapter legacy e feature flag; ogni fase lascia l'estensione caricabile. Suite unit/e2e e harness Playwright con storage fixture, clock congelato e rete mockata; gate visivi L1→L2(interno)→L3(utente).
- **Conseguenze**: nessun big-bang; regressioni intercettate a ogni fase; approvazione utente obbligatoria prima della fase successiva.
