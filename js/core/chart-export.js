// PNG export helpers for the stitch chart. Pure: no canvas, no DOM, no localStorage and no
// translated text, so Node can test every rectangle and every draw call.
//
// `exportLayout(chart, options)` turns a chart into a drawing plan:
//   { width, height, cellPx, margin, columns, rows, grid, painted, symbolFontPx,
//     background, lineColor, cells: [{ x, y, left, top, size, color, symbol }] }
// One cell entry exists per grid position, in row-major order, so the drawing code never
// needs to know how a chart is stored. `drawLayout(ctx, layout)` paints that plan onto any
// object that behaves like a 2D canvas context; a fake context can record the calls.
//
// A canvas has a practical size limit. Rather than asking the browser for a huge bitmap
// that may fail silently, the layout refuses anything above MAX_CANVAS_PX per side; the
// screen can then suggest smaller cells.

import { isChart, normalizeColor } from './chart.js';

export const DEFAULT_CELL_PX = 24;
export const MIN_CELL_PX = 4;
export const MAX_CELL_PX = 64;
export const DEFAULT_MARGIN_PX = 16;
export const MAX_MARGIN_PX = 128;
export const MAX_CANVAS_PX = 4096;

export const BACKGROUND = '#ffffff';
export const GRID_LINE = '#b9b1a6';
export const DARK_INK = '#1b1b1b';
export const LIGHT_INK = '#ffffff';

// Symbols are drawn a little smaller than their cell, with a floor so tiny cells still
// produce a visible mark rather than a sub-pixel smudge.
const SYMBOL_RATIO = 0.62;
const MIN_FONT_PX = 4;

const FILE_PREFIX = 'ilmek-desen';

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function readWhole(value, fallback, min, max, error) {
  const chosen = value === undefined ? fallback : value;
  if (!Number.isInteger(chosen) || chosen < min) return { ok: false, error, min, max };
  if (chosen > max) return { ok: false, error, min, max };
  return { ok: true, value: chosen };
}

// Lays a chart out for a PNG of a fixed cell size. Options are optional; anything that is
// not a plain object falls back to the defaults, while a wrong value inside the object is
// refused so the caller can explain it.
export function exportLayout(chart, options) {
  if (!isChart(chart)) return { ok: false, error: 'chart_invalid' };
  const source = isObject(options) ? options : {};

  const cell = readWhole(source.cellPx, DEFAULT_CELL_PX, MIN_CELL_PX, MAX_CELL_PX, 'cell_invalid');
  if (!cell.ok) return cell;
  const margin = readWhole(source.margin, DEFAULT_MARGIN_PX, 0, MAX_MARGIN_PX, 'margin_invalid');
  if (!margin.ok) return margin;

  const cellPx = cell.value;
  const marginPx = margin.value;
  const gridWidth = chart.width * cellPx;
  const gridHeight = chart.height * cellPx;
  const width = gridWidth + marginPx * 2;
  const height = gridHeight + marginPx * 2;
  if (width > MAX_CANVAS_PX || height > MAX_CANVAS_PX) {
    return { ok: false, error: 'too_large', max: MAX_CANVAS_PX };
  }

  const cells = [];
  let painted = 0;
  for (let y = 0; y < chart.height; y += 1) {
    for (let x = 0; x < chart.width; x += 1) {
      const cellValue = chart.cells[y * chart.width + x];
      if (cellValue !== null) painted += 1;
      cells.push({
        x,
        y,
        left: marginPx + x * cellPx,
        top: marginPx + y * cellPx,
        size: cellPx,
        color: cellValue?.color ?? null,
        symbol: cellValue?.symbol ?? null,
      });
    }
  }

  return {
    ok: true,
    layout: {
      width,
      height,
      cellPx,
      margin: marginPx,
      columns: chart.width,
      rows: chart.height,
      grid: { left: marginPx, top: marginPx, width: gridWidth, height: gridHeight },
      painted,
      symbolFontPx: Math.max(MIN_FONT_PX, Math.round(cellPx * SYMBOL_RATIO)),
      background: BACKGROUND,
      lineColor: GRID_LINE,
      cells,
    },
  };
}

// White text on dark colours, dark text on light ones. Unknown colours are treated as the
// white background, which is the safe choice for a symbol-only cell.
export function contrastInk(color) {
  const hex = normalizeColor(color);
  if (hex === null) return DARK_INK;
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  const brightness = 0.299 * red + 0.587 * green + 0.114 * blue;
  return brightness < 140 ? LIGHT_INK : DARK_INK;
}

// Paints a layout onto a 2D context. The context is only touched through the handful of
// methods below, so tests pass a recorder instead of a real canvas. Returns counts rather
// than pixels, which keeps the call verifiable.
export function drawLayout(ctx, layout) {
  const usableContext =
    isObject(ctx) &&
    typeof ctx.fillRect === 'function' &&
    typeof ctx.fillText === 'function' &&
    typeof ctx.beginPath === 'function';
  if (!usableContext) return { ok: false, error: 'context_invalid' };

  const usableLayout =
    isObject(layout) &&
    Number.isInteger(layout.width) &&
    Number.isInteger(layout.height) &&
    Number.isInteger(layout.cellPx) &&
    Array.isArray(layout.cells) &&
    isObject(layout.grid);
  if (!usableLayout) return { ok: false, error: 'layout_invalid' };

  if (typeof ctx.save === 'function') ctx.save();

  ctx.fillStyle = layout.background;
  ctx.fillRect(0, 0, layout.width, layout.height);

  let rects = 0;
  for (const cell of layout.cells) {
    if (!cell || cell.color === null) continue;
    ctx.fillStyle = cell.color;
    ctx.fillRect(cell.left, cell.top, cell.size, cell.size);
    rects += 1;
  }

  ctx.strokeStyle = layout.lineColor;
  ctx.lineWidth = Math.max(1, Math.round(layout.cellPx / 12));
  ctx.beginPath();
  for (let column = 0; column <= layout.columns; column += 1) {
    const x = layout.grid.left + column * layout.cellPx;
    ctx.moveTo(x, layout.grid.top);
    ctx.lineTo(x, layout.grid.top + layout.grid.height);
  }
  for (let row = 0; row <= layout.rows; row += 1) {
    const y = layout.grid.top + row * layout.cellPx;
    ctx.moveTo(layout.grid.left, y);
    ctx.lineTo(layout.grid.left + layout.grid.width, y);
  }
  if (typeof ctx.stroke === 'function') ctx.stroke();

  let symbols = 0;
  ctx.font = `${layout.symbolFontPx}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const cell of layout.cells) {
    if (!cell || cell.symbol === null) continue;
    ctx.fillStyle = contrastInk(cell.color);
    ctx.fillText(cell.symbol, cell.left + cell.size / 2, cell.top + cell.size / 2);
    symbols += 1;
  }

  if (typeof ctx.restore === 'function') ctx.restore();
  return { ok: true, rects: rects + 1, symbols };
}

function readDate(when) {
  if (when === undefined) return new Date();
  const date = when instanceof Date ? when : new Date(when);
  return Number.isNaN(date.getTime()) ? null : date;
}

const pad = (value) => String(value).padStart(2, '0');

// A stable, ASCII file name so it survives every operating system: the grid size plus the
// day it was exported. An unusable date simply drops the stamp instead of failing.
export function exportFileName(chart, when) {
  if (!isChart(chart)) return { ok: false, error: 'chart_invalid' };
  const date = readDate(when);
  const base = `${FILE_PREFIX}-${chart.width}x${chart.height}`;
  if (date === null) return { ok: true, fileName: `${base}.png` };
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return { ok: true, fileName: `${base}-${stamp}.png` };
}
