// Server configuration: every value comes from an environment variable with a safe default.
const int = (value, fallback, min, max) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const list = (value) => String(value || '').split(',').map((s) => s.trim()).filter(Boolean);

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  return Object.freeze({
    nodeEnv,
    production: nodeEnv === 'production',
    port: int(env.PORT, 3001, 0, 65535),                    // 0 = let the OS pick a free port (used by the integration test)
    host: env.HOST || '0.0.0.0',
    corsOrigins: list(env.CORS_ORIGINS),
    maxPlayers: 8,
    minPlayersToStart: 2,
    maxRooms: int(env.MAX_ROOMS, 200, 1, 10000),
    reconnectGraceMs: int(env.RECONNECT_GRACE_MS, 30000, 1000, 600000),
    roomIdleMs: int(env.ROOM_IDLE_MS, 30 * 60 * 1000, 60000, 24 * 3600 * 1000),
    countdownMs: int(env.COUNTDOWN_MS, 3000, 500, 10000),
    snapshotMs: int(env.SNAPSHOT_MS, 50, 20, 250),          // how often positions are broadcast (20 per second)
    boardMs: int(env.BOARD_MS, 250, 100, 2000),             // how often the leaderboard is broadcast
    finishTimeoutMs: int(env.FINISH_TIMEOUT_MS, 60000, 1000, 600000), // others may finish this long after the first finisher
    maxRaceMs: int(env.MAX_RACE_MS, 15 * 60 * 1000, 10000, 3600000),
    minStateIntervalMs: 20,                                 // clients may send at most ~50 position updates per second (they send 20; the margin absorbs bursts)
    maxSpeed: 150,                                          // m/s; faster movement than this is impossible (fastest bike + nitro is ~110)
    maxViolations: int(env.MAX_VIOLATIONS, 12, 1, 1000),
    createLimitPerWindow: 10, createWindowMs: 5 * 60 * 1000,
    version: env.npm_package_version || '1.0.0',
  });
}

/** Turn "https://*.vercel.app" style patterns into a matcher for the browser's Origin header. */
export function makeOriginChecker(config) {
  const patterns = config.corsOrigins.map((p) => {
    if (p === '*') return () => true;
    const re = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^./]+') + '/?$', 'i');
    return (o) => re.test(o);
  });
  const dev = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i;
  return (origin) => {
    if (!origin) return true;                          // not a browser (health checks, curl, tests)
    if (patterns.some((m) => m(origin))) return true;
    return !config.production && dev.test(origin);     // local testing: localhost and home-network addresses
  };
}
