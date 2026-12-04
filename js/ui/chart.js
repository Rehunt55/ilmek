// Stitch chart screen. The DOM lives here; the data model, palette, symbol layer and
// undo/redo come from js/core/chart.js, and every visible string from data/i18n.
//
// The user picks a grid size, paints cells by clicking or dragging, adds colours to the
// palette, changes the paint from colour to symbol to eraser, and can step back and forth.
// A whole drag is one undo step: the stroke is collected privately and only committed when
// the pointer lifts, so undo does not have to be pressed once per painted cell.
//
// Everything above the binding is pure so Node can test it: size parsing, the paint
// instruction for each mode, strokes, Bresenham line filling and the markup builders.
import {
  MAX_COLORS,
  MAX_SIZE,
  MAX_SYMBOL_LENGTH,
  addPaletteColor,
  canRedo,
  canUndo,
  cellAt,
  chartShortcut,
  createChart,
  createState,
  edit,
  redo as coreRedo,
  removePaletteColor,
  resizeChart,
  setCell as coreSetCell,
  undo as coreUndo,
} from '../core/chart.js';
import { t } from '../i18n.js';
import { gridMove, liveRegionAttributes } from '../core/a11y.js';
import {
  clearStoredChart,
  readStoredChart,
  writeStoredChart,
} from '../core/chart-storage.js';
import {
  drawLayout,
  exportFileName,
  exportLayout,
} from '../core/chart-export.js';

export { MAX_COLORS, MAX_SYMBOL_LENGTH };

export const STORAGE_MESSAGES = Object.freeze({
  loaded: 'tools.chart.storage.loaded',
  saved: 'tools.chart.storage.saved',
  deleted: 'tools.chart.storage.deleted',
  empty: 'tools.chart.storage.empty',
  unavailable: 'tools.chart.storage.unavailable',
  corrupt: 'tools.chart.storage.corrupt',
});

// The screen never shows raw error codes; these helpers turn a storage result into the one
// message key it should display. Kept pure so the mapping is testable without a DOM.
export function loadMessageKey(error) {
  if (error === 'storage_empty') return STORAGE_MESSAGES.empty;
  if (error === 'storage_unavailable') return STORAGE_MESSAGES.unavailable;
  return STORAGE_MESSAGES.corrupt;
}

export function saveMessageKey(error) {
  if (error === 'storage_unavailable') return STORAGE_MESSAGES.unavailable;
  return 'tools.chart.error.generic';
}

export function loadChartFrom(storage) {
  const loaded = readStoredChart(storage);
  if (!loaded.ok) {
    return { ok: false, error: loaded.error, messageKey: loadMessageKey(loaded.error), chart: null };
  }
  return { ok: true, chart: loaded.chart, messageKey: STORAGE_MESSAGES.loaded };
}

export function saveChartTo(storage, chart) {
  const saved = writeStoredChart(storage, chart);
  if (!saved.ok) {
    return { ok: false, error: saved.error, messageKey: saveMessageKey(saved.error) };
  }
  return { ok: true, messageKey: STORAGE_MESSAGES.saved };
}

export function deleteSavedChart(storage) {
  const cleared = clearStoredChart(storage);
  if (!cleared.ok) {
    return { ok: false, error: cleared.error, messageKey: saveMessageKey(cleared.error) };
  }
  return { ok: true, messageKey: STORAGE_MESSAGES.deleted };
}


// Symbols a crochet/knitting chart commonly uses. They are not interface text; the screen
// shows them as-is and the core stores any short string.
export const SYMBOLS = Object.freeze(['×', '·', '○', '△', '□', '—', '/', '#']);

export const MODES = Object.freeze(['color', 'symbol', 'erase']);

const ERROR_KEYS = Object.freeze({
  size_invalid: 'tools.chart.error.size',
  size_too_large: 'tools.chart.error.size',
  color_exists: 'tools.chart.error.colorExists',
  palette_full: 'tools.chart.error.paletteFull',
  paint_invalid: 'tools.chart.error.noColor',
  color_not_in_palette: 'tools.chart.error.noColor',
  generic: 'tools.chart.error.generic',
});

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// ---------------------------------------------------------------------------
// Form and painting helpers

// Reads one grid dimension from a form field. Text is accepted so a number input and a
// pasted value behave the same; anything that is not a whole number from 1 to MAX_SIZE is
// refused with a code the screen can translate.
export function parseDimension(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return { ok: false, error: 'size_invalid' };
  if (typeof value === 'string' && value.trim() === '') return { ok: false, error: 'size_invalid' };
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) return { ok: false, error: 'size_invalid' };
  if (number > MAX_SIZE) return { ok: false, error: 'size_too_large', max: MAX_SIZE };
  return { ok: true, value: number };
}

// Turns the screen's mode plus its current choice into the paint object the core expects.
// The colour and symbol layers stay independent; the eraser clears both.
export function paintFor(mode, choice) {
  if (!MODES.includes(mode)) return { ok: false, error: 'mode_invalid' };
  if (mode === 'erase') return { ok: true, paint: { color: null, symbol: null } };
  if (typeof choice !== 'string' || choice.trim() === '') {
    return { ok: false, error: 'paint_invalid' };
  }
  return { ok: true, paint: mode === 'color' ? { color: choice } : { symbol: choice } };
}

// One click: paint one cell and record it as its own undo step.
export function paintCell(state, x, y, paint) {
  const painted = coreSetCell(state.chart, x, y, paint);
  if (!painted.ok) return painted;
  const next = edit(state, painted.chart);
  if (!next.ok) return next;
  return { ok: true, state: next.state };
}

// A stroke collects every cell of one drag without touching the undo history. The caller
// ends it on pointerup; if nothing was painted the original state comes back untouched.
export function beginStroke(state) {
  if (!state || typeof state !== 'object' || !state.chart) {
    return { ok: false, error: 'state_invalid' };
  }
  return { ok: true, stroke: { base: state, chart: state.chart, changed: false } };
}

export function strokeCell(stroke, x, y, paint) {
  if (!stroke || typeof stroke !== 'object' || !stroke.base) {
    return { ok: false, error: 'state_invalid' };
  }
  const painted = coreSetCell(stroke.chart, x, y, paint);
  if (!painted.ok) return painted;
  return { ok: true, stroke: { ...stroke, chart: painted.chart, changed: true } };
}

export function endStroke(stroke) {
  if (!stroke || typeof stroke !== 'object' || !stroke.base) {
    return { ok: false, error: 'state_invalid' };
  }
  if (!stroke.changed) return { ok: true, state: stroke.base };
  const next = edit(stroke.base, stroke.chart);
  if (!next.ok) return next;
  return { ok: true, state: next.state };
}

// Cells along a straight line between two grid positions, both ends included. A fast drag
// fires few pointer events; this fills the gap so the drawn line has no holes. Returns []
// for anything that is not whole-grid coordinates, so bad events paint nothing.
export function lineCells(x0, y0, x1, y1) {
  if (![x0, y0, x1, y1].every((value) => Number.isInteger(value))) return [];
  const cells = [];
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    cells.push({ x, y });
    if (x === x1 && y === y1) break;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y += sy;
    }
  }
  return cells;
}

export function paintedCount(chart) {
  if (!chart || !Array.isArray(chart.cells)) return 0;
  return chart.cells.reduce((total, cell) => (cell === null ? total : total + 1), 0);
}

// ---------------------------------------------------------------------------
// PNG export

// Each export failure becomes one translated sentence. Too large is worth explaining
// separately: the user can still export by choosing fewer cells or a smaller grid.
export function exportMessageKey(error) {
  if (error === 'too_large') return 'tools.chart.export.tooLarge';
  if (error === 'canvas_unavailable') return 'tools.chart.export.unavailable';
  return 'tools.chart.export.failed';
}

// Draws the chart onto a canvas and hands it back. The document and the canvas factory can
// be injected so the whole path runs in Node with a fake canvas. Nothing is downloaded here.
export function createChartCanvas(chart, options = {}) {
  const source = options && typeof options === 'object' ? options : {};
  const planned = exportLayout(chart, { cellPx: source.cellPx, margin: source.margin });
  if (!planned.ok) return planned;

  const doc = source.document ?? globalThis.document;
  let canvas = null;
  try {
    canvas =
      typeof source.createCanvas === 'function'
        ? source.createCanvas()
        : doc && typeof doc.createElement === 'function'
          ? doc.createElement('canvas')
          : null;
  } catch {
    canvas = null;
  }
  if (!canvas) return { ok: false, error: 'canvas_unavailable' };

  canvas.width = planned.layout.width;
  canvas.height = planned.layout.height;
  const context =
    typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!context) return { ok: false, error: 'canvas_unavailable' };

  const drawn = drawLayout(context, planned.layout);
  if (!drawn.ok) return { ok: false, error: drawn.error };
  return { ok: true, canvas, layout: planned.layout };
}

// Starts a browser download of the canvas as a PNG. The anchor click is the only way to
// save a file without a server; when the browser refuses, the caller shows a message
// instead of leaving the user with a button that silently does nothing.
export function downloadCanvasImage(canvas, fileName, environment = {}) {
  const source = environment && typeof environment === 'object' ? environment : {};
  const doc = source.document ?? globalThis.document;
  const urls = source.URL ?? globalThis.URL;
  const later = source.setTimeout ?? globalThis.setTimeout;
  const unavailable = { ok: false, error: 'canvas_unavailable' };

  if (!canvas || typeof canvas.toBlob !== 'function') return unavailable;
  if (!doc || typeof doc.createElement !== 'function') return unavailable;
  if (!urls || typeof urls.createObjectURL !== 'function') return unavailable;

  try {
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = urls.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = fileName;
      link.rel = 'noopener';
      if (doc.body && typeof doc.body.appendChild === 'function') doc.body.appendChild(link);
      link.click();
      if (typeof link.remove === 'function') link.remove();
      // Keep the object URL alive until the download has certainly started.
      if (typeof later === 'function') {
        later(() => {
          try {
            urls.revokeObjectURL(url);
          } catch {
            // Revoking is housekeeping; a failure changes nothing for the user.
          }
        }, 1000);
      }
    }, 'image/png');
  } catch {
    return unavailable;
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Markup

export function cellHtml(chart, x, y, options = {}) {
  const cell = cellAt(chart, x, y);
  const color = cell?.color ?? null;
  const symbol = cell?.symbol ?? '';
  const classes = color ? 'chart__cell chart__cell--painted' : 'chart__cell';
  const colorAttr = color ? ` data-color="${color}"` : '';
  const style = color ? ` style="--cell-color:${color}"` : '';
  // Roving tabindex: one cell is the Tab stop, the arrows take over from there. The screen
  // reader also hears whether the cell it lands on already holds something.
  const tabAttr =
    typeof options.focus === 'boolean' ? ` tabindex="${options.focus ? 0 : -1}"` : '';
  const state = t(cell ? 'tools.chart.cell.painted' : 'tools.chart.cell.empty');
  return `<button type="button" class="${classes}" data-x="${x}" data-y="${y}"${colorAttr}${style}${tabAttr} aria-label="${escapeHtml(
    t('tools.chart.cell.label', { x: x + 1, y: y + 1, state }),
  )}">${escapeHtml(symbol)}</button>`;
}

// `focus` is the cell that keeps the Tab stop; every other cell gets tabindex="-1" so the
// grid is one stop, not width × height of them.
export function renderGrid(chart, options = {}) {
  if (!chart || !Array.isArray(chart.cells) || !Number.isInteger(chart.width)) return '';
  const wanted = options?.focus;
  const focus =
    wanted &&
    Number.isInteger(wanted.x) &&
    Number.isInteger(wanted.y) &&
    wanted.x >= 0 &&
    wanted.x < chart.width &&
    wanted.y >= 0 &&
    wanted.y < chart.height
      ? wanted
      : { x: 0, y: 0 };
  const cells = [];
  for (let y = 0; y < chart.height; y += 1) {
    for (let x = 0; x < chart.width; x += 1) {
      cells.push(cellHtml(chart, x, y, { focus: focus.x === x && focus.y === y }));
    }
  }
  return `<div class="chart__grid" data-grid style="--chart-w:${chart.width}" role="group" aria-describedby="chart-grid-hint chart-shortcut-hint" aria-label="${escapeHtml(
    t('tools.chart.grid.label', { width: chart.width, height: chart.height }),
  )}">${cells.join('')}</div>`;
}

export function renderPalette(chart, selected) {
  const palette = Array.isArray(chart?.palette) ? chart.palette : [];
  const swatches = palette
    .map((color) => {
      const active = color === selected;
      return `<button type="button" class="chart__swatch${active ? ' is-selected' : ''}" data-color="${color}" aria-pressed="${active}" style="--cell-color:${color}" aria-label="${escapeHtml(
        t('tools.chart.palette.swatch', { color }),
      )}"></button>`;
    })
    .join('');
  return `<div class="chart__palette" data-palette>${swatches}</div>`;
}

export function renderChartStatus(state) {
  const count = paintedCount(state?.chart);
  const key = count > 0 ? 'tools.chart.status.painted' : 'tools.chart.status.empty';
  return `<p class="calc__hint" data-painted="${count}">${t(key, { count })}</p>`;
}

// The line above the grid on paper: size and how much of it is painted. It is hidden on
// screen, where the same numbers already appear in the size form and the status line.
export function renderPrintMeta(chart) {
  const width = chart?.width ?? 0;
  const height = chart?.height ?? 0;
  return t('tools.chart.print.meta', { width, height, count: paintedCount(chart) });
}

function renderSymbols(selected) {
  return SYMBOLS.map((symbol) => {
    const active = symbol === selected;
    return `<button type="button" class="chart__symbol${active ? ' is-selected' : ''}" data-symbol="${escapeHtml(
      symbol,
    )}" aria-pressed="${active}">${escapeHtml(symbol)}</button>`;
  }).join('');
}

export function renderChartScreen() {
  const created = createChart();
  const chart = created.ok ? created.chart : null;
  const selectedColor = chart?.palette[0] ?? null;
  const selectedSymbol = SYMBOLS[0];

  return `
    <div class="chart" data-chart-screen>
      <form class="calc chart__size" data-chart-size novalidate>
        <h2 class="chart__heading">${t('tools.chart.form.size')}</h2>
        <div class="calc__fields">
          <label class="field">
            <span class="field__label">${t('tools.chart.form.width')}</span>
            <input class="field__input" name="width" type="number" inputmode="numeric"
                   aria-describedby="chart-status" min="1" max="200" step="1"
                   value="${chart?.width ?? 24}" required>
          </label>
          <label class="field">
            <span class="field__label">${t('tools.chart.form.height')}</span>
            <input class="field__input" name="height" type="number" inputmode="numeric"
                   aria-describedby="chart-status" min="1" max="200" step="1"
                   value="${chart?.height ?? 24}" required>
          </label>
        </div>
        <button class="button" type="submit">${t('tools.chart.form.apply')}</button>
        <p class="calc__hint">${t('tools.chart.form.sizeHint')}</p>
      </form>

      <section class="chart__tools" aria-labelledby="chart-palette-title">
        <fieldset class="chart__modes">
          <legend>${t('tools.chart.mode.title')}</legend>
          <label class="chart__mode">
            <input type="radio" name="mode" value="color" checked>
            <span>${t('tools.chart.mode.color')}</span>
          </label>
          <label class="chart__mode">
            <input type="radio" name="mode" value="symbol">
            <span>${t('tools.chart.mode.symbol')}</span>
          </label>
          <label class="chart__mode">
            <input type="radio" name="mode" value="erase">
            <span>${t('tools.chart.mode.erase')}</span>
          </label>
        </fieldset>

        <h2 class="chart__heading" id="chart-palette-title">${t('tools.chart.palette.title')}</h2>
        ${chart ? renderPalette(chart, selectedColor) : '<div class="chart__palette" data-palette></div>'}
        <div class="chart__palette-actions">
          <label class="chart__new-color">
            <span class="visually-hidden">${t('tools.chart.palette.newColor')}</span>
            <input type="color" data-new-color value="#c0392b">
          </label>
          <button type="button" class="button button--quiet" data-add-color>${t(
            'tools.chart.palette.add',
          )}</button>
          <button type="button" class="chart__link" data-remove-color>${t(
            'tools.chart.palette.remove',
          )}</button>
        </div>

        <h2 class="chart__heading">${t('tools.chart.symbol.title')}</h2>
        <div class="chart__symbols" data-symbols>${renderSymbols(selectedSymbol)}</div>
      </section>

      <div class="chart__actions">
        <button type="button" class="button button--quiet" data-undo disabled>${t(
          'tools.chart.action.undo',
        )}</button>
        <button type="button" class="button button--quiet" data-redo disabled>${t(
          'tools.chart.action.redo',
        )}</button>
        <button type="button" class="chart__link" data-clear>${t('tools.chart.action.clear')}</button>
      </div>

      <section class="chart__save" aria-labelledby="chart-save-title">
        <h2 class="chart__heading" id="chart-save-title">${t('tools.chart.storage.title')}</h2>
        <div class="chart__actions">
          <button type="button" class="button" data-save-chart>${t('tools.chart.storage.save')}</button>
          <button type="button" class="button button--quiet" data-load-chart>${t(
            'tools.chart.storage.load',
          )}</button>
          <button type="button" class="chart__link" data-delete-chart>${t(
            'tools.chart.storage.delete',
          )}</button>
        </div>
        <p class="chart__save-status" data-save-status ${liveRegionAttributes({
          label: t('a11y.result'),
        })}>${t('tools.chart.storage.hint')}</p>
      </section>

      <section class="chart__export" aria-labelledby="chart-export-title">
        <h2 class="chart__heading" id="chart-export-title">${t('tools.chart.export.title')}</h2>
        <div class="chart__actions">
          <button type="button" class="button" data-export-png>${t('tools.chart.export.button')}</button>
          <button type="button" class="button button--quiet" data-print-chart>${t(
            'tools.chart.print.button',
          )}</button>
        </div>
        <p class="chart__save-status" data-export-status ${liveRegionAttributes({
          label: t('a11y.result'),
        })}>${t('tools.chart.export.hint')}</p>
      </section>

      <p class="scroll-hint" id="chart-scroll-hint">${t('common.scrollHint')}</p>
      <div class="chart__printable" data-chart-printable>
        <h2 class="print-only chart__print-title">${t('tools.chart.print.title')}</h2>
        <p class="print-only chart__print-meta" data-print-meta>${renderPrintMeta(chart)}</p>
        <div class="chart__stage" data-grid-stage aria-describedby="chart-scroll-hint">${chart ? renderGrid(chart) : ''}</div>
      </div>
      <p class="calc__hint chart__grid-hint" id="chart-grid-hint">${t('tools.chart.grid.hint')}</p>
      <p class="calc__hint chart__grid-hint" id="chart-shortcut-hint">${t('tools.chart.shortcut.hint')}</p>
      <dl class="shortcuts" data-shortcuts>
        <dt><kbd class="shortcuts__key">c</kbd></dt>
        <dd data-shortcut="c" data-action="color" data-i18n="tools.chart.mode.color">${t('tools.chart.mode.color')}</dd>
        <dt><kbd class="shortcuts__key">s</kbd></dt>
        <dd data-shortcut="s" data-action="symbol" data-i18n="tools.chart.mode.symbol">${t('tools.chart.mode.symbol')}</dd>
        <dt><kbd class="shortcuts__key">e</kbd></dt>
        <dd data-shortcut="e" data-action="erase" data-i18n="tools.chart.mode.erase">${t('tools.chart.mode.erase')}</dd>
        <dt><kbd class="shortcuts__key">Delete</kbd></dt>
        <dd data-shortcut="Delete" data-action="clear" data-i18n="tools.chart.action.clear">${t('tools.chart.action.clear')}</dd>
        <dt><kbd class="shortcuts__key">Backspace</kbd></dt>
        <dd data-shortcut="Backspace" data-action="clear" data-i18n="tools.chart.action.clear">${t('tools.chart.action.clear')}</dd>
        <dt><kbd class="shortcuts__key">ArrowLeft</kbd></dt>
        <dd data-shortcut="ArrowLeft" data-action="left" data-i18n="tools.chart.shortcut.move">${t('tools.chart.shortcut.move')}</dd>
        <dt><kbd class="shortcuts__key">ArrowRight</kbd></dt>
        <dd data-shortcut="ArrowRight" data-action="right" data-i18n="tools.chart.shortcut.move">${t('tools.chart.shortcut.move')}</dd>
        <dt><kbd class="shortcuts__key">ArrowUp</kbd></dt>
        <dd data-shortcut="ArrowUp" data-action="up" data-i18n="tools.chart.shortcut.move">${t('tools.chart.shortcut.move')}</dd>
        <dt><kbd class="shortcuts__key">ArrowDown</kbd></dt>
        <dd data-shortcut="ArrowDown" data-action="down" data-i18n="tools.chart.shortcut.move">${t('tools.chart.shortcut.move')}</dd>
      </dl>
      <div class="calc__result" id="chart-status" data-chart-status ${liveRegionAttributes({
        label: t('a11y.result'),
      })}>${renderChartStatus({ chart })}</div>
    </div>
    <details class="how">
      <summary>${t('tools.chart.how.title')}</summary>
      <p>${t('tools.chart.how.body')}</p>
    </details>`;
}

// ---------------------------------------------------------------------------
// Binding

function showMessage(box, key) {
  if (!box) return;
  box.innerHTML = `<p class="calc__error" ${liveRegionAttributes({
    label: t('a11y.error'),
    live: 'assertive',
  })}>${t(key, { max: MAX_COLORS })}</p>`;
}

function showError(box, error) {
  const key = String(error).startsWith('tools.') ? error : ERROR_KEYS[error] ?? ERROR_KEYS.generic;
  showMessage(box, key);
}

// The edited chart outlives the screen: a language change rebuilds the DOM, not the work.
// shortcut: memory only, a page reload still needs the Save button.
let draft = null;

export function bindChartScreen(root) {
  const screen = root?.querySelector('[data-chart-screen]');
  if (!screen) return;

  const sizeForm = screen.querySelector('[data-chart-size]');
  const gridStage = screen.querySelector('[data-grid-stage]');
  const paletteBox = screen.querySelector('[data-palette]');
  const symbolsBox = screen.querySelector('[data-symbols]');
  const statusBox = screen.querySelector('[data-chart-status]');
  const undoButton = screen.querySelector('[data-undo]');
  const redoButton = screen.querySelector('[data-redo]');
  const clearButton = screen.querySelector('[data-clear]');
  const addColorButton = screen.querySelector('[data-add-color]');
  const removeColorButton = screen.querySelector('[data-remove-color]');
  const colorInput = screen.querySelector('[data-new-color]');
  const saveButton = screen.querySelector('[data-save-chart]');
  const loadButton = screen.querySelector('[data-load-chart]');
  const deleteButton = screen.querySelector('[data-delete-chart]');
  const saveStatusBox = screen.querySelector('[data-save-status]');
  const exportButton = screen.querySelector('[data-export-png]');
  const printButton = screen.querySelector('[data-print-chart]');
  const exportStatusBox = screen.querySelector('[data-export-status]');
  const printMetaBox = screen.querySelector('[data-print-meta]');
  if (!gridStage) return;

  const created = createChart();
  if (!created.ok) {
    showMessage(statusBox, 'tools.chart.error.generic');
    return;
  }
  const started = createState(created.chart);
  if (!started.ok) {
    showMessage(statusBox, 'tools.chart.error.generic');
    return;
  }

  let state = started.state;
  let mode = 'color';
  let selectedColor = state.chart.palette[0] ?? null;
  let selectedSymbol = SYMBOLS[0];
  // The one cell that holds the grid's Tab stop and receives the arrow keys.
  let focusCell = { x: 0, y: 0 };

  // localStorage may be missing or throw (private mode, blocked storage); treat both as
  // "no storage" and keep the screen usable without saving.
  function storage() {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  }

  function setSaveStatus(key) {
    if (saveStatusBox) saveStatusBox.textContent = t(key);
  }

  function setExportStatus(key) {
    if (exportStatusBox) exportStatusBox.textContent = t(key);
  }

  // Reopen the last saved chart. A missing save is the normal first visit, so the hint stays;
  // any other failure is explained but never blocks a blank chart.
  // An unsaved draft wins over the saved copy.
  const restored = draft ? null : loadChartFrom(storage());
  if (draft) {
    state = draft;
    selectedColor = state.chart.palette[0] ?? null;
  } else if (restored.ok) {
    const restoredState = createState(restored.chart);
    if (restoredState.ok) {
      state = restoredState.state;
      selectedColor = state.chart.palette[0] ?? null;
      setSaveStatus(restored.messageKey);
    }
  } else if (restored.error !== 'storage_empty') {
    setSaveStatus(restored.messageKey);
  }

  // Keeps the Tab stop inside the new grid after a resize shrinks it.
  function clampFocusCell() {
    focusCell = {
      x: Math.min(Math.max(focusCell.x, 0), state.chart.width - 1),
      y: Math.min(Math.max(focusCell.y, 0), state.chart.height - 1),
    };
  }

  // Moves real focus to the roving cell and makes it the only Tab stop. Called after an
  // arrow key and after a keyboard paint rebuilds the grid.
  function focusCellElement() {
    const cell = gridStage.querySelector(`[data-x="${focusCell.x}"][data-y="${focusCell.y}"]`);
    if (!cell) return;
    for (const button of gridStage.querySelectorAll('[data-x]')) {
      button.tabIndex = button === cell ? 0 : -1;
    }
    cell.focus();
  }

  // Carries out one shortcut chosen by js/core/chart.js. Every path that changes the chart
  // goes through adopt(), so the grid, palette, size fields and undo buttons stay in step.
  // A keyboard edit is a normal edit: it records an undo step just like a click does.
  function runShortcut(shortcut, cell) {
    if (shortcut.action === 'undo') {
      const back = coreUndo(state);
      if (!back.ok) return;
      adopt(back.state);
      focusCellElement();
      return;
    }
    if (shortcut.action === 'redo') {
      const forward = coreRedo(state);
      if (!forward.ok) return;
      adopt(forward.state);
      focusCellElement();
      return;
    }
    if (shortcut.action === 'mode') {
      mode = shortcut.mode;
      syncModes();
      return;
    }
    if (shortcut.action === 'palette') {
      const color = state.chart.palette[shortcut.index];
      if (!color) return;
      selectedColor = color;
      mode = 'color';
      syncModes();
      drawPalette();
      return;
    }
    if (shortcut.action === 'clear') {
      const spec = paintFor('erase');
      if (!spec.ok) {
        showError(statusBox, spec.error);
        return;
      }
      const next = paintCell(state, cell.x, cell.y, spec.paint);
      if (!next.ok) {
        showError(statusBox, next.error);
        return;
      }
      adopt(next.state);
      // The grid was rebuilt; put focus back on the same cell so the next key still lands.
      focusCellElement();
    }
  }

  function drawGrid() {
    clampFocusCell();
    gridStage.innerHTML = renderGrid(state.chart, { focus: focusCell });
    if (printMetaBox) printMetaBox.textContent = renderPrintMeta(state.chart);
  }

  function drawPalette() {
    if (!paletteBox) return;
    paletteBox.innerHTML = renderPalette(state.chart, selectedColor);
  }

  function syncModes() {
    for (const radio of screen.querySelectorAll('input[name="mode"]')) {
      radio.checked = radio.value === mode;
    }
    if (symbolsBox) {
      symbolsBox.innerHTML = renderSymbols(selectedSymbol);
    }
  }

  function syncSizeFields() {
    if (!sizeForm) return;
    const width = sizeForm.elements.namedItem('width');
    const height = sizeForm.elements.namedItem('height');
    if (width) width.value = String(state.chart.width);
    if (height) height.value = String(state.chart.height);
  }

  function updateControls() {
    if (undoButton) undoButton.disabled = !canUndo(state);
    if (redoButton) redoButton.disabled = !canRedo(state);
    if (statusBox) statusBox.innerHTML = renderChartStatus(state);
  }

  function adopt(nextState) {
    state = nextState;
    draft = nextState;
    if (selectedColor !== null && !state.chart.palette.includes(selectedColor)) {
      selectedColor = state.chart.palette[0] ?? null;
    }
    drawGrid();
    drawPalette();
    syncSizeFields();
    updateControls();
  }

  // --- painting -----------------------------------------------------------

  let stroke = null;
  let dragging = false;
  let lastCell = null;

  function paintAt(x, y) {
    if (!stroke) return;
    const spec = paintFor(mode, mode === 'color' ? selectedColor : selectedSymbol);
    if (!spec.ok) {
      showError(statusBox, spec.error);
      return;
    }
    const from = lastCell ?? { x, y };
    const touched = lineCells(from.x, from.y, x, y);
    for (const cell of touched) {
      const painted = strokeCell(stroke, cell.x, cell.y, spec.paint);
      if (painted.ok) stroke = painted.stroke;
    }
    lastCell = { x, y };
    for (const cell of touched) refreshCell(cell.x, cell.y);
    if (statusBox) statusBox.innerHTML = renderChartStatus({ chart: stroke.chart });
  }

  // Repaint just the touched cells during a drag; a full grid redraw waits for the end.
  function refreshCell(x, y) {
    const cell = gridStage.querySelector(`[data-x="${x}"][data-y="${y}"]`);
    if (!cell) return;
    cell.outerHTML = cellHtml(stroke.chart, x, y, {
      focus: focusCell.x === x && focusCell.y === y,
    });
  }

  function finishStroke() {
    if (!dragging) return;
    dragging = false;
    lastCell = null;
    if (!stroke) return;
    const done = endStroke(stroke);
    stroke = null;
    if (!done.ok) {
      showError(statusBox, done.error);
      return;
    }
    adopt(done.state);
  }

  gridStage.addEventListener('pointerdown', (event) => {
    const cell = event.target.closest('[data-x]');
    if (!cell || !gridStage.contains(cell)) return;
    event.preventDefault();
    dragging = true;
    lastCell = null;
    stroke = beginStroke(state).stroke;
    try {
      gridStage.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a convenience; dragging still works without it.
    }
    paintAt(Number(cell.dataset.x), Number(cell.dataset.y));
  });

  gridStage.addEventListener('pointermove', (event) => {
    if (!dragging || !stroke) return;
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const cell = target?.closest?.('[data-x]');
    if (!cell || !gridStage.contains(cell)) return;
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);
    if (lastCell && lastCell.x === x && lastCell.y === y) return;
    paintAt(x, y);
  });

  gridStage.addEventListener('pointerup', finishStroke);
  gridStage.addEventListener('pointercancel', finishStroke);

  // Arrow keys walk the grid. At an edge the position stays put but the key is still
  // swallowed, otherwise the page would scroll under the user. Any other key is offered to
  // the shortcut table: mode letters, palette digits, Delete/Backspace and undo/redo.
  gridStage.addEventListener('keydown', (event) => {
    const cell = event.target.closest('[data-x]');
    if (!cell || !gridStage.contains(cell)) return;
    const here = { x: Number(cell.dataset.x), y: Number(cell.dataset.y) };
    const moved = gridMove(
      here,
      event.key,
      { width: state.chart.width, height: state.chart.height },
      { modified: event.ctrlKey || event.metaKey || event.altKey || event.shiftKey },
    );
    if (moved.ok) {
      event.preventDefault();
      focusCell = { x: moved.x, y: moved.y };
      focusCellElement();
      return;
    }
    const shortcut = chartShortcut(event.key, {
      mod: event.ctrlKey || event.metaKey,
      shift: event.shiftKey,
      alt: event.altKey,
      paletteLength: state.chart.palette.length,
    });
    if (!shortcut.ok) return;
    event.preventDefault();
    focusCell = here;
    runShortcut(shortcut, here);
  });

  // Keyboard users activate a cell with Enter/Space, which fires click with detail 0.
  // Pointer clicks were already painted on pointerdown.
  gridStage.addEventListener('click', (event) => {
    if (event.detail !== 0) return;
    const cell = event.target.closest('[data-x]');
    if (!cell || !gridStage.contains(cell)) return;
    focusCell = { x: Number(cell.dataset.x), y: Number(cell.dataset.y) };
    dragging = true;
    lastCell = null;
    stroke = beginStroke(state).stroke;
    paintAt(Number(cell.dataset.x), Number(cell.dataset.y));
    finishStroke();
    // Painting rebuilds the grid, so the focus that the key press gave the button is gone.
    focusCellElement();
  });

  // --- modes and palette --------------------------------------------------

  screen.addEventListener('change', (event) => {
    if (event.target?.name !== 'mode') return;
    if (MODES.includes(event.target.value)) mode = event.target.value;
  });

  if (paletteBox) {
    paletteBox.addEventListener('click', (event) => {
      const swatch = event.target.closest('[data-color]');
      if (!swatch) return;
      selectedColor = swatch.dataset.color;
      mode = 'color';
      syncModes();
      drawPalette();
    });
  }

  if (symbolsBox) {
    symbolsBox.addEventListener('click', (event) => {
      const button = event.target.closest('[data-symbol]');
      if (!button) return;
      selectedSymbol = button.dataset.symbol;
      mode = 'symbol';
      syncModes();
    });
  }

  if (addColorButton) {
    addColorButton.addEventListener('click', () => {
      const added = addPaletteColor(state.chart, colorInput?.value ?? '');
      if (!added.ok) {
        showError(statusBox, added.error);
        return;
      }
      const next = edit(state, added.chart);
      if (!next.ok) {
        showError(statusBox, next.error);
        return;
      }
      selectedColor = added.color;
      mode = 'color';
      syncModes();
      adopt(next.state);
    });
  }

  if (removeColorButton) {
    removeColorButton.addEventListener('click', () => {
      if (selectedColor === null) {
        showError(statusBox, 'tools.chart.error.noColor');
        return;
      }
      const removed = removePaletteColor(state.chart, selectedColor);
      if (!removed.ok) {
        showError(statusBox, removed.error);
        return;
      }
      const next = edit(state, removed.chart);
      if (!next.ok) {
        showError(statusBox, next.error);
        return;
      }
      adopt(next.state);
    });
  }

  // --- size, undo/redo, clear --------------------------------------------

  if (sizeForm) {
    sizeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const width = parseDimension(sizeForm.elements.namedItem('width')?.value);
      const height = parseDimension(sizeForm.elements.namedItem('height')?.value);
      if (!width.ok || !height.ok) {
        showMessage(statusBox, 'tools.chart.error.size');
        return;
      }
      const resized = resizeChart(state.chart, width.value, height.value);
      if (!resized.ok) {
        showError(statusBox, resized.error);
        return;
      }
      const next = edit(state, resized.chart);
      if (!next.ok) {
        showError(statusBox, next.error);
        return;
      }
      adopt(next.state);
    });
  }

  if (undoButton) {
    undoButton.addEventListener('click', () => {
      const back = coreUndo(state);
      if (back.ok) adopt(back.state);
    });
  }

  if (redoButton) {
    redoButton.addEventListener('click', () => {
      const forward = coreRedo(state);
      if (forward.ok) adopt(forward.state);
    });
  }

  if (clearButton) {
    clearButton.addEventListener('click', () => {
      const cleared = createChart({
        width: state.chart.width,
        height: state.chart.height,
        palette: state.chart.palette,
      });
      if (!cleared.ok) {
        showError(statusBox, cleared.error);
        return;
      }
      const next = edit(state, cleared.chart);
      if (!next.ok) {
        showError(statusBox, next.error);
        return;
      }
      adopt(next.state);
    });
  }

  // --- saving on the device -------------------------------------------------

  if (saveButton) {
    saveButton.addEventListener('click', () => {
      // Saving is not an edit: it does not add an undo step, it only writes what is on screen.
      const saved = saveChartTo(storage(), state.chart);
      setSaveStatus(saved.messageKey);
    });
  }

  if (loadButton) {
    loadButton.addEventListener('click', () => {
      const loaded = loadChartFrom(storage());
      if (!loaded.ok) {
        setSaveStatus(loaded.messageKey);
        return;
      }
      const loadedState = createState(loaded.chart);
      if (!loadedState.ok) {
        setSaveStatus(STORAGE_MESSAGES.corrupt);
        return;
      }
      // Opening a save starts a fresh undo history; the unsaved work is not undoable back.
      adopt(loadedState.state);
      setSaveStatus(loaded.messageKey);
    });
  }

  if (deleteButton) {
    deleteButton.addEventListener('click', () => {
      // The chart on screen stays; only the saved copy goes.
      const deleted = deleteSavedChart(storage());
      setSaveStatus(deleted.messageKey);
    });
  }

  // --- image export and printing --------------------------------------------

  if (exportButton) {
    exportButton.addEventListener('click', () => {
      // Export is not an edit: it reads the chart and never touches the undo history.
      const made = createChartCanvas(state.chart);
      if (!made.ok) {
        setExportStatus(exportMessageKey(made.error));
        return;
      }
      const named = exportFileName(state.chart, new Date());
      const saved = downloadCanvasImage(made.canvas, named.fileName);
      setExportStatus(saved.ok ? 'tools.chart.export.done' : exportMessageKey(saved.error));
    });
  }

  if (printButton) {
    printButton.addEventListener('click', () => {
      try {
        globalThis.print?.();
      } catch {
        setExportStatus('tools.chart.export.unavailable');
      }
    });
  }

  drawGrid();
  drawPalette();
  syncModes();
  syncSizeFields();
  updateControls();
}
