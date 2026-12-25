import { BUILDINGS, MAP_TILES, RULES, TILE_SIZE, turretStats } from '@zd/shared';
import { TURRET_PIVOT } from './looks.js';

// Build mode, drawn over the world (and over the night): the plan, the pieces on their way, and the one under your thumb.
const TAU = Math.PI * 2, T = TILE_SIZE;
const FILL = ['#3ddc5a', '#ffb52e', '#ff3b3b'], EDGE = ['#d6ffde', '#ffe9b0', '#ffc0c0']; // fine, too dear, no room

/** The sprite of a piece that is not there yet. Walls join those beside them: `beside(tx, ty)`. */
function piece(ctx, r, type, tx, ty, rot, alpha, red, beside) {
  const art = r.assets, pen = r.pen, [bw, bh] = BUILDINGS[type].size, w = rot ? bh : bw, h = rot ? bw : bh, cx = (tx + w / 2) * T, cy = (ty + h / 2) * T;
  const [name, frame] = art.building(type, 1, false, (beside(tx + w, ty) ? 2 : 0) | (beside(tx - 1, ty) ? 8 : 0), rot === 1), sh = art.sheet(name), i = sh.id(frame);
  ctx.globalAlpha = alpha;
  pen.put(ctx, sh, i, cx, cy);
  if (BUILDINGS[type].turret) { const hs = art.sheet(`b_head_${type}`); pen.put(ctx, hs, hs.id('1/5'), cx, cy - TURRET_PIVOT); }
  if (red) { const g = r.ghosts.frame(sh, i, '#ff3b3b'); if (g) { ctx.globalAlpha = 0.5; pen.cell(ctx, g, cx, cy); } }
}

/** "Here": four corners around it, also over the sprite and beside a finger. */
function corners(ctx, x0, y0, x1, y1, color) {
  const n = 9;
  for (const [w, c] of [[6, 'rgba(16, 24, 36, 0.7)'], [3, color]]) {
    ctx.strokeStyle = c; ctx.lineWidth = w;
    ctx.beginPath();
    for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]]) { ctx.moveTo(x + dx * n, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * n); }
    ctx.stroke();
  }
}

const box = (ctx, x, y, w, h, q) => { ctx.beginPath(); ctx.roundRect(x * T + q, y * T + q, w * T - 2 * q, h * T - 2 * q, 5); };

/** `v`: BuildMode.view, `r`: the renderer, `world`: what stands already. */
export function drawBuild(ctx, r, v, world, time) {
  const { type, w, h, rot, me } = v, def = BUILDINGS[type], pulse = 0.5 + 0.5 * Math.sin(time * 5);
  ctx.lineCap = 'round';
  if (me) { // how far you reach
    ctx.strokeStyle = '#fff'; ctx.globalAlpha = 0.22; ctx.lineWidth = 2; ctx.setLineDash([4, 9]);
    ctx.beginPath(); ctx.arc(me.x, me.y, RULES.buildRange, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }
  const [pw, ph] = def.size; // (what the plan shows is not turned)
  for (const [tx, ty] of v.plan) {
    if (Math.hypot((tx + pw / 2) * T - (me?.x ?? 0), (ty + ph / 2) * T - (me?.y ?? 0)) > 900) continue;
    box(ctx, tx, ty, pw, ph, 3);
    ctx.globalAlpha = 0.13; ctx.fillStyle = '#c9ffd6'; ctx.fill();
    ctx.globalAlpha = 0.5; ctx.strokeStyle = '#e6ffec'; ctx.lineWidth = 1.7; ctx.setLineDash([5, 5]); ctx.stroke();
  }
  ctx.setLineDash([]);
  if (v.next) { // (with a mouse: where the space bar builds)
    box(ctx, v.next[0], v.next[1], v.next[2] ? ph : pw, v.next[2] ? pw : ph, 2);
    ctx.globalAlpha = 0.16 + 0.16 * pulse; ctx.fillStyle = '#8dffab'; ctx.fill();
    ctx.globalAlpha = 0.95; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4; ctx.stroke();
  }

  for (const [tx, ty, st] of v.tiles) {
    box(ctx, tx, ty, w, h, 0.5);
    ctx.globalAlpha = st === 0 ? 0.32 + 0.12 * pulse : 0.36; ctx.fillStyle = FILL[st]; ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = EDGE[st]; ctx.lineWidth = 2; ctx.stroke();
  }
  const cx = (v.tx + w / 2) * T, cy = (v.ty + h / 2) * T;
  const reach = def.turret ? turretStats(type, 1).range : def.frost ? def.frost.radius[0] : def.mine ? def.mine.radius[0] : def.repairer ? def.repairer.radius : 0;
  if (reach) { ctx.strokeStyle = '#fff'; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.arc(cx, cy, reach, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }

  // the pieces themselves, the upper ones first
  const row = new Set(v.tiles.filter((t) => t[2] < 2).map(([tx, ty]) => ty * MAP_TILES + tx));
  for (const [t, s] of v.sent) if (s.ty * MAP_TILES + s.tx === t && !world.tile[t]) row.add(t);
  const beside = (tx, ty) => { if (row.has(ty * MAP_TILES + tx)) return true; const b = world.tile[ty * MAP_TILES + tx]; return !!b && (b.type.endsWith('_wall') || (b.type.endsWith('_gate') && b.w > b.h)); };
  for (const [t, s] of v.sent) if (s.ty * MAP_TILES + s.tx === t && !world.tile[t]) piece(ctx, r, s.type, s.tx, s.ty, s.rot, 0.62, false, beside);
  for (const [tx, ty, st] of v.tiles.length > 1 ? [...v.tiles].sort((a, b) => a[1] - b[1]) : v.tiles) piece(ctx, r, type, tx, ty, rot, st ? 0.6 : 0.86, st === 2, beside);
  ctx.globalAlpha = 1;
  r.pen.world(ctx);
  const color = ['#fff', '#ffd07a', '#ff9c94'][v.tiles[0][2]];
  if (v.under && !v.row) { // it is below your finger: lines that show from under it which tile it is
    for (const [lw, c] of [[5, 'rgba(16, 24, 36, 0.55)'], [2.4, color]]) {
      ctx.strokeStyle = c; ctx.lineWidth = lw;
      ctx.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(cx + dx * 48, cy + dy * 48); ctx.lineTo(cx + dx * 104, cy + dy * 104); }
      ctx.stroke();
    }
  }
  if (!v.row) { const q = 3.5 + 2.5 * pulse; corners(ctx, cx - (w * T) / 2 - q, cy - (h * T) / 2 - q - (def.blocks ? 7 : 0), cx + (w * T) / 2 + q, cy + (h * T) / 2 + q, color); }
}
