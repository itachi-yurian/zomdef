import { RES } from '@zd/shared';

export const RES_ICON = { wood: '🪵', stone: '🪨', iron: '⛓️', gold: '🪙' };
export const RES_NAME = { wood: 'Wood', stone: 'Stone', iron: 'Iron', gold: 'Gold' };

/** "🪵8 🪨10" — only non-zero entries. */
export function costText(cost) {
  const parts = [];
  for (const r of RES) if (cost?.[r]) parts.push(`${RES_ICON[r]}${cost[r]}`);
  return parts.join(' ') || 'Free';
}

export function canPay(res, cost) {
  return RES.every((r) => (res?.[r] ?? 0) >= (cost?.[r] ?? 0));
}

/** Cost chips as DOM-friendly data: [{icon, n, short}] where short = missing amount. */
export function costParts(res, cost) {
  return RES.filter((r) => cost?.[r]).map((r) => ({ r, icon: RES_ICON[r], n: cost[r], short: (res?.[r] ?? 0) < cost[r] }));
}

/** Cost chips as DOM nodes with resource icons (red when you can't afford that part). */
export function costNodes(res, cost, el, icon) {
  const parts = costParts(res, cost);
  if (!parts.length) return [el('span', { class: 'cost', text: 'Free' })];
  return parts.map((c) => el('span', { class: `cost${c.short ? ' short' : ''}`, title: RES_NAME[c.r] }, icon(c.r), String(c.n)));
}
