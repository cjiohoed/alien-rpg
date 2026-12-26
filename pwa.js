(function () {
  "use strict";

  const updateEl = document.getElementById("pwa-update");
  const updateButton = document.getElementById("pwa-update-button");
  const dismissButton = document.getElementById("pwa-update-dismiss");

  let registration = null;
  let waitingWorker = null;
  let reloadRequested = false;

  function showUpdate(worker) {
    if (!updateEl || !worker) return;
    waitingWorker = worker;
    updateEl.hidden = false;
  }

  function hideUpdate() {
    if (updateEl) updateEl.hidden = true;
  }

  function watchRegistration(reg) {
    if (reg.waiting && navigator.serviceWorker.controller) {
      showUpdate(reg.waiting);
    }

    reg.addEventListener("updatefound", function () {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener("statechange", function () {
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          showUpdate(installing);
        }
      });
    });
  }

  function requestUpdate() {
    const worker = waitingWorker || (registration && registration.waiting);
    if (!worker || reloadRequested) return;
    reloadRequested = true;
    hideUpdate();
    // The worker waits in "installed" until this message; pagehide in app.js
    // flushes a pending debounced save before the page is reloaded.
    worker.postMessage({ type: "SKIP_WAITING" });
  }

  function init() {
    if (!("serviceWorker" in navigator)) return;

    const localHost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (location.protocol !== "https:" && !localHost) return;
    if (!updateEl || !updateButton || !dismissButton) return;

    updateButton.addEventListener("click", requestUpdate);
    dismissButton.addEventListener("click", hideUpdate);

    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!reloadRequested) return;
      reloadRequested = false;
      window.location.reload();
    });

    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then(function (reg) {
        registration = reg;
        watchRegistration(reg);
        if (reg.waiting && navigator.serviceWorker.controller) {
          showUpdate(reg.waiting);
        }
      })
      .catch(function (error) {
        console.warn("PWA: service worker не зарегистрирован.", error);
      });
  }

  init();
})();
