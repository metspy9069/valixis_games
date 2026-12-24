/**
 * Day 15: Boardable Window Barriers & Fortifications System
 *
 * Implements tactical choke point barricades, dynamic wooden/steel board mechanics,
 * zombie tearing animations, and directional attack blocking.
 *
 * Fixes:
 * - Bug 1: Player walking or clipping through half-broken wooden barricade geometry.
 * - Bug 2: Zombies hitting the player through intact barrier planks.
 */

import * as THREE from 'three';

export const BARRICADE_CONFIG = {
  maxBoards: 5,
  woodBoardHp: 80,
  steelBoardHp: 240,
  // Day 22: engineering tech multiplies every plank's pool. Kept here rather
  // than on the profile because every barricade (fresh, repaired, upgraded)
  // has to agree, including the ones rebuilt at the start of the next run.
  plankHpDefault: 1,
  repairRange: 3.2,
  repairCooldown: 0.28,
  scrapUpgradeCost: 100,
  scorePerBoard: 25,
  salvagePerBoard: 15,
  thickness: 0.35,
};

// Cached procedural textures for realistic weathered wood planks & corrugated steel
function makeBarricadeTex(kind) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (kind === 'wood') {
    ctx.fillStyle = '#7c5230';
    ctx.fillRect(0, 0, 256, 64);
    for (let y = 0; y < 64; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(35,18,8,0.28)' : 'rgba(210,165,115,0.12)';
      ctx.fillRect(0, y, 256, 2);
    }
    ctx.strokeStyle = 'rgba(25,12,6,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 254, 62);
    // Rusted nail heads near both ends
    ctx.fillStyle = '#241a16';
    for (const x of [16, 24, 232, 240]) {
      for (const y of [16, 48]) {
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 6.3); ctx.fill();
      }
    }
  } else if (kind === 'steel') {
    ctx.fillStyle = '#5c6670';
    ctx.fillRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 14) {
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x, 0, 5, 64);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x + 6, 0, 4, 64);
    }
    ctx.fillStyle = '#f2b824';
    ctx.fillRect(0, 0, 256, 7);
    ctx.fillStyle = '#1d2226';
    for (const x of [12, 128, 244]) {
      for (const y of [16, 48]) {
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 6.3); ctx.fill();
      }
    }
  } else {
    ctx.fillStyle = '#3a2819';
    ctx.fillRect(0, 0, 256, 64);
    for (let y = 0; y < 64; y += 4) {
      ctx.fillStyle = 'rgba(18,10,4,0.3)';
      ctx.fillRect(0, y, 256, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const woodPlankMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  map: makeBarricadeTex('wood'),
  roughness: 0.86,
  metalness: 0.06,
});

const steelPlankMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  map: makeBarricadeTex('steel'),
  roughness: 0.36,
  metalness: 0.82,
});

const postFrameMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  map: makeBarricadeTex('post'),
  roughness: 0.9,
  metalness: 0.1,
});

/**
 * Day 22: set by the career tech tree before the barricades are rebuilt.
 * 1 means stock planks, 1.25 is the first level of CARPENTRY.
 */
let plankHpScale = BARRICADE_CONFIG.plankHpDefault;

export function setPlankHpScale(scale) {
  const next = Number(scale);
  plankHpScale = Number.isFinite(next) && next > 0 ? next : BARRICADE_CONFIG.plankHpDefault;
  return plankHpScale;
}

export function getPlankHpScale() {
  return plankHpScale;
}

export class Barricade {
  constructor({
    id,
    x = 0,
    y = 0,
    z = 0,
    width = 2.6,
    height = 2.2,
    angle = 0, // rotation around Y in radians
    tier = 'wood',
    initialBoards = 5,
    scene = null,
  } = {}) {
    this.id = id || `barricade_${Math.random().toString(36).substr(2, 6)}`;
    this.pos = new THREE.Vector3(x, y, z);
    this.width = width;
    this.height = height;
    this.angle = angle;
    this.tier = tier;
    this.maxBoards = BARRICADE_CONFIG.maxBoards;
    this.scene = scene;

    // Normal vector perpendicular to the barricade surface
    this.normal = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)).normalize();
    // Tangent vector along the barricade face
    this.tangent = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)).normalize();

    // Endpoints for 2D line segment intersection tests
    this.p1 = new THREE.Vector3(
      x - this.tangent.x * (width / 2),
      y,
      z - this.tangent.z * (width / 2)
    );
    this.p2 = new THREE.Vector3(
      x + this.tangent.x * (width / 2),
      y,
      z + this.tangent.z * (width / 2)
    );

    // Dynamic AABB collider in world
    const thick = BARRICADE_CONFIG.thickness;
    const halfSpanX = Math.abs(this.tangent.x * (width / 2)) + Math.abs(this.normal.x * (thick / 2));
    const halfSpanZ = Math.abs(this.tangent.z * (width / 2)) + Math.abs(this.normal.z * (thick / 2));

    this.collider = {
      id: `col_${this.id}`,
      barricade: this,
      minX: x - halfSpanX,
      maxX: x + halfSpanX,
      minZ: z - halfSpanZ,
      maxZ: z + halfSpanZ,
      height: height,
      active: initialBoards > 0,
      material: 'wood',
      penetrable: false,
      penCost: 8.0,
    };

    // Visual group
    this.group = new THREE.Group();
    this.group.position.copy(this.pos);
    this.group.rotation.y = angle;

    this.boards = [];
    this.boardMeshes = [];

    this._buildFrame();

    for (let i = 0; i < initialBoards; i++) {
      this._addBoardVisual(i);
    }

    if (this.scene) {
      this.scene.add(this.group);
    }
  }

  _buildFrame() {
    // Left & right sturdy vertical frame posts
    const postGeo = new THREE.BoxGeometry(0.18, this.height, 0.22);
    const leftPost = new THREE.Mesh(postGeo, postFrameMat);
    leftPost.position.set(-this.width / 2 + 0.09, this.height / 2, 0);
    this.group.add(leftPost);

    const rightPost = new THREE.Mesh(postGeo, postFrameMat);
    rightPost.position.set(this.width / 2 - 0.09, this.height / 2, 0);
    this.group.add(rightPost);

    // Top lintel
    const lintelGeo = new THREE.BoxGeometry(this.width, 0.16, 0.22);
    const lintel = new THREE.Mesh(lintelGeo, postFrameMat);
    lintel.position.set(0, this.height - 0.08, 0);
    this.group.add(lintel);
  }

  _addBoardVisual(index) {
    const isSteel = this.tier === 'steel';
    const baseHp = isSteel ? BARRICADE_CONFIG.steelBoardHp : BARRICADE_CONFIG.woodBoardHp;
    const hp = Math.round(baseHp * plankHpScale);
    const yStep = (this.height - 0.45) / (this.maxBoards - 1);
    const boardY = 0.35 + index * yStep;

    const boardWidth = this.width - 0.05;
    const boardHeight = 0.24;
    const boardDepth = isSteel ? 0.06 : 0.09;

    const geo = new THREE.BoxGeometry(boardWidth, boardHeight, boardDepth);
    const mat = isSteel ? steelPlankMat : woodPlankMat;
    const mesh = new THREE.Mesh(geo, mat);

    // Slight organic tilt & depth stagger for natural appearance
    const tilt = ((index * 37) % 11 - 5) * 0.012;
    const zOffset = (index % 2 === 0 ? 1 : -1) * 0.04;

    mesh.position.set(0, boardY, zOffset);
    mesh.rotation.z = tilt;

    this.group.add(mesh);
    this.boardMeshes.push(mesh);

    this.boards.push({
      index,
      hp,
      maxHp: hp,
      tier: this.tier,
      mesh,
    });
  }

  /**
   * Rebuilds or adds a board to the barricade.
   */
  repairBoard(forceTier = null) {
    if (this.boards.length >= this.maxBoards) return false;

    if (forceTier) this.tier = forceTier;
    const nextIndex = this.boards.length;
    this._addBoardVisual(nextIndex);

    // Update collider: active as long as at least 1 board is intact
    this.collider.active = true;
    this.collider.material = this.tier === 'steel' ? 'metal' : 'wood';

    return {
      repaired: true,
      remainingBoards: this.boards.length,
      maxBoards: this.maxBoards,
      score: BARRICADE_CONFIG.scorePerBoard,
      salvage: BARRICADE_CONFIG.salvagePerBoard,
    };
  }

  /**
   * Upgrades all existing and future boards to reinforced corrugated steel.
   */
  upgradeToSteel() {
    if (this.tier === 'steel') return false;

    this.tier = 'steel';
    this.collider.material = 'metal';
    this.collider.penCost = 25.0;

    for (let i = 0; i < this.boards.length; i++) {
      const b = this.boards[i];
      b.tier = 'steel';
      b.maxHp = Math.round(BARRICADE_CONFIG.steelBoardHp * plankHpScale);
      b.hp = Math.min(b.maxHp, b.hp * 3);
      if (b.mesh) {
        b.mesh.material = steelPlankMat;
      }
    }

    return {
      upgraded: true,
      tier: 'steel',
      totalBoards: this.boards.length,
    };
  }

  /**
   * Applies damage from zombie claw/tear strikes.
   * Attacks target the outermost top/bottom board until it breaks.
   */
  damage(amount, ctx = null) {
    if (this.boards.length === 0) return { hit: false, destroyed: true };

    // Damage outermost active board
    const boardIndex = this.boards.length - 1;
    const board = this.boards[boardIndex];
    board.hp -= amount;

    let broken = false;

    if (board.hp <= 0) {
      broken = true;
      const mesh = this.boardMeshes.pop();
      if (mesh) {
        this.group.remove(mesh);
        if (mesh.geometry) mesh.geometry.dispose();
      }
      this.boards.pop();

      // Trigger board break FX
      if (ctx && ctx.spawnParticles) {
        const breakPos = this.pos.clone();
        breakPos.y += 0.4 + boardIndex * 0.35;
        ctx.spawnParticles(breakPos, 18, this.tier === 'steel' ? 'spark' : 'wood', 1.6);
      }

      if (ctx && ctx.audio && typeof ctx.audio.barricadeBreak === 'function') {
        const pan = ctx.panOf ? ctx.panOf(this.pos) : 0;
        ctx.audio.barricadeBreak(pan);
      }
    } else {
      // Small tear impact
      if (ctx && ctx.spawnParticles) {
        const impactPos = this.pos.clone();
        impactPos.y += 0.4 + boardIndex * 0.35;
        ctx.spawnParticles(impactPos, 6, this.tier === 'steel' ? 'spark' : 'wood', 0.8);
      }
    }

    // Dynamic collision update: when all boards break, collider deactivates
    if (this.boards.length === 0) {
      this.collider.active = false;
    }

    return {
      hit: true,
      boardBroken: broken,
      remainingBoards: this.boards.length,
      destroyed: this.boards.length === 0,
      boardHp: board.hp,
    };
  }

  /**
   * Checks if an intact board barrier intersects and blocks the ray segment between posA and posB.
   */
  isSegmentBlocked(posA, posB) {
    if (this.boards.length === 0 || !this.collider.active) return false;

    // 2D line segment intersection in XZ plane
    const p1 = this.p1;
    const p2 = this.p2;

    const x1 = posA.x, z1 = posA.z;
    const x2 = posB.x, z2 = posB.z;
    const x3 = p1.x, z3 = p1.z;
    const x4 = p2.x, z4 = p2.z;

    const denom = (z4 - z3) * (x2 - x1) - (x4 - x3) * (z2 - z1);
    if (Math.abs(denom) < 1e-6) return false; // Parallel lines

    const ua = ((x4 - x3) * (z1 - z3) - (z4 - z3) * (x1 - x3)) / denom;
    const ub = ((x2 - x1) * (z1 - z3) - (z2 - z1) * (x1 - x3)) / denom;

    // Check if intersection occurs within both segments (with buffer)
    return ua >= -0.05 && ua <= 1.05 && ub >= -0.05 && ub <= 1.05;
  }

  /**
   * Distance from a world coordinate to the barricade center.
   */
  distanceTo(pos) {
    return Math.hypot(this.pos.x - pos.x, this.pos.z - pos.z);
  }

  canRepair(playerPos) {
    return this.distanceTo(playerPos) <= BARRICADE_CONFIG.repairRange && this.boards.length < this.maxBoards;
  }

  canUpgrade(playerPos, credits = 0) {
    return (
      this.distanceTo(playerPos) <= BARRICADE_CONFIG.repairRange &&
      this.tier === 'wood' &&
      credits >= BARRICADE_CONFIG.scrapUpgradeCost
    );
  }

  reset() {
    // Clear visual boards
    for (const mesh of this.boardMeshes) {
      this.group.remove(mesh);
      if (mesh.geometry) mesh.geometry.dispose();
    }
    this.boardMeshes = [];
    this.boards = [];
    this.tier = 'wood';

    // Re-populate with 5 wooden boards
    for (let i = 0; i < this.maxBoards; i++) {
      this._addBoardVisual(i);
    }
    this.collider.active = true;
    this.collider.material = 'wood';
  }
}

export class BarricadeManager {
  constructor(scene = null, THREE_LIB = THREE) {
    this.scene = scene;
    this.THREE = THREE_LIB;
    this.barricades = [];
    this.repairCooldownTimer = 0;
  }

  initDefaultChokePoints(colliders = []) {
    // Tactical redoubt choke points defending the central plaza & safe depot
    const spawnPoints = [
      { id: 'barr_north_gate', x: 0, y: 0, z: 8.5, width: 2.8, angle: 0 },
      { id: 'barr_south_alley', x: 0, y: 0, z: 31.5, width: 2.8, angle: 0 },
      { id: 'barr_west_corridor', x: -9.5, y: 0, z: 20.0, width: 2.6, angle: Math.PI / 2 },
      { id: 'barr_east_passage', x: 9.5, y: 0, z: 20.0, width: 2.6, angle: Math.PI / 2 },
    ];

    for (const def of spawnPoints) {
      const b = new Barricade({
        ...def,
        scene: this.scene,
        initialBoards: 5,
      });
      this.barricades.push(b);
      if (colliders && Array.isArray(colliders)) {
        colliders.push(b.collider);
      }
    }

    return this.barricades;
  }

  findNearestBarricade(pos, maxDist = BARRICADE_CONFIG.repairRange) {
    let nearest = null;
    let minDist = maxDist;

    for (let i = 0; i < this.barricades.length; i++) {
      const b = this.barricades[i];
      const dist = b.distanceTo(pos);
      if (dist < minDist) {
        minDist = dist;
        nearest = b;
      }
    }
    return nearest;
  }

  findBarricadeBlocking(fromPos, toPos) {
    for (let i = 0; i < this.barricades.length; i++) {
      const b = this.barricades[i];
      if (b.isSegmentBlocked(fromPos, toPos)) {
        return b;
      }
    }
    return null;
  }

  update(dt, playerPos, keys = {}, ctx = {}) {
    if (this.repairCooldownTimer > 0) {
      this.repairCooldownTimer = Math.max(0, this.repairCooldownTimer - dt);
    }

    const nearest = this.findNearestBarricade(playerPos, BARRICADE_CONFIG.repairRange);
    if (!nearest) return null;

    let interactionResult = null;

    // Check interaction key (E or KeyE or Action)
    const isInteract = keys['KeyE'] || keys['interact'];
    const isUpgradeKey = keys['KeyU'] || keys['upgrade'];

    if (isInteract && this.repairCooldownTimer <= 0) {
      if (nearest.canRepair(playerPos)) {
        const res = nearest.repairBoard();
        this.repairCooldownTimer = BARRICADE_CONFIG.repairCooldown;
        if (ctx.audio && typeof ctx.audio.barricadeHammer === 'function') {
          ctx.audio.barricadeHammer(ctx.panOf ? ctx.panOf(nearest.pos) : 0);
        }
        interactionResult = { type: 'repair', ...res, barricade: nearest };
      }
    }

    if (isUpgradeKey && this.repairCooldownTimer <= 0) {
      const credits = ctx.credits || 0;
      if (nearest.canUpgrade(playerPos, credits)) {
        const res = nearest.upgradeToSteel();
        this.repairCooldownTimer = BARRICADE_CONFIG.repairCooldown * 1.5;
        if (ctx.audio && typeof ctx.audio.barricadeUpgrade === 'function') {
          ctx.audio.barricadeUpgrade(ctx.panOf ? ctx.panOf(nearest.pos) : 0);
        }
        interactionResult = { type: 'upgrade', ...res, cost: BARRICADE_CONFIG.scrapUpgradeCost, barricade: nearest };
      }
    }

    return {
      nearest,
      interactionResult,
    };
  }

  reset() {
    for (const b of this.barricades) {
      b.reset();
    }
  }
}
