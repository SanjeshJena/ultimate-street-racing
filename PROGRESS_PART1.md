# PROGRESS.md — Ultimate Street Racing V2, Part 1

Status: **Part 1 feature-complete in code. Not fully verified**: build, physics, browser and visual checks could not be run in the last session (dependencies not installable). Part 2 not started.

## Implemented
| Item | Evidence |
| --- | --- |
| 15 cars + 10 motorcycles, factory, models | catalog test 126 passed (stub three); models construct without exceptions (stub); not visually inspected |
| Profile v2, Stage 1 migration, purchases, persistence | profile test 47 passed (real) |
| Garage Cars/Motorcycles tabs | implemented (`GarageScreen.js`); browser-untested |
| Vehicle comparison (garage tab + shop) | logic: compare test 49 passed (real); UI browser-untested |
| Racing stripes, decals, livery colour | saving/pricing/validation tested (profile, catalog); 3D placement unverified visually |
| Handling + nitro upgrades with gameplay | pure nitro logic 23 passed; wired into `Vehicle.preStep`; physics simulation checks written, NOT run |
| Nitro key (Shift), HUD meter, recharge, effects | implemented; browser-untested |
| Testing tools restricted to dev/testing builds | release test 5 passed; `verify:release` needs a build (not run) |
| Game.js `|| true` fixed | camera now always updated, dt = 0 while paused |
| README, CHANGELOG, TESTING | written |

## Not verified (see TESTING.md section C)
`npm run build`, physics tests, Playwright smoke test, visual review of all 25 models and decals.

## Next steps
1. `npm ci && npm test` — fix anything in the new physics checks.
2. `npm run build && npm run verify:release`.
3. Run the smoke test; look at all 25 vehicles and the stripes/decals; fix placement bugs.
4. Only after approval: Part 2.
