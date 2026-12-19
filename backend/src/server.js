import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { loadConfig } from './config/index.js';
import { SessionStore } from './auth/SessionStore.js';
import { createAuthMiddleware } from './auth/authMiddleware.js';
import { AccountService, createAccountRepo } from './services/AccountService.js';
import { registerSocketHandlers } from './networking/socketHandlers.js';

/**
 * Builds (but does not listen) the HTTP + Socket.IO server. Tests use this directly with
 * port 0; `node src/server.js` runs it for real.
 */
export function createGameServer(overrides = {}) {
  const config = loadConfig(overrides);
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.corsOrigins.includes('*') ? true : config.corsOrigins }));

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: config.corsOrigins.includes('*') ? true : config.corsOrigins },
    maxHttpBufferSize: 16 * 1024, // inputs are tiny; reject anything big
    pingInterval: 10000,
    pingTimeout: 8000,
  });

  const sessions = new SessionStore();
  // Accounts are optional: without a repository everybody plays as a guest and nothing is persisted.
  const repo = overrides.accountRepo ?? createAccountRepo(config);
  const accounts = repo ? new AccountService({ repo, sessions }) : null;
  io.use(createAuthMiddleware(sessions, accounts ? { verifyAccessToken: accounts.verifyAccessToken, onSignIn: (s) => accounts.refreshLook(s) } : overrides.auth));
  const hooks = { ...overrides.hooks, onMatchEnd: (results, room) => { accounts?.onMatchEnd(results, room); overrides.hooks?.onMatchEnd?.(results, room); } };
  const rooms = registerSocketHandlers(io, { sessions, config, hooks, accounts });

  const startedAt = Date.now();
  app.get('/health', (_req, res) => res.json({ status: 'ok', uptimeSec: Math.round((Date.now() - startedAt) / 1000), ...rooms.stats() }));

  let closing = null;
  const close = () => (closing ??= new Promise((resolve) => {
    rooms.shutdown();
    io.close(() => resolve()); // also closes the underlying http server
    setTimeout(resolve, 2000).unref();
  }));

  const listen = (port = config.port, host = config.host) =>
    new Promise((resolve) => httpServer.listen(port, host, () => resolve(httpServer.address().port)));

  return { app, httpServer, io, rooms, sessions, accounts, config, listen, close };
}

// ---- entry point -----------------------------------------------------------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createGameServer();
  server.listen().then((port) => console.log(`[zombie-defense] server listening on :${port} (tick ${server.config.tickRate}Hz)`));
  const shutdown = (sig) => {
    console.log(`[zombie-defense] ${sig} received, shutting down...`);
    server.close().then(() => process.exit(0));
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
