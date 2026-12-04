// Accessibility helpers with no DOM inside: WCAG contrast maths and the decision of where
// focus should land after a route change. Pure functions, so Node tests cover them fully
// and the browser only has to call them.

export const MIN_CONTRAST = Object.freeze({ normal: 4.5, large: 3 });

// The foreground/background pairs the interface actually paints. Kept here (not in the
// test) so a screen that adds a new pairing can extend the list in one place.
export const THEME_PAIRS = Object.freeze([
  Object.freeze(['text', 'bg']),
  Object.freeze(['text', 'surface']),
  Object.freeze(['text', 'surface-soft']),
  Object.freeze(['text', 'accent-soft']),
  Object.freeze(['muted', 'bg']),
  Object.freeze(['muted', 'surface']),
  Object.freeze(['muted', 'surface-soft']),
  Object.freeze(['accent', 'bg']),
  Object.freeze(['accent', 'surface']),
  Object.freeze(['on-accent', 'accent']),
]);

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

// "#FFF", "fff" and "  #1A1614 " are all readable; anything else is null, never a throw.
export function parseColor(value) {
  if (typeof value !== 'string') return null;
  const match = HEX.exec(value.trim());
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) hex = [...hex].map((digit) => digit + digit).join('');
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

function channelLuminance(channel) {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(value) {
  const color = parseColor(value);
  if (!color) return null;
  return (
    0.2126 * channelLuminance(color.r) +
    0.7152 * channelLuminance(color.g) +
    0.0722 * channelLuminance(color.b)
  );
}

export function contrastRatio(a, b) {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  if (first === null || second === null) return null;
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsContrast(a, b, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const required = opts.large ? MIN_CONTRAST.large : MIN_CONTRAST.normal;
  const ratio = contrastRatio(a, b);
  return ratio !== null && ratio + 1e-9 >= required;
}

// A theme is a flat map of token name → hex ("text", "bg", "on-accent"...). Returns one
// entry per pair that is missing a token ("missing"), unreadable ("invalid") or too close
// ("low"), so the caller can name the exact pair in a failure message.
export function themeContrastProblems(theme, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const required = opts.large ? MIN_CONTRAST.large : MIN_CONTRAST.normal;
  const problems = [];
  const tokens = theme && typeof theme === 'object' ? theme : {};
  for (const [fg, bg] of THEME_PAIRS) {
    if (typeof tokens[fg] !== 'string' || typeof tokens[bg] !== 'string') {
      problems.push({ fg, bg, ratio: null, required, reason: 'missing' });
      continue;
    }
    const ratio = contrastRatio(tokens[fg], tokens[bg]);
    if (ratio === null) {
      problems.push({ fg, bg, ratio: null, required, reason: 'invalid' });
      continue;
    }
    if (ratio + 1e-9 < required) {
      problems.push({ fg, bg, ratio, required, reason: 'low' });
    }
  }
  return problems;
}

// Where the keyboard should be after the router draws a new screen. First paint stays
// where the browser put it; a language switch re-renders the same hash and must not steal
// focus back from the language menu.
export function focusPlan(previousHash, nextHash) {
  if (typeof nextHash !== 'string' || nextHash === '') return { move: false, target: null };
  if (typeof previousHash !== 'string' || previousHash === nextHash) {
    return { move: false, target: null };
  }
  return { move: true, target: 'main' };
}

const ATTRIBUTE_ESCAPES = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

function escapeAttribute(value) {
  return String(value).replace(/[&<>"']/g, (char) => ATTRIBUTE_ESCAPES[char]);
}

// Attributes for a region whose text changes after a form submit. Screen readers hear a
// polite status once the whole new result is in place; an assertive alert interrupts for
// errors, which is what a person waiting on a wrong answer wants. Every result region is
// named (`aria-label` from the interface language) so it can be understood when reached
// out of context, and escaping keeps a label from ending the attribute early.
// `busy: true` marks a region that is waiting on a fetch; it is never written as "false"
// because an absent value means "not busy" to assistive technology.
export function liveRegionAttributes(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const assertive = opts.live === 'assertive';
  const attributes = [
    assertive ? 'role="alert"' : 'role="status"',
    `aria-live="${assertive ? 'assertive' : 'polite'}"`,
  ];
  if (opts.atomic !== false) attributes.push('aria-atomic="true"');
  if (opts.busy === true) attributes.push('aria-busy="true"');
  if (typeof opts.label === 'string' && opts.label.trim() !== '') {
    attributes.push(`aria-label="${escapeAttribute(opts.label.trim())}"`);
  }
  return attributes.join(' ');
}

// The busy flag a live region carries while it waits on a fetch. `true` means the region
// is still filling and assistive technology should hold its announcement; everything else
// (false, a missing argument, the string "true") means done. A done region loses the
// attribute instead of receiving "false", because an absent value already says "not busy"
// and a stray "false" would be read as present. The caller writes the returned name/value
// and removes the attribute when the value is null.
export function busyAttribute(busy) {
  return { name: 'aria-busy', value: busy === true ? 'true' : null };
}

// Arrow keys inside the chart grid. The grid is a two-dimensional table of buttons, so
// Tab alone would force a keyboard user through every cell; arrows move focus one cell at
// a time and stop at the edge instead of wrapping (wrapping loses the sense of place).
export const GRID_STEPS = Object.freeze({
  ArrowLeft: Object.freeze([-1, 0]),
  ArrowRight: Object.freeze([1, 0]),
  ArrowUp: Object.freeze([0, -1]),
  ArrowDown: Object.freeze([0, 1]),
});

// Returns the cell the arrow key leads to. `moved` is false at an edge, where the position
// stays put; the caller still swallows the key so the page does not scroll. A key pressed
// with any modifier (`options.modified === true`) is not a grid key at all: those
// combinations belong to the browser (Alt+Left is back, Ctrl+ArrowUp a system shortcut).
// Bad positions, bounds or keys come back as an error code instead of a throw.
export function gridMove(position, key, bounds, options = {}) {
  if (
    !position ||
    typeof position !== 'object' ||
    !Number.isInteger(position.x) ||
    !Number.isInteger(position.y)
  ) {
    return { ok: false, error: 'position_invalid' };
  }
  if (
    !bounds ||
    typeof bounds !== 'object' ||
    !Number.isInteger(bounds.width) ||
    !Number.isInteger(bounds.height) ||
    bounds.width < 1 ||
    bounds.height < 1
  ) {
    return { ok: false, error: 'bounds_invalid' };
  }
  if (
    position.x < 0 ||
    position.x >= bounds.width ||
    position.y < 0 ||
    position.y >= bounds.height
  ) {
    return { ok: false, error: 'position_invalid' };
  }
  if (options && typeof options === 'object' && options.modified === true) {
    return { ok: false, error: 'key_unused' };
  }
  const step = GRID_STEPS[key];
  if (!step) return { ok: false, error: 'key_invalid' };
  const x = Math.min(bounds.width - 1, Math.max(0, position.x + step[0]));
  const y = Math.min(bounds.height - 1, Math.max(0, position.y + step[1]));
  return { ok: true, moved: x !== position.x || y !== position.y, x, y };
}
