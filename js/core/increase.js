// Even increase planner. Pure: no DOM, no browser APIs, no translated text.
//
// The UI passes numbers in and formats the resulting sections in the user's language.
// Keeping the maths here means the same logic can be tested with Node and reused later
// for even decreases (the two tools share the same distribution problem).

// Guards the interface against typos that would otherwise ask the browser to build
// millions of DOM nodes. One million stitches is already far beyond a real row.
export const MAX_COUNT = 1_000_000;

const fail = (error) => ({ ok: false, error });

// Merges consecutive sections that ask for the same work, so "5 sc, inc" repeated
// four times becomes one group with times = 4 instead of four identical lines.
export function groupSections(sections) {
  if (!Array.isArray(sections)) return [];
  const groups = [];
  for (const section of sections) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) continue;
    const stitches = section.stitches;
    const increases = section.increases;
    const last = groups[groups.length - 1];
    if (last && last.stitches === stitches && last.increases === increases) {
      last.times += 1;
    } else {
      groups.push({ stitches, increases, times: 1 });
    }
  }
  return groups;
}

// Splits N stitches into K sections of nearly equal size and puts one increase at the
// end of every section.
//
//   base      = floor(N / K)            stitches in every section
//   remainder = N % K                   sections that get one extra stitch
//
// The extra stitches are handed out evenly across the row, starting near the middle,
// so a two-stitch remainder in a three-section row gives 7, 6, 7 rather than 8, 6, 6.
export function planIncreases(stitches, increases) {
  if (!Number.isInteger(stitches) || stitches < 1) return fail('stitches_invalid');
  if (!Number.isInteger(increases) || increases < 0) return fail('increases_invalid');
  if (stitches > MAX_COUNT || increases > MAX_COUNT) return fail('too_large');
  // A plain increase eats one existing stitch and produces two, so there cannot be
  // more increases than stitches in the row.
  if (increases > stitches) return fail('increases_too_many');

  if (increases === 0) {
    return {
      ok: true,
      stitches,
      increases,
      total: stitches,
      even: true,
      sections: [{ stitches, increases: 0 }],
      groups: [{ stitches, increases: 0, times: 1 }],
    };
  }

  const base = Math.floor(stitches / increases);
  const remainder = stitches % increases;
  const extra = new Set();
  for (let index = 0; index < remainder; index += 1) {
    // Centre the larger sections: 0.5, 1.5, ... picks evenly spaced gaps.
    extra.add(Math.floor(((index + 0.5) * increases) / remainder));
  }

  const sections = [];
  for (let index = 0; index < increases; index += 1) {
    sections.push({
      stitches: base + (extra.has(index) ? 1 : 0),
      increases: 1,
    });
  }

  return {
    ok: true,
    stitches,
    increases,
    total: stitches + increases,
    even: remainder === 0,
    sections,
    groups: groupSections(sections),
  };
}
