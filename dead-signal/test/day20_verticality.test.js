import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  VERTICALITY_CONFIG,
  getWalkableFloorHeight,
  isRooftopEdge,
  createLadder,
  updateLadderClimbing,
  createZipline,
  updateZiplineRider,
  VerticalityManager,
} from '../js/verticality.js';
import { resolveCircle } from '../js/world.js';
import { NavGrid } from '../js/nav.js';

test('Day 20: Bug Fix 1 - Exterior Fire Escape Camera Floor Fall Prevention & Platform Snapping', () => {
  // Define platform surfaces: Catwalk Snipers' Nest (Y = 8.5m) and Bunker Roof (Y = 3.8m)
  const platforms = [
    { minX: 12.0, maxX: 16.0, minZ: -20.0, maxZ: -14.0, floorY: 8.5, active: true },
    { minX: -5.0, maxX: 5.0, minZ: -75.0, maxZ: -65.0, floorY: 3.8, active: true },
  ];

  // 1. Player positioned in air above catwalk (x: 14, z: -17, y: 8.6)
  const catwalkPos = { x: 14.0, y: 8.6, z: -17.0 };
  const catwalkFloor = getWalkableFloorHeight(catwalkPos, platforms, 0);
  assert.equal(catwalkFloor, 8.5, 'Walkable floor height must return catwalk elevation (8.5m), not ground (0)');

  // 2. Player standing on Bunker Roof (x: 0, z: -70, y: 3.8)
  const bunkerPos = { x: 0, y: 3.8, z: -70.0 };
  const bunkerFloor = getWalkableFloorHeight(bunkerPos, platforms, 0);
  assert.equal(bunkerFloor, 3.8, 'Walkable floor height must return bunker roof elevation (3.8m)');

  // 3. Player at street level away from elevated platforms (x: 0, z: 0, y: 0)
  const streetPos = { x: 0, y: 0, z: 0 };
  const streetFloor = getWalkableFloorHeight(streetPos, platforms, 0);
  assert.equal(streetFloor, 0, 'Street level player must default to ground elevation (0)');

  // 4. resolveCircle collider height bypass:
  // When player is on top of obstacle (pos.y >= c.height - 0.15), collider must NOT push player horizontally
  const elevatedBuildingCollider = [
    { minX: 12.0, maxX: 16.0, minZ: -20.0, maxZ: -14.0, height: 8.5, active: true },
  ];
  const elevatedPlayerPos = { x: 13.0, y: 8.5, z: -17.0 };
  const originalX = elevatedPlayerPos.x;
  const originalZ = elevatedPlayerPos.z;
  resolveCircle(elevatedBuildingCollider, elevatedPlayerPos, 0.4);

  assert.equal(elevatedPlayerPos.x, originalX, 'Player standing on elevated roof must not be pushed horizontally by collider');
  assert.equal(elevatedPlayerPos.z, originalZ, 'Player standing on elevated roof must not be pushed horizontally by collider');

  // Ground level player (y: 0) colliding with building must be pushed out
  const groundPlayerPos = { x: 12.1, y: 0, z: -17.0 };
  resolveCircle(elevatedBuildingCollider, groundPlayerPos, 0.4);
  assert.notEqual(groundPlayerPos.x, 12.1, 'Ground player colliding with building wall must be pushed outward');
});

test('Day 20: Bug Fix 2 - NavGrid Rooftop Edge Walkable Ground Exclusion & Drop Masking', () => {
  // Elevated building roof without safety railing (8.0m high)
  const unprotectedRoof = [
    { minX: 10.0, maxX: 30.0, minZ: 10.0, maxZ: 30.0, floorY: 8.0, hasSafetyRail: false },
  ];

  // 1. Coordinate directly on outer ledge perimeter (< 0.8m margin)
  const onOuterLedge = isRooftopEdge(10.3, 20.0, unprotectedRoof, 0.8);
  assert.equal(onOuterLedge, true, 'Outer rooftop perimeter within 0.8m margin must be flagged as dangerous drop');

  // 2. Coordinate safely inside the rooftop interior (> 0.8m margin)
  const inRoofCenter = isRooftopEdge(20.0, 20.0, unprotectedRoof, 0.8);
  assert.equal(inRoofCenter, false, 'Interior of rooftop must be considered safe walkable ground');

  // 3. Catwalk with safety railing installed (hasSafetyRail = true)
  const protectedCatwalk = [
    { minX: 10.0, maxX: 30.0, minZ: 10.0, maxZ: 30.0, floorY: 8.5, hasSafetyRail: true },
  ];
  const onRailingEdge = isRooftopEdge(10.3, 20.0, protectedCatwalk, 0.8);
  assert.equal(onRailingEdge, false, 'Catwalks with safety railings must not flag edges as drops');

  // 4. Ground-level platform (< 1.8m ledgeDropThreshold)
  const groundCurb = [
    { minX: 10.0, maxX: 30.0, minZ: 10.0, maxZ: 30.0, floorY: 0.5, hasSafetyRail: false },
  ];
  const onCurbEdge = isRooftopEdge(10.3, 20.0, groundCurb, 0.8);
  assert.equal(onCurbEdge, false, 'Ground platforms (<1.8m) must not be flagged as rooftop drops');

  // 5. NavGrid integration: NavGrid masks rooftop drop edges from zombie pathfinding
  const testColliders = [];
  const testNav = new NavGrid(testColliders, 2, 40, 36, unprotectedRoof);
  // Cell near (11.0, 20.0) is near edge minX = 10.0
  const edgeCellI = testNav.cellOf(10.4);
  const edgeCellJ = testNav.cellOf(20.0);
  const isCellBlocked = testNav.blocked[edgeCellJ * testNav.n + edgeCellI];
  assert.equal(isCellBlocked, 1, 'NavGrid must mark unprotected rooftop ledge cells as blocked');
});

test('Day 20: Climbable Exterior Fire Escape Ladder Interaction & Landing Exit', () => {
  const ladder = createLadder({
    id: 'test_ladder_1',
    x: 10.0,
    baseY: 0,
    z: 5.0,
    height: 8.5,
    platformHeight: 8.5,
    exitPos: new THREE.Vector3(11.2, 8.5, 5.0),
  });

  const player = {
    pos: new THREE.Vector3(10.2, 0, 5.1),
    vel: new THREE.Vector3(0, 0, 0),
    climbing: false,
    grounded: true,
  };

  let climbAudioPlayed = false;
  const mockAudio = {
    ladderClimb() { climbAudioPlayed = true; },
  };

  // 1. Proximity detection: Player is within 1.4m interaction radius
  let res = updateLadderClimbing(ladder, player, false, false, 0.016, mockAudio);
  assert.equal(res.inRange, true, 'Player should be in range of ladder');
  assert.equal(player.climbing, false, 'Player should not be climbing without up/down input');

  // 2. Grabbing and ascending ladder (pressing W / wantsUp = true)
  res = updateLadderClimbing(ladder, player, true, false, 0.5, mockAudio);
  assert.equal(player.climbing, true, 'Player should start climbing on input');
  assert.equal(player.climbingLadderId, ladder.id);
  assert.ok(player.pos.y > 0, 'Player elevation must increase while ascending ladder');
  assert.equal(player.grounded, false, 'Player is airborne while on ladder');

  // 3. Audio trigger after consecutive rungs
  player.climbStepTimer = 0.35;
  updateLadderClimbing(ladder, player, true, false, 0.1, mockAudio);
  assert.equal(climbAudioPlayed, true, 'Ladder climb audio should trigger while moving on rungs');

  // 4. Reaching top landing: Player approaches top (pos.y = 8.35 >= ladder.topY - 0.25)
  player.pos.y = ladder.topY - 0.1;
  res = updateLadderClimbing(ladder, player, true, false, 0.05, mockAudio);

  assert.equal(res.reachedTop, true, 'Must trigger reachedTop on ladder summit');
  assert.equal(player.climbing, false, 'Player must dismount ladder onto landing');
  assert.equal(player.pos.y, ladder.platformHeight, 'Player pos.y must snap onto landing platform elevation');
  assert.equal(player.pos.x, ladder.exitPos.x, 'Player pos.x must snap onto landing platform exit coordinates');
  assert.equal(player.grounded, true, 'Player must be grounded upon stepping onto platform');
});

test('Day 20: Zipline Escape Wire High-Speed Traversal & Safe Ground Dismount', () => {
  const startPos = new THREE.Vector3(0, 8.0, 0);
  const endPos = new THREE.Vector3(20.0, 1.0, 0);
  const zipline = createZipline(startPos, endPos, { id: 'citadel_zipline', speed: 14.5 });

  const player = {
    pos: new THREE.Vector3(0.5, 8.0, 0.2),
    vel: new THREE.Vector3(0, 0, 0),
    onZipline: false,
    ziplineId: null,
    ziplineProgress: 0,
    grounded: true,
  };

  let loopAudioPlayed = false;
  const mockAudio = {
    ziplineLoop() { loopAudioPlayed = true; },
  };

  // 1. Mount range check: player near start anchor
  const mountCheck = updateZiplineRider(zipline, player, 0.016, mockAudio);
  assert.equal(mountCheck.canMount, true, 'Player near zipline anchor should be able to mount');

  // 2. Mount zipline
  player.onZipline = true;
  player.ziplineId = zipline.id;

  // 3. Traversal step (dt = 0.5s)
  const dt = 0.5;
  const rideRes = updateZiplineRider(zipline, player, dt, mockAudio);
  assert.equal(rideRes.riding, true, 'Player must be actively riding along zipline');
  assert.ok(player.ziplineProgress > 0, 'Zipline progress must advance');
  assert.ok(player.pos.x > startPos.x, 'Player X coordinate must progress toward target');
  assert.equal(player.grounded, false, 'Player must not be grounded while on wire');
  assert.equal(loopAudioPlayed, true, 'Zipline cable whir audio must trigger');

  // 4. Full descent to destination
  player.ziplineProgress = 0.99;
  const finishRes = updateZiplineRider(zipline, player, 0.1, mockAudio);
  assert.equal(finishRes.finished, true, 'Zipline run must finish upon reaching endPos');
  assert.equal(player.onZipline, false, 'Player must dismount upon landing');
  assert.equal(player.grounded, true, 'Player must be grounded upon landing');
  assert.equal(player.pos.x, endPos.x, 'Player X coordinate must equal end anchor X');
  assert.equal(player.pos.y, endPos.y, 'Player Y coordinate must equal end anchor Y');
  assert.ok(player.vel.x > 0, 'Player must receive forward landing momentum');
});

test('Day 20: Subway Station Underpass Subterranean Concourse & Manager World Integration', () => {
  const mockScene = {
    add(obj) { this.children.push(obj); },
    remove(obj) { const idx = this.children.indexOf(obj); if (idx >= 0) this.children.splice(idx, 1); },
    children: [],
  };

  const manager = new VerticalityManager(mockScene, null);
  const colliders = [];

  // Initialize all world expansions
  manager.initWorldExpansions(colliders, (x, z, w, d, h) => {
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      height: h,
    });
  });

  // 1. Verify platforms registration
  assert.ok(manager.platforms.length >= 3, 'Manager must register catwalk, citadel roof, and subway platforms');

  // 2. Verify subway platform underpass (elevation Y = -4.5m)
  const subwayPlat = manager.platforms.find((p) => p.isSubway);
  assert.ok(subwayPlat, 'Subway platform must be registered in platforms');
  assert.equal(subwayPlat.floorY, VERTICALITY_CONFIG.subwayFloorY);
  assert.equal(subwayPlat.floorY, -4.5, 'Subway elevation must be subterranean -4.5m');

  // 3. Test getWalkableFloorHeight inside subterranean subway concourse
  const subwayPlayerPos = { x: 5.0, y: -4.5, z: 60.0 };
  const subwayFloor = getWalkableFloorHeight(subwayPlayerPos, manager.platforms, 0);
  assert.equal(subwayFloor, -4.5, 'Player inside subway tunnel must have floor height of -4.5m');

  // 4. Verify ladder registration
  assert.ok(manager.ladders.length >= 2, 'Must register at least 2 climbable ladders (catwalk and citadel)');
  const catwalkLadder = manager.ladders.find((l) => l.platformHeight === VERTICALITY_CONFIG.catwalkHeight);
  assert.ok(catwalkLadder, 'Catwalk fire escape ladder must exist');
  assert.equal(catwalkLadder.height, 8.5);

  // 5. Verify zipline registration
  assert.ok(manager.ziplines.length >= 1, 'Must register Citadel to Central Avenue zipline escape wire');
  const mainZipline = manager.ziplines[0];
  assert.equal(mainZipline.speed, 14.5, 'Zipline speed must be 14.5 m/s');
});
