// Pure multitouch bookkeeping for the on-screen racing controls (no DOM, no three.js, so Node tests can use it).
// Every finger (pointer id) can hold at most one button; a button counts as pressed while ANY finger holds it.
// This is what makes "accelerate + steer" and "brake + steer" work at the same time, and what guarantees that
// lifting / cancelling a finger always releases exactly the button that finger was holding.

export const HOLD_BUTTONS = Object.freeze(['left', 'right', 'gas', 'brake', 'nitro', 'handbrake']);

export class TouchState {
  constructor() {
    /** @type {Map<number|string, string>} pointerId -> button name */
    this.pointers = new Map();
  }
  /** A finger went down on `button` (or slid onto it). Replaces whatever that finger held before. */
  press(pointerId, button) {
    if (!HOLD_BUTTONS.includes(button)) return false;
    if (this.pointers.get(pointerId) === button) return false;
    this.pointers.set(pointerId, button);
    return true;
  }
  /** A finger was lifted / cancelled / slid off every button. Returns the button it held (or null). */
  release(pointerId) {
    const b = this.pointers.get(pointerId) ?? null;
    this.pointers.delete(pointerId);
    return b;
  }
  releaseAll() { this.pointers.clear(); }
  isDown(button) {
    for (const b of this.pointers.values()) if (b === button) return true;
    return false;
  }
  get active() { return this.pointers.size; }
}

/** Should the touch controls be shown? mode: 'auto' | 'on' | 'off'. */
export function shouldShowTouch(mode, { coarsePointer = false, touchSeen = false } = {}) {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return !!(coarsePointer || touchSeen);
}
