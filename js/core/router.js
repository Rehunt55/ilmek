// Routing is pure: no DOM, no browser APIs. The UI layer feeds window.location.hash in
// and gets a plain route object back.

export const TOOLS = Object.freeze([
  { id: 'increase', icon: '＋', group: 'calculators', soon: false },
  { id: 'decrease', icon: '－', group: 'calculators', soon: false },
  { id: 'gauge', icon: '📐', group: 'calculators', soon: false },
  { id: 'scale', icon: '📏', group: 'calculators', soon: false },
  { id: 'yarn', icon: '🧶', group: 'calculators', soon: false },
  { id: 'motifs', icon: '🟦', group: 'calculators', soon: false },
  { id: 'needles', icon: '🪡', group: 'calculators', soon: false },
  { id: 'yarn-weights', icon: '🧵', group: 'calculators', soon: false },
  { id: 'duration', icon: '⏳', group: 'calculators', soon: false },
  { id: 'counter', icon: '🔢', group: 'tools', soon: false },
  { id: 'amigurumi', icon: '🧸', group: 'tools', soon: false },
  { id: 'converter', icon: '🔤', group: 'tools', soon: false },
  { id: 'checker', icon: '✅', group: 'tools', soon: false },
  { id: 'chart', icon: '🎨', group: 'tools', soon: false },
]);

export const PAGES = Object.freeze([
  { id: 'about' },
  { id: 'privacy' },
]);

const toolIds = new Set(TOOLS.map((tool) => tool.id));
const pageIds = new Set(PAGES.map((page) => page.id));

export function isValidTool(id) {
  return typeof id === 'string' && toolIds.has(id);
}

export function isValidPage(id) {
  return typeof id === 'string' && pageIds.has(id);
}

// Accepts "#/gauge", "##/gauge", "/gauge", "gauge", "#/gauge/" and anything with a query string.
export function parseRoute(hash) {
  if (typeof hash !== 'string') {
    return { name: 'home', toolId: null, pageId: null };
  }
  let raw = hash.trim().replace(/^#+/, '');
  raw = raw.split('?')[0];
  raw = raw.replace(/^\/+/, '').replace(/\/+$/, '');

  if (raw === '') {
    return { name: 'home', toolId: null, pageId: null };
  }
  if (isValidTool(raw)) {
    return { name: 'tool', toolId: raw, pageId: null };
  }
  if (isValidPage(raw)) {
    return { name: 'page', toolId: null, pageId: raw };
  }
  return { name: 'notFound', toolId: null, pageId: null };
}

export function routeHref(toolId) {
  if (!isValidTool(toolId)) {
    throw new Error(`Unknown tool id: ${String(toolId)}`);
  }
  return `#/${toolId}`;
}

// The i18n key that names a route. Keeping this decision in core means the tab title and
// the visible heading cannot drift apart, and an unknown route can never borrow a real
// route's name.
export function titleKey(route) {
  if (!route || typeof route !== 'object') return 'app.name';
  if (route.name === 'tool') {
    return isValidTool(route.toolId) ? `tools.${route.toolId}.title` : 'route.notFound.title';
  }
  if (route.name === 'page') {
    return isValidPage(route.pageId) ? `page.${route.pageId}.title` : 'route.notFound.title';
  }
  if (route.name === 'notFound') return 'route.notFound.title';
  return 'app.name';
}

const TITLE_SEPARATOR = ' · ';

// The document title, built from the route alone. translate is injected so core stays free
// of the browser and of the dictionary loader; a missing name degrades to the app name
// instead of leaving a dangling separator.
export function pageTitle(route, translate) {
  if (typeof translate !== 'function') return '';
  const own = String(translate(titleKey(route)) ?? '').trim();
  const appName = String(translate('app.name') ?? '').trim();
  if (own === '') return appName;
  if (appName === '') return own;
  return `${own}${TITLE_SEPARATOR}${appName}`;
}

export function pageHref(pageId) {
  if (!isValidPage(pageId)) {
    throw new Error(`Unknown page id: ${String(pageId)}`);
  }
  return `#/${pageId}`;
}

// Groups the registry for the home screen without leaking UI concerns into the registry.
export function groupTools(tools = TOOLS) {
  const groups = { calculators: [], tools: [] };
  if (!Array.isArray(tools)) return groups;
  for (const tool of tools) {
    if (tool == null) continue;
    const bucket = groups[tool.group] ?? (groups[tool.group] = []);
    bucket.push(tool);
  }
  return groups;
}
