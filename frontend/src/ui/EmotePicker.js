import { EMOTES, canEmote } from '@zd/shared';
import { el } from './dom.js';
import { icon } from './icons.js';
import { emotePicture } from './pictures.js';

const LAST = 'zd.emotes'; // the ones you used last, newest first
/** The parts of somebody that decide what their picture looks like. */
const FACE = ['color', 'shirt', 'skin', 'hair', 'style', 'woman', 'hat', 'zombie'];

const used = () => { try { const l = JSON.parse(localStorage.getItem(LAST)); return Array.isArray(l) ? l : []; } catch { return []; } };

/** The little window with your gestures and dances: the ones you used last come first. */
export class EmotePicker {
  /** `onPick(id)`: this one. */
  constructor({ onPick }) {
    this.onPick = onPick;
    this.list = el('div', { class: 'emote-list' });
    this.node = el('div', { class: 'emote-panel panel glass', id: 'emote-panel', hidden: true, role: 'menu', 'aria-label': 'Dances and gestures' }, this.list);
    this.ids = [];
    this._key = '';
  }

  get open() { return !this.node.hidden; }

  /** Shows what somebody who looks like `who` can do at `level` with what they `owned`. */
  show(who, level, owned) {
    const last = used(), at = (id) => { const i = last.indexOf(id); return i < 0 ? 99 : i; };
    this.ids = EMOTES.filter((e) => canEmote(e.id, level, owned)).map((e) => e.id).sort((a, b) => at(a) - at(b));
    const next = EMOTES.find((e) => e.level > level), key = [this.ids, next?.id, ...FACE.map((k) => who[k])].join();
    if (key !== this._key) {
      this._key = key;
      this.list.replaceChildren(...this.ids.map((id, i) => {
        const e = EMOTES.find((x) => x.id === id);
        return el('button', { class: 'emote-tile', role: 'menuitem', 'data-emote': id, onClick: () => this.pick(i) }, emotePicture(who, id), el('b', { text: e.name }), i < 10 ? el('span', { class: 'k', text: String((i + 1) % 10) }) : null);
      }), ...(next ? [el('button', { class: 'emote-tile locked', disabled: true, title: `${next.name}: level ${next.level}` }, emotePicture(who, next.id), el('b', {}, icon('lock'), `Lv ${next.level}`))] : []));
    }
    this.node.hidden = false;
    this.list.scrollTop = 0;
  }

  hide() { this.node.hidden = true; }

  /** The `i`-th of them. */
  pick(i) {
    const id = this.ids[i];
    if (!id) return;
    localStorage.setItem(LAST, JSON.stringify([id, ...used().filter((x) => x !== id)].slice(0, 12)));
    this.hide();
    this.onPick(id);
  }
}
