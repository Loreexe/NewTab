#!/usr/bin/env node
// Verifica end-to-end Fase 4: redesign To-Do (CRUD, inline edit, tastiera, drag base, collasso, empty).
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { PROJECT_ROOT, launchExtension } from './harness/extension.mjs';

const fixture = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'baseline-storage.json'), 'utf8'));
const dense = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase4', 'todos-dense.json'), 'utf8'));
const empty = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase4', 'todos-empty.json'), 'utf8'));

const denseFixture = Object.assign({}, fixture, {
    todos: JSON.stringify(dense),
    'todo-sidebar-width': '240px'
});
const emptyFixture = Object.assign({}, fixture, {
    todos: JSON.stringify(empty),
    'todo-sidebar-width': '240px'
});

const results = [];
function check(name, fn) {
    return Promise.resolve().then(fn).then(() => {
        results.push({ name, ok: true });
        console.log(`  ✓ ${name}`);
    }).catch((err) => {
        results.push({ name, ok: false, error: err.message });
        console.error(`  ✗ ${name}: ${err.message}`);
    });
}

async function waitFor(fn, { timeout = 5000, interval = 100 } = {}) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        const value = await fn();
        if (value) return value;
        await new Promise((resolve) => setTimeout(resolve, interval));
    }
    throw new Error('timeout attesa condizione');
}

let ext = null;

try {
    ext = await launchExtension({ viewport: { width: 1440, height: 900 } });
    const { page } = ext;
    await ext.openDashboard({ seed: denseFixture });
    await page.waitForSelector('#todoList .todo-item', { timeout: 8000 });

    await check('lista densa 30 voci, completati ordinati in fondo, sidebar espansa', async () => {
        const info = await page.evaluate(() => {
            const items = Array.from(document.querySelectorAll('#todoList .todo-item'));
            return {
                count: items.length,
                completed: items.map((el) => el.classList.contains('completed')),
                collapsed: document.getElementById('sidebar')?.classList.contains('is-collapsed'),
                width: Math.round(document.getElementById('sidebar')?.getBoundingClientRect().width || 0),
                ariaExpanded: document.getElementById('toggleButton')?.getAttribute('aria-expanded'),
                emptyHidden: document.getElementById('emptyMessage')?.hidden
            };
        });
        assert.equal(info.count, 30);
        assert.equal(info.completed[0], false);
        assert.equal(info.completed[info.completed.length - 1], true);
        assert.equal(info.collapsed, false);
        assert.ok(info.width >= 230, `larghezza sidebar inattesa: ${info.width}`);
        assert.equal(info.ariaExpanded, 'true');
        assert.equal(info.emptyHidden, true);
    });

    await check('aggiunta todo: trim, persistenza, focus mantenuto', async () => {
        await page.fill('#todoInput', '  Nuovo todo E2E Fase 4  ');
        await page.press('#todoInput', 'Enter');
        await waitFor(async () => page.evaluate(() => {
            const items = Array.from(document.querySelectorAll('#todoList .todo-item .todo-text'));
            return items.some((el) => el.textContent === 'Nuovo todo E2E Fase 4');
        }));
        const state = await page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['todos']);
            const list = JSON.parse(raw.todos || '[]');
            return {
                saved: list.some((t) => t.text === 'Nuovo todo E2E Fase 4'),
                inputValue: document.getElementById('todoInput')?.value,
                activeId: document.activeElement?.id
            };
        });
        assert.equal(state.saved, true);
        assert.equal(state.inputValue, '');
        assert.equal(state.activeId, 'todoInput');
    });

    await check('toggle completamento: classe completed, checkbox checked, persistenza', async () => {
        const firstItem = page.locator('#todoList .todo-item').first();
        const id = await firstItem.getAttribute('data-id');
        await firstItem.locator('.ui-checkbox').click();
        await waitFor(async () => page.evaluate((todoId) => {
            const item = document.querySelector(`.todo-item[data-id="${todoId}"]`);
            return item && item.classList.contains('completed');
        }, id));
        const state = await page.evaluate(async (todoId) => {
            const raw = await chrome.storage.local.get(['todos']);
            const list = JSON.parse(raw.todos || '[]');
            const saved = list.find((t) => String(t.id) === String(todoId));
            return { completed: saved ? saved.completed : null };
        }, id);
        assert.equal(state.completed, true);
    });

    await check('modifica inline: Invio conferma, Esc annulla', async () => {
        const target = page.locator('#todoList .todo-item', { hasText: 'Nuovo todo E2E Fase 4' }).first();
        await target.hover();
        await target.locator('.todo-edit-btn').click();
        await page.waitForSelector('.todo-item.is-editing .todo-edit-input', { timeout: 3000 });
        await page.fill('.todo-item.is-editing .todo-edit-input', 'Todo modificato E2E');
        await page.press('.todo-item.is-editing .todo-edit-input', 'Enter');
        await waitFor(async () => page.evaluate(() => {
            return Array.from(document.querySelectorAll('#todoList .todo-text')).some((el) => el.textContent === 'Todo modificato E2E');
        }));
        // Esc annulla
        const edited = page.locator('#todoList .todo-item', { hasText: 'Todo modificato E2E' }).first();
        await edited.hover();
        await edited.locator('.todo-edit-btn').click();
        await page.waitForSelector('.todo-item.is-editing .todo-edit-input', { timeout: 3000 });
        await page.fill('.todo-item.is-editing .todo-edit-input', 'Da annullare');
        await page.press('.todo-item.is-editing .todo-edit-input', 'Escape');
        await waitFor(async () => page.evaluate(() => {
            return Array.from(document.querySelectorAll('#todoList .todo-text')).some((el) => el.textContent === 'Todo modificato E2E');
        }));
        const saved = await page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['todos']);
            const list = JSON.parse(raw.todos || '[]');
            return list.map((t) => t.text);
        });
        assert.ok(saved.includes('Todo modificato E2E'));
        assert.equal(saved.includes('Da annullare'), false);
    });

    await check('Alt+ArrowDown riordina nel gruppo e annuncia posizione', async () => {
        const before = await page.evaluate(() => Array.from(document.querySelectorAll('.todo-item:not(.completed)')).map((el) => el.dataset.id));
        const firstActive = page.locator('#todoList .todo-item:not(.completed)').first();
        const id = await firstActive.getAttribute('data-id');
        await firstActive.locator('.todo-checkbox').focus();
        await page.keyboard.press('Alt+ArrowDown');
        await waitFor(async () => page.evaluate((todoId) => {
            const ids = Array.from(document.querySelectorAll('.todo-item:not(.completed)')).map((el) => el.dataset.id);
            return ids.indexOf(String(todoId)) === 1;
        }, id));
        const after = await page.evaluate(() => ({
            ids: Array.from(document.querySelectorAll('.todo-item:not(.completed)')).map((el) => el.dataset.id),
            live: document.querySelector('[aria-live="polite"]')?.textContent || ''
        }));
        assert.notDeepEqual(before.slice(0, 2), after.ids.slice(0, 2));
        assert.equal(after.ids[1], String(id));
        assert.ok(after.live.toLowerCase().includes('posizione'), `live region inattesa: ${after.live}`);
    });

    await check('eliminazione immediata con persistenza', async () => {
        const target = page.locator('#todoList .todo-item', { hasText: 'Todo modificato E2E' }).first();
        await target.hover();
        await target.locator('.todo-delete-btn').click();
        await waitFor(async () => page.evaluate(() => {
            return !Array.from(document.querySelectorAll('#todoList .todo-text')).some((el) => el.textContent === 'Todo modificato E2E');
        }));
        const saved = await page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['todos']);
            return JSON.parse(raw.todos || '[]').some((t) => t.text === 'Todo modificato E2E');
        });
        assert.equal(saved, false);
    });

    await check('collasso/espansione sidebar con rail e ARIA', async () => {
        await page.click('#toggleButton');
        await waitFor(async () => page.evaluate(() => {
            const sb = document.getElementById('sidebar');
            return sb && sb.classList.contains('is-collapsed') && sb.getBoundingClientRect().width <= 40;
        }));
        const collapsed = await page.evaluate(() => ({
            expanded: document.getElementById('toggleButton')?.getAttribute('aria-expanded'),
            label: document.getElementById('toggleButton')?.getAttribute('aria-label'),
            resizerVisible: getComputedStyle(document.getElementById('resizer-todo')).display !== 'none'
        }));
        assert.equal(collapsed.expanded, 'false');
        assert.ok((collapsed.label || '').toLowerCase().includes('espandi'));
        assert.equal(collapsed.resizerVisible, false);

        await page.click('#toggleButton');
        await waitFor(async () => page.evaluate(() => {
            const sb = document.getElementById('sidebar');
            return sb && !sb.classList.contains('is-collapsed') && sb.getBoundingClientRect().width >= 200;
        }));
        const expanded = await page.evaluate(() => ({
            expanded: document.getElementById('toggleButton')?.getAttribute('aria-expanded'),
            label: document.getElementById('toggleButton')?.getAttribute('aria-label')
        }));
        assert.equal(expanded.expanded, 'true');
        assert.ok((expanded.label || '').toLowerCase().includes('collassa'));
    });

    await check('stato vuoto: empty state visibile e azione focalizza input', async () => {
        await ext.seedStorage(emptyFixture);
        await ext.waitForAppReady();
        const info = await page.evaluate(() => ({
            count: document.querySelectorAll('#todoList .todo-item').length,
            emptyHidden: document.getElementById('emptyMessage')?.hidden,
            title: document.querySelector('#emptyMessage .ui-empty-state__title')?.textContent || ''
        }));
        assert.equal(info.count, 0);
        assert.equal(info.emptyHidden, false);
        assert.ok(info.title.includes('Nessun to-do'));
        await page.click('#emptyMessage .ui-empty-state__action');
        const activeId = await page.evaluate(() => document.activeElement?.id);
        assert.equal(activeId, 'todoInput');
    });

    await check('nessun errore console/page', async () => {
        assert.deepEqual(ext.consoleErrors, []);
        assert.deepEqual(ext.pageErrors, []);
    });
} catch (err) {
    console.error('[verify-phase4] errore imprevisto:', err && err.stack ? err.stack : err);
    results.push({ name: 'esecuzione', ok: false, error: String(err) });
} finally {
    if (ext) await ext.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n[verify-phase4] ${results.length - failed.length}/${results.length} controlli superati`);
process.exit(failed.length === 0 ? 0 : 1);
