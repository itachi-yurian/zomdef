import { MODE_RULES, REPORTS, VERDICTS } from '@zd/shared';
import { el, modal, toast, errorText } from './dom.js';
import { icon } from './icons.js';

/** The windows of the owner of the game: what players have reported, and what is done about it. Nobody else gets in here (the server checks). */

const SURE = new Set(['mute', 'name', 'out']); // (these ask once more)
const KIND = { account: 'Account', guest: 'Guest', clan: 'Clan' };
const day = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** How long ago something was, in as few words as possible. */
export function ago(t, now = Date.now()) {
  const m = Math.max(0, Math.round((now - t) / 60e3));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

/** The reasons, the most frequent first: "Bad chat ×3, Bad name". */
export const reasons = (why) => Object.entries(why).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${REPORTS[id]?.[0] ?? id}${n > 1 ? ` ×${n}` : ''}`).join(', ');

export function openReports(app) {
  let done = false, run = 0;
  const list = el('div', { class: 'cases' });
  const tab = (id, text) => el('button', { class: 'seg', id, onClick: () => { done = id === 'cases-done'; load(); }, text });
  const tabs = el('div', { class: 'segmented case-tabs' }, tab('cases-open', 'Waiting'), tab('cases-done', 'Done'));
  const m = modal('Reports', el('div', { class: 'stack' }, tabs, list), { wide: true });

  const ask = async (event, payload, said) => {
    const r = await app.accountRequest(event, payload);
    if (app.check(r)) toast(said, 'good');
    load();
  };

  /** A button for one decision. What is hard to take back needs a second tap. */
  const decide = (c, id) => {
    const [text] = VERDICTS[id];
    const b = el('button', { class: `btn small${id === 'fine' ? ' primary' : id === 'out' ? ' danger' : ''}`, 'data-verdict': id, onClick: () => {
      if (SURE.has(id) && !b.classList.contains('sure')) {
        b.classList.add('sure');
        b.textContent = 'Sure? Tap again';
        setTimeout(() => { b.classList.remove('sure'); b.textContent = text; }, 3500);
        return;
      }
      for (const x of b.parentNode.children) x.disabled = true;
      ask('owner:decide', { about: c.about, verdict: id }, `Done: ${text}`);
    }, text });
    return b;
  };

  const card = (c) => {
    const facts = [c.mode && (MODE_RULES[c.mode]?.short ?? c.mode), c.wave && `wave ${c.wave}`, c.kills !== undefined && `${c.kills} kills`, c.lv && `level ${c.lv}`].filter(Boolean).join(' · ');
    const now = c.out ? 'May not play any more' : c.quiet === 0 ? 'Chat is off for good' : c.quiet ? `Chat is off until ${day(c.quiet)}` : '';
    return el('article', { class: 'case', 'data-case': c.name },
      el('header', {}, el('b', { text: c.name }), el('span', { class: 'pill', text: KIND[c.kind] }), el('small', { class: 'muted', text: ago(c.verdict ? c.doneAt : c.at) })),
      el('p', {}, el('b', { text: reasons(c.why) }), ` · ${c.by === 1 ? 'one player' : `${c.by} players`} reported this`),
      facts ? el('p', { class: 'muted', text: facts }) : null,
      c.kind === 'clan' ? null : c.lines.length ? el('div', { class: 'case-lines' }, c.lines.map(([at, text]) => el('p', {}, el('small', { class: 'muted', text: clock(at) }), ' ', text))) : el('p', { class: 'muted', text: 'They had typed nothing in the hour before.' }),
      now ? el('p', { class: 'case-now' }, icon('ban'), now) : null,
      c.verdict
        ? el('footer', { class: 'case-verdict' }, el('span', { class: 'pill info', text: VERDICTS[c.verdict]?.[0] ?? c.verdict }), c.act ? el('button', { class: 'btn small', 'data-undo': c.name, onClick: (e) => { e.currentTarget.disabled = true; ask('owner:undo', { act: c.act }, 'Taken back'); } }, icon('undo'), 'Take back') : null)
        : el('footer', { class: 'case-acts' }, (c.kind === 'clan' ? ['fine', 'name'] : Object.keys(VERDICTS)).map((id) => decide(c, id))));
  };

  const load = async () => {
    const mine = ++run;
    for (const b of tabs.children) { const on = (b.id === 'cases-done') === done; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    if (!list.childElementCount) list.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
    const r = await app.accountRequest('owner:list', { done });
    if (mine !== run || !list.isConnected) return;
    if (!r.ok) { list.replaceChildren(el('p', { text: errorText(r.error) })); return; }
    if (!done) app.reports = r.total;
    list.replaceChildren(...(r.cases.length ? r.cases.map(card) : [el('p', { class: 'muted', id: 'cases-none', text: done ? 'Nothing here yet.' : 'Nobody has reported anything. All good!' })]),
      ...(r.total > r.cases.length ? [el('p', { class: 'muted', text: `And ${r.total - r.cases.length} more: these come when the ones above are done.` })] : []));
  };
  load();
  return m;
}

/** The owner proves once that it is them, with a code only they were given. From then on their account has the window with the reports. */
export function openOwnerCode(app) {
  if (app.owner) return openReports(app);
  if (!app.account.signedIn) { toast('Log in with your account first, then try again', 'info', 5000); return null; }
  const code = el('input', { class: 'field', id: 'owner-code', maxlength: 40, placeholder: 'XXXX-XXXX-XXXX', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Code of the owner' });
  const go = el('button', { class: 'btn primary', type: 'submit', id: 'owner-go', text: 'Open' });
  const form = el('form', { class: 'row' }, code, go);
  const m = modal('Owner of the game', el('div', { class: 'stack' }, el('p', { class: 'muted', text: 'The code works once and belongs to your account from then on.' }), form));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!code.value.trim()) return;
    go.disabled = true;
    const r = await app.accountRequest('owner:code', { code: code.value });
    go.disabled = false;
    if (!r.ok) { toast(errorText(r.error === 'invalid_request' ? 'wrong_code' : r.error), 'bad'); return; }
    app.owner = true;
    m.close();
    openReports(app);
  });
  code.focus({ preventScroll: true });
  return m;
}
