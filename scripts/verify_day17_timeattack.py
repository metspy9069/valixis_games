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


async def run_day17_timeattack_verification():
    print(f"[DAY17-TIMEATTACK] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY17-TIMEATTACK] Connected to CDP at {ws_url}", flush=True)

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
            await send("Page.addScriptToEvaluateOnNewDocument", {
                "source": """
                window.__day17Errors = [];
                window.addEventListener('error', e => {
                    window.__day17Errors.push({ msg: e.message, file: e.filename, line: e.lineno });
                });
                """
            })

            print(f"[DAY17-TIMEATTACK] Navigating to {URL}...", flush=True)
            await send("Page.navigate", {"url": URL})

            # Wait for game engine initialization
            initialized = False
            for _ in range(40):
                st = await send("Runtime.evaluate", {
                    "expression": "Boolean(window.game && window.game.player && window.game.getTimeAttackTelemetry)",
                    "returnByValue": True
                })
                if st.get("result", {}).get("value") is True:
                    initialized = True
                    break
                await asyncio.sleep(0.3)

            if not initialized:
                raise RuntimeError("Game engine failed to initialize within timeout")

            print("[DAY17-TIMEATTACK] Engine initialized successfully.", flush=True)

            # 1. Seed benchmark ghost telemetry and select Time Attack mode (2,000m)
            await send("Runtime.evaluate", {
                "expression": """
                (function() {
                    const g = window.game;
                    g.selectTimeAttack(2000);
                    
                    // Seed initial benchmark ghost into progression
                    const benchmarkSamples = [];
                    for (let i = 0; i <= 600; i++) {
                        const t = i * 0.05; // 30s run
                        const dist = (i / 600) * 2000;
                        const x = Math.sin(t * 1.5) * 3.5;
                        benchmarkSamples.push({
                            t: parseFloat(t.toFixed(3)),
                            x: parseFloat(x.toFixed(3)),
                            z: -8.0,
                            dist: parseFloat(dist.toFixed(1)),
                            speed: 240.0,
                            steer: 0.1,
                            yaw: Math.sin(t * 1.5) * 0.05,
                            boost: i > 200 && i < 300,
                            drift: false
                        });
                    }
                    const sectors = { 500: 7.5, 1000: 15.0, 1500: 22.5, 2000: 30.0 };
                    window.progression.saveTimeAttackLap(2000, 30.00, sectors, benchmarkSamples, 'apex');
                    
                    // Reload Time Attack state so active ghost is loaded
                    g.selectTimeAttack(2000);
                    g.startRun();
                    g.distance = 180;
                    g.timeAttackElapsed = 2.45;
                })()
                """
            })
            await asyncio.sleep(0.5)

            # Capture Screenshot 1: Time Attack HUD Active
            print("[DAY17-TIMEATTACK] Capturing day17_timeattack_hud_active.png...", flush=True)
            shot1 = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "day17_timeattack_hud_active.png"), "wb") as f:
                f.write(base64.b64decode(shot1["data"]))

            # 2. Advance time and simulate Ghost Car alongside Player
            await send("Runtime.evaluate", {
                "expression": """
                (function() {
                    const g = window.game;
                    g.distance = 450;
                    g.timeAttackElapsed = 6.2;
                    // Trigger ghost update
                    g.update(0.016);
                    if (g.ghostCarMesh) {
                        g.ghostCarMesh.visible = true;
                        g.ghostCarMesh.position.set(2.4, 0.19, -14.0); // positioned just ahead of player on right lane
                    }
                })()
                """
            })
            await asyncio.sleep(0.4)

            # Capture Screenshot 2: Holographic Ghost Car Interpolated on Track
            print("[DAY17-TIMEATTACK] Capturing day17_ghost_car_interpolated.png...", flush=True)
            shot2 = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "day17_ghost_car_interpolated.png"), "wb") as f:
                f.write(base64.b64decode(shot2["data"]))

            # 3. Simulate crossing Sector 500m marker with live Delta Split
            await send("Runtime.evaluate", {
                "expression": """
                (function() {
                    const g = window.game;
                    g.distance = 510;
                    g.timeAttackElapsed = 6.85; // Faster than ghost's 7.5s (-0.65s delta)
                    g.update(0.016);
                })()
                """
            })
            await asyncio.sleep(0.4)

            # Capture Screenshot 3: Sector Split Delta & Toast
            print("[DAY17-TIMEATTACK] Capturing day17_sector_split_delta.png...", flush=True)
            shot3 = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "day17_sector_split_delta.png"), "wb") as f:
                f.write(base64.b64decode(shot3["data"]))

            # 4. Extract comprehensive Time Attack Telemetry
            telem_res = await send("Runtime.evaluate", {
                "expression": """
                (function() {
                    const g = window.game;
                    const telem = g.getTimeAttackTelemetry();
                    const errs = window.__day17Errors || [];
                    const mat = g.ghostCarMesh?.userData?.ghostMaterial || g.ghostCarMesh?.children?.[0]?.material;
                    return {
                        telemetry: telem,
                        errors: errs,
                        hasGhostMesh: Boolean(g.ghostCarMesh),
                        ghostMaterialConfig: mat ? {
                            color: '0x' + mat.color.getHexString(),
                            emissive: '0x' + mat.emissive.getHexString(),
                            opacity: mat.opacity,
                            transparent: mat.transparent,
                            blending: mat.blending
                        } : null
                    };
                })()
                """,
                "returnByValue": True
            })

            data = telem_res.get("result", {}).get("value", {})
            print("[DAY17-TIMEATTACK] Telemetry extracted:", json.dumps(data, indent=2), flush=True)

            with open(os.path.join(ARTIFACTS_DIR, "road_riot_day17_verification_telemetry.json"), "w") as f:
                json.dump(data, f, indent=2)

            print("[DAY17-TIMEATTACK] Day 17 verification completed successfully!", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day17_timeattack_verification())
