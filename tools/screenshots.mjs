#!/usr/bin/env node
// Genera screenshot baseline della dashboard nella cartella artifacts/visual/phase-0/.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECT_ROOT, SRC_DIR, FIXED_TIME_ISO, launchExtension } from './harness/extension.mjs';

const FIXTURE_PATH = path.join(PROJECT_ROOT, 'tests', 'fixtures', 'baseline-storage.json');
const PHASE = process.env.VISUAL_PHASE || 'phase-1';
const EXT_DIR = process.env.VISUAL_EXT_DIR || SRC_DIR;
const OUT_DIR = path.join(PROJECT_ROOT, 'artifacts', 'visual', PHASE);
const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 }
];

const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));
fs.mkdirSync(OUT_DIR, { recursive: true });

let ext = null;
let exitCode = 0;

try {
  console.log(`[visual] fixture: ${path.relative(PROJECT_ROOT, FIXTURE_PATH)}`);
  console.log(`[visual] data fissata: ${FIXED_TIME_ISO} (Europe/Rome)`);

  ext = await launchExtension({
    extDir: EXT_DIR,
    headless: process.env.NEWTAB_HEADLESS !== 'false',
    viewport: VIEWPORTS[0]
  });
  console.log(`[visual] chromium: ${ext.executablePath}`);
  console.log(`[visual] extension id: ${ext.extensionId}`);

  const { page } = ext;
  await ext.openDashboard({ seed: fixture });

  // Sanity check: la dashboard ha renderizzato To-Do e Calendario con la fixture.
  await page.waitForSelector('.todo-item', { timeout: 10000 });
  await page.waitForSelector('.cal-event', { timeout: 10000 });

  const generated = [];

  async function captureFullPage(fileName) {
    const filePath = path.join(OUT_DIR, fileName);
    await page.screenshot({ path: filePath, fullPage: true, animations: 'disabled' });
    generated.push(filePath);
  }

  async function captureLocator(selector, fileName) {
    const filePath = path.join(OUT_DIR, fileName);
    await page.locator(selector).screenshot({ path: filePath, animations: 'disabled' });
    generated.push(filePath);
  }

  // 1. Dashboard baseline ai tre viewport richiesti.
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(350);
    await captureFullPage(`dashboard-${viewport.width}x${viewport.height}.png`);
  }

  // 2. Stato del widget Todo espanso (di default in index.html parte collassato con classe .open).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);
  const todoSidebar = page.locator('#sidebar');
  const isCollapsed = await todoSidebar.evaluate((el) => el.classList.contains('open'));
  if (isCollapsed) {
    await page.locator('#toggleButton').click();
    await page.waitForTimeout(500);
  }
  await captureFullPage('todo-expanded-1440x900.png');
  await captureLocator('#sidebar', 'todo-widget-1440x900.png');

  // 3. Tab Calendario (tab centrale attiva di default, click esplicito per verificarla).
  const calendarTabBtn = page.locator('.central-tab[data-tab-id="calendar"]');
  if (await calendarTabBtn.count()) {
    await calendarTabBtn.click();
    await page.waitForTimeout(600);
  }
  await captureFullPage('calendar-tab-1440x900.png');
  await captureLocator('#tab-panel-calendar', 'calendar-panel-1440x900.png');

  // 3b. Fase 2: stato provider popolato da cache SW (meteo + stocks, nessuna rete).
  if (PHASE === 'phase-2') {
    const weatherPath = path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase2', 'weather-forecast.json');
    if (fs.existsSync(weatherPath)) {
      const weatherData = JSON.parse(fs.readFileSync(weatherPath, 'utf8'));
      const cacheTs = Date.parse(FIXED_TIME_ISO);
      const providerFixture = Object.assign({}, fixture, {
        weather_enabled: 'true',
        weather_api_key: 'test-weather-key',
        weather_lat: '38.100470',
        weather_lon: '13.353646',
        weather_full_cache: JSON.stringify({
          ts: cacheTs,
          lat: '38.100470',
          lon: '13.353646',
          data: weatherData
        }),
        stocks_enabled: 'true',
        stocks_cache: JSON.stringify({
          ts: cacheTs,
          prices: {
            BTC: { price: 65000, change: 1.5, type: 'crypto' },
            ETH: { price: 3200, change: -0.8, type: 'crypto' },
            AAPL: { price: 210.5, change: 2.68, closes: [200, 202, 205, 208, 210.5], name: 'Apple Inc.', type: 'stock' }
          }
        })
      });
      await ext.seedStorage(providerFixture);
      await ext.waitForAppReady();
      await page.waitForFunction(() => {
        const h = document.querySelector('.current-weather h2');
        return h && h.textContent.includes('Palermo');
      }, null, { timeout: 8000 });
      await page.waitForSelector('#stocks-list .stock-item', { timeout: 8000 });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(250);
      await captureFullPage('providers-cache-1440x900.png');
      await captureLocator('#weather-section', 'weather-cached-1440x900.png');
      await captureLocator('#stocks-section', 'stocks-cached-1440x900.png');
    }
  }

  // 3c. Fase 3: matrice calendario v2 (dense/empty, viste, larghezze contenitore, dialog).
  if (PHASE === 'phase-3') {
    const densePath = path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase3', 'events-dense.json');
    const emptyPath = path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase3', 'events-empty.json');
    if (fs.existsSync(densePath)) {
      const dense = JSON.parse(fs.readFileSync(densePath, 'utf8'));
      const empty = fs.existsSync(emptyPath) ? JSON.parse(fs.readFileSync(emptyPath, 'utf8')) : [];
      const setCalendarWidth = async (width) => {
        await page.evaluate((w) => {
          const hide = (sel) => {
            const el = document.querySelector(sel);
            if (el) el.style.display = 'none';
          };
          hide('#col-sinistra');
          hide('#resizer-left');
          hide('#sidebar-right-container');
          hide('#resizer-right');
          hide('#sidebar');
          hide('#resizer-todo');
          const centro = document.querySelector('.centro');
          if (centro) {
            centro.style.flex = '0 0 auto';
            centro.style.width = `${w}px`;
            centro.style.maxWidth = `${w}px`;
            centro.style.minWidth = '0';
          }
          const main = document.querySelector('.main');
          if (main) main.style.justifyContent = 'flex-start';
        }, width);
        await page.waitForTimeout(250);
      };

      await ext.seedStorage(Object.assign({}, fixture, {
        calendar_local_events: JSON.stringify(dense),
        calendar_active_ids: '["local"]',
        calendar_current_view: 'week'
      }));
      await ext.waitForAppReady();
      await page.waitForSelector('#calendar-view-container .cal-week .cal-event', { timeout: 8000 });

      for (const width of [480, 320, 200]) {
        await setCalendarWidth(width);
        await captureLocator('#calendar-app-container', `calendar-week-dense-${width}.png`);
      }

      await setCalendarWidth(480);
      await page.click('.view-btn[data-view="month"]');
      await page.waitForSelector('.cal-month-grid', { timeout: 4000 });
      for (const width of [480, 320, 200]) {
        await setCalendarWidth(width);
        await captureLocator('#calendar-app-container', `calendar-month-dense-${width}.png`);
      }

      await setCalendarWidth(480);
      await page.click('.view-btn[data-view="day"]');
      await page.waitForSelector('.cal-day', { timeout: 4000 });
      for (const width of [480, 200]) {
        await setCalendarWidth(width);
        await captureLocator('#calendar-app-container', `calendar-day-dense-${width}.png`);
      }

      // Dialog nuovo evento a viewport intero (top layer) con larghezza normale e stretta.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.click('.view-btn[data-view="week"]');
      await page.waitForSelector('.cal-week', { timeout: 4000 });
      await page.click('#calendar-add-btn');
      await page.waitForFunction(() => document.getElementById('event-modal')?.open === true);
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(OUT_DIR, 'calendar-event-dialog-1440x900.png'), animations: 'disabled' });
      generated.push(path.join(OUT_DIR, 'calendar-event-dialog-1440x900.png'));
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.getElementById('event-modal')?.open === false);

      // Stato vuoto in vista giorno.
      await ext.seedStorage(Object.assign({}, fixture, {
        calendar_local_events: JSON.stringify(empty),
        calendar_active_ids: '["local"]',
        calendar_current_view: 'day'
      }));
      await ext.waitForAppReady();
      await setCalendarWidth(480);
      await captureLocator('#calendar-app-container', 'calendar-day-empty-480.png');
    }
  }

  // 3d. Fase 4: stati To-Do (denso, vuoto, rail collassata).
  if (PHASE === 'phase-4') {
    const densePath = path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase4', 'todos-dense.json');
    const emptyPath = path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase4', 'todos-empty.json');
    if (fs.existsSync(densePath)) {
      const dense = JSON.parse(fs.readFileSync(densePath, 'utf8'));
      const empty = fs.existsSync(emptyPath) ? JSON.parse(fs.readFileSync(emptyPath, 'utf8')) : [];
      await ext.seedStorage(Object.assign({}, fixture, {
        todos: JSON.stringify(dense),
        'todo-sidebar-width': '240px'
      }));
      await ext.waitForAppReady();
      await page.waitForSelector('#todoList .todo-item', { timeout: 8000 });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(250);
      await captureFullPage('dashboard-todo-dense-1440x900.png');
      await captureLocator('#sidebar', 'todo-dense-240.png');

      // Rail collassata
      await page.click('#toggleButton');
      await page.waitForTimeout(350);
      await captureLocator('#sidebar', 'todo-collapsed-rail.png');
      await page.click('#toggleButton');
      await page.waitForTimeout(350);

      // Vuoto
      await ext.seedStorage(Object.assign({}, fixture, {
        todos: JSON.stringify(empty),
        'todo-sidebar-width': '240px'
      }));
      await ext.waitForAppReady();
      await page.waitForTimeout(250);
      await captureLocator('#sidebar', 'todo-empty-240.png');
    }
  }

  // 3e. Fase 6: chat in modalità Agente (senza permessi schede, stato iniziale).
  if (PHASE === 'phase-6') {
    await ext.seedStorage(Object.assign({}, fixture, {
      chat_enabled: 'true',
      agent_mode_enabled: 'true',
      chat_provider: 'openai',
      chat_model: 'gpt-4o-mini',
      chat_endpoint: 'https://api.openai.com/v1',
      chat_api_key: 'test-api-key'
    }));
    await ext.waitForAppReady();
    await page.waitForSelector('#ai-chat-agent-toggle', { timeout: 8000 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(250);
    await captureFullPage('dashboard-agent-mode-1440x900.png');
    await captureLocator('#chat-section', 'chat-agent-mode.png');
  }

  // 4. Anteprima statica design system (se presente per la fase corrente).
  const previews = [];
  if (PHASE === 'phase-1') {
    previews.push({ file: 'docs/rewrite/ui-preview.html', out: 'design-system-preview.png' });
  }
  if (PHASE === 'phase-2') {
    previews.push({ file: 'docs/rewrite/ui-states-preview.html', out: 'states-preview.png' });
  }
  if (PHASE === 'phase-4') {
    previews.push({ file: 'docs/rewrite/todo-v2-mockup.html', out: 'todo-v2-mockup.png' });
  }
  if (PHASE === 'phase-6') {
    previews.push({ file: 'docs/rewrite/agent-v2-mockup.html', out: 'agent-v2-mockup.png' });
  }
  for (const preview of previews) {
    const previewPath = path.join(PROJECT_ROOT, preview.file);
    if (!fs.existsSync(previewPath)) continue;
    const previewPage = await ext.context.newPage();
    await previewPage.setViewportSize({ width: 1280, height: 900 });
    await previewPage.goto(pathToFileURL(previewPath).href, { waitUntil: 'load' });
    await previewPage.waitForTimeout(250);
    const filePath = path.join(OUT_DIR, preview.out);
    await previewPage.screenshot({ path: filePath, fullPage: true, animations: 'disabled' });
    generated.push(filePath);
    await previewPage.close();
  }

  console.log('\n[visual] Screenshot generati:');
  for (const filePath of generated) {
    console.log(`  - ${path.relative(PROJECT_ROOT, filePath)}`);
  }
  console.log(`\n[visual] Totale file: ${generated.length}`);

  console.log(`[visual] Richieste esterne intercettate: ${ext.externalRequests.length}`);
  if (ext.consoleErrors.length > 0) {
    console.warn(`[visual] Console errors (${ext.consoleErrors.length}):`);
    for (const item of ext.consoleErrors) console.warn(`  - ${item.text}`);
  } else {
    console.log('[visual] Console errors: 0');
  }
  if (ext.pageErrors.length > 0) {
    console.warn(`[visual] Page errors (${ext.pageErrors.length}):`);
    for (const item of ext.pageErrors) console.warn(`  - ${item.message}`);
  } else {
    console.log('[visual] Page errors: 0');
  }
} catch (err) {
  console.error('[visual] ERRORE:', err && err.stack ? err.stack : err);
  exitCode = 1;
} finally {
  if (ext) await ext.close();
}

process.exit(exitCode);
