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


async def run_day16_spatial_verification():
    print(f"[DAY16-SPATIAL] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY16-SPATIAL] Connected to CDP at {ws_url}", flush=True)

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
                window.__day16Errors = [];
                window.addEventListener('error', e => {
                    window.__day16Errors.push({ msg: e.message, file: e.filename, line: e.lineno });
                });
                """
            })

            print(f"[DAY16-SPATIAL] Navigating to {URL}...", flush=True)
            await send("Page.navigate", {"url": URL})

            # Wait for game initialization
            initialized = False
            for _ in range(40):
                st = await send("Runtime.evaluate", {
                    "expression": "Boolean(window.game && window.game.player && (window.game.audio || window.audio))",
                    "returnByValue": True
                })
                if st.get("result", {}).get("value") is True:
                    initialized = True
                    break
                await asyncio.sleep(0.3)

            if not initialized:
                raise RuntimeError("Game engine failed to initialize within timeout")

            print("[DAY16-SPATIAL] Engine initialized successfully.", flush=True)

            # Ensure Web Audio context is started
            await send("Runtime.evaluate", {
                "expression": """
                if (window.game.audio) {
                    window.game.audio.init();
                    window.game.audio.resume();
                }
                """
            })
            await asyncio.sleep(0.5)

            # --- Test 1: Subterranean Highway Tunnel Reverb ---
            print("[DAY16-SPATIAL] Testing Subterranean Tunnel Convolution Reverb...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.audio.updateSpatialAcoustics({
                    inTunnel: true,
                    tunnelTransition: 1.0,
                    speedKmh: 140,
                    biome: 'highway'
                });
                """
            })
            await asyncio.sleep(0.5)
            tunnel_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getSpatialAcousticsTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            tunnel_shot = await send("Page.captureScreenshot", {"format": "png"})
            tunnel_shot_path = os.path.join(ARTIFACTS_DIR, "day16_tunnel_reverb_active.png")
            with open(tunnel_shot_path, "wb") as f:
                f.write(base64.b64decode(tunnel_shot.get("data", "")))
            print(f"[DAY16-SPATIAL] Tunnel Telemetry: {tunnel_telemetry}, Shot: {tunnel_shot_path}", flush=True)

            # --- Test 2: Atmospheric Acoustic Layers (Rain & Wet Road Spray Hiss) ---
            print("[DAY16-SPATIAL] Testing Rain Patter & Wet Road Spray Hiss...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.audio.updateSpatialAcoustics({
                    inTunnel: false,
                    tunnelTransition: 0.0,
                    roadWetness: 0.95,
                    biome: 'rain',
                    speedKmh: 180
                });
                """
            })
            await asyncio.sleep(0.5)
            rain_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getSpatialAcousticsTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            rain_shot = await send("Page.captureScreenshot", {"format": "png"})
            rain_shot_path = os.path.join(ARTIFACTS_DIR, "day16_rain_wet_asphalt_acoustics.png")
            with open(rain_shot_path, "wb") as f:
                f.write(base64.b64decode(rain_shot.get("data", "")))
            print(f"[DAY16-SPATIAL] Rain Telemetry: {rain_telemetry}, Shot: {rain_shot_path}", flush=True)

            # --- Test 3: Supersonic Aerodynamic Roar (> 300 km/h) ---
            print("[DAY16-SPATIAL] Testing Supersonic Wind Roar Layer at 360 km/h...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.audio.updateSpatialAcoustics({
                    inTunnel: false,
                    roadWetness: 0.0,
                    biome: 'highway',
                    speedKmh: 360
                });
                """
            })
            await asyncio.sleep(0.5)
            supersonic_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getSpatialAcousticsTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            supersonic_shot = await send("Page.captureScreenshot", {"format": "png"})
            supersonic_shot_path = os.path.join(ARTIFACTS_DIR, "day16_supersonic_wind_roar.png")
            with open(supersonic_shot_path, "wb") as f:
                f.write(base64.b64decode(supersonic_shot.get("data", "")))
            print(f"[DAY16-SPATIAL] Supersonic Telemetry: {supersonic_telemetry}, Shot: {supersonic_shot_path}", flush=True)

            # --- Test 4: 3D Positional Panning & Doppler Overtaking ---
            print("[DAY16-SPATIAL] Testing 3D Positional Audio & Doppler Overtake...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.audio.updateSpatialAcoustics({
                    playerX: 0,
                    playerZ: -8,
                    speedKmh: 240,
                    nearbyVehicles: [
                        { id: 'lead_truck_left', x: -6.0, z: -28.0, speed: 90, type: 'truck' },
                        { id: 'pursuit_cruiser_right', x: 4.5, z: 12.0, speed: 210, type: 'police' }
                    ]
                });
                """
            })
            await asyncio.sleep(0.5)
            spatial_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getSpatialAcousticsTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})
            print(f"[DAY16-SPATIAL] Positional Emitters: {spatial_telemetry}", flush=True)

            # Check for console runtime errors
            errors = (await send("Runtime.evaluate", {
                "expression": "window.__day16Errors || []",
                "returnByValue": True
            })).get("result", {}).get("value", [])

            verification_data = {
                "status": "PASSED" if len(errors) == 0 else "FAILED",
                "errors": errors,
                "telemetry": {
                    "tunnel": tunnel_telemetry,
                    "rain_and_wet_road": rain_telemetry,
                    "supersonic_roar": supersonic_telemetry,
                    "positional_and_doppler": spatial_telemetry
                },
                "screenshots": [
                    "day16_tunnel_reverb_active.png",
                    "day16_rain_wet_asphalt_acoustics.png",
                    "day16_supersonic_wind_roar.png"
                ]
            }

            telemetry_path = os.path.join(ARTIFACTS_DIR, "road_riot_day16_verification_telemetry.json")
            with open(telemetry_path, "w") as f:
                json.dump(verification_data, f, indent=2)

            print(f"[DAY16-SPATIAL] Verification completed. Output saved to {telemetry_path}", flush=True)
            print(f"[DAY16-SPATIAL] Total Errors: {len(errors)}", flush=True)
            if errors:
                for err in errors:
                    print(f"  [ERROR] {err}", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except Exception:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day16_spatial_verification())
