import { randomUUID } from 'node:crypto';

export const AUTH_URL = 'https://e2e.supabase.co';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

/**
 * A stand-in for Supabase Auth, answering for a browser context: e-mail and password, and Google, Apple and Facebook
 * (whose own pages are skipped: they send the player straight back). The accounts live in `repo`, the one the game
 * server of the test uses, so what it says about a token fits.
 */
export class FakeAuth {
  constructor(repo, { ways = [] } = {}) {
    this.repo = repo;
    this.ways = ways; // the ones that are switched on
    this.mails = new Map(); // e-mail -> {id, token, password, meta}
    this.people = {}; // way -> who is signed in there: {email, name}
    this.codes = new Map(); // code in the address -> user
    this.answer = null; // what the page of Google and the others sends back instead of a code, such as 'error=access_denied'
    this.asked = []; // every request, for the tests
    this.down = false;
  }

  _add(email, { password, username } = {}) {
    // (the same as handle_new_user() in the database: a name that is taken or not there becomes an automatic one)
    const free = username && !this.repo._byName(username), u = { ...this.repo.register(free ? username : `player_${randomUUID().slice(0, 6)}`), email, password, meta: username ? { username } : {} };
    this.mails.set(email, u);
    return u;
  }

  session(u) {
    const at = Math.floor(Date.now() / 1000);
    return { access_token: u.token, token_type: 'bearer', expires_in: 3600, expires_at: at + 3600, refresh_token: `r_${u.id}`, user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: u.meta, created_at: new Date().toISOString() } };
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
    if (path === 'authorize') { // the whole way to Google and back
      const back = new URL(url.searchParams.get('redirect_to')), who = this.people[url.searchParams.get('provider')];
      if (this.answer) back.search = this.answer;
      else {
        const code = randomUUID();
        this.codes.set(code, this.mails.get(who.email) ?? Object.assign(this._add(who.email), { meta: { full_name: who.name } }));
        back.searchParams.set('code', code);
      }
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
    }
    if (path === 'logout') return route.fulfill({ status: 204, headers: CORS });
    return no(404, 'not_found', path);
  }
}
