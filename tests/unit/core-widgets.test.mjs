import { describe, it, expect, beforeAll } from 'vitest';
import {
  listWidgets,
  getWidget,
  isWidgetEnabled,
  getWidgetDefaultHeight
} from '../../src/core/widgets.js';
import { getDefault } from '../../src/core/schema.js';
import { initAppStore } from '../../src/core/store.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(
    Object.entries(initial).map(([key, value]) => [String(key), String(value)])
  );
  return {
    getItem(key) {
      const k = String(key);
      return map.has(k) ? map.get(k) : null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    removeItem(key) {
      map.delete(String(key));
    },
    keys() {
      return Array.from(map.keys());
    }
  };
}

describe('registry widget', () => {
  it('espone 10 widget: 7 a sinistra e 3 centrali', () => {
    expect(listWidgets()).toHaveLength(10);
    expect(listWidgets('left').map((widget) => widget.id)).toEqual([
      'weather',
      'chat',
      'pomodoro',
      'countdown',
      'sysmonitor',
      'stocks',
      'converter'
    ]);
    expect(listWidgets('center').map((widget) => widget.id)).toEqual([
      'calendar',
      'rss',
      'game'
    ]);
    expect(listWidgets('sconosciuta')).toEqual([]);
  });

  it('getWidget restituisce i metadati e null per id non registrati', () => {
    const weather = getWidget('weather');
    expect(weather).not.toBeNull();
    expect(weather.enabledKey).toBe('weather_enabled');
    expect(weather.defaultEnabled).toBe(false);
    expect(weather.heightKey).toBe('widget-height-weather-section');

    expect(getWidget('spotify')).toBeNull();
    expect(getWidget('sconosciuto')).toBeNull();
  });

  it('getWidgetDefaultHeight usa i default dello schema con fallback 200px', () => {
    expect(getWidgetDefaultHeight('weather')).toBe('230px');
    expect(getWidgetDefaultHeight('pomodoro')).toBe('310px');
    expect(getWidgetDefaultHeight('sconosciuto')).toBe('200px');
  });
});

// Deve girare prima del describe che inizializza il singleton: qui lo store
// non è ancora inizializzato e isWidgetEnabled deve usare i default di schema.
describe('isWidgetEnabled senza store inizializzato', () => {
  it('usa i default dello schema per i widget di colonna', () => {
    expect(getDefault('weather_enabled')).toBe(false);
    expect(isWidgetEnabled('weather')).toBe(false);

    // spotify_enabled esiste nello schema ma non è un widget registrato.
    expect(isWidgetEnabled('spotify')).toBe(false);
    expect(isWidgetEnabled('sconosciuto')).toBe(false);
  });

  it('usa central_tabs_enabled di default per le tab centrali', () => {
    expect(isWidgetEnabled('calendar')).toBe(true);
    expect(isWidgetEnabled('rss')).toBe(true);
    expect(isWidgetEnabled('game')).toBe(true);
  });
});

describe('isWidgetEnabled con store inizializzato', () => {
  // Storage fake mutabile condiviso: lo store viene inizializzato una sola
  // volta (initAppStore è un singleton e non si resetta tra i test).
  const storage = createMemoryStorage();

  beforeAll(() => {
    initAppStore(storage);
  });

  it('legge weather_enabled dallo storage', () => {
    storage.removeItem('weather_enabled');
    expect(isWidgetEnabled('weather')).toBe(false);

    storage.setItem('weather_enabled', 'true');
    expect(isWidgetEnabled('weather')).toBe(true);

    storage.setItem('weather_enabled', 'false');
    expect(isWidgetEnabled('weather')).toBe(false);
  });

  it('legge central_tabs_enabled come lista JSON', () => {
    storage.setItem('central_tabs_enabled', '["calendar"]');
    expect(isWidgetEnabled('calendar')).toBe(true);
    expect(isWidgetEnabled('rss')).toBe(false);
    expect(isWidgetEnabled('game')).toBe(false);

    storage.setItem('central_tabs_enabled', '[]');
    expect(isWidgetEnabled('calendar')).toBe(false);
  });
});
