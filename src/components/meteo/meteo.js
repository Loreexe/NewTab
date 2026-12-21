import { AppStorage } from '../../shared/storage.js';
import { getAppStore } from '../../core/store.js';
import { getCacheEntry, isFresh, ageMs } from '../../core/cache.js';
import { MESSAGE_TYPES, sendMessage } from '../../core/messages.js';
import { WEATHER_TTL_MS, WEATHER_STALE_TTL_MS } from '../../core/providers/weather.js';

AppStorage.ready(() => {
    const store = getAppStore();
    if (store.get('weather_enabled') !== true) return;

    const customIcons = {
      '01d': 'images/weather/clear-day.svg',
      '01n': 'images/weather/clear-night.svg',
      '02d': 'images/weather/partly-cloudy-day.svg',
      '02n': 'images/weather/partly-cloudy-night.svg',
      '03d': 'images/weather/cloudy.svg',
      '03n': 'images/weather/cloudy.svg',
      '04d': 'images/weather/overcast-day.svg',
      '04n': 'images/weather/overcast-night.svg',
      '09d': 'images/weather/partly-cloudy-day-rain.svg',
      '09n': 'images/weather/partly-cloudy-night-rain.svg',
      '10d': 'images/weather/rain.svg',
      '10n': 'images/weather/rain.svg',
      '11d': 'images/weather/thunderstorms.svg',
      '11n': 'images/weather/thunderstorms.svg',
      '13d': 'images/weather/snow.svg',
      '13n': 'images/weather/snow.svg',
      '50d': 'images/weather/mist.svg',
      '50n': 'images/weather/mist.svg'
    };

    function renderWeatherData(data, isCached = false) {
      const hourlyContainer = document.getElementById('hourly');
      const dailyContainer = document.getElementById('daily');

      if (data && data.city && data.city.name) {
        const cityHeader = document.querySelector('.current-weather h2');
        if (cityHeader) cityHeader.textContent = data.city.name + (isCached ? ' (cache)' : '');
      }

      if (data && data.list && data.list.length > 0) {
        const current = data.list[0];
        const currentTemp = Math.round(current.main.temp);
        const currentDesc = current.weather[0].description;
        const currentIcon = current.weather[0].icon;
        const currentIconUrl = customIcons[currentIcon] || customIcons['03d'];

        const next24h = data.list.slice(0, 8);
        const temps24h = next24h.map(item => item.main.temp);
        const minTemp = Math.round(Math.min(...temps24h));
        const maxTemp = Math.round(Math.max(...temps24h));

        const tempDiv = document.querySelector('.current-weather .temp');
        if (tempDiv) {
          tempDiv.textContent = "";
          const iconImg = document.createElement('img');
          iconImg.src = currentIconUrl;
          iconImg.className = "current-icon";
          iconImg.alt = "";
          tempDiv.appendChild(iconImg);
          tempDiv.append(document.createTextNode(currentTemp + "°"));
        }

        const detailsDiv = document.querySelector('.current-weather .details');
        if (detailsDiv) {
          const textDesc = currentDesc.charAt(0).toUpperCase() + currentDesc.slice(1);
          detailsDiv.textContent = "";
          const p1 = document.createElement('p');
          p1.textContent = textDesc;
          const p2 = document.createElement('p');
          p2.textContent = `↓ ${minTemp}° ↑ ${maxTemp}°`;
          detailsDiv.appendChild(p1);
          detailsDiv.appendChild(p2);
        }
      }

      if (hourlyContainer) {
        hourlyContainer.textContent = "";
        const nextHours = data.list.slice(0, 5);
        nextHours.forEach(item => {
          const hour = new Date(item.dt * 1000).getHours();
          const temp = Math.round(item.main.temp);
          const icon = item.weather[0].icon;
          const iconUrl = customIcons[icon] || customIcons['03d'];
          const hourDiv = document.createElement('div');
          hourDiv.className = 'hour';
          const hp = document.createElement('p');
          hp.textContent = hour + ":00";
          const img = document.createElement('img');
          img.src = iconUrl;
          img.alt = "";
          img.loading = "lazy";
          const tp = document.createElement('p');
          tp.textContent = temp + "°";
          hourDiv.appendChild(hp);
          hourDiv.appendChild(img);
          hourDiv.appendChild(tp);
          hourlyContainer.appendChild(hourDiv);
        });
      }

      if (dailyContainer) {
        dailyContainer.textContent = "";
        const days = {};
        data.list.forEach(item => {
          const date = new Date(item.dt * 1000);
          let dayName = date.toLocaleDateString('it-IT', { weekday: 'short' });
          dayName = dayName.replace('.', '');
          dayName = dayName.charAt(0).toUpperCase() + dayName.slice(1);
          
          if (!days[dayName]) days[dayName] = { temps: [], icon: item.weather[0].icon };
          days[dayName].temps.push(item.main.temp);
        });

        Object.entries(days).slice(0, 5).forEach(([day, info]) => {
          const min = Math.round(Math.min(...info.temps));
          const max = Math.round(Math.max(...info.temps));
          const iconUrl = customIcons[info.icon] || customIcons['03d'];
          const row = document.createElement('div');
          row.className = 'day-row';
          const daySpan = document.createElement('span');
          daySpan.textContent = day;
          const img = document.createElement('img');
          img.src = iconUrl;
          img.alt = "";
          img.loading = "lazy";
          const temps = document.createElement('div');
          temps.className = 'temps';
          const minSpan = document.createElement('span');
          minSpan.textContent = min + "°";
          const bar = document.createElement('div');
          bar.className = 'bar';
          const fill = document.createElement('div');
          fill.className = 'bar-fill';
          fill.style.width = Math.max(2, Math.min(80, (max - min) * 4)) + "px";
          bar.appendChild(fill);
          const maxSpan = document.createElement('span');
          maxSpan.textContent = max + "°";
          temps.appendChild(minSpan);
          temps.appendChild(bar);
          temps.appendChild(maxSpan);
          row.appendChild(daySpan);
          row.appendChild(img);
          row.appendChild(temps);
          dailyContainer.appendChild(row);
        });
      }
    }

    let statusEl = null;
    function ensureStatusEl() {
      if (statusEl && statusEl.isConnected) return statusEl;
      const hourly = document.getElementById('hourly');
      const container = document.getElementById('weather') || (hourly && hourly.parentElement);
      if (!container) return null;
      statusEl = document.createElement('div');
      statusEl.id = 'weather-status';
      statusEl.className = 'ui-notice weather-status';
      statusEl.hidden = true;
      if (hourly && hourly.parentElement === container) {
        container.insertBefore(statusEl, hourly);
      } else {
        container.appendChild(statusEl);
      }
      return statusEl;
    }

    function clearStatus() {
      const el = ensureStatusEl();
      if (!el) return;
      el.hidden = true;
      el.textContent = '';
      el.className = 'ui-notice weather-status';
    }

    function showStatus(kind, text, options = {}) {
      const el = ensureStatusEl();
      if (!el) return;
      const variant = kind === 'error' ? 'danger' : kind;
      el.className = `ui-notice ui-notice-${variant} weather-status`;
      el.hidden = false;
      el.setAttribute('role', variant === 'danger' ? 'alert' : 'status');
      el.textContent = '';

      if (options.spinner) {
        const spinner = document.createElement('span');
        spinner.className = 'ui-spinner';
        spinner.setAttribute('aria-hidden', 'true');
        el.appendChild(spinner);
      }

      const msg = document.createElement('span');
      msg.textContent = text;
      el.appendChild(msg);

      if (options.actionLabel && typeof options.onAction === 'function') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ui-notice-action';
        btn.textContent = options.actionLabel;
        btn.addEventListener('click', options.onAction);
        el.appendChild(btn);
      }
    }

    function getLocation() {
      return {
        apiKey: String(store.get('weather_api_key') || '').trim(),
        lat: store.get('weather_lat') || '38.100470',
        lon: store.get('weather_lon') || '13.353646'
      };
    }

    function matchesLocation(cache, lat, lon) {
      if (!cache || !cache.data) return false;
      if (cache.lat === undefined || cache.lon === undefined) return true;
      return String(cache.lat) === String(lat) && String(cache.lon) === String(lon);
    }

    function renderNoApiKey() {
      const cityHeader = document.querySelector('.current-weather h2');
      if (cityHeader) cityHeader.textContent = 'Meteo';
      const tempDiv = document.querySelector('.current-weather .temp');
      if (tempDiv) tempDiv.textContent = '--';
      const detailsDiv = document.querySelector('.current-weather .details');
      if (detailsDiv) detailsDiv.textContent = '';
      const hourlyContainer = document.getElementById('hourly');
      const dailyContainer = document.getElementById('daily');
      if (hourlyContainer) hourlyContainer.textContent = '';
      if (dailyContainer) dailyContainer.textContent = '';
      showStatus('warning', 'Configura la chiave OpenWeatherMap nelle impostazioni per vedere il meteo.');
    }

    let syncInFlight = false;

    function renderCurrentCache({ isManual = false } = {}) {
      const { apiKey, lat, lon } = getLocation();
      if (!apiKey) {
        renderNoApiKey();
        return;
      }
      const cache = getCacheEntry(store, 'weather_full_cache');
      if (cache && matchesLocation(cache, lat, lon)) {
        const fresh = isFresh(cache, WEATHER_TTL_MS);
        const usable = fresh || ageMs(cache) <= WEATHER_STALE_TTL_MS;
        if (usable) {
          renderWeatherData(cache.data, true);
          if (fresh && !isManual) {
            clearStatus();
          } else {
            const ageMin = Math.max(1, Math.round(ageMs(cache) / 60000));
            showStatus('warning', `Dati in cache (${ageMin} min fa).`, {
              actionLabel: 'Riprova',
              onAction: () => requestSync({ showLoading: true })
            });
          }
          return;
        }
      }
      renderWeatherData({ list: [] }, false);
      showStatus('info', 'Caricamento meteo...', { spinner: true });
      requestSync({ showLoading: true });
    }

    async function requestSync({ showLoading = false } = {}) {
      if (syncInFlight) return;
      const { apiKey } = getLocation();
      if (!apiKey) {
        renderNoApiKey();
        return;
      }
      syncInFlight = true;
      if (showLoading) {
        showStatus('info', 'Caricamento meteo...', { spinner: true });
      }
      try {
        const response = await sendMessage(MESSAGE_TYPES.SYNC_NOW);
        if (!response || !response.ok) {
          throw new Error(response && response.error ? response.error : 'Sincronizzazione non riuscita');
        }
        const summary = response.summary || {};
        const cache = getCacheEntry(store, 'weather_full_cache');
        if (summary.weather === 'error') {
          const { lat, lon } = getLocation();
          if (cache && matchesLocation(cache, lat, lon) && ageMs(cache) <= WEATHER_STALE_TTL_MS) {
            renderWeatherData(cache.data, true);
            showStatus('warning', 'Meteo non aggiornato: mostro gli ultimi dati in cache.', {
              actionLabel: 'Riprova',
              onAction: () => requestSync({ showLoading: true })
            });
          } else {
            renderWeatherData({ list: [] }, false);
            showStatus('danger', 'Meteo non disponibile. Riprova più tardi.', {
              actionLabel: 'Riprova',
              onAction: () => requestSync({ showLoading: true })
            });
          }
        } else if (cache) {
          renderCurrentCache({ isManual: false });
        } else {
          showStatus('danger', 'Meteo non disponibile. Riprova più tardi.', {
            actionLabel: 'Riprova',
            onAction: () => requestSync({ showLoading: true })
          });
        }
      } catch (err) {
        const cache = getCacheEntry(store, 'weather_full_cache');
        const { lat, lon } = getLocation();
        if (cache && matchesLocation(cache, lat, lon) && ageMs(cache) <= WEATHER_STALE_TTL_MS) {
          renderWeatherData(cache.data, true);
          showStatus('warning', 'Meteo non aggiornato: mostro gli ultimi dati in cache.', {
            actionLabel: 'Riprova',
            onAction: () => requestSync({ showLoading: true })
          });
        } else {
          renderWeatherData({ list: [] }, false);
          const reason = err && err.name === 'AbortError' ? 'timeout' : (err && err.message ? err.message : 'errore');
          showStatus('danger', 'Meteo non disponibile (' + reason + ').', {
            actionLabel: 'Riprova',
            onAction: () => requestSync({ showLoading: true })
          });
        }
        console.warn('[Meteo] Aggiornamento non riuscito:', err && err.message ? err.message : err);
      } finally {
        syncInFlight = false;
      }
    }

    // Il service worker aggiorna weather_full_cache e scrive su chrome.storage:
    // AppStorage notifica la pagina e il widget si ri-renderizza senza polling.
    AppStorage.onExternalChange((key) => {
      if (key !== 'weather_full_cache') return;
      if (store.get('weather_enabled') !== true) return;
      const { apiKey, lat, lon } = getLocation();
      if (!apiKey) return;
      const cache = getCacheEntry(store, 'weather_full_cache');
      if (cache && matchesLocation(cache, lat, lon) && cache.data) {
        renderWeatherData(cache.data, !isFresh(cache, WEATHER_TTL_MS));
        clearStatus();
      }
    });

    renderCurrentCache();
});