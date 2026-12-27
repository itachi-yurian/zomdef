import http from 'node:http';

/**
 * A stand-in for Supabase Storage, spoken to by the real client library: the routes the game uses, with the answers and
 * error texts of the hosted one. Everything needs the service key, and a bucket has to be made before it takes files.
 */
export async function fakeStorage(key) {
  const buckets = new Map(), files = new Map(), calls = []; // files: "bucket/path" -> {text, type, at}
  const s = { buckets, files, calls, down: false };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString(), url = new URL(req.url, 'http://x'), path = decodeURIComponent(url.pathname).replace('/storage/v1', '');
    calls.push(`${req.method} ${path}`);
    const say = (status, what) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(typeof what === 'string' ? what : JSON.stringify(what)); };
    const no = (code, error, message) => say(400, { statusCode: String(code), error, message });
    if (s.down) return say(503, { statusCode: '503', error: 'Service Unavailable', message: 'Storage is away' });
    if (req.headers.authorization !== `Bearer ${key}`) return no(403, 'Unauthorized', 'new row violates row-level security policy');
    if (path === '/bucket' && req.method === 'POST') {
      const b = JSON.parse(body);
      if (buckets.has(b.name)) return no(409, 'Duplicate', 'The resource already exists');
      buckets.set(b.name, b);
      return say(200, { name: b.name });
    }
    const [, op, ...rest] = path.split('/'), list = rest[0] === 'list';
    if (op !== 'object') return no(404, 'not_found', 'Route not found');
    const bucket = list ? rest[1] : rest[0], file = rest.slice(1).join('/'), id = `${bucket}/${file}`;
    if (list) {
      const { prefix, limit, offset } = JSON.parse(body), all = [...files].filter(([k]) => k.startsWith(`${bucket}/${prefix}/`)).sort(([a], [b]) => (a < b ? -1 : 1));
      return say(200, all.slice(offset, offset + limit).map(([k, f]) => ({ name: k.slice(bucket.length + prefix.length + 2), id: k, created_at: f.at, updated_at: f.at, last_accessed_at: f.at, metadata: { size: f.text.length } })));
    }
    if (req.method === 'POST' || req.method === 'PUT') {
      if (!buckets.has(bucket)) return no(404, 'Bucket not found', 'Bucket not found');
      if (files.has(id) && req.headers['x-upsert'] !== 'true') return no(409, 'Duplicate', 'The resource already exists');
      const { allowed_mime_types: types, file_size_limit: max } = buckets.get(bucket);
      if (types && !types.includes(req.headers['content-type'].split(';')[0])) return no(415, 'invalid_mime_type', `mime type ${req.headers['content-type']} is not supported`);
      if (max && body.length > max) return no(413, 'Payload too large', 'The object exceeded the maximum allowed size');
      files.set(id, { text: body, type: req.headers['content-type'], at: new Date().toISOString() });
      return say(200, { Key: id, Id: id });
    }
    if (req.method === 'GET') return files.has(id) ? say(200, files.get(id).text) : no(404, 'not_found', 'Object not found');
    if (req.method === 'DELETE') {
      const gone = JSON.parse(body).prefixes.filter((p) => files.delete(`${bucket}/${p}`));
      return say(200, gone.map((name) => ({ name })));
    }
    return no(405, 'method', 'Method not allowed');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return Object.assign(s, { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) });
}
