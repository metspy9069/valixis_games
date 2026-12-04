// Deployable Traps & Automated Defense Gear for Dead Signal (Day 17).
// Implements:
// 1. Claymore Tripmines: Directional anti-personnel mine with red laser sensor (220 forward dmg).
//    - Bug Fix 1: Friendly safety discrimination (IFF) prevents detonating on player's own footsteps.
// 2. Deployable Sentry Turret: Automated 9mm turret with 150 rounds and 90-degree tracking arc.
//    - Bug Fix 2: Strict 3D line-of-sight checks prevent firing through closed walls or solid obstacles.
// 3. Barbed Wire Coils: Deployable razor wire obstacle that slows zombies by 70% and deals DoT.
// 4. TrapManager: Central placement, tracking, collision integration, and lifecycle manager.

import * as THREE from 'three';
import { rayWorldAll } from './ballistics.js';

export const TRAP_CONFIG = {
  claymore: {
    name: 'Claymore',
    armDelay: 1.0,
    range: 3.5,
    triggerAngle: Math.PI / 3, // 60 degrees forward trigger cone (±30°)
    blastRange: 4.5,
    damage: 220,
    rearDamage: 40,
    rearRadius: 1.5,
    maxCarry: 3,
  },
  sentry: {
    name: 'Sentry Turret',
    armDelay: 1.5,
    maxAmmo: 150,
    range: 18.0,
    trackingArc: Math.PI / 2, // 90 degrees total tracking arc (±45°)
    fireRate: 0.1, // 10 rounds per second
    damagePerRound: 18,
    turnSpeed: 4.5,
    hp: 100,
    maxCarry: 1,
  },
  barbedWire: {
    name: 'Barbed Wire',
    slowFactor: 0.30, // 70% movement slow (speed multiplier = 0.30)
    dps: 24.0,
    width: 2.2,
    depth: 0.8,
    maxHp: 250,
    degradeRate: 6.0, // HP lost per second under zombie contact
    maxCarry: 4,
  },
};

/**
 * Creates a placeable directional Claymore Tripmine.
 */
export function createClaymore(pos, yaw = 0, opts = {}) {
  const cfg = TRAP_CONFIG.claymore;
  const p = new THREE.Vector3(pos.x, pos.y !== undefined ? pos.y : 0.05, pos.z);
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();

  return {
    id: 'claymore_' + Math.random().toString(36).slice(2, 9),
    type: 'claymore',
    pos: p,
    yaw,
    forward,
    armed: false,
    armTimer: opts.armDelay !== undefined ? opts.armDelay : cfg.armDelay,
    active: true,
    detonated: false,
    mesh: opts.mesh || null,
    laserMesh: opts.laserMesh || null,
  };
}

/**
 * Updates a Claymore mine.
 * Solves Bug 1: Player footsteps NEVER detonate the mine (strictly evaluates infected horde members).
 */
export function updateClaymore(mine, dt, zombies = [], player = null, colliders = [], ctx = {}) {
  if (!mine || !mine.active || mine.detonated) return null;

  // Arming sequence
  if (mine.armTimer > 0) {
    mine.armTimer -= dt;
    if (mine.armTimer <= 0) {
      mine.armed = true;
      if (ctx.audio && typeof ctx.audio.claymoreArm === 'function') {
        const pan = ctx.panOf ? ctx.panOf(mine.pos) : 0;
        ctx.audio.claymoreArm(pan);
      }
      if (mine.laserMesh) {
        mine.laserMesh.visible = true;
      }
    }
    return null;
  }

  // Bug Fix 1: Friendly safety discrimination (IFF).
  // Player footsteps/movement NEVER trigger detonation!
  // We strictly check active infected horde members crossing the 60° laser cone.
  const cfg = TRAP_CONFIG.claymore;
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const zPos = z.group ? z.group.position : z.pos;
    if (!zPos) continue;

    const dist = mine.pos.distanceTo(zPos);
    if (dist <= cfg.range) {
      // Check forward 60° arc (±30°)
      const dirToZ = new THREE.Vector3().subVectors(zPos, mine.pos).normalize();
      const dot = mine.forward.dot(dirToZ);
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));

      if (angle <= cfg.triggerAngle / 2) {
        // Line-of-sight check to ensure mine doesn't trigger through solid walls
        const hits = rayWorldAll(mine.pos, dirToZ, colliders, dist);
        const wall = hits.find((h) => !h.penetrable && h.distance < dist - 0.2);
        if (!wall) {
          // Tripwire tripped by zombie!
          return detonateClaymore(mine, zombies, player, colliders, ctx);
        }
      }
    }
  }

  return null;
}

/**
 * Detonates a Claymore mine, blasting 220 directional damage in a 60° cone.
 */
export function detonateClaymore(mine, zombies = [], player = null, colliders = [], ctx = {}) {
  if (!mine || !mine.active) return { detonated: false, damageDealt: 0, zombiesHit: 0 };
  mine.active = false;
  mine.detonated = true;

  if (mine.laserMesh) mine.laserMesh.visible = false;
  if (mine.mesh && ctx.scene) {
    ctx.scene.remove(mine.mesh);
  }

  const cfg = TRAP_CONFIG.claymore;
  const blastPos = mine.pos.clone();
  const pan = ctx.panOf ? ctx.panOf(blastPos) : (ctx.pan || 0);

  if (ctx.audio && typeof ctx.audio.claymoreDetonate === 'function') {
    ctx.audio.claymoreDetonate(pan);
  }
  if (ctx.shake) {
    ctx.shake(0.9);
  }
  if (ctx.spawnParticles) {
    ctx.spawnParticles(blastPos, 36, 'spark', 2.6);
  }

  let damageDealt = 0;
  let zombiesHit = 0;

  // 1. Directional forward fragmentation blast (220 damage, 4.5m range, 60° arc)
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const zPos = z.group ? z.group.position : z.pos;
    if (!zPos) continue;

    const dist = blastPos.distanceTo(zPos);
    if (dist <= cfg.blastRange) {
      const dirToZ = new THREE.Vector3().subVectors(zPos, blastPos).normalize();
      const dot = mine.forward.dot(dirToZ);
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));

      // Primary forward blast zone
      if (angle <= cfg.triggerAngle / 2 + 0.12) {
        // Line-of-sight check
        const hits = rayWorldAll(blastPos, dirToZ, colliders, dist);
        const wall = hits.find((h) => !h.penetrable && h.distance < dist - 0.22);
        if (!wall) {
          const falloff = 1 - (dist / cfg.blastRange);
          const dmg = Math.round(cfg.damage * (0.65 + 0.35 * falloff));
          z.takeDamage(dmg, 'body', ctx);
          damageDealt += dmg;
          zombiesHit++;
          if (z.alive) {
            z.staggerTimer = Math.max(z.staggerTimer || 0, 1.8);
          }
        }
      } else if (dist <= cfg.rearRadius) {
        // Secondary mild rear/flank concussion
        const dmg = Math.round(cfg.rearDamage * (1 - dist / cfg.rearRadius));
        z.takeDamage(dmg, 'body', ctx);
        damageDealt += dmg;
        zombiesHit++;
      }
    }
  }

  // 2. Rear concussion to player if standing right behind it
  if (player && player.pos) {
    const pDist = blastPos.distanceTo(player.pos);
    if (pDist <= cfg.rearRadius) {
      const pDmg = Math.round(cfg.rearDamage * (1 - pDist / cfg.rearRadius));
      if (ctx.damagePlayer) {
        ctx.damagePlayer(pDmg, null);
      } else if (player.health !== undefined) {
        player.health = Math.max(0, player.health - pDmg);
      }
    }
  }

  return { detonated: true, damageDealt, zombiesHit, mine };
}

/**
 * Creates an automated Deployable Sentry Turret.
 */
export function createSentryTurret(pos, yaw = 0, opts = {}) {
  const cfg = TRAP_CONFIG.sentry;
  const p = new THREE.Vector3(pos.x, pos.y !== undefined ? pos.y : 0.05, pos.z);
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
  const muzzlePos = new THREE.Vector3(p.x, p.y + 0.68, p.z);

  return {
    id: 'sentry_' + Math.random().toString(36).slice(2, 9),
    type: 'sentry',
    pos: p,
    baseYaw: yaw,
    currentYaw: yaw,
    forward,
    muzzlePos,
    ammo: opts.ammo !== undefined ? opts.ammo : cfg.maxAmmo,
    // Day 22: FEED MECHANISM raises the magazine, so the ceiling has to move
    // with the belt or the turret would reload itself down to the stock size.
    maxAmmo: opts.maxAmmo !== undefined ? opts.maxAmmo : cfg.maxAmmo,
    fireCooldown: 0,
    armTimer: opts.armDelay !== undefined ? opts.armDelay : cfg.armDelay,
    armed: false,
    active: true,
    currentTarget: null,
    hp: opts.hp || cfg.hp,
    mesh: opts.mesh || null,
    headMesh: opts.headMesh || null,
    dryPlayed: false,
  };
}

/**
 * Updates Sentry Turret target tracking, line-of-sight verification, and rapid 9mm firing.
 * Solves Bug 2: Strict 3D line-of-sight checks prevent firing through closed walls.
 */
export function updateSentryTurret(sentry, dt, zombies = [], colliders = [], ctx = {}) {
  if (!sentry || !sentry.active) return null;

  // Arming sequence
  if (sentry.armTimer > 0) {
    sentry.armTimer -= dt;
    if (sentry.armTimer <= 0) {
      sentry.armed = true;
      if (ctx.audio && typeof ctx.audio.sentryDeploy === 'function') {
        const pan = ctx.panOf ? ctx.panOf(sentry.pos) : 0;
        ctx.audio.sentryDeploy(pan);
      }
    }
    return null;
  }

  // Ammo check
  if (sentry.ammo <= 0) {
    sentry.active = false;
    if (!sentry.dryPlayed) {
      sentry.dryPlayed = true;
      if (ctx.audio && typeof ctx.audio.sentryDry === 'function') {
        const pan = ctx.panOf ? ctx.panOf(sentry.pos) : 0;
        ctx.audio.sentryDry(pan);
      }
      if (sentry.headMesh && sentry.headMesh.userData.optic) {
        sentry.headMesh.userData.optic.material.color.setHex(0x553300); // Amber/off
      }
    }
    return null;
  }

  const cfg = TRAP_CONFIG.sentry;
  let bestTarget = null;
  let bestDist = cfg.range;
  let bestDir = null;

  // Scan for closest valid target in 90° tracking arc (±45°) with STRICT Line of Sight (Bug 2)
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const zPos = z.group ? z.group.position : z.pos;
    if (!zPos) continue;

    const chestPos = new THREE.Vector3(zPos.x, zPos.y + (z.isCrawler ? 0.35 : 0.95), zPos.z);
    const dist = sentry.muzzlePos.distanceTo(chestPos);

    if (dist <= bestDist) {
      const dir = new THREE.Vector3().subVectors(chestPos, sentry.muzzlePos).normalize();
      const dot = sentry.forward.dot(dir);
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));

      // 90° tracking arc constraint (±45°)
      if (angle <= cfg.trackingArc / 2) {
        // Bug Fix 2: Strict 3D Line-of-sight raycast against world colliders
        const hits = rayWorldAll(sentry.muzzlePos, dir, colliders, dist);
        const occluder = hits.find((h) => !h.penetrable && h.distance < dist - 0.25);

        // If no solid wall/door/barricade blocks the trajectory, candidate is valid!
        if (!occluder) {
          bestDist = dist;
          bestTarget = { zombie: z, chestPos, dir, dist };
        }
      }
    }
  }

  sentry.currentTarget = bestTarget ? bestTarget.zombie : null;

  if (bestTarget) {
    // Steer turret head toward target
    const targetAngle = Math.atan2(-bestTarget.dir.x, -bestTarget.dir.z);
    sentry.currentYaw = targetAngle;
    if (sentry.headMesh) {
      sentry.headMesh.rotation.y = sentry.currentYaw - sentry.baseYaw;
    }

    sentry.fireCooldown -= dt;
    if (sentry.fireCooldown <= 0) {
      sentry.fireCooldown = cfg.fireRate; // 0.1s cadence
      sentry.ammo--;

      // Deal 18 damage per round
      bestTarget.zombie.takeDamage(cfg.damagePerRound, 'upperTorso', ctx);

      const pan = ctx.panOf ? ctx.panOf(sentry.pos) : 0;
      if (ctx.audio && typeof ctx.audio.sentryFire === 'function') {
        ctx.audio.sentryFire(pan);
      }
      if (ctx.spawnParticles) {
        ctx.spawnParticles(sentry.muzzlePos, 2, 'spark', 1.4);
      }
      if (ctx.spawnTracer) {
        ctx.spawnTracer(sentry.muzzlePos, bestTarget.chestPos);
      }

      return {
        fired: true,
        target: bestTarget.zombie,
        remainingAmmo: sentry.ammo,
        dist: bestTarget.dist,
      };
    }
  } else {
    // Idle sweep / cooldown decay
    sentry.fireCooldown = Math.max(0, sentry.fireCooldown - dt);
  }

  return null;
}

/**
 * Creates a deployable Barbed Wire Coil obstacle.
 */
export function createBarbedWire(pos, yaw = 0, opts = {}) {
  const cfg = TRAP_CONFIG.barbedWire;
  const p = new THREE.Vector3(pos.x, pos.y !== undefined ? pos.y : 0.05, pos.z);

  return {
    id: 'wire_' + Math.random().toString(36).slice(2, 9),
    type: 'barbedwire',
    pos: p,
    yaw,
    width: opts.width || cfg.width,
    depth: opts.depth || cfg.depth,
    hp: opts.hp || cfg.maxHp,
    maxHp: cfg.maxHp,
    slowFactor: opts.slowFactor !== undefined ? opts.slowFactor : cfg.slowFactor,
    dps: opts.dps !== undefined ? opts.dps : cfg.dps,
    degradeRate: opts.degradeRate !== undefined ? opts.degradeRate : cfg.degradeRate,
    active: true,
    snagTimer: 0,
    mesh: opts.mesh || null,
  };
}

/**
 * Updates Barbed Wire Coil: applies 70% movement slow, 24 DPS flesh shredding, and durability degradation.
 */
export function updateBarbedWire(wire, dt, zombies = [], ctx = {}) {
  if (!wire || !wire.active) return null;

  let anyContact = false;
  const radius = wire.width / 2 + 0.35;

  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const zPos = z.group ? z.group.position : z.pos;
    if (!zPos) continue;

    const dist = Math.hypot(zPos.x - wire.pos.x, zPos.z - wire.pos.z);
    if (dist <= radius && Math.abs(zPos.y - wire.pos.y) < 1.2) {
      anyContact = true;

      // 1. Slow zombie speed by 70% (speed multiplier = 0.30)
      z.hazardSpeedMul = Math.min(z.hazardSpeedMul !== undefined ? z.hazardSpeedMul : 1.0, wire.slowFactor);

      // 2. Flesh shredding DoT (24 DPS)
      const dmg = wire.dps * dt;
      z.takeDamage(dmg, 'limb', ctx);

      // 3. Audio & blood particles
      wire.snagTimer -= dt;
      if (wire.snagTimer <= 0) {
        wire.snagTimer = 0.32;
        if (ctx.spawnParticles) {
          ctx.spawnParticles(zPos, 3, 'blood', 0.65);
        }
        if (ctx.audio && typeof ctx.audio.barbedWireSnag === 'function') {
          const pan = ctx.panOf ? ctx.panOf(wire.pos) : 0;
          ctx.audio.barbedWireSnag(pan);
        }
      }
    }
  }

  // Degrade wire health while contacting horde
  if (anyContact) {
    wire.hp -= wire.degradeRate * dt;
    if (wire.hp <= 0) {
      wire.active = false;
      if (wire.mesh && ctx.scene) {
        ctx.scene.remove(wire.mesh);
      }
      return { broken: true, wire };
    }
  }

  return { contact: anyContact, remainingHp: wire.hp };
}

/**
 * Central Trap & Defense Gear Manager.
 */
export class TrapManager {
  constructor(scene = null, audio = null) {
    this.scene = scene;
    this.audio = audio;
    this.claymores = [];
    this.sentries = [];
    this.barbedWires = [];
  }

  deployClaymore(pos, yaw, mesh = null, laserMesh = null) {
    const mine = createClaymore(pos, yaw, { mesh, laserMesh });
    if (this.scene && mesh) this.scene.add(mesh);
    this.claymores.push(mine);
    return mine;
  }

  deploySentry(pos, yaw, mesh = null, headMesh = null, opts = {}) {
    const sentry = createSentryTurret(pos, yaw, { mesh, headMesh, ...opts });
    if (this.scene && mesh) this.scene.add(mesh);
    this.sentries.push(sentry);
    return sentry;
  }

  deployBarbedWire(pos, yaw, mesh = null) {
    const wire = createBarbedWire(pos, yaw, { mesh });
    if (this.scene && mesh) this.scene.add(mesh);
    this.barbedWires.push(wire);
    return wire;
  }

  update(dt, zombies = [], player = null, colliders = [], ctx = {}) {
    const activeCtx = Object.assign({ scene: this.scene, audio: this.audio }, ctx);

    // 1. Claymores
    for (let i = this.claymores.length - 1; i >= 0; i--) {
      const mine = this.claymores[i];
      if (!mine.active) {
        this.claymores.splice(i, 1);
        continue;
      }
      updateClaymore(mine, dt, zombies, player, colliders, activeCtx);
    }

    // 2. Sentries
    for (let i = this.sentries.length - 1; i >= 0; i--) {
      const sentry = this.sentries[i];
      if (!sentry.active && sentry.ammo <= 0) {
        // Expended sentry remains as a physical prop
      }
      updateSentryTurret(sentry, dt, zombies, colliders, activeCtx);
    }

    // 3. Barbed Wire
    for (let i = this.barbedWires.length - 1; i >= 0; i--) {
      const wire = this.barbedWires[i];
      if (!wire.active) {
        this.barbedWires.splice(i, 1);
        continue;
      }
      updateBarbedWire(wire, dt, zombies, activeCtx);
    }
  }

  reset() {
    if (this.scene) {
      for (const m of this.claymores) {
        if (m.mesh) this.scene.remove(m.mesh);
      }
      for (const s of this.sentries) {
        if (s.mesh) this.scene.remove(s.mesh);
      }
      for (const w of this.barbedWires) {
        if (w.mesh) this.scene.remove(w.mesh);
      }
    }
    this.claymores = [];
    this.sentries = [];
    this.barbedWires = [];
  }
}
