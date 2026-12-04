// Term translator. Pure: no DOM, no browser APIs, no translated interface text.
//
// The translator goes through concept identities, never word for word:
//
//   source term  →  concept id  →  target term
//
// That is what makes American and British English work. "sc" is the American
// abbreviation for concept `single_crochet`; the British record for the same concept
// is "dc". No hard-coded pair table is needed, only the dictionary records.
//
// Input is the parser's output (js/core/parser.js), so a translated row keeps its
// shape: plain instructions, repeat groups, nested groups and the round-end count.
// Repeat words ("rep 6 times", "6 kez") are structure, not dictionary terms, so a
// small per-language word list turns them into the target language.
//
// Anything the source dictionary does not recognise, and any concept the target
// dictionary lacks, is kept exactly as written and appears in `unknown`. The
// translator never throws; unreadable input comes back with `ok: false`.

import { REPEAT_WORD_SOURCE, TIMES_WORD_SOURCE } from './parser.js';

export const LANGS = Object.freeze([
  'tr',
  'en-US',
  'en-GB',
  'es',
  'pt-BR',
  'ru',
  'de',
  'fr',
  'it',
  'pl',
  'nl',
  'uk',
  'ja',
]);

// Repeat multipliers only; these words describe the row's shape and are not terms.
// Every dictionary language needs an entry: the translator writes the target word after
// the count, even when the source used a different wording.
// Direction swap for the converter screen. The decision lives here so the screen does
// not invent its own rules: an unknown pair is refused, and the last translation (when
// there is one) becomes the new source text so the user can translate straight back.
// The previous source is deliberately not recovered: it is still in the undo history of
// the browser's text box, and guessing at it would surprise the user.
export function planSwap(input) {
  const source = input && typeof input === 'object' ? input : {};
  const from = source.from;
  const to = source.to;
  const pattern = typeof source.pattern === 'string' ? source.pattern : '';
  const output = typeof source.output === 'string' ? source.output : '';

  if (!LANGS.includes(from) || !LANGS.includes(to)) {
    return { ok: false, problems: ['bad_language'], from: null, to: null, pattern, moved: false };
  }

  const moved = output.trim() !== '';
  return {
    ok: true,
    problems: [],
    from: to,
    to: from,
    pattern: moved ? output : pattern,
    moved,
  };
}

const MULTIPLIER_WORDS = {
  tr: { times: 'kez', rep: 'tekrar' },
  'en-US': { times: 'times', rep: 'rep' },
  'en-GB': { times: 'times', rep: 'rep' },
  es: { times: 'veces', rep: 'repetir' },
  'pt-BR': { times: 'vezes', rep: 'repetir' },
  ru: { times: 'раз', rep: 'повторить' },
  de: { times: 'Mal', rep: 'wiederholen' },
  fr: { times: 'fois', rep: 'répéter' },
  it: { times: 'volte', rep: 'ripetere' },
  pl: { times: 'razy', rep: 'powtórzyć' },
  nl: { times: 'keer', rep: 'herhalen' },
  uk: { times: 'разів', rep: 'повторити' },
  ja: { times: '回', rep: '繰り返す' },
};

const OPENER_OPEN = { paren: '(', bracket: '[', star: '*' };
const OPENER_CLOSE = { paren: ')', bracket: ']', star: '*' };

const SYMBOL_FIRST = /^([x×])\s*(\d{1,9})$/i;
const SYMBOL_LAST = /^(\d{1,9})\s*([x×])$/i;
// Source wording is recognized through the parser's word lists, so a Spanish
// "repetir 3 veces" or a Japanese "3 回" keeps its repeat shape on the way out.
const COUNT_TIMES = new RegExp(`^(\\d{1,9})\\s*${TIMES_WORD_SOURCE}$`, 'iu');
const REP_COUNT = new RegExp(
  `^${REPEAT_WORD_SOURCE}\\.?\\s*(\\d{1,9})(?:\\s*${TIMES_WORD_SOURCE})?$`,
  'iu',
);
const REP_COUNT_WITH_TIMES = new RegExp(
  `^${REPEAT_WORD_SOURCE}\\.?\\s*\\d{1,9}\\s*${TIMES_WORD_SOURCE}$`,
  'iu',
);

const LETTER = /\p{L}/u;
// Any letter or digit: the two sides that must not touch when a spaced target is written
// from a Japanese source.
const WORD_CHAR = /[\p{L}\p{N}]/u;

// Japanese writes without spaces, so the usual "no letter or digit on either side" rule is
// wrong there. A term made of kanji/kana may touch a number ("細編み3") and may be closed
// by a particle ("細編みと鎖編み"), but it must not run into another kanji or kana word.
// Inside a hiragana run only a particle counts, and only when the particle is not itself
// starting a longer word: "と" ends a boundary in "細編みと鎖編み", but not in
// "細編みとばす" (とばす is a dictionary term of its own).
const PARTICLES = 'をにでとへものはがや';
const CJK_LETTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

function isCjkTerm(alias) {
  return CJK_LETTER.test(alias);
}

// Source language needs spaces in the output; Japanese does not. Only a Japanese source
// translated into a spaced language can produce two words that touched in the source.
export function needsWordSpaces(from, to) {
  return from === 'ja' && to !== 'ja';
}

// Inserts one blank segment wherever two word characters would meet. The pieces come from
// splitting the source text, so they only touch when the source did not put a space there
// ("細編み3" → "single crochet" + "3"). Punctuation, existing spaces and empty pieces are
// left exactly as they were. Returns a new list; the input is not changed.
export function separateSegments(segments) {
  if (!Array.isArray(segments)) return [];
  const out = [];
  for (const segment of segments) {
    const previous = out[out.length - 1];
    if (
      previous &&
      typeof previous.text === 'string' &&
      typeof segment?.text === 'string' &&
      previous.text !== '' &&
      segment.text !== '' &&
      WORD_CHAR.test(previous.text.slice(-1)) &&
      WORD_CHAR.test(segment.text.charAt(0))
    ) {
      out.push({ text: ' ', kind: 'plain', concept: null, unknown: false });
    }
    out.push(segment);
  }
  return out;
}

// A joiner blank belongs to the plain piece beside it, not to a row of its own: the
// caller asked for "single crochet 3", and the segment list should say the same thing
// with one plain piece per stretch of untouched text. Two plain neighbours are merged,
// keeping the unknown mark when either side had it.
function mergePlainSegments(segments) {
  const out = [];
  for (const segment of segments) {
    const previous = out[out.length - 1];
    if (previous && previous.kind === 'plain' && segment.kind === 'plain') {
      out[out.length - 1] = {
        ...previous,
        text: previous.text + segment.text,
        unknown: previous.unknown || segment.unknown,
      };
    } else {
      out.push(segment);
    }
  }
  return out;
}

// Case- and whitespace-insensitive key for dictionary aliases.
export function normalizeTerm(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function recordsOf(file) {
  if (Array.isArray(file)) return file;
  if (file && Array.isArray(file.kayitlar)) return file.kayitlar;
  return [];
}

function validRecord(record) {
  return Boolean(record) && typeof record === 'object' && typeof record.kavram === 'string' && record.kavram !== '';
}

function abbreviationList(record) {
  if (!Array.isArray(record.kisaltma)) return [];
  return record.kisaltma.filter((value) => typeof value === 'string' && value.trim() !== '');
}

// Builds the lookup tables for one language file. `concepts` maps a concept id to its
// record; `aliases` maps a normalised full name or abbreviation to the concept and to
// the kind of alias it was. When a record repeats its full name as an abbreviation
// (common in Turkish), the abbreviation kind wins.
export function buildAliasIndex(file) {
  const concepts = new Map();
  const aliases = new Map();
  // Normalised alias → (alias exactly as written → entry). First record wins per spelling.
  const spellings = new Map();

  for (const record of recordsOf(file)) {
    if (!validRecord(record)) continue;
    concepts.set(record.kavram, record);

    const add = (value, kind) => {
      const key = normalizeTerm(value);
      if (!key) return;
      const written = value.trim().replace(/\s+/g, ' ');
      if (!spellings.has(key)) spellings.set(key, new Map());
      if (!spellings.get(key).has(written)) {
        spellings.get(key).set(written, { alias: key, concept: record.kavram, kind, record });
      }
      const existing = aliases.get(key);
      if (existing && existing.concept !== record.kavram) return;
      if (existing && existing.kind === kind) return;
      aliases.set(key, { concept: record.kavram, kind, record });
    };

    if (typeof record.ad === 'string') add(record.ad, 'name');
    for (const abbreviation of abbreviationList(record)) add(abbreviation, 'abbreviation');
  }

  const entries = [...aliases.entries()]
    .map(([alias, entry]) => ({ alias, ...entry }))
    .sort((left, right) => right.alias.length - left.alias.length || left.alias.localeCompare(right.alias));

  // Keys whose spellings name different concepts: only the letter case tells them apart.
  const caseSplit = new Map(
    [...spellings].filter(([, forms]) => new Set([...forms.values()].map((e) => e.concept)).size > 1),
  );

  return { concepts, aliases, entries, caseSplit };
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// One regular expression with one capture group per alias, longest first. Lookarounds
// with Unicode letters and numbers replace \b, which does not understand Turkish
// letters such as "ı" or "ş". A CJK alias carries its own, looser boundary (see the
// PARTICLES note above); every other alias keeps the strict letter/digit rule.
function buildMatcher(entries, turkish = false) {
  if (entries.length === 0) return null;
  // One capture group per alias, so the matched group index points straight back at
  // the entry that produced it. Turkish capitals do not fold to "i" the way the regex
  // flag expects ("SIK" lower-cases to "sik", and "İ" to "i̇"), so both dotted and
  // dotless letters are accepted wherever the alias has one of them.
  const fold = (body) => (turkish ? body.replace(/[iı]/g, '[ıiİI]') : body);
  const alternatives = entries.map((entry) => {
    const body = `(${fold(escapeRegExp(entry.alias).replace(/\s+/g, '\\s+'))})`;
    if (!isCjkTerm(entry.alias)) {
      return `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`;
    }
    // Left: no kanji/katakana before the term, no digit either (a counter kanji such as
    // "3目" stays with its number), and a hiragana run only when it is a particle.
    const left =
      `(?<![\\p{Script=Han}\\p{Script=Katakana}\\p{N}])` +
      `(?:(?<!\\p{Script=Hiragana})|(?<=[${PARTICLES}]))`;
    // Right: no kanji/katakana; digits are allowed ("細編み3"); hiragana only as a
    // particle that does not itself start a longer word. Every branch is a lookahead, so
    // the boundary never swallows the particle it tests for.
    const right =
      `(?![\\p{Script=Han}\\p{Script=Katakana}])` +
      `(?:(?=[${PARTICLES}](?!\\p{Script=Hiragana}))|(?!\\p{Script=Hiragana}))`;
    return `${left}${body}${right}`;
  });
  return new RegExp(`(?:${alternatives.join('|')})`, 'giu');
}

function matchEntry(entries, match) {
  for (let index = 1; index < match.length; index += 1) {
    if (match[index] !== undefined) return entries[index - 1];
  }
  return null;
}

function wordsIn(text) {
  return text.split(/\s+/).filter((word) => word !== '' && LETTER.test(word));
}

function capitalizeLike(value, matched, lang) {
  if (!value) return value;
  const first = matched[0];
  if (!first || first === first.toLowerCase()) return value;
  const locale = lang.startsWith('tr') ? 'tr' : 'en';
  return value.charAt(0).toLocaleUpperCase(locale) + value.slice(1);
}

function failedTranslator(from, to, problems) {
  const fail = (input) => ({
    ok: false,
    from: from ?? null,
    to: to ?? null,
    source: typeof input === 'string' ? input : '',
    text: '',
    items: [],
    endCount: null,
    segments: [],
    unknown: [],
    problems,
    recognized: false,
  });
  return {
    ok: false,
    from: from ?? null,
    to: to ?? null,
    problems,
    translateText: fail,
    translateRow: fail,
  };
}

export function createTranslator(options) {
  const from = options && options.from;
  const to = options && options.to;
  const dictionaries = (options && options.terms) || {};

  if (!LANGS.includes(from) || !LANGS.includes(to)) {
    return failedTranslator(from, to, ['bad_language']);
  }

  const sourceFile = dictionaries[from];
  const targetFile = from === to ? sourceFile : dictionaries[to];
  const sourceIndex = buildAliasIndex(sourceFile);
  const targetIndex = buildAliasIndex(targetFile);

  if (sourceIndex.entries.length === 0 || targetIndex.entries.length === 0) {
    return failedTranslator(from, to, ['terms_missing']);
  }

  const matcher = buildMatcher(sourceIndex.entries, from === 'tr');
  const multiplierWords = MULTIPLIER_WORDS[to];

  // Translates one plain piece of text. Text between recognised terms is returned
  // unchanged; it is marked unknown when it contains letters.
  function translateText(text) {
    if (typeof text !== 'string') {
      return { ok: false, text: '', segments: [], unknown: [], problems: ['not_text'], recognized: false };
    }

    const segments = [];
    const unknown = [];
    let cursor = 0;

    const pushPlain = (piece) => {
      if (!piece) return;
      const marked = LETTER.test(piece);
      segments.push({ text: piece, kind: 'plain', concept: null, unknown: marked });
      if (marked) {
        for (const word of wordsIn(piece)) unknown.push({ text: word, concept: null });
      }
    };

    matcher.lastIndex = 0;
    let match;
    while ((match = matcher.exec(text)) !== null) {
      pushPlain(text.slice(cursor, match.index));

      const raw = match[0];
      let entry = matchEntry(sourceIndex.entries, match);
      const forms = entry && sourceIndex.caseSplit.get(entry.alias);
      // A spelling that matches neither record is ambiguous: no entry, so it is not guessed.
      if (forms) entry = forms.get(raw.replace(/\s+/g, ' ')) ?? null;
      const record = entry && targetIndex.concepts.get(entry.concept);

      if (!record) {
        segments.push({ text: raw, kind: 'term', concept: entry ? entry.concept : null, source: raw, unknown: true });
        unknown.push({ text: raw, concept: entry ? entry.concept : null });
      } else {
        const value = outputFor(entry, record, raw);
        segments.push({ text: value, kind: 'term', concept: entry.concept, source: raw, unknown: false });
      }

      cursor = match.index + raw.length;
    }

    pushPlain(text.slice(cursor));

    // Japanese never needed the space that the source language did without; when the
    // target writes words apart, two pieces that touched in the source get one.
    const pieces = needsWordSpaces(from, to) ? mergePlainSegments(separateSegments(segments)) : segments;

    return {
      ok: true,
      text: pieces.map((segment) => segment.text).join(''),
      segments: pieces,
      unknown,
      problems: [],
      recognized: unknown.length === 0,
    };
  }

  // The target keeps the source's style: an abbreviation becomes the target's first
  // abbreviation, a full name becomes the target's full name.
  function outputFor(entry, record, matched) {
    const abbreviations = abbreviationList(record);
    const value =
      entry.kind === 'abbreviation'
        ? abbreviations[0] || record.ad || ''
        : record.ad || abbreviations[0] || '';
    return capitalizeLike(value, matched, to);
  }

  // Structure words around a repeat are not dictionary terms.
  function translateMultiplier(multiplier, problems) {
    if (typeof multiplier !== 'string' || multiplier.trim() === '') return null;
    const raw = multiplier.trim();

    let match = SYMBOL_FIRST.exec(raw);
    if (match) return `${match[1]}${match[2]}`;

    match = SYMBOL_LAST.exec(raw);
    if (match) return `${match[1]}${match[2]}`;

    match = COUNT_TIMES.exec(raw);
    if (match) return `${match[1]} ${multiplierWords.times}`;

    match = REP_COUNT.exec(raw);
    if (match) {
      const tail = REP_COUNT_WITH_TIMES.test(raw) ? ` ${multiplierWords.times}` : '';
      return `${multiplierWords.rep} ${match[1]}${tail}`;
    }

    if (!problems.includes('multiplier_unknown')) problems.push('multiplier_unknown');
    return raw;
  }

  // Translates a parser item tree. Separators and unrecognised structure are copied.
  function translateItem(item, problems) {
    if (!item || typeof item !== 'object') return item;

    if (item.type === 'text') {
      const result = translateText(item.text);
      if (!result.ok) problems.push(...result.problems);
      return {
        ...item,
        text: result.text,
        segments: result.segments,
        recognized: item.recognized !== false && result.recognized,
      };
    }

    if (item.type === 'count') return { ...item };

    if (item.type === 'repeat' || item.type === 'group') {
      const body = Array.isArray(item.body) ? item.body.map((child) => translateItem(child, problems)) : [];
      const multiplier = translateMultiplier(item.multiplier, problems);
      return {
        ...item,
        body,
        multiplier,
        text: renderGroup(item, body, multiplier),
      };
    }

    return { ...item };
  }

  function renderGroup(item, body, multiplier) {
    const open = OPENER_OPEN[item.opener] || '';
    const close = OPENER_CLOSE[item.opener] || '';
    const suffix = multiplier ? ` ${multiplier}` : '';
    return `${open}${renderSequence(body)}${close}${suffix}`;
  }

  function renderItem(item) {
    if (!item || typeof item !== 'object') return '';
    if (item.type === 'count') return `(${item.value})`;
    if (item.type === 'text') return typeof item.text === 'string' ? item.text : '';
    if (item.type === 'repeat' || item.type === 'group') {
      return renderGroup(item, Array.isArray(item.body) ? item.body : [], item.multiplier);
    }
    return typeof item.text === 'string' ? item.text : '';
  }

  // Rebuilds one line from translated items, attaching the separator that the parser
  // recorded after each item.
  function renderSequence(items) {
    const pieces = items.map((item) => {
      const piece = renderItem(item);
      if (item.separator === ',') return `${piece},`;
      if (item.separator === '.') return `${piece}.`;
      return piece;
    });
    return pieces.join(' ').replace(/\s+/g, ' ').trim();
  }

  function translateRow(parsed) {
    const label = { from, to };

    const badParsed = () => ({
      ok: false,
      ...label,
      source: '',
      text: '',
      items: [],
      endCount: null,
      segments: [],
      unknown: [],
      problems: ['bad_parsed'],
      recognized: false,
    });

    if (!parsed || typeof parsed !== 'object') return badParsed();

    // A failed parse is reported even when it carries no item list; its own problems
    // are more useful to the user than a generic "bad_parsed".
    if (parsed.ok === false) {
      return {
        ok: false,
        ...label,
        source: typeof parsed.source === 'string' ? parsed.source : '',
        text: '',
        items: [],
        endCount: null,
        segments: [],
        unknown: [],
        problems: Array.isArray(parsed.problems) ? [...parsed.problems] : ['bad_parsed'],
        recognized: false,
      };
    }

    if (!Array.isArray(parsed.items)) return badParsed();

    const problems = [];
    const items = parsed.items.map((item) => translateItem(item, problems));
    const body = renderSequence(items);

    const endCount = Number.isFinite(parsed.endCount) ? parsed.endCount : null;
    const text = endCount === null ? body : body ? `${body} (${endCount})` : `(${endCount})`;

    const unknown = [];
    for (const item of items) collectUnknown(item, unknown);

    return {
      ok: true,
      ...label,
      source: typeof parsed.source === 'string' ? parsed.source : '',
      text,
      items,
      endCount,
      segments: items.flatMap((item) => (item && Array.isArray(item.segments) ? item.segments : [])),
      unknown,
      problems,
      recognized: parsed.recognized !== false && problems.length === 0 && unknown.length === 0,
    };
  }

  function collectUnknown(item, sink) {
    if (!item || typeof item !== 'object') return;
    if (Array.isArray(item.segments)) {
      for (const segment of item.segments) {
        if (!segment || !segment.unknown) continue;
        if (segment.concept) {
          sink.push({ text: segment.text, concept: segment.concept });
        } else {
          for (const word of wordsIn(segment.text)) sink.push({ text: word, concept: null });
        }
      }
    }
    if (Array.isArray(item.body)) {
      for (const child of item.body) collectUnknown(child, sink);
    }
  }

  return { ok: true, from, to, problems: [], translateText, translateRow };
}

// Convenience wrappers for callers that translate one row or one piece of text.
export function translateRow(parsed, options) {
  return createTranslator(options).translateRow(parsed);
}

export function translateText(text, options) {
  return createTranslator(options).translateText(text);
}
