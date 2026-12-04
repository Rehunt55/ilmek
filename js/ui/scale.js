// Pattern scaling screen. The DOM lives here; all arithmetic comes from js/core/scale.js
// and every visible string from data/i18n.
import { scaleCounts } from '../core/scale.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

// Example pattern counts and gauges for the "fill in an example" button. These are
// measurements, not interface copy, so they stay here instead of data/i18n. Scaling
// 96, 120 and 144 stitches from 18 to 22 stitches per 10 cm gives 117, 147 and 176;
// the last one is exact, so the first "fill, then calculate" round shows a finished
// answer without an error.
export const EXAMPLE_VALUES = Object.freeze({
  counts: '96, 120, 144',
  oldGauge: '18',
  newGauge: '22',
});

// The example as a fresh copy, so a caller cannot change the table.
export function exampleValues() {
  return { ...EXAMPLE_VALUES };
}

// Writes the example into whichever fields this form actually has. A field this screen
// does not show is skipped rather than created, and nothing throws.
export function fillExample(form) {
  if (typeof form?.elements?.namedItem !== 'function') return null;
  for (const [name, value] of Object.entries(EXAMPLE_VALUES)) {
    const input = form.elements.namedItem(name);
    if (input && 'value' in input) input.value = value;
  }
  return exampleValues();
}

const ERROR_KEYS = Object.freeze({
  counts_invalid: 'tools.scale.error.counts',
  count_invalid: 'tools.scale.error.counts',
  old_gauge_invalid: 'tools.scale.error.oldGauge',
  old_gauge_too_large: 'tools.scale.error.oldGauge',
  new_gauge_invalid: 'tools.scale.error.newGauge',
  new_gauge_too_large: 'tools.scale.error.newGauge',
  too_small: 'tools.scale.error.tooSmall',
  too_large: 'tools.scale.error.tooLarge',
});

export function renderScaleScreen() {
  return `
    <form class="calc" data-calc="scale" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.scale.form.counts')}</span>
          <input class="field__input" name="counts" type="text" inputmode="numeric"
                 aria-describedby="scale-result" autocomplete="off" required>
          <span class="field__hint">${t('tools.scale.form.countsHint')}</span>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.scale.form.oldGauge')}</span>
          <input class="field__input" name="oldGauge" type="number" inputmode="decimal"
                 aria-describedby="scale-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.scale.form.newGauge')}</span>
          <input class="field__input" name="newGauge" type="number" inputmode="decimal"
                 aria-describedby="scale-result" min="0" step="any" required>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.scale.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.scale.form.submit')}</button>
      <div class="calc__result" id="scale-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.scale.how.title')}</summary>
      <p>${t('tools.scale.how.body')}</p>
    </details>`;
}

function readNumber(input) {
  const raw = input?.value?.trim() ?? '';
  if (raw === '') return Number.NaN;
  return Number(raw);
}

// Accepts "96, 120 144" or newline-separated counts; anything that is not a number is
// passed through as NaN so the core refuses the whole list with a clear error.
function readCounts(input) {
  const raw = input?.value?.trim() ?? '';
  if (raw === '') return [];
  return raw
    .split(/[\s,;]+/)
    .filter((part) => part !== '')
    .map((part) => Number(part));
}

function signedDifference(difference) {
  if (difference > 0) return { sign: '+', difference };
  if (difference < 0) return { sign: '-', difference: Math.abs(difference) };
  return { sign: '±', difference: 0 };
}

function renderResult(plan) {
  const items = plan.results
    .map((item) => {
      const change = signedDifference(item.difference);
      return `<li>${t('tools.scale.result.item', {
        from: item.count,
        to: item.scaled,
        sign: change.sign,
        difference: change.difference,
      })}</li>`;
    })
    .join('');
  return `
    <p class="calc__hint">${t('tools.scale.result.header', {
      old: plan.oldGauge,
      new: plan.newGauge,
    })}</p>
    <ul class="calc__list">${items}</ul>
    <p class="calc__hint">${t('tools.scale.result.hint')}</p>`;
}

function renderError(error) {
  const key = ERROR_KEYS[error] ?? 'tools.scale.error.counts';
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key)}</p>`;
}

export function bindScaleScreen(root) {
  const form = root?.querySelector('[data-calc="scale"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale answer on screen. The user still presses "Calculate" themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.scale.form.exampleFilled')}</p>`;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const plan = scaleCounts(
      readCounts(form.elements.namedItem('counts')),
      readNumber(form.elements.namedItem('oldGauge')),
      readNumber(form.elements.namedItem('newGauge')),
    );
    result.innerHTML = plan.ok ? renderResult(plan) : renderError(plan.error);
  });
}
