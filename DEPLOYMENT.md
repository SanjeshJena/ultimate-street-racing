# Deployment (Vercel + GitHub)

**Status: NOT deployed yet.** These are the steps for you to publish the game at one public link. Nothing here has been run against a real Vercel account.

## What gets deployed
Only the static frontend. `npm run build` writes everything to `dist/` (index.html, hashed JS/CSS in `assets/`, `manifest.webmanifest`, `icons/`, `sw.js`). There is no server and no localhost URL anywhere (checked by `tests/deploy.test.mjs`). Asset paths are relative (`base: './'`), so the game also works on a sub-path (e.g. GitHub Pages).

## 1. Put the project on GitHub
1. Create an empty repository on <https://github.com/new> (no README).
2. In the project folder (Windows terminal in VS Code):
   ```
   git init
   git add .
   git commit -m "Ultimate Street Racing V2 mobile"
   git branch -M main
   git remote add origin https://github.com/<your-name>/<repo>.git
   git push -u origin main
   ```
   `.gitignore` already excludes `node_modules/` and `dist/`. The workflow `.github/workflows/ci.yml` runs `npm ci`, `npm test`, `npm run build` on every push.
   The workflow also runs `npm ci` in `server/` and sets `REQUIRE_REAL_SOCKETIO=1`, so the real Socket.IO test cannot be skipped in CI. (This workflow has not been run on GitHub yet.)

## 2. Deploy on Vercel
1. Sign in at <https://vercel.com> with GitHub → **Add New… → Project** → import the repository.
2. Settings are read from `vercel.json`; confirm they show:

   | Setting | Value |
   | --- | --- |
   | Framework preset | Vite |
   | Install command | `npm ci` |
   | Build command | `npm run build` |
   | Output directory | `dist` |
   | Node.js version | 22.x (any 20.19+/22.12+; `package.json` "engines" is checked) |
   | Environment variables | none |
3. Click **Deploy**. Vercel gives you `https://<project>.vercel.app`. Every later `git push` redeploys automatically.

`vercel.json` also sets: `sw.js` never cached, `index.html` revalidated, `/assets/*` cached for a year (`immutable`, filenames are content-hashed), manifest content type, basic security headers.

## 3. After the first deploy: check
- Open the link on a phone in landscape; the touch controls appear in a race.
- Chrome DevTools → Application → Manifest / Service Workers (installable, `sw.js` activated).
- Android Chrome: ⋮ → Install app. iPhone Safari: Share → Add to Home Screen.
- Airplane mode after one visit: the installed game should still open (single-player only).

## Updating the game
Push a change → Vercel builds → `sw.js` gets a new version hash. Players who have the app open see **Update now** after the new files are downloaded; the old cache is deleted when the new one activates.

## Custom domain / other hosts
Any static host works: upload `dist/`. It must serve over **https** (service workers/PWA install need it) and should serve `sw.js` without long caching.
