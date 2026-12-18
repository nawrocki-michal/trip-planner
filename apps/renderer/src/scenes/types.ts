import type { Theme } from '@trip-planner/schema';

export interface SceneContext {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  /** Reads a CSS colour token, e.g. color('--sky-top'). Re-read on theme change. */
  color: (token: string) => string;
  reduce: boolean;
  params: Theme['params'];
  /** Seeded generator for stable shapes (ridges, trees) across frames. */
  rnd: (seed: number) => () => number;
}

/** Draws one frame at time t (seconds); returns whether to keep animating. */
export type SceneDraw = (t: number) => boolean;
export type Scene = (c: SceneContext) => SceneDraw;
