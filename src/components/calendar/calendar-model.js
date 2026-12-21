/**
 * Modello dati puro del Calendario.
 *
 * Nessuna dipendenza da DOM, AppStorage, chrome o API esterne: tutte le funzioni
 * sono pure/iniettabili e testabili con Vitest. Le date "date-only" (YYYY-MM-DD)
 * vengono interpretate a mezzanotte locale, coerentemente con il comportamento
 * storico di `calendario.js`.
 */

export const LOCAL_CALENDAR_ID = 'local';
export const DAYS_IN_WEEK = 7;
export const MONTH_GRID_DAYS = 42;
export const DEFAULT_LOCALE = 'it-IT';

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})/;

// ── Utility date (sempre locali, mai UTC per le date-only) ──

/** Restituisce una nuova Date a mezzanotte locale del giorno indicato. */
export function startOfDay(date) {
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

/** Restituisce una nuova Date alle 23:59:59.999 locali del giorno indicato. */
export function endOfDay(date) {
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

/** Aggiunge (o sottrae) giorni di calendario preservando l'ora locale. */
export function addDays(date, days) {
  const d = new Date(date);
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + days,
    d.getHours(),
    d.getMinutes(),
    d.getSeconds(),
    d.getMilliseconds()
  );
}

/** Lunedì (00:00 locale) della settimana che contiene `date`. */
export function startOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
}

/** Restituisce le 7 Date (mezzanotte locale) da lunedì a domenica. */
export function getWeekDays(date) {
  const start = startOfWeek(date);
  return Array.from({ length: DAYS_IN_WEEK }, (_, i) => addDays(start, i));
}

/**
 * Griglia menu di 6 settimane (42 celle) allineata al lunedì.
 * @param {Date} date mese di riferimento
 * @param {Date} [now=new Date()] istante iniettabile per il flag `isToday`
 * @returns {{ date: Date, inMonth: boolean, isToday: boolean }[]}
 */
export function getMonthGrid(date, now = new Date()) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth();
  const first = new Date(year, month, 1);
  const gridStart = startOfWeek(first);
  const today = new Date(now);
  return Array.from({ length: MONTH_GRID_DAYS }, (_, i) => {
    const cellDate = addDays(gridStart, i);
    return {
      date: cellDate,
      inMonth: cellDate.getMonth() === month && cellDate.getFullYear() === year,
      isToday: isSameDay(cellDate, today)
    };
  });
}

/** Formatta la data come chiave locale YYYY-MM-DD. */
export function formatDateKey(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** True se le due Date cadono nello stesso giorno locale. */
export function isSameDay(a, b) {
  if (!a || !b) return false;
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear()
    && da.getMonth() === db.getMonth()
    && da.getDate() === db.getDate();
}

/**
 * Converte un valore temporale in Date locale.
 * - YYYY-MM-DD -> mezzanotte locale (mai UTC).
 * - Altri formati -> `new Date(val)`.
 * - Valore assente -> `new Date()` (come nello storico `parseEventDate`).
 */
export function parseEventDate(val) {
  if (!val) return new Date();
  if (typeof val === 'string' && DATE_ONLY_RE.test(val)) {
    const parts = val.split('-');
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  }
  return new Date(val);
}

// ── Helper interni ──

function isValidDate(date) {
  return date instanceof Date && !Number.isNaN(date.getTime());
}

function parseEventDateOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const parsed = parseEventDate(val);
  return isValidDate(parsed) ? parsed : null;
}

function parseLocalDateKey(key) {
  const m = DATE_ONLY_RE.exec(key);
  if (!m) return null;
  return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
}

function toDateKey(val) {
  if (typeof val !== 'string') return null;
  const m = DATE_PREFIX_RE.exec(val);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function nextDateKey(key) {
  return formatDateKey(addDays(parseLocalDateKey(key), 1));
}

function dayNumber(date) {
  const d = new Date(date);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY);
}

function diffCalendarDays(a, b) {
  return dayNumber(a) - dayNumber(b);
}

function isNormalizedEvent(event) {
  return Boolean(event) && event.start instanceof Date;
}

function rawEventStartValue(event) {
  if (!event || !event.start) return null;
  return event.start.dateTime || event.start.date || null;
}

function rawEventEndValue(event) {
  if (!event || !event.start) return null;
  if (event.end && (event.end.dateTime || event.end.date)) {
    return event.end.dateTime || event.end.date;
  }
  return null;
}

function allDayStartKeyFromNormalized(event) {
  return toDateKey(event.rawStart)
    || formatDateKey(isValidDate(event.start) ? event.start : new Date());
}

function allDayEndKeyExclusiveFromNormalized(event) {
  const startKey = allDayStartKeyFromNormalized(event);
  let endKey = toDateKey(event.rawEnd);
  if (!endKey) {
    const endDate = event.end instanceof Date ? event.end : null;
    if (isValidDate(endDate)) endKey = formatDateKey(endDate);
  }
  if (!endKey || endKey <= startKey) endKey = nextDateKey(startKey);
  return endKey;
}

function allDayRangeDates(event) {
  const startKey = allDayStartKeyFromNormalized(event);
  const endKey = allDayEndKeyExclusiveFromNormalized(event);
  return {
    start: parseLocalDateKey(startKey),
    endExclusive: parseLocalDateKey(endKey)
  };
}

// ── Accesso eventi raw / normalizzati ──

/** True se l'evento è "tutto il giorno" (start.date senza dateTime). */
export function isAllDayEvent(event) {
  if (!event) return false;
  if (isNormalizedEvent(event) && typeof event.allDay === 'boolean') {
    return event.allDay;
  }
  return Boolean(event.start && event.start.date && !event.start.dateTime);
}

/** Data/ora di inizio evento (raw o normalizzato). */
export function getEventStart(event) {
  if (!event) return new Date();
  if (event.start instanceof Date) return new Date(event.start);
  return parseEventDate(rawEventStartValue(event));
}

/** Data/ora di fine evento, con fallback all'inizio (raw o normalizzato). */
export function getEventEnd(event) {
  if (!event) return new Date();
  if (event.end instanceof Date) return new Date(event.end);
  if (event.start instanceof Date) return new Date(event.start);
  return parseEventDate(rawEventEndValue(event) || rawEventStartValue(event));
}

/**
 * True se l'evento interessa il giorno indicato.
 * - All-day: intervallo date-only con fine ESCLUSA (Google: date 12 -> date 13
 *   copre solo il 12).
 * - Timed: intervallo semi-aperto [start, end); un evento che termina a
 *   mezzanotte appartiene solo al giorno precedente.
 * Accetta sia eventi Google grezzi sia eventi normalizzati.
 */
export function eventOccursOnDay(event, day) {
  if (!event || !day) return false;
  const dayDate = startOfDay(day);
  const dayKey = formatDateKey(dayDate);
  const nextDayStart = addDays(dayDate, 1);

  if (isNormalizedEvent(event)) {
    if (event.allDay) {
      const startKey = allDayStartKeyFromNormalized(event);
      const endKey = allDayEndKeyExclusiveFromNormalized(event);
      return dayKey >= startKey && dayKey < endKey;
    }
    if (!isValidDate(event.start) || !isValidDate(event.end)) return false;
    return event.start < nextDayStart && event.end > dayDate;
  }

  if (isAllDayEvent(event)) {
    const startKey = toDateKey(event.start.date);
    if (!startKey) return false;
    let endKey = toDateKey(event.end && event.end.date) || startKey;
    if (endKey <= startKey) endKey = nextDateKey(startKey);
    return dayKey >= startKey && dayKey < endKey;
  }

  if (event.start && event.start.dateTime) {
    const start = parseEventDate(event.start.dateTime);
    const end = parseEventDate(
      event.end && (event.end.dateTime || event.end.date)
        ? (event.end.dateTime || event.end.date)
        : event.start.dateTime
    );
    if (!isValidDate(start) || !isValidDate(end)) return false;
    return start < nextDayStart && end > dayDate;
  }

  return false;
}

/**
 * Normalizza un evento (Google o locale) in una struttura stabile per il
 * rendering. `color` resta null se assente: nessun colore hardcoded nel model.
 *
 * @param {object} raw evento sorgente
 * @param {object} [calendarMeta] metadati calendario di fallback
 *   ({ id, summary, name, color, backgroundColor, editable, isLocal })
 * @returns {{
 *   id: string, title: string, description: string, location: string,
 *   start: Date, end: Date, allDay: boolean,
 *   calendarId: string|null, calendarName: string, color: string|null,
 *   isLocal: boolean, editable: boolean,
 *   rawStart: string|null, rawEnd: string|null
 * }}
 */
export function normalizeEvent(raw, calendarMeta = {}) {
  const source = raw || {};
  const meta = calendarMeta || {};

  const rawStart = source.start
    ? (source.start.dateTime || source.start.date || null)
    : null;
  const rawEnd = source.end
    ? (source.end.dateTime || source.end.date || null)
    : null;

  const parsedStart = parseEventDateOrNull(rawStart);
  const start = parsedStart || new Date();

  const parsedEnd = parseEventDateOrNull(rawEnd);
  let end;
  if (parsedEnd && parsedEnd > start) {
    end = parsedEnd;
  } else {
    end = new Date(start.getTime() + MS_PER_HOUR);
  }

  const allDay = isAllDayEvent(source);
  const calendarId = source.calendarId || meta.id || null;
  const isLocal = calendarId === LOCAL_CALENDAR_ID
    || source.isLocal === true
    || meta.isLocal === true;
  const title = source.summary !== undefined
    ? String(source.summary ?? '')
    : (source.title !== undefined ? String(source.title ?? '') : '');
  const id = source.id !== undefined && source.id !== null && source.id !== ''
    ? String(source.id)
    : `${calendarId ?? 'cal'}:${rawStart ?? ''}:${rawEnd ?? ''}:${title}`;

  const editable = source.editable !== undefined
    ? Boolean(source.editable)
    : (meta.editable !== undefined ? Boolean(meta.editable) : true);

  return {
    id,
    title,
    description: source.description !== undefined ? String(source.description ?? '') : '',
    location: source.location !== undefined ? String(source.location ?? '') : '',
    start,
    end,
    allDay,
    calendarId,
    calendarName: source.calendarName || meta.summary || meta.name || '',
    color: source.calendarColor || source.color || meta.color || meta.backgroundColor || null,
    isLocal,
    editable,
    rawStart,
    rawEnd
  };
}

// ── Selezione e ordinamento ──

/**
 * Eventi normalizzati che cadono nel giorno, ordinati per:
 * all-day prima, poi inizio crescente, poi durata decrescente.
 */
export function eventsForDay(normalizedEvents, day) {
  const list = Array.isArray(normalizedEvents) ? normalizedEvents : [];
  return list
    .filter((event) => eventOccursOnDay(event, day))
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      const startDiff = a.start.getTime() - b.start.getTime();
      if (startDiff !== 0) return startDiff;
      const durA = a.end.getTime() - a.start.getTime();
      const durB = b.end.getTime() - b.start.getTime();
      return durB - durA;
    });
}

// ── Layout vista giorno/settimana (eventi timed) ──

/**
 * Calcola la disposizione a colonne degli eventi timed che si sovrappongono,
 * in percentuale rispetto a [dayStart, dayEnd). Gli eventi fuori range vengono
 * ignorati; quelli parzialmente fuori range vengono ritagliati. L'altezza
 * minima visiva resta responsabilità del renderer.
 *
 * @returns {{
 *   event: object, topPct: number, heightPct: number,
 *   leftPct: number, widthPct: number, column: number, columns: number
 * }[]}
 */
export function layoutTimedEvents(events, dayStart, dayEnd) {
  const rangeStart = new Date(dayStart);
  const rangeEnd = new Date(dayEnd);
  const rangeMs = rangeEnd.getTime() - rangeStart.getTime();
  if (!Number.isFinite(rangeMs) || rangeMs <= 0) return [];

  const items = [];
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || event.allDay) continue;
    const start = event.start instanceof Date ? event.start : getEventStart(event);
    const end = event.end instanceof Date ? event.end : getEventEnd(event);
    if (!isValidDate(start) || !isValidDate(end)) continue;
    if (start >= rangeEnd || end <= rangeStart) continue;

    const clippedStart = start < rangeStart ? rangeStart : start;
    const clippedEnd = end > rangeEnd ? rangeEnd : end;
    if (clippedEnd <= clippedStart) continue;

    items.push({ event, clippedStart, clippedEnd });
  }

  items.sort((a, b) => {
    const startDiff = a.clippedStart.getTime() - b.clippedStart.getTime();
    if (startDiff !== 0) return startDiff;
    const endDiff = b.clippedEnd.getTime() - a.clippedEnd.getTime();
    if (endDiff !== 0) return endDiff;
    const idA = String(a.event.id ?? '');
    const idB = String(b.event.id ?? '');
    return idA < idB ? -1 : (idA > idB ? 1 : 0);
  });

  // 1. Componenti connesse per sovrapposizione (intervalli semi-aperti).
  const clusters = [];
  for (const item of items) {
    const last = clusters[clusters.length - 1];
    if (last && item.clippedStart.getTime() < last.maxEnd) {
      last.items.push(item);
      if (item.clippedEnd.getTime() > last.maxEnd) {
        last.maxEnd = item.clippedEnd.getTime();
      }
    } else {
      clusters.push({
        items: [item],
        maxEnd: item.clippedEnd.getTime()
      });
    }
  }

  // 2. Packing greedy in colonne per ogni cluster.
  const result = [];
  for (const cluster of clusters) {
    const columns = [];
    for (const item of cluster.items) {
      let colIdx = columns.findIndex((col) => col.lastEnd <= item.clippedStart.getTime());
      if (colIdx === -1) {
        colIdx = columns.length;
        columns.push({ lastEnd: item.clippedEnd.getTime() });
      }
      columns[colIdx].lastEnd = item.clippedEnd.getTime();
      item.column = colIdx;
    }

    const totalCols = columns.length;
    const widthPct = 100 / totalCols;
    for (const item of cluster.items) {
      result.push({
        event: item.event,
        topPct: ((item.clippedStart.getTime() - rangeStart.getTime()) / rangeMs) * 100,
        heightPct: ((item.clippedEnd.getTime() - item.clippedStart.getTime()) / rangeMs) * 100,
        leftPct: item.column * widthPct,
        widthPct,
        column: item.column,
        columns: totalCols
      });
    }
  }

  return result;
}

// ── Layout fascia all-day (vista settimana) ──

/**
 * Trasforma gli eventi all-day normalizzati in segmenti settimanali impacchettati
 * in righe. Gli eventi multi-giorno vengono spezzati ai confini della settimana;
 * i timed vengono ignorati. `row` è 0-based, `startCol` è 0=lunedì.
 *
 * @param {object[]} events eventi normalizzati
 * @param {Date} weekStart lunedì della settimana
 * @param {{ maxRows?: number }} [options]
 * @returns {{
 *   event: object, startCol: number, span: number, row: number,
 *   continuesBefore: boolean, continuesAfter: boolean,
 *   isStart: boolean, isEnd: boolean
 * }[]}
 */
export function layoutAllDaySegments(events, weekStart, options = {}) {
  const maxRows = Number.isFinite(options.maxRows) ? options.maxRows : Infinity;
  if (maxRows <= 0) return [];

  const weekStartDate = startOfDay(weekStart);
  const weekEndDate = addDays(weekStartDate, DAYS_IN_WEEK);

  const candidates = [];
  for (const event of Array.isArray(events) ? events : []) {
    if (!event) continue;
    const allDay = typeof event.allDay === 'boolean'
      ? event.allDay
      : isAllDayEvent(event);
    if (!allDay) continue;

    let rangeStart;
    let rangeEnd;
    if (isNormalizedEvent(event)) {
      const range = allDayRangeDates(event);
      rangeStart = range.start;
      rangeEnd = range.endExclusive;
    } else {
      const startKey = toDateKey(event.start && event.start.date);
      if (!startKey) continue;
      let endKey = toDateKey(event.end && event.end.date) || startKey;
      if (endKey <= startKey) endKey = nextDateKey(startKey);
      rangeStart = parseLocalDateKey(startKey);
      rangeEnd = parseLocalDateKey(endKey);
    }

    if (!rangeStart || !rangeEnd) continue;
    if (rangeStart >= weekEndDate || rangeEnd <= weekStartDate) continue;

    const segStart = rangeStart < weekStartDate ? weekStartDate : rangeStart;
    const segEnd = rangeEnd > weekEndDate ? weekEndDate : rangeEnd;
    if (segEnd <= segStart) continue;

    const startCol = diffCalendarDays(segStart, weekStartDate);
    const span = diffCalendarDays(segEnd, segStart);
    if (startCol < 0 || startCol >= DAYS_IN_WEEK || span <= 0) continue;

    candidates.push({
      event,
      startCol,
      span: Math.min(span, DAYS_IN_WEEK - startCol),
      rangeStart,
      rangeEnd,
      continuesBefore: rangeStart < weekStartDate,
      continuesAfter: rangeEnd > weekEndDate
    });
  }

  candidates.sort((a, b) => {
    const startDiff = a.rangeStart.getTime() - b.rangeStart.getTime();
    if (startDiff !== 0) return startDiff;
    const endDiff = b.rangeEnd.getTime() - a.rangeEnd.getTime();
    if (endDiff !== 0) return endDiff;
    const idA = String(a.event.id ?? '');
    const idB = String(b.event.id ?? '');
    return idA < idB ? -1 : (idA > idB ? 1 : 0);
  });

  const rowCells = [];
  const segments = [];
  for (const candidate of candidates) {
    let row = -1;
    for (let r = 0; r < rowCells.length; r++) {
      let free = true;
      for (let c = candidate.startCol; c < candidate.startCol + candidate.span; c++) {
        if (rowCells[r][c]) {
          free = false;
          break;
        }
      }
      if (free) {
        row = r;
        break;
      }
    }
    if (row === -1) {
      if (rowCells.length >= maxRows) continue;
      row = rowCells.length;
      rowCells.push(new Array(DAYS_IN_WEEK).fill(false));
    }
    for (let c = candidate.startCol; c < candidate.startCol + candidate.span; c++) {
      rowCells[row][c] = true;
    }

    segments.push({
      event: candidate.event,
      startCol: candidate.startCol,
      span: candidate.span,
      row,
      continuesBefore: candidate.continuesBefore,
      continuesAfter: candidate.continuesAfter,
      isStart: !candidate.continuesBefore,
      isEnd: !candidate.continuesAfter
    });
  }

  segments.sort((a, b) => {
    if (a.row !== b.row) return a.row - b.row;
    if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    return b.span - a.span;
  });

  return segments;
}

// ── Formattazione it-IT (locale/timezone iniettabili) ──

function capitalize(text) {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function makeFormat(intlOptions, options = {}) {
  const opts = { ...intlOptions };
  if (options.timeZone) opts.timeZone = options.timeZone;
  return new Intl.DateTimeFormat(options.locale || DEFAULT_LOCALE, opts);
}

function formatMonthName(date, options = {}) {
  const d = new Date(date);
  if (!isValidDate(d)) return '';
  return capitalize(makeFormat({ month: 'long' }, options).format(d));
}

/** Orario locale in formato 24h it-IT, es. "09:05". */
export function formatTime(date, options = {}) {
  const d = new Date(date);
  if (!isValidDate(d)) return '';
  return makeFormat({
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }, options).format(d);
}

/**
 * Etichetta orario di un evento normalizzato:
 * all-day -> "Tutto il giorno"; timed -> "09:00 – 10:30".
 */
export function formatEventTimeLabel(event, options = {}) {
  if (!event) return '';
  const allDay = typeof event.allDay === 'boolean' ? event.allDay : isAllDayEvent(event);
  if (allDay) return 'Tutto il giorno';
  const start = event.start instanceof Date ? event.start : getEventStart(event);
  const end = event.end instanceof Date ? event.end : getEventEnd(event);
  const startLabel = formatTime(start, options);
  if (!startLabel) return '';
  const endLabel = formatTime(end, options);
  return endLabel ? `${startLabel} – ${endLabel}` : startLabel;
}

/** Titolo giorno, es. "Lunedì 21 dicembre 2026". */
export function formatDayTitle(date, options = {}) {
  const d = new Date(date);
  if (!isValidDate(d)) return '';
  return capitalize(makeFormat({
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }, options).format(d));
}

/** Titolo mese, es. "Dicembre 2026". */
export function formatMonthTitle(date, options = {}) {
  const d = new Date(date);
  if (!isValidDate(d)) return '';
  return `${formatMonthName(d, options)} ${d.getFullYear()}`;
}

/**
 * Intervallo all-day con fine ESCLUSA, es. "sabato 12 dicembre".
 * Con `withYear: true` include l'anno; per più giorni usa " → ".
 */
export function formatAllDayRange(start, end, options = {}) {
  const startDate = new Date(start);
  if (!isValidDate(startDate)) return '';
  const withYear = Boolean(options.withYear);
  const startOpts = { weekday: 'long', day: 'numeric', month: 'long' };
  const endOpts = { day: 'numeric', month: 'long' };
  if (withYear) {
    startOpts.year = 'numeric';
    endOpts.year = 'numeric';
  }
  const startLabel = makeFormat(startOpts, options).format(startDate);

  const endDate = new Date(end);
  if (!isValidDate(endDate) || endDate <= startDate) return startLabel;
  const lastIncluded = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate() - 1
  );
  if (isSameDay(startDate, lastIncluded)) return startLabel;
  return `${startLabel} → ${makeFormat(endOpts, options).format(lastIncluded)}`;
}

/**
 * Etichetta dell'intestazione per le viste day/week/month.
 * @param {'day'|'week'|'month'} view
 * @param {Date} anchorDate
 */
export function formatDateRangeLabel(view, anchorDate, options = {}) {
  const anchor = new Date(anchorDate);
  if (!isValidDate(anchor)) return '';

  if (view === 'day') {
    return formatDayTitle(anchor, options);
  }
  if (view === 'month') {
    return formatMonthTitle(anchor, options);
  }
  if (view === 'week') {
    const start = startOfWeek(anchor);
    const lastDay = addDays(start, 6);
    if (start.getMonth() === lastDay.getMonth() && start.getFullYear() === lastDay.getFullYear()) {
      return formatMonthTitle(start, options);
    }
    if (start.getFullYear() === lastDay.getFullYear()) {
      return `${formatMonthName(start, options)} - ${formatMonthName(lastDay, options)} ${start.getFullYear()}`;
    }
    return `${formatMonthName(start, options)} ${start.getFullYear()} - ${formatMonthName(lastDay, options)} ${lastDay.getFullYear()}`;
  }
  return '';
}
