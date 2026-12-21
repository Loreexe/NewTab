// Bootstrap dell'applicazione Custom New Tab (v2).
// Importa i moduli ES nell'ordine equivalente ai vecchi <script> e coordina
// l'inizializzazione dello store tipizzato prima dei componenti.
import { AppStorage } from '../shared/storage.js';
import { initAppStore } from '../core/store.js';
import { migrateLegacyData } from '../core/migrations.js';

const store = initAppStore(AppStorage);

AppStorage.ready(() => {
    try {
        migrateLegacyData(store, AppStorage);
    } catch (err) {
        console.warn('[Bootstrap] Migrazione dati non riuscita:', err);
    }
});

const componentModules = [
    '../shared/script.js',
    '../components/spotify/spotify.js',
    '../components/meteo/meteo.js',
    '../components/searchbar/barradiricerca.js',
    '../components/clock/orologio.js',
    '../components/calendar/calendario.js',
    '../components/todo/todo.js',
    '../components/chat/chat.js',
    '../components/settings/link_defaults.js',
    '../components/settings/impostazioni.js',
    '../components/settings/aggiornamenti.js',
    '../components/pomodoro/pomodoro.js',
    '../components/countdown/countdown.js',
    '../components/sysmonitor/sysmonitor.js',
    '../components/stocks/stocks.js',
    '../components/converter/converter.js',
    '../components/central-tabs/dino-game.js',
    '../components/central-tabs/central-tabs.js'
];

for (const mod of componentModules) {
    await import(mod);
}

AppStorage.ready(() => {
    document.documentElement.dataset.appReady = 'true';
});
