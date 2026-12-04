// Blanket motif count. Pure: no DOM, no browser APIs, no translated text.
//
// A blanket has a target width and height; each motif has its own width and height, and
// motifs are usually joined with a small gap between them. With a gap g between motifs,
// n motifs cover n × m + (n − 1) × g centimetres, which is the same as n × (m + g) − g.
// The smallest n that reaches the target is therefore:
//
//   columns = ceil((targetWidth  + gap) / (motifWidth  + gap))
//   rows    = ceil((targetHeight + gap) / (motifHeight + gap))
//   count   = columns × rows
//
// The blanket is usually a little larger than asked for, because motifs are whole. That
// extra size is reported so the user can decide whether to add a border.
//
// Text is built by the screen, not here.

// Ten metres is far beyond any blanket; a larger number is a typo, not a project.
export const MAX_SIZE_CM = 10_000;

// A motif wider than 10 m is also a typo.
export const MAX_MOTIF_CM = 10_000;

// A gap wider than 1 m between motifs would be its own blanket.
export const MAX_GAP_CM = 1_000;

// More motifs than this means the motif size is wrong.
export const MAX_COUNT = 1_000_000;

// Ceil sees 3 as 3.0000000000000004 for some decimal sizes; without a tolerance the
// calculator would add one more motif to a row that already fits exactly.
const EPSILON = 1e-9;

const fail = (error) => ({ ok: false, error });

const isPositive = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

// A gap of zero is the normal case, so it is allowed on its own check.
const isGap = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

// Centimetres to three decimals: enough for real fabric, and it kills float dust.
const round3 = (value) => Math.round((value + Number.EPSILON) * 1000) / 1000;

// How many motifs fit along one side, and how much fabric that covers.
function planAxis(target, motif, gap) {
  const span = motif + gap;
  const exact = (target + gap) / span;
  const count = Math.ceil(exact - EPSILON);
  const actual = round3(count * motif + Math.max(0, count - 1) * gap);
  const excess = Math.max(0, round3(actual - target));
  const rounded = count > exact + EPSILON;
  return { exact, count, actual, excess, rounded };
}

// Plans a blanket from its target size and the motif size. The gap is optional and
// defaults to zero, which is how most granny-square blankets are joined.
export function planMotifs(
  targetWidthCm,
  targetHeightCm,
  motifWidthCm,
  motifHeightCm,
  gapCm = 0,
) {
  if (!isPositive(targetWidthCm)) return fail('width_invalid');
  if (!isPositive(targetHeightCm)) return fail('height_invalid');
  if (!isPositive(motifWidthCm)) return fail('motif_width_invalid');
  if (!isPositive(motifHeightCm)) return fail('motif_height_invalid');
  if (!isGap(gapCm)) return fail('gap_invalid');

  if (targetWidthCm > MAX_SIZE_CM || targetHeightCm > MAX_SIZE_CM) return fail('too_large');
  if (motifWidthCm > MAX_MOTIF_CM || motifHeightCm > MAX_MOTIF_CM) return fail('too_large');
  if (gapCm > MAX_GAP_CM) return fail('gap_too_large');

  const across = planAxis(targetWidthCm, motifWidthCm, gapCm);
  const down = planAxis(targetHeightCm, motifHeightCm, gapCm);
  const count = across.count * down.count;

  if (across.count > MAX_COUNT || down.count > MAX_COUNT || count > MAX_COUNT) {
    return fail('too_large');
  }

  return {
    ok: true,
    targetWidthCm,
    targetHeightCm,
    motifWidthCm,
    motifHeightCm,
    gapCm,
    exactColumns: across.exact,
    exactRows: down.exact,
    columns: across.count,
    rows: down.count,
    count,
    actualWidth: across.actual,
    actualHeight: down.actual,
    excessWidth: across.excess,
    excessHeight: down.excess,
    rounded: across.rounded || down.rounded,
  };
}
