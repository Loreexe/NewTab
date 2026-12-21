#!/usr/bin/env node
// Verifica end-to-end Fase 1: ES modules, store tipizzato, settings generati,
// service worker ping, backup v2 export e import backup v1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { PROJECT_ROOT, launchExtension } from './harness/extension.mjs';

const fixture = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'baseline-storage.json'), 'utf8'));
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
const tempFiles = [];

try {
    ext = await launchExtension({ viewport: { width: 1440, height: 900 } });
    const { page } = ext;
    await ext.openDashboard({ seed: fixture });

    await check('app pronta in ES modules (dataset.appReady)', async () => {
        assert.equal(await page.evaluate(() => document.documentElement.dataset.appReady), 'true');
        const hasLegacyGlobals = await page.evaluate(() =>
            Boolean(window.AppStorage || window.CentralTabs || window.DinoGame || window.AdjustLayout)
        );
        assert.equal(hasLegacyGlobals, false, 'globali legacy ancora esposti');
    });

    await check('service worker risponde al ping', async () => {
        const res = await page.evaluate(() => new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'APP_PING' }, (response) => {
                resolve({ response, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : null });
            });
        }));
        assert.equal(res.error, null);
        assert.equal(res.response && res.response.ok, true);
        assert.equal(res.response.version, '2.0.0');
    });

    await check('settings generati dallo schema e presenti nel DOM', async () => {
        await page.click('#settings-btn');
        await page.waitForTimeout(200);
        const info = await page.evaluate(() => {
            const ids = [
                'settings-weather-enabled', 'settings-chat-enabled', 'settings-spotify-enabled',
                'settings-pomodoro-enabled', 'settings-tab-calendar-enabled', 'settings-tab-game-enabled',
                'settings-default-search-engine', 'settings-ai-search-enabled', 'export-settings-btn',
                'check-updates-btn'
            ];
            return {
                visible: getComputedStyle(document.getElementById('settings-modal')).display,
                missing: ids.filter((id) => !document.getElementById(id)),
                schemaFields: document.querySelectorAll('[data-schema-key]').length
            };
        });
        assert.equal(info.visible, 'flex');
        assert.deepEqual(info.missing, []);
        assert.ok(info.schemaFields >= 12);
    });

    await check('salvataggio impostazioni tipizzato + persistenza dopo reload', async () => {
        const setToggle = async (selector, checked) => {
            await page.evaluate(([sel, value]) => {
                const el = document.querySelector(sel);
                el.checked = value;
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }, [selector, checked]);
        };
        await page.click('.tab-btn[data-tab="tab-widgets"]');
        await setToggle('#settings-converter-enabled', true);
        await page.click('.tab-btn[data-tab="tab-searchbar"]');
        await page.selectOption('#settings-default-search-engine', 'bing');
        await setToggle('#settings-ai-search-enabled', false);
        const navigation = page.waitForNavigation({ waitUntil: 'load' }).catch(() => null);
        await page.click('#save-settings-btn');
        await navigation;
        await page.waitForLoadState('load');
        await ext.waitForAppReady();

        const state = await page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['converter_enabled', 'defaultSearchEngine', 'aiSearchEnabled']);
            const mod = await import(chrome.runtime.getURL('core/store.js'));
            const store = mod.getAppStore();
            return {
                raw,
                typed: {
                    converter: store.get('converter_enabled'),
                    engine: store.get('defaultSearchEngine'),
                    ai: store.get('aiSearchEnabled')
                },
                converterDisplay: getComputedStyle(document.getElementById('converter-section')).display
            };
        });
        assert.equal(state.raw.converter_enabled, 'true');
        assert.equal(state.raw.defaultSearchEngine, 'bing');
        assert.equal(state.raw.aiSearchEnabled, 'false');
        assert.equal(state.typed.converter, true);
        assert.equal(state.typed.engine, 'bing');
        assert.equal(state.typed.ai, false);
        assert.equal(state.converterDisplay, 'block');
    });

    let exportedBackup = null;
    await check('export backup v2: metadati, niente segreti/volatili, valori tipizzati', async () => {
        await page.click('#settings-btn');
        await page.waitForTimeout(150);
        await page.click('.tab-btn[data-tab="tab-backup"]');
        page.once('dialog', (dialog) => dialog.dismiss()); // Annulla = escludi segreti
        const [download] = await Promise.all([
            page.waitForEvent('download'),
            page.click('#export-settings-btn')
        ]);
        const backupPath = await download.path();
        exportedBackup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
        assert.equal(exportedBackup._meta.app, 'custom-new-tab');
        assert.equal(exportedBackup._meta.version, 2);
        assert.equal(exportedBackup._meta.schemaVersion, 2);
        assert.equal(exportedBackup._meta.secretsIncluded, false);
        assert.ok(exportedBackup.data && typeof exportedBackup.data === 'object');
        for (const forbidden of ['chat_api_key', 'gemini_api_key', 'weather_api_key', 'spotify_refresh_token', 'chat_history', 'weather_full_cache', 'version_check_cache']) {
            assert.equal(Object.prototype.hasOwnProperty.call(exportedBackup.data, forbidden), false, `chiave vietata nel backup: ${forbidden}`);
        }
        assert.equal(exportedBackup.data.converter_enabled, true);
        assert.equal(exportedBackup.data.defaultSearchEngine, 'bing');
        assert.ok(Array.isArray(exportedBackup.data.todos));
    });

    await check('import backup v1 legacy: applica chiavi valide senza azzerare le altre', async () => {
        const v1 = {
            _meta: { app: 'custom-new-tab', version: 1, exportedAt: '2026-01-01T00:00:00.000Z', secretsIncluded: false },
            todos: JSON.stringify([{ id: 1, text: 'Todo da backup v1', completed: false }]),
            defaultSearchEngine: 'duckduckgo',
            aiSearchEnabled: 'true',
            converter_enabled: 'false'
        };
        const importPath = path.join(os.tmpdir(), `newtab-import-v1-${Date.now()}.json`);
        fs.writeFileSync(importPath, JSON.stringify(v1));
        tempFiles.push(importPath);

        await page.setInputFiles('#import-settings-file', importPath);
        assert.equal(await page.isVisible('#import-settings-btn'), true);
        const dialogs = [];
        const onDialog = async (dialog) => {
            dialogs.push(dialog.type());
            await dialog.accept();
        };
        page.on('dialog', onDialog);
        try {
            await page.click('#import-settings-btn');
            await page.waitForTimeout(1200);
            await page.waitForLoadState('load');
            await ext.waitForAppReady();
            const state = await page.evaluate(async () => {
                const raw = await chrome.storage.local.get(['todos', 'defaultSearchEngine', 'aiSearchEnabled', 'converter_enabled', 'custom_links']);
                return raw;
            });
            assert.deepEqual(JSON.parse(state.todos), [{ id: 1, text: 'Todo da backup v1', completed: false }]);
            assert.equal(state.defaultSearchEngine, 'duckduckgo');
            assert.equal(state.aiSearchEnabled, 'true');
            assert.equal(state.converter_enabled, 'false');
            // chiave non presente nel backup: resta invariata
            assert.ok(typeof state.custom_links === 'string' && state.custom_links.length > 2);
            assert.ok(dialogs.includes('confirm'));
        } finally {
            page.off('dialog', onDialog);
        }
    });

    await check('nessun errore console/page durante il flusso', async () => {
        assert.deepEqual(ext.consoleErrors, []);
        assert.deepEqual(ext.pageErrors, []);
    });
} catch (err) {
    console.error('[verify-phase1] errore imprevisto:', err && err.stack ? err.stack : err);
    results.push({ name: 'esecuzione', ok: false, error: String(err) });
} finally {
    if (ext) await ext.close();
    for (const file of tempFiles) {
        try { fs.unlinkSync(file); } catch (_err) { /* ignore */ }
    }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n[verify-phase1] ${results.length - failed.length}/${results.length} controlli superati`);
process.exit(failed.length === 0 ? 0 : 1);
