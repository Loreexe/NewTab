# Contratto DOM — Agente chat v2 (Fasi 5/6)

> Per l'implementatore DS. Oggetto: markup e hook attesi dal nuovo
> `src/ui/agent.css`, dimostrati in `docs/rewrite/agent-v2-mockup.html`
> (statico, senza JS). Specifica visiva: `docs/rewrite/design-brief.md`
> §3 (token), §6 (Chat agente), §7 (checklist screenshot). Token:
> `src/ui/tokens.css`; primitivi: `src/ui/components.css` (`.ui-btn`,
> `.ui-toast`, `.sr-only`); stati: `src/ui/states.css` (`.ui-notice`,
> `.ui-spinner`). Lo strato agente **non sostituisce**
> `src/components/chat/stilechat.css`: le bolle uomo/assistente, l'header
> e l'input pill esistenti restano di quel foglio; `agent.css` aggiunge
> solo gli elementi `.agent-*` che rendono le azioni come card operative
> (brief §6: l'utente deve distinguere "mi ha detto" da "ha fatto").

## 1. Caricamento e punti di inserimento nel markup esistente

Ordine di caricamento: dopo `tokens.css`, `components.css`, `states.css`
e `stilechat.css`, aggiungere per ultimo:

```html
<link rel="stylesheet" href="ui/agent.css">
```

Nel markup attuale (`src/index.html`, sezione chat) gli inserimenti sono:

```html
<div class="sezioni_laterali" id="chat-section">
  <div class="ai-chat-container agent-chat">   <!-- + classe agent-chat -->
    <div class="ai-chat-header">…</div>          <!-- esistente -->

    <div id="ai-chat-agent-toggle" class="agent-mode-switch" …>
      <!-- NUOVO: toggle modalita', §2.1 -->
    </div>

    <div id="agent-permission-notice"
         class="ui-notice ui-notice-warning agent-permission-notice" hidden>
      <!-- NUOVO: solo permessi mancanti, §2.4 -->
    </div>

    <div id="ai-chat-messages" class="ai-chat-messages">  <!-- esistente -->
      <!-- bolle esistenti + righe .agent-tool-card / .agent-status -->
      <div id="agent-confirm-host" class="agent-confirm-host"></div>
      <!-- NUOVO host conferma, §2.5: figlio dei messaggi, sempre ultimo -->
    </div>

    <ul id="agent-chips" class="agent-chips" hidden>
      <!-- NUOVO: sopra l'input, §2.2 -->
    </ul>

    <div class="ai-chat-input-area">…</div>      <!-- esistente -->
    <!-- .agent-toast viene appeso qui dal JS, §2.7 -->
  </div>
</div>
```

- La classe `agent-chat` su `.ai-chat-container` rende il contenitore
  chat una container-query (`container-name: agent`, soglie 320/240px
  sulla larghezza reale della sezione) e l'ancora di posizionamento del
  toast. Senza, i breakpoint stretti non scattano.
- L'host conferma sta **dentro** `#ai-chat-messages`, ultimo figlio:
  la card appare nel punto cronologico della conversazione e scorre con
  essa. Il JS lo crea/mantiene vuoto (`:empty` lo nasconde).
- Action log (§2.8) è opzionale e fuori dal flusso obbligatorio: se il
  runtime lo monta, va come fratello tra `#ai-chat-messages` e
  `#agent-chips`; se non è implementato, non si simula nulla.

## 2. Markup canonico

Icone: SVG inline a tratto `currentColor`, `aria-hidden="true"
focusable="false"`, 14px (stati tool) / 16px (card conferma, notice).
Testi dinamici sempre via `textContent` (mai `innerHTML` da argomenti
tool, titoli scheda o messaggi): il CSS non protegge dall'HTML iniettato.

### 2.1 Toggle modalità

```html
<div id="ai-chat-agent-toggle" class="agent-mode-switch"
     role="radiogroup" aria-label="Modalità della chat">
  <button type="button" id="ai-chat-mode-chat"
          class="agent-mode-switch__option" role="radio"
          aria-checked="false" tabindex="-1" data-mode="chat">Chat</button>
  <button type="button" id="ai-chat-mode-agent"
          class="agent-mode-switch__option is-active" role="radio"
          aria-checked="true" tabindex="0" data-mode="agent">
    <svg class="agent-mode-switch__icon" …>sparkle 14px</svg>Agente
  </button>
</div>
```

- Bottoni `role="radio"` come il view-switch del Calendario: un solo
  `tabindex="0"` (roving), frecce `←/→` (e `Home`/`End`) su tutto il
  gruppo. Il JS sincronizza **insieme** `aria-checked`, `tabindex` e la
  classe `is-active`; il CSS colora già con uno solo dei due segnali.
- Stato attivo mai verde pieno con testo bianco: fondo
  `--color-accent-soft`, testo `--color-accent-text` (hover:
  `--color-accent-hover`).
- Variante supportata dal CSS ma **non canonica**: veri
  `<input type="radio" class="agent-mode-switch__input">` dentro
  `<label class="agent-mode-switch__option">` (attivo via `:has(:checked)`,
  focus via `:has(:focus-visible)`). Non mescolare le due varianti.
- Attivando Agente: compaiono chip (§2.2) e cambia il placeholder
  dell'input in `Chiedi all'agente di agire su Calendario o To-Do…`;
  disattivando, le chip si nascondono ma **una bozza già scritta non si
  cancella** e la cronologia resta intatta. Il passaggio Chat→Agente non
  reinvia nulla da solo.

### 2.2 Chip schede-contesto

```html
<ul id="agent-chips" class="agent-chips"
    aria-label="Schede nel contesto dell'agente" hidden>
  <li class="agent-chip" data-tab-id="tab-1">
    <span class="agent-chip__dot" aria-hidden="true"></span>
    <svg class="agent-chip__favicon" …>favicon 14px (opzionale)</svg>
    <span class="agent-chip__title" title="Titolo completo">Titolo…</span>
    <button type="button" class="agent-chip__remove"
            aria-label="Rimuovi contesto: Titolo completo">
      <svg …>× 12px</svg>
    </button>
  </li>
  <!-- … -->
</ul>
```

- `data-tab-id` è un hook proposto: lo fornisce il runtime che allega la
  scheda. Le chip rappresentano schede **scelte esplicitamente**: nessuna
  scheda nel contesto deve essere invisibile — il contenuto che l'agente
  userà è sempre ciò che le chip dichiarano (brief §6.2).
- La `×` rimuove **solo il contesto**, non chiude la scheda: click in
  delega su `#agent-chips`, rimozione della `li` dal modello runtime e
  re-render. Target effettivo 24px. Dopo la rimozione il focus va al
  bottone di rimozione della chip successiva/precedente, o
  all'input se non resta nessuna chip.
- Riga [hidden] quando la modalità è Chat **o** quando non c'è nessuna
  scheda allegata: mai riga vuota. Titolo 12px con ellissi a
  `max-width: 160px` (`--chat-chip-max-w`); sotto 240px di contenitore
  solo prime ~8 lettere (`8ch`) e niente favicon. La riga scorre in
  orizzontale con scrollbar sottile; non va mai a capo su più righe.

### 2.3 Riga di stato "sto pensando / sto agendo"

```html
<div class="agent-status" role="status">
  <span class="ui-spinner" aria-hidden="true"></span>
  <span class="agent-status__text">Sto agendo sul Calendario…</span>
</div>
```

In modalità agente sostituisce il typing indicator a tre punti
(`chat.js:330-335`): i pallini da soli non distinguono il *pensare*
dall'*agire*. In modalità Chat il typing indicator attuale resta.
Lo spinner è decorativo (`aria-hidden`): lo stato è nel testo.

### 2.4 Notice permessi mancanti

```html
<div id="agent-permission-notice"
     class="ui-notice ui-notice-warning agent-permission-notice"
     role="status" hidden>
  <svg class="ui-notice__icon" …>triangolo</svg>
  <span class="agent-permission-notice__body">
    <span class="agent-permission-notice__title">Accesso alle schede non disponibile</span>
    <span class="agent-permission-notice__text">L'agente può rispondere, ma non può
      leggere le schede nel contesto finché non abiliti l'accesso.</span>
  </span>
  <button type="button"
          class="ui-notice-action agent-permission-notice__action">Abilita accesso schede</button>
</div>
```

Si mostra solo quando mancano i permessi tabs/scripting/host necessari
a leggere le schede allegabili: l'agente resta utilizzabile per
rispondere, ma non dichiara contesto che non può leggere. Il bottone
chiede i permessi al runtime; a concessione avvenuta la notice si
nasconde (`hidden`) e le chip si ricaricano; a diniego resta visibile
con testo aggiornato. `role="status"` di default; se compare come
conseguenza diretta di un'azione dell'utente, il runtime può alzarla a
`role="alert"`.

### 2.5 Riga tool-call

```html
<article class="agent-tool-card is-running" data-tool="calendar.move_event">
  <div class="agent-tool-card__header">
    <span class="agent-tool-card__icon" aria-hidden="true">
      <span class="ui-spinner"></span>          <!-- is-running -->
      <!-- oppure svg spunta (is-done) / × (is-error) / orologio (is-cancelled) -->
    </span>
    <div class="agent-tool-card__text">
      <span class="agent-tool-card__name">calendar.move_event</span>
      <p class="agent-tool-card__summary">Sposta evento «Dentista» a domani 09:00</p>
    </div>
    <span class="agent-tool-card__status">In esecuzione…</span>
  </div>
  <details class="agent-tool-card__details">
    <summary>Dettagli</summary>
    <div class="agent-tool-card__details-body">…argomenti/esito formattati…</div>
  </details>
  <!-- solo in errore, e solo se l'azione è sicura: -->
  <div class="agent-tool-card__actions">
    <button type="button" class="ui-btn ui-btn--ghost agent-tool-card__action"
            data-action="edit-request">Modifica richiesta</button>
    <button type="button" class="ui-btn ui-btn--secondary agent-tool-card__action"
            data-action="retry">Riprova</button>
  </div>
</article>
```

- Appesa a `#ai-chat-messages` (mai dentro una bolla/avatar), aggiornata
  **sullo stesso nodo** a ogni transizione. Argomenti nel corpo dettagli
  via `textContent`, collassati di default (il mockup mostra un
  `open` solo per far vedere il corpo). `<details>/<summary>` nativi:
  tastiera e SR gratuiti, nessun JS di apertura.
- Il nome tecnico mono non basta mai: accanto c'è sempre il sommario in
  linguaggio umano. Il testo di stato è sempre presente nel markup.
- Bottone "Interrompi" (ghost, `data-action="interrupt"`) **solo se**
  il motore supporta la cancellazione dell'esecuzione; altrimenti la
  riga non lo mostra mai.
- Stati (classe sull'`article`, parola di stato, icona):

  | Classe | Bordo sinistro | Icona | Testo stato |
  | --- | --- | --- | --- |
  | `is-running` | `--color-info` | `.ui-spinner` | In esecuzione… |
  | `is-done` | `--color-success` | spunta | Fatto |
  | `is-error` | `--color-danger` su `--color-danger-soft` | × | Errore (+ `.agent-tool-card__error` in linguaggio umano) |
  | `is-cancelled` | `--text-muted` | orologio | Annullato (testi attenuati) |

### 2.6 Card di conferma azione

Forma piena (modificante, prima/dopo):

```html
<article class="agent-confirm-card" data-action-id="act-1001">
  <div class="agent-confirm-card__header">
    <svg class="agent-confirm-card__icon" …>scudo</svg>
    <div class="agent-confirm-card__titles">
      <h3 class="agent-confirm-card__title" tabindex="-1">Conferma azione</h3>
      <p class="agent-confirm-card__action-name">Sposta evento «Dentista» a domani 09:00</p>
      <p class="agent-confirm-card__target">Calendario Personale · Scheda: …</p>
    </div>
  </div>

  <div class="agent-confirm-card__diff">
    <div class="agent-confirm-card__diff-block agent-confirm-card__diff-block--before">
      <span class="agent-confirm-card__diff-label">Prima</span>
      <dl class="agent-confirm-card__fields">
        <div class="agent-confirm-card__field">
          <dt class="agent-confirm-card__field-name">Data e ora</dt>
          <dd class="agent-confirm-card__field-value is-removed">Oggi, 15:30 – 16:30</dd>
        </div>
      </dl>
    </div>
    <div class="agent-confirm-card__diff-block agent-confirm-card__diff-block--after">
      <span class="agent-confirm-card__diff-label">Dopo</span>
      <dl class="agent-confirm-card__fields">
        <div class="agent-confirm-card__field is-changed">
          <dt class="agent-confirm-card__field-name">Data e ora</dt>
          <dd class="agent-confirm-card__field-value">Domani, 09:00 – 10:00</dd>
        </div>
      </dl>
    </div>
  </div>
  <p class="agent-confirm-card__diff-note">Mostrati solo i campi cambiati: …</p>

  <!-- distruttiva, solo se vera per il prodotto: -->
  <div class="agent-confirm-card__risk" role="note">
    <svg class="agent-confirm-card__risk-icon" …>triangolo</svg>
    <span>L'evento verrà eliminato in modo permanente…</span>
  </div>

  <div class="agent-confirm-card__actions">
    <button type="button" class="ui-btn ui-btn--ghost agent-confirm-card__cancel"
            data-action="cancel">Annulla</button>
    <button type="button" class="ui-btn ui-btn--primary ui-btn--lg agent-confirm-card__primary"
            data-action="confirm">Sposta evento</button>
    <!-- distruttiva: ui-btn ui-btn--danger ui-btn--lg + classe
         agent-confirm-card--destructive sulla card -->
  </div>
</article>
```

- **Primari obbligatori da `components.css`**: affermativo
  `ui-btn--primary` (accento pieno, testo scuro `--on-accent`),
  distruttivo `ui-btn--danger` (pieno, bianco 4,57:1). `__cancel` e
  `__primary` di `agent.css` danno solo taglia (36px, min-width 96px) e
  posizione: Annulla ghost a sinistra, primario a destra. Verbo
  specifico sempre ("Elimina evento", mai "OK"). Ordine DOM/tab:
  Annulla **prima** del primario, così Invio distratto non conferma mai
  un'azione distruttiva.
- Forma dati proposta per il runtime:
  `fields: [{ name, before, after, changed, removedText }]`. Il JS
  rende un blocco per lato; `is-changed` si mette **solo sulla riga
  Dopo** cambiata (sfondo accent-soft; danger-soft nella variante
  distruttiva); `is-removed` sulla `dd` Prima per le modifiche
  testuali (barrata, mai rimossa). Campi invariati omessi +
  `.agent-confirm-card__diff-note` che lo dichiara. A ≥320px di
  contenitore prima/dopo affiancati, sotto in colonna singola.
- **Forma ridotta** (motore senza diff per campo): niente
  `.agent-confirm-card__diff`; al suo posto
  `<p class="agent-confirm-card__summary">…sommario + bersaglio…</p>`.
  La card non inventa un diff che non ha. Sezione 3/6 del mockup.
- `__risk` solo con `riskText` fornito dal runtime e vero per il
  prodotto (es. nessuna undo disponibile): non promette né nasconde
  annullabilità che il motore non conferma.
- Stati terminali: stessa card, classe mutata in `is-resolved` /
  `is-cancelled` / `is-superseded`, bottoni `disabled`, riga
  `.agent-confirm-card__status` aggiunta in fondo:
  "Confermata — azione applicata" / "Annullata — nessuna modifica
  applicata" / "Superato — sostituito da una richiesta più recente".
  La card **resta nel flusso** come prova storica, mai rimossa in
  silenzio e mai di nuovo interattiva.
- Focus: alla creazione il JS focalizza
  `.agent-confirm-card__title` (`tabindex="-1"`), mai un bottone
  distruttivo. `Esc` mentre la card è pendente = Annulla. A risoluzione
  il focus torna a `#ai-chat-input`. Nessuno scrim: la conferma è
  inline nella conversazione, non una modale.

### 2.7 Toast undo

```html
<div class="agent-toast" role="status" aria-live="polite">
  <svg class="agent-toast__icon" …>spunta</svg>
  <span class="agent-toast__message">Evento creato — domani 09:00</span>
  <button type="button" class="agent-toast__action">Annulla</button>
  <button type="button" class="agent-toast__close" aria-label="Chiudi notifica">
    <svg …>×</svg>
  </button>
</div>
```

- Canonico **ancorato a `.agent-chat`** (appeso dal JS a
  `.ai-chat-container.agent-chat`, in fondo alla sezione chat, non
  centrato sul viewport): una sola istanza — un nuovo toast sostituisce
  il precedente. Durata 6000ms, **pausa su hover/focus** (`mouseenter`/
  `focusin` fermano il timer, l'uscita lo riprende), click su Annulla =
  callback undo del runtime poi dismiss; `×` = dismiss secco.
- Compatibile in alternativa il toast globale `.ui-toast` +
  `showToast()` di `src/ui/toast.js` (stessa semantica, ancorato al
  viewport): scegliere **una** delle due, mai entrambe per la stessa
  azione. Il mockup mostra la forma ancorata (sezione 4, stage statico
  perché fuori dal flex della chat reale).
- Il toast undo esiste solo per azioni che il motore dichiara
  reversibili: su delete definitivi non si mostra (la card §2.6 è
  l'unica barriera). `.agent-toast--static` esiste solo per anteprime
  statiche fuori da `.agent-chat`.

### 2.8 Action log (opzionale)

```html
<div class="agent-log" id="agent-log" aria-label="Cronologia azioni dell'agente">
  <div class="agent-log__header">
    <span class="agent-log__title">Azioni dell'agente</span>
    <span class="agent-log__count">4 oggi</span>
  </div>
  <ul class="agent-log__list">
    <li class="agent-log__row">
      <span class="agent-log__time">09:41</span>
      <span class="agent-log__dot agent-log__dot--info" aria-hidden="true"></span>
      <span class="agent-log__text">calendar.move_event — sposta «Dentista»</span>
      <span class="agent-log__status agent-log__status--info">In esecuzione</span>
    </li>
  </ul>
  <!-- vuoto: <p class="agent-log__empty">Nessuna azione registrata.</p> -->
</div>
```

Una riga per transizione di stato (stessi eventi delle righe tool-call):
ora `HH:MM` mono tabular-nums, pallino (`--success`/`--danger`/`--info`/
`--warning`/neutro) **mai unico portatore di significato** — accanto c'è
sempre la parola di stato. Il montaggio del pannello (sempre visibile
o vista ripiegabile) è decisione runtime; il CSS copre entrambe.

## 3. Hook e classi di stato

| Hook / classe | Dove | Ruolo |
| --- | --- | --- |
| `.ai-chat-container.agent-chat` | contenitore chat | Container query `agent` (320/240px) + ancora toast; `position: relative` |
| `#ai-chat-agent-toggle.agent-mode-switch` | dopo `.ai-chat-header` | Radiogroup Chat/Agente; bottoni `data-mode="chat|agent"` |
| `.agent-mode-switch__option[aria-checked="true"]` / `.is-active` | voce toggle | Attivo in accent-soft (entrambi i segnali sincronizzati dal JS) |
| `#agent-chips.agent-chips` | sopra input | Lista chip; `[hidden]` in Chat o con 0 schede |
| `li.agent-chip[data-tab-id]` | voce | Pallino accent 8px, favicon opzionale, titolo ellissi ≤160px (≤8ch sotto 240px) |
| `.agent-chip__remove` | in chip | Rimuove il solo contesto; `aria-label="Rimuovi contesto: <titolo>"` obbligatoria |
| `#agent-permission-notice` | sotto il toggle | Notice warning permessi mancanti; `[hidden]` quando i permessi ci sono |
| `.agent-status` | flusso messaggi | "Sto pensando/agendo…" + spinner decorativo; sostituisce i 3 pallini in Agente |
| `article.agent-tool-card.is-running/.is-done/.is-error/.is-cancelled` | flusso messaggi | Riga azione; stato anche in `data-tool="<nome>_<azione>"` |
| `.agent-tool-card__status` | in header card | Parola di stato sempre presente (In esecuzione…/Fatto/Errore/Annullato) |
| `.agent-tool-card__details > summary` | in card | Dettagli nativi collassati; corpo mono max 120px scrollabile |
| `.agent-tool-card__actions` + `data-action` | in card errore | `retry` / `edit-request` / `interrupt` (solo se supportato) |
| `#agent-confirm-host.agent-confirm-host` | ultimo figlio di `#ai-chat-messages` | Slot card pendente; `:empty` = invisibile |
| `article.agent-confirm-card` | in host | Card conferma pendente (`data-action-id` runtime) |
| `.agent-confirm-card--destructive` | card | Bordo warning, icona warning, righe Dopo in danger-soft, primario `ui-btn--danger` |
| `.agent-confirm-card.is-resolved/.is-cancelled/.is-superseded` | card storica | Terminali: testi muted, bottoni disabilitati, riga `__status` |
| `.agent-confirm-card__field.is-changed` | riga Dopo | Sfondo `--color-accent-soft` (danger-soft se distruttiva) |
| `.agent-confirm-card__field-value.is-removed` | riga Prima | Testo rimosso barrato in modifica testuale |
| `.agent-toast` | appeso a `.agent-chat` | Toast undo ancorato chat; durata/pausa JS (§2.7) |
| `#agent-log.agent-log` (opzionale) | tra messaggi e chip | Cronologia azioni; righe con `__dot--*` / `__status--*` |
| `.is-focus-visible` | controlli | **Solo mockup/screenshot**: simula `:focus-visible`. Mai messo dal JS di produzione (come in components.css/states.css) |

Hook esistenti invariati: `#ai-chat-messages`, `#ai-chat-input`,
`#ai-chat-send-btn`, `.ai-chat-header-title` (l'indicatore di connessione
"Attivo" resta indicatore di connessione, non di modalità).

## 4. Comportamento atteso dal JS (integrazione in `chat.js`)

- **Modalità:** change/click sulle voci del radiogroup (+ frecce/Home/End
  con roving tabindex) → aggiorna `aria-checked`/`tabindex`/`is-active`,
  mostra/nasconde `#agent-chips` e `#agent-permission-notice` secondo
  contesto e permessi, aggiorna il placeholder di `#ai-chat-input`
  (Chat: esistente; Agente: §2.1) **senza toccare** `input.value` né la
  cronologia. Persistenza opzionale consigliata con chiave dedicata
  (es. `chat_agent_mode` via `AppStorage`), default Chat.
- **Invio:** in Chat il percorso attuale resta com'è (`isSending`,
  typing a tre punti, `addAiChatMessage`). In Agente il send passa al
  runtime agente: allega le sole schede presenti nelle chip, mostra
  `.agent-status` ("Sto pensando…"), poi righe tool-call via eventi.
  In esecuzione: `#ai-chat-input` e `#ai-chat-send-btn` disabilitati
  finché la riga non è terminale (o un interrupt riesce).
- **Tool-call:** appendere/mutare `#ai-chat-messages` in ordine
  cronologico; a ogni transizione aggiornare classe stato, icona
  (spinner ↔ svg), parola di stato e, in errore, `.agent-tool-card__error`.
  Azioni in delega su `data-action`: `retry` solo se il motore dichiara
  l'operazione sicura/ripetibile; `edit-request` rimette il testo
  dell'utente precedente in `#ai-chat-input` e lo focalizza;
  `interrupt` solo se il motore espone la cancellazione.
- **Conferma:** alla richiesta agente, sostituire eventuale card
  pendente con `is-superseded` (disabilitata, mai rimossa), creare la
  nuova card in `#agent-confirm-host` (variante `--destructive` se il
  flag runtime lo dice), focalizzare il titolo. Click primaria →
  esecuzione → la stessa card diventa `is-resolved` (+ status) e parte
  la riga tool-call; click Annulla o `Esc` → `is-cancelled` (+ status),
  nessuna esecuzione. Focus a risoluzione → `#ai-chat-input`.
- **Chip e permessi:** render da modello runtime delle schede allegate
  (fonte esplicita, mai "scheda attiva" implicita non dichiarata):
  ricreare le `li` a ogni cambio, aggiornare `#agent-chips.hidden`.
  Rimozione in delega (vedi §2.2 per il focus). Check permessi a
  init e dopo ogni richiesta: esito negativo → notice visibile,
  positivo → `hidden`. Il bottone notice chiama il flusso runtime di
  richiesta permessi (tabs/scripting/host secondo matrice permessi).
- **Toast undo:** solo a esito positivo di azioni reversibili, secondo
  §2.7 (sostituzione, 6s, pausa hover/focus, callback undo, dismiss).
- **Scroll:** oggi `chat.js` forza `scrollTop = scrollHeight` a ogni
  append (`addAiChatMessage`, typing, streaming). Per lo strato agente
  seguire il brief §6.6: la coda si segue solo se l'utente è già in
  fondo (soglia ~48px); altrimenti niente scroll forzato mentre
  tool-call e card si aggiornano. Da applicare anche alle mutazioni di
  stato, non solo agli append.
- **Testi:** tutti i valori runtime (titoli scheda, sommari, diff,
  errori, log) assegnati con `textContent`/`createElement`, come già
  fa `showToast` per i suoi testi.

## 5. Responsive, motion, focus (riepilogo vincolante)

- **Container, non viewport.** Soglie sulla larghezza di `.agent-chat`:
  ≤319px diff in colonna singola; ≤239px chip ridotte (8ch, niente
  favicon), toggle a piena larghezza, azioni conferma impilate
  (primario sopra visivamente, Annulla prima in tab), header tool-call
  a capo, toast a margini `space-2`. A 200px nessun overflow
  orizzontale fuori dalla riga chip scrollabile; target ≥28px ovunque
  tranne la × chip a 24px dichiarati dal brief.
- **Focus:** anello unico `--focus-ring` su `:focus-visible` per voci
  toggle (anche variante input via `:has`), × chip, `summary` dettagli,
  bottoni card e tool (via `.ui-btn`), azione/chiusura toast, azione
  notice. Mai `outline: none` senza sostituito; gli anelli non devono
  essere tagliati da `overflow: hidden/auto` (padding interno previsto
  su chip-row e dettagli). Focus iniziale card conferma sul titolo
  (`tabindex="-1"`), focus di ritorno all'input.
- **Motion:** entrate card/status/toast 200ms `--ease-enter` con
  `translateY` ≤6px; micro-stati 120ms. Con `prefers-reduced-motion`:
  `agent.css` azzera animazioni e transizioni, `states.css` ferma lo
  spinner — lo stato resta sempre nel testo. Niente scale sugli
  elementi agente (il tilt del bottone invio esistente resta fuori
  scope qui).
- **Contrasto:** attivo toggle in accent-soft + accent-text (mai bianco
  su accento pieno); primario affermativo con testo scuro `--on-accent`
  via `.ui-btn--primary`; pericolo solo su `.ui-btn--danger` pieno o
  testi `--color-danger-text` su `--color-danger-soft`; testi
  informativi mai sotto `--text-muted` su fondo scuro, anche negli
  stati annullato/superato (attenuati, non abbassati).

## 6. Mockup e verifica

`docs/rewrite/agent-v2-mockup.html` carica i cinque fogli in ordine
(`tokens` → `components` → `states` → `stilechat` → `agent`) ed è
fotografabile con Playwright senza script. Sezioni: 1 chat canonica
320px con id reali (toggle Agente, 3 chip, tool-call in esecuzione,
conferma prima/dopo affiancati); 2 toggle Chat + tool-call
completata/errore/annullata e status "Sto pensando…"; 3 conferma
distruttiva + card annullata e superata in forma ridotta; 4 notice
permessi + action log + toast undo ancorato; 5 chat stretta 200px
(diff in colonna, chip ridotte, azioni impilate); 6 focus simulato
(`is-focus-visible`) su toggle, chip, summary, bottoni conferma.
Gli id reali compaiono solo nella sezione 1 (canonica); le altre
istanze usano le sole classi, perché il CSS non seleziona mai per id.

Corrispondenza checklist brief §7: scena 8 (chat agente, 3 chip,
tool-call a 320/200px) → sezioni 1, 2, 5; scena 9 (conferma prima/dopo
affiancati e in colonna) → sezioni 1, 5; scena 10 (distruttiva) →
sezione 3; scena 11 (toast undo) → sezione 4; scena 12 (stati
annullato/errore) → sezioni 2, 3; criterio "Focus" (chip agente,
bottoni card) → sezione 6; criterio "Agente" §7.2 → sezioni 1–6.
