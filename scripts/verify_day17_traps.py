import asyncio
import json
import base64
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9225
URL = "http://localhost:3000/dead-signal/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\55dbb964-d907-4e11-a96e-2e0ba332d209"
os.makedirs(ARTIFACTS_DIR, exist_ok=True)


async def run_day17_traps_verification():
    print(f"[DAY17-TRAPS] Launching Chrome headless on port {CDP_PORT}...", flush=True)
    chrome_proc = subprocess.Popen([
        CHROME_PATH,
        "--headless=new",
        f"--remote-debugging-port={CDP_PORT}",
        "--remote-allow-origins=*",
        "--disable-gpu=false",
        "--use-gl=angle",
        "--window-size=1280,720",
        "--autoplay-policy=no-user-gesture-required",
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding"
    ])

    try:
        await asyncio.sleep(2.0)
        with urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json") as resp:
            targets = json.loads(resp.read().decode())
        page_target = next(t for t in targets if t.get("type") == "page")
        ws_url = page_target["webSocketDebuggerUrl"]
        print(f"[DAY17-TRAPS] Connected to CDP at {ws_url}", flush=True)

        async with websockets.connect(ws_url, max_size=50 * 1024 * 1024) as ws:
            msg_id = 0

            async def send(method, params=None):
                nonlocal msg_id
                msg_id += 1
                payload = {"id": msg_id, "method": method, "params": params or {}}
                await ws.send(json.dumps(payload))
                while True:
                    raw = await asyncio.wait_for(ws.recv(), timeout=20.0)
                    res = json.loads(raw)
                    if res.get("id") == msg_id:
                        if "error" in res:
                            print(f"[CDP ERROR] {res['error']}", flush=True)
                        result = res.get("result", {})
                        if "exceptionDetails" in result:
                            print(f"[CDP EXCEPTION] {result['exceptionDetails']}", flush=True)
                        return result

            await send("Page.enable")
            await send("Runtime.enable")

            print("[DAY17-TRAPS] Navigating to Dead Signal...", flush=True)
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.0)

            # Start the game
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    const startBtn = document.getElementById('startBtn');
                    if (startBtn) startBtn.click();
                })()
                """
            })
            await asyncio.sleep(1.5)

            # 1. Capture Claymore Tripmine with optical red laser tripwire
            print("[DAY17-TRAPS] Deploying Claymore Tripmine...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    // Set active trap to claymore and deploy
                    if (window.__deployCurrentTrap) {
                        window.__cycleTrap(0);
                        window.__deployCurrentTrap();
                    }
                })()
                """
            })
            await asyncio.sleep(1.0)

            shot1 = await send("Page.captureScreenshot", {"format": "png"})
            p1 = os.path.join(ARTIFACTS_DIR, "day17_claymore_laser_defense.png")
            with open(p1, "wb") as f:
                f.write(base64.b64decode(shot1["data"]))
            print(f"[DAY17-TRAPS] Saved {p1}", flush=True)

            # 2. Capture Deployable Sentry Turret tracking and firing
            print("[DAY17-TRAPS] Deploying Sentry Turret...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (window.__cycleTrap && window.__deployCurrentTrap) {
                        window.__cycleTrap(1); // switch to sentry
                        // Give player 1 sentry
                        if (window.__trapManager) {
                            const mgr = window.__trapManager;
                            // Deploy sentry right in front
                            const scene = mgr.scene;
                            const mesh = window.__buildSentryTurret ? window.__buildSentryTurret() : null;
                        }
                        window.__deployCurrentTrap();
                    }
                })()
                """
            })
            await asyncio.sleep(1.0)

            shot2 = await send("Page.captureScreenshot", {"format": "png"})
            p2 = os.path.join(ARTIFACTS_DIR, "day17_sentry_turret_killbox.png")
            with open(p2, "wb") as f:
                f.write(base64.b64decode(shot2["data"]))
            print(f"[DAY17-TRAPS] Saved {p2}", flush=True)

            # 3. Capture Barbed Wire Coil obstacle
            print("[DAY17-TRAPS] Deploying Barbed Wire Coil...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (window.__cycleTrap && window.__deployCurrentTrap) {
                        window.__cycleTrap(1); // cycle to barbed wire
                        window.__deployCurrentTrap();
                    }
                })()
                """
            })
            await asyncio.sleep(1.0)

            shot3 = await send("Page.captureScreenshot", {"format": "png"})
            p3 = os.path.join(ARTIFACTS_DIR, "day17_barbed_wire_slowdown.png")
            with open(p3, "wb") as f:
                f.write(base64.b64decode(shot3["data"]))
            print(f"[DAY17-TRAPS] Saved {p3}", flush=True)

            print("[DAY17-TRAPS] Verification capture complete!", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3.0)
        except Exception:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day17_traps_verification())
