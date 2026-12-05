// Profile logic: purchasing, customization, upgrades, save migration from Stage 1, corrupt-save safety.
import { storage } from '../src/core/Storage.js';
import { Profile, KEY_V1, KEY_V2, migrateV1 } from '../src/core/Profile.js';
import { addCoins, unlockAll } from '../src/dev/testTools.js';
import { check, finish } from './helpers.mjs';

const fresh = () => { storage.set(KEY_V1, ''); storage.set(KEY_V2, ''); return new Profile(); };

// ---- defaults
let p = fresh();
check('new profile: 6000 coins, level 1, owns only vega', p.coins === 6000 && p.level === 1 && p.ownedIds.join() === 'vega' && p.selected === 'vega');

// ---- purchasing
let r = p.buy('rook');
check('buy rook (4000) succeeds, deducts coins, selects it', r.ok && p.coins === 2000 && p.owns('rook') && p.selected === 'rook');
r = p.buy('rook');
check('cannot buy twice', !r.ok && p.coins === 2000);
r = p.buy('zenith');
check('cannot buy a car you cannot afford (coins unchanged)', !r.ok && p.coins === 2000 && !p.owns('zenith'));
r = p.buy('nope');
check('unknown vehicle id rejected', !r.ok);
p.addRewards({ coins: 1000 });
r = p.buy('zip');
check('motorcycles are bought the same way', r.ok && p.coins === 1800 && p.owns('zip'), String(p.coins));

// ---- customization
const before = p.coins;
r = p.applyOption('zip', 'paint', '#6a3fd1');
check('paint colour is free and stored', r.ok && r.spent === 0 && p.paintFor('zip') === '#6a3fd1' && p.coins === before);
r = p.applyOption('zip', 'paint', 'red');
check('invalid paint value rejected', !r.ok);
r = p.applyOption('zip', 'finish', 'matte');
check('matte finish costs 500 and is stored', r.ok && r.spent === 500 && p.config('zip').finish === 'matte' && p.coins === before - 500);
r = p.applyOption('zip', 'finish', 'gloss');
r = p.applyOption('zip', 'finish', 'matte');
check('re-applying an owned option is free', r.ok && r.spent === 0 && p.coins === before - 500);
p.data.coins = 100;
r = p.applyOption('zip', 'underglow', 'cyan');
check('cannot buy an option you cannot afford; config unchanged', !r.ok && p.config('zip').underglow === 'off' && p.coins === 100);
r = p.applyOption('zenith', 'finish', 'matte');
check('cannot customise a vehicle you do not own', !r.ok);
check('customization is per vehicle (vega unaffected by zip changes)', p.config('vega').finish === 'gloss' && p.paintFor('vega') === '#d7261e');

// ---- upgrades
p = fresh();
const c1 = p.nextUpgradeCost('vega', 'engine');
r = p.buyUpgrade('vega', 'engine');
check('engine level 1 purchased', r.ok && r.level === 1 && p.upgrades('vega').engine === 1 && p.coins === 6000 - c1, `cost ${c1}`);
check('upgraded stats are better than base', p.effectiveStats('vega').accel > 8.4);
let guard = 0; while (p.buyUpgrade('vega', 'tires').ok && guard++ < 20);
check('upgrade stops at max level 5 or when coins run out', p.upgrades('vega').tires <= 5 && p.coins >= 0);
p.data.coins = 10_000_000; p.data.vehicles.vega.upgrades.brakes = 5;
r = p.buyUpgrade('vega', 'brakes');
check('cannot exceed max level', !r.ok && p.upgrades('vega').brakes === 5);
p.data.coins = 1;
r = p.buyUpgrade('vega', 'gearbox');
check('cannot upgrade without enough coins', !r.ok && p.upgrades('vega').gearbox === 0);
check('cannot upgrade an unowned vehicle', !p.buyUpgrade('zenith', 'engine').ok);

// ---- persistence
p = fresh(); p.buy('rook'); p.applyOption('rook', 'paint', '#101216'); p.data.coins = 50000; p.buyUpgrade('rook', 'engine');
const q = new Profile();
check('state survives a reload (owned, selected, paint, upgrades, coins)',
  q.owns('rook') && q.selected === 'rook' && q.paintFor('rook') === '#101216' && q.upgrades('rook').engine === 1 && q.coins === p.coins);

// ---- Stage 1 migration
const v1 = { name: 'Alex', xp: 700, coins: 1234, owned: ['vega', 'rook', 'kestrel'], selected: 'kestrel', paint: { vega: '#6a3fd1', kestrel: '#e9edf2' } };
storage.set(KEY_V2, ''); storage.set(KEY_V1, JSON.stringify(v1));
p = new Profile();
check('Stage 1 save migrated: name, xp, coins, level',  p.name === 'Alex' && p.xp === 700 && p.coins === 1234 && p.level === 3);
check('Stage 1 save migrated: owned cars and selection', p.ownedIds.join() === 'vega,rook,kestrel' && p.selected === 'kestrel');
check('Stage 1 save migrated: paint colours', p.paintFor('vega') === '#6a3fd1' && p.paintFor('kestrel') === '#e9edf2' && p.paintFor('rook') === '#ff9d1c');
check('migrated cars start with no upgrades and default options', p.upgrades('vega').engine === 0 && p.config('vega').finish === 'gloss');
check('migration marks its origin', p.data.migratedFrom === 1);
p.addRewards({ coins: 5 });
check('Stage 1 save is left untouched (never deleted or rewritten)', JSON.stringify(JSON.parse(storage.get(KEY_V1))) === JSON.stringify(v1));
check('migrated data was written to the new key', JSON.parse(storage.get(KEY_V2)).version === 2);
check('v2 data wins over v1 once it exists', new Profile().coins === 1239);

// ---- damaged / hostile saves never crash and never give free stuff
const bad = [
  '{not json', 'null', '[]', '"x"',
  JSON.stringify({ coins: 'lots', xp: -5, owned: ['vega', 'hacker', 7], selected: 'zenith', vehicles: { vega: { config: { finish: 'laser', paint: 'blue' }, upgrades: { engine: 99, brakes: -3 } } } }),
];
for (const b of bad) {
  storage.set(KEY_V1, ''); storage.set(KEY_V2, b);
  let ok = true, pp;
  try { pp = new Profile(); } catch { ok = false; }
  check(`damaged save handled: ${b.slice(0, 40)}`, ok && pp.owns('vega') && pp.coins >= 0 && pp.owns(pp.selected) && pp.upgrades('vega').engine <= 5 && pp.upgrades('vega').brakes >= 0 && pp.config('vega').finish === 'gloss');
}
check('migrateV1 with junk input does not throw', (() => { try { migrateV1({ owned: 'x', paint: 5 }); return true; } catch { return false; } })());

// ---- handling / nitro upgrades and livery
p = fresh(); p.data.coins = 1_000_000;
check('nitro starts at level 0 (no kit)', p.upgrades('vega').nitro === 0 && p.effectiveStats('vega').nitroLevel === 0);
const nc = p.nextUpgradeCost('vega', 'nitro');
r = p.buyUpgrade('vega', 'nitro');
check('nitro kit (level 1) can be bought and installs the kit', r.ok && r.level === 1 && p.coins === 1_000_000 - nc && p.effectiveStats('vega').nitroLevel === 1, `cost ${nc}`);
r = p.buyUpgrade('vega', 'handling');
check('handling level 1 raises steering response and grip', r.ok && Math.abs(p.effectiveStats('vega').steerResp - 1.06) < 1e-9 && p.effectiveStats('vega').grip > 16);
let g2 = 0; while (p.buyUpgrade('vega', 'nitro').ok && g2++ < 10);
check('nitro stops at level 5', p.upgrades('vega').nitro === 5 && !p.buyUpgrade('vega', 'nitro').ok);
r = p.applyOption('vega', 'stripe', 'twin');
check('racing stripes cost 450 and are stored', r.ok && r.spent === 450 && p.config('vega').stripe === 'twin');
r = p.applyOption('vega', 'decal', 'flames');
check('decals cost coins and are stored', r.ok && r.spent === 700 && p.config('vega').decal === 'flames');
r = p.applyOption('vega', 'liveryColor', 'cyan');
check('livery colour is free', r.ok && r.spent === 0 && p.config('vega').liveryColor === 'cyan');
r = p.applyOption('vega', 'decal', 'bogus');
check('invalid decal rejected', !r.ok && p.config('vega').decal === 'flames');
const reloaded = new Profile();
check('upgrades and livery survive a reload', reloaded.upgrades('vega').nitro === 5 && reloaded.upgrades('vega').handling === 1 && reloaded.config('vega').stripe === 'twin' && reloaded.config('vega').liveryColor === 'cyan');
storage.set(KEY_V1, ''); storage.set(KEY_V2, JSON.stringify({ owned: ['vega'], vehicles: { vega: { config: { stripe: 'zigzag', decal: 'flames' }, upgrades: { nitro: 99, handling: -4 } } } }));
p = new Profile();
check('damaged livery/upgrade values are sanitised', p.config('vega').stripe === 'none' && p.config('vega').decal === 'flames' && p.upgrades('vega').nitro === 5 && p.upgrades('vega').handling === 0);
storage.set(KEY_V2, JSON.stringify({ owned: ['vega'], vehicles: { vega: { upgrades: { engine: 2 } } } }));
check('a V2 save written before handling/nitro existed loads with those at level 0', new Profile().upgrades('vega').nitro === 0 && new Profile().upgrades('vega').engine === 2);

// ---- testing tools (development helpers in src/dev, not part of Profile and not in the release build)
p = fresh(); addCoins(p, 50000); unlockAll(p);
check('testing tools: +coins and unlock-all work', p.coins === 56000 && p.ownedIds.length === 25 && new Profile().ownedIds.length === 25);
check('Profile itself has no testing hooks', typeof p.testAddCoins === 'undefined' && typeof p.testUnlockAll === 'undefined');
finish('profile.test');
