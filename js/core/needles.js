// Needle and hook size conversion. Pure: no DOM, no browser APIs, no translated text.
//
// Size charts are data, not code: data/tablolar/sisler.json and tiglar.json hold one
// record per millimetre value, with the US, old UK and Japanese labels that share that
// very value. Converting is therefore a table lookup, not arithmetic. A label that has
// its own scale (Japanese knitting numbers, for example) gets its own row, because its
// millimetres rarely land on a US/UK value.
//
// Millimetres are the only numeric system. A decimal millimetre is accepted (4, "4.0",
// "4,0") and matched within a tiny tolerance, but a value with no row is reported as
// unknown together with the nearest row, so the screen can suggest a real size.

export const SYSTEMS = Object.freeze(['mm', 'us', 'uk', 'jp']);

// No knitting needle or crochet hook is anywhere near a metre thick.
export const MAX_MM = 100;

const SYSTEM_SET = new Set(SYSTEMS);
const EPSILON = 1e-9;

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });

// A row is usable only when its millimetre value can be trusted for comparison.
const isRow = (row) =>
  Boolean(row) &&
  typeof row === 'object' &&
  typeof row.mm === 'number' &&
  Number.isFinite(row.mm) &&
  row.mm > 0 &&
  row.mm <= MAX_MM;

// Keeps conversion safe when a table file is damaged or half-written.
export function usableRecords(records) {
  if (!Array.isArray(records)) return [];
  return records.filter(isRow);
}

// "G-6", "g 6" and "G6" are the same label. Decimal US sizes keep their dot.
// A hyphen inside a label is a separator, but a leading or trailing one is a sign or a
// typo: stripping it would turn "-1" into US 1, a size the user never asked for.
function cleanLabel(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? String(value) : '';
  }
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (text.startsWith('-') || text.endsWith('-')) return '';
  return text.toLowerCase().replace(/[\s-]+/g, '');
}

// Accepts a number or a text field. A Turkish decimal comma is normal input.
function readMm(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return Number.NaN;
  const raw = value.trim().replace(',', '.');
  if (raw === '') return Number.NaN;
  return Number(raw);
}

const summary = (row) => ({
  mm: row.mm,
  us: row.us ?? null,
  uk: row.uk ?? null,
  jp: row.jp ?? null,
});

// The closest known millimetre value, or null when there is nothing to compare with.
// Ties go to the thinner needle so the answer is stable.
export function nearestRow(records, mm) {
  const target = readMm(mm);
  if (!Number.isFinite(target)) return null;

  let best = null;
  for (const row of usableRecords(records)) {
    const delta = Math.abs(row.mm - target);
    const closer = !best || delta < best.delta - EPSILON;
    const tie = best && Math.abs(delta - best.delta) <= EPSILON && row.mm < best.row.mm;
    if (closer || tie) {
      best = { row, delta };
    }
  }
  return best ? summary(best.row) : null;
}

// Converts one size from one system to every system the matching row knows.
// Failure never throws: the screen turns `error` into a friendly message.
export function convertSize(records, system, value) {
  if (!SYSTEM_SET.has(system)) return fail('system_invalid');

  const rows = usableRecords(records);
  if (rows.length === 0) return fail('records_invalid');

  if (system === 'mm') {
    const mm = readMm(value);
    if (!Number.isFinite(mm) || mm <= 0) return fail('size_invalid');
    if (mm > MAX_MM) return fail('size_too_large');

    const row = rows.find((candidate) => Math.abs(candidate.mm - mm) <= EPSILON);
    if (!row) return fail('unknown_size', { nearest: nearestRow(rows, mm) });
    return { ok: true, ...summary(row) };
  }

  const wanted = cleanLabel(value);
  if (wanted === '') return fail('size_invalid');

  const row = rows.find(
    (candidate) => candidate[system] != null && cleanLabel(candidate[system]) === wanted,
  );
  if (!row) return fail('unknown_size', { nearest: null });
  return { ok: true, ...summary(row) };
}
