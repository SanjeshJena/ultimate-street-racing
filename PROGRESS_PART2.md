# PROGRESS.md — Ultimate Street Racing V2, Part 2 (Maps & Environments)

Checkpoint status: **Part 2 implemented and integrated into the real game.** Part 1 notes are kept in `PROGRESS_PART1.md`.

## Completed features
| Area | What was done |
| --- | --- |
| 8 maps | Modern City, Desert Highway, Mountain Pass, Coastal Highway, Snow Mountains, Forest Road, Industrial Zone, Neon Night City. Each is a closed 1.9–2.5 km circuit with its own road layout, terrain, scenery, road texture, barriers, particles and lamps. |
| Map features | City: skyscrapers (window facades), traffic lights, sodium streetlights, underpass tunnel. Desert: dunes, mesas, rocks, cacti, utility poles, drifting dust. Mountain: rock wall + valley drop, gorge viaduct bridge, rocks, pines, mist. Coastal: sea, beach, palms, lighthouse, boats, headland tunnel, cable-stayed causeway bridge. Snow: snow terrain, 900 pines, peaks, cabins, falling snow. Forest: ~1900 trees, bushes, logs, pollen. Industrial: warehouses, stacked containers, gantry + tower cranes, chimneys, tanks, pipes, floodlights. Neon: neon-trimmed towers, billboards, light gantries, glowing road lines, light beams, rain, neon tunnel. |
| Start / finish / checkpoints | Gate with START/FINISH banner + chequered line; 4–5 checkpoint gates per map; lap tracker (3 laps) with HUD line `Lap x/3 · CP y/n`, toasts, finish message. Checkpoints cannot be skipped. |
| Boundaries | Concrete/rail barrier meshes + chained cuboid colliders on both sides of the road, big ground collider. Camera never goes below the road. |
| 4 time presets | Sunrise, Day, Sunset (= Part 1 look), Night: sky gradient + stars/sun/moon, fog, hemisphere + sun light, exposure, PMREM environment re-bake, shadows, lamps/window emissives/neon glow, headlight intensity, fake light pools and halos. Night keeps ambient >= 0.4 so the road stays readable. |
| Map selection | New `Play -> Select map` screen: 8 cards with rendered previews (canvas art that follows the chosen time), name, tagline, description, laps/checkpoints/tunnel/bridge info, 4 time buttons, Selected badge, Play, Back. Selecting a card loads the real map in the 3D background (debounced); Play loads it if necessary and starts the countdown. Double-click on a card also plays. Selection is remembered (`usr.maps.v1`, separate from the profile). |
| Integration | Vehicles spawn on the centre line behind the start gate (valid on every map). Garage, shop, upgrades, nitro, HUD, camera, pause, `R` reset (to start), Esc all unchanged. `Vehicle.loop` flag keeps the Part 1 endless-loop behaviour available (default true; maps set it to false). |
| Memory | `MapWorld.dispose()` frees every geometry/material/texture; colliders are removed by handle. Tested with 24 consecutive switches. |
| Performance | Terrain 12–90 m grid, scenery merged per 250 m chunk or instanced, GPU-animated particles, no extra shadow casters. Draw calls 27–71, triangles 27k–280k per map (measured in tests). |

## Test results (actually run)
* `npm test`: catalog 126/126, profile 47/47, nitro 23/23, compare 49/49, release 5/5, **maps 243/243 (new)**, physics 265/267.
* The 2 physics failures (`vega` and `zip`: "fully upgraded handling turns in tighter at speed", 5.57 -> 5.61 m) are **Part 1 failures that already existed before Part 2** (marginal 0.04 m threshold of the handling upgrade); not caused or fixed by Part 2.
* The new maps test includes: config validity, circuit radius/self-distance, spawn on road, lap/checkpoint logic, all 4 presets x 8 maps, build/dispose/switch/collider leak checks, scenery-clearance checks, a pure-pursuit bot driving a full lap + all checkpoints on every map, a straight-line wall test on every map with a car and a bike, and spawning all 25 vehicles.
* `node --check` on all src/tests/scripts: clean. `npm run build`: succeeded. `npm run build:test`: succeeded.
* Browser (Chromium headless, software WebGL): boot, map screen, 8 cards, 4 time buttons, map loading on click, all time presets applied, Play -> countdown -> driving, **no console errors** — see "Browser test coverage" below for how far the run got.

## Browser test coverage (Chromium headless, software WebGL ~10 FPS)
* Full scripted run (`tests/e2e_maps.py`) reached mountain before my sandbox killed the background process (not a game error): boot, map screen, 8 cards, 4 time buttons, loading city/desert/mountain by clicking cards, all 4 presets applied on those 3 maps, Play -> drive, car accelerates, spawn on road centre: all PASS, no console errors. The complete 8-map x 4-time script was NOT run to completion.
* Separate single-map runs (select card -> pick time -> Play -> countdown -> drive 3 s -> screenshot -> check console), each with **no console errors** and the car accelerating: coastal/day, neon/night, snow/day, forest/sunrise, industrial/sunset, mountain/sunrise (plus city/night and desert/night from the full run). So every map was loaded and driven in a browser once, but only with one or two time presets each; the other combinations are covered by the Node tests (lighting values, material updates) and not visually reviewed.
* Visual review by screenshot: city, desert, mountain, coastal, snow, forest, industrial, neon. Neon night was too dark at first; ambient/road brightness were raised afterwards (re-checked once, still a dark look by design with glowing lines — please judge on your GPU).
* FPS cannot be judged here (software rendering).

## Known issues / limitations
* Road surface is physically flat. Elevation is visual (cliffs, valleys, bridges over gorges, mountains); there are no hills to drive over.
* Part 1 physics test failures (above).
* Previews are stylised canvas artwork (they follow the time preset), not live 3D renders of each map.
* Maps were visually reviewed through screenshots only on the maps listed in the final report; no GPU-performance measurement was possible here (software rendering only).
* No AI traffic or opponents; checkpoints/laps only count time and show messages (no extra rewards yet).

## Next steps
1. Run `npm ci && npm test && npm run build`, then play every map on your laptop and report visual problems.
2. Decide whether to fix the Part 1 handling-upgrade threshold (tuning, not a bug in Part 2).
3. Part 3 (done, see PROGRESS.md; Part 4 multiplayer is also implemented there).
