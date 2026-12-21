// Export/import backup v2 con compatibilità per i backup v1.
import {
  BACKUP_APP_ID,
  SCHEMA_VERSION,
  isKnownKey,
  shouldExportInBackup,
  validateValue
} from './schema.js';

export function exportBackup(store, { includeSecrets = false } = {}) {
  if (!store || typeof store.exportAll !== 'function') {
    throw new TypeError('Store non valido');
  }

  const all = store.exportAll();
  const data = {};
  for (const [key, value] of Object.entries(all)) {
    if (!shouldExportInBackup(key, includeSecrets)) continue;
    data[key] = value;
  }

  return {
    _meta: {
      app: BACKUP_APP_ID,
      version: 2,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      secretsIncluded: Boolean(includeSecrets)
    },
    data
  };
}

export function importBackup(store, payload, { validateOnly = false } = {}) {
  const result = { imported: [], skipped: [], errors: [] };

  if (!store || typeof store.set !== 'function') {
    result.errors.push({ key: '_store', error: 'Store non valido' });
    return result;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    result.errors.push({ key: '_payload', error: 'Backup non valido' });
    return result;
  }

  const hasV2Data = payload.data
    && typeof payload.data === 'object'
    && !Array.isArray(payload.data);

  const entries = hasV2Data
    ? Object.entries(payload.data)
    : Object.entries(payload).filter(([key]) => key !== '_meta');

  if (entries.length === 0) {
    result.errors.push({ key: '_payload', error: 'Backup vuoto' });
    return result;
  }

  for (const [key, value] of entries) {
    if (!isKnownKey(key)) {
      result.skipped.push(key);
      continue;
    }
    if (value === null || value === undefined) {
      result.skipped.push(key);
      continue;
    }

    const validation = validateValue(key, value);
    if (!validation.ok) {
      result.errors.push({ key, error: validation.error });
      continue;
    }

    if (validateOnly) {
      result.imported.push(key);
      continue;
    }

    try {
      store.set(key, validation.value);
      result.imported.push(key);
    } catch (err) {
      result.errors.push({ key, error: err && err.message ? err.message : String(err) });
    }
  }

  return result;
}
