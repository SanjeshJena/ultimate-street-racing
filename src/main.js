import { UI } from './ui/UI.js';
import { Game } from './game/Game.js';
import { registerServiceWorker, applyUpdate } from './pwa/register.js';

const ui = new UI();

function fatal(message, hint) {
  console.error(message, hint || '');
  ui.showError(message, hint);
}

window.addEventListener('unhandledrejection', (e) => console.error('Unhandled promise rejection:', e.reason));

(async () => {
  try {
    const game = new Game(ui);
    await game.init();
    // PWA: offline-capable app shell + "update ready" banner (production build only)
    let swReg = null;
    ui.on('pwa-update', () => applyUpdate(swReg)).on('pwa-dismiss', () => ui.showUpdate(false));
    registerServiceWorker({ onUpdateReady: (reg) => { swReg = reg; ui.showUpdate(true); } }).then((r) => { swReg = swReg || r; });
    // Development / test builds only (see vite.config.js). In the release build this branch is removed.
    if (typeof __TEST_TOOLS__ !== 'undefined' && __TEST_TOOLS__) {
      window.__game = game; // debug hook used by tests/e2e_smoke.py
      const { mountTestTools } = await import('./dev/testTools.js');
      const { profile } = await import('./core/Profile.js');
      mountTestTools(ui, profile);
    }
  } catch (err) {
    fatal(
      'The game could not start: ' + (err?.message || err),
      'Make sure your browser supports WebGL 2 (try Chrome or Edge, update your graphics drivers) and then reload.',
    );
  }
})();
