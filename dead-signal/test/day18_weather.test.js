import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  WEATHER_CONFIG,
  calculateFlashlightAttenuation,
  isPositionUnderRoof,
  RainSystem,
  LightningSystem,
  createRoadFlare,
  updateRoadFlare,
  WeatherManager,
} from '../js/weather.js';
import { isTargetInFlashlightBeam } from '../js/lurker.js';
import { SHOP_ITEMS } from '../js/shop.js';

test('Day 18: Bug Fix 1 - Flashlight light cone smooth attenuation without abrupt 15-meter cutoff', () => {
  // Test attenuation curve across distance spectrum (0.4m to 32.0m)
  const closeD = calculateFlashlightAttenuation(2.0, 32.0, 0.4);
  assert.ok(closeD > 0.85, 'Close distance should have high illumination (> 85%)');

  const midD14 = calculateFlashlightAttenuation(14.0, 32.0, 0.4);
  assert.ok(midD14 > 0.30, '14m distance should maintain clear illumination (> 30%)');

  // Bug Fix 1: The old implementation abruptly dropped to 0 at 15 meters.
  // The new physics-based quadratic attenuation maintains smooth visibility beyond 15m!
  const midD16 = calculateFlashlightAttenuation(16.0, 32.0, 0.4);
  assert.ok(midD16 > 0.20, 'BUG FIX 1: Flashlight at 16m must maintain smooth illumination (~25%), never cut off to 0');
  assert.ok(midD16 < midD14, 'Illumination must attenuate smoothly with distance');

  const farD24 = calculateFlashlightAttenuation(24.0, 32.0, 0.4);
  assert.ok(farD24 > 0.04, '24m distance maintains soft twilight visibility');

  const maxD = calculateFlashlightAttenuation(32.0, 32.0, 0.4);
  assert.equal(maxD, 0.0, '32m exact max range reaches 0 cleanly');

  const beyondD = calculateFlashlightAttenuation(40.0, 32.0, 0.4);
  assert.equal(beyondD, 0.0, 'Beyond max range is completely dark');

  // isTargetInFlashlightBeam with returnAttenuation: true
  const camPos = new THREE.Vector3(0, 1.6, 0);
  const camDir = new THREE.Vector3(0, 0, -1);
  const target18m = new THREE.Vector3(0, 1.6, -18.0);
  const att18 = isTargetInFlashlightBeam({
    camPos,
    camDir,
    targetPos: target18m,
    returnAttenuation: true,
  });
  assert.ok(att18 > 0.15, 'Target at 18m directly in beam produces smooth attenuation factor');
});

test('Day 18: Bug Fix 2 - Rain particle interior roof ceiling occlusion (Relay Citadel & overpass)', () => {
  // 1. Central Relay Citadel bunker (x: 0, z: -70, bounds [-4, 4] x [-73.5, -66.5], height 3.8m)
  const insideCitadel = isPositionUnderRoof(0, -70);
  assert.equal(insideCitadel.underRoof, true, 'Citadel interior coordinate is identified as under roof');
  assert.equal(insideCitadel.roofHeight, 3.8, 'Citadel roof ceiling height is 3.8m');
  assert.equal(insideCitadel.type, 'citadel');

  // 2. Open street pavement (x: 0, z: 0)
  const openStreet = isPositionUnderRoof(0, 0);
  assert.equal(openStreet.underRoof, false, 'Open street coordinate is not under any roof');
  assert.equal(openStreet.roofHeight, 0);

  // 3. Broken highway overpass deck (z: 36, height 7.6m)
  const underOverpass = isPositionUnderRoof(20, 36);
  assert.equal(underOverpass.underRoof, true, 'Overpass coordinate is under overpass deck');
  assert.equal(underOverpass.roofHeight, 7.6);
  assert.equal(underOverpass.type, 'overpass');

  // 4. Warehouse / building collider with height >= 2.5m
  const warehouseCollider = {
    minX: 10,
    maxX: 20,
    minZ: -20,
    maxZ: -10,
    height: 4.5,
    active: true,
  };
  const underWarehouse = isPositionUnderRoof(15, -15, [warehouseCollider]);
  assert.equal(underWarehouse.underRoof, true, 'Inside warehouse bounds is detected under roof');
  assert.equal(underWarehouse.roofHeight, 4.5);

  // 5. RainSystem drops occluded by Citadel roof ceiling
  const rain = new RainSystem(null, { dropCount: 50, areaRadius: 20 });

  // Manually place a drop inside the Citadel boundary at y = 3.2m (under the 3.8m ceiling)
  rain.drops[0] = 0.5;   // x (inside citadel)
  rain.drops[1] = 3.2;   // y (below 3.8m ceiling)
  rain.drops[2] = -69.5; // z (inside citadel)

  rain.update(0.1, { x: 0, y: 0, z: -70 });

  // BUG FIX 2: Drop should have collided with the 3.8m roof ceiling and respawned above at heightMax,
  // rather than continuing through the ceiling onto the interior floor!
  assert.ok(rain.drops[1] >= WEATHER_CONFIG.rain.heightMax, 'BUG FIX 2: Raindrop occluded by citadel roof must respawn above, never enter interior');
  rain.dispose();
});

test('Day 18: Dynamic Blackout Event - every 5th wave, streetlight failure, and 0.025 fog density', () => {
  const manager = new WeatherManager();

  // Every 5th wave cadence check
  assert.equal(manager.isBlackoutWave(1), false);
  assert.equal(manager.isBlackoutWave(4), false);
  assert.equal(manager.isBlackoutWave(5), true, 'Wave 5 is a blackout wave');
  assert.equal(manager.isBlackoutWave(9), false);
  assert.equal(manager.isBlackoutWave(10), true, 'Wave 10 is a blackout wave');
  assert.equal(manager.isBlackoutWave(15), true, 'Wave 15 is a blackout wave');

  const mockScene = {
    fog: { density: 0.016 },
  };

  let streetlightsIntensity = 22;
  const mockWorld = {
    setBlackout(on) {
      streetlightsIntensity = on ? 0 : 22;
    },
  };

  let audioPowerDownPlayed = false;
  manager.audio = {
    blackoutPowerDown: () => { audioPowerDownPlayed = true; },
  };

  // 1. Activate Blackout
  manager.setBlackout(true, mockWorld, mockScene);
  assert.equal(manager.blackoutActive, true, 'Blackout state marked active');
  assert.equal(mockScene.fog.density, 0.025, 'Fog density thickens to 0.025 as per Day 18 spec');
  assert.equal(streetlightsIntensity, 0, 'City streetlights fail and drop to 0 intensity');
  assert.equal(audioPowerDownPlayed, true, 'Procedural blackout turbine power-down audio triggered');

  // 2. Restore Normal Power Grid
  manager.setBlackout(false, mockWorld, mockScene);
  assert.equal(manager.blackoutActive, false);
  assert.equal(mockScene.fog.density, 0.016, 'Fog density restored to standard 0.016');
  assert.equal(streetlightsIntensity, 22, 'City streetlights restored to 22 intensity');
});

test('Day 18: Volumetric Lightning System triggers high-intensity directional flashes and procedural thunder', () => {
  let lightningAudioPlayed = false;
  const mockAudio = {
    lightningStrike: () => { lightningAudioPlayed = true; },
  };

  const lightning = new LightningSystem(null, mockAudio);
  assert.equal(lightning.active, false, 'Lightning starts inactive between storm intervals');

  let flashCallbackIntensity = 0;
  const flashRes = lightning.triggerFlash({
    onFlash: (int) => { flashCallbackIntensity = int; },
  });

  assert.equal(flashRes.triggered, true);
  assert.equal(lightning.active, true, 'Lightning active during flash duration');
  assert.equal(lightning.intensity, WEATHER_CONFIG.lightning.peakIntensity, 'Flash intensity spikes to 18.0');
  assert.equal(lightningAudioPlayed, true, 'Atmospheric lightning audio triggered');
  assert.equal(flashCallbackIntensity, 18.0, 'Callback received peak flash intensity');

  // Update through flash duration to completion
  lightning.update(0.2);
  assert.equal(lightning.active, false, 'Flash finishes and resets to inactive');
  assert.equal(lightning.intensity, 0, 'Light intensity returns to 0');
  lightning.dispose();
});

test('Day 18: Tactical Road Flare 15m radius crimson illumination, lurker blinding, and Shop integration', () => {
  assert.equal(WEATHER_CONFIG.flare.radius, 15.0, 'Road flare illumination radius is 15.0m');
  assert.equal(WEATHER_CONFIG.flare.burnDuration, 25.0, 'Road flare burns for 25.0s');
  assert.equal(WEATHER_CONFIG.flare.lightColor, 0xff1622, 'Road flare emits vivid crimson red light');

  // 1. Flare creation & ballistic flight
  const flarePos = new THREE.Vector3(0, 1.2, 0);
  const flareVel = new THREE.Vector3(0, 4.8, -15.0);
  const flare = createRoadFlare(flarePos, flareVel, { burnDuration: 25.0 });

  assert.equal(flare.landed, false, 'Flare starts in flight');
  assert.equal(flare.life, 25.0);

  const lurkerInRadius = {
    alive: true,
    type: 'lurker',
    pos: new THREE.Vector3(0, 0, -8.0), // 8m distance (< 15m)
    flinch: 0,
    blindedTimer: 0,
  };

  const distantZombie = {
    alive: true,
    type: 'walker',
    pos: new THREE.Vector3(0, 0, -35.0), // 35m distance (> 15m)
    flinch: 0,
  };

  let flareBurnAudioCount = 0;
  let particlesSpawned = 0;
  const flareCtx = {
    audio: {
      flareBurn: () => { flareBurnAudioCount++; },
    },
    spawnParticles: () => { particlesSpawned++; },
  };

  // Step 0.5s: flare moves and illuminates
  const stepRes = updateRoadFlare(flare, 0.5, [lurkerInRadius, distantZombie], [], flareCtx);
  assert.equal(stepRes.burning, true);
  assert.equal(stepRes.exposedCount, 1, 'Only lurker within 15m radius is illuminated');
  assert.ok(lurkerInRadius.flinch >= 0.85, 'Lurker exposed to crimson flare light flinches');
  assert.ok(lurkerInRadius.blindedTimer >= 1.0, 'Lurker blinded by intense flare light');
  assert.equal(distantZombie.flinch, 0, 'Distant zombie beyond 15m unaffected');
  assert.ok(particlesSpawned > 0, 'Phosphorus sparks spawned');

  // 2. Supply Depot Shop item check
  const shopFlare = SHOP_ITEMS.find((it) => it.id === 'flare');
  assert.ok(shopFlare, 'Shop includes flare item');
  assert.equal(shopFlare.baseCost, 35, 'Flare cost is 35 CR');
  assert.equal(shopFlare.maxCarry, 3, 'Flare max carry limit is 3');
});
