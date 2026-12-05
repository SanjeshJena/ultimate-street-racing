// Builds the HTTP + Socket.IO server. Express and socket.io are imported lazily so the pure modules stay testable without them.
import { createServer } from 'node:http';
import { loadConfig, makeOriginChecker } from './config.js';
import { RoomManager } from './roomManager.js';
import { registerSocketHandlers } from './socketHandlers.js';

/** Plain function behind GET /health (also used by the tests). */
export function healthPayload({ config, rooms, startedAt, now = Date.now }) {
  return { ok: true, status: 'healthy', uptimeSeconds: Math.round((now() - startedAt) / 1000), rooms: rooms.roomCount, players: rooms.playerCount, version: config.version };
}

export async function createGameServer(env = process.env, { log = console } = {}) {
  const config = loadConfig(env);
  const { default: express } = await import('express');
  const { Server } = await import('socket.io');
  const originOk = makeOriginChecker(config);
  const startedAt = Date.now();
  const rooms = new RoomManager({ config });

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {                                  // CORS for the HTTP routes (health check) + basic hardening
    const origin = req.headers.origin;
    if (origin && originOk(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Methods', 'GET'); return res.sendStatus(204); }
    next();
  });
  app.get('/health', (req, res) => res.json(healthPayload({ config, rooms, startedAt })));
  app.get('/', (req, res) => res.type('text/plain').send('Ultimate Street Racing multiplayer server is running. Health check: /health'));
  app.use((req, res) => res.status(404).json({ ok: false, error: 'Not found' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => { log.error('HTTP error:', err); res.status(500).json({ ok: false, error: 'Server error' }); });

  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: (origin, cb) => cb(null, originOk(origin)), methods: ['GET', 'POST'] },
    allowRequest: (req, cb) => cb(null, originOk(req.headers.origin)),   // also blocks WebSocket upgrades from other sites
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 10000, pingTimeout: 15000,                          // tolerant of slow mobile networks
    serveClient: false,
  });
  registerSocketHandlers(io, { config, rooms, log: (lvl, ...a) => (log[lvl] || log.log)(...a) });

  const sweeper = setInterval(() => { const gone = rooms.sweep(); if (gone.length) log.log(`Cleaned up ${gone.length} idle room(s)`); }, 60000);
  sweeper.unref?.();

  const listen = () => new Promise((resolve, reject) => { httpServer.once('error', reject); httpServer.listen(config.port, config.host, () => resolve(httpServer.address())); });
  const close = () => new Promise((resolve) => { clearInterval(sweeper); io.close(() => resolve()); });
  return { app, httpServer, io, rooms, config, listen, close };
}
