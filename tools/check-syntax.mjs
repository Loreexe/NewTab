#!/usr/bin/env node
// Verifica sintattica di tutti i file JS in src/ tramite `node --check`.
import { readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT, 'src');

function collectJsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectJsFiles(full));
    } else if (st.isFile() && entry.endsWith('.js')) {
      out.push(full);
    }
  }
  return out;
}

const files = collectJsFiles(SRC_DIR).sort();
const failures = [];

for (const file of files) {
  const rel = path.relative(ROOT, file);
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) {
    failures.push({ rel, output: (res.stderr || res.stdout || '').trim() });
  }
}

if (failures.length > 0) {
  console.error(`check:syntax: ${failures.length} file con errori su ${files.length}`);
  for (const failure of failures) {
    console.error(`\n✗ ${failure.rel}\n${failure.output}`);
  }
  process.exit(1);
}

console.log(`check:syntax: OK (${files.length} file JS verificati in src/)`);
