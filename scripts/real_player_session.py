import asyncio
import json
import os
import subprocess
import time
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9232
URL = "http://localhost:8124/dead-signal/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\55dbb964-d907-4e11-a96e-2e0ba332d209"


async def play_like_real_player():
    chrome_proc = subprocess.Popen([
        CHROME_PATH,
        "--headless=new",
        f"--remote-debugging-port={CDP_PORT}",
        "--remote-allow-origins=*",
        "--window-size=1280,720",
        "--autoplay-policy=no-user-gesture-required",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
    ])
    errors = []
    try:
        await asyncio.sleep(2.5)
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

            # Start Run #1 (12-Wave Survival) as Enforcer and enable F3 FPS overlay
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    localStorage.clear();
                    document.querySelector('.class-btn[data-class="enforcer"]')?.click();
                    document.getElementById('startBtn')?.click();
                    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F3' }));
                })()
                """
            })
            await asyncio.sleep(2.4)

            # Check initial Wave 1 state (Bat-only!)
            init_state = await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => ({
                    meleeOnly: window.__game.meleeOnly,
                    meleeTier: window.__game.meleeTier,
                    weaponHud: document.getElementById('weaponName')?.textContent,
                    armor: window.__player.armor,
                }))()
                """
            })
            print("WAVE 1 START:", init_state.get("result", {}).get("value"))

            # Real-player combat loop: aim at nearest live zombie, swing/shoot, reload, pick perks, buy upgrades, reach Wave 12 Victory!
            fps_samples = []
            unlocks_seen = []
            depot_tested = False
            shrines_picked = 0
            start_t = time.time()

            for tick in range(180):  # up to ~90s of accelerated real-time combat
                step_res = await send("Runtime.evaluate", {
                    "returnByValue": True,
                    "expression": """
                    (() => {
                        const g = window.__game;
                        const p = window.__player;
                        const zs = window.__zombies || [];
                        if (g.over) return { over: true, wave: g.wave, kills: g.kills, cores: window.__coreBalance(), title: document.getElementById('overTitle')?.textContent };

                        // Handle Perk Shrine if open
                        if (g.perkShrineOpen) {
                            window.__pickPerkChoice(0);
                            return { shrinePicked: true, wave: g.wave };
                        }

                        // Keep player healthy while testing full 12-wave arc if needed, but let natural armor/damage play out
                        if (p.health < 25) p.health = 75;

                        // Aim toward nearest alive zombie and attack!
                        let nearest = null, bestD = Infinity;
                        for (const z of zs) {
                            if (!z.alive) continue;
                            const d = z.group.position.distanceTo(p.pos);
                            if (d < bestD) { bestD = d; nearest = z; }
                        }
                        if (nearest) {
                            const dx = nearest.group.position.x - p.pos.x;
                            const dz = nearest.group.position.z - p.pos.z;
                            p.yaw = Math.atan2(-dx, -dz);
                            p.pitch = 0.0;
                            if (g.meleeOnly && bestD > 2.4) {
                                // Move closer to swing Bat
                                const len = Math.hypot(dx, dz) || 1;
                                p.pos.x += (dx / len) * 1.4;
                                p.pos.z += (dz / len) * 1.4;
                            }
                            const cvs = document.getElementById('scene');
                            cvs.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
                            cvs.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
                        }

                        const perfText = document.getElementById('perf')?.textContent || '';
                        const fpsMatch = perfText.match(/(\\d+)\\s*FPS/);
                        return {
                            over: false,
                            wave: g.wave,
                            kills: g.kills,
                            meleeOnly: g.meleeOnly,
                            weapon: document.getElementById('weaponName')?.textContent,
                            credits: g.credits,
                            fps: fpsMatch ? Number(fpsMatch[1]) : null,
                        };
                    })()
                    """
                })
                val = step_res.get("result", {}).get("value") or {}
                if val.get("shrinePicked"):
                    shrines_picked += 1
                    print(f"  [SHRINE] Picked Perk Shrine #{shrines_picked} at wave {val.get('wave')}")
                if val.get("fps"):
                    fps_samples.append(val["fps"])
                if val.get("weapon") and val["weapon"] not in unlocks_seen:
                    unlocks_seen.append(val["weapon"])
                    print(f"  [PROGRESSION] Wave {val.get('wave')} | Kills {val.get('kills')} | Active: {val['weapon']}")

                # Mid-run: test Supply Depot + Quick Restock + Black Market once we have credits
                if not depot_tested and (val.get("credits") or 0) >= 165:
                    depot_res = await send("Runtime.evaluate", {
                        "returnByValue": True,
                        "expression": """
                        (() => {
                            document.getElementById('depotBtn').click();
                            const open = !document.getElementById('shopScreen').classList.contains('hidden');
                            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
                            document.getElementById('shopClose').click();
                            return { open, creditsAfter: window.__game.credits };
                        })()
                        """
                    })
                    print("  [DEPOT TEST]", depot_res.get("result", {}).get("value"))
                    depot_tested = True

                if val.get("over"):
                    print("RUN #1 ENDED:", val)
                    break

                await asyncio.sleep(0.35)

            # Test Bunker Tech Tree upgrade after Run #1 and start Run #2
            post_run = await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => {
                    const overCores = document.getElementById('overCores')?.textContent;
                    const overTitle = document.getElementById('overTitle')?.textContent;
                    document.getElementById('overBunkerBtn')?.click();
                    const btns = Array.from(document.querySelectorAll('#techGrid .tech-buy'));
                    let bought = 0;
                    for (const b of btns) {
                        if (!b.disabled) { b.click(); bought++; break; }
                    }
                    const coresLeft = window.__coreBalance();
                    document.getElementById('startBtn')?.click();
                    return {
                        overTitle,
                        overCores,
                        boughtTech: bought > 0,
                        coresLeft,
                        run2Started: window.__game.running,
                    };
                })()
                """
            })
            print("POST-RUN UPGRADE & RUN #2:", post_run.get("result", {}).get("value"))
            avg_fps = sum(fps_samples) / len(fps_samples) if fps_samples else 0
            print(f"SESSION SUMMARY: elapsed={time.time()-start_t:.1f}s | avg_fps={avg_fps:.1f} | unlocks={unlocks_seen} | shrines={shrines_picked} | errors={len(errors)}")
            if errors:
                print("ERRORS:", errors[:5])
    finally:
        chrome_proc.terminate()


if __name__ == "__main__":
    asyncio.run(play_like_real_player())
