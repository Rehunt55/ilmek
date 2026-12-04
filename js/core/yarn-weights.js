// Yarn weight classes and their recommended needle/hook ranges. Pure: no DOM, no browser
// APIs, no translated text.
//
// The eight common classes (lace to jumbo) are data, not code: data/tablolar/
// ip_kalinliklari.json holds one record per class, with a millimetre range for knitting
// needles and a separate one for crochet hooks. A lookup is therefore a range check, not
// arithmetic: every class whose range contains the size is a match. Neighbouring ranges
// overlap on purpose (a 4.5 mm needle is both "light" and "medium"), so the answer is a
// list, not a single class. The thickest class has no upper bound.

export const KINDS = Object.freeze(['knitting', 'crochet']);

// No yarn is worked with a needle or hook anywhere near a metre thick.
export const MAX_MM = 100;

const KIND_SET = new Set(KINDS);
const EPSILON = 1e-9;

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });

// A range is usable when it starts at a positive millimetre value and ends at or after
// it. A null maximum means "and thicker", which is how jumbo is written.
function isRange(range) {
  return (
    Boolean(range) &&
    typeof range === 'object' &&
    typeof range.min === 'number' &&
    Number.isFinite(range.min) &&
    range.min > 0 &&
    range.min <= MAX_MM &&
    (range.max === null ||
      (typeof range.max === 'number' &&
        Number.isFinite(range.max) &&
        range.max >= range.min &&
        range.max <= MAX_MM))
  );
}

const isRow = (row) =>
  Boolean(row) &&
  typeof row === 'object' &&
  typeof row.id === 'string' &&
  row.id.trim() !== '' &&
  Number.isInteger(row.category) &&
  row.category >= 0 &&
  isRange(row.knitting) &&
  isRange(row.crochet);

// Keeps lookups safe when the table file is damaged or half-written.
export function usableCategories(records) {
  if (!Array.isArray(records)) return [];
  return records.filter(isRow);
}

// "super bulky", "Super-Bulky" and "super_bulky" all name the same class.
function cleanId(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase().replace(/[\s_]+/g, '-');
}

// Accepts a number or a text field. A Turkish decimal comma is normal input.
function readMm(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return Number.NaN;
  const raw = value.trim().replace(',', '.');
  if (raw === '') return Number.NaN;
  return Number(raw);
}

const copyRange = (range) => ({ min: range.min, max: range.max });

const summary = (row) => ({
  id: row.id,
  category: row.category,
  knitting: copyRange(row.knitting),
  crochet: copyRange(row.crochet),
});

// The record for one class, or null when the id is unknown or the table is unusable.
export function categoryById(records, id) {
  const wanted = cleanId(id);
  if (wanted === '') return null;
  const row = usableCategories(records).find((candidate) => cleanId(candidate.id) === wanted);
  return row ? summary(row) : null;
}

function rangeFor(row, kind) {
  return row[kind];
}

function covers(range, mm) {
  const upper = range.max === null ? Number.POSITIVE_INFINITY : range.max;
  return mm >= range.min - EPSILON && mm <= upper + EPSILON;
}

// How far a millimetre value sits outside a range; 0 when it is inside.
function distanceTo(range, mm) {
  if (covers(range, mm)) return 0;
  if (mm < range.min) return range.min - mm;
  return mm - range.max;
}

// Every class whose recommended range contains the size, thinnest first. An overlap is
// reported honestly: one needle size can suit two neighbouring classes.
export function categoriesForNeedle(records, kind, mm) {
  if (!KIND_SET.has(kind)) return fail('kind_invalid');

  const rows = usableCategories(records);
  if (rows.length === 0) return fail('records_invalid');

  const size = readMm(mm);
  if (!Number.isFinite(size) || size <= 0) return fail('size_invalid');
  if (size > MAX_MM) return fail('size_too_large', { maxMm: MAX_MM });

  const matches = rows.filter((row) => covers(rangeFor(row, kind), size)).map(summary);
  if (matches.length > 0) {
    return { ok: true, kind, mm: size, matches };
  }

  let nearest = null;
  for (const row of rows) {
    const distance = distanceTo(rangeFor(row, kind), size);
    if (!nearest || distance < nearest.distance - EPSILON) {
      nearest = { row, distance };
    }
  }

  return {
    ok: false,
    error: 'unknown_size',
    kind,
    mm: size,
    nearest: {
      ...summary(nearest.row),
      distanceMm: nearest.distance,
    },
  };
}
