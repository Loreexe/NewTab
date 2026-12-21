// Gestione permessi host on-demand (chrome.permissions).
// originPattern produce un match pattern Chrome valido ignorando la porta.

function getPermissionsApi() {
  try {
    if (typeof chrome !== 'undefined' && chrome.permissions) return chrome.permissions;
  } catch (_err) {
    // ignore
  }
  return null;
}

export function originPattern(url) {
  const raw = typeof url === 'string'
    ? url.trim()
    : (url && typeof url.href === 'string' ? url.href : '');
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (_err) {
    return null;
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') return null;
  if (!parsed.hostname) return null;
  return `${protocol}//${parsed.hostname}/*`;
}

function invokePermissions(method, arg) {
  return new Promise((resolve, reject) => {
    const api = getPermissionsApi();
    if (!api || typeof api[method] !== 'function') {
      reject(new Error('chrome.permissions non disponibile'));
      return;
    }
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    const callback = (result) => {
      let lastError = null;
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
          lastError = chrome.runtime.lastError.message || String(chrome.runtime.lastError);
        }
      } catch (_err) {
        // ignore
      }
      if (lastError) {
        finish(reject, new Error(lastError));
        return;
      }
      finish(resolve, result);
    };
    try {
      const maybe = api[method](arg, callback);
      if (maybe && typeof maybe.then === 'function') {
        maybe.then(
          (result) => finish(resolve, result),
          (err) => finish(reject, err instanceof Error ? err : new Error(String(err)))
        );
      } else if (maybe !== undefined) {
        finish(resolve, maybe);
      }
    } catch (err) {
      finish(reject, err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export async function hasOriginPermission(url) {
  const pattern = originPattern(url);
  if (!pattern) return false;
  const api = getPermissionsApi();
  if (!api || typeof api.contains !== 'function') return false;
  try {
    const result = await invokePermissions('contains', { origins: [pattern] });
    return Boolean(result);
  } catch (_err) {
    return false;
  }
}

export async function requestOriginPermission(url) {
  const pattern = originPattern(url);
  if (!pattern) return false;
  const api = getPermissionsApi();
  if (!api || typeof api.request !== 'function') return false;
  try {
    const granted = await invokePermissions('request', { origins: [pattern] });
    return Boolean(granted);
  } catch (_err) {
    return false;
  }
}

function extractFeedUrls(feeds) {
  if (!Array.isArray(feeds)) return [];
  const urls = [];
  const seen = new Set();
  feeds.forEach((feed) => {
    const raw = typeof feed === 'string'
      ? feed
      : (feed && typeof feed.url === 'string' ? feed.url : '');
    const url = raw.trim();
    if (!url) return;
    if (!originPattern(url)) return;
    if (seen.has(url)) return;
    seen.add(url);
    urls.push(url);
  });
  return urls;
}

export async function ensureRssPermissions(feeds) {
  const urls = extractFeedUrls(feeds);
  const result = { granted: [], missing: [] };
  if (urls.length === 0) return result;

  const patternStatus = new Map();
  for (const url of urls) {
    const pattern = originPattern(url);
    if (!patternStatus.has(pattern)) {
      patternStatus.set(pattern, await hasOriginPermission(url));
    }
    if (patternStatus.get(pattern)) {
      result.granted.push(url);
    } else {
      result.missing.push(url);
    }
  }
  return result;
}

export async function requestRssPermissions(feeds) {
  const latest = await ensureRssPermissions(feeds);
  if (latest.missing.length === 0) return latest;

  const patterns = [];
  const seen = new Set();
  latest.missing.forEach((url) => {
    const pattern = originPattern(url);
    if (pattern && !seen.has(pattern)) {
      seen.add(pattern);
      patterns.push(pattern);
    }
  });
  if (patterns.length === 0) return latest;

  const api = getPermissionsApi();
  if (!api || typeof api.request !== 'function') return latest;

  let granted = false;
  try {
    granted = Boolean(await invokePermissions('request', { origins: patterns }));
  } catch (_err) {
    granted = false;
  }
  if (!granted) return latest;
  return { granted: extractFeedUrls(feeds), missing: [] };
}
