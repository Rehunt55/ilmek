// Pattern scaling. Pure: no DOM, no browser APIs, no translated text.
//
// A pattern was written for one gauge ("X stitches per 10 cm"). If the knitter works at
// a different gauge, every stitch count has to move by the same ratio:
//
//   scaled = round(count × newGauge / oldGauge)
//
// Only the stitch gauge is used. Row counts would need the row gauge and a rounding rule
// per shaping section, which belongs in a later feature; this module scales stitch counts.
// Text is built by the screen, not here.

// One million stitches is already far beyond a real piece and guards the screen from
// printing an absurd answer.
export const MAX_COUNT = 1_000_000;

// A gauge of more than 1000 stitches per 10 cm is not something anyone knits. The limit
// exists so a mistyped number is refused instead of silently scaling everything down.
export const MAX_GAUGE = 1_000;

const fail = (error) => ({ ok: false, error });

const isPositive = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const isCount = (value) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

function checkGauges(oldGauge, newGauge) {
  if (!isPositive(oldGauge)) return 'old_gauge_invalid';
  if (!isPositive(newGauge)) return 'new_gauge_invalid';
  if (oldGauge > MAX_GAUGE) return 'old_gauge_too_large';
  if (newGauge > MAX_GAUGE) return 'new_gauge_too_large';
  return null;
}

// Scales one stitch count from the pattern's gauge to the knitter's gauge.
export function scaleCount(count, oldGauge, newGauge) {
  const gaugeError = checkGauges(oldGauge, newGauge);
  if (gaugeError) return fail(gaugeError);

  if (!isCount(count)) return fail('count_invalid');
  if (count > MAX_COUNT) return fail('too_large');

  const exact = (count * newGauge) / oldGauge;
  const scaled = Math.round(exact);

  // A count that rounds to zero would tell the knitter to work nothing at all.
  if (scaled < 1) return fail('too_small');
  if (scaled > MAX_COUNT) return fail('too_large');

  return {
    ok: true,
    count,
    oldGauge,
    newGauge,
    exact,
    scaled,
    difference: scaled - count,
    ratio: newGauge / oldGauge,
    rounded: scaled !== exact,
  };
}

// Scales a whole row of counts. The error names the first bad entry so the screen can
// point at it instead of refusing the whole list silently.
export function scaleCounts(counts, oldGauge, newGauge) {
  if (!Array.isArray(counts) || counts.length === 0) return fail('counts_invalid');

  const gaugeError = checkGauges(oldGauge, newGauge);
  if (gaugeError) return fail(gaugeError);

  const results = [];
  for (let index = 0; index < counts.length; index += 1) {
    const result = scaleCount(counts[index], oldGauge, newGauge);
    if (!result.ok) return { ok: false, error: result.error, index };
    results.push(result);

    // Stop before an absurd list can hold the page for seconds.
    if (results.length > 1_000) return fail('too_large');
  }

  return { ok: true, oldGauge, newGauge, results };
}
