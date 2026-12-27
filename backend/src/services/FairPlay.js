import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { AUTO_QUIET, BLOCK_MAX, CLAN_REPORTS, REPORT_DAYS, VERDICTS, isNameAllowed, plainName } from '@zd/shared';

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const LINES = 20; // of what somebody types the server remembers so many lines...
const KEPT = HOUR; // ...for so long, and only in memory: what a report about them can show
const MET = 2 * HOUR; // somebody who has gone can be reported and blocked for so long
const PER_DAY = 20; // reports one player can make
const REPORTS_KEPT = 40, LINES_KEPT = 60; // the last ones in a case
const SHOWN = 25; // cases in the owner's window at once
const PATIENCE = 4000; // ms the first players after a start wait for the list of decisions, at most
const BLOCK = 'block_', OWNER = 'game_owner'; // numbers kept for an account: one for each person it has blocked, and that it is the owner's

const fail = (error, more = null) => ({ ok: false, error, ...more });
const isClan = (about) => about.startsWith('clan-');

/**
 * Playing fair: blocking somebody, reporting somebody, and what the owner of the game decides about it.
 *
 * All reports about one person (or clan) are one case: a file with who was reported for what, and what they had typed.
 * The server adds those lines itself, from what it has passed on, so nobody can make up what somebody said. Decisions
 * are files as well. Their names say all that counts, so a look into that folder after a start is enough.
 * People are known by their word (see ProgressTokens.who): the files say nothing about them to anybody but this server.
 */
export class FairPlay {
  constructor({ store, tokens, sessions, repo = null, ownerCode = '', now = () => Date.now() }) {
    Object.assign(this, { store, tokens, sessions, repo, ownerCode, now });
    this.accounts = this.rooms = this.net = null; // (set once the socket layer exists)
    this.people = new Map(); // session id -> {who, name, at}: everybody who has been here lately
    this.said = new Map(); // who -> [[when, text], ...]
    this.acts = new Map(); // file name -> {file, about, what, until, plain}: the decisions
    this.cases = new Map(); // about -> the open case, as it is stored
    this.turns = new Map(); // about -> what is being written about them right now
    this.today = { day: 0, by: new Map() }; // who -> the reports they have made today
    this.loading = null;
    this.triedAt = -Infinity;
    this.waitTill = 0;
    this.sweptAt = 0; // when old reports were last thrown away (0: not since the start)
    this.timer = setInterval(() => this.tidy(), 10 * MIN);
    this.timer.unref?.();
  }

  stop() { clearInterval(this.timer); }

  // ---- who is who -------------------------------------------------------------------------------
  /** Somebody is here: from now on others can meet them. */
  met(session) { if (session.who) this.people.set(session.id, { who: session.who, name: session.username, at: this.now() }); }

  /** Forgets who has gone and what was typed long ago. */
  tidy() {
    const now = this.now();
    for (const [id, p] of this.people) if (this.sessions.get(id)) p.at = now; else if (now - p.at > MET) this.people.delete(id);
    for (const [who, lines] of this.said) { const left = lines.filter(([at]) => now - at < KEPT); if (left.length) this.said.set(who, left); else this.said.delete(who); }
    for (const about of [...this.cases.keys()].slice(0, -200)) this.cases.delete(about);
    if (this.sweptAt && now - this.sweptAt > DAY) this._sweep().catch((e) => console.error('[fair play] could not tidy up:', e.message)); // (a server that never sleeps)
  }

  /** Who is meant: somebody they have met (`id`), or an account (`name`). */
  async _find({ id, name }) {
    if (id) return this.people.get(id) ?? null;
    const a = await this.repo?.accountByName(name);
    return a ? { who: this.tokens.who('a', a.id), name: a.username } : null;
  }

  _devices(who) { return [...this.sessions.byId.values()].filter((s) => s.who === who); }

  // ---- blocking ---------------------------------------------------------------------------------
  /** What an account's numbers say when it signs in: whom it has blocked, and whether it is the owner's. */
  know(session, items) {
    session.blocked ??= new Set(items.filter((i) => i.startsWith(BLOCK)).map((i) => i.slice(BLOCK.length)));
    session.owner = items.includes(OWNER);
  }

  /** Whom a player has blocked as a guest stays blocked when they sign in. */
  async bring(session, list) {
    for (const who of list) if (who !== session.who && !session.blocked?.has(who) && (session.blocked?.size ?? 0) < BLOCK_MAX) await this._block(session, who, true);
  }

  async _block(session, who, on) {
    if (session.accountId) {
      await this.repo.moveMark(session.accountId, BLOCK + who, on ? 0 : 1, on ? 1 : 0); // (it is that way already? fine)
      if (on) await this.accounts?.part(session, this.tokens.whose(who));
    }
    const mine = session.accountId ? this._devices(session.who) : [session];
    for (const s of mine) {
      (s.blocked ??= new Set())[on ? 'add' : 'delete'](who);
      this.rooms?.showBlocked(s);
    }
  }

  /** Blocks somebody (or not any more). The answer says whom: a guest's device keeps the list itself. */
  async block(session, d) {
    const p = d.who ? { who: d.who, name: null } : await this._find(d);
    if (!p) return fail('user_not_found');
    if (p.who === session.who) return fail('that_is_you');
    if (d.on && !session.blocked?.has(p.who) && (session.blocked?.size ?? 0) >= BLOCK_MAX) return fail('too_many_blocked');
    await this._block(session, p.who, d.on);
    return { ok: true, who: p.who, name: p.name };
  }

  /** The list, with the names the accounts on it have now (guests have none here). */
  async blocked(session) {
    const list = [...(session.blocked ?? [])], ids = new Map(list.map((who) => [who, this.tokens.whose(who)])), accounts = [...ids.values()].filter((x) => x.kind === 'a').map((x) => x.id);
    const names = accounts.length && this.repo ? await this.repo.namesOf(accounts) : new Map();
    return { ok: true, list: list.map((who) => ({ who, name: names.get(ids.get(who).id) ?? null })) };
  }

  // ---- reporting --------------------------------------------------------------------------------
  /** A line that others have seen. */
  heard(session, text) {
    if (session.who && text) this.said.set(session.who, [...(this.said.get(session.who) ?? []), [this.now(), text]].slice(-LINES));
  }

  /** One after the other: two reports about the same person never overwrite each other. */
  _inTurn(about, fn) {
    const mine = (this.turns.get(about) ?? Promise.resolve()).then(fn);
    const done = mine.catch(() => {}).then(() => { if (this.turns.get(about) === done) this.turns.delete(about); });
    this.turns.set(about, done);
    return mine;
  }

  async _case(about) {
    const c = this.cases.get(about) ?? await this.store.get(`open/${about}.json`);
    if (c) this.cases.set(about, c);
    return c;
  }

  /** Do they know what they are talking about? They have met the person or are in the same clan, and have played before. */
  _near(session, d, who) { return (session.xp ?? 0) > 0 && (!!d.id || (!!session.clanTag && this._devices(who).some((s) => s.clanTag === session.clanTag))); }

  async report(session, d) {
    if (d.clan && !CLAN_REPORTS.includes(d.why)) return fail('invalid_request');
    const clan = d.clan ? await this.repo?.clanByTag(d.clan) : null;
    const p = d.clan ? clan && { who: `clan-${clan.tag}`, name: clan.name } : await this._find(d);
    if (!p) return fail(d.clan ? 'clan_not_found' : 'user_not_found');
    if (p.who === session.who) return fail('that_is_you');

    const now = this.now(), day = Math.floor(now / DAY);
    if (this.today.day !== day) this.today = { day, by: new Map() };
    const mine = this.today.by.get(session.who) ?? new Set(), key = `${p.who} ${d.why}`;
    if (mine.has(key)) return { ok: true }; // (they have told us)
    if (mine.size >= PER_DAY) return fail('too_many_reports');
    mine.add(key);
    this.today.by.set(session.who, mine);

    const near = !d.clan && this._near(session, d, p.who), lines = (this.said.get(p.who) ?? []).filter(([at]) => now - at < KEPT);
    const report = { at: now, why: d.why, by: session.who, near, ...(d.id ? this.rooms?.factsOf(d.id, session) : null) };
    try {
      await this._inTurn(p.who, async () => {
        const was = await this._case(p.who) ?? { about: p.who, reports: [], lines: [] };
        const had = new Set(was.lines.map(([at]) => at));
        const c = { ...was, name: p.name, at: now, reports: [...was.reports, report].slice(-REPORTS_KEPT), lines: [...was.lines, ...lines.filter(([at]) => !had.has(at))].slice(-LINES_KEPT) };
        await this.store.put(`open/${p.who}.json`, c);
        this.cases.set(p.who, c);
        await this._hush(c);
      });
    } catch (e) { mine.delete(key); throw e; } // (so they can try again)
    return { ok: true };
  }

  /** Several people who were there say the same about somebody's chat: no typing until tomorrow, or until the owner has looked at it. */
  async _hush(c) {
    const now = this.now(), from = now - AUTO_QUIET.hours * HOUR;
    const by = new Set(c.reports.filter((r) => r.why === 'chat' && r.near && r.at > from).map((r) => r.by));
    if (by.size < AUTO_QUIET.reports || !c.lines.some(([at]) => at > from) || this.quiet(c.about) !== null) return;
    await this._decide(c, 'auto', now + AUTO_QUIET.hours * HOUR);
  }

  // ---- decisions --------------------------------------------------------------------------------
  /** The decisions so far. Read once after a start (if that fails, again with somebody who comes later). It never holds anybody up for long. */
  ready() {
    if (!this.loading && this.now() - this.triedAt > MIN) {
      this.triedAt = this.now();
      this.waitTill = Date.now() + PATIENCE;
      this.loading = this._load().catch((e) => { this.loading = null; console.error('[fair play] could not read the decisions:', e.message); });
    }
    const left = this.waitTill - Date.now();
    return this.loading && left > 0 ? Promise.race([this.loading, new Promise((resolve) => setTimeout(resolve, left).unref?.())]) : Promise.resolve();
  }

  async _load() {
    const over = [];
    for (const { name } of await this.store.list('acts')) {
      const act = this._learn(name.replace(/\.json$/, ''));
      if (act.until && act.until < this.now()) { this.acts.delete(act.file); over.push(`acts/${name}`); }
    }
    this._sweep(over).catch((e) => console.error('[fair play] could not tidy up:', e.message)); // (goes on in the background)
  }

  /** Throws away what is too old: nobody's words are kept for ever. */
  async _sweep(old = []) {
    this.sweptAt = this.now();
    for (const folder of ['open', 'done']) {
      for (const f of await this.store.list(folder)) if (this.now() - f.at > REPORT_DAYS * DAY) old.push(`${folder}/${f.name}`);
    }
    if (old.length) await this.store.drop(old);
  }

  /** The name of a decision's file: about whom, what, and until when (in minutes, 0: for good) or which name. */
  _learn(file) {
    const [about, what, x] = file.split('.');
    const act = { file, about, what, until: what === 'name' ? 0 : parseInt(x, 36) * MIN, plain: what === 'name' ? x : null };
    this.acts.set(file, act);
    return act;
  }

  async _decide(c, what, x) {
    const { about, name } = c, file = `${about}.${what}.${what === 'name' ? x : Math.ceil(x / MIN).toString(36)}`;
    const before = [...this.acts.values()].filter((a) => a.about === about && a.what === what && a.file !== file && what !== 'name');
    await this.store.put(`acts/${file}.json`, { about, name, what, at: this.now() });
    this._learn(file);
    await this._lift(before);
    return file;
  }

  async _lift(acts) {
    if (!acts.length) return;
    await this.store.drop(acts.map((a) => `acts/${a.file}.json`));
    for (const a of acts) this.acts.delete(a.file);
  }

  _on(about, ...what) { return [...this.acts.values()].filter((a) => a.about === about && what.includes(a.what) && (!a.until || a.until > this.now())); }

  /** Until when somebody can't type (0: for good). null: they can. */
  quiet(who) {
    const until = this._on(who, 'quiet', 'auto').map((a) => a.until);
    return until.length ? (until.includes(0) ? 0 : Math.max(...until)) : null;
  }

  /** May they play at all? */
  isOut(who) { return this._on(who, 'out').length > 0; }

  /** A name anybody may see: the filter has nothing against it, and it wasn't taken away from somebody. */
  nameOk(name) { return isNameAllowed(name) && ![...this.acts.values()].some((a) => a.what === 'name' && a.plain === plainName(name)); }
  /** ...and what to write in a public list instead of another one. */
  shown(name) { return this.nameOk(name) ? name : 'Player'; }

  // ---- the owner's window -----------------------------------------------------------------------
  /** The owner proves who they are: with a code that only they were given, and that works once. */
  async claim(session, { code }) {
    if (!session.accountId) return fail('not_signed_in');
    if (session.owner) return { ok: true };
    const hash = (s) => createHash('sha256').update(s).digest(), used = `owner/${hash(code).toString('hex').slice(0, 24)}.json`;
    if (!this.ownerCode || !timingSafeEqual(hash(code), hash(this.ownerCode.trim().toUpperCase()))) return fail('wrong_code');
    if (await this.store.get(used)) return fail('code_used');
    await this.repo.moveMark(session.accountId, OWNER, 0, 1);
    await this.store.put(used, { at: this.now() });
    for (const s of this._devices(session.who)) s.owner = true;
    return { ok: true };
  }

  /** How many cases wait for the owner. */
  async waiting() { return (await this.store.list('open')).length; }

  /** The cases: the ones that wait, or (`done`) the ones that were decided. The newest first. */
  async list(session, done = false) {
    if (!session.owner) return fail('not_the_owner');
    const folder = done ? 'done' : 'open', files = (await this.store.list(folder)).sort((a, b) => b.at - a.at);
    const cases = await Promise.all(files.slice(0, SHOWN).map((f) => (!done && this.cases.get(f.name.replace(/\.json$/, ''))) || this.store.get(`${folder}/${f.name}`)));
    return { ok: true, total: files.length, cases: cases.filter(Boolean).map((c) => this._view(c)) };
  }

  /** A case as the owner sees it: who reported is not told, only how many they are. */
  _view(c) {
    const why = {}, last = c.reports.at(-1) ?? {};
    for (const r of c.reports) why[r.why] = (why[r.why] ?? 0) + 1;
    return {
      about: c.about, name: c.name, kind: isClan(c.about) ? 'clan' : c.about[0] === 'a' ? 'account' : 'guest', at: c.at, why, by: new Set(c.reports.map((r) => r.by)).size,
      lines: c.lines.slice(-30), mode: last.mode, wave: last.wave, kills: last.kills, lv: last.lv, quiet: this.quiet(c.about) ?? undefined, out: this.isOut(c.about) || undefined,
      verdict: c.verdict, doneAt: c.doneAt, act: this.acts.has(c.act) ? c.act : undefined,
    };
  }

  async decide(session, { about, verdict }) {
    if (!session.owner) return fail('not_the_owner');
    if (isClan(about) && !['fine', 'name'].includes(verdict)) return fail('invalid_request');
    return this._inTurn(about, async () => {
      const c = await this._case(about);
      if (!c) return fail('no_report');
      let act = null;
      if (verdict === 'fine') await this._lift(this._on(about, 'auto'));
      else if (verdict === 'name') act = await this._takeName(c);
      else if (verdict === 'out') { act = await this._decide(c, 'out', 0); this._sendOut(about); } else {
        const days = VERDICTS[verdict][1];
        act = await this._decide(c, 'quiet', days ? this.now() + days * DAY : 0);
      }
      const now = this.now();
      await this.store.put(`done/${now.toString(36)}.${about}.json`, { ...c, verdict, doneAt: now, act });
      await this.store.drop([`open/${about}.json`]);
      this.cases.delete(about);
      return { ok: true };
    });
  }

  /** Takes a decision back. (A name that was taken away can be used again, but nobody gets it back by itself.) */
  async undo(session, { act }) {
    if (!session.owner) return fail('not_the_owner');
    const a = this.acts.get(act);
    if (!a) return fail('no_report');
    await this._lift([a]);
    return { ok: true };
  }

  _sendOut(who) {
    for (const s of this._devices(who)) {
      this.rooms?.leave(s);
      this.net?.toSession(s, 'session:out');
      s.socket?.disconnect(true);
    }
  }

  /** A bad name goes: an account or a clan gets a neutral one (an account is asked for a new name), and nobody can take the old one again. */
  async _takeName(c) {
    const { about } = c;
    if (isClan(about)) await this.accounts?.unnameClan(about.slice(5));
    else if (about[0] === 'a') await this.accounts?.unname(this.tokens.whose(about).id);
    else for (const s of this._devices(about)) { s.username = `Player ${randomInt(1000, 10000)}`; this.met(s); this.rooms?.showLook(s); }
    const plain = plainName(c.name);
    return plain ? this._decide(c, 'name', plain) : null;
  }

  /** An account is deleted: what was collected about it goes, too. */
  async forget(who) {
    const about = (f) => f.split('.').includes(who);
    const old = ['open', 'done'].map(async (folder) => (await this.store.list(folder)).filter((f) => about(f.name)).map((f) => `${folder}/${f.name}`));
    await this.store.drop((await Promise.all(old)).flat());
    await this._lift([...this.acts.values()].filter((a) => a.about === who && a.what !== 'name'));
    this.cases.delete(who);
    this.said.delete(who);
  }
}
