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


async def run_bug_hunt():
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

            audit = await evaluate("""(() => {
                const g = window.game;
                const issues = [];

                // 1. Check Day 22 Garage 6-Category Tuning UI & Upgrade Click
                g.openGarage();
                const statBtns = document.querySelectorAll('#garage-stats-list .upgrade-stat-btn');
                const pillBtnsStyleCheck = [];
                document.querySelectorAll('.pill-btn').forEach(b => {
                    const cs = getComputedStyle(b);
                    pillBtnsStyleCheck.push({
                        text: b.textContent.trim(),
                        bg: cs.backgroundColor,
                        border: cs.border,
                        width: b.getBoundingClientRect().width,
                        height: b.getBoundingClientRect().height
                    });
                });

                // Test clicking braking upgrade
                const brakingBtn = document.querySelector('.upgrade-stat-btn[data-stat="braking"]');
                const coinsBefore = g.getEconomyTelemetry().coins;
                if (brakingBtn) brakingBtn.click();
                const coinsAfter = g.getEconomyTelemetry().coins;
                const tuningAfter = g.getTuningTreeTelemetry('apex');

                // Check if braking upgrade actually affects player braking physics!
                // Check if dailyBounties / mileagePass / offlineBank have any visible UI elements in DOM
                const hasDailyBountyUI = Boolean(document.querySelector('#daily-bounties-list, .daily-quest-card, .claim-quest-btn'));
                const hasMileagePassUI = Boolean(document.querySelector('#mileage-pass-panel, .mileage-tier'));
                const hasOfflineBankUI = Boolean(document.querySelector('#offline-bank-modal, .offline-bank-btn'));

                // Check if Day 23 customizer fits inside garage panel without overflow
                const garagePanel = document.querySelector('#garage-modal .garage-panel, #garage-modal');
                const panelRect = garagePanel ? garagePanel.getBoundingClientRect() : null;

                // Test Day 21 & 24 in live race
                g.closeGarage();
                g.gameMode = 'ENDLESS';
                g.startCountdown();
                g.startRun();
                for (let i = 0; i < 60; i++) {
                    g.update(0.05);
                }
                const runDist = g.distance;
                const runTelemetry = {
                    mixdown: g.getMixdownTelemetry(),
                    economy: g.getEconomyTelemetry(),
                    runDist
                };

                return {
                    statBtnCount: statBtns.length,
                    coinsBefore,
                    coinsAfter,
                    brakingStageAfterClick: tuningAfter.stages.braking,
                    pillBtnSample: pillBtnsStyleCheck.slice(0, 3),
                    hasDailyBountyUI,
                    hasMileagePassUI,
                    hasOfflineBankUI,
                    panelRect,
                    runTelemetry
                };
            })()""")

            print("=== BUG HUNT AUDIT ===")
            print(json.dumps(audit, indent=2))
            print("Console errors:", console_errors)
            print("Page errors:", page_errors)
            print("Failed requests (404s etc):", failed_requests)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_bug_hunt())
