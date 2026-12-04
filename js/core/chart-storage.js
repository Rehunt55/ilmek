// Saving a stitch chart between visits. Pure: no DOM, no canvas, no localStorage and no
// translated text.
//
// A saved chart travels as a small JSON envelope `{ version: 1, chart }`. The version is
// checked on the way back in, because a future format must not be read as this one. A bare
// chart object (no envelope) is also accepted: it costs nothing and keeps old or hand-written
// data readable.
//
// Browser storage is only ever touched through an injected storage object (anything with
// getItem/setItem/removeItem), always inside try/catch, because storage may be missing, full
// or disabled. The screen passes window.localStorage; the tests pass a fake.
//
// Nothing here throws. Every failure is a result object `{ ok: false, error, ... }`.
import { isChart } from './chart.js';

export const STORAGE_VERSION = 1;
export const STORAGE_KEY = 'ilmek.chart';

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Turns a chart into the text that goes into storage. A full structural check runs first, so
// a broken chart is never written.
export function serializeChart(chart) {
  if (!isChart(chart)) return fail('chart_invalid');
  return { ok: true, text: JSON.stringify({ version: STORAGE_VERSION, chart }) };
}

// Reads that text back. Empty or missing storage is `storage_empty` (normal on a first visit,
// not an error the user needs to fix), unreadable text is `storage_invalid`, an unknown
// envelope version is `storage_version`, and a wrong shape is `chart_invalid`.
export function parseChart(text) {
  if (text === null || text === undefined) return fail('storage_empty');
  if (typeof text !== 'string') return fail('storage_invalid');

  const trimmed = text.trim();
  if (trimmed === '') return fail('storage_empty');

  let raw;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    return fail('storage_invalid');
  }

  if (!isObject(raw)) return fail('storage_invalid');

  let chart;
  if ('version' in raw) {
    if (raw.version !== STORAGE_VERSION) {
      return fail('storage_version', { version: raw.version, supported: STORAGE_VERSION });
    }
    chart = raw.chart;
  } else if ('chart' in raw) {
    chart = raw.chart;
  } else {
    chart = raw;
  }

  if (!isChart(chart)) return fail('chart_invalid');
  return { ok: true, chart };
}

// localStorage can throw on read (private mode, disabled cookies) or when missing entirely.
// Both cases are reported the same way: the feature is unavailable, the app keeps working.
export function readStoredChart(storage, key = STORAGE_KEY) {
  if (!storage || typeof storage.getItem !== 'function') return fail('storage_unavailable');
  let text;
  try {
    text = storage.getItem(key);
  } catch {
    return fail('storage_unavailable');
  }
  return parseChart(text);
}

export function writeStoredChart(storage, chart, key = STORAGE_KEY) {
  const saved = serializeChart(chart);
  if (!saved.ok) return saved;
  if (!storage || typeof storage.setItem !== 'function') return fail('storage_unavailable');
  try {
    storage.setItem(key, saved.text);
  } catch {
    // Most often the quota is full; the caller tells the user rather than losing the screen.
    return fail('storage_unavailable');
  }
  return { ok: true, text: saved.text };
}

export function clearStoredChart(storage, key = STORAGE_KEY) {
  if (!storage || typeof storage.removeItem !== 'function') return fail('storage_unavailable');
  try {
    storage.removeItem(key);
  } catch {
    return fail('storage_unavailable');
  }
  return { ok: true };
}
