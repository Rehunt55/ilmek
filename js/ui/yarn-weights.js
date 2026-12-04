// Yarn weight screen. The DOM lives here; range lookups come from js/core/yarn-weights.js,
// the class table from data/tablolar and every visible string from data/i18n.
import { categoriesForNeedle, usableCategories } from '../core/yarn-weights.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

const TABLE_PATH = 'data/tablolar/ip_kalinliklari.json';

// Example sizes for the "fill in an example size" button. They are millimetres, not
// interface copy, so they stay here instead of data/i18n. Each one is chosen so the
// shipped table matches exactly one class: 5 mm knitting is "medium" and 4 mm crochet is
// "fine". The boundary values (4.5 or 5.5 mm) are avoided on purpose, because the table
// overlaps there and a first example should not show two answers at once.
export const EXAMPLE_VALUES = Object.freeze({
  knitting: Object.freeze({ mm: '5' }),
  crochet: Object.freeze({ mm: '4' }),
});

// The example for a tool kind, as a fresh copy so a caller cannot change the table.
export function exampleValues(kind) {
  if (typeof kind !== 'string') return null;
  const code = kind.trim();
  return Object.hasOwn(EXAMPLE_VALUES, code) ? { ...EXAMPLE_VALUES[code] } : null;
}

// Writes the example into whichever fields this form actually has. The needle/hook picker
// is left alone: it is the user's choice, not part of the example. Nothing throws.
export function fillExample(form, kind) {
  const example = exampleValues(kind);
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
  size_invalid: 'tools.yarn-weights.error.size',
  size_too_large: 'tools.yarn-weights.error.tooLarge',
  kind_invalid: 'tools.yarn-weights.error.kind',
  records_invalid: 'tools.yarn-weights.error.table',
  unknown_size: 'tools.yarn-weights.result.none',
});

// The chart never changes while the page is open, so the file is fetched once.
let tablePromise = null;

function loadTable() {
  if (!tablePromise) {
    tablePromise = fetch(TABLE_PATH, { cache: 'no-cache' })
      .then((response) => {
        if (!response.ok) throw new Error(`Missing table: ${TABLE_PATH}`);
        return response.json();
      })
      .catch((error) => {
        tablePromise = null;
        throw error;
      });
  }
  return tablePromise;
}

function kindOptions(selected) {
  return ['knitting', 'crochet']
    .map(
      (kind) =>
        `<option value="${kind}"${kind === selected ? ' selected' : ''}>${t(
          `tools.yarn-weights.form.${kind}`,
        )}</option>`,
    )
    .join('');
}

export function renderYarnWeightsScreen() {
  return `
    <p class="note">${t('common.unverifiedData')}</p>
    <form class="calc" data-calc="yarn-weights" novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.yarn-weights.form.kind')}</span>
          <select class="field__input" name="kind"
                  aria-describedby="yarn-weights-result">${kindOptions('knitting')}</select>
        </label>
        <label class="field">
          <span class="field__label">${t('tools.yarn-weights.form.mm')}</span>
          <input class="field__input" name="mm" type="text" inputmode="decimal"
                 aria-describedby="yarn-weights-result" autocomplete="off" spellcheck="false">
          <span class="field__hint">${t('tools.yarn-weights.form.mmHint')}</span>
        </label>
      </div>
      <button class="button button--secondary" type="button" data-action="example">${t(
        'tools.yarn-weights.form.example',
      )}</button>
      <button class="button" type="submit">${t('tools.yarn-weights.form.submit')}</button>
      <div class="calc__result" id="yarn-weights-result" data-result ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <p class="scroll-hint" id="yarn-weights-scroll-hint">${t('common.scrollHint')}</p>
    <section class="table-block" data-table aria-describedby="yarn-weights-scroll-hint"
             ${liveRegionAttributes({
               label: t('a11y.result'),
             })}></section>
    <details class="how">
      <summary>${t('tools.yarn-weights.how.title')}</summary>
      <p>${t('tools.yarn-weights.how.body')}</p>
    </details>`;
}

function rangeText(range) {
  if (range.max === null) return t('tools.yarn-weights.range.open', { min: range.min });
  return t('tools.yarn-weights.range.between', { min: range.min, max: range.max });
}

function categoryName(category) {
  return t(`tools.yarn-weights.category.${category}`);
}

function categoryLabel(record) {
  return `${record.category} · ${categoryName(record.category)}`;
}

function renderTable(records, kind, highlighted = new Set()) {
  const rows = usableCategories(records);
  if (rows.length === 0) {
    return `<p class="calc__error" ${liveRegionAttributes({
      label: t('a11y.error'),
      live: 'assertive',
    })}>${t('tools.yarn-weights.table.empty')}</p>`;
  }

  const body = rows
    .map((row) => {
      const match = highlighted.has(row.id) ? ' class="is-match"' : '';
      return `
        <tr${match}>
          <td><span class="size-table__num">${row.category}</span>${categoryName(row.category)}</td>
          <td>${rangeText(row[kind])}</td>
        </tr>`;
    })
    .join('');

  return `
    <table class="size-table">
      <thead>
        <tr>
          <th scope="col">${t('tools.yarn-weights.table.weight')}</th>
          <th scope="col">${t('tools.yarn-weights.table.range')}</th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
    </table>`;
}

function renderMatches(outcome) {
  const items = outcome.matches
    .map((match) => {
      const range = rangeText(match[outcome.kind]);
      return `<li>${categoryLabel(match)} — ${range}</li>`;
    })
    .join('');
  return `
    <p class="calc__total">${t('tools.yarn-weights.result.matches', { mm: outcome.mm })}</p>
    <ul class="calc__list">${items}</ul>`;
}

function renderError(outcome) {
  const key = ERROR_KEYS[outcome.error] ?? 'tools.yarn-weights.error.size';
  const nearest =
    outcome.nearest == null
      ? ''
      : `<p class="calc__hint">${t('tools.yarn-weights.result.nearest', {
          label: `${categoryLabel(outcome.nearest)} — ${rangeText(
            outcome.nearest[outcome.kind],
          )}`,
        })}</p>`;
  const first = outcome.error === 'unknown_size' ? outcome.nearest?.[outcome.kind]?.min : undefined;
  const message =
    outcome.error === 'unknown_size' && first != null
      ? t('tools.yarn-weights.result.none', { mm: outcome.mm, min: first })
      : t(key);
  return `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${message}</p>${nearest}`;
}

export function bindYarnWeightsScreen(root) {
  const form = root?.querySelector('[data-calc="yarn-weights"]');
  if (!form) return;
  const result = form.querySelector('[data-result]');
  const table = root.querySelector('[data-table]');
  if (!result || !table) return;

  const kindField = form.elements.namedItem('kind');
  const mmField = form.elements.namedItem('mm');

  let records = null;

  // The picker only offers two kinds, so a script can set anything else. Reading the
  // column through readKind keeps row[kind] defined.
  function showTable(highlighted) {
    if (!records) return;
    table.innerHTML = renderTable(records, readKind(form), highlighted);
  }

  loadTable()
    .then((data) => {
      records = data.kayitlar;
      showTable();
    })
    .catch(() => {
      table.innerHTML = `<p class="calc__error" ${liveRegionAttributes({
        label: t('a11y.error'),
        live: 'assertive',
      })}>${t('tools.yarn-weights.table.empty')}</p>`;
    });

  // Filling an example replaces any earlier result, so say what just happened instead of
  // leaving a stale match on screen. The user still presses "Find the weight" themselves.
  form.querySelector('[data-action="example"]')?.addEventListener('click', () => {
    if (fillExample(form, readKind(form)) === null) return;
    result.innerHTML = `<p class="calc__hint">${t('tools.yarn-weights.form.exampleFilled')}</p>`;
    showTable();
  });

  kindField?.addEventListener('change', () => {
    result.innerHTML = '';
    showTable();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const kind = kindField?.value;
    const raw = mmField?.value?.trim() ?? '';

    // An empty size field means "just show me the table".
    if (raw === '') {
      result.innerHTML = '';
      showTable();
      return;
    }

    if (!records) {
      result.innerHTML = renderError({ error: 'records_invalid' });
      return;
    }

    const outcome = categoriesForNeedle(records, kind, raw);
    if (outcome.ok) {
      const highlighted = new Set(outcome.matches.map((match) => match.id));
      result.innerHTML = renderMatches(outcome);
      showTable(highlighted);
    } else {
      result.innerHTML = renderError(outcome);
      showTable();
    }
  });
}
