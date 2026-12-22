// Service worker: caches the app shell only (network-first). Shared data is never cached –
// it is always fetched live from Supabase, so residents never see stale community data.
const CACHE = 'mybuilding-shell-v7';
const SHELL = ['./', 'index.html', 'css/styles.css', 'assets/icon.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase / CDN → network
  // no-cache = always revalidate with the server, so a new version is never hidden by the HTTP cache
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
// tapping a notification opens (or focuses) the app on the relevant screen
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL('./' + (e.notification.data?.link || '#/notifications'), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const c = list.find((w) => w.url.startsWith(self.registration.scope));
    if (c) { c.navigate(target); return c.focus(); }
    return self.clients.openWindow(target);
  }));
});
// Web Push (app closed): the server sends only a title + link – never private message text.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data?.text() }; }
  const link = typeof d.link === 'string' && d.link.startsWith('#/') ? d.link : '#/notifications';
  e.waitUntil(self.registration.showNotification(d.title || 'עדכון חדש בבניין', {
    body: d.body || '', icon: 'assets/icon-192.png', badge: 'assets/icon-192.png',
    lang: 'he', dir: 'rtl', tag: link, data: { link },
  }));
});
