import { el, errorText } from './dom.js';
import { icon, pictured } from './icons.js';
import { sound } from '../core/audio/bus.js';
import { SOCIAL, accountsConfigured } from '../auth/AccountClient.js';
import { detectPlatform } from '../pwa/install.js';
import { copyText } from './Friends.js';
import { LOGOS, STILL_HERE, browserForGoogle, explain, passwordField } from './ways.js';
import { MIN_AGE } from '@zd/shared';
import logoUrl from '../assets/art/logo.webp';

const mouse = () => !!window.matchMedia?.('(pointer: fine)').matches; // (on a phone the keyboard would jump up)
const nameField = (id, value = '') => el('input', { class: 'field', id, placeholder: 'Your name', maxlength: 16, value, autocomplete: 'nickname', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Your name' });
const small = (text) => el('p', { class: 'muted login-small', text });
/** The rules in short, all of them are on /rules.html. */
const RULES = [
  ['heart', 'Be kind. No insults, threats or hate.'],
  ['nametag', 'Nothing sexual or nasty in names, clans and chat.'],
  ['lock', 'Never tell your address or your password.'],
  ['swords', 'No cheating, and no ads.'],
  ['flag', 'Tap a name to report or block somebody.'],
];

/**
 * The first thing a new player sees: who are you? Google, Apple and Facebook (those that are switched on), e-mail, or
 * just a name. The battle of the menu goes on behind it. Everything it finds out goes to the App, which connects.
 */
export class LoginScreen {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.where = {};
    this.bg = el('div', { class: 'menu-bg' });
    this.backBtn = el('button', { class: 'btn small icon login-back', id: 'login-back', 'aria-label': 'Back', onClick: () => this.back() }, icon('prev'));
    this.sign = el('h2', { class: 'sign' });
    this.note = el('p', { class: 'login-note', role: 'status' });
    this.page = el('div', { class: 'login-page' });
    this.bad = el('p', { class: 'login-bad', role: 'alert', hidden: true });
    this.card = el('section', { class: 'menu-card panel login-card', 'aria-label': 'Log in' }, this.backBtn, this.sign, this.note, this.page, this.bad);
    this.title = el('div', { class: 'menu-title' }, el('img', { src: logoUrl, alt: 'Zombie Defense', width: 1116, height: 653, draggable: 'false' }), el('span', { class: 'slogan', text: 'BUILD. SURVIVE. DEFEND. CONQUER.' }));
    root.replaceChildren(this.bg, el('div', { class: 'menu-wrap login-wrap' }, this.title, this.card,
      el('footer', { class: 'login-foot' }, el('a', { href: '/rules.html', id: 'login-rules', text: 'Rules' }), el('a', { href: '/privacy.html', id: 'login-privacy', text: 'Privacy' }), el('button', { id: 'login-version', 'aria-label': `Version ${__APP_VERSION__}: versions log`, onClick: () => app.openVersions(), text: `v${__APP_VERSION__}` }))));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden && !document.querySelector('.overlay')) this.back(); });
    window.addEventListener('pageshow', (e) => { if (e.persisted && !root.hidden) this.draw(); }); // (back from Google with the back button: nothing is on its way any more)
  }

  /**
   * `page`: rules (nobody has said yes to them on this device yet; `onAgree()`), start, email, guest (just a name) or
   * name (an account that has none yet; `onName(name)` answers with an error or nothing). `note`: why we are here (`bad`: something went wrong). `room`: the lobby of the friend who sent
   * the link they opened. `onBack`: where the arrow of the first page leads (none: there is nothing before it).
   */
  open({ page = 'start', note = '', bad = '', room = null, onBack = null, onName = null, onAgree = null, empty = false } = {}) {
    this.where = { page, note, room, onBack, onName, onAgree, empty };
    this.draw();
    this.oops(bad);
    if (!accountsConfigured) return;
    const had = this.app.account.ways.join();
    this.app.account.loadWays().then((w) => { if (w.join() !== had && this.where.page === 'start' && !this.root.hidden) this.draw(); });
    setTimeout(() => this.app.account.init().catch(() => {}), 500); // (ready for a tap on one of the buttons)
  }

  go(page) { this.where.page = page; this.draw(); }

  back() {
    const { page, onBack } = this.where;
    if (page === 'email' || page === 'guest') this.go('start'); else if (page === 'start') onBack?.();
  }

  /** Something went wrong: said below the buttons. */
  oops(text) {
    this.bad.textContent = text;
    this.bad.hidden = !text;
    if (text) sound.play('bad', { vol: 0.7 });
  }

  draw() {
    const { page, note, room, onBack } = this.where, name = this.app.guestName;
    this.bad.hidden = true;
    const draws = {
      rules: ['Play fair', () => this._rules()],
      start: ['Log in', () => this._start(name)],
      email: ['E-mail', () => this._email()],
      guest: ['Your name', () => this._name({ id: 'login-name', value: name, go: room ? 'Join' : 'Play', onGo: (n) => this.app.enterAsGuest(n), more: 'Your level and your coins are saved on this device. Log in to keep them everywhere.' })],
      name: ['Your name', () => this._name({ id: 'login-newname', value: this.where.empty ? '' : name, go: 'Start', onGo: this.where.onName, more: 'Other players see this name. You cannot change it later.' })],
    };
    const [sign, make] = draws[page];
    this.card.dataset.page = page;
    this.sign.textContent = sign;
    this.backBtn.hidden = page === 'name' || page === 'rules' || (page === 'start' && !onBack);
    const why = page === 'email' ? [] : room && page !== 'name' && page !== 'rules' ? [icon('users'), el('span', { text: `A friend is waiting for you in room ${room}` })] : note ? pictured(note) : [];
    this.note.hidden = !why.length;
    this.note.replaceChildren(...why);
    this.page.replaceChildren(...make().filter(Boolean));
    if (mouse()) this.page.querySelector('.field')?.focus({ preventScroll: true });
    this.app.menu?.focus?.();
  }

  /** Where on the screen the battle behind it takes place: between the title and the card, or next to the card. */
  focus() {
    const W = window.innerWidth, H = window.innerHeight, { title, card } = this, end = title.offsetTop + title.offsetHeight, keep = (v) => Math.max(0.3, Math.min(0.64, v));
    return card.offsetTop >= end - 4 ? [0.5, keep((end + Math.min(H, card.offsetTop)) / 2 / H)] : [(title.offsetLeft + title.offsetWidth / 2) / W, keep((end + H) / 2 / H)];
  }

  _rules() {
    const link = (href, text) => el('a', { href, text });
    return [
      el('ul', { class: 'rules-list' }, RULES.map(([ic, text]) => el('li', {}, icon(ic), el('span', { text })))),
      el('button', { class: 'btn primary big block col', id: 'login-agree', onClick: (e) => { e.currentTarget.disabled = true; this.where.onAgree(); } }, el('span', { text: 'I AGREE' }), el('small', { text: `I am ${MIN_AGE} or older, and I play fair` })),
      el('p', { class: 'muted login-small' }, 'Read all of it: ', link('/rules.html', 'Rules'), ' and ', link('/privacy.html', 'Privacy'))];
  }

  _start(name) {
    const { account } = this.app, here = detectPlatform(), inapp = here.browser === 'inapp', safari = here.os === 'ios' ? 'Safari' : 'Chrome';
    const social = account.ways.map((w) => el('button', { class: `brand ${w}`, id: `login-${w}`, onClick: (e) => this._social(w, e.currentTarget) }, el('span', { html: LOGOS[w] }), el('b', { text: `Continue with ${SOCIAL[w]}` })));
    const email = accountsConfigured ? el('button', { class: 'btn block', id: 'login-email', onClick: () => this.go('email') }, icon('mail'), 'Continue with e-mail') : null;
    const guest = el('button', { class: 'btn primary big block login-guest', id: 'login-guest', onClick: () => (name ? this._guest(name) : this.go('guest')) },
      icon('play'), el('span', { text: name ? `Continue as ${name}` : 'Play as guest' }));
    return [...social, email, email && el('div', { class: 'divider', text: 'OR' }), guest,
      name ? el('button', { class: 'login-other', id: 'login-other', onClick: () => this.go('guest'), text: 'Use another name' }) : null,
      inapp && email ? this._elsewhere(safari) : null];
  }

  async _guest(name) { const wrong = await this.app.enterAsGuest(name); if (wrong) { this.go('guest'); this.oops(errorText(wrong)); } }

  /** Inside the browser of another app (a link from Instagram) Google lets nobody sign in, and nothing can be put on the home screen. */
  _elsewhere(browser) {
    return el('div', { class: 'login-inapp' }, el('p', {}, `You opened the game inside another app. To keep it on your home screen, open it in ${browser}.`),
      el('button', { class: 'btn small info', id: 'login-copy', onClick: () => this._copy(browser) }, icon('copy'), 'Copy link'));
  }

  _copy(browser) { const { room } = this.where; return copyText(`${location.origin}/${room ? `?join=${room}` : ''}`, `Link copied. Paste it in ${browser}`); }

  async _social(way, btn) {
    const browser = way === 'google' && browserForGoogle();
    if (browser) { this.oops(`Google does not let you sign in inside another app. Open the game in ${browser}: the button below copies the link.`); return; }
    this.oops('');
    btn.classList.add('busy');
    btn.disabled = true;
    try { await this.app.account.social(way, this.where.room); } catch (e) { this.draw(); this.oops(explain(e)); return; }
    setTimeout(() => { if (btn.isConnected) this.draw(); }, STILL_HERE); // (the page is on its way there now)
  }

  _email() {
    const { account } = this.app;
    let mode = this.app.hadAccount ? 'in' : 'up';
    const name = nameField('acc-name', this.app.guestName);
    const email = el('input', { class: 'field', id: 'acc-email', type: 'email', placeholder: 'E-mail', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', 'aria-label': 'E-mail' });
    const { pass, box } = passwordField('acc-pass');
    const submit = el('button', { class: 'btn primary big block', id: 'acc-submit', type: 'submit' });
    const hint = small('Your level, coins and looks from this device come with you.');
    const seg = el('div', { class: 'segmented' }, [['in', 'Sign in'], ['up', 'New account']].map(([k, t]) => el('button', { class: 'seg', type: 'button', 'data-mode': k, onClick: () => set(k), text: t })));
    const set = (m) => {
      mode = m;
      this.oops('');
      for (const b of seg.children) { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-pressed', String(b.dataset.mode === m)); }
      name.hidden = m === 'in';
      hint.hidden = m === 'in' || !this.app.guestXp;
      pass.autocomplete = m === 'in' ? 'current-password' : 'new-password';
      pass.placeholder = m === 'in' ? 'Password' : 'Password (min. 8)';
      submit.textContent = m === 'in' ? 'Sign in' : 'Create account';
    };
    set(mode);
    const form = el('form', { class: 'stack', novalidate: true }, seg, name, email, box, submit, hint);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.oops('');
      const who = name.value.trim(), mail = email.value.trim();
      if (mode === 'up' && !this.app.validName(who)) { this.oops(errorText('invalid_auth')); name.focus(); return; }
      if (!/^\S+@\S+\.\S+$/.test(mail)) { this.oops('Type your e-mail address.'); email.focus(); return; }
      if (pass.value.length < (mode === 'up' ? 8 : 1)) { this.oops(mode === 'up' ? 'Use a password with at least 8 characters.' : 'Type your password.'); pass.focus(); return; }
      submit.disabled = true;
      submit.classList.add('loading');
      try {
        if (mode === 'in') await account.signIn(mail, pass.value);
        else if ((await account.signUp(mail, pass.value, who)).needsConfirmation) { this.where.note = '📧 We sent you an e-mail. Open the link in it, then sign in here.'; this.go('start'); return; }
        this.app.enter();
      } catch (err) { this.oops(explain(err)); } finally { submit.disabled = false; submit.classList.remove('loading'); }
    });
    return [form];
  }

  /** One field and one button. `onGo(name)` may answer with what is wrong. */
  _name({ id, value, go, onGo, more }) {
    const name = nameField(id, value), btn = el('button', { class: 'btn primary big block', id: 'login-go', type: 'submit' }, icon('play'), go);
    const form = el('form', { class: 'stack', novalidate: true }, name, btn, small(more));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = name.value.trim();
      if (!this.app.validName(n)) { this.oops(errorText(n && /^[A-Za-z0-9 _-]{2,16}$/.test(n) ? 'name_not_allowed' : 'invalid_auth')); name.focus(); return; }
      this.oops('');
      btn.disabled = true;
      const wrong = await onGo(n);
      btn.disabled = false;
      if (wrong) { this.oops(errorText(wrong)); name.focus(); }
    });
    return [form];
  }
}
