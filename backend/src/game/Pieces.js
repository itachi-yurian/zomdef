/**
 * Work that can wait a little (steps.js), done in small pieces between the ticks of the matches that are being played.
 * First come, first served.
 *
 * It has to be this little: the small server the game runs on owns a tenth of a processor, and who takes more than
 * that is stopped for a moment, with every match on it. So what counts is processor time, and the longer a piece has
 * taken, the longer the rest after it.
 */
export class Pieces {
  constructor({ work = 3, rest = 16 } = {}) {
    this.work = work; // ms of processor time at a time...
    this.rest = rest; // ...and then nothing for this many times as long
    this.jobs = []; // {steps, done, made}
    this.timer = null;
  }

  /** `done` gets what the steps have made, or null if something went wrong. */
  add(steps, done) {
    this.jobs.push({ steps, done });
    this._later(this.work);
  }

  _later(used) {
    if (this.timer || !this.jobs.length) return;
    this.timer = setTimeout(() => {
      const start = process.cpuUsage();
      this.timer = null;
      this._piece(start);
      this._later(Math.max(this.work, ms(start)));
    }, used * this.rest);
    this.timer.unref?.();
  }

  _piece(start) {
    const job = this.jobs[0];
    if (job.made === undefined) {
      try {
        let s;
        do s = job.steps.next(); while (!s.done && ms(start) < this.work);
        if (s.done) job.made = s.value ?? null;
      } catch (e) { console.error('[pieces] a job failed', e); job.made = null; }
      return; // (what happens then is a piece of its own)
    }
    this.jobs.shift();
    try { job.done(job.made); } catch (e) { console.error('[pieces] the end of a job failed', e); }
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    this.jobs.length = 0;
  }
}

/** Processor time since `start`, all threads together (cleaning up memory happens on several at once). */
function ms(start) {
  const { user, system } = process.cpuUsage(start);
  return (user + system) / 1000;
}
