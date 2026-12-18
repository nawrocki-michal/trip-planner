import type { SceneContext, SceneDraw } from './types.ts';

/** Dolomites skyline, a dome with a moving gondola, falling snow (from the PoC). */
export function mountains({ ctx, W, H, color, reduce, params, rnd }: SceneContext): SceneDraw {
  const R = rnd(7);
  const far: [number, number][] = [];
  let x = -10;
  while (x < W + 20) {
    far.push([x, H * (0.42 + R() * 0.22)]);
    x += 8 + R() * 22;
    far.push([x, H * (0.28 + R() * 0.18)]);
    x += 6 + R() * 18;
  }
  const snow = params.snow !== false;
  const gondola = params.gondola !== false;
  const flakes = snow
    ? Array.from({ length: Math.round(W / 7) }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.6 + Math.random() * 1.8,
        v: 0.15 + Math.random() * 0.45,
        p: Math.random() * 6,
      }))
    : [];
  const domeY = (px: number) => {
    const u = px / W;
    const d = u - 0.58;
    return H * (0.47 + Math.min(0.5, d * d * 1.9) + (Math.abs(d) < 0.07 ? -0.01 : 0));
  };

  return (t) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, color('--sky-top'));
    g.addColorStop(0.75, color('--sky-bot'));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // far jagged ridge
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (const [fx, fy] of far) ctx.lineTo(fx, fy);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = color('--far');
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = color('--far-snow');
    ctx.globalAlpha = 0.55;
    far.forEach(([fx, fy], i) => {
      if (i % 2) {
        ctx.beginPath();
        ctx.moveTo(fx - 7, fy + 12);
        ctx.lineTo(fx, fy);
        ctx.lineTo(fx + 6, fy + 10);
        ctx.closePath();
        ctx.fill();
      }
    });
    ctx.restore();
    ctx.globalAlpha = 1;
    // dome
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let px = 0; px <= W; px += 4) ctx.lineTo(px, domeY(px));
    ctx.lineTo(W, H);
    ctx.closePath();
    const ng = ctx.createLinearGradient(0, H * 0.45, 0, H);
    ng.addColorStop(0, color('--near'));
    ng.addColorStop(1, color('--near-shade'));
    ctx.fillStyle = ng;
    ctx.fill();
    // forest dots
    ctx.fillStyle = color('--far');
    const F = rnd(3);
    for (let i = 0; i < 70; i++) {
      const fx = F() * W;
      const base = domeY(fx) + 10 + F() * (H - domeY(fx));
      if (base > H - 2) continue;
      ctx.beginPath();
      ctx.moveTo(fx, base - 7);
      ctx.lineTo(fx - 3, base);
      ctx.lineTo(fx + 3, base);
      ctx.closePath();
      ctx.fill();
    }
    const sx = W * 0.58;
    const sy = domeY(sx) - 6;
    const label = () => {
      if (!params.peak_label) return;
      ctx.font = '600 11px Barlow, system-ui, sans-serif';
      ctx.fillStyle = color('--ink');
      ctx.globalAlpha = 0.8;
      ctx.fillText(params.peak_label, sx + 10, sy - 2);
      ctx.globalAlpha = 1;
    };
    if (gondola) {
      const vx = W * 0.06;
      const vy = H - 6;
      ctx.strokeStyle = color('--cable');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.quadraticCurveTo((vx + sx) / 2, (vy + sy) / 2 + 12, sx, sy);
      ctx.stroke();
      ctx.fillStyle = color('--ink');
      ctx.fillRect(sx - 7, sy - 6, 14, 8);
      label();
      for (let k = 0; k < 4; k++) {
        const u = ((reduce ? 0 : t * 0.03) + k / 4) % 1;
        const cx = (1 - u) * (1 - u) * vx + 2 * (1 - u) * u * ((vx + sx) / 2) + u * u * sx;
        const cy = (1 - u) * (1 - u) * vy + 2 * (1 - u) * u * ((vy + sy) / 2 + 12) + u * u * sy;
        ctx.strokeStyle = color('--cable');
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy + 4);
        ctx.stroke();
        ctx.fillStyle = color('--cabin');
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(cx - 4, cy + 4, 8, 7, 2);
        else ctx.rect(cx - 4, cy + 4, 8, 7);
        ctx.fill();
      }
    } else label();
    if (flakes.length) {
      ctx.fillStyle = color('--flake');
      ctx.globalAlpha = 0.85;
      for (const f of flakes) {
        if (!reduce) {
          f.y += f.v;
          f.x += Math.sin(t + f.p) * 0.25;
          if (f.y > H + 3) {
            f.y = -3;
            f.x = Math.random() * W;
          }
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    return !reduce;
  };
}
