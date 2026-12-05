# Changelog

## 2.3.0-stage1 (Stage 1: bug fixing, multiplayer stabilisation, graphics upgrade)
Verification status of every item is in `STAGE1_REPORT.md`. Short version: the server and all pure-logic code were tested in Node; nothing that needs three.js, Rapier, Vite, a GPU or real sockets could be run in the environment this stage was built in (package installs were blocked), so rendering, real-network play and the production build are NOT verified.
### Fixed
- **Multiplayer used HTTP long-polling only** (`transports: ['polling']` in `NetClient`). Position updates at 15-20 per second over long-polling arrive late and in bunches, which is the main cause of remote cars stuttering. The client now connects with WebSocket first and falls back to polling. This also fixes the one failing test that existed in the delivered project (`socket options: websocket + polling fallback`).
- Remote-car clock estimate (`ClockSync`) lurched every time one fast packet arrived (periodic hitches). It now glides, ignores single multi-second stalls, and measures network jitter.
- Remote cars that stopped receiving packets kept "driving" in place (velocity stayed non-zero while the position was held). Velocity is now zeroed when a car is held.
- The race countdown could end later than the server's GO (message latency). The client now also listens to the server's `race:go`.
### Changed (multiplayer)
- Server timeline: clients send `ct` (their own clock when the state was sampled). The server rebuilds an evenly spaced timeline per car and sends each row with an `age`; network jitter no longer reaches the remote car. Old clients without `ct` still work.
- Snapshot rows are now `[id,x,y,z,yaw,vx,vz,steer,flags,age]`. Every accepted state is forwarded (up to 5 per car per snapshot) so bunched-up packets lose no samples.
- Rates: clients send 20 updates/s (was 16), server broadcasts 20/s (was 15), server accepts up to 50/s per client (was 33).
- Render delay is adaptive (80-400 ms, from measured jitter, changing by at most 5 % of real time) instead of a fixed 110 ms.
- Small sudden corrections of remote cars are blended out over ~120 ms (`ErrorSmoother`); steady motion adds no lag; respawn-size jumps snap.
- **Remote cars are now solid** (`src/net/RemoteBodies.js`): kinematic Rapier bodies follow where each owner's car is drawn, so you can bump into other players. Never run against real Rapier here. Switch off with `REMOTE_COLLISIONS = false` in `src/net/config.js`; any Rapier error disables it automatically.
### Changed (graphics)
- **Why it was blurry:** the renderer was capped at 1.5x pixels (Medium 1x, Low 0.75x), so on 2x screens even High drew at 75 % of native resolution; all procedural textures were small canvases.
- New preset **Ultra**. Pixel-ratio caps: Low 1 / Medium 1.5 / High 2 / Ultra 2.5 (Ultra also supersamples 1x screens at 1.5). Phones are capped lower (0.75 / 1 / 1.5 / 2).
- Texture sharpness: map textures are generated 1x / 1x / 1.5x / 2x larger per preset; anisotropy 2 / 4 / 8 / 16; reflection (PMREM) size 64 / 128 / 256 / 512; shadow maps 512 / 1024 / 2048 / 4096 (phones: max 512 / 1024 / 2048 / 2048).
- Changing the preset in a menu rebuilds the current map so textures match (never mid-race).
- Shadow camera moves only in whole shadow texels (no shadow edge crawling while driving).
- **Auto resolution** (Settings, on by default): while racing, resolution drops in 10 % steps (floor 60 %) if FPS stays under 45 and rises again slowly; backs off if raising keeps failing.
### Added / fixed after first Stage 1 test run
- Root `.env.example` (placeholder for `VITE_MULTIPLAYER_URL`, no secrets); it was missing and made `multiplayer-ui.test.mjs` fail.
- Rapier (physics + embedded wasm, ~4.3 MB) is loaded with a dynamic import as its own chunk; warning limit set to 4600 kB. Not built/measured by the author.
### Tests
- New `tests/stage1.test.mjs` (36 checks) and `server/tests/multiclient.test.mjs` (4 simulated clients, jitter, loss, reconnect, cheater). Updated `race.test.mjs`, `mobile.test.mjs`, `e2e_smoke.py`, `e2e_mobile.py` for the new presets and row format.

## 2.2.0-multiplayer (final verification pass)
### Fixed
- Server: `PORT=0` was clamped to port 1 (so "pick a free port" never worked and the real Socket.IO test could not connect). `PORT=0` now means an OS-assigned port; regression test added.
- `tests/physics.test.mjs`: the "fully upgraded handling turns in tighter at speed" check measured 1 s of full lock, by which time every car had hit the road barrier, so it could not show any upgrade effect. It now measures 0.6 s (no wall contact asserted) and needs a >= 5 % gain. Game physics were NOT changed.
- Server dependency: `express` 4.21.2 -> 4.22.3 (clears 4 npm-audit advisories: body-parser, path-to-regexp, qs).
### Added / changed
- Root `package-lock.json` regenerated (includes `socket.io-client`); `server/package-lock.json` created. `npm ci` works in both. Vercel install command and CI use `npm ci` again.
- The real Socket.IO test fails (instead of skipping) when `CI` or `REQUIRE_REAL_SOCKETIO=1` is set and dependencies are missing; `server/tests/run.mjs` prints a warning when it would skip.

## 2.2.0-multiplayer
### Added
- Online multiplayer for 2-8 players with private rooms (6-character codes): create / join, ready, host start, host settings (map, time of day, laps), kick, leave, host reassignment, reconnection, room cleanup.
- Backend `server/` (Node.js + Express + Socket.IO): server-owned countdown, race clock, lap/checkpoint tracking, anti-cheat plausibility checks, results; `/health`; Railway config.
- Frontend `src/net/` (NetClient, MultiplayerController, RemoteCars, snapshot interpolation), lobby / results screens, in-race leaderboard, connection indicator, name tags.
- Shared pure race maths (`src/maps/raceMath.js`), `scripts/sync-shared.mjs`, `run-multiplayer.bat`, `.env.example` files, new test suites (`multiplayer`, `multiplayer-ui`, `server/tests`).
### Changed
- `Game.js`: multiplayer hooks (grid start, server clock, respawn through the server, pause does not stop an online race). Single-player paths are unchanged.
- `package.json`: `socket.io-client` dependency (loaded on demand), scripts `dev:lan`, `server`, `sync:shared`, `test:server`.

## 2.1.0-mobile
### Added
- On-screen touch controls (left, right, gas, brake, nitro, handbrake, pause, reset) with multitouch; size/opacity/swap-sides settings; touch HUD layout; rotate-device message.
- Responsive layouts for phones (landscape, portrait bottom sheets), tablets and desktop; safe-area and dvh support.
- Graphics presets with phone-aware defaults (`src/game/quality.js`).
- PWA: manifest, icons, versioned service worker, update banner, offline app shell.
- Vercel config, GitHub Actions workflow, DEPLOYMENT.md; new test suites (touch, mobile, pwa, deploy) and `tests/e2e_mobile.py`.
### Changed
- Low quality uses a 512 px shadow map (was 1024). Narrow windows (< 3:2) get a slightly wider field of view.
- Fullscreen toggle in Settings.

## 2.0.0-part1
### Added
- 15-car and 10-motorcycle catalogue, vehicle factory and procedural models (cars: 11 body styles; motorcycles: 8 kinds with rider and lean).
- Profile v2 with non-destructive Stage 1 save migration, purchases, per-vehicle customization and upgrades.
- Garage with **Cars / Motorcycles tabs**; tabs for Paint, Wheels, Body, Livery, Lights, Upgrades, Compare.
- **Vehicle comparison** (garage tab and shop checkbox); `src/game/performance.js` estimates match the Stage 1 measured 0-100 and top speeds (3.65 s/234, 3.17/243, 3.87/223 km/h).
- **Racing stripes** (twin, wide, side), **decals** (roundel, chequered, flames) and **livery colour**.
- **Handling upgrade** (steering response, high-speed steering angle, grip) and **Nitro upgrade** with Shift key, tank, HUD meter, recharge, flames, FOV/shake and sound.
- Install hardening (`.npmrc`, pinned versions, `scripts/check-env.mjs`).
- Test suites: catalog, profile, nitro, compare, release, physics; Playwright smoke test.
- `npm run build:test`, `npm run verify:release`.
### Changed
- `Game.js`: removed the redundant `if (st !== 'paused' || true)`; the camera is deliberately updated every frame, with dt = 0 while paused (documented in a comment).
- Testing tools moved out of `Profile` into `src/dev/testTools.js`, compiled in only for dev/testing builds (`__TEST_TOOLS__` flag); `window.__game` is gated the same way.
- Stock behaviour is bit-identical to Stage 1 (steerResp 1, no nitro).
- README rewritten for V2.
### Not done in Part 1
- Dedicated motorcycle physics, economy rebalance, and everything in Part 2+.
