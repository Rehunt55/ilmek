// Amigurumi egg / oval planner. Pure: no DOM, no browser APIs, no translated text.
//
// An egg is worked exactly like a sphere — magic ring of six, six increases per round,
// straight rounds, mirrored six-stitch decreases — but its two axes are chosen
// independently:
//
//   widthCm   the short axis, left to right. This decides the circumference, and so the
//             stitch count of the widest round: N = π × width × stitchesPerCm.
//   lengthCm  the long axis, pole to pole. This decides how many rounds the piece needs:
//             targetRounds = length × rowsPerCm.
//
// The increase cap (ring to equator) and the decrease cap (equator back to six) take
// 2 × (N / 6) − 1 rounds. Whatever is left becomes straight rounds through the middle,
// so a longer egg simply holds more straight rounds than a sphere of the same width.
//
// If the width is larger than the length, the caps alone need more rounds than the
// requested length; the egg then comes out longer than asked and that is reported via
// totalRounds > targetRounds rather than hidden.
//
// Text is built by the screen, not here.

import {
  MAX_DIAMETER_CM,
  MAX_GAUGE_PER_CM,
  MAX_ROUNDS,
  MAX_STITCHES,
  buildRoundPlan,
  capRounds,
  checkGauge,
  checkMeasure,
  fail,
  fillRounds,
  round3,
  targetRoundsFor,
  widestStitchesFor,
} from './amigurumi-base.js';

// Plans an egg/oval from its width (short axis), length (long axis) and the gauge,
// measured in stitches and rounds per centimetre.
export function planEllipse(widthCm, lengthCm, stitchesPerCm, rowsPerCm) {
  const widthProblem = checkMeasure(widthCm);
  if (widthProblem) return fail(widthProblem === 'invalid' ? 'width_invalid' : 'too_large');

  const lengthProblem = checkMeasure(lengthCm);
  if (lengthProblem) return fail(lengthProblem === 'invalid' ? 'length_invalid' : 'too_large');

  const stitchesProblem = checkGauge(stitchesPerCm);
  if (stitchesProblem) {
    return fail(stitchesProblem === 'invalid' ? 'stitches_invalid' : 'too_large');
  }

  const rowsProblem = checkGauge(rowsPerCm);
  if (rowsProblem) return fail(rowsProblem === 'invalid' ? 'rows_invalid' : 'too_large');

  const circumferenceCm = round3(Math.PI * widthCm);
  const targetStitches = Math.PI * widthCm * stitchesPerCm;
  const widestStitches = widestStitchesFor(widthCm, stitchesPerCm);
  if (widestStitches > MAX_STITCHES) return fail('too_large');

  const increaseRounds = capRounds(widestStitches);
  const decreaseRounds = increaseRounds;
  const minimumRounds = increaseRounds + decreaseRounds + 1;

  const targetRounds = targetRoundsFor(lengthCm, rowsPerCm);
  const plainRounds = fillRounds(targetRounds, minimumRounds);
  const totalRounds = minimumRounds + plainRounds;
  if (totalRounds > MAX_ROUNDS) return fail('too_large');

  return {
    ok: true,
    widthCm,
    lengthCm,
    stitchesPerCm,
    rowsPerCm,
    circumferenceCm,
    targetStitches,
    widestStitches,
    increaseRounds,
    decreaseRounds,
    plainRounds,
    minimumRounds,
    targetRounds,
    totalRounds,
    heightCm: round3(totalRounds / rowsPerCm),
    // A width longer than the length cannot be made with this many caps.
    squashed: widthCm > lengthCm,
    rounds: buildRoundPlan(widestStitches, plainRounds, { close: true }),
  };
}

export { MAX_DIAMETER_CM, MAX_GAUGE_PER_CM, MAX_ROUNDS, MAX_STITCHES };
