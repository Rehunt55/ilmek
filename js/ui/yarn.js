// Yarn amount screen. The DOM lives here; all arithmetic comes from js/core/yarn.js and
// every visible string from data/i18n.
import { compareYarns, planYarn } from '../core/yarn.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

// Example values for the "fill in an example" button. These are measurements, not
// interface copy, so they stay here instead of data/i18n. A realistic purchase: 600
// metres needed and a ball of 100 metres / 50 grams is exactly six balls, with nothing
// left over and nothing to round — so the first "fill, then calculate" round shows a
// finished answer. The optional second yarn is an alternative option, not part of this
// measurement set, so it is not filled; that is the same rule as the tool-kind choice
// on the needle screen.
export const EXAMPLE_VALUES = Object.freeze({
  metres: '600',
  ballMetres: '100',
  ballGrams: '50',
});

// The example as a fresh copy, so a caller cannot change the table.
export function exampleValues() {
  return { ...EXAMPLE_VALUES };
}

// Writes the example into whichever fields this form actually has. A field this screen
// does not show is skipped rather than created, and nothing throws. The second yarn's
// fields (altMetres/altGrams) are deliberately not in the table, so they keep whatever
// the user typed.
export function fillExample(form) {
  if (typeof form?.elements?.namedItem !== 'function') return null;
  for (const [name, value] of Object.entries(EXAMPLE_VALUES)) {
    const input = form.elements.namedItem(name);
    if (input && 'value' in input) input.value = value;
  }
  return exampleValues();
}

const ERROR_KEYS = Object.freeze({
  metres_invalid: 'tools.yarn.error.metres',
  ball_metres_invalid: 'tools.yarn.error.ballMetres',
  ball_metres_too_large: 'tools.yarn.error.ballMetres',
  ball_grams_invalid: 'tools.yarn.error.ballGrams',
  ball_grams_too_large: 'tools.yarn.error.ballGrams',
  yarns_invalid: 'tools.yarn.error.altPair',
  too_large: 'tools.yarn.error.tooLarge',
});

export function renderYarnScreen() {
  return `
    <form class="calc" data-calc="yarn" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.yarn.form.metres')}</span>
          <input class="field__input" name="metres" type="number" inputmode="decimal"
                 aria-describedby="yarn-result" min="0" step="any" required>
          <span class="field__hint">${t('tools.yarn.form.metresHint')}</span>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.yarn.form.ballMetres')}</span>
          <input class="field__input" name="ballMetres" type="number" inputmode="decimal"
                 aria-describedby="yarn-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.yarn.form.ballGrams')}</span>
          <input class="field__input" name="ballGrams" type="number" inputmode="decimal"
                 aria-describedby="yarn-result" min="0" step="any" required>
        </label>
      </div>
      <p class="calc__total">${t('tools.yarn.form.altTitle')}</p>
      <p class="calc__hint">${t('tools.yarn.form.altHint')}</p>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.yarn.form.ballMetres')}</span>
          <input class="field__input" name="altMetres" type="number" inputmode="decimal"
                 aria-describedby="yarn-result" min="0" step="any">
        </label>
        <label class="field">
          <span class="field__label">${t('tools.yarn.form.ballGrams')}</span>
          <input class="field__input" name="altGrams" type="number" inputmode="decimal"
                 aria-describedby="yarn-result" min="0" step="any">
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.yarn.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.yarn.form.submit')}</button>
      <div class="calc__result" id="yarn-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.yarn.how.title')}</summary>
      <p>${t('tools.yarn.how.body')}</p>
    </details>`;
}

function readRaw(input) {
  return input?.value?.trim() ?? '';
}

function readNumber(input) {
  const raw = readRaw(input);
  if (raw === '') return Number.NaN;
  return Number(raw);
}

function renderPlan(plan, labelKey) {
  return `
    <p class="calc__hint">${t(labelKey)}</p>
    <p class="calc__total">${t('tools.yarn.result.balls', { count: plan.balls })}</p>
    <ul class="calc__list">
      <li>${t('tools.yarn.result.boughtMetres', { metres: plan.boughtMetres })}</li>
      <li>${t('tools.yarn.result.boughtGrams', { grams: plan.boughtGrams })}</li>
      <li>${t('tools.yarn.result.leftover', { metres: plan.leftoverMetres })}</li>
    </ul>`;
}

function renderResult(plan) {
  const blocks = plan.results
    ? plan.results.map((item, index) =>
        renderPlan(item, index === 0 ? 'tools.yarn.result.optionA' : 'tools.yarn.result.optionB'),
      )
    : [renderPlan(plan, 'tools.yarn.result.optionA')];
  return `${blocks.join('')}<p class="calc__hint">${t('tools.yarn.result.hint')}</p>`;
}

function renderError(error, index) {
  const key = ERROR_KEYS[error] ?? 'tools.yarn.error.metres';
  const prefix =
    index === undefined
      ? ''
      : `${t(index === 0 ? 'tools.yarn.result.optionA' : 'tools.yarn.result.optionB')}: `;
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${prefix}${t(key)}</p>`;
}

export function bindYarnScreen(root) {
  const form = root?.querySelector('[data-calc="yarn"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale answer on screen. The user still presses "Calculate" themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.yarn.form.exampleFilled')}</p>`;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const required = readNumber(form.elements.namedItem('metres'));
    const yarnMetres = readNumber(form.elements.namedItem('ballMetres'));
    const yarnGrams = readNumber(form.elements.namedItem('ballGrams'));

    const altMetresRaw = readRaw(form.elements.namedItem('altMetres'));
    const altGramsRaw = readRaw(form.elements.namedItem('altGrams'));
    const wantsAlt = altMetresRaw !== '' || altGramsRaw !== '';

    if (wantsAlt && (altMetresRaw === '' || altGramsRaw === '')) {
      result.innerHTML = renderError('yarns_invalid');
      return;
    }

    if (!wantsAlt) {
      const plan = planYarn(required, yarnMetres, yarnGrams);
      result.innerHTML = plan.ok ? renderResult(plan) : renderError(plan.error);
      return;
    }

    const plan = compareYarns(required, [
      { ballMetres: yarnMetres, ballGrams: yarnGrams },
      {
        ballMetres: readNumber(form.elements.namedItem('altMetres')),
        ballGrams: readNumber(form.elements.namedItem('altGrams')),
      },
    ]);
    result.innerHTML = plan.ok ? renderResult(plan) : renderError(plan.error, plan.index);
  });
}
