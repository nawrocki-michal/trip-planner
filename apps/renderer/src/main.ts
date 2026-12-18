import './fonts.ts';
import '@trip-planner/theme/styles.css';
import { h, replace } from '@trip-planner/dom';
import { t } from '@trip-planner/i18n';
import type { TripDocument } from '@trip-planner/schema';
import { renderApp } from './app.ts';
import { createTracker, setupOffline } from './pwa.ts';
import { createStore } from './store.ts';

const SITE_URL = import.meta.env.VITE_SITE_URL ?? 'https://trip-planner.example';
const SLUG_RE = /^\/t\/([A-Za-z0-9_-]{4,64})\/?$/;

function status(msg: string): void {
  replace(document.getElementById('app')!, h('p', { class: 'status' }, msg));
}

async function load(slug: string): Promise<TripDocument | null> {
  // The edge function inlines the document for a fast first paint.
  const inline = document.getElementById('trip-data');
  if (inline?.textContent) return JSON.parse(inline.textContent) as TripDocument;
  const res = await fetch(`/t/${slug}/trip.json`, { headers: { accept: 'application/json' } });
  if (!res.ok) return null;
  return (await res.json()) as TripDocument;
}

async function main(): Promise<void> {
  const slug = SLUG_RE.exec(location.pathname)?.[1];
  if (!slug) {
    location.replace(SITE_URL);
    return;
  }
  status(t('app.loading'));
  let doc: TripDocument | null;
  try {
    doc = await load(slug);
  } catch {
    doc = null;
  }
  if (!doc) {
    status(t(navigator.onLine ? 'app.not_found' : 'app.offline'));
    return;
  }
  try {
    const track = import.meta.env.PROD ? createTracker(slug, createStore(slug)) : () => {};
    renderApp(document.getElementById('app')!, doc, { slug, siteUrl: SITE_URL, track });
    const fromPwa = new URLSearchParams(location.search).get('src') === 'pwa';
    track('open', fromPwa ? { placement: 'pwa' } : {});
    addEventListener('appinstalled', () => track('install'));
    if (import.meta.env.PROD) void setupOffline();
  } catch (err) {
    console.error(err);
    status(t('app.invalid'));
  }
}

void main();
