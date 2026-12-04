// Amigurumi sphere planner. Pure: no DOM, no browser APIs, no translated text.
//
// An amigurumi sphere is worked from a magic ring in continuous rounds:
//
//   1. Magic ring of 6 stitches.
//   2. Six increases every round: 12, 18, 24, … until the stitch count is wide enough
//      to go around the target diameter.
//   3. Straight rounds through the middle of the sphere.
//   4. The same shaping in reverse: six decreases every round back down to 6, then the
//      hole is closed.
//
// The stitch count around the equator is what decides the diameter. One round of the
// finished stitch is w = 1 / stitchesPerCm centimetres wide, so N stitches measure
// N × w = N / stitchesPerCm cm around. Setting that equal to the circumference gives
//
//   N = π × diameter × stitchesPerCm
//
// rounded to the nearest multiple of six, because every increase round adds six. The
// widest round is therefore within six stitches of the true circumference.
//
// The height is measured in rounds: targetRounds = diameter × rowsPerCm. The increase
// section (every round from the ring to the equator) and the decrease section (back to
// six) take 2 × N/6 − 1 rounds together; anything left over becomes straight rounds. If
// the gauge is so dense that the caps alone need more rounds than the target height, the
// sphere comes out a little taller than asked, and that is reported rather than hidden.
//
// The geometry itself lives in amigurumi-base.js so the egg and cylinder planners
// cannot drift away from it. Text is built by the screen, not here.

import {
  MAX_DIAMETER_CM,
  MAX_GAUGE_PER_CM,
  MAX_ROUNDS,
  MAX_STITCHES,
  START_STITCHES,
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

export { MAX_DIAMETER_CM, MAX_GAUGE_PER_CM, MAX_ROUNDS, MAX_STITCHES, START_STITCHES };

// Plans a sphere from its diameter and the gauge, measured in stitches and rounds per
// centimetre.
export function planSphere(diameterCm, stitchesPerCm, rowsPerCm) {
  const diameterProblem = checkMeasure(diameterCm);
  if (diameterProblem) {
    return fail(diameterProblem === 'invalid' ? 'diameter_invalid' : 'too_large');
  }

  const stitchesProblem = checkGauge(stitchesPerCm);
  if (stitchesProblem) {
    return fail(stitchesProblem === 'invalid' ? 'stitches_invalid' : 'too_large');
  }

  const rowsProblem = checkGauge(rowsPerCm);
  if (rowsProblem) return fail(rowsProblem === 'invalid' ? 'rows_invalid' : 'too_large');

  const circumferenceCm = round3(Math.PI * diameterCm);
  const targetStitches = Math.PI * diameterCm * stitchesPerCm;

  // A tiny sphere still starts from the six-stitch ring.
  const widestStitches = widestStitchesFor(diameterCm, stitchesPerCm);
  if (widestStitches > MAX_STITCHES) return fail('too_large');

  const increaseRounds = capRounds(widestStitches);
  const decreaseRounds = increaseRounds;
  const minimumRounds = increaseRounds + decreaseRounds + 1;

  const targetRounds = targetRoundsFor(diameterCm, rowsPerCm);
  const plainRounds = fillRounds(targetRounds, minimumRounds);
  const totalRounds = minimumRounds + plainRounds;
  if (totalRounds > MAX_ROUNDS) return fail('too_large');

  return {
    ok: true,
    diameterCm,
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
    rounds: buildRoundPlan(widestStitches, plainRounds, { close: true }),
  };
}
