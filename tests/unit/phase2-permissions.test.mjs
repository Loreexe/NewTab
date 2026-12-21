import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  originPattern,
  hasOriginPermission,
  requestOriginPermission,
  ensureRssPermissions,
  requestRssPermissions
} from '../../src/core/permissions.js';

afterEach(() => {
  delete globalThis.chrome;
});

function installChromePermissions({ contains, request } = {}) {
  globalThis.chrome = {
    runtime: {},
    permissions: {
      contains: contains || vi.fn(),
      request: request || vi.fn()
    }
  };
  return globalThis.chrome.permissions;
}

describe('permessi on-demand', () => {
  it('originPattern costruisce pattern http/https ignorando la porta', () => {
    expect(originPattern('https://www.ansa.it/sito/rss.xml')).toBe('https://www.ansa.it/*');
    expect(originPattern('https://example.com:8443/feed')).toBe('https://example.com/*');
    expect(originPattern('http://localhost:11434/v1')).toBe('http://localhost/*');
    expect(originPattern('ftp://example.com/file')).toBeNull();
    expect(originPattern('not a url')).toBeNull();
    expect(originPattern(null)).toBeNull();
  });

  it('hasOriginPermission usa chrome.permissions.contains e ritorna false se API assente', async () => {
    const contains = vi.fn(async () => true);
    installChromePermissions({ contains });
    expect(await hasOriginPermission('https://example.com/feed')).toBe(true);
    expect(contains).toHaveBeenCalledWith({ origins: ['https://example.com/*'] }, expect.any(Function));

    expect(await hasOriginPermission('ftp://example.com/feed')).toBe(false);
    delete globalThis.chrome;
    expect(await hasOriginPermission('https://example.com/feed')).toBe(false);
  });

  it('hasOriginPermission supporta callback e lastError', async () => {
    const contains = vi.fn((_info, callback) => callback(true));
    installChromePermissions({ contains });
    expect(await hasOriginPermission('https://example.com/feed')).toBe(true);

    globalThis.chrome.runtime.lastError = { message: 'errore permessi' };
    expect(await hasOriginPermission('https://example.com/feed')).toBe(false);
  });

  it('requestOriginPermission richiede l’origine e gestisce esito/lastError', async () => {
    const request = vi.fn(async () => true);
    installChromePermissions({ request });
    expect(await requestOriginPermission('https://example.com:444/feed')).toBe(true);
    expect(request).toHaveBeenCalledWith({ origins: ['https://example.com/*'] }, expect.any(Function));

    request.mockImplementation(async () => false);
    expect(await requestOriginPermission('https://example.com/feed')).toBe(false);
    expect(await requestOriginPermission('mailto:test@example.com')).toBe(false);

    delete globalThis.chrome;
    expect(await requestOriginPermission('https://example.com/feed')).toBe(false);
  });

  it('ensureRssPermissions divide granted e missing senza chiamare request', async () => {
    const contains = vi.fn(async (info) => info.origins[0] === 'https://a.com/*');
    const request = vi.fn();
    installChromePermissions({ contains, request });

    const feeds = [
      { name: 'A', url: 'https://a.com/rss.xml' },
      { name: 'B', url: 'http://b.com:8080/feed' },
      'ftp://ignorato.example/feed',
      { name: 'A2', url: 'https://a.com/altro.xml' }
    ];
    const result = await ensureRssPermissions(feeds);
    expect(result).toEqual({
      granted: ['https://a.com/rss.xml', 'https://a.com/altro.xml'],
      missing: ['http://b.com:8080/feed']
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('requestRssPermissions richiede una sola volta le origini mancanti', async () => {
    const request = vi.fn(async () => true);
    const contains = vi.fn(async () => false);
    installChromePermissions({ contains, request });

    const feeds = [
      { url: 'https://a.com/feed.xml' },
      { url: 'https://a.com/alt.xml' },
      { url: 'http://b.com/feed' }
    ];
    const result = await requestRssPermissions(feeds);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      { origins: ['https://a.com/*', 'http://b.com/*'] },
      expect.any(Function)
    );
    expect(result).toEqual({
      granted: ['https://a.com/feed.xml', 'https://a.com/alt.xml', 'http://b.com/feed'],
      missing: []
    });
  });

  it('requestRssPermissions non chiama request se tutto è già concesso o l’utente nega', async () => {
    const request = vi.fn(async () => false);
    const contains = vi.fn(async () => true);
    installChromePermissions({ contains, request });
    const allGranted = await requestRssPermissions([{ url: 'https://a.com/feed' }]);
    expect(allGranted).toEqual({ granted: ['https://a.com/feed'], missing: [] });
    expect(request).not.toHaveBeenCalled();

    contains.mockImplementation(async () => false);
    const denied = await requestRssPermissions([{ url: 'https://a.com/feed' }]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(denied).toEqual({ granted: [], missing: ['https://a.com/feed'] });
  });
});
