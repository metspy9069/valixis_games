// Dead Signal - Map Expansion: The Subway Underpass & Rooftops (Day 20)
// Implements:
// 1. Subway Station Entrance & Subterranean Corridor: Tiled pedestrian metro tunnel (Y = -4.5m) between avenue blocks.
// 2. Elevated Catwalks & Fire Escapes: Climbable vertical steel ladders leading to high-elevation sniper perches (Y = 8.5m).
// 3. Zipline Escape Wire: High-speed steel cable (14.5 m/s) from citadel roof down to central depot avenue.
// 4. Bug Fix 1: Exterior Fire Escape Camera Floor Fall Prevention (landing platform snapping and vertical bounds).
// 5. Bug Fix 2: NavGrid Rooftop Edge Walkable Ground Exclusion (height-aware ledge drop masking).

import * as THREE from 'three';

export const VERTICALITY_CONFIG = {
  ladderClimbSpeed: 3.8,      // Metres per second vertical climbing speed
  ladderInteractRadius: 1.4,  // Distance to mount or grab ladder
  ziplineSpeed: 14.5,         // High-speed zip descent traversal (m/s)
  subwayFloorY: -4.5,         // Subterranean concourse elevation
  subwayCeilingHeight: 3.6,
  catwalkHeight: 8.5,         // Catwalk snipers' nest elevation
  citadelRoofHeight: 3.8,     // Central bunker roof elevation
  overpassDeckHeight: 7.8,    // Highway overpass elevation
  fallDamageVelocity: 16.0,   // Velocity threshold for hard landing
  ledgeDropThreshold: 1.8,    // Height gap considered a sheer drop
};

/**
 * Bug Fix 1: Evaluates the exact walkable floor height at 2D/3D coordinates.
 * Prevents camera and player from falling through elevated fire escapes, catwalks, or roofs.
 *
 * @param {{x: number, y?: number, z: number}} pos Player / entity position
 * @param {Array<Object>} platforms Walkable elevated platforms & subway zones
 * @param {number} defaultGroundY Default ground level
 * @returns {number} Valid walkable surface elevation
 */
export function getWalkableFloorHeight(pos, platforms = [], defaultGroundY = 0) {
  const px = pos.x;
  const pz = pos.z;
  const py = pos.y !== undefined ? pos.y : defaultGroundY;

  // Surfaces may sit below the ground plane (the subway concourse and its
  // stairwell), so the search starts open-ended and falls back to the street
  // when nothing underneath is reachable.
  let highestFloor = -Infinity;

  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.active !== undefined && !p.active) continue;

    // AABB bounds check
    if (px >= p.minX && px <= p.maxX && pz >= p.minZ && pz <= p.maxZ) {
      if (p.isSubway) {
        // The tunnel is a floor only once you are down in it. Above street
        // level the road deck carries the player, so nobody falls through the
        // plaza into a sealed underpass. Inside, the concourse competes with
        // the stair platforms so the steps can lift the player back out.
        if (py <= -1.0) {
          const tunnelY = p.floorY !== undefined ? p.floorY : VERTICALITY_CONFIG.subwayFloorY;
          if (py >= tunnelY - 0.75 && tunnelY > highestFloor) highestFloor = tunnelY;
        }
        continue;
      }

      const surfaceY = p.floorY !== undefined ? p.floorY : (p.height || 0);

      // Entity is standing on or near the top of this platform
      if (py >= surfaceY - 0.75) {
        if (surfaceY > highestFloor) {
          highestFloor = surfaceY;
        }
      }
    }
  }

  return highestFloor === -Infinity ? defaultGroundY : highestFloor;
}

/**
 * Bug Fix 2: Verifies whether a 2D coordinate is on an unprotected rooftop ledge or sheer drop.
 * Prevents navgrid from treating 8m rooftop edges as walkable ground.
 *
 * @param {number} x Coordinate X
 * @param {number} z Coordinate Z
 * @param {Array<Object>} platforms Elevated platforms and roofs
 * @param {number} ledgeMargin Margin from physical boundary in metres
 * @returns {boolean} True if coordinate is within dangerous ledge drop zone
 */
export function isRooftopEdge(x, z, platforms = [], ledgeMargin = 0.8) {
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (!p || p.isSubway) continue;
    const height = p.floorY !== undefined ? p.floorY : (p.height || 0);
    if (height < VERTICALITY_CONFIG.ledgeDropThreshold) continue;

    // Check if point is inside the platform
    if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) {
      // Near any outer edge of the roof
      const distMinX = x - p.minX;
      const distMaxX = p.maxX - x;
      const distMinZ = z - p.minZ;
      const distMaxZ = p.maxZ - z;
      const minEdgeDist = Math.min(distMinX, distMaxX, distMinZ, distMaxZ);

      if (minEdgeDist < ledgeMargin) {
        // Check if there is an authorized ladder or bridge connection on this edge
        if (p.hasSafetyRail || p.ladderX !== undefined) {
          return false;
        }
        return true; // Unprotected rooftop ledge drop!
      }
    }
  }
  return false;
}

/**
 * Creates a climbable vertical fire escape ladder.
 */
export function createLadder(opts = {}) {
  const p = new THREE.Vector3(opts.x || 0, opts.baseY || 0, opts.z || 0);
  const height = opts.height || VERTICALITY_CONFIG.catwalkHeight;
  const topY = p.y + height;

  return {
    id: opts.id || 'ladder_' + Math.random().toString(36).slice(2, 8),
    pos: p,
    baseY: p.y,
    topY,
    height,
    facing: opts.facing || new THREE.Vector3(0, 0, 1),
    platformHeight: opts.platformHeight || topY,
    exitPos: opts.exitPos || new THREE.Vector3(p.x, topY, p.z + 0.9),
    mesh: opts.mesh || null,
  };
}

/**
 * Updates player climbing mechanics on a ladder.
 * Bug Fix 1: Smoothly steps player onto landing platform at the top, preventing floor drop.
 */
export function updateLadderClimbing(ladder, player, wantsUp, wantsDown, dt, audio = null) {
  const dist = Math.hypot(player.pos.x - ladder.pos.x, player.pos.z - ladder.pos.z);
  const inRange = dist <= VERTICALITY_CONFIG.ladderInteractRadius;

  if (!inRange) {
    if (player.climbingLadderId === ladder.id) {
      player.climbing = false;
      player.climbingLadderId = null;
    }
    return { inRange: false, climbing: false };
  }

  // Mount ladder if pressing up/down while near shaft
  if (!player.climbing && (wantsUp || wantsDown)) {
    player.climbing = true;
    player.climbingLadderId = ladder.id;
    player.vel.set(0, 0, 0);
  }

  if (player.climbing && player.climbingLadderId === ladder.id) {
    let climbDir = 0;
    if (wantsUp) climbDir += 1;
    if (wantsDown) climbDir -= 1;

    player.pos.y += climbDir * VERTICALITY_CONFIG.ladderClimbSpeed * dt;
    player.vel.set(0, 0, 0);
    player.grounded = false;

    // Audio cadence for climbing rungs
    if (climbDir !== 0) {
      player.climbStepTimer = (player.climbStepTimer || 0) + dt;
      if (player.climbStepTimer > 0.32) {
        player.climbStepTimer = 0;
        if (audio && typeof audio.ladderClimb === 'function') {
          audio.ladderClimb();
        }
      }
    }

    // Top exit transition onto elevated catwalk/fire escape landing
    if (player.pos.y >= ladder.topY - 0.25 && wantsUp) {
      player.pos.y = ladder.platformHeight;
      player.pos.x = ladder.exitPos.x;
      player.pos.z = ladder.exitPos.z;
      player.climbing = false;
      player.climbingLadderId = null;
      player.grounded = true;
      player.vel.set(0, 0, 0);
      return { inRange: true, climbing: false, reachedTop: true };
    }

    // Bottom exit transition onto ground
    if (player.pos.y <= ladder.baseY + 0.1 && wantsDown) {
      player.pos.y = ladder.baseY;
      player.climbing = false;
      player.climbingLadderId = null;
      player.grounded = true;
      player.vel.set(0, 0, 0);
      return { inRange: true, climbing: false, reachedBottom: true };
    }

    return { inRange: true, climbing: true, heightRatio: (player.pos.y - ladder.baseY) / ladder.height };
  }

  return { inRange: true, climbing: false };
}

/**
 * Creates a high-speed diagonal steel zipline cable.
 */
export function createZipline(startPos, endPos, opts = {}) {
  const p1 = new THREE.Vector3(startPos.x, startPos.y, startPos.z);
  const p2 = new THREE.Vector3(endPos.x, endPos.y, endPos.z);
  const cableVector = new THREE.Vector3().subVectors(p2, p1);
  const cableLength = cableVector.length();

  return {
    id: opts.id || 'zipline_' + Math.random().toString(36).slice(2, 8),
    startPos: p1,
    endPos: p2,
    cableVector,
    cableLength,
    direction: cableVector.clone().normalize(),
    speed: opts.speed || VERTICALITY_CONFIG.ziplineSpeed,
    interactRadius: 1.8,
    mesh: opts.mesh || null,
  };
}

/**
 * Updates player traversing a zipline cable.
 */
export function updateZiplineRider(zipline, player, dt, audio = null) {
  if (!player.onZipline || player.ziplineId !== zipline.id) {
    const distToStart = player.pos.distanceTo(zipline.startPos);
    const canMount = distToStart <= zipline.interactRadius && player.pos.y >= zipline.startPos.y - 1.2;
    return { canMount, riding: false, progress: 0 };
  }

  // Active riding
  player.ziplineProgress = (player.ziplineProgress || 0) + (zipline.speed / zipline.cableLength) * dt;
  const t = Math.min(1.0, player.ziplineProgress);

  // Linear trajectory interpolation with slight gravity sag
  const currentPos = new THREE.Vector3().lerpVectors(zipline.startPos, zipline.endPos, t);
  const sag = Math.sin(t * Math.PI) * 0.45;
  currentPos.y -= sag;

  player.pos.copy(currentPos);
  player.vel.copy(zipline.direction).multiplyScalar(zipline.speed);
  player.grounded = false;

  // Sound loop trigger
  if (audio && typeof audio.ziplineLoop === 'function') {
    audio.ziplineLoop();
  }

  // Reached destination dismount
  if (t >= 1.0) {
    player.onZipline = false;
    player.ziplineId = null;
    player.ziplineProgress = 0;
    player.grounded = true;
    player.pos.copy(zipline.endPos);
    // Forward momentum boost on landing
    player.vel.set(zipline.direction.x * 6.5, 0, zipline.direction.z * 6.5);
    return { canMount: false, riding: false, finished: true, progress: 1.0 };
  }

  return { canMount: false, riding: true, progress: t };
}

/**
 * Builds 3D mesh geometry for a climbable fire escape ladder.
 */
export function buildLadderModel(height = 8.5) {
  const g = new THREE.Group();
  const railMat = new THREE.MeshStandardMaterial({ color: 0x3a4245, roughness: 0.65, metalness: 0.7 });
  const rungMat = new THREE.MeshStandardMaterial({ color: 0x222628, roughness: 0.5, metalness: 0.85 });

  const halfH = height / 2;
  const width = 0.55;

  // Vertical side stringers
  for (const sx of [-width / 2, width / 2]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, height, 8), railMat);
    rail.position.set(sx, halfH, 0);
    rail.castShadow = true;
    g.add(rail);
  }

  // Horizontal rungs every 0.32m
  const rungCount = Math.floor(height / 0.32);
  for (let i = 1; i < rungCount; i++) {
    const ry = i * 0.32;
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, width, 6), rungMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0, ry, 0);
    g.add(rung);
  }

  return g;
}

/**
 * Builds 3D mesh geometry for the elevated catwalk snipers' nest.
 */
export function buildCatwalkModel(width = 3.6, depth = 6.4, height = 8.5) {
  const g = new THREE.Group();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x2c3336, roughness: 0.8, metalness: 0.6 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x1f2426, roughness: 0.7, metalness: 0.8 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x5a6366, roughness: 0.6, metalness: 0.5 });

  // Elevated floor grate
  const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, depth), floorMat);
  floor.position.set(0, height, 0);
  floor.receiveShadow = true;
  g.add(floor);

  // Structural I-beams supporting catwalk from below
  for (const sz of [-depth / 2 + 0.4, depth / 2 - 0.4]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, 0.35, 0.2), beamMat);
    beam.position.set(0, height - 0.22, sz);
    g.add(beam);
  }

  // Support steel pillar columns down to street
  for (const sx of [-width / 2 + 0.2, width / 2 - 0.2]) {
    for (const sz of [-depth / 2 + 0.3, depth / 2 - 0.3]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, height, 8), beamMat);
      col.position.set(sx, height / 2, sz);
      col.castShadow = true;
      g.add(col);
    }
  }

  // Safety railings (height 1.0m)
  for (const side of [-width / 2, width / 2]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, depth), railMat);
    r.position.set(side, height + 0.5, 0);
    g.add(r);
  }
  const backRail = new THREE.Mesh(new THREE.BoxGeometry(width, 1.0, 0.06), railMat);
  backRail.position.set(0, height + 0.5, -depth / 2);
  g.add(backRail);

  return g;
}

/**
 * Builds 3D mesh geometry for the Zipline steel cable and anchor pylons.
 */
export function buildZiplineModel(startPos, endPos) {
  const g = new THREE.Group();
  const cableMat = new THREE.MeshBasicMaterial({ color: 0xcccccc });
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0x24282a, roughness: 0.6, metalness: 0.8 });

  // High-tension steel cable line
  const lineGeo = new THREE.BufferGeometry().setFromPoints([startPos, endPos]);
  const cableLine = new THREE.Line(lineGeo, cableMat);
  g.add(cableLine);

  // Upper pylon anchor
  const pylonTop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.8, 8), pylonMat);
  pylonTop.position.set(startPos.x, startPos.y - 0.9, startPos.z);
  g.add(pylonTop);

  // Lower anchor post on ground
  const pylonBottom = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.4, 8), pylonMat);
  pylonBottom.position.set(endPos.x, endPos.y - 0.7, endPos.z);
  g.add(pylonBottom);

  // Sliding trolley handle mesh
  const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.28), new THREE.MeshStandardMaterial({
    color: 0xffaa22, roughness: 0.4, metalness: 0.8,
  }));
  trolley.position.copy(startPos);
  g.add(trolley);
  g.userData.trolley = trolley;

  return g;
}

/**
 * Builds Subway Entrance stairwell and subterranean corridor concourse (Y = -4.5m).
 */
export function buildSubwayConcourse(scene, addCollider) {
  const subwayGroup = new THREE.Group();

  // Laid out on the avenue block at z = 60: the entrance sits on the sidewalk
  // (clear of the buildings that fill every block interior), and the concourse
  // runs under the block to the east. The old placement put the shaft inside a
  // generated tower and under the spawn plaza, which dropped the player through
  // the street into a sealed tunnel.
  const SUBWAY_Z = 60;
  const tunnelWidth = 44;          // x: -14 .. 30
  const tunnelDepth = 7.2;
  const tunnelHeight = 3.6;
  const floorY = VERTICALITY_CONFIG.subwayFloorY;
  const entryX0 = -10.0;           // sidewalk stair shaft, 3.6 m wide
  const entryX1 = -6.4;
  const entrySouthZ = SUBWAY_Z + 3.0;
  const entryNorthZ = SUBWAY_Z - 3.2;
  const entryCentreX = (entryX0 + entryX1) / 2;

  const tileMat = new THREE.MeshStandardMaterial({ color: 0xd8dede, roughness: 0.35, metalness: 0.1 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x222627, roughness: 0.85, metalness: 0.2 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x181c1d, roughness: 0.95 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x556064, roughness: 0.4, metalness: 0.7 });
  const kioskMat = new THREE.MeshStandardMaterial({ color: 0x2c3336, roughness: 0.7, metalness: 0.4 });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x3a4144, roughness: 0.8, metalness: 0.25 });
  const metroSignMat = new THREE.MeshStandardMaterial({
    color: 0x00d26a, emissive: 0x00d26a, emissiveIntensity: 2.5, toneMapped: false,
  });

  // 1. Street-level entrance kiosk: a housing with three walls, a roof and an
  // open south face over the stair shaft.
  const kioskRoof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 6.8), kioskMat);
  kioskRoof.position.set(entryCentreX, 2.72, SUBWAY_Z);
  kioskRoof.castShadow = true;
  subwayGroup.add(kioskRoof);

  const kioskWalls = [
    [entryX0, SUBWAY_Z, 0.22, 6.6],                 // west
    [entryX1, SUBWAY_Z, 0.22, 6.6],                 // east
    [entryCentreX, entryNorthZ - 0.1, 4.2, 0.22],   // north
  ];
  for (const [wx, wz, ww, wd] of kioskWalls) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, 2.6, wd), kioskMat);
    wall.position.set(wx, 1.3, wz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    subwayGroup.add(wall);
    addCollider(wx, wz, ww, wd, 2.6);
  }

  // Metro entrance strip light above the doorway, plus a warm lamp inside the
  // housing so the stair shaft is legible from the street.
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 0.1), metroSignMat);
  sign.position.set(entryCentreX, 2.46, entrySouthZ + 0.62);
  subwayGroup.add(sign);

  const entranceLamp = new THREE.PointLight(0xffd2a0, 1.0, 10, 2);
  entranceLamp.position.set(entryCentreX, 2.45, SUBWAY_Z);
  subwayGroup.add(entranceLamp);

  // 2. Subterranean concourse tunnel (x: -14 .. 30 at z = 60, y = -4.5)
  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(tunnelWidth, 0.4, tunnelDepth), floorMat);
  floorMesh.position.set(8, floorY - 0.2, SUBWAY_Z);
  floorMesh.receiveShadow = true;
  subwayGroup.add(floorMesh);

  // Tunnel tiled walls (north and south)
  for (const sz of [-tunnelDepth / 2, tunnelDepth / 2]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(tunnelWidth, tunnelHeight, 0.4), tileMat);
    wall.position.set(8, floorY + tunnelHeight / 2, SUBWAY_Z + sz);
    subwayGroup.add(wall);
    addCollider(8, SUBWAY_Z + sz, tunnelWidth, 0.8, tunnelHeight);
  }

  // Ceiling in two spans, leaving the stair shaft open above the entrance.
  const ceilingY = floorY + tunnelHeight + 0.15;
  for (const [cx0, cx1] of [[-14, entryX0], [entryX1, 30]]) {
    const span = cx1 - cx0;
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(span, 0.3, tunnelDepth), ceilingMat);
    ceiling.position.set(cx0 + span / 2, ceilingY, SUBWAY_Z);
    subwayGroup.add(ceiling);
  }

  // Stair shaft: ten 0.45 m steps from the kiosk doorway down to the platform.
  const stepCount = 10;
  const stepRise = Math.abs(floorY) / stepCount;
  const stepDepth = (entrySouthZ - entryNorthZ) / stepCount;
  const stairPlatforms = [];

  for (let i = 0; i < stepCount; i++) {
    const topY = -stepRise * (i + 1);
    const z1 = entrySouthZ - i * stepDepth;
    const z0 = z1 - stepDepth;
    const height = topY - floorY;

    const step = new THREE.Mesh(new THREE.BoxGeometry(entryX1 - entryX0, height, stepDepth), stepMat);
    step.position.set(entryCentreX, floorY + height / 2, (z0 + z1) / 2);
    step.receiveShadow = true;
    subwayGroup.add(step);

    stairPlatforms.push({
      minX: entryX0,
      maxX: entryX1,
      minZ: z0,
      maxZ: z1,
      floorY: topY,
      height: topY,
      isStair: true,
    });
  }

  // Subway train tracks (two iron rails along the southern side of the corridor)
  for (const trackZ of [SUBWAY_Z + 1.8, SUBWAY_Z + 2.9]) {
    const iron = new THREE.Mesh(new THREE.BoxGeometry(tunnelWidth, 0.08, 0.1), railMat);
    iron.position.set(8, floorY + 0.04, trackZ);
    subwayGroup.add(iron);
  }

  // Flickering fluorescent tube lights, clear of the stair shaft.
  const tubeLights = [];
  for (let i = 0; i < 4; i++) {
    const lx = -4 + i * 11;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.8, 8), new THREE.MeshBasicMaterial({ color: 0x90f0c0 }));
    tube.rotation.z = Math.PI / 2;
    tube.position.set(lx, floorY + tunnelHeight - 0.15, SUBWAY_Z);
    subwayGroup.add(tube);

    const pl = new THREE.PointLight(0x70ffb0, 1.2, 12);
    pl.position.copy(tube.position);
    subwayGroup.add(pl);
    tubeLights.push({ light: pl, baseIntensity: 1.2, phase: Math.random() * Math.PI * 2 });
  }

  scene.add(subwayGroup);

  // Return walkable platform specification
  const subwayPlatform = {
    isSubway: true,
    minX: -14,
    maxX: 30,
    minZ: SUBWAY_Z - tunnelDepth / 2,
    maxZ: SUBWAY_Z + tunnelDepth / 2,
    floorY,
    height: tunnelHeight,
  };

  return {
    subwayGroup,
    subwayPlatform,
    stairPlatforms,
    tubeLights,
    update(dt, t) {
      for (const tl of tubeLights) {
        // Sporadic fluorescent ballast hum flicker
        const flicker = Math.sin(t * 18.0 + tl.phase) > 0.85 ? 0.3 : 1.0;
        tl.light.intensity = tl.baseIntensity * flicker;
      }
    },
  };
}

/**
 * Central manager for ladders, elevated platforms, zipline, and subterranean subway underpass.
 */
export class VerticalityManager {
  constructor(scene, audio) {
    this.scene = scene;
    this.audio = audio;
    this.platforms = [];
    this.ladders = [];
    this.ziplines = [];
    this.subwayData = null;
  }

  reset() {
    this.platforms = [];
    this.ladders = [];
    this.ziplines = [];
    this.subwayData = null;
  }

  /**
   * Registers an elevated walkable platform.
   */
  addPlatform(minX, maxX, minZ, maxZ, floorY, opts = {}) {
    const plat = {
      minX, maxX, minZ, maxZ,
      floorY,
      height: floorY,
      isSubway: !!opts.isSubway,
      hasSafetyRail: !!opts.hasSafetyRail,
      ladderX: opts.ladderX,
    };
    this.platforms.push(plat);
    return plat;
  }

  /**
   * Adds a climbable ladder.
   */
  addLadder(opts = {}) {
    let mesh = opts.mesh;
    if (!mesh && this.scene) {
      mesh = buildLadderModel(opts.height || VERTICALITY_CONFIG.catwalkHeight);
      mesh.position.set(opts.x || 0, opts.baseY || 0, opts.z || 0);
      if (opts.yaw) mesh.rotation.y = opts.yaw;
      this.scene.add(mesh);
    }
    const ladder = createLadder({ ...opts, mesh });
    this.ladders.push(ladder);
    return ladder;
  }

  /**
   * Adds a high-speed zipline escape cable.
   */
  addZipline(startPos, endPos, opts = {}) {
    let mesh = opts.mesh;
    if (!mesh && this.scene) {
      mesh = buildZiplineModel(startPos, endPos);
      this.scene.add(mesh);
    }
    const zip = createZipline(startPos, endPos, { ...opts, mesh });
    this.ziplines.push(zip);
    return zip;
  }

  /**
   * Initializes default Day 20 world expansions: Subway, Catwalks, Ladders & Zipline.
   */
  initWorldExpansions(worldColliders, addColliderFn) {
    // 1. Central Relay Citadel Rooftop Platform (Y = 3.8m)
    this.addPlatform(-3.8, 3.8, -73.2, -66.8, VERTICALITY_CONFIG.citadelRoofHeight, {
      hasSafetyRail: true,
    });

    // 2. Elevated Catwalk Snipers' Nest (x: 14, z: -18, Y = 8.5m)
    const catwalkModel = buildCatwalkModel(3.6, 6.4, VERTICALITY_CONFIG.catwalkHeight);
    catwalkModel.position.set(14, 0, -18);
    this.scene.add(catwalkModel);
    this.addPlatform(12.2, 15.8, -21.2, -14.8, VERTICALITY_CONFIG.catwalkHeight, {
      hasSafetyRail: true,
    });
    if (typeof addColliderFn === 'function') {
      addColliderFn(14, -18, 3.6, 6.4, VERTICALITY_CONFIG.catwalkHeight);
    }

    // 3. Exterior Fire Escape Ladder onto Catwalk Snipers' Nest
    this.addLadder({
      x: 12.0,
      baseY: 0,
      z: -16.0,
      height: VERTICALITY_CONFIG.catwalkHeight,
      platformHeight: VERTICALITY_CONFIG.catwalkHeight,
      exitPos: new THREE.Vector3(13.2, VERTICALITY_CONFIG.catwalkHeight, -16.0),
      yaw: Math.PI / 2,
    });

    // 4. Bunker Access Ladder onto Citadel Roof
    this.addLadder({
      x: -3.8,
      baseY: 0,
      z: -68.0,
      height: VERTICALITY_CONFIG.citadelRoofHeight,
      platformHeight: VERTICALITY_CONFIG.citadelRoofHeight,
      exitPos: new THREE.Vector3(-2.8, VERTICALITY_CONFIG.citadelRoofHeight, -68.0),
      yaw: -Math.PI / 2,
    });

    // 5. Zipline Escape Wire from Citadel Roof down to Central Depot Avenue
    const zipStart = new THREE.Vector3(2.5, 5.2, -66.0); // Citadel rooftop anchor
    const zipEnd = new THREE.Vector3(4.0, 0.8, -18.0);    // Central avenue ground anchor
    this.addZipline(zipStart, zipEnd);

    // 6. Subway Concourse (Y = -4.5m)
    if (typeof addColliderFn === 'function') {
      this.subwayData = buildSubwayConcourse(this.scene, addColliderFn);
      this.platforms.push(this.subwayData.subwayPlatform);
      for (const stair of this.subwayData.stairPlatforms) this.platforms.push(stair);
    }
  }

  /**
   * Main per-frame update loop.
   */
  update(dt, player, keys, t = 0) {
    if (this.subwayData) {
      this.subwayData.update(dt, t);
    }

    const wantsUp = !!(keys['KeyW'] || keys['ArrowUp']);
    const wantsDown = !!(keys['KeyS'] || keys['ArrowDown']);
    const wantsInteract = !!keys['KeyE'];

    let activePrompt = null;

    // 1. Check ladders
    for (const ladder of this.ladders) {
      const res = updateLadderClimbing(ladder, player, wantsUp, wantsDown, dt, this.audio);
      if (res.inRange && !player.climbing) {
        activePrompt = { text: 'PRESS [W / S] TO CLIMB LADDER', action: 'ladder' };
      }
    }

    // 2. Check ziplines
    for (const zip of this.ziplines) {
      const zipRes = updateZiplineRider(zip, player, dt, this.audio);
      if (zipRes.canMount && !player.onZipline) {
        activePrompt = { text: 'PRESS [E] TO USE ZIPLINE', action: 'zipline' };
        if (wantsInteract) {
          player.onZipline = true;
          player.ziplineId = zip.id;
          player.ziplineProgress = 0;
          if (this.audio && typeof this.audio.ziplineMount === 'function') {
            this.audio.ziplineMount();
          }
        }
      }
      if (zipRes.riding && zip.mesh && zip.mesh.userData && zip.mesh.userData.trolley) {
        zip.mesh.userData.trolley.position.copy(player.pos);
      }
    }

    // 3. Update ground floor height
    if (!player.climbing && !player.onZipline) {
      const floorY = getWalkableFloorHeight(player.pos, this.platforms, 0);
      player.currentFloorY = floorY;
    }

    return activePrompt;
  }
}
