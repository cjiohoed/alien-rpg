"use strict";

const CACHE_PREFIX = "alienrpg-shell-";
const CACHE_VERSION = "1.4.0";
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// All paths are relative to the deployed application root. This keeps the
// worker valid both at /alien-rpg/ on GitHub Pages and at a custom origin root.
const APP_SHELL = [
  "./index.html",
  "./styles.css",
  "./app.js",
  "./pwa.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon.ico",
  "./icons/favicon-16x16.png",
  "./icons/favicon-32x32.png",
  "./icons/favicon-48x48.png",
  "./fonts/AlienRPGDisplay-Five.woff2",
  "./fonts/JetBrainsMono-Regular.woff2",
  "./fonts/JetBrainsMono-Medium.woff2",
  "./fonts/JetBrainsMono-Bold.woff2"
];

function shellUrl(path) {
  return new URL(path, self.registration.scope).href;
}

async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    APP_SHELL.map(async function (path) {
      const url = shellUrl(path);
      // "reload" bypasses the HTTP cache so a new release never fills its
      // fresh cache with a stale CSS, JS, fonts or icon response from the
      // previous release.
      const response = await fetch(new Request(url, { cache: "reload" }));
      if (!response || !response.ok) {
        throw new Error("Не удалось подготовить кэш: " + url);
      }
      await cache.put(url, response);
    })
  );
}

self.addEventListener("install", function (event) {
  // Updates install proactively: the new worker takes over without waiting
  // for a button press. If precaching fails, it must not activate at all.
  event.waitUntil(
    precacheAppShell()
      .then(function () {
        return self.skipWaiting();
      })
      .catch(async function (error) {
        await caches.delete(CACHE_NAME);
        throw error;
      })
  );
});

self.addEventListener("message", function (event) {
  // Kept for compatibility with pages from v1.3.1 and v1.3.2: their manual
  // banner sends this message. With skipWaiting in install it is harmless.
  if (event.data && event.data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        const oldShells = keys.filter(function (key) {
          return key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME;
        });
        return Promise.all(
          oldShells.map(function (key) {
            return caches.delete(key);
          })
        ).then(function () {
          return oldShells.length > 0;
        });
      })
      .then(function (wasUpdate) {
        return self.clients.claim().then(function () {
          if (!wasUpdate) return null;
          // A worker from v1.3.1/v1.3.2 cannot reload itself automatically.
          // On an update, start navigating all open windows into the freshly
          // cached release. Do not await these navigations inside activate():
          // the new page's fetch can only be served once activation completes.
          // Pagehide in app.js flushes pending input before unload.
          return self.clients
            .matchAll({ type: "window", includeUncontrolled: true })
            .then(function (clients) {
              clients.forEach(function (client) {
                try {
                  const navigation = client.navigate(client.url);
                  if (navigation && typeof navigation.catch === "function") {
                    navigation.catch(function () {
                      return null;
                    });
                  }
                } catch (error) {
                  // The open page remains usable; pwa.js v1.3.3+ has its own
                  // controllerchange reload as a fallback on future updates.
                }
              });
            });
        });
      })
  );
});

self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(scopeUrl.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      caches.match(shellUrl("./index.html")).then(function (cached) {
        return cached || fetch(request);
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      return cached || fetch(request);
    })
  );
});
