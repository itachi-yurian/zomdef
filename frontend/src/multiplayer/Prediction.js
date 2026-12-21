import { stepPlayer, tickDash, dashState, setDashState, TICK_DT, PLAYER } from '@zd/shared';

/**
 * Client-side prediction + server reconciliation for the local player.
 * Every command is applied locally right away with the same shared `stepPlayer` the server
 * uses. When a snapshot arrives we rewind to the authoritative position (as of the last
 * acknowledged command) and replay the commands the server has not processed yet.
 * Dash timers are part of the state: each pending command remembers them as they were before it,
 * so a replay starts from the right point.
 */
export class Prediction {
  constructor(world, x, y, startSeq = 0) {
    this.world = world;
    this.pos = { x, y, dashT: 0, dashCd: 0, dashX: 1, dashY: 0, speedMult: 1, riding: false };
    this.prev = { x, y };
    this.seq = startSeq;
    this.pending = []; // {cmd, d}: a command not acknowledged yet + the dash state before it
    this.tmp = { x, y, dashT: 0, dashCd: 0, dashX: 1, dashY: 0, speedMult: 1, riding: false };
    this.errX = 0; // visual error smoothing after a correction
    this.errY = 0;
    this.others = []; // other standing players ({x, y}): the server pushes overlapping players apart
    this.dashed = false; // a dash started on the last apply()
  }

  /** Mirror of the server's player separation for our side: we move by half of any overlap. */
  _pushOut(p) {
    const min = PLAYER.radius * 2;
    for (const o of this.others) {
      const dx = p.x - o.x, dy = p.y - o.y, d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), push = (min - d) / 2;
      this.world.resolveCircle(p.x + (dx / d) * push, p.y + (dy / d) * push, PLAYER.radius, p);
    }
  }

  /** Apply one input step; returns the command to send to the server. */
  apply(mx, my, aim, dash = false) {
    this.prev.x = this.pos.x;
    this.prev.y = this.pos.y;
    const cmd = { seq: this.seq++, mx, my, aim };
    if (dash) cmd.dash = true;
    const d = dashState(this.pos);
    tickDash(this.pos);
    this.pos.dashStarted = false;
    stepPlayer(this.world, this.pos, cmd, TICK_DT);
    this.dashed = !!this.pos.dashStarted;
    if (dash && !this.dashed) delete cmd.dash; // only ask the server for a dash we are showing (same timers there)
    if (this.others.length) this._pushOut(this.pos);
    this.pending.push({ cmd, d });
    if (this.pending.length > 120) this.pending.shift(); // ~6s without acks: stop growing
    return cmd;
  }

  /** Re-sync (new match, or after a reconnect where the server told us where to resume). */
  reset(x, y, nextSeq) {
    this.pos.x = this.prev.x = x;
    this.pos.y = this.prev.y = y;
    this.pending.length = 0;
    this.errX = this.errY = 0;
    if (nextSeq !== undefined) this.seq = Math.max(this.seq, nextSeq);
  }

  reconcile(sx, sy, ackSeq) {
    while (this.pending.length && this.pending[0].cmd.seq <= ackSeq) this.pending.shift();
    const t = this.tmp;
    t.x = sx;
    t.y = sy;
    t.speedMult = this.pos.speedMult;
    t.riding = this.pos.riding;
    setDashState(t, this.pending.length ? this.pending[0].d : dashState(this.pos));
    for (const { cmd } of this.pending) {
      tickDash(t);
      stepPlayer(this.world, t, cmd, TICK_DT);
      if (this.others.length) this._pushOut(t);
    }
    setDashState(this.pos, dashState(t));
    const dx = t.x - this.pos.x, dy = t.y - this.pos.y;
    const err = Math.hypot(dx, dy);
    if (err < 0.5) return 0; // within network rounding: keep the smooth predicted position
    if (err > 120) { // teleport-sized disagreement: snap
      this.pos.x = this.prev.x = t.x;
      this.pos.y = this.prev.y = t.y;
      this.errX = this.errY = 0;
      return err;
    }
    // Small correction: move to the authoritative result but hide the jump visually.
    this.errX -= dx; // render offset = old - new, so the picture does not jump...
    this.errY -= dy;
    this.pos.x = t.x;
    this.pos.y = t.y;
    this.prev.x += dx; // ...and prev moves with pos so interpolation stays continuous
    this.prev.y += dy;
    return err;
  }

  decayError(dt) {
    const k = Math.exp(-12 * dt);
    this.errX *= k;
    this.errY *= k;
    if (Math.abs(this.errX) < 0.01) this.errX = 0;
    if (Math.abs(this.errY) < 0.01) this.errY = 0;
  }
}
