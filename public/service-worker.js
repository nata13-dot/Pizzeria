/* Pizzería POS v2 · service worker: solo avisos push (sin caché de archivos).
   Reemplaza al de la v1 (mismo nombre) y borra sus cachés para que no se muestre la versión vieja. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith("pizzeria-static-")) await caches.delete(key);
  await self.clients.claim();
})()));

const SCREENS = { kitchen: "cocina", delivery: "reparto", orders: "pedidos", inventory: "inventario", cash: "caja" };

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) { payload = {}; }
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || "Pizzería";
  const body = notification.body || data.body || "";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) client.postMessage({ kind: "push", payload: data });
    await self.registration.showNotification(title, {
      body, data, tag: data.notification_id ? "n" + data.notification_id : undefined,
      icon: "/favicon.ico", badge: "/favicon.ico", renotify: true,
      requireInteraction: ["order_to_kitchen", "order_ready_for_delivery", "order_ready_for_pickup"].includes(data.event),
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const screen = SCREENS[(event.notification.data || {}).screen] || "avisos";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        client.postMessage({ kind: "open", screen });
        return;
      }
    }
    await self.clients.openWindow("/#/" + screen);
  })());
});
