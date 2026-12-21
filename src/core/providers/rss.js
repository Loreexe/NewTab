// Provider RSS/Atom diretto (senza rss2json e senza DOMParser).
// Parser puro usabile sia in browser sia nel service worker.
// Scelta documentata: un testo che non contiene un feed riconoscibile (rss/feed/rdf)
// lancia Error('Feed non valido'); un feed valido ma vuoto restituisce [].
import { AppNet } from '../../shared/net.js';

const MAX_ITEMS = 20;
const TAG_PREFIX = '(?:[A-Za-z0-9_.-]+:)?';

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

export function decodeXmlEntities(text) {
  const value = String(text ?? '');
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]+);/g, (match, entity) => {
    if (entity[0] === '#') {
      const isHex = entity[1] === 'x' || entity[1] === 'X';
      const code = parseInt(isHex ? entity.slice(2) : entity.slice(1), isHex ? 16 : 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch (_err) {
        return match;
      }
    }
    const lower = entity.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower)) {
      return NAMED_ENTITIES[lower];
    }
    return match;
  });
}

function decodeContent(raw) {
  if (raw === null || raw === undefined) return '';
  const text = String(raw);
  // I blocchi CDATA sono testo letterale (niente decodifica entità né strip tag);
  // il resto viene ripulito dai tag XML/HTML e poi decodificato.
  const parts = text.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/g);
  return parts
    .map((part) => {
      if (part.startsWith('<![CDATA[') && part.endsWith(']]>')) {
        return part.slice('<![CDATA['.length, -3);
      }
      return decodeXmlEntities(part.replace(/<[^>]*>/g, ''));
    })
    .join('')
    .trim();
}

function extractTagInner(block, localName) {
  const re = new RegExp(`<${TAG_PREFIX}${localName}\\b[^>]*>([\\s\\S]*?)<\\/${TAG_PREFIX}${localName}>`, 'i');
  const match = re.exec(block);
  return match ? match[1] : null;
}

function extractTagText(block, localName) {
  const inner = extractTagInner(block, localName);
  return inner === null ? '' : decodeContent(inner);
}

function parseAttributes(attrText) {
  const attrs = {};
  const re = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = re.exec(attrText)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] !== undefined ? match[2] : (match[3] !== undefined ? match[3] : '');
    attrs[name] = decodeXmlEntities(value);
  }
  return attrs;
}

function extractLink(block) {
  const textLink = extractTagText(block, 'link');
  if (textLink) return textLink;

  const links = [];
  const linkRe = new RegExp(`<${TAG_PREFIX}link\\b([^>]*)>`, 'gi');
  let match;
  while ((match = linkRe.exec(block)) !== null) {
    const attrs = parseAttributes(match[1]);
    if (!attrs.href) continue;
    const rel = (attrs.rel || '').trim().toLowerCase();
    links.push({ href: attrs.href.trim(), rel });
  }
  if (links.length === 0) return '';
  const alternate = links.find((entry) => entry.rel === '' || entry.rel === 'alternate');
  return (alternate || links[0]).href;
}

function resolveLink(link, baseUrl) {
  if (!link) return '';
  if (!baseUrl) return link;
  try {
    return new URL(link, baseUrl).href;
  } catch (_err) {
    return link;
  }
}

function extractItem(block, baseUrl) {
  const title = extractTagText(block, 'title');
  const rawLink = extractLink(block);
  const link = resolveLink(rawLink, baseUrl);
  const pubDate = extractTagText(block, 'pubDate')
    || extractTagText(block, 'published')
    || extractTagText(block, 'updated');
  return { title, link, pubDate };
}

export function parseFeedXml(xmlText, { baseUrl } = {}) {
  if (typeof xmlText !== 'string') {
    throw new Error('Feed non valido');
  }
  const xml = xmlText.replace(/^\uFEFF/, '').trim();
  if (!xml) {
    throw new Error('Feed non valido');
  }

  const feedMarker = new RegExp(
    `<${TAG_PREFIX}(?:rss|feed|rdf|channel)\\b`,
    'i'
  );
  if (!feedMarker.test(xml)) {
    throw new Error('Feed non valido');
  }

  const blocks = [];
  const pushMatches = (localName) => {
    const re = new RegExp(`<${TAG_PREFIX}${localName}\\b[^>]*>([\\s\\S]*?)<\\/${TAG_PREFIX}${localName}>`, 'gi');
    let match;
    while ((match = re.exec(xml)) !== null) {
      blocks.push(match[1]);
    }
  };

  const itemRe = new RegExp(`<${TAG_PREFIX}item\\b`, 'i');
  if (itemRe.test(xml)) {
    pushMatches('item');
  } else {
    pushMatches('entry');
  }

  return blocks.slice(0, MAX_ITEMS).map((block) => extractItem(block, baseUrl));
}

export function getRssCacheKey(url) {
  let hash = 0;
  const str = String(url || '');
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return 'rss_cache_' + Math.abs(hash).toString(36);
}

export async function fetchFeed(feedUrl, { fetchFn, timeoutMs = 15000 } = {}) {
  const url = String(feedUrl ?? '').trim();
  if (!url) {
    throw new Error('URL feed mancante');
  }

  const doFetch = typeof fetchFn === 'function' ? fetchFn : AppNet.fetchWithTimeout;

  let response;
  try {
    response = await doFetch(url, {}, timeoutMs);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Timeout durante il recupero del feed.');
    }
    throw err instanceof Error ? err : new Error(String(err));
  }

  if (!response || !response.ok) {
    const status = response ? response.status : '?';
    throw new Error(`HTTP ${status}`);
  }

  let text;
  try {
    text = await response.text();
  } catch (_err) {
    throw new Error('Feed non valido');
  }

  return parseFeedXml(text, { baseUrl: url });
}
