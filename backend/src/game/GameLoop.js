/**
 * Fixed-timestep loop. Uses an accumulator so that a late timer never slows the
 * simulation down (it catches up, bounded by maxCatchUp to avoid a spiral of death).
 */
export class GameLoop {
  constructor(tick, rate, { maxCatchUp = 5, now = () => performance.now() } = {}) {
    this.tick = tick;
    this.stepMs = 1000 / rate;
    this.maxCatchUp = maxCatchUp;
    this.now = now;
    this.timer = null;
    this.acc = 0;
    this.last = 0;
  }

  start() {
    if (this.timer) return;
    this.last = this.now();
    this.timer = setInterval(() => {
      const t = this.now();
      this.acc += t - this.last;
      this.last = t;
      let n = 0;
      while (this.acc >= this.stepMs && n < this.maxCatchUp) {
        this.acc -= this.stepMs;
        n++;
        this.tick();
      }
      if (n === this.maxCatchUp) this.acc = 0; // drop the backlog
    }, Math.max(1, Math.floor(this.stepMs / 2)));
    this.timer.unref?.();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}
