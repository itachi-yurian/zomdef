import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

/**
 * The real migrations in an in-process Postgres, behind the part of the supabase-js query builder that
 * SupabaseRepo uses. So its queries run against the real tables, constraints and functions (as service_role);
 * it is still not a run against a hosted project.
 */
export async function pgClient() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  for (const f of ['0001_init.sql', '0002_level_curve.sql', '0003_ranked.sql', '0004_clans.sql', '0005_clan_week_shop.sql']) {
    await db.exec(readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8'));
  }
  await db.exec('set role service_role;');
  const run = async (sql, args) => {
    try { return { data: (await db.query(sql, args)).rows, error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
  };
  return {
    db,
    from: (table) => new Query(run, table),
    rpc: async (fn, args) => {
      const keys = Object.keys(args), r = await run(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map((k) => args[k]));
      return { data: r.data?.[0]?.r ?? null, error: r.error };
    },
    /** A new account, as the sign-up trigger makes it. */
    async user(id, username) {
      await db.exec('reset role;');
      await db.query('insert into auth.users (id, raw_user_meta_data) values ($1, $2)', [id, JSON.stringify({ username })]);
      await db.exec('set role service_role;');
      return id;
    },
  };
}

class Query {
  constructor(run, table) { Object.assign(this, { run, table, verb: 'select', cols: '*', where: [], args: [], tail: '', sort: [], one: false, count: false, back: null }); }
  _arg(v) { this.args.push(v); return `$${this.args.length}`; }
  select(cols = '*', { count = null, head = false } = {}) { if (this.verb === 'select') { this.cols = cols; this.count = !!count && head; } else this.back = cols; return this; }
  insert(row) { this.verb = 'insert'; this.row = row; return this; }
  update(row) { this.verb = 'update'; this.row = row; return this; }
  delete() { this.verb = 'delete'; return this; }
  /** "a.eq.1,b.eq.2" or "and(a.eq.1,b.eq.2),and(...)", as PostgREST reads it. */
  or(what) {
    const one = (x) => { const [c, op, v] = x.split('.'); if (op !== 'eq') throw new Error(`or: ${op}`); return `${c} = ${this._arg(v)}`; };
    const groups = what.match(/and\([^)]*\)|[^,]+/g).map((g) => (g.startsWith('and(') ? `(${g.slice(4, -1).split(',').map(one).join(' and ')})` : one(g)));
    this.raw = `(${groups.join(' or ')})`;
    return this;
  }
  eq(c, v) { this.where.push([c, '=', v]); return this; }
  gt(c, v) { this.where.push([c, '>', v]); return this; }
  gte(c, v) { this.where.push([c, '>=', v]); return this; }
  lt(c, v) { this.where.push([c, '<', v]); return this; }
  ilike(c, v) { this.where.push([c, 'ilike', v]); return this; }
  in(c, v) { this.where.push([c, 'in', v]); return this; }
  not(c, op, v) { this.where.push([c, `not ${op}`, v]); return this; }
  order(c, { ascending = true } = {}) { this.sort.push(`${c} ${ascending ? 'asc' : 'desc'}`); return this; }
  limit(n) { this.tail = ` limit ${n}`; return this; }
  range(a, b) { this.tail = ` limit ${Math.min(1000, b - a + 1)} offset ${a}`; return this; } // (the hosted database never gives more than 1000 rows)
  maybeSingle() { this.one = true; return this; }
  then(ok, fail) { return this._go().then(ok, fail); }
  async _go() {
    let sql;
    if (this.verb === 'insert') {
      const k = Object.keys(this.row);
      sql = `insert into public.${this.table} (${k.join(', ')}) values (${k.map((c) => this._arg(this.row[c])).join(', ')})`;
    } else {
      const set = this.verb === 'update' ? Object.keys(this.row).map((c) => `${c} = ${this._arg(this.row[c])}`).join(', ') : '';
      const cond = [...this.where.map(([c, op, v]) => (op === 'in' ? `${c} = any(${this._arg(v)})` : `${c} ${op} ${this._arg(v)}`)), ...(this.raw ? [this.raw] : [])].join(' and ');
      sql = this.verb === 'update' ? `update public.${this.table} set ${set}` : this.verb === 'delete' ? `delete from public.${this.table}` : `select ${this.count ? 'count(*)::int as n' : this.cols} from public.${this.table}`;
      if (cond) sql += ` where ${cond}`;
      if (this.verb === 'select' && !this.count) sql += (this.sort.length ? ` order by ${this.sort.join(', ')}` : '') + this.tail;
    }
    if (this.back) sql += ` returning ${this.back}`;
    const r = await this.run(sql, this.args);
    if (r.error) return { data: null, error: r.error, count: null };
    if (this.count) return { data: null, error: null, count: r.data[0].n };
    return { data: this.one ? r.data[0] ?? null : this.verb === 'select' || this.back ? r.data : null, error: null, count: null };
  }
}
