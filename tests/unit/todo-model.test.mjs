import { describe, it, expect } from 'vitest';
import {
  normalizeTodos,
  sortTodos,
  addTodo,
  toggleTodo,
  deleteTodo,
  editTodo,
  moveTodo,
  moveTodoById,
  moveTodoByOffset,
  splitByCompletion,
  getEmptyStateModel,
  countByCompletion
} from '../../src/components/todo/todo-model.js';

const todo = (id, text, completed = false) => ({ id, text, completed });

describe('normalizeTodos', () => {
  it.each([
    ['input non array (null)', null, []],
    ['input non array (oggetto)', { id: 1, text: 'x' }, []],
    ['input non array (stringa)', 'todos', []],
    ['array vuoto', [], []]
  ])('%s -> []', (_label, input, expected) => {
    expect(normalizeTodos(input)).toEqual(expected);
  });

  it.each([
    ['voce null', [null], []],
    ['voce primitiva', [42, 'x'], []],
    ['id mancante', [{ text: 'a', completed: false }], []],
    ['id stringa', [{ id: '1', text: 'a', completed: false }], []],
    ['id NaN', [{ id: NaN, text: 'a', completed: false }], []],
    ['id infinito', [{ id: Infinity, text: 'a', completed: false }], []],
    ['text mancante', [{ id: 1, completed: false }], []],
    ['text non stringa', [{ id: 1, text: 123, completed: false }], []],
    ['text vuoto', [{ id: 1, text: '', completed: false }], []],
    ['text solo spazi', [{ id: 1, text: '   \t\n ', completed: false }], []]
  ])('scarta %s', (_label, input, expected) => {
    expect(normalizeTodos(input)).toEqual(expected);
  });

  it.each([
    ['trim iniziale/finale', [{ id: 1, text: '  comprare pane  ', completed: false }], [todo(1, 'comprare pane')]],
    ['completed mancante -> false', [{ id: 1, text: 'a' }], [todo(1, 'a', false)]],
    ['completed truthy -> true', [{ id: 1, text: 'a', completed: 1 }], [todo(1, 'a', true)]],
    ['scarta campi extra', [{ id: 1, text: 'a', completed: true, extra: 'x' }], [todo(1, 'a', true)]]
  ])('%s', (_label, input, expected) => {
    expect(normalizeTodos(input)).toEqual(expected);
  });

  it('preserva l’ordine e scarta gli id duplicati (vince la prima occorrenza)', () => {
    const input = [
      todo(2, 'secondo'),
      todo(1, 'primo'),
      todo(2, ' duplicato '),
      todo(3, 'terzo', true)
    ];
    expect(normalizeTodos(input)).toEqual([
      todo(2, 'secondo'),
      todo(1, 'primo'),
      todo(3, 'terzo', true)
    ]);
  });

  it('non muta l’input e restituisce nuovi oggetti', () => {
    const input = [{ id: 1, text: '  a  ', completed: 0, extra: true }];
    const snapshot = JSON.parse(JSON.stringify(input));
    const result = normalizeTodos(input);

    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
    expect(result[0]).not.toBe(input[0]);
    expect(result[0]).toEqual({ id: 1, text: 'a', completed: false });
  });
});

describe('sortTodos', () => {
  it('mette i completati in fondo mantenendo l’ordine stabile nei gruppi', () => {
    const a = todo(1, 'A', true);
    const b = todo(2, 'B', false);
    const c = todo(3, 'C', true);
    const d = todo(4, 'D', false);
    const input = [a, b, c, d];
    const result = sortTodos(input);

    expect(result.map((t) => t.id)).toEqual([2, 4, 1, 3]);
    expect(result).toEqual([b, d, a, c]);
  });

  it('non muta l’array di input', () => {
    const input = [todo(1, 'A', true), todo(2, 'B', false)];
    const snapshot = input.slice();
    const result = sortTodos(input);

    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
  });

  it('gestisce array vuoto o input non array', () => {
    expect(sortTodos([])).toEqual([]);
    expect(sortTodos(null)).toEqual([]);
    expect(sortTodos(undefined)).toEqual([]);
  });
});

describe('addTodo', () => {
  it('aggiunge in coda con id automatico max+1 e testo trimmato', () => {
    const input = [todo(1, 'uno'), todo(5, 'cinque')];
    const result = addTodo(input, '  nuovo  ');

    expect(result).toEqual([todo(1, 'uno'), todo(5, 'cinque'), todo(6, 'nuovo')]);
    expect(result).not.toBe(input);
    expect(input).toHaveLength(2);
  });

  it('usa id 1 sul primo elemento quando non ci sono id esistenti', () => {
    expect(addTodo([], 'primo')).toEqual([todo(1, 'primo')]);
  });

  it('rispetta l’id iniettato', () => {
    const result = addTodo([todo(1, 'uno')], 'due', { id: 42 });
    expect(result[1]).toEqual(todo(42, 'due'));
  });

  it('usa now quando non è fornito un id esplicito', () => {
    const result = addTodo([], 'con data', { now: 1700000000000 });
    expect(result[0].id).toBe(1700000000000);
  });

  it('dà priorità a id rispetto a now', () => {
    const result = addTodo([], 'x', { id: 7, now: 1700000000000 });
    expect(result[0].id).toBe(7);
  });

  it.each([
    ['stringa vuota', ''],
    ['solo spazi', '   '],
    ['non stringa (null)', null],
    ['non stringa (numero)', 5]
  ])('lancia Error("Testo vuoto") per %s', (_label, text) => {
    expect(() => addTodo([], text)).toThrowError('Testo vuoto');
  });

  it('lancia Error("ID non valido") se l’id iniettato non è numerico', () => {
    expect(() => addTodo([], 'x', { id: '1' })).toThrowError('ID non valido');
    expect(() => addTodo([], 'x', { id: NaN })).toThrowError('ID non valido');
  });

  it('tratta input non array come lista vuota', () => {
    expect(addTodo(null, 'x')).toEqual([todo(1, 'x')]);
  });
});

describe('toggleTodo', () => {
  it('inverte completed solo per l’id indicato senza mutare l’originale', () => {
    const input = [todo(1, 'A', false), todo(2, 'B', true)];
    const snapshot = input.map((t) => ({ ...t }));
    const result = toggleTodo(input, 1);

    expect(result).toEqual([todo(1, 'A', true), todo(2, 'B', true)]);
    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
    expect(result[0]).not.toBe(input[0]);
    expect(result[1]).toBe(input[1]);
  });

  it('mantiene l’ordine grezzo (nessun sort)', () => {
    const input = [todo(1, 'A', true), todo(2, 'B', false)];
    const result = toggleTodo(input, 2);
    expect(result.map((t) => t.id)).toEqual([1, 2]);
    expect(result[1].completed).toBe(true);
  });

  it('id non trovato -> copia invariata', () => {
    const input = [todo(1, 'A')];
    const result = toggleTodo(input, 999);

    expect(result).toEqual(input);
    expect(result).not.toBe(input);
  });

  it('input non array -> []', () => {
    expect(toggleTodo(undefined, 1)).toEqual([]);
  });
});

describe('deleteTodo', () => {
  it('rimuove il todo con l’id indicato senza mutare l’originale', () => {
    const input = [todo(1, 'A'), todo(2, 'B'), todo(3, 'C')];
    const snapshot = input.slice();
    const result = deleteTodo(input, 2);

    expect(result).toEqual([todo(1, 'A'), todo(3, 'C')]);
    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
  });

  it('id non trovato -> copia invariata', () => {
    const input = [todo(1, 'A')];
    const result = deleteTodo(input, 999);

    expect(result).toEqual(input);
    expect(result).not.toBe(input);
  });

  it('input non array -> []', () => {
    expect(deleteTodo('x', 1)).toEqual([]);
  });
});

describe('editTodo', () => {
  it('aggiorna il testo con trim e non muta l’originale', () => {
    const input = [todo(1, 'vecchio'), todo(2, 'altro', true)];
    const snapshot = input.map((t) => ({ ...t }));
    const result = editTodo(input, 1, '  nuovo testo  ');

    expect(result).toEqual([todo(1, 'nuovo testo'), todo(2, 'altro', true)]);
    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
    expect(result[0]).not.toBe(input[0]);
  });

  it.each([
    ['stringa vuota', ''],
    ['solo spazi', '   '],
    ['null', null],
    ['numero', 123]
  ])('testo non valido (%s) annulla la modifica', (_label, text) => {
    const input = [todo(1, 'originale')];
    const result = editTodo(input, 1, text);

    expect(result).toEqual(input);
    expect(result).not.toBe(input);
    expect(result[0]).toBe(input[0]);
  });

  it('id non trovato -> copia invariata', () => {
    const input = [todo(1, 'A')];
    const result = editTodo(input, 999, 'nuovo');

    expect(result).toEqual(input);
    expect(result).not.toBe(input);
  });

  it('input non array -> []', () => {
    expect(editTodo(null, 1, 'x')).toEqual([]);
  });
});

describe('moveTodo', () => {
  it('sposta un elemento in avanti e indietro senza mutare l’input', () => {
    const input = [todo(1, 'A'), todo(2, 'B'), todo(3, 'C')];
    const snapshot = input.slice();

    expect(moveTodo(input, 0, 2).map((t) => t.id)).toEqual([2, 3, 1]);
    expect(moveTodo(input, 2, 0).map((t) => t.id)).toEqual([3, 1, 2]);
    expect(input).toEqual(snapshot);
  });

  it.each([
    ['stesso indice', 1, 1, [1, 2, 3]],
    ['fromIndex negativo', -1, 0, [1, 2, 3]],
    ['fromIndex fuori range', 3, 0, [1, 2, 3]],
    ['fromIndex non intero', 1.5, 0, [1, 2, 3]],
    ['toIndex negativo -> clamp a 0', 2, -5, [3, 1, 2]],
    ['toIndex oltre fine -> clamp in coda', 0, 99, [2, 3, 1]],
    ['toIndex non finito -> no-op', 0, NaN, [1, 2, 3]]
  ])('%s', (_label, from, to, expectedIds) => {
    const input = [todo(1, 'A'), todo(2, 'B'), todo(3, 'C')];
    const result = moveTodo(input, from, to);

    expect(result.map((t) => t.id)).toEqual(expectedIds);
    expect(result).not.toBe(input);
  });

  it('input non array -> []', () => {
    expect(moveTodo(null, 0, 1)).toEqual([]);
  });
});

describe('moveTodoById', () => {
  it('sposta il todo con l’id dato alla posizione richiesta', () => {
    const input = [todo(1, 'A'), todo(2, 'B'), todo(3, 'C')];
    const result = moveTodoById(input, 3, 0);

    expect(result.map((t) => t.id)).toEqual([3, 1, 2]);
    expect(input.map((t) => t.id)).toEqual([1, 2, 3]);
  });

  it('id non trovato -> copia invariata', () => {
    const input = [todo(1, 'A')];
    const result = moveTodoById(input, 999, 0);

    expect(result).toEqual(input);
    expect(result).not.toBe(input);
  });

  it('input non array -> []', () => {
    expect(moveTodoById(undefined, 1, 0)).toEqual([]);
  });
});

describe('moveTodoByOffset', () => {
  const mixed = () => [
    todo(1, 'A', false),
    todo(2, 'B', false),
    todo(3, 'C', false),
    todo(4, 'D', true),
    todo(5, 'E', true)
  ];

  it('sposta verso il basso tra gli attivi ignorando i completati', () => {
    const input = mixed();
    const snapshot = input.slice();
    const result = moveTodoByOffset(input, 1, 1);

    expect(result.map((t) => t.id)).toEqual([2, 1, 3, 4, 5]);
    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
  });

  it('sposta verso l’alto tra gli attivi', () => {
    const result = moveTodoByOffset(mixed(), 3, -1);
    expect(result.map((t) => t.id)).toEqual([1, 3, 2, 4, 5]);
  });

  it('sposta tra i completati mantenendoli nel loro gruppo', () => {
    const result = moveTodoByOffset(mixed(), 5, -1);
    expect(result.map((t) => t.id)).toEqual([1, 2, 3, 5, 4]);
  });

  it('non attraversa il confine tra attivi e completati di default', () => {
    const input = mixed();
    const result = moveTodoByOffset(input, 3, 1);
    expect(result.map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
    expect(result).not.toBe(input);
  });

  it('rispetta i bordi del gruppo (primo attivo su, ultimo attivo giù)', () => {
    const input = mixed();
    expect(moveTodoByOffset(input, 1, -1).map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
    expect(moveTodoByOffset(input, 3, 1).map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
    expect(moveTodoByOffset(input, 4, -1).map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
    expect(moveTodoByOffset(input, 5, 1).map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('con includeCompleted=true attraversa anche il confine di completamento', () => {
    const result = moveTodoByOffset(mixed(), 3, 1, { includeCompleted: true });
    expect(result.map((t) => t.id)).toEqual([1, 2, 4, 3, 5]);
  });

  it('gestisce array con completati intervallati preservando i gruppi', () => {
    const input = [todo(1, 'A'), todo(2, 'X', true), todo(3, 'B')];
    const result = moveTodoByOffset(input, 1, 1);
    const sorted = sortTodos(result);
    expect(sorted.filter((t) => !t.completed).map((t) => t.id)).toEqual([3, 1]);
    expect(sorted.filter((t) => t.completed).map((t) => t.id)).toEqual([2]);
  });

  it('offset 0 o id non trovato -> copia invariata', () => {
    const input = mixed();
    expect(moveTodoByOffset(input, 1, 0)).toEqual(input);
    expect(moveTodoByOffset(input, 1, 0)).not.toBe(input);
    expect(moveTodoByOffset(input, 999, 1)).toEqual(input);
  });

  it('input non array -> []', () => {
    expect(moveTodoByOffset(null, 1, 1)).toEqual([]);
  });
});

describe('splitByCompletion', () => {
  it('separa attivi e completati mantenendo l’ordine stabile', () => {
    const a = todo(1, 'A', true);
    const b = todo(2, 'B', false);
    const c = todo(3, 'C', true);
    const d = todo(4, 'D', false);
    const input = [a, b, c, d];
    const result = splitByCompletion(input);

    expect(result.active).toEqual([b, d]);
    expect(result.completed).toEqual([a, c]);
    expect(input).toEqual([a, b, c, d]);
  });

  it('gestisce array vuoto e input non array', () => {
    expect(splitByCompletion([])).toEqual({ active: [], completed: [] });
    expect(splitByCompletion(null)).toEqual({ active: [], completed: [] });
  });
});

describe('getEmptyStateModel', () => {
  it('restituisce i testi attesi e una nuova istanza ogni volta', () => {
    const model = getEmptyStateModel();
    expect(model).toEqual({
      title: 'Nessun to-do',
      hint: 'Aggiungi il primo to-do: comparirà qui in elenco.',
      actionLabel: 'Aggiungi il primo to-do'
    });
    expect(getEmptyStateModel()).not.toBe(model);
  });
});

describe('countByCompletion', () => {
  it('conta totale, attivi e completati', () => {
    expect(countByCompletion([todo(1, 'A'), todo(2, 'B', true), todo(3, 'C', true)]))
      .toEqual({ total: 3, active: 1, completed: 2 });
  });

  it('array vuoto e input non array -> zeri', () => {
    expect(countByCompletion([])).toEqual({ total: 0, active: 0, completed: 0 });
    expect(countByCompletion(undefined)).toEqual({ total: 0, active: 0, completed: 0 });
  });
});
