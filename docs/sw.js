// AB Hibe Projeleri – service worker: yalnızca bildirim (önbellek yok, sayfa her zaman güncel yüklenir)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  const n = Number(d.badge) || 0;
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'AB Hibe Projeleri', {
      body: d.body || 'Yeni çağrılar var',
      icon: 'icons/icon-192.png',
      tag: d.tag || 'hibe',
      data: { url: d.url || './' },
    }),
    n && self.navigator.setAppBadge ? self.navigator.setAppBadge(n).catch(() => {}) : null,
  ]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope) && 'focus' in w) return w.focus();
    return self.clients.openWindow(url);
  }));
});
