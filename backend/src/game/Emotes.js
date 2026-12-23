import { emoteInfo, canEmote, isDance, gestureTime, EMOTE_COOLDOWN } from '@zd/shared';

const fail = (error) => ({ ok: false, error });

/**
 * Gestures and dances. They change nothing in the match: whoever dances stands still, can be hit like anybody else,
 * and stops by doing anything else. The clients draw them; here is only who does what, so that everybody sees it.
 */
export class Emotes {
  constructor(room) { this.room = room; }

  /** Standing on their own two feet, with nothing else to do. */
  _free(p) { return p.alive && !p.riding && !p.seatOf && p.dashT <= 0 && !p.fire && !p.use; }

  /** `p` wants to do `id` (null: stop). `owned`: the emotes they bought or were given. */
  play(p, id, owned = []) {
    const { room } = this;
    if (id === null) { this.stop(p); return { ok: true }; }
    const e = emoteInfo(id);
    if (!e) return fail('unknown_item');
    if (!canEmote(id, p.level, owned)) return fail('locked');
    if (!this._free(p)) return fail('not_now');
    if (room.time - p.emoteAt < EMOTE_COOLDOWN) return fail('too_fast');
    p.emoteAt = p.activeAt = room.time;
    p.emote = { id, zombie: p.zombie, until: isDance(e) ? Infinity : room.time + gestureTime(e) };
    room.event({ k: 'emote', p: p.id, e: id });
    if (!p.bot) room.bots?.saw(p, e);
    return { ok: true };
  }

  stop(p) {
    if (!p.emote) return;
    p.emote = null;
    this.room.event({ k: 'emote', p: p.id, e: null });
  }

  update() {
    const { time } = this.room;
    for (const p of this.room.players.values()) {
      const e = p.emote;
      if (!e) continue;
      if (time >= e.until) p.emote = null; // (everybody knows how long a gesture takes)
      else if (p.moving || !this._free(p) || p.zombie !== e.zombie || p.lastHurt > p.emoteAt) this.stop(p);
    }
  }

  /** For somebody who comes (back) into the match: {player id: emote}. */
  netState() {
    const out = {};
    for (const p of this.room.players.values()) if (p.emote) out[p.id] = p.emote.id;
    return out;
  }
}
