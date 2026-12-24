import { WEAPONS, WEAPON_ORDER, AMMO, RES, BAG, BAG_RES, VEHICLES, VEHICLE_ORDER, slotsUsed, GEAR, BOMB, BOMB_SHOP } from '@zd/shared';
import { el, setOpen } from './dom.js';
import { bagNote, canPay, costNodes as costNodesRaw, RES_NAME } from './format.js';
import { icon } from './icons.js';

const costNodes = (res, cost) => costNodesRaw(res, cost, el, icon);
const TOOL_HINT = { axe: 'best for wood', pickaxe: 'best for stone, steel & gold', bat: 'melee · gathers a little', crowbar: 'melee · mines a little', machete: 'fast melee · chops wood' };

/** Inventory: resources, owned weapons (equip), ammo, the crafting-station shop, and trading with teammates. */
export class InventoryUI {
  /** `mods()`: what your class and your skills make of you (see shared/skills). `trade`: the page for trading (null: not here). */
  constructor(layer, { onEquip, onBuy, onBag, onVehicle, onRide, onCure, mods, mode, trade = null }) {
    this.mods = mods;
    this.trade = trade;
    this.onCure = onCure;
    this.mode = mode;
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
  /** `tab`: with this page in front. */
  show(tab = this.tab) { this.tab = tab; setOpen(this.sheet, true); this._key = ''; }
  /** Closing it ends a trade, too. */
  hide() { if (!this.open) return; setOpen(this.sheet, false); this.trade?.let(); this.trade?.t.stop(); }

  _tabs(list, again) {
    return el('div', { class: 'tabs', role: 'tablist' }, list.map(([id, ic, label]) =>
      el('button', { class: `tab${id === this.tab ? ' on' : ''}`, role: 'tab', 'data-tab': id, 'aria-selected': String(id === this.tab), onClick: () => { this.tab = id; this._key = ''; again(); } }, icon(ic), label)));
  }
  /** `head`: {icon, text}. */
  _fill(head, ...body) {
    this.sheet.replaceChildren(
      el('div', { class: 'sheet-head' }, el('h3', {}, icon(head.icon), ...head.text), el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: () => this.hide() }, icon('close'))),
      el('div', { class: `sheet-body${this.tab === 'trade' ? ' trading' : ''}` }, ...body));
  }

  update(you, nearCraft) {
    if (!this.open || !you) return;
    const bomb = this.mode === 'bomb';
    if (bomb && this.tab === 'bag') this.tab = 'shop';
    const tabList = bomb ? [['gear', 'pistol', 'Weapons'], ['shop', 'hammer', 'Buy']] : [['gear', 'pistol', 'Weapons'], ['bag', 'bag', 'Bag'], ['shop', 'hammer', 'Shop']];
    if (this.trade?.t.on) tabList.push(['trade', 'trade', 'Trade']); else if (this.tab === 'trade') this.tab = 'gear';
    const again = () => this.update(you, nearCraft);
    if (this.tab === 'trade') { // (it keeps itself up to date: a finger may be on it)
      const k = `trade|${this.trade.t.deal?.name ?? ''}`;
      if (k !== this._key) { this._key = k; this._fill(this.trade.title, this.trade.t.deal ? null : this._tabs(tabList, again), this.trade.node); }
      this.trade.update();
      return;
    }
    const key = `${this.tab}|${nearCraft}|${this.mods().ammo}|${you.owned.join()}|${you.cur}|${JSON.stringify(you.res)}|${JSON.stringify(you.reserve)}|${JSON.stringify(you.mags)}|${JSON.stringify(you.bag)}|${JSON.stringify(you.veh)}|${JSON.stringify(you.gear)}|${you.inf}|${you.money}|${you.armor}`;
    if (key === this._key) return;
    this._key = key;
    this.nearCraft = nearCraft;
    const tabs = this._tabs(tabList, again);
    const resRow = bomb
      ? el('div', { class: 'res-row' }, el('span', { class: 'chip money', title: 'Money' }, el('b', { text: `$${you.money ?? 0}` })), you.armor ? el('span', { class: 'chip' }, icon('armor'), 'Armor') : null)
      : el('div', { class: 'res-row' }, RES.map((r) => el('span', { class: 'chip', title: RES_NAME[r] }, icon(r), el('b', { text: String(you.res[r] ?? 0) }))));
    let body;
    if (this.tab === 'gear') {
      const anti = you.gear?.antidote ?? 0;
      const gearCards = bomb ? [] : [el('button', { class: `card antidote${you.inf > 0 && anti > 0 ? ' sel' : anti ? '' : ' poor'}`, id: 'inv-antidote', disabled: !(you.inf > 0 && anti > 0), onClick: () => this.onCure?.() },
        el('span', { class: 'tag', style: 'background:#2f9e44', text: 'GEAR' }), icon('antidote'), el('b', { text: `Antidote ×${anti}` }),
        el('small', { text: you.inf > 0 ? (anti ? 'You are infected — tap to cure!' : 'Infected! Find one in houses or wrecks') : 'Cures a zombie bite before you turn' }))];
      body = el('div', { class: 'cards' }, ...gearCards, ...WEAPON_ORDER.filter((id) => you.owned.includes(id)).map((id) => {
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
      for (const r of BAG_RES) {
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
        el('p', { class: 'hint', text: `Bag level ${lv} · ${used}/${slots} slots. Each slot holds ${BAG_RES.map((r) => `${BAG.stack[r]} ${RES_NAME[r].toLowerCase()}`).join(', ')}. Your loot is yours only — Storage buildings give your team +1 slot each.` }),
        el('div', { class: 'bag-pocket', id: 'bag-gold' }, icon('gold'), el('b', { text: String(you.res.gold ?? 0) }), el('span', { text: 'Gold pocket: no slots, never full' })),
        grid, up);
    } else if (bomb) {
      const money = you.money ?? 0;
      const note = el('p', { class: `hint${nearCraft ? ' ok' : ''}`, text: nearCraft ? 'Buy time — pick your gear!' : `You can buy in your spawn during the first ${BOMB.buySeconds} seconds of a round.` });
      const items = BOMB_SHOP.map((id) => {
        const price = BOMB.prices[id], w = WEAPONS[id];
        const owned = id === 'armor' ? !!you.armor : you.owned.includes(id);
        return el('button', { class: `card${owned || money < price || !nearCraft ? ' poor' : ''}`, disabled: owned, 'data-buy': id, onClick: () => this.onBuy(id === 'armor' ? 'gear' : 'weapon', id) },
          icon(id), el('b', { text: id === 'armor' ? 'Armor' : w.name }),
          el('small', { text: owned ? 'Owned' : id === 'armor' ? 'Take 30% less damage' : `${w.damage}${w.pellets > 1 ? '×' + w.pellets : ''} dmg` }),
          owned ? null : el('span', { class: 'costs' }, el('span', { class: `cost${money < price ? ' short' : ''}`, text: `$${price}` })));
      });
      body = el('div', {}, note, el('div', { class: 'cards' }, items));
    } else {
      const note = el('p', { class: `hint${nearCraft ? ' ok' : ''}`, text: nearCraft ? 'Crafting Station in range — you can buy.' : 'Stand near a Crafting Station to buy. Build one from the Build menu.' });
      const items = [], slots = you.bag?.slots ?? Infinity;
      const price = (cost) => { const no = bagNote(you.res, cost, slots); return [no ? el('small', { class: 'no-room', text: no }) : null, el('span', { class: 'costs' }, costNodes(you.res, cost))]; };
      for (const [id, g] of Object.entries(GEAR)) {
        const have = you.gear?.[id] ?? 0;
        items.push(el('button', { class: `card${have >= g.max || !canPay(you.res, g.cost) ? ' poor' : ''}`, disabled: have >= g.max, 'data-buy': id, onClick: () => this.onBuy('gear', id) },
          icon(id), el('b', { text: g.name }), el('small', { text: `${g.desc} · have ${have}/${g.max}` }),
          ...price(g.cost)));
      }
      for (const id of WEAPON_ORDER) {
        const w = WEAPONS[id];
        if (!w.cost) continue;
        const owned = you.owned.includes(id);
        items.push(el('button', { class: `card${owned || !canPay(you.res, w.cost) ? ' poor' : ''}`, disabled: owned, 'data-buy': id, onClick: () => this.onBuy('weapon', id) },
          icon(id), el('b', { text: w.name }), el('small', { text: owned ? 'Owned' : `${w.damage}${w.pellets > 1 ? '×' + w.pellets : ''} dmg` }),
          ...(owned ? [] : price(w.cost))));
      }
      const pockets = this.mods().ammo; // (a Soldier carries more)
      for (const [id, a] of Object.entries(AMMO)) {
        items.push(el('button', { class: `card${canPay(you.res, a.cost) ? '' : ' poor'}`, 'data-buy': id, onClick: () => this.onBuy('ammo', id) },
          icon(`ammo_${id}`), el('b', { text: a.name }), el('small', { text: `+${a.pack} · have ${you.reserve[id] ?? 0}/${Math.round(a.max * pockets)}` }),
          ...price(a.cost)));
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
          ...(owned ? [] : price(v.cost))));
      }
      body = el('div', {}, note, el('div', { class: 'cards' }, items));
    }
    this._fill({ icon: 'bag', text: ['Inventory'] }, resRow, tabs, body);
  }
}
