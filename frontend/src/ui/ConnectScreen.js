import { el } from './dom.js';
import { icon } from './icons.js';

const TIPS = [
  'Build walls all around the crystal. Zombies take the easiest way in.',
  'Zombies come out of the purple nests. The small map shows where they are.',
  'Tap a turret to upgrade it. It gets stronger with every step.',
  'A dash gets you out of a crowd, and it puts out the fire if you are burning.',
  'Make your favorite gun stronger at a Crafting Station: up to three stars.',
  'Car wrecks and houses are full of loot. Search them before the wave begins.',
  'Your level opens new maps. The harder the map, the more XP you get.',
  'A friend is down? Stand next to them and hold USE to help them up.',
  'Every fifth wave brings a boss, and every tenth wave a boss with an attack of its own.',
  'From level 5 on you can play a class with a special move.',
  'Run zombies over with a car while your friends shoot from the other seats.',
  'Turrets belong behind your walls, not in front of them.',
];
const EVERY = 6500;
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/**
 * "Connecting to server…": what is on the screen between the start (or the login screen) and the menu. Its markup is in
 * index.html, so it is there before this file is. The bar follows the real steps: a server that sleeps takes a while.
 */
export class ConnectScreen {
  constructor(root) {
    this.root = root;
    this.bg = root.querySelector('.menu-bg');
    [this.text, this.bar, this.sub, this.acts, this.tip] = ['.link-text', '.bar i', '.link-sub', '.link-acts', '.link-tip'].map((s) => root.querySelector(s));
    this.calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.n = Math.floor(Math.random() * TIPS.length);
  }

  /** Where on the screen the battle behind it takes place: between the title and the text. */
  focus() {
    const [logo, foot] = ['.link-logo', '.link-foot'].map((s) => this.root.querySelector(s));
    return [0.5, Math.max(0.36, Math.min(0.62, (logo.offsetTop + logo.offsetHeight + foot.offsetTop) / 2 / window.innerHeight))];
  }

  /** `text`: what is happening. `sub`: more about it. `to`: how far the bar goes (0…1), within `sec` seconds. */
  say(text, { sub = '', to = null, sec = 0.4 } = {}) {
    window.__opening?.talks(); // (see index.html)
    this.root.classList.remove('failed');
    this.text.textContent = text;
    this.sub.textContent = sub;
    this.acts.hidden = true;
    if (to !== null) this._fill(to, sec);
  }

  _fill(to, sec) {
    this.bar.style.transition = `width ${sec}s ${sec > 3 ? 'cubic-bezier(0.1, 0.7, 0.4, 1)' : 'ease-out'}`;
    this.bar.style.width = `${Math.round(to * 100)}%`;
  }

  /** From here on: on the way to the server. */
  start(name = '') {
    this.at = performance.now();
    clearTimeout(this._long);
    this.hello = name ? `Welcome back, ${name}!` : '';
    this.say('Connecting to server…', { sub: this.hello, to: 0.35, sec: 1.6 });
    this._slow(6e3);
    this._tips();
  }

  /** After that long it says that it knows. */
  _slow(ms) { this._long = setTimeout(() => { this.sub.textContent = 'This takes longer than usual. Hold on…'; }, ms); }

  /** What the server does (see ServerWake). */
  server(state) {
    clearTimeout(this._long);
    if (state === 'waking') {
      this.say('Waking up the server…', { sub: 'Nobody was playing for a while, so it took a nap. This can take up to a minute.', to: 0.88, sec: 45 });
      this._slow(60e3);
    } else if (state === 'ready') { this.say('Connecting to server…', { sub: this.hello, to: 0.9 }); this._slow(6e3); }
  }

  /**
   * It did not work. Resolves true for "Try again" (or when the network or the player is back), false for the button
   * next to it (`other`: what it says), and 'self' if nothing has happened for `again` seconds.
   */
  failed(text, { sub = '', other = null, again = 0 } = {}) {
    clearTimeout(this._long);
    this.say(text, { sub, to: 0 });
    this.root.classList.add('failed');
    this.acts.hidden = false;
    return new Promise((resolve) => {
      const go = (on) => {
        clearTimeout(t);
        window.removeEventListener('online', back);
        document.removeEventListener('visibilitychange', back);
        this.acts.hidden = true;
        resolve(on);
      }, back = () => { if (!document.hidden && !this.root.hidden) go(true); }, t = again && setTimeout(() => { if (!document.hidden) go('self'); }, again * 1000);
      window.addEventListener('online', back);
      document.addEventListener('visibilitychange', back);
      this.acts.replaceChildren(el('button', { class: 'btn primary', id: 'link-again', onClick: () => go(true) }, icon('refresh'), 'Try again'),
        ...(other ? [el('button', { class: 'btn', id: 'link-other', onClick: () => go(false), text: other })] : []));
    });
  }

  /** We are in. (Long enough on the screen to be read.) */
  async done() {
    clearTimeout(this._long);
    this.say('Connected!', { sub: this.hello, to: 1, sec: 0.25 });
    clearInterval(this._tip);
    if (!this.calm) await pause(Math.max(420, 900 - (performance.now() - (this.at ?? 0))));
  }

  _tips() {
    clearInterval(this._tip);
    const next = () => {
      if (this.root.hidden) { clearInterval(this._tip); return; }
      this.tip.replaceChildren(el('b', { text: 'Tip' }), ` ${TIPS[this.n++ % TIPS.length]}`);
      this.tip.classList.remove('in'); void this.tip.offsetWidth; this.tip.classList.add('in');
    };
    next();
    this._tip = setInterval(next, EVERY);
  }
}
