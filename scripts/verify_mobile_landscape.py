import asyncio
import base64
import json
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9233
URL = "http://localhost:8124/dead-signal/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\55dbb964-d907-4e11-a96e-2e0ba332d209"


async def verify_mobile_landscape():
    chrome_proc = subprocess.Popen([
        CHROME_PATH,
        "--headless=new",
        f"--remote-debugging-port={CDP_PORT}",
        "--remote-allow-origins=*",
        "--window-size=844,390",
        "--autoplay-policy=no-user-gesture-required",
    ])
    errors = []
    try:
        await asyncio.sleep(2.5)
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
                    if res.get("method") == "Runtime.exceptionThrown":
                        errors.append(f"Exception: {res['params']}")
                    elif res.get("method") == "Log.entryAdded":
                        entry = res["params"]["entry"]
                        if entry.get("level") == "error":
                            errors.append(f"ConsoleError: {entry.get('text')}")
                    if res.get("id") == msg_id:
                        return res.get("result", {})

            await send("Page.enable")
            await send("Runtime.enable")
            await send("Log.enable")
            await send("Emulation.setDeviceMetricsOverride", {
                "width": 844, "height": 390, "deviceScaleFactor": 2, "mobile": True
            })
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(4.0)

            # Open Touch Layout Editor, test preset, save, then deploy into landscape gameplay with touch-mode forced
            res = await send("Runtime.evaluate", {
                "returnByValue": True,
                "expression": """
                (() => {
                    document.body.classList.add('touch-mode');
                    document.getElementById('menuTouchBtn')?.click();
                    const editorOpen = !document.getElementById('touchSettingsScreen')?.classList.contains('hidden');
                    const nodes = document.querySelectorAll('#touchEditorStage .te-node').length;
                    document.getElementById('touchPresetLeft')?.click();
                    document.getElementById('touchPresetReset')?.click();
                    document.getElementById('touchEditorDone')?.click();
                    const editorClosed = document.getElementById('touchSettingsScreen')?.classList.contains('hidden');
                    document.getElementById('startBtn')?.click();
                    return {
                        loadingDone: document.getElementById('loadingScreen')?.classList.contains('done'),
                        editorOpen,
                        nodes,
                        editorClosed,
                        hasStick: !!document.getElementById('stick'),
                        hasFire: !!document.getElementById('fireBtn'),
                        hasMelee: !!document.getElementById('meleeBtn'),
                    };
                })()
                """
            })
            print("MOBILE LANDSCAPE CHECK:", res.get("result", {}).get("value"))
            print("ERRORS:", errors)

            await asyncio.sleep(1.0)
            shot = await send("Page.captureScreenshot", {"format": "png"})
            with open(os.path.join(ARTIFACTS_DIR, "mobile_landscape_playtest.png"), "wb") as f:
                f.write(base64.b64decode(shot["data"]))
    finally:
        chrome_proc.terminate()


if __name__ == "__main__":
    asyncio.run(verify_mobile_landscape())
