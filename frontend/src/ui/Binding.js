import { el, modal, toast } from './dom.js';
import { icon } from './icons.js';
import { sound } from '../core/audio/bus.js';
import { SOCIAL } from '../auth/AccountClient.js';
import { LOGOS, STILL_HERE, browserForGoogle, explain, passwordField } from './ways.js';

const NAMES = { email: 'E-mail', ...SOCIAL };

/** What goes wrong (a code of Supabase, or what came back in the address), in the words of the game. */
const NOT_BOUND = [
  [/already_exists|already linked/i, (n) => `This ${n} account belongs to another game account. Pick a different one, or log in with it and delete that game account first.`],
  [/access_denied|cancel/i, (n) => `You did not finish, so ${n} is not bound.`],
  [/user email/i, (n) => `${n} did not tell us an e-mail address, so it cannot be bound.`], // (an account there without one)
  [/manual_linking|not enabled|unsupported provider/i, (n) => `${n} cannot be bound right now. Please try again later.`],
];
const NO_PASSWORD = [
  [/reauthentication/i, 'To be safe, sign out and log in again first. Then you can bind your e-mail.'],
  [/current.?password/i, 'This account has a password already. You can log in with your e-mail.'],
  [/weak|easy to guess|should contain|at least/i, 'That password is too easy to guess. Try a longer one, with letters and numbers.'],
];
const said = (e) => `${e?.code ?? ''} ${e?.message ?? ''}`;
const why = (way, e) => NOT_BOUND.find(([r]) => r.test(said(e)))?.[1](SOCIAL[way]) ?? explain(e);
const whyNoPassword = (e) => NO_PASSWORD.find(([r]) => r.test(said(e)))?.[1] ?? explain(e);

/** A long address goes on in the next line with its "@", not in the middle of a word. */
const address = (text) => text.split(/(?=@)/).flatMap((t, i) => (i ? [el('wbr'), t] : t));

/** "Bound with e-mail, Google and Apple", for the button that leads here. */
export function boundWith(acc) {
  const all = [...acc.bound.keys()].map((w) => SOCIAL[w] ?? 'e-mail'), last = all.pop();
  return last ? `Bound with ${all.length ? `${all.join(', ')} and ` : ''}${last}` : '';
}

/**
 * What the account is bound with: every way to log in that leads to it, and a button to bind one more. Only what is
 * switched on can be bound (see AccountClient.bindable). `failed`: {way, error} of a try that has just come back.
 */
export function openBinding(app, { failed = null } = {}) {
  const acc = app.account;
  let typing = false, drawn = ''; // choosing a password for the e-mail; what the rows show
  const intro = el('p', { class: 'bind-intro' }), wrong = el('p', { class: 'login-bad', role: 'alert', hidden: true }), list = el('div', { class: 'ways', role: 'list' });
  const oops = (text) => { wrong.textContent = text; wrong.hidden = !text; if (text) sound.play('bad', { vol: 0.7 }); };
  const state = () => JSON.stringify([[...acc.bound], acc.bindable, Object.keys(SOCIAL).map((w) => acc.canUnbind(w))]);

  const draw = () => {
    const { bound, bindable } = acc, rows = Object.keys(NAMES).filter((w) => bound.has(w) || bindable.includes(w));
    drawn = state();
    intro.textContent = bindable.length ? 'Every way you bind opens this account. Bind more, so you never lose it.'
      : bound.size > 1 ? 'Each of these opens this account.' : 'This is your way into this account. When there are more ways to log in, you can bind them here.';
    list.replaceChildren(...rows.map((w) => row(w, bound.get(w))));
  };

  const row = (way, who) => {
    const on = who !== undefined, name = NAMES[way], open = way === 'email' && typing;
    return el('div', { class: `way${on ? ' on' : ''}${open ? ' open' : ''}`, role: 'listitem', 'data-way': way },
      el('span', { class: `way-sign ${way}` }, way === 'email' ? icon('mail') : el('span', { html: LOGOS[way] })),
      el('div', { class: 'way-who' }, el('b', { text: name }), el('small', {}, on ? address(who || `Your ${name} account`) : 'Not bound yet')),
      on ? el('div', { class: 'way-on' }, el('span', { class: 'pill good' }, icon('check'), 'Bound'),
        acc.canUnbind(way) ? el('button', { class: 'way-undo', id: `unbind-${way}`, 'aria-label': `Unbind ${name}`, onClick: () => undo(way, who), text: 'Unbind' }) : null)
        : open ? null : el('button', { class: 'btn primary small', id: `bind-${way}`, 'aria-label': `Bind ${name}`, onClick: (e) => bind(way, e.currentTarget), text: 'Bind' }),
      open ? password() : null);
  };

  const bind = async (way, btn) => {
    oops('');
    if (way === 'email') { typing = true; draw(); list.querySelector('#bind-pass').focus(); return; }
    const browser = way === 'google' && browserForGoogle();
    if (browser) { oops(`Google does not let you sign in inside another app. Open the game in ${browser} and bind it there.`); return; }
    btn.classList.add('loading');
    btn.disabled = true;
    try { await acc.bind(way); } catch (e) { draw(); oops(why(way, e)); return; }
    setTimeout(() => { if (btn.isConnected) draw(); }, STILL_HERE); // (the page is on its way there now, see App._arrive)
  };

  /** An account from Google, Apple or Facebook has an e-mail address already. All it needs is a password. */
  const password = () => {
    const { pass, box } = passwordField('bind-pass', { placeholder: 'New password (min. 8)', autocomplete: 'new-password' }), go = el('button', { class: 'btn primary block', id: 'bind-email-go', type: 'submit', text: 'Bind e-mail' });
    const form = el('form', { class: 'way-form', novalidate: true },
      el('p', {}, 'Choose a password. Then you can also log in with ', el('b', { text: acc.email }), ' and this password.'),
      el('input', { class: 'sr-only', type: 'email', autocomplete: 'username', value: acc.email, readonly: true, tabindex: '-1', 'aria-hidden': 'true' }), // (so that the phone saves the two together)
      box, go);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      oops('');
      if (pass.value.length < 8) { oops('Use a password with at least 8 characters.'); pass.focus(); return; }
      go.disabled = true;
      go.classList.add('loading');
      try {
        await acc.bindEmail(pass.value);
        typing = false;
        draw();
        toast('🔗 E-mail is bound to your account now', 'good', 5000);
      } catch (err) { oops(whyNoPassword(err)); go.disabled = false; go.classList.remove('loading'); }
    });
    return form;
  };

  const undo = (way, who) => {
    const name = SOCIAL[way], yes = el('button', { class: 'btn danger', id: 'btn-unbind-sure', onClick: async () => {
      yes.disabled = true;
      yes.classList.add('loading');
      oops('');
      try { await acc.unbind(way); toast(`${name} is not bound to your account any more`, 'info', 5000); } catch (e) { oops(/manual_linking/.test(said(e)) ? `${name} cannot be unbound right now. Please try again later.` : explain(e)); }
      q.close();
      draw();
    }, text: `Unbind ${name}` });
    const q = modal(`Unbind ${name}?`, el('div', { class: 'stack' },
      el('p', {}, `Then you can no longer log in with ${name}`, who ? [' (', el('b', { text: who }), ')'] : null, '. Your level, your coins and everything else stay.'),
      yes, el('button', { class: 'btn', id: 'btn-unbind-no', onClick: () => q.close(), text: 'Keep it' })));
  };

  /** The newest word from Supabase: something may have been bound on another device, or a try has come back in another window. */
  const refresh = async (again = false) => {
    await Promise.allSettled([acc.look(), acc.loadWays()]);
    if (m.overlay.isConnected && !typing && acc.signedIn && (again || state() !== drawn)) draw();
  };
  const back = () => { if (!document.hidden) refresh(true); };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('pageshow', back);
  draw();
  const m = modal('Account binding', el('div', { class: 'stack bind' }, intro, wrong, list), { onClose: () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', back); } });
  if (failed) oops(why(failed.way, { message: failed.error }));
  refresh();
  return m;
}
