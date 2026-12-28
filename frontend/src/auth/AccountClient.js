/**
 * Browser-side account handling via Supabase Auth (anon key only — public by design; row level
 * security protects the data). The service-role key never reaches the browser.
 * When VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set the whole feature reports itself
 * as unavailable and the game stays guest-only.
 */
const BASE = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const accountsConfigured = !!(BASE && KEY);

/** Ways to sign in besides e-mail, in the order they are shown. The Supabase dashboard decides which are switched on. */
export const SOCIAL = { google: 'Google', apple: 'Apple', facebook: 'Facebook' };

const WAYS = 'zd.ways'; // the ones that were switched on when we last asked
const AWAY = 'zd.away'; // {way, join, bind, at}: off to one of them, back in a moment (`bind`: to add it to the account that is signed in)
const ME = 'zd.me'; // {id, name}: the name of the account, as the game server says it
const PASSWORD = 'password_set'; // in the user data of an account from Google, Apple or Facebook that has a password, too
const RELAY = /@privaterelay\.appleid\.com$/i; // "Hide My Email" of Apple: an address nobody can remember
const BACK_IN = 30 * 60e3;

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
/** No answer for that long is one, too: nobody waits for ever. */
const ask = (url, opts) => {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10e3);
  return fetch(url, { signal: ctl.signal, ...opts }).finally(() => clearTimeout(t));
};
const tokens = () => Object.keys(localStorage).filter((k) => /^sb-.+-auth-token$/.test(k));

export class AccountClient {
  constructor() {
    this.client = null;
    this.session = null;
    this.left = false; // they signed out themselves (and not: from another device)
    this.listeners = new Set();
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit() { this.listeners.forEach((fn) => fn(this)); }

  /** Signed in on this device last time? (Known at once; the account itself takes a moment to load.) */
  get remembered() { try { return accountsConfigured && tokens().length > 0; } catch { return false; } }
  get signedIn() { return !!this.session; }
  get token() { return this.session?.access_token ?? null; }
  get id() { return this.session?.user?.id ?? null; }
  get email() { return this.session?.user?.email ?? ''; }
  /** The player's name. Whoever came with Google, Apple or Facebook has none until they choose one. */
  get username() {
    const me = read(ME);
    return me && (!this.session || me.id === this.id) ? me.name : this.session?.user?.user_metadata?.username ?? '';
  }
  /** The game server knows best what somebody is called. */
  named(name) { if (this.id) localStorage.setItem(ME, JSON.stringify({ id: this.id, name })); }

  /** Which of SOCIAL are switched on: at first what we heard the last time, see `loadWays`. */
  get ways() { const w = read(WAYS); return Array.isArray(w) ? Object.keys(SOCIAL).filter((k) => w.includes(k)) : []; }
  /** Asks which are switched on. Nothing changes if there is no answer. */
  async loadWays() {
    if (!accountsConfigured) return [];
    try {
      const r = await fetch(`${BASE}/auth/v1/settings`, { headers: { apikey: KEY } });
      if (r.ok) { const { external } = await r.json(); localStorage.setItem(WAYS, JSON.stringify(Object.keys(SOCIAL).filter((k) => external?.[k]))); }
    } catch { /* no network */ }
    return this.ways;
  }

  /** Off to Google, Apple or Facebook. The page comes back with an answer, see `arrival`. `join`: the lobby they were on their way to. */
  async social(way, join = null) {
    if (!this.client) await this.init();
    await this._off(way, { join }, (to) => this.client.auth.signInWithOAuth(to));
  }

  /** The same way, but to bind it to the account that is signed in. (In the Supabase project "Allow manual linking" has to be on.) */
  async bind(way) {
    await this.init();
    await this._off(way, { bind: true }, (to) => this.client.auth.linkIdentity(to));
  }

  async _off(way, more, go) {
    localStorage.setItem(AWAY, JSON.stringify({ way, ...more, at: Date.now() }));
    const { error } = await go({ provider: way, options: { redirectTo: `${location.origin}/`, ...(way === 'google' ? { queryParams: { prompt: 'select_account' } } : null) } });
    if (error) { localStorage.removeItem(AWAY); throw error; }
  }

  /** Have we just come back from there? {way, join, bind, code (it worked: `init` signs in with it), error (what they say)}, or null. Call it before `init`. */
  arrival() {
    const away = read(AWAY), url = new URL(location.href), hash = new URLSearchParams(url.hash.slice(1)), get = (k) => url.searchParams.get(k) ?? hash.get(k);
    localStorage.removeItem(AWAY);
    const code = url.searchParams.get('code'), error = get('error') ?? get('error_code');
    if (error) history.replaceState(null, '', location.pathname);
    if (!away || Date.now() - away.at > BACK_IN) return code || error ? { way: null, join: null, code, error } : null;
    return { ...away, code, error: error && [error, get('error_code'), get('error_description')].filter(Boolean).join(' ') };
  }

  /** What the account is bound with: 'email' (with a password), 'google', … -> the address (or the name) there. All of them lead to it. */
  get bound() {
    const u = this.session?.user, ids = u?.identities ?? [], out = new Map();
    if (u?.email && (u.user_metadata?.[PASSWORD] || ids.some((i) => i.provider === 'email'))) out.set('email', u.email);
    for (const way of Object.keys(SOCIAL)) {
      const about = ids.find((i) => i.provider === way)?.identity_data;
      if (about) out.set(way, about.email || about.full_name || about.name || '');
    }
    return out;
  }

  /** What else can be bound to it right now: those of SOCIAL that are switched on, and the e-mail address if there is no password yet. */
  get bindable() {
    const { bound } = this;
    return ['email', ...this.ways].filter((w) => !bound.has(w) && (w !== 'email' || (this.email && !RELAY.test(this.email))));
  }

  /** Google, Apple or Facebook can go again as long as another way in is left (Supabase counts only what it lists, not a password alone). */
  canUnbind(way) {
    const rest = (this.session?.user?.identities ?? []).filter((i) => i.provider !== way);
    return way in SOCIAL && this.bound.has(way) && rest.some((i) => i.provider === 'email' || this.ways.includes(i.provider));
  }

  /** Asks Supabase what the account is bound with by now (it may have happened on another device). */
  async look() {
    await this.init();
    const { data } = await this.client.auth.getUser();
    if (data?.user && data.user.id === this.id) this.session = { ...this.session, user: data.user };
    return this.bound;
  }

  async unbind(way) {
    await this.look();
    const it = this.session?.user?.identities?.find((i) => i.provider === way);
    if (!it) return; // (gone already)
    const { error } = await this.client.auth.unlinkIdentity(it);
    if (error) throw error;
    await this.look();
  }

  /** An account that came from Google, Apple or Facebook: from now on its e-mail address and this password open it, too. */
  async bindEmail(password) {
    await this.init();
    let { error } = await this.client.auth.updateUser({ password, data: { [PASSWORD]: true } });
    if (error?.code === 'same_password') ({ error } = await this.client.auth.updateUser({ data: { [PASSWORD]: true } })); // (it has this very password: only the word about it was missing)
    if (error) throw error;
    await this.look();
  }

  init() { return (this._init ??= this._start().catch((e) => { this._init = null; throw e; })); } // (try again the next time)

  async _start() {
    if (!accountsConfigured) return;
    const { createClient } = await import('@supabase/supabase-js'); // loaded only when configured
    // (pkce: what comes back in the address is of no use to anybody else)
    this.client = createClient(BASE, KEY, { auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce' }, global: { fetch: ask } });
    const { data } = await this.client.auth.getSession();
    this.session = data.session;
    const url = new URL(location.href);
    if (url.searchParams.has('code')) { url.searchParams.delete('code'); history.replaceState(null, '', url); } // (it did not work)
    this.client.auth.onAuthStateChange((_ev, s) => { this.session = s; this._emit(); });
    this._emit();
  }

  /** Once more, after the network was gone. */
  async again() {
    try {
      await this.init();
      this.session ??= (await this.client.auth.getSession()).data.session;
      if (!this.session) this.client.auth.lastRefreshFailure = null; // (the next time it really asks: left alone it answers from memory for a minute)
    } catch { /* still gone */ }
  }

  /**
   * The game server did not take our token: a fresh one. False if there is none to be had right now. If there never will
   * be (the account is gone, or was signed out everywhere), nothing of it stays on this device.
   */
  async renew() {
    try {
      const { data, error } = await this.client.auth.refreshSession();
      if (data?.session) { this.session = data.session; return true; }
      if (error?.status >= 400 && error.status < 500 && error.status !== 429) await this._forget();
    } catch { /* no network */ }
    return false;
  }

  async signUp(email, password, username) {
    await this.init();
    const { data, error } = await this.client.auth.signUp({ email, password, options: { data: { username } } });
    if (error) throw new Error(error.message);
    if (!data.session) return { needsConfirmation: true };
    this.session = data.session; this.left = false; this._emit();
    return { needsConfirmation: false };
  }

  async signIn(email, password) {
    await this.init();
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    this.session = data.session; this.left = false; this._emit();
  }

  /** They want to go. On this device only. */
  async signOut() {
    this.left = true;
    await this._forget();
  }

  async _forget() {
    try { await this.client?.auth.signOut({ scope: 'local' }); } catch { /* no network: forgotten here all the same */ }
    for (const k of tokens()) localStorage.removeItem(k);
    localStorage.removeItem(ME);
    this.session = null; this._emit();
  }
}
