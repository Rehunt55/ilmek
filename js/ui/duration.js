// Time estimate screen. The DOM lives here; all arithmetic comes from js/core/duration.js
// and every visible string from data/i18n.
import { planDuration } from '../core/duration.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

// Example values for the "fill in an example" button. These are measurements, not
// interface copy, so they stay here instead of data/i18n. A realistic piece: 60 stitches
// per row over 80 rows at 30 stitches a minute is 4800 stitches and exactly 160 minutes,
// and a 40 minute sitting splits that into four equal sittings — so the first
// "fill, then calculate" round shows a finished answer with no rounding. The sitting
// length belongs to the same measurement set and is filled too; it is not an alternative
// like the optional second yarn on the yarn screen.
export const EXAMPLE_VALUES = Object.freeze({
  stitches: '60',
  rows: '80',
  pace: '30',
  session: '40',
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
  stitches_invalid: 'tools.duration.error.stitches',
  rows_invalid: 'tools.duration.error.rows',
  pace_invalid: 'tools.duration.error.pace',
  session_invalid: 'tools.duration.error.session',
  too_large: 'tools.duration.error.tooLarge',
});

export function renderDurationScreen() {
  return `
    <form class="calc" data-calc="duration" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.duration.form.stitches')}</span>
          <input class="field__input" name="stitches" type="number" inputmode="numeric"
                 aria-describedby="duration-result" min="1" step="1" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.duration.form.rows')}</span>
          <input class="field__input" name="rows" type="number" inputmode="numeric"
                 aria-describedby="duration-result" min="1" step="1" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.duration.form.pace')}</span>
          <input class="field__input" name="pace" type="number" inputmode="decimal"
                 aria-describedby="duration-result" min="0" step="any" required>
          <span class="field__hint">${t('tools.duration.form.paceHint')}</span>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.duration.form.session')}</span>
          <input class="field__input" name="session" type="number" inputmode="numeric"
                 aria-describedby="duration-result" min="1" max="1440" step="any">
          <span class="field__hint">${t('tools.duration.form.sessionHint')}</span>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.duration.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.duration.form.submit')}</button>
      <div class="calc__result" id="duration-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.duration.how.title')}</summary>
      <p>${t('tools.duration.how.body')}</p>
    </details>`;
}

function readNumber(input) {
  const raw = input?.value?.trim() ?? '';
  if (raw === '') return Number.NaN;
  return Number(raw);
}

// An empty session field means "just the total"; the core treats null that way.
function readOptionalNumber(input) {
  const raw = input?.value?.trim() ?? '';
  if (raw === '') return null;
  return Number(raw);
}

function formatDuration(plan) {
  return plan.hours > 0
    ? t('tools.duration.result.durationHours', { hours: plan.hours, minutes: plan.minutes })
    : t('tools.duration.result.durationMinutes', { minutes: plan.minutes });
}

function renderResult(plan) {
  // Without a sitting length there is nothing to split, so promising "one sitting"
  // would be untrue for a long piece; show the session lines only when one was asked for.
  let sessions = '';
  if (plan.plannedSessions) {
    sessions =
      plan.sessions > 1
        ? `<p class="calc__text">${t('tools.duration.result.sessions', {
            count: plan.sessions,
          })}</p>
           <p class="calc__text">${t('tools.duration.result.lastSession', {
             minutes: plan.lastSessionMinutes,
           })}</p>`
        : `<p class="calc__text">${t('tools.duration.result.oneSession')}</p>`;
  }

  return `
    <p class="calc__total">${formatDuration(plan)}</p>
    <p class="calc__text">${t('tools.duration.result.totalStitches', {
      count: plan.totalStitches,
    })}</p>
    ${sessions}
    <p class="calc__hint">${t('tools.duration.result.hint')}</p>`;
}

function renderError(error) {
  const key = ERROR_KEYS[error] ?? 'tools.duration.error.stitches';
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key)}</p>`;
}

export function bindDurationScreen(root) {
  const form = root?.querySelector('[data-calc="duration"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale answer on screen. The user still presses "Calculate" themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.duration.form.exampleFilled')}</p>`;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const plan = planDuration(
      readNumber(form.elements.namedItem('stitches')),
      readNumber(form.elements.namedItem('rows')),
      readNumber(form.elements.namedItem('pace')),
      readOptionalNumber(form.elements.namedItem('session')),
    );
    result.innerHTML = plan.ok ? renderResult(plan) : renderError(plan.error);
  });
}
