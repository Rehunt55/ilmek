// Blanket motif count screen. The DOM lives here; all arithmetic comes from
// js/core/motifs.js and every visible string from data/i18n.
import { planMotifs } from '../core/motifs.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

// Example layout for the "fill in an example" button. These are measurements, not
// interface copy, so they stay here instead of data/i18n. A realistic blanket:
// 120 × 150 cm, 10 × 10 cm motifs and a 1 cm gap give 11 × 14 = 154 motifs and a
// finished size of 120 × 153 cm, so the first "fill, then calculate" round shows a
// finished answer. The gap is part of the same measurement set as the sizes and is
// filled too; it is not an alternative like the optional second yarn.
export const EXAMPLE_VALUES = Object.freeze({
  width: '120',
  height: '150',
  motifWidth: '10',
  motifHeight: '10',
  gap: '1',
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
  width_invalid: 'tools.motifs.error.width',
  height_invalid: 'tools.motifs.error.height',
  motif_width_invalid: 'tools.motifs.error.motifWidth',
  motif_height_invalid: 'tools.motifs.error.motifHeight',
  gap_invalid: 'tools.motifs.error.gap',
  // A gap past its ceiling already obeys "zero or more"; the user needs the limit, not that.
  gap_too_large: 'tools.motifs.error.tooLarge',
  too_large: 'tools.motifs.error.tooLarge',
});

export function renderMotifsScreen() {
  return `
    <form class="calc" data-calc="motifs" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.motifs.form.width')}</span>
          <input class="field__input" name="width" type="number" inputmode="decimal"
                 aria-describedby="motifs-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.motifs.form.height')}</span>
          <input class="field__input" name="height" type="number" inputmode="decimal"
                 aria-describedby="motifs-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.motifs.form.motifWidth')}</span>
          <input class="field__input" name="motifWidth" type="number" inputmode="decimal"
                 aria-describedby="motifs-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.motifs.form.motifHeight')}</span>
          <input class="field__input" name="motifHeight" type="number" inputmode="decimal"
                 aria-describedby="motifs-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.motifs.form.gap')}</span>
          <input class="field__input" name="gap" type="number" inputmode="decimal"
                 aria-describedby="motifs-result" min="0" step="any">
          <span class="field__hint">${t('tools.motifs.form.gapHint')}</span>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.motifs.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.motifs.form.submit')}</button>
      <div class="calc__result" id="motifs-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.motifs.how.title')}</summary>
      <p>${t('tools.motifs.how.body')}</p>
    </details>`;
}

function readRaw(input) {
  return input?.value?.trim() ?? '';
}

// An empty gap field is the normal case and means "no gap".
function readNumber(input, fallback) {
  const raw = readRaw(input);
  if (raw === '') return fallback;
  return Number(raw);
}

function renderResult(plan) {
  return `
    <p class="calc__total">${t('tools.motifs.result.layout', {
      columns: plan.columns,
      rows: plan.rows,
    })}</p>
    <p class="calc__total">${t('tools.motifs.result.count', { count: plan.count })}</p>
    <ul class="calc__list">
      <li>${t('tools.motifs.result.actualSize', {
        width: plan.actualWidth,
        height: plan.actualHeight,
      })}</li>
      <li>${t('tools.motifs.result.excess', {
        width: plan.excessWidth,
        height: plan.excessHeight,
      })}</li>
    </ul>
    <p class="calc__hint">${t('tools.motifs.result.hint')}</p>`;
}

function renderError(error) {
  const key = ERROR_KEYS[error] ?? 'tools.motifs.error.width';
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key)}</p>`;
}

export function bindMotifsScreen(root) {
  const form = root?.querySelector('[data-calc="motifs"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale answer on screen. The user still presses "Calculate" themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.motifs.form.exampleFilled')}</p>`;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const plan = planMotifs(
      readNumber(form.elements.namedItem('width')),
      readNumber(form.elements.namedItem('height')),
      readNumber(form.elements.namedItem('motifWidth')),
      readNumber(form.elements.namedItem('motifHeight')),
      readNumber(form.elements.namedItem('gap'), 0),
    );
    result.innerHTML = plan.ok ? renderResult(plan) : renderError(plan.error);
  });
}
