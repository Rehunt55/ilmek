// Yarn amount. Pure: no DOM, no browser APIs, no translated text.
//
// A pattern says how many metres of yarn the piece needs. A ball says how many metres and
// how many grams it holds, and those two numbers differ from yarn to yarn. You cannot buy
// part of a ball, so:
//
//   balls = ceil(requiredMetres / ballMetres)
//   boughtMetres = balls × ballMetres
//   boughtGrams  = balls × ballGrams
//
// Text is built by the screen, not here.

// A million metres is 1,000 km of yarn: far beyond any real project and small enough that
// a mistyped number is refused instead of producing nonsense.
export const MAX_METRES = 1_000_000;

// Limits for the ball itself. A ball longer than 100 km or heavier than 100 kg is a typo.
export const MAX_BALL_METRES = 100_000;
export const MAX_BALL_GRAMS = 100_000;

// Buying more than this many balls means something else is wrong.
export const MAX_BALLS = 100_000;

// Floating point turns 0.3 / 0.1 into 2.9999999999999996. Without a tolerance the
// calculator would demand a fourth ball for a project that needs exactly three.
const EPSILON = 1e-9;

const fail = (error) => ({ ok: false, error });

const isPositive = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

// Half a gram or a millimetre of a metre is noise to a knitter; three decimals keep the
// answer readable and kill float dust at the same time.
const round3 = (value) => Math.round((value + Number.EPSILON) * 1000) / 1000;

// Plans the purchase for one yarn: how many balls, how much yarn and weight that is, and
// how much of the last ball is left over.
export function planYarn(requiredMetres, ballMetres, ballGrams) {
  if (!isPositive(requiredMetres)) return fail('metres_invalid');
  if (!isPositive(ballMetres)) return fail('ball_metres_invalid');
  if (!isPositive(ballGrams)) return fail('ball_grams_invalid');

  if (requiredMetres > MAX_METRES) return fail('too_large');
  if (ballMetres > MAX_BALL_METRES) return fail('ball_metres_too_large');
  if (ballGrams > MAX_BALL_GRAMS) return fail('ball_grams_too_large');

  const exactBalls = requiredMetres / ballMetres;
  const balls = Math.ceil(exactBalls - EPSILON);
  if (balls > MAX_BALLS) return fail('too_large');

  const boughtMetres = round3(balls * ballMetres);
  const boughtGrams = round3(balls * ballGrams);

  // A tiny negative leftover can appear when the division was almost exact.
  const leftoverMetres = Math.max(0, round3(boughtMetres - requiredMetres));

  return {
    ok: true,
    requiredMetres,
    ballMetres,
    ballGrams,
    exactBalls,
    balls,
    boughtMetres,
    boughtGrams,
    leftoverMetres,
    rounded: Math.abs(exactBalls - balls) > EPSILON,
  };
}

// Compares the same project across several yarns, for example a shop's two alternatives.
// The error names the first bad entry so the screen can say which yarn it means.
export function compareYarns(requiredMetres, yarns) {
  if (!isPositive(requiredMetres)) return fail('metres_invalid');
  if (requiredMetres > MAX_METRES) return fail('too_large');
  if (!Array.isArray(yarns) || yarns.length === 0) return fail('yarns_invalid');

  const results = [];
  for (let index = 0; index < yarns.length; index += 1) {
    // More than a handful of yarns is a mistake, not a comparison.
    if (index >= 10) return fail('too_large');

    const yarn = yarns[index];
    const result = planYarn(requiredMetres, yarn?.ballMetres, yarn?.ballGrams);
    if (!result.ok) return { ok: false, error: result.error, index };
    results.push({ ...result, index });
  }

  return { ok: true, requiredMetres, results };
}
