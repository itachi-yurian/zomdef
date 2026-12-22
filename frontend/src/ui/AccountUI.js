import { el, modal, toast, errorText } from './dom.js';
import { accountsConfigured } from '../auth/AccountClient.js';
import { icon } from './icons.js';
import { isNameAllowed, xpForLevel, levelForXp, rankFor } from '@zd/shared';
import { progress } from './Customize.js';

const pct = (a, b) => `${Math.max(0, Math.min(100, Math.round((a / b) * 100)))}%`;
const err = (e) => ({ not_signed_in: 'Sign in to use this.', accounts_unavailable: 'Accounts are not enabled on this server.', user_not_found: 'No player with that name.', already_requested: 'Already requested.', cannot_friend_self: "That's you!", no_request: 'No pending request from that player.', not_unlocked: 'Not unlocked yet.' }[e] ?? `Something went wrong (${e}).`);

/** Sign in / register dialog. Honest when Supabase isn't configured for this deployment. */
export function openAccount(app) {
  const acc = app.account;
  if (!accountsConfigured) {
    return modal('Account', el('div', { class: 'stack' },
      el('p', { text: 'Accounts are not enabled on this deployment (no Supabase project configured), so you are playing as a guest.' }),
      el('p', { class: 'muted', text: 'Guests can play every mode; progression, friends and the leaderboard need an account.' })));
  }
  if (acc.signedIn) {
    const m = modal('Account', el('div', { class: 'stack' },
      el('p', {}, 'Signed in as ', el('b', { text: acc.username || acc.email })),
      el('button', { class: 'btn', onClick: () => { m.close(); openProfile(app); }, }, icon('chart'), 'View stats & cosmetics'),
      el('button', { class: 'btn danger', id: 'btn-signout', onClick: async () => { await acc.signOut(); app.onAccountChange(); m.close(); toast('Signed out'); }, text: 'Sign out' })));
    return m;
  }
  let mode = 'in';
  const email = el('input', { class: 'field', id: 'acc-email', type: 'email', placeholder: 'Email', autocomplete: 'email' });
  const pass = el('input', { class: 'field', id: 'acc-pass', type: 'password', placeholder: 'Password (8+ characters)', autocomplete: 'current-password', minlength: 8 });
  const uname = el('input', { class: 'field', id: 'acc-name', placeholder: 'Username (2-16 letters/numbers)', maxlength: 16, hidden: true });
  const submit = el('button', { class: 'btn primary', id: 'acc-submit', text: 'Sign in' });
  const seg = el('div', { class: 'segmented' }, ...[['in', 'Sign in'], ['up', 'Register']].map(([k, t]) => el('button', {
    class: `seg ${k === mode ? 'on' : ''}`, text: t,
    onClick: (e) => { mode = k; uname.hidden = k === 'in'; submit.textContent = t; seg.querySelectorAll('.seg').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); },
  })));
  const m = modal('Account', el('div', { class: 'stack' }, seg, uname, email, pass, submit));
  submit.addEventListener('click', async () => {
    submit.disabled = true;
    try {
      if (mode === 'in') await acc.signIn(email.value.trim(), pass.value);
      else {
        if (!/^[A-Za-z0-9 _-]{2,16}$/.test(uname.value.trim())) throw new Error('Username must be 2-16 letters, numbers, spaces, _ or -');
        if (!isNameAllowed(uname.value.trim())) throw new Error('Please pick a different username.');
        if (pass.value.length < 8) throw new Error('Password must be at least 8 characters.');
        const r = await acc.signUp(email.value.trim(), pass.value, uname.value.trim());
        if (r.needsConfirmation) { toast('Check your email to confirm your account, then sign in.', 'info', 6000); m.close(); return; }
      }
      app.onAccountChange();
      toast('Signed in', 'good');
      m.close();
    } catch (e) { toast(e.message, 'bad', 4500); } finally { submit.disabled = false; }
  });
  return m;
}

/** Guests: what this device has earned (level, coins, best wave), and a way to keep it on an account. */
function guestProfile(app) {
  const xp = progress.xp, level = levelForXp(xp), next = xpForLevel(level + 1), cur = xpForLevel(level);
  const stat = (k, v) => el('div', { class: 'stat' }, el('b', { text: String(v) }), el('small', { text: k }));
  const m = modal(`Guest — Level ${level}`, el('div', { class: 'profile', id: 'guest-profile' },
    el('div', { class: 'bar xp big' }, el('i', { style: `width:${pct(xp - cur, next - cur)}` })),
    el('p', { class: 'muted', text: `${xp} XP · ${next - xp} XP to level ${level + 1}` }),
    el('div', { class: 'stats-grid' }, stat('Level', level), stat('XP', xp), stat('Coins', progress.coins), stat('Best wave', progress.best)),
    el('p', { class: 'muted', text: 'Guest progress is saved on this device only. Sign in to keep it on an account, get full stats, ranked play, friends and clans.' }),
    accountsConfigured ? el('button', { class: 'btn primary block', id: 'profile-signin', onClick: () => { m.close(); openAccount(app); } }, icon('user'), 'Sign in') : null));
  return m;
}

export async function openProfile(app) {
  if (!app.account?.signedIn) return guestProfile(app);
  const r = await app.accountRequest('account:profile');
  if (!r.ok) return toast(err(r.error), 'bad');
  const { profile: p } = r;
  const s = p.stats, g = p.progression;
  const stat = (k, v) => el('div', { class: 'stat' }, el('b', { text: String(v) }), el('small', { text: k }));
  const cos = el('div', { class: 'cards' }, p.cosmetics.map((c) => el('button', {
    class: `card${c.equipped ? ' sel' : ''}`, 'data-cos': c.id,
    onClick: async () => { const x = await app.accountRequest('account:equip', { id: c.id, equipped: !c.equipped }); if (!x.ok) return toast(err(x.error), 'bad'); m.close(); openProfile(app); },
  }, c.kind === 'color' ? el('span', { class: 'avatar', style: `background:${c.value ?? c.color ?? 'var(--accent)'}` }) : icon('star'), el('b', { text: c.name }), el('small', { text: c.equipped ? 'Equipped' : 'Tap to equip' }))));
  const m = modal(`${p.username} — Level ${g.level}`, el('div', { class: 'profile' },
    el('div', { class: 'bar xp big' }, el('i', { style: `width:${pct(g.xp - xpForLevel(g.level), xpForLevel(g.level + 1) - xpForLevel(g.level))}` })),
    el('p', { class: 'muted', text: `${g.xp} XP · ${xpForLevel(g.level + 1) - g.xp} XP to level ${g.level + 1} · ${g.coins} coins` }),
    rankCard(g.rank_points ?? 0, g.ranked_played ?? 0),
    el('div', { class: 'stats-grid' }, stat('Matches', s.matches_played), stat('Wins', s.wins), stat('Kills', s.kills), stat('Deaths', s.deaths), stat('Best wave', s.highest_wave), stat('Built', s.buildings_built), stat('Revives', s.revives), stat('Boss kills', s.boss_kills)),
    el('h3', { text: 'Cosmetics (unlocked by level)' }), cos,
    el('p', { class: 'hint', text: 'Cosmetics are purely visual — they never change gameplay.' })));
}

/** Rank badge + progress to the next division. */
export function rankBadge(rp, cls = '') {
  const r = rankFor(rp);
  return el('span', { class: `rank-badge rank-${r.tier} ${cls}`, style: `--rank:${r.color}`, title: `${r.name} · ${r.rp} RP` }, icon('trophy'), el('b', { text: r.name }));
}
function rankCard(rp, played) {
  const r = rankFor(rp);
  return el('div', { class: 'rank-card' }, rankBadge(rp, 'big'),
    el('div', { class: 'grow' },
      el('div', { class: 'bar xp' }, el('i', { style: `width:${r.next ? pct(rp - r.floor, r.next - r.floor) : '100%'}; background:${r.color}` })),
      el('small', { class: 'muted', text: `${rp} RP${r.next ? ` · ${r.next - rp} to the next rank` : ' · top rank'} · ${played} ranked matches` })));
}

const LB_TABS = [['rank_points', 'Rank'], ['highest_wave', 'Waves cleared'], ['kills', 'Kills'], ['wins', 'Wins'], ['level', 'Level'], ['clans', 'Clans']];
// table columns: [sort key it belongs to, header, cell]
const LB_COLS = [
  ['rank_points', 'Rank', (x) => el('td', {}, rankBadge(x.rank_points ?? 0, 'small'))],
  ['highest_wave', 'Waves', (x) => el('td', { text: String(x.highest_wave ?? 0) })],
  ['kills', 'Kills', (x) => el('td', { text: String(x.kills ?? 0) })],
  ['wins', 'Wins', (x) => el('td', { text: String(x.wins ?? 0) })],
  ['level', 'Lv', (x) => el('td', { text: String(x.level ?? 1) })],
];

export async function openLeaderboard(app) {
  let sort = LB_TABS.some(([k]) => k === localStorage.getItem('zd.lb')) ? localStorage.getItem('zd.lb') : 'rank_points';
  const body = el('div');
  const m = modal('Leaderboard', body);
  const load = async () => {
    // the tabs are always there, even when one board can't load
    const tabs = el('div', { class: 'tabs lb-tabs', role: 'tablist' }, LB_TABS.map(([k, t]) => el('button', {
      class: `tab${k === sort ? ' on' : ''}`, role: 'tab', 'aria-selected': String(k === sort), 'data-sort': k, text: t,
      onClick: () => { sort = k; localStorage.setItem('zd.lb', k); load(); },
    })));
    if (sort === 'clans') { // clan board: best wave any member has cleared, then their kills
      const c = await app.accountRequest('clan:board', { sort: 'highest_wave' }, { needSignIn: false });
      if (!c.ok) { body.replaceChildren(tabs, el('p', { text: errorText(c.error) })); return; }
      body.replaceChildren(tabs, el('p', { class: 'muted lb-note', text: 'Clans ranked by the highest wave any member has cleared.' }),
        el('div', { class: 'table-wrap' }, el('table', { class: 'lb' },
          el('thead', {}, el('tr', {}, ['#', 'Clan', 'Members'].map((h) => el('th', { text: h })), el('th', { class: 'sorted', text: 'Waves' }), el('th', { text: 'Kills' }))),
          el('tbody', {}, c.rows.map((x, i) => el('tr', {}, el('td', { text: String(i + 1) }),
            el('td', {}, el('b', { class: 'lb-tag', text: `[${x.tag}]` }), ` ${x.name}`), el('td', { text: String(x.members) }),
            el('td', { class: 'sorted', text: String(x.highest_wave) }), el('td', { text: String(x.kills) })))))));
      if (!c.rows.length) body.append(el('p', { class: 'muted', text: 'No clans yet — make the first one from the Clan button!' }));
      return;
    }
    const r = await app.accountRequest('leaderboard:get', { sort }, { needSignIn: false });
    if (!r.ok) { body.replaceChildren(tabs, el('p', { text: err(r.error) })); return; }
    const note = sort === 'highest_wave' ? el('p', { class: 'muted lb-note', text: 'Highest wave each player has cleared (Co-op, Homes and Versus).' }) : null;
    body.replaceChildren(tabs, note ?? '', el('div', { class: 'table-wrap' }, el('table', { class: 'lb' },
      el('thead', {}, el('tr', {}, el('th', { text: '#' }), el('th', { text: 'Player' }), LB_COLS.map(([k, h]) => el('th', { class: k === sort ? 'sorted' : '', text: h })))),
      el('tbody', {}, r.rows.map((x, i) => {
        const cells = LB_COLS.map(([k, , cell]) => { const td = cell(x); if (k === sort) td.classList.add('sorted'); return td; });
        return el('tr', {}, el('td', { text: String(i + 1) }), el('td', { text: x.username }), cells);
      })))));
    if (!r.rows.length) body.append(el('p', { class: 'muted', text: 'No players yet — finish a match while signed in!' }));
  };
  load();
  return m;
}

export async function openFriends(app) {
  const body = el('div', { class: 'stack' });
  const m = modal('Friends', body);
  const name = el('input', { class: 'field', id: 'friend-name', placeholder: 'Add by username', maxlength: 16 });
  const refresh = async () => {
    const r = await app.accountRequest('friends:list');
    if (r.error === 'not_signed_in') {
      body.replaceChildren(
        el('p', { text: 'Add players by name, see who is online and invite them into your room.' }),
        el('p', { class: 'muted', text: 'Friends are saved on your account. Sign in to use this.' }),
        el('button', { class: 'btn primary block', id: 'friends-signin', onClick: () => { m.close(); openAccount(app); } }, icon('user'), 'Sign in'));
      return;
    }
    if (!r.ok) { body.replaceChildren(el('p', { text: err(r.error) })); return; }
    const act = async (ev, u) => { const x = await app.accountRequest(ev, { username: u }); if (!x.ok) toast(err(x.error), 'bad'); refresh(); };
    const inRoom = !!app.room && !app.game;
    const invite = async (u, btn) => {
      const x = await app.accountRequest('friends:invite', { username: u });
      if (!x.ok) { toast(err(x.error), 'bad'); return; }
      toast(`Invite sent to ${u}`, 'good');
      btn.disabled = true; btn.textContent = 'Sent';
    };
    const rows = r.friends.map((f) => el('div', { class: 'friend-row' },
      el('span', { class: `dot ${f.online ? 'connected' : 'offline'}` }), el('b', { text: f.username }),
      el('small', { class: 'muted', text: f.status === 'friend' ? (f.online ? 'online' : 'offline') : f.status === 'incoming' ? 'wants to be friends' : 'request sent' }),
      f.status === 'incoming' ? el('button', { class: 'btn small primary', onClick: () => act('friends:accept', f.username), text: 'Accept' }) : null,
      f.status === 'friend' && f.online && inRoom ? el('button', { class: 'btn small accent', 'data-invite': f.username, onClick: (e) => invite(f.username, e.currentTarget), text: 'Invite' }) : null,
      el('button', { class: 'btn small icon ghost', 'aria-label': 'Remove', onClick: () => act('friends:remove', f.username) }, icon('close'))));
    body.replaceChildren(
      el('div', { class: 'row' }, name, el('button', { class: 'btn primary', id: 'friend-add', onClick: async () => { const x = await app.accountRequest('friends:request', { username: name.value.trim() }); if (!x.ok) toast(err(x.error), 'bad'); else toast('Request sent', 'good'); refresh(); }, text: 'Add' })),
      rows.length ? el('div', { class: 'friend-list' }, rows) : el('p', { class: 'muted', text: 'No friends yet. Add someone by their exact username.' }),
      rows.length && !inRoom ? el('p', { class: 'muted', style: 'font-size:13px', text: 'Make or join a room to invite online friends into it.' }) : null);
  };
  refresh();
  return m;
}
