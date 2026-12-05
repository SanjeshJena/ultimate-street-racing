// Thin wrapper around socket.io-client: connection status, promise-based requests, automatic re-join after a dropped
// connection (mobile browsers drop sockets when the tab is in the background) and the saved session token.
// socket.io-client is loaded on demand, so single-player never downloads it.

export class NetError extends Error {
  constructor(code, message) { super(message); this.name = 'NetError'; this.code = code; }
}

const SESSION_KEY = 'usr.mp.session';

export class NetClient {
  constructor({ url, storage = (typeof sessionStorage !== 'undefined' ? sessionStorage : null), loadIo = () => import('socket.io-client').then((m) => m.io || m.default), connectTimeoutMs = 12000, requestTimeoutMs = 8000 } = {}) {
    this.url = url; this.storage = storage; this.loadIo = loadIo;
    this.connectTimeoutMs = connectTimeoutMs; this.requestTimeoutMs = requestTimeoutMs;
    this.socket = null; this.status = 'idle'; this.rtt = 0;
    this.listeners = new Map(); this.wantConnection = false; this.everConnected = false;
    this.pingTimer = 0;
    this.onVisible = () => { if (!this.#hidden() && this.wantConnection && this.socket && !this.socket.connected) this.socket.connect(); };
    this.onOnline = () => this.onVisible();
  }

  // ---------------------------------------------------------------- tiny event emitter
  on(event, fn) {
    let set = this.listeners.get(event); if (!set) this.listeners.set(event, (set = new Set()));
    set.add(fn);
    return () => set.delete(fn);
  }
  #emit(event, payload) { for (const fn of [...(this.listeners.get(event) || [])]) { try { fn(payload); } catch (e) { console.error(`handler for "${event}" failed`, e); } } }
  #hidden() { return typeof document !== 'undefined' && document.hidden; }
  #setStatus(status, detail = '') { if (this.status !== status || detail) { this.status = status; this.#emit('status', { status, detail }); } }

  get connected() { return !!this.socket?.connected; }

  // ---------------------------------------------------------------- saved session (survives a page reload in the same tab)
  get session() { try { const v = this.storage?.getItem(SESSION_KEY); return v ? JSON.parse(v) : null; } catch { return null; } }
  saveSession(s) { try { this.storage?.setItem(SESSION_KEY, JSON.stringify({ code: s.code, token: s.token, playerId: s.playerId })); } catch { /* private mode */ } }
  clearSession() { try { this.storage?.removeItem(SESSION_KEY); } catch { /* ignore */ } }

  // ---------------------------------------------------------------- connection
  async connect() {
    if (!this.url) throw new NetError('NO_SERVER', 'No multiplayer server address is configured.');
    if (this.socket?.connected) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new NetError('OFFLINE', 'You appear to be offline. Check your internet connection.');
    this.wantConnection = true;
    this.#setStatus('connecting');
    let io;
    try { io = await this.loadIo(); } catch (e) { this.#setStatus('error', 'load'); throw new NetError('LOAD_FAILED', 'The multiplayer code could not be loaded. Check your connection and reload.'); }
    if (!this.socket) this.#createSocket(io);
    else this.socket.connect();
    await new Promise((resolve, reject) => {
      let lastError = '';
      const done = (fn, arg) => { clearTimeout(timer); off1(); off2(); fn(arg); };
      const timer = setTimeout(() => done(reject, new NetError('CONNECT_FAILED', `Could not reach the multiplayer server${lastError ? ` (${lastError})` : ''}. It may be starting up, or your connection is blocked. Try again in a moment.`)), this.connectTimeoutMs);
      const off1 = this.on('connected', () => done(resolve));
      const off2 = this.on('connect-error', (m) => { lastError = m; });
    }).catch((e) => { this.disconnect(); this.#setStatus('error', e.message); throw e; });
  }

  #createSocket(io) {
    const s = io(this.url, { transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 500, reconnectionDelayMax: 4000, timeout: 8000 });
    this.socket = s;
    s.on('connect', () => this.#onConnect());
    s.on('disconnect', (reason) => {
      clearInterval(this.pingTimer);
      this.#emit('disconnected', reason);
      this.#setStatus(reason === 'io client disconnect' ? 'idle' : 'reconnecting', reason);
    });
    s.on('connect_error', (err) => { this.#emit('connect-error', err && err.message ? String(err.message) : 'error'); if (this.everConnected) this.#setStatus('reconnecting'); });
    s.onAny((event, payload) => this.#emit(event, payload));      // server events: room:update, race:snap, ...
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisible);
    if (typeof window !== 'undefined') window.addEventListener('online', this.onOnline);
  }

  async #onConnect() {
    const first = !this.everConnected;
    this.everConnected = true;
    this.#setStatus('connected');
    this.#emit('connected', { first });
    this.#startPing();
    if (!first) await this.tryRejoin();                              // dropped and came back: restore my seat
  }

  /** Use the saved session to get back into a room / running race. Returns the server reply or null. */
  async tryRejoin() {
    const sess = this.session;
    if (!sess || !this.connected) return null;
    try {
      const res = await this.request('room:rejoin', { code: sess.code, token: sess.token });
      this.#emit('rejoined', res);
      return res;
    } catch (e) {
      if (['BAD_SESSION', 'ROOM_NOT_FOUND', 'INVALID_CODE'].includes(e.code)) { this.clearSession(); this.#emit('session-lost', e); }
      return null;
    }
  }

  #startPing() {
    clearInterval(this.pingTimer);
    const ping = () => {
      if (!this.connected) return;
      const t0 = performance.now();
      this.socket.emit('net:ping', {}, () => { this.rtt = Math.round(performance.now() - t0); this.#emit('rtt', this.rtt); });
    };
    ping();
    this.pingTimer = setInterval(ping, 4000);
  }

  disconnect() {
    this.wantConnection = false;
    clearInterval(this.pingTimer);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisible);
    if (typeof window !== 'undefined') window.removeEventListener('online', this.onOnline);
    if (this.socket) { this.socket.close(); this.socket = null; }
    this.everConnected = false;
    this.#setStatus('idle');
  }

  // ---------------------------------------------------------------- requests
  request(event, payload = {}, timeoutMs = this.requestTimeoutMs) {
    return new Promise((resolve, reject) => {
      if (!this.connected) return reject(new NetError('OFFLINE', 'Not connected to the multiplayer server.'));
      let finished = false;
      const timer = setTimeout(() => { finished = true; reject(new NetError('TIMEOUT', 'The server did not answer in time. Try again.')); }, timeoutMs);
      this.socket.emit(event, payload, (res) => {
        if (finished) return;
        finished = true; clearTimeout(timer);
        if (res && res.ok) resolve(res);
        else reject(new NetError(res?.error?.code || 'ERROR', res?.error?.message || 'The request failed.'));
      });
    });
  }

  async createRoom(name, vehicle) { const r = await this.request('room:create', { name, vehicle }); this.saveSession(r); return r; }
  async joinRoom(code, name, vehicle) { const r = await this.request('room:join', { code, name, vehicle }); this.saveSession(r); return r; }
  async leaveRoom() { this.clearSession(); try { await this.request('room:leave', {}, 2500); } catch { /* best effort */ } }
  setReady(ready) { return this.request('room:ready', { ready }); }
  setVehicle(vehicle) { return this.request('room:vehicle', { vehicle }); }
  setSettings(settings) { return this.request('room:settings', settings); }
  kick(playerId) { return this.request('room:kick', { playerId }); }
  startRace() { return this.request('race:start', {}); }
  backToLobby() { return this.request('room:lobby', {}); }
  respawn() { return this.request('race:respawn', {}); }

  /** Position update: unacknowledged and droppable ("volatile") so a slow network never builds a backlog. */
  sendState(state) { if (this.connected) this.socket.volatile.emit('race:state', state); }
}
