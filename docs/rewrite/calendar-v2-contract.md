# Contratto DOM — Calendario v2 (Fase 3)

> Per l'implementatore DS. Oggetto: markup e hook attesi dal nuovo
> `src/components/calendar/stilecalendario-v2.css`, dimostrati in
> `docs/rewrite/calendar-v2-mockup.html` (statico, senza JS).
> Specifica visiva: `docs/rewrite/design-brief.md` §3 (token), §4 (Calendario),
> §7 (checklist screenshot). Token: `src/ui/tokens.css`; primitivi:
> `src/ui/components.css` (`.ui-btn`, `.ui-input`, `.ui-select`, `.ui-field`,
> `.ui-checkbox`, `.ui-dialog`); stati: `src/ui/states.css` (`.ui-notice`,
> `.ui-empty-state`, `.ui-skeleton`, `.ui-spinner`, `.sr-only`).

## 1. Caricamento e sostituzione del vecchio foglio

Ordine di caricamento (invariato): `tokens.css` → `components.css` →
`states.css` → `stilecalendario-v2.css`, al posto di `stilecalendario.css`.

**Avvertenza migrazione:** le prime ~68 righe del vecchio
`stilecalendario.css` stylano la sidebar Todo (`.sidebarcalendario`,
`.resizer-todo`, `.toggle-btn`). Il v2 **non** le contiene di proposito.
Prima di rimuovere/scollegare il vecchio file, ricollocare quelle regole
in `stiletodo.css` o in `shared/style.css`, altrimenti la sidebar Todo
perde layout e resizer.

## 2. Radice e contenitore

```html
<div id="calendar-app-container" class="calendar-app">
  <!-- banner (sezione 4) -->
  <header class="calendar-header">…</header>
  <div id="calendar-view-container" class="calendar-view">
    <!-- UNA tra .cal-day / .cal-week / .cal-month -->
  </div>
</div>
<dialog id="event-modal" class="ui-dialog calendar-dialog">…</dialog>
<dialog id="event-detail-modal" class="ui-dialog calendar-dialog" style="--event-color: …">…</dialog>
<div class="event-tooltip">…</div>
```

- `.calendar-app` è il **container** (`container-type: inline-size`,
  nome `calendar`). Tutti i breakpoint (§8) sono container query su di esso.
  La larghezza che conta è quella della colonna centrale, mai il viewport.
- `height: 100%` sulla radice: il genitore (pannello centrale) deve avere
  altezza definita come oggi.
- `.calendar-view` è `flex: 1; min-height: 0; overflow: hidden`: è il
  renderer a decidere scroll interno (area `.cal-scroll`) o griglia a
  dimensione fissa (mese).

## 3. Header

```html
<header class="calendar-header">
  <div class="cal-nav">
    <button type="button" id="calendar-prev-btn" class="cal-icon-btn cal-icon-btn--prev"
            aria-label="Periodo precedente"><svg …>‹</svg></button>
    <button type="button" id="calendar-today-btn" class="cal-today-btn">Oggi</button>
    <button type="button" id="calendar-next-btn" class="cal-icon-btn cal-icon-btn--next"
            aria-label="Periodo successivo"><svg …>›</svg></button>
    <div class="cal-dropdown">
      <button type="button" id="calendar-toggle-dropdown" class="cal-dropdown__btn"
              aria-haspopup="true" aria-expanded="false">
        <span class="cal-dropdown__label">Calendari</span>
        <svg class="cal-dropdown__chevron" …>▾</svg>
      </button>
      <div id="calendar-dropdown-list" class="cal-dropdown-menu ui-scrollable" hidden>
        <!-- voci -->
      </div>
    </div>
  </div>
  <h2 id="calendar-title" class="cal-title">Dicembre 2026</h2>
  <div class="view-switch" role="radiogroup" aria-label="Vista calendario"
       data-active-view="week">
    <span class="view-switch__slider" aria-hidden="true"></span>
    <button type="button" class="view-btn" data-view="day" role="radio" aria-checked="false">Giorno</button>
    <button type="button" class="view-btn active" data-view="week" role="radio" aria-checked="true">Settimana</button>
    <button type="button" class="view-btn" data-view="month" role="radio" aria-checked="false">Mese</button>
  </div>
  <button type="button" id="calendar-add-btn" class="cal-add-btn" aria-label="Nuovo evento">
    <svg …>+</svg>
  </button>
</header>
```

Note:

- Frecce e `+` sono bottoni icona SVG da 32px (`--icon-btn`, icona 16px a
  tratto, `stroke="currentColor"`). Niente glifi testuali `‹ › +`.
- Da 640px l'header è una griglia a una riga (`nav | titolo | switch | add`).
  **Deviazione misurata dal brief §4.1** (che prevede la riga singola da
  480px): a 480px nav con target da 32px + segmented completo + pulsante +
  titolo misurano ≈500px e si sovrappongono (verificato a rendering).
  Da 320 a 639px `.cal-nav` diventa `display:contents` e i singoli controlli
  (`cal-icon-btn--prev`, `cal-today-btn`, `cal-icon-btn--next`,
  `cal-dropdown`, `cal-title`, `view-switch`, `cal-add-btn`) occupano le aree
  della griglia a due righe con controlli compatti; sotto 320px sono tre righe.
  **Il markup non cambia mai**, solo il CSS. Non aggiungere wrapper intermedi
  tra header e questi controlli.
- `data-active-view="day|week|month"` sul `.view-switch` posiziona
  `.view-switch__slider` (transform 0%/100%/200%) e va aggiornato insieme a
  `aria-checked` e classe `active` sui `.view-btn`. Vista come radiogroup:
  frecce ←/→ spostano la selezione (comportamento JS atteso).
- Dropdown: menu con `hidden` quando chiuso (`aria-expanded` sul toggle,
  chevron ruota a 180°). Voci preferite con checkbox DS esistente:

  ```html
  <label class="ui-checkbox cal-dropdown-item">
    <input type="checkbox" class="ui-checkbox__input">
    <span class="ui-checkbox__box" aria-hidden="true"></span>
    <span class="cal-dropdown-item__text">Lavoro</span>
  </label>
  <div class="cal-dropdown-divider" aria-hidden="true"></div>
  <button type="button" class="cal-dropdown-action">Gestisci calendari</button>
  <button type="button" class="cal-dropdown-action cal-dropdown-action--disconnect">Disconnetti Google</button>
  ```

  Per compatibilità il CSS continua a stylare le voci legacy
  `.calendar-list-item` + `.custom-checkbox` (input `checked + .custom-checkbox`,
  colore via `--event-color` sulla voce): usatele solo se il JS esistente non
  viene aggiornato; il markup nuovo è quello `.ui-checkbox`.
- Sotto 320px di contenitore `.cal-dropdown__label` è nascosta a vista: il
  nome accessibile resta garantito da `aria-label="Calendari"` sul toggle
  (obbligatorio in quel tratto).
- Il bottone Oggi non cambia mai aspetto: "sei su oggi" è comunicato dal
  pallino del numero giorno.

## 4. Banner di stato

```html
<div id="calendar-sync-banner" class="ui-notice ui-notice-warning calendar-sync-banner" role="status">
  <svg class="ui-notice__icon" …>⚠</svg>
  <span class="ui-notice__text">Dati non aggiornati…</span>
  <button type="button" class="ui-notice-action">Riprova</button>
</div>
```

| Stato | Classe variante | Icona | `role` | Azione |
| --- | --- | --- | --- | --- |
| Sincronizzazione in corso | `ui-notice-info` | `<span class="ui-spinner">` | `status` | — |
| Aggiornato | `ui-notice-success` | spunta SVG | `status` | — |
| Dati non aggiornati (cache) | `ui-notice-warning` | avviso SVG | `status` | `Riprova` (`.ui-notice-action`) |
| Errore | `ui-notice-danger` | × SVG | `alert` | `Riprova` |

- Nascosto = attributo `hidden` (mai `display:none` inline da JS).
- Alias accettati dal CSS se il JS usa classi di stato semplici sull'elemento
  con id `calendar-sync-banner`: `syncing`/`is-syncing` (= info),
  `success`/`is-success`, `warning`/`is-warning`,
  `danger`/`error`/`is-danger`. Preferire le varianti `.ui-notice-*`.
- Regola prodotto: con cache presente il banner è **warning** e la griglia
  resta visibile sotto; il pannello errore pieno (`.ui-empty-state--error`)
  si usa solo senza cache (§9, mockup sez. 8).

## 5. Struttura delle viste

### 5.1 Settimana e Giorno (stessa struttura, 7 o 1 colonne)

```html
<div class="cal-week">            <!-- oppure: cal-day -->
  <div class="cal-scroll ui-scrollable">
    <div class="cal-scroll-inner">

      <div class="cal-day-header">
        <div class="cal-head-gutter" aria-hidden="true"></div>
        <div class="cal-day-head is-today">
          <span class="cal-day-name">Mer</span>
          <span class="cal-day-num">23</span>
        </div>
        <!-- …altri giorni… -->
      </div>

      <div class="cal-allday-row">
        <div class="cal-allday-label"><svg …orologio…></svg><span class="sr-only">Tutto il giorno</span></div>
        <div class="cal-allday-cell">
          <button type="button" class="cal-event cal-event--all-day …" style="--event-color: …">
            <span class="cal-event__title">…</span>
          </button>
          <button type="button" class="cal-allday-more">+1 altro</button>
        </div>
        <!-- …altre celle… -->
      </div>

      <div class="cal-time-grid">
        <div class="cal-time-gutter" aria-hidden="true">
          <div class="cal-hour-row">00:00</div>
          <!-- …fino a 23:00: 24 righe, altezza --cal-hour-h… -->
        </div>
        <div class="cal-day-col is-today">
          <div class="cal-now-line" style="--now-top: 40.28%"></div>
          <button type="button" class="cal-event" style="…">
            <span class="cal-event__title">…</span>
            <span class="cal-event__time">09:00–10:30</span>
          </button>
          <!-- … -->
        </div>
        <!-- …altre colonne… -->
      </div>

    </div>
  </div>
</div>
```

Perché così: header giorni e riga all-day sono `position: sticky` **dentro**
la stessa area di scroll della griglia (`.cal-scroll`), quindi scroll
verticale e orizzontale (solo settimana <320px) restano allineati senza
sincronizzazione JS. Non spostare header/all-day fuori da `.cal-scroll-inner`.

- `.cal-time-gutter` contiene esattamente 24 `.cal-hour-row`; l'altezza
  della colonna giorno è data dal gutter (grid stretch), ed è la base delle
  percentuali `--event-top`/`--event-height` e di `--now-top`.
- `.cal-day-col.is-today` riceve tinta `--today-tint`; `.cal-day-head.is-today`
  pallino `--color-today`/`--on-today` e nome in `--color-info`.
- Linea ora solo nella colonna di oggi; nessun elemento `.cal-now-line`
  nelle altre colonne.
- Riga all-day: `.cal-allday-row` sticky sotto l'header (`--cal-head-h`).
  **Limite di resa: massimo 2 chip per cella**; oltre, l'ultima riga è
  `.cal-allday-more` ("+N altro/i", `aria-label` esteso). Click su +N →
  classe `is-expanded` sulla riga (mostra tutte le celle espanse). Le celle
  hanno `overflow: hidden`: un terzo chip senza contatore viene tagliato,
  quindi il limite è responsabilità del renderer, come da brief §4.2.
  La cella etichetta (gutter da 48px) contiene solo icona orologio 16px e il
  testo "Tutto il giorno" in `.sr-only`: la scritta maiuscola a vista non
  entra nel gutter tokenizzato (misurata: la sola parola GIORNO supera lo
  spazio utile e veniva tagliata).

### 5.2 Mese

```html
<div class="cal-month">
  <div class="cal-month-head" aria-hidden="true">
    <div class="cal-weekday">Lun</div> <!-- ×7 -->
  </div>
  <div class="cal-month-grid">          <!-- 7×6 -->
    <div class="cal-month-cell is-outside">
      <span class="cal-month-num">30</span>
      <div class="cal-month-events">…pillole…</div>
    </div>
    <div class="cal-month-cell is-today">
      <span class="cal-month-num">23</span>
      <div class="cal-month-events">…</div>
    </div>
    <!-- … -->
  </div>
</div>
```

- Giorni fuori mese: classe `is-outside` sulla cella. Solo `.cal-month-num`
  diventa `--text-muted`; **non** usare `opacity` sulla cella (gli eventi
  fuori mese, es. Capodanno in cella di gennaio, restano a piena tinta).
- Oggi: `is-today` su cella (tinta) e numero in pallino pieno
  `--color-today`/`--on-today`.
- Overflow cella: il renderer rende pillole finché stanno; l'ultimo spazio
  è `.cal-more-btn` con entrambe le forme di testo:

  ```html
  <button type="button" class="cal-more-btn" aria-label="Altri 2 eventi il 15 dicembre">
    <span class="cal-more__full" aria-hidden="true">+2 altri</span>
    <span class="cal-more__short" aria-hidden="true">+2</span>
  </button>
  ```

  Click → lista/apertura del giorno (comportamento JS esistente o nuovo,
  non simulare in CSS).
- Sotto 320px di contenitore **non serve markup diverso**: il CSS trasforma
  ogni `.cal-event--month` in un pallino 6px a tinta `--event-edge`,
  nasconde titolo a vista (resta nel nome accessibile del bottone) e mostra
  la forma corta del contatore. Il renderer non deve rilevare la larghezza
  né generare contenitori pallini separati; i bottoni restano focalizzabili
  e apribili con Invio anche da pallino.

## 6. Eventi: classi, modificatori, posizionamento

Elemento evento (sempre un `<button type="button">` vero, focalizzabile):

```html
<button type="button" class="cal-event"
        style="--event-color: <colore-del-calendario>; --event-top: 37.5%; --event-height: 6.25%; --event-left: 0%; --event-width: 50%"
        aria-label="Standup team, dalle 09:00 alle 10:30, Calendario Personale">
  <span class="cal-event__title">Standup team</span>
  <span class="cal-event__time">09:00–10:30</span>
</button>
```

(Il valore colore qui è simbolico: in produzione arriva dal colore del
calendario sorgente; nel mockup si usano token per non scrivere colori
letterali.)

Regole di posizionamento — **il renderer imposta solo custom property inline**:

| Custom property | Dove | Significato |
| --- | --- | --- |
| `--event-color` | ogni evento, pallino dettaglio, tooltip, voce dropdown legacy | colore del calendario sorgente |
| `--event-top` | eventi a tempo (giorno/settimana) | inizio in % dell'altezza del giorno (24h) |
| `--event-height` | eventi a tempo | durata in % del giorno |
| `--event-left` / `--event-width` | eventi a tempo sovrapposti | colonna di concorrenza in % della larghezza colonna giorno |
| `--now-top` | `.cal-now-line` | ora corrente in % del giorno |

- Percentuali: `top% = minutiDallMezzanotte / 1440 × 100`,
  `height% = durataMinuti / 1440 × 100`.
- Sovrapposizioni: cluster di eventi simultanei divisi in colonne uguali
  (sort: inizio asc, poi durata decrescente). Il CSS aggiunge il gap di
  4px a sinistra e sottrae 8px alla larghezza, quindi le percentuali del
  renderer devono tassellare 0–100% senza margini propri. Larghezze di
  colonna calcolate sulle percentuali: nessun layout JS in pixel.
- Niente `transform: scale()` in hover: solo tinta più carica
  (color-mix 28%) e ombra `--shadow-sm`.
- `--event-fill`/`--event-edge`: **non impostarle da JS**. Il CSS le
  ridefinisce su `.cal-event` a partire da `--event-color` dell'elemento
  (color-mix 18% per il riempimento, colore pieno per la barra 3px).
  Nota tecnica: le proprietà omonime definite su `:root` in tokens.css si
  risolvono una sola volta sul root e **ignorerebbero** un `--event-color`
  diverso sul singolo evento; la ridefinizione locale è il meccanismo
  corretto ed è già nel foglio.

Modificatori (sempre in coppia con `.cal-event`):

| Modificatore | Uso | Note |
| --- | --- | --- |
| `--all-day` | chip riga all-day (e giorni interi in griglia, se il renderer li mette lì invece che nella riga) | in flusso statico; ora nascosta |
| `--month` | pillole mese | in flusso statico; ora nascosta; sotto 320px diventa pallino (§5.2) |
| `--multi` | segmento di evento multi-giorno | va sempre con un `--multi-start` / `--multi-middle` / `--multi-end` |
| `--multi-start` | primo segmento | angoli destri quadrati |
| `--multi-middle` | segmenti centrali | raggio 0, barra laterale attenuata; titolo presente solo se generato dal renderer (troncato) |
| `--multi-end` | ultimo segmento | angoli sinistri quadrati |
| `--short` | durata < 30 min | una riga: ora (prima) + titolo; il renderer imposta comunque top/height percentuali, il CSS garantisce altezza minima leggibile |
| `--tiny` | durata < 15 min | barra sottile, sola riga titolo in `--text-small`; ora nascosta a vista, presente in `aria-label` |

- Titolo sempre in `.cal-event__title` (una riga, ellissi nel CSS), ora in
  `.cal-event__time` con `tabular-nums`. Il titolo completo vive in
  `aria-label` e nel tooltip/dettaglio: `aria-label` obbligatorio nella
  forma "Titolo, dalle HH:MM alle HH:MM, Calendario X" (per all-day/multi:
  "Titolo, evento di più giorni" — il nome accessibile non deve dipendere
  dal testo troncato).
- Evento senza `--event-color` impostato: il CSS ricade su
  `--calendar-default` tramite fallback annidati; nessun colore letterale
  nel foglio.

## 7. Modali (dialog nativo)

Entrambe le modali sono `<dialog>` veri (`showModal()`), con base
`.ui-dialog` di components.css e override `.calendar-dialog`
(`width: min(380px, calc(100% - 24px))`, superficie solida, scrim
`--surface-overlay`, raggio `--radius-lg`, ombra `--shadow-xl`).
La classe `cal-dialog--preview` serve solo all'anteprima statica del mockup
(dialog aperto non modale tenuto in flusso): non usarla in produzione.

### 7.1 Nuovo evento — `#event-modal`

```html
<dialog id="event-modal" class="ui-dialog calendar-dialog">
  <div class="ui-dialog__header">
    <h3 class="ui-dialog__title">Nuovo evento</h3>
    <button type="button" id="event-modal-close"
            class="ui-btn ui-btn--ghost ui-btn--icon cal-dialog-close" aria-label="Chiudi">×</button>
  </div>
  <form id="event-form" class="cal-event-form">
    <div class="ui-field cal-field">
      <label class="ui-field__label" for="event-title">Titolo</label>
      <input type="text" class="ui-input" id="event-title" required>
    </div>
    <div class="cal-form-row">
      <div class="ui-field cal-field">
        <label class="ui-field__label" for="event-start-date">Data inizio</label>
        <input type="date" class="ui-input" id="event-start-date" required>
      </div>
      <div class="ui-field cal-field">
        <label class="ui-field__label" for="event-start-time">Ora inizio</label>
        <input type="time" class="ui-input" id="event-start-time" required>
      </div>
    </div>
    <!-- seconda .cal-form-row: event-end-date / event-end-time -->
    <div class="ui-field cal-field">
      <label class="ui-field__label" for="event-calendar-select">Calendario</label>
      <select class="ui-select" id="event-calendar-select"></select>
    </div>
    <div class="ui-field cal-field">
      <label class="ui-field__label" for="event-description">Descrizione (opzionale)</label>
      <textarea class="ui-input" id="event-description" rows="3"></textarea>
    </div>
    <div class="ui-dialog__actions cal-dialog__actions">
      <button type="button" id="event-cancel-btn" class="ui-btn ui-btn--secondary">Annulla</button>
      <button type="submit" class="ui-btn ui-btn--primary ui-btn--lg">Salva</button>
    </div>
  </form>
</dialog>
```

- **Ridenominazione necessaria:** l'id descrizione passa da `event-desc`
  (attuale markup) a `event-description`; aggiornare il JS che lo legge.
  Tutti gli altri id sono quelli esistenti. `#event-modal-close` e
  `#event-detail-close` diventano `<button>` veri (oggi sono `<span>`):
  aggiornare i listener, il comportamento atteso è invariante (click/Esc chiudono).
- `.cal-form-row` è grid 2 colonne data+ora; sotto 320px **di larghezza del
  dialog** (il dialog è contenitore dei suoi discendenti,
  `container-name: cal-dialog`) le coppie si impilano in una colonna.
  Fallback viewport incluso nel CSS per motori senza container-name sui dialog.
- Validazione: campo errato con `aria-invalid="true"` +
  `<p class="ui-field__error" id="…-error">` collegato via
  `aria-describedby`; il CSS (components.css) tinge bordo e ring.
  Il renderer sposta il focus al primo campo errato e lascia Salva al suo
  posto (mockup sez. 9 mostra lo stato).
- Focus iniziale su `#event-title`; trap e `Esc` sono nativi del dialog
  modale; alla chiusura il focus torna al trigger (responsabilità JS).
- Il bottone Salva non ha id (come oggi): submit del form. Annulla è
  `type="button"` id `event-cancel-btn`.

### 7.2 Dettaglio evento — `#event-detail-modal`

```html
<dialog id="event-detail-modal" class="ui-dialog calendar-dialog" style="--event-color: …">
  <div class="cal-detail-header">
    <span id="event-detail-dot" class="cal-detail-dot" aria-hidden="true"></span>
    <h3 id="event-detail-title" class="ui-dialog__title cal-detail-title">…</h3>
    <button type="button" id="event-detail-close" class="ui-btn ui-btn--ghost ui-btn--icon cal-dialog-close" aria-label="Chiudi">×</button>
  </div>
  <div class="cal-detail-body">
    <div class="cal-detail-row">
      <span class="cal-detail-icon" aria-hidden="true"><svg …calendario…></span>
      <span id="event-detail-date" class="cal-detail-text"></span>
    </div>
    <div class="cal-detail-row" id="event-detail-time-row">
      <span class="cal-detail-icon" aria-hidden="true"><svg …orologio…></span>
      <span id="event-detail-time" class="cal-detail-text"></span>
    </div>
    <div class="cal-detail-row">
      <span class="cal-detail-icon" aria-hidden="true"><svg …calendario…></span>
      <span id="event-detail-calendar" class="cal-detail-text"></span>
    </div>
    <div class="cal-detail-row" id="event-detail-desc-row">
      <span class="cal-detail-icon" aria-hidden="true"><svg …righe…></span>
      <span id="event-detail-desc" class="cal-detail-text cal-detail-desc"></span>
    </div>
  </div>
  <div class="ui-dialog__actions cal-dialog__actions cal-dialog__actions--spread">
    <button type="button" id="event-delete-btn" class="ui-btn cal-btn-delete">Elimina evento</button>
    <button type="button" id="event-detail-close-btn" class="ui-btn ui-btn--secondary">Chiudi</button>
  </div>
</dialog>
```

- `--event-color` va impostato sull'elemento dialog (il pallino lo eredita);
  il renderer non deve toccare `#event-detail-dot` direttamente.
- Righe nascoste con attributo `hidden` (`event-detail-time-row`,
  `event-detail-desc-row`): il CSS forzato `[hidden]` le mantiene nascoste
  nonostante `display:flex` di riga.
- Icone di riga = SVG 16px in `.cal-detail-icon` (calendario, orologio,
  calendario, righe di testo): sostituiscono le emoji attuali 📅🕐📆📝.
- Descrizione `.cal-detail-desc`: `pre-wrap`, `overflow-wrap: anywhere`,
  scroll interno max 160px. Titolo con `overflow-wrap: anywhere`.
- Elimina: `.cal-btn-delete` soft (`--color-danger-soft` /
  `--color-danger-text`, bordo color-mix danger) e pieno solo in hover
  (`--color-danger` + `--on-today`). Ordine DOM: Elimina prima, Chiudi dopo
  (a dialog stretto le azioni si impilano in colonna inversa, Chiudi sopra:
  Invio distratto non conferma mai la distruttiva).
- Focus iniziale sul titolo del dettaglio (non sui bottoni), come da brief.

## 8. Breakpoint (container query, non viewport)

| Larghezza contenitore `.calendar-app` | Header | Settimana/Giorno | Mese |
| --- | --- | --- | --- |
| ≥640px | 1 riga: nav · titolo centrale · switch · + | gutter 48px, colonne `minmax(0,1fr)` | pillole con titolo |
| 320–639px | 2 righe: frecce+Oggi+titolo; Calendari · switch · + (controlli compatti: padding ridotti, segmented 12px e 11px sotto 480px) | come sopra (colonne compresse, titoli troncati, dettaglio in tooltip/focus) | pillole con titolo |
| 200–319px | 3 righe: frecce+Oggi++; titolo piena larghezza; menu-icona + switch compatto (11px) | settimana: colonne min 56px, scroll orizzontale con gutter+header sticky, snap per giorno (min-width interna = gutter stretto 32px + 392px) | pillole → pallini 6px, contatore "+N" |

Il dialog ha un secondo contenitore (`cal-dialog`, sua larghezza): coppie
data+ora impilate e azioni a piena larghezza sotto 320px di dialog.

**Fallback documentato:** i motori senza container query (target reale:
Chrome MV3 corrente, che le supporta) restano alla layout largo a una riga;
la settimana è comunque scorrevole in `.cal-scroll` e le modali restano
leggibili per via di `width: min(380px, calc(100% - 24px))` più il fallback
viewport per l'impilamento campi. Nessuna media query replica i layout
stretti: la precisione in stretto è esattamente ciò che degrada.

## 9. Stati del contenitore viste

| Stato | Markup atteso | Note |
| --- | --- | --- |
| Vuoto (giorno) | `.ui-empty-state` (icona calendario, titolo, testo, azione `.ui-btn--primary.ui-empty-state__action`) dentro `.calendar-view` | header reale sopra; mockup sez. 6 |
| Vuoto inline | `.cal-empty-hint` centrato muted | solo se la griglia giorno resta renderizzata |
| Caricamento | `.cal-skeleton` con `.sr-only` "Caricamento…" + `.ui-skeleton-line`/`.cal-skeleton-grid` di `ui-skeleton-block` | header reale fermo; stessi ingombri della griglia per evitare salti; mockup sez. 7 |
| Errore senza cache | `.ui-empty-state.ui-empty-state--error` + bottone Riprova `.ui-btn--secondary` | icona in `--color-danger-text` via states.css |
| Errore con cache | banner `ui-notice-warning` (§4) **sopra** la griglia in cache, invariata | mai sostituire la griglia con l'empty state; mockup sez. 8 |

## 10. Tooltip

```html
<div class="event-tooltip" role="tooltip" style="--event-color: …">
  <div class="event-tooltip-header">
    <span class="event-tooltip-dot" aria-hidden="true"></span>
    <span class="event-tooltip-title">…</span>
  </div>
  <div class="event-tooltip-row">
    <span class="event-tooltip-icon" aria-hidden="true"><svg …></span><span>…</span>
  </div>
  <p class="event-tooltip-desc">…</p>
</div>
```

- `position: fixed`, `pointer-events: none`, larghezza
  `min(264px, 100vw − 16px)` nel CSS; il renderer imposta `top`/`left`
  inline clampandoli al viewport (non solo al contenitore), aggiunge
  `visible`/`is-visible` per mostrare. `--event-color` sul tooltip colora
  il pallino.
- Con tastiera il contenuto del tooltip è già nell'`aria-label` della pill:
  nessun testo esistente solo nel tooltip.
- `.event-tooltip--static` è solo per anteprime/mockup (mockup sez. 11).

## 11. Accessibilità e interazione attese dal JS

- Focus: anello unico `--focus-ring` su tutti i controlli calendario
  (`:focus-visible`; variante su superficie solida dentro i dialog).
  Mai `outline: none` senza ring. La classe `.is-focus-visible` esiste solo
  per screenshot/anteprime.
- Segmented come radiogroup (§3): ←/→ cambiano vista, `aria-checked`
  aggiornato, slider segue `data-active-view`.
- Pill evento: `<button>` nativa (Invio/Space aprono il dettaglio),
  `aria-label` completo (§6). Nessun `tabindex` artificiale necessario
  se si usano bottoni veri.
- Dropdown: `Esc` chiude e riporta il focus sul toggle; chiusura al click
  fuori (comportamento JS, invariato).
- Dialog: `showModal()` (trap nativo), focus iniziale e ritorno al trigger
  a carico del JS (§7).
- Target minimi: 32px header/dialog, 28px bottoni segmented; azioni distruttive
  mai solo-hover.
- `prefers-reduced-motion`: token durate azzerate in tokens.css; il foglio
  calendario annulla anche animazioni proprie e trasformazioni residue.
  Lo stato "in caricamento/sincronizzazione" resta nel testo.

## 12. Glossario classi del foglio v2

Radice/header: `calendar-app`, `calendar-header` (alias legacy
`calendar-main-header`), `cal-nav`, `cal-icon-btn`, `cal-icon-btn--prev`,
`cal-icon-btn--next`, `cal-today-btn` (alias `today-btn`), `cal-title`
(alias `calendar-period-title`), `cal-add-btn` (alias `add-event-btn`),
`view-switch` (alias `calendar-view-selector`), `view-switch__slider`
(alias `view-slider-bg`), `view-btn`, `cal-dropdown` (alias
`calendar-dropdown-container`), `cal-dropdown__btn` (alias
`calendars-dropdown-btn`), `cal-dropdown__label`, `cal-dropdown__chevron`,
`cal-dropdown-menu` (alias `calendar-dropdown-content`),
`cal-dropdown-item`, `cal-dropdown-item__text`, `cal-dropdown-divider`
(alias `calendar-dropdown-divider`), `cal-dropdown-action` (alias
`calendar-dropdown-action-btn`), `cal-dropdown-action--disconnect`
(alias `disconnect`), `calendar-list-item`, `custom-checkbox`,
`calendar-sync-banner`.

Viste: `calendar-view` (alias `calendar-view-container`), `cal-week`,
`cal-day`, `cal-month`, `cal-scroll`, `cal-scroll-inner`, `cal-day-header`,
`cal-head-gutter`, `cal-day-head`, `cal-day-name`, `cal-day-num`,
`cal-allday-row`, `cal-allday-label`, `cal-allday-cell`, `cal-allday-more`,
`cal-time-grid`, `cal-time-gutter`, `cal-hour-row`, `cal-day-col`,
`cal-now-line`, `cal-month-head`, `cal-weekday`, `cal-month-grid`,
`cal-month-cell`, `cal-month-num`, `cal-month-events`, `cal-more-btn`,
`cal-more__full`, `cal-more__short`.

Eventi: `cal-event`, `cal-event__title`, `cal-event__time`,
`cal-event--all-day`, `cal-event--month`, `cal-event--short`,
`cal-event--tiny`, `cal-event--multi`, `cal-event--multi-start`,
`cal-event--multi-middle`, `cal-event--multi-end`.

Tooltip/dialog/stati: `event-tooltip`, `event-tooltip--static`,
`event-tooltip-header`, `event-tooltip-dot`, `event-tooltip-title`,
`event-tooltip-row`, `event-tooltip-icon`, `event-tooltip-desc`,
`calendar-dialog`, `cal-dialog--preview` (solo anteprima),
`cal-dialog-close`, `cal-event-form`, `cal-form-row`, `cal-field`,
`cal-dialog__actions`, `cal-dialog__actions--spread`, `cal-btn-delete`,
`cal-detail-header`, `cal-detail-title`, `cal-detail-dot`,
`cal-detail-body`, `cal-detail-row`, `cal-detail-icon`, `cal-detail-text`,
`cal-detail-desc`, `cal-empty-hint`, `cal-skeleton`, `cal-skeleton-grid`.

Stati utility riutilizzati: `is-today`, `is-outside`, `is-expanded`,
`is-focus-visible`, `visible`/`is-visible` (tooltip),
`active` + `aria-checked` (segmented).

## 13. Verifica visiva di accettazione (brief §7)

Catturare da `calendar-v2-mockup.html` (Carica i quattro fogli; nessuna JS):
sez. 1 header 480/320/200 (menu aperto a 480 in layout a due righe; riga
singola dai 640px, vedi deviazione in §3 — scena 14), sez. 2 settimana
densa con sovrapposti/all-day/multi-giorno/ora (scene 2, 4, 15–16 focus),
sez. 3 giorno (scena 2), sez. 4 mese denso "+N altri" (scena 5),
sez. 5 banner (scena 12), sez. 6 vuoto (scena 3), sez. 7 scheletro
(scene 16), sez. 8 errore+cache e pannello errore (scena 17),
sez. 9–10 dialog aperti (scena 13; a 200px di contenitore i campi si
impilano e le azioni dettaglio si impilano), sez. 11 tooltip (scena 15),
sez. 12 settimana 320 e mese 200 a pallini (scene 2, 5). Contrasto e motion
si verificano come da checklist §7.2 (calcoli token e OS reduced-motion),
non dagli screenshot.
