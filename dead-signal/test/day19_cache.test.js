import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CACHE_CONFIG,
  isPositionBlockedByWall,
  findSafeSpawnPosition,
  getValidAttachmentDrop,
  createCache,
  updateCacheSearch,
  animateCacheOpening,
  CacheManager,
} from '../js/cache.js';

test('Day 19: Bug Fix 1 - Duplicate Weapon Attachment Prevention and Salvage Fallback', () => {
  const catalog = [
    { id: 'reddot', gun: 0, name: 'RED DOT', desc: 'Tighter sight picture' },
    { id: 'exttube', gun: 1, name: 'EXTENDED TUBE', desc: '+12 rounds per mag' },
    { id: 'choke', gun: 2, name: 'CHOKE', desc: '40% tighter spread' },
    { id: 'compensator', gun: 3, name: 'COMPENSATOR', desc: '35% less recoil' },
  ];

  // 1. Partial loadout: Gun 0 and Gun 2 already have attachments mounted
  const mountedPartial = ['reddot', null, 'choke', null];
  const drop1 = getValidAttachmentDrop(catalog, mountedPartial);

  assert.equal(drop1.fallback, false, 'Should not trigger fallback when unmounted guns exist');
  assert.ok(drop1.attachment, 'Must award an attachment');
  assert.ok(drop1.attachment.gun === 1 || drop1.attachment.gun === 3, 'Must only award for guns 1 or 3');
  assert.notEqual(drop1.attachment.id, 'reddot', 'Must not drop duplicate reddot');
  assert.notEqual(drop1.attachment.id, 'choke', 'Must not drop duplicate choke');

  // 2. Full loadout: All 4 attachments are already mounted on weapons
  const mountedFull = ['reddot', 'exttube', 'choke', 'compensator'];
  const dropFull = getValidAttachmentDrop(catalog, mountedFull);

  assert.equal(dropFull.fallback, true, 'Must trigger fallback when all attachments are mounted');
  assert.equal(dropFull.attachment, null, 'No attachment object awarded on full mount');
  assert.equal(dropFull.salvage, 50, 'Grants bonus +50 Salvage Parts on duplicate prevention');
  assert.equal(dropFull.credits, 100, 'Grants bonus +100 Credits on duplicate prevention');
  assert.equal(dropFull.reason, 'ALL_ATTACHMENTS_MOUNTED');
});

test('Day 19: Bug Fix 2 - Wall Collision Spawn Exclusion & Safe Clearance Placement', () => {
  // Define world colliders including solid buildings, concrete barriers, and penetrable wood props
  const colliders = [
    // Solid building AABB from x: [10, 25], z: [-20, -5]
    { minX: 10, maxX: 25, minZ: -20, maxZ: -5, penetrable: false, active: true },
    // Solid concrete barrier from x: [-15, -13], z: [0, 10]
    { minX: -15, maxX: -13, minZ: 0, maxZ: 10, penetrable: false, active: true },
    // Penetrable wooden crate from x: [0, 2], z: [0, 2] (does not block cache spawn)
    { minX: 0, maxX: 2, minZ: 0, maxZ: 2, penetrable: true, active: true },
  ];

  // 1. Point deep inside solid building (x: 18, z: -12) must be blocked
  const insideBuilding = { x: 18, z: -12 };
  assert.equal(isPositionBlockedByWall(insideBuilding, 0.8, colliders), true, 'Point inside building must be blocked');

  // 2. Point near building wall with insufficient clearance (x: 9.6, z: -12, distance to x=10 is 0.4 < radius 0.8)
  const clippingWall = { x: 9.6, z: -12 };
  assert.equal(isPositionBlockedByWall(clippingWall, 0.8, colliders), true, 'Clipping point within clearance radius must be blocked');

  // 3. Point inside penetrable crate must NOT be blocked by solid wall rules
  const insideWood = { x: 1, z: 1 };
  assert.equal(isPositionBlockedByWall(insideWood, 0.8, colliders), false, 'Penetrable prop should not hard-block spawn');

  // 4. Open ground (x: 0, z: -12) must be completely clear
  const openGround = { x: 0, z: -12 };
  assert.equal(isPositionBlockedByWall(openGround, 0.8, colliders), false, 'Open ground coordinates must be clear');

  // 5. findSafeSpawnPosition shifts blocked building candidate to guaranteed clear coordinates
  const safePos = findSafeSpawnPosition(insideBuilding, 1.2, colliders);
  assert.equal(isPositionBlockedByWall(safePos, 1.2, colliders), false, 'Safe spawn search must yield clear coords');
  assert.ok(safePos.x < 10 - 1.2 || safePos.x > 25 + 1.2 || safePos.z < -20 - 1.2 || safePos.z > -5 + 1.2,
    'Safe spawn position must be outside the building bounding box plus clearance radius');
});

test('Day 19: Interactive Search Mechanic - 2.0s Hold, Distance Cancellation & Opening Animation', () => {
  const cache = createCache(new THREE.Vector3(0, 0, 0), 'military_locker', {
    searchDuration: 2.0,
  });

  const doorGroup = new THREE.Group();
  cache.mesh = {
    userData: {
      door: doorGroup,
    },
  };

  let ratchetClicks = 0;
  let openedSound = 0;
  const mockAudio = {
    cacheSearch() { ratchetClicks++; },
    cacheOpen() { openedSound++; },
  };

  const playerPos = new THREE.Vector3(1.2, 0, 0); // 1.2m away (within 2.2m search radius)

  // 1. Approaching cache without holding [E] -> progress remains 0
  const tick1 = updateCacheSearch(cache, 0.5, playerPos, false, mockAudio);
  assert.equal(tick1.inRange, true, 'Player within 2.2m is in range');
  assert.equal(tick1.progress, 0, 'Progress does not advance without [E]');
  assert.equal(tick1.completed, false);

  // 2. Holding [E] for 1.0 second -> progress reaches ~0.50
  const tick2 = updateCacheSearch(cache, 1.0, playerPos, true, mockAudio);
  assert.equal(tick2.inRange, true);
  assert.ok(Math.abs(tick2.progress - 0.5) < 0.05, '1.0s of 2.0s search duration is ~50% progress');
  assert.ok(ratchetClicks >= 1, 'Ratcheting lock tumbler clicks emitted while holding [E]');
  assert.equal(cache.opened, false);

  // 3. Early release of [E] before completion immediately resets progress
  const tick3 = updateCacheSearch(cache, 0.1, playerPos, false, mockAudio);
  assert.equal(tick3.progress, 0, 'Releasing [E] resets progress immediately to 0');
  assert.equal(cache.searchProgress, 0);

  // 4. Holding [E] from 0 to full 2.0s completion
  updateCacheSearch(cache, 1.0, playerPos, true, mockAudio);
  const tickComplete = updateCacheSearch(cache, 1.1, playerPos, true, mockAudio);
  assert.equal(tickComplete.completed, true, 'Cache unlocks when searchProgress reaches 1.0');
  assert.equal(cache.opened, true, 'Cache marked as opened');
  assert.equal(openedSound, 1, 'Heavy latch unseat and open sound emitted');

  // 5. 3D Opening Animation updates door rotation
  cache.openAnim = 0.5;
  animateCacheOpening(cache);
  assert.ok(doorGroup.rotation.y < -0.5, 'Locker door swings open on hinge');

  cache.openAnim = 1.0;
  animateCacheOpening(cache);
  assert.ok(doorGroup.rotation.y <= -Math.PI * 0.45, 'Locker door opens fully (~86 degrees)');
});

test('Day 19: Supply Airdrop Caches - Mid-Wave Dispatch, Parachute Descent & Beacon Flare', () => {
  const scene = new THREE.Scene();
  let sirenPlayed = 0;
  let thudPlayed = 0;
  const mockAudio = {
    airdropSiren() { sirenPlayed++; },
    thud() { thudPlayed++; },
  };

  const mgr = new CacheManager(scene, mockAudio);

  // Mock airdrop crate model
  function buildMockAirdrop() {
    const g = new THREE.Group();
    const chute = new THREE.Group();
    const beaconLight = new THREE.PointLight(0xff3322, 1, 10);
    g.userData = { chute, beaconLight, lid: new THREE.Group() };
    return g;
  }

  // 1. Dispatch supply airdrop at intersection
  const targetIntersection = new THREE.Vector3(0, 0, -42);
  const airdrop = mgr.dispatchAirdrop(targetIntersection, [], buildMockAirdrop);

  assert.equal(sirenPlayed, 1, 'Emergency airdrop air raid siren triggered');
  assert.equal(airdrop.isAirdrop, true);
  assert.equal(airdrop.state, 'descending');
  assert.equal(airdrop.pos.y, CACHE_CONFIG.airdropStartHeight, 'Starts high in the sky (34m)');
  assert.ok(airdrop.mesh.userData.chute.visible !== false, 'Parachute canopy deployed during descent');

  // While descending, cache cannot be opened
  const searchEarly = updateCacheSearch(airdrop, 1.0, new THREE.Vector3(0, 0, -42), true, mockAudio);
  assert.equal(searchEarly.inRange, false, 'Descending airdrop cannot be searched in mid-air');

  // 2. Step physics: descent down to ground level
  const totalDropTime = CACHE_CONFIG.airdropStartHeight / CACHE_CONFIG.airdropDescentSpeed;
  mgr.update(totalDropTime + 0.1, { pos: new THREE.Vector3(50, 0, 50) }, false, {});

  assert.equal(airdrop.state, 'landed', 'Airdrop transitions to landed on ground contact');
  assert.equal(airdrop.pos.y, 0, 'Touchdown at ground height (y = 0)');
  assert.equal(thudPlayed, 1, 'Ground touchdown impact sound played');
  assert.equal(airdrop.mesh.userData.chute.visible, false, 'Parachute canopy collapsed on landing');
  assert.equal(airdrop.beaconActive, true, 'Active smoke/flare beacon activated for ground navigation');
});

test('Day 19: Salvage Parts Secondary Currency & Economy Payout Integration', () => {
  const scene = new THREE.Scene();
  let salvageAudioCount = 0;
  const mockAudio = {
    salvagePickup() { salvageAudioCount++; },
    cacheOpen() {},
  };

  const mgr = new CacheManager(scene, mockAudio);

  const player = {
    pos: new THREE.Vector3(0, 0, 0),
    salvage: 0,
  };
  const game = {
    credits: 100,
    salvageParts: 0,
    salvageEarned: 0,
  };
  const ammo = {
    attachment: [null, null, null, null],
    reserve: [Infinity, 50, 10, 15],
  };
  const WEAPONS = [
    { reserveMax: Infinity },
    { reserveMax: 224 },
    { reserveMax: 48 },
    { reserveMax: 70 },
  ];
  const ATTACHMENTS = [
    { id: 'reddot', gun: 0, name: 'RED DOT', desc: 'Sight' },
    { id: 'exttube', gun: 1, name: 'EXTENDED TUBE', desc: 'Mag' },
  ];

  let bannerShown = false;
  let hudUpdated = false;

  const ctx = {
    game,
    ammo,
    WEAPONS,
    ATTACHMENTS,
    showBanner() { bannerShown = true; },
    showHint() {},
    updateAmmoHud() {},
    updateEconomyHud() { hudUpdated = true; },
  };

  // 1. Regular military locker payout
  const locker = mgr.addCache(new THREE.Vector3(0, 0, 0), 'military_locker');
  mgr.payoutCache(locker, player, ctx);

  assert.ok(player.salvage >= CACHE_CONFIG.salvageDropMin, 'Player receives at least min salvage parts');
  assert.ok(player.salvage <= CACHE_CONFIG.salvageDropMax, 'Player receives at most max salvage parts');
  assert.equal(game.salvageParts, player.salvage, 'game.salvageParts synced with player currency');
  assert.equal(salvageAudioCount, 1, 'Metallic gear/tool salvage audio played on pickup');
  assert.equal(hudUpdated, true, 'updateEconomyHud invoked on salvage award');

  // 2. High-value Airdrop Crate payout
  const playerSalvageBeforeAirdrop = player.salvage;
  const airdrop = mgr.addCache(new THREE.Vector3(10, 0, 10), 'airdrop_cache');
  mgr.payoutCache(airdrop, player, ctx);

  const airdropPartsGained = player.salvage - playerSalvageBeforeAirdrop;
  assert.ok(airdropPartsGained >= CACHE_CONFIG.airdropSalvageMin, 'Airdrop awards high-tier salvage parts (>= 50)');
  assert.ok(airdropPartsGained <= CACHE_CONFIG.airdropSalvageMax + 50, 'Airdrop awards high-tier salvage');
  assert.ok(ammo.reserve[1] > 50, 'Heavy ammo reserves replenished by airdrop supplies');
});
