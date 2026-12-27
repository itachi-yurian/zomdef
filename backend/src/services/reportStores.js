/**
 * Where reports and decisions are kept: small JSON files in folders ("open/...", "done/...", "acts/..."). Two stores with
 * the same five functions: a private bucket in Supabase Storage (only the server's service key opens it; it is made on
 * first use), and one in memory for tests and for a server without a database.
 */
export class MemoryReports {
  constructor(now = Date.now) {
    this.files = new Map(); // path -> {at, text}
    this.now = now;
  }

  /** The files of a folder: [{name, at}], `at`: when it was last written (ms). */
  async list(folder) {
    return [...this.files].filter(([path]) => path.startsWith(`${folder}/`)).map(([path, f]) => ({ name: path.slice(folder.length + 1), at: f.at }));
  }
  async get(path) { const f = this.files.get(path); return f ? JSON.parse(f.text) : null; }
  async put(path, what) { this.files.set(path, { at: this.now(), text: JSON.stringify(what) }); }
  async drop(paths) { for (const p of paths) this.files.delete(p); }
}

const PAGE = 1000;
const missing = (e) => /not.?found|no such/i.test(`${e.message} ${e.error ?? ''}`) || [e.status, e.statusCode].some((x) => String(x) === '404');

export class SupabaseReports {
  /** @param db a Supabase client with the service role key */
  constructor(db, bucket = 'reports') {
    this.db = db;
    this.bucket = bucket;
  }

  get _files() { return this.db.storage.from(this.bucket); }

  async list(folder) {
    const out = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await this._files.list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error) { if (missing(error)) return out; throw new Error(error.message); } // (no bucket yet: nothing was ever reported)
      for (const f of data) if (f.name.endsWith('.json')) out.push({ name: f.name, at: Date.parse(f.updated_at ?? f.created_at) || 0 });
      if (data.length < PAGE) return out;
    }
  }

  async get(path) {
    const { data, error } = await this._files.download(path, { cacheNonce: String(Date.now()) }); // (never an older one from a cache on the way)
    if (error) { if (missing(error)) return null; throw new Error(error.message); }
    return JSON.parse(await data.text());
  }

  async put(path, what) {
    const up = () => this._files.upload(path, JSON.stringify(what), { contentType: 'application/json', cacheControl: '0', upsert: true });
    let { error } = await up();
    if (error && missing(error)) { // the very first one
      const made = await this.db.storage.createBucket(this.bucket, { public: false, fileSizeLimit: 200 * 1024, allowedMimeTypes: ['application/json'] });
      if (made.error && !/exists/i.test(made.error.message)) throw new Error(made.error.message);
      ({ error } = await up());
    }
    if (error) throw new Error(error.message);
  }

  async drop(paths) {
    for (let i = 0; i < paths.length; i += PAGE) {
      const { error } = await this._files.remove(paths.slice(i, i + PAGE));
      if (error && !missing(error)) throw new Error(error.message);
    }
  }
}
