// Row counter screen. The DOM lives here; every list operation comes from
// js/core/counter.js and every visible string from data/i18n.
//
// Counters are stored in localStorage under "ilmek.counters". Storage can be missing,
// full or blocked (private mode, file://), so both reads and writes sit inside try/catch
// and a failed write never interrupts the count on screen.
import {
  MAX_COUNTERS,
  MAX_NAME_LENGTH,
  activeCounterId,
  addCounter,
  counterAnnouncement,
  counterKeyPlan,
  decrementCounter,
  incrementCounter,
  parseCounters,
  removeCounter,
  renameCounter,
  resetCounter,
  serializeCounters,
  usableCounters,
} from '../core/counter.js';
import { liveRegionAttributes } from '../core/a11y.js';
import { t } from '../i18n.js';

const STORAGE_KEY = 'ilmek.counters';
const ACTIVE_KEY = 'ilmek.counter.last';

const ERROR_KEYS = Object.freeze({
  too_many_counters: 'tools.counter.error.tooMany',
  count_too_large: 'tools.counter.error.tooLarge',
  storage_invalid: 'tools.counter.error.storage',
});

function loadCounters() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return { counters: [], error: 'storage_invalid' };
  }
  const parsed = parseCounters(raw);
  return { counters: parsed.counters ?? [], error: parsed.ok ? null : 'storage_invalid' };
}

// Returns false when the browser refused the write, so the screen can say the count will
// not survive a reload.
function saveCounters(counters) {
  try {
    localStorage.setItem(STORAGE_KEY, serializeCounters(counters));
    return true;
  } catch {
    return false;
  }
}

// The last counter the user worked on. Remembering it is a convenience only: a missing,
// blocked or full storage must never stop the counting, so both sides swallow errors.
function loadLastActive() {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

function saveLastActive(id) {
  try {
    if (typeof id === 'string' && id !== '') localStorage.setItem(ACTIVE_KEY, id);
    else localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // The badge is simply missing next time; the counters themselves are unaffected.
  }
}

const escapeHtml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export function renderCounterScreen() {
  return `
    <form class="calc" data-counter-add novalidate>
      <div class="calc__fields">
        <label class="field">
          <span class="field__label">${t('tools.counter.form.name')}</span>
          <input class="field__input" name="name" type="text" maxlength="${MAX_NAME_LENGTH}"
                 aria-describedby="counter-status" autocomplete="off" spellcheck="false"
                 placeholder="${escapeHtml(t('tools.counter.namePlaceholder', { number: 1 }))}">
          <span class="field__hint">${t('tools.counter.form.nameHint')}</span>
        </label>
      </div>
      <button class="button" type="submit">${t('tools.counter.form.add')}</button>
      <div class="calc__result" id="counter-status" data-counter-status ${liveRegionAttributes({
        label: t('a11y.result'),
      })}></div>
    </form>
    <div class="counter-list" data-counters></div>
    <p class="note counter__hint" data-counter-key-hint>${t('tools.counter.keyboard.hint')}</p>
    <dl class="shortcuts" data-shortcuts>
      <dt><kbd class="shortcuts__key">ArrowUp</kbd></dt>
      <dd data-shortcut="ArrowUp" data-action="increment" data-i18n="tools.counter.shortcut.increment">${t('tools.counter.shortcut.increment')}</dd>
      <dt><kbd class="shortcuts__key">ArrowDown</kbd></dt>
      <dd data-shortcut="ArrowDown" data-action="decrement" data-i18n="tools.counter.shortcut.decrement">${t('tools.counter.shortcut.decrement')}</dd>
    </dl>
    <details class="how">
      <summary>${t('tools.counter.how.title')}</summary>
      <p>${t('tools.counter.how.body')}</p>
    </details>`;
}

function counterName(counter, index) {
  return counter.name === ''
    ? t('tools.counter.namePlaceholder', { number: index + 1 })
    : counter.name;
}

// One sentence for the whole card: name, count and -- for the last used counter -- that
// state. The core composes it; every word comes from the interface language.
function announcementOf(counter, index, active) {
  return counterAnnouncement(counter, {
    index,
    active,
    placeholder: t('tools.counter.namePlaceholder'),
    pattern: t('tools.counter.announce'),
    activeSuffix: `, ${t('tools.counter.active')}`,
  }).label;
}

export function renderCounterCard(counter, index, activeId = null) {
  const name = escapeHtml(counter.name);
  const label = escapeHtml(counterName(counter, index));
  const active = typeof activeId === 'string' && counter.id === activeId;
  return `
    <article class="counter${active ? ' counter--active' : ''}"${active ? ' data-active="true"' : ''}
             aria-label="${label}"
             data-id="${escapeHtml(counter.id)}">
      <div class="counter__head">
        <label class="counter__name-label">
          <span class="visually-hidden">${t('tools.counter.action.rename')}</span>
          <input class="counter__name" name="name" type="text" value="${name}"
                 maxlength="${MAX_NAME_LENGTH}" autocomplete="off" spellcheck="false"
                 placeholder="${escapeHtml(t('tools.counter.namePlaceholder', { number: index + 1 }))}"
                 data-action="rename">
        </label>
        <span class="counter__count" data-count ${liveRegionAttributes({
          label: announcementOf(counter, index, active),
        })}>${counter.count}</span>
        <span class="counter__badge" data-badge="${escapeHtml(t('tools.counter.active'))}"${active ? '' : ' hidden'}></span>
      </div>
      <div class="counter__actions">
        <button type="button" class="counter__step" data-action="decrement"
                aria-label="${escapeHtml(
                  t('tools.counter.action.decrement', { name: label }),
                )}">−</button>
        <button type="button" class="counter__step" data-action="increment"
                aria-label="${escapeHtml(
                  t('tools.counter.action.increment', { name: label }),
                )}">＋</button>
        <button type="button" class="counter__link" data-action="reset">${t(
          'tools.counter.action.reset',
        )}</button>
        <button type="button" class="counter__link" data-action="remove">${t(
          'tools.counter.action.remove',
        )}</button>
      </div>
    </article>`;
}

export function bindCounterScreen(root) {
  const addForm = root?.querySelector('[data-counter-add]');
  const list = root?.querySelector('[data-counters]');
  if (!addForm || !list) return;

  const status = addForm.querySelector('[data-counter-status]');
  const nameField = addForm.elements.namedItem('name');

  let counters = [];
  let activeId = null;
  let saveBroken = false;

  function showError(error, extra = {}) {
    if (!status) return;
    const key = ERROR_KEYS[error] ?? 'tools.counter.error.generic';
    status.innerHTML = `<p class="calc__error" ${liveRegionAttributes({
      label: t('a11y.error'),
      live: 'assertive',
    })}>${t(key, {
      max: MAX_COUNTERS,
      ...extra,
    })}</p>`;
  }

  function showSavedMessage(key) {
    if (!status) return;
    if (saveBroken) {
      status.innerHTML = `<p class="calc__error" ${liveRegionAttributes({
        label: t('a11y.error'),
        live: 'assertive',
      })}>${t('tools.counter.error.save')}</p>`;
      return;
    }
    status.innerHTML = `<p class="calc__hint">${t(key)}</p>`;
  }

  // Every change goes through here: the core returns a new list or a reason.
  function apply(result, messageKey, focus) {
    if (!result.ok) {
      showError(result.error, result);
      return;
    }
    counters = result.counters;
    const nextId = focus?.id ?? result.counter?.id ?? activeId;
    activeId = activeCounterId(counters, nextId);
    saveLastActive(activeId);
    saveBroken = !saveCounters(counters);
    draw();
    // A failed write must be announced even when the action has no confirmation of its own.
    if (messageKey || saveBroken) showSavedMessage(messageKey);
    // A write that worked proves storage is usable again, so no old error may stay on screen.
    else if (status) status.innerHTML = '';
    if (focus) {
      list
        .querySelector(`[data-id="${CSS.escape(focus.id)}"] [data-action="${focus.action}"]`)
        ?.focus();
    }
  }

  // The count changes on every tap, so the card element and its live region must survive
  // the update. Only the text, the announcement and the active state are written; a card
  // is created once when it is added and removed when it is deleted.
  function updateCard(card, counter, index) {
    const active = counter.id === activeId;
    const nameField = card.querySelector('input[data-action="rename"]');
    if (nameField && nameField.value !== counter.name) nameField.value = counter.name;
    // Removing a card shifts the rest; an empty name must fall back to its new number.
    if (nameField) {
      nameField.setAttribute('placeholder', t('tools.counter.namePlaceholder', { number: index + 1 }));
    }

    // A rename must not leave the card and its step buttons announcing the old name.
    const label = counterName(counter, index);
    card.setAttribute('aria-label', label);
    card
      .querySelector('[data-action="increment"]')
      ?.setAttribute('aria-label', t('tools.counter.action.increment', { name: label }));
    card
      .querySelector('[data-action="decrement"]')
      ?.setAttribute('aria-label', t('tools.counter.action.decrement', { name: label }));

    const count = card.querySelector('[data-count]');
    if (count) {
      const text = String(counter.count);
      if (count.textContent !== text) count.textContent = String(counter.count);
      count.setAttribute('aria-label', announcementOf(counter, index, active));
    }

    card.classList.toggle('counter--active', active);
    if (active) card.setAttribute('data-active', 'true');
    else card.removeAttribute('data-active');
    const badge = card.querySelector('[data-badge]');
    if (badge) badge.hidden = !active;
  }

  function draw() {
    if (counters.length === 0) {
      list.innerHTML = `<p class="note" data-counter-empty>${t('tools.counter.list.empty')}</p>`;
      return;
    }
    list.querySelector('[data-counter-empty]')?.remove();

    const existing = new Map();
    for (const card of list.querySelectorAll('[data-id]')) existing.set(card.dataset.id, card);

    counters.forEach((counter, index) => {
      let card = existing.get(counter.id);
      if (card) existing.delete(counter.id);
      else {
        list.insertAdjacentHTML('beforeend', renderCounterCard(counter, index, activeId));
        card = list.lastElementChild;
      }
      updateCard(card, counter, index);
    });

    for (const stale of existing.values()) stale.remove();
  }

  const restored = loadCounters();
  counters = usableCounters(restored.counters);
  activeId = activeCounterId(counters, loadLastActive());
  saveLastActive(activeId);
  draw();
  // On a long list the last counter can sit below the fold; bring it into view without
  // stealing focus or scrolling when it is already visible.
  const activeCard = list.querySelector('[data-active="true"]');
  if (activeCard && typeof activeCard.scrollIntoView === 'function') {
    activeCard.scrollIntoView({ block: 'nearest' });
  }
  if (restored.error) showError(restored.error);

  addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = nameField?.value ?? '';
    const result = addCounter(counters, { name });
    apply(result, 'tools.counter.result.added', { id: result.counter?.id, action: 'increment' });
    if (result.ok && nameField) nameField.value = '';
  });

  list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    const card = button?.closest('[data-id]');
    if (!button || !card || button.tagName !== 'BUTTON') return;

    const id = card.dataset.id;
    const action = button.dataset.action;
    if (!counters.some((counter) => counter.id === id)) return;

    if (action === 'increment') {
      apply(incrementCounter(counters, id), null, { id, action });
    } else if (action === 'decrement') {
      apply(decrementCounter(counters, id), null, { id, action });
    } else if (action === 'reset') {
      apply(resetCounter(counters, id), null, { id, action: 'reset' });
    } else if (action === 'remove') {
      apply(removeCounter(counters, id), 'tools.counter.result.removed');
    }
  });

  // With a + or − button focused, the up and down arrows count too. Only those two keys
  // are claimed; modifier combinations (Ctrl, Cmd, Alt, Shift) stay with the browser so
  // copy, menu and selection shortcuts keep working. The cards stay in place, and focus is
  // put back on the same button after the in-place update.
  list.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const button = event.target.closest(
      'button[data-action="increment"], button[data-action="decrement"]',
    );
    const card = button?.closest('[data-id]');
    if (!button || !card) return;

    const plan = counterKeyPlan(event.key);
    if (!plan.ok) return;

    const id = card.dataset.id;
    if (!counters.some((counter) => counter.id === id)) return;
    event.preventDefault();

    const result =
      plan.action === 'increment'
        ? incrementCounter(counters, id, plan.step ?? undefined)
        : decrementCounter(counters, id, plan.step ?? undefined);
    apply(result, null, { id, action: button.dataset.action });
  });

  list.addEventListener('change', (event) => {
    const input = event.target.closest('input[data-action="rename"]');
    const card = input?.closest('[data-id]');
    if (!input || !card) return;
    if (!counters.some((counter) => counter.id === card.dataset.id)) return;
    apply(renameCounter(counters, card.dataset.id, input.value), 'tools.counter.result.renamed', {
      id: card.dataset.id,
      action: 'rename',
    });
  });
}
