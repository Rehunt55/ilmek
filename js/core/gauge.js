// Gauge (tension) planner. Pure: no DOM, no browser APIs, no translated text.
//
// A gauge swatch says "X stitches and Y rows per 10 cm". Scaling that to a target size
// is a single multiplication; the work here is guarding the input, rounding to whole
// stitches and rows, and saying clearly why a value was refused.
//
//   stitches = round(widthCm  × stitchesPer10 / 10)
//   rows     = round(heightCm × rowsPer10    / 10)
//
// Rows are counted horizontally in the fabric, so the same height formula is used for
// knitting and crochet. Text is built by the screen, not here.

// One million stitches is already far beyond a real piece and guards the page from
// printing an absurd answer. Sizes beyond 100 m are refused for the same reason.
export const MAX_COUNT = 1_000_000;
export const MAX_SIZE_CM = 10_000;

const fail = (error) => ({ ok: false, error });

const isPositive = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

// Accepts a gauge and a target size in centimetres. Gauges may be decimal (22.5) and so
// may sizes (37.5); whole numbers are the common case.
export function planGauge(stitchesPer10, rowsPer10, widthCm, heightCm) {
  if (!isPositive(stitchesPer10)) return fail('gauge_stitches_invalid');
  if (!isPositive(rowsPer10)) return fail('gauge_rows_invalid');
  if (!isPositive(widthCm)) return fail('width_invalid');
  if (!isPositive(heightCm)) return fail('height_invalid');

  if (stitchesPer10 > MAX_COUNT || rowsPer10 > MAX_COUNT) return fail('too_large');
  if (widthCm > MAX_SIZE_CM || heightCm > MAX_SIZE_CM) return fail('too_large');

  const exactStitches = (widthCm * stitchesPer10) / 10;
  const exactRows = (heightCm * rowsPer10) / 10;
  const stitches = Math.round(exactStitches);
  const rows = Math.round(exactRows);

  // A size narrower than half a stitch would otherwise ask the user to cast on zero.
  if (stitches < 1 || rows < 1) return fail('too_small');
  if (stitches > MAX_COUNT || rows > MAX_COUNT) return fail('too_large');

  return {
    ok: true,
    stitchesPer10,
    rowsPer10,
    widthCm,
    heightCm,
    exactStitches,
    exactRows,
    stitches,
    rows,
    rounded: stitches !== exactStitches || rows !== exactRows,
  };
}
