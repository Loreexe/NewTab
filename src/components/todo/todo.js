import { AppStorage } from '../../shared/storage.js';
import { getAppStore } from '../../core/store.js';
import { AppIcons } from '../../shared/icons.js';
import {
    normalizeTodos,
    sortTodos,
    addTodo,
    toggleTodo,
    deleteTodo,
    editTodo,
    moveTodoById,
    moveTodoByOffset,
    getEmptyStateModel
} from './todo-model.js';

AppStorage.ready(() => {
    const store = getAppStore();
    const todoForm = document.getElementById('todoForm');
    const todoInput = document.getElementById('todoInput');
    const todoList = document.getElementById('todoList');
    const emptyMessage = document.getElementById('emptyMessage');
    if (!todoForm || !todoInput || !todoList || !emptyMessage) return;

    const todoNotice = document.querySelector('.todo-notice');
    const retryButton = todoNotice ? todoNotice.querySelector('.ui-notice-action') : null;
    const emptyTitle = emptyMessage.querySelector('.ui-empty-state__title');
    const emptyText = emptyMessage.querySelector('.ui-empty-state__text');
    const emptyAction = emptyMessage.querySelector('.ui-empty-state__action');

    function ensureLiveRegion() {
        let region = document.querySelector('.todo-live-region');
        if (region) return region;
        region = document.createElement('div');
        region.className = 'sr-only todo-live-region';
        region.setAttribute('aria-live', 'polite');
        region.setAttribute('aria-atomic', 'true');
        const container = document.querySelector('.todo-container')
            || document.querySelector('.sidebarcalendario')
            || document.body;
        container.appendChild(region);
        return region;
    }

    const liveRegion = ensureLiveRegion();
    let todos = sortTodos(normalizeTodos(store.get('todos')));
    let editingId = null;
    let dragState = null;
    let dragFromInteractive = false;

    function announce(message) {
        liveRegion.textContent = message;
    }

    function createIcon(name) {
        const template = document.createElement('template');
        template.innerHTML = AppIcons.getSvg(name, { width: 16, height: 16 });
        const svg = template.content.querySelector('svg');
        if (!svg) return null;
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        return svg;
    }

    function getItemId(li) {
        if (!li || !li.dataset || !li.dataset.id) return null;
        const id = Number(li.dataset.id);
        return Number.isFinite(id) ? id : null;
    }

    function findTodo(id) {
        return todos.find(todo => todo.id === id);
    }

    function getTodoItem(id) {
        for (const item of todoList.children) {
            if (item.classList && item.classList.contains('todo-item') && item.dataset.id === String(id)) {
                return item;
            }
        }
        return null;
    }

    function showSaveError() {
        if (todoNotice) todoNotice.hidden = false;
    }

    function hideSaveError() {
        if (todoNotice) todoNotice.hidden = true;
    }

    function saveTodos() {
        try {
            store.set('todos', todos);
            hideSaveError();
            return true;
        } catch (err) {
            console.warn('[Todo] Salvataggio non riuscito:', err);
            showSaveError();
            return false;
        }
    }

    function updateEmptyMessage() {
        const model = getEmptyStateModel();
        if (emptyTitle) emptyTitle.textContent = model.title;
        if (emptyText) emptyText.textContent = model.hint;
        if (emptyAction) emptyAction.textContent = model.actionLabel;
        emptyMessage.hidden = todos.length > 0;
    }

    function createTodoElement(todo) {
        const li = document.createElement('li');
        li.className = todo.completed ? 'todo-item completed' : 'todo-item';
        li.dataset.id = String(todo.id);
        li.draggable = true;

        const handle = document.createElement('span');
        handle.className = 'todo-drag-handle';
        handle.setAttribute('aria-hidden', 'true');
        const dragIcon = createIcon('drag');
        if (dragIcon) handle.appendChild(dragIcon);

        const label = document.createElement('label');
        label.className = 'ui-checkbox';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'ui-checkbox__input todo-checkbox';
        checkbox.checked = Boolean(todo.completed);
        checkbox.setAttribute('aria-label', `${todo.completed ? 'Segna come da completare' : 'Segna come completato'}: ${todo.text}`);

        const box = document.createElement('span');
        box.className = 'ui-checkbox__box';
        box.setAttribute('aria-hidden', 'true');

        label.append(checkbox, box);

        const text = document.createElement('span');
        text.className = 'todo-text';
        text.textContent = todo.text;

        const actions = document.createElement('span');
        actions.className = 'todo-actions';

        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.className = 'todo-edit-btn';
        editButton.setAttribute('aria-label', `Modifica: ${todo.text}`);
        editButton.title = 'Modifica';
        const editIcon = createIcon('editMode');
        if (editIcon) editButton.appendChild(editIcon);

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'todo-delete-btn';
        deleteButton.setAttribute('aria-label', `Elimina: ${todo.text}`);
        deleteButton.title = 'Elimina';
        const deleteIcon = createIcon('trash');
        if (deleteIcon) deleteButton.appendChild(deleteIcon);

        actions.append(editButton, deleteButton);
        li.append(handle, label, text, actions);
        return li;
    }

    function prefersReducedMotion() {
        return typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function capturePositions() {
        const positions = new Map();
        for (const item of todoList.children) {
            if (!item.classList.contains('todo-item')) continue;
            const id = item.dataset.id;
            if (id) positions.set(id, item.getBoundingClientRect());
        }
        return positions;
    }

    function animateReorder(oldPositions) {
        if (prefersReducedMotion() || oldPositions.size === 0) return;
        for (const item of todoList.children) {
            if (!item.classList.contains('todo-item')) continue;
            const oldRect = oldPositions.get(item.dataset.id);
            if (!oldRect) continue;
            const newRect = item.getBoundingClientRect();
            const deltaY = oldRect.top - newRect.top;
            if (Math.abs(deltaY) < 0.5) continue;
            if (typeof item.animate === 'function') {
                item.animate(
                    [{ transform: `translateY(${deltaY}px)` }, { transform: 'translateY(0)' }],
                    { duration: 180, easing: 'ease-out' }
                );
            }
        }
    }

    function restoreFocus(focus) {
        if (!focus) return;
        if (focus.id !== undefined && focus.id !== null) {
            const item = getTodoItem(focus.id);
            if (item) {
                const target = focus.selector ? item.querySelector(focus.selector) : null;
                const fallback = item.querySelector('.todo-checkbox, .todo-edit-btn, .todo-delete-btn');
                const focusTarget = target || fallback;
                if (focusTarget) {
                    focusTarget.focus();
                    return;
                }
            }
        }
        if (focus.fallbackInput) todoInput.focus();
    }

    function renderTodos(focus = null) {
        const oldPositions = capturePositions();
        todos = sortTodos(todos);
        const fragment = document.createDocumentFragment();
        for (const todo of todos) {
            fragment.appendChild(createTodoElement(todo));
        }
        todoList.replaceChildren(fragment);
        updateEmptyMessage();
        if (focus) restoreFocus(focus);
        animateReorder(oldPositions);
    }

    function cleanupEditing(li) {
        if (!li) return;
        const input = li.querySelector('.todo-edit-input');
        if (input) input.remove();
        li.classList.remove('is-editing');
        li.draggable = true;
        const liId = getItemId(li);
        if (editingId !== null && liId === editingId) editingId = null;
    }

    function startEditing(li, todo) {
        if (!li || li.classList.contains('is-editing')) return;

        const existing = todoList.querySelector('.todo-item.is-editing');
        if (existing && existing !== li) cleanupEditing(existing);

        const textSpan = li.querySelector('.todo-text');
        if (!textSpan) return;

        editingId = todo.id;
        li.classList.add('is-editing');
        li.draggable = false;

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'todo-edit-input';
        input.value = todo.text;
        input.setAttribute('aria-label', 'Modifica to-do');
        textSpan.parentNode.insertBefore(input, textSpan);

        let finished = false;
        const finish = (commit) => {
            if (finished) return;
            finished = true;
            if (commit) {
                const value = input.value;
                cleanupEditing(li);
                todos = sortTodos(editTodo(todos, todo.id, value));
                saveTodos();
                renderTodos({ id: todo.id, selector: '.todo-edit-btn' });
            } else {
                cleanupEditing(li);
                const editButton = li.querySelector('.todo-edit-btn') || li.querySelector('.todo-checkbox');
                if (editButton) editButton.focus();
            }
        };

        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                finish(true);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                finish(false);
            } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                event.stopPropagation();
            }
        });
        input.addEventListener('blur', () => finish(true));

        input.focus();
        input.select();
    }

    function clearDropIndicators() {
        todoList.querySelectorAll('.is-drop-before, .is-drop-after').forEach((item) => {
            item.classList.remove('is-drop-before', 'is-drop-after');
        });
    }

    function cleanupDrag() {
        if (dragState && dragState.sourceLi) {
            dragState.sourceLi.classList.remove('is-dragging');
        }
        clearDropIndicators();
        dragState = null;
        dragFromInteractive = false;
    }

    todoForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const rawText = todoInput.value;
        if (!rawText.trim()) return;

        let next;
        try {
            next = addTodo(todos, rawText);
        } catch (_err) {
            return;
        }

        todos = sortTodos(next);
        saveTodos();
        renderTodos();
        todoInput.value = '';
        todoInput.focus();
    });

    todoList.addEventListener('change', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const checkbox = target.closest('.todo-checkbox');
        if (!checkbox) return;
        const li = checkbox.closest('.todo-item');
        const id = getItemId(li);
        if (id === null || !findTodo(id)) return;

        todos = sortTodos(toggleTodo(todos, id));
        saveTodos();
        renderTodos({ id, selector: '.todo-checkbox' });
    });

    todoList.addEventListener('click', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;

        const editButton = target.closest('.todo-edit-btn');
        if (editButton) {
            const li = editButton.closest('.todo-item');
            const id = getItemId(li);
            if (id === null) return;
            const todo = findTodo(id);
            if (!todo) return;
            startEditing(li, todo);
            return;
        }

        const deleteButton = target.closest('.todo-delete-btn');
        if (deleteButton) {
            const li = deleteButton.closest('.todo-item');
            const id = getItemId(li);
            if (id === null) return;
            const current = sortTodos(todos);
            const index = current.findIndex(todo => todo.id === id);
            if (index === -1) return;

            const remaining = sortTodos(deleteTodo(current, id));
            const nextFocusId = remaining.length > 0
                ? remaining[Math.min(index, remaining.length - 1)].id
                : null;
            todos = remaining;
            saveTodos();
            renderTodos(nextFocusId !== null
                ? { id: nextFocusId, selector: '.todo-edit-btn' }
                : { fallbackInput: true });
        }
    });

    todoList.addEventListener('dblclick', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const textSpan = target.closest('.todo-text');
        if (!textSpan) return;
        const li = textSpan.closest('.todo-item');
        if (!li || li.classList.contains('is-editing')) return;
        const id = getItemId(li);
        if (id === null) return;
        const todo = findTodo(id);
        if (!todo) return;
        event.preventDefault();
        startEditing(li, todo);
    });

    todoList.addEventListener('keydown', (event) => {
        if (!event.altKey) return;
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest('.todo-edit-input')) return;
        const li = target.closest('.todo-item');
        if (!li || li.classList.contains('is-editing')) return;
        const id = getItemId(li);
        if (id === null) return;

        const current = sortTodos(todos);
        if (!current.some(todo => todo.id === id)) return;
        event.preventDefault();

        let selector = '.todo-checkbox';
        if (target.closest('.todo-edit-btn')) selector = '.todo-edit-btn';
        else if (target.closest('.todo-delete-btn')) selector = '.todo-delete-btn';

        const offset = event.key === 'ArrowUp' ? -1 : 1;
        const moved = moveTodoByOffset(current, id, offset, { includeCompleted: false });
        const changed = moved.some((todo, index) => todo.id !== current[index].id);
        if (changed) {
            todos = sortTodos(moved);
            saveTodos();
            renderTodos({ id, selector });
        }
        const newIndex = todos.findIndex(todo => todo.id === id);
        if (newIndex !== -1) {
            announce(`Posizione ${newIndex + 1} di ${todos.length}`);
        }
    });

    todoList.addEventListener('pointerdown', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) {
            dragFromInteractive = false;
            return;
        }
        dragFromInteractive = Boolean(
            target.closest('button, input, label, .todo-actions, .todo-edit-input')
        );
    });

    todoList.addEventListener('pointerup', () => {
        if (!dragState) dragFromInteractive = false;
    });

    todoList.addEventListener('dragstart', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const li = target.closest('.todo-item');
        if (!li || dragFromInteractive || li.classList.contains('is-editing')) {
            event.preventDefault();
            return;
        }
        const id = getItemId(li);
        if (id === null || !findTodo(id)) {
            event.preventDefault();
            return;
        }
        dragState = { id, sourceLi: li, targetId: null, placement: null, targetLi: null };
        li.classList.add('is-dragging');
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', String(id));
        }
    });

    todoList.addEventListener('dragover', (event) => {
        if (!dragState) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        const li = target.closest('.todo-item');
        if (!li) return;

        const targetId = getItemId(li);
        if (targetId === null || targetId === dragState.id) {
            clearDropIndicators();
            dragState.targetId = null;
            dragState.placement = null;
            dragState.targetLi = null;
            return;
        }

        const sourceTodo = findTodo(dragState.id);
        const targetTodo = findTodo(targetId);
        if (!sourceTodo || !targetTodo
            || Boolean(sourceTodo.completed) !== Boolean(targetTodo.completed)) {
            clearDropIndicators();
            dragState.targetId = null;
            dragState.placement = null;
            dragState.targetLi = null;
            return;
        }

        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';

        const rect = li.getBoundingClientRect();
        const placement = event.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
        clearDropIndicators();
        li.classList.add(placement === 'after' ? 'is-drop-after' : 'is-drop-before');
        dragState.targetId = targetId;
        dragState.placement = placement;
        dragState.targetLi = li;
    });

    todoList.addEventListener('dragleave', (event) => {
        if (!dragState) return;
        const related = event.relatedTarget;
        if (!related || !todoList.contains(related)) {
            clearDropIndicators();
            dragState.targetId = null;
            dragState.placement = null;
            dragState.targetLi = null;
        }
    });

    todoList.addEventListener('drop', (event) => {
        if (!dragState) return;
        event.preventDefault();

        const sourceId = dragState.id;
        let targetId = dragState.targetId;
        let placement = dragState.placement;
        const target = event.target;
        if (target instanceof Element) {
            const li = target.closest('.todo-item');
            if (li && (targetId === null || placement === null)) {
                const liId = getItemId(li);
                if (liId !== null && liId !== sourceId) {
                    const rect = li.getBoundingClientRect();
                    targetId = liId;
                    placement = event.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
                }
            }
        }

        const sourceTodo = findTodo(sourceId);
        const targetTodo = targetId !== null ? findTodo(targetId) : null;
        const sameGroup = sourceTodo && targetTodo
            && Boolean(sourceTodo.completed) === Boolean(targetTodo.completed);

        if (sameGroup && placement) {
            const current = sortTodos(todos);
            const fromIndex = current.findIndex(todo => todo.id === sourceId);
            const targetIndex = current.findIndex(todo => todo.id === targetId);
            if (fromIndex !== -1 && targetIndex !== -1) {
                const targetRemainingIndex = targetIndex - (fromIndex < targetIndex ? 1 : 0);
                const toIndex = targetRemainingIndex + (placement === 'after' ? 1 : 0);
                const next = sortTodos(moveTodoById(current, sourceId, toIndex));
                const changed = next.some((todo, index) => todo.id !== current[index].id);
                if (changed) {
                    todos = next;
                    saveTodos();
                    cleanupDrag();
                    renderTodos({ id: sourceId, selector: '.todo-edit-btn' });
                    return;
                }
            }
        }
        cleanupDrag();
    });

    todoList.addEventListener('dragend', () => {
        cleanupDrag();
    });

    if (retryButton) {
        retryButton.addEventListener('click', () => {
            saveTodos();
        });
    }

    if (emptyAction) {
        emptyAction.addEventListener('click', () => {
            todoInput.focus();
        });
    }

    renderTodos();
});
