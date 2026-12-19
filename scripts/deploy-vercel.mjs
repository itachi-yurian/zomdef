/**
 * Uploads an already-built frontend (frontend/dist) to the Vercel project "zomdef" as a production deploy.
 * Use it while the Vercel project is not connected to GitHub.
 *
 *   VITE_BACKEND_URL=https://zombie-defense-server.onrender.com npm run build
 *   NODE_USE_ENV_PROXY=1 node scripts/deploy-vercel.mjs
 *
 * Auth: in a Claude cloud session the token is a network secret for api.vercel.com (added by the proxy).
 * Elsewhere set VERCEL_TOKEN. The token is never printed.
 */
import { writeFileSync } from 'node:fs';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
const root = new URL('../frontend/dist', import.meta.url).pathname;
// Static-hosting headers: the service worker must never be cached, hashed assets forever.
writeFileSync(`${root}/vercel.json`, JSON.stringify({ headers: [
  { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Service-Worker-Allowed', value: '/' }] },
  { source: '/manifest.webmanifest', headers: [{ key: 'Content-Type', value: 'application/manifest+json' }] },
  { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
] }, null, 2));
const auth = process.env.VERCEL_TOKEN ? { Authorization: `Bearer ${process.env.VERCEL_TOKEN}` } : {};
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [];
for (const p of walk(root)) {
  if (p.endsWith('.map')) continue;
  const buf = readFileSync(p); const sha = createHash('sha1').update(buf).digest('hex');
  const r = await fetch('https://api.vercel.com/v2/files', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/octet-stream', 'x-vercel-digest': sha, 'Content-Length': String(buf.length) }, body: buf });
  if (!r.ok) throw new Error(`upload ${p}: ${r.status} ${await r.text()}`);
  files.push({ file: relative(root, p), sha, size: buf.length });
}
console.log('uploaded', files.length, files.map(f => f.file).join(' '));
const r = await fetch('https://api.vercel.com/v13/deployments?skipAutoDetectionConfirmation=1', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'zomdef', files, target: 'production', projectSettings: { framework: null } }) });
const d = await r.json();
if (!r.ok) throw new Error(JSON.stringify(d));
console.log('deployment', d.id, d.readyState);
for (let i = 0; i < 40; i++) {
  await new Promise((res) => setTimeout(res, 4000));
  const s = await (await fetch(`https://api.vercel.com/v13/deployments/${d.id}`, { headers: auth })).json();
  if (s.readyState === 'READY' || s.readyState === 'ERROR') { console.log('state', s.readyState, s.alias); break; }
}
