/** Reopens the app in place of the current page, which picks up new headers without leaving a stale copy behind. */
export function reopen() {
  const to = new URL(location.href);
  to.searchParams.set('fresh', '1');
  location.replace(to);
}

/** Registers the service worker. `onUpdate` receives a function that switches to the new version. */
export async function registerServiceWorker(onUpdate?: (apply: () => void) => void) {
  if (new URL(location.href).searchParams.has('fresh')) history.replaceState(history.state, '', location.pathname);
  addEventListener('pageshow', (e) => (e as PageTransitionEvent).persisted && location.reload());
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  let reloading = false;
  let updating = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    // The first visit has no worker yet, so the page lacks the headers that let speech use several processor cores.
    // Reload once to get them, but never after the first touch: that could interrupt an import.
    // Otherwise the next launch has them.
    if (!hadController && !updating && (self.crossOriginIsolated || navigator.userActivation?.hasBeenActive || sessionStorage.getItem('reader-isolated'))) return;
    sessionStorage.setItem('reader-isolated', '1');
    reloading = true;
    // Replace rather than reload: Chrome can keep a reloaded page in its back/forward cache, and the back gesture
    // would then bring back a stale copy of the app.
    reopen();
  });
  const reg = await navigator.serviceWorker.register('./sw.js');
  const offer = (w: ServiceWorker | null) => {
    if (w && navigator.serviceWorker.controller) onUpdate?.(() => ((updating = true), w.postMessage('skipWaiting')));
  };
  offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => w.state === 'installed' && offer(w));
  });
}
