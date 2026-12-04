// Environmental Hazards Engine for Dead Signal (Day 10).
// Implements:
// 1. Persistent Bubbling Acid Puddles (from Spitter projectiles & spitter deaths).
// 2. Toxic Gas Clouds (from Bloater ruptures, obscuring vision, draining stamina, and causing coughing).
// 3. Catwalk & Elevation Occluded Bloater Blast Damage (3D Euclidean & vertical occlusion).
// 4. Continuous Swept CCD for Acid Projectiles (eliminating tunneling through thin depot metal shutters).
// 5. Chain Reaction Explosions for Bloaters & Explosive Fuel / Biohazard Barrels.

import * as THREE from 'three';
import { rayWorldAll } from './ballistics.js';
import { createFirePool, calculateExplosionDamage } from './throwables.js';

export const HAZARD_CONFIG = {
  acidPuddle: {
    duration: 6.0,
    maxRadius: 2.2,
    armorDps: 18.0,
    healthDps: 9.0,
    slowFactor: 0.85,
    growTime: 0.7,
  },
  gasCloud: {
    duration: 5.0,
    maxRadius: 4.8,
    staminaDrain: 28.0,
    dps: 5.5,
    slowFactor: 0.65,
    growTime: 1.2,
    coughInterval: 1.3,
  },
  barrels: {
    fuel: {
      blastRadius: 5.5,
      peakDamage: 160,
      fireRadius: 4.5,
      fireDuration: 6.0,
    },
    biohazard: {
      blastRadius: 5.0,
      peakDamage: 115,
      acidRadius: 2.4,
      gasRadius: 4.5,
    },
  },
  electrifiedPuddle: {
    duration: 8.0,
    shockDps: 35.0,
    stunDuration: 3.5,
    arcTickInterval: 0.35,
  },
  transformer: {
    hp: 25,
    cableDropSpeed: 9.8,
    sparkInterval: 0.25,
    conductRadius: 10.0,
  },
  propaneTank: {
    blastRadius: 6.5,
    peakDamage: 260,
    throwSpeed: 17.0,
    upwardSpeed: 3.8,
    gravity: 16.0,
    radius: 0.28,
    hp: 10,
  },
  barrelDebris: {
    decayDuration: 5.0,
  },
};

/**
 * Creates a persistent acidic puddle on the ground.
 */
export function createAcidPuddle(pos, opts = {}) {
  const cfg = HAZARD_CONFIG.acidPuddle;
  return {
    id: 'acid_' + Math.random().toString(36).slice(2, 9),
    pos: new THREE.Vector3(pos.x, pos.y !== undefined ? pos.y : 0.025, pos.z),
    radius: 0.4,
    maxRadius: opts.maxRadius || cfg.maxRadius,
    duration: opts.duration || cfg.duration,
    elapsed: 0,
    active: true,
    armorDps: opts.armorDps || cfg.armorDps,
    healthDps: opts.healthDps || cfg.healthDps,
    slowFactor: opts.slowFactor || cfg.slowFactor,
    sizzleTimer: 0,
  };
}

/**
 * Updates an acid puddle, expanding its radius and corroding player armor / health.
 */
export function updateAcidPuddle(puddle, dt, player, zombies, ctx = {}) {
  if (!puddle || !puddle.active) return;

  puddle.elapsed += dt;
  if (puddle.elapsed >= puddle.duration) {
    puddle.active = false;
    return;
  }

  // Smooth radius expansion in the first 0.7s
  const growProgress = Math.min(1.0, puddle.elapsed / HAZARD_CONFIG.acidPuddle.growTime);
  puddle.radius = 0.4 + (puddle.maxRadius - 0.4) * growProgress;

  // Check player interaction
  if (player && player.pos) {
    const pPos = player.pos;
    const dist2D = Math.hypot(pPos.x - puddle.pos.x, pPos.z - puddle.pos.z);
    const vertDist = Math.abs(pPos.y - puddle.pos.y);

    // Player must be within puddle radius and near ground level (not high on a catwalk)
    if (dist2D <= puddle.radius && vertDist < 1.1) {
      player.inAcidPuddle = true;
      player.hazardSpeedMul = Math.min(player.hazardSpeedMul !== undefined ? player.hazardSpeedMul : 1.0, puddle.slowFactor);

      // Armor corrodes first, then health
      if (player.armor > 0) {
        const armorLoss = Math.min(player.armor, puddle.armorDps * dt);
        player.armor = Math.max(0, player.armor - armorLoss);
      } else {
        const hpLoss = puddle.healthDps * dt;
        if (ctx.damagePlayer) {
          ctx.damagePlayer(hpLoss, null);
        } else {
          player.health = Math.max(0, player.health - hpLoss);
        }
      }

      // Sizzle sound feedback
      puddle.sizzleTimer -= dt;
      if (puddle.sizzleTimer <= 0) {
        puddle.sizzleTimer = 0.45;
        if (ctx.audio && typeof ctx.audio.acidSizzle === 'function') {
          ctx.audio.acidSizzle();
        }
      }
    }
  }

  // Check zombies interaction (regular zombies take minor corrosion damage)
  if (zombies && zombies.length) {
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (!z.alive || z.type === 'spitter' || z.type === 'bloater') continue;
      const zPos = z.group ? z.group.position : (z.pos || null);
      if (!zPos) continue;
      const zd = Math.hypot(zPos.x - puddle.pos.x, zPos.z - puddle.pos.z);
      if (zd <= puddle.radius && Math.abs(zPos.y - puddle.pos.y) < 1.0) {
        if (typeof z.takeDamage === 'function') {
          z.takeDamage(7.0 * dt, 'body', ctx);
        }
      }
    }
  }
}

/**
 * Creates a lingering toxic gas cloud from a bloater rupture.
 */
export function createGasCloud(pos, opts = {}) {
  const cfg = HAZARD_CONFIG.gasCloud;
  return {
    id: 'gas_' + Math.random().toString(36).slice(2, 9),
    pos: new THREE.Vector3(pos.x, pos.y !== undefined ? pos.y : 1.1, pos.z),
    radius: 1.0,
    maxRadius: opts.maxRadius || cfg.maxRadius,
    duration: opts.duration || cfg.duration,
    elapsed: 0,
    active: true,
    staminaDrain: opts.staminaDrain || cfg.staminaDrain,
    dps: opts.dps || cfg.dps,
    slowFactor: opts.slowFactor || cfg.slowFactor,
    coughInterval: opts.coughInterval || cfg.coughInterval,
    coughTimer: 0,
  };
}

/**
 * Updates a toxic gas cloud: drains stamina, obscures vision, slows player, and causes coughing.
 */
export function updateGasCloud(cloud, dt, player, ctx = {}) {
  if (!cloud || !cloud.active) return;

  cloud.elapsed += dt;
  if (cloud.elapsed >= cloud.duration) {
    cloud.active = false;
    return;
  }

  // Expand outwards smoothly over 1.2s
  const growProgress = Math.min(1.0, cloud.elapsed / HAZARD_CONFIG.gasCloud.growTime);
  cloud.radius = 1.0 + (cloud.maxRadius - 1.0) * growProgress;

  if (player && player.pos) {
    const pPos = player.pos;
    // 3D ellipsoidal check (slightly flattened on Y axis)
    const dx = pPos.x - cloud.pos.x;
    const dy = (pPos.y + 0.95 - cloud.pos.y) * 1.2;
    const dz = pPos.z - cloud.pos.z;
    const dist3D = Math.hypot(dx, dy, dz);

    if (dist3D <= cloud.radius) {
      player.inToxicGas = true;
      player.sprinting = false; // Inhaling toxic gas prevents sustained sprinting
      player.stamina = Math.max(0, player.stamina - cloud.staminaDrain * dt);
      player.hazardSpeedMul = Math.min(player.hazardSpeedMul !== undefined ? player.hazardSpeedMul : 1.0, cloud.slowFactor);

      // Light toxic inhalation damage
      const dmg = cloud.dps * dt;
      if (ctx.damagePlayer) {
        ctx.damagePlayer(dmg, null);
      } else {
        player.health = Math.max(0, player.health - dmg);
      }

      // Coughing audio & chest rattle
      cloud.coughTimer -= dt;
      if (cloud.coughTimer <= 0) {
        cloud.coughTimer = cloud.coughInterval;
        if (ctx.audio && typeof ctx.audio.cough === 'function') {
          ctx.audio.cough();
        }
      }
    }
  }
}

/**
 * Calculates Bloater explosion damage using 3D Euclidean distance and true line-of-sight occlusion.
 * Solves the bug where a player on a raised catwalk or sniper roof took full damage from a street-level burst.
 */
export function calculateBloaterBurstDamage({
  bloaterPos,
  targetPos,
  blastRadius = 4.6,
  peakDamage = 95,
  colliders = [],
}) {
  const b = bloaterPos;
  const t = targetPos;
  const dx = t.x - b.x;
  const dy = t.y - b.y;
  const dz = t.z - b.z;
  const dist3D = Math.hypot(dx, dy, dz);

  // If outside spherical 3D blast radius: 0 damage
  if (dist3D >= blastRadius || dist3D < 1e-4) {
    return { damage: 0, inRange: false, occluded: false, dist3D };
  }

  // 3D Line-of-sight raycast from bloater burst origin to target
  const dir = new THREE.Vector3(dx / dist3D, dy / dist3D, dz / dist3D);
  const hits = rayWorldAll(new THREE.Vector3(b.x, b.y, b.z), dir, colliders, dist3D);

  // Find if any solid structure (catwalk deck, floor, container, or wall) occludes the blast
  const occluder = hits.find((h) => !h.penetrable && h.distance < dist3D - 0.22);
  if (occluder) {
    return { damage: 0, inRange: true, occluded: true, dist3D, occluder };
  }

  // Falloff linearly from peak * 0.75 at center down to 0 at perimeter
  const falloff = 1 - dist3D / blastRadius;
  const damage = Math.round(peakDamage * 0.75 * falloff);
  return { damage, inRange: true, occluded: false, dist3D };
}

/**
 * Continuous Collision Detection (CCD) for spitter acid projectiles.
 * Traces the flight segment between frames, preventing tunneling through thin depot shutters or walls.
 */
export function stepAcidProjectileCCD({
  from,
  vel,
  dt,
  gravity = 22,
  colliders = [],
  playerPos = null,
  playerChestHeight = 0.95,
  playerRadius = 0.45,
}) {
  const nextVel = vel.clone();
  nextVel.y -= gravity * dt;

  const step = nextVel.clone().multiplyScalar(dt);
  const stepDist = step.length();
  if (stepDist < 1e-5) {
    return { hit: false, nextPos: from.clone(), nextVel };
  }

  const dir = step.clone().normalize();

  // 1. Check solid obstacles along the segment
  const hits = rayWorldAll(from, dir, colliders, stepDist + 0.04);
  const solidHit = hits.find((h) => !h.penetrable && h.distance <= stepDist);

  // 2. Check player hit along segment (if provided)
  let hitPlayer = false;
  let playerDist = Infinity;
  let playerImpactPoint = null;

  if (playerPos) {
    const chest = new THREE.Vector3(playerPos.x, playerPos.y + playerChestHeight, playerPos.z);
    // Project chest onto ray segment
    const vToChest = chest.clone().sub(from);
    const proj = vToChest.dot(dir);
    if (proj >= 0 && proj <= stepDist + playerRadius) {
      const closestPoint = from.clone().addScaledVector(dir, proj);
      if (closestPoint.distanceTo(chest) <= playerRadius + 0.16) {
        hitPlayer = true;
        playerDist = Math.max(0, proj);
        playerImpactPoint = closestPoint;
      }
    }
  }

  // Player hit takes priority if closer than wall
  if (hitPlayer && (!solidHit || playerDist < solidHit.distance)) {
    return {
      hit: true,
      hitType: 'player',
      point: playerImpactPoint,
      nextPos: playerImpactPoint,
      nextVel,
    };
  }

  // Obstacle hit (e.g. closed metal shutter)
  if (solidHit) {
    const impactPoint = from.clone().addScaledVector(dir, solidHit.distance);
    return {
      hit: true,
      hitType: 'obstacle',
      point: impactPoint,
      normal: solidHit.normal,
      nextPos: impactPoint,
      nextVel,
    };
  }

  // Ground check
  const nextPos = from.clone().add(step);
  if (nextPos.y <= 0.12) {
    nextPos.y = 0.025;
    return {
      hit: true,
      hitType: 'ground',
      point: nextPos,
      nextPos,
      nextVel,
    };
  }

  return {
    hit: false,
    hitType: null,
    nextPos,
    nextVel,
  };
}

/**
 * Tactical Chain Reaction Detonations.
 * When a bloater or explosive barrel detonates, checks nearby barrels and bloaters,
 * triggering cascading chain reactions.
 */
export function evaluateChainReaction({
  origin,
  blastRadius,
  blastDamage,
  barrels = [],
  zombies = [],
  colliders = [],
  ctx = {},
}) {
  const triggeredBarrels = [];
  const triggeredBloaters = [];

  // 1. Check nearby explosive barrels
  for (let i = 0; i < barrels.length; i++) {
    const b = barrels[i];
    if (!b.active) continue;
    const dist = Math.hypot(b.pos.x - origin.x, b.pos.z - origin.z);
    if (dist <= blastRadius) {
      b.hp -= blastDamage * (1 - dist / blastRadius);
      if (b.hp <= 0) {
        b.active = false;
        triggeredBarrels.push(b);
      }
    }
  }

  // 2. Check nearby bloaters
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive || z.type !== 'bloater') continue;
    const zPos = z.group ? z.group.position : z.pos;
    if (!zPos) continue;
    const res = calculateBloaterBurstDamage({
      bloaterPos: origin,
      targetPos: zPos,
      blastRadius,
      peakDamage: blastDamage,
      colliders,
    });
    if (res.inRange && !res.occluded && res.damage > 0) {
      z.hp -= res.damage;
      if (z.hp <= 0) {
        triggeredBloaters.push(z);
      }
    }
  }

  return { triggeredBarrels, triggeredBloaters };
}

/**
 * Creates an electrified puddle on the street from a downed high-voltage power line (Day 16).
 */
export function createElectrifiedPuddle(pos, opts = {}) {
  const cfg = HAZARD_CONFIG.electrifiedPuddle;
  return {
    id: 'elec_' + Math.random().toString(36).slice(2, 9),
    pos: new THREE.Vector3(pos.x, pos.y !== undefined ? pos.y : 0.022, pos.z),
    radius: opts.radius || 2.2,
    duration: opts.duration || cfg.duration,
    elapsed: 0,
    active: true,
    electrified: true,
    shockDps: opts.shockDps || cfg.shockDps,
    stunDuration: opts.stunDuration || cfg.stunDuration,
    arcTimer: 0,
  };
}

/**
 * Electrifies an existing asphalt puddle.
 */
export function electrifyPuddle(puddle, duration = 8.0) {
  if (!puddle) return;
  puddle.electrified = true;
  puddle.duration = duration;
  puddle.elapsed = 0;
  puddle.active = true;
  puddle.shockDps = HAZARD_CONFIG.electrifiedPuddle.shockDps;
  puddle.stunDuration = HAZARD_CONFIG.electrifiedPuddle.stunDuration;
}

/**
 * Updates an electrified puddle: applies shock DoT and paralyzes/stuns zombies for 3.5 seconds.
 */
export function updateElectrifiedPuddle(puddle, dt, player, zombies, ctx = {}) {
  if (!puddle || !puddle.active || !puddle.electrified) return;
  puddle.elapsed += dt;
  if (puddle.elapsed >= puddle.duration) {
    puddle.electrified = false;
    puddle.active = false;
    return;
  }

  puddle.arcTimer = (puddle.arcTimer || 0) - dt;
  const emitArc = puddle.arcTimer <= 0;
  if (emitArc) {
    puddle.arcTimer = HAZARD_CONFIG.electrifiedPuddle.arcTickInterval;
    if (ctx.spawnParticles) {
      ctx.spawnParticles(puddle.pos, 3, 'spark', 0.8);
    }
  }

  // Paralyze and shock zombies
  if (zombies && zombies.length) {
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (!z.alive) continue;
      const zPos = z.group ? z.group.position : z.pos;
      if (!zPos) continue;
      const dist = Math.hypot(zPos.x - puddle.pos.x, zPos.z - puddle.pos.z);
      if (dist <= puddle.radius && Math.abs(zPos.y - puddle.pos.y) < 1.0) {
        // Shock DoT
        if (typeof z.takeDamage === 'function') {
          z.takeDamage(puddle.shockDps * dt, 'body', ctx);
        }
        // Paralyze / stun in place for 3.5 seconds
        z.stunTimer = Math.max(z.stunTimer || 0, puddle.stunDuration);
        z.staggerTimer = Math.max(z.staggerTimer || 0, puddle.stunDuration);
        if (emitArc && ctx.spawnParticles) {
          ctx.spawnParticles(zPos, 2, 'spark', 0.9);
        }
      }
    }
  }

  // Shock player if stepping in electrified water
  if (player && player.pos) {
    const pDist = Math.hypot(player.pos.x - puddle.pos.x, player.pos.z - puddle.pos.z);
    if (pDist <= puddle.radius && Math.abs(player.pos.y - puddle.pos.y) < 1.0) {
      player.inElectrifiedWater = true;
      const pDmg = 16.0 * dt;
      if (ctx.damagePlayer) {
        ctx.damagePlayer(pDmg, null);
      } else if (player.health !== undefined) {
        player.health = Math.max(0, player.health - pDmg);
      }
      if (emitArc && ctx.audio && typeof ctx.audio.electricShock === 'function') {
        ctx.audio.electricShock();
      }
    }
  }
}

/**
 * Creates a shootable transformer box / utility pole (Day 16).
 */
export function createTransformerBox(pos, opts = {}) {
  const cfg = HAZARD_CONFIG.transformer;
  return {
    id: 'transformer_' + Math.random().toString(36).slice(2, 9),
    pos: new THREE.Vector3(pos.x, pos.y, pos.z),
    originalPos: new THREE.Vector3(pos.x, pos.y, pos.z),
    wireEndPos: new THREE.Vector3(pos.x, pos.y, pos.z),
    hp: opts.hp || cfg.hp,
    alive: true,
    fallen: false,
    wireGrounded: false,
    radius: opts.radius || 0.65,
    conductRadius: opts.conductRadius || cfg.conductRadius,
    mesh: opts.mesh || null,
    connectedPuddle: null,
    sparkTimer: 0,
  };
}

/**
 * Damages a transformer box; when ruptured, drops live cable into nearest street puddle.
 */
export function damageTransformerBox(transformer, damage, ctx = {}, puddles = []) {
  if (!transformer || !transformer.alive) return false;
  transformer.hp -= damage;
  if (transformer.hp <= 0) {
    transformer.alive = false;
    transformer.fallen = true;
    // Drops live high-voltage cable down to the pavement
    transformer.wireEndPos.set(
      transformer.pos.x + (Math.random() - 0.5) * 1.6,
      0.04,
      transformer.pos.z + (Math.random() - 0.5) * 1.6
    );
    transformer.wireGrounded = true;

    if (ctx.audio && typeof ctx.audio.transformerExplode === 'function') {
      ctx.audio.transformerExplode(ctx.pan || 0);
    }
    if (ctx.spawnParticles) {
      ctx.spawnParticles(transformer.wireEndPos, 24, 'spark', 1.8);
    }

    // Find nearest puddle within conduct radius (10.0m) to the downed cable
    if (puddles && puddles.length) {
      let nearestPuddle = null;
      let minDist = Infinity;
      for (let i = 0; i < puddles.length; i++) {
        const p = puddles[i];
        const d = Math.hypot(p.pos.x - transformer.wireEndPos.x, p.pos.z - transformer.wireEndPos.z);
        if (d <= transformer.conductRadius && d < minDist) {
          minDist = d;
          nearestPuddle = p;
        }
      }
      if (nearestPuddle) {
        transformer.connectedPuddle = nearestPuddle;
        electrifyPuddle(nearestPuddle, 8.0);
      }
    }
    return true;
  }
  return false;
}

/**
 * Fix for Bug 2: Returns spark emission anchor point strictly grounded to fallen wire/transformer geometry,
 * eliminating floating midair sparks after poles fall.
 */
export function getTransformerSparkOrigin(transformer) {
  if (!transformer) return new THREE.Vector3(0, 0, 0);
  if (transformer.wireGrounded || transformer.fallen) {
    return transformer.wireEndPos.clone();
  }
  return transformer.pos.clone();
}

/**
 * Creates a throwable propane tank physics prop (Day 16).
 */
export function createPropaneTank(pos, opts = {}) {
  const cfg = HAZARD_CONFIG.propaneTank;
  return {
    id: 'propane_' + Math.random().toString(36).slice(2, 9),
    pos: new THREE.Vector3(pos.x, pos.y !== undefined ? pos.y : 0.32, pos.z),
    vel: new THREE.Vector3(0, 0, 0),
    radius: cfg.radius,
    hp: cfg.hp,
    alive: true,
    active: true,
    carried: false,
    inFlight: false,
    landed: true,
    mesh: opts.mesh || null,
    bounciness: 0.35,
    friction: 0.88,
  };
}

/**
 * Player picks up propane tank with [E].
 */
export function pickupPropaneTank(tank, player) {
  if (!tank || !tank.active || tank.carried) return false;
  if (!player || !player.pos) return false;
  const dist = tank.pos.distanceTo(player.pos);
  if (dist > 2.6) return false;

  tank.carried = true;
  tank.inFlight = false;
  tank.landed = false;
  player.carryingPropaneTank = tank;
  return true;
}

/**
 * Throws carried propane tank with ballistic arc physics.
 */
export function throwPropaneTank(tank, origin, aimDir, opts = {}) {
  if (!tank) return null;
  const cfg = HAZARD_CONFIG.propaneTank;
  const throwSpeed = opts.throwSpeed || cfg.throwSpeed;
  const upwardSpeed = opts.upwardSpeed || cfg.upwardSpeed;

  tank.carried = false;
  tank.inFlight = true;
  tank.landed = false;
  tank.pos.set(origin.x, origin.y, origin.z);
  tank.vel.set(
    aimDir.x * throwSpeed,
    aimDir.y * throwSpeed + upwardSpeed,
    aimDir.z * throwSpeed
  );
  return tank;
}

/**
 * Continuous collision detection step for flying/bouncing propane tank.
 */
export function stepPropaneTankCCD(tank, dt, colliders = []) {
  if (!tank || !tank.inFlight) return { hit: false };
  const cfg = HAZARD_CONFIG.propaneTank;
  tank.vel.y -= cfg.gravity * dt;

  const step = tank.vel.clone().multiplyScalar(dt);
  const stepDist = step.length();
  if (stepDist < 1e-4) return { hit: false };

  const dir = step.clone().normalize();
  // Check obstacle collision
  const hits = rayWorldAll(tank.pos, dir, colliders, stepDist + tank.radius);
  const solid = hits.find((h) => !h.penetrable && h.distance <= stepDist);

  if (solid) {
    tank.pos.addScaledVector(dir, Math.max(0, solid.distance - 0.05));
    tank.vel.x *= -tank.bounciness;
    tank.vel.z *= -tank.bounciness;
    tank.vel.y *= tank.friction;
    return { hit: true, type: 'wall', point: tank.pos.clone() };
  }

  tank.pos.add(step);

  // Ground collision
  if (tank.pos.y <= 0.3) {
    tank.pos.y = 0.3;
    if (Math.abs(tank.vel.y) > 1.5) {
      tank.vel.y = -tank.vel.y * tank.bounciness;
      tank.vel.x *= tank.friction;
      tank.vel.z *= tank.friction;
    } else {
      tank.vel.set(0, 0, 0);
      tank.inFlight = false;
      tank.landed = true;
    }
    return { hit: true, type: 'ground', point: tank.pos.clone() };
  }

  return { hit: false };
}

/**
 * High-damage concussive airburst detonation for propane tanks (260 damage, 6.5m blast radius).
 */
export function detonatePropaneTank(tank, zombies = [], player = null, colliders = [], ctx = {}) {
  if (!tank || !tank.active) return { detonated: false, damageDealt: 0, zombiesHit: 0 };
  tank.active = false;
  tank.inFlight = false;
  tank.carried = false;
  tank.alive = false;

  const cfg = HAZARD_CONFIG.propaneTank;
  const blastPos = tank.pos.clone();

  // Concussive audio & heavy screen shake
  if (ctx.audio && typeof ctx.audio.propaneExplosion === 'function') {
    ctx.audio.propaneExplosion(ctx.pan || 0);
  }
  if (ctx.shake) {
    ctx.shake(1.2);
  }
  if (ctx.spawnParticles) {
    ctx.spawnParticles(blastPos, 42, 'spark', 2.8);
  }

  let damageDealt = 0;
  let zombiesHit = 0;

  // Blast zombies (260 peak damage, 6.5m blast radius)
  if (zombies && zombies.length) {
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (!z.alive) continue;
      const zPos = z.group ? z.group.position : z.pos;
      if (!zPos) continue;
      const dmgRes = calculateExplosionDamage(blastPos, zPos, cfg.peakDamage, 40, cfg.blastRadius);
      if (dmgRes.damage > 0) {
        z.takeDamage(dmgRes.damage, 'body', ctx);
        damageDealt += dmgRes.damage;
        zombiesHit++;
        if (z.alive) {
          z.staggerTimer = Math.max(z.staggerTimer || 0, 1.8);
        }
      }
    }
  }

  // Blast player
  if (player && player.pos) {
    const dmgRes = calculateExplosionDamage(blastPos, player.pos, cfg.peakDamage, 20, cfg.blastRadius);
    if (dmgRes.damage > 0) {
      if (ctx.damagePlayer) {
        ctx.damagePlayer(dmgRes.damage, null);
      } else if (player.health !== undefined) {
        player.health = Math.max(0, player.health - dmgRes.damage);
      }
    }
  }

  return { detonated: true, damageDealt, zombiesHit, blastRadius: cfg.blastRadius, peakDamage: cfg.peakDamage };
}

/**
 * Volatile Red Fuel Barrel Detonation (Day 16).
 * Deals 160 radial damage, instantiates fire denial zone, and cleanly deactivates collider (Bug Fix 1).
 */
export function detonateFuelBarrel(barrel, zombies = [], player = null, colliders = [], ctx = {}) {
  if (!barrel || !barrel.active) return { detonated: false, damageDealt: 0 };
  barrel.active = false;
  barrel.exploded = true;

  // Bug Fix 1: Deactivate barrel collider to prevent collision hitches/snags
  if (barrel.collider) {
    barrel.collider.active = false;
  }

  const cfg = HAZARD_CONFIG.barrels.fuel;
  const blastPos = barrel.pos.clone();

  // Audio & particles
  if (ctx.audio && typeof ctx.audio.explosion === 'function') {
    ctx.audio.explosion(ctx.pan || 0, 15);
  }
  if (ctx.spawnParticles) {
    ctx.spawnParticles(blastPos, 32, 'spark', 2.0);
  }

  // Lingering expanding firewall denial zone (createFirePool)
  let firePool = null;
  if (typeof ctx.spawnFirePool === 'function') {
    firePool = ctx.spawnFirePool(blastPos, {
      radius: cfg.fireRadius,
      poolDuration: cfg.fireDuration,
      dps: 36,
      burnDuration: 3.2,
      burnDps: 16,
    });
  } else {
    firePool = createFirePool(blastPos, {
      radius: cfg.fireRadius,
      poolDuration: cfg.fireDuration,
      dps: 36,
      burnDuration: 3.2,
      burnDps: 16,
    });
  }

  let damageDealt = 0;
  let zombiesHit = 0;

  // 160 radial damage to nearby horde members
  if (zombies && zombies.length) {
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (!z.alive) continue;
      const zPos = z.group ? z.group.position : z.pos;
      if (!zPos) continue;
      const dmgRes = calculateExplosionDamage(blastPos, zPos, cfg.peakDamage, 30, cfg.blastRadius);
      if (dmgRes.damage > 0) {
        z.takeDamage(dmgRes.damage, 'body', ctx);
        damageDealt += dmgRes.damage;
        zombiesHit++;
      }
    }
  }

  // Player damage with line of sight
  if (player && player.pos) {
    const dmgRes = calculateExplosionDamage(blastPos, player.pos, cfg.peakDamage, 15, cfg.blastRadius);
    if (dmgRes.damage > 0) {
      if (ctx.damagePlayer) {
        ctx.damagePlayer(dmgRes.damage, null);
      } else if (player.health !== undefined) {
        player.health = Math.max(0, player.health - dmgRes.damage);
      }
    }
  }

  // Spawn decaying debris item
  const debris = {
    id: 'debris_' + barrel.id,
    pos: blastPos.clone(),
    life: HAZARD_CONFIG.barrelDebris.decayDuration,
    maxLife: HAZARD_CONFIG.barrelDebris.decayDuration,
    active: true,
    mesh: barrel.mesh || null,
  };

  return {
    detonated: true,
    damageDealt,
    zombiesHit,
    firePool,
    debris,
    colliderDeactivated: !!barrel.collider && !barrel.collider.active,
  };
}

/**
 * Decays barrel debris over 5.0 seconds and removes from scene cleanly (Bug Fix 1).
 */
export function updateBarrelDebris(debrisList, dt, scene = null) {
  if (!debrisList || !debrisList.length) return;
  for (let i = debrisList.length - 1; i >= 0; i--) {
    const d = debrisList[i];
    if (!d.active) {
      debrisList.splice(i, 1);
      continue;
    }
    d.life -= dt;
    if (d.mesh) {
      const scale = Math.max(0.01, d.life / d.maxLife);
      d.mesh.scale.set(scale, scale * 0.4, scale);
    }
    if (d.life <= 0) {
      d.active = false;
      if (scene && d.mesh) {
        scene.remove(d.mesh);
      }
      debrisList.splice(i, 1);
    }
  }
}
