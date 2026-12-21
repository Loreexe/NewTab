// Service worker MV3 (ESM): coordinatore di store, scheduling e messaggi.
// Nessun accesso a DOM: gli handler registrati in modo sincrono attendono lo
// store pronto prima di operare.
import { AppStorage } from '../shared/storage.js';
import { initAppStore } from '../core/store.js';
import { createDefaultScheduler } from './scheduler.js';
import { MESSAGE_TYPES } from '../core/messages.js';

const ALARM_NAME = 'newtab-provider-sync';
const TICK_THROTTLE_MS = 5 * 60 * 1000;

let store = null;
let scheduler = null;
let lastTickAt = 0;

// Compatibile con AppStorage.ready sia callback sia promise/thenable.
function waitForAppStorageReady() {
  return new Promise((resolve) => {
    if (!AppStorage) {
      resolve();
      return;
    }
    const ready = AppStorage.ready;
    if (typeof ready === 'function') {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      try {
        const maybe = ready(finish);
        if (maybe && typeof maybe.then === 'function') {
          maybe.then(finish, finish);
        }
      } catch (_err) {
        finish();
      }
    } else if (ready && typeof ready.then === 'function') {
      ready.then(resolve, resolve);
    } else {
      resolve();
    }
  });
}

function isIgnorableMessagingError(message) {
  const lower = String(message || '').toLowerCase();
  return lower.includes('receiving end does not exist')
    || lower.includes('could not establish connection')
    || lower.includes('message port closed');
}

function sendRuntimeMessage(type, payload) {
  return new Promise((resolve) => {
    if (typeof chrome === 'undefined'
      || !chrome.runtime
      || typeof chrome.runtime.sendMessage !== 'function') {
      resolve(false);
      return;
    }
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const message = { type };
    if (payload !== undefined) message.payload = payload;
    try {
      const maybe = chrome.runtime.sendMessage(message, () => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          const msg = lastError.message || String(lastError);
          if (!isIgnorableMessagingError(msg)) {
            console.warn('[ServiceWorker] Invio messaggio fallito:', msg);
          }
          done(false);
          return;
        }
        done(true);
      });
      if (maybe && typeof maybe.then === 'function') {
        maybe.then(
          () => done(true),
          (err) => {
            const msg = err && err.message ? err.message : String(err);
            if (!isIgnorableMessagingError(msg)) {
              console.warn('[ServiceWorker] Invio messaggio fallito:', msg);
            }
            done(false);
          }
        );
      }
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      if (!isIgnorableMessagingError(msg)) {
        console.warn('[ServiceWorker] Invio messaggio fallito:', msg);
      }
      done(false);
    }
  });
}

function sendThrottledTick(payload) {
  const nowMs = Date.now();
  if (lastTickAt > 0 && nowMs - lastTickAt < TICK_THROTTLE_MS) {
    return Promise.resolve(false);
  }
  lastTickAt = nowMs;
  return sendRuntimeMessage(MESSAGE_TYPES.SYNC_TICK, payload);
}

function ensureAlarm() {
  try {
    if (typeof chrome === 'undefined'
      || !chrome.alarms
      || typeof chrome.alarms.create !== 'function') {
      return;
    }
    const maybe = chrome.alarms.create(ALARM_NAME, {
      delayInMinutes: 1,
      periodInMinutes: 1
    });
    if (maybe && typeof maybe.catch === 'function') {
      maybe.catch((err) => {
        console.warn('[ServiceWorker] Creazione allarme fallita:', err);
      });
    }
  } catch (err) {
    console.warn('[ServiceWorker] Creazione allarme fallita:', err);
  }
}

const readyPromise = waitForAppStorageReady().then(() => {
  store = initAppStore(AppStorage);
  scheduler = createDefaultScheduler({
    store,
    sendTick: sendThrottledTick,
    sendCacheUpdated: (payload) => sendRuntimeMessage(MESSAGE_TYPES.CACHE_UPDATED, payload)
  });
  return { store, scheduler };
});

async function runScheduler({ force = false, reason = 'alarm' } = {}) {
  await readyPromise;
  try {
    return await scheduler.run({ force, reason });
  } catch (err) {
    console.warn('[ServiceWorker] Esecuzione scheduler fallita:', err);
    return { weather: 'error', stocks: 'error', tickSent: false };
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime) {
  if (chrome.runtime.onInstalled && typeof chrome.runtime.onInstalled.addListener === 'function') {
    chrome.runtime.onInstalled.addListener(() => {
      ensureAlarm();
    });
  }
  if (chrome.runtime.onStartup && typeof chrome.runtime.onStartup.addListener === 'function') {
    chrome.runtime.onStartup.addListener(() => {
      ensureAlarm();
    });
  }
  if (chrome.runtime.onMessage && typeof chrome.runtime.onMessage.addListener === 'function') {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      const type = typeof message === 'string' ? message : message && message.type;

      if (type === MESSAGE_TYPES.PING) {
        let version = '';
        try {
          if (chrome.runtime.getManifest) version = chrome.runtime.getManifest().version || '';
        } catch (_err) {
          version = '';
        }
        sendResponse({ ok: true, version });
        return false;
      }

      if (type === MESSAGE_TYPES.SYNC_NOW) {
        (async () => {
          try {
            const summary = await runScheduler({ force: true, reason: 'manual' });
            sendResponse({ ok: true, summary });
          } catch (err) {
            sendResponse({
              ok: false,
              error: err && err.message ? err.message : String(err)
            });
          }
        })();
        return true;
      }

      return false;
    });
  }
}

if (typeof chrome !== 'undefined' && chrome.alarms
  && chrome.alarms.onAlarm
  && typeof chrome.alarms.onAlarm.addListener === 'function') {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (!alarm || alarm.name !== ALARM_NAME) return;
    void runScheduler({ force: false, reason: 'alarm' });
  });
}
