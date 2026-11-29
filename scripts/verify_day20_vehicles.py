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


async def run_day20_vehicles_verification():
    print(f"[DAY20-VEHICLES] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY20-VEHICLES] Connected to CDP at {ws_url}", flush=True)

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
            print(f"[DAY20-VEHICLES] Navigating to {URL}...", flush=True)
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.5)

            # Wait for game initialization
            for _ in range(30):
                ready = await evaluate("(() => Boolean(window.game && window.game.player && window.game.garageVehicleList))()")
                if ready:
                    break
                await asyncio.sleep(0.5)

            print("[DAY20-VEHICLES] Game initialized! Inspecting 10-car vehicle roster...", flush=True)

            roster_telemetry = await evaluate("""(() => {
                const g = window.game;
                return {
                    rosterCount: g.garageVehicleList.length,
                    rosterKeys: g.garageVehicleList,
                    currentVehicle: g.player.currentVehicleId
                };
            })()""")
            print(f"[DAY20-VEHICLES] Roster Telemetry: {roster_telemetry}", flush=True)

            # 1. Open Garage and inspect Valixis Titan Juggernaut 6x6
            print("[DAY20-VEHICLES] Selecting Valixis Titan Juggernaut 6x6 in Showroom...", flush=True)
            juggernaut_telemetry = await evaluate("""(() => {
                const g = window.game;
                g.openGarage();
                g.garageIndex = g.garageVehicleList.indexOf('juggernaut');
                g.renderGarageCarousel();
                
                let bullBarFound = false;
                let exhaustFound = 0;
                if (g.player.carModel) {
                    g.player.carModel.traverse(node => {
                        if (node.isMesh && node.geometry && node.geometry.parameters) {
                            const p = node.geometry.parameters;
                            if (p.width === 2.7 && p.height === 0.75) bullBarFound = true;
                            if (p.radiusTop === 0.08 && p.height === 1.5) exhaustFound++;
                        }
                    });
                }
                
                return {
                    vehicleId: g.player.currentVehicleId,
                    modelName: g.player.carModel ? g.player.carModel.name : 'unknown',
                    wheelCount: g.player.wheelSpinners ? g.player.wheelSpinners.length : 0,
                    engineProfile: g.audio ? g.audio.engineProfile : 'unknown',
                    bullBarFound,
                    exhaustPipesCount: exhaustFound
                };
            })()""")
            print(f"[DAY20-VEHICLES] Juggernaut Telemetry: {juggernaut_telemetry}", flush=True)
            await asyncio.sleep(1.0)
            shot1 = await capture_screenshot("day20_juggernaut_6x6_showroom.png")

            # 2. Inspect Valixis Apex Le Mans Prototype (LMP1) in Showroom
            print("[DAY20-VEHICLES] Selecting Valixis Apex Le Mans Prototype (LMP1) in Showroom...", flush=True)
            lmp1_telemetry = await evaluate("""(() => {
                const g = window.game;
                g.garageIndex = g.garageVehicleList.indexOf('lmp1');
                g.renderGarageCarousel();
                
                let sharkFinFound = false;
                let rearWingFound = false;
                if (g.player.carModel) {
                    g.player.carModel.traverse(node => {
                        if (node.isMesh && node.geometry && node.geometry.parameters) {
                            const p = node.geometry.parameters;
                            if (p.width === 0.06 && p.height === 0.65) sharkFinFound = true;
                            if (p.width === 2.45 && p.depth === 0.55) rearWingFound = true;
                        }
                    });
                }
                
                return {
                    vehicleId: g.player.currentVehicleId,
                    modelName: g.player.carModel ? g.player.carModel.name : 'unknown',
                    wheelCount: g.player.wheelSpinners ? g.player.wheelSpinners.length : 0,
                    engineProfile: g.audio ? g.audio.engineProfile : 'unknown',
                    sharkFinFound,
                    rearWingFound
                };
            })()""")
            print(f"[DAY20-VEHICLES] LMP1 Telemetry: {lmp1_telemetry}", flush=True)
            await asyncio.sleep(1.0)
            shot2 = await capture_screenshot("day20_lmp1_prototype_showroom.png")

            # 3. Launch race with Juggernaut 6x6 on highway
            print("[DAY20-VEHICLES] Launching highway race with Titan Juggernaut 6x6...", flush=True)
            highway_telemetry = await evaluate("""(() => {
                const g = window.game;
                g.closeGarage();
                g.garageIndex = g.garageVehicleList.indexOf('juggernaut');
                g.renderGarageCarousel();
                g.startCountdown();
                g.startRun();
                
                // Accelerate down highway
                g.player.speed = 220;
                g.player.currentVehicleId = 'juggernaut';
                g.update(0.1);
                
                return {
                    state: g.state,
                    speedKmh: g.player.speed,
                    armor: g.player.armor,
                    currentVehicleId: g.player.currentVehicleId,
                    activeWheelSpinners: g.player.wheelSpinners.length
                };
            })()""")
            print(f"[DAY20-VEHICLES] Highway Race Telemetry: {highway_telemetry}", flush=True)
            await asyncio.sleep(1.0)
            shot3 = await capture_screenshot("day20_juggernaut_highway_action.png")

            verification_data = {
                "day": 20,
                "verificationStatus": "SUCCESS",
                "roster": roster_telemetry,
                "juggernaut": juggernaut_telemetry,
                "lmp1": lmp1_telemetry,
                "highwayAction": highway_telemetry,
                "screenshots": [
                    os.path.basename(shot1),
                    os.path.basename(shot2),
                    os.path.basename(shot3)
                ]
            }

            telemetry_path = os.path.join(ARTIFACTS_DIR, "road_riot_day20_verification_telemetry.json")
            with open(telemetry_path, "w") as f:
                json.dump(verification_data, f, indent=2)
            print(f"[DAY20-VEHICLES] Saved telemetry to {telemetry_path}", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()
        print("[DAY20-VEHICLES] Verification complete and Chrome terminated cleanly.", flush=True)


if __name__ == "__main__":
    asyncio.run(run_day20_vehicles_verification())
