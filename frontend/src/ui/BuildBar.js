import { BUILDINGS, RES } from '@zd/shared';
import { TO_BUILD } from '../core/BuildMode.js';
import { isGate, isSmall } from '../systems/BuildAssist.js';
import { REASON_TEXT } from '../systems/ClientWorld.js';
import { DESC, buildingThumb } from './BuildingMenu.js';
import { costNodes, lacking } from './format.js';
import { el } from './dom.js';
import { icon } from './icons.js';

const KEYS = '1234567890';

/**
 * What build mode shows: a bar with everything you can build in the place of your weapons, a small sign above it (its
 * name, its price, what is wrong), and round buttons: build, undo, turn, repair all. See core/BuildMode.
 */
export class BuildBar {
  constructor(hud, building, { assets, onAll, onAssist }) {
    this.hud = hud;
    this.building = building;
    this._last = {};

    this.name = el('b', { class: 'b-name' });
    this.costs = el('span', { class: 'costs' });
    this.note = el('small', { class: 'b-note' });
    this.assistOn = el('b');
    this.assist = el('button', { class: 'btn small assist', id: 'btn-build-assist', 'aria-label': 'Build assist', title: 'Build assist: shows you good places', onClick: onAssist }, el('span', { class: 'a-on' }, icon('hammer'), this.assistOn), el('small', { text: 'Assist' }));
    this.sign = el('div', { class: 'build-sign panel glass', id: 'build-sign' }, el('div', { class: 'b-text' }, el('div', { class: 'b-row' }, this.name, this.costs), this.note), this.assist);

    this.slots = new Map(TO_BUILD.map((type, i) => {
      const n = el('b', { class: 'n' }), d = BUILDINGS[type];
      return [type, { n, node: el('button', { class: 'slot b-slot', 'data-b': type, title: `${d.name}${KEYS[i] ? ` [${KEYS[i]}]` : ''}`, 'aria-label': d.name, onClick: () => building.pick(type) }, el('span', { class: 'k', text: KEYS[i] ?? '' }), buildingThumb(assets, type), n) }];
    }));
    this.bar = el('div', { class: 'hotbar build-bar', id: 'build-bar', role: 'toolbar', 'aria-label': 'What to build', onScroll: () => this._more(), onWheel: (e) => { this.bar.scrollLeft += e.deltaY; } },
      el('button', { class: 'slot b-all', id: 'btn-build-all', 'aria-label': 'All buildings and what they do', title: 'All buildings and what they do', onClick: onAll }, icon('info')), [...this.slots.values()].map((s) => s.node));
    hud.bottom.append(this.sign, this.bar);
    building.strip = this.bar;
    building.sign = this.sign;
    new ResizeObserver(() => this._more()).observe(this.bar); // (also when it appears)

    // the round ones: held, "build" and "undo" go on and on
    const round = (id, ic, label, title, ...more) => el('button', { class: 'abtn b-btn', id, 'aria-label': title, title }, icon(ic), el('small', { text: label }), ...more);
    const held = (b, what) => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.button > 0) return; b.setPointerCapture?.(e.pointerId); b.classList.add('down'); building.press(what); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { if (b.classList.contains('down')) { b.classList.remove('down'); building.press(what, false); } });
      b.addEventListener('click', (e) => { if (e.detail === 0) { building.press(what); building.press(what, false); } }); // with the keyboard
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    const tap = (b, fn) => { b.addEventListener('click', fn); b.addEventListener('contextmenu', (e) => e.preventDefault()); return b; };
    this.brokenN = el('b', { class: 'n' });
    this.place = held(round('btn-place', 'hammer', 'Build', 'Build it there (hold: one after the other)'), 'place');
    this.undo = held(round('btn-undo', 'undo', 'Undo', 'Undo [Z]'), 'undo');
    this.turn = tap(round('btn-turn', 'rotate', 'Turn', 'Turn [R]'), () => building.turn());
    this.turn.setAttribute('data-clicks', '');
    this.mend = tap(round('btn-mend', 'wrench', 'Repair', 'Repair everything around you [H]', this.brokenN), () => building.mend());
    this.place.classList.add('big');
    hud.btns.prepend(this.place, this.undo, this.turn, this.mend);
    hud.watch(this.bar, this.sign);
  }

  _set(key, value, fn) { if (this._last[key] !== value) { this._last[key] = value; fn(value); } }

  /** It fades out at the side where there are more. */
  _more() {
    const { scrollLeft: x, scrollWidth, clientWidth } = this.bar;
    this.bar.classList.toggle('more-l', x > 4);
    this.bar.classList.toggle('more-r', x < scrollWidth - clientWidth - 4);
  }

  update(touch) {
    const b = this.building, v = b.view, on = b.on && !!v;
    this._set('on', on, () => {
      this.hud.layer.classList.toggle('building', on);
      const btn = this.hud.buildBtn;
      btn.firstChild.replaceWith(icon(on ? 'close' : 'hammer'));
      btn.children[1].textContent = on ? 'Done' : 'Build';
      btn.setAttribute('aria-label', on ? 'Done building' : 'Build');
      this.note.textContent = this._last.note = '';
      if (on) this._uses = (this._uses ?? 0) + 1;
    });
    if (!on) return;
    const res = b._res(), type = b.type, d = b.def, price = b.price;
    for (const [t, s] of this.slots) this._set(`n${t}`, b.affords(t, res), (n) => { s.n.textContent = n || ''; s.node.classList.toggle('poor', !n); });
    this._set('type', type, () => {
      this.name.textContent = d.name;
      for (const [t, s] of this.slots) { s.node.classList.toggle('sel', t === type); s.node.setAttribute('aria-pressed', String(t === type)); }
      const at = this.slots.get(type).node;
      if (this.bar.scrollWidth > this.bar.clientWidth) this.bar.scrollTo({ left: at.offsetLeft - (this.bar.clientWidth - at.offsetWidth) / 2, behavior: 'smooth' });
    });
    // a row: what all of it costs
    const n = Math.max(1, v.row ? v.n : 1), sum = Object.fromEntries(RES.filter((r) => price[r]).map((r) => [r, price[r] * n]));
    this._set('cost', `${type}|${n}|${RES.map((r) => `${sum[r] ?? 0}${(res[r] ?? 0) < (sum[r] ?? 0) ? '!' : ''}`).join()}`, () => this.costs.replaceChildren(v.row ? el('b', { class: 'times', text: `${v.n} ×` }) : '', ...costNodes(res, sum, el, icon)));
    const bad = v.reason ? (v.reason === 'cannot_afford' ? lacking(res, price) : REASON_TEXT[v.reason] ?? 'Cannot build there') : '';
    this._set('note', bad || this._tip(touch, d), (text) => { this.note.textContent = text; });
    this._set('bad', !!bad, (x) => this.sign.classList.toggle('bad', x));
    this._set('assist', b.assist, (x) => { this.assistOn.textContent = x ? 'ON' : 'OFF'; this.assist.setAttribute('aria-pressed', String(x)); });
    this._set('turn', isGate(type), (x) => { this.turn.hidden = !x; });
    this._set('undo', b.strokes.length > 0, (x) => { this.undo.disabled = !x; });
    this._set('mend', b.broken.n, (x) => { this.mend.disabled = !x; this.brokenN.textContent = x || ''; });
  }

  /** The first times: how it works. Later: what this one is good for. */
  _tip(touch, d) {
    const type = this.building.type;
    if (d.needsPower && !this.building.powered) return 'Needs a Generator to work';
    if (this._uses > 3) return DESC[type] ?? '';
    if (!touch) return isSmall(type) ? 'Click, or draw a row · Space: build where it glows' : 'Click · Space: build where it glows';
    return isSmall(type) ? 'Hold BUILD, or draw on the map' : 'Press BUILD, or tap the map';
  }
}
