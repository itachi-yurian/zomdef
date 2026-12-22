import pics from '../assets/art/icons.json';

/**
 * The game's icon set. Things (weapons, resources, zombies, …) are little pictures rendered from the same
 * models as the game art, all on one sheet (see `.i.pic` in main.css). Interface glyphs are inline SVG in
 * a matching style: 24×24 grid, chunky cartoon shapes, dark 1.8px outline.
 *
 *   icon('wood')                 -> <svg class="i pic i-wood">
 *   icon('gear', 'big')          -> extra class names
 *   iconHtml('gold')             -> markup string for static templates
 */
const PICS = new Map(pics.names.map((n, i) => [n, `${((i % pics.cols) / (pics.cols - 1)) * 100}% ${(Math.floor(i / pics.cols) / (pics.rows - 1)) * 100}%`]));
const O = '#1a2230'; // outline (matches --ink)
const S = `stroke="${O}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"`;
const L = (d, extra = '') => `<path d="${d}" fill="none" ${S} ${extra}/>`; // outline-only stroke
const F = (d, fill) => `<path d="${d}" fill="${fill}" ${S}/>`; // filled + outlined

const ICONS = {
  // ---- resources ----
  wood: F('M3 14.5 15.5 5a3 3 0 0 1 4 4.4L7 19a3 3 0 0 1-4-4.5Z', '#b9773e') + F('M17.5 5.8a2.6 2.6 0 1 1 .1 4.9 2.6 2.6 0 0 1-.1-4.9Z', '#e7b77a') + L('M8 12.5l3 2.4M5.6 15.2l2 1.6'),
  stone: F('M4 16.5 6 9l5-4 6 1.5 3.5 6-2 6.5H7Z', '#9aa4ae') + L('M11 5l1 6 6.5 1.5M12 11l-4 7.5'),
  iron: F('M3 15l3-7h12l3 7Z', '#7f93ad') + F('M3 15h18v3.5H3Z', '#5f7390') + L('M8.5 8 7 15M15.5 8l1.5 7'),
  gold: F('M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Z', '#f5c23a') + F('M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z', '#ffdb6e') + L('M12 9.5v5'),
  // ---- status ----
  heart: F('M12 20s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.4C20 15.1 12 20 12 20Z', '#ef4b55'),
  shield: F('M12 3 19.5 6v5.5c0 4.6-3.3 8-7.5 9.5-4.2-1.5-7.5-4.9-7.5-9.5V6Z', '#5aa9e6') + L('M12 6.5v11'),
  star: F('m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8Z', '#f5c23a'),
  clock: F('M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Z', '#fff4d6') + L('M12 7.5V12l3 2'),
  wifi: L('M3.5 9.5a12 12 0 0 1 17 0M6.5 12.5a7.5 7.5 0 0 1 11 0M9.5 15.5a3 3 0 0 1 5 0') + F('M12 18.2a1.3 1.3 0 1 1 0 .1Z', O),
  // ---- navigation / settings ----
  gear: F('M10.3 3h3.4l.5 2.5 1.8.8 2.2-1.4 2.4 2.4-1.4 2.2.8 1.8 2.5.5v3.4l-2.5.5-.8 1.8 1.4 2.2-2.4 2.4-2.2-1.4-1.8.8-.5 2.5h-3.4l-.5-2.5-1.8-.8-2.2 1.4-2.4-2.4 1.4-2.2-.8-1.8L3 13.7v-3.4l2.5-.5.8-1.8-1.4-2.2 2.4-2.4 2.2 1.4 1.8-.8Z', '#c3ccd6') + F('M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z', '#fff'),
  bag: F('M5 8.5h14l-1 11.5H6Z', '#c98a4b') + L('M9 8.5V7a3 3 0 0 1 6 0v1.5') + F('M9 12h6v3H9Z', '#f5c23a'),
  user: F('M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z', '#ffd9a8') + F('M4.5 20.5a7.5 6 0 0 1 15 0Z', '#5aa9e6'),
  users: F('M16 5.5a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4Z', '#ffd9a8') + F('M11 19.5a5.5 5 0 0 1 11 0Z', '#7bd957') + F('M8.5 6a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z', '#ffd9a8') + F('M2 20.5a6.5 5.5 0 0 1 13 0Z', '#5aa9e6'),
  trophy: F('M7 4h10v5a5 5 0 0 1-10 0Z', '#f5c23a') + L('M7 6H4.5a2.5 3 0 0 0 3 4M17 6h2.5a2.5 3 0 0 1-3 4') + F('M9.5 18.5h5l1 2h-7Z', '#c98a4b') + L('M12 14v4.5'),
  chart: F('M4 13h4v7H4Z', '#5aa9e6') + F('M10 8h4v12h-4Z', '#7bd957') + F('M16 4h4v16h-4Z', '#f5c23a'),
  sound: F('M4 9.5h3.5L12 5.5v13l-4.5-4H4Z', '#c3ccd6') + L('M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11'),
  mute: F('M4 9.5h3.5L12 5.5v13l-4.5-4H4Z', '#c3ccd6') + L('m15.5 9.5 5 5m0-5-5 5'),
  monitor: F('M3 5h18v11H3Z', '#5aa9e6') + L('M9 20h6M12 16v4') + L('m7 12 3-3 2.5 2 4-4', 'stroke="#fff"'),
  gamepad: F('M7 7.5h10a4.5 4.5 0 0 1 4.3 5.8l-1 3.4a2.4 2.4 0 0 1-4.1.9L14 15.5h-4l-2.2 2.1a2.4 2.4 0 0 1-4.1-.9l-1-3.4A4.5 4.5 0 0 1 7 7.5Z', '#c3ccd6') + L('M7.5 10.5v3M6 12h3') + F('M15.5 10.4a.9.9 0 1 1 0 .1ZM17.5 12.4a.9.9 0 1 1 0 .1Z', O),
  phone: F('M7 2.5h10v19H7Z', '#5aa9e6') + F('M8.8 5h6.4v12.5H8.8Z', '#dff1ff') + L('M11 19.5h2'),
  download: L('M12 4v10m-4-4 4 4 4-4') + F('M4 15.5v4h16v-4', 'none'),
  share: F('M5 10h4v1.6H6.6v7.8h10.8v-7.8H15V10h4v11H5Z', '#c3ccd6') + L('M12 3v11M8.5 6.5 12 3l3.5 3.5'),
  plusbox: F('M4 4h16v16H4Z', '#fff') + L('M12 8v8M8 12h8'),
  info: F('M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Z', '#5aa9e6') + L('M12 11v5.5', 'stroke="#fff"') + F('M12 7.6a.6.6 0 1 1 0 .1Z', '#fff'),
  // ---- actions ----
  play: F('M8 4.5v15l11.5-7.5Z', '#fff'),
  close: L('m6 6 12 12M18 6 6 18'),
  check: L('m5 12.5 4.5 4.5L19 7.5'),
  menu: L('M4.5 7h15M4.5 12h15M4.5 17h15'),
  link: L('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  copy: F('M8 8h11v12H8Z', '#fff') + L('M5 16V4h11'),
  refresh: L('M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4.5H15'),
  hammer: F('M4.5 6.5 10 3l3.5 3.5-2 2Z', '#9aa4ae') + F('M9.5 8.5l2-2 9 9.5-2.3 2.3Z', '#c98a4b'),
  crosshair: L('M12 3v4M12 17v4M3 12h4M17 12h4') + `<circle cx="12" cy="12" r="6" fill="none" ${S}/>` + F('M12 10.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z', '#ef4b55'),
  reload: L('M19 8.5A7.5 7.5 0 0 0 5.5 9M5 15.5A7.5 7.5 0 0 0 18.5 15M19.5 4v4.5H15M4.5 20v-4.5H9'),
  hand: F('M8 12V6a1.5 1.5 0 0 1 3 0v5V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V13v-3a1.5 1.5 0 0 1 3 0v4.5c0 4-3 6.5-6.5 6.5S7.5 19 6 16.5L4 13a1.5 1.5 0 0 1 2.5-1.6L8 13.5Z', '#ffd9a8'),
  rotate: L('M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v4.5H9'),
  up: F('M12 4 19 12h-4.2v8H9.2v-8H5Z', '#7bd957'),
  dash: F('M10.5 5 19.5 12 10.5 19v-4.2H6.5V9.2h4Z', '#7be8ff') + L('M1.8 9.2h2.6M1 12h3.4M1.8 14.8h2.6'),
  wrench: F('M14.5 3.5a5 5 0 0 0-4.6 6.9L3.8 16.5a2 2 0 0 0 2.8 2.8l6.1-6.1a5 5 0 0 0 6.9-4.6l-3 3-2.8-.7-.7-2.8Z', '#c3ccd6'),
  trash: F('M6 7.5h12l-1 12.5H7Z', '#ef4b55') + L('M4 7.5h16M9.5 7.5V5h5v2.5M10 11v6M14 11v6'),
  door: F('M6 3.5h12v17H6Z', '#c98a4b') + F('M14.5 12a1 1 0 1 1 0 .1Z', O),
  moon: F('M15.5 3.5a8.5 8.5 0 1 0 5 14.5 7 7 0 0 1-5-14.5Z', '#ffe680') + F('M8 9a1 1 0 1 1 0 2 1 1 0 0 1 0-2ZM11 14a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z', '#e8c94a'),
  crown: F('M3.5 8 8 11.5 12 5l4 6.5L20.5 8 19 18H5Z', '#f5c23a'),
  globe: F('M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Z', '#5aa9e6') + L('M3.5 12h17M12 3.5c-3 3-3 14 0 17M12 3.5c3 3 3 14 0 17'),
  lock: F('M5.5 10.5h13v10h-13Z', '#f5c23a') + L('M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14v3'),
  home: F('M4 11.5 12 4.5l8 7V20H4Z', '#e8b36a') + F('M9.5 20v-5.5h5V20Z', '#8a5a34') + F('M12 8.5l1.6 2.2-1.6 2-1.6-2Z', '#7be8ff'),
  skull: F('M12 3.5c4.4 0 7.5 3 7.5 7 0 2.4-1.2 4.1-2.8 5v3.5H7.3V15.5c-1.6-.9-2.8-2.6-2.8-5 0-4 3.1-7 7.5-7Z', '#8fbf6a') + F('M8.2 10.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6ZM15.8 10.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Z', '#ff3b3b') + L('M10 19v-2.2M14 19v-2.2'),
  bomb: F('M10.5 7.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Z', '#3a4152') + F('M13.5 6.5l2.5-2.5 2 2-2.5 2.5Z', '#9aa4b4') + L('M17 5l2-1.5M18.5 7.5l2 .2') + F('M8 11a1.4 1.4 0 1 1 0 2.8A1.4 1.4 0 0 1 8 11Z', '#fff'),
  swords: L('m4 4 9.5 9.5M20 4l-9.5 9.5M6 16l2 2M18 16l-2 2M4.5 19.5 7 17M19.5 19.5 17 17'),
  plus: L('M12 5v14M5 12h14'),
  logout: L('M14 4.5H19.5v15H14M10 8l-4 4 4 4M6 12h9'),
  // ---- zombies ----
  zombie: F('M12 3.5c4.7 0 8 3.4 8 8 0 3-1.6 5.4-4 6.7V20.5H8v-2.3c-2.4-1.3-4-3.7-4-6.7 0-4.6 3.3-8 8-8Z', '#8fd06b') + F('M8.5 10a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6ZM15.5 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z', '#fff') + L('M9.5 17h5'),
  runner: F('M13 3.5c3.9 0 6.5 2.8 6.5 6.5S16.9 16.5 13 16.5 6.5 13.7 6.5 10s2.6-6.5 6.5-6.5Z', '#b6e07a') + L('M2.5 8h3M1.5 11.5h4M2.5 15h3') + F('M11 9a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6ZM15.5 9a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z', '#fff'),
  brute: F('M12 3c5.5 0 9 3.6 9 8.5S17.5 21 12 21 3 16.4 3 11.5 6.5 3 12 3Z', '#6aa04e') + L('M7 9.5l3 1M17 9.5l-3 1M8.5 15.5h7'),
  exploder: F('M12 4.5c4.4 0 7.5 3.4 7.5 7.8S16.4 20 12 20s-7.5-3.4-7.5-7.7S7.6 4.5 12 4.5Z', '#e9a24a') + L('M12 4.5V2.5M14.5 2l-1 1.5') + F('M9.5 11a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8ZM14.5 11a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z', '#fff'),
  boss: F('M12 5c5 0 8.5 3.4 8.5 8S17 21 12 21s-8.5-3.4-8.5-8S7 5 12 5Z', '#a45ad8') + F('M5.5 8 4 2.5 9 6ZM18.5 8 20 2.5 15 6Z', '#fff4d6') + F('M8.5 12l2.5 1.2-2.5 1ZM15.5 12 13 13.2l2.5 1Z', '#ef4b55') + L('M9 17.5h6'),
  crawler: F('M3 15.5c0-3.6 3.4-6 8-6 3 0 5 .8 6.5 2.2l3.5-1.2-1 3.5 1 2.5-3.8-.6c-1.6 1.6-3.6 2.1-6.2 2.1-4.6 0-8-1-8-2.5Z', '#a3c46a') + L('M6 19.5l-1.5 1.5M10 19.5 9 21.5') + F('M15 12.4a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z', '#fff'),
  shielder: F('M10 4.5c3.9 0 6.5 3 6.5 7s-2.6 7.5-6.5 7.5-6.5-3.4-6.5-7.5 2.6-7 6.5-7Z', '#8fbf6a') + F('M15 3.5 21 5v13l-6 2.5Z', '#9aa6b2') + L('M18 8v8') + F('M8 10a1.3 1.3 0 1 1 0 2.6A1.3 1.3 0 0 1 8 10Z', '#fff'),
  splitter: F('M12 3.5c4.8 0 8.5 3.6 8.5 8.3S16.8 20.5 12 20.5s-8.5-4-8.5-8.7S7.2 3.5 12 3.5Z', '#b56fb8') + F('M8.5 13.5a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4ZM15.5 14a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z', '#d9a0dc') + L('M11 6.5l1 2-1 1.5') + F('M9.5 9a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4ZM14.5 9a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z', '#fff'),
  spitter: F('M12 4c4.4 0 7.5 3.3 7.5 7.5S16.4 19 12 19s-7.5-3.3-7.5-7.5S7.6 4 12 4Z', '#9fd04a') + F('M12 13.5a2.4 2 0 1 1 0 4 2.4 2 0 0 1 0-4Z', '#5c7a1e') + F('M18.5 17a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2Z', '#c6f05a') + F('M9 9a1.3 1.3 0 1 1 0 2.6A1.3 1.3 0 0 1 9 9ZM15 9a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z', '#fff'),
  screamer: F('M12 3.5c4.2 0 7 3.2 7 7.6S16.2 20.5 12 20.5 5 15.5 5 11.1 7.8 3.5 12 3.5Z', '#c9c2b4') + F('M12 12.5a2.3 3.2 0 1 1 0 6.4 2.3 3.2 0 0 1 0-6.4Z', '#3a1f24') + L('M2.5 8.5l2 1M2 12h2.5M21.5 8.5l-2 1M22 12h-2.5') + F('M9 8.5a1.2 1.2 0 1 1 0 2.4A1.2 1.2 0 0 1 9 8.5ZM15 8.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z', '#ef4b55'),
  leaper: F('M13 4.5c3.6 0 6 2.5 6 5.8s-2.4 5.7-6 5.7-6-2.4-6-5.7 2.4-5.8 6-5.8Z', '#7fb35a') + L('M8.5 14.5 4 20M17 15l3 5M5 9.5 2.5 7') + F('M11 9a1.2 1.2 0 1 1 0 2.4A1.2 1.2 0 0 1 11 9ZM15.5 9a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z', '#fff'),
  raider: F('M12 4a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z', '#e8b68a') + F('M7 8.5c.5-3 2.5-4.5 5-4.5s4.5 1.5 5 4.5Z', '#3a3a46') + F('M7.5 10h9v2.2h-9Z', '#ef4b55') + F('M5 20.5a7 5.5 0 0 1 14 0Z', '#55606e'),
  // ---- weapons & tools ----
  smg: F('M3 9h14v3.2h-5l-.8 2H9l.4-2H7l-1 5H3.2l1-5H3Z', '#4b5563') + F('M17 9.6h4v2h-4ZM12.5 12.2h2l.4 4.8h-2Z', '#4b5563'),
  flamethrower: F('M2.5 10.5h12v3.5h-12Z', '#c0392b') + F('M4 14h3.5v4H4Z', '#7f8c8d') + F('M14.5 11h2.5v2.5h-2.5Z', '#4b5563') + F('M17 12.2c2-2.6 3.2-3 4.5-2.5-1 .9-.6 1.6 0 2.5-1 .8-2.6.8-4.5 0Z', '#ff9a3c'),
  rocket_launcher: F('M2 9.5h17v4H2Z', '#556b2f') + F('M19 8.5h2.5v6H19Z', '#3d4d22') + F('M7 13.5h2.5l-.7 4.5H6.3ZM12 13.5h2l.4 3h-2Z', '#3d4d22') + F('M9 7h4v2.5H9Z', '#7f8c8d'),
  machete: F('M5.5 21 3.5 19 6.5 16l2 2Z', '#3a3a46') + F('M7 16.5 18 5.5c2-1.5 3.5-1 3-.5-1.5 4-6 9-12 13Z', '#d4dde6'),
  motorcycle: F('M6 13a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM18 13a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z', '#3a3a46') + F('M7 14.5 10 10h5l2.5 4.5-5 1Z', '#ef4b55') + L('M15 10l1-3h2.5'),
  car: F('M3 12.5 5.5 7.5h11L20 12v4.5H3Z', '#5aa9e6') + F('M7 8.8h4.5v3H5.8ZM12.8 8.8h3l1.6 3h-4.6Z', '#dff1ff') + F('M7 15a2.3 2.3 0 1 1 0 4.6A2.3 2.3 0 0 1 7 15ZM16.5 15a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z', '#3a3a46'),
  crate: F('M4 6h16v13H4Z', '#c98a4b') + L('M4 10.5h16M4 14.5h16M4 6l16 13'),
  crossbow: F('M3 12.5h14v2.5H3Z', '#9a6a3a') + L('M16 4c3 2.5 3 13.5 0 16') + L('M16 4 7 13.7 16 20', 'stroke-width="1.1"') + F('M14 13.2h7.5l-2-1.6v3.2Z', '#c3ccd6'),
  grenade: F('M12 7.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Z', '#5c8a44') + L('M6 14h12M12 7.5v13') + F('M10 4.5h4v3h-4Z', '#c3ccd6') + L('M14 5.5c2-1.5 4-1 4.5.8'),
  chat: F('M4 5h16v10.5H11l-4.5 4v-4H4Z', '#fff') + L('M8 9.5h8M8 12.5h5'),
  shirt: F('M8.5 4 4 6.5l1.5 4L7.5 10v10h9V10l2 .5 1.5-4L15.5 4a3.5 3 0 0 1-7 0Z', '#5aa9e6'),
  pistol: F('M3 7.5h15v4H11l-1 1.5H8l-1 6H3.5l1-7.5H3Z', '#5b6779') + F('M18 8.5h2.5v2H18Z', '#5b6779'),
  shotgun: F('M2 9h16.5v3H8.5L7 17H3.5l1.5-5H2Z', '#8a5a33') + F('M14 9h8v2.3h-8Z', '#5b6779'),
  assault_rifle: F('M2 9.5h17v3h-6l-1 2.5H9.5l.5-2.5H6.5l-1 4.5H2.5l1-4.5H2Z', '#4f5b6b') + F('M19 10h3v2h-3ZM11 12.5h2.5l.8 3.5h-2.5Z', '#4f5b6b'),
  sniper_rifle: F('M1.5 11h19v2.3H7.5L6 17H3l1.2-3.7H1.5Z', '#3f4a59') + F('M9 7.5h6v2.8H9Z', '#5aa9e6'),
  bat: F('M4.5 21 3 19.5 15.5 5a3 3 0 0 1 4.2 4.2Z', '#d6a466') + L('M6 17.5l1 1'),
  crowbar: F('M5 20.5 3.5 19l12-12V5a2 2 0 0 1 3.5-1.5l-1.4 1.3v2.4Z', '#c3ccd6'),
  axe: F('M5.5 21 3.5 19 14.5 8l2 2Z', '#b9773e') + F('M12.5 6c2-3.5 6.5-4 8.5-2l-2.5 2.5L19 9c-1.5 2-4 3-6.5 3.5L11 11c.5-2 .7-3.5 1.5-5Z', '#d4dde6'),
  pickaxe: F('M5.5 21 3.5 19l11-11 2 2Z', '#b9773e') + F('M8 4.5c4.5-2 9.5-1 12 3.5-3.5-1.5-6.5-1.5-9 0Z', '#d4dde6') + F('M19.5 16c2-4.5 1-9.5-3.5-12 1.5 3.5 1.5 6.5 0 9Z', '#d4dde6'),
  ammo: F('M6 9.5a2 2 0 0 1 4 0V20H6ZM14 9.5a2 2 0 0 1 4 0V20h-4Z', '#f5c23a') + L('M6 16h4M14 16h4'),
};

export const ICON_NAMES = [...new Set([...Object.keys(ICONS), ...PICS.keys()])];

export function iconHtml(name, cls = '') {
  const at = PICS.get(name);
  if (at) return `<svg class="i pic i-${name}${cls ? ` ${cls}` : ''}" style="background-position:${at}" aria-hidden="true" focusable="false"></svg>`;
  const body = ICONS[name] ?? ICONS.info;
  return `<svg class="i i-${name}${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
}

export function icon(name, cls = '') {
  const t = document.createElement('template');
  t.innerHTML = iconHtml(name, cls);
  return t.content.firstChild;
}

/** Resource → icon name (resources share names with icons). */
export const RES_ICONS = { wood: 'wood', stone: 'stone', iron: 'iron', gold: 'gold' };
export const ZOMBIE_ICONS = { walker: 'zombie', runner: 'runner', brute: 'brute', exploder: 'exploder', boss: 'boss', crawler: 'crawler', shielder: 'shielder', splitter: 'splitter', spitter: 'spitter', screamer: 'screamer', leaper: 'leaper', raider: 'raider' };
export const PERK_ICONS = { tough: 'heart', sharp: 'swords', rapid: 'crosshair', reload: 'reload', harvest: 'axe', scavenger: 'ammo', regen: 'plus', armor: 'shield', vampire: 'heart', packrat: 'bag' };
