import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  HAZARD_CONFIG,
  createElectrifiedPuddle,
  electrifyPuddle,
  updateElectrifiedPuddle,
  createTransformerBox,
  damageTransformerBox,
  getTransformerSparkOrigin,
  createPropaneTank,
  pickupPropaneTank,
  throwPropaneTank,
  stepPropaneTankCCD,
  detonatePropaneTank,
  detonateFuelBarrel,
  updateBarrelDebris,
} from '../js/hazards.js';

test('Day 16: Red fuel barrels detonate, deal 160 radial damage to horde, create firewall, and deactive colliders with decaying debris (Bug Fix 1)', () => {
  assert.equal(HAZARD_CONFIG.barrels.fuel.peakDamage, 160, 'Fuel barrel peak damage must be 160 as per Day 16 spec');

  const barrelCollider = {
    minX: -0.4,
    maxX: 0.4,
    minZ: -0.4,
    maxZ: 0.4,
    height: 1.1,
    material: 'metal',
    active: true,
  };

  const barrel = {
    id: 'barrel_fuel_test',
    type: 'fuel',
    pos: new THREE.Vector3(0, 0.55, 0),
    radius: 0.45,
    hp: 25,
    active: true,
    collider: barrelCollider,
  };

  const zombies = [
    {
      alive: true,
      pos: new THREE.Vector3(1.2, 0, 0),
      hp: 200,
      takeDamage(amount) { this.hp -= amount; if (this.hp <= 0) this.alive = false; },
    },
    {
      alive: true,
      pos: new THREE.Vector3(3.0, 0, 0),
      hp: 200,
      takeDamage(amount) { this.hp -= amount; if (this.hp <= 0) this.alive = false; },
    },
    {
      alive: true,
      pos: new THREE.Vector3(15.0, 0, 0), // out of blast radius
      hp: 200,
      takeDamage(amount) { this.hp -= amount; if (this.hp <= 0) this.alive = false; },
    },
  ];

  let explosionAudioPlayed = false;
  let particlesSpawned = false;
  const ctx = {
    audio: { explosion: () => { explosionAudioPlayed = true; } },
    spawnParticles: () => { particlesSpawned = true; },
  };

  const detRes = detonateFuelBarrel(barrel, zombies, null, [], ctx);

  // 1. Detonation & Radial Damage (160 peak damage)
  assert.ok(detRes.detonated, 'Fuel barrel must detonate successfully');
  assert.ok(explosionAudioPlayed, 'Explosion audio must be triggered');
  assert.ok(particlesSpawned, 'Blast particles must be spawned');
  assert.equal(detRes.zombiesHit, 2, 'Exactly 2 zombies within blast radius should be hit');
  assert.ok(zombies[0].hp < 80, `Zombie close to barrel took heavy damage (remaining HP: ${zombies[0].hp})`);
  assert.ok(zombies[1].hp < 150 && zombies[1].hp > zombies[0].hp, 'Damage falls off smoothly with distance');
  assert.equal(zombies[2].hp, 200, 'Distant zombie took zero damage');

  // 2. Lingering Expanding Firewall Denial Zone
  assert.ok(detRes.firePool, 'Firewall denial zone must be instantiated');
  assert.ok(detRes.firePool.radius >= 0.6, 'Fire pool has valid initial radius');
  assert.ok(detRes.firePool.duration >= 6.0, 'Fire pool must linger as an area denial zone');

  // 3. Bug Fix 1: Dynamic Collider Deactivation
  assert.ok(detRes.colliderDeactivated, 'Barrel collider must be deactivated on detonation');
  assert.equal(barrel.collider.active, false, 'Collider active property must be false to eliminate collision hitches');
  assert.equal(barrel.active, false, 'Barrel active property must be false');

  // 4. Bug Fix 1: Debris Decay Lifecycle
  assert.ok(detRes.debris, 'Debris object must be created with decay timer');
  assert.equal(detRes.debris.life, 5.0, 'Debris must decay over 5.0 seconds');
  const debrisList = [detRes.debris];

  // Update debris at dt = 2.5s (halfway)
  updateBarrelDebris(debrisList, 2.5);
  assert.equal(debrisList.length, 1, 'Debris is still decaying halfway through');
  assert.equal(detRes.debris.life, 2.5, 'Debris life decremented accurately');

  // Update debris past 5.0s
  updateBarrelDebris(debrisList, 3.0);
  assert.equal(debrisList.length, 0, 'Debris must be completely cleared from the active list after 5s');
});

test('Day 16: Downed electrical power lines & transformer boxes drop live cable, electrify puddle, apply shock DoT and 3.5s paralysis', () => {
  const polePos = new THREE.Vector3(12, 5.2, -30);
  const transformer = createTransformerBox(polePos);
  assert.equal(transformer.alive, true, 'Transformer starts operational');
  assert.equal(transformer.hp, 25, 'Transformer starts with 25 HP');

  // Street puddles
  const puddles = [
    {
      id: 'puddle_near',
      pos: new THREE.Vector3(13, 0.022, -29), // ~1.4m away from transformer pole
      radius: 2.2,
      electrified: false,
      active: true,
    },
    {
      id: 'puddle_far',
      pos: new THREE.Vector3(50, 0.022, 50), // 70m away
      radius: 2.2,
      electrified: false,
      active: true,
    },
  ];

  let transformerExplosionAudio = false;
  let electricShockAudio = false;
  const ctx = {
    audio: {
      transformerExplode: () => { transformerExplosionAudio = true; },
      electricShock: () => { electricShockAudio = true; },
    },
    spawnParticles: () => {},
  };

  // 1. Shoot and rupture transformer box
  const ruptured = damageTransformerBox(transformer, 30, ctx, puddles);
  assert.ok(ruptured, 'Transformer box ruptured from ballistic damage');
  assert.equal(transformer.alive, false, 'Transformer marked offline');
  assert.equal(transformer.fallen, true, 'Power pole marked fallen');
  assert.ok(transformerExplosionAudio, 'Transformer overload explosion audio triggered');

  // 2. High-voltage cable drops to pavement
  assert.ok(transformer.wireGrounded, 'Live cable marked grounded');
  assert.ok(transformer.wireEndPos.y <= 0.05, `Cable must drop to ground level (got y: ${transformer.wireEndPos.y})`);

  // 3. Nearest puddle is electrified
  assert.equal(transformer.connectedPuddle.id, 'puddle_near', 'Nearest puddle was identified and connected');
  assert.equal(puddles[0].electrified, true, 'Nearest puddle must become electrified');
  assert.equal(puddles[0].duration, 8.0, 'Electrified puddle lasts 8.0 seconds');
  assert.equal(puddles[1].electrified, false, 'Distant puddle remains unaffected');

  // 4. Zombie enters electrified puddle -> shock DoT & 3.5s paralysis
  const stunnedZombie = {
    alive: true,
    pos: new THREE.Vector3(13.2, 0, -29.1), // inside puddle_near
    hp: 100,
    stunTimer: 0,
    staggerTimer: 0,
    takeDamage(amount) { this.hp -= amount; },
  };

  const dt = 0.5;
  updateElectrifiedPuddle(puddles[0], dt, null, [stunnedZombie], ctx);

  assert.ok(stunnedZombie.hp < 100, `Zombie must take shock damage (remaining HP: ${stunnedZombie.hp})`);
  assert.equal(stunnedZombie.stunTimer, 3.5, 'Zombie must be paralyzed/stunned in place for 3.5 seconds');
  assert.equal(stunnedZombie.staggerTimer, 3.5, 'Zombie stagger must match 3.5s stun duration');

  // 5. Player enters puddle -> shock DoT & audio feedback
  const player = {
    pos: new THREE.Vector3(13.1, 0, -29.0),
    health: 100,
    inElectrifiedWater: false,
  };
  updateElectrifiedPuddle(puddles[0], dt, player, [], ctx);
  assert.ok(player.inElectrifiedWater, 'Player flagged inside electrified water');
  assert.ok(player.health < 100, 'Player takes shock DoT');
  assert.ok(electricShockAudio, 'High-voltage electric shock audio feedback played');
});

test('Day 16: Throwable propane tank handles [E] pickup, ballistic arc physics, midair swept CCD intercept, and 260 dmg airburst', () => {
  assert.equal(HAZARD_CONFIG.propaneTank.peakDamage, 260, 'Propane tank peak damage must be 260 as per Day 16 spec');
  assert.equal(HAZARD_CONFIG.propaneTank.blastRadius, 6.5, 'Propane tank blast radius must be 6.5m as per Day 16 spec');

  const tank = createPropaneTank(new THREE.Vector3(5, 0.32, 10));
  assert.equal(tank.active, true, 'Propane tank starts active');
  assert.equal(tank.carried, false, 'Propane tank starts on the ground');

  const player = {
    pos: new THREE.Vector3(5.5, 0, 10.2), // 0.53m away
    carryingPropaneTank: null,
  };

  // 1. Pickup with [E]
  const pickedUp = pickupPropaneTank(tank, player);
  assert.ok(pickedUp, 'Player within range can pick up propane tank');
  assert.equal(tank.carried, true, 'Tank flagged as carried');
  assert.equal(player.carryingPropaneTank, tank, 'Player assigned carried tank');

  // 2. Ballistic Throw
  const throwOrigin = new THREE.Vector3(5.5, 1.6, 10.2);
  const aimDir = new THREE.Vector3(0, 0.2, 1.0).normalize();
  throwPropaneTank(tank, throwOrigin, aimDir, { throwSpeed: 17.0, upwardSpeed: 3.8 });

  assert.equal(tank.carried, false, 'Tank no longer carried');
  assert.equal(tank.inFlight, true, 'Tank is flying through the air');
  assert.ok(tank.vel.y > 0, `Upward velocity applied for ballistic arc (vel.y: ${tank.vel.y})`);

  // 3. Step physics CCD in midair
  const dt = 0.1;
  const initialY = tank.pos.y;
  stepPropaneTankCCD(tank, dt, []);
  assert.ok(tank.pos.z > 10.2, 'Tank moved forward in throw direction');
  assert.ok(tank.inFlight, 'Tank is still in midair flight');

  // 4. Midair Skeet Shoot & Concussive Airburst Detonation (260 damage, 6.5m radius)
  const zombies = [
    {
      alive: true,
      pos: new THREE.Vector3(tank.pos.x + 1.5, 0, tank.pos.z + 1.0), // within 1.8m
      hp: 300,
      staggerTimer: 0,
      takeDamage(amount) { this.hp -= amount; if (this.hp <= 0) this.alive = false; },
    },
    {
      alive: true,
      pos: new THREE.Vector3(tank.pos.x + 5.0, 0, tank.pos.z), // 5.0m away (near edge of 6.5m radius)
      hp: 300,
      staggerTimer: 0,
      takeDamage(amount) { this.hp -= amount; if (this.hp <= 0) this.alive = false; },
    },
    {
      alive: true,
      pos: new THREE.Vector3(tank.pos.x + 12.0, 0, tank.pos.z), // 12m away (out of range)
      hp: 300,
      staggerTimer: 0,
      takeDamage(amount) { this.hp -= amount; if (this.hp <= 0) this.alive = false; },
    },
  ];

  let propaneAudioPlayed = false;
  let shakeApplied = false;
  const ctx = {
    audio: { propaneExplosion: () => { propaneAudioPlayed = true; } },
    shake: () => { shakeApplied = true; },
    spawnParticles: () => {},
  };

  const burstRes = detonatePropaneTank(tank, zombies, null, [], ctx);

  assert.ok(burstRes.detonated, 'Midair propane tank airburst detonated');
  assert.ok(propaneAudioPlayed, 'Heavy concussive propane explosion audio triggered');
  assert.ok(shakeApplied, 'Heavy screen shake applied from 260 dmg shockwave');
  assert.equal(burstRes.peakDamage, 260, 'Detonation deals 260 peak damage');
  assert.equal(burstRes.blastRadius, 6.5, 'Detonation covers 6.5m radius');
  assert.equal(burstRes.zombiesHit, 2, 'Both zombies within 6.5m radius took damage');

  // Close zombie took devastating concussive damage (> 160 dmg)
  assert.ok(zombies[0].hp < 150, `Close zombie took massive damage (remaining HP: ${zombies[0].hp})`);
  assert.ok(zombies[0].staggerTimer >= 1.8, 'Direct airburst stagger applied');
  assert.ok(zombies[1].hp < 300 && zombies[1].hp > zombies[0].hp, 'Outer zombie took falloff damage');
  assert.equal(zombies[2].hp, 300, 'Distant zombie took zero damage');
  assert.equal(tank.active, false, 'Propane tank deactivated post-explosion');
});

test('Day 16: Bug Fix 2 - Electrical sparks strictly anchor to fallen wire/transformer geometry rather than floating in midair', () => {
  const polePos = new THREE.Vector3(20, 6.2, 40);
  const transformer = createTransformerBox(polePos);

  // 1. Before falling: sparks originate at pole top (6.2m)
  const originBefore = getTransformerSparkOrigin(transformer);
  assert.equal(originBefore.x, 20);
  assert.equal(originBefore.y, 6.2);
  assert.equal(originBefore.z, 40);

  // 2. Transformer is destroyed and drops live power line
  damageTransformerBox(transformer, 50, { audio: { transformerExplode: () => {} } }, []);
  assert.equal(transformer.fallen, true, 'Transformer is fallen');
  assert.equal(transformer.wireGrounded, true, 'Wire is grounded');

  // 3. Bug Fix 2 verification: spark emitter MUST anchor strictly to fallen pavement geometry
  const originAfter = getTransformerSparkOrigin(transformer);
  assert.ok(originAfter.y <= 0.05, `Spark origin must be grounded at pavement level (got y: ${originAfter.y})`);
  assert.notEqual(originAfter.y, 6.2, 'Spark origin must NOT float in midair at 6.2m after pole falls');
});
