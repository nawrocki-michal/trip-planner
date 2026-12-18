import type { Store } from './store.ts';

/** Registers the service worker and hands it everything this page already loaded. */
export async function setupOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    const reg = await navigator.serviceWorker.ready;
    const urls = [
      location.pathname,
      `${location.pathname.replace(/\/$/, '')}/trip.json`,
      ...performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((u) => u.startsWith(location.origin)),
    ];
    reg.active?.postMessage({ type: 'cache', urls });
  } catch {
    /* offline support is a bonus, never a blocker */
  }
}

export type Track = (event: string, data?: Record<string, string>) => void;

/**
 * Cookieless beacon. The author marks their own device by opening the link with ?a=1
 * (the MCP server hands them that link), so recipient counts exclude the author.
 */
export function createTracker(slug: string, store: Store): Track {
  const params = new URLSearchParams(location.search);
  if (params.get('a') === '1') {
    store.set('author', true);
    params.delete('a');
    const q = params.toString();
    history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
  }
  const author = store.get<boolean>('author', false);
  return (event, data = {}) => {
    const body = JSON.stringify({
      t: slug,
      e: event,
      a: author,
      ...(data.placement ? { p: data.placement } : {}),
    });
    try {
      if (!navigator.sendBeacon?.('/api/e', new Blob([body], { type: 'application/json' })))
        void fetch('/api/e', { method: 'POST', body, keepalive: true }).catch(() => {});
    } catch {
      /* analytics must never break the app */
    }
  };
}
