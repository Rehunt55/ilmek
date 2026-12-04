// The About page explains what İlmek is and is honest about one weak spot: the stitch
// dictionary was written by a software agent and no person has checked it yet. The section
// list lives in core so the screen and the tests read the same order; the wording lives in
// data/i18n/*.json so it is translated like every other interface string.

export const ABOUT_SECTIONS = Object.freeze(['terms']);

// Returns [{id, title, body}] where title/body are i18n keys, in display order.
export function aboutSectionKeys(prefix = 'page.about') {
  const root = String(prefix);
  return ABOUT_SECTIONS.map((id) => ({
    id,
    title: `${root}.${id}.title`,
    body: `${root}.${id}.body`,
  }));
}

// Flat list of every key the About page needs: page title, intro and each section.
export function aboutKeys(prefix = 'page.about') {
  const root = String(prefix);
  const keys = [`${root}.title`, `${root}.body`];
  for (const section of aboutSectionKeys(root)) {
    keys.push(section.title, section.body);
  }
  return keys;
}

// Missing, empty and non-string values are all problems; a complete dictionary returns [].
export function missingAboutKeys(texts, prefix = 'page.about') {
  const keys = aboutKeys(prefix);
  if (!texts || typeof texts !== 'object') return keys;
  return keys.filter((key) => typeof texts[key] !== 'string' || texts[key].trim() === '');
}

export function isKnownAboutSection(id) {
  return typeof id === 'string' && ABOUT_SECTIONS.includes(id);
}
