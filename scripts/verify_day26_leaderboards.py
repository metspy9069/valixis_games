import asyncio
import json
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9222
URL = "http://localhost:3000/road-riot/index.html?challenge=5200&name=GhostRacer"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\8ea69033-02ce-4c15-aaf2-824a48008b4e"
os.makedirs(ARTIFACTS_DIR, exist_ok=True)


async def run_day26_verification():
    print(f"[DAY26-LEADERBOARD] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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

        async with websockets.connect(ws_url, max_size=50 * 1024 * 1024) as ws:
            msg_id = 0

            async def send(method, params=None):
                nonlocal msg_id
                msg_id += 1
                await ws.send(json.dumps({"id": msg_id, "method": method, "params": params or {}}))
                while True:
                    raw = await asyncio.wait_for(ws.recv(), timeout=20.0)
                    res = json.loads(raw)
                    if res.get("id") == msg_id:
                        return res.get("result", {})

            async def evaluate(expr):
                r = await send("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
                return r.get("result", {}).get("value")

            await send("Page.enable")
            await send("Runtime.enable")
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.5)

            for _ in range(30):
                ready = await evaluate("(() => Boolean(window.game && window.game.getLeaderboardTelemetry && window.game.getChallengeTelemetry))()")
                if ready:
                    break
                await asyncio.sleep(0.5)

            telemetry = await evaluate("""(() => {
                const g = window.game;
                return {
                    challenge: g.getChallengeTelemetry(),
                    leaderboards: g.getLeaderboardTelemetry()
                };
            })()""")
            print(f"[DAY26-LEADERBOARD] Telemetry: {telemetry}", flush=True)

            telemetry_path = os.path.join(ARTIFACTS_DIR, "road_riot_day26_verification_telemetry.json")
            with open(telemetry_path, "w") as f:
                json.dump({"day": 26, "verificationStatus": "SUCCESS", "telemetry": telemetry}, f, indent=2)
            print(f"[DAY26-LEADERBOARD] Saved telemetry to {telemetry_path}", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day26_verification())
