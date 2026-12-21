// Catalogo i18n minimale (per ora solo italiano).
const CATALOGS = {
  it: {
    'app.name': 'Custom New Tab',
    'widget.weather': 'Meteo',
    'widget.chat': 'Chat AI',
    'widget.pomodoro': 'Pomodoro',
    'widget.countdown': 'Countdown',
    'widget.sysmonitor': 'Monitor di sistema',
    'widget.stocks': 'Azioni e cripto',
    'widget.converter': 'Convertitore',
    'widget.calendar': 'Calendario',
    'widget.rss': 'Notizie (RSS)',
    'widget.game': 'Giochino',
    'button.save': 'Salva',
    'button.cancel': 'Annulla',
    'button.close': 'Chiudi',
    'button.reset': 'Reimposta',
    'button.add': 'Aggiungi',
    'button.remove': 'Rimuovi',
    'button.export': 'Esporta',
    'button.import': 'Importa',
    'button.settings': 'Impostazioni',
    'button.search': 'Cerca',
    'label.profile': 'Profilo',
    'error.generic': 'Si è verificato un errore.',
    'error.unknownKey': 'Chiave sconosciuta: {key}',
    'error.invalidValue': 'Valore non valido per {key}',
    'error.storage': 'Errore di storage.',
    'error.network': 'Errore di rete.',
    'error.backupEmpty': 'Il file di backup è vuoto.',
    'error.backupInvalid': 'Il file selezionato non contiene un backup valido.'
  }
};

let currentLanguage = 'it';

export function setLanguage(language) {
  if (typeof language === 'string' && Object.prototype.hasOwnProperty.call(CATALOGS, language)) {
    currentLanguage = language;
    return true;
  }
  return false;
}

export function getLanguage() {
  return currentLanguage;
}

export function t(key, params = {}) {
  const catalog = CATALOGS[currentLanguage] || CATALOGS.it;
  const template = Object.prototype.hasOwnProperty.call(catalog, key)
    ? catalog[key]
    : (Object.prototype.hasOwnProperty.call(CATALOGS.it, key) ? CATALOGS.it[key] : key);

  if (typeof template !== 'string') return String(key);
  if (!params || typeof params !== 'object') return template;

  return template.replace(/\{(\w+)\}/g, (match, name) => {
    if (Object.prototype.hasOwnProperty.call(params, name)) {
      return String(params[name]);
    }
    return match;
  });
}
