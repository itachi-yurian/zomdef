/**
 * Browser-side account handling via Supabase Auth (anon key only — public by design; row level
 * security protects the data). The service-role key never reaches the browser.
 * When VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set the whole feature reports itself
 * as unavailable and the game stays guest-only.
 */
const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const accountsConfigured = !!(URL && KEY);

export class AccountClient {
  constructor() {
    this.client = null;
    this.session = null;
    this.listeners = new Set();
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit() { this.listeners.forEach((fn) => fn(this)); }

  /** Signed in on this device last time? (Known at once; the account itself takes a moment to load.) */
  get remembered() {
    try { return accountsConfigured && Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)); } catch { return false; }
  }
  get signedIn() { return !!this.session; }
  get token() { return this.session?.access_token ?? null; }
  get email() { return this.session?.user?.email ?? ''; }
  get username() { return this.session?.user?.user_metadata?.username ?? ''; }

  async init() {
    if (!accountsConfigured) return;
    const { createClient } = await import('@supabase/supabase-js'); // loaded only when configured
    this.client = createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    const { data } = await this.client.auth.getSession();
    this.session = data.session;
    this.client.auth.onAuthStateChange((_ev, s) => { this.session = s; this._emit(); });
    this._emit();
  }

  async signUp(email, password, username) {
    const { data, error } = await this.client.auth.signUp({ email, password, options: { data: { username } } });
    if (error) throw new Error(error.message);
    if (!data.session) return { needsConfirmation: true };
    this.session = data.session; this._emit();
    return { needsConfirmation: false };
  }

  async signIn(email, password) {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    this.session = data.session; this._emit();
  }

  async signOut() {
    await this.client.auth.signOut();
    this.session = null; this._emit();
  }
}
