import './fonts.ts';
import '@trip-planner/theme/styles.css';
import './landing.css';
import { adoptCss } from '@trip-planner/dom';
import { themeCss } from '@trip-planner/theme';
import { mountScene } from './scenes/index.ts';

adoptCss(themeCss('rose', 'mountains'));
mountScene(document.getElementById('sky') as HTMLCanvasElement, {
  scene: 'mountains',
  palette: 'rose',
  params: { gondola: true, snow: true },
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
