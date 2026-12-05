// Registers the service worker (production builds only) and reports "a new version is waiting".
// Online-only features (a future multiplayer mode) must NOT assume the service worker makes them work offline:
// it only caches the game files, never network game traffic.
export function registerServiceWorker({ onUpdateReady } = {}) {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  if (!(import.meta.env && import.meta.env.PROD)) return Promise.resolve(null); // dev server: no caching surprises
  if (!window.isSecureContext) return Promise.resolve(null); // service workers need https (local development counts as secure)

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !window.__usrUpdating) return; // only reload when the player asked for the update
    reloading = true; location.reload();
  });

  return navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then((reg) => {
    const watch = (w) => w && w.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) onUpdateReady?.(reg);
    });
    if (reg.waiting && navigator.serviceWorker.controller) onUpdateReady?.(reg);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    // look for a new version when the app returns to the foreground (installed apps stay open for days)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    return reg;
  }).catch((err) => { console.warn('Service worker registration failed:', err); return null; });
}

export function applyUpdate(reg) {
  window.__usrUpdating = true;
  if (reg && reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  else location.reload();
}
