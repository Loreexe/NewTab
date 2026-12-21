# Fixture fase 4 — todo

Todo deterministici nel formato **reale** usato dal widget
`src/components/todo/todo.js` e serializzati in `AppStorage` sotto la chiave `todos`:

```json
{ "id": 1, "text": "Comprare il pane", "completed": false }
```

- `id`: numero (nel runtime reale è `Date.now()`; nelle fixture sono valori fissi e univoci)
- `text`: stringa già trimmata nel flusso normale dell'app (`todoInput.value.trim()`)
- `completed`: booleano

| File | Formato | Todo | Completed | Casi coperti |
| --- | --- | --- | --- | --- |
| `todos-dense.json` | JSON array di `{id, text, completed}` | 30 | 15 | Lista piena con id crescenti 1–30 e metà completed: alcuni completed già in alto (indice 1) per esercitare il sort che sposta i completati in fondo. 3 testi lunghi (>100 caratteri): id 11 (174, con URL `https://developer.chrome.com/docs/extensions/`), 18 (136), 24 (146). 2 testi con caratteri speciali per i test di escaping: id 9 (`<`, `&`, `>`, virgolette doppie) e 13 (`<`, `&`, `>`, `°C`, accento in "però"). |
| `todos-edge.json` | come sopra | 8 | 1 | Casi limite: id non contigui (5, 100, 42, 7, 3, 999, 1, 8), testo con spazi iniziali/finali da normalizzare (id 5), testo solo spazi (id 1), emoji (id 100), testo molto lungo di 315 caratteri (id 42), un solo completed in mezzo alla lista (id 7), caratteri speciali `<div> & "virgolette" 'apostrofi' >` (id 3), newline e tab interni (id 999), accenti e simboli unicode (id 8). |
| `todos-empty.json` | come sopra | 0 (`[]`) | 0 | Stato "nessun todo": messaggio vuoto visibile, nessun errore. |
| `README.md` | Markdown | — | — | Questa documentazione. |

## Come seedarli in `baseline-storage.json`

`AppStorage` legge le chiavi come stringhe: l'array va serializzato con `JSON.stringify`
nella chiave `todos`. Esempio di seed con Node:

```js
import fs from 'node:fs';

const baselinePath = 'tests/fixtures/baseline-storage.json';
const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const todos = JSON.parse(fs.readFileSync('tests/fixtures/phase4/todos-dense.json', 'utf8'));

baseline.todos = JSON.stringify(todos);
fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
```

Per gli altri file sostituire `todos-dense.json` con `todos-edge.json` o `todos-empty.json`:
la chiave è sempre `todos = JSON.stringify(array)`.

## Verifica rapida

```bash
node -e "for (const f of ['todos-dense','todos-empty','todos-edge']) JSON.parse(require('fs').readFileSync('tests/fixtures/phase4/'+f+'.json','utf8'))"
```

Tutti i testi sono fittizi: nessun dato reale, token o credenziale.
