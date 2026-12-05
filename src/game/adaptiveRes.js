// Automatic resolution scaling: when the frame rate stays too low the render resolution is lowered in small steps (never below
// `floor`), and it is raised again slowly once there is headroom. Helps weak laptops and phones keep playable without the player
// touching settings. Pure logic (no three.js / DOM): feed it the measured FPS about twice per second.
export class AdaptiveRes {
  constructor({ lowFps = 45, highFps = 56, floor = 0.6, down = 0.1, up = 0.05, dropAfter = 2, raiseAfter = 8, cooldown = 3 } = {}) {
    Object.assign(this, { lowFps, highFps, floor, down, up, dropAfter, raiseAfter, cooldown });
    this.scale = 1; this.low = 0; this.high = 0; this.wait = 0; this.failedRaises = 0; this.lastRaise = false; this.blocked = 0;
  }
  reset() { this.scale = 1; this.low = this.high = this.wait = this.failedRaises = this.blocked = 0; this.lastRaise = false; }
  /** @param fps measured frames per second @param dtSec seconds this measurement covers. Returns true when `scale` changed. */
  update(fps, dtSec = 0.5) {
    if (this.wait > 0) { this.wait -= dtSec; return false; }
    if (this.blocked > 0) this.blocked -= dtSec;
    if (fps < this.lowFps) {
      this.high = 0;
      if (++this.low >= this.dropAfter && this.scale > this.floor + 1e-6) {
        this.scale = Math.max(this.floor, +(this.scale - this.down).toFixed(3)); this.low = 0; this.wait = this.cooldown;
        if (this.lastRaise) { this.failedRaises++; this.blocked = 30 * this.failedRaises; }   // raising did not work: do not try again for a while
        this.lastRaise = false;
        return true;
      }
    } else if (fps >= this.highFps) {
      this.low = 0;
      if (++this.high >= this.raiseAfter && this.scale < 1 - 1e-6 && this.blocked <= 0) {
        this.scale = Math.min(1, +(this.scale + this.up).toFixed(3)); this.high = 0; this.wait = this.cooldown; this.lastRaise = true;
        return true;
      }
    } else { this.low = 0; this.high = 0; this.lastRaise = false; }
    return false;
  }
}
