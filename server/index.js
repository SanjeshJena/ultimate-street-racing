// Entry point: node index.js
import { createGameServer } from './src/server.js';

try {
  const server = await createGameServer();
  const { config } = server;
  const addr = await server.listen();
  console.log(`Multiplayer server listening on port ${addr.port} (${config.nodeEnv})`);
  if (config.production && config.corsOrigins.length === 0) {
    console.warn('WARNING: CORS_ORIGINS is not set. Browsers on other websites (your Vercel site) will be blocked. Set CORS_ORIGINS to your game URL.');
  }
  const shutdown = async (signal) => { console.log(`${signal} received, shutting down`); await server.close(); process.exit(0); };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
} catch (err) {
  if (err && (err.code === 'ERR_MODULE_NOT_FOUND' || err.code === 'MODULE_NOT_FOUND')) console.error('A dependency is missing. Run "npm install" inside the server folder first.\n', err.message);
  else if (err && err.code === 'EADDRINUSE') console.error('That port is already in use. Close the other server window or set a different PORT.');
  else console.error('The server could not start:', err);
  process.exit(1);
}
process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));
