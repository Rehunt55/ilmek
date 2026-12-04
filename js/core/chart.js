// Stitch chart data model. Pure: no DOM, no canvas, no localStorage, no translated text.
//
// A chart is an immutable value `{ width, height, palette, cells }`:
//   width, height  whole numbers from 1 to MAX_SIZE
//   palette        ordered, unique hex colours the user may paint with (at most MAX_COLORS)
//   cells          row-major array of width × height entries; each is null (empty) or
//                  `{ color, symbol }`, where either layer may be null
//
// The colour layer and the symbol layer are independent: adding a symbol to a coloured cell
// keeps the colour, and clearing the colour keeps the symbol. Symbols are short text (up to
// MAX_SYMBOL_LENGTH characters) chosen by the screen; the core does not know their meaning.
//
// Every function returns a new chart or state and never mutates its input, so the screen can
// keep the previous value safely. Undo/redo is snapshot based: a state is
// `{ chart, past, future }`, where past and future hold whole chart values. Snapshots are
// cheap because charts share their untouched cell objects and only copy the cell array.

export const MAX_SIZE = 200;
export const MAX_CELLS = 40_000;
export const MAX_COLORS = 64;
export const MAX_SYMBOL_LENGTH = 4;
export const MAX_HISTORY = 100;

// A warm, neutral starting palette; the screen may show it in any order.
export const DEFAULT_PALETTE = Object.freeze([
  '#2f2a26',
  '#c0392b',
  '#e67e22',
  '#f1c40f',
  '#27ae60',
  '#2980b9',
  '#8e44ad',
  '#f5f0e6',
]);

const DEFAULT_WIDTH = 24;
const DEFAULT_HEIGHT = 24;

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Accepts "#abc" and "#aabbcc" in any case; returns "#aabbcc" or null.
export function normalizeColor(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase();
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (!match) return null;
  const hex = match[1];
  if (hex.length === 6) return `#${hex}`;
  return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
}

// A symbol is trimmed text of 1..MAX_SYMBOL_LENGTH characters, or null when cleared.
function readSymbol(value) {
  if (value === null) return { ok: true, symbol: null, provided: true };
  if (value === undefined) return { ok: true, symbol: null, provided: false };
  if (typeof value !== 'string') return fail('symbol_invalid', { max: MAX_SYMBOL_LENGTH });
  const symbol = value.trim();
  if (symbol === '' || symbol.length > MAX_SYMBOL_LENGTH) {
    return fail('symbol_invalid', { max: MAX_SYMBOL_LENGTH });
  }
  return { ok: true, symbol, provided: true };
}

function readColor(value, palette) {
  if (value === null) return { ok: true, color: null, provided: true };
  if (value === undefined) return { ok: true, color: null, provided: false };
  const color = normalizeColor(value);
  if (color === null) return fail('color_invalid');
  if (!palette.includes(color)) return fail('color_not_in_palette', { color });
  return { ok: true, color, provided: true };
}

function readSize(value, fallback) {
  if (value === undefined && fallback !== undefined) return { ok: true, size: fallback };
  if (!Number.isInteger(value) || value < 1) return fail('size_invalid');
  if (value > MAX_SIZE) return fail('size_too_large', { max: MAX_SIZE });
  return { ok: true, size: value };
}

function readPalette(value) {
  if (value === undefined) return { ok: true, palette: DEFAULT_PALETTE.slice() };
  if (!Array.isArray(value)) return fail('palette_invalid');

  const palette = [];
  for (const entry of value) {
    const color = normalizeColor(entry);
    if (color === null) return fail('palette_invalid');
    if (!palette.includes(color)) palette.push(color);
  }
  if (palette.length > MAX_COLORS) return fail('palette_invalid', { max: MAX_COLORS });
  return { ok: true, palette };
}

// Structural check that is cheap enough to run on every edit: it does not walk the cells.
function chartShape(chart) {
  if (!isObject(chart)) return false;
  const { width, height, palette, cells } = chart;
  if (!Number.isInteger(width) || width < 1 || width > MAX_SIZE) return false;
  if (!Number.isInteger(height) || height < 1 || height > MAX_SIZE) return false;
  if (width * height > MAX_CELLS) return false;
  if (!Array.isArray(cells) || cells.length !== width * height) return false;
  if (!Array.isArray(palette) || palette.length > MAX_COLORS) return false;

  const seen = new Set();
  for (const entry of palette) {
    if (normalizeColor(entry) !== entry) return false;
    if (seen.has(entry)) return false;
    seen.add(entry);
  }
  return true;
}

function isCell(cell) {
  if (!isObject(cell)) return false;
  const colorOk = cell.color === null || normalizeColor(cell.color) === cell.color;
  if (!colorOk) return false;
  const symbolOk =
    cell.symbol === null ||
    (typeof cell.symbol === 'string' &&
      cell.symbol.trim() === cell.symbol &&
      cell.symbol.length >= 1 &&
      cell.symbol.length <= MAX_SYMBOL_LENGTH);
  if (!symbolOk) return false;
  return cell.color !== null || cell.symbol !== null;
}

// Full validation, used when data comes back from storage or tests. Walking a 200 × 200 grid
// is fine for a one-off load; edits use the cheaper chartShape check instead.
export function isChart(chart) {
  if (!chartShape(chart)) return false;
  for (const cell of chart.cells) {
    if (cell !== null && !isCell(cell)) return false;
  }
  return true;
}

export function createChart(options = {}) {
  const source = isObject(options) ? options : {};

  const width = readSize(source.width, DEFAULT_WIDTH);
  if (!width.ok) return width;
  const height = readSize(source.height, DEFAULT_HEIGHT);
  if (!height.ok) return height;
  if (width.size * height.size > MAX_CELLS) {
    return fail('size_too_large', { maxCells: MAX_CELLS });
  }

  const palette = readPalette(source.palette);
  if (!palette.ok) return palette;

  return {
    ok: true,
    chart: {
      width: width.size,
      height: height.size,
      palette: palette.palette,
      cells: new Array(width.size * height.size).fill(null),
    },
  };
}

// Returns the cell at (x, y), or null for an empty cell or a coordinate outside the grid.
// Deliberately forgiving: during a drag the pointer often leaves the grid.
export function cellAt(chart, x, y) {
  if (!isObject(chart)) return null;
  const { width, height, cells } = chart;
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null;
  if (!Array.isArray(cells) || cells.length !== width * height) return null;
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  return cells[y * width + x] ?? null;
}

function locateCell(chart, x, y) {
  if (!chartShape(chart)) return { ok: false, error: 'chart_invalid' };
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return { ok: false, error: 'cell_out_of_bounds' };
  }
  if (x < 0 || y < 0 || x >= chart.width || y >= chart.height) {
    return { ok: false, error: 'cell_out_of_bounds' };
  }
  return { ok: true, index: y * chart.width + x };
}

// Paints one cell. `paint` is `{ color, symbol }`; a field set to undefined is left alone,
// null clears that layer, and a value replaces it. Unknown fields are ignored.
export function setCell(chart, x, y, paint) {
  const found = locateCell(chart, x, y);
  if (!found.ok) return fail(found.error);
  if (!isObject(paint)) return fail('paint_invalid');

  const color = readColor(paint.color, chart.palette);
  if (!color.ok) return color;
  const symbol = readSymbol(paint.symbol);
  if (!symbol.ok) return symbol;

  const current = chart.cells[found.index] ?? { color: null, symbol: null };
  const nextColor = color.provided ? color.color : current.color;
  const nextSymbol = symbol.provided ? symbol.symbol : current.symbol;

  const cell =
    nextColor === null && nextSymbol === null ? null : { color: nextColor, symbol: nextSymbol };
  const cells = chart.cells.slice();
  cells[found.index] = cell;
  return { ok: true, chart: { ...chart, cells }, cell };
}

export function clearCell(chart, x, y) {
  return setCell(chart, x, y, { color: null, symbol: null });
}

// Keeps every cell that still fits. Cells outside the new grid are dropped; the palette is
// untouched. Growing adds empty cells.
export function resizeChart(chart, width, height) {
  if (!chartShape(chart)) return fail('chart_invalid');
  const nextWidth = readSize(width);
  if (!nextWidth.ok) return nextWidth;
  const nextHeight = readSize(height);
  if (!nextHeight.ok) return nextHeight;
  if (nextWidth.size * nextHeight.size > MAX_CELLS) {
    return fail('size_too_large', { maxCells: MAX_CELLS });
  }

  const keepWidth = Math.min(chart.width, nextWidth.size);
  const keepHeight = Math.min(chart.height, nextHeight.size);
  const cells = new Array(nextWidth.size * nextHeight.size).fill(null);
  for (let y = 0; y < keepHeight; y += 1) {
    for (let x = 0; x < keepWidth; x += 1) {
      cells[y * nextWidth.size + x] = chart.cells[y * chart.width + x];
    }
  }

  return {
    ok: true,
    chart: {
      width: nextWidth.size,
      height: nextHeight.size,
      palette: chart.palette,
      cells,
    },
  };
}

export function addPaletteColor(chart, color) {
  if (!chartShape(chart)) return fail('chart_invalid');
  const normalized = normalizeColor(color);
  if (normalized === null) return fail('color_invalid');
  if (chart.palette.includes(normalized)) return fail('color_exists', { color: normalized });
  if (chart.palette.length >= MAX_COLORS) return fail('palette_full', { max: MAX_COLORS });

  return {
    ok: true,
    color: normalized,
    chart: { ...chart, palette: [...chart.palette, normalized] },
  };
}

// Removing a colour also removes it from the grid. A cell that still has a symbol keeps it,
// because the symbol layer is independent.
export function removePaletteColor(chart, color) {
  if (!chartShape(chart)) return fail('chart_invalid');
  const normalized = normalizeColor(color);
  if (normalized === null) return fail('color_invalid');
  if (!chart.palette.includes(normalized)) {
    return fail('color_not_found', { color: normalized });
  }

  const cells = chart.cells.map((cell) => {
    if (cell === null || cell.color !== normalized) return cell;
    return cell.symbol === null ? null : { color: null, symbol: cell.symbol };
  });

  return {
    ok: true,
    chart: {
      ...chart,
      palette: chart.palette.filter((entry) => entry !== normalized),
      cells,
    },
  };
}

// --- undo and redo -----------------------------------------------------------------

function stateShape(state) {
  return (
    isObject(state) &&
    chartShape(state.chart) &&
    Array.isArray(state.past) &&
    Array.isArray(state.future)
  );
}

const cap = (list) => (list.length > MAX_HISTORY ? list.slice(-MAX_HISTORY) : list);

export function createState(chart) {
  if (!chartShape(chart)) return fail('chart_invalid');
  return { ok: true, state: { chart, past: [], future: [] } };
}

// Records the previous chart and makes `chart` the current one. Any redo path is dropped,
// because the user has taken a different branch.
export function edit(state, chart) {
  if (!stateShape(state)) return fail('state_invalid');
  if (!chartShape(chart)) return fail('chart_invalid');
  return {
    ok: true,
    state: {
      chart,
      past: cap([...state.past, state.chart]),
      future: [],
    },
  };
}

export function undo(state) {
  if (!stateShape(state)) return fail('state_invalid');
  if (state.past.length === 0) return { ok: false, error: 'undo_empty', state };
  return {
    ok: true,
    state: {
      chart: state.past[state.past.length - 1],
      past: state.past.slice(0, -1),
      future: cap([...state.future, state.chart]),
    },
  };
}

export function redo(state) {
  if (!stateShape(state)) return fail('state_invalid');
  if (state.future.length === 0) return { ok: false, error: 'redo_empty', state };
  return {
    ok: true,
    state: {
      chart: state.future[state.future.length - 1],
      past: cap([...state.past, state.chart]),
      future: state.future.slice(0, -1),
    },
  };
}

export function canUndo(state) {
  return isObject(state) && Array.isArray(state.past) && state.past.length > 0;
}

export function canRedo(state) {
  return isObject(state) && Array.isArray(state.future) && state.future.length > 0;
}

// --- keyboard shortcuts ------------------------------------------------------------

// Shortcut map for the grid. The letters are physical keys, not translated words: they are
// the same on every interface language. Plain letters switch the paint mode, digits pick a
// palette colour, Delete/Backspace clears the focused cell. Undo and redo require the
// platform modifier (Ctrl on Windows/Linux, Cmd on macOS), because a bare "z" while the
// hand rests on the keyboard must not silently roll the chart back.
export const SHORTCUT_KEYS = Object.freeze({
  mode: Object.freeze({ c: 'color', s: 'symbol', e: 'erase' }),
  clearKeys: Object.freeze(['Delete', 'Backspace']),
});

// Turns one keyboard event into the action the screen should take, or a reason to leave the
// key alone. `options`: `mod` (Ctrl/Cmd held), `shift`, `alt`, `paletteLength`. A key with
// any modifier other than the undo/redo pair is never a shortcut: those combinations
// belong to the browser (copy, paste, menu access). Every result is a plain object and the
// function never throws and never mutates its inputs.
export function chartShortcut(key, options = {}) {
  if (typeof key !== 'string' || key === '') return { ok: false, error: 'key_invalid' };

  const source = isObject(options) ? options : {};
  const mod = source.mod === true;
  const shift = source.shift === true;
  const alt = source.alt === true;
  const paletteLength =
    Number.isInteger(source.paletteLength) && source.paletteLength > 0
      ? source.paletteLength
      : 0;

  const lower = key.length === 1 ? key.toLowerCase() : key;

  if (alt) return { ok: false, error: 'key_unused' };
  if (mod) {
    if (lower === 'z') return { ok: true, action: shift ? 'redo' : 'undo' };
    if (lower === 'y') return { ok: true, action: 'redo' };
    return { ok: false, error: 'key_unused' };
  }
  if (shift) return { ok: false, error: 'key_unused' };

  if (SHORTCUT_KEYS.clearKeys.includes(lower)) return { ok: true, action: 'clear' };

  if (lower.length !== 1) return { ok: false, error: 'key_unused' };

  const mode = SHORTCUT_KEYS.mode[lower];
  if (mode) return { ok: true, action: 'mode', mode };

  if (lower >= '1' && lower <= '9') {
    const index = Number(lower) - 1;
    if (index >= paletteLength) {
      return { ok: false, error: 'palette_index_unavailable', index };
    }
    return { ok: true, action: 'palette', index };
  }

  return { ok: false, error: 'key_unused' };
}
