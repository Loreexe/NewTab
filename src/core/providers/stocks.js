// Provider quotazioni Stocks (CoinGecko per crypto, Yahoo Finance v8 per azioni).
// La forma di `prices` è compatibile con il renderer attuale di stocks.js:
//   { [symbol]: { price, change, changePercent, closes?, name?, type } }
// `change` resta il campo storico consumato dal renderer; `changePercent` è
// un alias con lo stesso valore. Per gli asset falliti non viene inserita la
// chiave in `prices` (il renderer mostra N/D o usa la cache SWR).
import { AppNet } from '../../shared/net.js';

export const STOCK_TTL_MS = 5 * 60 * 1000;

const COINGECKO_URL = 'https://api.coingecko.com/api/v3/simple/price';
const YAHOO_CHART_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';

function defaultFetch(fetchFn) {
  return typeof fetchFn === 'function' ? fetchFn : AppNet.fetchWithTimeout;
}

function normalizeIds(ids) {
  if (Array.isArray(ids)) {
    return ids
      .map((id) => String(id ?? '').trim())
      .filter(Boolean);
  }
  if (typeof ids === 'string') {
    return ids.split(',').map((id) => id.trim()).filter(Boolean);
  }
  return [];
}

export function buildCryptoPricesUrl(ids) {
  const list = normalizeIds(ids);
  return `${COINGECKO_URL}?ids=${encodeURIComponent(list.join(','))}&vs_currencies=usd&include_24hr_change=true`;
}

export function buildYahooChartUrl(symbol, { interval = '1d', range = '1d' } = {}) {
  const sym = encodeURIComponent(String(symbol ?? '').trim());
  return `${YAHOO_CHART_BASE}${sym}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
}

export async function fetchCryptoPrices(ids, { fetchFn, timeoutMs = 12000 } = {}) {
  const list = normalizeIds(ids);
  if (list.length === 0) return {};

  const doFetch = defaultFetch(fetchFn);
  const url = buildCryptoPricesUrl(list);

  let response;
  try {
    response = await doFetch(url, {}, timeoutMs);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Timeout durante il recupero dei prezzi crypto.');
    }
    throw new Error(`Errore di rete nel recupero dei prezzi crypto: ${err && err.message ? err.message : err}`);
  }

  if (!response || !response.ok) {
    const status = response ? response.status : '?';
    throw new Error(`Errore prezzi crypto: HTTP ${status}`);
  }

  let data;
  try {
    data = await response.json();
  } catch (_err) {
    throw new Error('Errore prezzi crypto: risposta JSON non valida.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Errore prezzi crypto: risposta non valida.');
  }

  const result = {};
  list.forEach((id) => {
    const entry = data[id];
    if (!entry || typeof entry !== 'object') return;
    const usd = Number(entry.usd);
    if (!Number.isFinite(usd)) return;
    const rawChange = Number(entry.usd_24h_change);
    result[id] = {
      usd,
      usd_24h_change: Number.isFinite(rawChange) ? rawChange : 0
    };
  });
  return result;
}

async function fetchYahooChart(symbol, { fetchFn, timeoutMs = 10000, interval = '1d', range = '1d' } = {}) {
  const sym = String(symbol ?? '').trim();
  if (!sym) {
    throw new Error('Simbolo azione mancante.');
  }

  const doFetch = defaultFetch(fetchFn);
  const url = buildYahooChartUrl(sym, { interval, range });

  let response;
  try {
    response = await doFetch(url, {}, timeoutMs);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error(`Timeout durante il recupero di ${sym}.`);
    }
    throw new Error(`Errore di rete nel recupero di ${sym}: ${err && err.message ? err.message : err}`);
  }

  if (!response || !response.ok) {
    const status = response ? response.status : '?';
    throw new Error(`Errore quotazione ${sym}: HTTP ${status}`);
  }

  let data;
  try {
    data = await response.json();
  } catch (_err) {
    throw new Error(`Errore quotazione ${sym}: risposta JSON non valida.`);
  }

  const result = data && data.chart && Array.isArray(data.chart.result) ? data.chart.result[0] : null;
  const meta = result && result.meta ? result.meta : null;
  if (!meta) {
    throw new Error(`Errore quotazione ${sym}: simbolo non trovato.`);
  }

  const price = Number(meta.regularMarketPrice);
  if (!Number.isFinite(price)) {
    throw new Error(`Errore quotazione ${sym}: prezzo non valido.`);
  }

  const rawPrev = meta.chartPreviousClose ?? meta.previousClose;
  const previousClose = rawPrev !== null && rawPrev !== undefined && Number.isFinite(Number(rawPrev))
    ? Number(rawPrev)
    : null;
  const changePercent = previousClose ? ((price - previousClose) / previousClose) * 100 : 0;

  let closes = null;
  const quote = result.indicators && Array.isArray(result.indicators.quote)
    ? result.indicators.quote[0]
    : null;
  if (quote && Array.isArray(quote.close)) {
    const filtered = quote.close.filter((value) => typeof value === 'number' && Number.isFinite(value));
    if (filtered.length > 0) closes = filtered.slice(-30);
  }

  return {
    symbol: sym,
    price,
    previousClose,
    changePercent,
    closes,
    name: meta.longName || meta.shortName || ''
  };
}

export async function fetchStockQuote(symbol, { fetchFn, timeoutMs = 10000 } = {}) {
  const chart = await fetchYahooChart(symbol, {
    fetchFn,
    timeoutMs,
    interval: '1d',
    range: '1d'
  });
  return {
    symbol: chart.symbol,
    price: chart.price,
    previousClose: chart.previousClose,
    changePercent: chart.changePercent
  };
}

export async function fetchAllStocks(assets, { fetchFn, cryptoTimeoutMs = 12000, stockTimeoutMs = 12000 } = {}) {
  const list = Array.isArray(assets) ? assets : [];
  const prices = {};
  const errors = {};

  const cryptoAssets = list.filter((asset) => asset && asset.type === 'crypto');
  if (cryptoAssets.length > 0) {
    const idToAsset = new Map();
    cryptoAssets.forEach((asset) => {
      const id = String(asset.apiId || asset.symbol || '').trim().toLowerCase();
      if (id) idToAsset.set(id, asset);
    });
    const ids = Array.from(idToAsset.keys());
    try {
      const cryptoPrices = await fetchCryptoPrices(ids, { fetchFn, timeoutMs: cryptoTimeoutMs });
      cryptoAssets.forEach((asset) => {
        const id = String(asset.apiId || asset.symbol || '').trim().toLowerCase();
        const quote = cryptoPrices[id];
        if (!quote) return;
        const change = quote.usd_24h_change || 0;
        prices[asset.symbol] = {
          price: quote.usd,
          change,
          changePercent: change,
          type: 'crypto'
        };
      });
    } catch (err) {
      cryptoAssets.forEach((asset) => {
        errors[asset.symbol] = err && err.message ? err.message : String(err);
      });
      console.warn('[stocks] Errore fetch crypto:', err && err.message ? err.message : err);
    }
  }

  const stockAssets = list.filter((asset) => asset && asset.type === 'stock');
  await Promise.all(stockAssets.map(async (asset) => {
    const yahooSymbol = String(asset.yahooSymbol || asset.symbol || '').trim();
    try {
      const chart = await fetchYahooChart(yahooSymbol, {
        fetchFn,
        timeoutMs: stockTimeoutMs,
        interval: '1h',
        range: '5d'
      });
      prices[asset.symbol] = {
        price: chart.price,
        change: chart.changePercent,
        changePercent: chart.changePercent,
        closes: chart.closes,
        name: chart.name || asset.name || asset.symbol,
        type: 'stock'
      };
    } catch (err) {
      errors[asset.symbol] = err && err.message ? err.message : String(err);
      console.warn(`[stocks] Errore fetch per ${asset.symbol}:`, err && err.message ? err.message : err);
    }
  }));

  const result = { ts: Date.now(), prices };
  if (Object.keys(errors).length > 0) result.errors = errors;
  return result;
}
