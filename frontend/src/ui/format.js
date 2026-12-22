import { RES } from '@zd/shared';

export const RES_NAME = { wood: 'Wood', stone: 'Stone', iron: 'Steel', gold: 'Gold' };

export function canPay(res, cost) {
  return RES.every((r) => (res?.[r] ?? 0) >= (cost?.[r] ?? 0));
}

/** Cost chips as DOM nodes with resource icons (red when you can't afford that part). */
export function costNodes(res, cost, el, icon) {
  const parts = RES.filter((r) => cost?.[r]).map((r) => ({ r, n: cost[r], short: (res?.[r] ?? 0) < cost[r] }));
  if (!parts.length) return [el('span', { class: 'cost', text: 'Free' })];
  return parts.map((c) => el('span', { class: `cost${c.short ? ' short' : ''}`, title: RES_NAME[c.r] }, icon(c.r), String(c.n)));
}
