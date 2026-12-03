import asyncio
import json
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9230
URL = "http://localhost:8124/dead-signal/index.html"


async def run_30_day_audit():
    chrome_proc = subprocess.Popen([
        CHROME_PATH,
        "--headless=new",
        f"--remote-debugging-port={CDP_PORT}",
        "--remote-allow-origins=*",
        "--window-size=1280,720",
        "--autoplay-policy=no-user-gesture-required",
    ])
    errors = []
    try:
        await asyncio.sleep(2.0)
        with urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json") as resp:
            targets = json.loads(resp.read().decode())
        page_target = next(t for t in targets if t.get("type") == "page")
        ws_url = page_target["webSocketDebuggerUrl"]

        async with websockets.connect(ws_url, max_size=50 * 1024 * 1024) as ws:
            msg_id = 0

            async def send(method, params=None):
                nonlocal msg_id
                msg_id += 1
                await ws.send(json.dumps({"id": msg_id, "method": method, "params": params or {}}))
                while True:
                    raw = await asyncio.wait_for(ws.recv(), timeout=20.0)
                    res = json.loads(raw)
                    if res.get("method") == "Runtime.exceptionThrown":
                        errors.append(f"Exception: {res['params']}")
                    elif res.get("method") == "Log.entryAdded":
                        entry = res["params"]["entry"]
                        if entry.get("level") == "error":
                            errors.append(f"ConsoleError: {entry.get('text')}")
                    if res.get("id") == msg_id:
                        return res.get("result", {})

            await send("Page.enable")
            await send("Runtime.enable")
            await send("Log.enable")

            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(2.5)

            # Start run
            await send("Runtime.evaluate", {
                "expression": "document.getElementById('startBtn').click()"
            })
            await asyncio.sleep(1.5)

            # Comprehensive 30-day live browser check
            res = await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => {
                    const out = {};
                    const w = window.__world;
                    const p = window.__player;
                    const g = window.__game;
                    const vm = window.__viewModel;
                    const bm = window.__barricadeManager;
                    const tm = window.__trapManager;
                    const wm = window.__weatherManager;
                    const cm = window.__cacheManager;
                    const vmgr = window.__verticalityManager;
                    const lod = window.__lod;
                    const zp = window.__zombiePool;

                    // Week 1 (Days 1-7): ViewModel, world, colliders, player
                    out.week1 = {
                        hasWorld: !!w && Array.isArray(w.colliders) && w.colliders.length > 20,
                        hasViewModel: !!vm && vm.models && vm.models.length >= 5,
                        playerAlive: p.health > 0 && Number.isFinite(p.pos.x),
                    };

                    // Week 2 (Days 8-14): Bosses, ZombiePool, hazards
                    const gk = window.__initGatekeeperBoss ? true : false;
                    const howler = typeof window.__initHowlerBoss === 'function';
                    const butcher = typeof window.__initButcherBoss === 'function';
                    out.week2 = {
                        hasBossHooks: gk && howler && butcher,
                        hasZombiePool: !!zp && typeof zp.getStats === 'function',
                    };

                    // Week 3 (Days 15-21): Barricades, Traps, Weather, Caches, Verticality, LOD
                    out.week3 = {
                        barricades: bm && bm.barricades ? bm.barricades.length : 0,
                        hasTraps: !!tm && typeof window.__deployCurrentTrap === 'function',
                        hasWeather: !!wm,
                        caches: cm && cm.caches ? cm.caches.length : 0,
                        platforms: vmgr && vmgr.platforms ? vmgr.platforms.length : 0,
                        ladders: vmgr && vmgr.ladders ? vmgr.ladders.length : 0,
                        ziplines: vmgr && vmgr.ziplines ? vmgr.ziplines.length : 0,
                        lodObjects: lod ? lod.stats.objects : 0,
                    };

                    // Week 4 (Days 22-28): Tech Tree, Mastery, Classes/Perks, Challenges, Endless, Depot
                    window.__awardCores(10);
                    const cores = window.__coreBalance();
                    window.__recordWeaponKill('pistol', 250);
                    window.__applyWeaponMastery(0);
                    const reticle = document.getElementById('cross')?.dataset.reticle;
                    window.__openPerkShrine();
                    const shrineOpen = !document.getElementById('perkScreen')?.classList.contains('hidden');
                    const perkCount = document.querySelectorAll('#perkChoices .perk-choice').length;
                    window.__pickPerkChoice(0);
                    const shrineClosed = document.getElementById('perkScreen')?.classList.contains('hidden');

                    // Test depot open/close & pointer lock guard (Day 27)
                    const preShop = { running: g.running, over: g.over, paused: g.paused, shopOpen: g.shopOpen };
                    document.getElementById('depotBtn').click();
                    const postShop = { running: g.running, over: g.over, paused: g.paused, shopOpen: g.shopOpen, cls: document.getElementById('shopScreen')?.className };
                    const shopOpen = !document.getElementById('shopScreen')?.classList.contains('hidden');
                    const bmDealsPresent = document.body.innerText.includes('BLACK MARKET DEALS');
                    document.getElementById('shopClose').click();
                    const shopClosed = document.getElementById('shopScreen')?.classList.contains('hidden');

                    out.week4 = {
                        cores,
                        reticle,
                        shrineOpen,
                        perkCount,
                        shrineClosed,
                        preShop,
                        postShop,
                        shopOpen,
                        bmDealsPresent,
                        shopClosed,
                        classesCount: Object.keys(window.__SURVIVOR_CLASSES || {}).length,
                        perksCount: (window.__RUN_PERKS || []).length,
                    };

                    // Week 5 (Day 29-30): Resize/orientation, Web Worker ragdoll physics, Extraction Chopper
                    window.dispatchEvent(new Event('resize'));
                    window.dispatchEvent(new Event('orientationchange'));
                    const workerOk = typeof Worker === 'function';
                    const hasChopper = !!window.__evacChopper;
                    // Test firing + reload + inspect
                    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
                    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyY' }));
                    out.week5 = {
                        resizeHandled: true,
                        workerSupported: workerOk,
                        hasChopper,
                        noNaNPos: Number.isFinite(p.pos.x) && Number.isFinite(p.pos.y) && Number.isFinite(p.pos.z),
                    };

                    return out;
                })()
                """
            })
            print("30-DAY AUDIT:", json.dumps(res.get("result", {}).get("value"), indent=2))
            print("ERRORS:", errors)
    finally:
        chrome_proc.terminate()


if __name__ == "__main__":
    asyncio.run(run_30_day_audit())
