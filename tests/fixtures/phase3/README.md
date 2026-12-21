# Fixture fase 3 — eventi calendario

Eventi calendario locali deterministici per la settimana **lunedì 9 – domenica 15 marzo 2026**,
fuso orario `Europe/Rome` (offset `+01:00`), con orologio di fixture fissato a
`2026-03-15T10:00:00Z` = **domenica 15 marzo 2026, 11:00 locali**. Stesso periodo degli screenshot
baseline, nessuna dipendenza dall'orologio di sistema.

| File | Formato | Eventi | Casi coperti |
| --- | --- | --- | --- |
| `events-dense.json` | JSON array di eventi locali (`id`, `summary`, `description?`, `location?`, `start`/`end` con `dateTime` ISO o `date`) | 22 | Settimana piena: 2 eventi sovrapposti lun 9, 3 sovrapposti mar 10, evento da 15 min e da 10 min mer 11, all-day singolo gio 12, all-day multi-giorno ven 13 → lun 16, 7 eventi ven 13, evento con titolo lungo (128 caratteri), descrizione lunga con URL e location, evento che attraversa la mezzanotte (sab 14 23:00 → dom 15 01:00), eventi su oggi dom 15 e uno corrente alle 11:00 (10:30–12:00), trasferta multi-giorno a cavallo del confine settimana (dom 15 → mar 17). |
| `events-overlap-edge.json` | come sopra | 10 | Casi limite del layout sovrapposizioni: adiacenti senza sovrapposizione (09:00–10:00 / 10:00–11:00), evento contenuto in un altro (14:00–15:00 dentro 13:00–17:00), 4 eventi sovrapposti (turno panificio 04:45–08:00 / 05:00–06:30 / 05:30–07:00 / 05:45–06:15, di cui uno inizia prima delle 06:00), evento serale che finisce dopo le 23:00 (22:30–23:45), all-day con `start.date === end.date` (2026-03-11). |
| `events-empty.json` | come sopra | 0 (`[]`) | Stato "nessun evento": rendering vista vuota, nessuna pill, nessun errore. |
| `README.md` | Markdown | — | Questa documentazione. |

## Formato degli eventi

Rispecchia gli eventi **locali** letti da `src/components/calendar/calendario.js` (`loadLocalEvents`,
`isEventOnDay`, `solveEventOverlaps`):

```json
{
  "id": "evt-...",              // stringa, univoca
  "summary": "Titolo",
  "description": "Testo opzionale",
  "location": "Luogo opzionale",
  "start": { "dateTime": "2026-03-10T09:30:00+01:00" },
  "end":   { "dateTime": "2026-03-10T10:30:00+01:00" }
}
```

- Eventi a orario: `start.dateTime` / `end.dateTime` in ISO 8601 con offset `+01:00`.
- Eventi all-day: `start.date` / `end.date` in formato `YYYY-MM-DD`; come nell'API Google
  Calendar, `end.date` è **esclusivo** (un evento del 12 ha `end.date` = 13).
  Il caso `start.date === end.date` è supportato da `isEventOnDay` e mostrato come singolo giorno.
- Niente commenti e niente virgole finali: ogni file deve restare valido per `JSON.parse`.

## Come seedarli in `baseline-storage.json`

`AppStorage` legge le chiavi come stringhe, quindi l'array va serializzato in
`calendar_local_events`. Esempio di seed con Node:

```js
import fs from 'node:fs';

const baselinePath = 'tests/fixtures/baseline-storage.json';
const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const events = JSON.parse(fs.readFileSync('tests/fixtures/phase3/events-dense.json', 'utf8'));

baseline.calendar_local_events = JSON.stringify(events);
baseline.calendar_active_ids = JSON.stringify(['local']); // il calendario locale deve essere attivo
baseline.calendar_current_view = 'week';
fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
```

Per gli altri file sostituire `events-dense.json` con `events-overlap-edge.json` o
`events-empty.json`: la chiave è sempre `calendar_local_events = JSON.stringify(array)`.
Con l'orologio fissato a `2026-03-15T10:00:00Z` e `calendar_current_view: "week"` la vista mostra
la settimana 9–15 marzo 2026.

## Verifica rapida

```bash
node -e "for (const f of ['events-dense','events-empty','events-overlap-edge']) JSON.parse(require('fs').readFileSync('tests/fixtures/phase3/'+f+'.json','utf8'))"
```

Tutti i valori sono fittizi: nessun dato reale, token o credenziale.
