'use strict';

// Only the public, self-contained connection notice is stored offline.
// Bump this version whenever offline.html changes.
const CACHE_PREFIX = 'ojjuda-pwa-offline-';
const CACHE_NAME = CACHE_PREFIX + '20261104-1';
const OFFLINE_URL = new URL('/offline.html', self.location.origin).href;
const ENTRY_PATHS = new Set(['/', '/index.html', '/world.html', '/features/fortune/', '/features/fortune/index.html']);
const AUTH_QUERY_KEYS = new Set([
  'code', 'token', 'token_hash', 'access_token', 'refresh_token',
  'error', 'error_code', 'error_description', 'type', 'state', 'auth', 'reset'
]);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.add(new Request(OFFLINE_URL, {
      cache: 'reload',
      credentials: 'omit'
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    // No page refresh: existing games and the /star/ worker keep their state.
    await self.clients.claim();
  })());
});

async function connectionNotice() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const response = await cache.match(OFFLINE_URL);
    if (response) return response;
  } catch (_) {
    // Storage may have been cleared or become unavailable after installation.
  }
  return new Response(
    '<!doctype html><html lang="ko"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>연결 확인 | 오쭈다 라운지</title>' +
    '<body><main><h1>인터넷 연결을 확인해 주세요</h1>' +
    '<p>게임과 오쭈다 마음을 이용하려면 인터넷 연결이 필요해요.</p>' +
    '<button type="button" onclick="location.reload()">다시 시도</button>' +
    '</main></body></html>',
    { headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    } }
  );
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !ENTRY_PATHS.has(url.pathname)) return;
  for (const key of url.searchParams.keys()) {
    if (AUTH_QUERY_KEYS.has(key.toLowerCase())) return;
  }

  // Revalidate entry HTML even when its HTTP cache entry is still fresh.
  // CacheStorage remains limited to the offline notice; account data, APIs,
  // games and auth callbacks keep their existing handling.
  event.respondWith(fetch(request, { cache: 'no-cache' }).catch(connectionNotice));
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const title = payload.title || '오쭈다';
  const body = payload.body || '새 알림이 도착했어요.';
  const url = payload.url || 'https://ojjuda.kr/';
  const icon = payload.icon || 'https://ojjuda.kr/app-icons/agit-192.png';
  const tag = payload.tag || 'ojjuda-notification';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge: icon,
      tag,
      renotify: true,
      data: { url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || 'https://ojjuda.kr/';
  event.waitUntil((async () => {
    const destination = new URL(targetUrl, self.location.origin);
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Prefer a window already showing the exact card. A different query names
    // a different card even when both windows use the /park/ entry page.
    for (const client of windowClients) {
      if (client.url === destination.href && 'focus' in client) return client.focus();
    }
    for (const client of windowClients) {
      try {
        const clientUrl = new URL(client.url);
        if (clientUrl.origin !== destination.origin || clientUrl.pathname !== destination.pathname) continue;
        if (destination.search || destination.hash) {
          if (!('navigate' in client)) continue;
          const target = await client.navigate(destination.href);
          if (target && 'focus' in target) return target.focus();
        } else if ('focus' in client) {
          // General service notices have no more specific destination.
          return client.focus();
        }
      } catch { /* ignore invalid url */ }
    }
    if (self.clients.openWindow) {
      return self.clients.openWindow(destination.href);
    }
  })());
});
