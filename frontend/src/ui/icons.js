import pics from '../assets/art/icons.json';

/**
 * The game's icon set. Almost everything is a little picture rendered from the same models as the game
 * art, all on one sheet (see `.i.pic` in main.css). A few plain signs (close, check, menu, …) are inline
 * SVG: white with an ink outline, like the lettering on the buttons.
 *
 *   icon('wood')                 -> <svg class="i pic i-wood">
 *   icon('close', 'big')         -> extra class names
 *   iconHtml('gold')             -> markup string for static templates
 *   pictured('🧟 A horde …')      -> [picture, text] for a message that starts with an emoji
 */
const PICS = new Map(pics.names.map((n, i) => [n, `${((i % pics.cols) / (pics.cols - 1)) * 100}% ${(Math.floor(i / pics.cols) / (pics.rows - 1)) * 100}%`]));
const O = '#1a2230'; // outline (matches --ink)
const R = 'stroke-linejoin="round" stroke-linecap="round"';
const L = (d) => `<path d="${d}" fill="none" stroke="${O}" stroke-width="6.6" ${R}/><path d="${d}" fill="none" stroke="#fff" stroke-width="3" ${R}/>`; // a line sign
const F = (d) => `<path d="${d}" fill="#fff" stroke="${O}" stroke-width="3.6" ${R} paint-order="stroke"/>`; // a filled one

const SIGNS = {
  play: F('M8 4.5v15l11.5-7.5Z'),
  prev: F('M15.5 5v14L6 12Z'),
  next: F('M8.5 5v14L18 12Z'),
  close: L('m6.5 6.5 11 11m0-11-11 11'),
  check: L('m5 12.5 4.5 4.5L19 7.5'),
  menu: L('M5 6.8h14M5 12h14M5 17.2h14'),
  plus: L('M12 5v14M5 12h14'),
  minus: L('M5 12h14'),
  plusbox: L('M4.5 4.5h15v15h-15Z') + L('M12 8.8v6.4M8.8 12h6.4'),
  link: L('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  copy: L('M9 9h10v10.5H9ZM5 15V4.5h10'),
  refresh: L('M19 12a7 7 0 1 1-2-4.9M19 4.2v4.4h-4.4'),
  download: L('M12 4v10m-4.4-4.4L12 14l4.4-4.4M4.5 16v3.5h15V16'),
  share: L('M12 14V4M8.4 7.4 12 4l3.6 3.4M7.5 11H5v9h14v-9h-2.5'),
  wifi: L('M3.5 9.5a12 12 0 0 1 17 0M7 13.2a7 7 0 0 1 10 0') + F('M12 16a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8Z'),
  mail: L('M4 6h16v12H4ZM4.6 7l7.4 6 7.4-6'),
  flag: L('M7 20.2V4.6M7 5h10.8l-2.7 3.9 2.7 3.9H7'),
  ban: L('M12 4.3a7.7 7.7 0 1 1 0 15.4 7.7 7.7 0 0 1 0-15.4ZM6.7 6.7l10.6 10.6'),
  undo: L('M8.6 5 4.2 9.4l4.4 4.4M4.6 9.4h9.2a5.3 5.3 0 0 1 0 10.6H9'),
  info: L('M12 11v7') + F('M12 4.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Z'),
};

export const ICON_NAMES = [...Object.keys(SIGNS), ...PICS.keys()];

export function iconHtml(name, cls = '') {
  const at = PICS.get(name);
  if (at) return `<svg class="i pic i-${name}${cls ? ` ${cls}` : ''}" style="background-position:${at}" aria-hidden="true" focusable="false"></svg>`;
  return `<svg class="i i-${name}${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SIGNS[name] ?? SIGNS.info}</svg>`;
}

export function icon(name, cls = '') {
  const t = document.createElement('template');
  t.innerHTML = iconHtml(name, cls);
  return t.content.firstChild;
}

/** Messages in the game may start with an emoji: it stands for one of our own pictures. */
const EMOJI = {
  '🐾': 'dog', '🧟': 'zombie', '🦠': 'zombie', '😱': 'screamer', '⚠': 'boss', '⚡': 'boss2', '🔫': 'raider', '🆘': 'survivor', '🤝': 'survivor', '🧍': 'survivor', '🎯': 'crosshair', '💣': 'bomb', '💔': 'home', '💥': 'car', '🚁': 'heli', '☠': 'skull',
  '🎒': 'bag', '🛡': 'shield', '💉': 'antidote', '🩹': 'medkit', '🎁': 'gift', '⭐': 'star', '✅': 'star', '🪙': 'coin', '🏁': 'crown', '👑': 'crown', '🏆': 'trophy',
  '🔄': 'trade', '🔧': 'wrench', '🔨': 'hammer', '🌳': 'tree', '🌲': 'forest', '❄': 'snow', '🌵': 'desert', '🏙': 'city', '🍄': 'swamp', '🌋': 'volcano', '🔥': 'fire', '📧': 'mail', '🔗': 'link', '🚩': 'flag',
};
/** The sign of each map, for a message that starts with it. */
export const MAP_SIGNS = { forest: '🌲', snow: '❄', desert: '🌵', city: '🏙', swamp: '🍄', volcano: '🌋' };
export function pictured(msg) {
  const m = /^(\p{Extended_Pictographic})\uFE0F?\s*(.*)$/su.exec(msg), name = m && EMOJI[m[1]], text = document.createElement('span');
  text.textContent = name ? m[2] : msg;
  return name ? [icon(name), text] : [text];
}

/** Resource → icon name (resources share names with icons). */
export const RES_ICONS = { wood: 'wood', stone: 'stone', iron: 'iron', gold: 'gold' };
export const ZOMBIE_ICONS = { walker: 'zombie', runner: 'runner', brute: 'brute', exploder: 'exploder', boss: 'boss', crawler: 'crawler', shielder: 'shielder', splitter: 'splitter', spitter: 'spitter', screamer: 'screamer', leaper: 'leaper', raider: 'raider', freezer: 'freezer', digger: 'digger', toxic: 'toxic', drowned: 'drowned', cinder: 'cinder' };
