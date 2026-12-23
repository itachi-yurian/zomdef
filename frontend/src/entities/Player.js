import { WEAPON_ORDER, HAIRS, toneValue, dyeValue } from '@zd/shared';

const STEP = 40; // world units one run cycle (two steps) covers
const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const HAIR = ['#7a5232', '#e0b04a', '#3a3a46', '#c0582f', '#7a5ab0', '#2f7fb8'];
const SKIN = ['#ffd7a8', '#e8b68a', '#c98f5f', '#ffe2c2', '#a8714a', '#f3c79c'];

const SEAT_HAIR = ['short', 'spiky', 'ponytail', 'beanie'];

/**
 * Somebody's face: what they chose in `look` ({gender, tone, hair, dye}), and for whatever is missing there
 * (an old version of the game knows none of it) what goes with their seat in the room.
 */
export const faceFor = (seat, look) => ({
  hair: dyeValue(look?.dye) ?? HAIR[seat % HAIR.length],
  skin: toneValue(look?.tone) ?? SKIN[(seat * 5 + 2) % SKIN.length],
  style: HAIRS.some((h) => h.id === look?.hair) ? look.hair : SEAT_HAIR[(seat * 3 + 1) % 4],
  woman: look?.gender === 'woman',
});

/** Client-side view model of a player (what the renderer draws). Reused every frame. */
export class ClientPlayer {
  constructor(info, index) {
    this.id = info.id;
    this.name = info.name;
    this.color = info.color;
    this.team = info.team;
    this.zombie = false; // turned by an infection
    this.infected = false;
    this.seated = false; // passenger in a teammate's vehicle
    this.bomb = false;
    this.armor = false;
    this.lv = info.lv ?? 0; // global level shown on the name tag
    this.tag = info.tag ?? null; // clan tag
    this.champ = !!info.champ; // last week's top clan
    this.bot = !!info.bot; // played by the server
    this.hat = info.hat ?? 'none'; // unlockable looks
    this.wskin = info.skin ?? 'none';
    this.shirt = info.sh ?? null; // a shirt with a pattern on it
    this.trail = info.trail ?? 'none'; // what they leave behind when they run
    this.nm = info.nm ?? 'none'; // the colours of their name
    this.pet = info.pet ?? 'none'; // the dog or drone at their side (see core/Companions.js)
    this.cls = info.cls ?? null; // Medic, Tank, … (see shared/classes)
    this.shield = false; // a Tank's special move is on
    this.rage = false; // a Soldier's
    this.chat = null; // {text, until} speech bubble
    this.move = null; // {e, at, …} the dance or gesture they are in the middle of (see core/Emotes.js)
    Object.assign(this, faceFor(index, info)); // hair and skin colour, hairdo, a man or a woman
    this.hurt = 0; // seconds of hit blink left
    this.kick = 0; // gun recoil 1 -> 0
    this.swing = 0; // melee swing 1 -> 0
    this.dashing = false; // mid-dash: drawn with afterimages
    this.dashA = undefined; // direction of the latest dash
    this.dashUntil = 0;
    this.dashCharge = 1; // local player only: 0 just dashed … 1 ready again
    this.x = 0;
    this.y = 0;
    this.aim = 0;
    this.hp = 100;
    this.maxHp = 100;
    this.connected = true;
    this.state = 0; // 0 alive, 1 downed, 2 dead, 3 eliminated
    this.wi = 0; // weapon index into WEAPON_ORDER
    this.revive = 0; // 0..1 revive progress while downed
    this.moving = false;
    this.gait = 0; // position in the walk cycle, 0..1
    this.legA = 0; // where the legs are turned (they run where you go, not where you aim)
    this._lx = 0;
    this._ly = 0;
    this.placed = false;
  }

  /** The weapon in hand. */
  get weapon() { return WEAPON_ORDER[this.wi] ?? 'pistol'; }

  /** Advance the walk animation based on actual on-screen movement. */
  animate(dt) {
    const dx = this.x - this._lx, dy = this.y - this._ly, moved = Math.hypot(dx, dy);
    this._lx = this.x;
    this._ly = this.y;
    this.moving = this.placed && moved > 0.15;
    if (this.moving) { // walking backwards, the legs stay turned the way you aim and step in reverse
      const a = Math.atan2(dy, dx), back = Math.abs(wrap(a - this.aim)) > 1.8;
      this.legA += wrap((back ? a + Math.PI : a) - this.legA) * Math.min(1, dt * 18);
      this.gait = (((this.gait + (back ? -1 : 1) * Math.min(moved / STEP, dt * 3)) % 1) + 1) % 1;
    } else {
      this.gait = 0;
      const d = wrap(this.aim - this.legA);
      if (!this.placed) this.legA = this.aim; else if (Math.abs(d) > 0.9 || this._turning) { this._turning = Math.abs(d) > 0.1; this.legA += d * Math.min(1, dt * 12); } // turn on the spot
    }
    this.placed = true;
    if (this.hurt > 0) this.hurt = Math.max(0, this.hurt - dt);
    if (this.kick > 0) this.kick = Math.max(0, this.kick - dt * (WEAPON_ORDER[this.wi] === 'grenade' ? 4 : 9));
    if (this.swing > 0) this.swing = Math.max(0, this.swing - dt / 0.22);
  }

  /** Recoil or swing animation for an attack (ours the moment we fire, others' when the server says). */
  attacked(melee) { if (melee) this.swing = 1; else this.kick = 1; }
}
