import { WORLD_SIZE, TILE_SIZE, MAP_TILES, TERRAIN, MODE_RULES, RES, WEAPONS, WEAPON_ORDER, AMMO, ZOMBIES } from '@zd/shared';
import { el } from './dom.js';
import { openSettings } from './Settings.js';
import { RES_ICON } from './format.js';

const OBJ_COLORS = { tree: '#2b8a3e', rock: '#8d97a2', iron: '#ff9d4d', house: '#c8553d', ruin: '#74736c', nest: '#8a4fd1', loot: '#ffd34d' };
const Z_ORDER = ['walker', 'runner', 'brute', 'exploder', 'boss'];
const Z_ICON = { walker: '🧟', runner: '💨', brute: '💪', exploder: '💥', boss: '👹' };
const MINI = 140;

/**
 * In-game HUD built from DOM so text stays crisp at any scale. The canvas only draws the world.
 * Every element is driven by real server state (match:you, snapshots, events).
 * `actions` is the game's command surface: {setWeapon, reload, toggleBuild, openInventory, setHeld, leave}.
 */
export class HUD {
  constructor(root, { map, settings, onLeave, init, actions }) {
    this.root = root;
    this.settings = settings;
    this.map = map;
    this.onLeave = onLeave;
    this.actions = actions;
    this.layer = root.querySelector('#hud');
    this.layer.replaceChildren();

    // ---- top-left stack: player, resources, wave, room ---------------------------------
    this.hpFill = el('i');
    this.hpText = el('span', { text: '100 / 100' });
    this.nameEl = el('div', { class: 'hud-name' });
    this.lvlEl = el('em', { class: 'lvl', text: 'Lv 1' });
    this.xpFill = el('i');
    this.swatch = el('div', { class: 'swatch' });
    const tl = el('div', { class: 'hud-tl panel' }, this.swatch,
      el('div', { class: 'hud-info' },
        el('div', { class: 'hud-namerow' }, this.nameEl, this.lvlEl),
        el('div', { class: 'bar hp' }, this.hpFill, this.hpText),
        el('div', { class: 'bar xp', title: 'Experience' }, this.xpFill)));

    this.resEls = {};
    const res = el('div', { class: 'hud-res panel', id: 'hud-res' });
    for (const r of RES) {
      const n = el('b', { text: '0' });
      const chip = el('div', { class: `chip res-${r}`, title: r }, el('span', { class: 'ico', text: RES_ICON[r] }), n);
      this.resEls[r] = { n, chip };
      res.append(chip);
    }
    this.capEl = el('small', { class: 'cap', text: '' });
    res.append(this.capEl);

    this.waveTitle = el('b', { class: 'w-title', text: 'Wave 1' });
    this.waveSub = el('span', { class: 'w-sub', text: '' });
    this.waveBar = el('i');
    this.waveComp = el('div', { class: 'w-comp' });
    this.waveBoss = el('div', { class: 'w-boss', text: '⚠ BOSS WAVE', hidden: true });
    this.wavePanel = el('div', { class: 'hud-wave panel', id: 'hud-wave' },
      el('div', { class: 'w-row' }, this.waveTitle, this.waveSub),
      el('div', { class: 'bar thin' }, this.waveBar), this.waveComp, this.waveBoss);

    this.codeEl = el('b', { class: 'code', text: init.code });
    this.modeEl = el('span', { class: 'mode-label', text: MODE_RULES[init.mode]?.label ?? init.mode });
    const tc = el('div', { class: 'hud-tc panel' }, this.modeEl, el('span', { class: 'sep mode-label', text: '•' }), el('span', { text: 'Room ' }), this.codeEl);
    this.left = el('div', { class: 'hud-left' }, tl, res, this.wavePanel, tc);

    // ---- top-right: minimap, status, menu ----------------------------------------------
    this.mini = el('canvas', { class: 'minimap', width: MINI, height: MINI });
    this.mctx = this.mini.getContext('2d');
    this.terrain = this._terrainImage();
    this.playersEl = el('span', { text: `${init.players.length}/${MODE_RULES[init.mode].max}` });
    this.connDot = el('i', { class: 'dot' });
    this.pingEl = el('span', { text: '—' });
    this.fpsEl = el('span', { class: 'fps' });
    this.statusEl = el('div', { class: 'hud-status panel' }, this.connDot, this.pingEl, el('span', { class: 'sep', text: '•' }), el('span', { text: '👥 ' }), this.playersEl, this.fpsEl);
    this.menuBtn = el('button', { class: 'btn small', id: 'btn-pause', 'aria-label': 'Menu', onClick: () => this.togglePause(), text: '☰ Menu' });
    this.miniWrap = el('div', { class: 'minimap-wrap panel' }, this.mini);
    const tr = el('div', { class: 'hud-tr' }, this.miniWrap, this.statusEl, this.menuBtn);

    this.banner = el('div', { class: 'banner', hidden: true });
    this.alert = el('div', { class: 'alert', hidden: true });

    // ---- bottom: weapon hotbar + ammo ------------------------------------------------------
    this.slots = new Map();
    this.hotbar = el('div', { class: 'hotbar', id: 'hotbar' });
    this.ammoEl = el('div', { class: 'ammo', id: 'ammo' });
    this.reloadFill = el('i');
    this.reloadBar = el('div', { class: 'bar thin reload', hidden: true }, this.reloadFill);
    this.bottom = el('div', { class: 'hud-bottom' }, this.reloadBar, this.ammoEl, this.hotbar);

    // ---- action buttons -----------------------------------------------------------------------
    this.btns = el('div', { class: 'action-btns', id: 'action-btns' },
      this._hold('btn-attack', '💥', 'Attack', 'fire', 'big'),
      this._hold('btn-use', '✋', 'Use', 'use'),
      this._tap('btn-reload', '🔄', 'Reload', () => actions.reload()),
      this._tap('btn-build', '🔨', 'Build', () => actions.toggleBuild()),
      this._tap('btn-bag', '🎒', 'Bag', () => actions.openInventory()));

    // Build-mode touch controls (shown only while placing)
    this.placeBar = el('div', { class: 'place-bar panel', id: 'place-bar', hidden: true },
      el('button', { class: 'btn small', onClick: () => actions.rotate(), text: '⟳ Rotate' }),
      el('button', { class: 'btn small primary', id: 'btn-place', onClick: () => actions.placeAtPreview(), text: '✔ Place' }),
      el('button', { class: 'btn small danger', onClick: () => actions.cancelBuild(), text: '✖ Cancel' }));
    this.placeInfo = el('div', { class: 'place-info', hidden: true });

    // ---- full-screen state overlays ------------------------------------------------------------
    this.stateOverlay = el('div', { class: 'state-overlay', hidden: true });
    this.stateTitle = el('h2');
    this.stateSub = el('p');
    this.stateOverlay.append(this.stateTitle, this.stateSub);

    this.layer.append(this.left, tr, this.banner, this.alert, this.placeInfo, this.bottom, this.btns, this.placeBar, this.stateOverlay);

    this.pause = el('div', { class: 'overlay', hidden: true },
      el('div', { class: 'dialog panel' },
        el('div', { class: 'dialog-head' }, el('h2', { text: 'Paused' })),
        el('p', { class: 'muted', text: 'The match keeps running while the menu is open.' }),
        el('div', { class: 'stack' },
          el('button', { class: 'btn primary', onClick: () => this.togglePause(false), text: 'Resume' }),
          el('button', { class: 'btn', onClick: () => openSettings(this.settings), text: 'Settings' }),
          el('button', { class: 'btn danger', onClick: () => { this.togglePause(false); this.onLeave(); }, text: 'Leave Match' }))));
    this.layer.append(this.pause);
    this._mt = 0;
    this._applied = false;
    this._slotKey = '';
    this._alertT = 0;
    this._lastWaveKey = '';
  }

  _hold(id, icon, label, key, cls = '') {
    const b = el('button', { class: `abtn ${cls}`, id, 'aria-label': label }, el('span', { class: 'ico', text: icon }), el('small', { text: label }));
    const set = (v) => { this.actions.setHeld(key, v); b.classList.toggle('down', v); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); set(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  }

  _tap(id, icon, label, fn) {
    return el('button', { class: 'abtn', id, 'aria-label': label, onClick: fn }, el('span', { class: 'ico', text: icon }), el('small', { text: label }));
  }

  destroy() { this.layer.replaceChildren(); }

  togglePause(force) {
    this.pause.hidden = force === undefined ? !this.pause.hidden : !force;
  }

  setRoom(st) {
    this.playersEl.textContent = `${st.members.filter((m) => m.connected).length}/${st.capacity}`;
  }

  flash(text, kind = 'warn', ms = 2600) {
    this.alert.textContent = text;
    this.alert.className = `alert ${kind}`;
    this.alert.hidden = false;
    this._alertT = ms / 1000;
  }

  /** Static terrain + objects rendered once to an offscreen canvas at minimap resolution. */
  _terrainImage() {
    const S = MINI, k = S / WORLD_SIZE;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const cell = (TILE_SIZE * k) + 0.6;
    for (let y = 0; y < MAP_TILES; y++)
      for (let x = 0; x < MAP_TILES; x++) {
        g.fillStyle = this.map.tiles[y * MAP_TILES + x] === TERRAIN.DIRT ? '#cfa56c' : '#6fc24d';
        g.fillRect(x * TILE_SIZE * k, y * TILE_SIZE * k, cell, cell);
      }
    for (const o of this.map.objects) {
      if (o.kind === 'bush') continue;
      g.fillStyle = OBJ_COLORS[o.kind];
      const s = o.w ? Math.max(3, o.w * k) : Math.max(1.6, o.r * 2 * k);
      g.fillRect(o.x * k - s / 2, o.y * k - s / 2, s, s);
    }
    return c;
  }

  // ---------------------------------------------------------------------------------------------
  update(game, dt) {
    const me = game.entities.get(game.me);
    const you = game.you;
    if (me && !this._applied) {
      this._applied = true;
      this.nameEl.textContent = me.name;
      this.swatch.style.background = me.color;
    }
    if (you) this._you(you, game);
    this._wave(game.wave);

    const s = game.socket;
    this.connDot.className = `dot ${s.status}`;
    this.pingEl.textContent = s.status === 'connected' ? `${s.rtt || '…'} ms` : s.status;
    this.fpsEl.textContent = this.settings.showFps ? ` • ${game.fps} fps` : '';
    this.miniWrap.hidden = !this.settings.showMinimap;
    this.banner.hidden = s.status === 'connected';
    if (!this.banner.hidden) this.banner.textContent = s.status === 'reconnecting' ? 'Connection lost — reconnecting…' : 'Offline';

    if (this._alertT > 0) { this._alertT -= dt; if (this._alertT <= 0) this.alert.hidden = true; }

    this._mt += dt;
    if (this._mt > 0.1 && this.settings.showMinimap) { this._mt = 0; this._minimap(game); }
  }

  _you(you, game) {
    const hpMax = you.maxHp || 100;
    this.hpFill.style.width = `${Math.max(0, Math.min(100, (you.hp / hpMax) * 100))}%`;
    this.hpText.textContent = `${you.hp} / ${hpMax}`;
    this.lvlEl.textContent = `Lv ${you.level}`;
    this.xpFill.style.width = `${Math.min(100, (you.xp / you.xpNext) * 100)}%`;
    for (const r of RES) {
      const v = you.res[r] ?? 0;
      const n = this.resEls[r].n;
      const txt = String(v);
      if (n.textContent !== txt) n.textContent = txt;
      this.resEls[r].chip.classList.toggle('full', v >= you.cap);
    }
    this.capEl.textContent = `cap ${you.cap}`;

    // hotbar (rebuilt only when ownership changes)
    const key = you.owned.join(',');
    if (key !== this._slotKey) {
      this._slotKey = key;
      this.hotbar.replaceChildren();
      this.slots.clear();
      WEAPON_ORDER.forEach((id, i) => {
        if (!you.owned.includes(id)) return;
        const w = WEAPONS[id];
        const slot = el('button', { class: 'slot', 'data-w': id, title: `${w.name} [${i + 1}]`, onClick: () => this.actions.setWeapon(id) },
          el('span', { class: 'k', text: String(i + 1) }), el('span', { class: 'ico', text: w.icon }));
        this.slots.set(id, slot);
        this.hotbar.append(slot);
      });
    }
    for (const [id, slot] of this.slots) slot.classList.toggle('sel', id === you.cur);
    const w = WEAPONS[you.cur];
    if (w?.type === 'ranged') {
      const mag = you.mags[you.cur] ?? 0, res = you.reserve[w.ammo] ?? 0;
      this.ammoEl.textContent = `${w.name}  ${mag} / ${res}`;
      this.ammoEl.classList.toggle('low', mag === 0);
    } else this.ammoEl.textContent = w ? `${w.name}  (melee)` : '';
    const reloading = you.rd > 0 && w?.reload;
    this.reloadBar.hidden = !reloading;
    if (reloading) this.reloadFill.style.width = `${Math.max(0, Math.min(100, (1 - you.rd / w.reload) * 100))}%`;

    // state overlays
    const st = you.st;
    let title = '', sub = '';
    if (st === 1) { title = 'You are down!'; sub = `A teammate can revive you (hold Use). Bleeding out in ${you.dl}s…`; }
    else if (st === 2) { title = 'You died'; sub = `Respawning in ${you.rl}s (small gold penalty)`; }
    else if (st === 3) { title = 'Eliminated'; sub = 'Spectating until the match ends.'; }
    this.stateOverlay.hidden = !title;
    this.stateOverlay.dataset.state = String(st);
    if (title) { this.stateTitle.textContent = title; this.stateSub.textContent = sub; }
    const canAct = st === 0;
    this.btns.classList.toggle('disabled', !canAct);
    this.hotbar.classList.toggle('disabled', !canAct);
  }

  _wave(w) {
    if (!w) { this.wavePanel.hidden = true; return; }
    this.wavePanel.hidden = false;
    const key = `${w.n}|${w.ph}|${w.t}|${w.left}|${w.total}|${w.boss}`;
    if (key === this._lastWaveKey) return;
    this._lastWaveKey = key;
    this.waveTitle.textContent = `Wave ${w.n}`;
    if (w.ph === 0) {
      this.waveSub.textContent = `starts in ${w.t}s`;
      this.waveBar.style.width = '100%';
      this.waveBar.className = 'prep';
    } else {
      this.waveSub.textContent = `${w.left} zombies left`;
      this.waveBar.style.width = `${w.total ? Math.max(0, Math.min(100, (w.left / w.total) * 100)) : 0}%`;
      this.waveBar.className = '';
    }
    this.waveComp.replaceChildren(...Z_ORDER.map((t, i) => (w.c[i] > 0 ? el('span', { class: 'zc', title: ZOMBIES[t].name, text: `${Z_ICON[t]}${w.c[i]}` }) : null)).filter(Boolean));
    this.waveBoss.hidden = !w.boss;
  }

  _minimap(game) {
    const g = this.mctx, k = MINI / WORLD_SIZE;
    g.drawImage(this.terrain, 0, 0);
    for (const b of game.cw.buildings.values()) {
      g.fillStyle = b.type === 'core' ? '#ffd34d' : '#f4efe0';
      const s = Math.max(2, b.w * TILE_SIZE * k);
      g.fillRect(b.x * k - s / 2, b.y * k - s / 2, s, s);
    }
    g.fillStyle = '#ff3b3b';
    for (const z of game.zombies.values()) g.fillRect(z.x * k - 1, z.y * k - 1, 2.4, 2.4);
    const cam = game.camera;
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.5;
    g.strokeRect((cam.x - cam.worldViewW / 2) * k, (cam.y - cam.worldViewH / 2) * k, cam.worldViewW * k, cam.worldViewH * k);
    for (const p of game.drawPlayers) {
      g.beginPath();
      g.arc(p.x * k, p.y * k, p.id === game.me ? 3.6 : 3, 0, 7);
      g.fillStyle = p.color;
      g.fill();
      g.lineWidth = 1.2;
      g.strokeStyle = '#1d2b3a';
      g.stroke();
    }
  }
}
export { AMMO };
