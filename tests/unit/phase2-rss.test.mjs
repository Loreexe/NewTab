import { describe, it, expect, vi } from 'vitest';
import {
  parseFeedXml,
  fetchFeed,
  getRssCacheKey,
  decodeXmlEntities
} from '../../src/core/providers/rss.js';

const RSS_FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Test Feed</title>
    <item>
      <title><![CDATA[Notizia & CDATA]]></title>
      <link>/news/prima</link>
      <pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Seconda &amp; entit&#224; &#x27;ok&#x27;</title>
      <link>https://example.com/seconda?a=1&amp;b=2</link>
      <pubDate>Tue, 22 Dec 2026 11:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

const ATOM_FIXTURE = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Blog</title>
  <entry>
    <title>Titolo Atom</title>
    <link rel="self" href="/self/1"/>
    <link rel="alternate" href="/post/uno"/>
    <updated>2026-12-21T09:00:00Z</updated>
  </entry>
  <entry>
    <title><![CDATA[Con CDATA]]></title>
    <link href="https://other.example/post/due"/>
    <published>2026-12-20T08:00:00Z</published>
  </entry>
</feed>`;

describe('provider RSS', () => {
  it('decodifica entità XML base, numeriche e CDATA', () => {
    expect(decodeXmlEntities('&amp; &lt; &gt; &quot; &#39; &apos;')).toBe('& < > " \' \'');
    expect(decodeXmlEntities('&#232; &#x27;')).toBe('è \'');
    expect(decodeXmlEntities('&sconosciuta;')).toBe('&sconosciuta;');
  });

  it('parseFeedXml supporta RSS 2.0 e risolve link relativi con baseUrl', () => {
    const items = parseFeedXml(RSS_FIXTURE, { baseUrl: 'https://example.com/feed.xml' });
    expect(items).toEqual([
      {
        title: 'Notizia & CDATA',
        link: 'https://example.com/news/prima',
        pubDate: 'Mon, 21 Dec 2026 10:00:00 GMT'
      },
      {
        title: 'Seconda & entità \'ok\'',
        link: 'https://example.com/seconda?a=1&b=2',
        pubDate: 'Tue, 22 Dec 2026 11:00:00 GMT'
      }
    ]);
  });

  it('parseFeedXml supporta Atom (link href, alternate, published/updated)', () => {
    const items = parseFeedXml(ATOM_FIXTURE, { baseUrl: 'https://example.com/atom.xml' });
    expect(items).toEqual([
      {
        title: 'Titolo Atom',
        link: 'https://example.com/post/uno',
        pubDate: '2026-12-21T09:00:00Z'
      },
      {
        title: 'Con CDATA',
        link: 'https://other.example/post/due',
        pubDate: '2026-12-20T08:00:00Z'
      }
    ]);
  });

  it('parseFeedXml limita a 20 elementi', () => {
    const entries = Array.from({ length: 25 }, (_, i) => (
      `<item><title>T${i}</title><link>https://example.com/${i}</link><pubDate>2026-01-01</pubDate></item>`
    )).join('');
    const xml = `<rss><channel>${entries}</channel></rss>`;
    const items = parseFeedXml(xml);
    expect(items).toHaveLength(20);
    expect(items[0].title).toBe('T0');
    expect(items[19].title).toBe('T19');
  });

  it('parseFeedXml lancia Feed non valido su input non riconosciuto', () => {
    expect(() => parseFeedXml('non è xml')).toThrow(/Feed non valido/);
    expect(() => parseFeedXml('')).toThrow(/Feed non valido/);
    expect(() => parseFeedXml('<html><body>ciao</body></html>')).toThrow(/Feed non valido/);
    expect(() => parseFeedXml(null)).toThrow(/Feed non valido/);
  });

  it('parseFeedXml accetta un feed valido vuoto', () => {
    expect(parseFeedXml('<rss version="2.0"><channel><title>Vuoto</title></channel></rss>')).toEqual([]);
  });

  it('fetchFeed scarica il testo, usa fetchFn iniettabile e manda baseUrl al parser', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      async text() {
        return RSS_FIXTURE;
      }
    }));
    const items = await fetchFeed('https://example.com/feed.xml', { fetchFn, timeoutMs: 4321 });
    expect(items[0].link).toBe('https://example.com/news/prima');
    expect(fetchFn).toHaveBeenCalledWith('https://example.com/feed.xml', {}, 4321);
  });

  it('fetchFeed lancia HTTP ... su risposta non ok', async () => {
    const fetchFn = vi.fn(async () => ({ ok: false, status: 503 }));
    await expect(fetchFeed('https://example.com/feed.xml', { fetchFn })).rejects.toThrow('HTTP 503');
  });

  it('fetchFeed propaga Feed non valido su XML non riconosciuto', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      async text() {
        return 'not a feed';
      }
    }));
    await expect(fetchFeed('https://example.com/feed.xml', { fetchFn })).rejects.toThrow(/Feed non valido/);
  });

  it('getRssCacheKey replica l’hash storico di central-tabs.js', () => {
    expect(getRssCacheKey('https://example.com/feed.xml')).toBe('rss_cache_sshii0');
    expect(getRssCacheKey('https://example.com/feed.xml')).toBe(getRssCacheKey('https://example.com/feed.xml'));
    expect(getRssCacheKey('https://example.com/feed.xml')).not.toBe(getRssCacheKey('https://example.org/feed.xml'));
    expect(getRssCacheKey(undefined)).toBe('rss_cache_0');
  });
});
