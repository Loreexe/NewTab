// Harness Playwright per caricare l'estensione unpacked da src/ in Chromium.
// Uso esclusivamente dev/test: non fa parte del runtime MV3.
import { chromium } from 'playwright';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SRC_DIR = path.join(PROJECT_ROOT, 'src');
export const FIXED_TIME_ISO = '2026-03-15T10:00:00Z';

const RSS_STUB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Feed stub</title><link>https://example.invalid/</link><description>Fixture</description>
<item><title>Notizia fixture 1</title><link>https://example.invalid/news/1</link><pubDate>Sun, 15 Mar 2026 08:30:00 +0100</pubDate><description>Contenuto deterministico per la baseline visuale.</description></item>
<item><title>Notizia fixture 2 &amp; aggiornamenti</title><link>https://example.invalid/news/2</link><pubDate>Sun, 15 Mar 2026 07:15:00 +0100</pubDate><description>Seconda notizia stub, nessuna richiesta di rete reale.</description></item>
<item><title>Notizia fixture 3</title><link>https://example.invalid/news/3</link><pubDate>Sat, 14 Mar 2026 18:45:00 +0100</pubDate><description>Terza notizia stub per verificare la tab RSS.</description></item>
</channel></rss>`;

function readOptionalJson(relativePath) {
  try {
    const filePath = path.join(PROJECT_ROOT, relativePath);
    if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_err) { /* fixture opzionale */ }
  return null;
}

function readOptionalText(relativePath) {
  try {
    const filePath = path.join(PROJECT_ROOT, relativePath);
    if (fs.existsSync(filePath)) return fs.readFileSync(filePath, 'utf8');
  } catch (_err) { /* fixture opzionale */ }
  return null;
}

// Calcola l'extension ID dalla chiave DER base64 del manifest:
// SHA-256 -> primi 16 byte -> ogni nibble (0-f) mappato su a-p.
export function computeExtensionIdFromKey(base64Key) {
  const digest = crypto.createHash('sha256').update(Buffer.from(base64Key, 'base64')).digest();
  let id = '';
  for (let i = 0; i < 16; i++) {
    id += String.fromCharCode(97 + (digest[i] >> 4));
    id += String.fromCharCode(97 + (digest[i] & 0x0f));
  }
  return id;
}

export function getExtensionId(extDir = SRC_DIR) {
  const manifestPath = path.join(extDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest.key || typeof manifest.key !== 'string') {
    throw new Error(`manifest.json senza campo "key": impossibile derivare l'extension id da ${manifestPath}`);
  }
  return computeExtensionIdFromKey(manifest.key);
}

// Trova il Chromium "full" (non headless_shell) nella cache Playwright.
export function findChromiumExecutable() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) {
    candidates.push(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE);
  }

  const cacheRoots = [];
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) {
    cacheRoots.push(process.env.PLAYWRIGHT_BROWSERS_PATH);
  }
  cacheRoots.push(
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : ''
  );

  const relativeBins = [
    path.join('chrome-linux64', 'chrome'),
    path.join('chrome-linux', 'chrome'),
    path.join('chrome-win64', 'chrome.exe'),
    path.join('chrome-win', 'chrome.exe'),
    path.join('chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium')
  ];

  for (const cacheRoot of cacheRoots.filter(Boolean)) {
    if (!fs.existsSync(cacheRoot)) continue;
    const entries = fs.readdirSync(cacheRoot)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => {
        const na = parseInt(a.split('-')[1], 10);
        const nb = parseInt(b.split('-')[1], 10);
        return nb - na;
      });
    for (const entry of entries) {
      for (const rel of relativeBins) {
        candidates.push(path.join(cacheRoot, entry, rel));
      }
    }
  }

  // Fallback: percorso calcolato da Playwright (solo se non è l'headless shell).
  try {
    const bundled = chromium.executablePath();
    if (bundled && !bundled.includes('headless_shell') && !bundled.includes('headless-shell')) {
      candidates.push(bundled);
    }
  } catch (_err) {
    // ignora: si proveranno i candidati espliciti
  }

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }

  throw new Error(
    'Nessun Chromium "full" trovato. Esegui `npx playwright install chromium` oppure imposta PLAYWRIGHT_CHROMIUM_EXECUTABLE.'
  );
}

// In alcuni ambienti container mancano librerie di sistema (es. libatk).
// Se esistono directory di librerie note, le aggiunge a LD_LIBRARY_PATH prima del launch.
function ensureChromiumLibPath() {
  if (process.platform !== 'linux') return;
  const extraDirs = [
    process.env.NEWTAB_CHROMIUM_LIB_DIR,
    '/tmp/opencode/chromelibs/root/usr/lib/x86_64-linux-gnu',
    '/tmp/opencode/libs/root/usr/lib/x86_64-linux-gnu'
  ].filter((dir) => dir && fs.existsSync(dir));
  if (extraDirs.length === 0) return;
  const current = (process.env.LD_LIBRARY_PATH || '').split(path.delimiter).filter(Boolean);
  const merged = [...extraDirs.filter((dir) => !current.includes(dir)), ...current];
  process.env.LD_LIBRARY_PATH = merged.join(path.delimiter);
}

export async function waitForAppReady(page) {
  await page.waitForLoadState('load');
  await page.waitForFunction(() => {
    if (document.readyState !== 'complete') return false;
    if (document.documentElement.dataset.appReady === 'true') {
      // app v2 (ES modules)
    } else if (!(window.AppStorage && window.CentralTabs)) {
      // app legacy v1.2.2 (usata per rigenerare le baseline Fase 0)
      return false;
    }
    const clock = document.getElementById('clock');
    if (!clock || !clock.textContent.trim()) return false;
    const sidebar = document.getElementById('sidebar-right-container');
    if (!sidebar || sidebar.childElementCount === 0) return false;
    return true;
  }, null, { timeout: 20000 });

  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (_err) { /* ignore */ }
    }
    const images = Array.from(document.images);
    await Promise.all(images.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
        setTimeout(resolve, 2000);
      });
    }));
  });

  // Lascia completare i piccoli timeout UI (logo ricerca 150ms, transizioni).
  await page.waitForTimeout(500);
}

export async function launchExtension(options = {}) {
  const {
    extDir = SRC_DIR,
    userDataDir: providedUserDataDir,
    headless = true,
    viewport = { width: 1440, height: 900 },
    fixedTime = FIXED_TIME_ISO,
    locale = 'it-IT',
    timezoneId = 'Europe/Rome'
  } = options;

  const absoluteExtDir = path.resolve(extDir);
  const extensionId = getExtensionId(absoluteExtDir);
  const extensionUrl = `chrome-extension://${extensionId}/index.html`;
  const manifestRaw = fs.readFileSync(path.join(absoluteExtDir, 'manifest.json'), 'utf8');
  const executablePath = findChromiumExecutable();
  ensureChromiumLibPath();

  const ownsUserDataDir = !providedUserDataDir;
  const userDataDir = providedUserDataDir
    || fs.mkdtempSync(path.join(os.tmpdir(), 'newtab-extension-'));

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless,
    executablePath,
    viewport,
    locale,
    timezoneId,
    colorScheme: 'dark',
    deviceScaleFactor: 1,
    args: [
      `--disable-extensions-except=${absoluteExtDir}`,
      `--load-extension=${absoluteExtDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-component-update',
      '--disable-dev-shm-usage'
    ]
  });

  const errors = {
    console: [],
    page: []
  };
  const externalRequests = [];

  function attachPageListeners(page) {
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.console.push({
          text: msg.text(),
          location: msg.location(),
          url: page.url()
        });
      }
    });
    page.on('pageerror', (err) => {
      errors.page.push({
        message: err.message,
        stack: err.stack || '',
        url: page.url()
      });
    });
  }

  context.on('page', attachPageListeners);
  for (const existingPage of context.pages()) attachPageListeners(existingPage);

  // Blocca/fulfill tutte le richieste HTTP(S) esterne per determinismo.
  await context.route(/^https?:\/\//, async (route) => {
    const request = route.request();
    const url = request.url();
    externalRequests.push({
      url,
      method: request.method(),
      resourceType: request.resourceType()
    });

    try {
      if (url.startsWith('https://raw.githubusercontent.com/') && url.endsWith('/src/manifest.json')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: manifestRaw
        });
        return;
      }
      // Feed RSS/Atom: fetch diretto (niente più rss2json).
      if (/^https:\/\/(www\.)?(ansa\.it|wired\.it|corriereobjects\.it)\//i.test(url)
        || url.startsWith('https://example.invalid/feed')) {
        const fixtureXml = url.includes('atom')
          ? readOptionalText('tests/fixtures/phase2/feed-atom.xml')
          : readOptionalText('tests/fixtures/phase2/feed-ansa.xml');
        await route.fulfill({
          status: 200,
          contentType: url.includes('atom') ? 'application/atom+xml' : 'application/rss+xml',
          body: fixtureXml || RSS_STUB_XML
        });
        return;
      }
      if (url.startsWith('https://api.openweathermap.org/data/2.5/forecast')) {
        const weather = readOptionalJson('tests/fixtures/phase2/weather-forecast.json');
        await route.fulfill({
          status: weather ? 200 : 404,
          contentType: 'application/json',
          body: weather ? JSON.stringify(weather) : '{}'
        });
        return;
      }
      if (url.startsWith('https://api.coingecko.com/api/v3/simple/price')) {
        const crypto = readOptionalJson('tests/fixtures/phase2/coingecko-prices.json') || {};
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(crypto) });
        return;
      }
      if (url.startsWith('https://query1.finance.yahoo.com/v8/finance/chart/')) {
        const yahoo = readOptionalJson('tests/fixtures/phase2/yahoo-aapl.json');
        await route.fulfill({
          status: yahoo ? 200 : 404,
          contentType: 'application/json',
          body: yahoo ? JSON.stringify(yahoo) : '{}'
        });
        return;
      }
      if (url.startsWith('https://api.spotify.com/v1/me/player')) {
        await route.fulfill({ status: 204, body: '' });
        return;
      }
      await route.fulfill({ status: 204, body: '' });
    } catch (_err) {
      // La pagina potrebbe essere stata chiusa durante il fulfill.
    }
  });

  const page = context.pages()[0] || await context.newPage();
  attachPageListeners(page);

  if (fixedTime) {
    await page.clock.setFixedTime(new Date(fixedTime));
  }

  async function seedStorage(fixture, { reload = true } = {}) {
    await page.evaluate(async (payload) => {
      try { window.localStorage.clear(); } catch (_err) { /* ignore */ }
      await chrome.storage.local.clear();
      const toSet = Object.assign({}, payload, { __appstorage_migrated_v1: 'true' });
      await chrome.storage.local.set(toSet);
    }, fixture);

    if (reload) {
      await page.reload({ waitUntil: 'load' });
      await waitForAppReady(page);
    }
  }

  async function reloadDashboard() {
    await page.reload({ waitUntil: 'load' });
    await waitForAppReady(page);
  }

  async function openDashboard({ seed = null } = {}) {
    await page.goto(extensionUrl, { waitUntil: 'load' });
    const runtimeId = await page.evaluate(() => {
      return (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) || null;
    });
    if (runtimeId !== extensionId) {
      throw new Error(`Extension id inatteso: atteso ${extensionId}, ottenuto ${runtimeId}`);
    }
    if (seed) {
      await seedStorage(seed, { reload: false });
      await reloadDashboard();
    } else {
      await waitForAppReady(page);
    }
    return page;
  }

  async function close() {
    try { await context.close(); } catch (_err) { /* ignore */ }
    if (ownsUserDataDir) {
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_err) { /* ignore */ }
    }
  }

  return {
    context,
    page,
    extensionId,
    extensionUrl,
    executablePath,
    errors,
    consoleErrors: errors.console,
    pageErrors: errors.page,
    externalRequests,
    seedStorage,
    reloadDashboard,
    openDashboard,
    waitForAppReady: () => waitForAppReady(page),
    close
  };
}
