import type { SceneContext, SceneDraw } from './types.ts';

interface Building {
  x: number;
  w: number;
  h: number;
  roof: 'flat' | 'dome' | 'spire' | 'gable';
  windows: { x: number; y: number; p: number }[];
}

/** Layered skyline with twinkling windows and a tram crossing the street. */
export function city({ ctx, W, H, color, reduce, params, rnd }: SceneContext): SceneDraw {
  const flavour = params.skyline ?? 'old_town';
  const street = H - 18;
  const hill = (x: number) =>
    flavour === 'hills' ? H * 0.16 * Math.max(0, Math.sin((x / W) * Math.PI * 1.6 + 0.4)) : 0;

  const layer = (seed: number, minH: number, maxH: number, roofs: Building['roof'][], lit: boolean) => {
    const R = rnd(seed);
    const out: Building[] = [];
    let x = -6;
    while (x < W + 6) {
      const w = 16 + R() * (flavour === 'modern' ? 22 : 30);
      const tall = flavour === 'modern' && R() > 0.6 ? 1.6 : 1;
      const h = (minH + R() * (maxH - minH)) * H * tall;
      const roof = roofs[Math.floor(R() * roofs.length)]!;
      const windows: Building['windows'] = [];
      if (lit) {
        // y = height above the building base
        for (let wy = 8; wy < h - 6; wy += 9)
          for (let wx = x + 4; wx < x + w - 5; wx += 7)
            if (R() > 0.55) windows.push({ x: wx, y: wy, p: R() * 6 });
      }
      out.push({ x, w, h, roof, windows });
      x += w + (flavour === 'modern' ? 3 : 1);
    }
    return out;
  };
  const far = layer(5, 0.3, 0.55, ['dome', 'spire', 'flat', 'gable'], false);
  const near = layer(9, 0.18, flavour === 'modern' ? 0.42 : 0.34, ['gable', 'flat', 'gable'], true);

  const drawLayer = (bs: Building[], fill: string, lift: number) => {
    ctx.fillStyle = fill;
    for (const b of bs) {
      const base = street - hill(b.x + b.w / 2) * lift;
      const top = base - b.h;
      ctx.fillRect(b.x, top, b.w, b.h + 2);
      ctx.beginPath();
      if (b.roof === 'dome') {
        ctx.arc(b.x + b.w / 2, top, b.w / 2.4, Math.PI, 0);
      } else if (b.roof === 'spire') {
        ctx.moveTo(b.x + b.w * 0.3, top);
        ctx.lineTo(b.x + b.w / 2, top - b.w * 1.1);
        ctx.lineTo(b.x + b.w * 0.7, top);
      } else if (b.roof === 'gable') {
        ctx.moveTo(b.x - 1, top);
        ctx.lineTo(b.x + b.w / 2, top - b.w * 0.35);
        ctx.lineTo(b.x + b.w + 1, top);
      }
      ctx.fill();
    }
  };

  return (t) => {
    const tt = reduce ? 0 : t;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, color('--sky-top'));
    g.addColorStop(0.8, color('--sky-bot'));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    drawLayer(far, color('--bld-far'), 1);
    drawLayer(near, color('--bld-near'), 0.6);
    ctx.fillStyle = color('--window');
    for (const b of near) {
      const base = street - hill(b.x + b.w / 2) * 0.6;
      for (const w of b.windows) {
        ctx.globalAlpha = 0.55 + 0.45 * Math.max(0, Math.sin(tt * 0.7 + w.p));
        ctx.fillRect(w.x, base - w.y, 3, 4);
      }
    }
    ctx.globalAlpha = 1;

    if (params.peak_label) {
      ctx.font = '600 11px Barlow, system-ui, sans-serif';
      ctx.fillStyle = color('--ink');
      ctx.globalAlpha = 0.8;
      ctx.fillText(params.peak_label, W * 0.62, H * 0.3);
      ctx.globalAlpha = 1;
    }

    // street, overhead wire and a tram
    ctx.fillStyle = color('--bld-near');
    ctx.fillRect(0, street, W, H - street);
    ctx.strokeStyle = color('--cable');
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, street - 22);
    ctx.lineTo(W, street - 22);
    ctx.stroke();
    const tx = ((W * 0.35 + tt * 18) % (W + 120)) - 60;
    ctx.fillStyle = color('--accent');
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(tx - 24, street - 16, 48, 15, 3);
    else ctx.rect(tx - 24, street - 16, 48, 15);
    ctx.fill();
    ctx.fillStyle = color('--window');
    for (let i = 0; i < 4; i++) ctx.fillRect(tx - 20 + i * 11, street - 13, 7, 5);
    ctx.strokeStyle = color('--cable');
    ctx.beginPath();
    ctx.moveTo(tx, street - 16);
    ctx.lineTo(tx + 6, street - 22);
    ctx.stroke();
    return !reduce;
  };
}
