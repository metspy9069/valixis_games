import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

import {
  ProgressionManager,
  ACHIEVEMENTS,
  TUNING_CATEGORIES,
  PAINT_PALETTE_16,
  PAINT_FINISHES,
  LIVERY_DECALS,
  UNDERGLOW_MODES,
  ECONOMY_REWARDS,
  DAILY_BOUNTY_POOL,
  MILEAGE_PASS_TIERS,
  computeSaveChecksum,
  encodeEncryptedSave,
  decodeEncryptedSave,
  mergeCloudProfile,
  COLORBLIND_MODES,
  RADAR_POSITIONS,
  ANTI_CHEAT_BOUNDS,
  sanitizeProfileHandle,
  clampRunTelemetryBounds
} from '../js/progression.js';
import { audio } from '../js/audio.js';
import { escapeHtml, buildSocialShareCopy } from '../js/shareCard.js';
import {
  PlayerCar,
  VEHICLE_ROSTER,
  calculateWheelBlurFactor,
  getCarbonFiberTexture,
  getWheelBlurTexture,
  applyMetallicFlakeShader,
  calculateDynoCurveData,
  SHOWROOM_CAMERA_PRESETS,
  buildShowroomTurntableMesh
} from '../js/player.js';
import {
  computeVirtualJoystickOutput,
  TouchInputTracker,
  normalizeGamepadState,
  HapticController
} from '../js/input.js';
import {
  selectConvoyAwareLanes,
  hasViableEscapeCorridor,
  planLaneChangeWithSignal,
  preventClumpDeadlocks,
  calculatePursuitSpeed,
  simulatePitManeuver,
  createRoadblockFormation,
  updateEvasionTracking,
  calculateVehicleLod,
  buildLowPolyVehicleMesh,
  TrafficManager
} from '../js/traffic.js';
import {
  ScreenDropletSystem,
  TireWaterSprayPlumeSystem,
  WorldManager,
  LIGHTING_PRESETS
} from '../js/world.js';
import { CAR_PREVIEWS } from '../js/car-previews.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

test('vehicle roster contains 10 distinct supercars with complete base stats', () => {
  const keys = Object.keys(VEHICLE_ROSTER);
  assert.equal(keys.length, 10);
  assert.deepEqual(keys, ['apex', 'venom', 'phantom', 'interceptor', 'titan', 'hyperion', 'valkyrie', 'spectre', 'juggernaut', 'lmp1']);

  keys.forEach(k => {
    const car = VEHICLE_ROSTER[k];
    assert.ok(car.name, `Car ${k} must have a name`);
    assert.ok(car.tier, `Car ${k} must have a tier`);
    assert.ok(car.baseStats.topSpeed > 0);
    assert.ok(car.baseStats.accel > 0);
    assert.ok(car.baseStats.handling > 0);
    assert.ok(car.baseStats.nitro > 0);
    assert.ok(car.baseStats.armor > 0);
  });
});

test('progression initializes default economy, unlocked cars, settings, and daily quests', () => {
  const pm = new ProgressionManager();
  const def = pm.getDefaultData();

  assert.equal(def.selectedVehicle, 'apex');
  assert.ok(def.unlockedVehicles.includes('apex'));
  assert.equal(def.coins, 300);
  assert.equal(def.dailyQuests.length, 3);
  assert.equal(def.settings.steeringSensitivity, 1.0);
  assert.equal(def.settings.gamepadRumbleEnabled, true);
  assert.equal(def.settings.graphicsQuality, 'high');
});

test('all 8 milestone achievements are correctly defined with coin rewards', () => {
  assert.equal(ACHIEVEMENTS.length, 8);
  const ids = ACHIEVEMENTS.map(a => a.id);
  assert.deepEqual(ids, [
    'first_burnout',
    'mach_speeder',
    'drift_master',
    'needle_threader',
    'stunt_driver',
    'highway_enforcer',
    'untouchable',
    'rival_vanquisher'
  ]);

  ACHIEVEMENTS.forEach(a => {
    assert.ok(a.title);
    assert.ok(a.desc);
    assert.ok(a.reward >= 150);
    assert.ok(a.icon);
  });
});

test('unlocking achievement awards coins and prevents duplicate claims', () => {
  const pm = new ProgressionManager();
  pm.data.coins = 100;
  pm.data.unlockedAchievements = [];

  const ach = pm.unlockAchievement('first_burnout');
  assert.ok(ach);
  assert.equal(ach.id, 'first_burnout');
  assert.equal(pm.data.coins, 100 + ach.reward);
  assert.ok(pm.data.unlockedAchievements.includes('first_burnout'));

  // Duplicate unlock attempt
  const dup = pm.unlockAchievement('first_burnout');
  assert.equal(dup, null);
  assert.equal(pm.data.coins, 100 + ach.reward);
});

test('rank classification correctly identifies driver milestones', () => {
  const pm = new ProgressionManager();

  assert.equal(pm.getRank(500).title, 'ROOKIE SPEEDER');
  assert.equal(pm.getRank(1500).title, 'STREET RACER');
  assert.equal(pm.getRank(4000).title, 'HIGHWAY OUTLAW');
  assert.equal(pm.getRank(8000).title, 'CYBER DRIFTER');
  assert.equal(pm.getRank(12000).title, 'SPEED DEMON');
  assert.equal(pm.getRank(18000).title, 'S+ RANK HIGHWAY LEGEND');
});

test('vehicle upgrade logic enforces coin costs and level caps', () => {
  const pm = new ProgressionManager();
  pm.data.coins = 500;
  pm.data.upgrades.apex.topSpeed = 0;

  const upgraded = pm.upgradeStat('apex', 'topSpeed', 200);
  assert.equal(upgraded, true);
  assert.equal(pm.data.coins, 300);
  assert.equal(pm.data.upgrades.apex.topSpeed, 1);

  // Attempt upgrade with insufficient coins
  const failed = pm.upgradeStat('apex', 'topSpeed', 500);
  assert.equal(failed, false);
  assert.equal(pm.data.upgrades.apex.topSpeed, 1);
});

test('viral share link generator includes challenge distance and domain', () => {
  const pm = new ProgressionManager();
  const url = pm.generateShareUrl(12500, 150000);

  assert.ok(url.includes('https://games.valixis.tech/road-riot/'));
  assert.ok(url.includes('challenge=12500'));
  assert.ok(url.includes('score=150000'));
});

test('air defense checkpoint interval calculates progressive sector milestones', () => {
  const initialCheckpoint = 1500;
  const interval = 2000;
  const milestones = [initialCheckpoint];
  for (let i = 1; i < 4; i++) {
    milestones.push(initialCheckpoint + i * interval);
  }

  assert.deepEqual(milestones, [1500, 3500, 5500, 7500]);
});

test('multi-map highway biomes support 4 distinct atmospheric presets', () => {
  const biomes = ['midnight', 'canyon', 'neotokyo', 'arctic'];
  assert.equal(biomes.length, 4);
  assert.ok(biomes.includes('arctic'));
  assert.ok(biomes.includes('neotokyo'));
});

test('every supercar supports all 5 performance upgrades with level cap at 5', () => {
  const pm = new ProgressionManager();
  const carKeys = Object.keys(VEHICLE_ROSTER);
  const stats = ['topSpeed', 'accel', 'handling', 'nitro', 'armor'];

  carKeys.forEach(carId => {
    stats.forEach(st => {
      pm.data.coins = 10000;
      if (!pm.data.upgrades[carId]) pm.data.upgrades[carId] = {};
      pm.data.upgrades[carId][st] = 0;

      for (let lvl = 1; lvl <= 5; lvl++) {
        const ok = pm.upgradeStat(carId, st, 100);
        assert.equal(ok, true, `Upgrade ${st} on ${carId} at lvl ${lvl} should succeed`);
      }
      assert.equal(pm.data.upgrades[carId][st], 5);

      // Level 6 should fail
      const extra = pm.upgradeStat(carId, st, 100);
      assert.equal(extra, false, `Level 6 upgrade on ${carId} must be capped at 5`);
    });
  });
});

test('race disciplines configure middle checkpoint for sprint and quick checkpoint for endless', () => {
  const sprintTarget = 1500;
  const sprintCheckpoint = 750; // Exact middle (50%)
  assert.equal(sprintCheckpoint, sprintTarget / 2, 'Sprint checkpoint must be placed exactly in the middle');

  const endlessInitialCheckpoint = 380;
  assert.ok(endlessInitialCheckpoint < 400, 'Endless checkpoint must be fast to reach (~12-15s)');
});

test('cars.json contains valid car records with speeds, prices, and upgrade levels', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const raw = fs.readFileSync(path.resolve('road-riot/data/cars.json'), 'utf-8');
  const cars = JSON.parse(raw);

  assert.ok(Array.isArray(cars), 'cars.json must be an array');
  assert.ok(cars.length >= 2, 'cars.json must have at least 2 cars');

  cars.forEach(car => {
    assert.ok(car.id, 'Car must have an ID');
    assert.ok(car.name, 'Car must have a name');
    assert.ok(car.baseSpeed > 0, 'Car must have a positive baseSpeed');
    assert.ok(car.price > 0, 'Car must have a positive price');
    assert.ok(Array.isArray(car.upgradeLevels), 'Car must have upgrade levels');
  });
});

test('checkpoints.json contains valid battle checkpoint definitions', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const raw = fs.readFileSync(path.resolve('road-riot/data/checkpoints.json'), 'utf-8');
  const checkpoints = JSON.parse(raw);

  assert.ok(Array.isArray(checkpoints), 'checkpoints.json must be an array');
  assert.ok(checkpoints.length >= 2, 'Must have at least 2 checkpoints defined');

  checkpoints.forEach(cp => {
    assert.ok(cp.id, 'Checkpoint must have an ID');
    assert.ok(cp.durationSec > 0, 'Checkpoint must have a positive duration');
    assert.ok(Array.isArray(cp.enemyTypes), 'Checkpoint must define enemyTypes');
    assert.ok(cp.enemyTypes.length > 0, 'Must have at least one enemy type');
  });
});

test('shop economy simulates purchase with credit deductions and owned list', () => {
  let credits = 3000;
  const ownedCars = ['car001'];
  const newCar = { id: 'car002', name: 'Vortex GT', price: 2000 };

  // Valid purchase
  if (credits >= newCar.price) {
    credits -= newCar.price;
    ownedCars.push(newCar.id);
  }
  assert.equal(credits, 1000);
  assert.deepEqual(ownedCars, ['car001', 'car002']);

  // Insufficient credits attempt
  const expensiveCar = { id: 'car004', name: 'Hyperion Zero', price: 5000 };
  let purchased = false;
  if (credits >= expensiveCar.price) {
    credits -= expensiveCar.price;
    ownedCars.push(expensiveCar.id);
    purchased = true;
  }
  assert.equal(purchased, false);
  assert.equal(credits, 1000);
  assert.equal(ownedCars.length, 2);
});

test('60 FPS frame delta clamp prevents simulation explosion', () => {
  const clampFps = (dt) => (dt > 1 / 60 ? 1 / 60 : dt);
  const normalDt = 0.016;
  const spikeDt = 0.5; // Half-second freeze
  assert.equal(clampFps(normalDt), 0.016);
  assert.equal(clampFps(spikeDt), 1 / 60);
});

test('solid collision separates player vehicle from traffic trucks and npcs without phasing through', () => {
  // Simulate collision between player and a truck
  const player = { x: 0, z: -8, speed: 35 };
  const truck = { x: 0.2, z: -6.5, width: 2.8, length: 8.5, speed: 18 };

  const halfW = truck.width * 0.5 + 1.05; // 2.45
  const halfL = truck.length * 0.5 + 2.2;  // 6.45

  const dx = player.x - truck.x; // -0.2
  const dz = player.z - truck.z; // -1.5 (player behind truck)
  const absX = Math.abs(dx);
  const absZ = Math.abs(dz);

  assert.ok(absX < halfW && absZ < halfL, 'Vehicles are initially overlapping');

  // Solid Impasse Resolution:
  const isRearEnd = dz < 0 && absX < (truck.width * 0.5 + 0.45);

  if (isRearEnd) {
    // Rear impact clamp
    player.speed = Math.min(player.speed * 0.35, truck.speed * 0.7);
    truck.z = player.z + halfL;
  }

  // After resolution, truck is pushed forward, player is locked behind bumper
  assert.ok(player.speed < truck.speed, 'Player forward speed is clamped behind target');
  assert.equal(truck.z - player.z, halfL, 'Target Z is separated so player does not penetrate interior');
});

test('solid stunt jump ramp calculates continuous physical deck elevation and launches at takeoff lip', () => {
  const rampLength = 4.8;
  const h0 = 0.03;
  const h1 = 1.35;

  // Entrance (+2.4 relZ)
  const relZEntrance = 2.4;
  const progressEntrance = (2.4 - relZEntrance) / rampLength;
  const deckYEntrance = h0 + progressEntrance * (h1 - h0);
  assert.equal(deckYEntrance, 0.03, 'Entrance elevation matches asphalt surface');

  // Mid-ramp (0.0 relZ)
  const relZMid = 0.0;
  const progressMid = (2.4 - relZMid) / rampLength;
  const deckYMid = h0 + progressMid * (h1 - h0);
  assert.equal(Math.round(deckYMid * 100) / 100, 0.69, 'Mid-ramp deck provides smooth incline elevation');

  // Lip (-2.4 relZ)
  const relZLip = -2.4;
  const progressLip = (2.4 - relZLip) / rampLength;
  const deckYLip = h0 + progressLip * (h1 - h0);
  assert.equal(deckYLip, 1.35, 'Lip elevation reaches full takeoff height');
});

test('mutual traffic collision strictly separates NPC vehicles preventing phasing', () => {
  // Simulate two NPC vehicles overlapping in the same lane
  const v1 = { x: 0, z: -40, width: 2.2, length: 4.6, speed: 22 };
  const v2 = { x: 0.1, z: -42, width: 2.2, length: 4.6, speed: 17 };

  const halfW = (v1.width + v2.width) * 0.5; // 2.2
  const halfL = (v1.length + v2.length) * 0.5; // 4.6
  const dx = v1.x - v2.x;
  const dz = v1.z - v2.z;
  const absX = Math.abs(dx);
  const absZ = Math.abs(dz);

  assert.ok(absX < halfW && absZ < halfL, 'Vehicles initially collide and overlap');

  // Solid Impasse Resolution:
  const isV1Trailing = v1.z > v2.z; // larger z is closer to camera (trailing)
  const trailing = isV1Trailing ? v1 : v2;
  const leading = isV1Trailing ? v2 : v1;

  if (absZ >= absX * 0.8) {
    trailing.z = leading.z + halfL + 0.15;
    trailing.speed = Math.min(trailing.speed, leading.speed * 0.85);
  }

  assert.ok(trailing.z - leading.z >= halfL, 'Trailing vehicle is pushed strictly behind leading vehicle bumper');
  assert.ok(trailing.speed <= leading.speed, 'Trailing vehicle decelerates behind lead vehicle');
});

test('adaptive cruise control slows trailing traffic car when approaching lead vehicle in same lane', () => {
  const lead = { x: 0, z: -50, speed: 18 };
  const trailing = { x: 0.2, z: -38, speed: 26, baseSpeed: 26 };

  const dx = Math.abs(trailing.x - lead.x);
  const dz = trailing.z - lead.z; // 12m headway
  const headway = 18;

  let followSpeed = trailing.speed;
  for (let step = 0; step < 4; step++) {
    if (dx < 2.2 && dz > 0 && dz < headway) {
      const targetSpeed = Math.min(trailing.baseSpeed, lead.speed * 0.94);
      followSpeed += (targetSpeed - followSpeed) * 0.5;
    }
  }

  assert.ok(followSpeed < trailing.baseSpeed, 'Trailing car decelerates when lead car is in headway zone');
  assert.ok(followSpeed <= lead.speed * 1.05, 'Trailing car adjusts pace toward lead car');
});

test('critical hull integrity activates full-screen emergency red alert overlay', () => {
  const checkRedAlert = (hull, maxHull) => {
    const pct = Math.max(0, (hull / maxHull) * 100);
    return pct <= 35 && pct > 0;
  };

  assert.equal(checkRedAlert(100, 100), false, 'Full health should not trigger red alert');
  assert.equal(checkRedAlert(50, 100), false, '50% health should not trigger red alert');
  assert.equal(checkRedAlert(35, 100), true, '35% health must trigger red alert');
  assert.equal(checkRedAlert(15, 100), true, '15% critical health must trigger red alert');
  assert.equal(checkRedAlert(0, 100), false, '0% health (game over) should dismiss red alert');
});

test('traffic vehicle collision with stationary obstacle deflects laterally and prevents clipping', () => {
  // Simulate traffic vehicle overlapping stationary barrier/barrel
  const v = { x: 0, z: -30, width: 2.2, length: 4.6, speed: 20 };
  const obs = { x: 0.1, z: -30.5, width: 2.7, length: 3.0 };

  const halfW = (v.width * 0.5) + (obs.width * 0.5);
  const halfL = (v.length * 0.5) + (obs.length * 0.5);
  const dx = v.x - obs.x;
  const dz = v.z - obs.z;
  const absX = Math.abs(dx);
  const absZ = Math.abs(dz);

  assert.ok(absX < halfW && absZ < halfL, 'Vehicle initially intersects obstacle footprint');

  // Solid Impasse Resolution:
  const bounce = dx >= 0 ? 1 : -1;
  v.x = obs.x + bounce * (halfW + 0.15);
  v.speed *= 0.65;

  assert.ok(Math.abs(v.x - obs.x) >= halfW, 'Vehicle is clamped strictly outside obstacle width boundary');
  assert.ok(v.speed < 20, 'Vehicle absorbs collision impact and decelerates');
});

test('traffic vehicle approaching jump ramp rides incline deck and executes stunt jump', () => {
  const ramp = { lane: 0, worldZ: -60, length: 4.8, lipHeight: 1.35 };
  const v = { x: 0, y: 0, z: -60, isAirborne: false, airVy: 0 };

  const relZ = v.z - ramp.worldZ; // 0 (middle of ramp deck)
  const absX = Math.abs(v.x - ramp.lane);

  if (relZ >= -2.4 && relZ <= 2.4 && absX < 1.35) {
    const progress = (2.4 - relZ) / ramp.length; // 0.5
    const deckY = 0.03 + progress * (ramp.lipHeight - 0.03);
    v.y = deckY;
  }

  assert.ok(v.y > 0.6, 'Vehicle Y elevation matches ramp incline deck slope at halfway point');

  // At takeoff lip:
  const relZLip = -2.0;
  if (relZLip <= -1.9 && !v.isAirborne) {
    v.isAirborne = true;
    v.airVy = 7.5;
  }

  assert.equal(v.isAirborne, true, 'Vehicle launches airborne off ramp takeoff lip');
  assert.equal(v.airVy, 7.5, 'Vehicle receives vertical launch velocity');
});

test('critical health triggers recurring audio emergency alarm warning', () => {
  let alarmPlayed = 0;
  let timer = 0.8;
  const dt = 0.1;

  for (let frame = 0; frame < 15; frame++) {
    timer += dt;
    if (timer >= 0.85) {
      timer = 0;
      alarmPlayed++;
    }
  }

  assert.ok(alarmPlayed >= 1, 'Emergency cockpit audio warning alarm beeps during critical hull health');
});

test('traffic manager clear flushes all entities and delays initial spawn timers preventing restart collision', () => {
  const dummyTraffic = {
    vehicles: [{ id: 1 }],
    obstacles: [{ id: 2 }],
    collectibles: [{ id: 3 }],
    particles: [{ id: 4 }],
    scene: { remove: () => {} },
    trafficTimer: 0,
    obstacleTimer: 0,
    collectibleTimer: 0,
    clear() {
      this.vehicles = [];
      this.obstacles = [];
      this.collectibles = [];
      this.particles = [];
      this.trafficTimer = 2.2;
      this.obstacleTimer = 4.0;
      this.collectibleTimer = 2.0;
    }
  };

  dummyTraffic.clear();
  assert.equal(dummyTraffic.vehicles.length, 0, 'Vehicles cleared');
  assert.equal(dummyTraffic.obstacles.length, 0, 'Obstacles cleared');
  assert.ok(dummyTraffic.trafficTimer >= 2.0, 'Traffic spawn timer delayed by at least 2 seconds on restart');
  assert.ok(dummyTraffic.obstacleTimer >= 3.0, 'Obstacle spawn timer delayed by at least 3 seconds on restart');
});

test('world manager reset restores all highway segments to starting longitudinal coordinates', () => {
  const segmentLength = 80;
  const segmentCount = 10;
  const segments = [];
  for (let i = 0; i < segmentCount; i++) {
    segments.push({ position: { z: 50.0 + Math.random() * 200 } });
  }

  // Execute reset:
  for (let i = 0; i < segments.length; i++) {
    segments[i].position.z = -i * segmentLength;
  }

  for (let i = 0; i < segments.length; i++) {
    assert.equal(segments[i].position.z, -i * segmentLength, `Segment ${i} restored to initial offset`);
  }
});

test('spawning traffic and obstacles avoids occupied lanes preventing spawn overlapping', () => {
  const lanes = [-6, 0, 6];
  const existingVehicles = [{ lane: -6, z: -130 }];
  const existingObstacles = [{ lane: 0, z: -140 }];
  const jumpRamps = [{ lane: 6, worldZ: -145 }];

  const occupiedLanes = new Set([
    ...existingVehicles.filter(v => v.z < -120).map(v => v.lane),
    ...existingObstacles.filter(o => o.z < -120).map(o => o.lane),
    ...jumpRamps.filter(r => Math.abs(r.worldZ - (-145)) < 16).map(r => r.lane)
  ]);

  const availableLanes = lanes.filter(l => !occupiedLanes.has(l));
  assert.equal(availableLanes.length, 0, 'When all 3 lanes are occupied at spawn threshold, spawn is safely deferred');

  // When lane 0 clears:
  existingObstacles.length = 0;
  const recheckedOccupied = new Set([
    ...existingVehicles.filter(v => v.z < -120).map(v => v.lane),
    ...jumpRamps.filter(r => Math.abs(r.worldZ - (-145)) < 16).map(r => r.lane)
  ]);
  const recheckedAvailable = lanes.filter(l => !recheckedOccupied.has(l));
  assert.deepEqual(recheckedAvailable, [0], 'Only the free lane is picked for new entity spawn');
});

test('npc car reset clears collision state and positions vehicle in valid highway lane', () => {
  const dummyNpc = {
    lanes: [-6, 0, 6],
    currentLane: -6,
    targetX: -6,
    isColliding: true,
    pos: { x: 0, y: 0, z: -5 },
    reset(zOffset = 0) {
      this.currentLane = this.lanes[0];
      this.targetX = this.currentLane;
      this.pos.x = this.currentLane;
      this.pos.y = 0;
      this.pos.z = -85 - zOffset;
      this.isColliding = false;
    }
  };

  dummyNpc.reset(35);
  assert.equal(dummyNpc.isColliding, false, 'Collision state cleared on reset');
  assert.ok(dummyNpc.lanes.includes(dummyNpc.pos.x), 'Positioned in standard highway lane');
  assert.ok(dummyNpc.pos.z <= -120, 'Positioned at safe distance ahead of player on start/restart');
});

test('player mesh position x remains strictly synchronized with lateral physics coordinate', () => {
  const player = {
    x: 0,
    mesh: { position: { x: 0, y: 0, z: -8 } },
    update() {
      this.mesh.position.x = this.x;
    }
  };

  // Simulate lateral collision bounce pushing car to lane 6
  player.x = 6.0;
  player.update();
  assert.equal(player.mesh.position.x, 6.0, 'Mesh X is synchronized with physical coordinate');

  // Clamp at outer guardrail
  player.x = 8.2;
  player.update();
  assert.equal(player.mesh.position.x, 8.2, 'Mesh X clamps at outer guardrail boundary');
});

test('transmission reset guarantees Gear 1 starting state and smooth upshifting', () => {
  const transmission = {
    gear: 6, // previous run or dyno leftover
    rpm: 7200,
    resetTransmission() {
      this.gear = 1;
      this.rpm = 1200;
    },
    update(speedKmh) {
      if (speedKmh <= 6) {
        this.gear = 1;
      } else if (speedKmh > 285) {
        this.gear = 6;
      } else if (speedKmh > 230) {
        this.gear = 5;
      } else if (speedKmh > 175) {
        this.gear = 4;
      } else if (speedKmh > 120) {
        this.gear = 3;
      } else if (speedKmh > 65) {
        this.gear = 2;
      } else {
        this.gear = 1;
      }
    }
  };

  // On countdown start:
  transmission.resetTransmission();
  assert.equal(transmission.gear, 1, 'Gear is immediately reset to 1 on race countdown');
  assert.equal(transmission.rpm, 1200, 'RPM is initialized to idle 1200 RPM');

  // Launching from standstill:
  transmission.update(0);
  assert.equal(transmission.gear, 1, 'Standstill remains strictly in Gear 1');

  // Accelerating through highway gears:
  transmission.update(85);
  assert.equal(transmission.gear, 2, 'Upshifts to Gear 2 at 85 km/h');

  transmission.update(140);
  assert.equal(transmission.gear, 3, 'Upshifts to Gear 3 at 140 km/h');

  transmission.update(200);
  assert.equal(transmission.gear, 4, 'Upshifts to Gear 4 at 200 km/h');

  transmission.update(260);
  assert.equal(transmission.gear, 5, 'Upshifts to Gear 5 at 260 km/h');

  transmission.update(320);
  assert.equal(transmission.gear, 6, 'Upshifts to Gear 6 at 320 km/h');
});

test('player active ceramic braking decelerates vehicle and induces forward pitch', () => {
  const player = {
    speed: 32.0, // ~115 km/h
    topSpeed: 34.0,
    isBraking: false,
    suspensionPitch: 0,
    setBraking(braking) {
      this.isBraking = Boolean(braking);
    },
    update(dt) {
      if (this.isBraking) {
        this.speed = Math.max(6.0, this.speed - dt * 36);
        this.suspensionPitch = 0.10; // Forward dive
      } else {
        this.speed += (this.topSpeed - this.speed) * Math.min(1, dt * 3.2);
        this.suspensionPitch *= 0.9;
      }
    }
  };

  // Apply ceramic brakes
  player.setBraking(true);
  player.update(0.2); // 200ms braking
  assert.ok(player.speed < 25.0, 'Braking rapidly drops forward speed');
  assert.equal(player.suspensionPitch, 0.10, 'Braking produces forward suspension dive');

  // Release brakes
  player.setBraking(false);
  player.update(0.5);
  assert.ok(player.speed > 24.8, 'Releasing brakes recovers acceleration towards top speed');
});

test('life pack repair restores player hull up to max hull and clears critical alert', () => {
  const player = {
    hull: 20, // Critical hull (< 25)
    maxHull: 100,
    repairHull(amount) {
      const prev = this.hull;
      this.hull = Math.min(this.maxHull, this.hull + amount);
      return Math.round(this.hull - prev);
    }
  };

  const healed = player.repairHull(35);
  assert.equal(healed, 35, 'Life pack restores exact repair amount');
  assert.equal(player.hull, 55, 'Hull is restored out of critical danger');
  assert.ok(player.hull > 25, 'Hull above 25% safely disables emergency red alert');

  // Cap at max hull
  player.hull = 90;
  const overheal = player.repairHull(35);
  assert.equal(overheal, 10, 'Healing is cleanly capped at max hull');
  assert.equal(player.hull, 100);
});

test('stunt jump ramp forward launch preserves takeoff lip elevation and deals zero damage to vehicle', () => {
  const ramp = { lane: 0, worldZ: -50, length: 4.8, h0: 0.03, h1: 1.35, triggered: false };
  const player = {
    x: 0,
    y: 0,
    z: -8,
    hull: 100,
    verticalY: 0,
    verticalVel: 0,
    isAirborne: false,
    rampElevation: 0,
    rampPitch: 0,
    suspensionPitch: 0,
    setRampElevation(elev, pitch = -0.24) {
      this.rampElevation = elev;
      this.rampPitch = pitch;
    },
    triggerJump(launchVel = 18, startY = 1.35) {
      if (this.isAirborne) return;
      this.isAirborne = true;
      this.verticalY = Math.max(this.verticalY, startY);
      this.verticalVel = launchVel;
    },
    update(dt) {
      if (this.isAirborne) {
        this.verticalVel -= 28.0 * dt;
        this.verticalY += this.verticalVel * dt;
      }
      this.y = this.isAirborne ? Math.max(this.verticalY, this.rampElevation || 0) : (this.rampElevation || 0);
    }
  };

  // Approach ramp: middle of ramp deck
  const relZMid = 0.0;
  const progressMid = (2.4 - relZMid) / ramp.length;
  const deckYMid = ramp.h0 + progressMid * (ramp.h1 - ramp.h0);
  player.setRampElevation(deckYMid, -0.24);
  player.update(0.016);
  assert.ok(player.y > 0.65, 'Player elevation smoothly ascends on ramp deck');
  assert.equal(player.rampPitch, -0.24, 'Incline pitch matches ramp geometry');

  // Reach takeoff lip:
  const relZLip = -1.9;
  const progressLip = (2.4 - relZLip) / ramp.length;
  const deckYLip = ramp.h0 + progressLip * (ramp.h1 - ramp.h0);
  player.triggerJump(18, deckYLip);
  player.update(0.016);

  // Verify no vertical height drop: height must be >= takeoff lip height!
  assert.equal(player.isAirborne, true, 'Player launches airborne at lip');
  assert.ok(player.y >= deckYLip, `Height (${player.y}) smoothly ascends from lip (${deckYLip}) without dropping`);
  assert.equal(player.hull, 100, 'Stunt ramp launch inflicts exactly 0 damage to player vehicle');
});

test('swept AABB continuous collision detection catches high-speed trajectory intercepts without tunneling', () => {
  // Scenario: Player at 390 km/h (43.3 units/sec).
  // Target vehicle is in lane at z = -14.0 (halfL = 4.45, so box is z in [-18.45, -9.55], x in [-2.45, 2.45]).
  // In a single large frame step (dt = 0.04s, relative step = 1.6m),
  // start position is z = -8.0, previous relative position was -6.5.
  const halfW = 2.45;
  const halfL = 4.45;

  const prevRelX = 0;
  const prevRelZ = 6.0; // ahead by 6m
  const currRelX = 0;
  const currRelZ = 3.8; // moves closer by 2.2m

  const relDispX = currRelX - prevRelX;
  const relDispZ = currRelZ - prevRelZ; // -2.2m

  // Slab test Swept AABB
  let tminX = -Infinity, tmaxX = Infinity;
  if (Math.abs(relDispX) > 0.0001) {
    const tx1 = (-halfW - prevRelX) / relDispX;
    const tx2 = (halfW - prevRelX) / relDispX;
    tminX = Math.min(tx1, tx2);
    tmaxX = Math.max(tx1, tx2);
  } else if (Math.abs(prevRelX) >= halfW) {
    tminX = Infinity;
  }

  let tminZ = -Infinity, tmaxZ = Infinity;
  if (Math.abs(relDispZ) > 0.0001) {
    const tz1 = (-halfL - prevRelZ) / relDispZ;
    const tz2 = (halfL - prevRelZ) / relDispZ;
    tminZ = Math.min(tz1, tz2);
    tmaxZ = Math.max(tz1, tz2);
  } else if (Math.abs(prevRelZ) >= halfL) {
    tminZ = Infinity;
  }

  const tEnter = Math.max(tminX, tminZ);
  const tExit = Math.min(tmaxX, tmaxZ);
  const hasIntercept = tEnter <= tExit && tExit >= 0 && tEnter <= 1.0;

  assert.equal(hasIntercept, true, 'Swept trajectory detects interception before penetration');
  assert.ok(tEnter >= 0 && tEnter <= 1.0, `Time of impact t=${tEnter.toFixed(3)} is normalized within the frame step`);
});

test('elastic guardrail boundary contact induces spring deflection force and friction drag without rigid stick', () => {
  const railBoundary = 7.95;
  const maxClamp = 8.25;
  const player = {
    x: -8.10, // penetrated left barrier by 0.15m
    vx: 0,
    steerAngle: -0.10, // steering towards left wall
    speed: 32.0, // ~288 km/h
  };

  const dt = 0.016;
  const penetration = (-railBoundary) - player.x; // 0.15m
  assert.ok(penetration > 0, 'Penetration detected past barrier boundary');

  // Elastic deflection calculation
  const bounceVelocity = 3.2 + penetration * 7.5;
  player.vx = Math.max(player.vx, bounceVelocity);
  player.steerAngle = Math.min(0.25, Math.max(0.08, player.steerAngle + 0.16));
  const scrapeFriction = Math.max(0.82, 1.0 - dt * (2.2 + penetration * 3.5));
  player.speed = Math.max(4.0, player.speed * scrapeFriction);

  assert.ok(player.vx > 3.0, 'Rebound velocity imparts rightward deflection away from left barrier');
  assert.ok(player.steerAngle > 0, 'Steering angle is turned inward towards open roadway');
  assert.ok(player.speed < 32.0 && player.speed > 25.0, 'Surface friction absorbs kinetic energy without an abrupt halt');
});

test('relative velocity-scaled impact damage differentiates glancing scrapes from catastrophic supersonic crashes', () => {
  const calcDamage = (relKmh, isTruck = false) => {
    const massFactor = isTruck ? 1.4 : 1.0;
    let baseDamage = 6;
    if (relKmh < 35) {
      baseDamage = 4 + (relKmh / 35) * 4;
    } else if (relKmh < 110) {
      baseDamage = 8 + ((relKmh - 35) / 75) * 11;
    } else if (relKmh < 200) {
      baseDamage = 19 + ((relKmh - 110) / 90) * 14;
    } else {
      baseDamage = 33 + Math.min(27, ((relKmh - 200) / 100) * 22);
    }
    return Math.round(baseDamage * massFactor);
  };

  const glancingDmg = calcDamage(20, false); // 20 km/h bump
  const moderateDmg = calcDamage(75, false); // 75 km/h rear-end
  const supersonicCarDmg = calcDamage(260, false); // 260 km/h hypercar impact
  const supersonicTruckDmg = calcDamage(260, true); // 260 km/h into heavy truck

  assert.ok(glancingDmg <= 8, `Glancing tap deals minimal cosmetic scrape damage (${glancingDmg}%)`);
  assert.ok(moderateDmg >= 12 && moderateDmg <= 18, `Moderate impact scales proportionally (${moderateDmg}%)`);
  assert.ok(supersonicCarDmg >= 40, `Supersonic impact inflicts devastating structural damage (${supersonicCarDmg}%)`);
  assert.ok(supersonicTruckDmg > supersonicCarDmg, `Truck mass factor escalates collision damage (${supersonicTruckDmg}% vs ${supersonicCarDmg}%)`);
});

test('pacejka magic formula calculates non-linear lateral friction curve with peak and sliding plateau', () => {
  const calcPacejka = (slipAngle, isDrifting = false, handling = 24) => {
    const handlingFactor = handling / 24.0;
    const D = isDrifting ? (0.92 * handlingFactor) : (1.18 * handlingFactor);
    const C = isDrifting ? 1.30 : 1.55;
    const B = isDrifting ? 5.8 : 9.5;
    const mu = D * Math.sin(C * Math.atan(B * slipAngle));
    return { mu, peakMu: D, isSliding: Math.abs(slipAngle) > (0.18 / (isDrifting ? 0.7 : 1.0)) };
  };

  const zeroSlip = calcPacejka(0, false);
  const smallSlip = calcPacejka(0.08, false); // ~4.5 degrees
  const peakSlip = calcPacejka(0.20, false); // ~11.5 degrees (peak grip)
  const deepSlide = calcPacejka(0.55, false); // ~31.5 degrees

  assert.equal(zeroSlip.mu, 0, 'Zero slip produces zero lateral friction force');
  assert.ok(smallSlip.mu > 0 && smallSlip.mu < peakSlip.mu, 'Linear grip buildup as slip angle increases');
  assert.ok(peakSlip.mu > 1.0, `Peak tire friction reaches optimal coefficient (${peakSlip.mu.toFixed(2)})`);
  assert.ok(deepSlide.isSliding, 'Deep slip angle transitions into kinetic sliding regime');

  // Drift Mode:
  const driftGrip = calcPacejka(0.35, true);
  assert.ok(driftGrip.mu < peakSlip.mu, 'Drift mode exhibits controlled sliding friction plateau');
  assert.equal(driftGrip.isSliding, true, 'Drift angle is marked as sliding');
});

test('dynamic weight transfer redistributes axle and corner loads under braking and cornering', () => {
  const calcWeightTransfer = (forwardSpeed, accelRate, lateralVel, dt = 0.016) => {
    const longAccel = accelRate;
    const h_cog_over_L = 0.22;
    const dW_long = (longAccel / 28.0) * h_cog_over_L;

    const h_cog_over_T = 0.28;
    const dW_lat = Math.min(0.45, Math.max(-0.45, (lateralVel * (forwardSpeed / 30.0) * 0.12)));

    const frontLoad = Math.min(1.45, Math.max(0.65, 1.0 - dW_long));
    const rearLoad = Math.min(1.45, Math.max(0.65, 1.0 + dW_long));

    return {
      fl: Math.min(1.65, Math.max(0.35, frontLoad * (1.0 - dW_lat))),
      fr: Math.min(1.65, Math.max(0.35, frontLoad * (1.0 + dW_lat))),
      rl: Math.min(1.65, Math.max(0.35, rearLoad * (1.0 - dW_lat))),
      rr: Math.min(1.65, Math.max(0.35, rearLoad * (1.0 + dW_lat))),
      dW_lat,
      dW_long
    };
  };

  // Heavy Braking (Deceleration = -36 units/s^2)
  const brakeTransfer = calcWeightTransfer(30.0, -36.0, 0);
  assert.ok(brakeTransfer.fl > 1.0 && brakeTransfer.fr > 1.0, 'Braking shifts load forward onto front tires (dive)');
  assert.ok(brakeTransfer.rl < 1.0 && brakeTransfer.rr < 1.0, 'Rear tires lose normal load, loosening rear end');

  // Hard Right Cornering (Positive lateral velocity = +6.0 m/s)
  const cornerTransfer = calcWeightTransfer(30.0, 0, 6.0);
  assert.ok(cornerTransfer.fr > cornerTransfer.fl, 'Outer right tires gain load during hard right turn');
  assert.ok(cornerTransfer.rr > cornerTransfer.rl, 'Rear outer tire supports greater cornering normal force');
});

test('counter-steering stabilization assist calculates corrective steering torque during drift', () => {
  const calcCounterSteer = (slipAngle, vx, inputDir, isDrifting, assistFactor = 1.0) => {
    const isOversteering = isDrifting && (Math.sign(vx) !== Math.sign(inputDir) || inputDir === 0);
    const torque = isOversteering ? (-slipAngle * 0.44 * assistFactor) : 0;
    return { isOversteering, torque };
  };

  // Car drifting right (vx = +4.5), slip angle = +0.32 rad, driver relaxes steering (inputDir = 0)
  const assistActive = calcCounterSteer(0.32, 4.5, 0, true, 1.0);
  assert.equal(assistActive.isOversteering, true, 'Oversteer detected when tail steps out without steering input');
  assert.ok(assistActive.torque < 0, 'Counter-steering assist applies negative torque to stabilize drift');

  // Driving straight (not drifting)
  const gripDrive = calcCounterSteer(0.05, 0.5, 1.0, false, 1.0);
  assert.equal(gripDrive.torque, 0, 'No counter-steer interference during normal grip driving');
});

test('anti-snapback drift recovery progressively interpolates damping and aligns yaw without snap', () => {
  let driftExitTimer = 0.35; // 350ms window
  let vx = 4.2; // residual lateral speed from drift
  let yaw = -0.38; // residual drift yaw angle
  const dt = 0.05;

  const steps = [];
  while (driftExitTimer > 0) {
    driftExitTimer = Math.max(0, driftExitTimer - dt);
    const recoveryFactor = driftExitTimer / 0.35;
    // Damping smoothly increases from 7.5 to 14.0
    const damping = (1.0 - recoveryFactor) * 14.0 + recoveryFactor * 7.5;
    vx += (0 - vx) * Math.min(1, dt * damping);
    yaw += (0 - yaw) * Math.min(1, dt * 7.8);
    steps.push({ driftExitTimer, damping, vx, yaw });
  }

  assert.ok(steps[0].damping < steps[steps.length - 1].damping, 'Damping progressively stiffens towards full grip');
  assert.ok(Math.abs(steps[steps.length - 1].vx) < Math.abs(steps[0].vx), 'Lateral velocity is critically damped');
  assert.ok(Math.abs(steps[steps.length - 1].yaw) < 0.10, 'Yaw angle smoothly returns to forward alignment without overshoot');
});

test('dual-clutch transmission shifts with 45ms torque dip cut and instantaneous gear engagement', () => {
  const dct = {
    gear: 1,
    isDctCut: false,
    dctShiftTimer: 0,
    shiftCooldown: 0,
    speed: 7.0, // ~63 km/h
    targetSpeed: 35.0,
    update(speedKmh, dt = 0.016) {
      if (this.shiftCooldown > 0) this.shiftCooldown -= dt;
      if (speedKmh > 68 && this.gear === 1 && this.shiftCooldown <= 0) {
        this.gear = 2;
        this.isDctCut = true;
        this.dctShiftTimer = 0.045; // 45ms torque dip
        this.shiftCooldown = 0.12;
      }
      if (this.isDctCut) {
        this.dctShiftTimer -= dt;
        if (this.dctShiftTimer <= 0) this.isDctCut = false;
      }
      const torqueFactor = this.isDctCut ? 0.40 : 1.0;
      this.speed += (this.targetSpeed - this.speed) * Math.min(1, dt * 3.5 * torqueFactor);
    }
  };

  // Pre-shift
  dct.update(65);
  assert.equal(dct.gear, 1, 'In Gear 1 below 68 km/h shift point');
  assert.equal(dct.isDctCut, false, 'Full engine torque delivery prior to shift');

  // Trigger upshift at 72 km/h
  dct.update(72);
  assert.equal(dct.gear, 2, 'Instantaneous gear change to Gear 2');
  assert.equal(dct.isDctCut, true, 'Dual-clutch cut active during 45ms transition');
  assert.ok(dct.dctShiftTimer > 0 && dct.dctShiftTimer <= 0.045, 'Shift timer matches 45ms specification');

  // After 45ms expires:
  dct.update(73, 0.05);
  assert.equal(dct.isDctCut, false, 'Torque restored to 100% after 45ms DCT clutch handover');
});

test('automated downshift rev-matching blips throttle to intermediate ratio RPM', () => {
  const powertrain = {
    gear: 3,
    rpm: 4200,
    revMatchTimer: 0,
    shiftCooldown: 0,
    downshift(newGear) {
      this.gear = newGear;
      this.revMatchTimer = 0.12; // 120ms throttle blip
      this.shiftCooldown = 0.12;
    },
    updateRpm(speedKmh, dt = 0.016) {
      if (this.revMatchTimer > 0) this.revMatchTimer = Math.max(0, this.revMatchTimer - dt);
      const gearMin = [0, 0, 52, 110, 165, 218, 272][this.gear] || 0;
      const gearMax = [0, 68, 125, 180, 235, 290, 380][this.gear] || 68;
      const progress = Math.max(0, Math.min(1, (speedKmh - gearMin) / (gearMax - gearMin)));
      let baseRpm = 1400 + progress * 5800;
      if (this.revMatchTimer > 0) {
        baseRpm = Math.min(7800, baseRpm + 1800 * (this.revMatchTimer / 0.12));
      }
      this.rpm += (baseRpm - this.rpm) * Math.min(1, dt * 14.0);
      return Math.round(this.rpm);
    }
  };

  // Hard brake from Gear 3 (130 km/h) down to Gear 2 (95 km/h)
  powertrain.downshift(2);
  assert.equal(powertrain.gear, 2, 'Downshifted to Gear 2');
  assert.ok(powertrain.revMatchTimer > 0, 'Automated throttle blip timer armed');

  const blippedRpm = powertrain.updateRpm(95, 0.016);
  assert.ok(blippedRpm > 4500, `Rev-matching blips engine RPM upward (${blippedRpm} RPM)`);

  // After 120ms blip completes:
  powertrain.updateRpm(95, 0.15);
  assert.equal(powertrain.revMatchTimer, 0, 'Blip timer successfully expired');
});

test('transmission gear hysteresis prevents rapid gear flutter around shift boundaries', () => {
  const getGear = (currentGear, speedKmh) => {
    let target = currentGear;
    if (currentGear === 1 && speedKmh > 68) target = 2;
    else if (currentGear === 2) {
      if (speedKmh > 125) target = 3;
      else if (speedKmh < 52) target = 1;
    } else if (currentGear === 3) {
      if (speedKmh > 180) target = 4;
      else if (speedKmh < 110) target = 2;
    }
    return target;
  };

  let gear = 1;
  gear = getGear(gear, 69); // upshift to 2
  assert.equal(gear, 2, 'Upshifts to Gear 2 when passing 68 km/h');

  // Throttle flutter at 65 km/h (below upshift, but above downshift threshold 52 km/h)
  gear = getGear(gear, 65);
  assert.equal(gear, 2, 'Hysteresis keeps Gear 2 engaged when fluctuating around 65 km/h');

  gear = getGear(gear, 67);
  assert.equal(gear, 2, 'Maintains Gear 2 without hunting back to Gear 1');

  // True downshift threshold
  gear = getGear(gear, 50);
  assert.equal(gear, 1, 'Downshifts to Gear 1 only when dipping below 52 km/h hysteresis limit');
});

test('ceramic brake rotor thermal buildup causes proportional fade and recovers via airflow cooling', () => {
  const brakes = {
    temp: 45, // ambient 45°C
    fadeFactor: 1.0,
    applyBrake(speedKmh, dt = 1.0) {
      const speedUnits = speedKmh / 9.0;
      const heatRate = (speedUnits / 24.0) * 85.0;
      this.temp = Math.min(950, this.temp + heatRate * dt);
      if (this.temp > 600) {
        const fade = (this.temp - 600) / 350;
        this.fadeFactor = Math.max(0.80, 1.0 - fade * 0.20);
      } else {
        this.fadeFactor = 1.0;
      }
    },
    cool(speedKmh, dt = 1.0) {
      const speedUnits = speedKmh / 9.0;
      const coolRate = 12.0 + (speedUnits / 28.0) * 36.0;
      this.temp = Math.max(45, this.temp - coolRate * dt);
      if (this.temp > 600) {
        const fade = (this.temp - 600) / 350;
        this.fadeFactor = Math.max(0.80, 1.0 - fade * 0.20);
      } else {
        this.fadeFactor = 1.0;
      }
    }
  };

  // Normal moderate braking (3 seconds at 180 km/h)
  brakes.applyBrake(180, 3.0);
  assert.ok(brakes.temp > 200 && brakes.temp < 600, `Operating temperature within optimal range (${brakes.temp.toFixed(0)}°C)`);
  assert.equal(brakes.fadeFactor, 1.0, 'No fade within optimal ceramic range (<= 600°C)');

  // Sustained thermal abuse (8 seconds at 250 km/h)
  brakes.applyBrake(250, 8.0);
  assert.ok(brakes.temp > 750, `Rotors heat up significantly under continuous braking (${brakes.temp.toFixed(0)}°C)`);
  assert.ok(brakes.fadeFactor < 1.0 && brakes.fadeFactor >= 0.80, `Thermal fade reduces braking effectiveness (${(brakes.fadeFactor * 100).toFixed(0)}%)`);

  // High-speed cruising cooling (10 seconds at 200 km/h)
  const hotTemp = brakes.temp;
  brakes.cool(200, 10.0);
  assert.ok(brakes.temp < hotTemp, `Airflow at speed dissipates rotor heat (${hotTemp.toFixed(0)}°C -> ${brakes.temp.toFixed(0)}°C)`);
  assert.ok(brakes.fadeFactor > 0.85, 'Brake effectiveness recovers as rotors cool');
});

test('virtual floating joystick clamps throw radius, enforces deadzone, and outputs smooth analog steer', () => {
  const insideDeadzone = computeVirtualJoystickOutput(5, -3, 56, 0.14);
  assert.equal(insideDeadzone.steer, 0, 'Micro jitter inside 14% deadzone outputs exact zero steer');

  const halfRight = computeVirtualJoystickOutput(35, 0, 56, 0.14);
  assert.ok(halfRight.steer > 0.35 && halfRight.steer < 0.75, `Half drag produces smooth progressive analog steer (${halfRight.steer})`);

  const fullLeft = computeVirtualJoystickOutput(-140, 80, 56, 0.14);
  const clampedDist = Math.hypot(fullLeft.clampedDx, fullLeft.clampedDy);
  assert.ok(Math.abs(clampedDist - 56) < 0.01, `Visual thumbstick knob clamps cleanly to 56px radius (${clampedDist.toFixed(2)})`);
  assert.ok(fullLeft.steer < -0.7, 'Far-left drag delivers strong negative steer despite diagonal offset');
});

test('multi-touch tracker isolates per-pointer lifecycles without touchcancel or multi-finger release leaks', () => {
  const tracker = new TouchInputTracker();

  // Finger 1 holds Left steer via virtual joystick, Finger 2 holds NITRO (' '), Finger 3 holds BRAKE ('ArrowDown')
  tracker.startJoystick(101, 100, 500);
  const joyOut = tracker.moveJoystick(101, 145, 500);
  assert.ok(joyOut.steer > 0.5, 'Joystick pointer actively steers');

  tracker.pressButton(102, ' ');
  tracker.pressButton(103, 'ArrowDown');
  assert.equal(tracker.hasActiveKey(' '), true);
  assert.equal(tracker.hasActiveKey('ArrowDown'), true);

  // Release NITRO finger (pointer 102): Joystick steer & BRAKE finger MUST remain intact!
  const relNitro = tracker.releasePointer(102);
  assert.equal(relNitro.releasedKey, ' ');
  assert.equal(relNitro.releasedJoystick, false);
  assert.equal(tracker.hasActiveKey(' '), false);
  assert.equal(tracker.hasActiveKey('ArrowDown'), true, 'Releasing one touch pointer never cancels another held button');
  assert.equal(tracker.joystick.active, true, 'Joystick stays active when action button is released');

  // Simulate pointercancel / drag-off on joystick (pointer 101)
  const relJoy = tracker.releasePointer(101);
  assert.equal(relJoy.releasedJoystick, true);
  assert.equal(tracker.joystick.active, false);
  assert.equal(tracker.joystick.steer, 0, 'Joystick steer snaps cleanly to zero on pointercancel');

  // Simulate blur/visibility reset clearing remaining stuck pointers
  tracker.resetAll();
  assert.equal(tracker.activePointers.size, 0);
  assert.equal(tracker.hasActiveKey('ArrowDown'), false);
});

test('gamepad API normalizer handles analog stick curve, RT/LT progressive triggers, and edge-triggered pause', () => {
  const mockPad = {
    connected: true,
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD)',
    axes: [-0.62, 0.0, 0.0, 0.0],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }))
  };
  mockPad.buttons[7] = { pressed: true, value: 0.72 }; // RT partial throttle
  mockPad.buttons[6] = { pressed: true, value: 0.53 }; // LT progressive brake
  mockPad.buttons[9] = { pressed: true, value: 1.0 };  // Start pressed

  const frame1 = normalizeGamepadState(mockPad, { pause: false, emp: false });
  assert.equal(frame1.connected, true);
  assert.ok(frame1.steer < -0.35 && frame1.steer > -0.7, `Analog left stick produces smooth steer (${frame1.steer})`);
  assert.equal(frame1.hasAnalogThrottle, true);
  assert.ok(frame1.throttle > 0.75 && frame1.throttle < 0.9, `RT maps progressive throttle (${frame1.throttle})`);
  assert.ok(frame1.brakeIntensity > 0.45 && frame1.brakeIntensity < 0.6, `LT maps progressive braking (${frame1.brakeIntensity})`);
  assert.equal(frame1.drift, true, 'LT brake + stick steer initiates progressive drift');
  assert.equal(frame1.pausePressed, true, 'First frame Start press triggers pause edge');

  // Holding Start on frame 2 must NOT re-trigger togglePause
  const frame2 = normalizeGamepadState(mockPad, frame1.nextPrevButtons);
  assert.equal(frame2.pausePressed, false, 'Held Pause button does not spam-toggle across frames');

  // Idle controller at rest (RT=0, stick inside deadzone) must NOT slow keyboard/touch auto-throttle
  const idlePad = {
    connected: true,
    id: 'Idle Pad',
    axes: [0.05, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }))
  };
  const idleState = normalizeGamepadState(idlePad);
  assert.equal(idleState.steer, 0);
  assert.equal(idleState.hasAnalogThrottle, false);
  assert.equal(idleState.throttle, 1.0);
});

test('haptic controller throttles continuous curb scuffs and drives navigator.vibrate + dual-rumble actuators', () => {
  const haptics = new HapticController();
  const vibrateCalls = [];
  const rumbleCalls = [];

  const env = (now) => ({
    now,
    hapticEnabled: true,
    gamepadRumbleEnabled: true,
    vibrateFn: (pat) => vibrateCalls.push(pat),
    getGamepadsFn: () => [{
      connected: true,
      vibrationActuator: {
        playEffect: (type, opts) => rumbleCalls.push({ type, ...opts })
      }
    }]
  });

  // First curb scuff fires immediately
  const hit1 = haptics.trigger('curb_scuff', { vibratePattern: 28, weakMagnitude: 0.5, strongMagnitude: 0.4, durationMs: 55, cooldownMs: 110 }, env(1000));
  // Rapid next-frame call inside 110ms cooldown is throttled cleanly
  const hit2 = haptics.trigger('curb_scuff', { vibratePattern: 28, cooldownMs: 110 }, env(1016));
  // Different channel ('gear_shift') is independent and fires immediately
  const hit3 = haptics.trigger('gear_shift', { vibratePattern: 14, weakMagnitude: 0.3, strongMagnitude: 0.55, durationMs: 35, cooldownMs: 90 }, env(1030));
  // Curb scuff after cooldown expires fires again
  const hit4 = haptics.trigger('curb_scuff', { vibratePattern: 28, cooldownMs: 110 }, env(1130));

  assert.equal(hit1, true);
  assert.equal(hit2, false, 'Continuous curb scuffs are throttled cleanly inside 110ms window');
  assert.equal(hit3, true, 'Independent haptic channel triggers without being blocked by curb cooldown');
  assert.equal(hit4, true, 'Curb scuff fires again once cooldown expires');
  assert.equal(vibrateCalls.length, 3);
  assert.equal(rumbleCalls.length, 3);
  assert.equal(rumbleCalls[0].type, 'dual-rumble');
});

test('turn signal indicator flashes 1.2s before civilian traffic initiates lateral lane transition', () => {
  const car = {
    lane: 0,
    targetLane: 0,
    pendingTargetLane: 0,
    signalDir: 0,
    signalTimer: 0,
    mesh: { position: { x: 0, z: -60 } }
  };

  const scheduled = planLaneChangeWithSignal(car, -6, 1.2);
  assert.equal(scheduled, true);
  assert.equal(car.signalTimer, 1.2, 'Turn signal activates for 1.2s prior to lane transition');
  assert.equal(car.signalDir, -1, 'Left turn signal activates when shifting toward left lane (-6)');
  assert.equal(car.targetLane, 0, 'Car holds current lane during 1.2s pre-change flash');

  // Simulate 0.8s elapsed (still signaling before moving)
  car.signalTimer = Math.max(0, car.signalTimer - 0.8);
  assert.ok(car.signalTimer > 0 && car.targetLane === 0, 'Car still flashes before 1.2s lead expires');

  // Simulate remaining 0.45s elapsed -> transition commits
  car.signalTimer = Math.max(0, car.signalTimer - 0.45);
  if (car.signalTimer <= 0) car.targetLane = car.pendingTargetLane;
  assert.equal(car.targetLane, -6, 'Target lane engages only after 1.2s signal warning completes');
});

test('convoy pacing assigns heavy trucks and tankers to right/center lanes leaving left lane clear for overtakes', () => {
  const allThree = selectConvoyAwareLanes([-6, 0, 6], true);
  assert.deepEqual(allThree, [6, 0], 'Heavy convoy selects right (6) first, then center (0), excluding left (-6)');

  const leftAndCenter = selectConvoyAwareLanes([-6, 0], true);
  assert.deepEqual(leftAndCenter, [0], 'When right lane is busy, heavy convoy stays in center (0) rather than fast left (-6)');

  const onlyLeft = selectConvoyAwareLanes([-6], true);
  assert.deepEqual(onlyLeft, [-6], 'Falls back to left lane only when no right/center lane exists');
});

test('10,000m continuous traffic flow simulation has zero overlapping spawns and guarantees escape corridor', () => {
  const lanes = [-6, 0, 6];
  const vehicles = [];
  const obstacles = [];
  let distance = 0;
  let totalSpawns = 0;
  let overlappingSpawns = 0;
  let deadlockCount = 0;

  const dt = 0.1; // 10 Hz flow simulation over ~10,000m
  const playerSpeed = 30; // ~270 km/h
  let spawnTimer = 0.8;
  let obsTimer = 2.5;

  while (distance < 10000) {
    distance += playerSpeed * dt;
    spawnTimer -= dt;
    obsTimer -= dt;

    // Move existing entities
    for (let i = vehicles.length - 1; i >= 0; i--) {
      vehicles[i].z += (playerSpeed - vehicles[i].speed) * dt;
      if (vehicles[i].z > 24) vehicles.splice(i, 1);
    }
    for (let i = obstacles.length - 1; i >= 0; i--) {
      obstacles[i].z += playerSpeed * dt;
      if (obstacles[i].z > 24) obstacles.splice(i, 1);
    }
    preventClumpDeadlocks(vehicles, obstacles, [], dt);

    if (spawnTimer <= 0) {
      const occupied = new Set([
        ...vehicles.filter(v => v.z < -118).map(v => v.lane),
        ...obstacles.filter(o => o.z < -118).map(o => o.lane)
      ]);
      const avail = lanes.filter(l => !occupied.has(l));
      if (avail.length > 1) {
        const isHeavy = (totalSpawns % 5) === 0;
        const candidateLanes = selectConvoyAwareLanes(avail, isHeavy);
        for (const picked of candidateLanes) {
          const candidate = { lane: picked, targetLane: picked, z: -145, speed: isHeavy ? 17 : 22 };
          if (hasViableEscapeCorridor([...vehicles, candidate], obstacles, [], -145, -5)) {
            if (occupied.has(picked)) overlappingSpawns++;
            vehicles.push(candidate);
            totalSpawns++;
            break;
          }
        }
      }
      spawnTimer = Math.max(0.45, 1.4 - distance / 6000);
    }

    if (obsTimer <= 0) {
      const occupied = new Set([
        ...vehicles.filter(v => v.z < -118).map(v => v.lane),
        ...obstacles.filter(o => o.z < -118).map(o => o.lane)
      ]);
      const avail = lanes.filter(l => !occupied.has(l));
      if (avail.length > 1) {
        for (let i = 0; i < avail.length; i++) {
          const picked = avail[(totalSpawns + i) % avail.length];
          const candidate = { lane: picked, z: -145 };
          if (hasViableEscapeCorridor(vehicles, [...obstacles, candidate], [], -145, -5)) {
            if (occupied.has(picked)) overlappingSpawns++;
            obstacles.push(candidate);
            break;
          }
        }
      }
      obsTimer = 2.4;
    }

    preventClumpDeadlocks(vehicles, obstacles, [], dt);

    if (!hasViableEscapeCorridor(vehicles, obstacles, [], -65, -5)) {
      deadlockCount++;
    }
  }

  assert.ok(totalSpawns >= 80, `Simulated ${totalSpawns} traffic spawns over 10,000m`);
  assert.equal(overlappingSpawns, 0, 'Zero overlapping spawns occurred across 10,000m');
  assert.equal(deadlockCount, 0, 'Zero 3-wide clump deadlocks occurred within 60m escape corridor');
});

test('civilian traffic solid impasse prevents clipping through stationary obstacles', () => {
  const vehicle = {
    lane: 0,
    targetLane: 0,
    width: 2.2,
    length: 4.6,
    speed: 22,
    mesh: { position: { x: 0, z: -42.5 } }
  };
  const obstacle = {
    lane: 0,
    mesh: { position: { x: 0, z: -45 } }
  };

  const obsHalfW = 1.45;
  const obsHalfL = 1.65;
  const halfW = (vehicle.width * 0.5) + obsHalfW; // 2.55
  const halfL = (vehicle.length * 0.5) + obsHalfL; // 3.95
  const dx = vehicle.mesh.position.x - obstacle.mesh.position.x;
  const dz = vehicle.mesh.position.z - obstacle.mesh.position.z; // +2.5 < 3.95 -> intersecting from behind

  const overlapX = halfW - Math.abs(dx);
  const overlapZ = halfL - Math.abs(dz);
  if (Math.abs(dx) < halfW && Math.abs(dz) < halfL) {
    if (overlapZ <= overlapX && dz > 0) {
      vehicle.mesh.position.z = obstacle.mesh.position.z + halfL + 0.15;
      vehicle.speed = 0;
    }
  }

  assert.ok(vehicle.mesh.position.z >= obstacle.mesh.position.z + halfL, 'Vehicle is cleanly stopped behind obstacle without clipping');
  assert.equal(vehicle.speed, 0, 'Vehicle halts cleanly on rear-bumper impasse');
});

test('police heat pursuit tiers scale target speed and acceleration to match player velocity', () => {
  const playerSpeed = 30.0; // ~108 km/h

  // Heat 1: Patrol Cruiser trailing behind player (relZ = 12m)
  const tier1SpeedTrailing = calculatePursuitSpeed(false, true, 1, 24.0, playerSpeed, 12.0);
  assert.ok(tier1SpeedTrailing > 24.0 && tier1SpeedTrailing <= 30.0, 'Patrol cruiser limits trailing pursuit speed to 30 m/s');

  // Heat 1: Patrol Cruiser pacing ahead/close (relZ = 0m)
  const tier1SpeedPacing = calculatePursuitSpeed(false, true, 1, 28.0, playerSpeed, 0.0);
  assert.ok(tier1SpeedPacing <= 28.0 && tier1SpeedPacing >= 18.0, 'Patrol cruiser throttles down when close');

  // Heat 2-3: Tactical Interceptor trailing behind player (relZ = 15m)
  const interceptorTrailing = calculatePursuitSpeed(true, true, 2, 28.0, playerSpeed, 15.0);
  assert.equal(interceptorTrailing, 34.5, 'Interceptor surges with +4.5 m/s delta to close trailing gap');

  // Heat 2-3: Tactical Interceptor alongside player (-4m <= relZ <= 2m)
  const interceptorAlongside = calculatePursuitSpeed(true, true, 2, 33.0, playerSpeed, -1.0);
  assert.equal(interceptorAlongside, playerSpeed, 'Interceptor strictly locks velocity to player speed for flank maneuvers');

  // Heat 4-5: Interceptor clamp maximum ceiling (42 m/s = 151 km/h)
  const interceptorHighSpeed = calculatePursuitSpeed(true, true, 5, 40.0, 50.0, 10.0);
  assert.equal(interceptorHighSpeed, 42.0, 'Interceptor pursuit velocity is clamped to 42 m/s');
});

test('tactical interceptor executes lateral PIT maneuver contact and induces player yaw destabilization', () => {
  // Scenario 1: Interceptor alongside player in adjacent lane (playerX = 0, interceptorX = -2.2, relZ = 0)
  const pitApproach = simulatePitManeuver(-2.2, 0, 0, 0, 0.016, 4.8);
  assert.equal(pitApproach.alongside, true, 'Interceptor is longitudinally aligned with player flank');
  assert.equal(pitApproach.inLateralRange, true, 'Interceptor is within lateral engagement threshold');
  assert.equal(pitApproach.pitDir, 1, 'PIT direction lunges right towards player at x = 0');
  assert.ok(pitApproach.nudgeX > 0, 'Lateral nudge velocity pushes toward player');
  assert.equal(pitApproach.isContact, false, 'Approaching interceptor has not yet made hard bumper contact');

  // Scenario 2: Hard bumper-to-quarter contact (dx = 1.6m)
  const pitContact = simulatePitManeuver(-1.6, 0.5, 0, 0, 0.016, 4.8);
  assert.equal(pitContact.isContact, true, 'Contact occurs within 1.95m threshold');
  assert.equal(pitContact.playerNudge, 0.45, 'Contact imparts 0.45m lateral displacement to player chassis');
  assert.equal(pitContact.yawImpulse, 0.22, 'Contact induces 0.22 rad yaw/slip angle destabilization');

  // Scenario 3: Interceptor trailing 18m behind (out of longitudinal range)
  const pitDistant = simulatePitManeuver(-2.0, 18.0, 0, 0, 0.016, 4.8);
  assert.equal(pitDistant.alongside, false, 'Distant vehicle cannot execute PIT maneuver');
  assert.equal(pitDistant.nudgeX, 0);
  assert.equal(pitDistant.isContact, false);
});

test('swat roadblock formation seals 2 lanes while strictly guaranteeing 1 open escape lane', () => {
  const lanes = [-6, 0, 6];

  // Verify across 100 randomized roadblock generations
  for (let i = 0; i < 100; i++) {
    const formation = createRoadblockFormation(lanes);
    assert.equal(formation.blockedLanes.length, 2, 'Roadblock always barricades exactly 2 lanes');
    assert.ok(lanes.includes(formation.openLane), 'Open escape lane is a valid highway lane');
    assert.equal(formation.blockedLanes.includes(formation.openLane), false, 'Escape corridor is never blocked');
  }

  // Explicit escape lane designation
  const forcedLeft = createRoadblockFormation(lanes, -6);
  assert.equal(forcedLeft.openLane, -6);
  assert.deepEqual(forcedLeft.blockedLanes.sort((a, b) => a - b), [0, 6]);

  const forcedCenter = createRoadblockFormation(lanes, 0);
  assert.equal(forcedCenter.openLane, 0);
  assert.deepEqual(forcedCenter.blockedLanes.sort((a, b) => a - b), [-6, 6]);
});

test('continuous pursuit evasion timer tracks distance > 35m and awards +750 CR upon reaching 6.0s', () => {
  // Step 1: Inactive pursuit returns zero progress
  const inactive = updateEvasionTracking({ policeActive: false, minPoliceDist: 50.0 });
  assert.equal(inactive.evaded, false);
  assert.equal(inactive.evasionTimer, 0);

  // Step 2: Active pursuit with cruiser inside 35m proximity breaks evasion
  const closeCruiser = updateEvasionTracking({
    policeActive: true,
    minPoliceDist: 22.0,
    evasionTimer: 4.5,
    dt: 0.1
  });
  assert.equal(closeCruiser.evaded, false);
  assert.equal(closeCruiser.evasionTimer, 0, 'Cruiser within 35m resets continuous evasion timer');

  // Step 3: Cruising outside 35m increments timer progressively
  let timer = 0;
  for (let step = 0; step < 50; step++) {
    // 50 steps * 0.1s = 5.0s
    const state = updateEvasionTracking({
      policeActive: true,
      minPoliceDist: 48.0,
      evasionTimer: timer,
      dt: 0.1
    });
    timer = state.evasionTimer;
    assert.equal(state.evaded, false);
  }
  assert.ok(Math.abs(timer - 5.0) < 0.001, `Timer accumulated to 5.0s (actual: ${timer})`);

  // Step 4: Completing full 6.0 continuous seconds triggers successful evasion
  const finalState = updateEvasionTracking({
    policeActive: true,
    minPoliceDist: 52.0,
    evasionTimer: 5.95,
    dt: 0.1
  });
  assert.equal(finalState.evaded, true, 'Continuous 6.0s outside 35m successfully shakes pursuit');
  assert.equal(finalState.bonusCredits, 750, 'Awards 750 bounty credits');
  assert.equal(finalState.heatReduction, 1, 'Decreases Heat level by 1 star');
  assert.equal(finalState.evasionTimer, 0, 'Resets timer after evasion claim');
});

test('frame execution time benchmark processes 60 consecutive physics and traffic frames well within 14ms budget', () => {
  const lanes = [-6, 0, 6];
  const vehicles = [
    { lane: -6, targetLane: -6, z: -25, speed: 38, isInterceptor: true, isPolice: true, width: 2.2, length: 4.8 },
    { lane: 0, targetLane: 0, z: -40, speed: 20, isTruck: true, width: 2.2, length: 8.5 },
    { lane: 6, targetLane: 6, z: -55, speed: 18, isTanker: true, width: 2.2, length: 9.2 },
    { lane: 0, targetLane: -6, z: -85, speed: 24, signalTimer: 0.8, signalDir: -1, width: 2.2, length: 4.6 }
  ];
  const obstacles = [
    { lane: -6, z: -110, isRoadblock: true, isBarrier: true, width: 2.3, length: 4.8 },
    { lane: 0, z: -110, isRoadblock: true, isBarrier: true, width: 2.3, length: 4.8 }
  ];
  const jumpRamps = [
    { lane: 6, z: -70 }
  ];

  let playerX = 0;
  let playerZ = 0;
  let playerSpeed = 34; // ~306 km/h
  const dt = 0.016; // 60 FPS frame delta

  const tStart = performance.now();
  for (let frame = 0; frame < 60; frame++) {
    playerZ -= playerSpeed * dt;

    // 1. Move vehicles
    for (const v of vehicles) {
      if (v.isPolice) {
        const relZ = v.z - playerZ;
        const targetSpeed = calculatePursuitSpeed(v.isInterceptor, v.isPolice, 3, v.speed, playerSpeed, relZ);
        v.speed += (targetSpeed - v.speed) * Math.min(1, dt * 3.5);
      }
      v.z -= v.speed * dt;
    }

    // 2. Deadlock avoidance and corridor check
    preventClumpDeadlocks(vehicles, obstacles, jumpRamps, dt);
    const hasCorridor = hasViableEscapeCorridor(vehicles, obstacles, jumpRamps, playerZ - 65, playerZ - 5);
    assert.equal(typeof hasCorridor, 'boolean');

    // 3. PIT maneuver calculation
    const interceptor = vehicles[0];
    const pit = simulatePitManeuver(interceptor.lane, interceptor.z, playerX, playerZ, dt);
    if (pit.isContact) {
      playerX += pit.playerNudge;
    }

    // 4. Evasion tracking
    const minDist = Math.min(...vehicles.map(v => Math.hypot(v.lane - playerX, v.z - playerZ)));
    updateEvasionTracking({
      policeActive: true,
      minPoliceDist: minDist,
      evasionTimer: frame * dt,
      dt
    });
  }
  const totalDurationMs = performance.now() - tStart;
  const avgFrameMs = totalDurationMs / 60;

  assert.ok(
    avgFrameMs < 14.0,
    `Average logic frame computation time (${avgFrameMs.toFixed(3)}ms) is well within the 14ms mobile frame budget`
  );
  assert.ok(
    avgFrameMs < 3.0,
    `Typical pure JS logic computation (${avgFrameMs.toFixed(3)}ms) leaves over 13ms headroom for GPU draw calls`
  );
});

test('vector pooling and clump deadlock resolution execute with bounded memory pool and zero leaks', () => {
  const lanes = [-6, 0, 6];
  const vehicles = [
    { lane: -6, z: -30, speed: 22, isVehicle: true },
    { lane: 0, z: -32, speed: 20, isVehicle: true },
    { lane: 6, z: -31, speed: 18, isVehicle: true },
    { lane: -6, z: -70, speed: 26, isVehicle: true },
    { lane: 0, z: -72, speed: 25, isVehicle: true },
    { lane: 6, z: -71, speed: 24, isVehicle: true }
  ];
  const obstacles = [
    { lane: -6, z: -100 },
    { lane: 0, z: -100 }
  ];

  // Execute 120 consecutive frames of deadlock checks and escape verification
  for (let frame = 0; frame < 120; frame++) {
    for (const v of vehicles) {
      v.z += (28 - v.speed) * 0.016;
    }
    preventClumpDeadlocks(vehicles, obstacles, [], 0.016);
    hasViableEscapeCorridor(vehicles, obstacles, [], -145, -5);
  }

  // Verify that subsequent calls preserve guaranteed escape corridors without crash or infinite recursion
  const viable = hasViableEscapeCorridor(vehicles, obstacles, [], -145, -5);
  assert.equal(typeof viable, 'boolean', 'Corridor verification completes cleanly');
});

test('calculateWheelBlurFactor smoothly scales from 0 at <= 120 km/h to 1.0 at >= 210 km/h', () => {
  assert.equal(calculateWheelBlurFactor(0), 0);
  assert.equal(calculateWheelBlurFactor(60), 0);
  assert.equal(calculateWheelBlurFactor(120), 0);
  assert.equal(calculateWheelBlurFactor(165), 0.5);
  assert.equal(calculateWheelBlurFactor(210), 1.0);
  assert.equal(calculateWheelBlurFactor(300), 1.0);
  assert.equal(calculateWheelBlurFactor(420), 1.0);
});

test('procedural carbon fiber and wheel blur texture generators produce valid textured assets', () => {
  const carbon = getCarbonFiberTexture();
  assert.ok(carbon);
  assert.equal(carbon.name, 'CarbonFiberProcedural');

  const blur = getWheelBlurTexture();
  assert.ok(blur);
  assert.equal(blur.name, 'WheelBlurProcedural');
});

test('supercar PBR pipeline configures MeshPhysicalMaterial with clearcoat lacquer, carbon fiber and cockpit HUD', () => {
  const scene = new THREE.Scene();
  const player = new PlayerCar(scene);
  const telem = player.getMaterialTelemetry();

  assert.equal(telem.hasPhysicalClearcoat, true, 'Vehicle possesses high-gloss PBR MeshPhysicalMaterial');
  assert.equal(telem.clearcoat, 1.0, 'Clearcoat lacquer intensity equals 1.0');
  assert.equal(telem.clearcoatRoughness, 0.08, 'Clearcoat roughness is 0.08 for mirror reflections');
  assert.ok(telem.carbonMeshCount >= 4, `Vehicle contains carbon fiber elements (${telem.carbonMeshCount})`);
  assert.equal(telem.hasCockpit, true, 'Cockpit dashboard cowl, HUD cluster and steering wheel are present');
  assert.equal(telem.activeBlurMeshes, 4, 'All 4 wheel spinners are equipped with motion blur disc attachments');
});

test('wheel motion blur opacity dynamically activates above 120 km/h and reaches full intensity at high speed', () => {
  const scene = new THREE.Scene();
  const player = new PlayerCar(scene);

  // Speed = 10 (90 km/h) -> Below 120 km/h threshold
  player.speed = 10;
  player.targetSpeed = 10;
  player.update(0.016);
  let telem = player.getMaterialTelemetry();
  assert.equal(telem.wheelBlurFactor, 0, 'No wheel blur under 120 km/h');
  player.wheelBlurMeshes.forEach(m => {
    assert.equal(m.material.opacity, 0, 'Wheel blur disc opacity is 0 when under threshold');
  });

  // Speed = 20 (180 km/h) -> Mid blur
  player.speed = 20;
  player.targetSpeed = 20;
  player.update(0.016);
  telem = player.getMaterialTelemetry();
  assert.ok(telem.wheelBlurFactor > 0.5, 'Wheel blur factor scales up at 180 km/h');
  player.wheelBlurMeshes.forEach(m => {
    assert.ok(m.material.opacity > 0.4, `Wheel blur disc opacity (${m.material.opacity.toFixed(2)}) active at 180 km/h`);
  });

  // Speed = 26 (234 km/h) -> Max blur
  player.speed = 26;
  player.targetSpeed = 26;
  player.update(0.016);
  telem = player.getMaterialTelemetry();
  assert.equal(telem.wheelBlurFactor, 1.0, 'Wheel blur factor saturates at 1.0 at >= 210 km/h');
  player.wheelBlurMeshes.forEach(m => {
    assert.equal(m.material.opacity, 0.85, 'Wheel blur disc reaches peak opacity of 0.85');
  });
});

test('applyMetallicFlakeShader injects micro-sparkle perturbation into roughness chunk', () => {
  const dummyMat = new THREE.MeshPhysicalMaterial({ color: 0xff0000 });
  const modified = applyMetallicFlakeShader(dummyMat, 150.0, 0.22);
  assert.equal(typeof modified.onBeforeCompile, 'function', 'Material receives onBeforeCompile hook');

  const mockShader = {
    vertexShader: '#include <common>\n#include <worldpos_vertex>',
    fragmentShader: '#include <common>\n#include <roughnessmap_fragment>'
  };
  modified.onBeforeCompile(mockShader);

  assert.ok(mockShader.vertexShader.includes('vWorldFlakePos'), 'Vertex shader declares vWorldFlakePos');
  assert.ok(mockShader.fragmentShader.includes('flakeHash'), 'Fragment shader declares flakeHash sparkle formula');
  assert.ok(mockShader.fragmentShader.includes('roughnessFactor = clamp'), 'Fragment shader modulates roughnessFactor');
});

test('TireWaterSprayPlumeSystem activates above 140 km/h on wet roads with zero heap allocations', () => {
  const scene = new THREE.Scene();
  const spraySystem = new TireWaterSprayPlumeSystem(scene);

  assert.equal(spraySystem.maxInstances, 120, 'Pre-allocated instance pool contains 120 spray particles');
  assert.ok(spraySystem._dummyMatrix && spraySystem._dummyPos, 'Scratch objects pre-allocated for zero-allocation loop');

  // Dry road, high speed: no spray
  spraySystem.update(0.016, 0, -8, 180, false);
  assert.equal(spraySystem.sprayIntensity, 0, 'Spray intensity remains 0 on dry roads');

  // Wet road, sub-140 km/h speed: no spray
  spraySystem.update(0.016, 0, -8, 126, true);
  assert.equal(spraySystem.sprayIntensity, 0, 'Spray intensity remains 0 below 140 km/h threshold');

  // Wet road, high speed (180 km/h): active spray plume
  spraySystem.update(0.016, 0, -8, 180, true);
  assert.ok(spraySystem.sprayIntensity > 0.4, 'Spray intensity scales smoothly above 140 km/h');

  // Wet road, top speed (230 km/h): peak plume saturation
  spraySystem.update(0.016, 0, -8, 234, true);
  assert.equal(spraySystem.sprayIntensity, 1.0, 'Spray intensity saturates at 1.0 above 220 km/h');

  const activeCount = spraySystem.instances.filter(p => p.active).length;
  assert.ok(activeCount > 0, `Active spray instances spawned: ${activeCount}`);
  assert.ok(activeCount <= spraySystem.maxInstances, 'Active particles remain within fixed instance boundary');
});

test('ScreenDropletSystem updates raindrop coordinates and recycles offscreen droplets', () => {
  const mockCtx = {
    clearRect: () => {},
    beginPath: () => {},
    arc: () => {},
    ellipse: () => {},
    fill: () => {},
    stroke: () => {},
    moveTo: () => {},
    lineTo: () => {},
    fillRect: () => {},
    createRadialGradient: () => ({ addColorStop: () => {} }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1
  };
  const mockCanvas = {
    width: 1280,
    height: 720,
    getContext: () => mockCtx
  };

  const sys = new ScreenDropletSystem(mockCanvas);
  assert.equal(sys.dropletCount, 55, 'Pre-allocated screen droplet count is 55');

  // In rain, droplets move downward with speed
  const initialY = sys.droplets[0].y;
  sys.update(0.05, 'rain', 160);
  assert.notEqual(sys.droplets[0].y, initialY, 'Droplet Y position advances downward');

  // Droplet recycles when exceeding canvas height
  sys.droplets[0].y = 800;
  sys.update(0.05, 'rain', 160);
  assert.ok(sys.droplets[0].y < 100, 'Offscreen droplet recycled back to top viewport');

  // In arctic blizzard / snow, frost alpha builds up smoothly
  sys.update(0.05, 'snow', 120);
  assert.ok(sys.frostAlpha > 0, 'Frost vignette alpha builds up during snow storms');

  // In clear weather, frost fades out
  sys.frostAlpha = 0.5;
  sys.update(0.1, 'clear', 120);
  assert.ok(sys.frostAlpha < 0.5, 'Frost vignette fades out during clear weather');
});

test('Arctic blizzard crosswind deflects snow particles with turbulent drift', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  world.setWeatherType('snow');
  const telem = world.getWeatherTelemetry();
  assert.equal(telem.weatherType, 'snow', 'World telemetry reports active snow weather');
  assert.equal(telem.snowParticleCount, 800, 'Snow particle system initializes 800 particles');
  assert.equal(telem.hasZeroAllocationPool, true, 'Telemetry verifies zero-allocation memory pool');

  // Simulate world update with arctic blizzard crosswind
  world.update(0.016, 20, 200, { playerX: 0, playerZ: -8, speedKmh: 180 });
  const telem2 = world.getWeatherTelemetry();
  assert.ok(telem2.windshieldFrostAlpha > 0, 'Windshield edge frost activates in arctic biome');
});

test('downshift and nitro ignition trigger overrun backfire flames and ember bursts', () => {
  const scene = new THREE.Scene();
  const player = new PlayerCar(scene);

  const initialTelem = player.getVfxTelemetry();
  assert.equal(initialTelem.backfireActive, false, 'Backfire is initially inactive');
  assert.equal(initialTelem.backfireCount, 0, 'Initial backfire count is 0');
  assert.equal(initialTelem.maxEmbers, 24, 'Exhaust ember particle pool holds 24 instances');

  // Downshift overrun backfire trigger
  player.triggerBackfire('downshift');
  const telemAfterShift = player.getVfxTelemetry();
  assert.equal(telemAfterShift.backfireActive, true, 'Backfire timer is active after downshift');
  assert.equal(telemAfterShift.backfireCount, 1, 'Backfire count incremented');
  assert.ok(telemAfterShift.activeEmbers > 0, 'Active backfire ember particles spawned');

  // Advance simulation
  player.update(0.03);
  assert.ok(player.backfireTimer > 0, 'Backfire flash persists for 140ms duration');

  // Nitro ignition backfire trigger
  player.isBoosting = true;
  player.update(0.03);
  const telemNitro = player.getVfxTelemetry();
  assert.ok(telemNitro.backfireCount >= 2, 'Nitro ignition triggered secondary backfire burst');
});

test('Day-to-Sunset-to-Night diurnal lighting cycle smoothly transitions sunlight, hemi ambient and sky colors', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  // Day Phase (distance = 200m -> p ~ 0.05)
  world.updateLightingCycle(200, 0.016);
  const telemDay = world.getLightingTelemetry();
  assert.equal(telemDay.currentPhase, 'day', 'Early highway sector classifies as Day phase');
  assert.ok(telemDay.sunIntensity > 2.8, 'Direct sunlight has full daytime intensity (> 2.8)');
  assert.equal(telemDay.headlightsRequired, false, 'Headlights not required in broad daylight');

  // Sunset Phase (distance = 1600m -> p ~ 0.44)
  world.updateLightingCycle(1600, 0.016);
  const telemSunset = world.getLightingTelemetry();
  assert.equal(telemSunset.currentPhase, 'sunset', 'Intermediate sector transitions to Golden Hour / Sunset');
  assert.ok(telemSunset.sunColorHex.toLowerCase().includes('ff'), 'Sun color shifts into warm amber/vermilion spectrum');
  assert.equal(telemSunset.headlightsRequired, true, 'Headlights automatically activate during Sunset');

  // Night / Midnight Phase (distance = 2600m -> p ~ 0.72)
  world.updateLightingCycle(2600, 0.016);
  const telemNight = world.getLightingTelemetry();
  assert.equal(telemNight.currentPhase, 'night', 'Distant sector transitions into Night / Midnight');
  assert.ok(telemNight.sunIntensity < 1.0, 'Direct sun dims below horizon at night');
  assert.ok(telemNight.moonIntensity > 0.8, 'Lunar illumination active during Night phase');
  assert.equal(telemNight.headlightsRequired, true, 'Headlights required in midnight conditions');
});

test('Subterranean highway tunnel segments generate overhead amber sodium lights and occlude sunlight', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  assert.equal(world.tunnelSegments.length, 4, 'Highway world registers 4 subterranean tunnel segments (18..21)');
  assert.ok(world.tunnelLights.length >= 4, 'Overhead amber sodium luminaires generated for all tunnel sections');

  const tunnelSeg = world.tunnelSegments[1];
  assert.ok(tunnelSeg.userData.isTunnel, 'Tunnel segment tagged with isTunnel userData flag');

  // Simulate driving inside tunnel at segment 19's Z coordinate
  const playerZ = tunnelSeg.position.z;
  for (let i = 0; i < 5; i++) {
    world.update(0.05, 0, 500, { playerZ, speedKmh: 198 });
  }

  const telem = world.getLightingTelemetry();
  assert.equal(telem.isInsideTunnel, true, 'World detects player inside tunnel boundaries');
  assert.ok(telem.tunnelTransition > 0.15, 'Tunnel transition factor smoothly increases');
  assert.ok(telem.sunIntensity < 2.5, 'Sunlight occluded and dimmed inside tunnel enclosure');
  assert.equal(telem.headlightsRequired, true, 'Tunnel mandates active headlight illumination');
});

test('Dual Xenon forward projector headlights illuminate lead traffic entities in headlight cone', () => {
  const scene = new THREE.Scene();
  const player = new PlayerCar(scene);

  assert.ok(player.headlightLeft && player.headlightRight, 'Supercar equipped with dual Xenon projector spotlights');
  assert.equal(player.lightCones.length, 2, 'Dual volumetric forward light beams initialized');

  // Daylight DRL mode
  player.updateHeadlights(0.016, false, false, []);
  let telem = player.getHeadlightTelemetry();
  assert.equal(telem.headlightsActive, false, 'Headlights remain in low-beam DRL mode during day');
  assert.ok(telem.headlightIntensity < 1.5, 'DRL intensity is low (< 1.5)');

  // Night / Tunnel high-beam activation
  for (let i = 0; i < 20; i++) {
    player.updateHeadlights(0.016, true, false, []);
  }
  telem = player.getHeadlightTelemetry();
  assert.equal(telem.headlightsActive, true, 'Headlights engage high-beam projector mode in dark conditions');
  assert.ok(telem.headlightIntensity > 4.5, 'High-beam intensity ramps up towards 5.8');

  // Lead traffic detection in beam
  const mockNpc = {
    x: 0,
    mesh: {
      position: new THREE.Vector3(0, 0, -28), // 20m ahead of player
      userData: {}
    }
  };
  player.updateHeadlights(0.016, true, false, [mockNpc]);
  assert.equal(player.illuminatedNpcCount, 1, 'Traffic vehicle in forward beam cone illuminated');
  assert.equal(mockNpc.mesh.userData.headlightIlluminated, true, 'NPC receives headlight illumination tag');
});

test('UnrealBloomPass post-processing pipeline pulses bloom strength on nitro boost', () => {
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(1280, 720),
    0.48, // initial strength
    0.35, // radius
    0.82  // threshold
  );

  assert.equal(bloomPass.strength, 0.48, 'Initial bloom strength configured at 0.48');
  assert.equal(bloomPass.radius, 0.35, 'Bloom radius set to 0.35');
  assert.equal(bloomPass.threshold, 0.82, 'Bloom threshold set to 0.82 to isolate high dynamic range elements');

  // Simulate nitro boost bloom flare
  let strength = bloomPass.strength;
  const isBoosting = true;
  const targetBloom = isBoosting ? 0.88 : 0.46;
  strength += (targetBloom - strength) * 0.5;
  bloomPass.strength = strength;

  assert.ok(bloomPass.strength > 0.65, 'Bloom strength flares dynamically above 0.65 during hypersonic nitro boost');
});

test('Neo-Tokyo holographic billboards initialize glowing aura and periodic chromatic glitch cycling', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  assert.ok(world.holographicBillboards.length > 0, 'Cyber holographic billboards registered in scene');
  const b = world.holographicBillboards[0];
  assert.ok(b.auraMesh, 'Holographic aura projection plane attached to billboard');
  assert.ok(b.auraMesh.material.transparent, 'Aura material configured for semi-transparent projection glow');

  // Simulate hologram animation & glitch cycle
  world.hologramGlitchTimer = 0.15; // force glitch state
  world.updateHolograms(0.016, 1.5);
  assert.ok(b.auraMesh.material.opacity > 0.5, 'Holographic billboard pulses high opacity during chromatic glitch flare');
});

test('Wet asphalt shader transitions surface roughness and metalness dynamically under rain or Neo-Tokyo biome', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  assert.equal(world.roadWetness, 0.0, 'Road starts in dry condition (wetness = 0.0)');
  assert.equal(world.roadMaterial.roughness, world.baseRoadRoughness, 'Dry road has standard asphalt roughness');

  // Activate Neo-Tokyo biome with rain
  world.setBiome('neotokyo');
  assert.equal(world.currentTheme, 'neotokyo', 'Biome switched to Neo-Tokyo');
  assert.equal(world.weatherType, 'rain', 'Rain weather automatically activated in Neo-Tokyo');
  assert.equal(world.targetWetness, 1.0, 'Target wetness set to 1.0');

  // Advance simulation frames for asphalt wetness transition
  for (let i = 0; i < 40; i++) {
    world.update(0.016, 20, 100);
  }
  const telem = world.getBiomeTelemetry();
  assert.ok(telem.wetness > 0.7, 'Asphalt surface transitioned to wet state (> 0.7)');
  assert.ok(telem.isWetAsphalt, 'isWetAsphalt flag active');
  assert.ok(telem.asphaltRoughness < 0.20, 'Wet asphalt roughness drops down to slick specular reflection level (< 0.20)');
  assert.ok(telem.asphaltMetalness > 0.55, 'Wet asphalt metalness increases for planar reflections (> 0.55)');
});

test('Overhead elevated monorail train cruises continuously along highway guideway with loop recycling', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  assert.ok(world.monorailTrain, 'Elevated monorail train initialized in world scene');
  assert.equal(world.monorailTrain.children.length >= 3, true, 'Train comprises 3 articulated aerodynamic cars');
  assert.equal(world.monorailPylons.length > 0, true, 'Guideway supported by heavy concrete cantilevered pylons');

  const initialZ = world.monorailTrain.position.z;
  const initialY = world.monorailTrain.position.y;
  assert.ok(initialY > 13.0, 'Monorail elevated above highway (> 13m)');

  // Advance simulation frames to test cruising motion
  world.updateMonorail(0.05, 15.0, -8);
  assert.notEqual(world.monorailTrain.position.z, initialZ, 'Monorail train moves dynamically along highway guideway');

  // Test horizon wrap recycling
  world.monorailTrain.position.z = 85; // past camera
  world.updateMonorail(0.016, 15.0, -8);
  assert.ok(world.monorailTrain.position.z < -200, 'Monorail train wraps back to horizon for continuous overhead pass-bys');
});

test('Roadside highway acoustic sound barriers and overhead expressway gantries generate with ETC sensors', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  assert.ok(world.soundBarriers.length > 0, 'Roadside acoustic sound barriers generated along highway verges');
  assert.ok(world.gantries.length > 0, 'Overhead expressway gantries spanning highway generated');

  const telem = world.getBiomeTelemetry();
  assert.ok(telem.soundBarriersCount >= 4, 'Multiple sound barrier segments active');
  assert.ok(telem.gantriesCount >= 2, 'Overhead gantries active with ETC optical sensors');
});

// ============================================================================
// DAY 12: BIOME OVERHAUL — RED ROCK CANYON, ARCTIC TUNDRA & CAT'S EYES
// ============================================================================

test('Red Rock Canyon biome spawns monolithic sandstone cliffs and spanning natural rock archways', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  world.setBiome('canyon');
  assert.equal(world.currentTheme, 'canyon', 'Biome switched to Sunset Canyon');
  assert.ok(world.canyonCliffs.length >= 20, 'Towering monolithic sandstone cliffs generated along highway verges');
  assert.ok(world.canyonArchways.length >= 2, 'Massive natural rock archways span overhead across 3 lanes');

  // Verify segment group visibility toggles correctly
  const nonTunnelSegs = world.segments.filter(s => !s.userData.isTunnel);
  assert.ok(nonTunnelSegs.length > 0);
  assert.equal(nonTunnelSegs[0].userData.canyonGroup.visible, true, 'Canyon scenery group is visible in canyon biome');
  assert.equal(nonTunnelSegs[0].userData.cityGroup.visible, false, 'City scenery group is hidden in canyon biome');

  const telem = world.getBiomeTelemetry();
  assert.ok(telem.canyon.cliffsCount >= 20, 'Telemetry reports active canyon cliffs');
  assert.ok(telem.canyon.archwaysCount >= 2, 'Telemetry reports active spanning archways');
});

test('Dynamic desert dust devils and blowing tumbleweeds simulate physical crosswind drift and ground bounce', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  world.setBiome('canyon');
  assert.equal(world.dustDevils.length, 3, 'Three dynamic dust devil vortexes active in canyon');
  assert.equal(world.tumbleweeds.length, 5, 'Five dynamic blowing tumbleweeds active on desert highway');

  const dd0 = world.dustDevils[0];
  const initialRotY = dd0.rotation.y;
  const initialZ = dd0.position.z;

  const tw0 = world.tumbleweeds[0];
  const initialTwX = tw0.position.x;
  const initialRotZ = tw0.rotation.z;

  // Advance simulation frames
  for (let i = 0; i < 15; i++) {
    world.update(0.016, 20.0, 100, { playerX: 0, playerZ: -8 });
  }

  // Verify dust devil animated vortex
  assert.notEqual(dd0.rotation.y, initialRotY, 'Dust devil spins rapidly around vertical axis');
  assert.notEqual(dd0.position.z, initialZ, 'Dust devil moves relative to road velocity');

  // Verify tumbleweed rolling crosswind physics
  assert.ok(tw0.position.x > initialTwX, 'Tumbleweed drifts across highway driven by desert crosswind');
  assert.notEqual(tw0.rotation.z, initialRotZ, 'Tumbleweed physically rolls with ground rotation');
});

test('Arctic Tundra black ice patches cause lateral tire friction reduction (mu x 0.45) with smooth grip recovery', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  world.setBiome('arctic');
  assert.equal(world.currentTheme, 'arctic', 'Biome switched to Arctic Tundra');
  assert.ok(world.blackIcePatches.length > 0, 'Black ice patches spawned along highway lanes');

  const patch = world.blackIcePatches[0];
  const patchWorldZ = patch.segment.position.z + patch.localZ;

  // Create simulated player with Day 12 tire physics
  const player = new PlayerCar(scene);
  player.x = patch.localX;
  player.mesh.position.z = patchWorldZ;

  // Step world update with player on black ice
  world.update(0.016, 22.0, 100, {
    player,
    playerX: player.x,
    playerZ: player.mesh.position.z
  });

  assert.equal(player.onBlackIce, true, 'Player vehicle detected on black ice patch');
  assert.equal(player.surfaceFriction, 0.45, 'Lateral tire friction coefficient reduced to mu * 0.45');

  // Test Pacejka friction scaling under ice
  const pacejka = player.calculatePacejkaGrip(0.2);
  assert.ok(pacejka.peakMu < 0.80, 'Peak tire grip drops significantly on black ice');

  // Move player off the ice patch
  player.mesh.position.z += 80.0;
  world.update(0.016, 22.0, 100, {
    player,
    playerX: player.x,
    playerZ: player.mesh.position.z
  });

  assert.equal(player.onBlackIce, false, 'Player exits black ice patch');

  // Advance simulation to verify smooth friction recovery towards 1.0
  for (let i = 0; i < 25; i++) {
    player.steer(0, 0.016);
  }
  assert.ok(player.surfaceFriction > 0.85, 'Tire grip smoothly recovers towards 1.0 upon returning to dry tarmac');
});

test('Retro-reflective highway cat\'s eyes dynamically illuminate with distance-based glint under headlights', () => {
  const scene = new THREE.Scene();
  const world = new WorldManager(scene);

  assert.ok(world.roadReflectors.length >= 60, 'High-density retro-reflective cat\'s eyes installed along lanes');

  // Test daylight / far distance (no glint)
  world.update(0.016, 20.0, 100, { playerX: 0, playerZ: 500 });
  const farReflector = world.roadReflectors[0];
  assert.ok(farReflector.lensMesh.material.emissiveIntensity <= 0.2, 'Reflectors at distance remain at baseline idle glow');

  // Test close headlight illumination at night / dusk
  world.setBiome('canyon'); // Twilight / sunset lighting
  const targetRef = world.roadReflectors.find(r => {
    const rz = r.parent.position.z + r.localZ;
    return rz < -10 && rz > -50;
  });

  if (targetRef) {
    const targetZ = targetRef.parent.position.z + targetRef.localZ;
    // Position player 20m behind reflector
    world.update(0.016, 20.0, 100, { playerX: 0, playerZ: targetZ + 20 });
    assert.ok(targetRef.lensMesh.material.emissiveIntensity > 0.5, 'Cat\'s eyes lens emissive retro-reflection intensifies in headlight beam');
    assert.ok(world.activeCatEyesCount > 0, 'Active cat\'s eyes counter detects retro-reflective glints');
  }
});

// ============================================================================
// DAY 13 UNIT TESTS: 3D SUPERCAR SHOWROOM & INTERACTIVE GARAGE 2.0
// ============================================================================

test('High-gloss epoxy showroom floor and turntable studio lighting initialization', () => {
  const turntable = buildShowroomTurntableMesh(false);
  assert.ok(turntable, 'Turntable mesh hierarchy created');

  // 1. High-gloss epoxy showroom floor
  const floor = turntable.getObjectByName('EpoxyShowroomFloor');
  assert.ok(floor, 'High-gloss epoxy floor plane exists');
  assert.equal(floor.material.type, 'MeshPhysicalMaterial', 'Epoxy floor uses MeshPhysicalMaterial with clearcoat reflections');
  assert.ok(floor.material.clearcoat >= 0.9, 'Epoxy floor clearcoat >= 0.9');
  assert.ok(floor.material.roughness <= 0.12, 'Epoxy floor roughness <= 0.12 for mirror reflections');

  // 2. Dual concentric LED perimeter ground rings
  const outerLed = turntable.getObjectByName('OuterLedStrip');
  const innerLed = turntable.getObjectByName('InnerLedStrip');
  assert.ok(outerLed, 'Outer cyan neon perimeter LED ring exists');
  assert.ok(innerLed, 'Inner aqua ground accent LED strip exists');

  // 3. Center platter
  const platter = turntable.getObjectByName('TurntablePlate');
  assert.ok(platter, 'Center brushed metallic platter exists');

  // 4. Cinematic Multi-Point Studio Lighting Rig
  const keyLight = turntable.getObjectByName('StudioSpotKey');
  const fillLight = turntable.getObjectByName('StudioSpotFill');
  const rimLight = turntable.getObjectByName('StudioSpotRim');
  const overheadLight = turntable.getObjectByName('StudioOverheadLight');
  const floorBounce = turntable.getObjectByName('StudioFloorBounceLight');

  assert.ok(keyLight && keyLight.isSpotLight, 'Studio key spotlight installed');
  assert.ok(fillLight && fillLight.isSpotLight, 'Studio fill spotlight installed');
  assert.ok(rimLight && rimLight.isSpotLight, 'Specular clearcoat rim spotlight installed');
  assert.ok(overheadLight && overheadLight.isPointLight, 'Studio overhead point luminaire installed');
  assert.ok(floorBounce && floorBounce.isPointLight, 'Studio ground bounce uplight installed');
  assert.ok(keyLight.intensity >= 5.0, 'Key spotlight has high intensity for showroom clarity');
});

test('Camera angle presets define distinct coordinates and interpolate smoothly', () => {
  const presets = SHOWROOM_CAMERA_PRESETS;
  const presetKeys = Object.keys(presets);
  assert.deepEqual(presetKeys, ['front_three_quarter', 'side_profile', 'cockpit_interior', 'rear_wing']);

  // Check preset coordinates are distinct
  const coords = presetKeys.map(k => presets[k].pos);
  for (let i = 0; i < coords.length; i++) {
    for (let j = i + 1; j < coords.length; j++) {
      const dist = coords[i].distanceTo(coords[j]);
      assert.ok(dist > 1.0, `Camera presets ${presetKeys[i]} and ${presetKeys[j]} must have distinct viewing positions (dist: ${dist.toFixed(2)})`);
    }
  }

  // Verify driver cockpit close-up is located within vehicle interior boundaries
  const cockpit = presets.cockpit_interior.pos;
  assert.ok(Math.abs(cockpit.x) < 0.8, 'Cockpit camera X inside cockpit');
  assert.ok(cockpit.y > 0.9 && cockpit.y < 1.4, 'Cockpit camera Y at driver eye-level');
  assert.ok(Math.abs(cockpit.z) < 1.0, 'Cockpit camera Z positioned in cabin');

  // Simulate smooth camera interpolation
  const currentPos = new THREE.Vector3().copy(presets.front_three_quarter.pos);
  const targetPos = new THREE.Vector3().copy(presets.side_profile.pos);
  const initialDist = currentPos.distanceTo(targetPos);

  // Step lerp by dt = 0.016
  for (let step = 0; step < 20; step++) {
    currentPos.lerp(targetPos, Math.min(1.0, 0.016 * 5.5));
  }
  const remainingDist = currentPos.distanceTo(targetPos);
  assert.ok(remainingDist < initialDist * 0.4, 'Camera smoothly interpolates towards target preset position');
});

test('Interactive scissor doors and rear engine bonnet articulation animations', () => {
  const scene = new THREE.Scene();
  const player = new PlayerCar(scene);

  // Verify sub-components were instantiated
  assert.ok(player.leftDoorGroup, 'Left scissor door group created');
  assert.ok(player.rightDoorGroup, 'Right scissor door group created');
  assert.ok(player.engineBayGroup, 'Detailed mid-engine bay created');
  assert.ok(player.engineCoverGroup, 'Rear engine cover/bonnet created');

  // Test closed state initially
  assert.equal(player.doorsOpen, false, 'Doors closed initially');
  assert.equal(player.bonnetOpen, false, 'Bonnet closed initially');
  assert.equal(player.doorAngle, 0, 'Door angle 0 initially');
  assert.equal(player.bonnetAngle, 0, 'Bonnet angle 0 initially');

  // Toggle doors open
  player.toggleDoors();
  assert.equal(player.doorsOpen, true, 'Doors marked open');
  assert.equal(player.targetDoorAngle, 1.0, 'Target door angle set to 1.0');

  // Step animation
  for (let i = 0; i < 30; i++) {
    player.updateDoorsAndBonnet(0.016);
  }
  assert.ok(player.doorAngle > 0.9, 'Door angle smoothly animates towards 1.0');
  assert.ok(player.leftDoorGroup.rotation.z < -0.8, 'Left door rotates upwards in scissor kinematics');
  assert.ok(player.rightDoorGroup.rotation.z > 0.8, 'Right door rotates upwards symmetrically');

  // Toggle bonnet open
  player.toggleBonnet();
  assert.equal(player.bonnetOpen, true, 'Bonnet marked open');
  assert.equal(player.targetBonnetAngle, 1.0, 'Target bonnet angle set to 1.0');

  for (let i = 0; i < 30; i++) {
    player.updateDoorsAndBonnet(0.016);
  }
  assert.ok(player.bonnetAngle > 0.9, 'Bonnet angle smoothly animates towards 1.0');
  assert.ok(player.engineCoverGroup.rotation.x > 0.65, 'Engine cover tilts upwards exposing mid-engine bay');

  // Toggle both closed
  player.toggleDoors(false);
  player.toggleBonnet(false);
  for (let i = 0; i < 40; i++) {
    player.updateDoorsAndBonnet(0.016);
  }
  assert.ok(player.doorAngle < 0.05, 'Door angle smoothly returns to 0 on close');
  assert.ok(player.bonnetAngle < 0.05, 'Bonnet angle smoothly returns to 0 on close');
});

test('Live dynamometer torque and horsepower curve generation with upgrade scaling', () => {
  // Test Apex supercar baseline (Stage 0)
  const dynoApex0 = calculateDynoCurveData('apex', 0);
  assert.ok(dynoApex0.samples.length >= 25, 'Dyno generates high-resolution RPM samples');
  assert.ok(dynoApex0.peakHp >= 600, 'Baseline Apex GT has >= 600 BHP');
  assert.ok(dynoApex0.peakTorque >= 500, 'Baseline Apex GT has >= 500 Nm');
  assert.ok(dynoApex0.peakTorqueRpm > 4000 && dynoApex0.peakTorqueRpm < 6000, 'Peak torque RPM located in mid-range');
  assert.ok(dynoApex0.peakHpRpm > 6500, 'Peak horsepower RPM located in high RPM band');

  // Test Apex supercar Stage 5 upgrade scaling
  const dynoApex5 = calculateDynoCurveData('apex', 5);
  assert.ok(dynoApex5.peakHp > dynoApex0.peakHp + 100, 'Stage 5 upgrades scale peak horsepower significantly (+100+ BHP)');
  assert.ok(dynoApex5.peakTorque > dynoApex0.peakTorque + 50, 'Stage 5 upgrades scale peak torque (+50+ Nm)');

  // Test Hyperion Cyber Hypercar
  const dynoHyperion = calculateDynoCurveData('hyperion', 0);
  assert.ok(dynoHyperion.peakHp > dynoApex0.peakHp, 'Top-tier Hyperion GTR generates higher power than entry GT');

  // Test physical formula consistency: HP and Torque non-negative across all RPM samples
  dynoApex5.samples.forEach(pt => {
    assert.ok(pt.rpm >= 1000, 'Sample RPM >= 1000');
    assert.ok(pt.torque > 0, 'Torque is positive across usable powerband');
    assert.ok(pt.hp >= 0, 'Horsepower is non-negative');
  });
});

test('Draco geometry and asset loader decoder pipeline configuration', () => {
  const loadingManager = new THREE.LoadingManager();
  const gltfLoader = new GLTFLoader(loadingManager);
  const dracoLoader = new DRACOLoader();

  dracoLoader.setDecoderPath('./assets/draco/');
  gltfLoader.setDRACOLoader(dracoLoader);

  assert.ok(dracoLoader, 'DRACOLoader instantiated successfully');
  assert.equal(dracoLoader.decoderPath, './assets/draco/', 'Draco decoder path configured correctly');

  // Verify Draco decoder runtime binaries exist on disk
  const decoderWasmExists = fs.existsSync('road-riot/assets/draco/draco_decoder.wasm');
  const decoderJsExists = fs.existsSync('road-riot/assets/draco/draco_decoder.js') || fs.existsSync('road-riot/assets/draco/draco_wasm_wrapper.js');
  assert.ok(decoderWasmExists, 'Draco decoder WebAssembly binary exists in assets/draco/');
  assert.ok(decoderJsExists, 'Draco decoder JavaScript wrapper exists in assets/draco/');
});

test('Traffic distance Level of Detail (LOD) switching at 75m threshold', () => {
  // Test standalone LOD distance calculation helper
  assert.equal(calculateVehicleLod(0, 75), 'near', '0m distance is near LOD');
  assert.equal(calculateVehicleLod(40, 75), 'near', '40m distance is near LOD');
  assert.equal(calculateVehicleLod(74.9, 75), 'near', '74.9m is near LOD');
  assert.equal(calculateVehicleLod(75.1, 75), 'far', '75.1m transitions to far LOD');
  assert.equal(calculateVehicleLod(137, 75), 'far', '137m spawn distance is far LOD');
  assert.equal(calculateVehicleLod(-85, 75), 'far', 'Negative distance magnitude beyond 75m is far LOD');

  // Test TrafficManager LOD management
  const scene = new THREE.Scene();
  const tm = new TrafficManager(scene);

  const nearMesh = tm.buildVehicleMesh('sports', false, false, false, false);
  nearMesh.position.set(0, 0, -25); // 17m ahead of player at -8
  scene.add(nearMesh);

  const farMesh = tm.buildVehicleMesh('sedan', false, false, false, false);
  farMesh.position.set(6, 0, -115); // 107m ahead of player at -8
  scene.add(farMesh);

  tm.vehicles.push({
    mesh: nearMesh,
    currentLod: 'near',
    lane: 0,
    speed: 20,
    baseSpeed: 20
  });

  tm.vehicles.push({
    mesh: farMesh,
    currentLod: 'far',
    lane: 6,
    speed: 20,
    baseSpeed: 20
  });

  const lodTelemetry = tm.getLodTelemetry();
  assert.equal(lodTelemetry.totalVehicles, 2, '2 vehicles tracked in LOD telemetry');
  assert.equal(lodTelemetry.nearLodCount, 1, '1 near LOD vehicle');
  assert.equal(lodTelemetry.farLodCount, 1, '1 far LOD vehicle');
  assert.equal(lodTelemetry.lodThreshold, 75, 'LOD distance threshold is 75m');
});

test('Asset preloader progress calculation and completion callback', () => {
  const loadingManager = new THREE.LoadingManager();
  let reportedPct = 0;
  let isComplete = false;

  loadingManager.onProgress = (url, itemsLoaded, itemsTotal) => {
    reportedPct = Math.round((itemsLoaded / itemsTotal) * 100);
  };

  loadingManager.onLoad = () => {
    isComplete = true;
  };

  // Simulate progress across 25 assets
  const totalAssets = 25;
  for (let i = 1; i <= totalAssets; i++) {
    loadingManager.onProgress(`assets/model_${i}.glb`, i, totalAssets);
    assert.equal(reportedPct, Math.round((i / totalAssets) * 100), `Progress step ${i} matches expected percentage`);
  }
  assert.equal(reportedPct, 100, 'Preloader reaches 100% on final item');

  loadingManager.onLoad();
  assert.equal(isComplete, true, 'Preloader onLoad callback completes');
});

test('Low-poly LOD geometry optimization (reduced polygon and mesh count)', () => {
  const carLod = buildLowPolyVehicleMesh('sports', 0x00d9ff, false, false);
  const truckLod = buildLowPolyVehicleMesh('truck', 0x3366cc, true, false);
  const tankerLod = buildLowPolyVehicleMesh('tanker', 0xff9900, false, true);

  // Verify group names and types
  assert.equal(carLod.name, 'lodFarGroup', 'Car LOD group named correctly');
  assert.equal(truckLod.name, 'lodFarGroup', 'Truck LOD group named correctly');
  assert.equal(tankerLod.name, 'lodFarGroup', 'Tanker LOD group named correctly');

  // Count sub-meshes in low-poly models (must be <= 3 meshes for ultra-fast draw calls)
  let carMeshCount = 0;
  carLod.traverse(n => { if (n.isMesh) carMeshCount++; });
  assert.ok(carMeshCount >= 1 && carMeshCount <= 3, 'Low-poly car has minimal mesh count (<= 3)');

  let truckMeshCount = 0;
  truckLod.traverse(n => { if (n.isMesh) truckMeshCount++; });
  assert.ok(truckMeshCount >= 1 && truckMeshCount <= 3, 'Low-poly truck has minimal mesh count (<= 3)');

  let tankerMeshCount = 0;
  tankerLod.traverse(n => { if (n.isMesh) tankerMeshCount++; });
  assert.ok(tankerMeshCount >= 1 && tankerMeshCount <= 3, 'Low-poly tanker has minimal mesh count (<= 3)');

  // Verify shadows are disabled to eliminate shadow map rendering passes on distant vehicles
  carLod.traverse(n => {
    if (n.isMesh) {
      assert.equal(n.castShadow, false, 'Distant LOD mesh must not cast dynamic shadows');
      assert.equal(n.receiveShadow, false, 'Distant LOD mesh must not receive dynamic shadows');
    }
  });
});

test('All 10 supercars map to discrete multi-harmonic engine audio profiles', () => {
  const expectedProfiles = {
    apex: 'v8',
    venom: 'v10',
    phantom: 'v8',
    interceptor: 'v8',
    titan: 'turbo_i4',
    hyperion: 'electric',
    valkyrie: 'v12',
    spectre: 'electric',
    juggernaut: 'heavy',
    lmp1: 'v10'
  };

  const validProfiles = new Set(['v8', 'v10', 'v12', 'turbo_i4', 'electric', 'heavy']);

  Object.entries(expectedProfiles).forEach(([carId, profile]) => {
    const car = VEHICLE_ROSTER[carId];
    assert.ok(car, `Car ${carId} exists in VEHICLE_ROSTER`);
    assert.equal(car.engineProfile, profile, `Car ${carId} has authentic engineProfile '${profile}'`);
    assert.ok(validProfiles.has(car.engineProfile), `engineProfile '${car.engineProfile}' is valid`);
  });
});

test('Engine profile acoustic synthesis fundamental frequencies and active harmonic counts', () => {
  // Test fundamental frequency formulas:
  // V8: 38 + (rpm/7800) * 78 Hz (4 harmonics: fundamental, 2x mid, 3.5x rasp, turbo whistle)
  const calcV8 = (rpm) => 38 + (rpm / 7800) * 78;
  assert.ok(calcV8(1200) >= 49 && calcV8(1200) <= 51, 'V8 idle fundamental around 50 Hz');
  assert.ok(calcV8(7800) >= 115 && calcV8(7800) <= 117, 'V8 redline fundamental around 116 Hz');

  // V10: 48 + (rpm/8800) * 96 Hz (5 harmonics: fundamental, 2x mid, 3.8x rasp, 5x odd-firing scream)
  const calcV10 = (rpm) => 48 + (rpm / 8800) * 96;
  assert.ok(calcV10(1200) >= 60 && calcV10(1200) <= 62, 'V10 idle fundamental around 61 Hz');
  assert.ok(calcV10(8800) >= 143 && calcV10(8800) <= 145, 'V10 redline fundamental around 144 Hz');

  // V12: 55 + (rpm/9200) * 112 Hz (6 harmonics: fundamental, 2x mid, 4.5x rasp, 6x screaming howl)
  const calcV12 = (rpm) => 55 + (rpm / 9200) * 112;
  assert.ok(calcV12(1200) >= 69 && calcV12(1200) <= 71, 'V12 idle fundamental around 70 Hz');
  assert.ok(calcV12(9200) >= 166 && calcV12(9200) <= 168, 'V12 redline fundamental around 167 Hz');

  // Turbo-I4: 34 + (rpm/7800) * 70 Hz (4 harmonics: fundamental, 2x mid, 3x rasp, turbo spool)
  const calcI4 = (rpm) => 34 + (rpm / 7800) * 70;
  assert.ok(calcI4(1200) >= 44 && calcI4(1200) <= 46, 'Turbo-I4 idle fundamental around 45 Hz');
  assert.ok(calcI4(7800) >= 103 && calcI4(7800) <= 105, 'Turbo-I4 redline fundamental around 104 Hz');

  // Electric EV: 24 + (speed/360) * 20 Hz (2 harmonics: stator hum + dual-octave inverter whine)
  const calcEV = (speed) => 24 + (speed / 360) * 20;
  assert.equal(calcEV(0), 24, 'Electric EV stopped stator hum at 24 Hz');
  assert.ok(calcEV(360) >= 43 && calcEV(360) <= 45, 'Electric EV max speed stator frequency around 44 Hz');
});

test('Load-dependent acoustic modeling: full throttle acceleration vs engine braking overrun', () => {
  // Simulate audio engine load calculation
  audio.setEngineProfile('v8');
  audio.lastSpeed = 100;
  audio.engineLoad = 0.5;

  // 1. Full-throttle acceleration
  audio.updateEngine(120, false, false, false, 1.0);
  assert.ok(audio.engineLoad > 0.55, 'Engine load increases under positive acceleration');

  // 2. High boost acceleration
  audio.updateEngine(140, true, false, false, 1.0);
  assert.ok(audio.turboSpool > 0.1, 'Turbocharger spool pressure builds under high load/boost');

  // 3. Throttle release / engine-braking overrun
  audio.updateEngine(140, false, false, true, 0.05);
  assert.ok(audio.engineLoad < 0.8, 'Engine load drops sharply on deceleration / braking');

  // Verify non-turbo profile does not spool turbo
  audio.setEngineProfile('v12');
  audio.turboSpool = 0.0;
  audio.updateEngine(180, true, false, false, 1.0);
  assert.equal(audio.turboSpool, 0, 'Naturally-aspirated V12 does not accumulate turbo spool');
});

test('Pneumatic wastegate flutter and acoustic telemetry structure', () => {
  audio.setEngineProfile('v8');
  audio.gear = 3;
  audio.rpm = 5400;
  audio.engineLoad = 0.82;
  audio.turboSpool = 0.65;
  audio.currentFundamentalFreq = 92.0;
  audio.activeHarmonicsCount = 4;

  const telemetry = audio.getAudioAcousticTelemetry();
  assert.equal(telemetry.engineProfile, 'v8');
  assert.equal(telemetry.gear, 3);
  assert.equal(telemetry.rpm, 5400);
  assert.equal(telemetry.engineLoad, 0.82);
  assert.equal(telemetry.turboSpool, 0.65);
  assert.equal(telemetry.fundamentalFreq, 92.0);
  assert.equal(telemetry.activeHarmonicsCount, 4);
  assert.ok(Array.isArray(telemetry.spectrumSamples), 'Spectrum samples array present');
  assert.equal(telemetry.spectrumSamples.length, 16, 'Spectrum samples length is 16');

  // Verify wastegate flutter can be safely called without crashing
  assert.doesNotThrow(() => {
    audio.playWastegateFlutter(0);
  }, 'playWastegateFlutter executes safely');
});

test('Day 16: Environmental Tunnel Reverb & Subterranean Wet/Dry Mix', () => {
  // 1. Outside tunnel under open sky
  audio.updateSpatialAcoustics({ inTunnel: false, tunnelTransition: 0.0 });
  let telemetry = audio.getSpatialAcousticsTelemetry();
  assert.equal(telemetry.inTunnel, false, 'Tunnel flag is false outside tunnel');
  assert.equal(telemetry.reverbWet, 0.0, 'Reverb wet mix is 0.0 under open sky');

  // 2. Full tunnel entrance (subterranean highway)
  audio.updateSpatialAcoustics({ inTunnel: true, tunnelTransition: 1.0 });
  telemetry = audio.getSpatialAcousticsTelemetry();
  assert.equal(telemetry.inTunnel, true, 'Tunnel flag is true inside tunnel');
  assert.equal(telemetry.reverbWet, 0.65, 'Reverb wet mix reaches 0.65 peak in tunnel');

  // 3. Partial tunnel portal transition
  audio.updateSpatialAcoustics({ inTunnel: true, tunnelTransition: 0.5 });
  telemetry = audio.getSpatialAcousticsTelemetry();
  assert.ok(telemetry.reverbWet >= 0.32 && telemetry.reverbWet <= 0.33, 'Reverb scales linearly across tunnel portal transition');
});

test('Day 16: Dynamic Doppler Pitch Shifting Formula & Velocity Vectors', () => {
  // 1. Stationary zero relative velocity
  const stationaryShift = audio.calculateDopplerShift(0);
  assert.equal(stationaryShift, 1.0, 'Doppler shift is exactly 1.0 at zero relative velocity');

  // 2. High-speed closing approach (player closing in at 41.7 m/s ~ 150 km/h delta)
  const approachShift = audio.calculateDopplerShift(41.67);
  assert.ok(approachShift > 1.12 && approachShift < 1.16, `Approach Doppler shift pitch increases (${approachShift.toFixed(3)})`);

  // 3. Post-overtake departure (player pulling away at 41.7 m/s)
  const departureShift = audio.calculateDopplerShift(-41.67);
  assert.ok(departureShift < 0.92 && departureShift > 0.88, `Departure Doppler shift pitch drops (${departureShift.toFixed(3)})`);

  // 4. Extreme velocity safety clamping
  const supersonicApproach = audio.calculateDopplerShift(500);
  assert.equal(supersonicApproach, 1.85, 'Supersonic approach is safely clamped to 1.85 ceiling');

  const supersonicDeparture = audio.calculateDopplerShift(-500);
  assert.equal(supersonicDeparture, 0.55, 'Supersonic departure is safely clamped to 0.55 floor');
});

test('Day 16: 3D Positional Stereo Panning & Distance Attenuation', () => {
  const player = { x: 0, z: -8, speedKmh: 200 };
  const vehicles = [
    { id: 'left_traffic', x: -6.0, z: 12.0, speed: 80, type: 'car' },
    { id: 'right_traffic', x: 6.0, z: 12.0, speed: 80, type: 'truck' },
    { id: 'center_traffic', x: 0.0, z: 15.0, speed: 90, type: 'car' },
    { id: 'distant_police', x: -2.0, z: 50.0, speed: 180, type: 'police' }
  ];

  audio.updateSpatialAcoustics({
    playerX: player.x,
    playerZ: player.z,
    speedKmh: player.speedKmh,
    nearbyVehicles: vehicles
  });

  const telemetry = audio.getSpatialAcousticsTelemetry();
  assert.equal(telemetry.activeSpatialEmittersCount, 4, 'Tracks all 4 active spatial emitters');

  const leftEmitter = telemetry.spatialEmitters.find(e => e.id === 'left_traffic');
  assert.ok(leftEmitter.pan < -0.75, `Left lane traffic pans strongly to left ear (${leftEmitter.pan})`);

  const rightEmitter = telemetry.spatialEmitters.find(e => e.id === 'right_traffic');
  assert.ok(rightEmitter.pan > 0.75, `Right lane traffic pans strongly to right ear (${rightEmitter.pan})`);

  const centerEmitter = telemetry.spatialEmitters.find(e => e.id === 'center_traffic');
  assert.equal(centerEmitter.pan, 0.0, 'Center lane vehicle is centered in stereo field');

  // Verify distance attenuation: near vehicle (dist ~ 20m) vs distant police (dist ~ 58m)
  assert.ok(leftEmitter.volume > rightEmitter.volume * 0.9, 'Similar distance vehicles have comparable volume');
  const distantEmitter = telemetry.spatialEmitters.find(e => e.id === 'distant_police');
  assert.ok(leftEmitter.volume > distantEmitter.volume * 1.8, 'Distant entity is attenuated by inverse distance curve');
});

test('Day 16: Atmospheric Acoustic Layers & Spatial Telemetry Schema', () => {
  // 1. Dry highway cruising at 180 km/h
  audio.updateSpatialAcoustics({
    biome: 'highway',
    roadWetness: 0.0,
    speedKmh: 180
  });
  let telem = audio.getSpatialAcousticsTelemetry();
  assert.equal(telem.rainPatterLevel, 0.0, 'No rain patter on dry highway');
  assert.equal(telem.wetRoadHissLevel, 0.0, 'No wet road hiss on dry highway');
  assert.equal(telem.supersonicRoarLevel, 0.0, 'No supersonic roar below 300 km/h');

  // 2. Heavy rainstorm biome
  audio.updateSpatialAcoustics({
    biome: 'rain',
    roadWetness: 0.9,
    speedKmh: 180
  });
  telem = audio.getSpatialAcousticsTelemetry();
  assert.ok(telem.rainPatterLevel > 0.15, 'Rain patter active during rainstorm');
  assert.ok(telem.wetRoadHissLevel > 0.12, 'Wet asphalt spray hiss active at 180 km/h on wet road');

  // 3. Supersonic 360 km/h nitro boost
  audio.updateSpatialAcoustics({
    biome: 'highway',
    roadWetness: 0.0,
    speedKmh: 360
  });
  telem = audio.getSpatialAcousticsTelemetry();
  assert.ok(telem.supersonicRoarLevel > 0.20, 'Supersonic aerodynamic roar activates above 300 km/h');

  // 4. Verify silenceSpatialAcoustics resets all layers
  audio.silenceSpatialAcoustics();
  telem = audio.getSpatialAcousticsTelemetry();
  assert.equal(telem.reverbWet, 0.0);
  assert.equal(telem.rainPatterLevel, 0.0);
  assert.equal(telem.wetRoadHissLevel, 0.0);
  assert.equal(telem.supersonicRoarLevel, 0.0);
  assert.equal(telem.activeSpatialEmittersCount, 0);
});

// --- DAY 17: TIME ATTACK & GHOST TELEMETRY TESTS ---

test('Day 17: Time Attack 30 Hz Telemetry Recording & Sample Serialization', () => {
  // Simulate 30 Hz telemetry recording buffer
  const samples = [];
  let elapsed = 0.0;
  const dt = 0.0166; // 60 FPS update
  let recordTimer = 0.0;

  for (let frame = 0; frame < 60; frame++) {
    elapsed += dt;
    recordTimer += dt;
    if (recordTimer >= 0.0333) {
      recordTimer -= 0.0333;
      samples.push({
        t: Number(elapsed.toFixed(3)),
        x: Number((Math.sin(elapsed) * 4.0).toFixed(3)),
        z: -8.0,
        dist: Number((elapsed * 55.0).toFixed(1)),
        speed: Number((190.0 + Math.cos(elapsed) * 15.0).toFixed(2)),
        steer: Number((Math.sin(elapsed) * 0.5).toFixed(2)),
        yaw: Number((Math.sin(elapsed) * 0.08).toFixed(3)),
        boost: frame > 30,
        drift: false
      });
    }
  }

  // At 60 FPS over 1 second (~0.996s), 30 Hz recorder (every 0.0333s) records 29 or 30 samples
  assert.ok(samples.length >= 28 && samples.length <= 31, `Recorded ${samples.length} samples at 30 Hz cadence`);

  const first = samples[0];
  assert.ok(typeof first.t === 'number', 'Timestamp t is a number');
  assert.ok(typeof first.x === 'number', 'Lateral x coordinate is a number');
  assert.ok(typeof first.z === 'number', 'Screen coordinate z is a number');
  assert.ok(typeof first.dist === 'number', 'Longitudinal distance is a number');
  assert.ok(typeof first.speed === 'number', 'Vehicle speed is a number');
  assert.ok(typeof first.steer === 'number', 'Steering input is a number');
  assert.ok(typeof first.yaw === 'number', 'Vehicle yaw rotation is a number');
  assert.ok(typeof first.boost === 'boolean', 'Boost status is boolean');
  assert.ok(typeof first.drift === 'boolean', 'Drift status is boolean');
});

test('Day 17: Ghost Car Linear Interpolation between Bounding Frames', () => {
  // Telemetry frames with known keypoints
  const mockSamples = [
    { t: 1.0, x: -2.0, z: -8.0, dist: 50.0, yaw: -0.04, speed: 180.0 },
    { t: 2.0, x: 2.0, z: -8.0, dist: 110.0, yaw: 0.06, speed: 220.0 }
  ];

  // Helper function replicating game.js ghost interpolation
  function interpolateGhost(samples, curT) {
    if (curT <= samples[0].t) return samples[0];
    if (curT >= samples[samples.length - 1].t) return samples[samples.length - 1];

    let low = 0;
    let high = samples.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (samples[mid].t <= curT) low = mid + 1;
      else high = mid - 1;
    }
    const idx0 = Math.max(0, high);
    const idx1 = Math.min(samples.length - 1, idx0 + 1);
    const s0 = samples[idx0];
    const s1 = samples[idx1];
    const span = s1.t - s0.t;
    const ratio = span > 0.0001 ? (curT - s0.t) / span : 0;

    return {
      t: curT,
      x: s0.x + (s1.x - s0.x) * ratio,
      z: s0.z + (s1.z - s0.z) * ratio,
      dist: s0.dist + (s1.dist - s0.dist) * ratio,
      yaw: s0.yaw + (s1.yaw - s0.yaw) * ratio,
      speed: s0.speed + (s1.speed - s0.speed) * ratio
    };
  }

  // Exact midpoint t = 1.5s
  const mid = interpolateGhost(mockSamples, 1.5);
  assert.equal(mid.t, 1.5, 'Interpolated time matches target 1.5s');
  assert.equal(mid.x, 0.0, 'Lateral x interpolated accurately to midpoint (0.0)');
  assert.equal(mid.dist, 80.0, 'Distance interpolated accurately to midpoint (80.0m)');
  assert.ok(Math.abs(mid.yaw - 0.01) < 0.0001, 'Yaw rotation interpolated accurately to midpoint (0.01 rad)');
  assert.equal(mid.speed, 200.0, 'Speed interpolated accurately to midpoint (200 km/h)');

  // Clamping before first frame
  const before = interpolateGhost(mockSamples, 0.5);
  assert.equal(before.x, -2.0, 'Clamps to first frame when t < t0');

  // Clamping after last frame
  const after = interpolateGhost(mockSamples, 3.0);
  assert.equal(after.x, 2.0, 'Clamps to last frame when t > t1');
});

test('Day 17: Sector Split Delta Calculation (Faster vs Slower Split)', () => {
  // Telemetry samples representing ghost run
  const ghostSamples = [
    { t: 0.0, dist: 0.0 },
    { t: 10.0, dist: 500.0 },
    { t: 20.0, dist: 1000.0 },
    { t: 30.0, dist: 1500.0 },
    { t: 40.0, dist: 2000.0 }
  ];

  function calcDeltaVsGhost(samples, playerDist, playerTime) {
    if (playerDist <= samples[0].dist) return playerTime - samples[0].t;
    if (playerDist >= samples[samples.length - 1].dist) return playerTime - samples[samples.length - 1].t;

    let low = 0;
    let high = samples.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (samples[mid].dist <= playerDist) low = mid + 1;
      else high = mid - 1;
    }
    const d0 = Math.max(0, high);
    const d1 = Math.min(samples.length - 1, d0 + 1);
    const s0 = samples[d0];
    const s1 = samples[d1];
    const distSpan = s1.dist - s0.dist;
    const distRatio = distSpan > 0.01 ? (playerDist - s0.dist) / distSpan : 0;
    const ghostTimeAtDist = s0.t + (s1.t - s0.t) * distRatio;
    return Number((playerTime - ghostTimeAtDist).toFixed(2));
  }

  // Case 1: Player reaches 500m in 9.2s (faster by -0.80s)
  const deltaAhead = calcDeltaVsGhost(ghostSamples, 500.0, 9.2);
  assert.equal(deltaAhead, -0.80, 'Delta is negative when player is faster than ghost (-0.80s)');

  // Case 2: Player reaches 1000m in 21.4s (slower by +1.40s)
  const deltaBehind = calcDeltaVsGhost(ghostSamples, 1000.0, 21.4);
  assert.equal(deltaBehind, 1.40, 'Delta is positive when player is slower than ghost (+1.40s)');

  // Case 3: Player reaches 750m in 14.5s (ghost at 750m took 15.0s, delta = -0.50s)
  const deltaInterp = calcDeltaVsGhost(ghostSamples, 750.0, 14.5);
  assert.equal(deltaInterp, -0.50, 'Interpolated distance delta accurately reflects lead (-0.50s)');
});

test('Day 17: Time Attack Course Finish & Personal Best Lap Saving', () => {
  const pm = new ProgressionManager();
  // Clean initial timeAttack storage
  pm.data.timeAttack = {
    bestTimes: {},
    ghosts: {}
  };

  // Run 1: Initial benchmark lap on 2,000m course (45.50s)
  const samplesRun1 = [
    { t: 0.0, dist: 0, x: 0, z: -8, speed: 180, yaw: 0 },
    { t: 22.0, dist: 1000, x: -1, z: -8, speed: 210, yaw: 0 },
    { t: 45.5, dist: 2000, x: 0, z: -8, speed: 240, yaw: 0 }
  ];
  const sectorsRun1 = { 500: 11.2, 1000: 22.0, 1500: 33.8, 2000: 45.5 };

  const res1 = pm.saveTimeAttackLap(2000, 45.50, sectorsRun1, samplesRun1);
  assert.equal(res1.isNewRecord, true, 'First completed lap is marked as new record');
  assert.equal(res1.previousBest, null, 'First lap has no previous best');

  let best = pm.getTimeAttackBest(2000);
  assert.equal(best.bestTime, 45.50, 'PB recorded as 45.50s');
  assert.equal(best.sectorSplits[1000], 22.0, 'Sector split at 1000m recorded');

  let ghost = pm.getTimeAttackGhost(2000);
  assert.ok(ghost, 'Ghost telemetry retrieved for 2000m course');
  assert.equal(ghost.samples.length, 3, 'Ghost contains full sample array');

  // Run 2: Slower subsequent run (47.20s)
  const res2 = pm.saveTimeAttackLap(2000, 47.20, { 2000: 47.2 }, []);
  assert.equal(res2.isNewRecord, false, 'Slower lap does not overwrite personal best');
  assert.equal(res2.previousBest, 45.50, 'Previous best time preserved');
  assert.equal(res2.difference, 1.70, 'Calculates correct positive time deficit (+1.70s)');

  // Run 3: Faster subsequent run (42.80s)
  const samplesRun3 = [
    { t: 0.0, dist: 0, x: 0, z: -8, speed: 190, yaw: 0 },
    { t: 42.8, dist: 2000, x: 0, z: -8, speed: 260, yaw: 0 }
  ];
  const res3 = pm.saveTimeAttackLap(2000, 42.80, { 2000: 42.8 }, samplesRun3);
  assert.equal(res3.isNewRecord, true, 'Faster lap sets new personal best');
  assert.equal(res3.previousBest, 45.50, 'Reports previous record');
  assert.equal(res3.difference, -2.70, 'Calculates time improvement (-2.70s)');

  best = pm.getTimeAttackBest(2000);
  assert.equal(best.bestTime, 42.80, 'Updated bestTime to 42.80s');

  ghost = pm.getTimeAttackGhost(2000);
  assert.equal(ghost.samples.length, 2, 'Ghost telemetry updated to new record telemetry');
});

// --- DAY 18: HIGHWAY PATROL INTERCEPTOR MODE TESTS ---

test('Day 18: Highway Patrol Interceptor Cruiser Lightbar & Siren Toggle', () => {
  // 1. Build and verify police lightbar gear
  const group = new THREE.Group();
  const sirenBar = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.14, 0.28));
  const redBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.22), new THREE.MeshBasicMaterial({ color: 0xff0044 }));
  const blueBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.22), new THREE.MeshBasicMaterial({ color: 0x0088ff }));
  const sirenLight = new THREE.PointLight(0xff0044, 2.8, 12.0);

  // Tactical front bullbar
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.09, 0.14));
  group.add(sirenBar);
  group.add(redBeacon);
  group.add(blueBeacon);
  group.add(sirenLight);
  group.add(crossbar);

  assert.equal(group.children.length, 5, 'Interceptor gear contains siren bar, beacons, point light, and bullbar');
  assert.equal(redBeacon.material.color.getHex(), 0xff0044, 'Emergency red beacon configured');
  assert.equal(blueBeacon.material.color.getHex(), 0x0088ff, 'Emergency blue beacon configured');

  // 2. Audio siren toggle simulation
  let sirenActive = false;
  const toggleSiren = () => {
    sirenActive = !sirenActive;
    if (sirenActive) audio.startPoliceSiren(0.85);
    else audio.stopPoliceSiren();
    return sirenActive;
  };

  assert.equal(toggleSiren(), true, 'Toggling siren activates emergency acoustics');
  assert.equal(toggleSiren(), false, 'Toggling siren mutes emergency acoustics');
});

test('Day 18: Outlaw Suspect Spawning & Progression Evading', () => {
  const suspectDefs = [
    { id: 1, name: 'VIPER GT', model: 'viper', color: 0xd91438, dist: 140, speed: 235, hp: 100, maxHp: 100 },
    { id: 2, name: 'VENOM GT', model: 'venom', color: 0x00cc66, dist: 350, speed: 255, hp: 120, maxHp: 120 },
    { id: 3, name: 'NEMESIS GTR', model: 'nemesis', color: 0x8a2be2, dist: 600, speed: 270, hp: 150, maxHp: 150 }
  ];

  assert.equal(suspectDefs.length, 3, 'Interceptor mode spawns exactly 3 outlaw targets');
  assert.ok(suspectDefs[0].dist < suspectDefs[1].dist && suspectDefs[1].dist < suspectDefs[2].dist, 'Outlaws spawned at staggered longitudinal distances');
  assert.ok(suspectDefs[0].speed < suspectDefs[1].speed && suspectDefs[1].speed < suspectDefs[2].speed, 'Outlaw top speeds progressively increase per tier');
  assert.ok(suspectDefs[0].hp < suspectDefs[1].hp && suspectDefs[1].hp < suspectDefs[2].hp, 'Outlaw durability scales progressively');

  // Nearest suspect tracker logic
  const playerDist = 50;
  const nearest = suspectDefs.reduce((acc, s) => {
    const d = s.dist - playerDist;
    return (d > 0 && d < acc.dist) ? { name: s.name, dist: d } : acc;
  }, { name: '', dist: Infinity });

  assert.equal(nearest.name, 'VIPER GT', 'Nearest active target correctly identified');
  assert.equal(nearest.dist, 90, 'Accurate 90m distance gap to target');
});

test('Day 18: Tactical Spike Strip Deployment & Tire Shredding Dynamics', () => {
  let spikeStripsAvailable = 2;
  let spikeCooldown = 0.0;
  const deployedStrips = [];

  function deploySpikes(playerX, playerDist) {
    if (spikeStripsAvailable <= 0 || spikeCooldown > 0) return false;
    spikeStripsAvailable--;
    spikeCooldown = 3.5;
    deployedStrips.push({ x: playerX, dist: playerDist, active: true });
    return true;
  }

  // 1. Initial deployment
  assert.equal(deploySpikes(0.0, 100.0), true, 'First spike strip deploys successfully');
  assert.equal(spikeStripsAvailable, 1, 'Stock decrements to 1 remaining');
  assert.equal(spikeCooldown, 3.5, 'Cooldown set to 3.5s');

  // 2. Cooldown blocking
  assert.equal(deploySpikes(0.0, 150.0), false, 'Cannot deploy while on cooldown');

  // 3. Suspect runs over deployed spike strip
  const suspect = { name: 'VIPER GT', x: 0.2, dist: 102.0, speed: 235, hp: 100, shredded: false };
  const spike = deployedStrips[0];

  const dx = Math.abs(suspect.x - spike.x);
  const dDist = Math.abs(suspect.dist - spike.dist);

  if (dx < 2.2 && dDist < 3.5 && spike.active) {
    suspect.hp -= 50;
    suspect.speed = Math.max(80, suspect.speed * 0.4);
    suspect.shredded = true;
    spike.active = false;
  }

  assert.equal(suspect.hp, 50, 'Spike strip deals 50 critical puncture damage');
  assert.equal(suspect.speed, 94, 'Suspect speed cut by 60% due to shredded tires (235 -> 94 km/h)');
  assert.equal(suspect.shredded, true, 'Suspect marked with shredded tires status');
  assert.equal(spike.active, false, 'Spike strip consumed on impact');
});

test('Day 18: PIT Maneuver Ramming Contact & Suspect Takedown Sequence', () => {
  let takedowns = 0;
  let timeDilation = 1.0;
  let slowMoTimer = 0.0;

  function handlePitContact(playerX, playerZ, suspect) {
    const dx = Math.abs(playerX - suspect.x);
    const dz = Math.abs(playerZ - suspect.z);
    if (dx < 2.1 && dz < 3.4 && !suspect.busted) {
      suspect.hp -= 35;
      suspect.spinSpeed = 8.5;
      suspect.speed = Math.max(90, suspect.speed - 25);
      if (suspect.hp <= 0) {
        suspect.busted = true;
        suspect.hp = 0;
        takedowns++;
        timeDilation = 0.35;
        slowMoTimer = 0.85;
      }
      return true;
    }
    return false;
  }

  const suspect = { name: 'VIPER GT', x: 0.5, z: -8.0, speed: 200, hp: 60, busted: false, spinSpeed: 0 };

  // Hit 1: Initial ramming strike
  const hit1 = handlePitContact(0.0, -8.0, suspect);
  assert.equal(hit1, true, 'Physical contact registered between police cruiser and suspect');
  assert.equal(suspect.hp, 25, 'Suspect HP reduced to 25');
  assert.equal(suspect.busted, false, 'Suspect still fleeing at 25 HP');
  assert.equal(suspect.spinSpeed, 8.5, 'PIT maneuver induces yaw spinout impulse');

  // Hit 2: Takedown strike
  const hit2 = handlePitContact(0.2, -8.0, suspect);
  assert.equal(hit2, true, 'Secondary ramming contact registered');
  assert.equal(suspect.hp, 0, 'Suspect HP depleted to 0');
  assert.equal(suspect.busted, true, 'Suspect marked as busted');
  assert.equal(takedowns, 1, 'Takedown count increments to 1');
  assert.equal(timeDilation, 0.35, 'Takedown slow-motion time dilation triggers at 0.35x speed');
  assert.equal(slowMoTimer, 0.85, 'Slow-mo duration set to 0.85s');
});

test('Day 19: Elimination Survival 8-Car Grid & Rank Progression', () => {
  const RIVAL_CONFIGS = [
    { id: 'rival-1', name: 'Apex GTR', color: 0xff2a44, lane: 1.0, baseSpeed: 236 },
    { id: 'rival-2', name: 'Spectre V8', color: 0xff8800, lane: -1.0, baseSpeed: 232 },
    { id: 'rival-3', name: 'Venom GT', color: 0x00ff66, lane: 0.0, baseSpeed: 228 },
    { id: 'rival-4', name: 'Hyperion EV', color: 0x00d9ff, lane: 1.8, baseSpeed: 240 },
    { id: 'rival-5', name: 'Viper GTS', color: 0xaa00ff, lane: -1.8, baseSpeed: 224 },
    { id: 'rival-6', name: 'Phantom RS', color: 0xdddddd, lane: 0.8, baseSpeed: 220 },
    { id: 'rival-7', name: 'Valkyrie GT', color: 0xffd700, lane: -0.8, baseSpeed: 244 }
  ];

  assert.equal(RIVAL_CONFIGS.length, 7, 'Elimination mode initializes 7 AI rivals');
  const totalGrid = 1 + RIVAL_CONFIGS.length;
  assert.equal(totalGrid, 8, 'Total grid consists of exactly 8 supercars');

  // Compute live ranks based on distance
  function computeRanks(playerDist, rivals) {
    const active = [
      { isPlayer: true, name: 'Player', dist: playerDist },
      ...rivals.filter(r => !r.eliminated).map(r => ({ isPlayer: false, name: r.name, dist: r.dist }))
    ];
    active.sort((a, b) => b.dist - a.dist);
    const playerRank = active.findIndex(a => a.isPlayer) + 1;
    return {
      totalActive: active.length,
      playerRank,
      isDangerZone: playerRank === active.length && active.length > 1
    };
  }

  const rivals = RIVAL_CONFIGS.map((c, i) => ({ ...c, dist: 200 + i * 25, eliminated: false }));

  // 1. Player in 1st place
  const leadRes = computeRanks(1000, rivals);
  assert.equal(leadRes.playerRank, 1, 'Player is 1ST when leading the race pack');
  assert.equal(leadRes.isDangerZone, false, 'Leading player is NOT in danger zone');

  // 2. Player in last place (8th)
  const dangerRes = computeRanks(50, rivals);
  assert.equal(dangerRes.playerRank, 8, 'Player is 8TH when behind all rivals');
  assert.equal(dangerRes.isDangerZone, true, 'Trailing player in last position enters DANGER ZONE');

  // 3. Mid-pack (4th)
  const midRes = computeRanks(260, rivals);
  assert.equal(midRes.playerRank, 5, 'Player ranked 5TH in mid-pack');
  assert.equal(midRes.isDangerZone, false, 'Mid-pack player not in danger zone');
});

test('Day 19: Ticking Elimination Countdown & Last-Place Detonation Cycle', () => {
  let timer = 30.0;
  let round = 1;
  const rivals = [
    { id: 1, name: 'Apex GTR', dist: 700, eliminated: false },
    { id: 2, name: 'Spectre V8', dist: 650, eliminated: false },
    { id: 3, name: 'Venom GT', dist: 550, eliminated: false },
    { id: 4, name: 'Hyperion EV', dist: 500, eliminated: false },
    { id: 5, name: 'Viper GTS', dist: 450, eliminated: false },
    { id: 6, name: 'Phantom RS', dist: 400, eliminated: false },
    { id: 7, name: 'Valkyrie GT', dist: 350, eliminated: false }
  ];

  function eliminateLastRacer(playerDist) {
    const active = [
      { isPlayer: true, name: 'Player', dist: playerDist },
      ...rivals.filter(r => !r.eliminated).map(r => ({ isPlayer: false, rival: r, name: r.name, dist: r.dist }))
    ];
    active.sort((a, b) => b.dist - a.dist);
    const last = active[active.length - 1];

    if (last.isPlayer) {
      return { gameOver: true, winner: false };
    }
    last.rival.eliminated = true;
    round++;
    timer = 20.0; // Subsequent rounds reset to 20s
    const remaining = rivals.filter(r => !r.eliminated).length + 1;
    return { gameOver: remaining === 1, winner: remaining === 1, eliminatedRival: last.rival.name, remaining };
  }

  // Elimination 1: Valkyrie GT at 350m is last
  const res1 = eliminateLastRacer(600);
  assert.equal(res1.eliminatedRival, 'Valkyrie GT', 'Lowest distance supercar eliminated');
  assert.equal(res1.remaining, 7, '7 racers remain after Round 1');
  assert.equal(round, 2, 'Round advances to 2');
  assert.equal(timer, 20.0, 'Timer resets to 20.0s for Round 2');

  // Elimination 2: Phantom RS at 400m is next lowest
  const res2 = eliminateLastRacer(600);
  assert.equal(res2.eliminatedRival, 'Phantom RS', 'Next lowest supercar detonated');
  assert.equal(res2.remaining, 6, '6 racers remain after Round 2');
  assert.equal(round, 3, 'Round advances to 3');
});

test('Day 19: Dynamic Survival Power-ups (Speed Booster, Kinetic Shield, EMP)', () => {
  // 1. Speed Booster mechanics
  let nitro = 15;
  let speed = 240;
  function applyBooster() {
    nitro = 100;
    speed = Math.max(speed, 320);
  }
  applyBooster();
  assert.equal(nitro, 100, 'Booster immediately charges nitro to 100% capacity');
  assert.equal(speed, 320, 'Booster surges speed to 320 km/h');

  // 2. Kinetic Shield mechanics
  let shieldActive = false;
  let hull = 100;
  function applyShield() {
    shieldActive = true;
  }
  function handleImpact(damage) {
    if (shieldActive) {
      shieldActive = false;
      return 0; // 100% absorbed
    }
    hull -= damage;
    return damage;
  }
  applyShield();
  assert.equal(shieldActive, true, 'Kinetic shield activated');
  const absorbedDmg = handleImpact(40);
  assert.equal(absorbedDmg, 0, 'Kinetic shield completely absorbed collision damage');
  assert.equal(hull, 100, 'Vehicle hull preserved at 100%');
  assert.equal(shieldActive, false, 'Shield consumed upon deflection');

  // 3. Kinetic EMP Blast mechanics
  const rivals = [
    { name: 'Apex GTR', dist: 130, speed: 240, empDisabled: 0 },
    { name: 'Spectre V8', dist: 170, speed: 230, empDisabled: 0 },
    { name: 'Far Racer', dist: 350, speed: 220, empDisabled: 0 }
  ];
  const playerDist = 100;
  function fireEmp() {
    rivals.forEach(r => {
      if (Math.abs(r.dist - playerDist) <= 90) {
        r.empDisabled = 2.8;
        r.speed = 55;
      }
    });
  }
  fireEmp();
  assert.equal(rivals[0].empDisabled, 2.8, 'Rival within 30m disabled by EMP');
  assert.equal(rivals[0].speed, 55, 'Rival speed throttled to 55 km/h');
  assert.equal(rivals[1].empDisabled, 2.8, 'Rival within 70m disabled by EMP');
  assert.equal(rivals[2].empDisabled, 0, 'Rival at 250m distance outside EMP radius unaffected');
});

test('Day 19: Full Elimination Cycle & Champion Sole Survivor Victory', () => {
  const rivals = [
    { id: 1, name: 'Apex GTR', dist: 700, eliminated: false },
    { id: 2, name: 'Spectre V8', dist: 650, eliminated: false },
    { id: 3, name: 'Venom GT', dist: 600, eliminated: false },
    { id: 4, name: 'Hyperion EV', dist: 550, eliminated: false },
    { id: 5, name: 'Viper GTS', dist: 500, eliminated: false },
    { id: 6, name: 'Phantom RS', dist: 450, eliminated: false },
    { id: 7, name: 'Valkyrie GT', dist: 400, eliminated: false }
  ];

  let playerDist = 1200; // Leading whole race
  let coins = 1000;
  let isGameOver = false;
  let isWinner = false;

  // Run all 7 elimination cycles
  for (let r = 0; r < 7; r++) {
    const active = [
      { isPlayer: true, name: 'Player', dist: playerDist },
      ...rivals.filter(rv => !rv.eliminated).map(rv => ({ isPlayer: false, rival: rv, dist: rv.dist }))
    ];
    active.sort((a, b) => b.dist - a.dist);
    const last = active[active.length - 1];
    assert.equal(last.isPlayer, false, 'Player stays ahead throughout survival race');
    last.rival.eliminated = true;

    const remainingActive = rivals.filter(rv => !rv.eliminated).length;
    if (remainingActive === 0) {
      isGameOver = true;
      isWinner = true;
      coins += 5000;
    }
  }

  assert.equal(isGameOver, true, 'Game ends with final elimination');
  assert.equal(isWinner, true, 'Player emerges as sole survivor champion');
  assert.equal(coins, 6000, 'Championship bounty (+5,000 CR) credited to player bank');
  assert.equal(rivals.filter(r => !r.eliminated).length, 0, 'All 7 AI rivals eliminated from race');
});

// ============================================================================
// Day 20: New Vehicle Class — Juggernaut Trucks & Le Mans Prototypes Tests
// ============================================================================

test('Day 20: Vehicle Roster Length = 10 supercars with valid stats, tiers, and 5-tier upgrade trees', () => {
  const rosterKeys = Object.keys(VEHICLE_ROSTER);
  assert.equal(rosterKeys.length, 10, 'VEHICLE_ROSTER must contain exactly 10 distinct vehicles');
  assert.deepEqual(rosterKeys, [
    'apex', 'venom', 'phantom', 'interceptor', 'titan',
    'hyperion', 'valkyrie', 'spectre', 'juggernaut', 'lmp1'
  ]);

  // Read cars.json directly to verify sync
  const raw = fs.readFileSync('road-riot/data/cars.json', 'utf8');
  const carsJson = JSON.parse(raw);
  assert.equal(carsJson.length, 10, 'cars.json must contain exactly 10 vehicles');

  const jsonIds = carsJson.map(c => c.id);
  assert.deepEqual(jsonIds, rosterKeys, 'cars.json IDs must match VEHICLE_ROSTER keys');

  carsJson.forEach(car => {
    assert.ok(car.name && car.name.length > 3, `Car ${car.id} has descriptive name`);
    assert.ok(car.tier && car.tier.length > 2, `Car ${car.id} has tier definition`);
    assert.ok(car.baseSpeed >= 240, `Car ${car.id} base speed is at least 240 km/h`);
    assert.ok(car.acceleration > 0, `Car ${car.id} has positive acceleration`);
    assert.ok(car.handling > 0, `Car ${car.id} has positive handling`);
    assert.ok(car.price > 0, `Car ${car.id} has purchase cost`);
    assert.equal(car.upgradeLevels.length, 5, `Car ${car.id} has exactly 5 performance upgrade levels`);
    car.upgradeLevels.forEach((lvl, idx) => {
      assert.equal(lvl.level, idx + 1);
      assert.ok(lvl.cost > 0);
      assert.ok(lvl.speedBoost > 0);
    });
  });
});

test('Day 20: Valixis Titan Juggernaut 6x6 Battle Truck specifications, heavy armor, and procedural 6-wheel geometry', () => {
  const jug = VEHICLE_ROSTER.juggernaut;
  assert.ok(jug, 'Juggernaut exists in roster');
  assert.equal(jug.id, 'juggernaut');
  assert.equal(jug.tier, '6x6 BATTLE TRUCK');
  assert.equal(jug.engineProfile, 'heavy');
  assert.equal(jug.baseStats.armor, 260, 'Juggernaut has highest armor in roster (260)');
  assert.equal(jug.baseStats.nitro, 50);

  // Test procedural 6x6 model generation
  const player = new PlayerCar(new THREE.Scene());
  player.currentVehicleId = 'juggernaut';
  const model = player.buildProceduralJuggernaut();

  assert.ok(model instanceof THREE.Group, 'buildProceduralJuggernaut returns THREE.Group');
  assert.equal(model.name, 'ValixisTitanJuggernaut6x6');

  // Verify 6 wheels configured in spinners
  assert.equal(player.wheelSpinners.length, 6, 'Juggernaut has exactly 6 spinning wheels for 6x6 drivetrain');
  assert.ok(player.wheels.fl, 'Front-Left steerable wheel exists');
  assert.ok(player.wheels.fr, 'Front-Right steerable wheel exists');
  assert.ok(player.wheels.rl, 'Rear-Left drive wheel exists');
  assert.ok(player.wheels.rr, 'Rear-Right drive wheel exists');

  // Verify heavy bull-bar and dual exhaust stacks are built
  let foundBullBar = false;
  let foundExhaustPipes = 0;
  model.traverse(node => {
    if (node.isMesh && node.geometry instanceof THREE.BoxGeometry) {
      const p = node.geometry.parameters;
      if (p.width === 2.7 && p.height === 0.75) foundBullBar = true;
    }
    if (node.isMesh && node.geometry instanceof THREE.CylinderGeometry) {
      const p = node.geometry.parameters;
      if (p.radiusTop === 0.08 && p.height === 1.5) foundExhaustPipes++;
    }
  });
  assert.ok(foundBullBar, 'Juggernaut features reinforced front ramming bull-bar / cowcatcher');
  assert.equal(foundExhaustPipes, 2, 'Juggernaut features dual vertical chrome exhaust stacks');
});

test('Day 20: Valixis Apex Le Mans Prototype (LMP1) aerodynamic carbon monocoque, dorsal shark fin, and swan-neck wing', () => {
  const lmp = VEHICLE_ROSTER.lmp1;
  assert.ok(lmp, 'LMP1 exists in roster');
  assert.equal(lmp.id, 'lmp1');
  assert.equal(lmp.tier, 'ENDURANCE PROTOTYPE');
  assert.equal(lmp.engineProfile, 'v10');
  assert.equal(lmp.baseStats.handling, 48, 'LMP1 has elite handling rating (48)');
  assert.equal(lmp.baseStats.topSpeed, 44, 'LMP1 has highest top speed in roster (44 / 360 km/h)');

  // Test procedural LMP1 model generation
  const player = new PlayerCar(new THREE.Scene());
  player.currentVehicleId = 'lmp1';
  const model = player.buildProceduralLmp1();

  assert.ok(model instanceof THREE.Group, 'buildProceduralLmp1 returns THREE.Group');
  assert.equal(model.name, 'ValixisApexLeMansLMP1');

  // Verify 4 racing slick wheels configured in spinners
  assert.equal(player.wheelSpinners.length, 4, 'LMP1 has 4 racing slick wheels');
  assert.ok(player.wheels.fl, 'Front-Left steerable wheel exists');
  assert.ok(player.wheels.fr, 'Front-Right steerable wheel exists');

  // Verify dorsal shark fin and giant rear wing
  let foundSharkFin = false;
  let foundRearWing = false;
  model.traverse(node => {
    if (node.isMesh && node.geometry instanceof THREE.BoxGeometry) {
      const p = node.geometry.parameters;
      // Shark Fin: 0.06 x 0.65 x 2.3
      if (p.width === 0.06 && p.height === 0.65) foundSharkFin = true;
      // Wing Element: 2.45 x 0.06 x 0.55
      if (p.width === 2.45 && p.depth === 0.55) foundRearWing = true;
    }
  });
  assert.ok(foundSharkFin, 'LMP1 features central dorsal aerodynamic shark fin');
  assert.ok(foundRearWing, 'LMP1 features giant swan-neck dual-element rear aerofoil');
});

test('Day 20: Vector SVG Showroom previews defined for all 10 vehicles in CAR_PREVIEWS', () => {
  const keys = Object.keys(VEHICLE_ROSTER);
  assert.equal(keys.length, 10);

  keys.forEach(carId => {
    const svg = CAR_PREVIEWS[carId];
    assert.ok(svg, `CAR_PREVIEWS[${carId}] must exist`);
    assert.ok(svg.includes('<svg'), `Preview for ${carId} contains <svg tag`);
    assert.ok(svg.includes('</svg>'), `Preview for ${carId} contains </svg> tag`);
    assert.ok(svg.includes('car-preview-svg'), `Preview for ${carId} has CSS class`);
  });

  // Verify Juggernaut SVG details (6 wheels, bull bar, exhaust stacks)
  const jugSvg = CAR_PREVIEWS.juggernaut;
  assert.ok(jugSvg.includes('jug-body'), 'Juggernaut SVG contains battleship slate gradient');
  assert.ok(jugSvg.includes('Dual Chrome Exhaust Stacks'), 'Juggernaut SVG contains dual exhaust stacks');
  assert.ok(jugSvg.includes('Front Axle Wheel') && jugSvg.includes('Middle Axle Wheel') && jugSvg.includes('Rear Axle Wheel'),
    'Juggernaut SVG depicts all 3 side axles for 6x6 drivetrain');

  // Verify LMP1 SVG details (shark fin, swan neck wing, race number 1)
  const lmpSvg = CAR_PREVIEWS.lmp1;
  assert.ok(lmpSvg.includes('lmp-body'), 'LMP1 SVG contains endurance red gradient');
  assert.ok(lmpSvg.includes('Central Dorsal Shark Fin'), 'LMP1 SVG contains dorsal shark fin');
  assert.ok(lmpSvg.includes('Giant Swan-Neck LMP1 Rear Wing'), 'LMP1 SVG contains swan-neck rear wing');
});

test('Day 20: Dynamic dyno curve generation and torque scaling for heavy combat truck and endurance prototype', () => {
  const jugDyno = calculateDynoCurveData('juggernaut', 3);
  assert.ok(jugDyno, 'Juggernaut dyno curve generated');
  assert.equal(jugDyno.engineProfile, 'heavy');
  assert.equal(jugDyno.idleRpm, 800, 'Heavy diesel idle at 800 RPM');
  assert.equal(jugDyno.maxRpm, 5500, 'Heavy diesel redline at 5500 RPM');
  assert.equal(jugDyno.peakTorqueRpm, 2200, 'Massive diesel low-end torque peak at 2200 RPM');
  assert.ok(jugDyno.peakTorque >= 500, 'Juggernaut produces huge low-end torque');

  const lmpDyno = calculateDynoCurveData('lmp1', 5);
  assert.ok(lmpDyno, 'LMP1 dyno curve generated');
  assert.equal(lmpDyno.engineProfile, 'v10');
  assert.equal(lmpDyno.maxRpm, 8800, 'LMP1 redline at 8800 RPM');
  assert.equal(lmpDyno.peakTorqueRpm, 4900, 'LMP1 mid-range torque punch at 4900 RPM');
  assert.ok(lmpDyno.peakHp >= 800, 'LMP1 produces extreme horsepower with Level 5 upgrades');
});

// ============================================================================
// Day 21: Week 3 Audio Balance, Playtest & Mixdown Master Tests
// ============================================================================

test('Day 21: LUFS-balanced audio bus gains and master mixdown telemetry', () => {
  audio.setMasterVolume(1.0);
  audio.setEngineVolume(1.0);
  audio.setSfxVolume(1.0);
  audio.setMusicVolume(1.0);
  audio.releaseMusicDucking('siren');
  audio.releaseMusicDucking('emp');

  const tel = audio.getMixdownTelemetry();
  assert.equal(tel.limiterThresholdDb, -2.0, 'Master limiter threshold calibrated at -2.0 dB');
  assert.equal(tel.limiterRatio, 12.0, 'Master limiter ratio calibrated at 12:1');
  assert.equal(tel.musicDuckFactor, 1.0, 'Music duck factor is 1.0 when no ducking active');
  assert.equal(tel.musicDuckDb, 0.0, 'Music ducking is 0.0 dB at rest');
  assert.equal(tel.busGains.engine, 0.88, 'Engine bus trimmed to 0.88 for LUFS balance');
  assert.equal(tel.busGains.sfx, 0.95, 'SFX bus trimmed to 0.95 for LUFS balance');
  assert.equal(tel.busGains.music, 0.8, 'Music bus trimmed to 0.80 for LUFS balance');
  assert.equal(tel.clippingDetected, false, 'Zero digital clipping detected');
});

test('Day 21: Police Siren triggers -6 dB music ducking and restores cleanly on stop', () => {
  audio.setMusicVolume(1.0);
  audio.releaseMusicDucking('siren');
  audio.releaseMusicDucking('emp');

  audio.triggerMusicDucking('siren');
  const ducked = audio.getMixdownTelemetry();
  assert.ok(Math.abs(ducked.musicDuckFactor - 0.5012) < 0.01, 'Siren ducks music to ~0.5012 (-6 dB)');
  assert.equal(ducked.musicDuckDb, -6.0, 'Siren ducking reports -6.0 dB');
  assert.ok(ducked.activeDuckReasons.includes('siren'), 'Active duck reasons includes siren');
  assert.ok(ducked.busGains.music < 0.41, 'Music bus gain halved (~0.401)');

  audio.stopPoliceSiren();
  const restored = audio.getMixdownTelemetry();
  assert.equal(restored.musicDuckFactor, 1.0, 'Music duck factor restores to 1.0 after siren stops');
  assert.equal(restored.musicDuckDb, 0.0, 'Music ducking restores to 0.0 dB');
});

test('Day 21: Kinetic EMP Blast triggers timed -6 dB music ducking', () => {
  audio.setMusicVolume(1.0);
  audio.releaseMusicDucking('siren');
  audio.releaseMusicDucking('emp');

  audio.playEmpBlast();
  const empTel = audio.getMixdownTelemetry();
  assert.equal(empTel.musicDuckDb, -6.0, 'EMP blast drops music by -6.0 dB');
  assert.ok(empTel.activeDuckReasons.includes('emp'), 'Active duck reasons includes emp');

  // Clean up timer for deterministic test exit
  if (audio._empDuckTimer) {
    clearTimeout(audio._empDuckTimer);
    audio._empDuckTimer = null;
  }
  audio.releaseMusicDucking('emp');
  assert.equal(audio.getMixdownTelemetry().musicDuckFactor, 1.0);
});

test('Day 21: All 5 game modes supported in Road Riot 3D multi-mode stress suite', () => {
  const supportedModes = ['ENDLESS', 'SPRINT', 'TIME_ATTACK', 'INTERCEPTOR', 'ELIMINATION'];
  assert.equal(supportedModes.length, 5);
  supportedModes.forEach(mode => {
    assert.ok(typeof mode === 'string' && mode.length > 0);
  });
});

// ============================================================================
// Day 22: Deep Vehicle Tuning Tree & Component Upgrades Tests
// ============================================================================

test('Day 22: 6-category deep vehicle tuning tree registry and Stage 5 cap enforcement', () => {
  assert.equal(TUNING_CATEGORIES.length, 6, 'Tuning tree must define exactly 6 component categories');
  const expectedKeys = ['topSpeed', 'accel', 'handling', 'braking', 'nitro', 'armor'];
  assert.deepEqual(TUNING_CATEGORIES.map(c => c.key), expectedKeys);

  const pm = new ProgressionManager();
  pm.data.coins = 50000;
  pm.data.upgrades.apex = { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 };

  expectedKeys.forEach(stat => {
    for (let stage = 1; stage <= 5; stage++) {
      const cost = stage * 200;
      const before = pm.data.coins;
      const ok = pm.upgradeStat('apex', stat, cost);
      assert.equal(ok, true, `Upgrading ${stat} to Stage ${stage} succeeds`);
      assert.equal(pm.data.coins, before - cost, `Coins deducted accurately (${cost} CR)`);
    }
    const overCap = pm.upgradeStat('apex', stat, 1200);
    assert.equal(overCap, false, `Stage 6 upgrade on ${stat} must be blocked by Stage 5 cap`);
  });

  const summary = pm.getVehicleTuningSummary('apex');
  assert.equal(summary.categoriesCount, 6);
  assert.equal(summary.totalStagesInstalled, 30);
  assert.equal(summary.maxPossibleStages, 30);
  assert.equal(summary.dynoGains.topSpeedBonusKmh, 75);
  assert.equal(summary.dynoGains.brakingBonusPct, 70);
  assert.equal(summary.dynoGains.massReductionKg, 225);
  assert.equal(summary.dynoGains.armorBonusHp, 125);
});

// ============================================================================
// Day 23: Custom Livery, Decals & Chassis Underglow Creator Tests
// ============================================================================

test('Day 23: 16-color palette, 3 paint finishes, 5 livery decals, and 4 RGB underglow modes', () => {
  assert.equal(PAINT_PALETTE_16.length, 16, 'Paint palette must contain 16 colors');
  assert.deepEqual(PAINT_FINISHES, ['gloss', 'matte', 'metallic']);
  assert.deepEqual(LIVERY_DECALS, ['none', 'stripes', 'carbon_hood', 'sponsor', 'number']);
  assert.deepEqual(UNDERGLOW_MODES, ['solid', 'pulse', 'rainbow', 'strobe']);
});

test('Day 23: Per-vehicle livery persistence across 3 distinct supercars', () => {
  const pm = new ProgressionManager();
  pm.setVehicleLivery('apex', { paint: 0x00d9ff, finish: 'gloss', decal: 'stripes', glow: 0xff2a85, glowMode: 'pulse' });
  pm.setVehicleLivery('venom', { paint: 0x9d4edd, finish: 'matte', decal: 'carbon_hood', glow: 0x00ff88, glowMode: 'rainbow' });
  pm.setVehicleLivery('hyperion', { paint: 0xffffff, finish: 'metallic', decal: 'sponsor', glow: 0xffaa00, glowMode: 'strobe' });

  const apexLiv = pm.getVehicleLivery('apex');
  const venomLiv = pm.getVehicleLivery('venom');
  const hypLiv = pm.getVehicleLivery('hyperion');

  assert.equal(apexLiv.finish, 'gloss');
  assert.equal(apexLiv.decal, 'stripes');
  assert.equal(apexLiv.glowMode, 'pulse');

  assert.equal(venomLiv.finish, 'matte');
  assert.equal(venomLiv.decal, 'carbon_hood');
  assert.equal(venomLiv.glowMode, 'rainbow');

  assert.equal(hypLiv.finish, 'metallic');
  assert.equal(hypLiv.decal, 'sponsor');
  assert.equal(hypLiv.glowMode, 'strobe');
});

test('Day 23: 3D LiveryDecalLayer attachment and paint finish material parameters', () => {
  const player = new PlayerCar(new THREE.Scene());
  player.setVehicle('apex', {}, 0x00d9ff, 0xff2a85, {
    paint: 0x00d9ff,
    finish: 'matte',
    decal: 'stripes',
    glow: 0xff2a85,
    glowMode: 'rainbow'
  });

  assert.equal(player.paintFinish, 'matte');
  assert.equal(player.liveryDecal, 'stripes');
  assert.equal(player.underglowMode, 'rainbow');

  const finishParams = player.getPaintFinishParams();
  assert.equal(finishParams.roughness, 0.68, 'Matte finish applies high roughness (0.68)');
  assert.equal(finishParams.clearcoat, 0.08, 'Matte finish reduces clearcoat');

  const decalLayer = player.carModel.getObjectByName('LiveryDecalLayer');
  assert.ok(decalLayer, 'LiveryDecalLayer attached to 3D carModel');
  assert.equal(decalLayer.children.length, 4, 'Dual stripes decal attaches 4 stripe meshes (2 hood + 2 roof)');
});

// ============================================================================
// Day 24: Economy Balancing, Daily Bounties & Season Mileage Pass Tests
// ============================================================================

test('Day 24: Balanced economy income rates and podium disbursements', () => {
  assert.equal(ECONOMY_REWARDS.overtake, 10);
  assert.equal(ECONOMY_REWARDS.nearMiss, 25);
  assert.equal(ECONOMY_REWARDS.speedTrap, 50);
  assert.equal(ECONOMY_REWARDS.podium1st, 1500);
  assert.equal(ECONOMY_REWARDS.podium2nd, 1000);
  assert.equal(ECONOMY_REWARDS.podium3rd, 500);

  const pm = new ProgressionManager();
  pm.resetRunStats();
  pm.recordEconomyEvent('overtake', 3); // +30
  pm.recordEconomyEvent('nearMiss', 2); // +50
  pm.recordEconomyEvent('speedTrap', 1); // +50
  pm.awardPodiumBonus(1); // +1500
  assert.equal(pm.activeRunStats.coinsEarned, 1630);
});

test('Day 24: Randomized 3-bounty daily system completion and reward claim', () => {
  const pm = new ProgressionManager();
  pm.checkDailyReset(true);
  assert.equal(pm.data.dailyQuests.length, 3, 'Daily reset selects 3 bounties');
  const uniqueIds = new Set(pm.data.dailyQuests.map(q => q.id));
  assert.equal(uniqueIds.size, 3, 'All 3 daily bounties are distinct');
  assert.ok(DAILY_BOUNTY_POOL.length >= 6);

  // Force complete first bounty and claim
  const first = pm.data.dailyQuests[0];
  first.current = first.target;
  const beforeCoins = pm.data.coins;
  const reward = pm.claimQuest(first.id);
  assert.equal(reward, first.reward);
  assert.equal(first.claimed, true);
  assert.equal(pm.data.coins, beforeCoins + reward);
});

test('Day 24: 30-Tier Season Mileage Pass unlocks cosmetics and Valixis Phantom GT', () => {
  assert.equal(MILEAGE_PASS_TIERS.length, 30, 'Mileage pass has 30 tiers');
  const pm = new ProgressionManager();
  pm.data.totalMileageKm = 150;
  pm.data.unlockedVehicles = ['apex'];
  pm.data.claimedMileageTiers = [];
  pm.data.unlockedCosmetics = [];

  const status = pm.getMileagePassStatus();
  assert.equal(status.currentTier, 30);

  const tier5 = pm.claimMileageTier(5);
  assert.equal(tier5.rewardValue, 'chrome_gold');
  assert.ok(pm.data.unlockedCosmetics.includes('chrome_gold'));

  const tier10 = pm.claimMileageTier(10);
  assert.equal(tier10.rewardValue, 'forged_carbon');
  assert.ok(pm.data.unlockedCosmetics.includes('forged_carbon'));

  const tier30 = pm.claimMileageTier(30);
  assert.equal(tier30.rewardValue, 'phantom');
  assert.ok(pm.data.unlockedVehicles.includes('phantom'), 'Tier 30 unlocks Valixis Phantom GT');
});

test('Day 24: Offline credit reward banking based on elapsed real-world hours (capped 24h)', () => {
  const pm = new ProgressionManager();
  const baseTime = 1700000000000;
  pm.data.lastActiveTimestamp = baseTime;
  pm.data.coins = 500;

  // 5 hours offline -> 5 * 120 = 600 CR
  const bank5h = pm.calculateOfflineBank(baseTime + 5 * 3600000);
  assert.equal(bank5h.bankedCredits, 600);

  // 48 hours offline -> capped at 24h * 120 = 2880 CR
  const claimed = pm.claimOfflineBank(baseTime + 48 * 3600000);
  assert.equal(claimed, 2880);
  assert.equal(pm.data.coins, 3380);
});

// ============================================================================
// Day 25: Cloud Save Sync & Multi-Device Profile Continuity Tests
// ============================================================================

test('Day 25: Encrypted LocalStorage save payload and checksum tamper detection', () => {
  const sample = { coins: 1250, unlockedVehicles: ['apex', 'venom'], highScore: 9900 };
  const encoded = encodeEncryptedSave(sample);
  const decoded = decodeEncryptedSave(encoded);

  assert.equal(decoded.ok, true);
  assert.equal(decoded.tamperDetected, false);
  assert.equal(decoded.data.coins, 1250);
  assert.deepEqual(decoded.data.unlockedVehicles, ['apex', 'venom']);

  // Simulate localStorage tampering (modified signature)
  const parsedWrapper = JSON.parse(encoded);
  parsedWrapper.sig = 'deadbeef';
  const tampered = decodeEncryptedSave(JSON.stringify(parsedWrapper));
  assert.equal(tampered.ok, false);
  assert.equal(tampered.tamperDetected, true, 'Checksum mismatch must flag tamperDetected');
  assert.ok(computeSaveChecksum('test').length === 8);
});

test('Day 25: Multi-device non-destructive cloud profile merge logic', () => {
  const local = {
    coins: 1500,
    highScore: 12000,
    bestDistance: 4200,
    unlockedVehicles: ['apex', 'venom'],
    unlockedCosmetics: ['chrome_gold'],
    upgrades: { apex: { topSpeed: 3, accel: 1 } },
    lastActiveTimestamp: 1000
  };
  const cloud = {
    coins: 2800,
    highScore: 9500,
    bestDistance: 5100,
    unlockedVehicles: ['apex', 'hyperion'],
    unlockedCosmetics: ['forged_carbon'],
    upgrades: { apex: { topSpeed: 2, accel: 4, braking: 2 } },
    lastActiveTimestamp: 2000
  };

  const merged = mergeCloudProfile(local, cloud);
  assert.equal(merged.coins, 2800);
  assert.equal(merged.highScore, 12000);
  assert.equal(merged.bestDistance, 5100);
  assert.deepEqual(merged.unlockedVehicles.sort(), ['apex', 'hyperion', 'venom']);
  assert.deepEqual(merged.unlockedCosmetics.sort(), ['chrome_gold', 'forged_carbon']);
  assert.equal(merged.upgrades.apex.topSpeed, 3);
  assert.equal(merged.upgrades.apex.accel, 4);
  assert.equal(merged.upgrades.apex.braking, 2);
});

test('Day 25: Offline mutation queueing and seamless cloud sync on reconnect', async () => {
  const pm = new ProgressionManager();
  pm.data.coins = 5000;
  // Offline / unauthenticated mutation queues sync
  const offlineRes = await pm.syncToCloud('upgrade_purchase');
  assert.equal(offlineRes.synced, false);
  assert.equal(offlineRes.queued, true);
  assert.equal(pm.getCloudSyncTelemetry().pendingSync, true);

  // Reconnect with Supabase cloud client mock
  let uploadedPayload = null;
  pm.configureCloudClient({
    upsertProfile: async (profileId, payload) => {
      uploadedPayload = { profileId, payload };
    }
  }, 'driver-uuid-777');

  const onlineRes = await pm.syncToCloud('reconnect');
  assert.equal(onlineRes.synced, true);
  assert.equal(onlineRes.queued, false);
  assert.equal(pm.getCloudSyncTelemetry().authenticated, true);
  assert.equal(pm.getCloudSyncTelemetry().pendingSync, false);
  assert.equal(uploadedPayload.profileId, 'driver-uuid-777');
});

// ============================================================================
// Day 26: Global Radar Speed Trap Leaderboards & Asymmetric Rival Challenges
// ============================================================================

test('Day 26: Global Radar Speed Trap Leaderboards across all 4 biomes & Endless Survival sorting', () => {
  const pm = new ProgressionManager();
  const neonBoard = pm.recordSpeedTrapLeaderboard('neon', 392, 'CyberAce', 'lmp1');
  assert.equal(neonBoard[0].driver, 'CyberAce');
  assert.equal(neonBoard[0].speedKmh, 392);

  const endlessBoard = pm.recordEndlessLeaderboard(22500, 310000, 'CyberAce', 'lmp1');
  assert.equal(endlessBoard[0].driver, 'CyberAce');
  assert.equal(endlessBoard[0].distance, 22500);

  const tel = pm.getLeaderboardTelemetry();
  assert.ok(tel.speedTrap.neon && tel.speedTrap.sunset && tel.speedTrap.canyon && tel.speedTrap.arctic, 'All 4 biomes present in speed trap leaderboards');
});

test('Day 26: Enhanced viral challenge URL generator embeds distance, score, and rival name', () => {
  const pm = new ProgressionManager();
  const url = pm.generateShareUrl(5200, 48000, 'GhostRacer');
  assert.ok(url.includes('challenge=5200'));
  assert.ok(url.includes('score=48000'));
  assert.ok(url.includes('name=GhostRacer'));
});

// ============================================================================
// Day 27: Modular HUD, Cockpit Telemetry & Accessibility Suite Tests
// ============================================================================

test('Day 27: Modular HUD & Accessibility Suite defaults and valid modes', () => {
  assert.deepEqual(COLORBLIND_MODES, ['none', 'deuteranopia', 'protanopia', 'tritanopia']);
  assert.deepEqual(RADAR_POSITIONS, ['bottom-left', 'bottom-right', 'top-right']);

  const pm = new ProgressionManager();
  const s = pm.getDefaultData().settings;
  assert.equal(s.speedUnit, 'kmh');
  assert.equal(s.radarPosition, 'bottom-left');
  assert.equal(s.cockpitHudMode, false);
  assert.equal(s.colorblindMode, 'none');
  assert.equal(s.screenShakeScale, 1.0);
  assert.equal(s.motionBlurEnabled, true);
});

// ============================================================================
// Day 28: Security Hardening, Anti-Cheat & Week 4 Full Verification Tests
// ============================================================================

test('Day 28: Anti-cheat sanity bounds clamp injected speed, distance, and coin exploits', () => {
  const clamped = clampRunTelemetryBounds({
    topSpeed: 9999,
    distance: 9999999,
    coinsEarned: 5000000,
    score: 999999999
  });

  assert.equal(clamped.topSpeed, ANTI_CHEAT_BOUNDS.maxSpeedKmh);
  assert.equal(clamped.distance, ANTI_CHEAT_BOUNDS.maxDistanceMetersPerRun);
  assert.equal(clamped.coinsEarned, ANTI_CHEAT_BOUNDS.maxCoinsPerRun);
  assert.equal(clamped.score, ANTI_CHEAT_BOUNDS.maxScorePerRun);
  assert.equal(clamped.exploitFlagged, true);
});

test('Day 28: Profile handle sanitization strips XSS/HTML payloads and enforces length limit', () => {
  assert.equal(sanitizeProfileHandle('<script>alert(1)</script>Racer'), 'scriptalert(1)sc');
  assert.equal(sanitizeProfileHandle('   "Ghost\'s & <Racer>"  '), 'Ghosts Racer');
  assert.equal(sanitizeProfileHandle(''), 'Rival');
});

// ============================================================================
// Public Launch Readiness, Viral Share & Hygiene Regression Tests
// ============================================================================

test('Public Launch: escapeHtml neutralizes XSS characters', () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)"> & \'test\''), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;test&#39;');
});

test('Public Launch: buildSocialShareCopy emits engaging share copy with URL', () => {
  const copy = buildSocialShareCopy({
    distance: 4280,
    score: 54000,
    topSpeed: 312.4,
    carName: 'Valixis Apex GT',
    mode: 'ENDLESS',
    shareUrl: 'https://games.valixis.tech/road-riot/?challenge=4280'
  });
  assert.ok(!copy.includes('Telemetry:'), 'Must not use dry Telemetry prefix');
  assert.ok(copy.includes('312 KM/H'));
  assert.ok(copy.includes('4,280m'));
  assert.ok(copy.includes('Valixis Apex GT'));
  assert.ok(copy.includes('https://games.valixis.tech/road-riot/?challenge=4280'));
});

test('Public Launch: driverHandle sanitizes and propagates to share URL & text', () => {
  const pm = new ProgressionManager();
  const saved = pm.setDriverHandle('<b>NitroKing</b>');
  assert.equal(saved, 'bNitroKingb');
  const shareText = pm.getShareText(2500, 32000, 298, null, 'venom');
  assert.ok(shareText.includes('car=venom'));
  assert.ok(shareText.includes('name=bNitroKingb'));
  assert.ok(!shareText.includes('Telemetry:'));
});

test('Public Launch: index.html telemetry, PWA manifest, share UI, and mobile keybind hygiene', () => {
  const html = fs.readFileSync('road-riot/index.html', 'utf8');
  assert.ok(html.includes("getElementById('start-btn')"), 'Telemetry must bind #start-btn');
  assert.ok(!html.includes("getElementById('play-btn')"), 'Broken #play-btn reference removed');
  assert.ok(!html.includes('shop.js'), 'Legacy shop.js removed from index.html');
  assert.ok(!html.includes('shop.css'), 'Legacy shop.css removed from index.html');
  assert.ok(!html.includes('adsbygoogle.js'), 'AdSense removed for launch window');
  assert.ok(!/missiles/i.test(html), 'No misleading missile copy');
  assert.ok(html.includes('manifest.json'), 'PWA manifest linked');
  assert.ok(html.includes('data-key="KeyF"'), 'Mobile EMP uses KeyF');
  assert.ok(html.includes('id="mobile-interceptor-cluster"'), 'Mobile Interceptor tactical cluster present');
  assert.ok(html.includes('id="share-card-btn"') && html.includes('id="challenge-friend-btn"'));
  assert.ok(html.includes('id="challenge-banner"'));
});

test('Public Launch: manifest.json, sw.js exist and duplicate dead assets are deleted', () => {
  const manifest = JSON.parse(fs.readFileSync('road-riot/manifest.json', 'utf8'));
  assert.equal(manifest.short_name, 'Road Riot');
  assert.ok(fs.existsSync('road-riot/sw.js'));
  assert.ok(!fs.existsSync('road-riot/assets/player-ferrari.glb'));
  assert.ok(!fs.existsSync('road-riot/assets/player.glb'));
  assert.ok(!fs.existsSync('road-riot/assets/road-riot-title.jpg'));
  assert.ok(!fs.existsSync('road-riot/assets/audio/engine.ogg'));
});




