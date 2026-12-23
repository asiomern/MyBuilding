// Service worker: the app's own files are cached PER VERSION (cache-first: no network round trip at start).
// A new release changes CACHE → the browser installs the new worker, which fetches everything fresh, takes over
// and deletes the old cache; the page switches to it at its next navigation (js/app.js), never mixing versions.
// Shared data (Supabase, another origin) is never cached – residents never see stale parking or community data.
// EVERY release needs a NEW name here (even a small fix): the install below deletes this cache if it fails,
// and the browser only installs a changed worker – a reused name would mix or remove the running version.
const CACHE = 'mybuilding-shell-v15.6';
// the legal documents (~34 KB, last line) are installed with the version too, so the home-screen notice opens them
// without the network (v15.3 fix: fetched only on tap, a failed fetch – weak network, a site update in progress –
// showed an error page).
// what the first screen needs; everything else of ours is cached the first time it is used
const SHELL = ['./', 'js/lib/placeholder.js', 'index.html', 'manifest.webmanifest', 'css/styles.css', 'css/v2.css', 'css/v3.css',
  'js/vendor/supabase-2.121.0.umd.js', 'js/app.js', 'js/config.js', 'js/supabase.js', 'js/state.js', 'js/api.js', 'js/realtime.js',
  'js/ui.js', 'js/pwa.js', 'js/lib/format.js', 'js/lib/time.js', 'js/views/welcome.js', 'js/views/home.js', 'js/views/art.js',
  'js/views/illus.js', 'js/views/scenes.js', 'js/views/wizard.js', 'assets/fonts/rubik-hebrew.woff2', 'assets/fonts/rubik-latin.woff2', 'assets/icon.svg', 'assets/icon-192.png',
  'assets/illustrations/11-building-welcome-480.webp',
  'js/views/legal.js', 'js/views/legal-meta.js', 'js/views/privacy.js', 'js/views/privacy-text.js', 'js/views/terms.js',
  'js/views/terms-text.js', 'js/views/accessibility.js', 'js/views/accessibility-text.js'];
self.addEventListener('install', (e) => {
  // cache: 'reload' → straight from the server, never an older copy from the HTTP cache.
  // CODE (html / css / js) is all-or-nothing, with retries: if any of it cannot be fetched, this version is NOT
  // installed – the previous version keeps running complete (or, on a first visit, the app runs from the network)
  // and the browser tries again on the next visit. Never a half version, never code from two versions.
  // Pictures, fonts and icons are optional (v15, Android fix): one of them failing on a weak network must not
  // block the install – push notifications need an installed worker. A missing one is fetched when first used.
  const code = (u) => u === './' || /\.(html|css|js)$/.test(u);
  const get = async (c, u, tries) => {
    const req = new Request(u, { cache: 'reload' });
    for (let i = 1; ; i++) {
      try { const r = await fetch(req); if (!r.ok) throw new Error(u + ' ' + r.status); return await c.put(req, r); }
      catch (err) { if (i >= tries) throw err; await new Promise((ok) => setTimeout(ok, 700 * i)); }
    }
  };
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    const res = await Promise.allSettled(SHELL.map((u) => (code(u) ? get(c, u, 3) : get(c, u, 2).catch(() => null))));
    const bad = res.find((x) => x.status === 'rejected');
    if (bad) { await caches.delete(CACHE); throw bad.reason; }   // failed: no partial cache left behind
  }));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase / other origins → network, untouched
  if (url.pathname.endsWith('/sw.js')) return;
  // opening the app (any #/screen, any ?query) = the cached index.html of this version
  const req = e.request.mode === 'navigate' ? new Request(new URL('index.html', self.registration.scope).href) : e.request;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: e.request.mode === 'navigate' });
    if (hit) return hit;
    try {
      const r = await fetch(req, { cache: 'no-cache' });
      if (r.ok && r.type === 'basic') c.put(req, r.clone());
      return r;
    } catch (err) {
      return (e.request.mode === 'navigate' && (await c.match('index.html'))) || Response.error();   // offline: the app still opens
    }
  }));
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
