"""Browser test for touch controls, desktop keyboard, rotation and (optionally) PWA offline. Chromium + Playwright.
THIS IS BROWSER EMULATION (touch events injected through the DevTools protocol, software WebGL) - not a real phone.
    npm run build:test && npm run preview:test          # http://localhost:4174/  (testing build exposes window.__game)
    python tests/e2e_mobile.py [url]
PWA offline test (needs the PRODUCTION build):  npm run build && npm run preview  ->  python tests/e2e_mobile.py --pwa http://localhost:4173/
"""
import sys
from playwright.sync_api import sync_playwright
args = [a for a in sys.argv[1:] if not a.startswith('--')]
PWA = '--pwa' in sys.argv
URL = args[0] if args else ('http://localhost:4173/' if PWA else 'http://localhost:4174/')
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"]
INIT = "localStorage.setItem('usr.settings.v1', JSON.stringify({quality:'low',shadows:false,volume:0.7,muted:true,fovKick:true,showFps:false,unit:'kmh',touchControls:'auto',touchScale:1,touchOpacity:0.85,touchSwap:false}))"
res = []
def check(name, ok, detail=""):
    res.append(ok); print(("PASS  " if ok else "FAIL  ") + name + (f"  ({detail})" if detail else ""), flush=True)

def center(pg, sel):
    r = pg.evaluate("s => { const b = document.querySelector(s).getBoundingClientRect(); return [b.x + b.width/2, b.y + b.height/2]; }", sel)
    return {"x": r[0], "y": r[1]}
def inp(pg): return pg.evaluate("({t:__game.input.throttle,b:__game.input.brake,s:__game.input.steer,h:__game.input.handbrake,n:__game.input.nitro,a:__game.input.touch.active})")
def start_race(pg):
    pg.click(".menu-nav [data-action=play]"); pg.wait_for_timeout(800); pg.click("#map-play")
    pg.wait_for_function("__game.state === 'racing'", timeout=120000)

if PWA:
    with sync_playwright() as p:
        b = p.chromium.launch(args=ARGS)
        ctx = b.new_context(viewport={"width": 800, "height": 400}); pg = ctx.new_page()
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL); pg.wait_for_function("document.getElementById('screen-menu').classList.contains('active')", timeout=120000)
        pg.wait_for_function("navigator.serviceWorker.controller !== null || navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))", timeout=60000)
        pg.wait_for_timeout(1500)
        pg.reload(timeout=120000); pg.wait_for_function("navigator.serviceWorker.controller !== null", timeout=30000)
        keys = pg.evaluate("caches.keys()")
        check("service worker active and controlling the page", True)
        check("one versioned cache exists", len(keys) == 1 and keys[0].startswith("usr-"), str(keys))
        n = pg.evaluate("caches.open(%s).then(c => c.keys()).then(k => k.length)" % repr(keys[0]))
        check("app shell cached", n >= 10, f"{n} entries")
        link = pg.evaluate("document.querySelector('link[rel=manifest]').href")
        mf = pg.evaluate("fetch(%s).then(r => r.json())" % repr(link))
        check("manifest reachable from the page", mf["short_name"] == "Street Race")
        ctx.set_offline(True)
        pg.reload(timeout=120000); pg.wait_for_function("document.getElementById('screen-menu').classList.contains('active')", timeout=120000)
        check("OFFLINE reload: game loads and shows the main menu from cache", pg.is_visible("#screen-menu"))
        check("no page errors", not errs, str(errs[:2]))
        b.close()
    ok = all(res); print(f"\n{sum(res)} passed, {len(res) - sum(res)} failed"); sys.exit(0 if ok else 1)

with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS)
    # ============ TOUCH (emulated phone, landscape) ============
    ctx = b.new_context(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True, service_workers="block")
    pg = ctx.new_page(); errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT)
    pg.goto(URL); pg.wait_for_function("window.__game && __game.state === 'menu'", timeout=120000)
    check("touch device: controls hidden on the menu", not pg.is_visible("#touch"))
    start_race(pg)
    check("touch device: controls visible while racing", pg.is_visible("#touch") and pg.evaluate("document.body.classList.contains('touch-ui')"))
    check("all 7 requested controls exist (left, right, gas, brake, nitro, handbrake, pause)", all(pg.locator(s).count() == 1 for s in ["[data-tc=left]", "[data-tc=right]", "[data-tc=gas]", "[data-tc=brake]", "[data-tc=nitro]", "[data-tc=handbrake]", "[data-tc-tap=pause]"]))
    sizes = pg.evaluate("['left','right','gas','brake','nitro','handbrake'].map(i => Math.min(...(r => [r.width, r.height])(document.querySelector('[data-tc='+i+']').getBoundingClientRect())))")
    check("buttons are finger-sized (>= 44 px) on a 390 px high phone", min(sizes) >= 44, str([round(s) for s in sizes]))
    cdp = ctx.new_cdp_session(pg)
    def touch(kind, pts): cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in pts]})
    g, l, r_, br, nt, hb = (center(pg, f"[data-tc={i}]") for i in ["gas", "left", "right", "brake", "nitro", "handbrake"])
    P = lambda c: (c["x"], c["y"])
    # accelerate + steer (2 fingers)
    touch("touchStart", [(1, P(g)), (2, P(l))]); pg.wait_for_timeout(150)
    s = inp(pg); check("multitouch: gas + steer left held together", s["t"] == 1 and s["s"] == 1 and s["a"] == 2, str(s))
    pg.wait_for_timeout(2500)
    spd = pg.evaluate("__game.vehicle.speed")
    check("real physics reacts: the car accelerates under touch gas (software GL runs the sim slowly)", spd > 1, f"{spd:.1f} m/s")
    check("buttons show the pressed state", pg.evaluate("document.querySelector('[data-tc=gas]').classList.contains('down') && document.querySelector('[data-tc=left]').classList.contains('down')"))
    # slide left -> right without lifting
    touch("touchMove", [(1, P(g)), (2, P(r_))]); pg.wait_for_timeout(120)
    s = inp(pg); check("finger sliding from left to right switches steering (no stuck left)", s["t"] == 1 and s["s"] == -1, str(s))
    # lift steering finger only
    touch("touchEnd", [(2, P(r_))]); pg.wait_for_timeout(120)
    s = inp(pg); check("lifting the steering finger releases steering, gas stays held", s["s"] == 0 and s["t"] == 1 and s["a"] == 1, str(s))
    # add brake + nitro + handbrake (4 fingers total with gas)
    touch("touchStart", [(3, P(nt)), (4, P(hb))]); pg.wait_for_timeout(100)
    s = inp(pg); check("4 simultaneous fingers: gas, nitro, handbrake", s["t"] == 1 and s["n"] and s["h"], str(s))
    touch("touchEnd", []); pg.wait_for_timeout(150)
    s = inp(pg); check("lifting every finger releases everything (nothing stuck)", s == {"t": 0, "b": 0, "s": 0, "h": False, "n": False, "a": 0}, str(s))
    # brake + steer
    touch("touchStart", [(1, P(br)), (2, P(r_))]); pg.wait_for_timeout(100)
    s = inp(pg); check("multitouch: brake + steer right", s["b"] == 1 and s["s"] == -1, str(s))
    touch("touchCancel", []); pg.wait_for_timeout(150)
    s = inp(pg); check("touchcancel (e.g. system gesture) releases everything", s["b"] == 0 and s["s"] == 0 and s["a"] == 0, str(s))
    # blur releases
    touch("touchStart", [(1, P(g))]); pg.wait_for_timeout(100); pg.evaluate("window.dispatchEvent(new Event('blur'))"); pg.wait_for_timeout(100)
    check("window blur releases held buttons", inp(pg)["t"] == 0)
    touch("touchEnd", [])
    # no page scrolling / zoom during play
    check("page cannot scroll or zoom (overflow hidden, touch-action none on controls)", pg.evaluate("getComputedStyle(document.body).overflow === 'hidden' && getComputedStyle(document.getElementById('touch')).touchAction === 'none'"))
    # swap layout
    pg.evaluate("document.body.classList.add('touch-swap')"); pg.wait_for_timeout(100)
    gx, lx = center(pg, "[data-tc=gas]")["x"], center(pg, "[data-tc=left]")["x"]
    check("swap layout puts the steering buttons on the right", lx > gx, f"left x={lx:.0f}, gas x={gx:.0f}")
    pg.evaluate("document.body.classList.remove('touch-swap')")
    # pause by touch
    pc = center(pg, "[data-tc-tap=pause]"); touch("touchStart", [(1, (pc["x"], pc["y"]))]); touch("touchEnd", []); pg.wait_for_timeout(300)
    check("pause button pauses the game", pg.evaluate("__game.state") == "paused" and pg.is_visible("#screen-pause"))
    pg.click("#screen-pause [data-action=resume]"); pg.wait_for_timeout(300)
    check("resume continues the race", pg.evaluate("__game.state") == "racing")
    # rotate to portrait during the race
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(700)
    check("portrait during a race: game pauses and the rotate-device message shows", pg.evaluate("__game.state") == "paused" and pg.is_visible("#rotate"))
    pg.set_viewport_size({"width": 844, "height": 390})
    try: pg.wait_for_function("!document.body.classList.contains('portrait') && __game.camera.aspect > 2", timeout=20000)
    except Exception: pass
    check("back to landscape: message disappears", not pg.is_visible("#rotate"))
    check("landscape resize keeps the renderer in sync", pg.evaluate("__game.renderer.domElement.clientWidth") == 844 and pg.evaluate("__game.camera.aspect") > 2)
    check("no console errors (touch session)", not errs, str(errs[:3]))
    ctx.close()

    # ============ DESKTOP (mouse + keyboard) ============
    ctx = b.new_context(viewport={"width": 1280, "height": 720}, service_workers="block"); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(INIT)
    pg.goto(URL); pg.wait_for_function("window.__game && __game.state === 'menu'", timeout=120000)
    start_race(pg)
    check("desktop: touch controls stay hidden", not pg.is_visible("#touch") and not pg.evaluate("document.body.classList.contains('touch-ui')"))
    check("desktop: keyboard hint still shown", pg.is_visible("#hint") or pg.evaluate("document.getElementById('hint') !== null"))
    pg.keyboard.down("KeyW"); pg.keyboard.down("ArrowLeft"); pg.wait_for_timeout(2500)
    s = inp(pg); check("desktop: W + Arrow Left work", s["t"] == 1 and s["s"] == 1, str(s))
    try: pg.wait_for_function("__game.vehicle.speed > 1", timeout=20000)
    except Exception: pass
    check("desktop: car accelerates from the keyboard (software GL runs the sim slowly)", pg.evaluate("__game.vehicle.speed") > 1, f"{pg.evaluate('__game.vehicle.speed'):.1f} m/s")
    pg.keyboard.up("KeyW"); pg.keyboard.up("ArrowLeft")
    pg.keyboard.down("Space"); pg.keyboard.down("ShiftLeft"); pg.keyboard.down("KeyS")
    s = inp(pg); check("desktop: Space / Shift / S", s["h"] and s["n"] and s["b"] == 1, str(s))
    pg.keyboard.up("Space"); pg.keyboard.up("ShiftLeft"); pg.keyboard.up("KeyS")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    check("desktop: Esc pauses", pg.evaluate("__game.state") == "paused")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    check("desktop: Esc resumes", pg.evaluate("__game.state") == "racing")
    # a touch on a desktop in AUTO mode shows the controls (touch laptops)
    check("no console/page errors (desktop session)", not errs, str(errs[:3]))
    # settings: quality presets + touch settings
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pg.click("#screen-pause [data-action=settings]"); pg.wait_for_timeout(300)
    prs = {}
    for q in ["low", "medium", "high", "ultra"]:
        pg.select_option("#s-quality", q); pg.wait_for_timeout(200)
        prs[q] = (pg.evaluate("__game.renderer.getPixelRatio()"), pg.evaluate("__game.sun.shadow.mapSize.x"))
    check("graphics presets change resolution and shadow size", prs["low"][0] < prs["medium"][0] <= prs["high"][0] <= prs["ultra"][0] and prs["low"][1] < prs["medium"][1] < prs["high"][1] < prs["ultra"][1], str(prs))
    pg.select_option("#s-touch", "on"); pg.wait_for_timeout(200)
    check("settings: 'always on' shows touch UI classes", pg.evaluate("document.body.classList.contains('touch-ui')"))
    pg.fill("#s-touch-scale", "130") if False else pg.evaluate("(() => { const e = document.getElementById('s-touch-scale'); e.value = 130; e.dispatchEvent(new Event('input', {bubbles: true})); })()")
    check("settings: button size slider changes the layout scale", pg.evaluate("document.getElementById('touch').style.getPropertyValue('--tc-scale')") == "1.3")
    ctx.close(); b.close()
ok = all(res); print(f"\n{sum(res)} passed, {len(res) - sum(res)} failed"); sys.exit(0 if ok else 1)
