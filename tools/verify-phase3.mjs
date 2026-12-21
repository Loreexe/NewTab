#!/usr/bin/env node
// Verifica end-to-end Fase 3: redesign Calendario (viste, layout, dialog, CRUD locale, a11y base).
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { PROJECT_ROOT, launchExtension } from './harness/extension.mjs';

const fixture = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'baseline-storage.json'), 'utf8'));
const dense = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase3', 'events-dense.json'), 'utf8'));
const empty = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase3', 'events-empty.json'), 'utf8'));

const denseFixture = Object.assign({}, fixture, {
    calendar_local_events: JSON.stringify(dense),
    calendar_active_ids: '["local"]',
    calendar_current_view: 'week'
});
const emptyFixture = Object.assign({}, fixture, {
    calendar_local_events: JSON.stringify(empty),
    calendar_active_ids: '["local"]',
    calendar_current_view: 'day'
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

let ext = null;

try {
    ext = await launchExtension({ viewport: { width: 1440, height: 900 } });
    const { page } = ext;
    await ext.openDashboard({ seed: denseFixture });
    await page.waitForSelector('#calendar-view-container .cal-week .cal-event', { timeout: 8000 });

    await check('vista settimana: header, griglia 24 ore, eventi sovrapposti/all-day/multi', async () => {
        const info = await page.evaluate(() => ({
            hourRows: document.querySelectorAll('.cal-time-gutter .cal-hour-row').length,
            dayHeads: document.querySelectorAll('.cal-day-header .cal-day-head').length,
            events: document.querySelectorAll('#calendar-view-container .cal-event').length,
            allDayEvents: document.querySelectorAll('#calendar-view-container .cal-event--all-day').length,
            shortEvents: document.querySelectorAll('#calendar-view-container .cal-event--short').length,
            nowLine: document.querySelectorAll('.cal-now-line').length,
            title: document.getElementById('calendar-title')?.textContent || '',
            activeView: document.querySelector('.view-switch')?.getAttribute('data-active-view')
        }));
        assert.equal(info.hourRows, 24);
        assert.equal(info.dayHeads, 7);
        assert.ok(info.events >= 15, `eventi settimana insufficienti: ${info.events}`);
        assert.ok(info.allDayEvents >= 2);
        assert.ok(info.shortEvents >= 2);
        assert.equal(info.nowLine, 1);
        assert.equal(info.activeView, 'week');
        assert.ok(info.title.length > 3);
    });

    await check('cambio vista Giorno/Mese aggiorna aria-checked e data-active-view', async () => {
        await page.click('.view-btn[data-view="month"]');
        await page.waitForSelector('.cal-month-grid .cal-month-cell', { timeout: 4000 });
        const month = await page.evaluate(() => ({
            activeView: document.querySelector('.view-switch')?.getAttribute('data-active-view'),
            checked: document.querySelector('.view-btn[data-view="month"]')?.getAttribute('aria-checked'),
            cells: document.querySelectorAll('.cal-month-grid .cal-month-cell').length,
            pills: document.querySelectorAll('.cal-month-cell .cal-event--month').length
        }));
        assert.equal(month.activeView, 'month');
        assert.equal(month.checked, 'true');
        assert.equal(month.cells, 42);
        assert.ok(month.pills > 5);

        await page.click('.view-btn[data-view="day"]');
        await page.waitForSelector('.cal-day .cal-day-col', { timeout: 4000 });
        const day = await page.evaluate(() => ({
            activeView: document.querySelector('.view-switch')?.getAttribute('data-active-view'),
            dayHeads: document.querySelectorAll('.cal-day-header .cal-day-head').length,
            cols: document.querySelectorAll('.cal-time-grid .cal-day-col').length
        }));
        assert.equal(day.activeView, 'day');
        assert.equal(day.dayHeads, 1);
        assert.equal(day.cols, 1);

        await page.click('.view-btn[data-view="week"]');
        await page.waitForSelector('.cal-week', { timeout: 4000 });
    });

    await check('dialog nativo nuovo evento: apertura, focus, validazione, creazione locale', async () => {
        await page.click('#calendar-add-btn');
        await page.waitForFunction(() => document.getElementById('event-modal')?.open === true);
        const focused = await page.evaluate(() => document.activeElement?.id);
        assert.equal(focused, 'event-title');

        await page.fill('#event-title', 'Evento E2E Fase 3');
        await page.fill('#event-start-date', '2026-03-11');
        await page.fill('#event-start-time', '16:00');
        await page.fill('#event-end-date', '2026-03-11');
        await page.fill('#event-end-time', '15:00'); // errato: fine < inizio
        await page.click('#event-form button[type="submit"]');
        await page.waitForTimeout(150);
        const invalid = await page.evaluate(() => {
            const endTime = document.getElementById('event-end-time');
            const error = document.getElementById('event-end-time-error');
            return {
                open: document.getElementById('event-modal')?.open,
                ariaInvalid: endTime?.getAttribute('aria-invalid'),
                errorHidden: error ? error.hidden : null,
                activeId: document.activeElement?.id
            };
        });
        assert.equal(invalid.open, true);
        assert.equal(invalid.ariaInvalid, 'true');
        assert.equal(invalid.errorHidden, false);
        assert.equal(invalid.activeId, 'event-end-time');

        await page.fill('#event-end-time', '17:00');
        await page.click('#event-form button[type="submit"]');
        await page.waitForFunction(() => document.getElementById('event-modal')?.open === false);
        await page.waitForFunction(() => {
            const labels = Array.from(document.querySelectorAll('.cal-event')).map((el) => el.getAttribute('aria-label') || el.textContent || '');
            return labels.some((txt) => txt.includes('Evento E2E Fase 3'));
        }, null, { timeout: 5000 });
        const persisted = await page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['calendar_local_events']);
            const list = JSON.parse(raw.calendar_local_events || '[]');
            return list.find((evt) => evt.summary === 'Evento E2E Fase 3') || null;
        });
        assert.ok(persisted);
        // Le date locali vengono salvate come ISO UTC (Europe/Rome = UTC+1 a marzo).
        assert.equal(new Date(persisted.start.dateTime).getTime(), Date.parse('2026-03-11T15:00:00Z'));
        assert.equal(new Date(persisted.end.dateTime).getTime(), Date.parse('2026-03-11T16:00:00Z'));
    });

    await check('dettaglio evento e cancellazione locale', async () => {
        // Apre il dettaglio dell'evento appena creato (vista settimana)
        const target = page.locator('.cal-event', { hasText: 'Evento E2E Fase 3' }).first();
        await target.click();
        await page.waitForFunction(() => document.getElementById('event-detail-modal')?.open === true);
        const detail = await page.evaluate(() => ({
            title: document.getElementById('event-detail-title')?.textContent || '',
            activeId: document.activeElement?.id,
            colorVar: document.getElementById('event-detail-modal')?.style.getPropertyValue('--event-color') || ''
        }));
        assert.ok(detail.title.includes('Evento E2E Fase 3'));
        assert.equal(detail.activeId, 'event-detail-title');
        assert.ok(detail.colorVar.length > 0);

        page.once('dialog', (dialog) => dialog.accept());
        await page.click('#event-delete-btn');
        await page.waitForFunction(() => document.getElementById('event-detail-modal')?.open === false);
        const removed = await page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['calendar_local_events']);
            const list = JSON.parse(raw.calendar_local_events || '[]');
            return list.some((evt) => evt.summary === 'Evento E2E Fase 3');
        });
        assert.equal(removed, false);
    });

    await check('dropdown calendari: apertura, aria-expanded, Esc chiude e ripristina focus', async () => {
        await page.click('#calendar-toggle-dropdown');
        const open = await page.evaluate(() => ({
            expanded: document.getElementById('calendar-toggle-dropdown')?.getAttribute('aria-expanded'),
            hidden: document.getElementById('calendar-dropdown-list')?.hidden
        }));
        assert.equal(open.expanded, 'true');
        assert.equal(open.hidden, false);
        await page.keyboard.press('Escape');
        const closed = await page.evaluate(() => ({
            expanded: document.getElementById('calendar-toggle-dropdown')?.getAttribute('aria-expanded'),
            hidden: document.getElementById('calendar-dropdown-list')?.hidden,
            activeId: document.activeElement?.id
        }));
        assert.equal(closed.expanded, 'false');
        assert.equal(closed.hidden, true);
        assert.equal(closed.activeId, 'calendar-toggle-dropdown');
    });

    await check('stato vuoto giorno: hint visibile e griglia cliccabile', async () => {
        await ext.seedStorage(emptyFixture);
        await ext.waitForAppReady();
        const info = await page.evaluate(() => ({
            dayView: Boolean(document.querySelector('.cal-day')),
            hint: Boolean(document.querySelector('.cal-empty-hint')),
            cols: document.querySelectorAll('.cal-day-col').length
        }));
        assert.equal(info.dayView, true);
        assert.equal(info.cols, 1);
        assert.ok(info.hint, 'hint .cal-empty-hint mancante');
    });

    await check('nessun errore console/page', async () => {
        assert.deepEqual(ext.consoleErrors, []);
        assert.deepEqual(ext.pageErrors, []);
    });
} catch (err) {
    console.error('[verify-phase3] errore imprevisto:', err && err.stack ? err.stack : err);
    results.push({ name: 'esecuzione', ok: false, error: String(err) });
} finally {
    if (ext) await ext.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n[verify-phase3] ${results.length - failed.length}/${results.length} controlli superati`);
process.exit(failed.length === 0 ? 0 : 1);
