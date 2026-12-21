import { describe, it, expect, vi } from 'vitest';
import { createOAuthClient, PROVIDERS } from '../../src/core/oauth-client.js';

function createMemoryStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get(key) {
      if (map.has(key)) return map.get(key);
      return key.endsWith('_at') ? 0 : '';
    },
    set(key, value) {
      map.set(key, value);
      return value;
    },
    remove(key) {
      map.delete(key);
    }
  };
}

function createMemorySession(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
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

function createResponse(status, data, headers = {}) {
  const lowerHeaders = {};
  Object.keys(headers).forEach((key) => {
    lowerHeaders[key.toLowerCase()] = headers[key];
  });
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return lowerHeaders[String(name).toLowerCase()] ?? null;
      }
    },
    async json() {
      return data;
    }
  };
}

function createFakePkce() {
  return {
    generateRandomString(length) {
      const base = length === 32 ? 'state' : 'verifier';
      return base.padEnd(length, 'x').slice(0, length);
    },
    async generateCodeChallenge(verifier) {
      return `challenge-${verifier.length}`;
    }
  };
}

const FIXED_NOW = 1_000_000;

function createClient(overrides = {}) {
  const store = overrides.store || createMemoryStore({
    spotify_client_id: 'spotify-cid'
  });
  const session = overrides.session || createMemorySession();
  const fetchFn = overrides.fetchFn || vi.fn();
  return {
    store,
    session,
    fetchFn,
    client: createOAuthClient({
      provider: overrides.provider || 'spotify',
      store,
      session,
      fetchFn,
      identity: overrides.identity || { launchWebAuthFlow: vi.fn() },
      redirectUri: overrides.redirectUri || 'https://ext.chromiumapp.org/',
      now: () => FIXED_NOW,
      pkce: overrides.pkce || createFakePkce()
    })
  };
}

describe('OAuth client condiviso', () => {
  it('espone provider con chiavi schema e scope reali di calendario.js', () => {
    expect(PROVIDERS.spotify.clientIdKey).toBe('spotify_client_id');
    expect(PROVIDERS.spotify.clientSecretKey).toBeNull();
    expect(PROVIDERS.spotify.scopes).toBe('user-read-playback-state user-modify-playback-state');
    expect(PROVIDERS.google.clientSecretKey).toBe('google_client_secret');
    expect(PROVIDERS.google.scopes).toContain('https://www.googleapis.com/auth/calendar.events');
    expect(PROVIDERS.google.scopes).toContain('https://www.googleapis.com/auth/calendar.readonly');
  });

  it('launchAuthFlow costruisce URL PKCE/state, scambia il code e salva i token', async () => {
    const fetchFn = vi.fn(async () => createResponse(200, {
      access_token: 'acc-1',
      refresh_token: 'ref-1',
      expires_in: 3600
    }));
    let capturedAuth = null;
    const identity = {
      launchWebAuthFlow(opts, callback) {
        capturedAuth = opts;
        const parsed = new URL(opts.url);
        const state = parsed.searchParams.get('state');
        callback(`https://ext.chromiumapp.org/?code=code-1&state=${encodeURIComponent(state)}`);
      }
    };
    const { client, store, session } = createClient({ fetchFn, identity });

    const token = await client.launchAuthFlow();
    expect(token).toBe('acc-1');

    expect(capturedAuth.interactive).toBe(true);
    const authUrl = new URL(capturedAuth.url);
    expect(authUrl.origin + authUrl.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(authUrl.searchParams.get('client_id')).toBe('spotify-cid');
    expect(authUrl.searchParams.get('response_type')).toBe('code');
    expect(authUrl.searchParams.get('redirect_uri')).toBe('https://ext.chromiumapp.org/');
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authUrl.searchParams.get('code_challenge')).toBe('challenge-64');
    expect(authUrl.searchParams.get('scope')).toBe('user-read-playback-state user-modify-playback-state');
    expect(authUrl.searchParams.get('state')).toBe('state'.padEnd(32, 'x'));

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, options, timeoutMs] = fetchFn.mock.calls[0];
    expect(url).toBe('https://accounts.spotify.com/api/token');
    expect(options.method).toBe('POST');
    expect(timeoutMs).toBeGreaterThan(0);
    const body = options.body;
    expect(body.get('client_id')).toBe('spotify-cid');
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('code-1');
    expect(body.get('redirect_uri')).toBe('https://ext.chromiumapp.org/');
    expect(body.get('code_verifier')).toBe('verifier'.padEnd(64, 'x'));
    expect(body.get('client_secret')).toBeNull();

    expect(store.get('spotify_refresh_token')).toBe('ref-1');
    expect(session.map.get('spotify_access_token')).toBe('acc-1');
    expect(session.map.get('spotify_expires_at')).toBe(String(FIXED_NOW + 3600 * 1000));
    expect(await client.isConnected()).toBe(true);
  });

  it('Google includ auth params, scope e client_secret nello scambio/refresh', async () => {
    const store = createMemoryStore({
      google_client_id: 'gcid',
      google_client_secret: 'gsecret'
    });
    const fetchFn = vi.fn(async () => createResponse(200, {
      access_token: 'gacc',
      refresh_token: 'gref',
      expires_in: 1800
    }));
    let authUrl = null;
    const identity = {
      launchWebAuthFlow(opts, callback) {
        authUrl = new URL(opts.url);
        const state = authUrl.searchParams.get('state');
        callback(`https://ext.chromiumapp.org/?code=gcode&state=${state}`);
      }
    };
    const { client, session } = createClient({
      provider: 'google',
      store,
      fetchFn,
      identity
    });

    await client.launchAuthFlow();
    expect(authUrl.searchParams.get('access_type')).toBe('offline');
    expect(authUrl.searchParams.get('prompt')).toBe('consent');
    expect(authUrl.searchParams.get('scope')).toBe(PROVIDERS.google.scopes);
    const exchangeBody = fetchFn.mock.calls[0][1].body;
    expect(exchangeBody.get('client_secret')).toBe('gsecret');
    expect(session.map.get('google_calendar_access_token')).toBe('gacc');

    // Refresh automatico: include il secret e aggiorna l'access token in sessione.
    fetchFn.mockClear();
    fetchFn.mockImplementation(async () => createResponse(200, {
      access_token: 'gacc-2',
      expires_in: 3600
    }));
    session.map.set('google_calendar_expires_at', String(FIXED_NOW + 10_000));
    const refreshed = await client.getAccessToken();
    expect(refreshed).toBe('gacc-2');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const refreshBody = fetchFn.mock.calls[0][1].body;
    expect(refreshBody.get('grant_type')).toBe('refresh_token');
    expect(refreshBody.get('refresh_token')).toBe('gref');
    expect(refreshBody.get('client_secret')).toBe('gsecret');
  });

  it('getAccessToken riusa un token valido senza chiamare fetch', async () => {
    const fetchFn = vi.fn();
    const session = createMemorySession({
      spotify_access_token: 'valid-token',
      spotify_expires_at: String(FIXED_NOW + 10 * 60 * 1000)
    });
    const { client } = createClient({ fetchFn, session });
    expect(await client.getAccessToken()).toBe('valid-token');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('getAccessToken fa refresh automatico e condivide la richiesta (single-flight)', async () => {
    const store = createMemoryStore({
      spotify_client_id: 'spotify-cid',
      spotify_refresh_token: 'ref-old'
    });
    const session = createMemorySession({
      spotify_access_token: 'expired',
      spotify_expires_at: String(FIXED_NOW + 30_000)
    });
    let resolveFetch;
    const pending = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    const fetchFn = vi.fn(() => pending);
    const { client } = createClient({ store, session, fetchFn });

    const p1 = client.getAccessToken();
    const p2 = client.getAccessToken();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchFn).toHaveBeenCalledTimes(1);
    resolveFetch(createResponse(200, {
      access_token: 'fresh',
      refresh_token: 'ref-new',
      expires_in: 3600
    }));
    const [t1, t2] = await Promise.all([p1, p2]);
    expect(t1).toBe('fresh');
    expect(t2).toBe('fresh');
    expect(session.map.get('spotify_access_token')).toBe('fresh');
    expect(store.get('spotify_refresh_token')).toBe('ref-new');
    expect(fetchFn.mock.calls[0][1].body.get('grant_type')).toBe('refresh_token');
    expect(fetchFn.mock.calls[0][1].body.get('refresh_token')).toBe('ref-old');
  });

  it('getAccessToken/refresh puliscono le credenziali su invalid_grant/400', async () => {
    const store = createMemoryStore({
      spotify_client_id: 'spotify-cid',
      spotify_refresh_token: 'revoked'
    });
    const session = createMemorySession({
      spotify_access_token: 'old',
      spotify_expires_at: String(FIXED_NOW)
    });
    const fetchFn = vi.fn(async () => createResponse(400, {
      error: 'invalid_grant',
      error_description: 'Refresh token revoked'
    }));
    const { client } = createClient({ store, session, fetchFn });
    expect(await client.getAccessToken()).toBeNull();
    expect(store.get('spotify_refresh_token')).toBe('');
    expect(session.map.has('spotify_access_token')).toBe(false);
    expect(session.map.has('spotify_expires_at')).toBe(false);
    expect(await client.isConnected()).toBe(false);
  });

  it('launchAuthFlow ritorna null se l’utente annulla', async () => {
    const fetchFn = vi.fn();
    const identity = {
      launchWebAuthFlow() {
        return Promise.reject(new Error('The user did not approve access.'));
      }
    };
    const { client } = createClient({ fetchFn, identity });
    expect(await client.launchAuthFlow()).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('launchAuthFlow rifiuta state non valido', async () => {
    const fetchFn = vi.fn();
    const identity = {
      launchWebAuthFlow(_opts, callback) {
        callback('https://ext.chromiumapp.org/?code=c&state=wrong');
      }
    };
    const { client } = createClient({ fetchFn, identity });
    await expect(client.launchAuthFlow()).rejects.toThrow(/Stato OAuth non valido/);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('exchangeCode espone retryAfterMs su HTTP 429', async () => {
    const fetchFn = vi.fn(async () => createResponse(429, { error: 'rate_limited' }, { 'Retry-After': '5' }));
    const { client } = createClient({ fetchFn });
    await expect(client.exchangeCode('code', 'verifier')).rejects.toMatchObject({
      status: 429,
      retryAfterMs: 5000
    });
  });

  it('migrateLegacyTokens sposta access/expires dallo store alla sessione e li rimuove dallo store', async () => {
    const store = createMemoryStore({
      spotify_client_id: 'spotify-cid',
      spotify_access_token: 'legacy-access',
      spotify_expires_at: 123456
    });
    const session = createMemorySession();
    const { client } = createClient({ store, session });

    const moved = await client.migrateLegacyTokens();
    expect(moved).toBe(true);
    expect(session.map.get('spotify_access_token')).toBe('legacy-access');
    expect(session.map.get('spotify_expires_at')).toBe('123456');
    expect(store.map.has('spotify_access_token')).toBe(false);
    expect(store.map.has('spotify_expires_at')).toBe(false);
    expect(store.map.get('spotify_client_id')).toBe('spotify-cid');

    const again = await client.migrateLegacyTokens();
    expect(again).toBe(false);
  });
});
