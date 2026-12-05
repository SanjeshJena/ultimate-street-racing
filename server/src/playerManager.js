// Player records. A player has a stable public `id` (survives reconnects) and a secret `token` (proves it is the same person).
import { randomBytes } from 'node:crypto';

export function createPlayer({ name, vehicle, socketId, now = Date.now() }) {
  return {
    id: randomBytes(4).toString('hex'),
    token: randomBytes(16).toString('hex'),
    name, vehicle, socketId,
    ready: false,
    connected: true,
    joinedAt: now,
    disconnectedAt: 0,
    graceTimer: null,
  };
}

/** What other players are allowed to see. Never includes the token or the socket id. */
export function publicPlayer(p, hostId) {
  return { id: p.id, name: p.name, vehicle: p.vehicle, ready: p.ready, connected: p.connected, host: p.id === hostId };
}
