// Input validation / sanitising. Everything that arrives from a client passes through here.
import { VEHICLES } from './shared/vehicles.js';
import { isValidMap, isValidTime, getMap } from './shared/mapData.js';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0 O 1 I (easy to misread)
export const ROOM_CODE_LENGTH = 6;
export const MAX_NAME_LENGTH = 16;
export const MIN_LAPS = 1, MAX_LAPS = 5;

const VEHICLE_IDS = new Set(VEHICLES.map((v) => v.id));
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Letters, digits, space, _ . - only; collapsed spaces; max 16 chars. Returns the fallback when nothing is left. */
export function sanitizeName(raw, fallback = 'Driver') {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.normalize('NFKC').replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
  return clean || fallback;
}

/** Returns the normalised 6 character code, or null if it cannot be a valid code. */
export function sanitizeRoomCode(raw) {
  if (typeof raw !== 'string' || raw.length > 32) return null;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** {id, config} where id is a catalogue vehicle and config only holds short plain strings (paint, rims, ...). */
export function validateVehicle(raw) {
  if (!isObj(raw) || typeof raw.id !== 'string' || !VEHICLE_IDS.has(raw.id)) return null;
  const config = {};
  if (isObj(raw.config)) {
    let n = 0;
    for (const [k, v] of Object.entries(raw.config)) {
      if (n >= 16) break;
      if (/^[a-zA-Z]{1,20}$/.test(k) && typeof v === 'string' && /^[#\w\-. ]{1,32}$/.test(v)) { config[k] = v; n++; }
    }
  }
  return { id: raw.id, config };
}

/** Race settings chosen by the host. Missing fields keep the current value; invalid values are rejected (null). */
export function validateSettings(raw, current) {
  if (!isObj(raw)) return null;
  const next = { ...current };
  if (raw.map !== undefined) { if (typeof raw.map !== 'string' || !isValidMap(raw.map)) return null; next.map = raw.map; }
  if (raw.time !== undefined) { if (typeof raw.time !== 'string' || !isValidTime(raw.time)) return null; next.time = raw.time; }
  if (raw.laps !== undefined) {
    if (!Number.isInteger(raw.laps) || raw.laps < MIN_LAPS || raw.laps > MAX_LAPS) return null;
    next.laps = raw.laps;
  }
  return next;
}
export const defaultSettings = (mapId = 'city') => {
  const m = getMap(mapId);
  return { map: m.id, time: m.defaultTime || 'day', laps: m.laps || 3 };
};

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, d) => { const f = 10 ** d; return Math.round(v * f) / f; };

/**
 * A position update from a client. Returns a clean object or null when the packet is malformed.
 * Fields: x y z yaw (position), vx vz (velocity), st steering -1..1, f flags (bit 1 brake lights, 2 nitro, 4 sliding), seq, ep epoch,
 * ct = the client's own clock (ms) when the state was sampled (optional; lets the server rebuild a jitter-free timeline).
 */
export function validateState(raw) {
  if (!isObj(raw)) return null;
  for (const k of ['x', 'z', 'yaw', 'vx', 'vz']) if (!finite(raw[k])) return null;
  const y = finite(raw.y) ? raw.y : 0;
  if (Math.abs(raw.x) > 20000 || Math.abs(raw.z) > 20000) return null;
  const st = finite(raw.st) ? clamp(raw.st, -1, 1) : 0;
  const f = Number.isInteger(raw.f) ? raw.f & 7 : 0;
  const seq = Number.isInteger(raw.seq) && raw.seq >= 0 ? raw.seq : 0;
  const ep = Number.isInteger(raw.ep) && raw.ep >= 0 ? raw.ep : 0;
  return {
    x: round(raw.x, 2), y: round(clamp(y, -100, 500), 2), z: round(raw.z, 2),
    yaw: round(raw.yaw % (Math.PI * 2), 3), vx: round(clamp(raw.vx, -300, 300), 2), vz: round(clamp(raw.vz, -300, 300), 2),
    st: round(st, 2), f, seq, ep,
    ct: finite(raw.ct) && raw.ct >= 0 && raw.ct < 1e12 ? round(raw.ct, 1) : null,
  };
}

/** Token bucket: `rate` events per second with a burst allowance. */
export function createLimiter({ rate, burst }, now = Date.now) {
  let tokens = burst, last = now();
  return () => {
    const t = now();
    tokens = Math.min(burst, tokens + ((t - last) / 1000) * rate);
    last = t;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}
