// Pattern row parser. Pure: no DOM, no browser APIs, no translated text.
//
// A pattern row is one line of a written pattern, for example
//
//   Rnd 3: *sc, inc* rep 6 times (18)
//
// The parser cuts that line into ordered pieces so later steps (the term translator and
// the stitch-count checker) can work on them without re-reading raw text:
//
//   - plain instruction chunks ("6 sc"), split at commas and full stops;
//   - repeat groups written as *…*, (…) or […], with their repeat count
//     ("x3", "3 times", "rep 3 times", "3 kez");
//   - a parenthesised round-end stitch count, but only at the very end ("(18)").
//
// Structure words ("rep", "times", "kez" …) are read here because they carry meaning
// about the shape of the row; they are not displayed text and need no translation.
//
// Anything the parser cannot make sense of is never dropped. An unclosed bracket, a
// repeat without a count or an impossible count stays in `items` with `recognized:
// false`, and the reason appears in `problems`. The caller can show it to the user.
//
// The parser never throws. Non-text input and absurdly long input return `ok: false`;
// malformed but readable input still returns `ok: true` with marked items.

export const MAX_SOURCE_LENGTH = 5000;
export const MAX_REPEAT = 1000;
export const MAX_DEPTH = 20;

const CLOSERS = { '(': ')', '[': ']', '*': '*' };

// Repeat wording in every dictionary language of the translator. These words describe the
// shape of the row, not a pattern term, so they are recognised here and never printed as
// text. The lists are exported so js/core/translate.js reads the same vocabulary when it
// rewrites a multiplier into the target language.
export const TIMES_WORDS = Object.freeze([
  'times',
  'time',
  'kez',
  'kere',
  'defa',
  'veces',
  'vez',
  'vezes',
  'раз',
  'раза',
  'разов',
  'разів',
  'рази',
  'mal',
  'fois',
  'volte',
  'razy',
  'raz',
  'keer',
  'keren',
  '回',
]);

export const REPEAT_WORDS = Object.freeze([
  'rep',
  'reps',
  'repeat',
  'repeats',
  'tekrar',
  'repetir',
  'повторить',
  'повторять',
  'wiederholen',
  'répéter',
  'repeter',
  'ripetere',
  'powtórzyć',
  'powtórz',
  'herhalen',
  'повторити',
  '繰り返す',
  'くり返す',
]);

// A word ends where a letter or digit ends, so "raz" never matches inside "razem" and
// "回" never matches inside "回数". \b is not used: it treats Cyrillic and kana as
// non-words and would misplace the boundary.
const escapeWord = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const END_OF_WORD = '(?![\\p{L}\\p{N}])';

export const TIMES_WORD_SOURCE = `(?:${TIMES_WORDS.map(escapeWord).join('|')})${END_OF_WORD}`;
export const REPEAT_WORD_SOURCE = `(?:${REPEAT_WORDS.map(escapeWord).join('|')})${END_OF_WORD}`;

// The whole number is captured, decimal mark included, so a fractional or oversized
// count is refused as a unit instead of split after its first digits.
const COUNT = '(\\d+(?:[.,]\\d+)?)';
const TIMES_WORD = TIMES_WORD_SOURCE;
const REPEAT_WORD = REPEAT_WORD_SOURCE;

// Multiplier forms, tried in order. The bare number is deliberately not one of them:
// "(sc) 6 sc" must stay a group followed by instructions, not become a repeat.
const MULTIPLIERS = [
  new RegExp(`^\\s*[x×]\\s*${COUNT}`, 'iu'),
  new RegExp(`^\\s*${REPEAT_WORD}\\.?\\s*${COUNT}\\s*(?:${TIMES_WORD})?`, 'iu'),
  new RegExp(`^\\s*${COUNT}\\s*${TIMES_WORD}`, 'iu'),
  new RegExp(`^\\s*${COUNT}\\s*[x×]`, 'iu'),
];

const DIGIT = /\d/;
const NUMBER = /\d+(?:[.,]\d+)?/g;

export function parseRow(input) {
  if (typeof input !== 'string') {
    return fail(['not_text']);
  }

  const source = input.trim();
  if (source.length > MAX_SOURCE_LENGTH) {
    return fail(['too_long']);
  }

  const problems = [];
  const addProblem = (code) => {
    if (!problems.includes(code)) problems.push(code);
  };

  const items = parseSequence(source, 0, source.length, problems, 0);
  const unique = [...new Set(problems)];

  // A trailing "(18)" is the stitch count the row should end with, not an instruction.
  let endCount = null;
  const last = items[items.length - 1];
  if (last && last.type === 'count' && (last.separator === null || last.separator === '.')) {
    endCount = last.value;
    items.pop();
  }

  return {
    ok: true,
    source,
    items,
    endCount,
    problems: unique,
    recognized: unique.length === 0,
  };
}

function fail(problems) {
  return {
    ok: false,
    source: '',
    items: [],
    endCount: null,
    problems,
    recognized: false,
  };
}

// Splits text[start, end) into items. Groups recurse into the same routine, so nesting
// depth is capped instead of trusted.
function parseSequence(text, start, end, problems, depth) {
  const items = [];
  let buffer = '';
  let index = start;

  const flush = (separator) => {
    const chunk = buffer.trim();
    buffer = '';
    if (chunk) {
      items.push(textItem(chunk, separator, true));
    } else if (separator && items.length > 0) {
      items[items.length - 1].separator = separator;
    }
  };

  while (index < end) {
    const char = text[index];

    if (CLOSERS[char]) {
      const closeIndex = findClose(text, index, end);

      if (closeIndex === -1) {
        flush(null);
        const raw = text.slice(index, end).trim();
        if (raw) items.push(textItem(raw, null, false));
        problems.push('unclosed_group');
        index = end;
        break;
      }

      flush(null);
      const opener = char === '(' ? 'paren' : char === '[' ? 'bracket' : 'star';
      const content = text.slice(index + 1, closeIndex);
      const multiplier = readMultiplier(text, closeIndex + 1, end);
      const rawEnd = multiplier ? multiplier.end : closeIndex + 1;

      items.push(
        buildGroup({
          opener,
          content,
          text: text.slice(index, rawEnd),
          multiplier,
          problems,
          depth,
        }),
      );
      index = rawEnd;
      continue;
    }

    if (isSeparator(text, index, end)) {
      flush(char);
      index += 1;
      continue;
    }

    buffer += char;
    index += 1;
  }

  flush(null);
  return items;
}

function buildGroup({ opener, content, text, multiplier, problems, depth }) {
  const numericOnly = opener === 'paren' && /^\s*\d+\s*$/.test(content);

  // "(36)" inside a row is a count, not a repeat; when it is last the caller lifts it
  // into `endCount`.
  if (!multiplier && numericOnly) {
    return {
      type: 'count',
      text,
      value: Number(content.trim()),
      separator: null,
      recognized: true,
    };
  }

  const tooDeep = depth >= MAX_DEPTH;
  const body = tooDeep
    ? [textItem(content.trim(), null, false)]
    : parseSequence(content, 0, content.length, problems, depth + 1);
  if (tooDeep && !problems.includes('too_deep')) problems.push('too_deep');

  if (multiplier) {
    const valid =
      Number.isInteger(multiplier.times) &&
      multiplier.times > 0 &&
      multiplier.times <= MAX_REPEAT;
    if (!valid && !problems.includes('repeat_count_invalid')) {
      problems.push('repeat_count_invalid');
    }
    return {
      type: 'repeat',
      opener,
      text,
      body,
      times: valid ? multiplier.times : null,
      multiplier: multiplier.raw,
      separator: null,
      recognized: valid && !tooDeep,
    };
  }

  if (opener === 'star') {
    if (!problems.includes('repeat_count_missing')) problems.push('repeat_count_missing');
    return {
      type: 'repeat',
      opener,
      text,
      body,
      times: null,
      multiplier: null,
      separator: null,
      recognized: false,
    };
  }

  return {
    type: 'group',
    opener,
    text,
    body,
    times: null,
    multiplier: null,
    separator: null,
    recognized: !tooDeep,
  };
}

function textItem(text, separator, recognized) {
  return {
    type: 'text',
    text,
    numbers: numbersIn(text),
    separator,
    recognized,
  };
}

// Reads a repeat count directly after a closing bracket. Returns the count and the
// index where the group (including its multiplier) ends, or null when nothing follows.
function readMultiplier(text, start, end) {
  const rest = text.slice(start, end);

  for (const pattern of MULTIPLIERS) {
    const match = pattern.exec(rest);
    if (!match) continue;
    return {
      times: Number(match[1].replace(',', '.')),
      end: start + match[0].length,
      raw: match[0].trim(),
    };
  }

  return null;
}

// Finds the closer matching the opener at `openIndex`, honouring nested brackets of the
// same kind. Other bracket kinds are ignored here; the recursion parses them.
function findClose(text, openIndex, end) {
  const open = text[openIndex];
  const close = CLOSERS[open];

  // An asterisk closes the next asterisk; nesting stars has no meaning in a row.
  if (close === open) {
    const next = text.indexOf(open, openIndex + 1);
    return next !== -1 && next < end ? next : -1;
  }

  let depth = 1;
  for (let index = openIndex + 1; index < end; index += 1) {
    if (text[index] === open) {
      depth += 1;
    } else if (text[index] === close) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }

  return -1;
}

// A comma or full stop separates instructions — unless it sits between digits, where it
// is a decimal mark ("2.5 mm", "2,5 mm").
function isSeparator(text, index, end) {
  const char = text[index];
  if (char !== ',' && char !== '.') return false;

  const before = index > 0 ? text[index - 1] : '';
  const after = index + 1 < end ? text[index + 1] : '';
  return !(DIGIT.test(before) && DIGIT.test(after));
}

function numbersIn(text) {
  const found = text.match(NUMBER);
  if (!found) return [];
  return found.map((raw) => Number(raw.replace(',', '.')));
}
