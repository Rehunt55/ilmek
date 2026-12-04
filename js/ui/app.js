// App shell: owns the DOM, asks js/core for routing decisions.
import { parseRoute, routeHref, pageHref, groupTools, pageTitle, TOOLS } from '../core/router.js';
import { aboutSectionKeys } from '../core/about.js';
import { privacySectionKeys } from '../core/privacy.js';
import { focusPlan, liveRegionAttributes } from '../core/a11y.js';
import { createLoader } from '../core/lazy.js';
import { init, t, apply, getLang, setLang, SUPPORTED } from '../i18n.js';

const app = document.getElementById('app');

// Tools with a finished screen live here. Each one is a dynamic import: opening the app
// loads the shell only, and a phone downloads a tool's code the first time it is used.
// The render/bind names are listed because a namespace import cannot be destructured by
// the compiler without pulling the module in.
const SCREEN_MODULES = Object.freeze({
  increase: { load: () => import('./increase.js'), render: 'renderIncreaseScreen', bind: 'bindIncreaseScreen' },
  decrease: { load: () => import('./decrease.js'), render: 'renderDecreaseScreen', bind: 'bindDecreaseScreen' },
  gauge: { load: () => import('./gauge.js'), render: 'renderGaugeScreen', bind: 'bindGaugeScreen' },
  scale: { load: () => import('./scale.js'), render: 'renderScaleScreen', bind: 'bindScaleScreen' },
  yarn: { load: () => import('./yarn.js'), render: 'renderYarnScreen', bind: 'bindYarnScreen' },
  motifs: { load: () => import('./motifs.js'), render: 'renderMotifsScreen', bind: 'bindMotifsScreen' },
  needles: { load: () => import('./needles.js'), render: 'renderNeedlesScreen', bind: 'bindNeedlesScreen' },
  'yarn-weights': { load: () => import('./yarn-weights.js'), render: 'renderYarnWeightsScreen', bind: 'bindYarnWeightsScreen' },
  duration: { load: () => import('./duration.js'), render: 'renderDurationScreen', bind: 'bindDurationScreen' },
  counter: { load: () => import('./counter.js'), render: 'renderCounterScreen', bind: 'bindCounterScreen' },
  amigurumi: { load: () => import('./amigurumi.js'), render: 'renderAmigurumiScreen', bind: 'bindAmigurumiScreen' },
  converter: { load: () => import('./translate.js'), render: 'renderTranslateScreen', bind: 'bindTranslateScreen' },
  checker: { load: () => import('./count-check.js'), render: 'renderCountCheckScreen', bind: 'bindCountCheckScreen' },
  chart: { load: () => import('./chart.js'), render: 'renderChartScreen', bind: 'bindChartScreen' },
});

const loadScreen = createLoader(
  Object.fromEntries(Object.entries(SCREEN_MODULES).map(([id, spec]) => [id, spec.load])),
);

// A module that loaded but does not carry the promised pair is treated like a failed load.
function screenFor(toolId, module) {
  const spec = SCREEN_MODULES[toolId];
  if (!spec) return null;
  const render = module[spec.render];
  const bind = module[spec.bind];
  return typeof render === 'function' && typeof bind === 'function' ? { render, bind } : null;
}

function toolCard(tool) {
  return `
    <a class="card" href="${routeHref(tool.id)}">
      <span class="card__icon" aria-hidden="true">${tool.icon}</span>
      <span class="card__title">${t(`tools.${tool.id}.title`)}</span>
      <span class="card__desc">${t(`tools.${tool.id}.desc`)}</span>
      ${tool.soon ? `<span class="badge">${t('common.soon')}</span>` : ''}
    </a>`;
}

function groupSection(tools, titleKey) {
  if (tools.length === 0) return '';
  const id = titleKey.replace(/\./g, '-');
  return `
    <section class="group" aria-labelledby="${id}">
      <h2 class="group__title" id="${id}">${t(titleKey)}</h2>
      <div class="cards">${tools.map(toolCard).join('')}</div>
    </section>`;
}

function betaBadge() {
  return `<p><span class="badge">${t('app.beta')}</span></p>`;
}

function renderHome() {
  const grouped = groupTools();
  return `
    <header class="hero">
      ${betaBadge()}
      <h1 class="hero__title">${t('home.title')}</h1>
      <p class="hero__intro">${t('home.intro')}</p>
    </header>
    ${groupSection(grouped.calculators, 'home.group.calculators')}
    ${groupSection(grouped.tools, 'home.group.tools')}`;
}

function toolHeader(toolId) {
  return `
    <a class="back" href="#/">← ${t('common.backHome')}</a>
    <header class="hero">
      <h1 class="hero__title">${t(`tools.${toolId}.title`)}</h1>
      <p class="hero__intro">${t(`tools.${toolId}.desc`)}</p>
    </header>`;
}

function renderTool(toolId, body = `<p class="note">${t('common.soon')}</p>`) {
  return `${toolHeader(toolId)}
    ${body}`;
}

function renderToolLoading(toolId) {
  return `${toolHeader(toolId)}
    <p class="note" ${liveRegionAttributes({ label: t('a11y.loading'), busy: true })}>${t('a11y.loading')}</p>`;
}

// The chunk may be missing (first visit offline). Say what happened and offer the button
// that tries again; the loader deliberately does not cache a failure.
function renderToolFailure(toolId) {
  return `${toolHeader(toolId)}
    <p class="note calc__error" ${liveRegionAttributes({ label: t('a11y.error'), live: 'assertive' })}>${t('common.loadError')}</p>
    <button class="button" type="button" data-action="retry-screen">${t('common.retry')}</button>`;
}

function renderPrivacyPage() {
  const sections = privacySectionKeys()
    .map(
      ({ id, title, body }) => `
      <section class="page__section" data-privacy-section="${id}">
        <h2 class="page__section-title">${t(title)}</h2>
        <p class="page__body">${t(body)}</p>
      </section>`,
    )
    .join('');
  return `
    <a class="back" href="#/">← ${t('common.backHome')}</a>
    <article class="page" data-page="privacy">
      <h1 class="hero__title">${t('page.privacy.title')}</h1>
      <p class="page__body">${t('page.privacy.body')}</p>
      ${sections}
    </article>`;
}

function renderAboutPage() {
  const sections = aboutSectionKeys()
    .map(
      ({ id, title, body }) => `
      <section class="page__section" data-about-section="${id}">
        <h2 class="page__section-title">${t(title)}</h2>
        <p class="page__body">${t(body)}</p>
      </section>`,
    )
    .join('');
  return `
    <a class="back" href="#/">← ${t('common.backHome')}</a>
    <article class="page" data-page="about">
      <h1 class="hero__title">${t('page.about.title')}</h1>
      ${betaBadge()}
      <p class="page__body">${t('page.about.body')}</p>
      ${sections}
    </article>`;
}

function renderPage(pageId) {
  if (pageId === 'about') return renderAboutPage();
  if (pageId === 'privacy') return renderPrivacyPage();
  return `
    <a class="back" href="#/">← ${t('common.backHome')}</a>
    <article class="page">
      <h1 class="hero__title">${t(`page.${pageId}.title`)}</h1>
      <p class="page__body">${t(`page.${pageId}.body`)}</p>
    </article>`;
}

function renderNotFound() {
  return `
    <article class="page">
      <h1 class="hero__title">${t('route.notFound.title')}</h1>
      <p class="page__body">${t('route.notFound.body')}</p>
      <a class="back" href="#/">← ${t('common.backHome')}</a>
    </article>`;
}

let lastHash = null;
let renderToken = 0;

async function render() {
  // The skip link points at the main landmark's id (#app), which is not a route: left alone
  // that hash would paint "not found" over the screen the user is reading (seen in a real
  // Chromium run, 2026-11-28). The browser has already moved focus to the landmark, so the
  // hash is ignored here; on a cold load it simply means home.
  if (location.hash === '#app' && lastHash !== null) return;
  // Every navigation takes a ticket. A dynamic import can finish after the user has moved
  // on; a stale ticket then stops that screen from painting over the current one.
  const token = ++renderToken;
  const route = parseRoute(location.hash === '#app' ? '' : location.hash);

  if (route.name === 'tool' && SCREEN_MODULES[route.toolId]) {
    app.innerHTML = renderToolLoading(route.toolId);
    const result = await loadScreen.load(route.toolId);
    if (token !== renderToken) return;
    const screen = result.ok ? screenFor(route.toolId, result.module) : null;
    if (!screen) {
      app.innerHTML = renderToolFailure(route.toolId);
    } else {
      app.innerHTML = renderTool(route.toolId, screen.render());
      screen.bind(app);
    }
  } else if (route.name === 'home') app.innerHTML = renderHome();
  else if (route.name === 'tool') app.innerHTML = renderTool(route.toolId);
  else if (route.name === 'page') app.innerHTML = renderPage(route.pageId);
  else app.innerHTML = renderNotFound();

  document.title = pageTitle(route, t);
  apply(app);
  updateCurrentNav(route);

  // Keyboard and screen reader users should land on the new screen, not stay on the link
  // they pressed. The decision lives in core so it can be tested without a browser.
  const plan = focusPlan(lastHash, location.hash);
  lastHash = location.hash;
  if (plan.move) app.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function updateCurrentNav(route = parseRoute(location.hash)) {
  for (const link of document.querySelectorAll('.site-header__nav a')) {
    if (
      (route.name === 'page' && link.dataset.page === route.pageId) ||
      (route.name === 'home' && link.dataset.page === 'home')
    ) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

function languageSelect() {
  const options = SUPPORTED.map(
    (lang) =>
      `<option value="${lang}"${lang === getLang() ? ' selected' : ''}>${t(`lang.${lang}`)}</option>`,
  ).join('');
  return `
    <label class="lang">
      <span class="lang__icon" aria-hidden="true">🌐</span>
      <span class="visually-hidden">${t('nav.language')}</span>
      <select class="lang__select">${options}</select>
    </label>`;
}

// A language change repaints the open screen from scratch, so anything the person had typed
// has to be carried over by hand; without it, switching the language silently threw the
// values away (seen in a real Chromium run, 2026-11-28).
// Calculator forms and the counter's add form keep their input in the fields themselves.
// The chart editor is left out: its grid (not the size fields) carries the work, and
// js/ui/chart.js keeps that draft itself.
const FIELD_SCOPE = '[data-calc] [name], [data-counter-add] [name]';

function snapshotFields() {
  const saved = [];
  const seen = new Map();
  for (const field of app.querySelectorAll(FIELD_SCOPE)) {
    const index = seen.get(field.name) ?? 0;
    seen.set(field.name, index + 1);
    saved.push({
      name: field.name,
      index,
      checkable: field.type === 'checkbox' || field.type === 'radio',
      picker: field.tagName === 'SELECT' || field.type === 'checkbox' || field.type === 'radio',
      value: field.value,
      checked: field.checked,
    });
  }
  return saved;
}

function restoreFields(saved) {
  const seen = new Map();
  const pickers = [];
  for (const field of app.querySelectorAll(FIELD_SCOPE)) {
    const index = seen.get(field.name) ?? 0;
    seen.set(field.name, index + 1);
    const entry = saved.find((item) => item.name === field.name && item.index === index);
    if (!entry) continue;
    if (entry.checkable) field.checked = entry.checked;
    else field.value = entry.value;
    if (entry.picker) pickers.push(field);
  }
  // Pickers can show or hide other fields (the amigurumi shape); let the screen catch up
  // only after every value is back in place.
  for (const field of pickers) field.dispatchEvent(new Event('change', { bubbles: true }));
}

async function onLanguageChange(event) {
  const select = event.target;
  const next = select.value;
  if (next === getLang()) return;
  select.disabled = true;
  const screen = lastHash;
  try {
    await setLang(next);
  } catch {
    // Nothing loaded, so nothing changed: keep the screen exactly as it is, results
    // included, and only put the menu back (seen in a real Chromium run: the repaint used
    // to wipe the calculation result even though the language never changed).
    select.value = getLang();
    select.disabled = false;
    select.focus();
    return;
  }
  const fields = snapshotFields();
  renderChrome();
  await render();
  // Moving on while the screen loads must not write the old values into the new screen.
  if (lastHash === screen) restoreFields(fields);
  document.querySelector('.lang__select')?.focus();
}

// Multiple ways (WCAG 2.4.5): every tool is reachable from the home cards and again from
// this directory, so a person who cannot use one of the two still gets to the tool. Both
// read the route from routeHref, so the directory can never drift from the cards.
function footerDirectory() {
  return `
    <nav class="site-footer__tools" aria-label="${t('nav.allTools')}">
      <h2 class="site-footer__title">${t('nav.allTools')}</h2>
      <ul class="site-footer__list">
        ${TOOLS.map((tool) => `<li class="site-footer__item"><a class="site-footer__link" href="${routeHref(tool.id)}">${t(`tools.${tool.id}.title`)}</a></li>`).join('')}
      </ul>
    </nav>
    <p class="site-footer__tagline">${t('app.tagline')}</p>`;
}

function renderChrome() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  header.innerHTML = `
    <a class="site-header__brand" href="#/">
      <span class="site-header__mark" aria-hidden="true">🧶</span>
      <span>${t('app.name')}</span>
    </a>
    <div class="site-header__side">
      <nav class="site-header__nav" aria-label="${t('nav.primary')}">
        <a href="#/" data-page="home">${t('nav.home')}</a>
        <a href="${pageHref('about')}" data-page="about">${t('nav.about')}</a>
        <a href="${pageHref('privacy')}" data-page="privacy">${t('nav.privacy')}</a>
      </nav>
      ${languageSelect()}
    </div>`;
  header.querySelector('.lang__select')?.addEventListener('change', onLanguageChange);
  const footer = document.querySelector('.site-footer');
  if (footer) footer.innerHTML = footerDirectory();
  apply(document);
  updateCurrentNav();
}

// Offline support is a bonus: if the browser refuses the worker (private mode,
// file://, old browser) the app keeps working without caching.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.register('sw.js', { type: 'module' }).catch(() => {});
  } catch {
    // Registration is best effort; nothing user-visible depends on it.
  }
}

// With no dictionary at all (the English base file itself is unreachable) there is nothing
// to render with, so the shell's static fallback says what happened and offers a reload.
// It is revealed, never rebuilt: its words are already in index.html, in English. Moving it
// into the app region keeps the message at the top of the page instead of under empty space.
function showBootError() {
  const box = document.querySelector('.boot-error');
  if (!box) return;
  document.documentElement.lang = 'en';
  document.querySelector('#app')?.append(box);
  box.hidden = false;
  const retry = box.querySelector('button');
  retry?.addEventListener('click', () => location.reload());
  retry?.focus();
}

async function start() {
  try {
    await init();
  } catch {
    showBootError();
    return;
  }
  renderChrome();
  render();
  window.addEventListener('hashchange', render);
  // One delegated listener survives every re-render of the app area.
  app.addEventListener('click', (event) => {
    if (event.target.closest?.('[data-action="retry-screen"]')) render();
  });
  registerServiceWorker();
}

start();
