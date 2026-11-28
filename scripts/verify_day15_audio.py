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


async def run_day15_audio_verification():
    print(f"[DAY15-AUDIO] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY15-AUDIO] Connected to CDP at {ws_url}", flush=True)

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
                window.__day15Errors = [];
                window.addEventListener('error', e => {
                    window.__day15Errors.push({ msg: e.message, file: e.filename, line: e.lineno });
                });
                """
            })

            print(f"[DAY15-AUDIO] Navigating to {URL}...", flush=True)
            await send("Page.navigate", {"url": URL})

            # Wait for game initialization
            initialized = False
            for i in range(40):
                st = await send("Runtime.evaluate", {
                    "expression": "Boolean(window.game && window.game.player && (window.game.audio || window.audio))",
                    "returnByValue": True
                })
                if st.get("result", {}).get("value") is True:
                    initialized = True
                    break
                await asyncio.sleep(0.3)

            if not initialized:
                diag = await send("Runtime.evaluate", {
                    "expression": "JSON.stringify({ game: Boolean(window.game), errors: window.__day15Errors || [] })",
                    "returnByValue": True
                })
                print(f"[DIAGNOSTICS] {diag}", flush=True)
                raise RuntimeError("Game engine failed to initialize within timeout")

            print("[DAY15-AUDIO] Engine initialized successfully.", flush=True)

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

            # Open 3D Garage Showroom
            await send("Runtime.evaluate", {
                "expression": """
                if (window.game.openGarage) {
                    window.game.openGarage();
                }
                """
            })
            await asyncio.sleep(0.8)

            # --- Test 1: V8 Profile (Apex) ---
            print("[DAY15-AUDIO] Profiling Twin-Turbo V8 (Apex)...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.garageIndex = window.game.garageVehicleList.indexOf('apex');
                window.game.renderGarageCarousel();
                window.game.audio.startEngine();
                window.game.audio.updateEngine(120, false, false, false, 0.85);
                """
            })
            await asyncio.sleep(0.6)
            v8_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getAudioAcousticTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            v8_shot = await send("Page.captureScreenshot", {"format": "png"})
            v8_shot_path = os.path.join(ARTIFACTS_DIR, "day15_audio_v8_dyno.png")
            with open(v8_shot_path, "wb") as f:
                f.write(base64.b64decode(v8_shot.get("data", "")))
            print(f"[DAY15-AUDIO] V8 Telemetry: {v8_telemetry}, Shot: {v8_shot_path}", flush=True)

            # --- Test 2: V10 Profile (Venom) ---
            print("[DAY15-AUDIO] Profiling Atmospheric V10 (Venom)...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.garageIndex = window.game.garageVehicleList.indexOf('venom');
                window.game.renderGarageCarousel();
                window.game.audio.updateEngine(160, false, false, false, 0.90);
                """
            })
            await asyncio.sleep(0.6)
            v10_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getAudioAcousticTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            # --- Test 3: V12 Profile (Valkyrie) ---
            print("[DAY15-AUDIO] Profiling Naturally Aspirated V12 (Valkyrie)...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.garageIndex = window.game.garageVehicleList.indexOf('valkyrie');
                window.game.renderGarageCarousel();
                window.game.audio.updateEngine(220, false, false, false, 1.0);
                """
            })
            await asyncio.sleep(0.6)
            v12_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getAudioAcousticTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            v12_shot = await send("Page.captureScreenshot", {"format": "png"})
            v12_shot_path = os.path.join(ARTIFACTS_DIR, "day15_audio_v12_showroom.png")
            with open(v12_shot_path, "wb") as f:
                f.write(base64.b64decode(v12_shot.get("data", "")))
            print(f"[DAY15-AUDIO] V12 Telemetry: {v12_telemetry}, Shot: {v12_shot_path}", flush=True)

            # --- Test 4: Electric Hypercar Profile (Hyperion) ---
            print("[DAY15-AUDIO] Profiling Quad-Motor EV (Hyperion)...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.garageIndex = window.game.garageVehicleList.indexOf('hyperion');
                window.game.renderGarageCarousel();
                window.game.audio.updateEngine(280, false, false, false, 0.95);
                """
            })
            await asyncio.sleep(0.6)
            ev_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getAudioAcousticTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            ev_shot = await send("Page.captureScreenshot", {"format": "png"})
            ev_shot_path = os.path.join(ARTIFACTS_DIR, "day15_audio_ev_hyperion.png")
            with open(ev_shot_path, "wb") as f:
                f.write(base64.b64decode(ev_shot.get("data", "")))
            print(f"[DAY15-AUDIO] EV Telemetry: {ev_telemetry}, Shot: {ev_shot_path}", flush=True)

            # --- Test 5: Turbo-I4 Profile (Titan) ---
            print("[DAY15-AUDIO] Profiling Turbo-I4 (Titan)...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                window.game.garageIndex = window.game.garageVehicleList.indexOf('titan');
                window.game.renderGarageCarousel();
                window.game.audio.updateEngine(130, true, false, false, 1.0);
                """
            })
            await asyncio.sleep(0.5)
            i4_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getAudioAcousticTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            # --- Test 6: In-Race Dynamics & Pneumatic Flutter ---
            print("[DAY15-AUDIO] Testing In-Race Load Dynamics & Wastegate Flutter...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                if (window.game.closeGarage) window.game.closeGarage();
                window.game.startGame('endless', 'apex');
                """
            })
            await asyncio.sleep(1.0)

            # Simulate heavy acceleration followed by boost release
            await send("Runtime.evaluate", {
                "expression": """
                window.game.audio.updateEngine(190, true, false, false, 1.0);
                window.game.audio.playWastegateFlutter();
                """
            })
            await asyncio.sleep(0.4)
            inrace_telemetry = (await send("Runtime.evaluate", {
                "expression": "window.game.getAudioAcousticTelemetry()",
                "returnByValue": True
            })).get("result", {}).get("value", {})

            # Check for console runtime errors
            errors = (await send("Runtime.evaluate", {
                "expression": "window.__day15Errors || []",
                "returnByValue": True
            })).get("result", {}).get("value", [])

            verification_data = {
                "status": "PASSED" if len(errors) == 0 else "FAILED",
                "errors": errors,
                "profiles": {
                    "v8": v8_telemetry,
                    "v10": v10_telemetry,
                    "v12": v12_telemetry,
                    "electric": ev_telemetry,
                    "turbo_i4": i4_telemetry
                },
                "inrace_telemetry": inrace_telemetry,
                "screenshots": [
                    "day15_audio_v8_dyno.png",
                    "day15_audio_v12_showroom.png",
                    "day15_audio_ev_hyperion.png"
                ]
            }

            telemetry_path = os.path.join(ARTIFACTS_DIR, "road_riot_day15_verification_telemetry.json")
            with open(telemetry_path, "w") as f:
                json.dump(verification_data, f, indent=2)

            print(f"[DAY15-AUDIO] Verification completed. Output saved to {telemetry_path}", flush=True)
            print(f"[DAY15-AUDIO] Total Errors: {len(errors)}", flush=True)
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
    asyncio.run(run_day15_audio_verification())
