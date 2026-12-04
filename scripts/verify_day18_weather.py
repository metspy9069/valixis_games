import asyncio
import json
import base64
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9226
URL = "http://localhost:3000/dead-signal/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\55dbb964-d907-4e11-a96e-2e0ba332d209"
os.makedirs(ARTIFACTS_DIR, exist_ok=True)


async def run_day18_weather_verification():
    print(f"[DAY18-WEATHER] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY18-WEATHER] Connected to CDP at {ws_url}", flush=True)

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

            print("[DAY18-WEATHER] Navigating to Dead Signal...", flush=True)
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.0)

            # Start game
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    const startBtn = document.getElementById('startBtn');
                    if (startBtn) startBtn.click();
                })()
                """
            })
            await asyncio.sleep(1.5)

            # 1. Trigger Blackout Event (Wave 5 blackout condition)
            print("[DAY18-WEATHER] Capturing Blackout Event...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (window.__weatherManager && window.__world) {
                        window.__weatherManager.setBlackout(true, window.__world);
                    }
                })()
                """
            })
            await asyncio.sleep(1.2)

            shot1 = await send("Page.captureScreenshot", {"format": "png"})
            p1 = os.path.join(ARTIFACTS_DIR, "day18_blackout_event_darkness.png")
            with open(p1, "wb") as f:
                f.write(base64.b64decode(shot1["data"]))
            print(f"[DAY18-WEATHER] Saved {p1}", flush=True)

            # 2. Trigger Atmospheric Lightning Flash & Heavy Rain
            print("[DAY18-WEATHER] Capturing Rain Storm & Lightning Flash...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (window.__weatherManager && window.__weatherManager.lightning) {
                        window.__weatherManager.lightning.triggerFlash();
                    }
                })()
                """
            })
            await asyncio.sleep(0.06)

            shot2 = await send("Page.captureScreenshot", {"format": "png"})
            p2 = os.path.join(ARTIFACTS_DIR, "day18_rain_storm_lightning_flash.png")
            with open(p2, "wb") as f:
                f.write(base64.b64decode(shot2["data"]))
            print(f"[DAY18-WEATHER] Saved {p2}", flush=True)

            # 3. Deploy Road Flare (Vivid Crimson Illumination)
            print("[DAY18-WEATHER] Deploying Road Flare...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (window.__weatherManager) {
                        const mgr = window.__weatherManager;
                        const flarePos = new THREE.Vector3(0, 0.12, 16.0);
                        mgr.spawnRoadFlare(flarePos, new THREE.Vector3(0, 0, -1));
                    }
                })()
                """
            })
            await asyncio.sleep(1.0)

            shot3 = await send("Page.captureScreenshot", {"format": "png"})
            p3 = os.path.join(ARTIFACTS_DIR, "day18_road_flare_crimson_illumination.png")
            with open(p3, "wb") as f:
                f.write(base64.b64decode(shot3["data"]))
            print(f"[DAY18-WEATHER] Saved {p3}", flush=True)

            print("[DAY18-WEATHER] Verification capture complete!", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3.0)
        except Exception:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day18_weather_verification())
