import { BUILDINGS, BUILD_ORDER, CATEGORIES, MAX_BUILDING_LEVEL, upgradeCost, repairCost, refundOf, turretStats, buildingSize } from '@zd/shared';
import { el } from './dom.js';
import { icon } from './icons.js';
import { canPay, costNodes as costNodesRaw } from './format.js';

const costNodes = (res, cost) => costNodesRaw(res, cost, el, icon);
const RICH = { wood: 1e9, stone: 1e9, iron: 1e9, gold: 1e9 }; // refunds are never "unaffordable"
const CAT_ICON = { defense: 'shield', offense: 'crosshair', utility: 'wrench' };
const DESC = {
  wood_wall: 'Cheap barrier', stone_wall: 'Sturdy barrier', metal_wall: 'Toughest barrier',
  wood_gate: 'Door that opens for your team', reinforced_gate: 'Armoured auto door',
  spike_trap: 'Hurts zombies that step on it', electric_trap: 'Shocks and slows · needs a Generator', landmine: 'Blows up once when a zombie steps on it',
  basic_turret: 'Auto-shoots nearby zombies', machine_gun_turret: 'Very fast fire', sniper_turret: 'Huge range and damage', flame_turret: 'Burns crowds up close', frost_tower: 'Slows every zombie around it',
  generator: 'Makes gold · powers traps', storage: 'Raises resource cap', crafting_station: 'Buy weapons & ammo', repair_station: 'Heals nearby buildings',
};

/** Building sprites from the game's own AssetManager, turned into card thumbnails once per type. */
const thumbs = new Map();
export function buildingThumb(assets, type) {
  if (!assets) return null;
  if (!thumbs.has(type)) {
    try {
      const [w, h] = buildingSize(type, 0);
      thumbs.set(type, assets.getBuilding(type, 1, w, h, false).canvas.toDataURL());
    } catch { thumbs.set(type, null); }
  }
  return thumbs.get(type);
}

function statLine(t, d, lv = 0) {
  if (d.turret) return `${d.turret.damage[lv]} dmg · range ${d.turret.range[lv]}`;
  if (d.mine) return `${d.mine.damage[lv]} blast dmg · one use`;
  if (d.frost) return `${Math.round((1 - d.frost.slow[lv]) * 100)}% slow · range ${d.frost.radius[lv]}`;
  if (d.trap) return `${d.trap.damage[lv]} dmg per hit`;
  if (d.generator) return `+${d.generator.gold[lv]} gold / ${d.generator.every}s`;
  if (d.repairer) return `heals ${d.repairer.hps[lv]} HP/s`;
  return `${d.hp[lv]} HP · ${d.size[0]}×${d.size[1]}`;
}

/** Bottom sheet listing everything that can be built. Picking an item starts build mode. */
export class BuildMenu {
  constructor(layer, { onPick, assets }) {
    this.onPick = onPick;
    this.assets = assets;
    this.cat = CATEGORIES[0][0];
    this.sheet = el('div', { class: 'sheet build-sheet panel glass', id: 'build-menu', hidden: true, role: 'dialog', 'aria-label': 'Build' });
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
    const tabs = el('div', { class: 'tabs', role: 'tablist' }, CATEGORIES.map(([id, label]) =>
      el('button', { class: `tab${id === this.cat ? ' on' : ''}`, role: 'tab', 'aria-selected': String(id === this.cat), onClick: () => { this.cat = id; this._render(); } }, icon(CAT_ICON[id] ?? 'hammer'), label)));
    const grid = el('div', { class: 'cards' }, BUILD_ORDER.filter((t) => BUILDINGS[t].category === this.cat).map((t) => {
      const d = BUILDINGS[t];
      const ok = canPay(this.res, d.build);
      const src = buildingThumb(this.assets, t);
      return el('button', { class: `card${ok ? '' : ' poor'}`, 'data-type': t, title: DESC[t] ?? d.name, onClick: () => this.onPick(t) },
        d.needsPower ? el('span', { class: 'tag', text: 'POWER' }) : null,
        src ? el('img', { class: 'thumb', src, alt: '' }) : icon('hammer'),
        el('b', { text: d.name }), el('small', { text: DESC[t] ?? '' }), el('small', { text: statLine(t, d) }),
        el('span', { class: 'costs' }, costNodes(this.res, d.build)));
    }));
    this.sheet.replaceChildren(
      el('div', { class: 'sheet-head' }, el('h3', {}, icon('hammer'), 'Build'), el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: () => this.hide() }, icon('close'))),
      el('div', { class: 'sheet-body' }, tabs, grid,
        el('p', { class: 'hint', text: 'Pick a structure, then place it on the map. Green = valid spot, red = blocked. Dimmed cards cost more than you have.' })));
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
    const src = buildingThumb(this.assets, b.type);
    this.node.replaceChildren(
      el('div', { class: 'sheet-head' },
        el('h3', {}, src ? el('img', { class: 'thumb', src, alt: '', style: 'width:32px;height:32px;object-fit:contain' }) : null, `${d.name}`, isCore ? null : el('span', { class: 'pill warn', text: `Lv ${b.lv}` })),
        el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: () => this.hide() }, icon('close'))),
      el('div', { class: 'bar hp' }, el('i', { style: `width:${Math.max(0, (b.hp / b.mx) * 100)}%` }), el('span', { text: `${b.hp} / ${b.mx}` })),
      el('p', { class: 'stats', text: stats.join(' · ') }),
      el('div', { class: 'row' }, rows));
  }
}
