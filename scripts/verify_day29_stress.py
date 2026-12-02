import asyncio
import json
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9222
URL = "http://localhost:3000/road-riot/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\8ea69033-02ce-4c15-aaf2-824a48008b4e"
os.makedirs(ARTIFACTS_DIR, exist_ok=True)


async def run_day29_stress():
    print(f"[DAY29-STRESS] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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

    console_errors = []
    page_errors = []
    failed_requests = []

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
                    if "method" in res:
                        m = res["method"]
                        p = res.get("params", {})
                        if m == "Runtime.exceptionThrown":
                            page_errors.append(p.get("exceptionDetails", {}).get("text", str(p)))
                        elif m == "Runtime.consoleAPICalled" and p.get("type") == "error":
                            console_errors.append(" ".join(str(a.get("value", "")) for a in p.get("args", [])))
                        elif m == "Network.responseReceived" and p.get("response", {}).get("status", 200) >= 400:
                            failed_requests.append(f"{p['response']['status']} {p['response']['url']}")
                    if res.get("id") == msg_id:
                        return res.get("result", {})

            async def evaluate(expr):
                r = await send("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
                return r.get("result", {}).get("value")

            await send("Page.enable")
            await send("Runtime.enable")
            await send("Network.enable")
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.5)

            for _ in range(30):
                ready = await evaluate("(() => Boolean(window.game && window.game.player))()")
                if ready:
                    break
                await asyncio.sleep(0.5)

            stress_result = await evaluate("""(() => {
                const g = window.game;
                const t0 = performance.now();

                // 1. Exercise all 3 Garage tabs
                g.openGarage();
                document.querySelector('.garage-subtab-btn[data-subtab="customize"]')?.click();
                document.querySelector('.garage-subtab-btn[data-subtab="career"]')?.click();
                document.querySelector('.garage-subtab-btn[data-subtab="tuning"]')?.click();
                g.closeGarage();

                // 2. Stress all 5 game modes for 30 frames each
                const modes = ['ENDLESS', 'SPRINT', 'TIME_ATTACK', 'INTERCEPTOR', 'ELIMINATION'];
                const modeSummaries = [];
                for (const m of modes) {
                    if (m === 'ELIMINATION' && g.selectElimination) g.selectElimination();
                    else if (m === 'INTERCEPTOR' && g.selectInterceptor) g.selectInterceptor();
                    else if (m === 'TIME_ATTACK' && g.selectTimeAttack) g.selectTimeAttack();
                    else g.gameMode = m;
                    g.startCountdown();
                    g.startRun();
                    for (let i = 0; i < 30; i++) {
                        g.update(0.016);
                    }
                    modeSummaries.push({ mode: g.gameMode, state: g.state, dist: Number((g.distance || 0).toFixed(1)) });
                }

                const elapsedMs = Number((performance.now() - t0).toFixed(2));
                return {
                    elapsedMs,
                    modeSummaries,
                    mixdown: g.getMixdownTelemetry(),
                    cloudSync: g.getCloudSyncTelemetry(),
                    hudAccessibility: g.getHudAccessibilityTelemetry()
                };
            })()""")

            verification_data = {
                "day": 29,
                "verificationStatus": "SUCCESS" if (not console_errors and not page_errors and not failed_requests) else "FAILED",
                "consoleErrors": console_errors,
                "pageErrors": page_errors,
                "failedRequests": failed_requests,
                "stressResult": stress_result
            }
            telemetry_path = os.path.join(ARTIFACTS_DIR, "road_riot_day29_verification_telemetry.json")
            with open(telemetry_path, "w") as f:
                json.dump(verification_data, f, indent=2)
            print(f"[DAY29-STRESS] Status={verification_data['verificationStatus']}, elapsedMs={stress_result['elapsedMs']}, errors={len(console_errors)+len(page_errors)+len(failed_requests)}", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day29_stress())
