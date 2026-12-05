import { settings } from '../core/Settings.js';
import { shouldShowTouch } from '../core/touchState.js';

const BUTTONS = [
  { id: 'left', label: '◀', aria: 'Steer left', cls: 'steer' },
  { id: 'right', label: '▶', aria: 'Steer right', cls: 'steer' },
  { id: 'brake', label: 'BRAKE', aria: 'Brake / reverse', cls: 'pedal brake' },
  { id: 'gas', label: 'GAS', aria: 'Accelerate', cls: 'pedal gas' },
  { id: 'handbrake', label: 'DRIFT', aria: 'Handbrake', cls: 'aux hb' },
  { id: 'nitro', label: 'NITRO', aria: 'Nitro', cls: 'aux nitrobtn' },
];

/**
 * On-screen racing controls. They drive the SAME Input object the keyboard uses (input.touch), so the physics
 * sees them exactly like key presses. Pointer events + hit-testing per finger give real multitouch and let a
 * finger slide from "left" to "right" without lifting. Everything that could leave a button stuck
 * (pointerup/cancel, lost capture, blur, tab hidden, orientation change, HUD hidden) releases the fingers.
 */
export class TouchControls {
  constructor(input, { onPause, onReset } = {}) {
    this.input = input;
    this.touch = input.touch;
    this.onPause = onPause; this.onReset = onReset;
    this.touchSeen = false;
    this.raceActive = false;
    this.btn = new Map();
    this.root = document.createElement('div');
    this.root.id = 'touch';
    this.root.className = 'touch';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Touch controls');
    const mk = (cls) => { const d = document.createElement('div'); d.className = cls; return d; };
    const steer = mk('tc-steer'), pedals = mk('tc-pedals'), aux = mk('tc-aux'), top = mk('tc-top');
    for (const b of BUTTONS) {
      const el = document.createElement('div');
      el.className = `tc-btn ${b.cls}`; el.dataset.tc = b.id; el.setAttribute('role', 'button'); el.setAttribute('aria-label', b.aria);
      el.textContent = b.label;
      this.btn.set(b.id, el);
      (b.cls.startsWith('steer') ? steer : b.cls.startsWith('pedal') ? pedals : aux).appendChild(el);
    }
    // tap buttons (not "held" inputs)
    this.pauseBtn = this.#tap('pause', '❚❚', 'Pause', () => this.onPause?.());
    this.resetBtn = this.#tap('reset', '↺', 'Reset car to the start', () => this.onReset?.());
    top.append(this.resetBtn, this.pauseBtn);
    this.root.append(steer, aux, pedals, top);
    document.body.appendChild(this.root);

    const r = this.root;
    r.addEventListener('pointerdown', (e) => this.#down(e));
    r.addEventListener('pointermove', (e) => this.#move(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) r.addEventListener(t, (e) => this.#up(e));
    r.addEventListener('contextmenu', (e) => e.preventDefault());
    r.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // no scroll / zoom / long-press menu
    r.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    // safety nets: nothing may stay pressed
    window.addEventListener('pointerup', (e) => this.#up(e), true);
    window.addEventListener('pointercancel', (e) => this.#up(e), true);
    window.addEventListener('blur', () => this.releaseAll());
    window.addEventListener('pagehide', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    window.addEventListener('orientationchange', () => this.releaseAll());
    // in "auto" mode the first real touch anywhere shows the controls (touch laptops, tablets with a keyboard)
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.touchSeen) { this.touchSeen = true; this.refresh(); } }, true);

    this.mq = window.matchMedia?.('(pointer: coarse)');
    this.mq?.addEventListener?.('change', () => this.refresh());
    settings.onChange(() => this.refresh());
    this.refresh();
  }

  #tap(id, label, aria, fn) {
    const el = document.createElement('div');
    el.className = `tc-btn tc-small ${id}`; el.dataset.tcTap = id; el.setAttribute('role', 'button'); el.setAttribute('aria-label', aria);
    el.textContent = label;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); fn(); });
    const off = () => el.classList.remove('down');
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(t, off);
    return el;
  }

  /** Is the touch UI wanted (setting + device)? Used for the body class and for the HUD layout. */
  get wanted() {
    return shouldShowTouch(settings.get('touchControls'), { coarsePointer: !!this.mq?.matches, touchSeen: this.touchSeen });
  }

  refresh() {
    const wanted = this.wanted;
    document.body.classList.toggle('touch-ui', wanted);
    document.body.classList.toggle('touch-swap', !!settings.get('touchSwap'));
    this.root.style.setProperty('--tc-scale', String(settings.get('touchScale')));
    this.root.style.setProperty('--tc-opacity', String(settings.get('touchOpacity')));
    document.body.classList.toggle('racing', this.raceActive);
    const show = wanted && this.raceActive;
    this.root.hidden = !show;
    if (!show) this.releaseAll();
  }

  /** Called by the UI when the race HUD appears / disappears. */
  setRaceActive(on) { this.raceActive = on; this.refresh(); }
  /** Dim the nitro button when the vehicle has no nitro kit. */
  setNitroAvailable(on) { this.btn.get('nitro').classList.toggle('off', !on); }

  releaseAll() {
    this.touch.releaseAll();
    for (const el of this.btn.values()) el.classList.remove('down');
  }

  #buttonAt(x, y) {
    const el = document.elementFromPoint(x, y)?.closest?.('[data-tc]');
    return el && this.root.contains(el) ? el.dataset.tc : null;
  }
  #sync() {
    for (const [id, el] of this.btn) el.classList.toggle('down', this.touch.isDown(id));
  }
  #down(e) {
    const id = this.#buttonAt(e.clientX, e.clientY);
    if (!id) return;
    e.preventDefault();
    try { this.root.setPointerCapture(e.pointerId); } catch { /* synthetic pointers can't be captured */ }
    this.touch.press(e.pointerId, id);
    this.#sync();
  }
  #move(e) {
    if (!this.touch.pointers.has(e.pointerId)) return;
    e.preventDefault();
    const id = this.#buttonAt(e.clientX, e.clientY);
    if (id) this.touch.press(e.pointerId, id); else this.touch.release(e.pointerId); // slid off every button
    this.#sync();
  }
  #up(e) {
    if (this.touch.release(e.pointerId) !== null) this.#sync();
  }

  dispose() { this.releaseAll(); this.root.remove(); }
}
