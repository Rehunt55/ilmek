// Stitch-count checker core. Pure: no DOM, no browser APIs, no translated text.
//
// The interface hands this module the output of js/core/parser.js and gets back the
// number of stitches the row should leave on the hook. The rule is simple: every
// counted operation produces a known number of stitches.
//
//   sc, dc, hdc, tr …        1 stitch each
//   ch                       1 stitch each (a chain is a stitch in the count)
//   inc                      2 stitches (one stitch worked twice)
//   dec                      1 stitch (two stitches closed into one)
//   skip / miss              0 stitches (the stitch is passed over)
//
// A number in the piece multiplies it ("6 sc" = 6, "sc in each of next 5 sts" = 5) and
// a repeat multiplies its body ("(sc, inc) x6" = 18). The parser already lifts a
// trailing "(18)" out of the row into `endCount`, so it is never counted as stitches.
//
// The checker is honest about what it cannot know. "sc in each st around" has no
// number, so the row is marked incomplete instead of being guessed. A piece it does
// not recognise is listed in `unknown`, never dropped. It never throws.

export const MAX_STITCHES = 1_000_000;

export const OPERATION_STITCHES = {
  stitch: 1,
  chain: 1,
  increase: 2,
  decrease: 1,
  skip: 0,
};

// Words are recognised, not displayed: the translator and the interface own the visible
// text. American and British crochet terms both live here because they produce the same
// number of stitches even when the same letters mean different stitches.
//
// Turkish and English are covered because those are the two interface languages today;
// the option `lexicon` extends this without editing the module.
export const LEXICON = {
  // plain stitches
  sc: 'stitch',
  'single crochet': 'stitch',
  hdc: 'stitch',
  'half double crochet': 'stitch',
  dc: 'stitch',
  'double crochet': 'stitch',
  tr: 'stitch',
  treble: 'stitch',
  'treble crochet': 'stitch',
  dtr: 'stitch',
  'double treble': 'stitch',
  'double treble crochet': 'stitch',
  'sl st': 'stitch',
  ss: 'stitch',
  'slip stitch': 'stitch',
  htr: 'stitch',
  'half treble': 'stitch',
  'sık iğne': 'stitch',
  'tekli trabzan': 'stitch',
  'ikili trabzan': 'stitch',
  'üçlü trabzan': 'stitch',
  'sık trabzan': 'stitch',
  'kaydırma ilmeği': 'stitch',

  // chains
  ch: 'chain',
  chain: 'chain',
  zn: 'chain',
  zincir: 'chain',

  // increases
  inc: 'increase',
  increase: 'increase',
  increases: 'increase',
  artır: 'increase',
  arttır: 'increase',
  artırma: 'increase',
  arttırma: 'increase',

  // decreases
  dec: 'decrease',
  decrease: 'decrease',
  decreases: 'decrease',
  sc2tog: 'decrease',
  hdc2tog: 'decrease',
  dc2tog: 'decrease',
  eksilt: 'decrease',
  eksiltme: 'decrease',

  // passed-over stitches
  skip: 'skip',
  miss: 'skip',
  atla: 'skip',
  atlama: 'skip',
};

const NUMBER = /\d+(?:[.,]\d+)?/g;
const EACH = /(?<![\p{L}\p{N}])(?:each|every|her)(?![\p{L}\p{N}])/u;
const ROUND_LABEL =
  /^\s*(?:rnd|round|row|tur|sıra|halka)\.?\s*\d+\s*[:.)\-–]?\s*/u;

const fail = (error) => ({
  ok: false,
  error,
  count: 0,
  steps: [],
  unknown: [],
  problems: [],
  complete: false,
});

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// One regular expression, longest alternative first, so "single crochet" wins over
// "sc" and "increase" over "inc". Unicode lookaround instead of \b keeps Turkish
// letters on the right side of a word boundary.
function buildMatcher(lexicon) {
  const words = Object.keys(lexicon).sort((a, b) => b.length - a.length);
  // Turkish written in capitals turns "sık" into "SIK", which lower-cases to "sik",
  // not "sık". Both letters are accepted wherever the term has one of them.
  const alternatives = words.map((word) =>
    escapeRegExp(word).replace(/\s+/g, '\\s+').replace(/i/g, '[ıi]'),
  );
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`,
    'giu',
  );
}

function normalise(word) {
  return word
    .toLowerCase()
    .replace(/̇/g, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}

// Lower-cases, drops a leading "Rnd 3:" style label (its number is not a stitch count)
// and turns hyphens into spaces where mobile keyboards and pattern writers use them.
// Length is preserved so match positions stay aligned with the original piece.
function cleanPiece(text) {
  const lowered = text.toLowerCase().replace(/̇/g, '');
  const unlabelled = lowered.replace(ROUND_LABEL, '');
  return unlabelled.replace(/[-–—]/g, ' ').replace(/[ \t]+/g, ' ');
}

function collectNumbers(text) {
  const found = [];
  NUMBER.lastIndex = 0;
  let match;
  while ((match = NUMBER.exec(text)) !== null) {
    // "2nd", "3rd" are ordinals, not multipliers.
    const next = text[match.index + match[0].length] || '';
    if (/\p{L}/u.test(next)) continue;
    found.push({
      index: match.index,
      value: Number(match[0].replace(',', '.')),
    });
  }
  return found;
}

function addProblem(problems, code) {
  if (!problems.includes(code)) problems.push(code);
}

// Adds every stitch-producing piece of a parsed row, keeping one entry per operation
// so the interface can point at the piece that looks wrong.
function walk(items, times, state) {
  if (!Array.isArray(items)) return;

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;

    if (item.type === 'repeat') {
      const repeat = Number.isInteger(item.times) && item.times > 0 ? item.times : 1;
      if (repeat === 1 && (!Number.isInteger(item.times) || item.times < 1)) {
        addProblem(state.problems, 'repeat_count_missing');
      }
      walk(item.body, times * repeat, state);
      continue;
    }

    if (item.type === 'group') {
      walk(item.body, times, state);
      continue;
    }

    // A mid-row "(36)" is a count marker, not an instruction.
    if (item.type === 'count') continue;

    if (item.type === 'text') {
      readPiece(item.text || '', times, state);
    }
  }
}

function readPiece(text, times, state) {
  const cleaned = cleanPiece(text);
  if (!cleaned.trim()) return;

  const raw = text.trim();
  const ops = [];
  state.matcher.lastIndex = 0;
  let match;
  while ((match = state.matcher.exec(cleaned)) !== null) {
    const word = normalise(match[0]);
    const kind = state.lexicon[word];
    if (!kind) continue;
    ops.push({ kind, index: match.index, matched: match.index + match[0].length });
  }

  const numbers = collectNumbers(cleaned);

  if (ops.length === 0) {
    if (numbers.length > 0) {
      state.unknown.push({ text: raw, reason: 'no_operation' });
      addProblem(state.problems, 'unaccounted_numbers');
    }
    return;
  }

  // A word we recognise but no number we can attach to it means the row continues
  // across stitches the row itself does not name.
  const unbounded = numbers.length === 0 && EACH.test(cleaned);
  if (unbounded) addProblem(state.problems, 'unbounded_each');

  if (numbers.length > ops.length) addProblem(state.problems, 'ambiguous_numbers');

  const used = new Set();
  for (const op of ops) {
    let candidate = null;
    let best = Infinity;
    numbers.forEach((number, index) => {
      if (used.has(index)) return;
      const distance = Math.abs(number.index - op.index);
      if (distance < best) {
        best = distance;
        candidate = index;
      }
    });

    let multiplier = 1;
    if (candidate !== null) {
      used.add(candidate);
      const value = numbers[candidate].value;
      if (!Number.isInteger(value) || value < 1) {
        addProblem(state.problems, 'multiplier_invalid');
        state.unknown.push({ text: raw, reason: 'multiplier_invalid' });
        continue;
      }
      multiplier = value;
    }

    const base = OPERATION_STITCHES[op.kind] ?? 0;
    const stitches = base * multiplier * times;
    state.readOps += 1;
    if (stitches > 0) {
      state.steps.push({
        kind: op.kind,
        word: cleaned.slice(op.index, op.matched).trim(),
        times: multiplier * times,
        stitches,
        text: raw,
      });
      state.total += stitches;
    }
  }
}

export function countRow(parsed, options = {}) {
  if (!parsed || typeof parsed !== 'object' || parsed.ok !== true || !Array.isArray(parsed.items)) {
    return fail('bad_parsed');
  }

  options = options && typeof options === 'object' ? options : {};

  const maxStitches =
    Number.isFinite(options.maxStitches) && options.maxStitches > 0
      ? options.maxStitches
      : MAX_STITCHES;

  const lexicon = {};
  for (const [word, kind] of Object.entries(LEXICON)) {
    lexicon[normalise(word)] = kind;
  }
  if (options.lexicon && typeof options.lexicon === 'object') {
    for (const [word, kind] of Object.entries(options.lexicon)) {
      if (typeof word === 'string' && typeof kind === 'string' && kind in OPERATION_STITCHES) {
        lexicon[normalise(word)] = kind;
      }
    }
  }

  const state = {
    lexicon,
    matcher: buildMatcher(lexicon),
    steps: [],
    unknown: [],
    problems: [],
    total: 0,
    readOps: 0,
  };

  walk(parsed.items, 1, state);

  if (state.total > maxStitches) return fail('too_large');

  // A row of nothing but skipped stitches is understood and genuinely counts zero;
  // only a row where no operation was recognised at all is "nothing counted".
  if (state.steps.length === 0 && state.readOps === 0 && state.problems.length === 0) {
    addProblem(state.problems, 'nothing_counted');
  }

  return {
    ok: true,
    count: state.total,
    steps: state.steps,
    unknown: state.unknown,
    problems: state.problems,
    complete: state.problems.length === 0,
  };
}

const compareFail = (error, actual = null) => ({
  ok: false,
  error,
  matched: false,
  expected: null,
  actual,
  difference: null,
  direction: null,
  suspects: [],
  problems: [],
  complete: false,
});

// Reads the count written at the end of a row ("18" or "18,0"), which the interface may
// hand over as typed. Returns { ok, value } so zero stays distinguishable from missing.
function readExpected(expected) {
  if (expected === null || expected === undefined) {
    return { ok: false, error: 'expected_missing' };
  }
  if (typeof expected === 'string' && expected.trim() === '') {
    return { ok: false, error: 'expected_missing' };
  }
  if (typeof expected !== 'number' && typeof expected !== 'string') {
    return { ok: false, error: 'expected_invalid' };
  }

  const value =
    typeof expected === 'number'
      ? expected
      : Number(expected.trim().replace(',', '.'));

  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    return { ok: false, error: 'expected_invalid' };
  }
  if (value > MAX_STITCHES) {
    return { ok: false, error: 'expected_too_large' };
  }
  return { ok: true, value };
}

// The last steps that together cover the gap, most recent first: when the row ends one
// stitch short and its last piece is "4 sc", that piece is the likely culprit. Stops as
// soon as the accumulated stitches reach the size of the gap.
function findSuspects(steps, missing) {
  const suspects = [];
  let covered = 0;

  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const step = steps[index];
    suspects.push({
      index,
      kind: step.kind,
      word: step.word,
      times: step.times,
      stitches: step.stitches,
      text: step.text,
    });
    covered += step.stitches;
    if (covered >= missing) break;
  }

  return suspects;
}

// Compares the counted row with the number the pattern says the row should end on.
// A row the checker could not fully understand (`complete: false`) is never called a
// match, even if the numbers happen to line up: the count is not trustworthy.
//
// `difference` is expected − actual, so a positive number means stitches are missing.
// Never throws.
export function compareEndCount(result, expected) {
  if (
    !result ||
    typeof result !== 'object' ||
    result.ok !== true ||
    !Number.isInteger(result.count) ||
    result.count < 0 ||
    !Array.isArray(result.steps)
  ) {
    return compareFail('bad_result');
  }

  const wanted = readExpected(expected);
  if (!wanted.ok) return compareFail(wanted.error, result.count);

  const actual = result.count;
  const difference = wanted.value - actual;
  const problems = [];

  if (result.complete !== true) problems.push('row_incomplete');
  if (difference !== 0) problems.push('count_mismatch');

  const matched = result.complete === true && difference === 0;
  const direction = difference > 0 ? 'too_few' : difference < 0 ? 'too_many' : null;

  return {
    ok: true,
    matched,
    expected: wanted.value,
    actual,
    difference,
    direction,
    suspects: difference === 0 ? [] : findSuspects(result.steps, Math.abs(difference)),
    problems,
    complete: matched,
  };
}
