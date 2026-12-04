import asyncio
import base64
import json
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9234
URL = "http://localhost:8124/dead-signal/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\55dbb964-d907-4e11-a96e-2e0ba332d209"


async def capture_all():
    chrome_proc = subprocess.Popen([
        CHROME_PATH,
        "--headless=new",
        f"--remote-debugging-port={CDP_PORT}",
        "--remote-allow-origins=*",
        "--window-size=1280,720",
        "--autoplay-policy=no-user-gesture-required",
    ])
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
                    if res.get("id") == msg_id:
                        return res.get("result", {})

            async def snap(filename):
                shot = await send("Page.captureScreenshot", {"format": "png"})
                path = os.path.join(ARTIFACTS_DIR, filename)
                with open(path, "wb") as f:
                    f.write(base64.b64decode(shot["data"]))
                print("Saved", filename)

            await send("Page.enable")
            await send("Runtime.enable")

            # 1. Desktop Menu (1280x720)
            await send("Emulation.setDeviceMetricsOverride", {"width": 1280, "height": 720, "deviceScaleFactor": 1, "mobile": False})
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.5)
            await snap("photo_desktop_menu.png")

            # 2. Desktop Gameplay (1280x720)
            await send("Runtime.evaluate", {"expression": "localStorage.clear(); document.getElementById('startBtn')?.click();"})
            await asyncio.sleep(2.2)
            await snap("photo_desktop_gameplay.png")

            # 3. Phone Landscape Menu (844x390)
            await send("Emulation.setDeviceMetricsOverride", {"width": 844, "height": 390, "deviceScaleFactor": 2, "mobile": True})
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.5)
            await snap("photo_phone_menu.png")

            # 4. Phone Landscape Touch Layout Editor (844x390)
            await send("Runtime.evaluate", {"expression": "document.getElementById('menuTouchBtn')?.click();"})
            await asyncio.sleep(0.5)
            await snap("photo_phone_touch_editor.png")

            # 5. Phone Landscape Gameplay with Touch Controls (844x390)
            await send("Runtime.evaluate", {"expression": "localStorage.clear(); document.getElementById('touchPresetReset')?.click(); document.getElementById('touchEditorDone')?.click(); document.body.classList.add('touch-mode'); document.getElementById('startBtn')?.click();"})
            await asyncio.sleep(2.4)
            await snap("photo_phone_gameplay.png")
    finally:
        chrome_proc.terminate()


if __name__ == "__main__":
    asyncio.run(capture_all())
