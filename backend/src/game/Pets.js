import { AMMO, DROP, DROPS, PET, createRng, petDamage, rollDrop } from '@zd/shared';

/**
 * Loot that zombies leave behind, and the pets that fetch it. A pet has no place of its own here: the server only
 * decides what it does ("fetch this", "bite that") and every client lets it run there. That way pets cost next to nothing.
 * In Ranked they only keep you company: nobody has more help than anybody else.
 */
export class Pets {
  constructor(room) {
    this.room = room;
    this.on = room.zombieMode && !room.tutorial;
    this.drops = new Map(); // id -> {id, d: kind, x, y, until, busy}
    this.trips = []; // {p, d, at}: on the way with a piece of loot
    this.strikes = []; // {p, z, at}: about to bite
    this.rng = createRng(room.seed ^ 0x517cc1b7).next; // its own dice: loot never changes what else happens in a match
  }

  // ---- loot ---------------------------------------------------------------------------------
  /** A zombie died: sometimes it leaves something behind. */
  left(z) {
    if (!this.on) return;
    if (this.rng() >= (DROP.by[z.type] ?? DROP.chance)) return;
    const n = z.type === 'boss' ? DROP.boss : 1, turn = this.rng() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const r = n > 1 ? 34 : 0, a = turn + (i / n) * Math.PI * 2;
      this.drop(rollDrop(this.rng()), z.x + Math.cos(a) * r, z.y + Math.sin(a) * r);
    }
  }

  drop(kind, x, y) {
    if (this.drops.size >= DROP.most) { const old = [...this.drops.values()].find((d) => !d.busy); if (!old) return null; this._gone(old); }
    const d = { id: this.room.nextId(), d: kind, x: Math.round(x), y: Math.round(y), until: this.room.time + DROP.seconds, busy: false };
    this.drops.set(d.id, d);
    this.room.event({ k: 'drop', id: d.id, d: kind, x: d.x, y: d.y });
    return d;
  }

  _gone(d, extra) {
    this.drops.delete(d.id);
    this.room.event({ k: 'dropx', id: d.id, ...extra });
  }

  /** Could this player use it right now? (Nobody picks up what they have no room for.) */
  wants(p, d) {
    if (d.d === 'medkit') return p.health < p.maxHealth;
    if (d.d !== 'ammo') return (this.room.poolOf(p)?.room(d.d) ?? 0) > 0;
    const w = p.weapon.ammo;
    return p.reserve.pistol < p.ammoMax('pistol') || (!!w && p.reserve[w] < p.ammoMax(w));
  }

  take(p, d, pet = false) {
    const n = DROPS[d.d].n;
    let got = n, res = d.d;
    if (d.d === 'medkit') p.health = Math.min(p.maxHealth, p.health + n);
    else if (d.d === 'ammo') {
      const w = p.weapon.ammo && p.weapon.ammo !== 'pistol' && p.reserve[p.weapon.ammo] < p.ammoMax(p.weapon.ammo) ? p.weapon.ammo : 'pistol';
      got = w === 'pistol' ? n : Math.max(1, Math.round(AMMO[w].pack / 4)); // for the gun in your hand
      const before = p.reserve[w];
      p.addAmmo(w, got);
      got = p.reserve[w] - before;
      res = w;
    } else got = this.room.resources.give(p, d.d, n);
    p.dirty = true;
    this._gone(d, { p: p.id, r: res, n: got, ...(pet && { pet: 1 }) });
  }

  // ---- pets ----------------------------------------------------------------------------------
  update(dt) {
    if (!this.on) return;
    const room = this.room, now = room.time;
    for (const d of this.drops.values()) if (!d.busy && now >= d.until) this._gone(d);
    for (let i = this.trips.length - 1; i >= 0; i--) {
      const t = this.trips[i];
      if (now < t.at) continue;
      this.trips.splice(i, 1);
      if (room.players.get(t.p.id) === t.p && t.p.alive && !t.p.zombie) this.take(t.p, t.d, true);
      else this._gone(t.d); // nobody there to bring it to
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      if (now < s.at) continue;
      this.strikes.splice(i, 1);
      this._hit(s);
    }
    for (const p of room.players.values()) {
      if (p.state > 1 || p.zombie) continue; // dead (your pet waits for you), or turned (it keeps its distance)
      if (p.alive && this.drops.size) this._pickUp(p);
      if (room.ranked || p.pet === 'none' || p.riding || p.seatOf || (p.petCd -= dt) > 0) continue; // (on wheels it just rides along)
      p.petCd = 0.2; // nothing to do: look again soon
      if (p.alive && this._fetch(p)) continue;
      this._strike(p); // also while you are down: it stands by you
    }
  }

  /** Walk (or drive) over loot to take it. */
  _pickUp(p) {
    const r = DROP.take + (p.riding ? 10 : 0);
    for (const d of this.drops.values()) if (!d.busy && Math.abs(d.x - p.x) < r && Math.abs(d.y - p.y) < r && this.wants(p, d)) this.take(p, d);
  }

  _fetch(p) {
    let best = null, bd = PET.fetch;
    for (const d of this.drops.values()) {
      const far = Math.hypot(d.x - p.x, d.y - p.y);
      if (!d.busy && far < bd && this.wants(p, d)) { bd = far; best = d; }
    }
    if (!best) return false;
    const t = 0.25 + (2 * bd) / PET.speed;
    best.busy = true;
    this.trips.push({ p, d: best, at: this.room.time + t });
    this.room.event({ k: 'petgo', p: p.id, d: best.id, t: Math.round(t * 100) / 100 });
    p.petCd = t + PET.fetchPause;
    return true;
  }

  _strike(p) {
    const room = this.room;
    let best = null, bd = PET.reach;
    room.zhash.forEachNear(p.x, p.y, PET.reach, (z) => {
      const far = Math.hypot(z.x - p.x, z.y - p.y);
      if (!z.dead && far < bd) { bd = far; best = z; }
    });
    if (!best || !room.lineClear(p.x, p.y, best.x, best.y)) return;
    p.petCd = PET.strikeEvery;
    this.strikes.push({ p, z: best, at: room.time + PET.strikeDelay });
    room.fx('pet', best.x, best.y, { p: p.id, z: best.id });
  }

  _hit({ p, z }) {
    const room = this.room;
    if (z.dead || z.under || !room.zombies.has(z.id) || room.players.get(p.id) !== p) return;
    const slow = z.type === 'boss' ? (1 + PET.slow) / 2 : PET.slow;
    if (!(z.slowUntil > room.time && z.slowMult < slow)) z.slowMult = slow;
    z.slowUntil = Math.max(z.slowUntil, room.time + PET.slowFor);
    room.combat.damageZombie(z, petDamage(z.maxHp), p.id, Math.atan2(p.y - z.y, p.x - z.x), { kb: 4 });
  }

  /** What lies around, for someone who joins now: [id, kind, x, y, seconds left]. */
  netDrops() { return [...this.drops.values()].filter((d) => !d.busy).map((d) => [d.id, d.d, d.x, d.y, Math.round(d.until - this.room.time)]); }
}
