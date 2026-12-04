import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ZombiePool } from '../js/pool.js';
import { Zombie } from '../js/zombie.js';
import { runHordeStressBenchmark } from '../js/profiler.js';
import { initZombieDismemberment, severZombieLimb } from '../js/dismemberment.js';
import { initGatekeeperBoss, initHowlerBoss, initButcherBoss } from '../js/boss.js';

test('Day 14: ZombiePool prewarm, acquire, release, and zero-allocation recycling', () => {
  const pool = new ZombiePool();

  // 1. Prewarm walker pool with 10 dormant entities
  pool.prewarm('walker', 10);
  let stats = pool.getStats();
  assert.equal(stats.totalAllocated, 10, 'Prewarm should allocate exactly 10 zombies');
  assert.equal(stats.poolSizes.walker, 10, 'Walker pool size should be 10');
  assert.equal(stats.activeCount, 0, 'No active zombies after prewarm');

  // 2. Acquire 5 walkers
  const activeZombies = [];
  for (let i = 0; i < 5; i++) {
    const z = pool.acquire('walker', new THREE.Vector3(i, 0, 0));
    assert.equal(z.activeInPool, true, 'Entity must be marked active in pool');
    assert.equal(z.alive, true, 'Entity must be alive');
    activeZombies.push(z);
  }
  stats = pool.getStats();
  assert.equal(stats.totalAllocated, 10, 'No new allocations needed from prewarmed cache');
  assert.equal(stats.totalReused, 5, '5 zombies acquired from pool');
  assert.equal(stats.activeCount, 5, '5 zombies currently active');
  assert.equal(stats.poolSizes.walker, 5, '5 zombies remain available in walker pool');

  // 3. Acquire 10 more walkers (5 from pool + 5 new allocations)
  for (let i = 0; i < 10; i++) {
    const z = pool.acquire('walker', new THREE.Vector3(i + 10, 0, 0));
    activeZombies.push(z);
  }
  stats = pool.getStats();
  assert.equal(stats.totalAllocated, 15, 'Total allocated expands to 15 to meet demand');
  assert.equal(stats.totalReused, 10, '10 total reuses from existing pool slots');
  assert.equal(stats.activeCount, 15, '15 zombies currently active');
  assert.equal(stats.poolSizes.walker, 0, 'Walker pool depleted of dormant instances');

  // 4. Release all 15 active zombies back to pool
  for (const z of activeZombies) {
    const released = pool.release(z);
    assert.equal(released, true, 'Release should return true for active pooled entity');
    assert.equal(z.activeInPool, false, 'activeInPool must be false after release');
    assert.equal(z.group.visible, false, 'Group must be hidden when dormant in pool');
  }
  stats = pool.getStats();
  assert.equal(stats.activeCount, 0, 'Active count must be 0 after releasing all');
  assert.equal(stats.poolSizes.walker, 15, 'All 15 entities stored dormant in pool');

  // 5. Zero-allocation recycling: re-acquire 15 walkers
  const secondPass = [];
  for (let i = 0; i < 15; i++) {
    secondPass.push(pool.acquire('walker', new THREE.Vector3(i * 2, 0, 0)));
  }
  stats = pool.getStats();
  assert.equal(
    stats.totalAllocated,
    15,
    'Zero-allocation guarantee: totalAllocated must stay flat at 15'
  );
  assert.equal(stats.totalReused, 25, 'totalReused must increment to 25');
  assert.equal(stats.activeCount, 15, '15 zombies active');
});

test('Day 14: Zombie.reset() restores crawlers and dismembered ragdolls to pristine rest state', () => {
  const z = new Zombie('walker', new THREE.Vector3(0, 0, 0));

  // Dismember leg to turn into crawler
  severZombieLimb(z, 'legL');
  assert.equal(z.isCrawler, true, 'Should be flagged crawler');
  assert.equal(z.dismembered.legL, true, 'Left leg marked dismembered');
  assert.equal(z.rig.legL.knee.visible, false, 'Left leg knee hidden');

  // Recycle via reset()
  z.reset('walker', new THREE.Vector3(12, 0, -4));
  assert.equal(z.isCrawler, false, 'Crawler state cleared');
  assert.equal(z.dismembered.legL, false, 'Dismembered flag reset to false');
  assert.equal(z.rig.legL.hip.visible, true, 'Left leg hip mesh visibility restored');
  assert.equal(z.rig.legL.knee.visible, true, 'Left leg knee visibility restored');
  assert.equal(z.rig.legL.hip.scale.y, 1, 'Left leg scale restored to 1.0');
  assert.equal(z.hp, z.maxHp, 'HP restored to full');
  assert.equal(z.group.position.x, 12, 'Position updated to new coordinates');

  // Dismember multiple limbs and turn into dead ragdoll
  severZombieLimb(z, 'head');
  severZombieLimb(z, 'armR');
  z.alive = false;
  z.deadTimer = 2.4;
  z.rig.neck.rotation.set(0.6, 0.3, -0.4);

  // Recycle again via reset()
  z.reset('runner', new THREE.Vector3(-8, 0, 16));
  assert.equal(z.type, 'runner', 'Archetype transformed to runner');
  assert.equal(z.alive, true, 'Alive flag restored');
  assert.equal(z.deadTimer, 0, 'Dead timer cleared');
  assert.equal(z.rig.head.visible, true, 'Head visibility restored');
  assert.equal(z.rig.head.scale.y, 1, 'Head scale restored');
  assert.equal(z.rig.neck.rotation.x, 0, 'Neck rotation restored to neutral rest pose');
  assert.equal(z.rig.armR.shoulder.visible, true, 'Right arm visibility restored');
  assert.equal(z.rig.armR.shoulder.scale.x, 1, 'Right arm scale restored');
});

test('Day 14: Zombie.reset() strips attached boss meshes and resets special ability timers', () => {
  const z = new Zombie('brute', new THREE.Vector3(0, 0, 0));

  // Initialize as Butcher boss with cleaver and hook attachments
  initButcherBoss(z, THREE);
  assert.equal(z.isButcher, true, 'isButcher must be set');
  assert.ok(z.cleaverBlade, 'Cleaver blade mesh attached');
  assert.ok(z.meatHookMesh, 'Meat hook mesh attached');

  // Also simulate Gatekeeper armor plates
  const dummyPlate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2));
  z.group.add(dummyPlate);
  z.armorPlates = [dummyPlate];

  // Set active ability states
  z.abilityState = 'windup';
  z.abilityWindup = 0.8;
  z.screamCd = 5.0;

  // Recycle through reset()
  z.reset('brute', new THREE.Vector3(0, 0, 0));

  assert.equal(z.isButcher, false, 'isButcher reset to false');
  assert.equal(z.isBoss, false, 'isBoss reset to false');
  assert.equal(z.cleaverBlade, null, 'cleaverBlade cleaned');
  assert.equal(z.meatHookMesh, null, 'meatHookMesh cleaned');
  assert.equal(z.armorPlates.length, 0, 'armorPlates emptied');
  assert.equal(z.abilityState, 'idle', 'abilityState reset to idle');
  assert.equal(z.abilityWindup, 0, 'abilityWindup reset to 0');
  assert.equal(z.screamCd, 0, 'screamCd reset to 0');
});

test('Day 14: runHordeStressBenchmark profiles 60+ concurrent entities under 16.6ms budget (>= 60 FPS)', () => {
  const benchmark = runHordeStressBenchmark({
    entityCount: 60,
    crawlerRatio: 0.35,
    ragdollRatio: 0.25,
    frames: 60,
    dt: 0.016,
  });

  assert.equal(benchmark.entityCount, 60, 'Benchmark should simulate exactly 60 entities');
  assert.equal(benchmark.frames, 60, 'Benchmark should run 60 frames');
  assert.equal(benchmark.passedBudget, true, `Frame time must be < 16.67ms (Actual: ${benchmark.meanFrameTime.toFixed(3)}ms)`);
  assert.ok(benchmark.fpsEquivalent >= 60, `Equivalent FPS must be >= 60 (Actual: ${benchmark.fpsEquivalent.toFixed(1)} FPS)`);
  assert.equal(
    benchmark.poolStats.flatAllocation,
    true,
    'Memory pool must demonstrate flat allocation curve across recycle phase'
  );
  assert.ok(benchmark.p95 < 20.0, `p95 frame time must stay well-behaved (Actual: ${benchmark.p95.toFixed(3)}ms)`);
});

test('Day 14: Full multi-boss and 50+ horde entity convergence test', () => {
  const pool = new ZombiePool();
  const activeEntities = [];

  // Spawn 50 mixed horde members
  const types = ['walker', 'runner', 'brute', 'lurker'];
  for (let i = 0; i < 50; i++) {
    const type = types[i % types.length];
    const pos = new THREE.Vector3(
      Math.sin(i) * (8 + (i % 5)),
      0,
      Math.cos(i) * (8 + (i % 5))
    );
    const z = pool.acquire(type, pos);
    activeEntities.push(z);
  }

  // Spawn 3 simultaneous bosses
  const gatekeeper = pool.acquire('brute', new THREE.Vector3(0, 0, 15));
  initGatekeeperBoss(gatekeeper, THREE);
  activeEntities.push(gatekeeper);

  const howler = pool.acquire('runner', new THREE.Vector3(12, 0, 0));
  initHowlerBoss(howler, THREE);
  activeEntities.push(howler);

  const butcher = pool.acquire('brute', new THREE.Vector3(-12, 0, 0));
  initButcherBoss(butcher, THREE);
  activeEntities.push(butcher);

  assert.equal(activeEntities.length, 53, '53 total concurrent entities active');

  const playerPos = new THREE.Vector3(0, 0, 0);
  const colliders = [
    { minX: -2, maxX: 2, minZ: -2, maxZ: 2, height: 2 },
  ];

  const ctx = {
    playerPos,
    colliders,
    zombies: activeEntities,
    audio: {},
    panOf: () => 0,
    damage: () => {},
    onDeath: () => {},
    throwRock: () => {},
    spawnRunnerEscort: () => {},
    castMeatHook: () => {},
    disorientPlayer: () => {},
    onEnvironmentalStun: () => {},
    onSonicScream: () => {},
  };

  // Step 20 frames of continuous high-intensity simulation
  for (let f = 0; f < 20; f++) {
    for (let i = 0; i < activeEntities.length; i++) {
      activeEntities[i].update(0.016, ctx);
    }
  }

  // Verify all entities survived and advanced
  assert.equal(gatekeeper.isGatekeeper, true);
  assert.equal(howler.isHowler, true);
  assert.equal(butcher.isButcher, true);

  // Release all 53 back into the pool
  for (const ent of activeEntities) {
    pool.release(ent);
  }

  const finalStats = pool.getStats();
  assert.equal(finalStats.activeCount, 0, 'Active pool count cleanly returned to zero');
  assert.ok(finalStats.totalAllocated >= 53, 'Entities remain allocated in pool ready for next wave');
});
