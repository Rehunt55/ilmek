// Needle and hook size screen. The DOM lives here; conversion comes from
// js/core/needles.js, the size charts from data/tablolar and every visible string from
// data/i18n.
import { convertSize } from '../core/needles.js';
import { busyAttribute, liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

const TABLES = Object.freeze({
  knitting: 'data/tablolar/sisler.json',
  crochet: 'data/tablolar/tiglar.json',
});

// Example sizes for the "fill in an example size" button: the two anchors trusted in
// GOREV.md section 5, knitting US 6 and crochet US G-6. Both are 4.0 mm and have an old UK
// label too. These are sizes, not interface copy, so they stay here instead of data/i18n.
export const EXAMPLE_SIZES = Object.freeze({
  knitting: Object.freeze({ system: 'us', value: '6' }),
  crochet: Object.freeze({ system: 'us', value: 'G-6' }),
});

// The example for a tool kind, as a fresh copy so a caller cannot change the table.
export function exampleSize(kind) {
  if (typeof kind !== 'string') return null;
  const code = kind.trim();
  return Object.hasOwn(EXAMPLE_SIZES, code) ? { ...EXAMPLE_SIZES[code] } : null;
}

// Writes the example into whichever fields this form actually has. The tool picker is left
// alone: it is the user's choice, not part of the example. Nothing throws.
export function fillExample(form, kind) {
  const example = exampleSize(kind);
  if (example === null || typeof form?.elements?.namedItem !== 'function') return null;
  for (const [name, value] of Object.entries(example)) {
    const input = form.elements.namedItem(name);
    if (input && 'value' in input) input.value = value;
  }
  return example;
}

function readKind(form) {
  const value = form?.elements?.namedItem('kind')?.value;
  return value === 'crochet' ? 'crochet' : 'knitting';
}

const ERROR_KEYS = Object.freeze({
  system_invalid: 'tools.needles.error.system',
  size_invalid: 'tools.needles.error.size',
  size_too_large: 'tools.needles.error.tooLarge',
  unknown_size: 'tools.needles.error.unknown',
  records_invalid: 'tools.needles.error.table',
});

// Charts never change while the page is open, so each file is fetched once.
const loaded = new Map();

async function loadTable(kind) {
  if (loaded.has(kind)) return loaded.get(kind);
  const path = TABLES[kind];
  if (!path) throw new Error(`Unknown table: ${String(kind)}`);
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Missing table: ${path}`);
  const data = await response.json();
  loaded.set(kind, data);
  return data;
}

function systemOptions(selected) {
  return ['mm', 'us', 'uk', 'jp']
    .map(
      (system) =>
        `<option value="${system}"${system === selected ? ' selected' : ''}>${t(
          `tools.needles.system.${system}`,
        )}</option>`,
    )
    .join('');
}

export function renderNeedlesScreen() {
  return `
    <p class="note">${t('common.unverifiedData')}</p>
    <form class="calc" data-calc="needles" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.needles.form.type')}</span>
          <select class="field__input" name="kind" aria-describedby="needles-result">
            <option value="knitting">${t('tools.needles.form.knitting')}</option>
            <option value="crochet">${t('tools.needles.form.crochet')}</option>
          </select>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.needles.form.system')}</span>
          <select class="field__input" name="system"
                  aria-describedby="needles-result">${systemOptions('mm')}</select>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.needles.form.value')}</span>
          <input class="field__input" name="value" type="text" inputmode="decimal"
                 aria-describedby="needles-result" autocomplete="off" spellcheck="false" required>
          <span class="field__hint">${t('tools.needles.form.valueHint')}</span>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.needles.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.needles.form.submit')}</button>
      <div class="calc__result" id="needles-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <details class="how">
      <summary>${t('tools.needles.how.title')}</summary>
      <p>${t('tools.needles.how.body')}</p>
    </details>`;
}

function labeled(system, value) {
  return t('tools.needles.result.line', {
    system: t(`tools.needles.system.${system}`),
    value,
  });
}

function renderResult(size) {
  const lines = [];
  for (const system of ['us', 'uk', 'jp']) {
    if (size[system] != null && size[system] !== '') {
      lines.push(`<li>${labeled(system, size[system])}</li>`);
    }
  }

  const missingJp =
    size.jp == null ? `<p class="calc__hint">${t('tools.needles.result.noJp')}</p>` : '';

  return `
    <p class="calc__total">${t('tools.needles.result.total', { value: size.mm })}</p>
    <ul class="calc__list">${lines.join('')}</ul>
    ${missingJp}
    <p class="calc__hint">${t('tools.needles.result.hint')}</p>`;
}

function nearestLabel(nearest) {
  const parts = [t('tools.needles.result.total', { value: nearest.mm })];
  for (const system of ['us', 'uk', 'jp']) {
    if (nearest[system] != null && nearest[system] !== '') {
      parts.push(`${t(`tools.needles.system.${system}`)} ${nearest[system]}`);
    }
  }
  return parts.join(' · ');
}

function renderError(outcome) {
  const key = ERROR_KEYS[outcome.error] ?? 'tools.needles.error.size';
  const nearest =
    outcome.nearest == null
      ? ''
      : `<p class="calc__hint">${t('tools.needles.error.nearest', {
          label: nearestLabel(outcome.nearest),
        })}</p>`;
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key)}</p>${nearest}`;
}

export function bindNeedlesScreen(root) {
  const form = root?.querySelector('[data-calc="needles"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  if (!result) return;

  let busy = false;

  // One core decision writes and clears the busy flag on the announced result region.
  function setBusy(region, value) {
    const attribute = busyAttribute(value);
    if (attribute.value === null) region.removeAttribute(attribute.name);
    else region.setAttribute(attribute.name, attribute.value);
  }

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale table row on screen. The user still presses Convert themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form, readKind(form)) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.needles.form.exampleFilled')}</p>`;
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;

    const kind = form.elements.namedItem('kind')?.value;
    const system = form.elements.namedItem('system')?.value;
    const value = form.elements.namedItem('value')?.value ?? '';

    // The table is fetched on first use. Screen readers hear why the result is still
    // empty instead of silence, and the busy flag says the region is still filling in.
    setBusy(result, true);
    result.innerHTML = `<p class="calc__hint">${t('a11y.loading')}</p>`;

    try {
      const table = await loadTable(kind);
      const outcome = convertSize(table.kayitlar, system, value);
      result.innerHTML = outcome.ok ? renderResult(outcome) : renderError(outcome);
    } catch {
      result.innerHTML = renderError({ error: 'records_invalid' });
    } finally {
      setBusy(result, false);
      busy = false;
    }
  });
}
