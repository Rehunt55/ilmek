// Even increase screen. The DOM lives here; all arithmetic comes from js/core/increase.js
// and every visible string from data/i18n.
import { planIncreases } from '../core/increase.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

// Example values for the "fill in an example" button. These are measurements, not
// interface copy, so they stay here instead of data/i18n. A realistic row: 48 stitches
// with 6 increases gives exactly 8 stitches between increases, so the split is even,
// nothing is rounded and the first "fill, then calculate" round shows a clean six-part
// instruction with no uneven-distribution hint.
export const EXAMPLE_VALUES = Object.freeze({
  stitches: '48',
  increases: '6',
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
  stitches_invalid: 'tools.increase.error.stitches',
  increases_invalid: 'tools.increase.error.increases',
  increases_too_many: 'tools.increase.error.tooMany',
  too_large: 'tools.increase.error.tooLarge',
});

export function renderIncreaseScreen() {
  return `
    <form class="calc" data-calc="increase" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.increase.form.stitches')}</span>
          <input class="field__input" name="stitches" type="number" inputmode="numeric"
                 aria-describedby="increase-result" min="1" max="1000000" step="1" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.increase.form.increases')}</span>
          <input class="field__input" name="increases" type="number" inputmode="numeric"
                 aria-describedby="increase-result" min="0" max="1000000" step="1" required>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.increase.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.increase.form.submit')}</button>
      <div class="calc__result" id="increase-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.increase.how.title')}</summary>
      <p>${t('tools.increase.how.body')}</p>
    </details>`;
}

function readCount(input) {
  const raw = input?.value?.trim() ?? '';
  if (raw === '') return Number.NaN;
  return Number(raw);
}

function partText(group) {
  if (group.increases === 0) {
    return t('tools.increase.plain', {
      stitches: group.stitches,
      stitch: t('tools.increase.stitch'),
    });
  }
  const part = t('tools.increase.part', {
    stitches: group.stitches,
    stitch: t('tools.increase.stitch'),
    increase: t('tools.increase.increase'),
  });
  return group.times > 1 ? t('tools.increase.repeat', { part, times: group.times }) : part;
}

function renderResult(plan) {
  if (plan.increases === 0) {
    return `<p class="calc__total">${t('tools.increase.result.none', { count: plan.total })}</p>`;
  }
  const instruction = plan.groups.map(partText).join(t('tools.increase.join'));
  const hint = plan.even
    ? 'tools.increase.result.even'
    : 'tools.increase.result.uneven';
  return `
    <p class="calc__total">${t('tools.increase.result.total', { count: plan.total })}</p>
    <p class="calc__text">${instruction}</p>
    <p class="calc__hint">${t(hint)}</p>`;
}

function renderError(error) {
  const key = ERROR_KEYS[error] ?? 'tools.increase.error.stitches';
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key)}</p>`;
}

export function bindIncreaseScreen(root) {
  const form = root.querySelector('[data-calc="increase"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale answer on screen. The user still presses "Calculate" themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.increase.form.exampleFilled')}</p>`;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const plan = planIncreases(
      readCount(form.elements.namedItem('stitches')),
      readCount(form.elements.namedItem('increases')),
    );
    result.innerHTML = plan.ok ? renderResult(plan) : renderError(plan.error);
  });
}
