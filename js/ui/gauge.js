// Gauge screen. The DOM lives here; all arithmetic comes from js/core/gauge.js and
// every visible string from data/i18n.
import { planGauge } from '../core/gauge.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

// Example measurements for the "fill in an example measurement" button. These are
// measurements, not interface copy, so they stay here instead of data/i18n. They are a
// realistic swatch: 18 stitches and 20 rows per 10 cm, over a 20 × 30 cm piece, which
// works out to 36 stitches and 60 rows with no rounding — so the first "fill, then
// calculate" round shows a finished answer rather than a warning.
export const EXAMPLE_VALUES = Object.freeze({
  stitches: '18',
  rows: '20',
  width: '20',
  height: '30',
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
  gauge_stitches_invalid: 'tools.gauge.error.gaugeStitches',
  gauge_rows_invalid: 'tools.gauge.error.gaugeRows',
  width_invalid: 'tools.gauge.error.width',
  height_invalid: 'tools.gauge.error.height',
  too_small: 'tools.gauge.error.tooSmall',
  too_large: 'tools.gauge.error.tooLarge',
});

export function renderGaugeScreen() {
  return `
    <form class="calc" data-calc="gauge" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.gauge.form.stitches')}</span>
          <input class="field__input" name="stitches" type="number" inputmode="decimal"
                 aria-describedby="gauge-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.gauge.form.rows')}</span>
          <input class="field__input" name="rows" type="number" inputmode="decimal"
                 aria-describedby="gauge-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.gauge.form.width')}</span>
          <input class="field__input" name="width" type="number" inputmode="decimal"
                 aria-describedby="gauge-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.gauge.form.height')}</span>
          <input class="field__input" name="height" type="number" inputmode="decimal"
                 aria-describedby="gauge-result" min="0" step="any" required>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.gauge.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.gauge.form.submit')}</button>
      <div class="calc__result" id="gauge-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.gauge.how.title')}</summary>
      <p>${t('tools.gauge.how.body')}</p>
    </details>`;
}

function readNumber(input) {
  const raw = input?.value?.trim() ?? '';
  if (raw === '') return Number.NaN;
  return Number(raw);
}

function renderResult(plan) {
  return `
    <p class="calc__total">${t('tools.gauge.result.stitches', {
      count: plan.stitches,
      width: plan.widthCm,
    })}</p>
    <p class="calc__text">${t('tools.gauge.result.rows', {
      count: plan.rows,
      height: plan.heightCm,
    })}</p>
    <p class="calc__hint">${t('tools.gauge.result.hint')}</p>`;
}

function renderError(error) {
  const key = ERROR_KEYS[error] ?? 'tools.gauge.error.gaugeStitches';
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key)}</p>`;
}

export function bindGaugeScreen(root) {
  const form = root?.querySelector('[data-calc="gauge"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale answer on screen. The user still presses "Calculate" themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.gauge.form.exampleFilled')}</p>`;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const plan = planGauge(
      readNumber(form.elements.namedItem('stitches')),
      readNumber(form.elements.namedItem('rows')),
      readNumber(form.elements.namedItem('width')),
      readNumber(form.elements.namedItem('height')),
    );
    result.innerHTML = plan.ok ? renderResult(plan) : renderError(plan.error);
  });
}
