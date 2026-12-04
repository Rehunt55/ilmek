// On-demand screen loading. The shell opens with a small script; a tool's screen — and the
// core modules it pulls in — is fetched the first time somebody opens that tool. Phones get
// a quicker first paint and an offline user only caches what the worker precaches anyway.
//
// Pure and injected: no DOM, no network, no globals. `load` resolves to a plain result and
// never throws, so a broken chunk is a message instead of a dead page.

export const LOAD_ERRORS = Object.freeze({
  notFound: 'not_found',
  badLoader: 'bad_loader',
  badModule: 'bad_module',
  loadFailed: 'load_failed',
});

const fail = (error) => Object.freeze({ ok: false, error });
const succeed = (module) => Object.freeze({ ok: true, module });

function copyEntries(loaders) {
  const entries = new Map();
  if (!loaders || typeof loaders !== 'object') return entries;
  for (const [id, load] of Object.entries(loaders)) {
    if (typeof id === 'string' && id.trim() !== '') entries.set(id, load);
  }
  return entries;
}

// createLoader({ increase: () => import('./increase.js'), … })
//   load(id) → Promise<{ok: true, module} | {ok: false, error}>
// Successful modules are remembered; failures are not, so the retry button can work.
export function createLoader(loaders) {
  const entries = copyEntries(loaders);
  const loaded = new Map();
  const pending = new Map();

  function load(id) {
    if (typeof id !== 'string' || id.trim() === '' || !entries.has(id)) {
      return Promise.resolve(fail(LOAD_ERRORS.notFound));
    }
    const loader = entries.get(id);
    if (typeof loader !== 'function') return Promise.resolve(fail(LOAD_ERRORS.badLoader));
    if (loaded.has(id)) return Promise.resolve(succeed(loaded.get(id)));
    if (pending.has(id)) return pending.get(id);

    const request = (async () => {
      try {
        const module = await loader();
        if (!module || typeof module !== 'object') return fail(LOAD_ERRORS.badModule);
        loaded.set(id, module);
        return succeed(module);
      } catch {
        // Chunk missing, offline, syntax error: the screen shows a retry, not a crash.
        return fail(LOAD_ERRORS.loadFailed);
      }
    })();

    pending.set(id, request);
    // A loader can throw before its first await, so the promise is already settled by the
    // time it is stored above. Clear the in-flight marker on the next tick instead of in a
    // finally block that would have run before the set.
    request.then(() => pending.delete(id));
    return request;
  }

  function has(id) {
    return typeof id === 'string' && entries.has(id);
  }

  return Object.freeze({ load, has });
}
