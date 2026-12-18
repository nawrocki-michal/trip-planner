import type { SceneContext, SceneDraw } from './types.ts';

/** Sun (moon in dark mode) over the sea, rolling waves, a sailboat, a sandy shore. */
export function sea({ ctx, W, H, color, reduce, params, rnd }: SceneContext): SceneDraw {
  const horizon = H * 0.56;
  const R = rnd(11);
  const glints = Array.from({ length: Math.round(W / 14) }, () => ({
    x: R() * W,
    y: horizon + 6 + R() * (H - horizon - 20),
    w: 4 + R() * 10,
    p: R() * 6,
  }));
  const boats = params.boats !== false;

  return (t) => {
    const tt = reduce ? 0 : t;
    const g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, color('--sky-top'));
    g.addColorStop(1, color('--sky-bot'));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, horizon + 1);

    const sx = W * 0.74;
    const sy = horizon - H * 0.16;
    const r = Math.min(26, H * 0.14);
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = color('--sun');
    ctx.beginPath();
    ctx.arc(sx, sy, r * (1.6 + Math.sin(tt * 0.8) * 0.08), 0, 7);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, 7);
    ctx.fill();
    if (params.peak_label) {
      ctx.font = '600 11px Barlow, system-ui, sans-serif';
      ctx.fillStyle = color('--ink');
      ctx.globalAlpha = 0.8;
      ctx.fillText(params.peak_label, sx + r + 8, sy + 4);
      ctx.globalAlpha = 1;
    }

    const sg = ctx.createLinearGradient(0, horizon, 0, H);
    sg.addColorStop(0, color('--sea-top'));
    sg.addColorStop(1, color('--sea-bot'));
    ctx.fillStyle = sg;
    ctx.fillRect(0, horizon, W, H - horizon);

    // sun path on the water
    ctx.fillStyle = color('--sun');
    for (let i = 0; i < 7; i++) {
      const y = horizon + 6 + i * 8;
      const w = 30 - i * 3 + Math.sin(tt * 2 + i) * 4;
      ctx.globalAlpha = 0.5 - i * 0.05;
      ctx.fillRect(sx - w / 2, y, w, 2);
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = color('--foam');
    ctx.lineWidth = 1.5;
    for (const gl of glints) {
      const a = 0.25 + 0.35 * (0.5 + Math.sin(tt * 1.5 + gl.p) / 2);
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.moveTo(gl.x, gl.y);
      ctx.lineTo(gl.x + gl.w, gl.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (boats) {
      const bx = ((tt * 6) % (W + 80)) - 40;
      const by = horizon + 14 + Math.sin(tt * 1.6) * 1.5;
      ctx.fillStyle = color('--cable');
      ctx.beginPath();
      ctx.moveTo(bx - 14, by);
      ctx.lineTo(bx + 14, by);
      ctx.lineTo(bx + 9, by + 5);
      ctx.lineTo(bx - 9, by + 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color('--accent');
      ctx.beginPath();
      ctx.moveTo(bx, by - 1);
      ctx.lineTo(bx, by - 24);
      ctx.lineTo(bx + 12, by - 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color('--surface');
      ctx.beginPath();
      ctx.moveTo(bx - 1, by - 3);
      ctx.lineTo(bx - 1, by - 18);
      ctx.lineTo(bx - 10, by - 3);
      ctx.closePath();
      ctx.fill();
    }

    // shore with a wave washing in
    const wave = Math.sin(tt * 0.9) * 6;
    ctx.fillStyle = color('--sand');
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H * 0.78);
    ctx.quadraticCurveTo(W * 0.22, H * 0.8 + wave * 0.3, W * 0.48, H);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color('--foam');
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.78 - 2 + wave * 0.2);
    ctx.quadraticCurveTo(W * 0.22, H * 0.8 - 2 + wave * 0.5, W * 0.48 + wave, H);
    ctx.stroke();
    ctx.globalAlpha = 1;
    return !reduce;
  };
}
