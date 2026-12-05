// Touch input: state machine, multitouch, release, and the merge with the keyboard in the real Input class.
import { check, finish } from './helpers.mjs';
import { TouchState, shouldShowTouch, HOLD_BUTTONS } from '../src/core/touchState.js';

const t = new TouchState();
check('nothing pressed at start', HOLD_BUTTONS.every((b) => !t.isDown(b)));
t.press(1, 'gas');
check('press gas', t.isDown('gas') && !t.isDown('left'));
t.press(2, 'left');
check('multitouch: gas + steer left at the same time', t.isDown('gas') && t.isDown('left') && t.active === 2);
t.release(1);
check('lifting the gas finger releases only gas', !t.isDown('gas') && t.isDown('left'));
t.press(1, 'brake');
check('multitouch: brake + steer', t.isDown('brake') && t.isDown('left'));
t.press(2, 'right');
check('a finger sliding left -> right switches button (no stuck left)', t.isDown('right') && !t.isDown('left'));
t.press(3, 'nitro'); t.press(4, 'handbrake');
check('four fingers: brake, right, nitro, handbrake', ['brake', 'right', 'nitro', 'handbrake'].every((b) => t.isDown(b)) && t.active === 4);
t.release(3);
check('release nitro finger', !t.isDown('nitro') && t.isDown('handbrake'));
check('release of an unknown pointer is harmless', t.release(99) === null);
check('unknown button ignored', t.press(9, 'warp') === false && t.active === 3);
t.press(5, 'gas'); t.press(6, 'gas'); t.release(5);
check('two fingers on one button: stays pressed until both lift', t.isDown('gas')); t.release(6);
check('...and releases when the last lifts', !t.isDown('gas'));
t.releaseAll();
check('releaseAll (blur / pointercancel / orientation change) clears everything', HOLD_BUTTONS.every((b) => !t.isDown(b)) && t.active === 0);

// ---- shouldShowTouch
check('auto: hidden on a mouse/keyboard machine', !shouldShowTouch('auto', { coarsePointer: false, touchSeen: false }));
check('auto: shown on a coarse-pointer device', shouldShowTouch('auto', { coarsePointer: true }));
check('auto: shown after the first real touch (touch laptops)', shouldShowTouch('auto', { touchSeen: true }));
check('on / off override the device', shouldShowTouch('on', {}) && !shouldShowTouch('off', { coarsePointer: true, touchSeen: true }));

// ---- merge with the keyboard in the real Input class (needs a fake window)
const listeners = {};
globalThis.window = { addEventListener: (n, f) => { (listeners[n] ||= []).push(f); } };
const { Input } = await import('../src/core/Input.js');
const inp = new Input(); inp.enabled = true;
const key = (code, down) => (listeners[down ? 'keydown' : 'keyup'] || []).forEach((f) => f({ code, repeat: false, target: {}, preventDefault() {} }));
check('idle input is all zero', inp.throttle === 0 && inp.brake === 0 && inp.steer === 0 && !inp.handbrake && !inp.nitro);
inp.touch.press(1, 'gas'); inp.touch.press(2, 'left');
check('touch gas + left -> throttle 1, steer +1 (same convention as A / Arrow Left)', inp.throttle === 1 && inp.steer === 1 && inp.brake === 0);
inp.touch.release(2); inp.touch.press(2, 'right');
check('touch right -> steer -1', inp.steer === -1);
inp.touch.press(3, 'brake'); inp.touch.press(4, 'nitro'); inp.touch.press(5, 'handbrake');
check('touch brake / nitro / handbrake reach the physics input', inp.brake === 1 && inp.nitro && inp.handbrake);
inp.clear();
check('Input.clear() releases touch as well as keys', inp.throttle === 0 && inp.brake === 0 && inp.steer === 0 && !inp.nitro && !inp.handbrake && inp.touch.active === 0);
// keyboard unchanged
key('KeyW', true); key('ArrowLeft', true);
check('keyboard still works: W + Arrow Left', inp.throttle === 1 && inp.steer === 1);
key('KeyD', true);
check('keyboard left + right cancel out (as before)', inp.steer === 0);
key('KeyD', false); key('ArrowLeft', false); key('KeyW', false);
key('Space', true); key('ShiftLeft', true); key('KeyS', true);
check('keyboard Space / Shift / S', inp.handbrake && inp.nitro && inp.brake === 1);
key('Space', false); key('ShiftLeft', false); key('KeyS', false);
check('keys released', !inp.handbrake && !inp.nitro && inp.brake === 0);
inp.touch.press(1, 'gas'); key('KeyW', true); key('KeyW', false);
check('keyboard release does not cancel a held touch button', inp.throttle === 1);
inp.touch.release(1);
check('touch release does not leave throttle on', inp.throttle === 0);
inp.enabled = false; inp.clear();
finish('touch.test');
