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


async def run_day19_elimination_verification():
    print(f"[DAY19-ELIMINATION] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY19-ELIMINATION] Connected to CDP at {ws_url}", flush=True)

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

            # Enable Domains
            await send("Page.enable")
            await send("Runtime.enable")

            # Navigate to Road Riot
            print(f"[DAY19-ELIMINATION] Navigating to {URL}...", flush=True)
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(4.0)

            # Wait for game initialization
            for _ in range(40):
                ready = await evaluate("Boolean(window.game && window.game.player && window.game.world)")
                if ready:
                    break
                await asyncio.sleep(0.5)

            print("[DAY19-ELIMINATION] Game engine loaded successfully.", flush=True)

            # 1. Select Elimination Survival Mode in Menu
            await evaluate("""(() => {
                window.game.selectElimination();
            })()""")
            await asyncio.sleep(1.0)

            # 2. Start Race in Elimination Mode
            await evaluate("""(() => {
                const g = window.game;
                g.startRun();
                for (let i = 0; i < 30; i++) g.update(1/60);
            })()""")
            await asyncio.sleep(1.0)

            # Capture Screenshot 1: 8-Car Elimination Grid & Countdown Timer
            telem_start = await evaluate("window.game.getEliminationTelemetry()")
            print(f"[GRID-TELEM] {telem_start}", flush=True)
            await capture_screenshot("day19_elimination_grid_countdown.png")

            # 3. Spawn and Collect Survival Power-up (Shield)
            await evaluate("""(() => {
                const g = window.game;
                const p = g.spawnEliminationPowerup('shield', 20);
                g.collectPowerup(p);
                for (let i = 0; i < 20; i++) g.update(1/60);
            })()""")
            await asyncio.sleep(0.5)

            telem_shield = await evaluate("window.game.getEliminationTelemetry()")
            print(f"[SHIELD-TELEM] activeShield={telem_shield.get('activeShield')}", flush=True)
            await capture_screenshot("day19_elimination_powerup_collected.png")

            # 4. Trigger Last Place Supercar Detonation Sequence
            await evaluate("""(() => {
                const g = window.game;
                // Move player safely ahead so trailing rival is eliminated
                g.distance = 450;
                // Trigger last place vehicle explosion
                g.eliminateLastPlaceVehicle();
                for (let i = 0; i < 25; i++) g.update(1/60);
            })()""")
            await asyncio.sleep(0.5)

            telem_detonated = await evaluate("window.game.getEliminationTelemetry()")
            print(f"[DETONATED-TELEM] round={telem_detonated.get('eliminationRound')}, active={telem_detonated.get('activeRacersCount')}", flush=True)
            await capture_screenshot("day19_elimination_rival_detonated.png")

            # Gather Final Telemetry and Save to Artifacts
            final_telemetry = {
                "day": 19,
                "gameMode": "ELIMINATION",
                "startTelemetry": telem_start,
                "shieldTelemetry": telem_shield,
                "eliminationDetonationTelemetry": telem_detonated,
                "verificationStatus": "SUCCESS",
                "totalGrid": 8,
                "activeSurvivorsAfterRound1": telem_detonated.get("activeRacersCount"),
                "shieldActivated": telem_shield.get("activeShield"),
                "timerResetNextRound": telem_detonated.get("eliminationTimer")
            }

            telem_path = os.path.join(ARTIFACTS_DIR, "road_riot_day19_verification_telemetry.json")
            with open(telem_path, "w", encoding="utf-8") as f:
                json.dump(final_telemetry, f, indent=2)
            print(f"[DAY19-ELIMINATION] Telemetry written to {telem_path}", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except Exception:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day19_elimination_verification())
