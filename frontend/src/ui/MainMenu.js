import { el, modal, errorText } from './dom.js';
import { MODE_RULES } from '@zd/shared';
import { openSettings } from './Settings.js';

const LOGO = `
<svg viewBox="0 0 120 120" class="logo-mark" aria-hidden="true">
  <circle cx="60" cy="62" r="46" fill="#8fd06b" stroke="#1d2b3a" stroke-width="6"/>
  <path d="M22 40c8-18 28-26 46-22 14 3 26 13 30 28-14-10-30-12-46-8-12 3-22 2-30 2z" fill="#5aab3c" stroke="#1d2b3a" stroke-width="5" stroke-linejoin="round"/>
  <circle cx="42" cy="58" r="12" fill="#fff" stroke="#1d2b3a" stroke-width="5"/><circle cx="78" cy="58" r="10" fill="#fff" stroke="#1d2b3a" stroke-width="5"/>
  <circle cx="45" cy="60" r="5" fill="#d22" /><circle cx="76" cy="60" r="4" fill="#d22"/>
  <path d="M38 84q22 14 44 0" fill="none" stroke="#1d2b3a" stroke-width="6" stroke-linecap="round"/>
  <path d="M48 88v8m10-6v9m10-9v8" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
</svg>`;

/** Main menu. Only features that work are clickable; the rest are visibly marked as coming soon. */
export class MainMenu {
  constructor(root, { onQuick, onCreate, onJoin, onBrowse, onAccount, onFriends, onLeaderboard, onStats, settings, name }) {
    this.root = root;
    this.api = { onQuick, onCreate, onJoin, onBrowse, onAccount, onFriends, onLeaderboard, onStats };
    this.settings = settings;
    this.mode = 'coop';

    this.nameInput = el('input', { id: 'player-name', class: 'field', maxlength: 16, placeholder: 'Your name', autocomplete: 'nickname', value: name || '' });
    this.codeInput = el('input', { id: 'join-code', class: 'field code-field', maxlength: 6, placeholder: 'CODE', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' });
    this.codeInput.addEventListener('input', () => { this.codeInput.value = this.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    this.codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && this._join());

    const seg = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Private room mode' },
      ...['coop', 'competitive'].map((m) => el('button', {
        class: `seg ${m === this.mode ? 'on' : ''}`, 'data-mode': m, text: m === 'coop' ? 'Co-op' : 'Versus',
        onClick: (e) => { this.mode = m; seg.querySelectorAll('.seg').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); },
      })));

    const tile = (id, label, icon, fn) => el('button', { class: 'btn', id, onClick: () => fn?.() }, el('span', { text: `${icon} ${label}` }));
    this.accountBtn = tile('btn-account', 'Account', '👤', () => this.api.onAccount?.());

    this.status = el('div', { class: 'conn muted', id: 'menu-status' });
    this.root.replaceChildren(
      el('div', { class: 'menu-bg' }),
      el('div', { class: 'menu-card' },
        el('div', { class: 'logo' }, el('div', { html: LOGO }), el('h1', {}, el('span', { text: 'ZOMBIE' }), el('span', { class: 'accent', text: 'DEFENSE' }))),
        el('p', { class: 'slogan', text: 'BUILD. SURVIVE. DEFEND. CONQUER.' }),
        el('label', { class: 'label', for: 'player-name', text: 'Player name' }), this.nameInput,
        el('div', { class: 'play-grid' },
          el('button', { class: 'btn primary big', id: 'btn-coop', onClick: () => this.api.onQuick('coop', this._name()) },
            el('b', { text: 'Cooperative' }), el('small', { text: '1–6 players · shared base' })),
          el('button', { class: 'btn danger big', id: 'btn-versus', onClick: () => this.api.onQuick('competitive', this._name()) },
            el('b', { text: 'Competitive' }), el('small', { text: '2–6 players · last one standing' }))),
        el('div', { class: 'row' },
          el('button', { class: 'btn', id: 'btn-create', onClick: () => this.api.onCreate(this.mode, true, this._name()), text: 'Create Private Room' }), seg),
        el('div', { class: 'row' },
          this.codeInput, el('button', { class: 'btn', id: 'btn-join', onClick: () => this._join(), text: 'Join with Code' })),
        el('div', { class: 'row' },
          el('button', { class: 'btn', id: 'btn-browse', onClick: () => this.api.onBrowse(this._name()), text: 'Browse Public Rooms' }),
          el('button', { class: 'btn', id: 'btn-settings', onClick: () => openSettings(this.settings), text: '⚙ Settings' })),
        el('div', { class: 'soon-row' }, tile('btn-friends', 'Friends', '👥', () => this.api.onFriends?.()), tile('btn-leaderboard', 'Leaderboard', '🏆', () => this.api.onLeaderboard?.()), tile('btn-stats', 'Stats', '📊', () => this.api.onStats?.()), this.accountBtn),
        this.status));
  }

  _name() { return this.nameInput.value.trim(); }

  /** Reflect the signed-in account: the name comes from the account and can't be edited. */
  setAccount(acc) {
    if (acc?.signedIn && acc.username) { this.nameInput.value = acc.username; this.nameInput.disabled = true; this.accountBtn.firstChild.textContent = `👤 ${acc.username}`; }
    else { this.nameInput.disabled = false; this.accountBtn.firstChild.textContent = '👤 Account'; }
  }
  _join() { this.api.onJoin(this.codeInput.value.trim(), this._name()); }
  setStatus(text) { this.status.textContent = text; }
  prefillCode(code) { this.codeInput.value = code; }
}

/** Public-room browser dialog. `fetchRooms()` -> Promise<rooms[]>, `join(code)`. */
export function openBrowser({ fetchRooms, join }) {
  const list = el('div', { class: 'room-list' });
  let filter = '';
  const body = el('div', {},
    el('div', { class: 'row' },
      el('select', { class: 'field', id: 'browse-filter', onChange: (e) => { filter = e.target.value; refresh(); } },
        el('option', { value: '', text: 'All modes' }),
        el('option', { value: 'coop', text: 'Cooperative' }), el('option', { value: 'competitive', text: 'Competitive' })),
      el('button', { class: 'btn small', onClick: () => refresh(), text: '↻ Refresh' })),
    list);
  const m = modal('Public Rooms', body);
  async function refresh() {
    list.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
    const res = await fetchRooms(filter || undefined);
    if (!res.ok) return list.replaceChildren(el('p', { class: 'muted', text: errorText(res.error) }));
    if (!res.rooms.length) return list.replaceChildren(el('p', { class: 'muted', text: 'No public rooms right now. Start one from the main menu!' }));
    list.replaceChildren(...res.rooms.map((r) => el('div', { class: 'room-item' },
      el('div', {}, el('b', { text: MODE_RULES[r.mode].label }), el('small', { text: ` Host: ${r.leader}` })),
      el('span', { class: 'pill', text: `${r.players}/${r.capacity}` }),
      el('button', { class: 'btn small primary', disabled: r.players >= r.capacity, onClick: () => { m.close(); join(r.code); }, text: 'Join' }))));
  }
  refresh();
  return m;
}
