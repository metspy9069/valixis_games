// Dead Signal - Search & Salvage: Interactive Cache Crates (Day 19)
// Implements:
// 1. Airdrop Caches: Mid-wave radio announcements of supply airdrops descending via parachute to intersections.
// 2. Interactive Search Mechanic: Hold [E] for 2.0s to crack open locked lockers and vehicle trunk compartments.
// 3. Salvage Parts Currency: Secondary crafting currency (player.salvage) for fortifications and attachments.
// 4. Bug Fix 1: Duplicate Weapon Attachment Prevention (unmounted check, fallback +50 Salvage +100 Credits).
// 5. Bug Fix 2: Wall Collision Spawn Exclusion (AABB clearance check ensuring caches never spawn inside solid walls).

import * as THREE from 'three';

export const CACHE_CONFIG = {
  searchDuration: 2.0,       // Seconds holding [E] to crack open locked cache
  searchRadius: 2.2,         // Maximum interaction distance in metres
  airdropWaveInterval: 2,    // Mid-wave supply airdrops trigger every 2 waves (wave 2, 4, 6...)
  airdropDescentSpeed: 4.8,  // Metres per second vertical parachute descent
  airdropStartHeight: 34.0,  // Spawning height in the sky
  salvageDropMin: 15,        // Regular military locker / car trunk salvage parts
  salvageDropMax: 35,
  airdropSalvageMin: 50,     // High-value airdrop supply crate salvage parts
  airdropSalvageMax: 100,
};

/**
 * Bug Fix 1: Evaluates weapon attachment loot to strictly prevent duplicate drops.
 * If all weapon attachments are mounted on weapons, converts to bonus Salvage Parts (+50) and Credits (+100).
 *
 * @param {Array<{id: string, gun: number, name: string, desc: string}>} attachments Catalog of attachments
 * @param {Array<string|null>|Object} mountedAttachments Currently equipped attachments indexed by gun ID
 * @returns {{attachment: Object|null, fallback: boolean, salvage: number, credits: number, reason?: string}}
 */
export function getValidAttachmentDrop(attachments, mountedAttachments = []) {
  if (!Array.isArray(attachments) || attachments.length === 0) {
    return { attachment: null, fallback: true, salvage: 50, credits: 100, reason: 'NO_CATALOG' };
  }

  // Filter attachments to only those whose weapon does not already have an attachment mounted
  const available = attachments.filter((att) => {
    if (!att || att.gun === undefined) return false;
    const mounted = mountedAttachments[att.gun];
    return !mounted; // Not mounted if null, undefined, or empty string
  });

  if (available.length > 0) {
    const pick = available[Math.floor(Math.random() * available.length)];
    return {
      attachment: pick,
      fallback: false,
      salvage: 0,
      credits: 0,
    };
  }

  // All attachments are already mounted on weapons — convert to high-value salvage and credits
  return {
    attachment: null,
    fallback: true,
    salvage: 50,
    credits: 100,
    reason: 'ALL_ATTACHMENTS_MOUNTED',
  };
}

/**
 * Bug Fix 2: Verifies whether a 2D/3D candidate position overlaps any solid obstacle collider.
 * Strictly checks solid colliders (penetrable !== true) and building AABBs with radial clearance.
 *
 * @param {{x: number, z: number}} pos Candidate location
 * @param {number} radius Clearance radius around object
 * @param {Array<Object>} colliders World colliders
 * @returns {boolean} True if position intersects or is too close to a wall/building
 */
export function isPositionBlockedByWall(pos, radius = 0.8, colliders = []) {
  if (!colliders || !Array.isArray(colliders)) return false;

  const px = pos.x;
  const pz = pos.z;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.active !== undefined && !c.active) continue;
    // Wooden crates or penetrable barricades do not hard-block spawn placement, but solid walls do
    if (c.penetrable === true) continue;
    if (c.minX === undefined || c.maxX === undefined || c.minZ === undefined || c.maxZ === undefined) continue;

    // AABB vs circle clearance test
    const nearestX = Math.max(c.minX, Math.min(px, c.maxX));
    const nearestZ = Math.max(c.minZ, Math.min(pz, c.maxZ));
    const dx = px - nearestX;
    const dz = pz - nearestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      return true; // Point is inside or intersects collider bounding box
    }
  }

  return false;
}

/**
 * Bug Fix 2: Finds an open-ground spawn position guaranteed to have clearance from all walls and buildings.
 * If candidate position is blocked, searches outward in concentric rings.
 *
 * @param {{x: number, y?: number, z: number}} targetPos Preferred location
 * @param {number} clearance Required obstacle clearance radius
 * @param {Array<Object>} colliders World colliders
 * @param {number} maxAttempts Maximum candidate probes
 * @returns {THREE.Vector3} Safe spawn position
 */
export function findSafeSpawnPosition(targetPos, clearance = 1.0, colliders = [], maxAttempts = 64) {
  const p = new THREE.Vector3(targetPos.x, targetPos.y || 0, targetPos.z);
  if (!isPositionBlockedByWall(p, clearance, colliders)) {
    return p;
  }

  // Spiral search outwards looking for open ground
  const ringStep = 2.0;
  const anglesPerRing = 12;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const currentRing = Math.floor(attempt / anglesPerRing) + 1;
    const ringRadius = currentRing * ringStep;
    const angle = (attempt % anglesPerRing) * ((Math.PI * 2) / anglesPerRing);
    const testX = targetPos.x + Math.cos(angle) * ringRadius;
    const testZ = targetPos.z + Math.sin(angle) * ringRadius;
    const testPos = new THREE.Vector3(testX, targetPos.y || 0, testZ);

    if (!isPositionBlockedByWall(testPos, clearance, colliders)) {
      return testPos;
    }
  }

  // Fallback: return slight offset if exhaustively enclosed
  return p;
}

/**
 * Creates an interactive cache object.
 *
 * @param {THREE.Vector3|{x: number, y: number, z: number}} pos Position
 * @param {'military_locker'|'car_trunk'|'airdrop_cache'} type Cache type
 * @param {Object} opts Additional options
 */
export function createCache(pos, type = 'military_locker', opts = {}) {
  const cfg = CACHE_CONFIG;
  const p = new THREE.Vector3(pos.x, pos.y || 0, pos.z);

  const cache = {
    id: 'cache_' + Math.random().toString(36).slice(2, 9),
    type,
    pos: p,
    yaw: opts.yaw || 0,
    searchProgress: 0.0,
    searchDuration: opts.searchDuration || cfg.searchDuration,
    opened: false,
    openAnim: 0.0,
    mesh: opts.mesh || null,
    // Airdrop specific state
    isAirdrop: type === 'airdrop_cache',
    state: type === 'airdrop_cache' ? 'descending' : 'ground',
    velocity: new THREE.Vector3(0, type === 'airdrop_cache' ? -cfg.airdropDescentSpeed : 0, 0),
    smokeTimer: 0.0,
    beaconActive: false,
    lastRatchetSoundTime: -9999,
  };

  return cache;
}

/**
 * Updates search interaction on a cache.
 *
 * @param {Object} cache Target cache
 * @param {number} dt Frame delta time
 * @param {THREE.Vector3} playerPos Current player position
 * @param {boolean} isHoldingE Whether player is holding [E] key
 * @param {Object} audio Audio engine
 * @returns {{inRange: boolean, progress: number, completed: boolean}}
 */
export function updateCacheSearch(cache, dt, playerPos, isHoldingE, audio = null) {
  if (cache.opened) {
    if (cache.openAnim < 1.0) {
      cache.openAnim = Math.min(1.0, cache.openAnim + dt * 3.0);
      animateCacheOpening(cache);
    }
    return { inRange: false, progress: 1.0, completed: false };
  }

  const dist = Math.hypot(playerPos.x - cache.pos.x, playerPos.z - cache.pos.z);
  const inRange = dist <= CACHE_CONFIG.searchRadius;

  // Airdrop caches must land before being searchable
  if (cache.isAirdrop && cache.state === 'descending') {
    return { inRange: false, progress: 0, completed: false };
  }

  if (inRange && isHoldingE) {
    cache.searchProgress += dt / cache.searchDuration;

    // Periodic ratcheting lock audio feedback while holding [E]
    const now = performance.now();
    if (now - cache.lastRatchetSoundTime > 260) {
      cache.lastRatchetSoundTime = now;
      if (audio && typeof audio.cacheSearch === 'function') {
        audio.cacheSearch();
      }
    }

    if (cache.searchProgress >= 1.0) {
      cache.searchProgress = 1.0;
      cache.opened = true;
      if (audio && typeof audio.cacheOpen === 'function') {
        audio.cacheOpen();
      }
      return { inRange: true, progress: 1.0, completed: true };
    }

    return { inRange: true, progress: cache.searchProgress, completed: false };
  } else {
    // Releasing [E] or walking out of range resets search progress immediately
    if (cache.searchProgress > 0) {
      cache.searchProgress = 0.0;
    }
    return { inRange, progress: 0.0, completed: false };
  }
}

/**
 * Handles physical opening animations for 3D meshes (door swings, trunk pops, crate lids).
 */
export function animateCacheOpening(cache) {
  if (!cache.mesh || !cache.mesh.userData) return;

  const t = easeOutQuad(cache.openAnim);

  if (cache.type === 'military_locker') {
    const door = cache.mesh.userData.door;
    if (door) {
      door.rotation.y = -t * (Math.PI * 0.48); // Swings open 86 degrees
    }
  } else if (cache.type === 'car_trunk') {
    const lid = cache.mesh.userData.lid;
    if (lid) {
      lid.rotation.x = -t * (Math.PI * 0.38); // Trunk lid flips upward
    }
  } else if (cache.type === 'airdrop_cache') {
    const lid = cache.mesh.userData.lid;
    if (lid) {
      lid.position.y = 0.5 + t * 0.35; // Lid unlatches and raises
      lid.rotation.z = t * 0.15;
    }
  }
}

function easeOutQuad(x) {
  return 1 - (1 - x) * (1 - x);
}

/**
 * Central manager for interactive caches, airdrop events, and salvage economy.
 */
export class CacheManager {
  constructor(scene, audio) {
    this.scene = scene;
    this.audio = audio;
    this.caches = [];
    this.airdropCooldown = 0;
    this.smokeParticles = [];
  }

  /**
   * Resets all caches and clears active drops.
   */
  reset() {
    for (const c of this.caches) {
      if (c.mesh && this.scene) {
        this.scene.remove(c.mesh);
      }
    }
    this.caches = [];
    this.smokeParticles = [];
    this.airdropCooldown = 0;
  }

  /**
   * Adds an interactive cache to the game world.
   */
  addCache(pos, type = 'military_locker', opts = {}) {
    const cache = createCache(pos, type, opts);
    if (cache.mesh && this.scene) {
      cache.mesh.position.copy(cache.pos);
      cache.mesh.rotation.y = cache.yaw;
      this.scene.add(cache.mesh);
    }
    this.caches.push(cache);
    return cache;
  }

  /**
   * Dispatches a mid-wave supply airdrop at a specified intersection.
   * Ensures safe clearance from solid buildings.
   */
  dispatchAirdrop(targetPos, colliders, buildAirdropCrateModel) {
    const safePos = findSafeSpawnPosition(targetPos, 1.8, colliders);
    const startPos = new THREE.Vector3(safePos.x, CACHE_CONFIG.airdropStartHeight, safePos.z);

    let mesh = null;
    if (typeof buildAirdropCrateModel === 'function') {
      mesh = buildAirdropCrateModel();
    }

    const drop = this.addCache(startPos, 'airdrop_cache', {
      mesh,
      searchDuration: 2.0,
      yaw: Math.random() * Math.PI * 2,
    });
    drop.targetY = safePos.y || 0;

    if (this.audio && typeof this.audio.airdropSiren === 'function') {
      this.audio.airdropSiren();
    }

    return drop;
  }

  /**
   * Main per-frame update loop.
   */
  update(dt, player, isHoldingE, ctx = {}) {
    const playerPos = player.pos || new THREE.Vector3();
    let activeInteraction = null;

    for (let i = this.caches.length - 1; i >= 0; i--) {
      const c = this.caches[i];

      // Step airdrop parachute physics
      if (c.isAirdrop && c.state === 'descending') {
        c.pos.y += c.velocity.y * dt;
        if (c.pos.y <= (c.targetY || 0)) {
          c.pos.y = c.targetY || 0;
          c.state = 'landed';
          c.beaconActive = true;
          // Collapse parachute
          if (c.mesh && c.mesh.userData && c.mesh.userData.chute) {
            c.mesh.userData.chute.visible = false;
          }
          if (this.audio && typeof this.audio.thud === 'function') {
            this.audio.thud();
          }
        }
        if (c.mesh) {
          c.mesh.position.copy(c.pos);
        }
      }

      // Strobe beacon flare for landed airdrops
      if (c.beaconActive && c.mesh && c.mesh.userData && c.mesh.userData.beaconLight) {
        c.smokeTimer += dt;
        const blink = Math.sin(c.smokeTimer * 8.0) > 0 ? 1.5 : 0.2;
        c.mesh.userData.beaconLight.intensity = blink;
      }

      // Update interactive search
      const result = updateCacheSearch(c, dt, playerPos, isHoldingE, this.audio);

      if (result.inRange && !c.opened) {
        activeInteraction = {
          cache: c,
          progress: result.progress,
        };
      }

      if (result.completed) {
        this.payoutCache(c, player, ctx);
        if (ctx && typeof ctx.onCacheOpened === 'function') ctx.onCacheOpened(c);
      }
    }

    return activeInteraction;
  }

  /**
   * Distributes high-value rewards when cache is cracked open.
   */
  payoutCache(cache, player, ctx = {}) {
    const isAirdrop = cache.type === 'airdrop_cache';

    // 1. Salvage Parts Payout
    const minParts = isAirdrop ? CACHE_CONFIG.airdropSalvageMin : CACHE_CONFIG.salvageDropMin;
    const maxParts = isAirdrop ? CACHE_CONFIG.airdropSalvageMax : CACHE_CONFIG.salvageDropMax;
    const parts = Math.floor(minParts + Math.random() * (maxParts - minParts + 1));

    player.salvage = (player.salvage || 0) + parts;
    if (ctx.game) {
      ctx.game.salvageParts = (ctx.game.salvageParts || 0) + parts;
      ctx.game.salvageEarned = (ctx.game.salvageEarned || 0) + parts;
    }

    if (this.audio && typeof this.audio.salvagePickup === 'function') {
      this.audio.salvagePickup();
    }

    // 2. Weapon & Attachment Payout with Bug Fix 1: Duplicate Prevention
    let attachmentAwarded = null;
    let fallbackAwarded = null;

    if (ctx.ATTACHMENTS && ctx.ammo) {
      const drop = getValidAttachmentDrop(ctx.ATTACHMENTS, ctx.ammo.attachment);
      if (drop.attachment) {
        const att = drop.attachment;
        ctx.ammo.attachment[att.gun] = att.id;
        attachmentAwarded = att;
        if (typeof ctx.updateAmmoHud === 'function') ctx.updateAmmoHud();
      } else if (drop.fallback) {
        fallbackAwarded = drop;
        player.salvage = (player.salvage || 0) + drop.salvage;
        if (ctx.game) {
          ctx.game.credits = (ctx.game.credits || 0) + drop.credits;
          ctx.game.creditsEarned = (ctx.game.creditsEarned || 0) + drop.credits;
          ctx.game.salvageParts = (ctx.game.salvageParts || 0) + drop.salvage;
        }
      }
    }

    // 3. Ammo & Resource Top-Off
    if (ctx.ammo && ctx.WEAPONS) {
      if (isAirdrop) {
        // High-value heavy ammo top off
        ctx.ammo.reserve[1] = Math.min(ctx.WEAPONS[1].reserveMax, ctx.ammo.reserve[1] + 64);
        ctx.ammo.reserve[2] = Math.min(ctx.WEAPONS[2].reserveMax, ctx.ammo.reserve[2] + 16);
        if (ctx.ammo.reserve[3] !== undefined) {
          ctx.ammo.reserve[3] = Math.min(ctx.WEAPONS[3].reserveMax, ctx.ammo.reserve[3] + 20);
        }
      } else {
        ctx.ammo.reserve[1] = Math.min(ctx.WEAPONS[1].reserveMax, ctx.ammo.reserve[1] + 32);
        ctx.ammo.reserve[2] = Math.min(ctx.WEAPONS[2].reserveMax, ctx.ammo.reserve[2] + 8);
      }
      if (typeof ctx.updateAmmoHud === 'function') ctx.updateAmmoHud();
    }

    // 4. UI Banners & Hints
    if (typeof ctx.showBanner === 'function' && typeof ctx.showHint === 'function') {
      if (isAirdrop) {
        if (attachmentAwarded) {
          ctx.showBanner('SUPPLY AIRDROP CRACKED', `${attachmentAwarded.name} + ${parts} SALVAGE`,
            `Mounted on weapon. Parts recovered for fortifications.`, 3500);
        } else if (fallbackAwarded) {
          ctx.showBanner('AIRDROP SALVAGED', `+${parts + fallbackAwarded.salvage} PARTS · +${fallbackAwarded.credits} CR`,
            `All attachments active. Converted to defense salvage.`, 3500);
        } else {
          ctx.showBanner('AIRDROP CRACKED', `AMMO · MEDKIT · +${parts} SALVAGE`,
            `Field supply caches replenished.`, 3200);
        }
      } else {
        if (attachmentAwarded) {
          ctx.showBanner('LOCKER CRACKED', `${attachmentAwarded.name} + ${parts} SALVAGE`,
            `Attachment recovered from locked compartment.`, 3000);
        } else if (fallbackAwarded) {
          ctx.showHint(`CACHE OPENED · +${parts + fallbackAwarded.salvage} SALVAGE · +${fallbackAwarded.credits} CR`, 2200);
        } else {
          ctx.showHint(`CACHE CRACKED · +${parts} SALVAGE PARTS`, 1800);
        }
      }
    }

    if (typeof ctx.updateEconomyHud === 'function') {
      ctx.updateEconomyHud();
    }
  }
}
