import { TUTORIAL, lookItem } from '@zd/shared';
import { el, modal } from './dom.js';
import { icon, iconHtml } from './icons.js';
import { sound } from '../core/audio/bus.js';
import { Portrait } from './portrait.js';

const SEEN = 'zd.tut'; // the training was offered (or started) on this device
export const trainingSeen = () => !!localStorage.getItem(SEEN);
export const markTrainingSeen = () => localStorage.setItem(SEEN, '1');

/** What the coach says: `touch` / `mouse` texts, and the controls to point at right now (`hi`, selectors in the game screen). */
const STEPS = {
  move: () => ({
    icon: 'dash', title: 'Walk to the arrow', touch: 'Drag the stick on the left.', mouse: 'Use the W A S D or arrow keys.', hi: ['#joystick'],
  }),
  chop: (g) => ({
    icon: 'axe', title: 'Chop wood', touch: g.cur === 'axe' ? 'Stand next to the tree and hold ATTACK.' : 'Tap the axe.', mouse: g.cur === 'axe' ? 'Stand next to the tree and hold the left mouse button.' : 'Take the axe: press 3.',
    hi: [g.cur === 'axe' ? '#btn-attack' : '[data-w="axe"]'], unit: 'wood',
  }),
  mine: (g) => ({
    icon: 'pickaxe', title: 'Mine stone', touch: g.cur === 'pickaxe' ? 'Hit the rock the same way.' : 'Tap the pickaxe.', mouse: g.cur === 'pickaxe' ? 'Hit the rock the same way.' : 'Take the pickaxe: press 4.',
    hi: [g.cur === 'pickaxe' ? '#btn-attack' : '[data-w="pickaxe"]'], unit: 'stone',
  }),
  build: (g) => (g.menuOpen
    ? { icon: 'hammer', title: 'Build a turret', touch: 'Pick the Basic Turret.', mouse: 'Pick the Basic Turret.', hi: ['.card[data-type="basic_turret"]'] }
    : g.placing
      ? g.turret
        ? { icon: 'hammer', title: 'Build a turret', touch: 'You see where it goes. Tap the green button.', mouse: 'Click a spot near the crystal.', hi: ['#btn-place'] }
        : { icon: 'hammer', title: 'Build a turret', touch: 'Pick the Basic Turret.', mouse: 'Pick the Basic Turret.', hi: ['[data-b="basic_turret"]'] }
      : { icon: 'hammer', title: 'Build a turret', touch: 'Go back to the crystal and tap BUILD.', mouse: 'Go back to the crystal and press B.', hi: ['#btn-build'] }),
  fight: (g) => (g.prep
    ? { icon: 'zombie', title: 'Zombies are coming!', touch: 'They want your crystal. Tap the pistol.', mouse: 'They want your crystal. Take the pistol: press 1.', hi: g.ranged ? [] : ['[data-w="pistol"]'] }
    : { icon: 'crosshair', title: 'Protect the crystal', touch: 'Hold ATTACK, drag it to aim. DASH saves you.', mouse: 'Aim with the mouse, hold the button. Shift: dash.', hi: g.ranged ? ['#btn-attack'] : ['[data-w="pistol"]'], unit: 'zombies' }),
};
const STOP_BUILDING = { touch: 'Tap DONE to get your weapons back.', mouse: 'Press B to get your weapons back.', hi: ['#btn-build'] };
const PRAISE = ['Nice!', 'Great!', 'Well done!', 'Perfect!', 'You did it!'];

/**
 * The coach of the training match: a card with what to do now, an arrow to where to do it and a glow around
 * the button to use. The server says which step it is and how far (snap.m, see TutorialRules).
 */
export class Coach {
  constructor(root, layer, { onSkip }) {
    this.root = root;
    this.dots = TUTORIAL.steps.map(() => el('i'));
    this.pic = el('span', { class: 'coach-pic' });
    this.title = el('b');
    this.text = el('span');
    this.count = el('small');
    this.fill = el('i');
    this.bar = el('div', { class: 'bar thin' }, this.fill);
    this.card = el('div', { class: 'coach panel glass', id: 'coach', role: 'status', 'aria-live': 'polite' },
      this.pic,
      el('div', { class: 'coach-body' }, el('div', { class: 'coach-top' }, this.title, this.count), this.text, this.bar),
      el('div', { class: 'coach-side' }, el('div', { class: 'coach-dots', 'aria-hidden': 'true' }, this.dots),
        el('button', { class: 'btn small ghost', id: 'btn-skip-training', onClick: onSkip }, 'Skip')));
    this.mark = el('div', { class: 'coach-mark', hidden: true, 'aria-hidden': 'true' }, el('i'), el('b'));
    this.way = el('div', { class: 'z-arrow coach-way', hidden: true, 'aria-hidden': 'true' }, el('i'), el('b'));
    layer.append(this.mark, this.way, this.card);
    this.key = '';
    this.lit = [];
  }

  /** A step is done: a tick, a cheer. */
  cheer(step) {
    sound.play(step === TUTORIAL.steps.length - 1 ? 'reward' : 'good');
    this.card.classList.remove('pop'); void this.card.offsetWidth; this.card.classList.add('pop');
  }

  update(m, game) {
    const i = Math.min(m.s, TUTORIAL.steps.length - 1), step = TUTORIAL.steps[i], touch = game.input.touchMode || game._coarse;
    const you = game.you, state = {
      cur: you?.cur, ranged: !!you && !['bat', 'axe', 'pickaxe'].includes(you.cur), placing: game.building.on, turret: game.building.type === 'basic_turret', menuOpen: game.buildMenu.open,
      prep: game.wave?.ph !== 1,
    };
    const s = STEPS[step.id](state);
    if (state.placing && !m.ok && (step.id === 'chop' || step.id === 'mine' || step.id === 'fight')) Object.assign(s, STOP_BUILDING); // (what they need now is not on the screen while they build)
    const text = m.ok ? '' : touch ? s.touch : s.mouse;
    const key = `${m.s}|${m.ok}|${m.v}|${text}|${touch}`;
    if (key !== this.key) {
      this.key = key;
      this.pic.innerHTML = iconHtml(m.ok ? 'check' : s.icon);
      this.title.textContent = m.ok ? PRAISE[i] : s.title;
      this.text.textContent = m.ok && i < TUTORIAL.steps.length - 1 ? 'Next one…' : text;
      const counts = m.of > 1 && !(step.id === 'fight' && state.prep);
      this.count.textContent = counts && !m.ok ? `${m.v}/${m.of} ${s.unit ?? ''}` : '';
      this.bar.hidden = !counts;
      this.fill.style.width = `${Math.round((m.ok ? 1 : m.v / m.of) * 100)}%`;
      this.card.classList.toggle('ok', !!m.ok);
      this.boxesAt = 0; // (the card may have another size now)
      this.dots.forEach((d, k) => { d.className = k < m.s || (k === m.s && m.ok) ? 'done' : k === m.s ? 'on' : ''; });
    }
    this._light(m.ok ? [] : s.hi ?? []);
    this._point(m, game);
  }

  /** The glow around the button to use now. */
  _light(sel) {
    const want = sel.map((q) => this.root.querySelector(q)).filter((n) => n && !n.hidden);
    for (const n of this.lit) if (!want.includes(n)) n.classList.remove('coach-hi');
    for (const n of want) n.classList.add('coach-hi');
    this.lit = want;
  }

  /** The panels and buttons on the screen: an arrow on one of them would seem to mean it. */
  _covers() {
    const now = performance.now();
    if (!this.boxesAt || now - this.boxesAt > 600) {
      this.boxesAt = now;
      this.boxes = [...this.root.querySelectorAll('.panel, button, #joystick')].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    }
    return this.boxes;
  }

  /** The arrow over the place to go to; while that is out of sight, one next to you that points there. */
  _point(m, game) {
    const cam = game.camera, me = game.entities.get(game.me), has = m.x !== undefined && me && !game.build;
    let far = false;
    if (has) {
      const x = cam.worldToScreenX(m.x), y = cam.worldToScreenY(m.y);
      const under = this._covers().some((c) => x > c.left - 18 && x < c.right + 18 && y > c.top && y < c.bottom + 38);
      far = under || !(x > 24 && y > 70 && x < cam.viewW - 24 && y < cam.viewH - 40);
      if (!far) this.mark.style.transform = `translate(${x}px, ${y}px)`;
      else {
        const px = cam.worldToScreenX(me.x), py = cam.worldToScreenY(me.y), a = Math.atan2(m.y - me.y, m.x - me.x), R = Math.min(120, Math.min(cam.viewW, cam.viewH) * 0.2);
        this.way.style.transform = `translate(${px + Math.cos(a) * R}px, ${py + Math.sin(a) * R}px)`;
        this.way.firstChild.style.transform = `rotate(${a}rad)`;
        const d = `${Math.round(Math.hypot(m.x - me.x, m.y - me.y) / 32)}m`;
        if (this.way.lastChild.textContent !== d) this.way.lastChild.textContent = d;
      }
    }
    if (this.mark.hidden !== (!has || far)) this.mark.hidden = !has || far;
    if (this.way.hidden !== (!has || !far)) this.way.hidden = !has || !far;
  }

  destroy() { this._light([]); }
}

/** Shown instead of the scoreboard after the training. `play()`: a real match now, `menu()`: back to the menu. */
export function showTrained(root, { face, gift, onPlay, onMenu }) {
  root.querySelector('.results')?.remove();
  const go = (fn) => () => { node.remove(); fn(); };
  const tip = (ic, text) => el('li', {}, icon(ic), el('span', { text }));
  const portrait = new Portrait({ ...face, zombie: false, mood: 'brave' });
  const rewards = el('div', { class: 'trained-gift', id: 'trained-gift' });
  const node = el('div', { class: 'overlay results', id: 'results' },
    el('div', { class: 'dialog panel results-card trained', role: 'dialog', 'aria-label': 'Training complete' },
      el('div', { class: 'dialog-body' },
        el('div', { class: 'results-hero' },
          el('div', { class: 'results-face' }, portrait.node, icon('star')),
          el('h2', { class: 'win', text: 'Training complete!' }), el('p', { text: 'You know how to survive. Now for the real thing.' })),
        rewards,
        el('ul', { class: 'trained-tips' },
          tip('heli', 'After 5 waves a helicopter lands far away. Get there on a ride, and you win.'),
          tip('wrench', 'A Crafting Station sells weapons, ammo and rides.'),
          tip('boss', 'Every 5th wave brings a boss that gives a lot of XP.'),
          tip('tree', 'Every new level gives a point for your skill tree.'),
          tip('clock', 'Between two waves you have time to gather and build.')),
        el('div', { class: 'row' },
          el('button', { class: 'btn', id: 'btn-trained-menu', onClick: go(onMenu) }, icon('logout'), 'Main menu'),
          el('button', { class: 'btn primary', id: 'btn-trained-play', onClick: go(onPlay) }, icon('play'), 'Play with bots')))));
  root.append(node);
  const show = (g) => {
    const it = g && lookItem(g.item);
    if (!it) return;
    rewards.replaceChildren(el('span', {}, icon('coin'), `+${g.coins} coins`), el('span', {}, icon('shirt'), it.name));
    portrait.set({ ...face, hat: g.item, zombie: false, mood: 'brave' });
    sound.play('buy');
  };
  show(gift);
  return { show };
}

/** Asked once, when somebody new presses PLAY. */
export function offerTraining({ onStart, onPlay }) {
  markTrainingSeen();
  const pick = (fn) => () => { d.close(); fn(); };
  const { coins, item } = TUTORIAL.reward;
  const d = modal('First time here?', el('div', { class: 'offer' },
    el('div', { class: 'offer-steps', 'aria-hidden': 'true' }, ['dash', 'axe', 'pickaxe', 'hammer', 'zombie'].map((n) => icon(n))),
    el('p', { text: 'Learn to chop, build and fight in two minutes.' }),
    el('p', { class: 'offer-gift' }, icon('coin'), `${coins} coins`, el('span', { text: '+' }), icon('shirt'), lookItem(item)?.name ?? ''),
    el('div', { class: 'stack' },
      el('button', { class: 'btn primary block', id: 'btn-offer-training', onClick: pick(onStart) }, icon('play'), 'Start training'),
      el('button', { class: 'btn block', id: 'btn-offer-skip', onClick: pick(onPlay), text: 'No thanks, just play' }))));
  return d;
}
