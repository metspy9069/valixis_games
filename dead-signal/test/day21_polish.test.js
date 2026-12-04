import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  FRAME_BUDGET,
  LOD_CONFIG,
  horizontalHalfFov,
  isInView,
  distanceVisibility,
  LodSystem,
} from '../js/lod.js';
import { AmbientDirector, rainOnMetalGain, AMBIENT_BEDS } from '../js/audio-dsp.js';
import { AudioEngine } from '../js/audio.js';
import { Barricade, BarricadeManager, BARRICADE_CONFIG } from '../js/barricade.js';
import { TrapManager } from '../js/traps.js';
import { createCache, updateCacheSearch } from '../js/cache.js';
import {
  createTransformerBox,
  damageTransformerBox,
  updateElectrifiedPuddle,
} from '../js/hazards.js';
import { getWalkableFloorHeight, VerticalityManager } from '../js/verticality.js';

// ---------------------------------------------------------------- LOD math

test('Day 21: the 45 FPS floor is the tuning contract', () => {
  assert.equal(FRAME_BUDGET.fpsFloor, 45);
  assert.ok(Math.abs(FRAME_BUDGET.budgetMs - 1000 / 45) < 1e-9);
  assert.ok(LOD_CONFIG.detailDistance < 130, 'props must fade before the camera far plane');
  assert.ok(LOD_CONFIG.shadowDistance < LOD_CONFIG.detailDistance, 'shadows are dropped before the prop');
  assert.ok(LOD_CONFIG.detailHysteresis > 0, 'hysteresis is what stops threshold flicker');
});

test('Day 21: horizontal frustum culling widens with aspect and target radius', () => {
  const wide = horizontalHalfFov(78, 16 / 9);
  const narrow = horizontalHalfFov(78, 4 / 3);
  assert.ok(wide > narrow);

  const forwardX = 0;
  const forwardZ = -1;

  assert.equal(isInView(0, 0, forwardX, forwardZ, wide, 0, -10), true);
  assert.equal(isInView(0, 0, forwardX, forwardZ, wide, 0, 10), false, 'behind the camera');

  // 0.9 rad off centre is inside the wide wedge.
  const inX = Math.sin(0.9) * 10;
  const inZ = -Math.cos(0.9) * 10;
  assert.equal(isInView(0, 0, forwardX, forwardZ, wide, inX, inZ), true);

  // 1.3 rad is outside it, but a six-metre-wide building at that distance
  // still subtends enough of the screen to be visible.
  const outX = Math.sin(1.3) * 10;
  const outZ = -Math.cos(1.3) * 10;
  assert.equal(isInView(0, 0, forwardX, forwardZ, wide, outX, outZ, 0), false);
  assert.equal(isInView(0, 0, forwardX, forwardZ, wide, outX, outZ, 6), true);
});

test('Day 21: distance hysteresis keeps a prop from flickering on the threshold', () => {
  const showAt = 118;
  const hideAt = showAt + LOD_CONFIG.detailHysteresis;
  assert.equal(distanceVisibility(117, false, showAt, hideAt), true);
  assert.equal(distanceVisibility(119, false, showAt, hideAt), false);
  assert.equal(distanceVisibility(119, true, showAt, hideAt), true);
  assert.equal(distanceVisibility(hideAt + 1, true, showAt, hideAt), false);
});

// ---------------------------------------------------------------- LOD system

function fakeCamera(x = 0, z = 0, yaw = 0) {
  return { position: { x, y: 1.7, z }, rotation: { y: yaw }, fov: 78, aspect: 16 / 9 };
}

function fakeProp() {
  return { visible: true, castShadow: true, isMesh: true };
}

test('Day 21: LodSystem hides distant and off-screen props and drops their shadows', () => {
  const lod = new LodSystem();
  const near = fakeProp();
  const mid = fakeProp();
  const far = fakeProp();
  const behind = fakeProp();

  lod.registerObject(near, { x: 0, z: -20 });
  lod.registerObject(mid, { x: 0, z: -70 });
  lod.registerObject(far, { x: 0, z: -200 });
  lod.registerObject(behind, { x: 0, z: 30 });

  lod.update(fakeCamera(), 0.25);

  assert.equal(near.visible, true);
  assert.equal(near.castShadow, true);
  assert.equal(mid.visible, true, 'inside the detail distance');
  assert.equal(mid.castShadow, false, 'outside the shadow radius');
  assert.equal(far.visible, false);
  assert.equal(behind.visible, false, 'behind the camera');
  assert.equal(lod.stats.hidden, 2);

  // Walk forty metres south: the far prop is now the near one.
  lod.update(fakeCamera(0, 60), 0.25);
  assert.equal(far.visible, false, 'hysteresis holds it hidden until the next move');
  assert.equal(near.visible, true);

  lod.update(fakeCamera(0, -150), 0.25);
  assert.equal(far.visible, true);
  assert.equal(far.castShadow, true, 'close enough for the shadow map again');
  assert.equal(near.visible, false);

  lod.reset();
  for (const prop of [near, mid, far, behind]) {
    assert.equal(prop.visible, true);
    assert.equal(prop.castShadow, true);
  }
});

test('Day 21: LodSystem never touches a prop the game hid itself', () => {
  const lod = new LodSystem();
  const hiddenByGame = fakeProp();
  hiddenByGame.visible = false;
  lod.registerObject(hiddenByGame, { x: 0, z: -5 });
  lod.update(fakeCamera(), 0.25);
  assert.equal(hiddenByGame.visible, false);
});

test('Day 21: instanced props are culled instance by instance, not as one set', () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 4);
  const spots = [[0, -10], [0, -200], [0, 10], [60, -60]];
  spots.forEach(([x, z], i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.5, z)));
  mesh.instanceMatrix.needsUpdate = true;

  const lod = new LodSystem();
  lod.registerInstanced(mesh, spots);
  assert.equal(mesh.frustumCulled, false, 'the set culls itself now');

  lod.update(fakeCamera(), 0.25);

  const array = mesh.instanceMatrix.array;
  const scaleAt = (i) => Math.hypot(array[i * 16], array[i * 16 + 1], array[i * 16 + 2]);

  assert.ok(scaleAt(0) > 0.5, 'near instance keeps its geometry');
  assert.equal(scaleAt(1), 0, 'past the instance distance');
  assert.equal(scaleAt(2), 0, 'behind the camera');
  assert.ok(scaleAt(3) > 0.5, '60 m off axis is still on screen');
  assert.equal(lod.stats.instancesHidden, 2);
  assert.equal(array[1 * 16 + 12], 0);
  assert.equal(array[1 * 16 + 14], -200, 'hidden instance collapses onto its own origin');

  // Moving into the row restores the far one and culls the near ones.
  lod.update(fakeCamera(0, -150), 0.25);
  assert.ok(scaleAt(1) > 0.5);
  assert.equal(scaleAt(0), 0);
  assert.equal(lod.stats.instancesHidden, 3);
});

test('Day 21: the LOD pass stays far inside the 22.2 ms frame budget', () => {
  const lod = new LodSystem();
  for (let i = 0; i < 600; i++) {
    const angle = (i / 600) * Math.PI * 2;
    const radius = 8 + (i % 90);
    lod.registerObject({ visible: true, castShadow: true }, {
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
    });
  }

  const camera = fakeCamera();
  for (let i = 0; i < 3; i++) lod.update(camera, 0.25); // warm up
  let total = 0;
  for (let i = 0; i < 20; i++) {
    lod.update(camera, 0.25);
    total += lod.stats.lastPassMs;
  }
  const average = total / 20;
  assert.ok(average < FRAME_BUDGET.budgetMs, `pass cost ${average.toFixed(2)} ms exceeds one 45 FPS frame`);
  assert.equal(lod.stats.objects, 600);
});

// ---------------------------------------------------------------- regression

test('Day 21: barricade boards tear, block, rebuild and reinforce through a full cycle', () => {
  const barricade = new Barricade({ id: 'regress', x: 0, z: 0, width: 3, height: 2.2, angle: 0, initialBoards: 5 });
  const from = new THREE.Vector3(0, 1, 3);
  const to = new THREE.Vector3(0, 1, -3);

  assert.equal(barricade.boards.length, 5);
  assert.equal(barricade.collider.active, true);
  assert.equal(barricade.isSegmentBlocked(from, to), true);

  for (let i = 0; i < 4; i++) {
    const hit = barricade.damage(BARRICADE_CONFIG.woodBoardHp);
    assert.equal(hit.boardBroken, true);
  }
  assert.equal(barricade.boards.length, 1);
  assert.equal(barricade.collider.active, true, 'one board still blocks');

  const last = barricade.damage(BARRICADE_CONFIG.woodBoardHp);
  assert.equal(last.destroyed, true);
  assert.equal(barricade.collider.active, false, 'a breached barricade stops colliding');
  assert.equal(barricade.isSegmentBlocked(from, to), false, 'and stops blocking bites');

  const repair = barricade.repairBoard();
  assert.equal(repair.repaired, true);
  assert.equal(barricade.collider.active, true);

  while (barricade.boards.length < barricade.maxBoards) barricade.repairBoard();
  assert.equal(barricade.repairBoard(), false, 'cannot overfill past the plank cap');

  const steel = barricade.upgradeToSteel();
  assert.equal(steel.upgraded, true);
  assert.equal(barricade.tier, 'steel');
  assert.equal(barricade.collider.material, 'metal');
  assert.ok(barricade.boards.every((board) => board.maxHp === BARRICADE_CONFIG.steelBoardHp));
});

test('Day 21: choke-point barricades reset to five boards and live colliders', () => {
  const colliders = [];
  const manager = new BarricadeManager(null);
  manager.initDefaultChokePoints(colliders);

  assert.equal(manager.barricades.length, 4);
  assert.equal(colliders.length, 4);

  for (const barricade of manager.barricades) {
    for (let i = 0; i < barricade.maxBoards; i++) barricade.damage(BARRICADE_CONFIG.woodBoardHp);
    assert.equal(barricade.collider.active, false);
  }

  manager.reset();
  for (const barricade of manager.barricades) {
    assert.equal(barricade.boards.length, 5);
    assert.equal(barricade.collider.active, true);
    assert.equal(barricade.collider.material, 'wood');
  }
});

test('Day 21: deployed traps arm, respect friendly fire and clear on reset', () => {
  const traps = new TrapManager(null, null);
  const player = { pos: new THREE.Vector3(0, 0, 0), health: 100 };

  const mine = traps.deployClaymore({ x: 0, y: 0.05, z: 0 }, 0);
  traps.deploySentry({ x: 4, y: 0.05, z: 0 }, 0);
  traps.deployBarbedWire({ x: -4, y: 0.05, z: 0 }, 0);

  for (let i = 0; i < 40; i++) traps.update(0.05, [], player, []);
  assert.equal(mine.armed, true);
  assert.equal(mine.detonated, false, 'the player standing on it is not a trigger');
  assert.equal(player.health, 100);

  traps.reset();
  assert.equal(traps.claymores.length, 0);
  assert.equal(traps.sentries.length, 0);
  assert.equal(traps.barbedWires.length, 0);
});

test('Day 21: cache search needs a two-second hold and resets when released', () => {
  const cache = createCache({ x: 0, y: 0, z: 0 }, 'military_locker');
  const player = { x: 0, y: 0, z: 1 };

  assert.equal(updateCacheSearch(cache, 0.5, player, true).progress, 0.25);
  const released = updateCacheSearch(cache, 0.5, player, false);
  assert.equal(released.progress, 0, 'letting go loses the progress');
  assert.equal(cache.searchProgress, 0);

  const far = updateCacheSearch(cache, 0.5, { x: 40, y: 0, z: 0 }, true);
  assert.equal(far.inRange, false);

  let opened = false;
  for (let i = 0; i < 6 && !opened; i++) {
    opened = updateCacheSearch(cache, 0.5, player, true).completed;
  }
  assert.equal(opened, true);
  assert.equal(cache.opened, true);
});

test('Day 21: a ruptured transformer electrifies the nearest puddle and stuns the horde', () => {
  const transformer = createTransformerBox({ x: 0, y: 5.2, z: 0 });
  const puddle = {
    pos: new THREE.Vector3(1, 0.022, 0),
    radius: 2.2,
    duration: 8,
    elapsed: 0,
    active: true,
    electrified: false,
  };

  const broke = damageTransformerBox(transformer, 999, {}, [puddle]);
  assert.equal(broke, true);
  assert.equal(transformer.wireGrounded, true);
  assert.equal(puddle.electrified, true);
  assert.equal(transformer.connectedPuddle, puddle);

  let shocks = 0;
  const zombie = {
    alive: true,
    group: { position: new THREE.Vector3(1, 0, 0) },
    stunTimer: 0,
    takeDamage() { shocks++; },
  };

  updateElectrifiedPuddle(puddle, 0.5, null, [zombie], {});
  assert.ok(zombie.stunTimer > 0);
  assert.equal(shocks, 1);

  updateElectrifiedPuddle(puddle, 9, null, [], {});
  assert.equal(puddle.electrified, false, 'the puddle goes dead after its duration');
  assert.equal(puddle.active, false);
});

test('Day 21: the street above the subway is solid, and the stairwell descends', () => {
  const subway = { minX: -14, maxX: 30, minZ: 14.4, maxZ: 21.6, floorY: -4.5, height: 3.6, isSubway: true };
  const stairs = [
    { minX: -13.8, maxX: -10.2, minZ: 20.76, maxZ: 21.4, floorY: -0.45, height: -0.45, isStair: true },
    { minX: -13.8, maxX: -10.2, minZ: 15.0, maxZ: 15.64, floorY: -4.5, height: -4.5, isStair: true },
  ];
  const platforms = [subway, ...stairs];

  assert.equal(getWalkableFloorHeight({ x: 0, y: 0, z: 20 }, platforms, 0), 0,
    'the plaza above the tunnel must not swallow the spawn');
  assert.equal(getWalkableFloorHeight({ x: 8, y: 1.2, z: 18 }, platforms, 0), 0);
  assert.equal(getWalkableFloorHeight({ x: 5, y: -4.5, z: 18 }, platforms, 0), -4.5,
    'inside the tunnel the concourse is the floor');
  assert.equal(getWalkableFloorHeight({ x: -12, y: 0, z: 21.2 }, platforms, 0), -0.45,
    'the first step is below the street, inside the opening');
  assert.equal(getWalkableFloorHeight({ x: -12, y: -0.45, z: 15.2 }, platforms, 0), -4.5,
    'the last step meets the concourse');
});

test('Day 21: the built subway registers ten steps and no dead opening entry', () => {
  const manager = new VerticalityManager({ add() {} }, null);
  manager.initWorldExpansions([], () => {});

  // The steps alone cover the shaft footprint, so the old "opening" platform
  // (never read by any surface query) is gone rather than left in the index.
  assert.equal(manager.platforms.some((p) => p.isOpening), false,
    'no platform should carry the retired isOpening flag');

  const stairs = manager.platforms.filter((p) => p.isStair);
  assert.equal(stairs.length, 10);
  assert.equal(Math.max(...stairs.map((s) => s.floorY)), -0.45);
  assert.equal(Math.min(...stairs.map((s) => s.floorY)), -4.5);

  // The actual spawn point is on the street, not in the tunnel.
  assert.equal(getWalkableFloorHeight({ x: 0, y: 0, z: 20 }, manager.platforms, 0), 0);

  // From the concourse the next step up is reachable, so the stairwell is not a pit.
  const bottomStepZ = Math.min(...stairs.map((s) => s.maxZ)) + 0.2;
  const nextUp = getWalkableFloorHeight({ x: -8.2, y: -4.5, z: bottomStepZ + 0.3 }, manager.platforms, 0);
  assert.ok(nextUp > -4.5 && nextUp <= -3.6, `the first step out of the concourse must be climbable, got ${nextUp}`);

  // And the street above the whole concourse stays solid.
  assert.equal(getWalkableFloorHeight({ x: 8, y: 0, z: 60 }, manager.platforms, 0), 0);

  // Roofs, catwalk, concourse and ten steps: nothing extra.
  assert.equal(manager.platforms.length, 13);
});

// ---------------------------------------------------------------- ambience

test('Day 21: rain on metal roofs is louder under cover than on the street', () => {
  assert.ok(rainOnMetalGain(1, true) > rainOnMetalGain(1, false));
  assert.equal(rainOnMetalGain(0, true), 0);
  assert.equal(rainOnMetalGain(1, false) > 0, true);
});

test('Day 21: the ambient director sequences weather-aware beds without repeats', () => {
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const sheltered = new AmbientDirector({ rng, minDelay: 0.2, maxDelay: 0.4 });
  sheltered.setConditions({ rain: 1, underRoof: true, blackout: false });

  const outdoors = new AmbientDirector({ rng, minDelay: 0.2, maxDelay: 0.4 });
  outdoors.setConditions({ rain: 1, underRoof: false });

  const weightOf = (director, bed) => director.weights().find((entry) => entry.bed === bed).weight;
  assert.ok(weightOf(sheltered, 'rainMetal') > weightOf(outdoors, 'rainMetal'));
  assert.equal(weightOf(outdoors, 'rainMetal') > 0, true);

  // A blackout makes sirens and gusts more likely.
  const lit = new AmbientDirector({ rng });
  lit.setConditions({ blackout: false });
  const dark = new AmbientDirector({ rng });
  dark.setConditions({ blackout: true });
  assert.ok(weightOf(dark, 'siren') > weightOf(lit, 'siren'));
  assert.ok(weightOf(dark, 'windGust') > weightOf(lit, 'windGust'));

  const beds = [];
  for (let i = 0; i < 200; i++) {
    const event = sheltered.update(0.1);
    if (!event) continue;
    assert.ok(AMBIENT_BEDS.includes(event.bed));
    assert.ok(event.intensity >= 0.65 && event.intensity <= 1);
    assert.ok(Math.abs(event.pan) <= 0.85);
    beds.push(event.bed);
  }

  assert.ok(beds.length >= 5, 'the city should have said something in twenty seconds');
  for (let i = 1; i < beds.length; i++) {
    assert.notEqual(beds[i], beds[i - 1], 'a bed must not repeat back to back');
  }
});

test('Day 21: the audio engine accepts weather without an AudioContext', () => {
  const engine = new AudioEngine();
  assert.equal(typeof engine.setWeatherAmbience, 'function');
  engine.setWeatherAmbience({ rain: 0.4, underRoof: true, blackout: true });
  assert.deepEqual(engine.weather, { rain: 0.4, underRoof: true, blackout: true });
  assert.equal(typeof engine._ambientTick, 'function');
});
