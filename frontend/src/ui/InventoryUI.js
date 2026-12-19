import { WEAPONS, WEAPON_ORDER, AMMO, RES } from '@zd/shared';
import { el } from './dom.js';
import { canPay, costNodes as costNodesRaw, RES_NAME } from './format.js';
import { icon } from './icons.js';

const costNodes = (res, cost) => costNodesRaw(res, cost, el, icon);
const TOOL_HINT = { axe: 'best for wood', pickaxe: 'best for stone & iron', bat: 'melee · gathers a little', crowbar: 'melee · good at stone & iron' };

/** Inventory: resources, owned weapons (equip), ammo, and the crafting-station shop. */
export class InventoryUI {
  constructor(layer, { onEquip, onBuy }) {
    this.onEquip = onEquip;
    this.onBuy = onBuy;
    this.sheet = el('div', { class: 'sheet inv-sheet panel glass', id: 'inventory', hidden: true, role: 'dialog', 'aria-label': 'Inventory' });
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
    const tabs = el('div', { class: 'tabs', role: 'tablist' }, [['gear', 'pistol', 'Weapons & tools'], ['shop', 'bag', 'Shop']].map(([id, ic, label]) =>
      el('button', { class: `tab${id === this.tab ? ' on' : ''}`, role: 'tab', 'aria-selected': String(id === this.tab), onClick: () => { this.tab = id; this._key = ''; this.update(you, nearCraft); } }, icon(ic), label)));
    const resRow = el('div', { class: 'res-row' }, RES.map((r) => el('span', { class: 'chip', title: RES_NAME[r] }, icon(r), el('b', { text: String(you.res[r] ?? 0) }))));
    let body;
    if (this.tab === 'gear') {
      body = el('div', { class: 'cards' }, WEAPON_ORDER.filter((id) => you.owned.includes(id)).map((id) => {
        const w = WEAPONS[id];
        const sub = w.type === 'ranged' ? `${you.mags[id] ?? 0} in mag · ${you.reserve[w.ammo] ?? 0} reserve` : (TOOL_HINT[id] ?? 'melee');
        return el('button', { class: `card${id === you.cur ? ' sel' : ''}`, 'data-w': id, onClick: () => this.onEquip(id) },
          w.tool ? el('span', { class: 'tag', style: 'background:var(--primary-lo)', text: 'TOOL' }) : null,
          icon(id), el('b', { text: w.name }), el('small', { text: sub }),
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
          icon(id), el('b', { text: w.name }), el('small', { text: owned ? 'Owned' : `${w.damage}${w.pellets > 1 ? '×' + w.pellets : ''} dmg` }),
          owned ? null : el('span', { class: 'costs' }, costNodes(you.res, w.cost))));
      }
      for (const [id, a] of Object.entries(AMMO)) {
        items.push(el('button', { class: `card${canPay(you.res, a.cost) ? '' : ' poor'}`, 'data-buy': id, onClick: () => this.onBuy('ammo', id) },
          icon('ammo'), el('b', { text: a.name }), el('small', { text: `+${a.pack} · have ${you.reserve[id] ?? 0}/${a.max}` }),
          el('span', { class: 'costs' }, costNodes(you.res, a.cost))));
      }
      body = el('div', {}, note, el('div', { class: 'cards' }, items));
    }
    this.sheet.replaceChildren(
      el('div', { class: 'sheet-head' }, el('h3', {}, icon('bag'), 'Inventory'), el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: () => this.hide() }, icon('close'))),
      el('div', { class: 'sheet-body' }, resRow, tabs, body));
  }
}
