import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  TRAP_CONFIG,
  createClaymore,
  updateClaymore,
  detonateClaymore,
  createSentryTurret,
  updateSentryTurret,
  createBarbedWire,
  updateBarbedWire,
  TrapManager,
} from '../js/traps.js';
import { SHOP_ITEMS, SHOP_SECTIONS } from '../js/shop.js';

test('Day 17: Claymore Tripmine arming, directional 220 damage, 60-degree cone, and Bug 1 Friendly Safety IFF fix', () => {
  assert.equal(TRAP_CONFIG.claymore.damage, 220, 'Claymore peak forward damage must be 220 as per Day 17 spec');
  assert.equal(TRAP_CONFIG.claymore.blastRange, 4.5, 'Claymore blast range must be 4.5m');
  assert.equal(TRAP_CONFIG.claymore.triggerAngle, Math.PI / 3, 'Claymore detection cone must be 60 degrees (PI/3)');

  // Mine facing -Z (yaw = 0)
  const minePos = new THREE.Vector3(0, 0, 0);
  const mine = createClaymore(minePos, 0, { armDelay: 0.5 });
  assert.equal(mine.armed, false, 'Mine starts unarmed during deployment delay');

  const player = {
    pos: new THREE.Vector3(0, 0, -2.0), // Standing directly in front of the tripwire
    health: 100,
  };

  const zombieBehind = {
    alive: true,
    pos: new THREE.Vector3(0, 0, 3.0), // Behind the mine (+Z)
    hp: 200,
    takeDamage(amt) { this.hp -= amt; if (this.hp <= 0) this.alive = false; },
  };

  const zombieInFront = {
    alive: true,
    pos: new THREE.Vector3(0, 0, -2.5), // In front inside 60-deg cone (-Z)
    hp: 300,
    takeDamage(amt) { this.hp -= amt; if (this.hp <= 0) this.alive = false; },
  };

  // 1. Arming sequence
  updateClaymore(mine, 0.6, [zombieBehind], player, []);
  assert.equal(mine.armed, true, 'Mine arms after armDelay has elapsed');
  assert.equal(mine.detonated, false, 'Mine should not detonate on zombies behind it');

  // 2. Bug Fix 1: Friendly Safety / IFF discrimination
  // Player steps right through the laser tripwire at (0, 0, -2.0)
  const updateResPlayerOnly = updateClaymore(mine, 0.1, [], player, []);
  assert.equal(mine.detonated, false, 'BUG FIX 1: Claymore must NEVER detonate on player footsteps');
  assert.equal(updateResPlayerOnly, null, 'No detonation triggered by player');

  // 3. Detonation on hostile infected entity
  let audioPlayed = false;
  let shakeTriggered = false;
  const mockCtx = {
    audio: {
      claymoreDetonate: () => { audioPlayed = true; },
    },
    shake: () => { shakeTriggered = true; },
  };

  const updateResZombie = updateClaymore(mine, 0.1, [zombieInFront, zombieBehind], player, [], mockCtx);
  assert.notEqual(updateResZombie, null, 'Mine should detonate when zombie trips laser');
  assert.equal(mine.detonated, true, 'Mine marked as detonated');
  assert.equal(mine.active, false, 'Mine deactivated after detonation');
  assert.equal(audioPlayed, true, 'Procedural claymore detonation audio fired');
  assert.equal(shakeTriggered, true, 'Tactile screen trauma triggered');

  // Verify damage cone
  assert.ok(zombieInFront.hp < 300, 'Zombie in front cone took heavy damage');
  assert.equal(zombieBehind.hp, 200, 'Zombie behind mine took zero forward blast damage');
});

test('Day 17: Deployable Sentry Turret 150-round ammo tracking, rapid 10 rps cadence, dry fire, and Bug 2 wall occlusion check', () => {
  assert.equal(TRAP_CONFIG.sentry.maxAmmo, 150, 'Sentry must hold 150 rounds of 9mm ammunition');
  assert.equal(TRAP_CONFIG.sentry.damagePerRound, 18, 'Sentry deals 18 damage per round');
  assert.equal(TRAP_CONFIG.sentry.fireRate, 0.1, 'Sentry fires at 10 rounds/sec (0.1s interval)');
  assert.equal(TRAP_CONFIG.sentry.range, 18, 'Sentry acquisition range is 18m');
  assert.equal(TRAP_CONFIG.sentry.trackingArc, Math.PI / 2, 'Sentry scan arc is 90 degrees (+-45 deg)');

  // Sentry facing -Z (yaw = 0)
  const sentryPos = new THREE.Vector3(0, 0, 0);
  const sentry = createSentryTurret(sentryPos, 0, { armDelay: 0.2, ammo: 150 });

  const zombieBehindWall = {
    alive: true,
    pos: new THREE.Vector3(-2.0, 0, -8.0),
    hp: 200,
    takeDamage(amt) { this.hp -= amt; },
  };

  // Solid left-flank wall between sentry at Z=0 and zombie at (-2, 0, -8)
  const solidWallCollider = {
    minX: -4.0,
    maxX: -0.5,
    minZ: -4.5,
    maxZ: -3.5,
    height: 3.0,
    penetrable: false, // Solid impassable barrier
  };

  // Arm sentry
  updateSentryTurret(sentry, 0.3, [zombieBehindWall], [solidWallCollider]);
  assert.equal(sentry.armed, true, 'Sentry armed after armDelay');

  // Bug Fix 2: Sentry MUST NOT shoot through solid closed walls
  const wallShot = updateSentryTurret(sentry, 0.15, [zombieBehindWall], [solidWallCollider]);
  assert.equal(wallShot, null, 'BUG FIX 2: Sentry must not acquire or fire at targets behind solid walls');
  assert.equal(zombieBehindWall.hp, 200, 'Zombie behind solid wall took no damage');
  assert.equal(sentry.ammo, 150, 'No ammunition expended when line of sight is obstructed');

  // Clear line of sight target on open right corridor
  const openZombie = {
    alive: true,
    pos: new THREE.Vector3(2.0, 0, -6.0), // In front, clear LOS unobstructed by left wall
    hp: 200,
    takeDamage(amt) { this.hp -= amt; },
  };

  let fireAudioCalls = 0;
  let tracerCount = 0;
  const sentryCtx = {
    audio: {
      sentryFire: () => { fireAudioCalls++; },
      sentryDry: () => {},
    },
    spawnTracer: () => { tracerCount++; },
  };

  // Fire 1 round
  const shot1 = updateSentryTurret(sentry, 0.15, [openZombie], [solidWallCollider], sentryCtx);
  assert.notEqual(shot1, null, 'Sentry successfully fired at open target');
  assert.equal(shot1.fired, true);
  assert.equal(sentry.ammo, 149, 'Ammo decremented by 1');
  assert.equal(openZombie.hp, 200 - 18, 'Zombie took 18 damage');
  assert.equal(fireAudioCalls, 1, 'Audio sentryFire triggered');
  assert.equal(tracerCount, 1, 'Tracer generated from muzzle to target');

  // Test ammo depletion and dry click
  sentry.ammo = 1;
  let dryAudioCalled = false;
  sentryCtx.audio.sentryDry = () => { dryAudioCalled = true; };

  // Fire last round
  updateSentryTurret(sentry, 0.15, [openZombie], [], sentryCtx);
  assert.equal(sentry.ammo, 0, 'Ammo completely depleted');

  // Next tick when dry
  updateSentryTurret(sentry, 0.15, [openZombie], [], sentryCtx);
  assert.equal(dryAudioCalled, true, 'Dry fire audio clicks when ammo is 0');
  assert.equal(sentry.active, false, 'Sentry deactivates when depleted');
});

test('Day 17: Barbed Wire Coil 70% movement slow, 24 DPS flesh shredding, and durability degradation', () => {
  assert.equal(TRAP_CONFIG.barbedWire.slowFactor, 0.30, 'Barbed wire slows by 70%, leaving 30% speed (0.30 factor)');
  assert.equal(TRAP_CONFIG.barbedWire.dps, 24, 'Barbed wire deals 24 DPS flesh shredding damage');
  assert.equal(TRAP_CONFIG.barbedWire.width, 2.2, 'Barbed wire obstacle width is 2.2m');

  const wirePos = new THREE.Vector3(5, 0, 5);
  const wire = createBarbedWire(wirePos, 0, { hp: 50, degradeRate: 20 });

  const trappedZombie = {
    alive: true,
    pos: new THREE.Vector3(5.2, 0, 5.1), // Inside wire radius
    hp: 100,
    hazardSpeedMul: 1.0,
    takeDamage(amt) { this.hp -= amt; },
  };

  const distantZombie = {
    alive: true,
    pos: new THREE.Vector3(15.0, 0, 15.0), // Outside
    hp: 100,
    hazardSpeedMul: 1.0,
    takeDamage(amt) { this.hp -= amt; },
  };

  let bloodParticles = 0;
  let snagAudioPlayed = false;
  const wireCtx = {
    spawnParticles: () => { bloodParticles++; },
    audio: {
      barbedWireSnag: () => { snagAudioPlayed = true; },
    },
  };

  // Update 0.5s inside wire
  const res = updateBarbedWire(wire, 0.5, [trappedZombie, distantZombie], wireCtx);
  assert.equal(res.contact, true, 'Contact detected with infected entity');
  assert.equal(trappedZombie.hazardSpeedMul, 0.30, 'Zombie speed reduced by 70% (hazardSpeedMul = 0.30)');
  assert.equal(distantZombie.hazardSpeedMul, 1.0, 'Distant zombie speed unaffected');
  assert.equal(trappedZombie.hp, 100 - (24 * 0.5), 'Zombie took 12 damage over 0.5s (24 DPS)');
  assert.ok(bloodParticles > 0, 'Blood particles spawned on razor wire flesh snags');
  assert.equal(snagAudioPlayed, true, 'Wire snag twang audio triggered');

  // Verify wire degradation under horde pressure
  assert.equal(wire.hp, 50 - (20 * 0.5), 'Wire durability degraded by 10 points');

  // Degrade wire completely
  const breakRes = updateBarbedWire(wire, 2.5, [trappedZombie], wireCtx);
  assert.equal(breakRes.broken, true, 'Wire coil broken when durability hits 0');
  assert.equal(wire.active, false, 'Wire deactivated when broken');
});

test('Day 17: Supply Depot catalog DEFENSE GEAR section, pricing, and TrapManager orchestration', () => {
  assert.ok(SHOP_SECTIONS.includes('DEFENSE GEAR'), 'Shop must include DEFENSE GEAR section');

  const claymoreItem = SHOP_ITEMS.find((it) => it.id === 'claymore');
  const sentryItem = SHOP_ITEMS.find((it) => it.id === 'sentry');
  const barbedWireItem = SHOP_ITEMS.find((it) => it.id === 'barbedwire');

  assert.ok(claymoreItem, 'Shop includes claymore');
  assert.equal(claymoreItem.baseCost, 75, 'Claymore cost is 75 CR');
  assert.equal(claymoreItem.section, 'DEFENSE GEAR');

  assert.ok(sentryItem, 'Shop includes sentry');
  assert.equal(sentryItem.baseCost, 220, 'Sentry cost is 220 CR');
  assert.equal(sentryItem.section, 'DEFENSE GEAR');

  assert.ok(barbedWireItem, 'Shop includes barbedwire');
  assert.equal(barbedWireItem.baseCost, 45, 'Barbed wire cost is 45 CR');
  assert.equal(barbedWireItem.section, 'DEFENSE GEAR');

  // TrapManager verification
  const manager = new TrapManager();
  const c = manager.deployClaymore(new THREE.Vector3(0, 0, 0), 0);
  const s = manager.deploySentry(new THREE.Vector3(2, 0, 0), 0);
  const w = manager.deployBarbedWire(new THREE.Vector3(4, 0, 0), 0);

  assert.equal(manager.claymores.length, 1);
  assert.equal(manager.sentries.length, 1);
  assert.equal(manager.barbedWires.length, 1);

  manager.reset();
  assert.equal(manager.claymores.length, 0);
  assert.equal(manager.sentries.length, 0);
  assert.equal(manager.barbedWires.length, 0);
});
