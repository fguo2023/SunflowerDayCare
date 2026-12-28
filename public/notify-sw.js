/* global self, URL */
// Notifications only (owner, 2026-12-28). This worker has no fetch handler
// and opens no cache, so it never stores pages or school data. A page sends
// a generic notification through it; tapping one opens or focuses the app.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url ?? '/';
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windows) => {
        const open = windows.find((client) =>
          new URL(client.url).pathname.startsWith(target),
        );
        return open ? open.focus() : self.clients.openWindow(target);
      }),
  );
});
