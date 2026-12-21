import { describe, it, expect, vi } from 'vitest';
import {
  WEATHER_TTL_MS,
  WEATHER_STALE_TTL_MS,
  buildWeatherUrl,
  fetchWeather
} from '../../src/core/providers/weather.js';

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return data;
    }
  };
}

describe('provider meteo', () => {
  it('espone le costanti TTL attese', () => {
    expect(WEATHER_TTL_MS).toBe(30 * 60 * 1000);
    expect(WEATHER_STALE_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('buildWeatherUrl costruisce l’URL OpenWeatherMap con encoding', () => {
    const url = buildWeatherUrl({ apiKey: 'key with&space', lat: '41.9', lon: '12.5' });
    expect(url).toBe(
      'https://api.openweathermap.org/data/2.5/forecast?lat=41.9&lon=12.5&appid=key%20with%26space&units=metric&lang=it'
    );
  });

  it('fetchWeather chiama fetchFn(url, {}, timeoutMs) e ritorna il dato grezzo', async () => {
    const payload = { city: { name: 'Roma' }, list: [{ dt: 1 }] };
    const fetchFn = vi.fn(async () => jsonResponse(200, payload));
    const data = await fetchWeather({ apiKey: 'abc', lat: 41.9, lon: 12.5, fetchFn, timeoutMs: 1234 });
    expect(data).toEqual(payload);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, options, timeoutMs] = fetchFn.mock.calls[0];
    expect(url).toBe(buildWeatherUrl({ apiKey: 'abc', lat: 41.9, lon: 12.5 }));
    expect(options).toEqual({});
    expect(timeoutMs).toBe(1234);
  });

  it('fetchWeather valida i parametri obbligatori (anche lat/lon 0 validi)', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, { list: [] }));
    await expect(fetchWeather({ apiKey: '', lat: 1, lon: 2, fetchFn })).rejects.toThrow(/Parametri meteo mancanti/);
    await expect(fetchWeather({ apiKey: 'k', lat: '', lon: 2, fetchFn })).rejects.toThrow(/Parametri meteo mancanti/);
    await expect(fetchWeather({ apiKey: 'k', lat: undefined, lon: 2, fetchFn })).rejects.toThrow(/Parametri meteo mancanti/);
    await expect(fetchWeather({ apiKey: 'k', lat: 0, lon: 0, fetchFn })).resolves.toEqual({ list: [] });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('fetchWeather lancia errore leggibile su HTTP 401', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(401, { cod: 401 }));
    await expect(fetchWeather({ apiKey: 'bad', lat: 1, lon: 2, fetchFn })).rejects.toThrow(/HTTP 401/);
  });

  it('fetchWeather lancia errore leggibile su JSON o payload invalidi', async () => {
    const badJson = {
      ok: true,
      status: 200,
      async json() {
        throw new SyntaxError('bad json');
      }
    };
    await expect(fetchWeather({ apiKey: 'k', lat: 1, lon: 2, fetchFn: async () => badJson }))
      .rejects.toThrow(/JSON non valida/);

    const missingList = vi.fn(async () => jsonResponse(200, { cod: '200' }));
    await expect(fetchWeather({ apiKey: 'k', lat: 1, lon: 2, fetchFn: missingList }))
      .rejects.toThrow(/non valida/);
  });

  it('fetchWeather traduce AbortError in messaggio di timeout', async () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    const fetchFn = vi.fn(async () => {
      throw abort;
    });
    await expect(fetchWeather({ apiKey: 'k', lat: 1, lon: 2, fetchFn })).rejects.toThrow(/Timeout/);
  });
});
