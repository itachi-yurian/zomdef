import { toast } from '../ui/dom.js';

/**
 * Registers the service worker (production builds only) and handles updates safely:
 * when a new version is waiting, the player gets a "Reload" button instead of the app swapping
 * code underneath a running match.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  let refreshing = false;
  // Only reload when an update replaces a worker that was already in control. On a first visit the new
  // worker claims the page too (controllerchange fires), and reloading then would interrupt the player.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing || !hadController) return;
    refreshing = true;
    location.reload();
  });
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const offer = (worker) => {
        if (!worker || !navigator.serviceWorker.controller) return; // first install: nothing to update
        const apply = () => worker.postMessage({ type: 'SKIP_WAITING' });
        const inMatch = !!window.__zd?.game;
        toast(inMatch ? 'A game update is ready — reload after this match.' : 'A new version of Zombie Defense is ready.', 'info', 15000, { label: 'Reload', onClick: apply });
      };
      if (reg.waiting) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
      });
      // check for a new version when the app comes back to the foreground (installed apps stay open for days)
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    } catch (e) {
      console.warn('[pwa] service worker registration failed:', e.message);
    }
  });
}
