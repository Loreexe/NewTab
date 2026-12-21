# Design Brief — Riscrittura v2 (Fase 0)

> **Stato:** bozza di design audit e direzione visiva per la riscrittura di
> Calendario, Todo e UI dell'agente chat. Documento fuori da `src/`: non è
> collegato all'estensione e non descrive comportamento già implementato.
>
> **File gemello:** [`design-tokens-draft.css`](design-tokens-draft.css)
> (custom properties proposte, solo bozza).
>
> **Fonti ispezionate nel codice reale (branch `rewrite/v2`):**
> `src/index.html`, `src/shared/style.css`,
> `src/components/calendar/stilecalendario.css`,
> `src/components/todo/stiletodo.css` (letti per intero);
> `src/components/chat/stilechat.css` e
> `src/components/central-tabs/stiletabs.css` (letti per intero);
> settings/spotify/meteo/converter/countdown/stocks/pomodoro a campione
> (pattern di colore, focus e radius).
>
> **Convenzione di lettura:** dove il brief dice *«oggi»* descrive il codice
> attuale; dove dice *«proposta»* descrive la direzione v2 da implementare e
> verificare. Le «proposte» non vanno lette come funzionalità esistenti.

---

## 1. Audit sintetico del sistema visivo attuale

### 1.1 Ciò che funziona e va conservato (DNA della dashboard)

- **Superficie dark e "vetro":** `body` a `#171717` (`src/shared/style.css:17`),
  pannelli `rgba(25,25,25,0.55)` con `backdrop-filter: blur(12px)`, bordo
  `rgba(255,255,255,0.05)`, ombra `0 4px 20px rgba(0,0,0,0.2)`
  (`src/shared/style.css:47-83`). Le sotto-sezioni laterali usano un vetro più
  chiaro (`rgba(255,255,255,0.03)`, radius `12px`, `src/shared/style.css:85-97`).
- **Radius grandi e coerenti in alto:** pannelli `16px`, sotto-sezioni `12px`,
  controlli a pillola (segmented Calendario `20px`
  in `stilecalendario.css:298-305`, tab centrali `30px` in `stiletabs.css:10-20`).
- **Accento di marca già definito:** `--accent: #1DB954`,
  `--accent-bright: #1ed760`, `--accent-rgb: 29, 185, 84`
  (`src/shared/style.css:2-7`) usato per azioni primarie, tab attiva,
  resizer attivi, stato chat.
- **Segmented control con indicatore scorrevole** per Giorno/Settimana/Mese
  (`stilecalendario.css:292-351`) e **carosello delle tab centrali**
  (`stiletabs.css:52-84`): pattern esistenti da mantenere, con motion ridotta.
- **Card/stati RSS già maturi** come precedente interno: loading con spinner,
  empty ed error centrati, nota "dalla cache" ambrata
  (`stiletabs.css:236-276`). Il banner sync Calendario e la card di conferma
  agente devono riusare questa grammatica (icona + titolo + azione).
- **Chat con vetro dedicato e input "pill"** con `focus-within` verde
  (`stilechat.css:4-12`, `281-311`): base visiva buona per l'input agente.

### 1.2 Problemi trasversali

| Problema | Evidenza nel codice | Impatto |
| --- | --- | --- |
| Solo 4 token condivisi | `src/shared/style.css:2-7` definisce solo `--accent*` e `--surface-subtle` | Ogni componente reinventa colori, radius, ombre; drift inevitabile |
| Almeno 3 verdi d'azione | `#1DB954` (accent), `#4CAF50`/`#45a049` in Todo (`stiletodo.css:44,55`) e settings (campione: `stileimpostazioni.css:114,177,282`) | La stessa azione primaria ha colori diversi per widget |
| Rosso non semantico | ora attuale `#ff4444` (`stilecalendario.css:470`), banner/danger `#e91429` (`:107,1029`), delete Todo `#ff4444b7` (`stiletodo.css:101`), testo delete `#ff5263` (`stilecalendario.css:1019`) | "Errore", "adesso" e "elimina" si confondono |
| Due sistemi d'accento | azioni in verde Spotify, "oggi"/focus/evento default in blu Google `#4285F4` (`stilecalendario.css:461,592,899,968`) | Nessuna regola dice quale colore è azione e quale è identità calendario |
| Testo bianco su accenti pieni non AA | `#ffffff` su `#1DB954` = **2,59:1**; `#ffffff` su `#4285F4` = **3,56:1** (calcolati in Fase 0) | Bottoni primari e numero "oggi" falliscono WCAG AA per testo normale |
| Micro-testo a basso contrasto | label/ore a `rgba(255,255,255,0.35–0.5)` e `0.65–0.74rem` (`stilecalendario.css:425-436,540-546,605-619`) | Su `#171717`, bianco al 40% = `#747474` ≈ **3,84:1**: sotto AA per testi piccoli |
| Focus quasi assente | `outline: none` diffuso (tutti i fogli campionati) senza `:focus-visible` sistematico; solo `border-color` al focus nei form (`stilecalendario.css:898-900`) | Con la tastiera l'utente non vede dove si trova; i controlli `28px` (`:241-256,354-370`) sono anche piccoli |
| Nessun `prefers-reduced-motion` | nessuna occorrenza in `src/` | Carosello 450 ms, pulse infiniti (`stilechat.css:39-71`), scale su hover (`stilecalendario.css:598-603`) ignorano utenti sensibili al movimento |
| Tipografia incoerente | `Arial` globale (`style.css:16`), poi px/rem mescolati: Todo `16px`/titolo `23px` (`stiletodo.css:12-18,33,73`), Calendario `10,4–12px` | Disallineamento di scala tra widget affiancati nella stessa colonna |
| Icone miste emoji/unicode/SVG | `⚙️`, `☰`, `➕` (index.html), `📅🕐📆📝` nel dettaglio evento (`stilecalendario.css` via emoji in `index.html:464-480`), SVG solo in chat/searchbar | Rendering diverso per OS, allineamento ottico casuale, nessun controllo di peso/stile |

### 1.3 Problemi specifici — Calendario

- **Struttura CSS anomala:** il foglio `stilecalendario.css` inizia con gli
  stili della sidebar Todo (prime ~68 righe); gli stili Todo sono quindi
  spezzati tra due file, con naming invertito: `.sidebarcalendario.open`
  significa in realtà *collassata a 28px* (`stilecalendario.css:4-18`).
- **Banner sync monocromatico:** `.calendar-sync-banner` ha già tinta rossa
  (`rgba(233,20,41,0.16)` su `#ffcdd2`, `stilecalendario.css:99-114`) e la
  variante `.error` non cambia colore: uno stato "in sincronizzazione" o
  "dati in cache" sembrerebbe un errore.
- **Header fragile in stretto:** titolo con `white-space: nowrap` +
  ellissi e controlli senza gerarchia quando la colonna va a capo
  (`:223-290`). A `200px` (minimo di `.centro`, `style.css:51`) la griglia
  settimana resta leggibile solo perché la colonna ore è fissa a `50px`
  (`:418-423`): restano ~21px per giorno.
- **Hover con `transform: scale(1.02)`** sulle pillole (`:598-603,812-815`):
  in caso di eventi sovrapposti causa jitter, sovrapposizioni e lavoro di
  compositing continuo.
- **Tooltip evento:** ben fatto (fisso, blur, `264px`, `:624-697`) ma a
  `200–264px` di colonna il suo posizionamento deve essere clampato al
  viewport, non solo al contenitore (da verificare sul JS, non nel CSS).
- **Modali:** larghezza `90%`/max `380px`, fondo `#202020`, input `#2c2c2c`
  con bordo `#404040` (`:835-896`) — palette scolpita a mano, diversa dai
  pannelli vetro. Le righe data+ora (`flex`, `:902-909`) si stringono male
  sotto ~320px. `color: #888` sulla ✕ (`:849-862`) e label
  `rgba(255,255,255,0.5)` (`:879-884`) sono al limite per AA a `11px`.
- **Mese:** le celle fuori mese sono attenuate con `opacity: 0.25` sull'intera
  cella (`:750-752`), quindi anche gli eventi perdono contrasto; gli eventi
  oltre lo spazio visibile vengono semplicemente tagliati da
  `overflow: hidden` (`:730-740`) senza indicatore "+N".

### 1.4 Problemi specifici — Todo

- **Foglia legacy più vecchia della dashboard:** bordi di debug residui con
  valore `0` (`border: 0px solid rgb(161,11,11)` in `stiletodo.css:9,26,38,51`),
  hack `margin-left: -13px` sulla form (`:23`), titolo centrato da `23px`
  (`:12-18`) contro header widget da `14px` semibold (es. `style.css:257-272`).
- **Palette scolpita:** input `#383838` con doppio `border` contraddittorio
  (`:29-39`), bottone aggiungi `#4CAF50` (`:44`), item `#3f3f3f` con hover
  `rgba(133,133,133,0.38)` (`:68-82`) — nessun token li lega alla dashboard.
- **Controlli primitivi:** checkbox nativa non stilizzata (`:84-88`), ma il
  delete è un blocco rosso sempre visibile con font `28px`
  (`:99-112`) sproporzionato rispetto a item da `16px`; il completato è solo
  sbarrato + `#bababa` (`:94-97`).
- **Scroll non segnalato:** la lista ha `scrollbar-width: none` (`:58-66`):
  con molti to-do non c'è alcuna affordance che la lista continui.
- **Stato vuoto testuale:** solo una riga `#888` (`:114-118`), nessuna azione
  guidata (focus sull'input) e nessun riconoscimento visivo.

### 1.5 Stato attuale della chat (base per l'agente)

Oggi la chat è una pila di bolle con avatar (`stilechat.css:102-187`), typing
indicator a tre punti (`:244-278`) e input pill con invio circolare che ruota
di `-15deg` all'hover (`:313-349`). **Non esistono oggi** toggle agente,
chip di contesto con le schede, righe tool-call, card di conferma né toast
con undo: sono aggiunte v2 specificate al §6, non rifacimenti di UI esistenti.

---

## 2. Principi di design e direzione visiva

1. **Continuità, non restyling.** Restano `#171717`, pannelli vetro con blur,
   radius `16px` e accento verde. La v2 pulisce gerarchia e stati; un utente
   della v1 deve riconoscere la dashboard al primo sguardo.
2. **Un'azione, un colore.** Verde = azione primaria/accanto attivo.
   Blu = "oggi" e colore ereditato dal calendario Google dell'evento.
   Rosso = solo pericolo/errore e linea "ora". Ambra = attenzione/dati stale.
   Niente nuovi colori fuori dai token.
3. **Leggibilità prima della densità.** Il Calendario è denso per natura,
   ma nessun testo informativo sotto `12px`, nessun testo sotto AA
   (4,5:1 per il normale, 3:1 per il grande e per i componenti UI).
4. **Ogni stato ha una faccia.** Loading, vuoto, errore, stale/sync e
   azione in corso non sono varianti dello stesso grigio: icona + testo +
   (quando utile) azione di recupero. Mai il solo colore a comunicare.
5. **La colonna stretta è un caso reale, non un'eccezione.** `.centro` ha
   `min-width: 200px` e colonne ridimensionabili/collassabili: le viste sono
   progettate per contenitori da `200px` in su (container query interne alla
   colonna, non media query sul viewport).
6. **Motion sobria e reversibile.** Transizioni ≤200 ms per micro-interazioni,
   niente scale sugli elementi che si sovrappongono, `prefers-reduced-motion`
   rispettato ovunque (vedi §3.6).
7. **Icone vettoriali, testo sempre presente.** Nelle superfici ridisegnate
   (Calendario, Todo, card agente) le icone funzionali sono SVG inline a
   tratto (16px, stroke ~1.8 — come già fa l'icona Pomodoro in `index.html`)
   e ogni icona critica è affiancata da label o `aria-label`. Le emoji
   restano fuori dai controlli ridisegnati.
8. **Niente funzionalità inventate.** Il brief specifica come *devono
   apparire* editing inline, drag & drop, conferma agente e undo; se il
   motore v2 non li espone, la relativa riga di specifica va rimossa, non
   simulata in UI (vedi "Decisioni aperte", §8).

---

## 3. Design tokens proposti

Fonte operativa: [`design-tokens-draft.css`](design-tokens-draft.css).
Valori calcolati e verificati in Fase 0 con la formula WCAG
dei rapporti di contrasto: testo su accento con testo scuro
`#07130b` su `#1DB954` = **7,33:1**; bianco su today proposto
`#2563eb` = **5,17:1**; `#b3b3b3` su `#171717` = **8,55:1**;
`#9a9a9a` su `#171717` = **6,37:1**; bianco su `#e91429` = **4,57:1**;
`#ff7a85` su `#171717` = **7,15:1**; `#8ab4ff` (link/focus) su `#171717`
= **8,58:1**.

### 3.1 Colori — superfici, bordi, testo

| Token | Valore proposto | Uso / nota |
| --- | --- | --- |
| `--color-bg` | `#171717` | invariato: fondo body e anello esterno del focus |
| `--surface-panel` | `rgba(28,28,30,0.72)` | pannelli vetro (sostituisce i vari `rgba(25,25,25,.55)`) |
| `--surface-panel-solid` | `#212123` | modali, dropdown, tooltip: superfici opache sopra il blur |
| `--surface-card` | `rgba(255,255,255,0.04)` | card/item su pannello |
| `--surface-card-hover` | `rgba(255,255,255,0.07)` | hover card/item/idem oggi in più forme |
| `--surface-input` | `rgba(255,255,255,0.06)` | campi modulo (oggi `#2c2c2c`/`#383838`) |
| `--surface-overlay` | `rgba(10,10,12,0.65)` | scrim modali (già usato, `stilecalendario.css:826`) |
| `--border-subtle` | `rgba(255,255,255,0.08)` | divisori interni (lo `0.05` attuale su blur sparisce) |
| `--border-strong` | `rgba(255,255,255,0.16)` | bordi di controllo, stati hover/focus |
| `--border-input` | `#3d3d42` | bordo campi, vicino all'attuale `#404040` |
| `--text-primary` | `#f4f4f5` | testi e titoli (bianco pieno riservato a numeri "oggi" su tinta) |
| `--text-secondary` | `#b3b3b3` | corpo secondario, meta con contenuto (8,55:1 su bg) |
| `--text-muted` | `#9a9a9a` | meta breve ≥12px; pavimento per testo piccolo (6,37:1 su bg) |
| `--text-disabled` | `rgba(255,255,255,0.38)` | solo stati disabilitati/decorativi, mai informativi |

### 3.2 Colori — semantici

| Token | Valore proposto | Uso / nota |
| --- | --- | --- |
| `--color-accent` | `#1db954` (esistente) | azione primaria, tab attiva, espansioni attive |
| `--color-accent-hover` | `#1ed760` (esistente `--accent-bright`) | hover azione primaria |
| `--on-accent` | `#07130b` | **testo/icona sopra accenti pieni** — sostituisce il bianco (2,59:1, non AA) |
| `--color-accent-soft` | `rgba(29,185,84,0.14)` | sfondi tenui azione attiva (chip agente, toggle on) |
| `--color-today` | `#2563eb` | pallino/data di oggi; nuovo rispetto a `#4285F4` (bianco 3,56:1) |
| `--on-today` | `#ffffff` | testo sopra `--color-today` (5,17:1) |
| `--today-tint` | `rgba(66,133,244,0.08)` | colonna/cella di oggi (oggi `0.02`, quasi invisibile) |
| `--calendar-default` | `#4285f4` | solo colore di riserva se un calendario non ne fornisce uno |
| `--event-fill` | `color-mix(in srgb, var(--event-color, #4285f4) 18%, transparent)` | pill evento: la tinta sopra bg scuro tiene il testo bianco a >13:1 per i colori tipici |
| `--event-edge` | `var(--event-color, #4285f4)` | barra laterale 3px della pill |
| `--color-info` | `#8ab4ff` | link, focus, stati informativi non cliccabili |
| `--color-danger` | `#e91429` | pericolo solido (delete pieno, errori pieni) |
| `--color-danger-text` | `#ff7a85` | testo/icona pericolo su bg scuro (7,15:1) |
| `--color-danger-soft` | `rgba(233,20,41,0.14)` | banner errore, hover delete ghost |
| `--color-warning` | `#f5c542` | attenzione, cache stale, card conferma per azioni distruttive |
| `--on-warning` | `#1a1405` | testo sopra ambra piena |
| `--color-warning-soft` | `rgba(245,197,66,0.12)` | banner warning analogo alla nota cache RSS |
| `--color-success` | `#34d399` | esito positivo agente, stati "sincronizzato" |
| `--on-success` | `#06130d` | testo sopra success pieno |
| `--color-now` | `#ff6b6b` | linea ora corrente (unifica i rossi attuali in un solo token) |

I colori dei singoli calendari Google restano **per-calendario** (proprietà
`--event-color` impostata dal renderer): grazie a `--event-fill` in
`color-mix` la pillola resta leggibile quale che sia il colore sorgente.

### 3.3 Tipografia

Stack di sistema, nessun font web (CSP MV3 e offline):

```css
--font-sans: system-ui, -apple-system, "Segoe UI", Roboto,
             "Helvetica Neue", Arial, sans-serif;
--font-mono: ui-monospace, "SF Mono", "Cascadia Code", Consolas, monospace;
```

| Token | Valore | Uso |
| --- | --- | --- |
| `--text-caption` | `0.6875rem` (11px) | solo meta maiuscola con tracking `0.06em`; mai contenuto essenziale |
| `--text-small` | `0.75rem` (12px) | ore, meta, chip, micro-label |
| `--text-body-sm` | `0.8125rem` (13px) | titoli pill, chat, righe dettaglio |
| `--text-body` | `0.875rem` (14px) | testo base liste e form input |
| `--text-title` | `1rem` (16px) | titoli pannello (sostituisce il `23px` Todo) |
| `--leading-tight` / `--leading-normal` | `1.3` / `1.45` | pill e tooltip/chat |

Pesi ammessi: `400 / 500 / 600 / 700`. Orari e durate usano
`font-variant-numeric: tabular-nums`. Il titolo periodo Calendario e gli
header widget convergono a `14px/600` (pattern già in `style.css:266-268`);
il titolo Todo scende a `16px/600` allineato a sinistra.

### 3.4 Spaziature, radius, ombre, controlli

- **Spaziature** (scala 4): `--space-1:4px`, `--space-2:8px`,
  `--space-3:12px`, `--space-4:16px`, `--space-5:20px`, `--space-6:24px`,
  `--space-8:32px`. Padding pannello standard `12–16px`.
- **Radius:** `--radius-xs:4px` (checkbox, dot), `--radius-sm:6px`
  (pill eventi, bottoni piccoli), `--radius-md:8px` (input, item Todo,
  card piccole), `--radius-lg:12px` (card, dropdown, modali),
  `--radius-xl:16px` (pannelli dashboard, invariato),
  `--radius-pill:999px` (segmented, chip, input chat),
  `--radius-circle:50%`.
- **Ombre:** `--shadow-sm: 0 1px 2px rgba(0,0,0,.30)`,
  `--shadow-md: 0 4px 20px rgba(0,0,0,.20)` (pannello attuale),
  `--shadow-lg: 0 8px 24px rgba(0,0,0,.45)` (dropdown/popover, attuale `:149`),
  `--shadow-xl: 0 16px 48px rgba(0,0,0,.55)` (modale/tooltip, attuale `:634`).
  I glow colorati (`0 4px 12px rgba(accent,.3)`) restano ammessi solo su
  azione primaria in hover.
- **Controlli:** `--control-h:32px`, `--control-h-lg:36px` (primarie in
  modali/card agente), `--icon-btn:32px` (target minimo icone, sostituisce
  i `28px` attuali), `--icon-btn-sm:28px` solo per frecce nav nel header
  denso. Target touch in colonna stretta: mai sotto `28px` e azioni
  distruttive mai solo-hover.
- **Calendario:** `--cal-hour-h:40px` (invariato), `--cal-gutter:48px`,
  `--cal-gutter-narrow:32px` (vedi §4.6).
- **Todo:** `--todo-width:240px` (oggi `220px`), `--todo-collapsed:36px`
  (oggi rail `28px`, troppo stretto per un target sicuro), range di
  ridimensionamento di lavoro proposto `180–320px`.
- **Scrollbar:** token `--scrollbar-thumb: rgba(255,255,255,0.16)`,
  `--scrollbar-thumb-hover: rgba(255,255,255,0.28)`; le liste lunghe
  (Todo denso, dropdown calendari) mostrano una scrollbar sottile da `6px`
  invece di nasconderla.
- **Z-index:** `--z-popover:60`, `--z-modal:100`, `--z-tooltip:200`,
  `--z-toast:300` — da ricontrollare contro gli stacking context reali dei
  pannelli con `overflow: hidden` in fase di implementazione (oggi il tooltip
  usa `99999` e la modale `105`).

### 3.5 Focus ring

Unico anello per tutta la UI ridisegnata:

```css
--focus-ring-color: #8ab4ff;
--focus-ring: 0 0 0 2px var(--color-bg),
              0 0 0 4px var(--focus-ring-color);
```

Regole: applicato con `:focus-visible` (mai rimuovere `outline` senza
sostituto); su superfici solide opache l'anello esterno usa
`--surface-panel-solid` al posto di `--color-bg`. Oggi il focus è quasi
ovunque solo un cambio di `border-color` blu (Calendario) o assente (Todo,
tab centrali con `outline: none` in `stiletabs.css:37`): la v2 lo rende
visibile anche su pill e checkbox custom.

### 3.6 Motion

| Token | Valore | Uso |
| --- | --- | --- |
| `--duration-fast` | `120ms` | hover, check, stati pulsanti |
| `--duration-base` | `200ms` | modali, dropdown, tooltip |
| `--duration-panel` | `320ms` | cambio vista/tab (oggi `450ms` il carosello) |
| `--ease-standard` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | default (già usato dalle tab) |
| `--ease-enter` | `cubic-bezier(0.16, 1, 0.3, 1)` | entrata messaggi/card (già usato in chat) |

`@media (prefers-reduced-motion: reduce)`: nel draft CSS le durate collassano
a `0.01ms`; a livello di specifica (§4–6): niente scale/traslazioni, cambio
vista istantaneo, pulse/spinner decorativi fermi — lo stato "sta caricando"
resta comunicato da testo ("Sincronizzazione…"), non dal solo movimento.

---

## 4. Spec UI — Calendario

Struttura di riferimento: quella già in `src/index.html:318-353`
(prev/Oggi/next, dropdown "Calendari", titolo periodo, segmented
Giorno/Settimana/Mese, pulsante `+`) più modali a `:408-486`.

### 4.1 Header e navigazione

- **Desktop (≥480px di contenitore):** una riga — gruppo nav a sinistra
  (`‹`, `Oggi`, `›`, poi "Calendari ▾"), titolo periodo centrato
  (`14px/600`, ellissi solo se il titolo stesso è lunghissimo),
  segmented a destra + pulsante `+` circolare `32px` accento con
  `--on-accent`.
- **Stretto (320–479px):** due righe — riga 1: nav + titolo (sinistra,
  ellissi); riga 2: segmented a larghezza piena, `Calendari ▾` e `+` ai lati.
  Il titolo non deve mai restare schiacciato tra i controlli (oggi è
  `flex-grow` centrale con `nowrap`, fragile al wrap).
- **Molto stretto (200–319px):** riga 1: `‹ Oggi ›` + `+`; riga 2: titolo
  periodo a piena larghezza, ellissi; riga 3: segmented compatta
  (etichette `Giorno/Settimana/Mese` in `11px`, padding ridotto) +
  pulsante `Calendari` a sola icona con label visibile in tooltip/`aria-label`.
- Frecce e `+` diventano bottoni icona SVG da `32px` (oggi glifi `‹›+`
  dentro `28px`); `Oggi` resta bottone testuale `32px` di altezza.
  Stato hover: `--surface-card-hover`; stato attivo/focus: token §3.5.
  Il pulsante `Oggi` non cambia colore quando la vista è già su oggi:
  resta secondario, l'indicazione "sei su oggi" è del pallino data.

### 4.2 Viste

**Giorno**
- Header giorno sticky con nome esteso + numero (pallino `--color-today`
  se è oggi); gutter ore `--cal-gutter` (48px), righe da `--cal-hour-h`.
- Riga "Tutto il giorno" sotto l'header, etichetta `11px` `--text-muted`:
  chip a piena larghezza della colonna (vedi §4.3).
- Linea "ora" in `--color-now`, 2px con pallino iniziale (pattern attuale
  `stilecalendario.css:464-484`), solo se la colonna è oggi.
- Eventi corti (<30 min): una sola riga — ora + titolo inline; eventi
  <15 min: barra sottile con titolo a tooltip/focus (§4.3).

**Settimana**
- Header giorni sticky; per ogni giorno: nome abbreviato (maiuscolo,
  `11px`, `--text-muted` ≥ pavimento) e numero `18px/600`; oggi con
  pallino `--color-today` e nome in `--color-info` (azzurro chiaro su bg,
  mai bianco su `#4285F4`).
- Colonne uguali `minmax(0,1fr)`; sotto `320px` di contenitore ciascuna
  colonna ha minimo visivo `56px` e l'area scorre in orizzontale con
  gutter ore sticky a sinistra (`--cal-gutter-narrow`), snap per giorno.
- La riga all-day è **limitata in altezza**: massimo 2 righe di chip;
  oltre, chip "+N" che espande l'area (proposta v2: oggi le righe crescono
  senza limite visivo dichiarato nel CSS) — mai deve spingere la griglia ore
  fuori schermo senza controllo.

**Mese**
- Griglia 7×6 invariata; celle fuori mese con testo `--text-muted`
  (non `opacity` sull'intera cella, per non abbassare il contrasto eventi).
- Numero giorno in alto a destra; oggi = pallino `--color-today` a piena
  tinta con `--on-today`.
- Eventi in pillola da una riga (pattern attuale) con barra laterale
  `--event-edge`; quando la cella non li contiene più, ultima riga
  "+N altri" cliccabile che apre la lista del giorno (proposta: oggi il
  taglio è silenzioso via `overflow: hidden`).
- **Sotto 320px:** le pillole diventano pallini `6px` colorati
  (massimo 3) + contatore "+N" se ce ne sono di più; il titolo resta
  raggiungibile con focus/keyboard e apertura del giorno. A `200px` una
  cella è ~28px: il testo nella pillola non è negoziabile.

### 4.3 Rappresentazione degli eventi

- **Pill standard (giorno/settimana):** posizionamento assoluto per tempo
  e per *colonne di sovrapposizione* (eventi simultanei affiancati con
  `gap: 2px`), mai impilati a coprire. Raggio `--radius-sm`, riempimento
  `--event-fill`, barra sinistra `3px` `--event-edge`, bordi
  `--border-subtle`. Testo: titolo `13px/600` una riga con ellissi,
  ora `12px` `--text-secondary` con tabular-nums.
- **All-day:** chip a tutta larghezza del giorno, stessa grammatica cromatica
  ma testo `12px` e altezza minima `22px`; nessun ora mostrata.
- **Multi-giorno:** segmento continuo tra celle adiacenti — angoli
  arrotondati solo agli estremi reali dell'evento, giunti quadrati nel
  mezzo, titolo ripetuto solo nel primo segmento (negli altri, solo se
  c'è spazio, titolo tronco con `›`); a cavallo di settimana il segmento
  si chiude e riapre con la stessa tinta (ripresa visiva, non nuovo evento).
- **Sovrapposti:** larghezze calcolate sulle colonne di concorrenza;
  sort visivo per start, poi durata decrescente. Al passaggio del mouse
  o al focus: solo `--surface-card-hover` + ombra `sm`, **niente scale**.
  Se la colonna è troppo stretta per due colonne leggibili, le pillole
  mostrano barra+ora e il titolo completo va a tooltip/focus popover.
- **Testo lungo:** titolo sempre a una riga con ellissi dentro la pill;
  tooltip e modale dettaglio vanno a capo (`overflow-wrap: anywhere`
  solo per parole lunghissime/URL). Il tooltip oggi a `264px` va clampato
  a `min(264px, 100vw - 16px)` e già oggi è `pointer-events: none`: con
  tastiera il suo contenuto deve essere lo stesso comunicato dall'
  `aria-label` della pill focalizzata.
- **Interazione:** pill focalizzabile (`tabindex=0`, ruolo di bottone,
  `aria-label` "Titolo, dalle HH:MM alle HH:MM, Calendario X"),
  `Enter`/tap apre il dettaglio; anello focus interamente dentro la
  griglia (nessun taglio da `overflow` dei contenitori).

### 4.4 Modale nuovo evento e dettaglio evento

Campi esistenti (`index.html:412-486`): Titolo, Data/Ora inizio,
Data/Ora fine, select Calendario, Descrizione; azioni Annulla/Salva.
Dettaglio: pallino colore, titolo, righe data/ora/calendario/descrizione,
Elimina evento / Chiudi. La spec non aggiunge campi (es. un toggle
"tutto il giorno" **non esiste oggi** nel form: se la v2 lo vuole è una
decisione funzionale separata, §8).

- Contenitore: `width: min(380px, calc(100% - 24px))`,
  `--surface-panel-solid`, `--radius-lg`, `--shadow-xl`, scrim
  `--surface-overlay`. In colonna stretta la modale copre quasi l'intera
  dashboard centrale: mai margini inferiori a `12px`.
- Header: titolo `16px/600` a sinistra, ✕ come bottone icona `32px`
  ghost con `--text-secondary` (oggi `#888` su span).
- Campi: label `11px` maiuscole `--text-muted` (≥ pavimento contrasto);
  input `--surface-input`, `--border-input`, `--radius-md`, altezza
  `36px`; focus = bordo `--color-info` + ring §3.5 (oggi solo bordo blu).
  Le coppie data+ora vanno in colonna singola sotto `320px` di modale.
- Errori di validazione (proposta): bordo `--color-danger`, messaggio
  `12px` `--color-danger-text` sotto il campo, `aria-invalid`;
  il pulsante Salva resta nella posizione consueta, il focus si sposta
  al primo campo errato.
- Azioni: `Annulla` ghost con bordo `--border-strong`; `Salva`
  `--color-accent` con testo `--on-accent`, altezza `--control-h-lg`.
  Nel dettaglio: `Elimina evento` in `--color-danger-soft` /
  `--color-danger-text`, pieno (`--color-danger` + bianco, 4,57:1) solo
  in hover/focus — pattern già presente (`stilecalendario.css:1016-1032`).
- Comportamento tastiera atteso: focus iniziale sul campo Titolo (nuovo)
  o sul titolo (dettaglio), trap dentro la modale, `Esc` chiude,
  alla chiusura il focus torna all'elemento che l'ha aperta.
- Dettagli lunghi: descrizione con `white-space: pre-wrap`, scroll interno
  con massimo ~40% dell'altezza modale, mai espansione infinita.

### 4.5 Banner sync ed errori

Quattro varianti sulla stessa struttura (icona 16px + testo 12–13px +
eventuale azione ghost a destra), altezza minima `32px`, mai più di due
righe in colonna stretta:

| Variante | Tinta | Icona/testo | Azione |
| --- | --- | --- | --- |
| Syncing | `--surface-card` + bordo subtle | spinner 14px + "Sincronizzazione in corso…" | — |
| Success/aggiornato | `--color-success` soft | spunta + "Aggiornato" (scompare dopo pochi secondi, se il prodotto lo prevede) | — |
| Warning/stale | `--color-warning-soft` | avviso + "Dati non aggiornati. Ultimo aggiornamento: …" (pattern nota cache RSS, `stiletabs.css:249-267`) | `Riprova` ghost |
| Error | `--color-danger-soft` + `--color-danger-text` | errore + messaggio breve | `Riprova` ghost; dettaglio tecnico nel tooltip/`title` |

Oggi il banner è visivamente sempre "errore" (`stilecalendario.css:99-114`,
la classe `.error` non cambia nulla): la v2 separa le varianti.
Con `role="status"` per syncing/success e `role="alert"` per error
(a livello di implementazione; qui conta la distinzione visiva).

### 4.6 Stati, stretto, tastiera, motion — riepilogo vincolante

- **Vuoto:** la griglia resta pulita (nessuna illustrazione in colonna
  stretta); in Giorno un hint centrato `--text-muted` "Nessun evento.
  Usa + per aggiungerne uno" solo se il giorno è vuoto.
- **Loading:** scheletro — header reale fermo, griglia con blocchi
  `--surface-card` pulsati (fermi con reduced-motion) e testo
  "Caricamento…" sr-only; mai spinner a tutto schermo nella colonna.
- **Errore (fetch/sync):** pannello centrato 20px di padding (pattern RSS
  `stiletabs.css:236-247`): icona 24px `--color-danger-text`, titolo
  `14px/600`, messaggio `13px` `--text-secondary`, bottone `Riprova`
  secondario. I dati in cache, se presenti, restano visibili sotto il
  banner warning: l'errore non svuota mai la vista.
- **Container (non viewport):** i breakpoint `480 / 320 / 200px` si
  applicano alla **larghezza della colonna centrale** (container query
  sulla `.centro` o sul contenitore calendario). Le colonne sono
  ridimensionabili dall'utente, quindi il viewport è la misura sbagliata.
- **Tastiera:** nessun `outline: none` senza ring §3.5; segmented come
  radiogroup (frecce ←/→), dropdown calendari chiudibile con `Esc` e
  ritorno del focus al pulsante; pill evento apribile con `Enter`.
- **Motion:** cambio vista `200ms` fade+`translateY(4px)`; slider del
  segmented `320ms` `--ease-standard`; tooltip `160ms --ease-enter`
  da `scale(.98)` (non `.93`); hover pill senza trasformazioni.

---

## 5. Spec UI — Todo

Riferimenti attuali: markup `index.html:275-299` (toggle, form input+`+`,
lista, messaggio vuoto), stili in `stiletodo.css` e sidebar in
`stilecalendario.css:4-68`.

### 5.1 Sidebar ridimensionabile e collassabile

- **Espansa:** larghezza `--todo-width` 240px (range di lavoro
  180–320px tramite resizer esistente `#resizer-todo`, linea attiva
  `--color-accent` come oggi). Header: titolo "To-Do" `16px/600`
  allineato a sinistra + bottone collassa icona `32px` ghost
  (`aria-expanded`), al posto di `☰` a tutta altezza e titolo centrato
  `23px` attuali.
- **Collassata:** rail `--todo-collapsed` 36px con solo il bottone di
  espansione centrato in alto (icona + `aria-expanded`), resizer nascosto
  (comportamento già presente, `stilecalendario.css:20-23`). Il naming
  `.open` = collassata va risolto in v2 (stato esplicito, es. `collapsed`)
  per non confondere chi implementa.
- Tra `180–220px` il titolo resta su una riga (16px, ellissi) e il padding
  laterale scende a `12px`; sotto `180px` di sidebar espansa la form
  (`input + bottone`) impila bottone sotto l'input.

### 5.2 Aggiunta, modifica inline, completamento

- **Form di aggiunta (esiste):** un'unica riga — input flessibile
  (`--surface-input`, `--border-input`, `--radius-md`, `36px`) +
  bottone `+` `36px` accento con `--on-accent` e icona SVG 16px
  (label accessibile "Aggiungi to-do"). Focus-within sull'intera form:
  bordo `--color-info` + ring (§3.5), come già fa l'area input chat.
  Il testo resta `14px`, placeholder in `--text-muted`.
- **Item:** carta `--surface-card` con `--border-subtle`,
  `--radius-md`, padding `8px 10px`, `min-height: 40px`, gap lista
  `--space-2` (oggi `12px` + item `#3f3f3f` piatti). Layout:
  [drag handle] [checkbox] [testo flessibile] [pencil ghost] [trash ghost].
- **Checkbox:** custom `20px`, `--radius-xs`, bordo `--border-strong`;
  selezionata = riempimento `--color-accent` con spunta `--on-accent`
  (mai checkbox nativa di sistema come oggi, `stiletodo.css:84-88`, né
  controllo nativo senza focus visibile). Resta un vero `input` per SR e
  tastiera.
- **Completati:** testo `--text-muted` + `line-through`, checkbox spuntata,
  carta attenuata a `--surface-card` 60% circa; il testo resta leggibile
  (niente abbassamento sotto il pavimento §3.1). Lo stato completato si
  comunica anche a screen reader via la checkbox, non solo visivamente.
- **Modifica inline (proposta nuova — non presente in HTML/CSS attuali):**
  pencil o doppio click trasforma la riga nello stesso spazio (`input`
  a piena larghezza del testo, `36px`), autofocus con testo selezionato,
  `Invio`/`blur` conferma, `Esc` annulla e ripristina. Testo vuoto =
  annulla senza svuotare il to-do. Durante la modifica le altre azioni
  della riga sono nascoste.
- **Eliminazione manuale:** trash ghost `28–32px`, icona `--text-secondary`,
  hover/focus `--color-danger-soft` + `--color-danger-text` (mai blocco
  rosso pieno da `28px` di font come oggi, `stiletodo.css:99-112`).
  Azione immediata senza conferma modale (conferme riservate all'agente, §6);
  su `pointer: coarse` e in stretto le azioni sono sempre visibili,
  mai solo in hover.

### 5.3 Drag & drop e ordinamento da tastiera

**Proposta nuova** (nell'HTML/CSS attuali non esiste alcuna maniglia):
- Maniglia grip (6 puntini SVG) `24px`, visibile in hover/focus-within
  della riga; in stretto/touch sempre visibile a mezz'attenuazione.
- Durante il trascinamento: riga sollevata `--shadow-lg`, opacità `.9`,
  **nessuna rotazione**; indicatore di inserimento = linea `2px`
  `--color-accent` con `--radius-pill` tra le righe; il segnaposto mantiene
  l'altezza della riga (nessun salto della lista).
- Alternativa tastiera obbligatoria: riga focalizzata + `Alt+↑` / `Alt+↓`
  sposta il to-do (annunciato a SR come nuova posizione). Il drag da solo
  non è mai l'unica via.
- Al rilascio: micro-animazione `120ms` di assestamento; con
  reduced-motion, inserimento istantaneo senza sollevamento.

### 5.4 Stati: vuoto, denso, errore — e stretto

- **Vuoto (esiste, da promuovere):** al posto della sola riga `#888`
  (`stiletodo.css:114-118`): icona cerchio-spunta `28px` `--text-muted`,
  titolo "Nessun to-do" `14px/600`, hint `13px` `--text-secondary`,
  bottone testuale "Aggiungi il primo to-do" che mette il focus
  nell'input. Centrato verticalmente nella lista, massimo `200px` di
  larghezza testo in stretto.
- **Denso:** lista scrollabile con scrollbar sottile sempre presente
  quando trabocca (`6px`, token §3.4; oggi `scrollbar-width: none`);
  item a testi lunghi: wrapping a capo intero (mai ellissi sul testo del
  to-do), altezza libera. Nessun raggruppamento completati/da fare viene
  inventato qui: se la v2 non lo introduce, la lista resta piatta.
- **Errore di persistenza:** banner interno in cima alla colonna
  (variante Error §4.5) con la lista esistente intatta e azione
  `Riprova`; mai schermate vuote sostitutive. Nessuno stato "loading"
  oggi nel markup: se l'implementazione v2 introduce caricamento async,
  skeleton di 3 righe `--surface-card`, altrimenti la voce non compare.
- **Layout stretto:** sidebar espansa `<200px`: header titolo `14px`,
  form a riga con bottone icona `36px` scolpito, azioni riga sempre
  visibili e da `32px`; la colonna può sempre essere collassata alla
  rail `36px` per restituire spazio al Calendario.
- **Focus/keyboard:** ordine tab naturale form → item (checkbox, poi
  azioni); anello §3.5 su checkbox custom e bottoni icona; `Esc` esce
  dalla modifica inline; la modifica non perde il focus dopo `Invio`
  (torna alla riga).

---

## 6. Spec UI — Chat agente

Superficie: la sezione chat esistente in colonna sinistra
(`index.html:69-89`, `stilechat.css`). Sopra la chat attuale si aggiunge
uno **strato agente** (toggle, contesto, tool-call, conferma, toast).
Regola generale: le bolle uomo/assistente restano come riferimento visivo
(`stilechat.css:161-187`), ma tutto ciò che riguarda *azioni eseguite
dall'agente* è reso come **card operative**, mai come testo dentro bolla:
l'utente deve poter distinguere "mi ha detto" da "ha fatto".

### 6.1 Toggle modalità agente

- Segmented compatto `[Chat | Agente]` in testa alla sezione (sotto
  l'header "Assistente AI / Attivo"), etichette testuali sempre visibili,
  icona sparkle 14px solo nella voce Agente (riusa l'icona già presente
  in `index.html:73`).
- Stato attivo: `--color-accent-soft` + testo `--color-accent`
  in variante chiara leggibile su bg (usare `#1ed760` come testo su
  superficie scura: su `--color-accent-soft` il verde pieno scenderebbe
  sotto le soglie per testo piccolo). Mai fondo pieno verde con testo
  bianco (2,59:1).
- Attivando Agente: compaiono chip contesto (§6.2) e cambia il placeholder
  dell'input (proposta: "Chiedi all'agente di agire su Calendario o
  To-Do…"); disattivando, le chip si nascondono ma **non** si cancella
  una bozza già scritta.
- Controllo reale `switch`/`radiogroup` con `aria-checked`, focalizzabile,
  ring §3.5; l'icona "Attivo" esistente resta indicatore di connessione.

### 6.2 Chip schede come contesto

- Riga sopra l'area input, scroll orizzontale con snap, altezza `28px`,
  visibile solo in modalità Agente e solo se c'è almeno una scheda
  allegata (mai riga vuota).
- Chip: pillola `--surface-card` + `--border-subtle`, pallino `8px`
  `--color-accent`, titolo scheda `12px` con ellissi a `max-width: 160px`,
  bottoncino `×` `20px` (target effettivo 24px) con `aria-label`
  "Rimuovi <titolo>". La × rimuove solo il contesto, non chiude la scheda.
- Proposta di trasparenza: le chip rappresentano schede **scelte
  esplicitamente** dall'utente (o allegate dal prodotto con azione
  visibile). Nessuna scheda nel contesto deve essere invisibile: il
  contenuto dell'input agente è sempre ciò che le chip dichiarano.
  Overflow: l'ultima chip può troncare; la riga scorre, non va a capo
  su più righe (altrimenti ruba spazio ai messaggi).
- In stretto (<240px di sezione) le chip si riducono: solo favicon/pallino
  + prime `8` lettere del titolo.

### 6.3 Messaggi con tool-call

- Riga tool-call = card a piena larghezza (non bolla): `--surface-card`,
  bordo sinistro `3px` `--color-info` in esecuzione, `--color-success`
  a fine OK, `--color-danger` in errore; `--radius-md`, padding `10px 12px`.
- Intestazione: icona di stato `14px` (spinner / spunta / × / orologio),
  nome strumento in `--font-mono` `12px`, sommario in linguaggio umano
  `13px` `--text-secondary` ("Crea evento domani 09:00", "Elimina
  to-do «…»"). Il nome tecnico da solo non basta mai.
- Argomenti/dettagli: sezione collassata di default
  (`<details>` o equivalente), contenuto mono `11–12px` con scroll
  orizzontale e massimo `120px` di altezza; valori lunghi troncati con
  ellissi (titoli/URL di schede nel contesto: mai righe da chilometri).
- In modalità agente il typing indicator a tre punti
  (`stilechat.css:244-278`) è sostituito dal testo di stato della riga
  tool-call ("In esecuzione…"): i pallini da soli non dicono se sta
  *pensando* o *agendo*.
- Animazione entrata riga `160ms --ease-enter` (fade + `translateY(4px)`);
  spinner fermo e testo statico con reduced-motion.

### 6.4 Card di conferma azione (prima/dopo)

È il componente di fiducia centrale: nessuna azione agente su dati
utente si applica senza questa card, salvo azioni dichiaratamente
sicure/reversibili definite dal prodotto.

- **Contenitore:** card `--surface-panel-solid`, `--radius-lg`,
  `--shadow-xl`, bordo `--border-strong`; se l'azione è distruttiva,
  bordo/intestazione in `--color-warning` ("± verifica").
- **Intestazione:** icona scudo o triangolo `16px` + titolo
  `"Conferma azione"` `14px/600` + nome dell'azione in linguaggio umano
  ("Elimina evento «…»", "Sposta 3 to-do in cima"). Il titolo della card
  riceve il focus iniziale (`tabindex="-1"`), non un bottone distruttivo.
- **Corpo — prima/dopo:** due blocchi etichettati `PRIMA` / `DOPO`
  (`11px` maiuscole `--text-muted`):
  - *Prima:* valori attuali in `--text-secondary`; testo rimosso con
    `line-through` solo se è una modifica testuale.
  - *Dopo:* stessi campi con valori nuovi; sfondo `--color-accent-soft`
    sulle sole righe cambiate, valore nuovo in `--text-primary`.
  - Campi invariati: omessi o attenuati (una riga `…` non è ammessa:
    o si mostra il campo o si omette dichiarando "solo i campi cambiati").
  - Su una colonna sola il prima/dopo va **in colonna** (Prima sopra,
    Dopo sotto, separati da bordo divisivo); affiancato solo ≥320px.
  - Se il motore fornisce solo un sommario testuale (nessun diff per
    campo), la card mostra sommario + bersaglio (entità/calendario/scheda)
    in `--text-secondary`: la card non inventa un diff che non ha.
- **Rischi:** riga `--color-danger-soft` esplicita per delete/sovrascrittura
  ("L'evento verrà eliminato. Operazione non annullabile dall'elenco."
   — solo se vero per il prodotto; altrimenti rimanda a §6.5).
- **Azioni:** `Annulla` ghost a sinistra, primario a destra
  (`--control-h-lg`, `min-width: 96px`). Primario affermativo =
  `--color-accent` + `--on-accent` con verbo specifico
  ("Crea evento", non "OK"); primario distruttivo =
  `--color-danger` + bianco (4,57:1) con verbo specifico
  ("Elimina evento"). Ordine di tab: `Annulla` prima del primario,
  così `Invio` distratto non conferma mai un'azione distruttiva.
  `Esc` = `Annulla`. Dopo la scelta la card si risolve in stato (§6.6)
  e non resta interattiva.
- **Scadenza/sostituzione:** se arriva una nuova richiesta mentre una
  card è aperta, la vecchia va in stato "annullata/superata"
  (testo `--text-muted`, bottoni disabilitati) invece di sparire.

### 6.5 Toast con undo

- Toast ancorato in fondo alla sezione chat (non a tutta la dashboard,
  per non coprire Calendario/Todo mentre l'agente lavora):
  pillola `--surface-panel-solid`, `--shadow-lg`, icona esito `16px`,
  testo `13px` ("Evento creato"), bottone `Annulla` in
  `--color-accent` chiaro (testo su superficie scura) `13px/600`.
- Durata proposta `6s` con pausa su hover/focus; una sola alla volta
  (un nuovo toast sostituisce il precedente, mai pile di toast).
  Entrata `200ms --ease-enter` dal basso (`translateY(6px)` → 0);
  con reduced-motion sola opacità. Annunciato via `aria-live="polite"`.
- Il toast undo esiste solo per azioni che il motore dichiara reversibili:
  la UI non promette undo su delete definitivi (in quel caso la conferma
  §6.4 è l'unica barriera, senza toast ingannevoli).

### 6.6 Stati di esecuzione: in corso, annullato, errore

Ogni riga/card agente ha uno stato testuale esplicito (icona da sola
non basta):

| Stato | Resa visiva | Interazioni |
| --- | --- | --- |
| In attesa di conferma | card §6.4 interattiva | `Annulla` / primario |
| In esecuzione | riga tool-call con spinner + "In esecuzione…" | input/invio disabilitati; bottone "Interrompi" ghost **solo se** il motore supporta la cancellazione (proposta da confermare) |
| Completato | spunta `--color-success` + "Fatto" + sommario; toast §6.5 se reversibile | — |
| Annullato dall'utente | icona `×` grigia, testo `--text-muted`, "Annullato" | nessun ripristino automatico |
| Errore | bordo/icona `--color-danger-text` su `--color-danger-soft`, messaggio breve in linguaggio umano | azioni `Riprova` (se sicuro) / `Modifica richiesta` (riporta il focus all'input col testo precedente) |
| Superato/esausto | grigio `--text-muted`, "Non più applicabile" | bottoni disabilitati, card non cliccabile |

Durante l'esecuzione la cronologia messaggi resta leggibile (nessuno
scroll forzato continuo): lo scroll segue la coda solo se l'utente è già
in fondo. Con reduced-motion: niente spinner rotante né pulse; lo stato
resta nel testo.

---

## 7. Checklist di accettazione visiva (test screenshot)

Riproducibilità: catturare con gli stessi dati seed (set eventi/to-do/
schede/chat fissi), tema dark, zoom 100%. Larghezze indicate sono quelle
del **contenitore** (colonna centrale / sidebar), non della finestra.
Per ogni scena: verifica a occhio + misure dove indicato.

### 7.1 Matrice di cattura

| # | Scena | Larghezze/contenitori |
| --- | --- | --- |
| 1 | Dashboard default (mese/settimana, todo pieno, chat con messaggi) | 1200px, 480px, 320px, 200px |
| 2 | Calendario per vista: Giorno / Settimana / Mese | 480px e 200px ciascuna |
| 3 | Calendario vuoto (nessun evento) in giorno e in mese | 480px, 200px |
| 4 | Calendario denso: settimana con 6+ eventi/giorno, sovrapposti, all-day multipli, multi-giorno a cavallo di settimana | 800px, 320px |
| 5 | Mese denso (overflow celle, "+N altri") | 800px, 320px, 200px (pallini) |
| 6 | Todo vuoto / denso (30 to-do, metà completati, testi lunghi) | 240px, 180px |
| 7 | Todo in modifica inline; trascinamento a metà (riga sollevata + indicatore) | 240px |
| 8 | Chat: conversazione breve; modalità agente con 3 chip; riga tool-call in esecuzione | sezione 320px e 200px |
| 9 | Card conferma agente: modifica evento (prima/dopo affiancati e in colonna) | 320px, 200px |
| 10 | Card conferma distruttiva (delete) | 320px |
| 11 | Toast undo visibile | 320px |
| 12 | Stati: riga agente annullata, errore con Riprova, banner syncing/warning/error | rep. pertinenti |
| 13 | Modale nuovo evento aperto; modale dettaglio con titolo/descrizione lunghi | 480px, 200px |
| 14 | Dropdown "Calendari" aperto (lista lunga, scroll) | 320px |
| 15 | Tooltip/focus popover su evento con descrizione lunga | 320px |
| 16 | Loading: scheletro calendario; (todo solo se previsto async) | 480px |
| 17 | Errore: pannello errore calendario con cache visibile sotto banner | 480px, 200px |

### 7.2 Criteri per scena

- [ ] **Default:** header su una riga a ≥480px; gerarchia titolo > meta >
  contenuto; nessun colore fuori dai token §3.
- [ ] **Vuoto:** messaggio presente con azione guidata (Calendario: hint +;
  Todo: bottone che focalizza l'input); nessun layout collassato.
- [ ] **Denso:** nessun testo informativo troncato fuori dalle pill
  (titoli pill con ellissi ammessi); all-day contenuto (≤2 righe + "+N");
  mese con "+N altri" invece di taglio silenzioso; todo con scrollbar
  visibile e testi a capo intero leggibili.
- [ ] **Multi-giorno/sovrapposti:** segmenti continui con giunti corretti;
  eventi simultanei affiancati, nessuno nascosto senza indicazione.
- [ ] **Loading:** scheletro stabile (header/nav reali fermi); nessun
  salto di layout quando i dati arrivano (stesse dimensioni placeholder).
- [ ] **Errore:** icona + messaggio umano + azione di recupero; dati in
  cache conservati; banner con variante corretta (non tutto rosso).
- [ ] **Modale aperto:** contenuti §4.4 visibili, `Esc`/focus-trap
  verificati a tastiera (non a screenshot), modale leggibile a 200px
  (campi impilati), focus ritorna al trigger.
- [ ] **Focus:** screenshot a Tab su: nav arrows, segmented, pill evento,
  input form Todo, checkbox custom, chip agente, bottoni card conferma —
  anello §3.5 intero e non tagliato da `overflow: hidden`.
- [ ] **Narrow (200–320px):** nessun overflow orizzontale fuori dalle aree
  dichiarate scrollabili (griglia settimana, chip chat, riga chip);
  target ≥28px; tooltip clampato al viewport; modali con margini ≥12px.
- [ ] **Contrasto WCAG AA:** i rapporti sulle coppie token sono calcolati
  (§3), non desunti dagli screenshot — ricontrollare a ogni cambio token:
  testo normale ≥4,5:1 (in particolare: niente bianco su accenti pieni
  `#1db954`/`#4285F4`, niente meta sotto `#9a9a9a` su `--color-bg`).
- [ ] **Overflow:** testi lunghi (titolo evento 120+ caratteri, URL,
  to-do multilinea, titolo scheda 80+ caratteri) non rompono mai la
  card né escono dal contenitore; descrizioni lunghe scrollano dentro
  la modale.
- [ ] **Motion:** con `prefers-reduced-motion`, confrontare le stesse
  scene: cambio vista istantaneo, nessun pulse/spinner decorativo,
  toast senza traslazione (verifica manuale/OS, non da screenshot).
- [ ] **Agente:** chip rimovibili colpite a 24px; card conferma con
  prima/dopo e verbi specifici; primario distruttivo in `danger` pieno;
  stati annullato/errore testuali; toast unico con countdown in pausa
  su focus.

---

## 8. Decisioni aperte (da chiudere prima dell'implementazione)

1. **Testo sopra l'accento.** La proposta usa testo scuro `--on-accent`
   su `#1db954` (7,33:1) invece del bianco attuale (2,59:1). Impatta
   bottoni primari, tab centrale attiva e pulsante `+`: è un cambio di
   volto dell'icona di marca condivisa con gli altri widget — va
   approvato esplicitamente, inclusa l'estensione fuori da
   Calendario/Todo.
2. **Blu "oggi".** Si propone `#2563eb` (bianco 5,17:1) al posto di
   `#4285F4` (3,56:1) per pallino-oggi e focus form; `#4285F4` resta
   come colore di riserva per i calendari. Alternativa scartata:
   `#4285F4` con testo scuro (5,31:1) — più fedele a Google ma
   incoerente con pallino/form a testo bianco.
3. **Funzionalità nuove da approvare come tali:** modifica inline Todo,
   drag & drop Todo (+ scorciatoie `Alt+↑/↓`), toggle "tutto il giorno"
   nel form evento (oggi assente), annullo esecuzione agente, toast
   undo. Il brief ne fissa solo la resa visiva; il motore v2 deve
   esporle o le sezioni si rimuovono.
4. **Container query** per i breakpoint di colonna: supportate dai
   Chrome correnti per MV3, ma la scelta va confermata contro la
   versione minima di Chrome target; fallback documentato = media
   query sul viewport (degrada solo la precisione in stretto).
5. **Contratto dati card agente:** la specifica prima/dopo assume che
   il risultato strumento fornisca valori per campo; se fornisce solo
   un sommario, la card degrada alla forma ridotta (§6.4) — da
   fissare con chi implementa il protocollo agente.
6. **Elementi esistenti non ridisegnabili qui:** emoji funzionali
   (`⚙️`, `📅`…) negli altri widget restano fuori scope; convergenza
   solo nelle superfici toccate da questa riscrittura.

---

*Bozza Fase 0 — nessun file in `src/` è stato modificato per questo
documento; i token in `design-tokens-draft.css` non sono collegati.*
