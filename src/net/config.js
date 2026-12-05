// Where is the multiplayer server? Never hard-coded: it comes from the VITE_MULTIPLAYER_URL environment variable
// (set in Vercel for production, or in .env.local for local tests). During local development (npm run dev) it falls
// back to "same computer, port 3001", which is where `npm start` in the server folder listens.

/** Returns a clean https://host[:port] string without a trailing slash, or null if the value is not usable. */
export function cleanUrl(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/]+$/i.test(v) && !/^https?:\/\/[^\s/]+\/[^\s]*$/i.test(v)) return null;
  return v;
}

export function resolveServerUrl({ envUrl, dev = false, location = null, devPort = 3001 } = {}) {
  const url = cleanUrl(envUrl);
  if (url) return url;
  if (dev && location && location.hostname) {
    const host = location.hostname.includes(':') ? `[${location.hostname}]` : location.hostname;
    return `${location.protocol === 'https:' ? 'https:' : 'http:'}//${host}:${devPort}`; // phones on the same Wi-Fi use the laptop's address
  }
  return null;
}

export function getServerUrl() {
  // Written as direct `import.meta.env.NAME` reads so the bundler can replace them statically at build time.
  // Outside a bundler (plain Node) `import.meta.env` is undefined: the try/catch then simply yields "not configured".
  let envUrl, dev = false;
  try { envUrl = import.meta.env.VITE_MULTIPLAYER_URL; } catch { /* no bundler */ }
  try { dev = !!import.meta.env.DEV; } catch { /* no bundler */ }
  return resolveServerUrl({ envUrl, dev, location: typeof window !== 'undefined' ? window.location : null });
}

export const NOT_CONFIGURED_MESSAGE = 'Online multiplayer is not set up for this copy of the game yet. The site owner needs to set VITE_MULTIPLAYER_URL (see README, "Deploy the frontend to Vercel").';

/** Other players' cars are solid (bumping works). Set to false to draw them without physics if a problem ever shows up. */
export const REMOTE_COLLISIONS = true;
