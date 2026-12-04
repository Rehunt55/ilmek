// Even decrease planner. Pure: no DOM, no browser APIs, no translated text.
//
// The UI passes numbers in and formats the resulting sections in the user's language.
// A simple decrease joins two stitches into one, so K decreases need 2K stitches and
// shorten the row by K. The remaining stitches are spread as plain stitches before
// each decrease.

// Same safety limit as the increase planner: one million stitches is already far
// beyond a real row, and the number guards the screen from building huge output.
export const MAX_COUNT = 1_000_000;

const fail = (error) => ({ ok: false, error });

// Merges consecutive sections that ask for the same work, so "3 sc, dec" repeated
// four times becomes one group with times = 4 instead of four identical lines.
export function groupSections(sections) {
  if (!Array.isArray(sections)) return [];
  const groups = [];
  for (const section of sections) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) continue;
    const stitches = section.stitches;
    const decreases = section.decreases;
    const last = groups[groups.length - 1];
    if (last && last.stitches === stitches && last.decreases === decreases) {
      last.times += 1;
    } else {
      groups.push({ stitches, decreases, times: 1 });
    }
  }
  return groups;
}

// Splits N stitches into K sections and puts one decrease at the end of every section.
//
//   plain     = N - 2K                   stitches worked before the decreases
//   base      = floor(plain / K)         plain stitches in every section
//   remainder = plain % K                sections that get one extra plain stitch
//
// The extra plain stitches are handed out evenly across the row, starting near the
// middle, so a two-stitch remainder gives 5, 4, 5 rather than 6, 4, 4.
export function planDecreases(stitches, decreases) {
  if (!Number.isInteger(stitches) || stitches < 1) return fail('stitches_invalid');
  if (!Number.isInteger(decreases) || decreases < 0) return fail('decreases_invalid');
  if (stitches > MAX_COUNT || decreases > MAX_COUNT) return fail('too_large');
  // Every decrease consumes two stitches, so the row must have at least twice as
  // many stitches as decreases.
  if (decreases * 2 > stitches) return fail('decreases_too_many');

  if (decreases === 0) {
    return {
      ok: true,
      stitches,
      decreases,
      total: stitches,
      even: true,
      sections: [{ stitches, decreases: 0 }],
      groups: [{ stitches, decreases: 0, times: 1 }],
    };
  }

  const plain = stitches - decreases * 2;
  const base = Math.floor(plain / decreases);
  const remainder = plain % decreases;
  const extra = new Set();
  for (let index = 0; index < remainder; index += 1) {
    // Centre the larger sections: 0.5, 1.5, ... picks evenly spaced gaps.
    extra.add(Math.floor(((index + 0.5) * decreases) / remainder));
  }

  const sections = [];
  for (let index = 0; index < decreases; index += 1) {
    sections.push({
      stitches: base + (extra.has(index) ? 1 : 0),
      decreases: 1,
    });
  }

  return {
    ok: true,
    stitches,
    decreases,
    total: stitches - decreases,
    even: remainder === 0,
    sections,
    groups: groupSections(sections),
  };
}
