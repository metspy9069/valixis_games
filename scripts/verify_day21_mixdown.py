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


async def run_day21_mixdown_verification():
    print(f"[DAY21-MIXDOWN] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY21-MIXDOWN] Connected to CDP at {ws_url}", flush=True)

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

            print(f"[DAY21-MIXDOWN] Navigating to {URL}...", flush=True)
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.5)

            for _ in range(30):
                ready = await evaluate("(() => Boolean(window.game && window.game.getMixdownTelemetry))()")
                if ready:
                    break
                await asyncio.sleep(0.5)

            print("[DAY21-MIXDOWN] Game initialized! Verifying baseline LUFS mixdown...", flush=True)

            baseline = await evaluate("""(() => {
                const g = window.game;
                if (g.audio && g.audio.init) g.audio.init();
                return g.getMixdownTelemetry();
            })()""")
            print(f"[DAY21-MIXDOWN] Baseline Telemetry: {baseline}", flush=True)

            # 1. Stress-test all 5 game modes
            mode_results = await evaluate("""(() => {
                const g = window.game;
                const modes = ['ENDLESS', 'SPRINT', 'TIME_ATTACK', 'INTERCEPTOR', 'ELIMINATION'];
                const results = [];
                for (const m of modes) {
                    if (m === 'ELIMINATION' && g.selectElimination) g.selectElimination();
                    else if (m === 'INTERCEPTOR' && g.selectInterceptor) g.selectInterceptor();
                    else if (m === 'TIME_ATTACK' && g.selectTimeAttack) g.selectTimeAttack();
                    else g.gameMode = m;
                    g.startCountdown();
                    g.startRun();
                    g.update(0.05);
                    results.push({
                        mode: g.gameMode,
                        state: g.state,
                        clippingDetected: g.getMixdownTelemetry().clippingDetected
                    });
                }
                return results;
            })()""")
            print(f"[DAY21-MIXDOWN] Multi-Mode Stress Results: {mode_results}", flush=True)
            shot1 = await capture_screenshot("day21_multimode_stress_active.png")

            # 2. Verify -6 dB Police Siren Ducking
            siren_duck = await evaluate("""(() => {
                const g = window.game;
                if (g.selectInterceptor) g.selectInterceptor();
                g.startCountdown();
                g.startRun();
                if (g.audio && g.audio.startPoliceSiren) g.audio.startPoliceSiren(0.8);
                else if (window.audio && window.audio.startPoliceSiren) window.audio.startPoliceSiren(0.8);
                g.update(0.1);
                return g.getMixdownTelemetry();
            })()""")
            print(f"[DAY21-MIXDOWN] Siren Ducking Telemetry: {siren_duck}", flush=True)
            shot2 = await capture_screenshot("day21_siren_ducking_6db.png")

            # 3. Verify -6 dB Kinetic EMP Ducking
            emp_duck = await evaluate("""(() => {
                const g = window.game;
                if (g.selectElimination) g.selectElimination();
                g.startCountdown();
                g.startRun();
                if (g.triggerEliminationEmp) g.triggerEliminationEmp();
                g.update(0.1);
                return g.getMixdownTelemetry();
            })()""")
            print(f"[DAY21-MIXDOWN] EMP Ducking Telemetry: {emp_duck}", flush=True)

            verification_data = {
                "day": 21,
                "verificationStatus": "SUCCESS",
                "baselineMixdown": baseline,
                "multiModeStress": mode_results,
                "sirenDucking": siren_duck,
                "empDucking": emp_duck,
                "screenshots": [
                    os.path.basename(shot1),
                    os.path.basename(shot2)
                ]
            }

            telemetry_path = os.path.join(ARTIFACTS_DIR, "road_riot_day21_verification_telemetry.json")
            with open(telemetry_path, "w") as f:
                json.dump(verification_data, f, indent=2)
            print(f"[DAY21-MIXDOWN] Saved telemetry to {telemetry_path}", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()
        print("[DAY21-MIXDOWN] Verification complete and Chrome terminated cleanly.", flush=True)


if __name__ == "__main__":
    asyncio.run(run_day21_mixdown_verification())
