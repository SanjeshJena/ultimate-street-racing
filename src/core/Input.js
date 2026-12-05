import { TouchState } from './touchState.js';

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyR', 'ShiftLeft', 'ShiftRight', 'Escape']);

/** Keyboard state. Keys are only tracked/blocked while `enabled` (i.e. during a race). */
export class Input {
  constructor() {
    this.down = new Set();
    this.enabled = false;
    this.onEscape = null;
    this.onReset = null;
    this.touch = new TouchState(); // on-screen controls (see ui/TouchControls.js); merged with the keyboard below
    window.addEventListener('keydown', (e) => this.#key(e, true));
    window.addEventListener('keyup', (e) => this.#key(e, false));
    window.addEventListener('blur', () => this.clear());
  }
  #key(e, isDown) {
    if (!GAME_KEYS.has(e.code)) return;
    if (e.code === 'Escape') {
      if (isDown && !e.repeat) this.onEscape?.();
      return;
    }
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (!this.enabled) { if (!isDown) this.down.delete(e.code); return; }
    e.preventDefault();
    if (isDown) {
      if (e.code === 'KeyR' && !e.repeat) this.onReset?.();
      this.down.add(e.code);
    } else this.down.delete(e.code);
  }
  clear() { this.down.clear(); this.touch.releaseAll(); }
  get throttle() { return this.down.has('KeyW') || this.down.has('ArrowUp') || this.touch.isDown('gas') ? 1 : 0; }
  get brake() { return this.down.has('KeyS') || this.down.has('ArrowDown') || this.touch.isDown('brake') ? 1 : 0; }
  /** +1 = steer left, -1 = steer right. */
  get steer() {
    const l = this.down.has('KeyA') || this.down.has('ArrowLeft') || this.touch.isDown('left');
    const r = this.down.has('KeyD') || this.down.has('ArrowRight') || this.touch.isDown('right');
    return (l ? 1 : 0) - (r ? 1 : 0);
  }
  get handbrake() { return this.down.has('Space') || this.touch.isDown('handbrake'); }
  get nitro() { return this.down.has('ShiftLeft') || this.down.has('ShiftRight') || this.touch.isDown('nitro'); }
}
