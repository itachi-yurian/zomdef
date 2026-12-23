import { nameStyle } from '@zd/shared';

/**
 * Writes a name in the colours its owner chose (`id` of NAMES), from `x` on, standing on the line `y`, `w` wide and with
 * letters of the size `fs`; ctx.font is set already. `t`: seconds, for those that move. False if it has no colours.
 */
export function writeName(ctx, text, x, y, w, fs, id, t = 0) {
  const s = nameStyle(id);
  if (!s) return false;
  const c = s.colors;
  let g;
  if (s.flow) { // the colours run along it
    const long = Math.max(w * 1.3, fs * 6), o = ((t * 0.22) % 1) * long;
    g = ctx.createLinearGradient(x - o, 0, x - o + long * 2, 0);
    for (let k = 0; k < 2; k++) for (let i = 0; i < c.length; i++) g.addColorStop((k + i / c.length) / 2, c[i]);
    g.addColorStop(1, c[0]);
  } else {
    g = ctx.createLinearGradient(0, y - fs * 0.76, 0, y);
    for (let i = 0; i < c.length; i++) g.addColorStop(i / (c.length - 1), c[i]);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
  const u = (t % 3.2) / 0.9; // now and then a light runs through it
  if (s.shine && u < 1) {
    const at = x - fs + u * (w + fs * 2), k = fs * 0.75;
    g = ctx.createLinearGradient(at - k, 0, at + k, fs * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillText(text, x, y);
  }
  return true;
}
