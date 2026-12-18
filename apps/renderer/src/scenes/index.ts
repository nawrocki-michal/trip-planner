import type { Theme } from '@trip-planner/schema';
import { type RenderedScene, SCENE_FALLBACK } from '@trip-planner/theme';
import { city } from './city.ts';
import { mountains } from './mountains.ts';
import { sea } from './sea.ts';
import type { Scene } from './types.ts';

const SCENES: Record<RenderedScene, Scene> = { mountains, sea, city };

const rnd = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
};

/** Animated hero header. Pauses when hidden, honours prefers-reduced-motion. */
export function mountScene(cv: HTMLCanvasElement, theme: Theme): void {
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const scene = SCENES[SCENE_FALLBACK[theme.scene]];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const colors = new Map<string, string>();
  const color = (n: string) => {
    let v = colors.get(n);
    if (v === undefined) {
      v = getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';
      colors.set(n, v);
    }
    return v;
  };
  let draw = () => false as boolean;
  let raf: number | null = null;
  const t0 = performance.now();

  const size = () => {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr;
    cv.height = r.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const frame = scene({ ctx, W: r.width, H: r.height, color, reduce, params: theme.params, rnd });
    draw = () => frame((performance.now() - t0) / 1000);
  };
  const loop = () => {
    const more = draw();
    raf = more && !document.hidden ? requestAnimationFrame(loop) : null;
  };
  const restart = () => {
    colors.clear();
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  };
  size();
  restart();
  addEventListener('resize', () => {
    size();
    restart();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', restart);
  new MutationObserver(restart).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) restart();
  });
}
