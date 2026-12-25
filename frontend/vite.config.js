import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/**
 * Builds dist/sw.js from src/pwa/sw-template.js with the exact list of emitted files to precache
 * and a content hash as the cache version — no PWA plugin dependency needed.
 */
function serviceWorker() {
  return {
    name: 'zd-service-worker',
    apply: 'build',
    generateBundle(_opts, bundle) {
      // The spritesheets are many MB in two sizes: a player needs one size and rarely all of it, so they are cached as they are used. So is the sound.
      const art = (f) => (f.endsWith('.webp') && !/(icons|logo)-/.test(f)) || f.endsWith('.mp3'); // (the logo is on the first screen, also without a network)
      const all = Object.keys(bundle).sort(); // (they come in any order; the same files have to be the same version, or players are asked to reload for nothing)
      const files = all.filter((f) => !f.endsWith('.map') && !f.endsWith('.woff') && f !== 'sw.js' && !art(f)); // woff2 only: every PWA-capable browser supports it
      const sheets = all.filter(art).map((f) => `/${f}`);
      const statics = ['offline.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
      const list = ['/', '/index.html', ...[...new Set([...files, ...statics])].map((f) => `/${f}`)];
      const h = createHash('sha1').update(list.join('|'));
      for (const f of all) h.update(bundle[f].type === 'chunk' ? bundle[f].code : bundle[f].source);
      const version = h.digest('hex').slice(0, 10);
      const tpl = readFileSync(fileURLToPath(new URL('./src/pwa/sw-template.js', import.meta.url)), 'utf8');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: tpl.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(list)).replace('__ART__', JSON.stringify(sheets)) });
    },
  };
}

// VITE_BACKEND_URL (build-time) points the client at the game server in production.
export default defineConfig({
  server: { port: 5173, strictPort: false },
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Source maps are not shipped to players (the deploy skips them); keep them for local debugging builds only.
  build: { target: 'es2022', sourcemap: process.env.SOURCEMAP === '1', chunkSizeWarningLimit: 700 },
  plugins: [serviceWorker()],
});
