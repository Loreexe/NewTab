import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC_DIR = path.join(ROOT, 'src');
const manifestPath = path.join(SRC_DIR, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const indexHtmlPath = path.join(SRC_DIR, 'index.html');
const indexHtml = readFileSync(indexHtmlPath, 'utf8');

describe('manifest MV3', () => {
  it('è un manifest MV3', () => {
    expect(manifest.manifest_version).toBe(3);
  });

  it('applica la CSP strict con script-src self e object-src self', () => {
    const csp = manifest.content_security_policy?.extension_pages ?? '';
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'self'");
  });

  it('sovrascrive la nuova scheda con index.html e il file esiste', () => {
    expect(manifest.chrome_url_overrides?.newtab).toBe('index.html');
    expect(existsSync(indexHtmlPath)).toBe(true);
    expect(indexHtml.length).toBeGreaterThan(0);
  });

  it('index.html non contiene script inline né handler inline', () => {
    const scriptTags = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scriptTags.length).toBeGreaterThan(0);

    for (const [, attrs, body] of scriptTags) {
      expect(attrs).toMatch(/\bsrc\s*=\s*["'][^"']+["']/i);
      expect(body.trim()).toBe('');
    }

    // Nessun attributo evento inline (onclick, onchange, ...).
    expect(indexHtml).not.toMatch(/<[^>]+\son[a-z]+\s*=/i);
  });

  it('tutti gli script referenziati da index.html esistono in src/', () => {
    const srcs = [...indexHtml.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)]
      .map((m) => m[1]);
    expect(srcs.length).toBeGreaterThan(0);
    for (const src of srcs) {
      expect(src, `script mancante: ${src}`).not.toMatch(/^https?:\/\//i);
      expect(existsSync(path.join(SRC_DIR, src)), `script mancante: ${src}`).toBe(true);
    }
  });
});
