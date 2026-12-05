/**
 * Testing tools: grant coins / unlock every vehicle so each purchase and option can be tried.
 *
 * NOT part of the release build. main.js imports this file only when the build-time flag
 * __TEST_TOOLS__ is true (the dev server and `npm run build:test`). In `npm run build` the flag is
 * false, the dynamic import is removed by the bundler and neither this code nor its markup is
 * shipped (scripts/verify-release.mjs checks the output for it).
 *
 * The data helpers are pure (they take a profile) so tests/profile.test.mjs can exercise them in Node.
 */
import { VEHICLES } from '../game/vehicles.js';
import { noUpgrades } from '../game/parts.js';

export function addCoins(profile, n) {
  profile.data.coins += n;
  profile.save();
}

export function unlockAll(profile) {
  for (const v of VEHICLES) {
    if (!profile.owns(v.id)) {
      profile.data.owned.push(v.id);
      profile.data.vehicles[v.id] = { config: {}, upgrades: noUpgrades(), parts: [] };
    }
  }
  profile.save();
}

/** Adds a clearly labelled "Testing tools" block to the Settings panel. */
export function mountTestTools(ui, profile) {
  const panel = document.querySelector('#screen-settings .settings-panel');
  if (!panel || panel.querySelector('#testing-tools')) return;
  const box = document.createElement('div');
  box.id = 'testing-tools';
  const h = document.createElement('h3'); h.textContent = 'Testing tools (development build only)';
  const p = document.createElement('p'); p.className = 'muted small';
  p.textContent = 'These are not available in the release build.';
  const row = document.createElement('div'); row.className = 'row wrap';
  const mk = (label, id, fn) => {
    const b = document.createElement('button');
    b.className = 'btn small'; b.textContent = label; b.dataset.testTool = id;
    b.addEventListener('click', fn);
    return b;
  };
  row.append(
    mk('+50,000 coins', 'coins', () => { addCoins(profile, 50000); ui.toast('Added 50,000 coins (testing tool).'); }),
    mk('Unlock all vehicles', 'unlock', () => { unlockAll(profile); ui.toast('All 25 vehicles unlocked (testing tool).'); ui.vehicleScreen.refresh(); }),
  );
  box.append(h, p, row);
  panel.insertBefore(box, panel.querySelector(':scope > .row:last-of-type'));
}
