import { NET, TICK_RATE } from '@zd/shared';

/**
 * Runtime configuration. Everything is overridable through environment variables so the
 * same build runs locally, in tests and in production. See .env.example.
 */
export function loadConfig(overrides = {}) {
  const env = process.env;
  const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    port: num(env.PORT, 3001),
    host: env.HOST || '0.0.0.0',
    // Comma separated list of allowed browser origins. "*" only for local development.
    corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((s) => s.trim()).filter(Boolean),
    tickRate: num(env.TICK_RATE, TICK_RATE),
    reconnectGraceMs: num(env.RECONNECT_GRACE_MS, NET.reconnectGraceMs),
    lobbyGraceMs: num(env.LOBBY_GRACE_MS, NET.lobbyGraceMs),
    maxRooms: num(env.MAX_ROOMS, 200),
    maxZombiesPerMatch: num(env.MAX_ZOMBIES_PER_MATCH, 150), // used from the zombie phase on
    resultsLingerMs: num(env.RESULTS_LINGER_MS, 15000),
    events: env.EVENTS !== 'off' && env.NODE_ENV !== 'test', // weekly events (boss rush, night hunt, double xp)
    gameRules: {}, // overrides of shared RULES (tests / tuning), e.g. { firstPrepSeconds: 5 }
    supabaseUrl: env.SUPABASE_URL || '',
    supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY || '', // server only, never sent to browsers
    progressSecret: env.PROGRESS_SECRET || '', // signs guest progress tokens; set it so guest levels survive restarts
    ownerCode: env.OWNER_CODE || '', // typed into the game once, it opens the window with the reports for that account
    ...overrides,
  };
}
