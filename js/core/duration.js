// Time estimate planner. Pure: no DOM, no browser APIs, no translated text.
//
// The work a pattern asks for is its stitches multiplied by its rows. Dividing that
// total by the maker's pace in stitches per minute gives the minutes of actual working
// time. A session length, when given, says how many sittings that time needs; a last
// sitting that is only partly used still counts as one.
//
//   totalStitches = stitchesPerRow × rows
//   minutes       = max(1, round(totalStitches / stitchesPerMinute))
//   sessions      = ceil(minutes / sessionMinutes)   (1 when no session is given)
//
// Breaks, seaming, weaving in ends and ripping back are deliberately not modelled: the
// answer is an estimate, and the screen says so with its own words.

// The ceiling on a single row and on the row count keeps a typo from producing a
// meaningless answer. Ten million stitches is already far beyond a real piece.
export const MAX_STITCHES = 1_000_000;
export const MAX_ROWS = 1_000_000;
export const MAX_TOTAL_STITCHES = 10_000_000;

// A thousand stitches a minute is not humanly possible, so anything above it is a typo.
export const MAX_PACE = 1000;

// A sitting cannot be longer than a day.
export const MAX_SESSION_MINUTES = 1_440;

// A million minutes is about two years of non-stop work; past that the estimate stops
// being useful.
export const MAX_MINUTES = 1_000_000;

const fail = (error) => ({ ok: false, error });

const isPositive = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

// Removes floating-point dust from a difference such as 60 − 2 × 25.5.
const tidy = (value) => Math.round(value * 1e6) / 1e6;

export function planDuration(stitchesPerRow, rows, stitchesPerMinute, sessionMinutes) {
  if (!isPositive(stitchesPerRow)) return fail('stitches_invalid');
  if (!isPositive(rows)) return fail('rows_invalid');
  if (!isPositive(stitchesPerMinute) || stitchesPerMinute > MAX_PACE) {
    return fail('pace_invalid');
  }

  // Leaving the session field empty is a valid choice, not an error. Anything else has
  // to be a sensible length.
  const plannedSessions = sessionMinutes !== undefined && sessionMinutes !== null;
  if (
    plannedSessions &&
    (!isPositive(sessionMinutes) || sessionMinutes > MAX_SESSION_MINUTES)
  ) {
    return fail('session_invalid');
  }

  if (stitchesPerRow > MAX_STITCHES || rows > MAX_ROWS) return fail('too_large');

  const totalStitches = stitchesPerRow * rows;
  if (totalStitches > MAX_TOTAL_STITCHES) return fail('too_large');

  const exactMinutes = totalStitches / stitchesPerMinute;
  if (exactMinutes > MAX_MINUTES) return fail('too_large');

  // A single stitch is not zero minutes of work: show at least one minute.
  const totalMinutes = Math.max(1, Math.round(exactMinutes));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  const sessions = plannedSessions ? Math.ceil(totalMinutes / sessionMinutes) : 1;
  const lastSessionMinutes = plannedSessions
    ? tidy(totalMinutes - (sessions - 1) * sessionMinutes)
    : totalMinutes;

  return {
    ok: true,
    stitchesPerRow,
    rows,
    stitchesPerMinute,
    sessionMinutes: plannedSessions ? sessionMinutes : null,
    totalStitches,
    exactMinutes,
    totalMinutes,
    hours,
    minutes,
    sessions,
    lastSessionMinutes,
    plannedSessions,
  };
}
