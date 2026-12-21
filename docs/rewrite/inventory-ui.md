# Inventario UI e rete

Base: branch `rewrite/v2`, codice attuale in `src/` (manifest v1.2.2).
Metodo: sola lettura con `grep`/`sed` su `src/**/*.js`, `src/**/*.css`, `src/index.html` e `src/manifest.json`. Le righe citate sono verificabili sul sorgente. `src/shared/marked.min.js` (vendor minificato, marked v15.0.12) è escluso da tutti i conteggi salvo dove indicato.

## 1. Occorrenze di `innerHTML`

Totale: **43 occorrenze** in 12 file.

| File | Conteggio | Righe | Contesto/rischio |
|---|---:|---|---|
| `src/components/calendar/calendario.js` | 6 | 95, 865, 960, 1179, 1261, 1451 | Tutte assegnazioni `innerHTML = ''` per svuotare tooltip, lista calendari, select e view container: nessun dato interpolato. |
| `src/components/central-tabs/central-tabs.js` | 2 | 244, 348 | Svuotamento di `tabsListEl` e `rssSelect` (`= ''`). |
| `src/components/chat/chat.js` | 4 | 218, 228, 319, 394 | 218/319: avatar da `AppIcons.getSvg('aiAvatar')`, SVG locale fisso. 228/394: `bubble.innerHTML = safe` dove `safe` è `AppSanitize.sanitizeMarkdownHtml(marked.parse(...))` (`chat.js:99-106`): output di AppSanitize (allowlist custom). |
| `src/components/converter/converter.js` | 2 | 46, 47 | Svuotamento delle due select unità. |
| `src/components/meteo/meteo.js` | 1 | 159 | Svuotamento del contenitore orario. |
| `src/components/pomodoro/pomodoro.js` | 3 | 64, 65, 66 | Icone modalità da costanti SVG locali (`svgBook`, `svgCup`, `svgMoon`, definite a `pomodoro.js:49-62`). |
| `src/components/searchbar/barradiricerca.js` | 1 | 89 | `engineConfig.svg` dalla configurazione locale `SEARCH_ENGINES`. |
| `src/components/settings/impostazioni.js` | 20 | 224, 297, 302, 407, 419, 496, 510, 539, 561, 589, 679, 736, 794, 865, 1195, 1205, 1212, 1251, 1256, 1263 | 224: `fieldsHtml` nel dialog; i valori utente nei call site 514/684/867 passano da `escapeHtml` (798 usa solo placeholder). 297/302/419/496/510/539/561/589/679/736/794/865: `AppIcons.getSvg` + tooltip statici. 407/1195/1251: svuotamento. 1205/1256: HTML statico con style inline. 1212/1263: template con `escapeHtml(site.name/url)` e `escapeHtml(feed.name/url)`. |
| `src/components/stocks/stocks.js` | 1 | 320 | Template `<svg>${sparklineHtml}</svg>`; `sparklineHtml` è generato da `generateSparkline` con valori numerici (`toFixed`) e path costante, nessun testo utente (`stocks.js:123-141`). |
| `src/components/sysmonitor/sysmonitor.js` | 1 | 103 | Template con `icon` da `AppIcons.getSvg` e `name` da switch interno su metriche fisse; id `metric-*` da chiavi di configurazione. |
| `src/components/todo/todo.js` | 1 | 95 | Svuotamento della lista. |
| `src/shared/sanitize.js` | 1 | 87 | `return container.innerHTML` dopo la rimozione di tag/attributi non in allowlist: output del sanitizer. |
| **Totale** | **43** | | |

## 2. Chiamate `alert()`

Totale: **46 chiamate** in 6 file.

| File | Conteggio | Righe |
|---|---:|---|
| `src/components/searchbar/barradiricerca.js` | 1 | 121 |
| `src/components/countdown/countdown.js` | 2 | 53, 59 |
| `src/components/spotify/spotify.js` | 10 | 68, 72, 88, 113, 124, 169, 445, 473, 476, 480 |
| `src/components/calendar/calendario.js` | 13 | 399, 403, 407, 412, 416, 456, 480, 500, 511, 641, 663, 687, 1678 |
| `src/components/settings/impostazioni.js` | 16 | 232, 272, 277, 525, 712, 826, 878, 1136, 1170, 1186, 1298, 1339, 1421, 1481, 1487, 1517 |
| `src/components/stocks/stocks.js` | 4 | 50, 103, 106, 110 |
| **Totale** | **46** | |

## 3. Inline style

### 3.1 Attributi `style="..."` in `src/index.html`

**70 attributi** su **70 righe distinte** (è l'unico file HTML in `src/`).

Righe: 41, 72, 85, 92, 100, 169, 176, 192, 200, 216, 223, 238, 305, 320, 331, 408, 456, 461, 476, 481, 502, 507, 537, 568, 648, 659, 670, 681, 692, 720, 722, 723, 733, 741, 747, 749, 750, 756, 757, 781, 782, 796, 797, 814, 815, 816, 827, 841, 842, 846, 852, 858, 860, 861, 862, 865, 866, 874, 875, 879, 885, 891, 892, 896, 909, 910, 913, 919, 920, 932.

Non sono presenti attributi evento inline (`onclick=`, `onchange=`, …) in `src/index.html`.

### 3.2 `style.cssText` nei JS

**13 occorrenze** in 6 file: `countdown.js` 2, `calendario.js` 2, `meteo.js` 2, `central-tabs.js` 4, `sysmonitor.js` 1, `stocks.js` 2.

Esempi:

- `src/components/countdown/countdown.js:85` → `emptyDiv.style.cssText = "font-size: 11px; color: rgba(255,255,255,0.4); text-align: center; padding: 12px;";`
- `src/components/countdown/countdown.js:111` → `val0.style.cssText = 'color:#ff4444;font-size:12px;margin-top:4px;font-weight:600;';`
- `src/components/central-tabs/central-tabs.js:150` → `note.style.cssText = 'font-size:11px;color:#888;text-align:center;padding:8px;line-height:1.5;';`
- `src/components/central-tabs/central-tabs.js:589` → `retryBtn.style.cssText = 'width:auto;font-size:11px;padding:6px 14px;';`
- `src/components/meteo/meteo.js:163` → `warn.style.cssText = "grid-column:1/-1;padding:15px;color:#ff6b6b;font-size:13px;text-align:center;";`
- `src/components/calendar/calendario.js:869` → `titleEl.style.cssText = 'font-size: 0.72rem; font-weight: 600; color: #aaa; ...';`
- `src/components/sysmonitor/sysmonitor.js:74` → `emptyDiv.style.cssText = "grid-column: 1 / -1; font-size: 11px; ...";`
- `src/components/stocks/stocks.js:164` → `loading.style.cssText = "font-size:11px;color:rgba(255,255,255,0.4);...";`

### 3.3 `.style.*` nei JS

**237 occorrenze su 236 righe** in 14 file (una riga contiene due assegnazioni). Righe per file:

| File | Righe con `.style.*` | Esempi |
|---|---:|---|
| `src/shared/script.js` | 52 | `script.js:10` `frame.style.pointerEvents = 'none';` · `script.js:31` `document.body.style.cursor = 'col-resize';` |
| `src/components/calendar/calendario.js` | 82 | `calendario.js:180-181` `globalTooltip.style.left/top = ...px` · `calendario.js:1087-1088` `pill.style.top/height = ...px` |
| `src/components/settings/impostazioni.js` | 41 | `impostazioni.js:226` `editDialogModal.style.display = 'flex';` · `impostazioni.js:298` `fileBtn.style.pointerEvents = 'none';` |
| `src/components/central-tabs/central-tabs.js` | 16 | `central-tabs.js:124` `loading.style.opacity = '0';` · `central-tabs.js:156` `link.style.color = '#1DB954';` |
| `src/components/spotify/spotify.js` | 7 | `spotify.js:54` `spotifyLoginContainer.style.display = "none";` · `spotify.js:265` `progressEl.style.width = ...%` |
| `src/components/stocks/stocks.js` | 7 | `stocks.js:164` `loading.style.cssText = ...` · `stocks.js:269` `empty.style.cssText = ...` |
| `src/components/countdown/countdown.js` | 6 | `countdown.js:28-29` `formPanel.style.display` (lettura + toggle) · `countdown.js:85` `emptyDiv.style.cssText = ...` |
| `src/components/todo/todo.js` | 6 | `todo.js:16` `emptyMessage.style.display = ...` · `todo.js:70` `item.style.transition = 'none';` |
| `src/components/sysmonitor/sysmonitor.js` | 5 | `sysmonitor.js:31-32` `configPanel.style.display` · `sysmonitor.js:74` `emptyDiv.style.cssText = ...` |
| `src/components/pomodoro/pomodoro.js` | 4 | — |
| `src/components/meteo/meteo.js` | 3 | `meteo.js:126` `fill.style.width = ...px` |
| `src/components/settings/aggiornamenti.js` | 3 | — |
| `src/components/searchbar/barradiricerca.js` | 2 | `barradiricerca.js:71` `aiSwitchLabel.style.display = ...` |
| `src/components/central-tabs/dino-game.js` | 2 | — |

## 4. Endpoint di rete esterni

Ricerca di `https?://` in `src/**/*.js` e `src/index.html`, confronto con `host_permissions` di `src/manifest.json` (righe 14-32). I namespace XML (`xmlns="http://www.w3.org/2000/svg"`) non sono endpoint e sono esclusi. Il manifest dichiara anche `optional_host_permissions` `https://*/*` e `http://*/*` (righe 33-37): la colonna "no" indica solo assenza dagli `host_permissions` espliciti.

| Dominio/URL | File:riga | Scopo | In `host_permissions`? | Note |
|---|---|---|---|---|
| `https://accounts.spotify.com` (authorize, api/token) | `spotify.js:78`, `:145`, `:190` | OAuth Spotify e token/refresh | sì | `:145` fetch semplice senza timeout; `:190` usa AppNet (timeout default 10s) |
| `https://api.spotify.com` (web API player) | `spotify.js:332`, `:422`, `:438`, `:456`, `:499`, `:524`, `:548`, `:583`, `:609`, `:631` | Lettura/stato player, play/pausa, next/prev, seek, volume | sì | Solo `:332` usa AppNet; le altre sono fetch senza timeout esplicito |
| `https://accounts.google.com/o/oauth2/v2/auth` | `calendario.js:211`, `:425` | URL di autorizzazione Google | no | Non è una fetch: passa da `chrome.identity.launchWebAuthFlow` (`calendario.js:445`) |
| `https://oauth2.googleapis.com/token` e `/revoke` | `calendario.js:212-213`, `:312`, `:341`, `:526` | Scambio codice, refresh token, revoca | sì | fetch senza timeout esplicito |
| `https://www.googleapis.com/calendar/v3` | `calendario.js:546`, `:596-597`, `:646`, `:673-674` | Lista calendari, lettura/creazione/eliminazione eventi | sì | fetch senza timeout esplicito |
| `https://openweathermap.org/img/wn/...` | `meteo.js:37`, `:75`, `:109` | Icone meteo | no | Caricate come immagini (`img src`), non fetch; il manifest copre solo `api.openweathermap.org` |
| `https://api.openweathermap.org/data/2.5/forecast` | `meteo.js:183` | Previsioni meteo | sì | AppNet con timeout 15s (`meteo.js:184`) |
| `https://api.rss2json.com/v1/api.json` | `central-tabs.js:521` | Parsing JSON dei feed RSS | sì | fetch con AbortController, timeout 15s (`central-tabs.js:522-523`) |
| `https://raw.githubusercontent.com/Loreexe/NewTab/main/src/manifest.json` | `aggiornamenti.js:7`, `:139` | Controllo versione remota | sì | AbortController, timeout 10s (`aggiornamenti.js:136-137`) |
| `https://github.com/Loreexe/NewTab` (repo, `/issues`, `/archive/refs/heads/main.zip`) | `aggiornamenti.js:6`, `:8` | Link repo/issue e download ZIP | no | Link e ZIP aperti con `window.open` (`aggiornamenti.js:52`, `:191`), non fetch; `raw.githubusercontent.com` è invece permesso |
| `https://api.openai.com/v1` | `chat.js:30`, `:35-36`; `impostazioni.js:936`, `:1100`; `defaults.js:13` | Endpoint LLM OpenAI | sì | Chat via AppNet, timeout default 10s (`chat.js:362`) |
| `https://generativelanguage.googleapis.com/v1beta/openai` | `chat.js:28`; `defaults.js:14` | Endpoint LLM Gemini | sì | AppNet, timeout default 10s |
| `https://api.deepseek.com` | `defaults.js:15` | Endpoint LLM DeepSeek | sì | Endpoint selezionabile in impostazioni |
| `https://openrouter.ai/api/v1` | `defaults.js:16` | Endpoint LLM OpenRouter | sì | Endpoint selezionabile in impostazioni |
| `https://api.groq.com/openai/v1` | `defaults.js:17` | Endpoint LLM Groq | sì | Endpoint selezionabile in impostazioni |
| `http://localhost:11434/v1` | `defaults.js:18` | Ollama locale | sì (`http://localhost/*`) | Il manifest copre anche `http://127.0.0.1/*` |
| `https://query1.finance.yahoo.com/v8/finance/chart/...` | `stocks.js:84`, `:211` | Validazione simbolo e quotazioni | sì | AppNet, timeout 10s (`:86`) e 12s (`:213`) |
| `https://api.coingecko.com/api/v3/simple/price` | `stocks.js:182` | Prezzi cripto | sì | AppNet, timeout 12s (`:184`) |
| Motori di ricerca: `google.com`, `bing.com`, `duckduckgo.com`, `search.brave.com`, `ecosia.org`, `search.yahoo.com`, `perplexity.ai` | `barradiricerca.js:6`, `:16`, `:23`, `:30`, `:37`, `:44`, `:51`, `:126` | URL di ricerca | no | Navigazione con `window.open` (`barradiricerca.js:128`), non fetch |
| `https://www.google.com/s2/favicons` | `impostazioni.js:214` | Favicon di fallback per i link | no | Caricata come immagine; non è una fetch |
| Feed RSS di default: `ansa.it`, `wired.it`, `corriereobjects.it` | `defaults.js:5-7` | URL dei feed RSS | no | Nessuna fetch diretta osservata: l'URL è passato a rss2json (`central-tabs.js:521`) |
| Link di default: `youtube.com`, `mail.google.com`, `amazon.it` | `link_defaults.js:7-9` | Collegamenti sidebar | no | Navigazione |
| `developer.spotify.com/dashboard`, `console.cloud.google.com` | `spotify.js:117`; `calendario.js:273` | Testo di aiuto negli alert | no | Solo stringhe informative, non richieste |

## 5. Modali e dialoghi in `src/index.html`

Non ci sono elementi `<dialog>`, `role="dialog"` o `aria-modal` nel file.

| Contenitore (id/classi) | Riga `index.html` | Gestione JS | Gestione CSS |
|---|---|---|---|
| `#settings-modal.modal` > `.modal-content` | 546-547 | `impostazioni.js:4`, apertura `:1026`, chiusura `:1031-1036` e `:1156` | `stileimpostazioni.css:23` (`.modal`), `:37` (`.modal-content`) |
| `#edit-dialog-modal.modal` > `.modal-content.edit-dialog-modal-content` | 946-947 | `impostazioni.js:132`, `:221-226`, chiusura `:311-328`, `:530`, `:726`, `:841`, `:888` | `stileimpostazioni.css` (`.modal`/`.modal-content`) + override `stilemenuapp.css:350` |
| `#event-modal.event-modal` > `.event-modal-content` | 408-409 | `calendario.js:54-55`, apertura `:1642`, chiusura `:1648-1657` | `stilecalendario.css:820` (`.event-modal`), `:835` (`.event-modal-content`) |
| `#event-detail-modal.event-modal` > `.event-modal-content` | 456-457 | `calendario.js:61`, `:1723-1776` | `stilecalendario.css` |
| `#dino-overlay.dino-overlay` (overlay di gioco, non modale) | 387 | `dino-game.js:597`, `:619` | `stiletabs.css:362` |

## 6. File CSS

Totale: **15 file, 4.875 righe**.

| Percorso | Righe | Note |
|---|---:|---|
| `src/components/calendar/stilecalendario.css` | 1067 | Palette hardcoded evidente: 10×`#ffffff`, 9×`#4285F4`, 4×`#e91429`; definisce `.event-modal`/`.event-modal-content` |
| `src/components/settings/stileimpostazioni.css` | 669 | 12×`#ffffff`, 8×`#888888`, 6×`#333333`; definisce `.modal`/`.modal-content` |
| `src/components/menu/stilemenuapp.css` | 493 | 5×`#ffffff`, 5×`#ff3b30`; override `.modal-content.edit-dialog-modal-content` (`:350`) |
| `src/components/central-tabs/stiletabs.css` | 487 | 9×`#ffffff`, 2×`#171717`; `.dino-overlay` |
| `src/components/pomodoro/stilepomodoro.css` | 368 | Contiene regole per classi di altri widget (`.stocks-btn-cancel` `:161`, `:182`, `:188`; `.countdown-btn-*`): commento "condivisi con altri widget" (`:154`). Hex: `#ffffff`, `#b066f5`, `#3b9eff` |
| `src/components/chat/stilechat.css` | 358 | 3×`#ffffff`, 2×`#d6d6d6`, 2×`#60a5fa`; i doppioni `0%, 100%`/`50%` sono passi di keyframes |
| `src/components/spotify/stilespotify.css` | 301 | 5×`#ffffff`, 3×`#b3b3b3` |
| `src/shared/style.css` | 289 | Unico `:root` con variabili (`--accent: #1DB954`, `--accent-bright: #1ed760`, `--accent-rgb`, `--surface-subtle`) |
| `src/components/stocks/stilestocks.css` | 142 | 3×`#ff4444` |
| `src/components/meteo/stilemeteo.css` | 129 | 2×`#ffffff` |
| `src/components/searchbar/stilebarraricerca.css` | 127 | Nessun hex letterale trovato |
| `src/components/countdown/stilecountdown.css` | 123 | 2×`#ff6b6b` |
| `src/components/sysmonitor/stilesysmonitor.css` | 122 | `#ffaa00`, `#ff4444` |
| `src/components/todo/stiletodo.css` | 117 | `#ff4444b7`, `#e6e6e6`, `#d6d6d6` |
| `src/components/converter/stileconverter.css` | 83 | Nessun hex letterale trovato |

Nota: il confronto riguarda solo i colori esadecimali letterali; `rgb()`/`rgba()` e le palette complete non sono stati analizzati (da verificare).

## 7. Stringhe hardcoded

**Metodo dichiarato** (JS in `src/**/*.js`, escluso `marked.min.js`):

1. *Stringhe tra virgolette*: `grep -oE "\"[^\"]*\"|'[^']*'"` per file, contando ogni literal tra doppi apici o apici singoli (incluse stringhe vuote, id, chiavi e attributi SVG).
2. *Stringhe italiane (stima)*: gli stessi literal filtrati con `grep -ciE '[àèéìòù]|\b(il|lo|la|le|gli|di|del|della|per|con|non|una|che|errore|impossibile|inserisci|salva|configura|account|nuovo|elimina|modifica|attenzione|seleziona|carica|ricerca|nessun|trova)\b'`.

Limiti: il metodo esclude i template literal (backtick), il testo HTML dentro `index.html`, i commenti e le stringhe costruite per concatenazione. Il conteggio italiano è quindi per difetto.

Risultati: **3.043** stringhe tra virgolette, di cui **168** italiane secondo l'euristica (~5,5%).

Top 10 file per stringhe tra virgolette:

| # | File | Stringhe tra virgolette | Di cui italiane (stima) |
|---:|---|---:|---:|
| 1 | `src/components/settings/impostazioni.js` | 603 | 56 |
| 2 | `src/components/calendar/calendario.js` | 581 | 47 |
| 3 | `src/shared/icons.js` | 214 | 0 (prevalentemente markup SVG, non testo UI) |
| 4 | `src/components/central-tabs/central-tabs.js` | 196 | 7 |
| 5 | `src/components/spotify/spotify.js` | 153 | 18 |
| 6 | `src/shared/script.js` | 151 | 0 |
| 7 | `src/components/stocks/stocks.js` | 138 | 5 |
| 8 | `src/components/chat/chat.js` | 136 | 9 |
| 9 | `src/components/meteo/meteo.js` | 112 | 4 |
| 10 | `src/components/pomodoro/pomodoro.js` | 100 | 1 |

Altri file con stringhe italiane rilevate dall'euristica: `storage.js` 5, `aggiornamenti.js` 5, `countdown.js` 5, `defaults.js` 2, `sanitize.js` 1, `todo.js` 1, `sysmonitor.js` 1, `barradiricerca.js` 1.

## 8. Note e anomalie

1. `alert()` è il meccanismo di errore dominante: 46 chiamate native in 6 file, concentrate in `impostazioni.js` (16) e `calendario.js` (13).
2. `innerHTML` compare 43 volte; solo 2 assegnazioni (`chat.js:228`, `:394`) ricevono HTML generato da `marked` e filtrato da `AppSanitize.sanitizeMarkdownHtml`. Le altre sono svuotamenti, SVG locali o template con `escapeHtml`.
3. Il sanitizer è custom e senza dipendenze (`shared/sanitize.js`): allowlist di tag/attributi, rimozione di `on*` e URL non `http(s)`/`mailto`/`#`; `IMG` è ammesso con `src` filtrato da `isSafeUrl`.
4. Uso misto di `fetch` semplice e `AppNet.fetchWithTimeout`: in Spotify, delle 12 fetch verso `accounts.spotify.com`/`api.spotify.com` solo 2 usano AppNet (`spotify.js:190`, `:332`), in Google Calendar nessuna; RSS e aggiornamenti usano un AbortController locale (15s e 10s).
5. `accounts.google.com` (autorizzazione) non è in `host_permissions`, ma l'URL passa da `chrome.identity.launchWebAuthFlow` (`calendario.js:445`), non da fetch.
6. Due risorse esterne caricate come immagini non hanno copertura esplicita nel manifest: `openweathermap.org` (`meteo.js:37`, `:75`, `:109`) e `www.google.com/s2/favicons` (`impostazioni.js:214`).
7. `src/index.html` contiene 70 attributi `style` inline su 70 righe; nei JS ci sono 237 usi di `.style.*` (82 in `calendario.js`, 52 in `script.js`, 41 in `impostazioni.js`).
8. Il manifest affianca `host_permissions` espliciti e `optional_host_permissions` `https://*/*` / `http://*/*`: la tabella endpoint va letta tenendo conto di questa seconda possibilità.
9. `stilepomodoro.css` definisce anche classi di altri widget (`.stocks-btn-cancel`, `.countdown-btn-cancel`), con commento esplicito di stile condiviso (`:154-190`).
10. `src/shared/marked.min.js` è un vendor minificato (69 righe, marked v15.0.12) e falsa qualunque conteggio per file: è escluso dalle statistiche.

## Riepilogo e dubbi

Riepilogo: 12 file JS con `innerHTML` (43 occorrenze), 6 file con `alert()` (46), 70 style inline in `index.html`, 237 usi di `.style.*`, 15 file CSS (4.875 righe), 23 gruppi di endpoint esterni censiti, 5 contenitori modali/overlay.

Dubbi e limiti:

- Il "rischio" nella tabella `innerHTML` è valutato a vista: non sono stati eseguiti test dinamici né payload. Per i template con `escapeHtml` ho verificato solo i call site indicati (514, 684, 798, 867).
- La copertura delle risorse caricate come immagini da domini non presenti in `host_permissions` dipende dal comportamento di Chrome: da verificare in browser.
- Il conteggio delle stringhe italiane è un'euristica su literal tra apici singoli/doppi: template literal e HTML non sono inclusi, quindi il valore reale è più alto.
- La palette CSS è confrontata solo sugli hex letterali: analisi di `rgba()` e dei duplicati non fatta (da verificare).
