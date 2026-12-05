// Pure helpers for the offline layer (service worker naming and request filtering).
// No DOM and no service worker globals here, so Node tests can exercise everything.

export const CACHE_PREFIX = 'ilmek-';
export const CACHE_VERSION = 'v191';

const UNSAFE_VERSION = /[^a-z0-9.-]+/gi;

// Builds a cache name from a version string or number. Blank or non-text versions
// fall back to CACHE_VERSION so the service worker always has a valid cache.
export function cacheName(version = CACHE_VERSION) {
  const raw = typeof version === 'string' || typeof version === 'number' ? String(version) : '';
  const clean = raw
    .trim()
    .replace(UNSAFE_VERSION, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${CACHE_PREFIX}${clean || CACHE_VERSION}`;
}

// The service worker must only intercept plain GET requests for its own origin.
// Everything else (POST, other sites, extensions, data: URIs) goes straight to the network.
export function shouldHandleRequest(request, origin) {
  if (!request || request.method !== 'GET') return false;
  if (typeof origin !== 'string' || origin === '') return false;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  return url.origin === origin;
}

// Page loads get the network first so updates appear immediately, with the cached
// shell as the offline fallback.
export function isNavigationRequest(request) {
  return Boolean(request) && request.mode === 'navigate';
}
