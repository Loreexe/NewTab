/**
 * Modello dati puro della To-Do list.
 *
 * Nessuna dipendenza da DOM, AppStorage, chrome o API esterne: tutte le funzioni
 * sono pure e non mutano mai gli array o gli oggetti ricevuti in input.
 * Forma di un todo: { id: number, text: string, completed: boolean }.
 */

/** Restituisce l'array ricevuto o un array vuoto se l'input non è un array. */
function asArray(value) {
  return Array.isArray(value) ? value : [];
}

/** Restituisce una copia superficiale dell'array (vuota se l'input non è valido). */
function copyArray(value) {
  return asArray(value).slice();
}

/**
 * Normalizza i todo provenienti da storage/import.
 * Le voci non valide (non oggetto, id non numerico o duplicato, text non stringa
 * o vuoto dopo il trim) vengono scartate; il testo viene trim-mato, `completed`
 * convertito in booleano e l'ordine originale preservato.
 * Per gli id duplicati vince la prima occorrenza.
 * @param {unknown} input
 * @returns {{ id: number, text: string, completed: boolean }[]}
 */
export function normalizeTodos(input) {
  const source = asArray(input);
  const seenIds = new Set();
  const result = [];

  for (const item of source) {
    if (!item || typeof item !== 'object') continue;
    const { id, text, completed } = item;
    if (typeof id !== 'number' || !Number.isFinite(id)) continue;
    if (seenIds.has(id)) continue;
    if (typeof text !== 'string') continue;
    const trimmed = text.trim();
    if (!trimmed) continue;

    seenIds.add(id);
    result.push({ id, text: trimmed, completed: Boolean(completed) });
  }

  return result;
}

/**
 * Ordina i todo con i completati in fondo, in modo stabile all'interno dei gruppi.
 * @param {{ completed: boolean }[]} todos
 * @returns {{ completed: boolean }[]} nuovo array
 */
export function sortTodos(todos) {
  const list = asArray(todos);
  return list
    .map((todo, index) => ({ todo, index }))
    .sort((a, b) => {
      const diff = Number(Boolean(a.todo.completed)) - Number(Boolean(b.todo.completed));
      return diff !== 0 ? diff : a.index - b.index;
    })
    .map((entry) => entry.todo);
}

/**
 * Aggiunge un todo in coda restituendo un nuovo array.
 * Priorità per l'id: `options.id` esplicito, poi `options.now` (storico Date.now),
 * altrimenti max(id esistenti) + 1.
 * @param {object[]} todos
 * @param {string} text testo da trim-mare
 * @param {{ id?: number, now?: number }} [options]
 * @returns {object[]} nuovo array con il todo aggiunto
 * @throws {Error} 'Testo vuoto' se il testo non è una stringa o è vuoto dopo il trim
 * @throws {Error} 'ID non valido' se l'id iniettato non è un numero finito
 */
export function addTodo(todos, text, { id, now } = {}) {
  const list = asArray(todos);
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) throw new Error('Testo vuoto');

  let newId;
  if (id !== undefined) {
    if (typeof id !== 'number' || !Number.isFinite(id)) {
      throw new Error('ID non valido');
    }
    newId = id;
  } else if (now !== undefined) {
    newId = Number(now);
  } else {
    const maxId = list.reduce((max, todo) => (
      typeof todo?.id === 'number' && Number.isFinite(todo.id) ? Math.max(max, todo.id) : max
    ), 0);
    newId = maxId + 1;
  }

  return [...list, { id: newId, text: trimmed, completed: false }];
}

/**
 * Inverte lo stato `completed` del todo con l'id indicato.
 * L'ordine resta quello dell'array di input; se non trovato restituisce una copia invariata.
 * @param {object[]} todos
 * @param {number} id
 * @returns {object[]} nuovo array
 */
export function toggleTodo(todos, id) {
  const list = asArray(todos);
  return list.map((todo) => (
    todo.id === id ? { ...todo, completed: !todo.completed } : todo
  ));
}

/**
 * Rimuove il todo con l'id indicato; se non trovato restituisce una copia invariata.
 * @param {object[]} todos
 * @param {number} id
 * @returns {object[]} nuovo array
 */
export function deleteTodo(todos, id) {
  return asArray(todos).filter((todo) => todo.id !== id);
}

/**
 * Modifica il testo del todo con l'id indicato (trim incluso).
 * Un testo vuoto o non stringa annulla la modifica (copia invariata).
 * @param {object[]} todos
 * @param {number} id
 * @param {string} newText
 * @returns {object[]} nuovo array
 */
export function editTodo(todos, id, newText) {
  const list = asArray(todos);
  const trimmed = typeof newText === 'string' ? newText.trim() : '';
  if (!trimmed) return list.slice();
  return list.map((todo) => (
    todo.id === id ? { ...todo, text: trimmed } : todo
  ));
}

/**
 * Sposta l'elemento da `fromIndex` a `toIndex` (drag & drop).
 * `fromIndex` non valido (non intero o fuori range) è un no-op; `toIndex` viene
 * limitato all'intervallo valido. Restituisce sempre un nuovo array.
 * @param {object[]} todos
 * @param {number} fromIndex
 * @param {number} toIndex
 * @returns {object[]} nuovo array
 */
export function moveTodo(todos, fromIndex, toIndex) {
  const list = asArray(todos);
  if (!Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= list.length) {
    return list.slice();
  }
  if (!Number.isFinite(toIndex)) return list.slice();
  const target = Math.min(Math.max(Math.trunc(toIndex), 0), list.length - 1);
  if (target === fromIndex) return list.slice();

  const next = list.slice();
  const [item] = next.splice(fromIndex, 1);
  next.splice(target, 0, item);
  return next;
}

/**
 * Sposta il todo con l'id indicato alla posizione `toIndex` (indice nell'array).
 * Se l'id non esiste restituisce una copia invariata.
 * @param {object[]} todos
 * @param {number} id
 * @param {number} toIndex
 * @returns {object[]} nuovo array
 */
export function moveTodoById(todos, id, toIndex) {
  const list = asArray(todos);
  const fromIndex = list.findIndex((todo) => todo.id === id);
  if (fromIndex === -1) return list.slice();
  return moveTodo(list, fromIndex, toIndex);
}

/**
 * Sposta il todo di `offset` posizioni (tipicamente -1/+1 per Alt+↑/↓).
 * Con `includeCompleted=false` (default) si muove solo all'interno del proprio
 * gruppo di completamento (attivi con attivi, completati con completati);
 * con `includeCompleted=true` si considera l'intero array.
 * Offset oltre i bordi del gruppo vengono limitati al primo/ultimo posto del gruppo.
 * @param {object[]} todos
 * @param {number} id
 * @param {number} offset
 * @param {{ includeCompleted?: boolean }} [options]
 * @returns {object[]} nuovo array
 */
export function moveTodoByOffset(todos, id, offset, { includeCompleted = false } = {}) {
  const list = asArray(todos);
  const fromIndex = list.findIndex((todo) => todo.id === id);
  if (fromIndex === -1 || !Number.isFinite(offset) || offset === 0) {
    return list.slice();
  }

  const item = list[fromIndex];
  const groupIndices = [];
  for (let i = 0; i < list.length; i += 1) {
    if (includeCompleted || Boolean(list[i].completed) === Boolean(item.completed)) {
      groupIndices.push(i);
    }
  }

  const groupPos = groupIndices.indexOf(fromIndex);
  if (groupPos === -1) return list.slice();
  const step = offset > 0 ? Math.ceil(offset) : Math.floor(offset);
  const targetPos = Math.min(Math.max(groupPos + step, 0), groupIndices.length - 1);
  if (targetPos === groupPos) return list.slice();

  const destination = groupIndices[targetPos];
  return moveTodo(list, fromIndex, destination);
}

/**
 * Divide i todo in attivi e completati, entrambi ordinati stabilmente.
 * @param {object[]} todos
 * @returns {{ active: object[], completed: object[] }}
 */
export function splitByCompletion(todos) {
  const sorted = sortTodos(todos);
  const active = [];
  const completed = [];
  for (const todo of sorted) {
    if (todo.completed) completed.push(todo);
    else active.push(todo);
  }
  return { active, completed };
}

/**
 * Modello testuale dello stato vuoto, condiviso con la UI e i test.
 * @returns {{ title: string, hint: string, actionLabel: string }}
 */
export function getEmptyStateModel() {
  return {
    title: 'Nessun to-do',
    hint: 'Aggiungi il primo to-do: comparirà qui in elenco.',
    actionLabel: 'Aggiungi il primo to-do'
  };
}

/**
 * Conta totale, attivi e completati.
 * @param {object[]} todos
 * @returns {{ total: number, active: number, completed: number }}
 */
export function countByCompletion(todos) {
  const list = asArray(todos);
  let completed = 0;
  for (const todo of list) {
    if (todo?.completed) completed += 1;
  }
  return { total: list.length, active: list.length - completed, completed };
}
