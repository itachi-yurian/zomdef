import { EMOTE_COOLDOWN, danceTime, emoteInfo, gestureTime, isDance } from '@zd/shared';

/**
 * Who is waving or dancing, and how far they are with it. The server says who does what (see backend/src/game/Emotes.js);
 * a dance keeps time with its clock, so everybody who dances the same one moves in step. Your own begins the moment you
 * choose it and is over the moment you do anything else: the server comes to the same conclusion a little later.
 */
export class Emotes {
  constructor(game) {
    this.g = game;
    this._last = -Infinity; // when you began your last one
    this.fill(game.init.emotes);
  }

  /** What everybody is doing right now ({player id: emote}): when you come (back) into the match. */
  fill(list) {
    this.known = !!list; // (a server from before there were emotes sends none)
    for (const p of this.g.entities.values()) this._set(p, list?.[p.id] ?? null, true);
  }

  /** Seconds on the server's clock: the beat everybody dances to. */
  get clock() { return (performance.now() + (this.g.interp.offset ?? 0)) / 1000; }

  _set(p, id, sure = false) {
    const e = id ? emoteInfo(id) : null;
    p.move = e && { e, at: 0, t0: this.g.time, sure }; // sure: the server has said so too
    if (e) this._go(p.move);
  }

  /** How many rounds of it have gone by. */
  _go(m) { m.at = isDance(m.e) ? this.clock / danceTime(m.e) : (this.g.time - m.t0) / m.e.secs; }

  /** The server: somebody does something (`e.e`), or stops it (null). */
  heard({ p: id, e }) {
    const g = this.g, p = g.entities.get(id);
    if (!p) return;
    if (id === g.me) { // you have seen it already
      if (e) { if (p.move?.e.id === e) p.move.sure = true; } else if (p.move?.sure) p.move = null; // (not sure yet: that was about the one before)
      return;
    }
    this._set(p, e, true);
    if (p.move) g.audio.emote(p);
  }

  /** You would like to do this one. True if you do. */
  async play(id) {
    const g = this.g, me = g.entities.get(g.me), e = emoteInfo(id), now = performance.now();
    if (!this.known || !me || !e || g.ended || !g.alive || me.vehicle || me.seated || me.dashing || now - this._last < EMOTE_COOLDOWN * 1000) return false;
    this._last = now;
    g.cancelBuild();
    this._set(me, id);
    g.audio.emote(me);
    const mine = me.move, r = await g.socket.request('game:emote', { id });
    if (!r?.ok && me.move === mine) me.move = null;
    return !!r?.ok;
  }

  /** You do something else. */
  stop() {
    const me = this.g.entities.get(this.g.me);
    if (me) me.move = null;
  }

  update() {
    for (const p of this.g.entities.values()) {
      const m = p.move;
      if (!m) continue;
      this._go(m);
      if (!isDance(m.e) && this.g.time - m.t0 >= gestureTime(m.e)) p.move = null;
    }
  }
}
