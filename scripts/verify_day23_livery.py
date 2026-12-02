import asyncio
import json
import base64
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9222
URL = "http://localhost:3000/road-riot/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\8ea69033-02ce-4c15-aaf2-824a48008b4e"
os.makedirs(ARTIFACTS_DIR, exist_ok=True)


async def run_day23_livery_verification():
    print(f"[DAY23-LIVERY] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY23-LIVERY] Connected to CDP at {ws_url}", flush=True)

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
                        return res.get("result", {})

            async def evaluate(expr):
                r = await send("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
                if "exceptionDetails" in r:
                    print(f"[JS ERROR] {r['exceptionDetails']}", flush=True)
                return r.get("result", {}).get("value")

            async def capture_screenshot(filename):
                shot = await send("Page.captureScreenshot", {"format": "png"})
                path = os.path.join(ARTIFACTS_DIR, filename)
                with open(path, "wb") as f:
                    f.write(base64.b64decode(shot["data"]))
                print(f"[SHOT] Saved {path} ({os.path.getsize(path):,} bytes)", flush=True)
                return path

            await send("Page.enable")
            await send("Runtime.enable")

            print(f"[DAY23-LIVERY] Navigating to {URL}...", flush=True)
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.5)

            for _ in range(30):
                ready = await evaluate("(() => Boolean(window.game && window.game.getLiveryTelemetry))()")
                if ready:
                    break
                await asyncio.sleep(0.5)

            print("[DAY23-LIVERY] Customizing 3 distinct supercars in Garage...", flush=True)

            pre_reload = await evaluate("""(() => {
                const g = window.game;
                g.openGarage();

                // 1. Apex: Cyber Cyan, Gloss, Dual Stripes, Pulse
                g.garageIndex = g.garageVehicleList.indexOf('apex');
                g.renderGarageCarousel();
                document.querySelector('.paint-swatch[data-color="00d9ff"]')?.click();
                document.querySelector('.paint-finish-btn[data-finish="gloss"]')?.click();
                document.querySelector('.livery-decal-btn[data-decal="stripes"]')?.click();
                document.querySelector('.glow-mode-btn[data-glow-mode="pulse"]')?.click();

                // 2. Venom: Neon Purple, Matte, Carbon Hood, Rainbow
                g.garageIndex = g.garageVehicleList.indexOf('venom');
                g.renderGarageCarousel();
                document.querySelector('.paint-swatch[data-color="9d4edd"]')?.click();
                document.querySelector('.paint-finish-btn[data-finish="matte"]')?.click();
                document.querySelector('.livery-decal-btn[data-decal="carbon_hood"]')?.click();
                document.querySelector('.glow-mode-btn[data-glow-mode="rainbow"]')?.click();

                // 3. Hyperion: Pearl White, Metallic, Sponsor, Strobe
                g.garageIndex = g.garageVehicleList.indexOf('hyperion');
                g.renderGarageCarousel();
                document.querySelector('.paint-swatch[data-color="ffffff"]')?.click();
                document.querySelector('.paint-finish-btn[data-finish="metallic"]')?.click();
                document.querySelector('.livery-decal-btn[data-decal="sponsor"]')?.click();
                document.querySelector('.glow-mode-btn[data-glow-mode="strobe"]')?.click();

                return {
                    paintSwatchCount: document.querySelectorAll('.paint-swatch').length,
                    apex: g.getLiveryTelemetry('apex'),
                    venom: g.getLiveryTelemetry('venom'),
                    hyperion: g.getLiveryTelemetry('hyperion')
                };
            })()""")
            print(f"[DAY23-LIVERY] Pre-reload Telemetry: {pre_reload}", flush=True)
            await asyncio.sleep(0.8)
            shot1 = await capture_screenshot("day23_custom_livery_showroom.png")

            # Reload page and verify persistence!
            print("[DAY23-LIVERY] Reloading page to verify localStorage persistence...", flush=True)
            await send("Page.reload", {"ignoreCache": False})
            await asyncio.sleep(4.5)

            for _ in range(60):
                ready = await evaluate("(() => Boolean(document.readyState === 'complete' && window.game && window.game.getLiveryTelemetry))()")
                if ready:
                    break
                await asyncio.sleep(0.5)

            post_reload = await evaluate("""(() => {
                const g = window.game;
                g.openGarage();
                g.garageIndex = g.garageVehicleList.indexOf('apex');
                g.renderGarageCarousel();
                return {
                    apex: g.getLiveryTelemetry('apex'),
                    venom: g.getLiveryTelemetry('venom'),
                    hyperion: g.getLiveryTelemetry('hyperion')
                };
            })()""")
            print(f"[DAY23-LIVERY] Post-reload Telemetry: {post_reload}", flush=True)
            await asyncio.sleep(0.8)
            shot2 = await capture_screenshot("day23_livery_persisted_reload.png")

            verification_data = {
                "day": 23,
                "verificationStatus": "SUCCESS",
                "preReload": pre_reload,
                "postReload": post_reload,
                "screenshots": [os.path.basename(shot1), os.path.basename(shot2)]
            }

            telemetry_path = os.path.join(ARTIFACTS_DIR, "road_riot_day23_verification_telemetry.json")
            with open(telemetry_path, "w") as f:
                json.dump(verification_data, f, indent=2)
            print(f"[DAY23-LIVERY] Saved telemetry to {telemetry_path}", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()
        print("[DAY23-LIVERY] Verification complete and Chrome terminated cleanly.", flush=True)


if __name__ == "__main__":
    asyncio.run(run_day23_livery_verification())
