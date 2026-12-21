#!/usr/bin/env node
// Verifica end-to-end Fase 2: service worker coordinatore, cache provider,
// meteo/stocks da cache SW, RSS diretto, migrazione token OAuth in session.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { PROJECT_ROOT, FIXED_TIME_ISO, launchExtension } from './harness/extension.mjs';

const fixture = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'baseline-storage.json'), 'utf8'));
const weatherData = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'tests', 'fixtures', 'phase2', 'weather-forecast.json'), 'utf8'));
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
            AAPL: {
                price: 210.5,
                change: ((210.5 - 205) / 205) * 100,
                closes: [200, 202, 205, 208, 210.5],
                name: 'Apple Inc.',
                type: 'stock'
            }
        }
    })
});

const spotifyFixture = Object.assign({}, fixture, {
    spotify_enabled: 'true',
    spotify_access_token: 'legacy-spotify-token',
    spotify_expires_at: '4102444800000'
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
    await ext.openDashboard({ seed: fixture });

    await check('service worker ping ok e alarm registrato', async () => {
        const ping = await page.evaluate(() => new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'APP_PING' }, (response) => {
                resolve({ response, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : null });
            });
        }));
        assert.equal(ping.error, null);
        assert.equal(ping.response && ping.response.ok, true);
        assert.equal(ping.response.version, '2.0.0');

        const alarm = await waitFor(async () => page.evaluate(() => new Promise((resolve) => {
            chrome.alarms.get('newtab-provider-sync', (item) => resolve(item || null));
        })));
        assert.equal(alarm.name, 'newtab-provider-sync');
    });

    await check('APP_SYNC_NOW risponde dal service worker con provider disabilitati', async () => {
        const response = await page.evaluate(() => new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'APP_SYNC_NOW' }, (res) => {
                resolve({ res, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : null });
            });
        }));
        assert.equal(response.error, null);
        assert.equal(response.res && response.res.ok, true);
        assert.equal(response.res.summary.weather, 'skip');
        assert.equal(response.res.summary.stocks, 'skip');
    });

    await check('RSS diretto: feed parsato senza rss2json', async () => {
        await page.waitForSelector('#rss-news-list .rss-item', { state: 'attached', timeout: 8000 });
        const info = await page.evaluate(() => {
            const items = Array.from(document.querySelectorAll('#rss-news-list .rss-item')).map((el) => ({
                title: el.querySelector('.rss-item-title')?.textContent || '',
                href: el.getAttribute('href') || ''
            }));
            return { count: items.length, items };
        });
        assert.equal(info.count, 3);
        assert.ok(info.items.some((it) => it.title.includes('Palermo')));
        assert.ok(info.items.some((it) => it.href === 'https://www.ansa.it/notizie/3'), 'link CDATA non risolto');
        const requested = ext.externalRequests.map((r) => r.url);
        assert.ok(requested.some((url) => url.startsWith('https://www.ansa.it/')), 'feed diretto non richiesto');
        assert.equal(requested.some((url) => url.includes('rss2json')), false, 'rss2json ancora usato');
    });

    await check('meteo e stocks da cache SW senza fetch di rete', async () => {
        const beforeRequests = ext.externalRequests.length;
        await ext.seedStorage(providerFixture);
        await ext.waitForAppReady();
        await page.waitForFunction(() => {
            const h = document.querySelector('.current-weather h2');
            return h && h.textContent.includes('Palermo');
        }, null, { timeout: 8000 });
        await page.waitForSelector('#stocks-list .stock-item', { timeout: 8000 });

        const info = await page.evaluate(() => {
            const city = document.querySelector('.current-weather h2');
            const currentIcon = document.querySelector('.current-weather .current-icon');
            const hourlyIcons = Array.from(document.querySelectorAll('#hourly img')).map((img) => img.getAttribute('src'));
            const priceEls = Array.from(document.querySelectorAll('#stocks-list .stock-price')).map((el) => el.textContent);
            const changeEls = Array.from(document.querySelectorAll('#stocks-list .stock-change')).map((el) => el.textContent);
            const status = document.getElementById('weather-status');
            return {
                city: city ? city.textContent : '',
                currentIcon: currentIcon ? currentIcon.getAttribute('src') : '',
                hourlyIcons,
                priceEls,
                changeEls,
                stockCount: document.querySelectorAll('#stocks-list .stock-item').length,
                weatherStatusHidden: status ? status.hidden : true
            };
        });

        assert.ok(info.city.includes('(cache)'), `header meteo inatteso: ${info.city}`);
        assert.ok(info.currentIcon.startsWith('images/weather/'), `icona non locale: ${info.currentIcon}`);
        assert.ok(info.hourlyIcons.every((src) => src && src.startsWith('images/weather/')), 'icona oraria non locale');
        assert.equal(info.stockCount, 4);
        assert.ok(info.priceEls.some((p) => p.includes('65.000')), 'prezzo BTC mancante');
        assert.ok(info.priceEls.some((p) => p.includes('210.50')), 'prezzo AAPL mancante');
        assert.ok(info.changeEls.some((c) => c.includes('+1.50%')), 'variazione BTC mancante');
        assert.equal(info.weatherStatusHidden, true);

        const newRequests = ext.externalRequests.slice(beforeRequests).map((r) => r.url);
        const providerFetches = newRequests.filter((url) =>
            url.includes('openweathermap.org') || url.includes('coingecko.com') || url.includes('finance.yahoo.com')
        );
        assert.deepEqual(providerFetches, [], `fetch provider inattesi con cache fresca: ${providerFetches.join(', ')}`);
    });

    await check('service worker aggiorna cache stale di meteo e stocks via scheduler', async () => {
        const staleFixture = Object.assign({}, providerFixture, {
            weather_full_cache: JSON.stringify({
                ts: cacheTs - 60 * 60 * 1000,
                lat: '38.100470',
                lon: '13.353646',
                data: weatherData
            }),
            stocks_cache: JSON.stringify({ ts: cacheTs - 60 * 60 * 1000, prices: {} })
        });
        const beforeRequests = ext.externalRequests.length;
        await ext.seedStorage(staleFixture);
        await ext.waitForAppReady();
        const response = await page.evaluate(() => new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'APP_SYNC_NOW' }, (res) => {
                resolve({ res, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : null });
            });
        }));
        assert.equal(response.error, null);
        assert.equal(response.res && response.res.ok, true);
        assert.equal(response.res.summary.weather, 'ok');
        assert.equal(response.res.summary.stocks, 'ok');

        const caches = await waitFor(async () => page.evaluate(async (staleTs) => {
            const raw = await chrome.storage.local.get(['weather_full_cache', 'stocks_cache']);
            const weather = JSON.parse(raw.weather_full_cache || '{}');
            const stocks = JSON.parse(raw.stocks_cache || '{}');
            if (weather.ts > staleTs && stocks.ts > staleTs
                && stocks.prices && stocks.prices.BTC && stocks.prices.AAPL) {
                return { weather, stocks };
            }
            return null;
        }, cacheTs - 60 * 60 * 1000), { timeout: 6000 });
        assert.ok(caches.weather.data && Array.isArray(caches.weather.data.list));
        assert.equal(caches.stocks.prices.BTC.price, 65000);
        assert.equal(caches.stocks.prices.AAPL.price, 210.5);

        const newRequests = ext.externalRequests.slice(beforeRequests).map((r) => r.url);
        assert.ok(newRequests.some((url) => url.includes('api.openweathermap.org')));
        assert.ok(newRequests.some((url) => url.includes('api.coingecko.com')));
        assert.ok(newRequests.some((url) => url.includes('query1.finance.yahoo.com')));

        await page.waitForFunction(() => {
            const h = document.querySelector('.current-weather h2');
            const items = document.querySelectorAll('#stocks-list .stock-item');
            return h && h.textContent.includes('Palermo') && items.length >= 3;
        }, null, { timeout: 6000 });
    });

    await check('migrazione token Spotify legacy da storage locale a session', async () => {
        await ext.seedStorage(spotifyFixture);
        await ext.waitForAppReady();
        const migrated = await waitFor(async () => page.evaluate(async () => {
            const sessionData = await chrome.storage.session.get(['spotify_access_token', 'spotify_expires_at']);
            const localData = await chrome.storage.local.get(['spotify_access_token', 'spotify_expires_at']);
            return (sessionData.spotify_access_token === 'legacy-spotify-token'
                && localData.spotify_access_token === undefined) ? { sessionData, localData } : null;
        }), { timeout: 6000 });
        assert.equal(migrated.sessionData.spotify_access_token, 'legacy-spotify-token');
        assert.equal(migrated.localData.spotify_access_token, undefined);

        await waitFor(async () => page.evaluate(() => {
            const player = document.getElementById('spotify-player-content');
            return player && getComputedStyle(player).display !== 'none';
        }), { timeout: 6000 });
    });

    await check('nessun errore console/page', async () => {
        assert.deepEqual(ext.consoleErrors, []);
        assert.deepEqual(ext.pageErrors, []);
    });
} catch (err) {
    console.error('[verify-phase2] errore imprevisto:', err && err.stack ? err.stack : err);
    results.push({ name: 'esecuzione', ok: false, error: String(err) });
} finally {
    if (ext) await ext.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n[verify-phase2] ${results.length - failed.length}/${results.length} controlli superati`);
process.exit(failed.length === 0 ? 0 : 1);
