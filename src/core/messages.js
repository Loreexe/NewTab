// Helper promise-based per chrome.runtime.sendMessage.
export const MESSAGE_TYPES = Object.freeze({
  PING: 'APP_PING',
  GET_STATE: 'APP_GET_STATE',
  SYNC_TICK: 'APP_SYNC_TICK',
  SYNC_NOW: 'APP_SYNC_NOW',
  CACHE_UPDATED: 'APP_CACHE_UPDATED'
});

const DEFAULT_TIMEOUT_MS = 5000;

export function sendMessage(type, payload, options = {}) {
  const timeoutOption = typeof options === 'number' ? options : options.timeoutMs;
  const timeoutMs = Number.isFinite(timeoutOption) && timeoutOption > 0
    ? timeoutOption
    : DEFAULT_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    if (typeof chrome === 'undefined'
      || !chrome.runtime
      || typeof chrome.runtime.sendMessage !== 'function') {
      reject(new Error('chrome.runtime.sendMessage non disponibile'));
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Timeout messaggio "${type}"`));
    }, timeoutMs);

    const message = { type };
    if (payload !== undefined) message.payload = payload;

    const succeed = (response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message || String(lastError)));
        return;
      }
      resolve(response);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    try {
      const maybePromise = chrome.runtime.sendMessage(message, (response) => {
        succeed(response);
      });
      // Supporta anche runtime/mock che restituiscono direttamente una Promise.
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(succeed, fail);
      }
    } catch (err) {
      fail(err);
    }
  });
}
