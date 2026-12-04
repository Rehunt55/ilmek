// The privacy page makes a fixed set of promises. The list lives in core so the screen,
// the tests and the translator notes all read the same order; the wording itself lives in
// data/i18n/*.json so it can be translated like every other interface string.

export const PRIVACY_SECTIONS = Object.freeze([
  'storage',
  'nocollect',
  'offline',
  'thirdparty',
  'control',
]);

// Returns [{id, title, body}] where title/body are i18n keys, in display order.
export function privacySectionKeys(prefix = 'page.privacy') {
  const root = String(prefix);
  return PRIVACY_SECTIONS.map((id) => ({
    id,
    title: `${root}.${id}.title`,
    body: `${root}.${id}.body`,
  }));
}

// Flat list of every key the privacy page needs, useful for integrity tests.
export function privacyKeys(prefix = 'page.privacy') {
  const keys = [];
  for (const section of privacySectionKeys(prefix)) {
    keys.push(section.title, section.body);
  }
  return keys;
}

// Missing, empty and non-string values are all problems; a complete dictionary returns [].
export function missingPrivacyKeys(texts) {
  if (!texts || typeof texts !== 'object') return privacyKeys();
  return privacyKeys().filter((key) => typeof texts[key] !== 'string' || texts[key].trim() === '');
}

export function isKnownPrivacySection(id) {
  return typeof id === 'string' && PRIVACY_SECTIONS.includes(id);
}
