"""Browser test for Part 2 (maps). Needs the TESTING build:  npm run build:test && npm run preview:test   (port 4174)
Usage: python tests/e2e_maps.py [outdir]    -> writes one screenshot per map/time and prints PASS/FAIL lines.
Uses software WebGL (SwiftShader) flags so it also runs on machines without a GPU; it is slow there."""
import sys, os
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else 'shots'
os.makedirs(OUT, exist_ok=True)
MAPS = ['city', 'desert', 'mountain', 'coastal', 'snow', 'forest', 'industrial', 'neon']
TIMES = ['sunrise', 'day', 'sunset', 'night']
fails = 0
def check(name, ok, detail=''):
    global fails
    print(('PASS  ' if ok else 'FAIL  ') + name + (f'  ({detail})' if detail else ''))
    if not ok: fails += 1

errs = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
    pg = b.new_page(viewport={'width': 960, 'height': 540})
    pg.add_init_script("localStorage.setItem('usr.settings.v1', JSON.stringify({quality:'low',shadows:false,showFps:true}))")
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.goto('http://localhost:4174/')
    pg.wait_for_function("window.__game && window.__game.state==='menu'", timeout=120000)
    check('game boots to the menu', True)
    pg.click('[data-action=play]'); pg.wait_for_timeout(500)
    check('Play opens the map selection screen', pg.evaluate("__game.state") == 'maps' and pg.is_visible('#screen-maps'))
    check('8 map cards', pg.locator('.map-card').count() == 8)
    check('4 time buttons', pg.locator('.time-btn').count() == 4)
    base = pg.evaluate("__game.scene.children.length")
    for m in MAPS:
        pg.click(f'.map-card[data-map={m}]'); pg.wait_for_function(f"__game.map && __game.map.id==='{m}' && !__game.loadingMap", timeout=60000)
        check(f'{m}: selecting the card loads the map', pg.evaluate("__game.map.id") == m)
        check(f'{m}: card marked selected', pg.get_attribute(f'.map-card[data-map={m}]', 'aria-pressed') == 'true')
        for t in TIMES:
            pg.click(f'.time-btn[data-time={t}]'); pg.wait_for_timeout(250)
            check(f'{m}/{t}: preset applied', pg.evaluate("__game.light.timeId") == t)
        # gameplay: start, drive, screenshot
        pg.click('#map-play'); pg.wait_for_function("__game.state==='countdown' || __game.state==='racing'", timeout=60000)
        pos = pg.evaluate("(()=>{const v=__game.vehicle,p=__game.map.path;const n=p.nearest(v.pos.x,v.pos.z,50);return [n?n.d:-1, v.pos.y]})()")
        check(f'{m}: car spawns on the road centre', pos[0] >= 0 and pos[0] < 1.5, f'd={pos[0]:.2f}')
        pg.wait_for_function("__game.state==='racing'", timeout=150000)
        pg.keyboard.down('w'); pg.wait_for_timeout(1800)
        pg.screenshot(path=f'{OUT}/{m}_race.png', timeout=120000)
        sp = pg.evaluate("__game.vehicle.speed")
        check(f'{m}: car accelerates', sp > 2, f'{sp:.1f} m/s')
        pg.keyboard.up('w')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        pg.click('[data-action=menu]'); pg.wait_for_function("__game.state==='menu'", timeout=20000)
        pg.click('[data-action=play]'); pg.wait_for_timeout(300)
    check('scene child count stable after switching 8 maps', pg.evaluate("__game.scene.children.length") == base, f'{base} -> {pg.evaluate("__game.scene.children.length")}')
    # time-of-day screenshots on one map
    pg.click('.map-card[data-map=neon]'); pg.wait_for_function("__game.map.id==='neon' && !__game.loadingMap", timeout=60000)
    for t in TIMES:
        pg.click(f'.time-btn[data-time={t}]'); pg.wait_for_timeout(300)
        pg.click('#map-play'); pg.wait_for_function("__game.state==='racing'", timeout=150000)
        pg.keyboard.down('w'); pg.wait_for_timeout(1200); pg.screenshot(path=f'{OUT}/neon_{t}.png', timeout=120000); pg.keyboard.up('w')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(150); pg.click('[data-action=menu]'); pg.wait_for_function("__game.state==='menu'", timeout=20000); pg.click('[data-action=play]'); pg.wait_for_timeout(200)
    check('no console errors', not errs, '; '.join(errs[:5]))
    b.close()
print('FAILED' if fails else 'ALL PASSED', fails)
sys.exit(1 if fails else 0)
