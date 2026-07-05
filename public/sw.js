/* Commit — service worker.
 * - Web Push notifications
 * - App-shell caching (network-first navigations, cache-first hashed assets)
 * - Offline fallback for /home, /checkin, /feed
 */

const APP_VERSION = "commit-v1";
const RUNTIME_CACHE = `${APP_VERSION}-runtime`;
const NAV_CACHE = `${APP_VERSION}-nav`;
const OFFLINE_URLS = ["/home", "/checkin", "/feed"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(NAV_CACHE);
      // Best-effort warm-up; ignore failures (auth redirects, etc.)
      await Promise.allSettled(OFFLINE_URLS.map((u) => cache.add(u)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("commit-") && !k.startsWith(APP_VERSION))
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

/* ---------- fetch strategies ---------- */

function isHashedAsset(url) {
  return (
    url.origin === self.location.origin &&
    /\.(js|css|woff2?|ttf|otf|png|jpg|jpeg|webp|svg|ico)$/i.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Never intercept Supabase / API / server-fn / auth traffic
  if (
    url.pathname.startsWith("/_server") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/__l5e/") ||
    url.hostname.endsWith(".supabase.co") ||
    url.hostname.endsWith(".supabase.in")
  ) {
    return;
  }

  // HTML navigations: NetworkFirst with offline fallback
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(NAV_CACHE);
          cache.put(req, fresh.clone()).catch(() => {});
          return fresh;
        } catch {
          const cache = await caches.open(NAV_CACHE);
          const cached = await cache.match(req);
          if (cached) return cached;
          // Fall back to any cached shell
          for (const u of OFFLINE_URLS) {
            const alt = await cache.match(u);
            if (alt) return alt;
          }
          return new Response(
            "<h1>You're offline</h1><p>Reconnect to sync.</p>",
            { headers: { "content-type": "text/html; charset=utf-8" }, status: 503 }
          );
        }
      })()
    );
    return;
  }

  // Static assets: CacheFirst
  if (isHashedAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(RUNTIME_CACHE);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const fresh = await fetch(req);
          if (fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
          return fresh;
        } catch {
          if (cached) return cached;
          throw new Error("offline asset");
        }
      })()
    );
  }
});

/* ---------- push ---------- */

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "Commit", body: event.data ? event.data.text() : "" };
  }
  const title = payload.title || "Commit";
  const options = {
    body: payload.body || "",
    icon: "/icon-512.png",
    badge: "/icon-512.png",
    tag: payload.tag || undefined,
    data: { url: payload.url || "/home" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/home";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
      for (const client of all) {
        if ("focus" in client) {
          client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
