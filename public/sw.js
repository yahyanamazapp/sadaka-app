/* Service worker сайта «Садака»: кэширует оболочку и данные для офлайн-режима. */
const BUILD = '__BUILD__';
const CACHE = `sadaka-shell-${BUILD}`;

const SCOPE_URL = new URL('./', self.location.href);
const INDEX_URL = new URL('index.html', SCOPE_URL).href;
const DATA_URLS = ['data/settlements.json', 'data/addresses.json'].map(
  (path) => new URL(path, SCOPE_URL).href,
);
const DATA_PREFIX = new URL('data/', SCOPE_URL).pathname;

async function precache() {
  const cache = await caches.open(CACHE);
  let html = '';
  try {
    const response = await fetch(INDEX_URL, { cache: 'reload' });
    if (response && response.ok) {
      const copy = response.clone();
      html = await response.text();
      await cache.put(INDEX_URL, copy);
      await cache.put(
        SCOPE_URL.href,
        new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
      );
    }
  } catch {
    // без сети оболочка возьмётся из уже сохранённого кэша
  }

  const urls = new Set(DATA_URLS);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const value = match[1];
    if (!value || value.startsWith('#') || /^[a-z]+:/i.test(value)) continue;
    try {
      urls.add(new URL(value, SCOPE_URL).href);
    } catch {
      // некорректная ссылка — пропускаем
    }
  }
  await Promise.allSettled(
    [...urls].map((url) => cache.add(new Request(url, { cache: 'reload' }))),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('sadaka-shell-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkAndCache(request) {
  const response = await fetch(request);
  if (response && response.ok) {
    const copy = response.clone();
    caches
      .open(CACHE)
      .then((cache) => cache.put(request, copy))
      .catch(() => {});
  }
  return response;
}

async function cachedFallback(request) {
  const cached =
    (await caches.match(request)) ||
    (await caches.match(SCOPE_URL.href)) ||
    (await caches.match(INDEX_URL));
  return cached || Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(SCOPE_URL.pathname)) return;
  if (url.pathname === new URL('sw.js', SCOPE_URL).pathname) return;
  if (url.pathname.startsWith(new URL('api/', SCOPE_URL).pathname)) return;

  const isNavigation =
    request.mode === 'navigate' ||
    url.pathname === SCOPE_URL.pathname ||
    url.pathname === INDEX_URL;

  if (isNavigation) {
    event.respondWith(networkAndCache(request).catch(() => cachedFallback(request)));
    return;
  }

  if (url.pathname.startsWith(DATA_PREFIX)) {
    event.respondWith(
      networkAndCache(request).catch(async () => {
        const cached = await caches.match(request);
        return cached || Response.error();
      }),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || networkAndCache(request)),
  );
});
