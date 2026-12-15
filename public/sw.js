/* HRM service worker: keeps the app shell available and loads fast; data (/api) always comes from the server. */
const CACHE = 'hrm-shell-v14';
const SHELL = ['/', '/app.js', '/app.css', '/manifest.webmanifest', '/icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // network first, so updates arrive at once; fall back to the cached shell when offline
  e.respondWith(fetch(e.request).then(r => { if (r.ok && (SHELL.includes(u.pathname) || u.pathname.startsWith('/icons/'))) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/'))));
});

// phone notifications (web push): check-in reminders, new tasks, announcements
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = { title: 'HRM', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'HRM', { body: d.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: d.tag, data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const same = list.find(c => new URL(c.url).pathname === new URL(url).pathname);
    if (same) { same.focus(); return same.navigate(url); }
    return clients.openWindow(url);
  }));
});
