// Scheduler del service worker: aggiorna cache provider (meteo, stocks) con
// logica SWR e invia un tick di sincronizzazione per gli altri provider.
// Tutte le dipendenze sono iniettabili per i test.
import { getCacheEntry, isFresh } from '../core/cache.js';
import { fetchWeather, WEATHER_TTL_MS } from '../core/providers/weather.js';
import { fetchAllStocks, STOCK_TTL_MS } from '../core/providers/stocks.js';
import { getAppStore } from '../core/store.js';

export function createScheduler({
  store,
  fetchWeatherImpl = fetchWeather,
  fetchStocksImpl = fetchAllStocks,
  sendTick = () => {},
  sendCacheUpdated = () => {},
  now = Date.now,
  log = console
} = {}) {
  if (!store || typeof store.get !== 'function' || typeof store.set !== 'function') {
    throw new TypeError('createScheduler: store non valido (servono get e set)');
  }

  const nowFn = typeof now === 'function' ? now : () => Date.now();
  const logger = log || console;
  const warn = (...args) => {
    if (logger && typeof logger.warn === 'function') logger.warn(...args);
  };
  const safeGet = (key) => {
    try {
      return store.get(key);
    } catch (_err) {
      return undefined;
    }
  };
  const notify = async (payload) => {
    try {
      await sendCacheUpdated(payload);
    } catch (err) {
      warn('[scheduler] Notifica CACHE_UPDATED fallita:', err && err.message ? err.message : err);
    }
  };

  async function run({ force = false, reason = 'alarm' } = {}) {
    const summary = { weather: 'skip', stocks: 'skip', tickSent: false };
    const startedAt = nowFn();

    // ── Meteo ─────────────────────────────────────────────────────────────
    try {
      const weatherEnabled = safeGet('weather_enabled') === true;
      const apiKey = String(safeGet('weather_api_key') || '').trim();
      if (!weatherEnabled || !apiKey) {
        summary.weather = 'skip';
      } else {
        const lat = safeGet('weather_lat');
        const lon = safeGet('weather_lon');
        const cache = getCacheEntry(store, 'weather_full_cache');
        const locationChanged = Boolean(
          cache
          && cache.lat !== undefined
          && cache.lon !== undefined
          && (String(cache.lat) !== String(lat) || String(cache.lon) !== String(lon))
        );
        const fresh = !force && !locationChanged && isFresh(cache, WEATHER_TTL_MS, startedAt);
        if (fresh) {
          summary.weather = 'skip';
        } else {
          try {
            const data = await fetchWeatherImpl({ apiKey, lat, lon });
            const ts = nowFn();
            store.set('weather_full_cache', { ts, lat, lon, data });
            summary.weather = 'ok';
            await notify({ provider: 'weather', ts, lat, lon });
          } catch (err) {
            warn('[scheduler] Aggiornamento meteo fallito:', err && err.message ? err.message : err);
            summary.weather = 'error';
          }
        }
      }
    } catch (err) {
      warn('[scheduler] Errore imprevisto meteo:', err && err.message ? err.message : err);
      summary.weather = 'error';
    }

    // ── Stocks ────────────────────────────────────────────────────────────
    try {
      const stocksEnabled = safeGet('stocks_enabled') === true;
      if (!stocksEnabled) {
        summary.stocks = 'skip';
      } else {
        const cache = getCacheEntry(store, 'stocks_cache');
        const fresh = !force && isFresh(cache, STOCK_TTL_MS, startedAt);
        if (fresh) {
          summary.stocks = 'skip';
        } else {
          const storedAssets = safeGet('stocks_assets');
          const assets = Array.isArray(storedAssets) ? storedAssets : [];
          try {
            const result = await fetchStocksImpl(assets);
            const prices = result
              && result.prices
              && typeof result.prices === 'object'
              && !Array.isArray(result.prices)
              ? result.prices
              : {};
            const ts = nowFn();
            store.set('stocks_cache', { ts, prices });
            summary.stocks = 'ok';
            await notify({ provider: 'stocks', ts, symbols: Object.keys(prices) });
          } catch (err) {
            warn('[scheduler] Aggiornamento stocks fallito:', err && err.message ? err.message : err);
            summary.stocks = 'error';
          }
        }
      }
    } catch (err) {
      warn('[scheduler] Errore imprevisto stocks:', err && err.message ? err.message : err);
      summary.stocks = 'error';
    }

    // ── Tick provider (calendar/spotify) ──────────────────────────────────
    try {
      const tickResult = await sendTick({ providers: ['calendar', 'spotify'], reason });
      summary.tickSent = tickResult !== false;
    } catch (err) {
      warn('[scheduler] Invio tick fallito:', err && err.message ? err.message : err);
      summary.tickSent = false;
    }

    return summary;
  }

  return { run };
}

export function createDefaultScheduler({
  store,
  sendTick,
  sendCacheUpdated,
  now,
  log,
  fetchWeatherImpl = fetchWeather,
  fetchStocksImpl = fetchAllStocks
} = {}) {
  return createScheduler({
    store: store || getAppStore(),
    fetchWeatherImpl,
    fetchStocksImpl,
    sendTick,
    sendCacheUpdated,
    now,
    log
  });
}
