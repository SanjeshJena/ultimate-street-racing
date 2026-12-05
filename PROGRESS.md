# PROGRESS.md: Stage 1 checkpoint (bug fixing, multiplayer stabilisation, graphics upgrade)

**Read `STAGE1_REPORT.md` first.** It lists what changed, what was tested, and, just as important, what could NOT be tested in the environment this stage was built in (no package installs: no three.js, Rapier, Vite, Express or socket.io, so no build, no rendering, no real sockets). Stages 2-4 (driving physics, career mode, final polish) have **not** been started. Older notes follow unchanged below.

---

# PROGRESS.md — Ultimate Street Racing V2, Part 3 (Mobile, Touch, PWA)

Part 1 notes: `PROGRESS_PART1.md`. Part 2 notes: `PROGRESS_PART2.md`. Both parts are fully preserved. Part 4 (online multiplayer) is implemented and verified at the Node level (real sockets on localhost): see the "Part 4" section at the end. Latest verification pass: 2026-11-11, details in `TESTING.md`.

## Completed in Part 3
| Area | What was done |
| --- | --- |
| Touch controls | `src/ui/TouchControls.js` + `src/core/touchState.js`. Left, right, GAS, BRAKE/reverse, NITRO, DRIFT (handbrake), pause, plus a reset-car button. Merged into `Input`, so physics is unchanged. Hold + multitouch + sliding between buttons; released on up/cancel/lost capture/blur/hide/orientation/pause/HUD hide. Page scroll/zoom/long-press blocked on the controls. Nitro button dims when no kit is installed. |
| Layout customisation | Settings → Touch controls: Auto/On/Off, size 70–140 %, opacity, swap sides. |
| Landscape + HUD | Compact touch HUD (stats top-left, gauge and nitro meter top, controls bottom). Wider FOV on narrow windows. Orientation/resize handling (rAF-debounced, iOS delayed resize). Portrait on touch during a race pauses and shows a rotate message. |
| Responsive UI | `src/styles/mobile.css`: landscape phones, portrait bottom sheets, tablets, safe areas, dvh, 48 px touch targets, no sticky hover. Main menu, garage, vehicle selection (fixed overlapping cards on short screens), map/time selection, settings, pause, HUD. |
| Graphics | `src/game/quality.js` Low/Medium/High: pixel ratio (phone caps), shadow map size + range, particle amount, anisotropy (next map load), MSAA off on dpr ≥ 2 phones. Phones start on Medium (Low on weak devices); desktop default stays High. |
| PWA | manifest, 6 PNG icons + SVG, content-hash versioned service worker generated at build, update banner, old caches deleted, bounded runtime cache, no interception of cross-origin/POST. |
| Deployment | `vercel.json`, GitHub Actions CI, `.gitattributes`, `DEPLOYMENT.md`. Not deployed. |
| Tests | New: touch (28), mobile (17), pwa (26), deploy (13), `tests/e2e_mobile.py` (33 + 6 PWA). |

## Test status (latest run, 2026-11-11, final tree; full details in TESTING.md)
| Check | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Frontend Node suites (`npm test`, 13 suites) | 915 | 0 | 0 |
| Backend tests (`server/tests`, run inside `npm test`; includes the real Socket.IO test) | 60 | 0 | 0 |
| Real Socket.IO integration test, run on its own (2 real `socket.io-client` connections) | 1 (4 of 4 runs) | 0 | 0 |
| `npm run build` / `npm run verify:release` | pass / pass | | |
| Clean `npm ci` in root and `server/` | both exit 0, 0 npm-audit vulnerabilities | | |
| Browser, mobile/touch (`e2e_mobile.py`, Chromium emulation) | 33 | 0 | 0 |
| Browser, PWA + offline (`e2e_mobile.py --pwa`) | 6 | 0 | 0 |
| Browser, smoke (`e2e_smoke.py`) | 46 reached | 0 | rest NOT RUN (see below) |
| Browser, maps (`e2e_maps.py`) | 35 reached | 0 | rest NOT RUN (see below) |

The earlier "2 pre-existing Part 1 physics failures" are resolved: the test measured after the car had already hit the road barrier (see TESTING.md). Game physics were not changed.

## Part 4: online multiplayer
**Implemented:** rooms with 6-character codes (2-8 players, ready, host start, host map/time/laps, kick, leave, host reassignment, reconnect within 30 s, idle-room cleanup); `server/` backend (Node.js + Express + Socket.IO) with server-owned countdown, race clock, lap/checkpoint tracking, anti-cheat plausibility checks and results; `src/net/` client (NetClient, MultiplayerController, RemoteCars, snapshot interpolation); lobby/results screens, in-race leaderboard, connection indicator; Railway config (`server/railway.json`, `/health`); `VITE_MULTIPLAYER_URL` for Vercel; Windows launcher `run-multiplayer.bat`.

**Verified (evidence in TESTING.md):**
- Real network test `server/tests/integration.socketio.test.mjs`: the real Express + Socket.IO server on an OS-assigned port and two real `socket.io-client` connections create/join a room (including the "room not found" error), set map/laps, ready up, start a race, receive the countdown (`race:start`, `race:go`) and snapshots, drive a 1-lap city circuit, and receive `race:finished` with 2 results. Passed in every run.
- Real `node server/index.js` smoke: `/health`, create room, join room over two sockets.
- Logic, in-memory socket layer, client networking with a scripted fake socket, lobby rendering in a minimal DOM stand-in.

**NOT verified:**
1. Online multiplayer in a real browser (two tabs/devices playing a race). The browser tests never open a multiplayer room.
2. WebGL rendering of remote cars and the `Game.js` multiplayer hooks at runtime.
3. Any deployment: no Railway or Vercel instance was created, and the GitHub Actions workflow has never run. Nothing here proves it works over the internet, with CORS from a real site, or on mobile networks.
4. Real phones/tablets (iOS Safari audio unlock, safe areas, PWA install, touch feel) and real-GPU frame rates.
5. The remainder of `e2e_smoke.py` and `e2e_maps.py` (see below).

**Known limitations:** cars do not collide with each other; no coins/XP for online races; other players' cars appear only once the race starts; reloading mid-race resumes on a best-effort basis (the server respawns you at your last checkpoint); the production bundle's main chunk is about 5.3 MB (1.9 MB gzip; Vite warns about chunk size).

## Fixes in the final verification pass
- `server/src/config.js`: `PORT=0` was clamped to 1, which broke "pick a free port" and made the real Socket.IO test unable to connect. Fixed (0 = OS-assigned), regression test added.
- `tests/physics.test.mjs`: handling-upgrade check now measures before wall contact (0.6 s, asserted no impact, needs >= +5%; measured about +8%). Previously saturated at the barrier.
- `tests/deploy.test.mjs`: the dist check for localhost now matches URL-shaped strings (the bare word appears inside socket.io-client).
- `tests/e2e_smoke.py`: menu button selector made exact (Part 4's "Play online" button made `has-text('Play')` match two buttons); race-start waits raised to 240 s.
- `tests/e2e_mobile.py`: PWA reload timeouts raised to 120 s (page load takes 20-30 s under software WebGL).
- `express` 4.21.2 -> 4.22.3 (clears 4 npm-audit advisories); root and server lock files created/regenerated; Vercel and CI use `npm ci`; CI sets `REQUIRE_REAL_SOCKETIO=1` so the real test cannot be skipped there.

## Known limitations / next steps
1. Finish the browser runs that did not complete here (smoke beyond check ~46, maps for snow/forest/industrial/neon) on a machine with a GPU or more CPU time.
2. Play a real two-device online race (e.g. a phone and a PC on the same Wi-Fi via `npm run dev:lan` and `npm run server`) before deploying.
3. Deploy server to Railway and the site to Vercel, then re-check `/health`, CORS and offline behaviour there.
4. Test on a real Android phone and an iPhone/iPad.
5. Fullscreen/orientation lock works only where the browser allows it (not iPhone Safari; use Add to Home Screen). Portrait menus are usable but the race is landscape-only by design.
