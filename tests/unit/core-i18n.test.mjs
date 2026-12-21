import { describe, it, expect } from 'vitest';
import { t, setLanguage, getLanguage } from '../../src/core/i18n.js';

describe('i18n', () => {
  it('traduce le chiavi presenti nel catalogo italiano', () => {
    expect(t('app.name')).toBe('Custom New Tab');
    expect(t('button.save')).toBe('Salva');
    expect(t('button.cancel')).toBe('Annulla');
    expect(t('widget.weather')).toBe('Meteo');
  });

  it('interpola i parametri nel template', () => {
    const message = t('error.unknownKey', { key: 'x' });
    expect(message).toContain('x');
    expect(message).toBe('Chiave sconosciuta: x');
  });

  it('restituisce la chiave stessa per chiavi sconosciute', () => {
    expect(t('chiave.inesistente')).toBe('chiave.inesistente');
    expect(t('error.chiaveMaiDefinita', { key: 'x' })).toBe('error.chiaveMaiDefinita');
  });

  it('setLanguage accetta solo le lingue supportate', () => {
    expect(setLanguage('en')).toBe(false);
    expect(getLanguage()).toBe('it');

    expect(setLanguage('xx')).toBe(false);
    expect(getLanguage()).toBe('it');

    expect(setLanguage('it')).toBe(true);
    expect(getLanguage()).toBe('it');

    expect(setLanguage(undefined)).toBe(false);
    expect(getLanguage()).toBe('it');
  });
});
