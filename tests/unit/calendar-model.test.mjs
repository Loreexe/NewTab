import { describe, it, expect } from 'vitest';
import {
  LOCAL_CALENDAR_ID,
  DAYS_IN_WEEK,
  MONTH_GRID_DAYS,
  startOfDay,
  endOfDay,
  addDays,
  startOfWeek,
  getWeekDays,
  getMonthGrid,
  formatDateKey,
  isSameDay,
  parseEventDate,
  isAllDayEvent,
  getEventStart,
  getEventEnd,
  eventOccursOnDay,
  normalizeEvent,
  eventsForDay,
  layoutTimedEvents,
  layoutAllDaySegments,
  formatTime,
  formatEventTimeLabel,
  formatDayTitle,
  formatMonthTitle,
  formatAllDayRange,
  formatDateRangeLabel
} from '../../src/components/calendar/calendar-model.js';

// Helper: date locali (mese 1-based) per rendere i test indipendenti dal fuso.
const local = (y, m, day, h = 0, min = 0) => new Date(y, m - 1, day, h, min, 0, 0);
const MS_PER_HOUR = 60 * 60 * 1000;

function makeTimed(id, start, end, extra = {}, meta) {
  return normalizeEvent({
    id,
    summary: id,
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    ...extra
  }, meta);
}

function makeAllDay(id, startKey, endKey, extra = {}, meta) {
  const raw = {
    id,
    summary: id,
    start: { date: startKey },
    ...extra
  };
  if (endKey) raw.end = { date: endKey };
  return normalizeEvent(raw, meta);
}

describe('costanti e utility date', () => {
  it('espone le costanti attese', () => {
    expect(LOCAL_CALENDAR_ID).toBe('local');
    expect(DAYS_IN_WEEK).toBe(7);
    expect(MONTH_GRID_DAYS).toBe(42);
  });

  it('startOfDay ed endOfDay restituiscono copie locali senza mutare l’input', () => {
    const input = local(2026, 12, 21, 15, 42);
    const snapshot = input.getTime();
    const start = startOfDay(input);
    const end = endOfDay(input);

    expect(input.getTime()).toBe(snapshot);
    expect([start.getHours(), start.getMinutes(), start.getSeconds(), start.getMilliseconds()]).toEqual([0, 0, 0, 0]);
    expect([end.getHours(), end.getMinutes(), end.getSeconds(), end.getMilliseconds()]).toEqual([23, 59, 59, 999]);
    expect(startOfDay(input)).not.toBe(input);
    expect(endOfDay(input)).not.toBe(input);
  });

  it('addDays attraversa mesi e anni preservando l’ora locale', () => {
    const capodanno = addDays(local(2026, 12, 31, 15, 30), 1);
    expect([capodanno.getFullYear(), capodanno.getMonth(), capodanno.getDate()]).toEqual([2027, 0, 1]);
    expect([capodanno.getHours(), capodanno.getMinutes()]).toEqual([15, 30]);

    const indietro = addDays(local(2026, 3, 1, 8, 0), -1);
    expect([indietro.getFullYear(), indietro.getMonth(), indietro.getDate()]).toEqual([2026, 1, 28]);
    expect(indietro.getHours()).toBe(8);
  });

  it('startOfWeek usa la settimana lunedì-domenica (tabellare)', () => {
    const casi = [
      [local(2026, 12, 21, 14, 0), local(2026, 12, 21)],
      [local(2026, 12, 23, 9, 30), local(2026, 12, 21)],
      [local(2026, 12, 27, 23, 59), local(2026, 12, 21)],
      [local(2027, 1, 1, 0, 0), local(2026, 12, 28)],
      [local(2026, 11, 1, 10, 0), local(2026, 10, 26)]
    ];
    for (const [input, expected] of casi) {
      const result = startOfWeek(input);
      expect(result.getTime()).toBe(expected.getTime());
      expect(result.getHours()).toBe(0);
    }
  });

  it('getWeekDays restituisce 7 giorni consecutivi da lunedì a domenica', () => {
    const days = getWeekDays(local(2026, 12, 24, 18, 0));
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.getDate())).toEqual([21, 22, 23, 24, 25, 26, 27]);
    expect(days[0].getDay()).toBe(1);
    expect(days[6].getDay()).toBe(0);
    expect(days.every((d) => d.getHours() === 0 && d.getMinutes() === 0)).toBe(true);
  });

  it('getMonthGrid produce 42 celle allineate al lunedì con inMonth/isToday', () => {
    const grid = getMonthGrid(local(2026, 12, 15), local(2026, 12, 21, 10, 0));
    expect(grid).toHaveLength(42);
    expect(formatDateKey(grid[0].date)).toBe('2026-11-30');
    expect(grid[0].inMonth).toBe(false);
    expect(formatDateKey(grid[1].date)).toBe('2026-12-01');
    expect(grid[1].inMonth).toBe(true);
    expect(formatDateKey(grid[31].date)).toBe('2026-12-31');
    expect(grid[31].inMonth).toBe(true);
    expect(formatDateKey(grid[32].date)).toBe('2027-01-01');
    expect(grid[32].inMonth).toBe(false);
    expect(formatDateKey(grid[41].date)).toBe('2027-01-10');
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);

    expect(grid[21].isToday).toBe(true);
    expect(formatDateKey(grid[21].date)).toBe('2026-12-21');
    expect(grid.filter((c) => c.isToday)).toHaveLength(1);
    expect(grid.filter((c) => c.inMonth && c.isToday)).toHaveLength(1);
  });

  it('getMonthGrid gestisce un mese che inizia di domenica (Nov 2026)', () => {
    const grid = getMonthGrid(local(2026, 11, 10), local(2026, 11, 10));
    expect(grid).toHaveLength(42);
    expect(formatDateKey(grid[0].date)).toBe('2026-10-26');
    expect(formatDateKey(grid[6].date)).toBe('2026-11-01');
    expect(grid[6].inMonth).toBe(true);
    expect(formatDateKey(grid[15].date)).toBe('2026-11-10');
    expect(grid[15].isToday).toBe(true);
    expect(grid.filter((c) => c.isToday)).toHaveLength(1);
    expect(grid.filter((c) => c.inMonth)).toHaveLength(30);
  });

  it('formatDateKey usa la data locale (non UTC) e aggiunge lo zero iniziale', () => {
    expect(formatDateKey(local(2026, 1, 5, 0, 30))).toBe('2026-01-05');
    expect(formatDateKey(local(2026, 12, 31, 23, 59))).toBe('2026-12-31');
  });

  it('isSameDay confronta solo il giorno locale', () => {
    expect(isSameDay(local(2026, 12, 21, 0, 0), local(2026, 12, 21, 23, 59))).toBe(true);
    expect(isSameDay(local(2026, 12, 21, 12, 0), local(2026, 12, 22, 12, 0))).toBe(false);
    expect(isSameDay(null, local(2026, 12, 21))).toBe(false);
  });
});

describe('parsing e accesso eventi', () => {
  it('parseEventDate interpreta YYYY-MM-DD a mezzanotte locale', () => {
    const parsed = parseEventDate('2026-12-21');
    expect(parsed.getTime()).toBe(local(2026, 12, 21).getTime());
    expect([parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), parsed.getHours()]).toEqual([2026, 11, 21, 0]);
  });

  it('parseEventDate interpreta dateTime ISO e restituisce Date valide', () => {
    const instant = local(2026, 12, 21, 9, 30);
    const parsed = parseEventDate(instant.toISOString());
    expect(parsed.getTime()).toBe(instant.getTime());
  });

  it('isAllDayEvent riconosce eventi raw e normalizzati', () => {
    expect(isAllDayEvent({ start: { date: '2026-12-21' } })).toBe(true);
    expect(isAllDayEvent({ start: { dateTime: '2026-12-21T09:00:00Z' } })).toBe(false);
    expect(isAllDayEvent(makeAllDay('a', '2026-12-21', '2026-12-22'))).toBe(true);
    expect(isAllDayEvent(makeTimed('b', local(2026, 12, 21, 9), local(2026, 12, 21, 10)))).toBe(false);
    expect(isAllDayEvent(null)).toBe(false);
  });

  it('getEventStart/getEventEnd gestiscono eventi raw all-day e timed con fallback', () => {
    const allDay = { start: { date: '2026-12-12' }, end: { date: '2026-12-13' } };
    expect(getEventStart(allDay).getTime()).toBe(local(2026, 12, 12).getTime());
    expect(getEventEnd(allDay).getTime()).toBe(local(2026, 12, 13).getTime());

    const timed = {
      start: { dateTime: local(2026, 12, 21, 9).toISOString() },
      end: { dateTime: local(2026, 12, 21, 10).toISOString() }
    };
    expect(getEventStart(timed).getTime()).toBe(local(2026, 12, 21, 9).getTime());
    expect(getEventEnd(timed).getTime()).toBe(local(2026, 12, 21, 10).getTime());

    const senzaEnd = { start: { dateTime: local(2026, 12, 21, 9).toISOString() } };
    expect(getEventEnd(senzaEnd).getTime()).toBe(getEventStart(senzaEnd).getTime());
  });
});

describe('eventOccursOnDay', () => {
  it('all-day 12 -> 13 copre solo il 12 (fine esclusiva Google)', () => {
    const ev = { start: { date: '2026-12-12' }, end: { date: '2026-12-13' } };
    expect(eventOccursOnDay(ev, local(2026, 12, 12, 12))).toBe(true);
    expect(eventOccursOnDay(ev, local(2026, 12, 13))).toBe(false);
    expect(eventOccursOnDay(ev, local(2026, 12, 11))).toBe(false);
  });

  it('all-day multi-giorno 12 -> 15 copre 12, 13, 14 ma non 11 e 15', () => {
    const ev = { start: { date: '2026-12-12' }, end: { date: '2026-12-15' } };
    const giorni = [11, 12, 13, 14, 15].map((day) => eventOccursOnDay(ev, local(2026, 12, day)));
    expect(giorni).toEqual([false, true, true, true, false]);
  });

  it('all-day senza end (o con end uguale a start) copre solo il giorno di inizio', () => {
    const senzaEnd = { start: { date: '2026-12-12' } };
    expect(eventOccursOnDay(senzaEnd, local(2026, 12, 12))).toBe(true);
    expect(eventOccursOnDay(senzaEnd, local(2026, 12, 13))).toBe(false);

    const uguale = { start: { date: '2026-12-12' }, end: { date: '2026-12-12' } };
    expect(eventOccursOnDay(uguale, local(2026, 12, 12))).toBe(true);
    expect(eventOccursOnDay(uguale, local(2026, 12, 13))).toBe(false);
  });

  it('timed normale interessa solo il proprio giorno', () => {
    const ev = {
      start: { dateTime: local(2026, 12, 21, 9).toISOString() },
      end: { dateTime: local(2026, 12, 21, 10).toISOString() }
    };
    expect(eventOccursOnDay(ev, local(2026, 12, 21))).toBe(true);
    expect(eventOccursOnDay(ev, local(2026, 12, 20))).toBe(false);
    expect(eventOccursOnDay(ev, local(2026, 12, 22))).toBe(false);
  });

  it('timed a cavallo di mezzanotte interessa entrambi i giorni', () => {
    const ev = {
      start: { dateTime: local(2026, 12, 21, 23).toISOString() },
      end: { dateTime: local(2026, 12, 22, 1).toISOString() }
    };
    expect(eventOccursOnDay(ev, local(2026, 12, 21))).toBe(true);
    expect(eventOccursOnDay(ev, local(2026, 12, 22))).toBe(true);
    expect(eventOccursOnDay(ev, local(2026, 12, 23))).toBe(false);
  });

  it('timed che termina esattamente a mezzanotte appartiene solo al giorno precedente', () => {
    const ev = {
      start: { dateTime: local(2026, 12, 21, 20).toISOString() },
      end: { dateTime: local(2026, 12, 22, 0).toISOString() }
    };
    expect(eventOccursOnDay(ev, local(2026, 12, 21))).toBe(true);
    expect(eventOccursOnDay(ev, local(2026, 12, 22))).toBe(false);
  });

  it('funziona anche su eventi normalizzati (all-day e timed)', () => {
    const allDay = makeAllDay('ad', '2026-12-12', '2026-12-14');
    expect(eventOccursOnDay(allDay, local(2026, 12, 12))).toBe(true);
    expect(eventOccursOnDay(allDay, local(2026, 12, 13))).toBe(true);
    expect(eventOccursOnDay(allDay, local(2026, 12, 14))).toBe(false);

    const timed = makeTimed('t', local(2026, 12, 21, 23), local(2026, 12, 22, 1));
    expect(eventOccursOnDay(timed, local(2026, 12, 21))).toBe(true);
    expect(eventOccursOnDay(timed, local(2026, 12, 22))).toBe(true);
    expect(eventOccursOnDay(timed, local(2026, 12, 20))).toBe(false);
  });

  it('restituisce false per eventi o giorni mancanti', () => {
    expect(eventOccursOnDay(null, local(2026, 12, 21))).toBe(false);
    expect(eventOccursOnDay({ start: { date: '2026-12-21' } }, null)).toBe(false);
    expect(eventOccursOnDay({}, local(2026, 12, 21))).toBe(false);
  });
});

describe('normalizeEvent', () => {
  it('normalizza un evento timed locale con tutti i campi', () => {
    const start = local(2026, 12, 21, 9, 0);
    const end = local(2026, 12, 21, 10, 30);
    const raw = {
      id: 'ev1',
      summary: 'Riunione',
      description: 'Sala A',
      location: 'Ufficio',
      calendarId: 'local',
      calendarName: 'Personale',
      calendarColor: '#123456',
      start: { dateTime: start.toISOString() },
      end: { dateTime: end.toISOString() }
    };
    const ev = normalizeEvent(raw);
    expect(ev).toEqual({
      id: 'ev1',
      title: 'Riunione',
      description: 'Sala A',
      location: 'Ufficio',
      start,
      end,
      allDay: false,
      calendarId: 'local',
      calendarName: 'Personale',
      color: '#123456',
      isLocal: true,
      editable: true,
      rawStart: raw.start.dateTime,
      rawEnd: raw.end.dateTime
    });
  });

  it('normalizza un evento all-day usando i fallback di calendarMeta', () => {
    const ev = normalizeEvent({
      start: { date: '2026-12-12' },
      end: { date: '2026-12-14' },
      summary: 'Ferie'
    }, {
      id: 'cal-g',
      summary: 'Lavoro',
      backgroundColor: '#ff0000'
    });
    expect(ev.calendarId).toBe('cal-g');
    expect(ev.calendarName).toBe('Lavoro');
    expect(ev.color).toBe('#ff0000');
    expect(ev.allDay).toBe(true);
    expect(ev.isLocal).toBe(false);
    expect(ev.editable).toBe(true);
    expect(ev.start.getTime()).toBe(local(2026, 12, 12).getTime());
    expect(ev.end.getTime()).toBe(local(2026, 12, 14).getTime());
    expect(ev.rawStart).toBe('2026-12-12');
    expect(ev.rawEnd).toBe('2026-12-14');
  });

  it('non hardcoda colori: usa null se assente e rispetta editable', () => {
    const base = {
      start: { dateTime: local(2026, 12, 21, 9).toISOString() },
      end: { dateTime: local(2026, 12, 21, 10).toISOString() }
    };
    const senzaColore = normalizeEvent({ ...base, id: 'a' });
    expect(senzaColore.color).toBeNull();
    expect(senzaColore.calendarId).toBeNull();
    expect(senzaColore.calendarName).toBe('');
    expect(senzaColore.editable).toBe(true);

    const nonEditabile = normalizeEvent({ ...base, id: 'b', editable: false });
    expect(nonEditabile.editable).toBe(false);

    const metaNonEditabile = normalizeEvent({ ...base, id: 'c' }, { editable: false });
    expect(metaNonEditabile.editable).toBe(false);

    const rawPrevale = normalizeEvent({ ...base, id: 'd', editable: true }, { editable: false });
    expect(rawPrevale.editable).toBe(true);
  });

  it('fallback durata 1h se end mancante, invalido, uguale o precedente allo start', () => {
    const start = local(2026, 12, 21, 9, 0);
    const rawStart = { start: { dateTime: start.toISOString() } };
    const casi = [
      rawStart,
      { ...rawStart, end: { dateTime: 'non-una-data' } },
      { ...rawStart, end: { dateTime: local(2026, 12, 21, 8, 0).toISOString() } },
      { ...rawStart, end: { dateTime: start.toISOString() } }
    ];
    for (const raw of casi) {
      const ev = normalizeEvent({ id: 'x', summary: 'x', ...raw });
      expect(ev.start.getTime()).toBe(start.getTime());
      expect(ev.end.getTime()).toBe(start.getTime() + MS_PER_HOUR);
    }
  });

  it('genera un id stabile di fallback quando manca raw.id', () => {
    const start = local(2026, 12, 21, 9);
    const raw = {
      summary: 'Pranzo',
      start: { dateTime: start.toISOString() },
      end: { dateTime: local(2026, 12, 21, 10).toISOString() }
    };
    const a = normalizeEvent(raw);
    const b = normalizeEvent(raw);
    const c = normalizeEvent({ ...raw, summary: 'Cena' });
    expect(a.id).toBeTruthy();
    expect(a.id).toBe(b.id);
    expect(a.id).not.toBe(c.id);
  });
});

describe('eventsForDay', () => {
  it('filtra per giorno e ordina allDay prima, poi start, poi durata decrescente', () => {
    const day = local(2026, 12, 21);
    const allDay = makeAllDay('allDay', '2026-12-21', '2026-12-22');
    const longMorning = makeTimed('9-12', local(2026, 12, 21, 9), local(2026, 12, 21, 12));
    const morning = makeTimed('9-10', local(2026, 12, 21, 9), local(2026, 12, 21, 10));
    const shortMorning = makeTimed('9-930', local(2026, 12, 21, 9, 0), local(2026, 12, 21, 9, 30));
    const later = makeTimed('10-11', local(2026, 12, 21, 10), local(2026, 12, 21, 11));
    const otherDay = makeTimed('22-9', local(2026, 12, 22, 9), local(2026, 12, 22, 10));

    const result = eventsForDay([later, shortMorning, otherDay, morning, allDay, longMorning], day);
    expect(result.map((e) => e.id)).toEqual(['allDay', '9-12', '9-10', '9-930', '10-11']);
  });
});

describe('layoutTimedEvents', () => {
  const dayStart = local(2026, 12, 21);
  const dayEnd = local(2026, 12, 22);

  it('singolo evento: percentuali rispetto alla giornata', () => {
    const ev = makeTimed('A', local(2026, 12, 21, 9), local(2026, 12, 21, 10));
    const result = layoutTimedEvents([ev], dayStart, dayEnd);
    expect(result).toHaveLength(1);
    expect(result[0].event.id).toBe('A');
    expect(result[0].topPct).toBeCloseTo((9 / 24) * 100, 5);
    expect(result[0].heightPct).toBeCloseTo((1 / 24) * 100, 5);
    expect(result[0].leftPct).toBe(0);
    expect(result[0].widthPct).toBe(100);
    expect(result[0].column).toBe(0);
    expect(result[0].columns).toBe(1);
  });

  it('due eventi sovrapposti: colonne 0/1, larghezza 50%', () => {
    const a = makeTimed('A', local(2026, 12, 21, 9), local(2026, 12, 21, 11));
    const b = makeTimed('B', local(2026, 12, 21, 10), local(2026, 12, 21, 12));
    const result = layoutTimedEvents([b, a], dayStart, dayEnd);
    expect(result.map((r) => r.event.id)).toEqual(['A', 'B']);
    expect(result[0]).toMatchObject({ leftPct: 0, widthPct: 50, column: 0, columns: 2 });
    expect(result[0].topPct).toBeCloseTo((9 / 24) * 100, 5);
    expect(result[0].heightPct).toBeCloseTo((2 / 24) * 100, 5);
    expect(result[1]).toMatchObject({ leftPct: 50, widthPct: 50, column: 1, columns: 2 });
    expect(result[1].topPct).toBeCloseTo((10 / 24) * 100, 5);
    expect(result[1].heightPct).toBeCloseTo((2 / 24) * 100, 5);
  });

  it('tre eventi sovrapposti: tre colonne e larghezza 1/3', () => {
    const a = makeTimed('A', local(2026, 12, 21, 9), local(2026, 12, 21, 12));
    const b = makeTimed('B', local(2026, 12, 21, 10), local(2026, 12, 21, 13));
    const c = makeTimed('C', local(2026, 12, 21, 11), local(2026, 12, 21, 14));
    const result = layoutTimedEvents([c, a, b], dayStart, dayEnd);
    expect(result.map((r) => r.event.id)).toEqual(['A', 'B', 'C']);
    expect(result.map((r) => r.column)).toEqual([0, 1, 2]);
    expect(result.every((r) => r.columns === 3)).toBe(true);
    expect(result.every((r) => r.widthPct === 100 / 3)).toBe(true);
    expect(result[0].leftPct).toBeCloseTo(0, 5);
    expect(result[1].leftPct).toBeCloseTo(100 / 3, 5);
    expect(result[2].leftPct).toBeCloseTo(200 / 3, 5);
  });

  it('eventi adiacenti (9-10, 10-11) non si sovrappongono e occupano il 100%', () => {
    const a = makeTimed('A', local(2026, 12, 21, 9), local(2026, 12, 21, 10));
    const b = makeTimed('B', local(2026, 12, 21, 10), local(2026, 12, 21, 11));
    const result = layoutTimedEvents([a, b], dayStart, dayEnd);
    expect(result).toHaveLength(2);
    for (const item of result) {
      expect(item.leftPct).toBe(0);
      expect(item.widthPct).toBe(100);
      expect(item.column).toBe(0);
      expect(item.columns).toBe(1);
    }
  });

  it('catena di sovrapposizioni: A 9-11, B 10-12, C 11-13 riusa la colonna 0', () => {
    const a = makeTimed('A', local(2026, 12, 21, 9), local(2026, 12, 21, 11));
    const b = makeTimed('B', local(2026, 12, 21, 10), local(2026, 12, 21, 12));
    const c = makeTimed('C', local(2026, 12, 21, 11), local(2026, 12, 21, 13));
    const result = layoutTimedEvents([a, b, c], dayStart, dayEnd);
    const byId = Object.fromEntries(result.map((r) => [r.event.id, r]));
    expect(byId.A).toMatchObject({ column: 0, columns: 2, leftPct: 0, widthPct: 50 });
    expect(byId.B).toMatchObject({ column: 1, columns: 2, leftPct: 50, widthPct: 50 });
    expect(byId.C).toMatchObject({ column: 0, columns: 2, leftPct: 0, widthPct: 50 });
  });

  it('evento contenitore con due figli in colonna: colonne 2 e figli in colonna 1', () => {
    const a = makeTimed('A', local(2026, 12, 21, 9), local(2026, 12, 21, 12));
    const b = makeTimed('B', local(2026, 12, 21, 9, 30), local(2026, 12, 21, 10, 30));
    const c = makeTimed('C', local(2026, 12, 21, 10, 30), local(2026, 12, 21, 11, 30));
    const result = layoutTimedEvents([a, b, c], dayStart, dayEnd);
    const byId = Object.fromEntries(result.map((r) => [r.event.id, r]));
    expect(byId.A).toMatchObject({ column: 0, columns: 2, leftPct: 0, widthPct: 50 });
    expect(byId.B).toMatchObject({ column: 1, columns: 2, leftPct: 50, widthPct: 50 });
    expect(byId.C).toMatchObject({ column: 1, columns: 2, leftPct: 50, widthPct: 50 });
  });

  it('ignora eventi all-day o fuori range e ritaglia quelli a cavallo', () => {
    const allDay = makeAllDay('AD', '2026-12-21', '2026-12-22');
    const prima = makeTimed('prima', local(2026, 12, 20, 23), local(2026, 12, 21, 0, 30));
    const dopo = makeTimed('dopo', local(2026, 12, 21, 23), local(2026, 12, 22, 1));
    const fuoriPrima = makeTimed('fuori1', local(2026, 12, 20, 9), local(2026, 12, 20, 10));
    const fuoriDopo = makeTimed('fuori2', local(2026, 12, 22, 9), local(2026, 12, 22, 10));

    const result = layoutTimedEvents([allDay, fuoriDopo, dopo, fuoriPrima, prima], dayStart, dayEnd);
    expect(result.map((r) => r.event.id)).toEqual(['prima', 'dopo']);
    expect(result[0].topPct).toBe(0);
    expect(result[0].heightPct).toBeCloseTo((0.5 / 24) * 100, 5);
    expect(result[1].topPct).toBeCloseTo((23 / 24) * 100, 5);
    expect(result[1].heightPct).toBeCloseTo((1 / 24) * 100, 5);
  });

  it('rispetta un range personalizzato (es. 08:00-12:00) con clipping', () => {
    const rangeStart = local(2026, 12, 21, 8);
    const rangeEnd = local(2026, 12, 21, 12);
    const a = makeTimed('A', local(2026, 12, 21, 7), local(2026, 12, 21, 9));
    const b = makeTimed('B', local(2026, 12, 21, 11), local(2026, 12, 21, 13));
    const result = layoutTimedEvents([a, b], rangeStart, rangeEnd);
    expect(result).toHaveLength(2);
    expect(result[0].topPct).toBe(0);
    expect(result[0].heightPct).toBeCloseTo(25, 5);
    expect(result[1].topPct).toBeCloseTo(75, 5);
    expect(result[1].heightPct).toBeCloseTo(25, 5);
  });

  it('restituisce array vuoto con range invalido o nessun evento', () => {
    const ev = makeTimed('A', local(2026, 12, 21, 9), local(2026, 12, 21, 10));
    expect(layoutTimedEvents([], dayStart, dayEnd)).toEqual([]);
    expect(layoutTimedEvents([ev], dayEnd, dayStart)).toEqual([]);
    expect(layoutTimedEvents([ev], dayStart, dayStart)).toEqual([]);
  });
});

describe('layoutAllDaySegments', () => {
  const weekStart = local(2026, 12, 21); // lunedì

  it('evento all-day di un giorno dentro la settimana', () => {
    const ev = makeAllDay('A', '2026-12-23', '2026-12-24');
    const segments = layoutAllDaySegments([ev], weekStart);
    expect(segments).toEqual([{
      event: ev,
      startCol: 2,
      span: 1,
      row: 0,
      continuesBefore: false,
      continuesAfter: false,
      isStart: true,
      isEnd: true
    }]);
  });

  it('evento multi-giorno dentro la settimana occupa tutte le celle', () => {
    const ev = makeAllDay('A', '2026-12-22', '2026-12-25');
    const [seg] = layoutAllDaySegments([ev], weekStart);
    expect(seg.startCol).toBe(1);
    expect(seg.span).toBe(3);
    expect(seg.row).toBe(0);
    expect(seg.continuesBefore).toBe(false);
    expect(seg.continuesAfter).toBe(false);
    expect(seg.isStart).toBe(true);
    expect(seg.isEnd).toBe(true);
  });

  it('evento che copre esattamente la settimana (7 celle)', () => {
    const ev = makeAllDay('A', '2026-12-21', '2026-12-28');
    const [seg] = layoutAllDaySegments([ev], weekStart);
    expect(seg).toMatchObject({
      startCol: 0,
      span: 7,
      row: 0,
      continuesBefore: false,
      continuesAfter: false,
      isStart: true,
      isEnd: true
    });
  });

  it('evento a cavallo del confine iniziale della settimana', () => {
    const ev = makeAllDay('A', '2026-12-20', '2026-12-23');
    const [seg] = layoutAllDaySegments([ev], weekStart);
    expect(seg).toMatchObject({
      startCol: 0,
      span: 2,
      row: 0,
      continuesBefore: true,
      continuesAfter: false,
      isStart: false,
      isEnd: true
    });
  });

  it('evento a cavallo del confine finale della settimana', () => {
    const ev = makeAllDay('A', '2026-12-26', '2026-12-29');
    const [seg] = layoutAllDaySegments([ev], weekStart);
    expect(seg).toMatchObject({
      startCol: 5,
      span: 2,
      row: 0,
      continuesBefore: false,
      continuesAfter: true,
      isStart: true,
      isEnd: false
    });
  });

  it('evento che sporge da entrambi i lati della settimana', () => {
    const ev = makeAllDay('A', '2026-12-20', '2026-12-29');
    const [seg] = layoutAllDaySegments([ev], weekStart);
    expect(seg).toMatchObject({
      startCol: 0,
      span: 7,
      row: 0,
      continuesBefore: true,
      continuesAfter: true,
      isStart: false,
      isEnd: false
    });
  });

  it('eventi sovrapposti vengono impacchettati in righe diverse (3 righe)', () => {
    const a = makeAllDay('A', '2026-12-21', '2026-12-24'); // col 0-2
    const b = makeAllDay('B', '2026-12-22', '2026-12-24'); // col 1-2
    const c = makeAllDay('C', '2026-12-23', '2026-12-25'); // col 2-3
    const segments = layoutAllDaySegments([c, a, b], weekStart);
    expect(segments.map((s) => [s.event.id, s.row, s.startCol, s.span])).toEqual([
      ['A', 0, 0, 3],
      ['B', 1, 1, 2],
      ['C', 2, 2, 2]
    ]);
  });

  it('eventi contigui ma non sovrapposti restano nella stessa riga', () => {
    const a = makeAllDay('A', '2026-12-21', '2026-12-24'); // col 0-2
    const b = makeAllDay('B', '2026-12-24', '2026-12-26'); // col 3-4
    const c = makeAllDay('C', '2026-12-22', '2026-12-24'); // col 1-2 -> row 1
    const segments = layoutAllDaySegments([a, b, c], weekStart);
    const byId = Object.fromEntries(segments.map((s) => [s.event.id, s]));
    expect(byId.A.row).toBe(0);
    expect(byId.B.row).toBe(0);
    expect(byId.C.row).toBe(1);
    expect(segments.map((s) => s.event.id)).toEqual(['A', 'B', 'C']);
  });

  it('maxRows limita le righe e scarta gli eventi in eccesso', () => {
    const a = makeAllDay('A', '2026-12-21', '2026-12-24');
    const b = makeAllDay('B', '2026-12-22', '2026-12-24');
    const c = makeAllDay('C', '2026-12-23', '2026-12-25');
    const events = [a, b, c];

    expect(layoutAllDaySegments(events, weekStart, { maxRows: 1 }).map((s) => s.event.id)).toEqual(['A']);
    expect(layoutAllDaySegments(events, weekStart, { maxRows: 2 }).map((s) => s.event.id)).toEqual(['A', 'B']);
    expect(layoutAllDaySegments(events, weekStart, { maxRows: 0 })).toEqual([]);
    expect(layoutAllDaySegments(events, weekStart).map((s) => s.event.id)).toEqual(['A', 'B', 'C']);
  });

  it('ignora eventi timed e fuori dalla settimana, ordina per colonna', () => {
    const timed = makeTimed('T', local(2026, 12, 22, 9), local(2026, 12, 22, 10));
    const fuori = makeAllDay('FUORI', '2026-12-28', '2026-12-29');
    const venerdì = makeAllDay('VEN', '2026-12-25', '2026-12-26');
    const lunedì = makeAllDay('LUN', '2026-12-21', '2026-12-22');
    const segments = layoutAllDaySegments([timed, fuori, venerdì, lunedì], weekStart);
    expect(segments.map((s) => [s.event.id, s.startCol, s.row])).toEqual([
      ['LUN', 0, 0],
      ['VEN', 4, 0]
    ]);
    expect(layoutAllDaySegments([], weekStart)).toEqual([]);
  });

  it('spezza lo stesso evento multi-settimana su settimane adiacenti', () => {
    const ev = makeAllDay('LUNGO', '2026-12-20', '2026-12-29');
    const settimanaPrecedente = local(2026, 12, 14);
    const [segPrev] = layoutAllDaySegments([ev], settimanaPrecedente);
    expect(segPrev).toMatchObject({
      startCol: 6,
      span: 1,
      row: 0,
      continuesBefore: false,
      continuesAfter: true,
      isStart: true,
      isEnd: false
    });

    const [segWeek] = layoutAllDaySegments([ev], weekStart);
    expect(segWeek).toMatchObject({
      startCol: 0,
      span: 7,
      row: 0,
      continuesBefore: true,
      continuesAfter: true,
      isStart: false,
      isEnd: false
    });
  });
});

describe('formattazione it-IT', () => {
  it('formatTime produce orari 24h con zero iniziale', () => {
    expect(formatTime(local(2026, 12, 21, 9, 5))).toBe('09:05');
    expect(formatTime(local(2026, 12, 21, 14, 30))).toBe('14:30');
    expect(formatTime(local(2026, 12, 21, 0, 0))).toBe('00:00');
    expect(formatTime(local(2026, 12, 21, 23, 59))).toBe('23:59');
    expect(formatTime(new Date('invalid'))).toBe('');
  });

  it('formatTime accetta locale/timeZone iniettabili', () => {
    const instant = new Date(Date.UTC(2026, 11, 21, 9, 5));
    expect(formatTime(instant, { timeZone: 'UTC' })).toBe('09:05');
  });

  it('formatEventTimeLabel gestisce all-day, timed e input nullo', () => {
    const allDay = makeAllDay('A', '2026-12-21', '2026-12-22');
    const timed = makeTimed('T', local(2026, 12, 21, 9, 5), local(2026, 12, 21, 10, 30));
    expect(formatEventTimeLabel(allDay)).toBe('Tutto il giorno');
    expect(formatEventTimeLabel(timed)).toBe('09:05 – 10:30');
    expect(formatEventTimeLabel(null)).toBe('');
    expect(formatEventTimeLabel({
      allDay: false,
      start: { dateTime: local(2026, 12, 21, 8, 0).toISOString() },
      end: { dateTime: local(2026, 12, 21, 9, 0).toISOString() }
    })).toBe('08:00 – 09:00');
  });

  it('formatDayTitle e formatMonthTitle capitalizzano in it-IT', () => {
    expect(formatDayTitle(local(2026, 12, 21))).toBe('Lunedì 21 dicembre 2026');
    expect(formatMonthTitle(local(2026, 12, 21))).toBe('Dicembre 2026');
    expect(formatDayTitle(new Date('invalid'))).toBe('');
    expect(formatMonthTitle(new Date('invalid'))).toBe('');
    expect(formatMonthTitle(local(2026, 12, 21), { locale: 'en-US' })).toBe('December 2026');
  });

  it('formatAllDayRange mostra giorno singolo o intervallo con fine esclusiva', () => {
    expect(formatAllDayRange(local(2026, 12, 12), local(2026, 12, 13))).toBe('sabato 12 dicembre');
    expect(formatAllDayRange(local(2026, 12, 12), local(2026, 12, 15))).toBe('sabato 12 dicembre → 14 dicembre');
    expect(formatAllDayRange(local(2026, 12, 12), local(2026, 12, 15), { withYear: true }))
      .toBe('sabato 12 dicembre 2026 → 14 dicembre 2026');
    expect(formatAllDayRange(new Date('invalid'), local(2026, 12, 15))).toBe('');
  });

  it('formatDateRangeLabel copre day, month e week (stesso mese, mesi e anni diversi)', () => {
    expect(formatDateRangeLabel('day', local(2026, 12, 21))).toBe('Lunedì 21 dicembre 2026');
    expect(formatDateRangeLabel('month', local(2026, 12, 21))).toBe('Dicembre 2026');
    expect(formatDateRangeLabel('week', local(2026, 12, 23))).toBe('Dicembre 2026');
    expect(formatDateRangeLabel('week', local(2026, 12, 2))).toBe('Novembre - Dicembre 2026');
    expect(formatDateRangeLabel('week', local(2026, 12, 30))).toBe('Dicembre 2026 - Gennaio 2027');
    expect(formatDateRangeLabel('altra-vista', local(2026, 12, 21))).toBe('');
  });
});
