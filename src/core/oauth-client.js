// Client OAuth generico (Authorization Code + PKCE + refresh token single-flight)
// condiviso da Spotify e Google Calendar. Usabile anche nel service worker:
// nessun accesso a document/localStorage a livello di modulo.
//
// Scelte documentate:
// - Access token e scadenza vivono in session (chrome.storage.session o fallback
//   in memoria); refresh token, client id e client secret restano nello store locale.
// - getAccessToken()/refreshAccessToken() ritornano null in caso di refresh non
//   riuscito; su HTTP 400 / invalid_grant clearCredentials() viene eseguito prima
//   di ritornare null.
// - Su 429 con Retry-After il refresh viene sospeso fino alla scadenza del timer
//   (documentato, senza busy-loop); exchangeCode lancia Error con `retryAfterMs`.
import { AppNet } from '../shared/net.js';
import { AppOAuth } from '../shared/oauth.js';
import { AppPkce } from '../shared/pkce.js';

const TOKEN_REFRESH_BUFFER_MS = 60 * 1000;
const TOKEN_TIMEOUT_MS = 15000;
const REFRESH_TIMEOUT_MS = 10000;

export const PROVIDERS = Object.freeze({
  spotify: Object.freeze({
    name: 'spotify',
    clientIdKey: 'spotify_client_id',
    clientSecretKey: null,
    refreshTokenKey: 'spotify_refresh_token',
    accessTokenKey: 'spotify_access_token',
    expiresKey: 'spotify_expires_at',
    authUrl: 'https://accounts.spotify.com/authorize',
    tokenUrl: 'https://accounts.spotify.com/api/token',
    revokeUrl: null,
    scopes: 'user-read-playback-state user-modify-playback-state',
    authParams: Object.freeze({}),
    verifierLength: 64
  }),
  google: Object.freeze({
    name: 'google',
    clientIdKey: 'google_client_id',
    clientSecretKey: 'google_client_secret',
    refreshTokenKey: 'google_calendar_refresh_token',
    accessTokenKey: 'google_calendar_access_token',
    expiresKey: 'google_calendar_expires_at',
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    revokeUrl: 'https://oauth2.googleapis.com/revoke',
    // Scope reali usati da calendario.js (calendar.events + calendar.readonly).
    scopes: 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly',
    authParams: Object.freeze({
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true'
    }),
    verifierLength: 128
  })
});

function createMemorySession() {
  const map = new Map();
  return {
    async getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    }
  };
}

function hasChromeSession() {
  try {
    const area = typeof chrome !== 'undefined' && chrome.storage ? chrome.storage.session : null;
    return Boolean(
      area
      && typeof area.get === 'function'
      && typeof area.set === 'function'
      && typeof area.remove === 'function'
    );
  } catch (_err) {
    return false;
  }
}

function invokeChromeSession(area, method, arg) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err)));
    };
    try {
      const maybe = area[method](arg, done);
      if (maybe && typeof maybe.then === 'function') {
        maybe.then(done, fail);
      } else if (maybe !== undefined) {
        done(maybe);
      }
    } catch (err) {
      fail(err);
    }
  });
}

function createChromeSession() {
  const area = chrome.storage.session;
  return {
    async getItem(key) {
      const result = await invokeChromeSession(area, 'get', key);
      if (!result || typeof result !== 'object') return null;
      return Object.prototype.hasOwnProperty.call(result, key) ? result[key] : null;
    },
    async setItem(key, value) {
      await invokeChromeSession(area, 'set', { [key]: value });
    },
    async removeItem(key) {
      await invokeChromeSession(area, 'remove', key);
    }
  };
}

function createDefaultSession() {
  return hasChromeSession() ? createChromeSession() : createMemorySession();
}

function parseExpires(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

function readLastErrorMessage() {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
      return chrome.runtime.lastError.message || String(chrome.runtime.lastError);
    }
  } catch (_err) {
    // ignore
  }
  return null;
}

function extractRetryAfterMs(response, nowFn) {
  try {
    const header = response && response.headers && typeof response.headers.get === 'function'
      ? response.headers.get('Retry-After')
      : null;
    if (!header) return null;
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
    const dateMs = Date.parse(header);
    if (Number.isFinite(dateMs)) return Math.max(0, dateMs - nowFn());
  } catch (_err) {
    // ignore
  }
  return null;
}

export function createOAuthClient(deps = {}) {
  const providerName = deps.provider;
  const cfg = PROVIDERS[providerName];
  if (!cfg) {
    throw new Error(`Provider OAuth sconosciuto: ${String(providerName)}`);
  }

  const store = deps.store;
  if (!store
    || typeof store.get !== 'function'
    || typeof store.set !== 'function'
    || typeof store.remove !== 'function') {
    throw new TypeError('createOAuthClient: store non valido (servono get, set, remove)');
  }

  const session = deps.session || createDefaultSession();
  if (!session
    || typeof session.getItem !== 'function'
    || typeof session.setItem !== 'function'
    || typeof session.removeItem !== 'function') {
    throw new TypeError('createOAuthClient: session non valida (servono getItem, setItem, removeItem)');
  }

  const fetchFn = typeof deps.fetchFn === 'function' ? deps.fetchFn : AppNet.fetchWithTimeout;
  const identity = deps.identity !== undefined
    ? deps.identity
    : (typeof chrome !== 'undefined' ? chrome.identity : null);
  const redirectUri = deps.redirectUri !== undefined ? deps.redirectUri : AppOAuth.getRedirectUri();
  const nowFn = typeof deps.now === 'function' ? deps.now : Date.now;
  const pkce = deps.pkce || AppPkce;

  let refreshInFlight = null;
  let rateLimitedUntil = 0;

  function safeStoreGet(key) {
    try {
      return store.get(key);
    } catch (_err) {
      return undefined;
    }
  }

  function safeStoreRemove(key) {
    try {
      store.remove(key);
    } catch (_err) {
      // ignore
    }
  }

  function getClientId() {
    const value = safeStoreGet(cfg.clientIdKey);
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  function getClientSecret() {
    if (!cfg.clientSecretKey) return '';
    const value = safeStoreGet(cfg.clientSecretKey);
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  function getRefreshToken() {
    const value = safeStoreGet(cfg.refreshTokenKey);
    if (typeof value !== 'string') return '';
    return value.trim();
  }

  async function readSession(key) {
    try {
      return await session.getItem(key);
    } catch (_err) {
      return null;
    }
  }

  async function saveTokens(data) {
    if (!data || typeof data !== 'object') {
      throw new Error('Risposta token non valida.');
    }
    if (typeof data.access_token !== 'string' || !data.access_token) {
      throw new Error('Access token mancante nella risposta OAuth.');
    }
    await session.setItem(cfg.accessTokenKey, data.access_token);
    if (typeof data.refresh_token === 'string' && data.refresh_token) {
      store.set(cfg.refreshTokenKey, data.refresh_token);
    }
    const expiresInRaw = Number(data.expires_in);
    const expiresIn = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? expiresInRaw : 3600;
    const expiresAt = nowFn() + expiresIn * 1000;
    await session.setItem(cfg.expiresKey, String(expiresAt));
    return data.access_token;
  }

  async function postToken(params, timeoutMs) {
    const body = new URLSearchParams();
    Object.keys(params).forEach((key) => {
      const value = params[key];
      if (value === null || value === undefined || value === '') return;
      body.set(key, String(value));
    });
    return fetchFn(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    }, timeoutMs);
  }

  async function buildTokenError(response, fallbackMessage) {
    let payload = {};
    try {
      payload = await response.json();
    } catch (_err) {
      payload = {};
    }
    if (!payload || typeof payload !== 'object') payload = {};
    const errorCode = typeof payload.error === 'string'
      ? payload.error
      : (payload.error && typeof payload.error.message === 'string' ? payload.error.message : '');
    const message = payload.error_description
      || errorCode
      || fallbackMessage
      || `Errore HTTP ${response.status}`;
    const err = new Error(String(message));
    err.status = response.status;
    if (errorCode) err.error = errorCode;
    if (response.status === 429) {
      const retryAfterMs = extractRetryAfterMs(response, nowFn);
      if (retryAfterMs !== null) err.retryAfterMs = retryAfterMs;
    }
    return err;
  }

  async function clearCredentials() {
    try {
      await session.removeItem(cfg.accessTokenKey);
    } catch (_err) {
      // ignore
    }
    try {
      await session.removeItem(cfg.expiresKey);
    } catch (_err) {
      // ignore
    }
    safeStoreRemove(cfg.refreshTokenKey);
    rateLimitedUntil = 0;
  }

  async function isConnected() {
    if (getRefreshToken()) return true;
    const token = await readSession(cfg.accessTokenKey);
    return Boolean(token);
  }

  async function exchangeCode(code, codeVerifier) {
    if (!code) throw new Error('Codice di autorizzazione mancante.');
    const clientId = getClientId();
    if (!clientId) throw new Error('Client ID OAuth mancante.');

    const params = {
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier
    };
    const clientSecret = getClientSecret();
    if (clientSecret) params.client_secret = clientSecret;

    let response;
    try {
      response = await postToken(params, TOKEN_TIMEOUT_MS);
    } catch (err) {
      throw err instanceof Error ? err : new Error(String(err));
    }
    if (!response || !response.ok) {
      throw await buildTokenError(response || { status: '?' }, 'Errore nello scambio del codice OAuth.');
    }
    let data;
    try {
      data = await response.json();
    } catch (_err) {
      throw new Error('Risposta token non valida.');
    }
    return saveTokens(data);
  }

  async function doRefreshAccessToken() {
    const refreshToken = getRefreshToken();
    const clientId = getClientId();
    if (!refreshToken || !clientId) return null;
    if (rateLimitedUntil > 0 && nowFn() < rateLimitedUntil) return null;

    const params = {
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: refreshToken
    };
    const clientSecret = getClientSecret();
    if (clientSecret) params.client_secret = clientSecret;

    let response;
    try {
      response = await postToken(params, REFRESH_TIMEOUT_MS);
    } catch (_err) {
      return null;
    }

    if (!response || !response.ok) {
      if (response && response.status === 429) {
        const retryAfterMs = extractRetryAfterMs(response, nowFn);
        if (retryAfterMs !== null) rateLimitedUntil = nowFn() + retryAfterMs;
        return null;
      }
      let payload = {};
      try {
        payload = response ? await response.json() : {};
      } catch (_err) {
        payload = {};
      }
      const errorCode = payload && typeof payload.error === 'string' ? payload.error : '';
      if ((response && response.status === 400) || errorCode === 'invalid_grant') {
        await clearCredentials();
      }
      return null;
    }

    let data;
    try {
      data = await response.json();
    } catch (_err) {
      return null;
    }
    try {
      return await saveTokens(data);
    } catch (_err) {
      return null;
    }
  }

  function refreshAccessToken() {
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = doRefreshAccessToken().finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  async function getAccessToken({ forceRefresh = false } = {}) {
    if (!forceRefresh) {
      const token = await readSession(cfg.accessTokenKey);
      const expires = parseExpires(await readSession(cfg.expiresKey));
      if (typeof token === 'string' && token && Number.isFinite(expires)
        && nowFn() < expires - TOKEN_REFRESH_BUFFER_MS) {
        return token;
      }
    }
    return refreshAccessToken();
  }

  function launchWebAuthFlow(authIdentity, authUrl, interactive) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        fn(value);
      };
      const handleError = (rawMessage) => {
        const message = rawMessage || 'Autorizzazione OAuth annullata.';
        if (AppOAuth.isUserCancel(message)) {
          settle(resolve, null);
        } else {
          settle(reject, new Error(message));
        }
      };

      try {
        const maybe = authIdentity.launchWebAuthFlow(
          { url: authUrl, interactive: Boolean(interactive) },
          (redirectUrl) => {
            const lastError = readLastErrorMessage();
            if (lastError) {
              handleError(lastError);
              return;
            }
            if (!redirectUrl) {
              settle(resolve, null);
              return;
            }
            settle(resolve, redirectUrl);
          }
        );
        if (maybe && typeof maybe.then === 'function') {
          maybe.then(
            (redirectUrl) => {
              if (redirectUrl) settle(resolve, redirectUrl);
              else settle(resolve, null);
            },
            (err) => {
              handleError(err && err.message ? err.message : String(err));
            }
          );
        }
      } catch (err) {
        handleError(err && err.message ? err.message : String(err));
      }
    });
  }

  async function launchAuthFlow({ interactive = true } = {}) {
    const clientId = getClientId();
    if (!clientId) throw new Error('Client ID OAuth mancante nelle impostazioni.');
    if (!identity || typeof identity.launchWebAuthFlow !== 'function') {
      throw new Error('chrome.identity non disponibile.');
    }
    if (!redirectUri) {
      throw new Error('Redirect URI OAuth non disponibile.');
    }

    const codeVerifier = pkce.generateRandomString(cfg.verifierLength || 64);
    const state = pkce.generateRandomString(32);
    const codeChallenge = await pkce.generateCodeChallenge(codeVerifier);

    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      code_challenge_method: 'S256',
      code_challenge: codeChallenge,
      scope: cfg.scopes,
      state
    });
    if (cfg.authParams) {
      Object.keys(cfg.authParams).forEach((key) => {
        params.set(key, String(cfg.authParams[key]));
      });
    }
    const authUrl = `${cfg.authUrl}?${params.toString()}`;

    const redirectUrl = await launchWebAuthFlow(identity, authUrl, interactive);
    if (!redirectUrl) return null;

    let url;
    try {
      url = new URL(redirectUrl);
    } catch (_err) {
      throw new Error('Risposta di autorizzazione non valida.');
    }

    const oauthError = url.searchParams.get('error');
    if (oauthError) {
      const description = url.searchParams.get('error_description') || oauthError;
      if (oauthError === 'access_denied'
        || AppOAuth.isUserCancel(oauthError)
        || AppOAuth.isUserCancel(description)) {
        return null;
      }
      throw new Error(`Autorizzazione OAuth rifiutata: ${description}`);
    }

    const returnedState = url.searchParams.get('state');
    if (returnedState !== state) {
      throw new Error('Stato OAuth non valido.');
    }

    const code = url.searchParams.get('code');
    if (!code) {
      throw new Error('Codice di autorizzazione mancante.');
    }
    return exchangeCode(code, codeVerifier);
  }

  async function migrateLegacyTokens() {
    let legacyAccess = '';
    let legacyExpiresRaw;
    try {
      legacyAccess = store.get(cfg.accessTokenKey);
    } catch (_err) {
      legacyAccess = '';
    }
    try {
      legacyExpiresRaw = store.get(cfg.expiresKey);
    } catch (_err) {
      legacyExpiresRaw = undefined;
    }
    const accessToken = typeof legacyAccess === 'string' ? legacyAccess : '';
    const expires = parseExpires(legacyExpiresRaw);
    const hasExpires = Number.isFinite(expires) && expires > 0;

    let accessMoved = false;
    let expiresMoved = false;
    if (accessToken) {
      try {
        await session.setItem(cfg.accessTokenKey, accessToken);
        accessMoved = true;
      } catch (_err) {
        accessMoved = false;
      }
    }
    if (hasExpires) {
      try {
        await session.setItem(cfg.expiresKey, String(expires));
        expiresMoved = true;
      } catch (_err) {
        expiresMoved = false;
      }
    }
    if (accessMoved) safeStoreRemove(cfg.accessTokenKey);
    if (expiresMoved) safeStoreRemove(cfg.expiresKey);
    return accessMoved || expiresMoved;
  }

  return {
    provider: providerName,
    config: cfg,
    isConnected,
    getAccessToken,
    launchAuthFlow,
    exchangeCode,
    refreshAccessToken,
    clearCredentials,
    migrateLegacyTokens
  };
}
