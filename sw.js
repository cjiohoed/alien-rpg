"use strict";

const CACHE_PREFIX = "alienrpg-shell-";
const CACHE_VERSION = "1.3.2";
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
      // fresh cache with a stale CSS, JS or font response from the old one.
      const response = await fetch(new Request(url, { cache: "reload" }));
      if (!response || !response.ok) {
        throw new Error("Не удалось подготовить кэш: " + url);
      }
      await cache.put(url, response);
    })
  );
}

self.addEventListener("install", function (event) {
  // A new worker waits until the page explicitly asks it to take over.
  event.waitUntil(
    precacheAppShell().catch(async function (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    })
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME;
            })
            .map(function (key) {
              return caches.delete(key);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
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
