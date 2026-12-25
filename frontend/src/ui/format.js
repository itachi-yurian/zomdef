import { RES, slotsUsed } from '@zd/shared';

export const RES_NAME = { wood: 'Wood', stone: 'Stone', iron: 'Steel', gold: 'Gold' };

export function canPay(res, cost) {
  return RES.every((r) => (res?.[r] ?? 0) >= (cost?.[r] ?? 0));
}

/** What is missing: "Need 6 more wood, 4 more stone". */
export function lacking(res, cost) {
  return `Need ${RES.filter((r) => (res?.[r] ?? 0) < (cost?.[r] ?? 0)).map((r) => `${cost[r] - Math.max(0, res?.[r] ?? 0)} more ${RES_NAME[r].toLowerCase()}`).join(', ')}`;
}

/** You can only save up for what fits into your bag. If this price doesn't fit into one with `slots` slots: what to say, else ''. */
export function bagNote(res, cost, slots) {
  const need = slotsUsed(cost);
  return need > slots && !canPay(res, cost) ? `Needs ${need} bag slots, you have ${slots}` : '';
}

/** Cost chips as DOM nodes with resource icons (red when you can't afford that part). */
export function costNodes(res, cost, el, icon) {
  const parts = RES.filter((r) => cost?.[r]).map((r) => ({ r, n: cost[r], short: (res?.[r] ?? 0) < cost[r] }));
  if (!parts.length) return [el('span', { class: 'cost', text: 'Free' })];
  return parts.map((c) => el('span', { class: `cost${c.short ? ' short' : ''}`, title: RES_NAME[c.r] }, icon(c.r), String(c.n)));
}
