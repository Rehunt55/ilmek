// Mobile layout rules with no DOM inside: CSS lengths, finger targets and input font
// sizes. The visual part necessarily lives in css/main.css; these helpers make the
// numbers measurable so tests/mobile-css.test.js can audit the real stylesheet instead
// of trusting a comment. Nothing here throws on bad input.

export const MIN_TOUCH_PX = 44; // WCAG 2.5.5: a finger target is 44 × 44 CSS px
export const MIN_INPUT_FONT_PX = 16; // below this iOS zooms the page when a field is focused
export const CSS_ROOT_PX = 16; // 1rem in this project (the browser default)
export const NARROW_MAX_REM = 30; // phones in portrait: up to 30rem = 480px
export const SMALL_SCREEN_PX = NARROW_MAX_REM * CSS_ROOT_PX;

const LENGTH = /^(-?\d+(?:[.,]\d+)?)\s*(px|rem|em)?$/i;

function positiveNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

// A CSS length in pixels, or null when it is not one. rem/em are resolved against the
// root size the caller names. "2,75rem" is accepted because the interface uses Turkish
// decimal commas; a bare number is only valid as zero (CSS agrees).
export function parseLength(value, rootPx = CSS_ROOT_PX) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value !== 'string') return null;
  const match = LENGTH.exec(value.trim());
  if (!match) return null;
  const number = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(number) || number < 0) return null;
  const unit = match[2] ? match[2].toLowerCase() : null;
  if (!unit) return number === 0 ? 0 : null;
  if (unit === 'px') return number;
  if (typeof rootPx !== 'number' || !Number.isFinite(rootPx) || rootPx <= 0) return null;
  return number * rootPx;
}

function measurer(minimum) {
  return (value, options = {}) => {
    const opts = options && typeof options === 'object' ? options : {};
    const minPx = positiveNumber(opts.minPx, minimum);
    const missing =
      value === undefined ||
      value === null ||
      (typeof value === 'string' && value.trim() === '');
    if (missing) return { ok: false, px: null, minPx, reason: 'missing' };
    const px = parseLength(value, opts.rootPx);
    if (px === null) return { ok: false, px: null, minPx, reason: 'invalid' };
    if (px + 1e-9 < minPx) return { ok: false, px, minPx, reason: 'small' };
    return { ok: true, px, minPx, reason: null };
  };
}

// {ok, px, minPx, reason} where reason is 'missing' (nothing declared), 'invalid' (not
// a length) or 'small' (below 44px). `options.minPx` and `options.rootPx` override the
// defaults; a garbage option value falls back instead of throwing.
export const touchTargetStatus = measurer(MIN_TOUCH_PX);

// Same shape for form text: anything below 16px makes a phone zoom on focus, which
// throws the layout off just as the user starts typing.
export const inputFontStatus = measurer(MIN_INPUT_FONT_PX);

// Audits a list of {selector, kind, minHeight, fontSize} rules. kind is 'control'
// (buttons, links, selects), 'input' (text fields) or 'text' (default; not judged).
// Returns one problem per violation, so a failure names the exact selector:
//   {selector, field: 'minHeight' | 'fontSize', reason, px, minPx}
// A malformed list comes back as rules_invalid and malformed entries as rule_invalid.
export function layoutProblems(rules, options = {}) {
  if (!Array.isArray(rules)) {
    return [{ selector: '', field: 'rules', reason: 'rules_invalid' }];
  }
  const problems = [];
  for (const rule of rules) {
    if (
      !rule ||
      typeof rule !== 'object' ||
      typeof rule.selector !== 'string' ||
      rule.selector.trim() === ''
    ) {
      problems.push({ selector: '', field: 'rule', reason: 'rule_invalid' });
      continue;
    }
    const kind = rule.kind === 'control' || rule.kind === 'input' ? rule.kind : 'text';
    if (kind === 'control') {
      const status = touchTargetStatus(rule.minHeight, options);
      if (!status.ok) {
        problems.push({
          selector: rule.selector,
          field: 'minHeight',
          reason: `touch_${status.reason}`,
          px: status.px,
          minPx: status.minPx,
        });
      }
    }
    // Only text fields make iOS zoom on focus; buttons and links keep their own type.
    if (kind === 'input') {
      const status = inputFontStatus(rule.fontSize, options);
      if (!status.ok) {
        problems.push({
          selector: rule.selector,
          field: 'fontSize',
          reason: `font_${status.reason}`,
          px: status.px,
          minPx: status.minPx,
        });
      }
    }
  }
  return problems;
}
