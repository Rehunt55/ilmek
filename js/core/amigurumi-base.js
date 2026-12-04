// Shared planning pieces for amigurumi shapes worked from a magic ring.
//
// Every amigurumi shape in this app starts the same way: a magic ring of six single
// crochet, then six increases per round until the piece is wide enough to go around its
// target circumference. What differs between the shapes is only what comes after the
// increase cap: mirrored decreases for a closed shape, or straight rounds for a tube.
//
// Keeping the geometry in one place means a sphere, an egg and a cylinder can never
// disagree about how many stitches their widest round should have.
//
// Pure: no DOM, no browser APIs, no translated text.

export const START_STITCHES = 6;

// A metre-wide amigurumi is a typo, not a project.
export const MAX_DIAMETER_CM = 1_000;

// 100 stitches per centimetre is already impossible in yarn.
export const MAX_GAUGE_PER_CM = 100;

// The interface should never print tens of thousands of rounds.
export const MAX_STITCHES = 100_000;
export const MAX_ROUNDS = 2_000;

export const fail = (error) => ({ ok: false, error });

// The helpers are exported, so garbage has to end up as NaN, never as a TypeError:
// Number(Symbol) throws where every other bad value converts to NaN.
const safeNumber = (value) => {
  try {
    return Number(value);
  } catch {
    return Number.NaN;
  }
};

export const isPositive = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

// Three decimals: enough for fabric, and it kills float dust.
export const round3 = (value) =>
  Math.round((safeNumber(value) + Number.EPSILON) * 1000) / 1000;

// The equator of a shape with the given diameter. Each round of finished stitch is
// 1 / stitchesPerCm cm wide, so N stitches measure N / stitchesPerCm cm around:
//
//   N = π × diameter × stitchesPerCm
//
// Every increase round adds six, so N is rounded to the nearest multiple of six. The
// widest round is then within six stitches of the true circumference.
export function widestStitchesFor(diameterCm, stitchesPerCm) {
  const target = Math.PI * safeNumber(diameterCm) * safeNumber(stitchesPerCm);
  return Math.max(
    START_STITCHES,
    Math.round(target / START_STITCHES) * START_STITCHES,
  );
}

// How many increase rounds (and, when mirrored, decrease rounds) it takes to reach the
// widest count from the six-stitch ring.
export function capRounds(widestStitches) {
  return safeNumber(widestStitches) / START_STITCHES - 1;
}

// Builds the full round list: ring, increases, straight rounds, and (unless the shape
// stays open) the mirrored decreases back down to six.
export function buildRoundPlan(widestStitches, plainRounds, options) {
  const { close = true } = options ?? {};
  const half = safeNumber(widestStitches) / START_STITCHES; // rounds from the pole to the equator
  const plain = safeNumber(plainRounds);
  const rounds = [];

  // Round 1: the magic ring.
  rounds.push({ number: 1, stitches: START_STITCHES, kind: 'ring' });

  // Increase rounds: each repeats six times and ends one stitch wider per repeat.
  for (let step = 1; step < half; step += 1) {
    rounds.push({
      number: rounds.length + 1,
      stitches: START_STITCHES * (step + 1),
      kind: 'increase',
      repeats: START_STITCHES,
      plain: step - 1,
    });
  }

  // Straight rounds through the widest part of the shape.
  for (let index = 0; index < plain; index += 1) {
    rounds.push({
      number: rounds.length + 1,
      stitches: widestStitches,
      kind: 'plain',
    });
  }

  // Decrease rounds: the increase rounds mirrored, widest first.
  if (close) {
    for (let output = half - 1; output >= 1; output -= 1) {
      rounds.push({
        number: rounds.length + 1,
        stitches: START_STITCHES * output,
        kind: 'decrease',
        repeats: START_STITCHES,
        plain: output - 1,
      });
    }
  }

  return rounds;
}

// Shared range checks: a diameter-like measurement, a gauge, and the resulting limits.
// Returns an error code or null; the caller stays readable.
export function checkMeasure(value) {
  if (!isPositive(value)) return 'invalid';
  if (value > MAX_DIAMETER_CM) return 'too_large';
  return null;
}

export function checkGauge(value) {
  if (!isPositive(value)) return 'invalid';
  if (value > MAX_GAUGE_PER_CM) return 'too_large';
  return null;
}

// The straight rounds left once the caps have taken their share of the target height.
// Never negative: a dense gauge can make the caps alone taller than requested, and the
// shape then comes out longer than asked instead of losing its shaping.
export function fillRounds(targetRounds, minimumRounds) {
  return Math.max(0, safeNumber(targetRounds) - safeNumber(minimumRounds));
}

// Rounds needed per centimetre of height, rounded to whole rounds. At least one.
export function targetRoundsFor(heightCm, rowsPerCm) {
  return Math.max(1, Math.round(safeNumber(heightCm) * safeNumber(rowsPerCm)));
}
