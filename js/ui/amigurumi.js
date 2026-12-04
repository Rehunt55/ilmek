// Amigurumi shape screen. The DOM lives here; all arithmetic comes from
// js/core/sphere.js, js/core/ellipse.js and js/core/cylinder.js, and every visible
// string from data/i18n.
import { planSphere } from '../core/sphere.js';
import { planEllipse } from '../core/ellipse.js';
import { planCylinder } from '../core/cylinder.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

const ERROR_KEYS = Object.freeze({
  diameter_invalid: 'tools.amigurumi.error.diameter',
  width_invalid: 'tools.amigurumi.error.width',
  length_invalid: 'tools.amigurumi.error.length',
  stitches_invalid: 'tools.amigurumi.error.stitches',
  rows_invalid: 'tools.amigurumi.error.rows',
  too_large: 'tools.amigurumi.error.tooLarge',
});

// Which input belongs to which shape. A field is shown while its shape is chosen.
const FIELD_SHAPES = Object.freeze({
  diameter: 'sphere cylinder',
  width: 'ellipse',
  length: 'ellipse cylinder',
  closeEnd: 'cylinder',
});

// A small finished toy for the "fill in example values" button: an 8 cm wide piece at
// 18 stitches and 20 rounds per 10 cm. These are numbers, not interface copy, so they
// stay here instead of data/i18n. Each shape only carries the fields the screen shows.
export const EXAMPLE_VALUES = Object.freeze({
  sphere: Object.freeze({ diameter: 8, stitches: 18, rows: 20 }),
  ellipse: Object.freeze({ width: 8, length: 12, stitches: 18, rows: 20 }),
  cylinder: Object.freeze({ diameter: 8, length: 6, stitches: 18, rows: 20 }),
});

// The example for a shape, as a fresh copy so a caller cannot change the table.
export function exampleValues(shape) {
  if (typeof shape !== 'string') return null;
  const code = shape.trim();
  return Object.hasOwn(EXAMPLE_VALUES, code) ? { ...EXAMPLE_VALUES[code] } : null;
}

// Writes the example into whichever fields this form actually has. Missing inputs are
// skipped, the shape picker and the close-end checkbox are left alone, and nothing throws.
export function fillExample(form, shape) {
  const values = exampleValues(shape);
  if (values === null || typeof form?.elements?.namedItem !== 'function') return null;
  for (const [name, value] of Object.entries(values)) {
    const input = form.elements.namedItem(name);
    if (input && 'value' in input) input.value = String(value);
  }
  return values;
}

export function renderAmigurumiScreen() {
  return `
    <form class="calc" data-calc="amigurumi" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.amigurumi.form.shape')}</span>
          <select class="field__input" name="shape" aria-describedby="amigurumi-result">
            <option value="sphere">${t('tools.amigurumi.shape.sphere')}</option>
            <option value="ellipse">${t('tools.amigurumi.shape.ellipse')}</option>
            <option value="cylinder">${t('tools.amigurumi.shape.cylinder')}</option>
          </select>
        </label>
        <label class="field" data-shape="${FIELD_SHAPES.diameter}">
          <span class="field__label">${t('tools.amigurumi.form.diameter')}</span>
          <input class="field__input" name="diameter" type="number" inputmode="decimal"
                 aria-describedby="amigurumi-result" min="0" step="any" required>
        </label>
        <label class="field" data-shape="${FIELD_SHAPES.width}" hidden>
          <span class="field__label">${t('tools.amigurumi.form.width')}</span>
          <input class="field__input" name="width" type="number" inputmode="decimal"
                 aria-describedby="amigurumi-result" min="0" step="any">
        </label>
        <label class="field" data-shape="${FIELD_SHAPES.length}" hidden>
          <span class="field__label">${t('tools.amigurumi.form.length')}</span>
          <input class="field__input" name="length" type="number" inputmode="decimal"
                 aria-describedby="amigurumi-result" min="0" step="any">
        </label>
        <label class="field" data-shape="${FIELD_SHAPES.closeEnd}" hidden>
          <span class="field__label">${t('tools.amigurumi.form.closeEnd')}</span>
          <input class="field__input" name="closeEnd" type="checkbox"
                 aria-describedby="amigurumi-result">
        </label>
        <label class="field">
          <span class="field__label">${t('tools.amigurumi.form.stitches')}</span>
          <input class="field__input" name="stitches" type="number" inputmode="decimal"
                 aria-describedby="amigurumi-result" min="0" step="any" required>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.amigurumi.form.rows')}</span>
          <input class="field__input" name="rows" type="number" inputmode="decimal"
                 aria-describedby="amigurumi-result" min="0" step="any" required>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.amigurumi.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.amigurumi.form.submit')}</button>
      <div class="calc__result" id="amigurumi-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.amigurumi.how.title')}</summary>
      <p>${t('tools.amigurumi.how.body')}</p>
    </details>`;
}

function readNumber(input) {
  const raw = input?.value?.trim() ?? '';
  if (raw === '') return Number.NaN;
  return Number(raw);
}

function readShape(form) {
  const value = form.elements.namedItem('shape')?.value;
  return value === 'ellipse' || value === 'cylinder' ? value : 'sphere';
}

// Shows only the inputs of the chosen shape.
export function syncShapeFields(form) {
  if (!form) return;
  const shape = readShape(form);
  for (const label of form.querySelectorAll('[data-shape]')) {
    label.hidden = !label.dataset.shape.split(' ').includes(shape);
  }
}

// One round as a short instruction in the current language.
export function roundText(round) {
  const stitch = t('tools.amigurumi.stitch');
  if (round.kind === 'ring') {
    return t('tools.amigurumi.round.ring', { count: round.stitches, stitch });
  }
  if (round.kind === 'plain') {
    return t('tools.amigurumi.round.plain', { stitches: round.stitches, stitch });
  }

  const shaping = round.kind === 'increase'
    ? t('tools.amigurumi.increase')
    : t('tools.amigurumi.decrease');
  const base = round.kind === 'increase'
    ? 'tools.amigurumi.round.increase'
    : 'tools.amigurumi.round.decrease';
  const withPlain = round.kind === 'increase'
    ? 'tools.amigurumi.round.increaseWithPlain'
    : 'tools.amigurumi.round.decreaseWithPlain';

  if (round.plain === 0) {
    return t(base, { repeats: round.repeats, [round.kind]: shaping });
  }
  return t(withPlain, {
    repeats: round.repeats,
    stitches: round.plain,
    stitch,
    [round.kind]: shaping,
  });
}

const PRINT_SIZE_KEYS = Object.freeze({
  sphere: 'tools.amigurumi.result.printSphere',
  ellipse: 'tools.amigurumi.result.printEllipse',
  cylinder: 'tools.amigurumi.result.printCylinder',
});

const SHAPE_LABEL_KEYS = Object.freeze({
  sphere: 'tools.amigurumi.shape.sphere',
  ellipse: 'tools.amigurumi.shape.ellipse',
  cylinder: 'tools.amigurumi.shape.cylinder',
});

// Gauges are entered per 10 cm and divided by ten for the core; multiplying back can
// leave float dust (3.1 × 10 = 31.000000000000004), so the header rounds it away.
const tidy = (value) => Math.round((value + Number.EPSILON) * 1000) / 1000;

// The line under the printable title: which measurements and gauge belong to this shape.
export function printMeta(plan, shape = 'sphere') {
  const key = PRINT_SIZE_KEYS[shape] ?? PRINT_SIZE_KEYS.sphere;
  const gauge = {
    stitches: tidy(plan.stitchesPerCm * 10),
    rows: tidy(plan.rowsPerCm * 10),
  };
  if (shape === 'ellipse') {
    return { key, vars: { width: plan.widthCm, length: plan.lengthCm, ...gauge } };
  }
  if (shape === 'cylinder') {
    return { key, vars: { diameter: plan.diameterCm, length: plan.lengthCm, ...gauge } };
  }
  return { key, vars: { diameter: plan.diameterCm, ...gauge } };
}

// The closing instruction depends on the shape and, for a cylinder, on its end.
function closingNote(plan, shape) {
  if (shape === 'ellipse') return t('tools.amigurumi.result.closeEllipse');
  if (shape === 'cylinder') {
    return plan.closeEnd
      ? t('tools.amigurumi.result.closeCylinder')
      : t('tools.amigurumi.result.openEnd');
  }
  return t('tools.amigurumi.result.close');
}

export function renderResult(plan, shape = 'sphere') {
  const rounds = plan.rounds
    .map(
      (round) => `<li>${t('tools.amigurumi.result.round', {
        number: round.number,
        instruction: roundText(round),
        count: round.stitches,
      })}</li>`,
    )
    .join('');

  const taller = plan.totalRounds > plan.targetRounds
    ? `<p class="calc__hint">${t('tools.amigurumi.result.taller', {
        rounds: plan.minimumRounds,
      })}</p>`
    : '';
  const squashed = plan.squashed
    ? `<p class="calc__hint">${t('tools.amigurumi.result.squashed')}</p>`
    : '';
  const meta = printMeta(plan, shape);
  const shapeLabel = SHAPE_LABEL_KEYS[shape] ?? SHAPE_LABEL_KEYS.sphere;

  return `
    <div class="printable" data-print>
      <header class="printable__head" data-print-shape="${shape}">
        <h2 class="printable__title">${t('tools.amigurumi.result.printTitle')} — ${t(shapeLabel)}</h2>
        <p class="printable__meta">${t(meta.key, meta.vars)}</p>
      </header>
      <p class="calc__total">${t('tools.amigurumi.result.widest', {
        count: plan.widestStitches,
      })}</p>
      <p class="calc__total">${t('tools.amigurumi.result.total', { count: plan.totalRounds })}</p>
      <p class="calc__hint">${t('tools.amigurumi.result.size', {
        circumference: plan.circumferenceCm,
        height: plan.heightCm,
      })}</p>
      <ul class="calc__list">${rounds}</ul>
      ${squashed}
      <p class="calc__hint">${closingNote(plan, shape)}</p>
      ${taller}
      <p class="calc__hint">${t('tools.amigurumi.result.hint')}</p>
    </div>
    <button class="button button--secondary" type="button" data-action="print">${t('tools.amigurumi.result.print')}</button>`;
}

function renderError(error) {
  const key = ERROR_KEYS[error] ?? 'tools.amigurumi.error.diameter';
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key)}</p>`;
}

// The fields ask for a 10 cm gauge; the planners work per centimetre.
export function planForForm(form) {
  const shape = readShape(form);
  const field = (name) => readNumber(form.elements.namedItem(name));
  const stitchesPerCm = field('stitches') / 10;
  const rowsPerCm = field('rows') / 10;

  if (shape === 'ellipse') {
    return {
      shape,
      plan: planEllipse(field('width'), field('length'), stitchesPerCm, rowsPerCm),
    };
  }
  if (shape === 'cylinder') {
    return {
      shape,
      plan: planCylinder(field('diameter'), field('length'), stitchesPerCm, rowsPerCm, {
        closeEnd: form.elements.namedItem('closeEnd')?.checked === true,
      }),
    };
  }
  return { shape, plan: planSphere(field('diameter'), stitchesPerCm, rowsPerCm) };
}

export function bindAmigurumiScreen(root) {
  const form = root?.querySelector('[data-calc="amigurumi"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  form.elements.namedItem('shape')?.addEventListener('change', () => syncShapeFields(form));
  syncShapeFields(form);

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale pattern on screen.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form, readShape(form)) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.amigurumi.form.exampleFilled')}</p>`;
  });

  // The result is re-rendered after every submit, so the print button is handled by
  // delegation instead of binding a fresh listener each time.
  result.addEventListener('click', (event) => {
    const button = event.target?.closest?.('[data-action="print"]');
    if (!button) return;
    if (typeof window !== 'undefined' && typeof window.print === 'function') window.print();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const { shape, plan } = planForForm(form);
    result.innerHTML = plan.ok ? renderResult(plan, shape) : renderError(plan.error);
  });
}
