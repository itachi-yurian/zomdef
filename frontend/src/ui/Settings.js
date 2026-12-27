import { el, modal, toast } from './dom.js';
import { icon } from './icons.js';
import { mapPicture } from './MapPicker.js';
import { detectPlatform, getInstallState, onInstallChange, promptInstall, iosSteps, manualSteps } from '../pwa/install.js';
import { accountsConfigured } from '../auth/AccountClient.js';
import { signOut } from './AccountUI.js';

const KEY = 'zd.settings';
export const DEFAULTS = {
  sound: true, volume: 0.8, music: true, musicVolume: 0.6,
  quality: 'auto', showNames: true, showMinimap: true, showFps: false,
  aimAssist: true, bombAssist: true, buildAssist: true, stickMode: 'fixed', vibrate: true,
  particles: true, shadows: true, shake: true, stickSens: 1,
  hudClear: 0.5, // how see-through the HUD is: 0 solid … 1 only its icons and texts
};
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

export function loadSettings() {
  let s;
  try { s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { s = { ...DEFAULTS }; }
  showHud(s);
  return s;
}

/** How solid the HUD's plates are, 0 … 1. */
export const hudSolid = (settings) => { const v = Number(settings.hudClear); return v >= 0 && v <= 1 ? 1 - v : 1 - DEFAULTS.hudClear; };
const showHud = (settings) => document.documentElement.style.setProperty('--hud-a', hudSolid(settings).toFixed(2)); // (used all over game.css)

const LEVELS = ['low', 'soft', 'medium', 'high']; // ('soft': medium with fewer pixels, for a phone that is a little too slow)
const CAP_KEY = 'zd.autoCap';
const touch = () => !!window.matchMedia?.('(pointer: coarse)').matches;

/**
 * "Auto" picks High on desktops and Medium on phones and tablets, or Low on a weak Android phone. Safari
 * reports 4 cores on every iPhone and iPad (to resist fingerprinting), so the core count says nothing there.
 * If the game then runs slowly, `lowerAutoQuality` steps Auto down for the rest of the session.
 */
function level(settings) {
  if (settings.quality && settings.quality !== 'auto') return settings.quality;
  let q = 'high';
  if (touch()) {
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const mem = navigator.deviceMemory ?? 4, cores = navigator.hardwareConcurrency ?? 4;
    q = !ios && (mem <= 2 || cores <= 4) ? 'low' : 'medium';
  }
  let cap = null;
  try { cap = sessionStorage.getItem(CAP_KEY); } catch { /* storage blocked */ }
  return cap && LEVELS.indexOf(cap) < LEVELS.indexOf(q) ? cap : q;
}

/** Effective graphics level: low, medium or high. */
export function graphicsLevel(settings) { const q = level(settings); return q === 'soft' ? 'medium' : q; }

/** How many pixels a match is drawn with per point of the screen, at most. On a phone people are small: every pixel helps to see them. */
export function sharpness(settings) {
  const q = level(settings);
  return q === 'low' ? 1 : q === 'soft' ? 1.5 : q === 'high' && touch() ? 2.5 : 2;
}

/** Auto quality ran slowly: use one level lower until the app is closed. Returns false if already Low. */
export function lowerAutoQuality(settings) {
  let i = LEVELS.indexOf(level(settings)) - 1;
  if (LEVELS[i] === 'soft' && (window.devicePixelRatio || 1) <= 1.5) i--; // (this screen has no more pixels than that anyway)
  if (i < 0) return false;
  try { sessionStorage.setItem(CAP_KEY, LEVELS[i]); } catch { return false; }
  return true;
}

function save(settings) {
  localStorage.setItem(KEY, JSON.stringify(settings));
  showHud(settings);
  window.dispatchEvent(new CustomEvent('zd:settings', { detail: settings }));
}

/** What the game does for you if you like: {setting: [icon, short name, name, what it does]}. */
const ASSISTS = {
  aimAssist: ['crosshair', 'Aim assist', 'Aim assist: Attack button', 'Hold it: it aims at the nearest zombie. Pull it: you aim'],
  bombAssist: ['bomb', 'Bomb assist', 'Aim assist: skill bomb', 'Tap: it finds the best spot. Pull: you aim (Demolisher)'],
  buildAssist: ['hammer', 'Build assist', 'Build assist', 'Shows you good places, and thick fingers hit the right tile'],
};

/** Switch one of them on or off, right in a match. */
export function flip(settings, key) {
  settings[key] = settings[key] === false;
  save(settings);
}

/** Buttons to switch some of them on and off right in a match. `sync` shows a change that was made somewhere else. */
export function assistSwitches(settings, keys) {
  const btns = keys.map((k) => {
    const [ic, short, name] = ASSISTS[k], state = el('b');
    const b = el('button', { class: 'btn small assist', id: `quick-${k}`, 'aria-label': name, onClick: () => flip(settings, k) }, el('span', { class: 'a-on' }, icon(ic), state), el('small', { text: short }));
    b.sync = () => { const on = settings[k] !== false; state.textContent = on ? 'ON' : 'OFF'; b.setAttribute('aria-pressed', String(on)); };
    b.sync();
    return b;
  });
  return { btns, sync: () => btns.forEach((b) => b.sync()) };
}

let appCtx = null;
/** The App registers itself so Settings (opened from the menu or the pause screen) can reach account actions. */
export function setSettingsContext(app) { appCtx = app; }

const TABS = [['audio', 'sound', 'Audio'], ['graphics', 'monitor', 'Graphics'], ['controls', 'gamepad', 'Controls'], ['app', 'phone', 'App'], ['account', 'user', 'Account']];

/** Settings dialog. Every option shown here is live, persisted, and actually changes something. */
export function openSettings(settings, { tab = 'audio' } = {}) {
  let current = tab;
  const body = el('div', { class: 'settings' });
  const tabBar = el('div', { class: 'settings-tabs', role: 'tablist' });
  const offs = [];

  const toggle = (key, label, hint) => {
    const input = el('input', { type: 'checkbox', id: `set-${key}`, ...(settings[key] ? { checked: true } : {}) });
    input.addEventListener('change', () => { settings[key] = input.checked; save(settings); });
    return el('label', { class: 'setting', for: `set-${key}` }, el('span', {}, el('b', { text: label }), el('small', { text: hint })), input, el('i', { class: 'switch' }));
  };
  const choice = (key, label, hint, options) => {
    const seg = el('div', { class: 'segmented qual', role: 'radiogroup', 'aria-label': label }, options.map(([v, t]) => el('button', {
      class: `seg${settings[key] === v ? ' on' : ''}`, role: 'radio', 'aria-checked': String(settings[key] === v), 'data-v': v, text: t,
      onClick: () => { settings[key] = v; save(settings); seg.querySelectorAll('.seg').forEach((b) => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }); refreshHint?.(); },
    })));
    let refreshHint = null;
    const small = el('small', { text: hint });
    if (key === 'quality') { refreshHint = () => { small.textContent = settings.quality === 'auto' ? `Auto picked: ${graphicsLevel(settings)}` : hint; }; refreshHint(); }
    return el('div', { class: 'setting slider' }, el('span', {}, el('b', { text: label }), small), seg);
  };
  /** A 0–100% style slider bound to a numeric setting. */
  const slider = (key, label, { min, max, step, fmt }) => {
    const range = el('input', { type: 'range', id: `set-${key}`, min, max, step, value: settings[key], 'aria-label': label });
    const out = el('small');
    const paint = () => { range.style.setProperty('--v', `${((range.value - min) / (max - min)) * 100}%`); out.textContent = fmt(Number(range.value)); };
    range.addEventListener('input', () => { settings[key] = Number(range.value); paint(); save(settings); });
    paint();
    return el('label', { class: 'setting slider', for: `set-${key}` }, el('span', {}, el('b', { text: label }), out), range);
  };
  /**
   * How see-through the HUD is, with a piece of it over all four maps. During a match the windows step aside
   * while the slider moves, so the real HUD shows (`body.peek`, main.css).
   */
  const hudClear = () => {
    const row = slider('hudClear', 'HUD transparency', { min: 0, max: 1, step: 0.05, fmt: (v) => (v === 0 ? 'Solid' : v === 1 ? 'Only icons and texts' : `${Math.round(v * 100)}%`) });
    const range = row.querySelector('input'), body = document.body.classList;
    let timer;
    const peek = (ms) => { body.add('peek'); clearTimeout(timer); timer = setTimeout(() => body.remove('peek'), ms); };
    range.addEventListener('input', () => { if (body.contains('in-game')) peek(4000); });
    for (const e of ['change', 'pointerup', 'touchend']) range.addEventListener(e, () => { if (body.contains('peek')) peek(500); }); // (let go: the windows come back)
    offs.push(() => { clearTimeout(timer); body.remove('peek'); });
    row.classList.add('peeker');
    return [row, el('div', { class: 'hud-demo', id: 'hud-demo', 'aria-hidden': 'true', style: `background-image: url("${mapPicture('random')}")` },
      el('div', { class: 'hud-wave panel glass prep' },
        el('div', { class: 'w-row' }, icon('zombie'), el('b', { class: 'w-title', text: 'Wave 7' }), el('span', { class: 'w-sub', text: '0:42' })),
        el('div', { class: 'bar thin' }, el('i', { class: 'prep', style: 'width: 70%' }))),
      el('span', { class: 'slot sel' }, icon('pistol')), el('span', { class: 'slot' }, icon('bat')),
      el('span', { class: 'abtn' }, icon('hand'), el('small', { text: 'Use' })))];
  };
  const assist = (key) => toggle(key, ...ASSISTS[key].slice(2));
  const keys = (list) => el('dl', { class: 'kv' }, list.flatMap(([what, key]) => [el('dt', { text: what }), el('dd', { text: key })]));
  const group = (title, ic, ...rows) => el('div', { class: 'settings-group' }, el('h3', { class: 'section-title' }, icon(ic), title), ...rows);

  const sections = {
    audio() {
      const range = el('input', { type: 'range', id: 'set-volume', min: 0, max: 100, step: 5, value: Math.round((settings.volume ?? 1) * 100), 'aria-label': 'Volume' });
      const out = el('small');
      const paint = () => { range.style.setProperty('--v', `${range.value}%`); out.textContent = `${range.value}%`; };
      range.addEventListener('input', () => { settings.volume = range.value / 100; paint(); save(settings); });
      paint();
      return [group('Audio', 'sound',
        toggle('sound', 'Sound', 'Everything you hear: effects, ambience and music'),
        toggle('music', 'Music', 'Follows the match: calm while you build, harder the worse the fight gets'),
        el('label', { class: 'setting slider', for: 'set-volume' }, el('span', {}, el('b', { text: 'Volume' }), out), range),
        slider('musicVolume', 'Music volume', { min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` }),
        detectPlatform().os === 'ios' ? el('p', { class: 'muted', style: 'font-size:12px', text: 'Hear nothing? Silent mode on your iPhone or iPad mutes the game too: switch it off.' }) : null)];
    },
    graphics() {
      return [group('HUD', 'crosshair',
        ...hudClear(),
        toggle('showMinimap', 'Minimap', 'Show the minimap in matches'),
        toggle('showNames', 'Player names', 'Names above characters'),
        toggle('showFps', 'FPS counter', 'Frames per second below the ping')),
      group('Graphics', 'monitor',
        choice('quality', 'Quality', 'Lower it if the game stutters', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Med'], ['high', 'High']]),
        el('p', { class: 'muted', style: 'font-size:12px', text: 'Low: lower resolution, only the most important effects, no shadows — gameplay is identical.' }),
        toggle('particles', 'Effects', 'Sparks, smoke, debris, splashes, light and weather'),
        toggle('shadows', 'Shadows', 'Ground shadows under players and zombies'),
        toggle('shake', 'Screen shake', 'Explosions and boss slams shake the view'))];
    },
    controls() {
      const rows = [
        slider('stickSens', 'Joystick sensitivity', { min: 0.6, max: 1.6, step: 0.1, fmt: (v) => (v === 1 ? 'Normal' : v < 1 ? `Finer (${v.toFixed(1)}×)` : `Faster (${v.toFixed(1)}×)`) }),
        choice('stickMode', 'Move joystick', 'Fixed: always bottom-left. Floating: appears where your thumb lands', [['fixed', 'Fixed'], ['floating', 'Floating']]),
      ];
      if ('vibrate' in navigator) rows.push(toggle('vibrate', 'Vibration', 'Short buzz when you take damage (Android)'));
      return [group('Assists', 'crosshair', ...Object.keys(ASSISTS).map(assist)),
        group('Touch controls', 'gamepad', ...rows),
        group('Keyboard & mouse', 'monitor', keys([['Move', 'WASD / Arrows'], ['Aim / attack', 'Mouse / Left click, Space'], ['Weapons & tools', '1 – 9, 0'], ['Use / revive / loot', 'E'], ['Dash', 'Shift'], ['Special move of your class', 'F (a bomb: hold it to aim)'], ['Reload', 'R'], ['Build', 'B'], ['Inspect building', 'Right click'], ['Start the wave now', 'G'], ['Inventory', 'I or Tab'], ['Dances & gestures', 'C, then 1 – 9'], ['Trade with a teammate', 'X'], ['Skill tree', 'K'], ['Ride / get off', 'V'], ['Quick chat · Type', 'T · Enter'], ['Zoom', 'Mouse wheel'], ['Menu', 'Esc']])),
        group('While you build', 'hammer', keys([['Build', 'Click, or draw a row'], ['Build where it glows', 'Space (hold it for more)'], ['Pick what to build', '1 – 9, 0'], ['Turn a gate', 'R'], ['Undo', 'Z'], ['Repair everything around you', 'H'], ['Done', 'B, Esc or right click']]))];
    },
    app() {
      const card = el('div', { class: 'app-card', id: 'install-card' });
      const render = () => card.replaceChildren(...installCard());
      render();
      offs.push(onInstallChange(render));
      let taps = [];
      const version = el('dd', { id: 'set-version', text: APP_VERSION, onClick: () => { // (five quick taps: the owner of the game types their code here)
        taps = [...taps, Date.now()].slice(-5);
        if (taps.length === 5 && taps[4] - taps[0] < 4000) { taps = []; appCtx?.openOwnerCode?.(); }
      } });
      return [card, group('About', 'info', el('dl', { class: 'kv' },
        el('dt', { text: 'Version' }), version,
        el('dt', { text: 'Multiplayer' }), el('dd', { text: 'Online only (needs internet)' })),
      el('button', { class: 'btn block', id: 'set-versions', onClick: () => appCtx?.openVersions() }, icon('news'), 'Versions log'),
      appCtx?.game ? null : el('p', { class: 'set-links' }, el('a', { href: '/rules.html', id: 'set-rules', text: 'Rules' }), el('a', { href: '/privacy.html', id: 'set-privacy', text: 'Privacy' })))]; // (they lead out of the game: not in the middle of a match)
    },
    account() {
      const acc = appCtx?.account;
      const people = group('Other players', 'users', el('div', { class: 'stack' },
        el('button', { class: 'btn block', id: 'set-blocked', onClick: () => appCtx?.openBlocked?.() }, icon('ban'), 'Blocked players'),
        appCtx?.owner ? el('button', { class: 'btn accent block', id: 'set-reports', onClick: () => appCtx?.openReports?.() }, icon('flag'), appCtx.reports ? `Reports (${appCtx.reports})` : 'Reports') : null));
      if (!accountsConfigured) return [group('Account', 'user', el('p', { class: 'muted', text: 'Accounts are not enabled on this server, so everyone plays as a guest. Guests can play every mode.' })), people];
      const match = !!appCtx?.game;
      if (!acc?.signedIn) return [group('Account', 'user', el('p', { class: 'muted', text: `You are playing as a guest: level, coins and looks are saved on this device. Log in and they come with you.${match ? ' You can do that after the match.' : ''}` }),
        match ? null : el('button', { class: 'btn primary block', id: 'set-login', onClick: () => { m.close(); appCtx?.openAccount?.(); } }, icon('user'), 'Log in')), people];
      return [group('Account', 'user', el('p', {}, 'Signed in as ', el('b', { text: acc.username || acc.email })),
        el('div', { class: 'stack' },
          el('button', { class: 'btn block', onClick: () => { m.close(); appCtx?.openProfile?.(); } }, icon('chart'), 'Profile & stats'),
          match ? null : el('button', { class: 'btn block', id: 'set-account', onClick: () => { m.close(); appCtx?.openAccount?.(); } }, icon('user'), 'Manage account'),
          el('button', { class: 'btn danger block', onClick: () => { m.close(); signOut(appCtx); } }, icon('logout'), 'Sign out'))), people];
    },
  };

  const show = (id) => {
    current = id;
    tabBar.querySelectorAll('.stab').forEach((b) => { const on = b.dataset.tab === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    offs.splice(0).forEach((off) => off());
    body.replaceChildren(...sections[id]());
  };
  tabBar.append(...TABS.map(([id, ic, label]) => el('button', { class: 'stab', role: 'tab', 'data-tab': id, id: `stab-${id}`, onClick: () => show(id) }, icon(ic), label)));
  const m = modal('Settings', body, { head: tabBar, wide: true, onClose: () => offs.splice(0).forEach((off) => off()) });
  show(current);
  return m;
}

/** The "Application" card: real install button, iOS steps, or installed state. */
function installCard() {
  const st = getInstallState();
  const head = (title, text) => el('div', { class: 'app-card-head' },
    el('img', { class: 'app-icon', src: '/icons/icon-192.png', alt: '', width: 64, height: 64 }),
    el('div', {}, el('h3', { text: title }), el('p', { text })));
  const steps = (list) => el('ol', { class: 'install-steps' }, list.map(([ic, t]) => el('li', {}, el('span', { text: t }), el('span', { class: 'spacer' }), icon(ic))));
  const status = (ic, t, kind = '') => el('div', { class: 'install-status' }, el('span', { class: `pill ${kind}` }, icon(ic), t));

  switch (st.kind) {
    case 'installed':
      return st.standalone
        ? [head('Zombie Defense is installed', 'You’re playing the installed version.'), status('check', 'Installed', 'good')]
        : [head('Zombie Defense is installed', 'Open it from your home screen or app list for the full-screen experience.'), status('check', 'Installed', 'good')];
    case 'prompt': {
      const btn = el('button', { class: 'btn primary big block', id: 'btn-install' }, icon('download'), 'Install App');
      btn.addEventListener('click', async () => {
        btn.classList.add('loading');
        const r = await promptInstall();
        if (r === 'accepted') toast('Installing Zombie Defense…', 'good');
        else if (r === 'dismissed') toast('Install cancelled — you can install any time from Settings.', 'info');
      });
      return [head('Install Zombie Defense', 'Install Zombie Defense on your device for a faster, app-like experience.'), status('download', 'Ready to install', 'info'), btn];
    }
    case 'ios':
      return [head('Install on iPhone / iPad', 'Add Zombie Defense to your Home Screen for an app-like experience.'), steps(iosSteps(st)),
        el('p', { class: 'muted', style: 'font-size:12px', text: 'iOS has no install button for web apps — Apple only allows adding them from the Share menu.' })];
    case 'manual':
      return [head('Install Zombie Defense', 'Install Zombie Defense on your device for a faster, app-like experience.'),
        status('info', st.dismissed ? 'Install was cancelled' : 'Install from the browser menu', ''), steps(manualSteps(st)),
        el('p', { class: 'muted', style: 'font-size:12px', text: 'Your browser hasn’t offered an install prompt yet (it may after you play for a bit), so use its menu.' })];
    default: {
      const why = st.reason === 'inapp' ? 'This in-app browser can’t install apps. Open this page in Chrome (Android) or Safari (iPhone) instead.'
        : st.reason === 'firefox-desktop' ? 'Firefox on desktop can’t install web apps. Use Chrome or Edge to install, or keep playing here.'
          : 'This browser doesn’t support installing web apps. You can keep playing in the browser.';
      return [head('Install Zombie Defense', why), status('close', 'Not available in this browser', 'bad')];
    }
  }
}
