import { randomUUID } from 'node:crypto';

export const AUTH_URL = 'https://e2e.supabase.co';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

/**
 * A stand-in for Supabase Auth, answering for a browser context: e-mail and password, Google, Apple and Facebook
 * (whose own pages are skipped: they send the player straight back), and what an account is bound with. The accounts live
 * in `repo`, the one the game server of the test uses, so what it says about a token fits. It answers like the real one
 * (v2.200), which was compared with it.
 */
export class FakeAuth {
  constructor(repo, { ways = [], linking = true } = {}) {
    this.repo = repo;
    this.ways = ways; // the ones that are switched on
    this.linking = linking; // "Allow manual linking"
    this.mails = new Map(); // e-mail -> {id, token, password, meta, ids}
    this.people = {}; // way -> who is signed in there: {email, name}
    this.codes = new Map(); // code in the address -> user
    this.answer = null; // what the page of Google and the others sends back instead of a code, such as 'error=access_denied'
    this.asked = []; // every request, for the tests
    this.down = false;
  }

  _add(email, { password, username } = {}) {
    // (the same as handle_new_user() in the database: a name that is taken or not there becomes an automatic one)
    const free = username && !this.repo._byName(username), u = { ...this.repo.register(free ? username : `player_${randomUUID().slice(0, 6)}`), email, password, meta: username ? { username } : {}, ids: [] };
    if (password) this._tie(u, 'email', { email });
    this.mails.set(email, u);
    return u;
  }

  /** One more way into the account. `who`: {email, name} as Google and the others tell it. */
  _tie(u, provider, who) { u.ids.push({ identity_id: randomUUID(), id: who.email, user_id: u.id, provider, identity_data: { sub: who.email, email: who.email, ...(who.name ? { name: who.name, full_name: who.name } : {}) } }); return u; }
  _tied(provider, who) { return [...this.mails.values()].find((u) => u.ids.some((i) => i.provider === provider && i.id === who.email)); }

  user(u) { return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { providers: u.ids.map((i) => i.provider) }, user_metadata: u.meta, identities: u.ids, created_at: new Date().toISOString() }; }
  session(u) {
    const at = Math.floor(Date.now() / 1000);
    return { access_token: u.token, token_type: 'bearer', expires_in: 3600, expires_at: at + 3600, refresh_token: `r_${u.id}`, user: this.user(u) };
  }

  async on(ctx) { await ctx.route(`${AUTH_URL}/**`, (route) => this._answer(route)); return ctx; }

  async _answer(route) {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/auth/v1/', ''), data = () => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } };
    const send = (status, body) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) }), no = (status, code, msg) => send(status, { code: status, error_code: code, msg });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    this.asked.push(`${path}${url.search}`);
    if (this.down) return route.abort('internetdisconnected');
    if (path === 'settings') return send(200, { external: Object.fromEntries(['google', 'apple', 'facebook', 'email'].map((w) => [w, w === 'email' || this.ways.includes(w)])), mailer_autoconfirm: true });
    if (path === 'signup') {
      const { email, password, data: meta } = data();
      return this.mails.has(email) ? no(422, 'user_already_exists', 'User already registered') : send(200, this.session(this._add(email, { password, username: meta?.username })));
    }
    if (path === 'token') {
      const how = url.searchParams.get('grant_type'), d = data();
      if (how === 'password') { const u = this.mails.get(d.email); return u && u.password === d.password ? send(200, this.session(u)) : no(400, 'invalid_credentials', 'Invalid login credentials'); }
      if (how === 'pkce') { const u = this.codes.get(d.auth_code); this.codes.delete(d.auth_code); return u && d.code_verifier ? send(200, this.session(u)) : no(400, 'bad_code_verifier', 'code challenge does not match previously saved code verifier'); }
      const u = [...this.mails.values()].find((x) => `r_${x.id}` === d.refresh_token && this.repo.users.has(x.id));
      return u ? send(200, this.session(u)) : no(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    }
    if (path === 'authorize') { // the whole way to Google and back. `bind`: which account it is to be bound to (see below)
      const back = new URL(url.searchParams.get('redirect_to')), way = url.searchParams.get('provider'), who = this.people[way], to = url.searchParams.get('bind'), has = who && this._tied(way, who);
      if (this.answer) back.search = this.answer;
      else if (to && has) {
        const about = { error: 'server_error', error_code: 'identity_already_exists', error_description: has.id === to ? 'Identity is already linked' : 'Identity is already linked to another user' };
        for (const [k, v] of Object.entries(about)) back.searchParams.set(k, v);
        back.hash = new URLSearchParams(about);
      } else {
        const code = randomUUID(), mine = to ? [...this.mails.values()].find((u) => u.id === to) : this.mails.get(who.email); // (the same address: the same account)
        this.codes.set(code, has ?? this._tie(mine ?? Object.assign(this._add(who.email), { meta: { full_name: who.name } }), way, who));
        back.searchParams.set('code', code);
      }
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
    }
    if (path === 'logout') return route.fulfill({ status: 204, headers: CORS });
    if (path.startsWith('user')) { // whoever is signed in, about themselves
      const token = (req.headers().authorization ?? '').replace('Bearer ', ''), u = [...this.mails.values()].find((x) => x.token === token && this.repo.users.has(x.id)), d = data();
      if (!u) return no(403, 'user_not_found', 'User from sub claim in JWT does not exist');
      if (this.ended) return no(403, 'session_not_found', 'Session from session_id claim in JWT does not exist'); // (signed out on another device)
      if (path === 'user' && req.method() === 'GET') return send(200, this.user(u));
      if (path === 'user' && req.method() === 'PUT') {
        if (d.password && d.password === u.password) return no(422, 'same_password', 'New password should be different from the old password.');
        if (d.password && this.stale) return no(400, 'reauthentication_needed', 'Password update requires reauthentication');
        if (d.password) u.password = d.password;
        Object.assign(u.meta, d.data);
        return send(200, this.user(u));
      }
      if (!this.linking) return no(404, 'manual_linking_disabled', 'Manual linking is disabled');
      const way = url.searchParams.get('provider'), [, , id] = path.split('/');
      if (path === 'user/identities/authorize') {
        if (!this.ways.includes(way)) return no(400, 'validation_failed', 'Unsupported provider: provider is not enabled');
        return send(200, { url: `${AUTH_URL}/auth/v1/authorize?${new URLSearchParams({ provider: way, redirect_to: url.searchParams.get('redirect_to'), bind: u.id })}` });
      }
      if (req.method() === 'DELETE') {
        if (u.ids.length < 2) return no(422, 'single_identity_not_deletable', 'User must have at least 1 identity after unlinking');
        u.ids = u.ids.filter((i) => i.identity_id !== id);
        return send(200, {});
      }
    }
    return no(404, 'not_found', path);
  }
}
