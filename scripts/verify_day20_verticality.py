import asyncio
import json
import base64
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9228
URL = "http://localhost:3000/dead-signal/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\55dbb964-d907-4e11-a96e-2e0ba332d209"
os.makedirs(ARTIFACTS_DIR, exist_ok=True)


async def run_day20_verticality_verification():
    print(f"[DAY20-VERT] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY20-VERT] Connected to CDP at {ws_url}", flush=True)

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

            print("[DAY20-VERT] Navigating to Dead Signal...", flush=True)
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.5)

            # Start game
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    const startBtn = document.getElementById('startBtn');
                    if (startBtn) startBtn.click();
                })()
                """
            })
            await asyncio.sleep(1.5)

            # -------------------------------------------------------------
            # Scene 1: Subway Underpass Subterranean Concourse (Y = -4.5m)
            # -------------------------------------------------------------
            print("[DAY20-VERT] Staging Scene 1: Subway Station Underpass & Tiled Tunnel...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (window.__player) {
                        window.__player.pos.set(-8.0, -4.5, 18.0);
                        window.__player.yaw = -Math.PI * 0.5; // looking down the tiled tunnel along +X
                        window.__player.pitch = -0.04;
                    }
                    const banner = document.getElementById('banner');
                    if (banner) banner.style.display = 'none';
                    const hint = document.getElementById('hint');
                    if (hint) {
                        hint.textContent = 'METRO LINE 4 — SUBTERRANEAN UNDERPASS CONCOURSE (Y = -4.5M)';
                        hint.classList.add('show');
                        hint.style.opacity = '1';
                    }
                })()
                """
            })
            await asyncio.sleep(1.2)

            shot1 = await send("Page.captureScreenshot", {"format": "png"})
            shot1_path = os.path.join(ARTIFACTS_DIR, "day20_subway_underpass_tiled_tunnel.png")
            with open(shot1_path, "wb") as f:
                f.write(base64.b64decode(shot1["data"]))
            print(f"[DAY20-VERT] Saved Scene 1 artifact -> {shot1_path}", flush=True)

            # -------------------------------------------------------------
            # Scene 2: Elevated Catwalk Snipers' Nest & Fire Escape Ladder
            # -------------------------------------------------------------
            print("[DAY20-VERT] Staging Scene 2: Catwalk Sniper Perch (Y = 8.5m) & Fire Escape...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (window.__player) {
                        // Position player on elevated catwalk sniper perch overlooking central crossroads
                        window.__player.pos.set(13.8, 8.5, -17.5);
                        window.__player.yaw = Math.PI * 0.85; // looking southwest across depot intersection
                        window.__player.pitch = -0.22; // angled downward
                    }
                    const hint = document.getElementById('hint');
                    if (hint) {
                        hint.textContent = 'ELEVATED CATWALK SNIPER PERCH (Y = 8.5M) [W / S TO CLIMB LADDER]';
                        hint.classList.add('show');
                        hint.style.opacity = '1';
                    }
                })()
                """
            })
            await asyncio.sleep(1.2)

            shot2 = await send("Page.captureScreenshot", {"format": "png"})
            shot2_path = os.path.join(ARTIFACTS_DIR, "day20_catwalk_fire_escape_sniper_perch.png")
            with open(shot2_path, "wb") as f:
                f.write(base64.b64decode(shot2["data"]))
            print(f"[DAY20-VERT] Saved Scene 2 artifact -> {shot2_path}", flush=True)

            # -------------------------------------------------------------
            # Scene 3: Zipline Escape Wire Descent
            # -------------------------------------------------------------
            print("[DAY20-VERT] Staging Scene 3: Zipline Escape Wire Descent...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (window.__player) {
                        // Position player at Citadel roof zipline cable anchor point
                        window.__player.pos.set(2.5, 3.8, -66.0);
                        window.__player.yaw = 0.04; // looking north along high-speed zipline wire towards depot
                        window.__player.pitch = -0.16;
                    }
                    const hint = document.getElementById('hint');
                    if (hint) {
                        hint.textContent = 'ZIPLINE ESCAPE WIRE — 14.5 M/S HIGH-SPEED EVACUATION [E]';
                        hint.classList.add('show');
                        hint.style.opacity = '1';
                    }
                })()
                """
            })
            await asyncio.sleep(1.2)

            shot3 = await send("Page.captureScreenshot", {"format": "png"})
            shot3_path = os.path.join(ARTIFACTS_DIR, "day20_zipline_escape_wire_descent.png")
            with open(shot3_path, "wb") as f:
                f.write(base64.b64decode(shot3["data"]))
            print(f"[DAY20-VERT] Saved Scene 3 artifact -> {shot3_path}", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3.0)
        except Exception:
            chrome_proc.kill()
        print("[DAY20-VERT] Chrome headless process terminated.", flush=True)


if __name__ == "__main__":
    asyncio.run(run_day20_verticality_verification())
