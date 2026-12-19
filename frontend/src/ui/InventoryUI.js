import { WEAPONS, WEAPON_ORDER, AMMO, RES } from '@zd/shared';
import { el } from './dom.js';
import { costParts, canPay, RES_ICON } from './format.js';

const costNodes = (res, cost) => costParts(res, cost).map((c) => el('span', { class: `cost${c.short ? ' short' : ''}`, text: `${c.icon}${c.n}` }));

/** Inventory: resources, owned weapons (equip), ammo, and the crafting-station shop. */
export class InventoryUI {
  constructor(layer, { onEquip, onBuy }) {
    this.onEquip = onEquip;
    this.onBuy = onBuy;
    this.sheet = el('div', { class: 'sheet inv-sheet panel', id: 'inventory', hidden: true });
    layer.append(this.sheet);
    this._key = '';
    this.tab = 'gear';
    this.nearCraft = false;
  }

  get open() { return !this.sheet.hidden; }
  show() { this.sheet.hidden = false; this._key = ''; }
  hide() { this.sheet.hidden = true; }

  update(you, nearCraft) {
    if (!this.open || !you) return;
    const key = `${this.tab}|${nearCraft}|${you.owned.join()}|${you.cur}|${JSON.stringify(you.res)}|${JSON.stringify(you.reserve)}|${JSON.stringify(you.mags)}`;
    if (key === this._key) return;
    this._key = key;
    this.nearCraft = nearCraft;
    const tabs = el('div', { class: 'tabs' }, [['gear', 'Weapons'], ['shop', 'Shop']].map(([id, label]) =>
      el('button', { class: `tab${id === this.tab ? ' on' : ''}`, onClick: () => { this.tab = id; this._key = ''; this.update(you, nearCraft); }, text: label })));
    const resRow = el('div', { class: 'res-row' }, RES.map((r) => el('span', { class: 'chip' }, el('span', { class: 'ico', text: RES_ICON[r] }), el('b', { text: String(you.res[r] ?? 0) }))));
    let body;
    if (this.tab === 'gear') {
      body = el('div', { class: 'cards' }, WEAPON_ORDER.filter((id) => you.owned.includes(id)).map((id) => {
        const w = WEAPONS[id];
        const sub = w.type === 'ranged' ? `${you.mags[id] ?? 0} in mag · ${you.reserve[w.ammo] ?? 0} reserve` : 'melee · gathers resources';
        return el('button', { class: `card${id === you.cur ? ' sel' : ''}`, onClick: () => this.onEquip(id) },
          el('span', { class: 'ico', text: w.icon }), el('b', { text: w.name }), el('small', { text: sub }),
          el('small', { text: `${w.damage}${w.pellets > 1 ? '×' + w.pellets : ''} dmg` }));
      }));
    } else {
      const note = el('p', { class: `hint${nearCraft ? ' ok' : ''}`, text: nearCraft ? 'Crafting Station in range — you can buy.' : 'Stand near a Crafting Station to buy. Build one from the Build menu.' });
      const items = [];
      for (const id of WEAPON_ORDER) {
        const w = WEAPONS[id];
        if (!w.cost) continue;
        const owned = you.owned.includes(id);
        items.push(el('button', { class: `card${owned || !canPay(you.res, w.cost) ? ' poor' : ''}`, disabled: owned, 'data-buy': id, onClick: () => this.onBuy('weapon', id) },
          el('span', { class: 'ico', text: w.icon }), el('b', { text: w.name }), el('small', { text: owned ? 'Owned' : `${w.damage}${w.pellets > 1 ? '×' + w.pellets : ''} dmg` }),
          owned ? null : el('span', { class: 'costs' }, costNodes(you.res, w.cost))));
      }
      for (const [id, a] of Object.entries(AMMO)) {
        items.push(el('button', { class: `card${canPay(you.res, a.cost) ? '' : ' poor'}`, 'data-buy': id, onClick: () => this.onBuy('ammo', id) },
          el('span', { class: 'ico', text: '🎞️' }), el('b', { text: a.name }), el('small', { text: `+${a.pack} · have ${you.reserve[id] ?? 0}/${a.max}` }),
          el('span', { class: 'costs' }, costNodes(you.res, a.cost))));
      }
      body = el('div', {}, note, el('div', { class: 'cards' }, items));
    }
    this.sheet.replaceChildren(
      el('div', { class: 'sheet-head' }, el('h3', { text: 'Inventory' }), el('button', { class: 'btn small ghost', 'aria-label': 'Close', onClick: () => this.hide(), text: '✕' })),
      resRow, tabs, body);
  }
}
