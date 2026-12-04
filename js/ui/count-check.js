// Stitch-count checker screen. The DOM lives here; parsing comes from
// js/core/parser.js, the count and the comparison from js/core/count-check.js, and every
// visible string from data/i18n.
//
// The user pastes one row of a pattern and the screen says how many stitches that row
// leaves. If the row ends with a written count ("(18)"), that number is used; the user
// may type a different one. When the numbers disagree, the trailing steps that could
// account for the gap are highlighted instead of guessing which one is wrong.
//
// Everything above the binding is pure so Node can test it: reading the form values,
// the parse → count → compare pipeline, suspect marking and HTML escaping.
import { parseRow } from '../core/parser.js';
import { compareEndCount, countRow } from '../core/count-check.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { getLang, t } from '../i18n.js';

const ERROR_KEYS = Object.freeze({
  empty: 'tools.checker.error.empty',
  not_text: 'tools.checker.error.notText',
  too_long: 'tools.checker.error.tooLong',
  too_large: 'tools.checker.error.tooLarge',
  expected_invalid: 'tools.checker.error.expectedInvalid',
  expected_too_large: 'tools.checker.error.expectedTooLarge',
  generic: 'tools.checker.error.generic',
});

// Problem codes from the parser and the checker, in plain words. Unknown codes still get
// the generic line so nothing is swallowed.
const PROBLEM_KEYS = Object.freeze({
  unbounded_each: 'tools.checker.problem.unboundedEach',
  ambiguous_numbers: 'tools.checker.problem.ambiguousNumbers',
  unaccounted_numbers: 'tools.checker.problem.unaccountedNumbers',
  multiplier_invalid: 'tools.checker.problem.multiplierInvalid',
  repeat_count_missing: 'tools.checker.problem.repeatCountMissing',
  nothing_counted: 'tools.checker.problem.nothingCounted',
  row_incomplete: 'tools.checker.problem.rowIncomplete',
});

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// One example row per language the checker can actually read: Turkish and English. These
// are pattern text, not interface copy, so they stay here instead of data/i18n. Both rows
// end on their own written count, so filling one and pressing Check shows a match.
export const EXAMPLE_ROWS = Object.freeze({
  tr: Object.freeze({ pattern: 'Sıra 3: (sık iğne, artır) 6 kez (18)' }),
  en: Object.freeze({ pattern: 'Rnd 3: (sc, inc) 6 times (18)' }),
});

// The example for an interface language, as a fresh copy. Turkish gets the Turkish row and
// every other language the English one, because the checker only knows those two lexicons.
export function exampleRow(lang) {
  if (typeof lang !== 'string') return null;
  const code = lang.trim().toLowerCase();
  const chosen = code === 'tr' ? EXAMPLE_ROWS.tr : EXAMPLE_ROWS.en;
  return { ...chosen, expected: '' };
}

// Writes the example into the pattern box and clears the expected box, so a number typed
// for an earlier attempt cannot make the example look wrong. Missing fields are skipped
// and nothing throws.
export function fillExample(form, lang) {
  const example = exampleRow(lang);
  if (example === null || typeof form?.elements?.namedItem !== 'function') return null;

  const pattern = form.elements.namedItem('pattern');
  if (pattern && 'value' in pattern) pattern.value = example.pattern;

  const expected = form.elements.namedItem('expected');
  if (expected && 'value' in expected) expected.value = example.expected;

  return example;
}

const failure = (error) => ({ ok: false, error });

export function suspectIndexes(comparison) {
  if (!comparison || !Array.isArray(comparison.suspects)) return [];
  return comparison.suspects
    .map((step) => step?.index)
    .filter((index) => Number.isInteger(index));
}

// The whole screen pipeline, pure: parse the row, count it, and compare with the number
// the pattern expects. `expected` is what the user typed; left blank, the row's own
// written count is used, and if there is none the row is counted without comparing.
//
// A row the parser or the checker could not fully understand is never reported as a
// match — the count is not trustworthy — even when the numbers happen to line up.
// Never throws; unreadable input returns ok:false with an error code.
export function checkRow(input, expected = '', options = {}) {
  if (typeof input !== 'string' || input.trim() === '') {
    return failure('empty');
  }

  const parsed = parseRow(input);
  if (!parsed.ok) return failure(parsed.problems[0] ?? 'generic');

  const counted = countRow(parsed, options);
  if (!counted.ok) return failure(counted.error);

  const problems = [...parsed.problems];
  for (const problem of counted.problems) {
    if (!problems.includes(problem)) problems.push(problem);
  }
  const complete = counted.complete === true && parsed.recognized !== false;

  const typed = typeof expected === 'string' ? expected.trim() : expected;
  const hasTyped = typed !== '' && typed !== null && typed !== undefined;
  const written = Number.isInteger(parsed.endCount) ? parsed.endCount : null;
  const wanted = hasTyped ? typed : written;

  let comparison = null;
  if (wanted !== null) {
    // Compare against a copy with the combined completeness, so a row the parser only
    // half understood cannot masquerade as a match.
    comparison = compareEndCount({ ...counted, complete }, wanted);
    if (!comparison.ok) return failure(comparison.error);
  }

  return {
    ok: true,
    error: null,
    source: parsed.source,
    count: counted.count,
    steps: counted.steps,
    unknown: counted.unknown,
    problems,
    complete,
    expected: comparison ? comparison.expected : null,
    expectedSource: comparison ? (hasTyped ? 'typed' : 'row') : null,
    comparison,
  };
}

// ---------------------------------------------------------------------------
// Screen

export function renderCountCheckScreen() {
  return `
    <form class="calc" data-calc="count-check" novalidate>
      <label class="field">
        <span class="field__label">${t('tools.checker.form.pattern')}</span>
        <textarea class="field__input field__input--textarea" name="pattern" rows="4"
                  aria-describedby="count-check-result" spellcheck="false"
                  autocomplete="off"></textarea>
        <span class="field__hint">${t('tools.checker.form.patternHint')}</span>
      </label>
      <label class="field">
        <span class="field__label">${t('tools.checker.form.expected')}</span>
        <input class="field__input" name="expected" type="text" inputmode="numeric"
               aria-describedby="count-check-result" autocomplete="off">
        <span class="field__hint">${t('tools.checker.form.expectedHint')}</span>
      </label>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.checker.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.checker.form.submit')}</button>
      <div class="calc__result" id="count-check-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.checker.how.title')}</summary>
      <p>${t('tools.checker.how.body')}</p>
    </details>`;
}

function renderError(error) {
  const key = ERROR_KEYS[error] ?? ERROR_KEYS.generic;
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key)}</p>`;
}

function comparisonNote(comparison) {
  if (!comparison) {
    return `<p class="calc__hint">${t('tools.checker.result.expectedMissing')}</p>`;
  }
  if (comparison.problems.includes('row_incomplete')) {
    return `<p class="calc__error" ${liveRegionAttributes({
      label: t('a11y.error'),
      live: 'assertive',
    })}>${t('tools.checker.result.incomplete')}</p>`;
  }
  if (comparison.matched) {
    return `<p class="calc__hint">${t('tools.checker.result.matched')}</p>`;
  }
  const key = comparison.direction === 'too_many'
    ? 'tools.checker.result.tooMany'
    : 'tools.checker.result.tooFew';
  const difference = Math.abs(comparison.difference);
  const note = `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key, { difference })}</p>`;
  if (comparison.suspects.length === 0) return note;
  return `${note}<p class="calc__hint">${t('tools.checker.result.suspects')}</p>`;
}

function problemNotes(problems) {
  if (!Array.isArray(problems) || problems.length === 0) return '';
  const lines = problems
    .map((problem) => `<li>${t(PROBLEM_KEYS[problem] ?? PROBLEM_KEYS.row_incomplete)}</li>`)
    .join('');
  return `
    <p class="calc__hint">${t('tools.checker.result.problemsTitle')}</p>
    <ul class="calc__list">${lines}</ul>`;
}

// Outcome as HTML. Only the suspect steps get the marked class, so a reader can see at a
// glance which pieces could hide the difference. Never throws.
export function renderCheckResult(outcome) {
  if (!outcome || outcome.ok !== true) {
    return renderError(outcome?.error);
  }

  const suspects = new Set(suspectIndexes(outcome.comparison));
  const steps = outcome.steps
    .map((step, index) => {
      const suspect = suspects.has(index)
        ? ' check__step--suspect'
        : '';
      return `<li class="check__step${suspect}" data-step="${index}">${t(
        'tools.checker.result.step',
        {
          word: escapeHtml(step.word),
          times: step.times,
          stitches: step.stitches,
        },
      )}</li>`;
    })
    .join('');

  const stepsBlock = outcome.steps.length > 0
    ? `<p class="calc__hint">${t('tools.checker.result.stepsTitle')}</p>
       <ul class="calc__list check__steps">${steps}</ul>`
    : `<p class="calc__hint">${t('tools.checker.result.noSteps')}</p>`;

  const unknown = outcome.unknown
    .map(
      (piece) =>
        `<mark class="seg seg--unknown">${escapeHtml(piece?.text ?? '')}</mark>`,
    )
    .join(' ');
  const unknownBlock = outcome.unknown.length > 0
    ? `<p class="calc__hint">${t('tools.checker.result.unknown')} ${unknown}</p>`
    : '';

  const expectedRow = outcome.expectedSource === 'row'
    ? `<p class="calc__hint">${t('tools.checker.result.expectedFromRow', {
        count: outcome.expected,
      })}</p>`
    : '';

  const matched = outcome.comparison ? outcome.comparison.matched : '';
  const expected =
    outcome.expected === null ? '' : ` data-expected="${outcome.expected}"`;

  return `
    <p class="calc__total" data-count="${outcome.count}"${expected} data-matched="${matched}">${t(
      'tools.checker.result.count',
      { count: outcome.count },
    )}</p>
    ${expectedRow}
    ${comparisonNote(outcome.comparison)}
    ${stepsBlock}
    ${problemNotes(outcome.problems)}
    ${unknownBlock}`;
}

export function bindCountCheckScreen(root) {
  const form = root?.querySelector('[data-calc="count-check"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale count on screen. The user still presses Check themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form, getLang()) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.checker.form.exampleFilled')}</p>`;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const pattern = form.elements.namedItem('pattern')?.value ?? '';
    const expected = form.elements.namedItem('expected')?.value ?? '';
    result.innerHTML = renderCheckResult(checkRow(pattern, expected));
  });
}
