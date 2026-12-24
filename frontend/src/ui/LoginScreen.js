import { el, errorText } from './dom.js';
import { icon, pictured } from './icons.js';
import { sound } from '../core/audio/bus.js';
import { SOCIAL, accountsConfigured } from '../auth/AccountClient.js';
import { detectPlatform } from '../pwa/install.js';
import { copyText } from './Friends.js';
import logoUrl from '../assets/art/logo.webp';

/** The signs of the three, as they want them to look (drawn by them, not by us). */
const LOGOS = {
  google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  apple: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg>',
};

/** What Supabase says when an e-mail sign-in fails, in the words of the game. */
const SAYS = [
  [/invalid login|invalid.*credentials/i, 'Wrong e-mail or password.'],
  [/already.*(registered|exists)/i, 'There is already an account with this e-mail. Sign in instead.'],
  [/not confirmed/i, 'Open the link in the e-mail we sent you first, then sign in.'],
  [/password/i, 'Use a password with at least 8 characters.'],
  [/e-?mail/i, 'That e-mail address does not look right.'],
  [/rate limit|too many|security purposes/i, 'Too many tries. Wait a minute, then try again.'],
  [/fetch|network|load failed|import/i, 'No connection. Check your internet and try again.'],
];
const explain = (e) => SAYS.find(([r]) => r.test(e?.message ?? ''))?.[1] ?? 'That did not work. Please try again.';
const mouse = () => !!window.matchMedia?.('(pointer: fine)').matches; // (on a phone the keyboard would jump up)
const nameField = (id, value = '') => el('input', { class: 'field', id, placeholder: 'Your name', maxlength: 16, value, autocomplete: 'nickname', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Your name' });
const small = (text) => el('p', { class: 'muted login-small', text });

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
      el('footer', { class: 'login-foot' }, el('a', { href: '/privacy.html', id: 'login-privacy', text: 'Privacy' }), el('span', { text: `v${__APP_VERSION__}` }))));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden && !document.querySelector('.overlay')) this.back(); });
    window.addEventListener('pageshow', (e) => { if (e.persisted && !root.hidden) this.draw(); }); // (back from Google with the back button: nothing is on its way any more)
  }

  /**
   * `page`: start, email, guest (just a name) or name (an account that has none yet; `onName(name)` answers with an
   * error or nothing). `note`: why we are here (`bad`: something went wrong). `room`: the lobby of the friend who sent
   * the link they opened. `onBack`: where the arrow of the first page leads (none: there is nothing before it).
   */
  open({ page = 'start', note = '', bad = '', room = null, onBack = null, onName = null } = {}) {
    this.where = { page, note, room, onBack, onName };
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
      start: ['Log in', () => this._start(name)],
      email: ['E-mail', () => this._email()],
      guest: ['Your name', () => this._name({ id: 'login-name', value: name, go: room ? 'Join' : 'Play', onGo: (n) => this.app.enterAsGuest(n), more: 'Your level and your coins are saved on this device. Log in to keep them everywhere.' })],
      name: ['Your name', () => this._name({ id: 'login-newname', value: name, go: 'Start', onGo: this.where.onName, more: 'Other players see this name. You cannot change it later.' })],
    };
    const [sign, make] = draws[page];
    this.card.dataset.page = page;
    this.sign.textContent = sign;
    this.backBtn.hidden = page === 'name' || (page === 'start' && !onBack);
    const why = page === 'email' ? [] : room && page !== 'name' ? [icon('users'), el('span', { text: `A friend is waiting for you in room ${room}` })] : note ? pictured(note) : [];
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

  _start(name) {
    const { account } = this.app, here = detectPlatform(), inapp = here.browser === 'inapp', safari = here.os === 'ios' ? 'Safari' : 'Chrome';
    const refused = inapp && !/GSA\//.test(navigator.userAgent) ? safari : null; // (Google's own app is fine)
    const social = account.ways.map((w) => el('button', { class: `brand ${w}`, id: `login-${w}`, onClick: (e) => this._social(w, e.currentTarget, refused) }, el('span', { html: LOGOS[w] }), el('b', { text: `Continue with ${SOCIAL[w]}` })));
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

  async _social(way, btn, browser) {
    if (way === 'google' && browser) { this.oops(`Google does not let you sign in inside another app. Open the game in ${browser}: the button below copies the link.`); return; }
    this.oops('');
    btn.classList.add('busy');
    btn.disabled = true;
    try { await this.app.account.social(way, this.where.room); } catch (e) { this.draw(); this.oops(explain(e)); } // (else the page is on its way there)
  }

  _email() {
    const { account } = this.app;
    let mode = this.app.hadAccount ? 'in' : 'up';
    const name = nameField('acc-name', this.app.guestName);
    const email = el('input', { class: 'field', id: 'acc-email', type: 'email', placeholder: 'E-mail', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', 'aria-label': 'E-mail' });
    const pass = el('input', { class: 'field', id: 'acc-pass', type: 'password', placeholder: 'Password', autocomplete: 'current-password', enterkeyhint: 'go', 'aria-label': 'Password' });
    const eye = el('button', { class: 'login-eye', type: 'button', onClick: () => { const on = pass.type === 'password'; pass.type = on ? 'text' : 'password'; eye.textContent = on ? 'Hide' : 'Show'; }, text: 'Show' });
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
    const form = el('form', { class: 'stack', novalidate: true }, seg, name, email, el('div', { class: 'login-pass' }, pass, eye), submit, hint);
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
