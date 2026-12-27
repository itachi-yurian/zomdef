import { el, modal, toast, errorText } from './dom.js';
import { accountsConfigured } from '../auth/AccountClient.js';
import { icon } from './icons.js';
import { boundWith, openBinding } from './Binding.js';
import { xpForLevel, levelForXp, rankFor } from '@zd/shared';
import { progress } from './Customize.js';
import { personBtn } from './People.js';

const pct = (a, b) => `${Math.max(0, Math.min(100, Math.round((a / b) * 100)))}%`;
const err = errorText;

/** Your account: what it is bound with, stats, signing out, deleting it. Guests get the login screen instead (with a way back). */
export function openAccount(app) {
  const acc = app.account;
  if (!accountsConfigured) {
    return modal('Account', el('div', { class: 'stack' },
      el('p', { text: 'Accounts are not enabled on this deployment (no Supabase project configured), so you are playing as a guest.' }),
      el('p', { class: 'muted', text: 'Guests can play every mode; friends, clans and Ranked need an account.' })));
  }
  if (!acc.signedIn) {
    if (app.game) toast('You can log in after the match', 'info', 4000); else app.toLogin({ back: true });
    return null;
  }
  const ways = el('small', { text: boundWith(acc) });
  const m = modal('Account', el('div', { class: 'stack' },
    el('p', { class: 'acc-who' }, 'Signed in as ', el('b', { text: acc.username || acc.email }), acc.username && acc.email ? el('small', { class: 'muted', text: acc.email }) : null),
    el('button', { class: 'btn info', id: 'btn-binding', onClick: () => { m.close(); openBinding(app); } }, icon('link'), el('span', { class: 'acc-ways' }, 'Account binding', ways)),
    el('button', { class: 'btn', onClick: () => { m.close(); openProfile(app); } }, icon('chart'), 'View stats & cosmetics'),
    el('button', { class: 'btn danger', id: 'btn-signout', onClick: () => { m.close(); signOut(app); } }, icon('logout'), 'Sign out'),
    el('button', { class: 'link-btn', id: 'btn-delete', onClick: () => { m.close(); deleteAccount(app); }, text: 'Delete my account' })));
  acc.look().then(() => { ways.textContent = boundWith(acc); }).catch(() => {}); // (something may have been bound on another device)
  return m;
}

/** Back to the login screen (after the match, if one is running). */
export async function signOut(app) {
  await app.account.signOut();
  toast(app.game ? 'Signed out: it counts after this match' : 'Signed out');
}

/** The account and everything in it, for good. Asks once more, and says what goes. */
function deleteAccount(app) {
  const yes = el('button', { class: 'btn danger', id: 'btn-delete-sure', onClick: async () => {
    yes.disabled = true;
    const r = await app.accountRequest('account:delete', { sure: true });
    yes.disabled = false;
    if (!r.ok) { toast(err(r.error), 'bad', 5000); return; }
    m.close();
    await app.account.signOut();
    toast('Your account is deleted', 'info', 5000);
  } }, icon('trash'), 'Delete for good');
  const m = modal('Delete your account?', el('div', { class: 'stack' },
    el('p', {}, 'This deletes ', el('b', { text: app.account.username || 'your account' }), ' and everything in it: level, coins, looks, skills, rank, stats, friends and your place in a clan.'),
    el('p', { class: 'muted', text: 'Nobody can bring it back, not even we.' }),
    yes, el('button', { class: 'btn', id: 'btn-delete-no', onClick: () => m.close(), text: 'Keep my account' })));
  return m;
}

/** Guests: what this device has earned (level, coins, best wave), and a way to keep it on an account. */
function guestProfile(app) {
  const xp = progress.xp, level = levelForXp(xp), next = xpForLevel(level + 1), cur = xpForLevel(level);
  const stat = (k, v) => el('div', { class: 'stat' }, el('b', { text: String(v) }), el('small', { text: k }));
  const m = modal(`Guest — Level ${level}`, el('div', { class: 'profile', id: 'guest-profile' },
    el('div', { class: 'bar xp big' }, el('i', { style: `width:${pct(xp - cur, next - cur)}` })),
    el('p', { class: 'muted', text: `${xp} XP · ${next - xp} XP to level ${level + 1}` }), allLevels(() => m, app),
    el('div', { class: 'stats-grid' }, stat('Level', level), stat('XP', xp), stat('Coins', progress.coins), stat('Best wave', progress.best)),
    el('p', { class: 'muted', text: 'Guest progress is saved on this device only. Log in and it comes with you to your account, where Ranked, friends and clans are waiting, too.' }),
    accountsConfigured ? el('button', { class: 'btn primary block', id: 'profile-signin', onClick: () => { m.close(); openAccount(app); } }, icon('user'), 'Log in') : null));
  return m;
}

/** Closes the profile and shows what levels are for. */
const allLevels = (dialog, app) => el('button', { class: 'btn small', onClick: () => { dialog().close(); app.openLevels(); } }, icon('star'), 'What every level gives');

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
    el('p', { class: 'muted', text: `${g.xp} XP · ${xpForLevel(g.level + 1) - g.xp} XP to level ${g.level + 1} · ${g.coins} coins` }), allLevels(() => m, app),
    rankCard(g.rank_points ?? 0, g.ranked_played ?? 0),
    el('div', { class: 'stats-grid three' }, stat('Matches', s.matches_played), stat('Wins', s.wins), stat('Kills', s.kills), stat('Deaths', s.deaths), stat('Best wave', s.highest_wave), stat('Built', s.buildings_built), stat('Revives', s.revives), stat('Boss kills', s.boss_kills), stat('Boss assists', s.boss_assists ?? 0)),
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
            el('td', {}, personBtn(app, { clan: x.tag, name: x.name }, el('span', {}, el('b', { class: 'lb-tag', text: `[${x.tag}]` }), ` ${x.name}`))), el('td', { text: String(x.members) }),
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
        return el('tr', {}, el('td', { text: String(i + 1) }), el('td', {}, x.username === app.account.username ? x.username : personBtn(app, { name: x.username }, el('span', { text: x.username }))), cells);
      })))));
    if (!r.rows.length) body.append(el('p', { class: 'muted', text: 'No players yet — finish a match while signed in!' }));
  };
  load();
  return m;
}
