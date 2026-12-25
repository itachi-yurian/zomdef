import { WORLD_SIZE, TILE_SIZE, MAP_TILES, TERRAIN, MODE_RULES, BOMB, RES, WEAPONS, AMMO, ZOMBIES, WAVE_ORDER, QUICK_CHAT, isEmojiChat, CLASSES, hasClasses, RULES, RANK_LEAVE_PENALTY, COMPASS_SHORT, slotsUsed, bagRoom, freePoints } from '@zd/shared';
import { worldOf } from '../core/art/worlds.js';
import { el, fitNotes, note, setOpen } from './dom.js';
import { PULL } from '../systems/BombAim.js';
import { assistSwitches, hudSolid, openSettings } from './Settings.js';
import { icon, iconHtml, ZOMBIE_ICONS } from './icons.js';
import { Portrait } from './portrait.js';
import { EmotePicker } from './EmotePicker.js';
import { nameTag } from './pictures.js';
import { RES_NAME } from './format.js';
import { Coach } from './Tutorial.js';

const ROOF_COLORS = ['#6f97cf', '#d9694a', '#d9b063']; // the three houses, as their roofs look
const WRECK_COLORS = ['#d9d2bd', '#d86250', '#5b8fcb'];
const MARK_COLORS = { horde: '#ff3b3b', raid: '#ff8a3c', surv: '#7be8ff' };
const Z_ORDER = WAVE_ORDER.map((t, i) => [t, i]).sort((a, b) => (a[0] === 'boss') - (b[0] === 'boss')); // [type, place in the server's wave counts], bosses last
export const slotKey = (i) => (i < 10 ? String((i + 1) % 10) : ''); // hotbar keys 1-9, then 0; from the 11th on there is none
const MINI = 288; // minimap backing resolution (CSS scales it per layout)
const MINI_VIEW = 2400; // the minimap shows this much of the world around you (the full map is twice as wide)
const TERRAIN_RES = 864; // pixels of the whole-world minimap image
const COUNTDOWN_FROM = 10; // the wave panel counts the last N seconds before a wave out loud
/** What leaving a ranked match means (rankDelta in shared/gameConfig/ranks.js). */
const leaveText = (mode) => {
  const cost = `leaving costs ${RANK_LEAVE_PENALTY} rank points`;
  if (mode === 'brawl' || mode === 'bomb') return `Ranked: ${cost}.`;
  if (mode === 'competitive') return `Ranked: ${cost}, unless you are knocked out: then your place counts.`;
  return `Ranked: if you leave, the waves you cleared count. Before the first one, ${cost}.`;
};
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * In-game HUD built from DOM so text stays crisp at any scale; the canvas only draws the world.
 * Every element is driven by real server state (match:you, snapshots, events) and only touched
 * when its value changes, so the HUD costs almost nothing per frame.
 * `actions`: {setWeapon, reload, toggleBuild, openInventory, setHeld, setAimStick, rotate, placeAtPreview, cancelBuild}
 */
export class HUD {
  constructor(root, { map, settings, onLeave, init, actions, audio }) {
    this.root = root;
    this.actions = actions;
    this.settings = settings;
    this.map = map;
    this.onLeave = onLeave;
    this.actions = actions;
    this.audio = audio;
    this.layer = root.querySelector('#hud');
    this.layer.replaceChildren();

    // ---- top-left: player card + resources ---------------------------------------------
    this.hpFill = el('i');
    this.hpText = el('span', { text: '100 / 100' });
    this.nameEl = el('div', { class: 'hud-name' });
    this.lvlEl = el('b', { class: 'lvl', text: '1' });
    this.xpFill = el('i');
    this.face = new Portrait();
    this.swatch = el('div', { class: 'swatch' }, this.face.node, this.lvlEl);
    this.hpBar = el('div', { class: 'bar hp', role: 'meter', 'aria-label': 'Health' }, this.hpFill, this.hpText);
    const card = el('div', { class: 'hud-card panel glass' }, this.swatch,
      el('div', { class: 'hud-info' },
        this.nameEl,
        el('div', { class: 'hp-row' }, icon('heart'), this.hpBar),
        el('div', { class: 'bar xp', title: 'Experience', 'aria-label': 'Experience' }, this.xpFill)));

    this.resEls = {};
    const res = el('div', { class: 'hud-res panel glass', id: 'hud-res' });
    for (const r of RES) {
      const n = el('b', { text: '0' });
      const chip = el('div', { class: `chip res-${r}`, title: RES_NAME[r] }, icon(r), n);
      this.resEls[r] = { n, chip, v: -1 };
      res.append(chip);
    }
    this.capText = el('span');
    this.capEl = el('small', { class: 'cap', title: 'Bag slots used / total' }, icon('bag'), this.capText);
    res.append(this.capEl);
    if (init.mode === 'bomb') res.hidden = true; // money instead of resources
    this.armorEl = icon('armor');
    this.moneyEl = el('div', { class: 'hud-money panel glass', hidden: init.mode !== 'bomb' }, el('b', { text: '$0' }), this.armorEl);
    this.infBtn = el('button', { class: 'btn danger inf-pill', id: 'btn-antidote', hidden: true, onClick: () => actions.cure?.() });
    this.skillText = el('span');
    this.skillBtn = el('button', { class: 'btn small skill-btn', id: 'btn-skills', hidden: true, title: 'Skill tree [K]', onClick: () => { this.skillBtn.blur(); actions.skills?.(); } }, icon('tree'), this.skillText);
    this.left = el('div', { class: 'hud-left' }, card, res, this.moneyEl, this.infBtn, this.skillBtn);

    // ---- top-centre: wave status -------------------------------------------------------------
    this.waveTitle = el('b', { class: 'w-title', text: 'Wave 1' });
    this.waveSub = el('span', { class: 'w-sub' });
    this.cdNum = el('b', { class: 'cd-num' }); // the last seconds before a wave, in the panel itself: nothing pops up over the game
    this.countdown = el('span', { class: 'w-count', id: 'wave-countdown', hidden: true }, el('span', { class: 'w-in', text: 'in' }), this.cdNum);
    this._cdShown = -1;
    this.waveBar = el('i');
    this.waveComp = el('div', { class: 'w-comp' });
    this.waveIntel = el('div', { class: 'w-intel', hidden: true }); // build phase: where the next horde / raiders come from
    this.goText = el('span');
    this.goBtn = el('button', { class: 'btn small primary w-go', id: 'btn-start-wave', hidden: true, title: 'Start the wave now (G). It comes as soon as everybody has tapped it.', onClick: () => { this.goBtn.blur(); actions.startWave?.(); } }, this.goText);
    this.codeEl = el('b', { class: 'code', text: init.code });
    this.modeEl = el('span', { class: 'mode-label', text: init.tutorial ? 'Training' : `${init.ranked ? 'Ranked ' : ''}${MODE_RULES[init.mode]?.short ?? init.mode}${init.stage > 1 ? ` · W${init.stage}+` : ''}` });
    this.mode = init.mode;
    this.wavePanel = el('div', { class: 'hud-wave panel glass', id: 'hud-wave', role: 'status' },
      el('div', { class: 'w-row' }, icon({ bomb: 'bomb', brawl: 'skull' }[init.mode] ?? 'zombie'), this.waveTitle, this.waveSub, this.countdown),
      el('div', { class: 'bar thin' }, this.waveBar),
      this.waveComp,
      this.waveIntel);
    this.waveTitle.after(this.goBtn);
    this.roomTag = el('div', { class: 'hud-tc', title: MODE_RULES[init.mode]?.label }, this.modeEl, ...(init.tutorial ? [] : [el('span', { class: 'sep', text: '·' }), el('span', { text: 'Room ' }), this.codeEl]));
    this.top = el('div', { class: 'hud-top' }, this.wavePanel, this.roomTag);

    // ---- top-right: minimap, status, menu -------------------------------------------------
    this.mini = el('canvas', { class: 'minimap', width: MINI, height: MINI, 'aria-label': 'Minimap' });
    this.mctx = this.mini.getContext('2d');
    this.terrain = this._terrainImage();
    this.playersEl = el('span', { text: `${init.players.length}/${MODE_RULES[init.mode].max}` });
    this.connDot = el('i', { class: 'dot' });
    this.pingEl = el('span', { text: '—' });
    this.fpsEl = el('span', { class: 'fps' });
    this.statusEl = el('div', { class: 'hud-status' }, this.connDot, this.pingEl, el('span', { class: 'sep', text: '·' }), icon('users'), this.playersEl, this.fpsEl);
    this.menuBtn = el('button', { class: 'btn small icon', id: 'btn-pause', 'aria-label': 'Menu', title: 'Menu (Esc)', onClick: () => this.togglePause() }, icon('menu'));
    this.miniWrap = el('div', { class: 'minimap-wrap panel glass' }, this.mini, this.statusEl);
    this.chatBtn = el('button', { class: 'btn small icon', id: 'btn-chat', 'aria-label': 'Quick chat', title: 'Quick chat (T)', 'aria-expanded': 'false', onClick: () => this.toggleChat() }, icon('chat'));
    this.chatPanel = el('div', { class: 'chat-panel panel glass', id: 'chat-panel', hidden: true, role: 'menu', 'aria-label': 'Quick chat' },
      el('div', { class: 'chat-phrases' }, QUICK_CHAT.map((t, i) => (isEmojiChat(i) ? null : el('button', { class: 'btn small', role: 'menuitem', 'data-chat': i, onClick: () => this.sendChat(i) }, t))).filter(Boolean)),
      el('div', { class: 'chat-emojis' }, QUICK_CHAT.map((t, i) => (isEmojiChat(i) ? el('button', { class: 'emoji', role: 'menuitem', 'data-chat': i, 'aria-label': `Send ${t}`, onClick: () => this.sendChat(i) }, t) : null)).filter(Boolean)));
    this.chatInput = el('input', { class: 'chat-input', id: 'chat-input', type: 'text', maxlength: 80, placeholder: 'Type a message…', autocomplete: 'off', enterkeyhint: 'send', 'aria-label': 'Chat message' });
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation(); // typing must not move the player
      if (e.key === 'Escape') { this.chatInput.blur(); this.toggleChat(false); }
    });
    this.chatInput.addEventListener('keyup', (e) => e.stopPropagation());
    const form = el('form', { class: 'chat-form' }, this.chatInput, el('button', { class: 'btn small icon primary', type: 'submit', 'aria-label': 'Send' }, icon('next')),
      el('button', { class: 'btn small icon', type: 'button', id: 'btn-chat-close', 'aria-label': 'Close', onClick: () => this.toggleChat(false) }, icon('close')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = this.chatInput.value.trim();
      if (!text) return;
      if (await this.actions.say?.(text)) { this.chatInput.value = ''; this.chatInput.blur(); this.toggleChat(false); }
    });
    this.chatPanel.prepend(form);
    this.chatLogEl = el('div', { class: 'chat-log', id: 'chat-log', 'aria-live': 'polite' });
    this._log = null;
    this.emoteBtn = el('button', { class: 'btn small icon', id: 'btn-emotes', 'aria-label': 'Dances', title: 'Dances (C)', 'aria-expanded': 'false', hidden: true, onClick: () => this.toggleEmotes() }, icon('dance'));
    this.emotes = new EmotePicker({ onPick: (id) => { this.toggleEmotes(false); actions.emote?.(id); } });
    this.tr = el('div', { class: 'hud-tr' }, this.emoteBtn, this.chatBtn, this.menuBtn, this.miniWrap);

    this.banner = el('div', { class: 'banner', hidden: true, role: 'alert' });

    // ---- bottom: weapon hotbar + ammo --------------------------------------------------------
    this.slots = new Map();
    this.hotbar = el('div', { class: 'hotbar', id: 'hotbar', role: 'toolbar', 'aria-label': 'Weapons and tools', onScroll: () => this._more() });
    this.ammoName = el('span', { class: 'a-name' });
    this.ammoCount = el('b', { class: 'a-count' });
    this.reloadFill = el('i');
    this.reloadBar = el('div', { class: 'bar thin reload', hidden: true }, this.reloadFill);
    this.ammoEl = el('div', { class: 'ammo', id: 'ammo' }, this.ammoName, this.ammoCount, this.reloadBar);
    this.useHint = el('div', { class: 'use-hint', id: 'use-hint', hidden: true });
    this.bottom = el('div', { class: 'hud-bottom' }, this.useHint, this.ammoEl, this.hotbar); // one column: nothing in it can cover the rest (BuildBar adds its own)

    // ---- action buttons (touch) + build/bag (all devices) -----------------------------------
    this.attackBtn = this._attack();
    this.dashBtn = this._dash();
    this.moveBtn = this._special();
    this.btns = el('div', { class: 'action-btns', id: 'action-btns' },
      this.attackBtn,
      this.dashBtn,
      this.moveBtn,
      this._hold('btn-use', 'hand', 'Use', 'use'),
      this._tap('btn-reload', 'reload', 'Reload', () => actions.reload()),
      this._tap('btn-build', 'hammer', 'Build', () => actions.toggleBuild(), 'B'),
      this._tap('btn-bag', 'bag', 'Bag', () => actions.openInventory(), 'I'));
    this.rideBtn = this._tap('btn-ride', 'motorcycle', 'Ride', () => actions.ride?.(), 'V');
    this.buildBtn = this.btns.querySelector('#btn-build');
    if (init.mode === 'bomb') this.buildBtn.hidden = true;
    this.rideBtn.hidden = true;
    this.btns.append(this.rideBtn);

    this.zArrow = el('div', { class: 'z-arrow', id: 'z-arrow', hidden: true, 'aria-hidden': 'true' }, el('i'), el('b'));

    // ---- full-screen state overlays ------------------------------------------------------------
    this.vignette = el('div', { class: 'vignette', hidden: true });
    this.stateOverlay = el('div', { class: 'state-overlay', hidden: true });
    this.stateTitle = el('h2');
    this.stateSub = el('p');
    // while dead: whose view you're watching, with buttons to switch
    this.specName = el('b', { id: 'spec-name' });
    this.specBar = el('div', { class: 'spec-bar panel glass', id: 'spec-bar', hidden: true },
      el('button', { class: 'btn small icon', id: 'spec-prev', 'aria-label': 'Watch the previous player', onClick: () => this.actions?.spectate?.(-1) }, icon('prev')),
      el('span', { class: 'spec-label' }, el('small', { text: 'WATCHING' }), this.specName),
      el('button', { class: 'btn small icon', id: 'spec-next', 'aria-label': 'Watch the next player', onClick: () => this.actions?.spectate?.(1) }, icon('next')));
    this.stateOverlay.append(this.stateTitle, this.stateSub, this.specBar);

    this.layer.append(this.vignette, this.left, this.top, this.tr, this.chatPanel, this.emotes.node, this.chatLogEl, this.banner, this.zArrow, this.bottom, this.btns, this.stateOverlay);

    this.assists = assistSwitches(settings, ['aimAssist', ...(hasClasses(init.mode) && !init.tutorial ? ['bombAssist'] : []), ...(init.mode === 'bomb' ? [] : ['buildAssist'])]);
    this.bombSwitch = this.assists.btns.find((b) => b.id === 'quick-bombAssist');
    this._onSettings = () => this.assists.sync();
    window.addEventListener('zd:settings', this._onSettings);
    this.treeBtn = el('button', { class: 'btn block', id: 'pause-skills', hidden: true, onClick: () => { this.togglePause(false); actions.skills?.(); } }, icon('tree'), 'Skill tree');
    this.pause = el('div', { class: 'overlay', hidden: true, onClick: (e) => e.target === this.pause && this.togglePause(false) },
      el('div', { class: 'dialog panel pause', role: 'dialog', 'aria-label': 'Paused' },
        el('div', { class: 'dialog-head' }, el('h2', { text: 'Paused' }),
          el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: () => this.togglePause(false) }, icon('close'))),
        el('div', { class: 'dialog-body stack' },
          el('p', { class: 'muted', text: 'Multiplayer keeps running while this menu is open.' }),
          el('div', { class: 'pause-room sunk' }, el('span', { class: 'label', text: MODE_RULES[init.mode]?.label }), el('b', { text: `Room ${init.code}` })),
          el('button', { class: 'btn primary block', onClick: () => this.togglePause(false) }, icon('play'), 'Resume'),
          el('div', { class: 'assists', role: 'group', 'aria-label': 'Assists' }, this.assists.btns),
          this.treeBtn,
          el('button', { class: 'btn block', onClick: () => openSettings(this.settings) }, icon('gear'), 'Settings'),
          init.ranked ? el('p', { class: 'muted', id: 'pause-ranked', text: leaveText(init.mode) }) : null,
          el('button', { class: 'btn danger block', onClick: () => { this.togglePause(false); this.onLeave(); } }, icon('logout'), 'Leave Match'))));
    this.layer.append(this.pause);
    this.layer.classList.toggle('training', !!init.tutorial);
    this.coach = init.tutorial ? new Coach(root, this.layer, { onSkip: onLeave }) : null;
    this._mt = 0;
    this._applied = false;
    this._slotKey = '';
    this._lastWaveKey = '';
    this._last = {};
    this._sizes = new ResizeObserver(() => this._placeNotes());
    for (const n of [this.tr, this.left, this.top, this.chatPanel, this.emotes.node, this.hotbar, this.coach?.card]) if (n) this._sizes.observe(n);
    this._outside = (e) => { // a tap beside the chat or the dances closes them
      if (!this.chatPanel.hidden && !this.chatPanel.contains(e.target) && !this.chatBtn.contains(e.target)) this.toggleChat(false);
      if (this.emotes.open && !this.emotes.node.contains(e.target) && !this.emoteBtn.contains(e.target)) this.toggleEmotes(false);
    };
    root.addEventListener('pointerdown', this._outside, true);
    this.layout();
  }

  /** Narrow portrait touch screens: the wave panel moves into the left stack (there is no free centre). */
  layout() {
    const touch = this.root.classList.contains('touch');
    const narrow = touch && window.innerWidth < 600 && window.innerHeight > window.innerWidth;
    document.body.classList.toggle('touch-portrait', narrow);
    if (narrow) { if (this.wavePanel.parentNode !== this.left) this.moneyEl.after(this.wavePanel); }
    else if (this.top.firstChild !== this.wavePanel) this.top.prepend(this.wavePanel);
    if (narrow) this.wavePanel.append(this.goBtn); else this.waveTitle.after(this.goBtn); // in the first row the panel stays low
    this._placeNotes();
  }

  /** The windows that open over the match: the messages make room for them on a phone held upright. */
  windows(...list) {
    this.wins = list;
    for (const n of list) this._sizes.observe(n);
  }

  /** The messages find their place again whenever one of these changes. */
  watch(...list) { for (const n of list) this._sizes.observe(n); }

  /**
   * What has no fixed place: the small messages are at the right, below the map (or the chat, or the training card) and
   * above the round buttons, or your character on a phone held upright. What people say is at the left, below the panels
   * and above the weapons (or the stick, see mobile.css). The training card is below the wave panel (or below all panels
   * of an upright phone).
   */
  _placeNotes() {
    const H = this.layer.offsetHeight, touch = this.root.classList.contains('touch'), narrow = document.body.classList.contains('touch-portrait');
    const end = (n) => (n?.offsetHeight ? n.offsetTop + n.offsetHeight : 0);
    const put = (k, v) => document.body.style.setProperty(k, `${Math.round(v)}px`);
    put('--panels-end', Math.max(end(this.left), end(this.tr)));
    put('--wave-end', end(this.top));
    const below = Math.max(end(this.tr), end(this.chatPanel), end(this.emotes.node), narrow ? end(this.coach?.card) : 0) + 6;
    const y = below + (this.banner.hidden ? 0 : 24); // (the line is down: that comes first)
    const tops = [this.btns, ...this.btns.children].filter((n) => n.offsetHeight).map((n) => n.getBoundingClientRect().top - 4); // (a round button may stick out of their block)
    const open = touch ? this.wins?.find((n) => n.offsetHeight) : null, win = narrow ? open : null; // (its title sticks out at the top)
    const keys = touch ? Math.min(...tops, narrow ? this.bottom.offsetTop + this.ammoEl.offsetTop - 2 : H) : H - 90, low = Math.min(keys, win ? win.offsetTop - 32 : narrow ? H / 2 - 50 : H);
    put('--map-end', end(this.tr));
    put('--keys-top', keys);
    put('--banner-top', below);
    put('--notes-top', y);
    put('--notes-room', Math.max(0, low - y));
    document.body.classList.toggle('no-notes', !(this.chatPanel.hidden && !this.emotes.open && this.banner.hidden && !this.coach) && low - y < 40); // (none while something else needs their place)
    if (open || this.emotes.open || !this.chatPanel.hidden) fitNotes();
    put('--notes-right', this.layer.offsetWidth - this.tr.offsetLeft - this.tr.offsetWidth);
    put('--log-top', end(this.left) + 4);
    put('--log-low', H - this.bottom.offsetTop - this.ammoEl.offsetTop + 30); // (room for a hint above the ammo)
  }

  /** Attack doubles as an aim stick: drag from it to aim+fire in that direction; just hold it to fire (with aim assist). */
  _attack() {
    const b = el('button', { class: 'abtn big', id: 'btn-attack', 'aria-label': 'Attack (drag to aim)' }, icon('crosshair'), el('small', { text: 'Attack' }));
    const ring = el('span', { class: 'aim-ring' }, el('i'));
    b.append(ring);
    let id = null, sx = 0, sy = 0;
    const end = () => {
      if (id === null) return;
      id = null;
      this.actions.setHeld('fire', false);
      this.actions.setAimStick(null);
      b.classList.remove('down', 'aiming');
      ring.firstChild.style.transform = '';
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id !== null) return;
      id = e.pointerId;
      b.setPointerCapture?.(e.pointerId);
      const r = b.getBoundingClientRect();
      sx = r.left + r.width / 2; sy = r.top + r.height / 2;
      this.actions.setHeld('fire', true);
      b.classList.add('down');
    });
    b.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy, d = Math.hypot(dx, dy);
      if (d > 18) {
        this.actions.setAimStick(Math.atan2(dy, dx));
        b.classList.add('aiming');
        const k = Math.min(d, 44) / d;
        ring.firstChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      }
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, (e) => { if (e.pointerId === id) end(); });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  }

  _hold(id, ic, label, key) {
    const b = el('button', { class: 'abtn', id, 'aria-label': label }, icon(ic), el('small', { text: label }));
    const set = (v) => { this.actions.setHeld(key, v); b.classList.toggle('down', v); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); set(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  }

  /** Dash fires on touch-down (no waiting for the finger to lift); the fill shows it recharging. */
  _dash() {
    const b = el('button', { class: 'abtn', id: 'btn-dash', 'aria-label': 'Dash', title: 'Dash [Shift]' }, icon('dash'), el('small', { text: 'Dash' }));
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.actions.dash(); });
    b.addEventListener('click', (e) => { if (e.detail === 0) this.actions.dash(); }); // keyboard activation
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  }

  /**
   * The special move of your class (update fills it in). It fills up again like the dash, with the seconds left on it.
   * Most moves happen when it is touched. A bomb is thrown when you let go: until then the button is a little stick
   * that you pull to aim (see Throwing).
   */
  _special() {
    this.moveLeft = el('b', { class: 'm-left' });
    const ring = el('span', { class: 'aim-ring' }, el('i')), b = el('button', { class: 'abtn', id: 'btn-special', hidden: true }, icon('star'), el('small'), this.moveLeft, ring);
    let id = null, sx = 0, sy = 0;
    const end = (go) => {
      id = null;
      b.classList.remove('down', 'aiming');
      ring.firstChild.style.transform = '';
      this.actions.moveUp?.(go);
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id !== null || e.button > 0 || !this.actions.moveDown?.('button')) return;
      id = e.pointerId;
      b.setPointerCapture?.(id);
      const r = b.getBoundingClientRect();
      sx = r.left + r.width / 2; sy = r.top + r.height / 2;
      b.classList.add('down');
    });
    b.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy, d = Math.hypot(dx, dy), k = Math.min(1, 40 / (d || 1));
      b.classList.toggle('aiming', d > PULL.from);
      ring.firstChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      this.actions.movePull?.(dx, dy);
    });
    b.addEventListener('pointerup', (e) => { if (e.pointerId === id) end(true); });
    for (const t of ['pointercancel', 'lostpointercapture']) b.addEventListener(t, (e) => { if (e.pointerId === id) end(false); });
    b.addEventListener('click', (e) => { if (e.detail === 0) this.actions.moveKey?.(); }); // with the keyboard
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('animationend', () => b.classList.remove('nope', 'fresh'));
    return b;
  }

  /** It was pressed too early: a short shake of the head. */
  notReady() {
    this.moveBtn.classList.remove('nope');
    void this.moveBtn.offsetWidth;
    this.moveBtn.classList.add('nope');
  }

  _tap(id, ic, label, fn, key = '') {
    return el('button', { class: 'abtn', id, 'aria-label': label, title: key ? `${label} [${key}]` : label, onClick: fn }, icon(ic), el('small', { text: label }));
  }

  destroy() {
    window.removeEventListener('zd:settings', this._onSettings);
    this.coach?.destroy();
    this._sizes.disconnect();
    this.root.removeEventListener('pointerdown', this._outside, true);
    this.layer.replaceChildren();
    document.body.classList.remove('touch-portrait', 'no-notes');
    for (const v of ['--panels-end', '--wave-end', '--banner-top', '--notes-top', '--notes-room', '--notes-right', '--log-top', '--log-low']) document.body.style.removeProperty(v);
  }

  toggleChat(force) {
    const open = force === undefined ? this.chatPanel.hidden : force;
    if (open) this.toggleEmotes(false);
    this.chatPanel.hidden = !open;
    this.chatBtn.setAttribute('aria-expanded', String(open));
    if (!open && document.activeElement === this.chatInput) this.chatInput.blur();
  }

  /** The window with your gestures and dances. */
  toggleEmotes(force) {
    const open = !this.emoteBtn.hidden && !this.emoteBtn.disabled && (force === undefined ? !this.emotes.open : force);
    if (open) { this.toggleChat(false); this.emotes.show(...this.actions.emotes()); } else this.emotes.hide();
    this.emoteBtn.setAttribute('aria-expanded', String(open));
  }

  setHint(text) {
    this._set('hint', this.useHint, 'text', text);
    this._set('hinth', this.useHint, 'hidden', !text);
  }

  focusChatInput() {
    this.toggleChat(true);
    this.chatInput.focus();
  }

  /** Chat lines on the side of the screen; each stays 5 minutes and fades out near the end. */
  renderChatLog(log, now, life) {
    this._log = { log, life };
    this.chatLogEl.replaceChildren(...[...log].reverse().map((m) => { // (the newest first: it stands at the bottom, and what has no room is left out)
      const line = el('div', { class: `chat-line${m.me ? ' me' : ''}` }, el('b', { text: `${m.name}: ` }), el('span', { text: m.text }));
      line.firstChild.style.color = m.color;
      line._at = m.at;
      return line;
    }));
    this._fadeLog(now);
  }

  _fadeLog(now) {
    if (!this._log) return;
    const { life } = this._log;
    for (const line of [...this.chatLogEl.children]) {
      const age = now - line._at;
      if (age >= life) { line.remove(); continue; }
      const left = life - age; // fade during the last 60 seconds
      line.style.opacity = String(left < 60 ? Math.max(0.05, left / 60) : 1);
    }
    this._log.log.splice(0, this._log.log.length - this.chatLogEl.children.length);
  }

  sendChat(i) {
    this.toggleChat(false);
    this.actions.chat?.(i);
  }

  /** Name of the player being watched (null hides the bar); `many` shows the switch buttons. */
  setSpectating(name, many = false) {
    this._set('specn', this.specName, 'text', name ?? '');
    this._set('spech', this.specBar, 'hidden', !name);
    if (this._specMany !== many) { this._specMany = many; this.specBar.classList.toggle('one', !many); }
  }

  /** Skill points to spend, where they count: a small button, until the tree has been open. The next level brings it back. */
  _skills(you, game) {
    const n = you.sk && you.st !== 3 ? freePoints(game.lc.own.skills, you.level) : 0;
    this._set('skn', this.skillText, 'text', `${n} skill point${n > 1 ? 's' : ''}`);
    this._set('skh', this.skillBtn, 'hidden', !n || this._treeSeen === you.level);
    this._set('skp', this.treeBtn, 'hidden', !you.sk);
  }

  /** The tree was open: that is enough of a reminder at this level. */
  treeSeen(level) { this._treeSeen = level; }

  togglePause(force) {
    setOpen(this.pause, force === undefined ? this.pause.hidden : !!force);
  }

  setRoom(st) {
    this.playersEl.textContent = `${st.members.filter((m) => m.connected).length}/${st.capacity}`;
  }

  /** Something important: the same small message at the right as all the others, in colour (its sound comes with the event). */
  flash(text, kind = 'warn', ms = 3200) { note(text, { kind, ms, strong: true }); }

  /** The whole world as a little cartoon map, painted once: roads, round trees, roofs, everything with a dark rim. */
  _terrainImage() {
    const S = TERRAIN_RES, k = S / WORLD_SIZE, TAU = Math.PI * 2, M = worldOf(this.map.theme).map, INK = M.ink;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = M.ground; g.fillRect(0, 0, S, S);
    const dots = (list, r, color, dy = 0) => { g.fillStyle = color; g.beginPath(); for (const o of list) { g.moveTo(o.x * k + r, o.y * k + dy); g.arc(o.x * k, o.y * k + dy, r, 0, TAU); } g.fill(); };
    const roads = [], by = {};
    for (let y = 0; y < MAP_TILES; y++) for (let x = 0; x < MAP_TILES; x++) if (this.map.tiles[y * MAP_TILES + x] === TERRAIN.DIRT) roads.push({ x: (x + 0.5) * TILE_SIZE, y: (y + 0.5) * TILE_SIZE });
    for (const o of this.map.objects) (by[o.kind] ??= []).push(o);
    if (this.map.streets) for (const [grow, color] of [[1.4, M.rim], [0, M.road]]) { g.fillStyle = color; for (const o of roads) g.fillRect((o.x - TILE_SIZE / 2) * k - grow, (o.y - TILE_SIZE / 2) * k - grow, TILE_SIZE * k + grow * 2 + 0.2, TILE_SIZE * k + grow * 2 + 0.2); }
    else { dots(roads, 24 * k + 0.9, M.rim); dots(roads, 24 * k, M.road); }
    for (const p of this.map.ponds ?? []) for (const [grow, color] of [[1.3, M.shore], [0, M.pond]]) { g.fillStyle = color; g.beginPath(); g.ellipse(p.x * k, p.y * k, p.r * k + grow, (p.r * k) / 1.3 + grow, 0, 0, TAU); g.fill(); }
    const box = (o, w, h, fill, rim = INK) => { g.fillStyle = rim; g.fillRect((o.x - w / 2) * k - 1, (o.y - h / 2) * k - 1, w * k + 2, h * k + 2); g.fillStyle = fill; g.fillRect((o.x - w / 2) * k, (o.y - h / 2) * k, w * k, h * k); };
    for (const o of by.ruin ?? []) box(o, o.w, o.h, '#b9b5a6', '#55564f');
    for (const o of by.fence ?? []) { g.fillStyle = '#7a5a3a'; g.fillRect((o.x - (o.w ?? 32) / 2) * k, (o.y - (o.h ?? 32) / 2) * k, Math.max(1.5, (o.w ?? 32) * k), Math.max(1.5, (o.h ?? 32) * k)); }
    for (const [kind, color] of [['rock', '#b3bcc6'], ['iron', '#ff9d4d'], ['gold', '#ffd34d']]) { dots(by[kind] ?? [], 3.3, '#3c4a4a'); dots(by[kind] ?? [], 2.3, color); }
    for (const o of by.wreck ?? []) box(o, o.w ?? 60, o.h ?? 34, WRECK_COLORS[o.variant ?? 0]);
    for (const o of by.house ?? []) {
      box(o, o.w, o.h, (M.roofs ?? ROOF_COLORS)[o.variant ?? 0]);
      g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect((o.x - o.w / 2) * k, (o.y - o.h / 2) * k, o.w * k, (o.h * k) / 2.6); // the lit half of the roof
    }
    dots(by.nest ?? [], 6.2, '#2a1c40'); dots(by.nest ?? [], 5, '#8d5fc4'); dots(by.nest ?? [], 2.4, '#b8f04c');
    const trees = by.tree ?? [];
    dots(trees, 4.4, INK, 0.5); dots(trees, 3.5, M.tree); dots(trees, 1.6, M.top, -1.1);
    return c;
  }

  _set(key, node, prop, value) { // write to the DOM only when the value changed
    if (this._last[key] === value) return;
    this._last[key] = value;
    if (prop === 'text') node.textContent = value; else if (prop === 'width') node.style.width = value; else if (prop === 'hidden') node.hidden = value; else if (prop === 'hide') node.toggleAttribute('hidden', value); else if (prop === 'html') node.innerHTML = value;
  }

  // ---------------------------------------------------------------------------------------------
  update(game, dt) {
    const me = game.entities.get(game.me);
    const you = game.you;
    if (me && !this._applied) {
      this._applied = true;
      this.nameEl.replaceChildren(nameTag(me.name, me.nm));
      this.swatch.style.setProperty('--team', me.color);
    }
    if (me) this.face.set({ color: me.color, hat: me.hat, hair: me.hair, skin: me.skin, style: me.style, woman: me.woman, shirt: me.shirt, zombie: me.zombie, mood: !me.zombie && (me.state === 1 || me.hp < me.maxHp * 0.3) ? 'dizzy' : 'brave' });
    if (you) this._you(you, game);
    if (this.coach) { this._wave(game.wave); if (game.modeInfo) this.coach.update(game.modeInfo, game); } else if (game.modeInfo) this._modePanel(game.modeInfo, game); else this._wave(game.wave);

    const s = game.socket;
    this.connDot.className = `dot ${s.status}`;
    const rtt = s.rtt || 0;
    this._set('ping', this.pingEl, 'text', s.status === 'connected' ? `${rtt || '…'} ms` : '…');
    this.pingEl.className = rtt > 180 ? 'ping bad' : rtt > 100 ? 'ping warn' : 'ping';
    this._set('fps', this.fpsEl, 'text', this.settings.showFps ? `${game.fps} fps` : '');
    this._set('mini', this.miniWrap, 'hidden', !this.settings.showMinimap);
    const down = s.status === 'connected' ? '' : s.status === 'reconnecting' ? 'Reconnecting…' : navigator.onLine === false ? 'You are offline' : 'Disconnected';
    if (this._last.down !== down) {
      this._last.down = down;
      this.banner.hidden = !down;
      this.banner.textContent = down;
      this._placeNotes();
    }

    this._logT = (this._logT ?? 0) + dt;
    if (this._logT > 1) { this._logT = 0; this._fadeLog(game.time); }

    const charge = Math.round((me?.dashCharge ?? 1) * 20) / 20; // dash recharge, in 5% steps
    if (this._last.dash !== charge) {
      this._last.dash = charge;
      this.dashBtn.style.setProperty('--cd', String(charge));
      this.dashBtn.classList.toggle('cooling', charge < 1);
    }
    const noDash = !!(you?.veh?.ride || you?.veh?.seat);
    if (this._last.noDash !== noDash) { this._last.noDash = noDash; this.dashBtn.classList.toggle('off', noDash); }

    this._move(game, you);
    this._set('emh', this.emoteBtn, 'hidden', !game.emotes.known);
    const still = !!you && (you.st !== 0 || !!you.veh?.ride || !!you.veh?.seat); // nobody dances on a motorcycle
    if (this._last.still !== still) { this._last.still = still; this.emoteBtn.disabled = still; if (still) this.toggleEmotes(false); }

    this._straggler(game);
    this._mt += dt;
    if (this._mt > 0.1 && this.settings.showMinimap) { this._mt = 0; this._minimap(game); }
  }

  /** The button of your class: how far the move is on its way back, or how long it still works. */
  _move(game, you) {
    const b = this.moveBtn, c = (!you?.zombie && CLASSES[you?.cls?.id]) || null, m = c && game.lc.own.move; // (m: the way your skills have made it)
    if (this._last.cls !== c) {
      this._last.cls = c;
      b.hidden = !c;
      this.btns.classList.toggle('has-move', !!c);
      if (c) {
        b.firstChild.replaceWith(icon(m.icon));
        b.children[1].textContent = m.short;
        b.title = `${m.name} [F]: ${m.text}`;
        b.setAttribute('aria-label', you.cls.id === 'demolisher' ? `${m.name} (drag to aim)` : m.name);
        b.style.setProperty('--tint', c.tint);
        this._last.moveCd = undefined;
      }
    }
    if (!c) return;
    const on = game.moveOn, cd = game.moveCd, was = this._last.moveCd;
    const part = Math.round((on > 0 ? on / m.seconds : 1 - cd / m.cooldown) * 60) / 60, left = on > 0 ? on : cd;
    if (was > 0 && cd <= 0) { b.classList.add('fresh'); this.audio?.play('mv_ready'); }
    this._last.moveCd = cd;
    if (this._last.movePart !== part) { this._last.movePart = part; b.style.setProperty('--cd', String(Math.min(1, part))); }
    const look = on > 0 ? 'on' : cd > 0 ? 'cooling' : '';
    if (this._last.moveLook !== look) { this._last.moveLook = look; b.classList.toggle('on', look === 'on'); b.classList.toggle('cooling', look === 'cooling'); }
    this._set('moveLeft', this.moveLeft, 'text', left > 0 ? String(Math.ceil(left)) : '');
    const off = !!(you.veh?.ride || you.veh?.seat);
    if (this._last.moveOff !== off) { this._last.moveOff = off; b.classList.toggle('off', off); }
  }

  /** Arrow at the screen edge pointing to the nearest of the last (revealed) zombies. */
  _straggler(game) {
    const list = game.wave?.s, me = game.entities.get(game.me);
    let best = null, bd = Infinity;
    if (list?.length && me) for (const [x, y] of list) { const d = Math.hypot(x - me.x, y - me.y); if (d < bd) { bd = d; best = [x, y]; } }
    const cam = game.camera;
    const sx = best ? cam.worldToScreenX(best[0]) : 0, sy = best ? cam.worldToScreenY(best[1]) : 0;
    const onScreen = best && sx > 30 && sy > 30 && sx < cam.viewW - 30 && sy < cam.viewH - 30;
    this._set('zah', this.zArrow, 'hidden', !best || onScreen);
    if (!best || onScreen) return;
    const cx = cam.viewW / 2, cy = cam.viewH / 2, a = Math.atan2(sy - cy, sx - cx);
    const k = Math.min((cam.viewW / 2 - 46) / Math.abs(Math.cos(a) || 1e-6), (cam.viewH / 2 - 46) / Math.abs(Math.sin(a) || 1e-6));
    this.zArrow.style.transform = `translate(${cx + Math.cos(a) * k}px, ${cy + Math.sin(a) * k}px)`;
    this.zArrow.firstChild.style.transform = `rotate(${a}rad)`;
    this._set('zad', this.zArrow.lastChild, 'text', `${Math.round(bd / 32)}m`);
  }

  /** Brawl and Bomb have no waves: the top panel shows the score and timers instead. */
  _modePanel(m, game) {
    this.wavePanel.hidden = false;
    let title, sub, frac = 0, cls = '';
    if (m.k === 'bomb') {
      const mine = game.myTeam === 'ct' ? 1 : 0, names = game.teams ?? { t: 'Attackers', ct: 'Defenders' };
      title = `Round ${m.r} · ${m.s[mine]} : ${m.s[1 - mine]}`;
      if (m.ph === 1) sub = m.w ? `${m.w === game.myTeam ? 'You won the round' : 'Round lost'}` : 'Next round…';
      else if (m.b === 'planted') { sub = `Bomb at ${m.site}: ${m.t}s`; cls = 'boss'; }
      else sub = `${fmtTime(m.t)} · ${m.buy ? `buy ${m.buy}s` : `${m.al[mine]} vs ${m.al[1 - mine]}`}`;
      frac = m.ph === 1 ? 0 : m.t / (m.b === 'planted' ? BOMB.bombSeconds : BOMB.roundSeconds);
      this._set('wcomp', this.waveComp, 'text', game.myTeam === 't' ? `You: ${names.t ?? 'Attackers'} — plant the bomb` : `You: ${names.ct ?? 'Defenders'} — protect the sites`);
    } else {
      const rank = m.top.findIndex(([id]) => id === game.me);
      title = `Brawl · ${m.me} pts`;
      sub = `${fmtTime(m.t)} left${rank >= 0 ? ` · #${rank + 1}` : ''}`;
      const leader = m.top[0];
      this._set('wcomp', this.waveComp, 'text', leader ? `Leader: ${game.entities.get(leader[0])?.name ?? '?'} (${leader[1]})` : '');
      frac = Math.min(1, m.t / 480);
    }
    this._set('wtitle', this.waveTitle, 'text', title);
    this._set('wsub', this.waveSub, 'text', sub);
    this._set('wbar', this.waveBar, 'width', `${Math.round(Math.min(1, frac) * 100)}%`);
    this.waveBar.classList.toggle('prep', cls !== 'boss'); // blue: time running; red: the bomb
    this.wavePanel.classList.toggle('boss', cls === 'boss');
    this.wavePanel.classList.remove('prep', 'soon');
  }

  _you(you, game) {
    const hpMax = you.maxHp || 100;
    const frac = Math.max(0, Math.min(1, you.hp / hpMax));
    this._set('hpw', this.hpFill, 'width', `${frac * 100}%`);
    this._set('hpt', this.hpText, 'text', `${you.hp} / ${hpMax}`);
    this.hpBar.classList.toggle('low', frac <= 0.3);
    this._set('lvl', this.lvlEl, 'text', String(you.level));
    this._set('xp', this.xpFill, 'width', `${Math.min(100, (you.xp / you.xpNext) * 100)}%`);
    this._set('vig', this.vignette, 'hidden', !(you.st === 0 && frac <= 0.3));
    for (const r of RES) {
      const v = you.res[r] ?? 0, e = this.resEls[r];
      if (e.v !== v) {
        if (e.v >= 0 && v > e.v) { e.chip.classList.remove('gain'); void e.chip.offsetWidth; e.chip.classList.add('gain'); }
        e.v = v;
        e.n.textContent = v >= 10000 ? `${Math.floor(v / 1000)}k` : String(v);
      }
      if (you.bag) e.chip.classList.toggle('full', bagRoom(you.res, you.bag.slots, r) <= 0);
    }
    if (you.bag) {
      const used = slotsUsed(you.res);
      this._set('cap', this.capText, 'text', `${used}/${you.bag.slots}`);
      this.capEl.classList.toggle('full', used >= you.bag.slots);
    }
    const seated = !!you.veh?.seat;
    const hasVeh = !you.zombie && (seated || !!(you.veh && Object.keys(you.veh.own).length) || (!you.veh?.ride && !!game._driverNear?.()));
    this._set('ride', this.rideBtn, 'hidden', !hasVeh);
    if (hasVeh) this.rideBtn.classList.toggle('on', !!you.veh?.ride || seated);
    this._set('ridel', this.rideBtn.lastChild, 'text', seated ? 'Get off' : you.veh?.ride ? `Ride${you.veh.pass ? ` +${you.veh.pass}` : ''}` : Object.keys(you.veh?.own ?? {}).length ? 'Ride' : 'Hop in');
    this._set('bmoney', this.moneyEl.firstChild, 'text', `$${you.money ?? 0}`);
    this._set('barmor', this.armorEl, 'hide', !you.armor);
    if (this.mode !== 'bomb') this._set('bbuild', this.buildBtn, 'hidden', !!you.zombie);
    // infection: a big button to use the antidote, then the time left as a zombie
    const inf = you.inf > 0 && !you.zombie, anti = you.gear?.antidote ?? 0;
    this._set('infh', this.infBtn, 'hidden', !inf && !you.zombie);
    this._set('inft', this.infBtn, 'html', you.zombie ? `${iconHtml('zombie')}<span>Zombie for ${you.zl | 0}s more</span>` : inf ? (anti ? `${iconHtml('antidote')}<span>Infected ${you.inf | 0}s: tap to cure (${anti | 0})</span>` : `${iconHtml('zombie')}<span>Infected ${you.inf | 0}s: find an antidote!</span>`) : '');
    this.infBtn.disabled = !inf || !anti;

    // hotbar (rebuilt only when ownership changes)
    const key = you.owned.join(',');
    if (key !== this._slotKey) {
      this._slotKey = key;
      this.hotbar.replaceChildren();
      this.slots.clear();
      you.owned.forEach((id, i) => {
        const w = WEAPONS[id];
        const slot = el('button', { class: `slot${w.tool ? ' tool' : ''}`, 'data-w': id, title: `${w.name} [${slotKey(i)}]`, 'aria-label': w.name, onClick: () => this.actions.setWeapon(id) },
          el('span', { class: 'k', text: slotKey(i) }), icon(id));
        this.slots.set(id, slot);
        this.hotbar.append(slot);
      });
      this._last.cur = undefined;
    }
    if (this._last.cur !== you.cur) {
      this._last.cur = you.cur;
      for (const [id, slot] of this.slots) { slot.classList.toggle('sel', id === you.cur); slot.setAttribute('aria-pressed', String(id === you.cur)); }
      this._reveal(this.slots.get(you.cur));
    }
    const w = WEAPONS[you.cur];
    this._set('aname', this.ammoName, 'text', w?.name ?? '');
    if (w?.type === 'ranged') {
      const mag = you.mags[you.cur] ?? 0, res = you.reserve[w.ammo] ?? 0;
      this._set('acount', this.ammoCount, 'text', `${mag} / ${res}`);
      this.ammoEl.classList.toggle('low', mag === 0);
    } else {
      this._set('acount', this.ammoCount, 'text', ''); // (tools and melee weapons need none)
      this.ammoEl.classList.remove('low');
    }
    const reloading = you.rd > 0 && w?.reload;
    this.reloadBar.hidden = !reloading;
    if (reloading) this.reloadFill.style.width = `${Math.max(0, Math.min(100, (1 - you.rd / (w.reload * (game.lc?.mods.reload ?? 1))) * 100))}%`;

    // state overlays
    const st = you.st;
    let title = '', sub = '';
    if (st === 1) { title = 'You are down!'; sub = game.drawPlayers.some((p) => p.id !== game.me && p.team === game.myTeam && p.state === 0) ? `A teammate can still help you up · ${you.dl}s` : `Nobody can help you up · ${you.dl}s`; }
    else if (st === 2 && this.mode === 'bomb') { title = 'You died'; sub = 'You are back next round.'; }
    else if (st === 2) { title = 'You died'; sub = this.mode === 'brawl' ? `Back in the fight in ${you.rl}s` : `Back in ${you.rl}s${you.res.gold ? ` · costs ${Math.min(you.res.gold, RULES.respawnGoldPenalty)} gold` : ''}`; }
    else if (st === 3) { title = 'Eliminated'; sub = 'Spectating until the match ends.'; }
    if (title && st === 1) this.setSpectating(null);
    if (this.stateOverlay.hidden === !!title) { this.stateOverlay.hidden = !title; this.layer.classList.toggle('dead', !!title); }
    this.layer.classList.toggle('gone', st >= 2); // (nothing to press until you are back)
    this.stateOverlay.dataset.state = String(st);
    if (title) { this._set('stt', this.stateTitle, 'text', title); this._set('sts', this.stateSub, 'text', sub); }
    this._skills(you, game);
    if (this.bombSwitch) this._set('qbomb', this.bombSwitch, 'hidden', you.cls?.id !== 'demolisher');
    const canAct = st === 0;
    this.btns.classList.toggle('disabled', !canAct);
    this.hotbar.classList.toggle('disabled', !canAct);
  }

  /** With many weapons on a narrow screen the bar scrolls: bring this one into view. */
  _reveal(slot) {
    const bar = this.hotbar;
    if (slot && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = slot.offsetLeft - (bar.clientWidth - slot.offsetWidth) / 2;
    this._more();
  }

  /** It fades out at the side where there are more. */
  _more() {
    const { scrollLeft: x, scrollWidth, clientWidth } = this.hotbar;
    this.hotbar.classList.toggle('more-l', x > 4);
    this.hotbar.classList.toggle('more-r', x < scrollWidth - clientWidth - 4);
  }

  _wave(w) {
    this.wave = w;
    if (!w) { this.wavePanel.hidden = true; return; }
    this.wavePanel.hidden = false;
    this._countdown(w);
    this._intel(w);
    this._go(w.go);
    const key = `${w.n}|${w.ph}|${w.t}|${w.left}|${w.total}|${w.boss}|${!!w.s}`;
    if (key === this._lastWaveKey) return;
    this._lastWaveKey = key;
    this.waveTitle.textContent = `Wave ${w.n}`;
    this.wavePanel.classList.toggle('prep', w.ph === 0);
    this.wavePanel.classList.toggle('boss', !!w.boss);
    this.wavePanel.classList.toggle('soon', w.ph === 0 && w.t <= COUNTDOWN_FROM);
    if (w.ph === 0) {
      this.waveSub.replaceChildren(el('span', { class: 'w-in', text: 'in ' }), fmtTime(w.t));
      this.waveBar.style.width = `${Math.max(0, Math.min(100, (w.t / Math.max(w.t, this._prepLen(w))) * 100))}%`;
      this.waveBar.className = 'prep';
    } else {
      this.waveSub.textContent = w.s ? `${w.left} left · on map` : `${w.left} left`;
      this.waveBar.style.width = `${w.total ? Math.max(0, Math.min(100, (w.left / w.total) * 100)) : 0}%`;
      this.waveBar.className = '';
    }
    this.waveComp.replaceChildren(...Z_ORDER.map(([t, i]) => (w.c[i] > 0 ? el('span', { class: `zc${t === 'boss' ? ' boss' : ''}`, title: ZOMBIES[t].name }, icon(ZOMBIE_ICONS[t]), String(w.c[i])) : null)).filter(Boolean));
  }

  /** Build phase: what the next wave brings and from where ("Horde from NE · 5 raiders from W"). */
  _intel(w) {
    const hd = w.ph === 0 ? w.hd : null, rd = w.ph === 0 ? w.rd : null;
    const key = `${hd?.[2]}|${rd?.[2]}|${rd?.[3]}`;
    if (key === this._intelKey) return;
    this._intelKey = key;
    const parts = [];
    if (hd) parts.push(el('span', { class: 'wi horde', title: 'A big group of zombies arrives from this side' }, icon('zombie'), el('span', { class: 'w-word', text: 'Horde' }), el('span', { class: 'w-in', text: 'from' }), el('b', { text: COMPASS_SHORT[hd[2]] })));
    if (rd) parts.push(el('span', { class: 'wi raid', title: 'Armed humans attack from this side' }, icon('pistol'), String(rd[3]), el('span', { class: 'w-word', text: 'raiders' }), el('span', { class: 'w-in', text: 'from' }), el('b', { text: COMPASS_SHORT[rd[2]] })));
    this.waveIntel.replaceChildren(...parts);
    this.waveIntel.hidden = !parts.length;
  }

  /** "Start now": there during the break, with how many have tapped it if you are not alone. */
  _go(go) {
    const key = String(go);
    if (key === this._goKey) return;
    this._goKey = key;
    this.goBtn.hidden = !go;
    if (!go) return;
    const [n, of, mine] = go;
    this.goText.textContent = (mine ? 'Ready' : 'Start now') + (of > 1 ? ` ${n}/${of}` : '');
    this.goBtn.setAttribute('aria-pressed', String(!!mine));
    this.goBtn.classList.toggle('primary', !mine);
  }

  _prepLen(w) { // remember the longest timer seen this prep phase so the bar drains smoothly
    if (this._prepWave !== w.n) { this._prepWave = w.n; this._prepMax = w.t; }
    this._prepMax = Math.max(this._prepMax, w.t);
    return this._prepMax;
  }

  /** The last 10 seconds before a wave: the time in the wave panel turns into a beating number, with a tick each second. */
  _countdown(w) {
    const show = w.ph === 0 && w.t > 0 && w.t <= COUNTDOWN_FROM;
    if (this.countdown.hidden === show) { this.countdown.hidden = !show; this.waveSub.hidden = show; }
    if (!show) { this._cdShown = -1; return; }
    if (this._cdShown === w.t) return;
    this._cdShown = w.t;
    this.countdown.classList.toggle('final', w.t <= 3);
    this.cdNum.textContent = String(w.t);
    this.cdNum.classList.remove('beat'); void this.cdNum.offsetWidth; this.cdNum.classList.add('beat');
    this.audio?.play(w.t <= 3 ? 'tick_hi' : 'tick');
  }

  _minimap(game) {
    const g = this.mctx, k = MINI / MINI_VIEW, u = MINI / 160, me = game.entities.get(game.me);
    // a window of the world around you (the arena in Bomb), so the big map stays big
    const a = this.map.arena;
    const cx = a ? (a.x0 + a.x1) / 2 : Math.max(MINI_VIEW / 2, Math.min(WORLD_SIZE - MINI_VIEW / 2, me?.x ?? WORLD_SIZE / 2));
    const cy = a ? (a.y0 + a.y1) / 2 : Math.max(MINI_VIEW / 2, Math.min(WORLD_SIZE - MINI_VIEW / 2, me?.y ?? WORLD_SIZE / 2));
    const ox = cx - MINI_VIEW / 2, oy = cy - MINI_VIEW / 2, tk = TERRAIN_RES / WORLD_SIZE;
    g.clearRect(0, 0, MINI, MINI);
    g.globalAlpha = 0.25 + 0.75 * hudSolid(this.settings); // see-through like the rest of the HUD; everything on it stays clear
    g.drawImage(this.terrain, ox * tk, oy * tk, MINI_VIEW * tk, MINI_VIEW * tk, 0, 0, MINI, MINI);
    g.globalAlpha = 1;
    g.save(); g.translate(-ox * k, -oy * k);
    for (const st of this.map.sites ?? []) {
      g.strokeStyle = '#ffd34d'; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(st.x * k, st.y * k, st.r * k, 0, 7); g.stroke();
      g.fillStyle = '#ffd34d'; g.font = `900 ${11 * u}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(st.name, st.x * k, st.y * k);
    }
    const m = game.modeInfo;
    if (m?.bx !== null && m?.bx !== undefined) { g.fillStyle = (game.time * 3) % 1 < 0.5 ? '#ff3b3b' : '#fff'; g.fillRect(m.bx * k - 3 * u, m.by * k - 3 * u, 6 * u, 6 * u); }
    for (const b of game.cw.buildings.values()) {
      const s = Math.max(2 * u, b.w * TILE_SIZE * k), mine = b.team === game.myTeam;
      if (b.type === 'core') { g.beginPath(); g.arc(b.x * k, b.y * k, 4.2 * u, 0, 7); g.fillStyle = mine ? '#6fe0ff' : '#ff7a70'; g.fill(); g.lineWidth = 1.3 * u; g.strokeStyle = '#1a2230'; g.stroke(); continue; }
      g.fillStyle = mine ? '#f4efe0' : '#ff9a9a';
      g.fillRect(b.x * k - s / 2, b.y * k - s / 2, s, s);
    }
    for (const [r, color] of [[1.9, '#5a0f16'], [1.35, '#ff4a4a']]) {
      g.fillStyle = color; g.beginPath();
      for (const z of game.zombies.values()) { g.moveTo((z.x * k) + r * u, z.y * k); g.arc(z.x * k, z.y * k, r * u, 0, 7); }
      g.fill();
    }
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 6);
    for (const [x, y] of game.wave?.s ?? []) { // the last zombies of the wave, revealed
      g.beginPath();
      g.arc(x * k, y * k, (3 + pulse * 4) * u, 0, 7);
      g.fillStyle = 'rgba(255,59,59,0.35)';
      g.fill();
      g.strokeStyle = '#ff3b3b';
      g.lineWidth = 2 * u;
      g.stroke();
    }
    if (game.wave?.ph === 0) { // build phase: where the next horde / raiders will come in (pinned to the map's edge)
      for (const [t, color] of [[game.wave.hd, MARK_COLORS.horde], [game.wave.rd, MARK_COLORS.raid]]) {
        if (!t) continue;
        const px = Math.max(ox + (6 * u) / k, Math.min(ox + MINI_VIEW - (6 * u) / k, t[0])), py = Math.max(oy + (6 * u) / k, Math.min(oy + MINI_VIEW - (6 * u) / k, t[1]));
        g.beginPath();
        g.arc(px * k, py * k, (3.5 + pulse * 2.5) * u, 0, 7);
        g.fillStyle = color; g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
        g.lineWidth = 1.5 * u; g.strokeStyle = '#1a2230'; g.stroke();
      }
    }
    for (const m of this.markers ?? []) {
      if (m.until < game.time) continue;
      g.beginPath();
      g.arc(m.x * k, m.y * k, (3 + pulse * 3) * u, 0, 7);
      g.strokeStyle = MARK_COLORS[m.kind];
      g.lineWidth = 2 * u;
      g.stroke();
    }
    g.fillStyle = '#7be8ff';
    for (const h of game.humans ?? []) g.fillRect(h.x * k - 1.6 * u, h.y * k - 1.6 * u, 3.2 * u, 3.2 * u);
    const cam = game.camera;
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.2 * u;
    g.strokeRect((cam.x - cam.worldViewW / 2) * k, (cam.y - cam.worldViewH / 2) * k, cam.worldViewW * k, cam.worldViewH * k);
    for (const p of game.drawPlayers) {
      // enemies stay off your map in the PvP modes: find them yourself
      if (p.id !== game.me && ((this.mode === 'bomb' && p.team !== game.myTeam) || this.mode === 'brawl')) continue;
      g.beginPath();
      const r = (p.id === game.me ? 4.4 : 3.4) * u;
      g.arc(p.x * k, p.y * k, r + 1.5 * u, 0, 7); g.fillStyle = p.zombie ? '#3f7d2a' : '#1a2230'; g.fill();
      g.beginPath(); g.arc(p.x * k, p.y * k, r, 0, 7); g.fillStyle = '#fff'; g.fill();
      g.beginPath(); g.arc(p.x * k, p.y * k, r - 1.1 * u, 0, 7); g.fillStyle = p.color; g.fill();
    }
    g.restore();
  }
}
export { AMMO };
