import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { loadConfig } from './config/index.js';
import { SessionStore } from './auth/SessionStore.js';
import { createAuthMiddleware } from './auth/authMiddleware.js';
import { ProgressTokens } from './auth/ProgressTokens.js';
import { rewardFor, mapCoins, wonFairly } from './services/rewards.js';
import { applyXpBonus } from './services/bonus.js';
import { levelForXp, levelPay, unlocksAt, waveUnlocks, STAGE_MODES, applyChallenges, challengeView, TUTORIAL } from '@zd/shared';
import { AccountService, createAccountRepo } from './services/AccountService.js';
import { SeasonService } from './services/SeasonService.js';
import { SkillService } from './services/SkillService.js';
import { FairPlay } from './services/FairPlay.js';
import { MemoryReports, SupabaseReports } from './services/reportStores.js';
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
  const seasons = new SeasonService({ repo, now: overrides.now });
  const progress = new ProgressTokens(config.progressSecret);
  const skills = new SkillService({ repo, progress });
  const accounts = repo ? new AccountService({ repo, sessions, seasons, skills }) : null;
  // Blocking, reports and what the owner decides about them (kept next to the accounts; without a database in memory).
  const fair = new FairPlay({ store: overrides.reportStore ?? (repo?.db ? new SupabaseReports(repo.db) : new MemoryReports(overrides.now)), tokens: progress, sessions, repo, ownerCode: config.ownerCode, now: overrides.now });
  if (accounts) { accounts.fair = fair; fair.accounts = accounts; }
  fair.ready();
  const auth = accounts ? { verifyAccessToken: accounts.verifyAccessToken, onSignIn: (s, guest) => accounts.signIn(s, guest) } : (overrides.auth ?? {});
  io.use(createAuthMiddleware(sessions, { ...auth, progress, rooms: () => rooms, fair }));
  let net = null;
  /** Guests: add the match xp (computed by the server, never sent by a client) to their signed progress token. */
  const guestProgress = (results) => {
    for (const p of results.players) {
      if (p.accountId || p.left) continue; // `left`: already saved when they left the match
      const s = sessions.get(p.id);
      if (!s) continue;
      const before = levelForXp(s.xp ?? 0), stageBefore = s.stage ?? 0;
      s.xp = (s.xp ?? 0) + rewardFor(p).xp;
      // coins follow the same rule as accounts (apply_match_result): waves cleared, a win, kills
      const plain = rewardFor({ ...p, won: wonFairly(results, p), wave: STAGE_MODES.has(results.mode) ? results.cleared ?? 0 : 0 }).coins, coins = plain + mapCoins(plain, results);
      s.coins = (s.coins ?? 0) + coins;
      if (STAGE_MODES.has(results.mode)) s.stage = Math.max(s.stage ?? 0, results.cleared ?? 0);
      const level = levelForXp(s.xp);
      const unlocked = [];
      for (let l = before + 1; l <= level; l++) unlocked.push(...unlocksAt(l));
      unlocked.push(...waveUnlocks(stageBefore, s.stage ?? 0)); // milestone rewards
      const pay = levelPay(s.xp, s.paid); // every level is worth coins
      s.paid = pay.level;
      s.coins += pay.coins;
      const seasonGot = seasons.guest(s, rewardFor(p).xp);
      net?.toSession(s, 'progress', { token: progress.signSession(s), xp: s.xp, level, gained: rewardFor(p).xp, unlocked, stage: s.stage ?? 0, coins: s.coins, coinsGained: coins, levelCoins: pay.coins, owned: s.owned ?? [], season: seasons.view(s), seasonGot });
    }
  };
  /**
   * Daily / weekly challenges: moved forward by the server's own match results. Finished ones add
   * their xp to the match xp (so guests and accounts both get it through the usual reward path).
   */
  const challengeProgress = (results) => {
    const stage = results.stage ?? 1, cleared = results.cleared ?? 0;
    for (const p of results.players) {
      if (p.left || p.human === false) continue;
      const s = sessions.get(p.id);
      if (!s) continue;
      const r = { ...p, waves: STAGE_MODES.has(results.mode) && cleared >= stage ? cleared - stage + 1 : 0, cleared: STAGE_MODES.has(results.mode) ? cleared : 0 };
      const { state, done, xp } = applyChallenges(s.ch, results.mode, r);
      s.ch = state;
      if (xp) p.xp = (p.xp ?? 0) + xp;
      net?.toSession(s, 'challenges', { ...challengeView(state), token: progress.signChallenges(state), done });
    }
  };
  /** Bonus xp (event, clan squad, champion clan), worked out by the server. */
  const xpBonus = (results) => {
    for (const [s, bonus] of applyXpBonus(results, (id) => sessions.get(id), accounts?.champion ?? null)) net?.toSession(s, 'xp:bonus', bonus);
  };
  /** The training match counts for nothing, but finishing it is worth a look and some coins: once. */
  const trained = async (results) => {
    const s = results.outcome === 'trained' && sessions.get(results.players[0]?.id);
    if (!s) return;
    const { item, coins } = TUTORIAL.reward;
    let given = false;
    if (s.accountId) given = !!(await accounts?.gift(s, { item, coins }))?.ok;
    else if (!(s.owned ?? []).includes(item)) {
      s.owned = [...(s.owned ?? []), item];
      s.coins = (s.coins ?? 0) + coins;
      given = true;
    }
    if (!given) return;
    const xp = s.xp ?? 0;
    net?.toSession(s, 'progress', { ...(s.accountId ? { account: true, rp: s.rp ?? 0 } : { token: progress.signSession(s) }), xp, level: levelForXp(xp), gained: 0, unlocked: [], stage: s.stage ?? 0, coins: s.coins, coinsGained: 0, owned: s.owned });
    net?.toSession(s, 'match:rewards', { gift: { item, coins } });
  };
  const hooks = {
    ...overrides.hooks,
    onMatchEnd: (results, room) => {
      if (results.tutorial) { trained(results).catch((e) => console.error('[progress] could not give the training reward', e)); return; }
      try { xpBonus(results); } catch (e) { console.error('[bonus] could not add bonus xp', e); }
      try { challengeProgress(results); } catch (e) { console.error('[challenges] could not update challenges', e); }
      try { guestProgress(results); } catch (e) { console.error('[progress] could not update guest progress', e); }
      accounts?.onMatchEnd(results, room);
      overrides.hooks?.onMatchEnd?.(results, room);
    },
  };
  const rooms = registerSocketHandlers(io, { sessions, config, hooks, accounts, progress, seasons, skills, fair });
  net = rooms.net;

  const startedAt = Date.now();
  app.get('/health', (_req, res) => res.json({ status: 'ok', uptimeSec: Math.round((Date.now() - startedAt) / 1000), ...rooms.stats() }));

  let closing = null;
  const close = () => (closing ??= new Promise((resolve) => {
    rooms.shutdown();
    fair.stop();
    io.close(() => resolve()); // also closes the underlying http server
    setTimeout(resolve, 2000).unref();
  }));

  const listen = (port = config.port, host = config.host) =>
    new Promise((resolve) => httpServer.listen(port, host, () => resolve(httpServer.address().port)));

  return { app, httpServer, io, rooms, sessions, accounts, seasons, skills, fair, config, listen, close };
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
