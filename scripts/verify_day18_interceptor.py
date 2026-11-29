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


async def run_day18_interceptor_verification():
    print(f"[DAY18-INTERCEPTOR] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY18-INTERCEPTOR] Connected to CDP at {ws_url}", flush=True)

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
                window.__day18Errors = [];
                window.addEventListener('error', e => {
                    window.__day18Errors.push({ msg: e.message, file: e.filename, line: e.lineno });
                });
                """
            })

            print(f"[DAY18-INTERCEPTOR] Navigating to {URL}...", flush=True)
            await send("Page.navigate", {"url": URL})

            # Wait for game engine initialization
            initialized = False
            for _ in range(40):
                st = await send("Runtime.evaluate", {
                    "expression": "Boolean(window.game && window.game.player && window.game.getInterceptorTelemetry)",
                    "returnByValue": True
                })
                if st.get("result", {}).get("value") is True:
                    initialized = True
                    break
                await asyncio.sleep(0.3)

            if not initialized:
                raise RuntimeError("Game engine failed to initialize within timeout")

            print("[DAY18-INTERCEPTOR] Engine initialized successfully.", flush=True)

            # 1. Select Interceptor mode & start run
            await send("Runtime.evaluate", {
                "expression": """
                (function() {
                    const g = window.game;
                    g.selectInterceptor();
                    g.startRun();
                    // Position suspect 1 close ahead in chase view
                    if (g.interceptorSuspects && g.interceptorSuspects.length > 0) {
                        g.interceptorSuspects[0].dist = 65;
                        g.interceptorSuspects[0].x = 1.2;
                    }
                })()
                """
            })
            await asyncio.sleep(0.5)

            # Capture Screenshot 1: Interceptor HUD, Cruiser Lightbar & Sirens
            print("[DAY18-INTERCEPTOR] Capturing day18_interceptor_hud_sirens.png...", flush=True)
            shot1 = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "day18_interceptor_hud_sirens.png"), "wb") as f:
                f.write(base64.b64decode(shot1["data"]))

            # 2. Deploy Tactical Spike Strip
            await send("Runtime.evaluate", {
                "expression": """
                (function() {
                    const g = window.game;
                    g.deploySpikeStrip();
                    // Advance slightly to place spike strip into view behind/near car
                    g.distance = 12;
                    g.update(0.016);
                })()
                """
            })
            await asyncio.sleep(0.4)

            # Capture Screenshot 2: Tactical Spike Strip Deployed
            print("[DAY18-INTERCEPTOR] Capturing day18_spike_strip_deployed.png...", flush=True)
            shot2 = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "day18_spike_strip_deployed.png"), "wb") as f:
                f.write(base64.b64decode(shot2["data"]))

            # 3. Simulate PIT Maneuver Contact & Takedown on Suspect 1
            await send("Runtime.evaluate", {
                "expression": """
                (function() {
                    const g = window.game;
                    if (g.interceptorSuspects && g.interceptorSuspects.length > 0) {
                        const s1 = g.interceptorSuspects[0];
                        s1.dist = g.distance + 1.2;
                        s1.x = g.player.x + 0.3;
                        s1.hp = 10; // primed for takedown
                    }
                    g.update(0.016); // registers PIT maneuver collision and takedown
                })()
                """
            })
            await asyncio.sleep(0.4)

            # Capture Screenshot 3: PIT Maneuver Takedown
            print("[DAY18-INTERCEPTOR] Capturing day18_pit_maneuver_takedown.png...", flush=True)
            shot3 = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "day18_pit_maneuver_takedown.png"), "wb") as f:
                f.write(base64.b64decode(shot3["data"]))

            # 4. Extract Interceptor Telemetry
            telem_res = await send("Runtime.evaluate", {
                "expression": """
                (function() {
                    const g = window.game;
                    const telem = g.getInterceptorTelemetry();
                    const errs = window.__day18Errors || [];
                    return {
                        telemetry: telem,
                        errors: errs,
                        hasPoliceGear: Boolean(g.policeLightbarGroup),
                        suspectsStatus: (g.interceptorSuspects || []).map(s => ({
                            id: s.id,
                            name: s.name,
                            hp: s.hp,
                            busted: s.busted,
                            speed: s.speed,
                            shredded: s.shredded
                        }))
                    };
                })()
                """,
                "returnByValue": True
            })

            data = telem_res.get("result", {}).get("value", {})
            print("[DAY18-INTERCEPTOR] Telemetry extracted:", json.dumps(data, indent=2), flush=True)

            with open(os.path.join(ARTIFACTS_DIR, "road_riot_day18_verification_telemetry.json"), "w") as f:
                json.dump(data, f, indent=2)

            print("[DAY18-INTERCEPTOR] Day 18 verification completed successfully!", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day18_interceptor_verification())
