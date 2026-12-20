import { WEAPONS, WEAPON_ORDER, AMMO, RES, BAG, VEHICLES, VEHICLE_ORDER, slotsUsed } from '@zd/shared';
import { el } from './dom.js';
import { canPay, costNodes as costNodesRaw, RES_NAME } from './format.js';
import { icon } from './icons.js';

const costNodes = (res, cost) => costNodesRaw(res, cost, el, icon);
const TOOL_HINT = { axe: 'best for wood', pickaxe: 'best for stone, steel & gold', bat: 'melee · gathers a little', crowbar: 'melee · mines a little', machete: 'fast melee · chops wood' };

/** Inventory: resources, owned weapons (equip), ammo, and the crafting-station shop. */
export class InventoryUI {
  constructor(layer, { onEquip, onBuy, onBag, onVehicle, onRide }) {
    this.onEquip = onEquip;
    this.onBuy = onBuy;
    this.onBag = onBag;
    this.onVehicle = onVehicle;
    this.onRide = onRide;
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
    const key = `${this.tab}|${nearCraft}|${you.owned.join()}|${you.cur}|${JSON.stringify(you.res)}|${JSON.stringify(you.reserve)}|${JSON.stringify(you.mags)}|${JSON.stringify(you.bag)}|${JSON.stringify(you.veh)}`;
    if (key === this._key) return;
    this._key = key;
    this.nearCraft = nearCraft;
    const tabs = el('div', { class: 'tabs', role: 'tablist' }, [['gear', 'pistol', 'Weapons'], ['bag', 'bag', 'Bag'], ['shop', 'hammer', 'Shop']].map(([id, ic, label]) =>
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
    } else if (this.tab === 'bag') {
      const lv = you.bag?.lv ?? 1, slots = you.bag?.slots ?? 0, used = slotsUsed(you.res);
      const grid = el('div', { class: 'bag-grid', 'aria-label': `${used} of ${slots} slots used` });
      for (const r of RES) {
        let left = you.res[r] ?? 0;
        while (left > 0) {
          const n = Math.min(left, BAG.stack[r]);
          grid.append(el('div', { class: `bag-slot res-${r}${n === BAG.stack[r] ? ' fullstack' : ''}`, title: `${RES_NAME[r]} ${n}/${BAG.stack[r]}` }, icon(r), el('b', { text: String(n) })));
          left -= n;
        }
      }
      for (let i = used; i < slots; i++) grid.append(el('div', { class: 'bag-slot empty' }));
      const cost = BAG.upgrade[lv - 1];
      const up = cost
        ? el('button', { class: `btn block${canPay(you.res, cost) ? ' primary' : ''}`, id: 'btn-bag-up', disabled: !canPay(you.res, cost), onClick: () => this.onBag?.() },
          icon('up'), `Upgrade to level ${lv + 1} (${BAG.slots[lv] - BAG.slots[lv - 1]} more slots)`, el('span', { class: 'costs' }, costNodes(you.res, cost)))
        : el('p', { class: 'hint ok', text: 'Your bag is fully upgraded.' });
      body = el('div', { class: 'stack' },
        el('p', { class: 'hint', text: `Bag level ${lv} · ${used}/${slots} slots. Each slot holds ${RES.map((r) => `${BAG.stack[r]} ${RES_NAME[r].toLowerCase()}`).join(', ')}. Your loot is yours only — Storage buildings give your team +1 slot each.` }),
        grid, up);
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
      for (const id of VEHICLE_ORDER) {
        const v = VEHICLES[id], hp = you.veh?.own?.[id];
        const owned = hp !== undefined;
        const riding = you.veh?.ride === id;
        items.push(el('button', { class: `card vehicle${!owned && !canPay(you.res, v.cost) ? ' poor' : ''}${riding ? ' sel' : ''}`, 'data-buy': id,
          onClick: () => (owned ? this.onRide?.() : this.onVehicle?.(id)) },
          el('span', { class: 'tag', style: 'background:var(--danger, #c0392b)', text: 'VEHICLE' }),
          icon(id), el('b', { text: v.name }),
          el('small', { text: owned ? `${riding ? 'Riding · tap to get off' : 'Tap to ride [V]'} · ${Math.round((hp / v.hp) * 100)}% health` : `${v.speed}× speed · rams zombies` }),
          owned ? null : el('span', { class: 'costs' }, costNodes(you.res, v.cost))));
      }
      body = el('div', {}, note, el('div', { class: 'cards' }, items));
    }
    this.sheet.replaceChildren(
      el('div', { class: 'sheet-head' }, el('h3', {}, icon('bag'), 'Inventory'), el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: () => this.hide() }, icon('close'))),
      el('div', { class: 'sheet-body' }, resRow, tabs, body));
  }
}
