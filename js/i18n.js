// Interface text loader. No framework, no build step.
// Every visible string lives in data/i18n/<lang>.json; English is the fallback.

export const SUPPORTED = Object.freeze(['tr', 'en', 'es', 'pt-BR', 'ru', 'de', 'fr', 'it', 'pl', 'nl', 'uk', 'ja']);
export const DEFAULT_LANG = 'en';
const STORAGE_KEY = 'ilmek.lang';

let current = null;
let base = {};
let messages = {};
const listeners = new Set();

function readStoredLang() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredLang(lang) {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Private mode or a full quota: the UI simply forgets the choice next time.
  }
}

// "pt-BR" → "pt-br", "tr-TR" → "tr"; falls back to English for anything we do not have yet.
export function resolveLang(browserLanguage) {
  if (typeof browserLanguage !== 'string') return DEFAULT_LANG;
  const tag = browserLanguage.trim().toLowerCase().replace('_', '-');
  if (tag === '') return DEFAULT_LANG;
  const exact = SUPPORTED.find((lang) => lang.toLowerCase() === tag);
  if (exact) return exact;
  const short = tag.split('-')[0];
  return SUPPORTED.find((lang) => lang.toLowerCase() === short) ?? DEFAULT_LANG;
}

export function getLang() {
  return current ?? DEFAULT_LANG;
}

async function fetchMessages(lang) {
  const response = await fetch(`data/i18n/${lang}.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Missing language file: ${lang}`);
  return response.json();
}

export async function init() {
  base = await fetchMessages(DEFAULT_LANG);
  const wanted = readStoredLang() ?? resolveLang(navigator.language);
  const lang = SUPPORTED.includes(wanted) ? wanted : DEFAULT_LANG;
  current = lang;
  if (lang !== DEFAULT_LANG) {
    try {
      messages = await fetchMessages(lang);
    } catch {
      messages = {};
      current = DEFAULT_LANG;
    }
  } else {
    messages = base;
  }
  document.documentElement.lang = current;
  return current;
}

export function t(key, vars) {
  const template = messages[key] ?? base[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : whole,
  );
}

export function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Loads the new language first and only then remembers it, so a failed fetch leaves the
// interface (and the stored choice) exactly as they were.
export async function setLang(lang) {
  if (!SUPPORTED.includes(lang)) return getLang();
  const next = lang === DEFAULT_LANG ? base : await fetchMessages(lang);
  messages = next;
  current = lang;
  writeStoredLang(lang);
  document.documentElement.lang = current;
  for (const listener of listeners) listener(current);
  return current;
}

// Fills elements that carry data-i18n / data-i18n-placeholder / data-i18n-title.
export function apply(root = document) {
  for (const node of root.querySelectorAll('[data-i18n]')) {
    node.textContent = t(node.dataset.i18n);
  }
  for (const node of root.querySelectorAll('[data-i18n-placeholder]')) {
    node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder));
  }
  for (const node of root.querySelectorAll('[data-i18n-title]')) {
    node.setAttribute('title', t(node.dataset.i18nTitle));
  }
}
