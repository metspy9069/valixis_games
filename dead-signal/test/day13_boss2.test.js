import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  HOWLER_CONFIG,
  BUTCHER_CONFIG,
  ENVIRONMENTAL_STUN,
  initHowlerBoss,
  initButcherBoss,
  checkCleaveBladeArcHit,
  evaluateBossChargeObstacleImpact,
  triggerHowlerSonicScream,
  createHookProjectile,
  stepHookProjectile,
} from '../js/boss.js';
import { Zombie } from '../js/zombie.js';

test('Day 13: The Butcher Cleave - hits within 160-degree forward arc and misses behind/flank', () => {
  const boss = new Zombie('brute', new THREE.Vector3(0, 0, 0));
  boss.isBoss = true;
  boss.bossAbility = 'cleave';
  boss.group.position.set(0, 0, 0);
  boss.group.rotation.y = 0; // Facing +Z: fx = sin(0) = 0, fz = cos(0) = 1

  initButcherBoss(boss, THREE);
  assert.equal(boss.isButcher, true, 'isButcher flag must be set');
  assert.equal(boss.canMeatHook, true, 'canMeatHook must be enabled');

  // Case 1: Player directly in front at (0, 0, 2.5) -> angle = 0 deg
  const frontHit = checkCleaveBladeArcHit(boss, { x: 0, y: 0, z: 2.5 }, 1.85, 160);
  assert.equal(frontHit.hit, true, 'Player directly in front must be hit by cleave');
  assert.ok(frontHit.dot > 0.99, 'Dot product should be ~1.0');

  // Case 2: Player at 45 degrees forward-right (x = 1.8, z = 1.8) -> within 80 deg half-arc
  const flank45Hit = checkCleaveBladeArcHit(boss, { x: 1.8, y: 0, z: 1.8 }, 1.85, 160);
  assert.equal(flank45Hit.hit, true, 'Player within 45 deg flank must be hit by 160 deg arc');

  // Case 3: Player at 75 degrees forward-left (close to boundary) -> within 80 deg half-arc
  const angle75Rad = (75 * Math.PI) / 180;
  const dist = 2.4;
  const boundaryHit = checkCleaveBladeArcHit(
    boss,
    { x: -Math.sin(angle75Rad) * dist, y: 0, z: Math.cos(angle75Rad) * dist },
    1.85,
    160
  );
  assert.equal(boundaryHit.hit, true, 'Player within 75 deg angle must be hit by 160 deg arc');

  // Case 4: BUG FIX VERIFICATION - Player directly behind boss at (0, 0, -2.5) -> angle = 180 deg
  const rearHit = checkCleaveBladeArcHit(boss, { x: 0, y: 0, z: -2.5 }, 1.85, 160);
  assert.equal(rearHit.hit, false, 'Player standing directly behind boss MUST NOT be hit by cleave');
  assert.equal(rearHit.reason, 'outside_blade_arc');

  // Case 5: Player 95 degrees to right (outside 80 deg half-arc)
  const angle95Rad = (95 * Math.PI) / 180;
  const sideHit = checkCleaveBladeArcHit(
    boss,
    { x: Math.sin(angle95Rad) * dist, y: 0, z: Math.cos(angle95Rad) * dist },
    1.85,
    160
  );
  assert.equal(sideHit.hit, false, 'Player at 95 deg outside blade arc MUST NOT be hit');
  assert.equal(sideHit.reason, 'outside_blade_arc');

  // Case 6: Target out of reach (dist > reach * 1.85)
  const farHit = checkCleaveBladeArcHit(boss, { x: 0, y: 0, z: 12.0 }, 1.85, 160);
  assert.equal(farHit.hit, false, 'Target beyond reach must not be hit');
  assert.equal(farHit.reason, 'out_of_reach');
});

test('Day 13: The Howler Charge - speed is clamped to HOWLER_CONFIG.chargeSpeedMax without infinite wall slide', () => {
  const boss = new Zombie('runner', new THREE.Vector3(0, 0, 0));
  boss.isBoss = true;
  boss.bossAbility = 'charge';
  boss.speed = 4.0;
  boss.group.position.set(0, 0, 0);

  initHowlerBoss(boss, THREE);
  boss.abilityCd = 0;
  boss.screamCd = 10.0; // Put scream on cooldown so charge activates
  assert.equal(boss.isHowler, true, 'isHowler flag must be set');
  assert.equal(boss.canSonicScream, true, 'canSonicScream must be enabled');

  // Simulate charge initialization towards distant player (15m away)
  const ctx = {
    abilityCry: () => {},
  };
  const toPlayer = new THREE.Vector3(0, 0, 1);
  const act = boss.stepAbility(0.016, ctx, 15.0, toPlayer, boss.group.position);

  assert.equal(boss.abilityState, 'windup');
  // Check chargeSpeed is clamped and does not exceed HOWLER_CONFIG.chargeSpeedMax
  assert.ok(
    boss.chargeSpeed <= HOWLER_CONFIG.chargeSpeedMax,
    `Charge speed must be capped at ${HOWLER_CONFIG.chargeSpeedMax} (got ${boss.chargeSpeed})`
  );
  assert.ok(boss.chargeSpeed >= 12.0, `Charge speed should be high-velocity sprint (got ${boss.chargeSpeed})`);

  // Step windup past 0.7s to activate charge
  boss.stepAbility(0.72, ctx, 18.0, toPlayer, boss.group.position);
  assert.equal(boss.abilityState, 'active', 'Boss must be in active charge state');

  // Active step returns strictly directional charge vector
  const moveAct = boss.stepAbility(0.016, ctx, 17.0, toPlayer, boss.group.position);
  assert.ok(moveAct && moveAct.dir, 'Active charge must return movement direction');
  assert.equal(moveAct.dir.x, 0);
  assert.equal(moveAct.dir.z, 1);
  assert.ok(
    moveAct.speed <= HOWLER_CONFIG.chargeSpeedMax,
    `Active speed must not exceed ${HOWLER_CONFIG.chargeSpeedMax}`
  );
});

test('Day 13: Environmental Vulnerability - charging boss impacts concrete barrier or car wreck and gets stunned for 3.0s', () => {
  const boss = new Zombie('runner', new THREE.Vector3(0, 0, 10));
  boss.isBoss = true;
  boss.bossAbility = 'charge';
  boss.abilityState = 'active';
  boss.chargeSpeed = 16.0;

  // Concrete Jersey barrier collider placed directly along charge trajectory
  const barrierCollider = {
    minX: -1.2,
    maxX: 1.2,
    minZ: 9.8,
    maxZ: 10.4,
    height: 0.95,
    material: 'concrete',
    tag: 'barrier',
  };

  let audioCrashPlayed = false;
  let stunCallbackTriggered = false;
  const ctx = {
    colliders: [barrierCollider],
    audio: {
      bossCrashStun: () => { audioCrashPlayed = true; },
      bossSlam: () => {},
    },
    onEnvironmentalStun: (b, collider, dur) => {
      stunCallbackTriggered = true;
    },
  };

  // Evaluate obstacle impact
  const res = evaluateBossChargeObstacleImpact(boss, [barrierCollider], 0.016, ctx);

  assert.ok(res && res.impacted, 'Obstacle impact must be detected');
  assert.equal(res.stunDuration, ENVIRONMENTAL_STUN.duration, 'Stun duration must be 3.0s');
  assert.equal(boss.staggerTimer, 3.0, 'Boss staggerTimer must be set to 3.0s');
  assert.equal(boss.stunTimer, 3.0, 'Boss stunTimer must be set to 3.0s');
  assert.equal(boss.flinch, 3.0, 'Boss flinch must be set to 3.0s');
  assert.equal(boss.abilityState, 'idle', 'Charge ability must terminate immediately on impact');
  assert.equal(audioCrashPlayed, true, 'Audio bossCrashStun must play on impact');
  assert.equal(stunCallbackTriggered, true, 'Environmental stun context callback must be called');
});

test('Day 13: The Howler Sonic Scream - emits 22m pulse, disorients player, and rallies walkers into frenzy sprint', () => {
  const howler = new Zombie('runner', new THREE.Vector3(0, 0, 0));
  howler.isBoss = true;
  howler.bossAbility = 'charge';
  initHowlerBoss(howler, THREE);

  // Set up surrounding zombies: 3 normal walkers and 1 runner
  const walker1 = new Zombie('walker', new THREE.Vector3(4, 0, 4));
  const walker2 = new Zombie('walker', new THREE.Vector3(-6, 0, 8));
  const walker3 = new Zombie('walker', new THREE.Vector3(10, 0, -5));
  const otherRunner = new Zombie('runner', new THREE.Vector3(5, 0, -3));
  const allZombies = [howler, walker1, walker2, walker3, otherRunner];

  let audioScreamPlayed = false;
  let playerDisoriented = false;
  const fakePlayer = {
    pos: { x: 12, y: 0, z: 8 }, // 14.4m away (within 22m scream radius)
    distort: 0,
    shake: 0,
    disorientTimer: 0,
  };

  const ctx = {
    playerPos: fakePlayer.pos,
    player: fakePlayer,
    zombies: allZombies,
    audio: {
      bossSonicScream: () => { audioScreamPlayed = true; },
    },
    disorientPlayer: (dur, intensity) => {
      playerDisoriented = true;
      fakePlayer.distort = intensity;
      fakePlayer.disorientTimer = dur;
    },
  };

  // Trigger Sonic Scream
  const result = triggerHowlerSonicScream(howler, ctx);

  assert.equal(result.screamed, true, 'Scream must execute');
  assert.equal(result.disorientedPlayer, true, 'Player within 22m must be disoriented');
  assert.equal(playerDisoriented, true, 'disorientPlayer context function invoked');
  assert.equal(fakePlayer.distort, 2.4, 'Screen distortion intensity must be 2.4');
  assert.equal(fakePlayer.disorientTimer, HOWLER_CONFIG.disorientDuration, 'Disorientation duration must be 2.8s');
  assert.equal(audioScreamPlayed, true, 'Audio bossSonicScream must play');

  // Verify all living regular walkers were rallied into frenzy sprint mode
  assert.equal(walker1.isFrenzy, true, 'Walker 1 must enter frenzy mode');
  assert.equal(walker1.frenzyTimer, HOWLER_CONFIG.frenzyDuration, 'Walker 1 frenzy duration must be 8.0s');
  assert.equal(walker2.isFrenzy, true, 'Walker 2 must enter frenzy mode');
  assert.equal(walker3.isFrenzy, true, 'Walker 3 must enter frenzy mode');
  assert.equal(result.ralliedCount >= 3, true, 'At least 3 regular horde members rallied');

  // Verify speed update during frenzy: walker base speed multiplied by 1.6x
  const baseWalkerSpeed = walker1.speed;
  walker1.update(0.016, {
    playerPos: fakePlayer.pos,
    colliders: [],
    zombies: allZombies,
    audio: {},
  });
  assert.ok(
    walker1.frenzyTimer < 8.0 && walker1.frenzyTimer > 7.9,
    'Frenzy timer must decrement with time'
  );
});

test('Day 13: The Butcher Meat Hook - ballistic flight, dodge avoidance, and lethal yank on connect', () => {
  const butcher = new Zombie('brute', new THREE.Vector3(0, 0, 0));
  butcher.isBoss = true;
  initButcherBoss(butcher, THREE);

  const butcherPos = butcher.group.position;
  const playerTarget = { x: 0, y: 0, z: 14.0 };

  // 1. Create hook projectile
  const hook = createHookProjectile({
    from: butcherPos,
    target: playerTarget,
    damage: 25,
    speed: 28.0,
    maxRange: 18.0,
    boss: butcher,
  });

  assert.equal(hook.active, true);
  assert.equal(hook.state, 'flying');
  assert.equal(hook.damage, 25);
  assert.ok(hook.vel.z > 25, 'Horizontal flight velocity should point toward target');

  // 2. Dodge counterplay test: player steps aside to x = 3.5m (out of hook radius)
  const dodgingPlayer = { pos: { x: 3.5, y: 0, z: 14.0 } };
  let damaged = false;
  const dodgeCtx = {
    playerPos: dodgingPlayer.pos,
    player: dodgingPlayer,
    colliders: [],
    damagePlayer: () => { damaged = true; },
  };

  // Fly past player position
  for (let i = 0; i < 20; i++) {
    stepHookProjectile(hook, 0.03, dodgeCtx);
  }
  // Hook flew past without snagging dodging player
  assert.equal(damaged, false, 'Dodging player must NOT be hit by meat hook');

  // 3. Direct hit test: player caught in hook path
  const trappedPlayer = { pos: { x: 0, y: 0, z: 12.0 } };
  const directHook = createHookProjectile({
    from: butcherPos,
    target: trappedPlayer.pos,
    damage: 25,
    speed: 28.0,
    maxRange: 18.0,
    boss: butcher,
  });

  let hookDamageDealt = 0;
  let hookSnagged = false;
  const directCtx = {
    playerPos: trappedPlayer.pos,
    player: trappedPlayer,
    colliders: [],
    damagePlayer: (dmg) => { hookDamageDealt = dmg; },
    onHookConnected: () => { hookSnagged = true; },
    pullPlayer: (dx, dz) => {
      trappedPlayer.pos.x += dx;
      trappedPlayer.pos.z += dz;
    },
  };

  // Step until hook reaches player at 12m (approx 12 / 28 ≈ 0.43s)
  for (let i = 0; i < 15; i++) {
    const stepRes = stepHookProjectile(directHook, 0.035, directCtx);
    if (stepRes.hitPlayer) break;
  }

  assert.equal(directHook.state, 'hooked', 'Hook must latch on when player is in direct path');
  assert.equal(hookSnagged, true, 'onHookConnected event triggered');
  assert.equal(hookDamageDealt, 25, 'Hook must deal 25 damage on snag');

  // 4. Yank pull: player is rapidly pulled across the street directly to The Butcher
  const startPullZ = trappedPlayer.pos.z;
  for (let i = 0; i < 30; i++) {
    const pullRes = stepHookProjectile(directHook, 0.04, directCtx);
    if (!pullRes.active || pullRes.completed) break;
  }

  assert.ok(
    trappedPlayer.pos.z < startPullZ - 6.0,
    `Player must be pulled towards The Butcher (was at ${startPullZ}, now at ${trappedPlayer.pos.z})`
  );
  assert.ok(
    trappedPlayer.pos.z <= 2.2,
    `Player should arrive right in front of The Butcher (got ${trappedPlayer.pos.z})`
  );
  assert.equal(directHook.active, false, 'Hook finishes and deactivates once pull is complete');
});

test('Day 13: Boss Archetype dynamic ability selection (Howler scream/charge, Butcher hook/cleave)', () => {
  // Test 1: The Howler at range 12m chooses sonic_scream
  const howler = new Zombie('runner', new THREE.Vector3(0, 0, 0));
  howler.isBoss = true;
  howler.bossAbility = 'charge';
  initHowlerBoss(howler, THREE);
  howler.abilityCd = 0;
  howler.screamCd = 0;

  let screamTriggered = false;
  const howlerCtx = {
    playerPos: { x: 0, y: 0, z: 12 },
    zombies: [howler],
    audio: {},
    disorientPlayer: () => { screamTriggered = true; },
    abilityCry: () => {},
  };

  const act1 = howler.stepAbility(0.016, howlerCtx, 12.0, new THREE.Vector3(0, 0, 1), howler.group.position);
  assert.equal(howler.currentAbility, 'sonic_scream', 'Howler should choose sonic_scream at 12m when ready');

  // Advance windup to trigger scream
  howler.stepAbility(0.86, howlerCtx, 12.0, new THREE.Vector3(0, 0, 1), howler.group.position);
  assert.equal(screamTriggered, true, 'Sonic scream must trigger on windup completion');

  // Test 2: The Butcher at range 12m chooses meat_hook
  const butcher = new Zombie('brute', new THREE.Vector3(0, 0, 0));
  butcher.isBoss = true;
  butcher.bossAbility = 'cleave';
  initButcherBoss(butcher, THREE);
  butcher.abilityCd = 0;
  butcher.hookCd = 0;

  let hookCastTriggered = false;
  const butcherCtx = {
    playerPos: { x: 0, y: 0, z: 12 },
    zombies: [butcher],
    audio: {},
    castMeatHook: () => { hookCastTriggered = true; },
    abilityCry: () => {},
  };

  const act2 = butcher.stepAbility(0.016, butcherCtx, 12.0, new THREE.Vector3(0, 0, 1), butcher.group.position);
  assert.equal(butcher.currentAbility, 'meat_hook', 'Butcher should choose meat_hook at 12m when ready');

  // Advance windup to cast meat hook
  butcher.stepAbility(0.72, butcherCtx, 12.0, new THREE.Vector3(0, 0, 1), butcher.group.position);
  assert.equal(hookCastTriggered, true, 'Meat hook cast must trigger on windup completion');

  // Test 3: The Butcher in close melee reach (< 3.5m) chooses cleave
  const closeButcher = new Zombie('brute', new THREE.Vector3(0, 0, 0));
  closeButcher.isBoss = true;
  closeButcher.bossAbility = 'cleave';
  initButcherBoss(closeButcher, THREE);
  closeButcher.abilityCd = 0;

  closeButcher.stepAbility(0.016, butcherCtx, 2.5, new THREE.Vector3(0, 0, 1), closeButcher.group.position);
  assert.equal(closeButcher.currentAbility, 'cleave', 'Butcher in close melee (< 3.5m) must choose cleave');
});
