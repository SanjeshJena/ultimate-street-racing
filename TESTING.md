# Stage 1 testing addendum 2 (2026-11-30): env example + Rapier chunk
Package installs are still blocked in the build environment, so the production build, built-output checks (`pwa`/`deploy` dist parts), physics, maps, catalog, browser tests and real sockets were again **not run by me**. Run here after the changes: `multiplayer-ui` 39 passed (the `.env.example` failure you found is fixed by adding the root file), `multiplayer` 32, `mobile` 17, `profile` 47, `compare` 49, `nitro` 23, `touch` 28, `pwa` 23 (dist checks skipped), `deploy` 9 (dist checks skipped), `release` 5, `stage1` 36, backend 64 passed / 0 failed / 1 skipped (real Socket.IO). No browser, visual-graphics or real-device multiplayer testing has been done by me.
Your reported local results (not seen by me): build PASSED, backend 65/65, physics 267/267, maps 243/243, graphics/interpolation 36/36, multiplayer-ui failed on the missing `.env.example` (now fixed). **Please re-run on your PC after this ZIP:** `npm test`, `npm run build` (check the chunk sizes), `npm run verify:release`, `npm run test:server`, then the `pwa`/`deploy` dist checks run automatically after a build.

---

# Stage 1 testing addendum (2026-11-28)

**Environment:** Node v22.23, Linux sandbox, **package installs blocked** (no `node_modules`). Therefore these could NOT be run and are **NOT verified for Stage 1**: `npm run build`, `npm run verify:release`, `tests/catalog`, `tests/physics`, `tests/maps`, `tests/multiplayer-ui` (they import three.js / Rapier), the real Socket.IO test (skipped: no `socket.io`/`express`), every browser test (`e2e_*.py`), and anything on a GPU, phone, Railway or Vercel. The numbers in the section below this addendum are from the earlier pass and describe the *previous* tree.

| Run in this environment | Result |
| --- | --- |
| `server/tests` (7 files; 65 tests incl. new `multiclient.test.mjs`) | 64 passed, 0 failed, 1 skipped (real Socket.IO test) |
| `tests/stage1.test.mjs` (new) | 36 passed, 0 failed |
| `tests/multiplayer.test.mjs` | 32 passed, 0 failed (was 31 / 1 failed on the delivered ZIP: websocket transport bug) |
| `tests/mobile`, `profile`, `compare`, `nitro`, `touch`, `pwa`, `deploy`, `release` | 17, 47, 49, 23, 28, 23, 9, 5 passed; 0 failed (`pwa` and `deploy` skip their built-output checks) |
| `node --check` on every changed `.js` file | no syntax errors |

What the multi-client tests are: four simulated clients drive the real server handlers through an in-memory socket stand-in with a fake clock (random 5-60 ms delay, 10 % loss, reordering, a disconnect + token rejoin, a teleporting cheater). They prove the server's synchronisation logic. They are not real network traffic and say nothing about browsers.
`RemoteBodies` was tested against a fake Rapier that records calls; it proves our logic and that errors are contained, not that real collisions feel right.

**Run it yourself (needs internet, once):** `npm ci`, `npm --prefix server ci`, `npm test`, `npm run build`, `npm run verify:release`, then the two-browser-tab check in `STAGE1_REPORT.md`.

---

# Testing report: final verification pass (2026-11-11)

**Environment:** Node v22.23.4, npm 10.9.9, Linux sandbox (no GPU), Chromium headless shell via Playwright with **software WebGL (SwiftShader)**. npm registry access was available. **No real phone, tablet, GPU, Railway or Vercel deployment was used.**

All numbers below come from runs on the final tree, after a clean `rm -rf node_modules dist` and `npm ci` in both the root and `server/`. Lock files: `package-lock.json` (includes `socket.io-client`) and `server/package-lock.json`. `npm audit`: 0 vulnerabilities in both.

## 1. Summary

| Group | Passed | Failed | Skipped | Not run |
| --- | --- | --- | --- | --- |
| Frontend Node suites (`npm test`, 13 suites) | **915** | 0 | 0 | |
| Backend (`server/tests`, 6 files; executed inside `npm test`, do not add to the line above) | **60** | 0 | 0 | |
| Real Socket.IO integration test, run alone | **1** (4 of 4 runs) | 0 | 0 | |
| `npm run build` | pass | | | |
| `npm run verify:release` | pass | | | |
| Browser, mobile/touch emulation (`e2e_mobile.py`) | **33** | 0 | 0 | |
| Browser, PWA offline (`e2e_mobile.py --pwa`) | **6** | 0 | 0 | |
| Browser, smoke (`e2e_smoke.py`), best run | 46 | 0 | 0 | **about 35 checks not reached** |
| Browser, maps (`e2e_maps.py`), one capped run | 35 | 0 | 0 | **snow, forest, industrial, neon, and part of coastal not reached** |

`e2e_smoke.py` has 81 `check(` calls in the source and `e2e_maps.py` has 12 (many run in loops over maps and times); the "not reached" figures are therefore approximate.

## 2. Node suites (`npm test`), per suite
| Suite | Passed | Failed |
| --- | --- | --- |
| catalog | 126 | 0 |
| profile | 47 | 0 |
| nitro | 23 | 0 |
| compare | 49 | 0 |
| release | 5 | 0 |
| physics | 267 | 0 |
| maps | 243 | 0 |
| touch | 28 | 0 |
| mobile | 17 | 0 |
| pwa | 26 | 0 |
| deploy | 13 | 0 |
| multiplayer | 32 | 0 |
| multiplayer-ui | 39 | 0 |
| **Total** | **915** | **0** |

`pwa` and `deploy` also check `dist/`, so `npm run build` must run before `npm test` (without `dist/` those dist checks are skipped with a "SKIP dist checks" line).

## 3. Backend (`server/tests`)
| File | Tests | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- |
| handlers.test.mjs (in-memory Socket.IO stand-in) | 14 | 14 | 0 | 0 |
| integration.socketio.test.mjs (**real network**) | 1 | 1 | 0 | 0 |
| race.test.mjs | 17 | 17 | 0 | 0 |
| rooms.test.mjs | 16 | 16 | 0 | 0 |
| shared-and-health.test.mjs | 4 | 4 | 0 | 0 |
| validation.test.mjs | 8 | 8 | 0 | 0 |
| **Total** | **60** | **60** | **0** | **0** |

### Real Socket.IO test (what it proves)
`server/tests/integration.socketio.test.mjs` starts the real `createGameServer()` (Express + Socket.IO) on an OS-assigned port (`PORT=0`) and connects two real `socket.io-client` instances over WebSocket. It asserts: `/health` returns ok; room create; join of a wrong code returns `ROOM_NOT_FOUND`; join of the right code; host settings; ready; `race:start` for both, `race:go`, `race:snap` snapshots; both cars drive a 1-lap city circuit (position updates computed from the shared map maths); `race:finished` with 2 results, the first being `finished` with a time above 0. Run 4 times: pass every time, about 19.6 s each.

It also was checked that `node server/index.js` (the Railway start command) serves `/health` and accepts a create and a join from two real sockets.

**Skip behaviour (verified):** with the server dependencies removed, the runner prints `WARNING ... REAL Socket.IO test will be SKIPPED` and reports 59 passed / 1 skipped. With `CI` or `REQUIRE_REAL_SOCKETIO=1` set, the same situation makes the run fail (exit 1). The GitHub workflow sets that variable. In the final runs above nothing was skipped.

What it does **not** prove: behaviour in a browser, over the internet, behind Railway's proxy, with CORS from a real site, or with more than 2 players.

## 4. Browser tests (Chromium, software WebGL, emulation)
### e2e_mobile.py: 33 passed, 0 failed
Touch controls (7 controls present and at least 44 px; multitouch; sliding between buttons; release on lift, `touchcancel` and blur; pause/resume; swap layout), portrait pause and rotate message, desktop keyboard, graphics presets. Run against the testing build (`npm run build:test`, served on port 4174).

### e2e_mobile.py --pwa: 6 passed, 0 failed (after a test-timeout fix; first attempts failed)
Service worker active and controlling, one versioned cache with 13 entries, manifest reachable, **offline reload shows the main menu**, no page errors.

**The first three attempts failed** with `Page.reload: Timeout 30000ms exceeded`. Diagnosis:
- The service worker itself was healthy (active, controlling, 13/13 files cached by about 11 s).
- Control experiment: with the service worker **blocked**, the first reload still took 25 s (about 9 s once warm). With it allowed: 21 s and 29.5 s. So the slowness is the game's own startup under software-rendered WebGL in this sandbox, landing right on the test's 30 s default.
- The reload timeouts inside the PWA branch of the test were raised to 120 s. No assertion was changed. Result: 6/6.
- Limitation: this means the failure was environmental, shown by the control experiment, but the original PWA test has not been run on a machine with a GPU.

### e2e_smoke.py (garage, shop, upgrades, compare, race): partial, 0 failures observed
| Run | Result |
| --- | --- |
| 1 | 41 passed, **1 failed**: "menu button 'Play' present". Cause: stale selector. `has-text('Play')` is a substring match and Part 4 added a "Play online" button, so it matched 2 buttons. The single-player Play button exists. Selector made exact (`text-is`). |
| 2 | 46 passed, 0 failed, then the script **crashed** (a 90 s wait for the race to start timed out; map load is very slow under software WebGL). Not an assertion failure. |
| 3 | Race-start timeout raised to 240 s. Stopped manually at about 250 s with 42 passed, 0 failed (a headless renderer was at about 96 % CPU: busy, not deadlocked). |

Verified across runs 2 and 3: menu buttons, profile, rename, settings, shop (15 cars, owned counts), purchase of a motorcycle with the bike collider, garage default customisation, compare tables. **Not reached:** the in-race checks and everything after them. I did not keep retrying: the script is long and CPU-bound here. It should be run to completion on a faster machine.

### e2e_maps.py: partial, 35 passed, 0 failed
One run with a hard 5-minute cap. Reached city, desert, mountain and part of coastal (card selected, time-of-day presets, car spawns on the road centre). **Not reached:** the rest of coastal, snow, forest, industrial, neon. Screenshots were produced but not visually reviewed.

## 5. Failures found in this pass and how they were resolved
| Failure | Cause | Resolution |
| --- | --- | --- |
| Real Socket.IO test: `fetch failed (bad port)` | `PORT=0` clamped to 1 in `server/src/config.js` | Server fixed (0 = OS-assigned) + regression test |
| physics: vega and zip "fully upgraded handling turns in tighter" | Test measured 1 s of full lock; cars had already hit the barrier (about 5.65 m for nearly all vehicles), so the metric saturated. Handling upgrade works: about +8 % at 0.6 s for all 25 vehicles | **Test** changed (0.6 s, no-wall-contact asserted, >= +5 %). Game physics unchanged |
| deploy: "no localhost URLs in the production build" | `socket.io-client` contains the word "localhost" as a default hostname | Check narrowed to URL-shaped strings; verified it still catches `http://localhost:3001` |
| smoke: "menu button 'Play' present" | Selector ambiguity after "Play online" was added | Selector made exact |
| PWA e2e: reload timeout | Slow page load in software WebGL (see above) | Timeouts raised |
| npm audit: 4 advisories on the server | `express` 4.21.2 transitive deps | `express` 4.22.3; 0 vulnerabilities |

`src/` (all game, map, vehicle, touch, PWA and networking code) and `public/` are byte-identical to the uploaded ZIP; only `server/src/config.js` changed in application code.

## 6. NOT tested
- Online multiplayer in a browser (two tabs/devices), remote-car rendering, `Game.js` multiplayer hooks at runtime.
- Any deployment (Railway, Vercel), the GitHub Actions workflow, CORS from a real site, behaviour on mobile networks.
- Real Android/iOS devices, real-GPU frame rates, iOS Safari audio unlock, safe areas, PWA install prompts.
- The unreached parts of `e2e_smoke.py` and `e2e_maps.py` (section 4).

## 7. Run it yourself
```
npm ci && npm --prefix server ci
npm run build && npm run verify:release     # build first: pwa/deploy tests also check dist/
npm test                                    # frontend + backend (includes the real Socket.IO test)
REQUIRE_REAL_SOCKETIO=1 npm run test:server # backend only; fails instead of skipping if deps are missing

# browser tests (need: pip install playwright && playwright install chromium)
npm run build:test && npm run preview:test  # port 4174, then in another terminal:
python tests/e2e_mobile.py
python tests/e2e_smoke.py http://localhost:4174/
python tests/e2e_maps.py shots
npm run build && npm run preview            # port 4173, then:
python tests/e2e_mobile.py --pwa
```
