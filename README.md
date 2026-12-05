# Ultimate Street Racing — V2 (Part 1 + Part 2 + Mobile/PWA + Online multiplayer)

A 3D street-racing game for the browser, built with **Three.js**, **Rapier physics**, plain JavaScript and Vite. All vehicles, textures, sky and audio are generated procedurally: there are no external assets to download.

**Status: Part 3 (mobile, touch controls, PWA, deployment preparation).** The game is **not deployed anywhere yet**; `DEPLOYMENT.md` explains how to put it on one public Vercel link. See `PROGRESS.md` for what is verified and `TESTING.md` for the exact test report, including what could NOT be tested (real phones).

## Play it on a phone or tablet (after deployment)
1. Open your public link (see `DEPLOYMENT.md`) in Chrome (Android) or Safari (iPhone/iPad), in **landscape**.
2. Optional but recommended: install it. **Android/Chrome:** menu ⋮ → *Install app*. **iPhone/iPad Safari:** Share → *Add to Home Screen*. It then opens full screen like an app and loads its files from the device cache (single-player works without internet; online multiplayer always needs a connection to the multiplayer server).
3. Touch controls appear automatically on touch devices: steering (left/right), **GAS**, **BRAKE**, **NITRO**, **DRIFT** (handbrake), plus pause and reset-car buttons. Hold buttons with several fingers at once. *Settings → Touch controls* lets you resize, fade or mirror the layout, and *Graphics quality* offers Low / Medium / High / Ultra (phones start on Medium, weaker phones on Low; Ultra needs a good GPU). *Auto resolution* lowers sharpness only while the frame rate is low.

## Install and run on your PC (Windows 11, Node.js 24.19.0, VS Code)

1. Install **Node.js 24.19.0** (or any 20.19+ / 22.12+ / 24.x release) from <https://nodejs.org/>. Check with `node -v` in a new terminal.
2. Install **VS Code** from <https://code.visualstudio.com/>. Unzip `ultimate-street-racing-v2-part1.zip`, then `File > Open Folder` and choose the `ultimate-street-racing-v2` folder.
3. Open the terminal (`Ctrl+` `` ` ``) and run:

   ```
   npm install
   npm test
   npm run dev
   ```

   Both `package-lock.json` (root) and `server/package-lock.json` are included, so `npm ci` (clean, exact install) works in both folders; for online multiplayer also run `npm --prefix server ci`. The game opens at <http://localhost:5173/>.
4. Shortcut: double-click `run.bat` (installs once, then starts the dev server). In VS Code, `Ctrl+Shift+B` runs the "Run game" task.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with testing tools (see below) |
| `npm run build` | **Release** build in `dist/` (no testing tools) |
| `npm run verify:release` | After `build`: fails if testing tools/debug hooks are in `dist/` |
| `npm run preview` | Serves `dist/` at <http://localhost:4173/> |
| `npm run build:test` / `npm run preview:test` | Testing build in `dist-test/` at <http://localhost:4174/> (for the browser smoke test) |
| `npm test` | All Node test suites (catalog, profile, nitro, compare, release, physics, maps, touch, mobile, pwa, deploy) |
| `python tests/e2e_mobile.py` | Browser test of touch controls / desktop keyboard (needs the testing build running; `--pwa` mode needs `npm run build && npm run preview`) |

Pages must be served over HTTP; opening `index.html` from disk does not work.

## Part 2: maps and time of day
`Play` opens the map selection screen: pick one of 8 maps and one of 4 times (Sunrise / Day / Sunset / Night), then press **Play**.
Laps and checkpoints are shown in the HUD. See `PROGRESS.md` for details and `src/maps/` for the code
(`mapData.js` layouts, `lighting.js` time presets, `MapWorld.js` builder, `themes.js` scenery, `terrain.js`).
Browser test: `npm run build:test`, `npm run preview:test`, then `python tests/e2e_maps.py shots` (needs Playwright).

## Controls

**Touch:** on-screen buttons (see above). **Keyboard** (unchanged):

| Key | Action |
| --- | --- |
| `W` / `Up` | Accelerate |
| `S` / `Down` | Brake, then reverse |
| `A` `D` / `Left` `Right` | Steer |
| `Space` | Handbrake |
| `Shift` | **Nitro** (needs the Nitro upgrade) |
| `R` | Reset to the start line (also refills nitro) |
| `Esc` | Pause / resume |

## Features in Part 1

- **25 vehicles:** 15 cars (11 body styles) and 10 motorcycles (8 kinds), each with its own stats, price and class. Vega GT is free; the rest are bought with coins.
- **Vehicle selection (shop):** Cars / Motorcycles tabs, 3D preview, buy/select, "owned only" filter, and an optional comparison against your selected vehicle.
- **Garage:** **Cars / Motorcycles tabs**, previous/next within the tab, and tabs for Paint (14 colours + custom picker, 5 finishes), Wheels (4 styles, 6 rim colours), Body (cars: window tint, spoiler), **Livery** (racing stripes, decals, livery colour), Lights (underglow), Upgrades, and **Compare**.
- **Racing stripes:** twin, wide centre, side (cars only). Cars: over hood, roof and boot. Motorcycles: over the tank (front shield and floor on scooters).
- **Decals:** race-number roundel, chequered band, flames, in any of 6 livery colours.
- **Upgrades (5 levels each):** engine, gearbox, tyres, brakes, weight reduction, **handling** (steering response, less high-speed understeer, slightly more grip) and **nitro**.
- **Nitro:** level 1 installs the kit. `Shift` boosts engine force (+30% to +62%) and top-speed limit (+6% to +12%); tank 3.0–6.2 s; recharges after 1 s (about 8 s to 4 s for an empty tank at level 1–5); an emptied tank must refill to 15% before re-firing. HUD meter (shown only when installed), exhaust flames, wider field of view, camera rumble, whoosh sound. Cannot fire while braking or reversing.
- **Comparison:** 9 rows (performance index, top speed, 0–100 km/h, 100–0 braking distance, grip, steering, weight, nitro, price) calculated from the same equations the physics uses; upgrades on owned vehicles are included.
- **Profile and saves:** coins, XP, owned vehicles, selected vehicle, customization and upgrades are saved in the browser (`usr.profile.v2`). A Stage 1 save (`usr.profile.v1`) is migrated without being modified.
- Stage 1 content is kept: menu, 3D city loop, Rapier driving, chase camera, HUD, pause, settings, coins/XP.

## Testing tools (development only)

"+50,000 coins" and "Unlock all vehicles" appear in **Settings** only in the dev server and the testing build. The release build (`npm run build`) does not contain them; `npm run verify:release` checks this.

## Project structure

```
index.html, vite.config.js, package.json, .env.example
src/main.js              entry point
src/net/                 NEW multiplayer client: NetClient (socket.io-client), MultiplayerController, RemoteCars, interpolation, config
src/ui/MultiplayerScreen.js, src/styles/multiplayer.css   NEW lobby / results menus and in-race leaderboard
src/maps/raceMath.js     NEW pure grid / respawn / progress maths shared with the server
server/                  NEW multiplayer backend (Node.js + Express + Socket.IO), deployed separately on Railway
  index.js, package.json, railway.json, .env.example
  src/config.js  validation.js  roomManager.js  playerManager.js  raceManager.js  socketHandlers.js  server.js  (+ shared/ = copies of pure game files)
  tests/                 backend tests (node --test)
run-multiplayer.bat      Windows: starts the backend and the game together for local testing
src/core/                Input, Audio, Settings, Profile (saves), Storage
src/game/                Game, Vehicle (physics), nitro.js, performance.js, compare.js, parts.js (customization/upgrades),
                         vehicles.js (catalogue), CarModel, MotorcycleModel, decals.js, WheelBuilder, World, Sky, ChaseCamera, Effects
src/ui/                  UI (HUD), GarageScreen, VehicleScreen, CompareView
src/dev/testTools.js     development-only helpers (not in release builds)
tests/                   Node suites + tests/e2e_smoke.py (Playwright)
scripts/                 check-env.mjs, verify-release.mjs, sync-shared.mjs
```

## Online multiplayer (2–8 players, room codes)

Players only need the game website. One person clicks **Play online → Create room**, shares the 6-character code, the others click **Play online → Join room** and type it in. Phones, tablets and laptops can race each other. The host chooses the map, time of day and number of laps; everybody presses **Ready**; the host presses **Start race**.

How it works: the backend (`server/`) owns the rooms, the countdown, the race clock, lap/checkpoint logic and the final results. Your browser only reports where your car is (about 16 times a second) and draws the other cars smoothly (`src/net/interpolation.js`). The server ignores impossible movement (teleporting, speed hacks) and there is no way for a browser to submit a finish time. Cars do **not** collide with each other (they drive through each other).

Rules: 2–8 players; the host must not start until 2+ players are in the room and everyone is ready; nobody can join after the race has started; if you lose your connection you have 30 seconds to come back (reconnects automatically, also after switching tabs on a phone); if the host leaves, the next player becomes host; **R** puts you back on your last checkpoint (the server decides where).

### Test multiplayer on your own PC (Windows)

1. Install Node.js (LTS) from https://nodejs.org if `node -v` does not work in a terminal.
2. Double-click **`run-multiplayer.bat`**. It installs everything the first time and opens two windows: the multiplayer server (port 3001) and the game (port 5173). Or do it by hand in two terminals (use `npm.cmd` if PowerShell refuses to run `npm`):
   ```
   Terminal 1:   cd server
                 npm.cmd install
                 npm.cmd start            (you should see: Multiplayer server listening on port 3001)
   Terminal 2:   npm.cmd install           (project folder)
                 npm.cmd run dev
   ```
3. Open **http://localhost:5173** in two browser windows (for example Chrome and a private/incognito window, or Chrome and Edge). In window 1: *Play online → Create room*. Copy the code. In window 2: *Play online → Join room*, paste the code. Press *Ready* in window 2, then *Start race* in window 1. Check `http://localhost:3001/health` to see the server is alive.
4. Phone on the same Wi-Fi: stop the game window, run `npm.cmd run dev:lan`, find your PC's address with `ipconfig` (IPv4, e.g. 192.168.1.20), open `http://192.168.1.20:5173` on the phone. Allow Node.js through the Windows firewall for *private networks* if asked. The server accepts home-network addresses automatically in development.

### Deploy: backend on Railway (do this first)

1. Put the project on GitHub (github.com → New repository → *Upload files*; do not upload `node_modules`).
2. https://railway.com → New Project → *Deploy from GitHub repo* → pick the repository.
3. Open the service → **Settings → Root Directory** = `server` (important), then redeploy. Railway installs the dependencies and runs `node index.js` (not verified on Railway itself) (see `server/railway.json`; health check path `/health`).
4. **Variables**: add `NODE_ENV=production` and `CORS_ORIGINS=https://YOUR-GAME.vercel.app` (your Vercel address, see below; add it after step 6 of Vercel, or use `https://*.vercel.app` at first). Do **not** set `PORT` – Railway sets it.
5. **Settings → Networking → Generate Domain**. Open `https://YOUR-SERVER.up.railway.app/health` – you should see `{"ok":true,...}`. This is your multiplayer server URL.

### Deploy: frontend on Vercel

1. https://vercel.com → Add New → Project → import the same GitHub repository (Root Directory = the repository root, *not* `server`). Framework: Vite (detected from `vercel.json`).
2. **Environment Variables**: `VITE_MULTIPLAYER_URL` = `https://YOUR-SERVER.up.railway.app` (no trailing slash). Vercel bakes this in at *build* time, so after changing it use *Deployments → Redeploy*.
3. Deploy, open the Vercel address on two devices, and race. Then put that address into `CORS_ORIGINS` on Railway if you used the wildcard.

### Environment variables

| Where | Name | Meaning | Default |
|---|---|---|---|
| Vercel / `.env.local` | `VITE_MULTIPLAYER_URL` | Address of the Railway server (required for production builds) | in `npm run dev`: `http://<this PC>:3001` |
| Railway / `server/.env` | `PORT` | Port to listen on (Railway sets it) | 3001 |
| Railway | `NODE_ENV` | `production` on Railway | development |
| Railway | `CORS_ORIGINS` | Comma separated list of allowed game addresses, `*` is a wildcard (`https://*.vercel.app`) | none (production: all other sites blocked) |
| optional | `RECONNECT_GRACE_MS` `MAX_ROOMS` `FINISH_TIMEOUT_MS` `MAX_RACE_MS` `ROOM_IDLE_MS` `COUNTDOWN_MS` | tuning, see `server/src/config.js` | 30 s, 200, 60 s, 15 min, 30 min, 3 s |

No secrets are used. `.env.example` files hold placeholders only; real `.env` files are git-ignored.

### Common errors

| Message / symptom | Fix |
|---|---|
| "Online multiplayer is not set up for this copy of the game" | `VITE_MULTIPLAYER_URL` was not set when Vercel built the site. Set it, then Redeploy. |
| "Could not reach the multiplayer server" | Server not running (local: start `npm.cmd start` in `server`), wrong URL, or Railway service asleep/crashed – open `<url>/health`. |
| Browser console says CORS / connection refused in production | `CORS_ORIGINS` on Railway must contain the exact Vercel address (`https://name.vercel.app`, no slash). |
| "A dependency is missing. Run npm install" | Run `npm.cmd ci` (or `npm.cmd install`) inside the `server` folder. |
| "That port is already in use" | Close the other server window, or set `PORT=3002` (and `VITE_MULTIPLAYER_URL`). |
| "No room with that code exists" | Check the code (never contains 0, O, 1, I); rooms disappear 30 s after everyone left. |
| "This race has already started" | Joining is closed once the countdown begins; ask the host for the next race. |
| `npm` is blocked in PowerShell | Use `npm.cmd` instead of `npm`. |
| Phone cannot open the PC's address | Same Wi-Fi? Used `npm.cmd run dev:lan`? Allow Node.js in the Windows firewall (private network). |
| After editing `src/maps/*.js` or `src/game/vehicles.js` the server tests fail | Run `npm.cmd run sync:shared` (the server keeps its own copies of those pure files). |

### Backend tests

`npm.cmd run test:server` (also part of `npm.cmd test`) runs `server/tests`: validation, rooms, races, the socket layer and – only when `npm.cmd install` was run inside `server` – a real Socket.IO test (`integration.socketio.test.mjs`).

## Mobile / PWA notes
- `src/core/touchState.js` (multitouch bookkeeping) and `src/ui/TouchControls.js` feed the same `Input` object as the keyboard, so physics sees touch exactly like key presses. Pointer events with per-finger hit-testing; every release path (up, cancel, lost capture, blur, tab hidden, orientation change, pause) clears held buttons.
- `src/styles/mobile.css`: responsive layouts (landscape phones, portrait bottom sheets, tablets), safe-area insets, 100dvh. Portrait during a race on a touch device pauses the race and shows a rotate-device message.
- `src/game/quality.js`: Low / Medium / High / Ultra presets (pixel ratio, shadow map size and range, particles, anisotropy, texture size, reflection size). `adaptiveRes.js` = automatic resolution, `shadowSnap.js` = stable shadows.
- `src/net/RemoteBodies.js`: physics bodies that make other players' cars solid; `interpolation.js`: clock sync, adaptive delay, error smoothing.
- PWA: `public/manifest.webmanifest`, `public/icons/`, `src/pwa/sw-template.js` (turned into `dist/sw.js` by `vite.config.js` with a content-hash version + file list), `src/pwa/register.js`. A new version downloads in the background and shows an *Update now* banner; old caches are deleted on activation. The service worker only runs in production builds over https (or local development), never in `npm run dev`.

## Troubleshooting

- Vite exits or "Unsupported engine": Node is too old (`node -v` must be 20.19+/22.12+/24.x).
- "The game could not start": no WebGL 2. Update graphics drivers or use Chrome/Edge.
- Slow on an old laptop or phone: Settings > Graphics quality Low, Shadows off.
- Installed PWA looks outdated: close it fully and reopen (the update banner appears once the new version is downloaded), or clear the site data.
- iPhone has no fullscreen button for the browser: use *Add to Home Screen*.
- No sound until you click Play (browser rule).
- Reset saved data: clear the site's local storage in the browser dev tools.

## Known limitations

- **Online multiplayer (Stage 4):** the logic was tested in Node (rooms, race timing, anti-cheat, interpolation, lobby rendering) and the socket layer through an in-memory stand-in, **not** against a real running Socket.IO server, a real browser, real phones or a deployed Railway/Vercel pair. Run `npm.cmd install` in `server` and `npm.cmd test` on your machine to execute the real-network test. Cars do not collide with each other; there are no multiplayer rewards (coins/XP); the lobby does not show the other players' 3D cars until the race starts; reload-in-the-middle-of-a-race resume is best effort.
- Mobile/touch was tested only in Chromium **emulation** (touch events injected, software WebGL), never on a real phone or tablet. iOS Safari behaviour (audio unlock, safe areas, PWA install) is untested.
- Frame rate on real devices is unmeasured. Use Settings > Graphics quality if it stutters.
- Two Part 1 physics tests (handling upgrade margin on Vega GT / Zip) fail since before Part 2; see `TESTING.md`.
- Part 1 notes:

- Motorcycles use the Stage 1 arcade model with a narrower collider and visual lean; dedicated bike physics is planned later.
- Coin earning is still 1 coin per 50 m (economy balance is a later part).
- Decal/stripe placement and all 25 models have not been visually inspected (see `TESTING.md`).
