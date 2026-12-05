// Pattern translator screen. The DOM lives here; parsing comes from
// js/core/parser.js, the translation from js/core/translate.js, the dictionaries from
// data/terimler and every visible string from data/i18n.
//
// The screen translates one pasted pattern (one or more rows) from a source language to
// a target language. American and British English are separate choices on purpose: the
// translator resolves the difference through concept identities, so "sc" in en-US comes
// out as "dc" in en-GB. Pieces the dictionary does not know are left untouched and
// highlighted in the result instead of being guessed at.
//
// Everything above the binding is pure so Node can test it: line splitting, the
// per-row outcome, HTML escaping and the ordered display segments that carry the
// unknown marks.
import { parseRow } from '../core/parser.js';
import { createTranslator, LANGS, planSwap } from '../core/translate.js';
import { busyAttribute, liveRegionAttributes } from '../core/a11y.js';
import { t, getLang } from '../i18n.js';

// The language list has one home, js/core/translate.js, so the screen and the translator
// can never offer different sets. It is re-exported for the screen's callers.
export { LANGS };

export const TERM_PATHS = Object.freeze({
  tr: 'data/terimler/tr.json',
  'en-US': 'data/terimler/en-US.json',
  'en-GB': 'data/terimler/en-GB.json',
  es: 'data/terimler/es.json',
  'pt-BR': 'data/terimler/pt-BR.json',
  ru: 'data/terimler/ru.json',
  de: 'data/terimler/de.json',
  fr: 'data/terimler/fr.json',
  it: 'data/terimler/it.json',
  pl: 'data/terimler/pl.json',
  nl: 'data/terimler/nl.json',
  uk: 'data/terimler/uk.json',
  ja: 'data/terimler/ja.json',
});

// Hand-written demo rows for the "fill in an example" button. They are pattern text, not
// interface copy, so they live here in the three dictionary languages instead of in
// data/i18n. Every word is in the matching dictionary, so the sample translates cleanly
// into the other two languages and shows the repeat structure and the end counts.
export const EXAMPLE_PATTERNS = Object.freeze({
  'en-US': [
    'Rnd 1: magic ring, 12 sc (12)',
    'Rnd 2: *sc, inc* rep 6 times (18)',
    'Row 3: ch 1, turn, 18 sc (18)',
    'Rnd 4: *sc, dec* rep 6 times (12)',
  ].join('\n'),
  'en-GB': [
    'Round 1: magic ring, 12 dc (12)',
    'Round 2: *dc, inc* rep 6 times (18)',
    'Row 3: ch 1, turn, 18 dc (18)',
    'Round 4: *dc, dec* rep 6 times (12)',
  ].join('\n'),
  tr: [
    'Tur 1: sihirli halka, 12 sık iğne (12)',
    'Tur 2: *sık iğne, artırma* 6 kez tekrar (18)',
    'Sıra 3: 1 zincir, döndür, 18 sık iğne (18)',
    'Tur 4: *sık iğne, eksiltme* 6 kez tekrar (12)',
  ].join('\n'),
});

// The sample for a dictionary language, or null when that language has none yet. Only
// the three dictionary languages carry a sample; the other dictionary languages are
// translated but have no hand-written demo. Never throws.
export function examplePattern(lang) {
  if (typeof lang !== 'string') return null;
  const code = lang.trim();
  return Object.hasOwn(EXAMPLE_PATTERNS, code) ? EXAMPLE_PATTERNS[code] : null;
}

// The screen asks this before writing anything into the pattern box, the same way swap
// asks planSwap. A language without a sample is a clear "no" instead of a silent no-op.
export function planExample(lang) {
  const text = examplePattern(lang);
  if (text === null) return { ok: false, reason: 'no_example' };
  return { ok: true, text };
}

// The shared fill pair every measure screen carries: write the sample for this language
// into the pattern box if the form has one, and answer the plan so the caller knows
// whether a sample exists. A missing sample changes nothing and returns null; nothing
// here calculates or submits. Never throws.
export function fillExample(form, lang) {
  const plan = planExample(lang);
  if (!plan.ok || typeof form?.elements?.namedItem !== 'function') return null;
  const pattern = form.elements.namedItem('pattern');
  if (pattern && 'value' in pattern) pattern.value = plan.text;
  return plan;
}

const ERROR_KEYS = Object.freeze({
  empty: 'tools.converter.error.empty',
  bad_language: 'tools.converter.error.bad_language',
  terms_missing: 'tools.converter.error.terms_missing',
  too_long: 'tools.converter.error.tooLong',
  generic: 'tools.converter.error.generic',
});

const OPENER_OPEN = { paren: '(', bracket: '[', star: '*' };
const OPENER_CLOSE = { paren: ')', bracket: ']', star: '*' };

export function langLabelKey(lang) {
  return `tools.converter.lang.${lang}`;
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// <option> list for the language selects. Every caller passes its own selection, so the
// "selected" attribute appears exactly once.
export function languageOptions(selected) {
  return LANGS.map(
    (lang) =>
      `<option value="${lang}"${lang === selected ? ' selected' : ''}>${escapeHtml(
        t(langLabelKey(lang)),
      )}</option>`,
  ).join('');
}

// ---------------------------------------------------------------------------
// Pure translation of the pasted text

function rowFromLine(line, translator) {
  const result = translator.translateRow(parseRow(line));
  if (!result.ok) {
    return {
      ok: false,
      source: line,
      text: '',
      segments: [],
      error: result.problems[0] ?? 'generic',
    };
  }
  return {
    ok: true,
    source: line,
    result,
    text: result.text,
    segments: displaySegments(result),
  };
}

// Translates every non-empty line on its own. Blank lines are dropped and a single bad
// line does not sink the rest: it carries an error code and the other rows still come
// back. Never throws; unreadable input returns ok:false with an error code.
export function translateLines(input, options = {}) {
  const from = options.from;
  const to = options.to;
  const terms = options.terms ?? {};

  if (typeof input !== 'string' || input.trim() === '') {
    return { ok: false, error: 'empty', rows: [], text: '', unknownCount: 0, recognized: false };
  }

  const translator = createTranslator({ from, to, terms });
  if (!translator.ok) {
    return {
      ok: false,
      error: translator.problems[0] ?? 'generic',
      rows: [],
      text: '',
      unknownCount: 0,
      recognized: false,
    };
  }

  const lines = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

  const rows = lines.map((line) => rowFromLine(line, translator));
  const translated = rows.filter((row) => row.ok);
  const unknownCount = translated.reduce((sum, row) => sum + row.result.unknown.length, 0);

  return {
    ok: true,
    error: null,
    rows,
    text: translated.map((row) => row.text).join('\n'),
    unknownCount,
    recognized: rows.length > 0 && rows.every((row) => row.ok && row.result.recognized),
  };
}

// ---------------------------------------------------------------------------
// Ordered display segments (with the unknown marks)

// Walks the translated item tree in reading order and returns flat
// { text, unknown } pieces. It mirrors the way js/core/translate.js rebuilds a row, so
// the pieces add up to the translated text while keeping every unknown piece separate.
export function displaySegments(result) {
  if (!result || !Array.isArray(result.items)) return [];

  const out = [];
  const push = (text, unknown = false) => {
    if (text !== '') out.push({ text, unknown: Boolean(unknown) });
  };
  const pushSegments = (segments) => {
    for (const segment of segments ?? []) {
      if (segment && typeof segment.text === 'string') push(segment.text, segment.unknown);
    }
  };

  const walkSequence = (items) => {
    items.forEach((item, index) => {
      if (index > 0) push(' ');
      walkItem(item);
      if (item && item.separator === ',') push(',');
      else if (item && item.separator === '.') push('.');
    });
  };

  const walkItem = (item) => {
    if (!item || typeof item !== 'object') return;
    if (item.type === 'count') {
      push(`(${item.value})`);
      return;
    }
    if (item.type === 'text') {
      pushSegments(item.segments);
      return;
    }
    if (item.type === 'repeat' || item.type === 'group') {
      push(OPENER_OPEN[item.opener] ?? '');
      walkSequence(Array.isArray(item.body) ? item.body : []);
      push(OPENER_CLOSE[item.opener] ?? '');
      if (item.multiplier) push(` ${item.multiplier}`);
      return;
    }
    if (typeof item.text === 'string') push(item.text);
  };

  walkSequence(result.items);
  if (Number.isFinite(result.endCount)) push(` (${result.endCount})`);
  return out;
}

// One piece of the result as HTML. Only the unknown pieces get a <mark>, so the reader
// sees exactly what the translator did not touch.
export function renderSegmentsHtml(segments) {
  return (segments ?? [])
    .map((segment) => {
      const text = escapeHtml(segment?.text ?? '');
      return segment?.unknown ? `<mark class="seg seg--unknown">${text}</mark>` : text;
    })
    .join('');
}

// ---------------------------------------------------------------------------
// Screen

export function renderTranslateScreen() {
  const uiLang = getLang();
  const from = uiLang === 'tr' ? 'en-US' : 'tr';
  const to = uiLang === 'tr' ? 'tr' : 'en-US';

  return `
    <form class="calc" data-calc="translate" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.converter.form.from')}</span>
          <select class="field__input" name="from"
                  aria-describedby="translate-result">${languageOptions(from)}</select>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.converter.form.to')}</span>
          <select class="field__input" name="to"
                  aria-describedby="translate-result">${languageOptions(to)}</select>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="swap">${t(
        'tools.converter.form.swap',
      )}</button>
      <label class="field">
        <span class="field__label">${t('tools.converter.form.pattern')}</span>
        <textarea class="field__input field__input--textarea" name="pattern" rows="6"
                  aria-describedby="translate-result" spellcheck="false"
                  autocomplete="off"></textarea>
        <span class="field__hint">${t('tools.converter.form.patternHint')}</span>
      </label>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.converter.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.converter.form.submit')}</button>
      <div class="calc__result" id="translate-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.converter.how.title')}</summary>
      <p>${t('tools.converter.how.body')}</p>
    </details>`;
}

function rowErrorKey(error) {
  return error === 'too_long' ? ERROR_KEYS.too_long : ERROR_KEYS.generic;
}

export function renderTranslateResult(outcome) {
  if (!outcome || outcome.ok !== true) {
    const key = ERROR_KEYS[outcome?.error] ?? ERROR_KEYS.generic;
    return `<p class="calc__error" ${liveRegionAttributes({
      label: t('a11y.error'),
      live: 'assertive',
    })}>${t(key)}</p>`;
  }

  const rows = outcome.rows
    .map((row) => {
      if (!row.ok) {
        return `<li><p class="calc__error" ${liveRegionAttributes({
          label: t('a11y.error'),
          live: 'assertive',
        })}>${t(rowErrorKey(row.error))}</p></li>`;
      }
      return `<li><p class="calc__text translated__text">${renderSegmentsHtml(row.segments)}</p></li>`;
    })
    .join('');

  // With no successful row there is nothing to recognise and nothing to copy; saying
  // "every term was recognised" over a list of errors would be false. A failed row was
  // not translated at all, so the claim is false for a mixed paste too; the failed row's
  // own error is the explanation, so no summary is printed then.
  const anyTranslated = outcome.rows.some((row) => row.ok);
  const allTranslated = anyTranslated && outcome.rows.every((row) => row.ok);
  const note = !anyTranslated
    ? t('tools.converter.result.none')
    : outcome.unknownCount > 0
      ? t('tools.converter.result.unknown', { count: outcome.unknownCount })
      : allTranslated
        ? t('tools.converter.result.allKnown')
        : null;
  const copy = anyTranslated
    ? `<button class="button button--secondary" type="button" data-action="copy">${t(
        'tools.converter.result.copy',
      )}</button>`
    : '';

  return `
    <ul class="calc__list translated__list">${rows}</ul>
    <p class="calc__hint"${note === null ? ' hidden' : ''}>${note ?? ''}</p>
    ${copy}`;
}

// Dictionaries never change while the page is open, so each file is fetched once.
const loaded = new Map();

async function loadDictionary(lang) {
  const path = TERM_PATHS[lang];
  if (!path) throw new Error(`Unknown dictionary language: ${String(lang)}`);
  if (loaded.has(path)) return loaded.get(path);
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Missing dictionary: ${path}`);
  const data = await response.json();
  loaded.set(path, data);
  return data;
}

async function loadTerms(from, to) {
  const langs = from === to ? [from] : [from, to];
  const dictionaries = {};
  for (const lang of langs) dictionaries[lang] = await loadDictionary(lang);
  return dictionaries;
}

export function bindTranslateScreen(root) {
  const form = root?.querySelector('[data-calc="translate"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  let busy = false;
  let last = null;
  // The exact text the last translation was made from. Swap may only reuse `last` while
  // the box still holds it; after a manual edit that translation is stale.
  let lastSource = '';
  // The pending return-to-idle timer. A second copy restarts the window, so the old timer
  // must be cancelled or its reminder would cut the fresh confirmation short.
  let restoreTimer = null;

  // One core decision writes and clears the busy flag on the announced result region.
  function setBusy(region, value) {
    const attribute = busyAttribute(value);
    if (attribute.value === null) region.removeAttribute(attribute.name);
    else region.setAttribute(attribute.name, attribute.value);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;

    const from = form.elements.namedItem('from')?.value;
    const to = form.elements.namedItem('to')?.value;
    const pattern = form.elements.namedItem('pattern')?.value ?? '';

    // Dictionaries are fetched on first use; say so instead of leaving the result empty.
    setBusy(result, true);
    result.innerHTML = `<p class="calc__hint">${t('a11y.loading')}</p>`;

    // Everything that writes the result happens while the region is still busy; the
    // finally block releases it last, so a screen reader waits for the whole answer
    // instead of announcing the loading line as the final content.
    try {
      let translated;
      try {
        const dictionaries = await loadTerms(from, to);
        translated = translateLines(pattern, { from, to, terms: dictionaries });
      } catch {
        translated = { ok: false, error: 'terms_missing', rows: [], text: '', unknownCount: 0 };
      }

      // The selects can move while the dictionaries load. A translation made for the pair
      // submitted then would read as if it belonged to the new selection, so it is dropped.
      if (
        form.elements.namedItem('from')?.value !== from ||
        form.elements.namedItem('to')?.value !== to
      ) {
        last = null;
        result.innerHTML = `<p class="calc__hint">${t('tools.converter.form.langChanged')}</p>`;
        return;
      }

      last = translated;
      lastSource = pattern;
      result.innerHTML = renderTranslateResult(last);
    } finally {
      setBusy(result, false);
      busy = false;
    }
  });

  // Swapping direction is a plain state change: the selects trade places and, when the
  // last row was translated successfully, that translation becomes the new source so a
  // second press translates back. The stale result is cleared and the live region says
  // what happened. planSwap owns the decision; this handler only writes it to the DOM.
  form.addEventListener('click', (event) => {
    const button = event.target?.closest?.('[data-action="swap"]');
    if (!button) return;

    const fromField = form.elements.namedItem('from');
    const toField = form.elements.namedItem('to');
    const patternField = form.elements.namedItem('pattern');
    // Reuse the last translation only while the box still holds the text it came from;
    // otherwise swap would overwrite the user's edit with an older translation.
    const unchanged = (patternField?.value ?? '') === lastSource;
    const plan = planSwap({
      from: fromField?.value,
      to: toField?.value,
      pattern: patternField?.value ?? '',
      output: last?.ok && unchanged ? last.text : '',
    });

    if (!plan.ok) {
      result.innerHTML = `<p class="calc__error" ${liveRegionAttributes({
        label: t('a11y.error'),
        live: 'assertive',
      })}>${t(ERROR_KEYS.bad_language)}</p>`;
      return;
    }

    if (fromField) fromField.value = plan.from;
    if (toField) toField.value = plan.to;
    if (patternField) patternField.value = plan.pattern;
    last = null;
    result.innerHTML = `<p class="calc__hint">${t(
      plan.moved ? 'tools.converter.form.swappedWithText' : 'tools.converter.form.swapped',
    )}</p>`;
  });

  // Filling the example replaces whatever is in the pattern box, so any result from the
  // old text would be stale: `last` is cleared and the live region says what happened.
  // Languages without a sample say so instead of quietly doing nothing.
  form.addEventListener('click', (event) => {
    const button = event.target?.closest?.('[data-action="example"]');
    if (!button) return;

    const fromField = form.elements.namedItem('from');
    const plan = fillExample(form, fromField?.value);

    if (plan === null) {
      result.innerHTML = `<p class="calc__hint">${t(
        'tools.converter.form.exampleMissing',
      )}</p>`;
      return;
    }

    last = null;
    result.innerHTML = `<p class="calc__hint">${t('tools.converter.form.exampleFilled')}</p>`;
  });

  // A different language pair makes the shown translation stale, so `last` is cleared and
  // the result (with its copy button) is replaced before anyone can copy the old text.
  form.addEventListener('change', (event) => {
    const name = event.target?.name;
    if (name !== 'from' && name !== 'to') return;
    if (!last) return;
    last = null;
    result.innerHTML = `<p class="calc__hint">${t('tools.converter.form.langChanged')}</p>`;
  });

  // The result is re-rendered after every submit, so the copy button is handled by
  // delegation instead of binding a fresh listener each time.
  result.addEventListener('click', async (event) => {
    const button = event.target?.closest?.('[data-action="copy"]');
    if (!button || !last?.ok || last.text === '') return;

    const restore = () => {
      button.textContent = t('tools.converter.result.copy');
    };

    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(last.text);
      button.textContent = t('tools.converter.result.copied');
    } catch {
      button.textContent = t('tools.converter.result.copyFailed');
    }
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(restore, 2500);
  });
}
