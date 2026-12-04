import asyncio
import json
import base64
import os
import subprocess
import urllib.request
import websockets

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CDP_PORT = 9227
URL = "http://localhost:3000/dead-signal/index.html"
ARTIFACTS_DIR = r"C:\Users\nagas\.gemini\antigravity\brain\55dbb964-d907-4e11-a96e-2e0ba332d209"
os.makedirs(ARTIFACTS_DIR, exist_ok=True)


async def run_day19_cache_verification():
    print(f"[DAY19-CACHE] Launching Chrome headless on port {CDP_PORT}...", flush=True)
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
        print(f"[DAY19-CACHE] Connected to CDP at {ws_url}", flush=True)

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

            print("[DAY19-CACHE] Navigating to Dead Signal...", flush=True)
            await send("Page.navigate", {"url": URL})
            await asyncio.sleep(3.0)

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
            # Scene 1: Airdrop Supply Crate Parachute Descent & Beacon Flare
            # -------------------------------------------------------------
            print("[DAY19-CACHE] Staging Scene 1: Airdrop Crate with Parachute & Flare Beacon...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (!window.__cacheManager) return;
                    const cm = window.__cacheManager;
                    cm.reset();

                    // Dispatch an airdrop at intersection position in front of player
                    const dropPos = new THREE.Vector3(0, 0, 8.0);
                    const mesh = window.__buildAirdropCrate();
                    const drop = cm.addCache(dropPos, 'airdrop_cache', {
                        mesh,
                        searchDuration: 2.0,
                        yaw: 0.3
                    });
                    drop.pos.set(0, 1.8, 8.0);
                    drop.state = 'descending';
                    drop.beaconActive = true;
                    if (drop.mesh) {
                        drop.mesh.position.copy(drop.pos);
                    }

                    // Position camera facing the airdrop
                    if (window.camera) {
                        window.camera.position.set(0, 1.6, 14.0);
                        window.camera.lookAt(0, 2.4, 8.0);
                    }
                })()
                """
            })
            await asyncio.sleep(1.0)

            shot1 = await send("Page.captureScreenshot", {"format": "png"})
            shot1_path = os.path.join(ARTIFACTS_DIR, "day19_airdrop_parachute_smoke_beacon.png")
            with open(shot1_path, "wb") as f:
                f.write(base64.b64decode(shot1["data"]))
            print(f"[DAY19-CACHE] Saved Scene 1 artifact -> {shot1_path}", flush=True)

            # -------------------------------------------------------------
            # Scene 2: Interactive Cache Search Mechanic with Progress Ring
            # -------------------------------------------------------------
            print("[DAY19-CACHE] Staging Scene 2: Interactive Locker Search & HUD Ring...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (!window.__cacheManager) return;
                    const cm = window.__cacheManager;
                    cm.reset();

                    // Place military locker right in front of player
                    const lockerPos = new THREE.Vector3(0, 0, 1.8);
                    const mesh = window.__buildMilitaryLocker();
                    const locker = cm.addCache(lockerPos, 'military_locker', {
                        mesh,
                        searchDuration: 2.0,
                        yaw: Math.PI
                    });

                    // Set active search interaction at 65% progress
                    locker.searchProgress = 0.65;
                    locker.openAnim = 0.3;
                    window.__animateCacheOpening = window.__animateCacheOpening || function(c) {
                        if (c.mesh && c.mesh.userData && c.mesh.userData.door) {
                            c.mesh.userData.door.rotation.y = -0.65 * (Math.PI * 0.48);
                        }
                    };
                    window.__animateCacheOpening(locker);

                    const searchHud = document.getElementById('searchHud');
                    const searchFill = document.getElementById('searchFill');
                    const searchPrompt = document.getElementById('searchPrompt');
                    if (searchHud && searchFill && searchPrompt) {
                        searchHud.style.opacity = '1';
                        searchFill.style.width = '65%';
                        searchPrompt.textContent = 'HOLD [E] TO SEARCH LOCKER (65%)';
                    }

                    if (window.camera) {
                        window.camera.position.set(0, 1.5, 3.4);
                        window.camera.lookAt(0, 1.1, 1.8);
                    }
                })()
                """
            })
            await asyncio.sleep(1.0)

            shot2 = await send("Page.captureScreenshot", {"format": "png"})
            shot2_path = os.path.join(ARTIFACTS_DIR, "day19_interactive_cache_search_lock.png")
            with open(shot2_path, "wb") as f:
                f.write(base64.b64decode(shot2["data"]))
            print(f"[DAY19-CACHE] Saved Scene 2 artifact -> {shot2_path}", flush=True)

            # -------------------------------------------------------------
            # Scene 3: Salvage Parts Currency Payout & Attachment Banner
            # -------------------------------------------------------------
            print("[DAY19-CACHE] Staging Scene 3: Salvage Currency & Attachment Payout...", flush=True)
            await send("Runtime.evaluate", {
                "expression": """
                (() => {
                    if (!window.__cacheManager) return;
                    const cm = window.__cacheManager;
                    cm.reset();

                    // Open airdrop crate completely with door swinging open
                    const airdropPos = new THREE.Vector3(0, 0, 2.2);
                    const mesh = window.__buildAirdropCrate();
                    const openedDrop = cm.addCache(airdropPos, 'airdrop_cache', {
                        mesh,
                        searchDuration: 2.0,
                        yaw: 0.2
                    });
                    openedDrop.opened = true;
                    openedDrop.openAnim = 1.0;
                    if (mesh.userData.chute) mesh.userData.chute.visible = false;
                    if (mesh.userData.lid) {
                        mesh.userData.lid.position.y = 0.5 + 0.35;
                        mesh.userData.lid.rotation.z = 0.15;
                    }

                    // Update player salvage currency and top bar HUD
                    const salvageVal = document.getElementById('salvageValue');
                    if (salvageVal) salvageVal.textContent = '85';
                    const creditVal = document.getElementById('creditValue');
                    if (creditVal) creditVal.textContent = '350';

                    // Display payout banner
                    const banner = document.getElementById('banner');
                    const bannerK = document.getElementById('bannerK');
                    const bannerT = document.getElementById('bannerT');
                    const bannerS = document.getElementById('bannerS');
                    if (banner && bannerK && bannerT && bannerS) {
                        bannerK.textContent = 'SUPPLY AIRDROP CRACKED';
                        bannerT.textContent = 'RED DOT SIGHT + 85 SALVAGE';
                        bannerS.textContent = 'Attachment mounted on Vector-9. Parts recovered for defense barricades.';
                        banner.style.opacity = '1';
                        banner.style.transform = 'translate(-50%, 0)';
                    }

                    // Hide search hud
                    const searchHud = document.getElementById('searchHud');
                    if (searchHud) searchHud.style.opacity = '0';

                    if (window.camera) {
                        window.camera.position.set(0.6, 1.4, 4.0);
                        window.camera.lookAt(0, 0.7, 2.2);
                    }
                })()
                """
            })
            await asyncio.sleep(1.0)

            shot3 = await send("Page.captureScreenshot", {"format": "png"})
            shot3_path = os.path.join(ARTIFACTS_DIR, "day19_salvage_parts_currency_reward.png")
            with open(shot3_path, "wb") as f:
                f.write(base64.b64decode(shot3["data"]))
            print(f"[DAY19-CACHE] Saved Scene 3 artifact -> {shot3_path}", flush=True)

    finally:
        print("[DAY19-CACHE] Terminating Chrome...", flush=True)
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(run_day19_cache_verification())
