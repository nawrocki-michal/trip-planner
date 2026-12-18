import './fonts.ts';
import '@trip-planner/theme/styles.css';
import './landing.css';
import { t } from '@trip-planner/i18n';
import { themeCss } from '@trip-planner/theme';
import { mountScene } from './scenes/index.ts';

const style = document.createElement('style');
style.textContent = themeCss('rose', 'mountains');
document.head.appendChild(style);
mountScene(document.getElementById('sky') as HTMLCanvasElement, {
  scene: 'mountains',
  palette: 'rose',
  params: { gondola: true, snow: true },
});

const toast = document.getElementById('toast')!;
document.getElementById('copy')?.addEventListener('click', async () => {
  const url = document.getElementById('mcp-url')!.textContent ?? '';
  try {
    await navigator.clipboard.writeText(url);
    toast.textContent = t('landing.copied');
  } catch {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('mcp-url')!);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(r);
    toast.textContent = t('landing.selected');
  }
  toast.hidden = false;
  setTimeout(() => {
    toast.hidden = true;
  }, 1800);
});

// Visits that came from the "Made with Trip Planner" CTA of a trip app (cookieless, see /privacy).
const params = new URLSearchParams(location.search);
const src = params.get('src');
if (src && import.meta.env.PROD) {
  const body = JSON.stringify({
    t: params.get('t') ?? 'landing',
    e: 'landing',
    p: src.replace(/[^a-z_]/g, ''),
  });
  navigator.sendBeacon?.('/api/e', new Blob([body], { type: 'application/json' }));
}
