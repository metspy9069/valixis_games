import asyncio
import json
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9229
URL = "http://localhost:8123/dead-signal/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\55dbb964-d907-4e11-a96e-2e0ba332d209"
os.makedirs(ARTIFACTS_DIR, exist_ok=True)


async def run_playtest():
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

            # 1. Test Day 22 UI + Tech Tree + Class Picker on Menu
            res = await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => {
                    localStorage.clear();
                    window.__awardCores(25);
                    document.getElementById('bunkerPanel').open = true;
                    // Refresh career/tech UI by clicking a tech or calling renderCareer via start/quit or direct click
                    const evt = new Event('toggle');
                    // Trigger renderTechTree by awarding cores? Let's check techGrid
                    return {
                        cores: window.__coreBalance(),
                        hasBunker: !!document.getElementById('bunkerPanel'),
                        hasClassPicker: !!document.getElementById('classPicker'),
                        techButtons: document.querySelectorAll('#techGrid .tech-buy').length,
                    };
                })()
                """
            })
            print("MENU CHECK:", res.get("result", {}).get("value"))

            # Start run once and quit to refresh career UI, or click startBtn
            await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => {
                    document.getElementById('startBtn').click();
                })()
                """
            })
            await asyncio.sleep(0.8)
            await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => {
                    document.getElementById('quitBtn').click();
                })()
                """
            })
            await asyncio.sleep(0.5)

            # Now buy Tech Tree upgrades in menu UI!
            res = await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => {
                    document.getElementById('bunkerPanel').open = true;
                    const btns = Array.from(document.querySelectorAll('#techGrid .tech-buy'));
                    // Buy salvage (idx 2), carpentry (idx 5), turret (idx 6), dead man's switch (idx 7)
                    if (btns[2]) btns[2].click();
                    if (btns[5]) btns[5].click();
                    if (btns[6]) btns[6].click();
                    if (btns[7]) btns[7].click();
                    // Select medic class
                    const medicBtn = document.querySelector('.class-btn[data-class="medic"]');
                    if (medicBtn) medicBtn.click();
                    return {
                        coresAfter: document.getElementById('bunkerCores').textContent,
                        activeClass: document.querySelector('.class-btn.active')?.dataset.class,
                    };
                })()
                """
            })
            print("TECH + CLASS UI:", res.get("result", {}).get("value"))

            # Screenshot menu with Bunker Tech Tree + Class Picker
            shot = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "playtest_menu_day22_24.png"), "wb") as f:
                f.write(base64.b64decode(shot["data"])) if False else None
            import base64
            with open(os.path.join(ARTIFACTS_DIR, "playtest_menu_day22_24.png"), "wb") as f:
                f.write(base64.b64decode(shot["data"]))

            # 2. Start Run & Verify Day 22, 23, 24 live gameplay!
            await send("Runtime.evaluate", {
                "expression": "document.getElementById('startBtn').click()"
            })
            await asyncio.sleep(1.2)

            res = await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => {
                    const p = window.__player;
                    const vm = window.__viewModel;
                    const bm = window.__barricadeManager;
                    const tm = window.__trapManager;
                    const g = window.__game;

                    // Day 22 checks
                    const salvage = p.salvage;
                    const extraLives = p.extraLives;
                    const plankHp = bm.barricades[0]?.boards?.[0]?.hp || 0;
                    p.traps.sentry = 1;
                    p.activeTrap = 'sentry';
                    window.__deployCurrentTrap();
                    const sentryMaxAmmo = tm.sentries[0]?.maxAmmo || 0;

                    // Trigger Dead Man's Switch
                    window.__damagePlayer(250, null);
                    const hpAfterFatal = p.health;
                    const livesAfterFatal = p.extraLives;

                    // Day 23 checks: Inspect [Y] + Mastery Reticle
                    const inspectIdle = vm.triggerInspect({ firing: false, reloading: false, ads: false });
                    const inspectingBeforeFire = vm.isInspecting();
                    vm.update(0.016, { firing: true });
                    const inspectingDuringFire = vm.isInspecting();
                    window.__recordWeaponKill('pistol', 500);
                    window.__applyWeaponMastery(0);
                    const reticle = document.getElementById('crosshair')?.dataset.reticle;

                    // Day 24 checks: Medic double grenades + Juggernaut perk
                    const medicGrenades = p.grenades;
                    window.__grantRunPerk('juggernaut');
                    const maxHpAfterJugg = p.maxHealth;

                    return {
                        salvage,
                        extraLives,
                        plankHp,
                        sentryMaxAmmo,
                        hpAfterFatal,
                        livesAfterFatal,
                        inspectIdle,
                        inspectingBeforeFire,
                        inspectingDuringFire,
                        reticle,
                        medicGrenades,
                        maxHpAfterJugg,
                    };
                })()
                """
            })
            print("GAMEPLAY VERIFY:", json.dumps(res.get("result", {}).get("value"), indent=2))
            print("ERRORS:", errors)

            shot2 = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "playtest_gameplay_day22_24.png"), "wb") as f:
                f.write(base64.b64decode(shot2["data"]))

    finally:
        chrome_proc.terminate()


if __name__ == "__main__":
    asyncio.run(run_playtest())
