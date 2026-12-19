import { BUILDINGS, BUILD_ORDER, CATEGORIES, MAX_BUILDING_LEVEL, upgradeCost, repairCost, refundOf, turretStats } from '@zd/shared';
import { el } from './dom.js';
import { costParts, costText, canPay } from './format.js';

const costNodes = (res, cost) => costParts(res, cost).map((c) => el('span', { class: `cost${c.short ? ' short' : ''}`, text: `${c.icon}${c.n}` }));

/** Bottom sheet listing everything that can be built. Picking an item starts build mode. */
export class BuildMenu {
  constructor(layer, { onPick }) {
    this.onPick = onPick;
    this.cat = CATEGORIES[0][0];
    this.sheet = el('div', { class: 'sheet build-sheet panel', id: 'build-menu', hidden: true });
    layer.append(this.sheet);
    this._key = '';
    this.res = {};
  }

  get open() { return !this.sheet.hidden; }
  show() { this.sheet.hidden = false; this._key = ''; this._render(); }
  hide() { this.sheet.hidden = true; }

  update(res) {
    this.res = res;
    if (!this.open) return;
    const key = BUILD_ORDER.map((t) => (canPay(res, BUILDINGS[t].build) ? 1 : 0)).join('') + this.cat;
    if (key !== this._key) { this._key = key; this._render(); }
  }

  _render() {
    const tabs = el('div', { class: 'tabs' }, CATEGORIES.map(([id, label]) =>
      el('button', { class: `tab${id === this.cat ? ' on' : ''}`, onClick: () => { this.cat = id; this._render(); }, text: label })));
    const grid = el('div', { class: 'cards' }, BUILD_ORDER.filter((t) => BUILDINGS[t].category === this.cat).map((t) => {
      const d = BUILDINGS[t];
      const ok = canPay(this.res, d.build);
      let info = `${d.size[0]}×${d.size[1]} · ${d.hp[0]} HP`;
      if (d.turret) info = `${d.turret.damage[0]} dmg · range ${d.turret.range[0]}`;
      if (d.trap) info = `${d.trap.damage[0]} dmg/hit${d.needsPower ? ' · needs Generator' : ''}`;
      if (d.generator) info = `+${d.generator.gold[0]} gold / ${d.generator.every}s`;
      if (d.repairer) info = `heals ${d.repairer.hps[0]} HP/s nearby`;
      if (t === 'crafting_station') info = 'Buy weapons & ammo';
      if (t === 'storage') info = 'Raises resource cap';
      return el('button', { class: `card${ok ? '' : ' poor'}`, 'data-type': t, onClick: () => this.onPick(t) },
        el('span', { class: 'ico', text: d.icon }), el('b', { text: d.name }), el('small', { text: info }),
        el('span', { class: 'costs' }, costNodes(this.res, d.build)));
    }));
    this.sheet.replaceChildren(
      el('div', { class: 'sheet-head' }, el('h3', { text: 'Build' }), el('button', { class: 'btn small ghost', 'aria-label': 'Close', onClick: () => this.hide(), text: '✕' })),
      tabs, grid, el('p', { class: 'hint', text: 'Pick an item, then tap/click the map to place it. Green = valid, red = blocked.' }));
  }
}

/** Panel for a selected building: stats + upgrade / repair / demolish / gate. */
export class InspectPanel {
  constructor(layer, { onAction }) {
    this.onAction = onAction;
    this.node = el('div', { class: 'inspect panel', id: 'inspect', hidden: true });
    layer.append(this.node);
    this.b = null;
    this._key = '';
  }

  get open() { return !this.node.hidden; }
  hide() { this.node.hidden = true; this.b = null; }
  show(b) { this.b = b; this._key = ''; this.node.hidden = false; }

  update(res, canManage) {
    const b = this.b;
    if (!b) return;
    const key = `${b.id}|${b.lv}|${b.hp}|${b.mx}|${b.open}|${canManage}|${['wood', 'stone', 'iron', 'gold'].map((r) => res[r] ?? 0).join(',')}`;
    if (key === this._key) return;
    this._key = key;
    const d = BUILDINGS[b.type];
    const up = upgradeCost(b.type, b.lv);
    const rep = repairCost(b.type, b.hp, b.mx);
    const refund = refundOf(b.type, b.lv);
    const stats = [];
    if (d.turret) { const s = turretStats(b.type, b.lv); stats.push(`${s.damage} dmg`, `${(1 / s.interval).toFixed(1)} shots/s`, `range ${s.range}`); }
    if (d.trap) stats.push(`${d.trap.damage[b.lv - 1]} dmg/hit`);
    if (d.generator) stats.push(`+${d.generator.gold[b.lv - 1]} gold / ${d.generator.every}s`);
    if (d.repairer) stats.push(`heals ${d.repairer.hps[b.lv - 1]} HP/s`);
    const act = (label, cls, fn, enabled, sub) =>
      el('button', { class: `btn small ${cls}`, disabled: !enabled, onClick: fn }, label, sub ? el('small', { text: ` ${sub}` }) : null);
    const isCore = b.type === 'core';
    const rows = [];
    if (canManage) {
      if (d.gate) rows.push(act(b.open ? '🚪 Close' : '🚪 Open', '', () => this.onAction('gate', b.id), true));
      if (!isCore && b.lv < MAX_BUILDING_LEVEL) rows.push(act(`⬆ Upgrade`, 'primary', () => this.onAction('upgrade', b.id), canPay(res, up), costText(up)));
      if (!isCore && b.lv >= MAX_BUILDING_LEVEL) rows.push(el('span', { class: 'maxed', text: 'Max level' }));
      if (rep) rows.push(act('🔧 Repair', '', () => this.onAction('repair', b.id), canPay(res, rep), costText(rep)));
      if (!isCore) rows.push(act('🗑 Demolish', 'danger', () => this.onAction('demolish', b.id), true, `+${costText(refund)}`));
    } else rows.push(el('span', { class: 'maxed', text: isCore ? 'Protect the core!' : "Not yours" }));
    this.node.replaceChildren(
      el('div', { class: 'sheet-head' },
        el('h3', { text: `${d.icon} ${d.name}${isCore ? '' : ` · Lv ${b.lv}`}` }),
        el('button', { class: 'btn small ghost', 'aria-label': 'Close', onClick: () => this.hide(), text: '✕' })),
      el('div', { class: 'bar hp' }, el('i', { style: `width:${Math.max(0, (b.hp / b.mx) * 100)}%` }), el('span', { text: `${b.hp} / ${b.mx}` })),
      ...(stats.length ? [el('p', { class: 'stats', text: stats.join(' · ') })] : []),
      el('div', { class: 'row' }, rows));
  }
}
