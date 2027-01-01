const FALLBACK = { title: "Command center", body: "", tag: "", url: "/#/" };

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// why: Safari stops delivering to a worker that shows nothing for a push
self.addEventListener("push", (event) => {
  const message = readMessage(event.data);
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      tag: message.tag || undefined,
      icon: "/icon-512.png",
      badge: "/icon-512.png",
      data: { url: message.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openApp(event.notification.data?.url ?? FALLBACK.url));
});

function readMessage(data) {
  try {
    return { ...FALLBACK, ...data?.json() };
  } catch {
    return FALLBACK;
  }
}

async function openApp(url) {
  const target = new URL(url, self.location.origin);
  if (target.origin !== self.location.origin) {
    return;
  }
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows[0];
  if (!open) {
    await self.clients.openWindow(target.href);
    return;
  }
  const focused = (await open.focus()) ?? open;
  try {
    await focused.navigate(target.href);
  } catch {
    // why: a window the worker doesn't control can't be navigated, so web/app.tsx does it
    focused.postMessage({ type: "open", hash: target.hash });
  }
}
