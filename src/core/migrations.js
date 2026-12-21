// Migrazione dati legacy v1 -> schema v2. Idempotente e non bloccante.
import {
  SCHEMA_VERSION,
  getDefault,
  getKeyDef,
  listKeys
} from './schema.js';

export const SCHEMA_VERSION_KEY = '__appstore_schema_version';

function errorMessage(err) {
  return err && err.message ? err.message : String(err);
}

export function migrateLegacyData(store, storage) {
  const report = { migrated: [], warnings: [] };

  try {
    if (!store || typeof store.get !== 'function' || typeof store.set !== 'function') {
      report.warnings.push('store non valido');
      return report;
    }
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      report.warnings.push('storage non valido');
      return report;
    }

    const currentRaw = storage.getItem(SCHEMA_VERSION_KEY);
    const current = currentRaw === null || currentRaw === undefined || currentRaw === ''
      ? 0
      : Number(currentRaw);
    if (Number.isFinite(current) && current >= SCHEMA_VERSION) {
      return report;
    }

    const applyKey = (key, value) => {
      try {
        store.set(key, value);
        report.migrated.push(key);
      } catch (err) {
        report.warnings.push(`${key}: ${errorMessage(err)}`);
      }
    };

    // gemini_api_key è l'alias legacy di chat_api_key. Non cancellare l'originale.
    try {
      const chatKey = store.get('chat_api_key');
      const geminiKey = store.get('gemini_api_key');
      const chatEmpty = typeof chatKey !== 'string' || chatKey.trim() === '';
      if (chatEmpty && typeof geminiKey === 'string' && geminiKey.trim() !== '') {
        applyKey('chat_api_key', geminiKey);
      }
    } catch (err) {
      report.warnings.push(`chat_api_key: ${errorMessage(err)}`);
    }

    // Modello Gemini legacy già migrato a runtime da chat.js in v1.
    try {
      if (store.get('chat_model') === 'gemini-2.5-flash') {
        applyKey('chat_model', 'gemini-1.5-flash');
      }
    } catch (err) {
      report.warnings.push(`chat_model: ${errorMessage(err)}`);
    }

    // Stringhe vuote dove il default è significativo.
    for (const key of ['profile_name', 'weather_lat', 'weather_lon']) {
      try {
        const raw = storage.getItem(key);
        if (raw !== null && raw !== undefined && String(raw).trim() === '') {
          const fallback = getDefault(key);
          if (typeof fallback === 'string' && fallback !== '') applyKey(key, fallback);
        }
      } catch (err) {
        report.warnings.push(`${key}: ${errorMessage(err)}`);
      }
    }

    // JSON vuoti, "null" o corrotti: ripristina il default quando esiste.
    for (const key of listKeys()) {
      const def = getKeyDef(key);
      if (!def || def.type !== 'json') continue;
      if (key.startsWith('__')) continue;

      let raw;
      try {
        raw = storage.getItem(key);
      } catch (err) {
        report.warnings.push(`${key}: ${errorMessage(err)}`);
        continue;
      }
      if (raw === null || raw === undefined) continue;

      let needsReset = false;
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed === '' || trimmed === 'null') {
          needsReset = true;
        } else {
          try {
            const parsed = JSON.parse(trimmed);
            if (parsed === null) needsReset = true;
          } catch (_err) {
            needsReset = true;
          }
        }
      }

      if (needsReset) {
        const fallback = getDefault(key);
        if (fallback !== null && fallback !== undefined) {
          applyKey(key, fallback);
        }
      }
    }

    try {
      storage.setItem(SCHEMA_VERSION_KEY, String(SCHEMA_VERSION));
    } catch (err) {
      report.warnings.push(`${SCHEMA_VERSION_KEY}: ${errorMessage(err)}`);
    }
  } catch (err) {
    report.warnings.push(errorMessage(err));
  }

  return report;
}
