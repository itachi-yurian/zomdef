const HAIR = ['#7a5232', '#e0b04a', '#3a3a46', '#c0582f', '#7a5ab0', '#2f7fb8'];
const SKIN = ['#ffd7a8', '#e8b68a', '#c98f5f', '#ffe2c2', '#a8714a', '#f3c79c'];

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
    this.hat = info.hat ?? 'none'; // unlockable looks
    this.wskin = info.skin ?? 'none';
    this.chat = null; // {text, until} speech bubble
    this.hair = HAIR[index % HAIR.length];
    this.skin = SKIN[(index * 5 + 2) % SKIN.length];
    this.style = (index * 3 + 1) % 4; // hairdo: short, spiky, ponytail, beanie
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
    this.phase = 0; // walk-cycle phase
    this._lx = 0;
    this._ly = 0;
    this.placed = false;
  }

  /** Advance the walk animation based on actual on-screen movement. */
  animate(dt) {
    const moved = Math.hypot(this.x - this._lx, this.y - this._ly);
    this._lx = this.x;
    this._ly = this.y;
    this.moving = this.placed && moved > 0.15;
    this.placed = true;
    if (this.moving) this.phase += dt * 14;
    if (this.hurt > 0) this.hurt = Math.max(0, this.hurt - dt);
    if (this.kick > 0) this.kick = Math.max(0, this.kick - dt * 9);
    if (this.swing > 0) this.swing = Math.max(0, this.swing - dt / 0.22);
  }

  /** Recoil or swing animation for an attack (ours the moment we fire, others' when the server says). */
  attacked(melee) { if (melee) this.swing = 1; else this.kick = 1; }
}
