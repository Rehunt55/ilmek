// Row counters. Pure: no DOM, no localStorage, no browser APIs and no translated text.
// Every function takes a list of counters and returns a new list, so the UI can keep the
// previous state if something goes wrong.
//
// A counter record is `{ id, name, count, step }`:
//   id    a non-empty string, generated outside the core (newCounterId is a helper)
//   name  free text, may be empty ("unnamed"), at most MAX_NAME_LENGTH characters
//   count a whole number from 0 to MAX_COUNT; a row counter never goes negative
//   step  how much one tap adds or removes, a whole number from 1 to MAX_COUNT
//
// Storage helpers live here too (parseCounters/serializeCounters) because reading back a
// half-written localStorage value must never crash the application.

export const MAX_COUNT = 1000000;
export const MAX_COUNTERS = 100;
export const MAX_NAME_LENGTH = 40;
export const MAX_ID_LENGTH = 64;
export const STORAGE_VERSION = 1;

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });

const isCount = (value) =>
  Number.isInteger(value) && value >= 0 && value <= MAX_COUNT;

// A name is any text up to the limit; empty means the counter simply has no name yet.
function readName(value) {
  if (value === undefined || value === null) return { ok: true, name: '' };
  if (typeof value !== 'string') return fail('name_invalid');
  const name = value.trim();
  if (name.length > MAX_NAME_LENGTH) return fail('name_too_long', { max: MAX_NAME_LENGTH });
  return { ok: true, name };
}

function readId(value) {
  if (typeof value !== 'string') return null;
  const id = value.trim();
  if (id === '' || id.length > MAX_ID_LENGTH) return null;
  return id;
}

function readStep(value) {
  if (value === undefined || value === null) return { ok: true, step: 1 };
  if (!Number.isInteger(value) || value < 1 || value > MAX_COUNT) {
    return fail('step_invalid', { max: MAX_COUNT });
  }
  return { ok: true, step: value };
}

// Builds one counter from plain input. The id must come from the caller so tests and the
// UI both control it.
export function createCounter(options = {}) {
  const source = options && typeof options === 'object' ? options : {};
  const id = readId(source.id);
  if (id === null) return fail('id_invalid', { max: MAX_ID_LENGTH });

  const name = readName(source.name);
  if (!name.ok) return name;

  const rawCount = source.count === undefined || source.count === null ? 0 : source.count;
  if (!isCount(rawCount)) {
    if (typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount > MAX_COUNT) {
      return fail('count_too_large', { max: MAX_COUNT });
    }
    return fail('count_invalid');
  }

  const step = readStep(source.step);
  if (!step.ok) return step;

  return { ok: true, counter: { id, name: name.name, count: rawCount, step: step.step } };
}

// A record is usable when every field has the right shape. Used when restoring from
// storage, where anything at all can appear.
export function isCounter(record) {
  return (
    Boolean(record) &&
    typeof record === 'object' &&
    readId(record.id) !== null &&
    typeof record.name === 'string' &&
    record.name.trim().length <= MAX_NAME_LENGTH &&
    isCount(record.count) &&
    Number.isInteger(record.step) &&
    record.step >= 1 &&
    record.step <= MAX_COUNT
  );
}

// Drops broken records, duplicate ids and anything past the list limit. The first record
// with an id wins, so a damaged file cannot create two counters with the same key.
export function usableCounters(records) {
  if (!Array.isArray(records)) return [];
  const seen = new Set();
  const usable = [];
  for (const record of records) {
    if (!isCounter(record)) continue;
    const id = readId(record.id);
    if (seen.has(id)) continue;
    seen.add(id);
    usable.push({ id, name: record.name.trim(), count: record.count, step: record.step });
    if (usable.length >= MAX_COUNTERS) break;
  }
  return usable;
}

// Which counter the screen should mark as "last used". The remembered id wins only while
// that counter still exists; otherwise the first usable counter is the natural place to
// continue (the list is never reordered). An empty or unreadable list has no active
// counter, so the answer is null. Never throws and never touches its input.
export function activeCounterId(counters, remembered) {
  const list = usableCounters(counters);
  if (list.length === 0) return null;
  const wanted = readId(remembered);
  if (wanted !== null && list.some((counter) => counter.id === wanted)) return wanted;
  return list[0].id;
}

// One announcement for a counter card: its name, its count and -- when it is the counter
// the person used last -- that state, all in one string. A screen reader then hears a
// single sentence instead of a name in one element, a number in another and a badge that
// is never read. Empty names fall back to a numbered placeholder so an unnamed counter is
// still distinguishable. Every word comes from `options`; the core stays free of
// translated text and never throws on a broken counter or broken options.
export function counterAnnouncement(counter, options = {}) {
  const source = counter && typeof counter === 'object' && !Array.isArray(counter) ? counter : {};
  const opts = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const index = Number.isInteger(opts.index) && opts.index >= 0 ? opts.index : 0;
  const pattern = typeof opts.pattern === 'string' && opts.pattern !== '' ? opts.pattern : '{name}: {count}';
  const placeholder =
    typeof opts.placeholder === 'string' && opts.placeholder !== '' ? opts.placeholder : '{number}';
  const activeSuffix = typeof opts.activeSuffix === 'string' ? opts.activeSuffix : '';

  const name =
    typeof source.name === 'string' && source.name.trim() !== ''
      ? source.name.trim()
      : placeholder.replace('{number}', () => String(index + 1));
  const count = isCount(source.count) ? source.count : 0;
  const active = opts.active === true;

  let label = pattern.replace('{name}', () => name).replace('{count}', () => String(count));
  if (active && activeSuffix !== '') label += activeSuffix;

  return { name, count, active, label };
}

// Keys the counter screen may claim while a + or − button holds focus. The old names
// ("Up"/"Down") are kept because some assistive technology and remote controls still send
// them; everything else belongs to the browser.
const KEY_ACTIONS = Object.freeze({
  arrowup: 'increment',
  up: 'increment',
  arrowdown: 'decrement',
  down: 'decrement',
});

// Which action an arrow key means, without touching any counter. `step` is an optional
// override: null means "use the counter's own step", which is what the screen does. A key
// we do not use is reported before the options are looked at, so a stray Enter with odd
// options still counts as unused. Never throws and never mutates its input.
export function counterKeyPlan(key, options = {}) {
  if (typeof key !== 'string') return fail('key_invalid');
  const pressed = key.trim().toLowerCase();
  const action = KEY_ACTIONS[pressed];
  if (action === undefined) return fail('key_unused');

  const source = options && typeof options === 'object' ? options : {};
  if (source.step === undefined || source.step === null) {
    return { ok: true, action, step: null };
  }
  const step = readStep(source.step);
  if (!step.ok) return step;
  return { ok: true, action, step: step.step };
}

// A short, readable id. The random source is injectable so tests can force collisions.
export function newCounterId(counters = [], random = Math.random) {
  const taken = new Set(usableCounters(counters).map((counter) => counter.id));
  const draw = typeof random === 'function' ? random : Math.random;
  let candidate = 'c-0';

  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = draw();
    const safe = Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.999999) : 0;
    candidate = `c-${Math.floor(safe * 36 ** 6).toString(36).padStart(5, '0')}`;
    if (!taken.has(candidate)) return candidate;
  }

  let suffix = 1;
  while (taken.has(`${candidate}-${suffix}`)) suffix += 1;
  return `${candidate}-${suffix}`;
}

function locate(counters, id) {
  const list = usableCounters(counters);
  const wanted = readId(id);
  if (wanted === null) return { ok: false, error: 'counter_not_found' };
  const index = list.findIndex((counter) => counter.id === wanted);
  if (index === -1) return { ok: false, error: 'counter_not_found' };
  return { ok: true, list, index };
}

const settle = (list, index, counter) => {
  const counters = list.slice();
  counters[index] = counter;
  return { ok: true, counters, counter };
};

// Adds a new counter to the end of the list. The id may be supplied by the caller; when
// it is missing one is generated.
export function addCounter(counters, options = {}) {
  const list = usableCounters(counters);
  if (list.length >= MAX_COUNTERS) {
    return fail('too_many_counters', { max: MAX_COUNTERS });
  }

  const source = options && typeof options === 'object' ? options : {};
  const id = source.id === undefined || source.id === null ? newCounterId(list) : source.id;
  const created = createCounter({ ...source, id });
  if (!created.ok) return created;
  if (list.some((counter) => counter.id === created.counter.id)) {
    return fail('duplicate_id');
  }

  return {
    ok: true,
    counters: [...list, created.counter],
    counter: created.counter,
  };
}

// "+1 row". Going past the ceiling is refused rather than silently clamped, so the user
// knows the count did not change.
export function incrementCounter(counters, id, step) {
  const found = locate(counters, id);
  if (!found.ok) return fail(found.error);

  const current = found.list[found.index];
  const amount = readStep(step ?? current.step);
  if (!amount.ok) return amount;

  if (current.count + amount.step > MAX_COUNT) {
    return fail('count_too_large', { max: MAX_COUNT });
  }
  return settle(found.list, found.index, { ...current, count: current.count + amount.step });
}

// "-1 row". At zero it stays at zero: a row counter has no negative rows, and silently
// stopping is friendlier than an error on a very common tap.
export function decrementCounter(counters, id, step) {
  const found = locate(counters, id);
  if (!found.ok) return fail(found.error);

  const current = found.list[found.index];
  const amount = readStep(step ?? current.step);
  if (!amount.ok) return amount;

  const next = Math.max(0, current.count - amount.step);
  return settle(found.list, found.index, { ...current, count: next });
}

export function resetCounter(counters, id) {
  const found = locate(counters, id);
  if (!found.ok) return fail(found.error);
  return settle(found.list, found.index, { ...found.list[found.index], count: 0 });
}

export function renameCounter(counters, id, name) {
  const found = locate(counters, id);
  if (!found.ok) return fail(found.error);

  const clean = readName(name);
  if (!clean.ok) return clean;
  return settle(found.list, found.index, { ...found.list[found.index], name: clean.name });
}

export function removeCounter(counters, id) {
  const found = locate(counters, id);
  if (!found.ok) return fail(found.error);
  const list = found.list.filter((counter) => counter.id !== found.list[found.index].id);
  return { ok: true, counters: list };
}

// Stored as a small envelope so a future version can migrate without guessing.
export function serializeCounters(counters) {
  return JSON.stringify({ version: STORAGE_VERSION, counters: usableCounters(counters) });
}

// Accepts what localStorage hands back: null (nothing saved yet), a JSON string, or an
// already parsed array. Broken JSON is reported but never thrown.
export function parseCounters(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, counters: [], dropped: 0 };
  }

  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return fail('storage_invalid', { counters: [], dropped: 0 });
    }
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray(parsed.counters)
      ? parsed.counters
      : null;

  if (list === null) return fail('storage_invalid', { counters: [], dropped: 0 });

  const counters = usableCounters(list);
  return {
    ok: true,
    counters,
    dropped: list.length - counters.length,
  };
}
