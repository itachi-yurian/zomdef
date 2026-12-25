import { LIFT } from './looks.js';

// Everything that shows you where you aim, drawn over the world (and over the night) in world units.
const TAU = Math.PI * 2;
const disc = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); };

/** The skill bomb: how far you can throw, the way through the air, and the circle where it blows up. See Throwing.view. */
export function drawThrow(ctx, v, time) {
  const grow = 1 - (1 - Math.min(1, (time - v.born) / 0.14)) ** 3, color = v.hit ? '#ffb04a' : v.tint;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.2;
  disc(ctx, v.x, v.y, v.range + 8); ctx.stroke();

  ctx.fillStyle = color; ctx.globalAlpha = 0.17;
  disc(ctx, v.tx, v.ty, v.r * grow); ctx.fill();
  ctx.globalAlpha = 0.95; ctx.strokeStyle = 'rgba(20, 14, 34, 0.75)'; ctx.lineWidth = 5.5;
  disc(ctx, v.tx, v.ty, v.r * grow); ctx.stroke();
  ctx.strokeStyle = '#f1e6ff'; ctx.lineWidth = 2.8; ctx.setLineDash([17, 10]); ctx.lineDashOffset = -time * 26;
  disc(ctx, v.tx, v.ty, v.r * grow); ctx.stroke();
  ctx.setLineDash([]);

  // the way it takes: dots that run along (a high arc, or straight ahead)
  const dx = v.tx - v.x, dy = v.ty - v.y, far = Math.hypot(dx, dy), n = Math.max(3, Math.round(far / 21)), high = v.lob ? 12 + far * 0.13 : 0, run = (time * 2.4) % 1;
  for (let i = 0; i < n; i++) {
    const f = (i + run) / n;
    if (f * far < 20) continue; // (not over yourself)
    const x = v.x + dx * f, y = v.y - LIFT * (1 - f) + dy * f - Math.sin(f * Math.PI) * high, r = 2.1 + 1.5 * f;
    ctx.globalAlpha = 0.8; ctx.fillStyle = '#171026'; disc(ctx, x, y, r + 1.5); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; disc(ctx, x, y, r); ctx.fill();
  }
  // right here
  ctx.strokeStyle = '#171026'; ctx.lineWidth = 6; ctx.globalAlpha = 0.8; cross(ctx, v.tx, v.ty, 8);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.globalAlpha = 1; cross(ctx, v.tx, v.ty, 8);
}

function cross(ctx, x, y, r) {
  ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
}

/** You aim the gun yourself: where its bullets go. `l`: {x, y, a, from, to} */
export function drawSight(ctx, l) {
  const c = Math.cos(l.a), s = Math.sin(l.a), x0 = l.x + c * l.from, y0 = l.y + s * l.from - LIFT, x1 = l.x + c * l.to, y1 = l.y + s * l.to - LIFT;
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.5)'); g.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
  ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.strokeStyle = g; ctx.lineWidth = 2.4; ctx.setLineDash([9, 8]);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.setLineDash([]);
  if (l.stop) { ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'; disc(ctx, x1, y1, 3.4); ctx.fill(); }
}

/** Whom the aim assist has picked: four little arcs around their feet. */
export function drawMark(ctx, x, y, r, time) {
  ctx.lineCap = 'round';
  for (const [w, color] of [[4.6, 'rgba(40, 6, 10, 0.7)'], [2.3, '#ff7a6a']]) {
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) { const a = time * 1.6 + (i * TAU) / 4; ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.arc(x, y, r, a, a + 0.75); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
