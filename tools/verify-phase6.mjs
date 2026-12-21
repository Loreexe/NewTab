#!/usr/bin/env node
// Verifica end-to-end Fase 5/6: modalità agente chat, tool-calling mockato,
// card di conferma, modifica reale estensione (widget), toast undo.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { PROJECT_ROOT, launchExtension } from './harness/extension.mjs';

const fixture = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'baseline-storage.json'), 'utf8'));
const agentFixture = Object.assign({}, fixture, {
    chat_enabled: 'true',
    agent_mode_enabled: 'true',
    chat_provider: 'openai',
    chat_model: 'gpt-4o-mini',
    chat_endpoint: 'https://api.openai.com/v1',
    chat_api_key: 'test-api-key',
    weather_enabled: 'false'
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

async function waitFor(fn, { timeout = 8000, interval = 100 } = {}) {
    const start = Date.now();
    let lastError = null;
    while (Date.now() - start < timeout) {
        try {
            const value = await fn();
            if (value) return value;
        } catch (err) {
            lastError = err;
        }
        await new Promise((resolve) => setTimeout(resolve, interval));
    }
    throw lastError || new Error('timeout attesa condizione');
}

let ext = null;

try {
    ext = await launchExtension({ viewport: { width: 1440, height: 900 } });
    const { page } = ext;
    const requests = [];

    // Route dedicata al mock LLM (registrata dopo l'harness: ha precedenza).
    await ext.context.route('https://api.openai.com/v1/chat/completions', async (route) => {
        const req = route.request();
        let body;
        try { body = req.postDataJSON(); } catch (_err) { body = {}; }
        requests.push(body || {});
        const turn = requests.length;
        if (turn === 1) {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: null,
                            tool_calls: [{
                                id: 'call_widget_1',
                                type: 'function',
                                function: {
                                    name: 'widget_toggle',
                                    arguments: JSON.stringify({ id: 'weather', enabled: true })
                                }
                            }]
                        }
                    }]
                })
            });
            return;
        }
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                choices: [{ message: { role: 'assistant', content: 'Fatto: widget Meteo acceso.' } }]
            })
        });
    });

    await ext.openDashboard({ seed: agentFixture });
    await page.waitForSelector('#ai-chat-agent-toggle', { timeout: 8000 });

    await check('UI agente presente, modalità Agente persistita e attiva', async () => {
        const info = await page.evaluate(() => ({
            agentChat: document.querySelector('.ai-chat-container')?.classList.contains('agent-chat'),
            checked: document.querySelector('#ai-chat-mode-agent')?.getAttribute('aria-checked'),
            active: document.querySelector('#ai-chat-mode-agent')?.classList.contains('is-active'),
            placeholder: document.getElementById('ai-chat-input')?.getAttribute('placeholder') || '',
            attachVisible: Boolean(document.getElementById('agent-attach-tab')?.offsetParent),
            confirmHostLast: document.getElementById('ai-chat-messages')?.lastElementChild?.id === 'agent-confirm-host',
            cssLoaded: Array.from(document.styleSheets).some((s) => (s.href || '').includes('ui/agent.css'))
        }));
        assert.equal(info.agentChat, true);
        assert.equal(info.checked, 'true');
        assert.equal(info.active, true);
        assert.ok(info.placeholder.toLowerCase().includes('agente'));
        assert.equal(info.attachVisible, true);
        assert.equal(info.confirmHostLast, true);
        assert.equal(info.cssLoaded, true);
    });

    await check('invio messaggio agente: tool call mockata e card conferma PRIMA/DOPO', async () => {
        await page.fill('#ai-chat-input', 'Accendi il widget meteo');
        await page.click('#ai-chat-send-btn');
        await page.waitForSelector('.agent-confirm-card', { timeout: 8000 });
        assert.equal(requests.length, 1);
        assert.ok(Array.isArray(requests[0].tools) && requests[0].tools.length >= 15);
        assert.equal(requests[0].stream, false);

        const card = await page.evaluate(() => {
            const el = document.querySelector('.agent-confirm-card');
            const buttons = Array.from(el.querySelectorAll('.agent-confirm-card__actions button'));
            return {
                text: el.textContent,
                titleFocused: document.activeElement?.classList.contains('agent-confirm-card__title'),
                buttonOrder: buttons.map((b) => b.dataset.action),
                destructive: el.classList.contains('agent-confirm-card--destructive'),
                pendingId: el.getAttribute('data-action-id')
            };
        });
        assert.ok(card.text.includes('Widget Meteo') || card.text.toLowerCase().includes('meteo'));
        assert.ok(card.text.toLowerCase().includes('spento') && card.text.toLowerCase().includes('acceso'));
        assert.equal(card.titleFocused, true);
        assert.deepEqual(card.buttonOrder, ['cancel', 'confirm']);
        assert.equal(card.destructive, false);
        assert.ok(card.pendingId);

        // Prima della conferma lo store non è modificato
        const before = await page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['weather_enabled']);
            return raw.weather_enabled;
        });
        assert.equal(before, 'false');
    });

    await check('conferma azione: esegue widget_toggle, risposta finale, toast undo', async () => {
        await page.click('.agent-confirm-card__primary');
        await waitFor(async () => page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['weather_enabled']);
            return raw.weather_enabled === 'true';
        }));
        await waitFor(async () => page.evaluate(() => {
            const bubbles = Array.from(document.querySelectorAll('.ai-chat-ai-bubble'));
            return bubbles.some((b) => b.textContent.includes('Fatto: widget Meteo acceso.'));
        }), { timeout: 8000 });
        await page.waitForSelector('.agent-toast', { timeout: 5000 });

        const info = await page.evaluate(() => ({
            cardClass: document.querySelector('.agent-confirm-card')?.className || '',
            status: document.querySelector('.agent-confirm-card__status')?.textContent || '',
            toolDone: Boolean(document.querySelector('.agent-tool-card.is-done')),
            toastMessage: document.querySelector('.agent-toast__message')?.textContent || '',
            log: JSON.parse('[]')
        }));
        assert.ok(info.cardClass.includes('is-resolved'));
        assert.ok(info.status.toLowerCase().includes('confermata'));
        assert.equal(info.toolDone, true);
        assert.ok(info.toastMessage.length > 0);
        assert.equal(requests.length, 2);
        const toolMsg = (requests[1].messages || []).find((m) => m.role === 'tool');
        assert.ok(toolMsg, 'tool result non inviato al modello');
        assert.ok(String(toolMsg.content).includes('weather_enabled') || String(toolMsg.content).includes('ok'));
    });

    await check('undo dal toast: ripristina widget e aggiorna action log/stack', async () => {
        await page.click('.agent-toast__action');
        await waitFor(async () => page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['weather_enabled']);
            return raw.weather_enabled === 'false';
        }));
        const state = await page.evaluate(async () => {
            const raw = await chrome.storage.local.get(['agent_action_log', 'agent_undo_stack']);
            return {
                log: JSON.parse(raw.agent_action_log || '[]'),
                stack: JSON.parse(raw.agent_undo_stack || '[]')
            };
        });
        assert.ok(state.log.length >= 2);
        assert.ok(state.log.some((e) => e.status === 'undo'));
        assert.equal(state.stack.length, 0);
    });

    await check('toggle Chat/Agente da tastiera preserva bozza e nasconde barra contesto', async () => {
        await page.fill('#ai-chat-input', 'bozza non inviata');
        await page.focus('#ai-chat-mode-agent');
        await page.keyboard.press('ArrowLeft');
        const chat = await page.evaluate(() => ({
            chatChecked: document.querySelector('#ai-chat-mode-chat')?.getAttribute('aria-checked'),
            agentChecked: document.querySelector('#ai-chat-mode-agent')?.getAttribute('aria-checked'),
            placeholder: document.getElementById('ai-chat-input')?.getAttribute('placeholder') || '',
            value: document.getElementById('ai-chat-input')?.value || '',
            contextBarHidden: getComputedStyle(document.getElementById('agent-context-bar')).display === 'none'
                || document.getElementById('agent-context-bar').hidden,
            persisted: null
        }));
        assert.equal(chat.chatChecked, 'true');
        assert.equal(chat.agentChecked, 'false');
        assert.ok(chat.placeholder.toLowerCase().includes('messaggio') || chat.placeholder.toLowerCase().includes('scrivi'));
        assert.equal(chat.value, 'bozza non inviata');
        assert.equal(chat.contextBarHidden, true);

        const stored = await page.evaluate(async () => (await chrome.storage.local.get(['agent_mode_enabled'])).agent_mode_enabled);
        assert.equal(stored, 'false');

        await page.click('#ai-chat-mode-agent');
        const back = await page.evaluate(() => ({
            value: document.getElementById('ai-chat-input')?.value || '',
            agentChecked: document.querySelector('#ai-chat-mode-agent')?.getAttribute('aria-checked')
        }));
        assert.equal(back.value, 'bozza non inviata');
        assert.equal(back.agentChecked, 'true');
    });

    await check('nessun errore console/page', async () => {
        assert.deepEqual(ext.consoleErrors, []);
        assert.deepEqual(ext.pageErrors, []);
    });
} catch (err) {
    console.error('[verify-phase6] errore imprevisto:', err && err.stack ? err.stack : err);
    results.push({ name: 'esecuzione', ok: false, error: String(err) });
} finally {
    if (ext) await ext.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n[verify-phase6] ${results.length - failed.length}/${results.length} controlli superati`);
process.exit(failed.length === 0 ? 0 : 1);
