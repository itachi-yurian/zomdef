import { BUILDINGS, BUILD_ORDER, CATEGORIES, MAX_BUILDING_LEVEL, upgradeCost, repairCost, refundOf, turretStats, costFor } from '@zd/shared';
import { el, setOpen } from './dom.js';
import { icon } from './icons.js';
import { canPay, costNodes as costNodesRaw } from './format.js';

const costNodes = (res, cost) => costNodesRaw(res, cost, el, icon);
const RICH = { wood: 1e9, stone: 1e9, iron: 1e9, gold: 1e9 }; // refunds are never "unaffordable"
const CAT_ICON = { defense: 'shield', offense: 'crosshair', utility: 'wrench' };
export const DESC = {
  wood_wall: 'Cheap barrier', stone_wall: 'Sturdy barrier', metal_wall: 'Toughest barrier',
  wood_gate: 'Door that opens for your team', reinforced_gate: 'Armoured auto door',
  spike_trap: 'Hurts zombies that step on it', electric_trap: 'Shocks and slows · needs a Generator', landmine: 'Blows up once when a zombie steps on it',
  basic_turret: 'Auto-shoots nearby zombies', machine_gun_turret: 'Very fast fire', sniper_turret: 'Huge range and damage', flame_turret: 'Burns crowds up close', frost_tower: 'Slows every zombie around it',
  generator: 'Makes gold · powers traps', storage: 'Raises resource cap', crafting_station: 'Buy and upgrade guns, get ammo', repair_station: 'Heals nearby buildings',
};

/**
 * A picture of a building, made once per type and level from the game's own sprites. It is filled in as soon
 * as its sprites are loaded.
 */
const thumbs = new Map();
export function buildingThumb(assets, type, lv = 1) {
  const key = `${type}/${lv}`, img = el('img', { class: 'thumb', alt: '', draggable: 'false' });
  const put = (tries) => {
    if (!thumbs.has(key)) { const src = assets.thumb(type, 160, lv); if (src) thumbs.set(key, src); }
    if (thumbs.has(key)) img.src = thumbs.get(key);
    else if (tries > 0) setTimeout(() => put(tries - 1), 250);
  };
  put(80);
  return img;
}

function statLine(t, d, lv = 0) {
  if (d.turret) return `${d.turret.damage[lv]} dmg · range ${d.turret.range[lv]}`;
  if (d.mine) return `${d.mine.damage[lv]} blast dmg · one use`;
  if (d.frost) return `${Math.round((1 - d.frost.slow[lv]) * 100)}% slow · range ${d.frost.radius[lv]}`;
  if (d.trap) return `${d.trap.damage[lv]} dmg per hit`;
  if (d.generator) return `+${d.generator.gold[lv]} gold / ${d.generator.every}s`;
  if (d.repairer) return `heals ${d.repairer.hps[lv]} HP/s`;
  if (t === 'crafting_station') return `guns up to ${lv + 1} star${lv ? 's' : ''}`;
  return `${d.hp[lv]} HP · ${d.size[0]}×${d.size[1]}`;
}

/** Bottom sheet with everything that can be built and what it does. Picking an item starts build mode with it. */
export class BuildMenu {
  constructor(layer, { onPick, assets }) {
    this.onPick = onPick;
    this.assets = assets;
    this.cat = CATEGORIES[0][0];
    this.sheet = el('div', { class: 'sheet build-sheet panel glass', id: 'build-menu', hidden: true, role: 'dialog', 'aria-label': 'Build' });
    layer.append(this.sheet);
    this._key = '';
    this.res = {};
    this.thrift = 1;
  }

  get open() { return !this.sheet.hidden; }
  show() { setOpen(this.sheet, true); this._key = ''; this._render(); }
  hide() { setOpen(this.sheet, false); }

  /** `thrift`: what you pay of the usual price (an Engineer less). */
  update(res, thrift = 1) {
    this.res = res;
    this.thrift = thrift;
    if (!this.open) return;
    const key = BUILD_ORDER.map((t) => (canPay(res, costFor(BUILDINGS[t].build, thrift)) ? 1 : 0)).join('') + this.cat;
    if (key !== this._key) { this._key = key; this._render(); }
  }

  _render() {
    const tabs = el('div', { class: 'tabs', role: 'tablist' }, CATEGORIES.map(([id, label]) =>
      el('button', { class: `tab${id === this.cat ? ' on' : ''}`, role: 'tab', 'aria-selected': String(id === this.cat), onClick: () => { this.cat = id; this._render(); } }, icon(CAT_ICON[id] ?? 'hammer'), label)));
    const grid = el('div', { class: 'cards' }, BUILD_ORDER.filter((t) => BUILDINGS[t].category === this.cat).map((t) => {
      const d = BUILDINGS[t], cost = costFor(d.build, this.thrift);
      const ok = canPay(this.res, cost);
      return el('button', { class: `card${ok ? '' : ' poor'}`, 'data-type': t, title: DESC[t] ?? d.name, onClick: () => this.onPick(t) },
        d.needsPower ? el('span', { class: 'tag', text: 'POWER' }) : null,
        buildingThumb(this.assets, t),
        el('b', { text: d.name }), el('small', { text: DESC[t] ?? '' }), el('small', { text: statLine(t, d) }),
        el('span', { class: 'costs' }, costNodes(this.res, cost)));
    }));
    this.sheet.replaceChildren(
      el('div', { class: 'sheet-head' }, el('h3', {}, icon('hammer'), 'Build'), el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: () => this.hide() }, icon('close'))),
      el('div', { class: 'sheet-body' }, tabs, grid,
        el('p', { class: 'hint', text: 'Pick one, then tap the map or press the green button. Dimmed cards cost more than you have.' })));
  }
}

/** Panel for a selected building: stats + upgrade / repair / demolish. */
export class InspectPanel {
  constructor(layer, { onAction, assets }) {
    this.onAction = onAction;
    this.assets = assets;
    this.node = el('div', { class: 'inspect panel glass', id: 'inspect', hidden: true, role: 'dialog', 'aria-label': 'Building' });
    layer.append(this.node);
    this.b = null;
    this._key = '';
  }

  get open() { return !this.node.hidden; }
  hide() { setOpen(this.node, false); this.b = null; }
  show(b) { this.b = b; this._key = ''; setOpen(this.node, true); }

  /** `near`: at a Crafting Station, are you close enough to use it? (undefined where guns can't be upgraded) */
  update(res, canManage, thrift = 1, near = undefined) {
    const b = this.b;
    if (!b) return;
    const key = `${b.id}|${b.lv}|${b.hp}|${b.mx}|${b.open}|${canManage}|${near}|${['wood', 'stone', 'iron', 'gold'].map((r) => res[r] ?? 0).join(',')}`;
    if (key === this._key) return;
    this._key = key;
    const d = BUILDINGS[b.type];
    const up = costFor(upgradeCost(b.type, b.lv), thrift);
    const rep = costFor(repairCost(b.type, b.hp, b.mx), thrift);
    const refund = refundOf(b.type, b.lv);
    const stats = [];
    if (d.turret) { const s = turretStats(b.type, b.lv); stats.push(`${s.damage} dmg`, `${(1 / s.interval).toFixed(1)} shots/s`, `range ${s.range}`); }
    else stats.push(statLine(b.type, d, b.lv - 1));
    if (!['core'].includes(b.type) && b.lv < MAX_BUILDING_LEVEL) stats.push(`next: ${statLine(b.type, d, b.lv)}`);
    const act = (ic, label, cls, fn, enabled, cost, prefix = '') =>
      el('button', { class: `btn small ${cls}`, disabled: !enabled, onClick: fn }, el('span', { class: 'row', style: 'gap:4px;flex-wrap:nowrap' }, icon(ic), label),
        cost ? el('small', {}, prefix, ...costNodes(prefix ? RICH : res, cost)) : null);
    const isCore = b.type === 'core';
    const rows = [];
    if (canManage) {
      if (!isCore && b.lv < MAX_BUILDING_LEVEL) rows.push(act('up', 'Upgrade', 'primary', () => this.onAction('upgrade', b.id), canPay(res, up), up));
      if (!isCore && b.lv >= MAX_BUILDING_LEVEL) rows.push(el('span', { class: 'maxed', text: 'Max level' }));
      if (rep) rows.push(act('wrench', 'Repair', 'success', () => this.onAction('repair', b.id), canPay(res, rep), rep));
      if (!isCore) rows.push(act('trash', 'Demolish', 'danger', () => this.onAction('demolish', b.id), true, refund, '+'));
    } else rows.push(el('span', { class: 'maxed', text: isCore ? 'Protect the core — if it falls, the team loses!' : 'Not yours' }));
    this.node.replaceChildren(
      el('div', { class: 'sheet-head' },
        el('h3', {}, buildingThumb(this.assets, b.type, isCore ? 1 : b.lv), `${d.name}`, isCore ? null : el('span', { class: 'pill warn', text: `Lv ${b.lv}` })),
        el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: () => this.hide() }, icon('close'))),
      el('div', { class: 'bar hp' }, el('i', { style: `width:${Math.max(0, (b.hp / b.mx) * 100)}%` }), el('span', { text: `${b.hp} / ${b.mx}` })),
      el('p', { class: 'stats', text: stats.join(' · ') }),
      ...(canManage && b.type === 'crafting_station' && near !== undefined ? [this._guns(near)] : []),
      el('div', { class: 'row' }, rows));
  }

  /** What a Crafting Station is there for: from here to the stars of your guns. */
  _guns(near) {
    return near ? el('button', { class: 'btn primary to-guns', id: 'btn-guns', onClick: () => this.onAction('guns') }, icon('star'), 'Upgrade your guns')
      : el('p', { class: 'stats to-guns', text: '⭐ Come closer to upgrade your guns here' });
  }
}
