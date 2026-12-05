# Stage 1 report: bug fixing, multiplayer stabilisation, graphics upgrade

Checkpoint of **Ultimate Street Racing v2** (version `2.3.0-stage1`). Stages 2, 3 and 4 have **not** been started, as required.

## Results reported by you, and what I changed after them
Your own run on your PC (I did not see these runs; numbers are as you reported them): production build PASSED, backend 65/65, physics 267/267, maps 243/243, graphics/interpolation 36/36, and one failure: `multiplayer-ui.test.mjs` (`ENOENT: .env.example`).
- **Cause:** the test reads a root `.env.example` (README also lists it next to `vite.config.js`) but that file was missing from the project ZIP. The frontend genuinely needs one: it documents `VITE_MULTIPLAYER_URL`. **Fix:** added a root `.env.example` with a commented-out placeholder (`https://your-multiplayer-server.up.railway.app`), no secrets. The test was not changed. Here the suite now passes 39/39.
- **Bundle (5.28 MB warning):** about 4.3 MB of it is the Rapier physics engine with its WebAssembly embedded as text. `Game.js` now loads Rapier with a dynamic `import()` during start-up, so it becomes its own chunk and the game's own code is much smaller. `chunkSizeWarningLimit` is 4600 (just above the Rapier chunk) so the warning still fires if the game's own chunk grows. **I could not run the build, so the new chunk sizes are unmeasured and the change is untested in a browser.** The service worker precaches every built file, so the new chunk is included automatically. Please run `npm run build`, check the chunk sizes, and open the game once.
- I did not add a bundler-specific manual chunk config: I cannot verify Vite 8's option names without running a build.

## Read this first: what could not be tested
This stage was built in an environment where package installs were blocked. `three`, `@dimforge/rapier3d-compat`, `vite`, `express`, `socket.io` and `socket.io-client` were **not installed**, so I could not:
- build the game (`npm run build`) or run `verify:release`;
- render anything, so **no graphics change has been looked at**, in a browser or otherwise;
- run the Rapier physics tests, the map tests, the multiplayer-UI tests, or any browser (Playwright) test;
- connect real browsers or real sockets to the server.

Everything that is pure logic WAS tested in Node (results in `TESTING.md`). Everything that touches the GPU, Rapier, or real networking is **written carefully and syntax-checked, but unverified**. Treat Stage 1 as "code complete, verification pending on a machine with internet". Please run the checks at the bottom before you rely on it.

## Fresh-extraction check (done)
The checkpoint ZIP was extracted into a new `mktemp -d` folder and every runnable suite was run from there: server 64 passed / 0 failed / 1 skipped (real Socket.IO test); `stage1` 36, `multiplayer` 32, `mobile` 17, `profile` 47, `compare` 49, `nitro` 23, `touch` 28, `pwa` 23, `deploy` 9, `release` 5, all 0 failed. The suites that need three.js / Rapier / a browser were not run (see above).

## What I found and fixed

| # | Problem | Fix | Verified |
|---|---|---|---|
| 1 | **Multiplayer used HTTP long-polling only** (`transports: ['polling']`). Position updates every ~60 ms over long-polling arrive late and bunched. Main cause of remote-car stutter. The project's own test `socket options: websocket + polling fallback` already failed because of it. | WebSocket first, polling as fallback. | Test now passes (Node, fake socket). Real WebSocket connection NOT tested. |
| 2 | Remote car timing included every packet's network jitter. | Clients send their own sample time `ct`; the server rebuilds an evenly spaced timeline per car and sends each row with an `age`. Spacing varies < 3 ms under 8-38 ms delay jitter (before: ~30 ms). | Node tests (server + simulated clients). |
| 3 | Clock estimate lurched on every lucky packet (periodic hitches); one multi-second stall could drag it. | New `ClockSync` glides, rejects single stalls, measures jitter. | Node tests. |
| 4 | Fixed 110 ms render delay: too short on bad networks, too long on good ones. | Adaptive 80-400 ms from measured jitter, changing at most 5 % of real time. | Node tests (the delay logic). |
| 5 | Bunched packets overwrote each other (only the newest state per car was sent). | Up to 5 pending states per car are forwarded per snapshot. | Node test (4 clients, 10 % loss, reordering). |
| 6 | Cars that stopped receiving packets "drove" in place. | Velocity zeroed when held. Small corrections are blended out over ~120 ms (`ErrorSmoother`); steady motion adds no lag. | Node tests. |
| 7 | Countdown could end after the server's GO. | Client listens to `race:go`. | Code only. |
| 8 | **Cars could not touch each other.** | `src/net/RemoteBodies.js`: remote cars are kinematic Rapier bodies following where their owner's car is drawn. Your car bounces off them; the owner's machine stays authoritative about its own car. Off-switch: `REMOTE_COLLISIONS` in `src/net/config.js`. Any Rapier error turns it off automatically. | Logic only, against a FAKE Rapier. **Never run against real Rapier. How it feels is unknown.** |
| 9 | **Blurry graphics.** Renderer capped at 1.5x pixels (Medium 1x, Low 0.75x): on a 2x laptop/retina screen even High drew at 75 % of native. All procedural textures were small canvases. | Caps are now Low 1 / Medium 1.5 / High 2 / Ultra 2.5 (phones lower). Textures are generated 1x / 1x / 1.5x / 2x larger. | Preset maths tested. **Not looked at on screen.** |
| 10 | Shadow edges crawl while driving (shadow camera followed the car in arbitrary steps). | Shadow camera moves in whole texels (`shadowSnap.js`). | Maths tested. Not seen on screen. |

## New features
- **Ultra** preset (4096 shadows, 16x anisotropy, 2x textures, 512 reflection map, supersampling of 1x screens). Phones get a reduced version.
- Preset table: pixel-ratio cap 1 / 1.5 / 2 / 2.5; shadows 512 / 1024 / 2048 / 4096 (phones max 512 / 1024 / 2048 / 2048); anisotropy 2 / 4 / 8 / 16; reflection size 64 / 128 / 256 / 512.
- **Auto resolution** (Settings, on by default): while racing, if FPS stays under 45 the resolution drops in 10 % steps (floor 60 %) and rises again slowly; it backs off if raising keeps failing.
- Changing the preset in a menu rebuilds the current map so the new textures apply (never during a race).

## Stage 1 checklist, honestly
| Item | Status |
|---|---|
| Inspect the entire project | Partly. Read in detail: multiplayer client and server, `Game.js`, `Vehicle.js`, quality/settings, textures, parts of `MapWorld`. **Not** read in depth: car/bike models, audio, most UI screens and CSS, map themes. |
| Fix bugs / broken functionality | One real bug found by tests (#1) plus the problems above. I cannot claim to have found everything: the game was never run. |
| Fix multiplayer connection + sync; remove remote jitter | Logic fixed and tested in Node. **"Eliminated" is not proven**: it needs two real browsers. |
| Vehicle sync + collision | Sync improved. Car-vs-car collision added, unverified. Car-vs-wall physics unchanged (belongs to Stage 2). |
| Blur, textures, lighting, shadows, reflections, anti-aliasing | Blur cause fixed, textures sharper, shadows stable/larger, reflections sharper. **Lighting was not changed. Anti-aliasing was not changed** (still MSAA chosen at start-up; Ultra supersamples instead). No FXAA/SMAA, no new texture maps. |
| Renderer quality + performance | Auto resolution added. **Not done:** splitting the 5.3 MB main bundle (I could not run the build to check a config change). |
| Low / Medium / High / Ultra | Done. |
| Laptops + mobile | Mobile caps and auto resolution added. No real-device or frame-rate measurement. |
| Test frontend, backend, multiplayer with multiple clients | Backend: 64 pass (1 skipped: the real Socket.IO test). Multiple clients: **simulated** (4 clients, in-memory sockets, fake clock) only. **No real multi-client test.** |

## Please run these on your PC (Windows, VS Code)
1. Open a terminal in the project folder: `npm ci`, then `npm --prefix server ci`.
2. `npm test` (should pass everything; the real Socket.IO test now runs). Then `npm run build`.
3. Start both: `run-multiplayer.bat` (or `npm run server` in one terminal and `npm run dev` in another).
4. Open the game in **two browser windows** side by side, create a room in one, join with the code in the other, start the race. Watch the other window's car: it should move smoothly. Drive into it: it should act like a solid car.
5. In Settings, try Low / Medium / High / Ultra and compare sharpness; tell me the FPS you see.
6. Anything odd (a crash, cars passing through each other, cars stuck together, a blank screen): copy the browser console text (F12) to me.

If you want me to run those checks myself, change the account's network settings to allow package installs and start a new chat with this ZIP: then I can build, run the full suite and drive the game with a real browser.

## Files changed
`src/net/` (`NetClient`, `interpolation`, `RemoteCars`, `RemoteBodies` new, `MultiplayerController`, `config`), `src/game/` (`Game`, `quality`, `Vehicle` one export, `adaptiveRes` new, `shadowSnap` new), `src/maps/mapTextures.js`, `src/core/Settings.js`, `src/ui/UI.js`, `index.html`, `server/src/` (`raceManager`, `validation`, `config`), tests (`stage1.test.mjs` and `multiclient.test.mjs` new; `race`, `mobile`, `e2e_*` updated), docs. The original ZIP you sent was not modified.
