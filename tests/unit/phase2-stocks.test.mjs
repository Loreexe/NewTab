import { describe, it, expect, vi } from 'vitest';
import {
  STOCK_TTL_MS,
  buildYahooChartUrl,
  fetchCryptoPrices,
  fetchStockQuote,
  fetchAllStocks
} from '../../src/core/providers/stocks.js';

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return data;
    }
  };
}

function yahooPayload({ price = 210, prev = 200, closes = [1, 2, 3], name = 'Apple Inc.' } = {}) {
  return {
    chart: {
      result: [
        {
          meta: {
            regularMarketPrice: price,
            chartPreviousClose: prev,
            longName: name
          },
          indicators: { quote: [{ close: closes }] }
        }
      ]
    }
  };
}

describe('provider stocks', () => {
  it('espone TTL e URL Yahoo', () => {
    expect(STOCK_TTL_MS).toBe(5 * 60 * 1000);
    expect(buildYahooChartUrl('AAPL')).toBe(
      'https://query1.finance.yahoo.com/v8/finance/chart/AAPL?interval=1d&range=1d'
    );
    expect(buildYahooChartUrl('BTC-USD', { interval: '1h', range: '5d' })).toBe(
      'https://query1.finance.yahoo.com/v8/finance/chart/BTC-USD?interval=1h&range=5d'
    );
  });

  it('fetchCryptoPrices ritorna {} con ids vuoto senza chiamare fetch', async () => {
    const fetchFn = vi.fn();
    expect(await fetchCryptoPrices([], { fetchFn })).toEqual({});
    expect(await fetchCryptoPrices('', { fetchFn })).toEqual({});
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fetchCryptoPrices costruisce l’URL CoinGecko e mappa i prezzi', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, {
      bitcoin: { usd: 50000, usd_24h_change: 2.5 },
      ethereum: { usd: 3000, usd_24h_change: -1.25 }
    }));
    const prices = await fetchCryptoPrices(['bitcoin', 'ethereum'], { fetchFn });
    expect(prices).toEqual({
      bitcoin: { usd: 50000, usd_24h_change: 2.5 },
      ethereum: { usd: 3000, usd_24h_change: -1.25 }
    });
    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin%2Cethereum&vs_currencies=usd&include_24hr_change=true'
    );
    expect(fetchFn.mock.calls[0][1]).toEqual({});
  });

  it('fetchCryptoPrices lancia su HTTP non ok', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(429, {}));
    await expect(fetchCryptoPrices(['bitcoin'], { fetchFn })).rejects.toThrow(/HTTP 429/);
  });

  it('fetchStockQuote legge meta.regularMarketPrice e chartPreviousClose', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, yahooPayload({ price: 210, prev: 200 })));
    const quote = await fetchStockQuote('AAPL', { fetchFn });
    expect(quote).toEqual({
      symbol: 'AAPL',
      price: 210,
      previousClose: 200,
      changePercent: 5
    });
    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://query1.finance.yahoo.com/v8/finance/chart/AAPL?interval=1d&range=1d'
    );
  });

  it('fetchStockQuote gestisce errori HTTP e simboli mancanti', async () => {
    const httpErr = vi.fn(async () => jsonResponse(404, {}));
    await expect(fetchStockQuote('NOPE', { fetchFn: httpErr })).rejects.toThrow(/HTTP 404/);

    const empty = vi.fn(async () => jsonResponse(200, { chart: { result: [] } }));
    await expect(fetchStockQuote('NOPE', { fetchFn: empty })).rejects.toThrow(/non trovato/);

    const badPrice = vi.fn(async () => jsonResponse(200, { chart: { result: [{ meta: {} }] } }));
    await expect(fetchStockQuote('NOPE', { fetchFn: badPrice })).rejects.toThrow(/prezzo non valido/);
  });

  it('fetchAllStocks aggrega crypto e stock, isola i fallimenti e replica la forma del renderer', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const fetchFn = vi.fn(async (url) => {
        if (url.startsWith('https://api.coingecko.com/')) {
          return jsonResponse(200, {
            bitcoin: { usd: 50000, usd_24h_change: 2.5 },
            ethereum: { usd: 3000, usd_24h_change: -1 }
          });
        }
        if (url.includes('/AAPL?')) {
          return jsonResponse(200, yahooPayload({ closes: [10, 11, null, 12] }));
        }
        return jsonResponse(404, {});
      });

      const assets = [
        { symbol: 'BTC', name: 'Bitcoin', type: 'crypto', apiId: 'bitcoin' },
        { symbol: 'ETH', name: 'Ethereum', type: 'crypto', apiId: 'ethereum' },
        { symbol: 'AAPL', name: 'Apple', type: 'stock', yahooSymbol: 'AAPL' },
        { symbol: 'BROKEN', name: 'Broken', type: 'stock', yahooSymbol: 'BROKEN' }
      ];
      const result = await fetchAllStocks(assets, { fetchFn });

      expect(typeof result.ts).toBe('number');
      expect(result.prices.BTC).toEqual({ price: 50000, change: 2.5, changePercent: 2.5, type: 'crypto' });
      expect(result.prices.ETH).toEqual({ price: 3000, change: -1, changePercent: -1, type: 'crypto' });
      expect(result.prices.AAPL).toEqual({
        price: 210,
        change: 5,
        changePercent: 5,
        closes: [10, 11, 12],
        name: 'Apple Inc.',
        type: 'stock'
      });
      expect(result.prices.BROKEN).toBeUndefined();
      expect(result.errors.BROKEN).toMatch(/HTTP 404/);
      // Stock usa chart 1h/5d per la sparkline; crypto raggruppata in una sola chiamata.
      const calls = fetchFn.mock.calls.map((call) => call[0]);
      expect(calls.filter((url) => url.includes('coingecko'))).toHaveLength(1);
      expect(calls.find((url) => url.includes('/AAPL?'))).toContain('interval=1h&range=5d');
    } finally {
      warn.mockRestore();
    }
  });

  it('fetchAllStocks non blocca gli stock se CoinGecko fallisce', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const fetchFn = vi.fn(async (url) => {
        if (url.includes('coingecko')) return jsonResponse(500, {});
        return jsonResponse(200, yahooPayload());
      });
      const assets = [
        { symbol: 'BTC', type: 'crypto', apiId: 'bitcoin' },
        { symbol: 'AAPL', type: 'stock', yahooSymbol: 'AAPL' }
      ];
      const result = await fetchAllStocks(assets, { fetchFn });
      expect(result.prices.BTC).toBeUndefined();
      expect(result.prices.AAPL.price).toBe(210);
      expect(result.errors.BTC).toMatch(/HTTP 500/);
    } finally {
      warn.mockRestore();
    }
  });
});
