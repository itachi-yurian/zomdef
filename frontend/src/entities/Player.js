const HAIR = ['#3b2a20', '#e0b04a', '#2a2a2a', '#a8472a', '#5a3d8a', '#1d4a6e'];

/** Client-side view model of a player (what the renderer draws). Reused every frame. */
export class ClientPlayer {
  constructor(info, index) {
    this.id = info.id;
    this.name = info.name;
    this.color = info.color;
    this.hair = HAIR[index % HAIR.length];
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
  }
}
