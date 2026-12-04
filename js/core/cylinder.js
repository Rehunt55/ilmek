// Amigurumi cylinder planner (arms, legs, tails, handles). Pure: no DOM, no translated
// text, no browser APIs.
//
// A cylinder starts like every amigurumi shape: a magic ring of six, then six increases
// per round until the round is wide enough to go around the target diameter:
//
//   N = π × diameter × stitchesPerCm  (rounded to the nearest multiple of six)
//
// After the increase cap the piece is a tube: straight rounds at N stitches for the
// requested length. `closeEnd` optionally mirrors the cap with six decreases per round
// back down to six, which is how a limb is usually finished after stuffing.
//
// The length is the whole finished piece, caps included: targetRounds = length ×
// rowsPerCm. A dense gauge can make the caps alone longer than requested, so the
// cylinder then comes out longer than asked and totalRounds reports it.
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

// Plans a cylinder from its diameter, total length and the gauge, measured in stitches
// and rounds per centimetre. `closeEnd` closes the far end with mirrored decreases.
export function planCylinder(
  diameterCm,
  lengthCm,
  stitchesPerCm,
  rowsPerCm,
  options = {},
) {
  const diameterProblem = checkMeasure(diameterCm);
  if (diameterProblem) {
    return fail(diameterProblem === 'invalid' ? 'diameter_invalid' : 'too_large');
  }

  const lengthProblem = checkMeasure(lengthCm);
  if (lengthProblem) return fail(lengthProblem === 'invalid' ? 'length_invalid' : 'too_large');

  const stitchesProblem = checkGauge(stitchesPerCm);
  if (stitchesProblem) {
    return fail(stitchesProblem === 'invalid' ? 'stitches_invalid' : 'too_large');
  }

  const rowsProblem = checkGauge(rowsPerCm);
  if (rowsProblem) return fail(rowsProblem === 'invalid' ? 'rows_invalid' : 'too_large');

  // Anything other than an explicit true leaves the end open.
  const close = Boolean(options) && options.closeEnd === true;

  const circumferenceCm = round3(Math.PI * diameterCm);
  const targetStitches = Math.PI * diameterCm * stitchesPerCm;
  const widestStitches = widestStitchesFor(diameterCm, stitchesPerCm);
  if (widestStitches > MAX_STITCHES) return fail('too_large');

  const increaseRounds = capRounds(widestStitches);
  const decreaseRounds = close ? increaseRounds : 0;
  const minimumRounds = increaseRounds + decreaseRounds + 1;

  const targetRounds = targetRoundsFor(lengthCm, rowsPerCm);
  const plainRounds = fillRounds(targetRounds, minimumRounds);
  const totalRounds = minimumRounds + plainRounds;
  if (totalRounds > MAX_ROUNDS) return fail('too_large');

  return {
    ok: true,
    diameterCm,
    lengthCm,
    stitchesPerCm,
    rowsPerCm,
    closeEnd: close,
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
    rounds: buildRoundPlan(widestStitches, plainRounds, { close }),
  };
}

export { MAX_DIAMETER_CM, MAX_GAUGE_PER_CM, MAX_ROUNDS, MAX_STITCHES };
