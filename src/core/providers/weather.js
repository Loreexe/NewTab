// Provider meteo (OpenWeatherMap 5-day forecast).
// Restituisce il payload grezzo dell'API: il rendering resta nel widget meteo.
import { AppNet } from '../../shared/net.js';

export const WEATHER_TTL_MS = 30 * 60 * 1000;
export const WEATHER_STALE_TTL_MS = 24 * 60 * 60 * 1000;

function isPresent(value) {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

export function buildWeatherUrl({ apiKey, lat, lon } = {}) {
  const key = encodeURIComponent(String(apiKey ?? ''));
  const latitude = encodeURIComponent(String(lat ?? ''));
  const longitude = encodeURIComponent(String(lon ?? ''));
  return `https://api.openweathermap.org/data/2.5/forecast?lat=${latitude}&lon=${longitude}&appid=${key}&units=metric&lang=it`;
}

export async function fetchWeather({
  apiKey,
  lat,
  lon,
  fetchFn,
  timeoutMs = 15000
} = {}) {
  if (!isPresent(apiKey) || !isPresent(lat) || !isPresent(lon)) {
    throw new Error('Parametri meteo mancanti: apiKey, lat e lon sono obbligatori.');
  }

  const url = buildWeatherUrl({ apiKey, lat, lon });
  const doFetch = typeof fetchFn === 'function' ? fetchFn : AppNet.fetchWithTimeout;

  let response;
  try {
    response = await doFetch(url, {}, timeoutMs);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Timeout durante il recupero del meteo.');
    }
    throw new Error(`Errore di rete nel recupero del meteo: ${err && err.message ? err.message : err}`);
  }

  if (!response || !response.ok) {
    const status = response ? response.status : '?';
    throw new Error(`Errore meteo: HTTP ${status}`);
  }

  let data;
  try {
    data = await response.json();
  } catch (_err) {
    throw new Error('Errore meteo: risposta JSON non valida.');
  }

  if (!data || typeof data !== 'object' || !Array.isArray(data.list)) {
    throw new Error('Errore meteo: risposta non valida (campo list mancante).');
  }

  return data;
}
