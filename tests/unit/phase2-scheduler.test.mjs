import { describe, it, expect, vi } from 'vitest';
import { createScheduler } from '../../src/background/scheduler.js';
import { WEATHER_TTL_MS } from '../../src/core/providers/weather.js';
import { STOCK_TTL_MS } from '../../src/core/providers/stocks.js';
import { MESSAGE_TYPES } from '../../src/core/messages.js';

const NOW = 1_000_000_000;

function createStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get(key) {
      return map.has(key) ? map.get(key) : null;
    },
    set(key, value) {
      map.set(key, value);
      return value;
    }
  };
}

function createSchedulerWith(store, overrides = {}) {
  const fetchWeatherImpl = overrides.fetchWeatherImpl || vi.fn(async () => ({ list: [{ dt: 1 }] }));
  const fetchStocksImpl = overrides.fetchStocksImpl || vi.fn(async () => ({
    prices: { BTC: { price: 1, change: 2, changePercent: 2, type: 'crypto' } }
  }));
  const sendTick = overrides.sendTick || vi.fn(async () => true);
  const sendCacheUpdated = overrides.sendCacheUpdated || vi.fn(async () => {});
  const log = overrides.log || { warn: vi.fn() };
  const scheduler = createScheduler({
    store,
    fetchWeatherImpl,
    fetchStocksImpl,
    sendTick,
    sendCacheUpdated,
    now: () => NOW,
    log
  });
  return { scheduler, fetchWeatherImpl, fetchStocksImpl, sendTick, sendCacheUpdated, log };
}

describe('scheduler service worker', () => {
  it('salta i provider disabilitati ma invia sempre il tick', async () => {
    const store = createStore({ weather_enabled: false, stocks_enabled: false });
    const { scheduler, fetchWeatherImpl, fetchStocksImpl, sendTick, sendCacheUpdated } = createSchedulerWith(store);
    const summary = await scheduler.run({ reason: 'alarm' });
    expect(summary).toEqual({ weather: 'skip', stocks: 'skip', tickSent: true });
    expect(fetchWeatherImpl).not.toHaveBeenCalled();
    expect(fetchStocksImpl).not.toHaveBeenCalled();
    expect(sendCacheUpdated).not.toHaveBeenCalled();
    expect(sendTick).toHaveBeenCalledWith({ providers: ['calendar', 'spotify'], reason: 'alarm' });
  });

  it('salta il meteo senza apiKey e stocks con cache fresca', async () => {
    const store = createStore({
      weather_enabled: true,
      weather_api_key: '',
      stocks_enabled: true,
      stocks_assets: [{ symbol: 'BTC', type: 'crypto', apiId: 'bitcoin' }],
      stocks_cache: { ts: NOW - STOCK_TTL_MS + 1000, prices: { BTC: { price: 1 } } }
    });
    const { scheduler, fetchWeatherImpl, fetchStocksImpl, sendCacheUpdated } = createSchedulerWith(store);
    const summary = await scheduler.run();
    expect(summary).toEqual({ weather: 'skip', stocks: 'skip', tickSent: true });
    expect(fetchWeatherImpl).not.toHaveBeenCalled();
    expect(fetchStocksImpl).not.toHaveBeenCalled();
    expect(sendCacheUpdated).not.toHaveBeenCalled();
  });

  it('aggiorna cache stale e invia notifiche CACHE_UPDATED', async () => {
    const assets = [{ symbol: 'AAPL', type: 'stock', yahooSymbol: 'AAPL' }];
    const store = createStore({
      weather_enabled: true,
      weather_api_key: 'key',
      weather_lat: '41.9',
      weather_lon: '12.5',
      weather_full_cache: { ts: NOW - WEATHER_TTL_MS - 1, lat: '41.9', lon: '12.5', data: { list: [] } },
      stocks_enabled: true,
      stocks_assets: assets,
      stocks_cache: { ts: NOW - STOCK_TTL_MS - 1, prices: {} }
    });
    const weatherData = { list: [{ dt: 7 }] };
    const stocksResult = { prices: { AAPL: { price: 210, change: 5, changePercent: 5, type: 'stock' } } };
    const { scheduler, fetchWeatherImpl, fetchStocksImpl, sendCacheUpdated } = createSchedulerWith(store, {
      fetchWeatherImpl: vi.fn(async () => weatherData),
      fetchStocksImpl: vi.fn(async () => stocksResult)
    });

    const summary = await scheduler.run({ reason: 'alarm' });
    expect(summary).toEqual({ weather: 'ok', stocks: 'ok', tickSent: true });
    expect(fetchWeatherImpl).toHaveBeenCalledWith({ apiKey: 'key', lat: '41.9', lon: '12.5' });
    expect(fetchStocksImpl).toHaveBeenCalledWith(assets);
    expect(store.map.get('weather_full_cache')).toEqual({
      ts: NOW,
      lat: '41.9',
      lon: '12.5',
      data: weatherData
    });
    expect(store.map.get('stocks_cache')).toEqual({
      ts: NOW,
      prices: stocksResult.prices
    });
    expect(sendCacheUpdated).toHaveBeenCalledWith({ provider: 'weather', ts: NOW, lat: '41.9', lon: '12.5' });
    expect(sendCacheUpdated).toHaveBeenCalledWith({ provider: 'stocks', ts: NOW, symbols: ['AAPL'] });
  });

  it('force ignora la cache fresca', async () => {
    const store = createStore({
      weather_enabled: true,
      weather_api_key: 'key',
      weather_lat: '1',
      weather_lon: '2',
      weather_full_cache: { ts: NOW - 1000, lat: '1', lon: '2', data: { list: [] } },
      stocks_enabled: true,
      stocks_assets: [],
      stocks_cache: { ts: NOW - 1000, prices: {} }
    });
    const { scheduler, fetchWeatherImpl, fetchStocksImpl } = createSchedulerWith(store);
    const summary = await scheduler.run({ force: true, reason: 'manual' });
    expect(summary.weather).toBe('ok');
    expect(summary.stocks).toBe('ok');
    expect(fetchWeatherImpl).toHaveBeenCalledTimes(1);
    expect(fetchStocksImpl).toHaveBeenCalledTimes(1);
  });

  it('isola gli errori dei provider e non fa fallire il tick', async () => {
    const store = createStore({
      weather_enabled: true,
      weather_api_key: 'key',
      weather_lat: '1',
      weather_lon: '2',
      stocks_enabled: true,
      stocks_assets: [{ symbol: 'BTC', type: 'crypto', apiId: 'bitcoin' }]
    });
    const warn = vi.fn();
    const { scheduler, sendCacheUpdated } = createSchedulerWith(store, {
      fetchWeatherImpl: vi.fn(async () => {
        throw new Error('rete giù');
      }),
      fetchStocksImpl: vi.fn(async () => ({
        prices: { BTC: { price: 10, change: 1, changePercent: 1, type: 'crypto' } }
      })),
      log: { warn }
    });

    const summary = await scheduler.run();
    expect(summary).toEqual({ weather: 'error', stocks: 'ok', tickSent: true });
    expect(store.map.has('weather_full_cache')).toBe(false);
    expect(store.map.get('stocks_cache').prices.BTC.price).toBe(10);
    expect(sendCacheUpdated).toHaveBeenCalledTimes(1);
    expect(sendCacheUpdated).toHaveBeenCalledWith(expect.objectContaining({ provider: 'stocks' }));
    expect(warn).toHaveBeenCalled();
  });

  it('un errore di sendTick non nasconde i risultati dei provider', async () => {
    const store = createStore({ weather_enabled: false, stocks_enabled: false });
    const warn = vi.fn();
    const { scheduler } = createSchedulerWith(store, {
      sendTick: vi.fn(async () => {
        throw new Error('messaging non disponibile');
      }),
      log: { warn }
    });
    const summary = await scheduler.run();
    expect(summary).toEqual({ weather: 'skip', stocks: 'skip', tickSent: false });
    expect(warn).toHaveBeenCalled();
  });

  it('sendTick false (throttled) produce tickSent false', async () => {
    const store = createStore({ weather_enabled: false, stocks_enabled: false });
    const { scheduler } = createSchedulerWith(store, {
      sendTick: vi.fn(async () => false)
    });
    const summary = await scheduler.run();
    expect(summary.tickSent).toBe(false);
  });

  it('messages.js contiene i tipi messaggio Fase 2', () => {
    expect(MESSAGE_TYPES.SYNC_TICK).toBe('APP_SYNC_TICK');
    expect(MESSAGE_TYPES.SYNC_NOW).toBe('APP_SYNC_NOW');
    expect(MESSAGE_TYPES.CACHE_UPDATED).toBe('APP_CACHE_UPDATED');
  });
});
