# Contratto DOM — To-Do v2 (Fase 4)

> Per l'implementatore DS. Oggetto: markup e hook attesi dal nuovo
> `src/components/todo/stiletodo-v2.css`, dimostrati in
> `docs/rewrite/todo-v2-mockup.html` (statico, senza JS).
> Specifica visiva: `docs/rewrite/design-brief.md` §3 (token), §5 (Todo),
> §7 (checklist screenshot). Token: `src/ui/tokens.css`; primitivi:
> `src/ui/components.css` (`.ui-btn`, `.ui-checkbox`, `.sr-only`); stati:
> `src/ui/states.css` (`.ui-notice`, `.ui-empty-state`).
> Modello dati di riferimento già presente in repo:
> `src/components/todo/todo-model.js` (`normalizeTodos`, `sortTodos`,
> `addTodo`, `toggleTodo`, `deleteTodo`, `editTodo`, `moveTodo`,
> `moveTodoById`, `moveTodoByOffset`, `getEmptyStateModel`).

## 1. Caricamento e sostituzione dei vecchi fogli

Ordine di caricamento (invariato): `tokens.css` → `components.css` →
`states.css` → `stiletodo-v2.css`, al posto di `stiletodo.css`.

**Questo foglio assorbe anche il layout della sidebar.** Oggi le regole di
`.sidebarcalendario`, `#resizer-todo` e `.toggle-btn` vivono in coda a
`stiletodo.css` (storicamente erano in testa a `stilecalendario.css`, che
in v2 non le contiene più). Sostituire `stiletodo.css` con
`stiletodo-v2.css` conserva quindi layout, resizer e collasso senza
toccare il calendario.

## 2. Markup atteso (canonico)

```html
<aside id="sidebar" class="sidebarcalendario">
  <div class="todo-container">
    <div class="todo-header">
      <h2 class="todo-title">To-Do</h2>
      <button type="button" id="toggleButton" class="toggle-btn"
              aria-expanded="true" aria-controls="sidebar" aria-label="Collassa To-Do">
        <svg …>chevron (ruota a 180° da collassata)</svg>
      </button>
    </div>

    <form id="todoForm" class="todo-form">
      <input type="text" id="todoInput" class="todo-input"
             placeholder="Aggiungi un nuovo to-do..." autocomplete="off" required>
      <button type="submit" class="add-button" aria-label="Aggiungi to-do">
        <svg …>+</svg>
      </button>
    </form>

    <!-- Opzionale: errore di persistenza. Presente ma hidden finché
         il salvataggio riesce; role="alert" quando appare. -->
    <div class="ui-notice ui-notice-danger todo-notice" role="alert" hidden>
      <svg class="ui-notice__icon" …>⚠</svg>
      <span class="ui-notice__text">Impossibile salvare i to-do…</span>
      <button type="button" class="ui-notice-action">Riprova</button>
    </div>

    <ul id="todoList" class="todo-list">
      <!-- li.todo-item generati da JS (sezione 3) -->
    </ul>

    <div id="emptyMessage" class="empty-message ui-empty-state" hidden>
      <svg class="ui-empty-state__icon" …>cerchio-spunta 28px</svg>
      <h3 class="ui-empty-state__title">Nessun to-do</h3>
      <p class="ui-empty-state__text">Aggiungi il primo to-do: comparirà qui in elenco.</p>
      <button type="button" class="ui-btn ui-btn--secondary ui-empty-state__action">
        Aggiungi il primo to-do
      </button>
    </div>
  </div>
</aside>
<div id="resizer-todo" class="resizer-todo" aria-hidden="true"></div>
```

Note strutturali:

- **Il toggle sta dentro `.todo-header` (scelta canonica v2).** Da
  collassata la sidebar è una rail da 36px: titolo/form/lista spariscono
  e il toggle resta centrato in alto (stesso elemento, icona ruotata).
  Il posizionamento attuale — toggle figlio diretto della sidebar,
  prima di `.todo-container` (`index.html:279`) — resta **supportato dal
  CSS** (`.sidebarcalendario > .toggle-btn`: in alto a destra da
  espansa, centrato da collassata), così il nuovo foglio non rompe la
  pagina prima di aggiornare il markup. Un solo `#toggleButton` nel DOM,
  mai entrambi.
- Il titolo passa da `h1` centrato 23px a `h2.todo-title` 16px/600
  allineato a sinistra. Il CSS copre anche il vecchio `h1` finché il
  markup non viene aggiornato.
- Il resizer resta **fratello adiacente successivo** della sidebar:
  da collassata il CSS lo nasconde con la regola sul fratello
  (`.is-collapsed + .resizer-todo`).

## 3. Voci della lista (generate da JS)

```html
<li class="todo-item" data-id="42">
  <span class="todo-drag-handle" aria-hidden="true">
    <svg …>grip 6 punti, 16px, currentColor</svg>
  </span>
  <label class="ui-checkbox">
    <input type="checkbox" class="ui-checkbox__input todo-checkbox"
           aria-label="Segna come completato: <testo>">
    <span class="ui-checkbox__box" aria-hidden="true"></span>
  </label>
  <span class="todo-text"><testo></span>
  <span class="todo-actions">
    <button type="button" class="todo-edit-btn" aria-label="Modifica: <testo>">✎ svg</button>
    <button type="button" class="todo-delete-btn" aria-label="Elimina: <testo>">🗑 svg</button>
  </span>
</li>
```

- `data-id` numerico come oggi (`todo.id`); il click handler risolve la
  voce con `closest('.todo-item')` e il suo `data-id`.
- Checkbox: **vero `<input type="checkbox">`** avvolto in `.ui-checkbox`
  di `components.css` (input con entrambe le classi
  `ui-checkbox__input todo-checkbox`). L'`aria-label` dipende dallo
  stato: "Segna come completato: …" / "Segna come da completare: …";
  va aggiornato a ogni toggle. Nessuna label testuale visibile.
- Grip: `span` non focalizzabile e `aria-hidden` (cursore grab). Lo
  spazio è sempre riservato (24px): visibile in hover/focus-within,
  sempre a mezz'attenuazione in stretto (<200px) e con `pointer: coarse`.
- Azioni: bottoni ghost icona 16px, target 28px (32px con touch).
  **Sempre visibili** anche a desktop (scelta: il brief impone la
  visibilità in stretto/touch; mostrarle sempre attenuate evita
  azioni scoperte solo in hover). L'eliminazione non ha mai sfondo
  rosso pieno da ferma: tinta danger solo in hover/focus.
- Completata: classe `completed` **sulla voce** (`li.todo-item.completed`,
  input `checked`): testo sbarrato in `--text-muted`, carta attenuata
  al 60%. Il CSS copre anche il markup attuale (`.completed` sullo span
  del testo) per la transizione.
- Icone: riusare `AppIcons.getSvg('plus' | 'editMode' | 'trash' | 'drag', { width: 16, height: 16 })`
  da `src/shared/icons.js`, tutte `aria-hidden="true" focusable="false"`
  nel markup generato. Niente più glifi `+` testuale, `☰`, `×`.

### Modifica inline

```html
<li class="todo-item is-editing" data-id="42">
  <span class="todo-drag-handle" aria-hidden="true">…</span>
  <label class="ui-checkbox">… (resta, indicatore di stato)</label>
  <input type="text" class="todo-edit-input" value="<testo>" aria-label="Modifica to-do">
  <span class="todo-actions">… (nascoste dal CSS in .is-editing)</span>
</li>
```

Il JS sostituisce `.todo-text` con `.todo-edit-input` (o lo crea
accanto e nasconde `.todo-text`): in `.is-editing` il CSS nasconde
grip, azioni ed eventuale testo residuo. Autofocus con testo
selezionato, **Invio/blur confermano, Esc annulla** ripristinando il
testo; testo vuoto dopo trim = annulla senza svuotare il to-do
(coerente con `editTodo` del modello). A conferma/annullo il focus
torna alla riga (bottone modifica o checkbox della voce).

## 4. Hook e classi di stato

| Hook / classe | Dove | Ruolo |
| --- | --- | --- |
| `#sidebar.sidebarcalendario` | aside | Radice e container (240px default, range 180–320; `container-type: inline-size`, nome `todo`) |
| `.is-collapsed` su `#sidebar` | aside | **Unico stato di collasso.** Rail 36px, resizer nascosto, solo toggle. Sostituisce `.open` (vecchio nome invertito: significava chiusa) |
| `#resizer-todo.resizer-todo` | div adiacente | Striscia 10px; linea accento in hover/`.active`/focus |
| `#toggleButton.toggle-btn` | dentro `.todo-header` | Collassa/espandi 32px; `aria-expanded` + `aria-label` sincronizzati dal JS; icona ruota 180° da collassata |
| `.todo-container` / `.todo-header` / `.todo-title` | — | Colonna flex a piena altezza; header titolo+toggle; titolo 16px/600 (14px sotto 200px di contenitore) |
| `#todoForm.todo-form`, `#todoInput.todo-input`, `.add-button` | form | Aggiunta 36px; bottone accento icona-only con `aria-label="Aggiungi to-do"` |
| `.todo-notice` (+ `.ui-notice.ui-notice-danger`) | sopra la lista | Errore persistenza con Riprova; `hidden` quando non serve |
| `#todoList.todo-list` | ul | Lista scrollabile, scrollbar 6px da token, gap 8px |
| `li.todo-item[data-id]` | voce | Carta 40px minimi; stati sotto |
| `.todo-item.completed` | voce | Completata (vedi §3) |
| `.todo-item.is-editing` + `.todo-edit-input` | voce | Modifica inline (vedi §3) |
| `.todo-item.is-dragging` | voce | Sollevata: `--shadow-lg`, opacità .9, **nessuna rotazione** |
| `.todo-item.is-drop-before` / `.is-drop-after` | voce destinazione | Linea accento 2px nel gap sopra/sotto (pseudo-elemento) |
| `.drop-indicator` | elemento autonomo tra le voci | Alternativa alla riga precedente per l'indicatore, stessa linea |
| `.todo-placeholder` | segnaposto drag | Bordo tratteggiato, stessa altezza della riga trascinata (niente salti) |
| `.todo-drag-handle`, `.todo-checkbox`, `.todo-text`, `.todo-actions`, `.todo-edit-btn`, `.todo-delete-btn` | dentro la voce | Parti della riga (§3) |
| `#emptyMessage.empty-message.ui-empty-state` | dopo la lista | Stato vuoto; `hidden` quando esistono to-do |
| `[hidden]` (guardia CSS) | notice, vuoto | `display:none` garantito dentro la sidebar |
| `.is-focus-visible` | controlli | **Solo mockup/screenshot**: simula `:focus-visible` (anello `--focus-ring`). Mai messo dal JS di produzione |

Classi rimosse rispetto alla v1: `.open` (collasso), `.delete-button`
(blocco rosso), il `completed` come unica sede sullo span resta
tollerato ma non è il markup nuovo.

## 5. Comportamento atteso dal JS

Funzioni del modello da riusare (`todo-model.js`), nessun calcolo
duplicato nella vista:

- **Aggiunta:** submit di `#todoForm` → `addTodo` (trim, testo vuoto
  ignorato) → salva → render; input ripulito, focus resta nell'input.
- **Completa/riapri:** change sulla checkbox → `toggleTodo` → salva →
  render/riordino: i completati vanno in fondo in modo stabile
  (`sortTodos`); aggiornare classe `completed`, `checked` e
  `aria-label` della checkbox.
- **Modifica:** click su `.todo-edit-btn` (e opzionalmente doppio
  click sul testo) → riga `.is-editing` con autofocus e selezione;
  Invio/blur → `editTodo` (vuoto = annulla) → salva → render con focus
  di ritorno sulla riga; Esc → annulla senza salvare.
- **Elimina:** click su `.todo-delete-btn` → `deleteTodo` immediato,
  **nessuna conferma modale** → salva → render; focus alla voce
  seguente/precedente o all'input se la lista si svuota.
- **Drag & drop:** inizio solo dalla maniglia (o dalla riga con
  `draggable` gestito dal JS): alla voce `.is-dragging`, alla
  destinazione `.is-drop-before`/`.is-drop-after` (o inserimento di
  `.drop-indicator`), segnaposto `.todo-placeholder` dell'altezza
  originale. Al rilascio: `moveTodo`/`moveTodoById` → salva → render.
  Nessuna rotazione in nessun momento; con
  `prefers-reduced-motion` il CSS toglie sollevamento e ombra.
- **Tastiera (alternativa obbligatoria al drag):** con focus dentro
  una voce (ordine tab naturale: checkbox, poi azioni), `Alt+↑` /
  `Alt+↓` sposta la voce di una posizione **dentro il proprio gruppo**
  di completamento (`moveTodoByOffset`, default
  `includeCompleted: false`), salva, mantiene il focus sulla voce
  spostata e annuncia la nuova posizione ("Posizione X di Y") tramite
  una live region `aria-live="polite"` a comparsa (`.sr-only`).
- **Empty state:** visibilità tramite attributo `hidden` su
  `#emptyMessage` (sostituisce `style.display` attuale). Il bottone
  "Aggiungi il primo to-do" (`getEmptyStateModel()`) focalizza
  `#todoInput`. Con to-do presenti il blocco è `hidden`.
- **Errore di persistenza:** se il salvataggio in `AppStorage`
  fallisce, mostrare `.todo-notice` (togliere `hidden`, `role="alert"`)
  **senza svuotare la lista**; "Riprova" ritenta il salvataggio dello
  stato corrente e nasconde la notice se riesce.
- **Ordinamento manuale vs completati:** `moveTodo*` riordina
  l'array; il render applica `sortTodos` (completati in fondo,
  stabile), quindi gli spostamenti drag/Alt restano dentro il gruppo.
  Il render non deve ricreare da zero il focus se l'utente sta
  modificando una riga.

Nessuno stato "loading" nel markup: se un domani il caricamento
diventa asincrono, usare skeleton `.ui-skeleton` (states.css);
altrimenti la voce non compare.

## 6. Integrazione in `src/shared/script.js` (resizer/toggle)

Interventi minimi sul blocco esistente (`script.js:370-407`):

1. **Rinominare lo stato:** sostituire ogni `classList.contains('open')`
   / `toggle('open')` con `'is-collapsed'`. `.open` è l'inverso
   intuitivo (significava "chiusa") ed è la causa storica del nome
   fuorviante già segnalata nel brief §1.3.
2. **Sincronizzare ARIA a ogni toggle:** `aria-expanded` = opposto
   dello stato collassato; `aria-label` "Collassa To-Do" da espansa,
   "Espandi To-Do" da collassata.
3. **Larghezze:** da collassata `sidebar.style.width = ''` (pulisce
   l'inline per la rail CSS da 36px — il CSS ha comunque
   `!important` sulla rail, ma la pulizia mantiene coerente il
   ripristino); da espansa ripristinare `todo-sidebar-width`
   salvata o il nuovo default **240px** (non più 220px).
4. **Clamp del resizer:** allineare il range di lavoro a **180–320px**
   (token `--todo-width-min/-max`); l'attuale clamp 150–450px con
   tetto `centroWidth - 200` va ricondotto a quelle soglie, tenendo
   conto che la colonna centrale non scende sotto 200px.
5. **`.active` sul resizer:** assicurarsi che il binder generico
   `bindHorizontalResizer` aggiunga/tolga `.active` a
   `#resizer-todo` durante il drag: la linea accento dipende da
   `:hover`/`.active`.
6. **Persistenza:** salvare `todo-sidebar-width` solo allo stop del
   drag e mai da collassata (comportamento attuale, invariato).
   Stato collassato iniziale: se ripristinato da storage, impostare
   `.is-collapsed` senza applicare la larghezza inline salvata.

Il binding già esistente su `#toggleButton` funziona invariato con
il toggle spostato dentro `.todo-header` (selettore per id).

## 7. Integrazione in `todo.js`

- `createTodoElement`produce il markup §3 (maniglia, label checkbox,
  azioni con `AppIcons`), non più checkbox nativa + bottone `×`.
- Delegare i click su `#todoList` per classe (`.todo-edit-btn`,
  `.todo-delete-btn`) e il `change` sulla checkbox; guardie su
  `data-id` non trovato come oggi (niente `splice(-1)`).
- `updateEmptyMessage` usa `emptyMessage.hidden = todos.length > 0`
  invece di `style.display`.
- L'animazione di riordino FLIP attuale resta possibile ma senza
  rotazioni; con `prefers-reduced-motion` va saltata (il CSS azzera
  comunque le transizioni).

## 8. Responsive, motion, focus (riepilogo vincolante)

- **Container, non viewport.** La sidebar è il container (`todo`):
  ≤219px padding laterali 12px; ≤199px titolo 14px ellissi, grip
  sempre visibile, azioni 28px sempre presenti; ≤179px form impilato
  con bottone a piena larghezza. Da espansa 180–200px valgono le
  regole strette; da collassata resta solo il toggle nella rail 36px.
- **Focus:** anello unico `--focus-ring` su `:focus-visible` per
  input, checkbox custom (sulla casella), bottoni icona e toggle;
  mai `outline: none` senza sostituito. Nel form, focus-within tinge
  il bordo dell'input (`--color-info`) come `.ui-input` di
  `components.css`.
- **Motion:** transizioni da token (≤320ms cambio larghezza,
  120ms micro-stati); drag senza rotazione né scale; con
  `prefers-reduced-motion` niente sollevamento/ombra/transizioni e
  stati comunicati da testo e ARIA.
- **Testo:** i to-do vanno a capo interi (`overflow-wrap: anywhere`),
  mai ellissi sul contenuto; ellissi solo sul titolo "To-Do" in
  stretto.

## 9. Mockup e checklist di verifica

`docs/rewrite/todo-v2-mockup.html` carica i quattro fogli in ordine
(`tokens` → `components` → `states` → `stiletodo-v2`) ed è fotografabile
con Playwright senza script. Sezioni: 1 densa 240px (30 voci, 8
completate, testo lungo, scrollbar, vuoto nascosto), 2 vuota,
3 modifica inline, 4 trascinamento+indicatore, 5 rail 36px,
6 stretta a 180px e a 170px (form impilato), 7 errore con notice,
8 focus simulato. Gli id reali compaiono solo nella sezione 1
(canonicale); le altre istanze usano le sole classi, perché il CSS
non seleziona mai per id.

Corrispondenza con la checklist del brief §7.2: scene 6 (vuoto/denso
a 240 e 180px) → sezioni 1, 2, 6; scena 7 (modifica + trascinamento
a 240px) → sezioni 3, 4; criterio "Focus" (input form, checkbox
custom) → sezione 8; criterio "Errore" (notice, dati intatti) →
sezione 7; criterio "Narrow" (target ≥28px) → sezione 6.
