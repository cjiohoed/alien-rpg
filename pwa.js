(function () {
  "use strict";

  const installEl = document.getElementById("pwa-install");
  const installButton = document.getElementById("pwa-install-button");
  const installDismiss = document.getElementById("pwa-install-dismiss");

  let registration = null;
  let installPrompt = null;
  let updateReloadTimer = null;
  let hadController = Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
  let lastUpdateCheck = 0;
  const UPDATE_CHECK_INTERVAL = 5 * 60 * 1000;

  function isStandalone() {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true
    );
  }

  function hideInstall() {
    if (installEl) installEl.hidden = true;
  }

  function showInstall() {
    if (!installEl || !installPrompt || isStandalone()) return;
    installEl.hidden = false;
  }

  async function requestInstall() {
    const deferred = installPrompt;
    if (!deferred || !installButton) return;
    installPrompt = null;
    installButton.disabled = true;
    try {
      await deferred.prompt();
      await deferred.userChoice;
    } catch (error) {
      console.warn("PWA: системный мастер установки недоступен.", error);
    } finally {
      installButton.disabled = false;
      hideInstall();
    }
  }

  function initInstall() {
    if (!installEl || !installButton || !installDismiss) return;
    if (isStandalone()) {
      hideInstall();
      return;
    }

    window.addEventListener("beforeinstallprompt", function (event) {
      // Chrome shows its own mini-infobar unless the event is deferred. Keep
      // it and offer installation from inside AlienRPG at a predictable spot.
      event.preventDefault();
      installPrompt = event;
      showInstall();
    });
    window.addEventListener("appinstalled", function () {
      installPrompt = null;
      hideInstall();
    });
    installButton.addEventListener("click", requestInstall);
    installDismiss.addEventListener("click", hideInstall);
  }

  function scheduleUpdateReload() {
    if (!hadController || updateReloadTimer !== null) return;
    // A new worker normally navigates open windows itself during activate.
    // This is the fallback for browsers where client.navigate() is unavailable
    // or rejected; pagehide in app.js flushes pending input before reload.
    updateReloadTimer = window.setTimeout(function () {
      updateReloadTimer = null;
      window.location.reload();
    }, 500);
  }

  function checkForUpdate() {
    if (!registration) return;
    const now = Date.now();
    if (now - lastUpdateCheck < UPDATE_CHECK_INTERVAL) return;
    lastUpdateCheck = now;
    registration.update().catch(function () {
      // If the device is offline, allow the next online/resume event to retry
      // immediately instead of waiting for the throttle interval.
      lastUpdateCheck = 0;
    });
  }

  function handleVisibilityChange() {
    if (document.visibilityState === "visible") checkForUpdate();
  }

  function initServiceWorker() {
    if (!("serviceWorker" in navigator)) return;

    const localHost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (location.protocol !== "https:" && !localHost) return;

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", checkForUpdate);
    window.addEventListener("online", checkForUpdate);
    window.setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL);

    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController) {
        // The first worker has just claimed this page; this is not an update.
        hadController = Boolean(navigator.serviceWorker.controller);
        return;
      }
      scheduleUpdateReload();
    });

    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then(function (reg) {
        registration = reg;
        lastUpdateCheck = Date.now();
        if (reg.waiting) {
          // Covers a worker left waiting by an earlier release.
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        }
      })
      .catch(function (error) {
        console.warn("PWA: service worker не зарегистрирован.", error);
      });
  }

  initInstall();
  initServiceWorker();
})();
