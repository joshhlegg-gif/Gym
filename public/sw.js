self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("push", (event) => {
  const { title = "Gym log", body = "" } = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(title, { body, tag: "rest", renotify: true, silent: false, vibrate: [300, 150, 300, 150, 300], icon: "/icon-192.png" }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => windows.length ? windows[0].focus() : self.clients.openWindow("/train")));
});
