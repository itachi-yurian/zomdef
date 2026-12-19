import { defineConfig } from 'vite';

// VITE_BACKEND_URL (build-time) points the client at the game server in production.
export default defineConfig({
  server: { port: 5173, strictPort: false },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 700 },
});
