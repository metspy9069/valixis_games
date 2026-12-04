/**
 * Day 14: Zombie Memory Pool & Zero-Allocation Recycling System
 *
 * Prevents GC hitches during intense late-game horde waves (60+ active enemies).
 * Dormant zombie entities, Three.js meshes, and skeletal rigs are recycled
 * rather than constantly destroyed and instantiated.
 */

import * as THREE from 'three';
import { Zombie } from './zombie.js';

export class ZombiePool {
  constructor(scene = null, rng = Math.random) {
    this.scene = scene;
    this.rng = rng;
    this.pools = new Map();
    this.totalAllocated = 0;
    this.totalReused = 0;
    this.activeCount = 0;
    this.maxActive = 0;
  }

  getPool(type) {
    let p = this.pools.get(type);
    if (!p) {
      p = [];
      this.pools.set(type, p);
    }
    return p;
  }

  /**
   * Pre-allocates dormant zombie entities into the pool to eliminate initial wave spawn hitching.
   */
  prewarm(type, count = 10) {
    const p = this.getPool(type);
    for (let i = 0; i < count; i++) {
      const dummyPos = new THREE.Vector3(0, -999, 0);
      const z = new Zombie(type, dummyPos, this.rng);
      z.group.visible = false;
      if (this.scene && z.group) {
        this.scene.add(z.group);
      }
      p.push(z);
      this.totalAllocated++;
    }
    return this;
  }

  /**
   * Acquires a recycled zombie of the requested archetype, or instantiates a new one if pool is empty.
   */
  acquire(type, position) {
    const p = this.getPool(type);
    let z;
    if (p.length > 0) {
      z = p.pop();
      if (typeof z.reset === 'function') {
        z.reset(type, position);
      } else {
        z.alive = true;
        z.removed = false;
        z.hp = z.maxHp;
        z.group.position.copy(position);
        z.group.visible = true;
      }
      this.totalReused++;
      if (this.scene && z.group && !z.group.parent) {
        this.scene.add(z.group);
      }
    } else {
      z = new Zombie(type, position, this.rng);
      this.totalAllocated++;
      if (this.scene && z.group) {
        this.scene.add(z.group);
      }
    }

    z.activeInPool = true;
    this.activeCount++;
    if (this.activeCount > this.maxActive) {
      this.maxActive = this.activeCount;
    }
    return z;
  }

  /**
   * Releases an expired or dead zombie entity back into the pool for future reuse.
   */
  release(zombie) {
    if (!zombie || !zombie.activeInPool) return false;
    zombie.activeInPool = false;
    zombie.group.visible = false;
    zombie.alive = false;
    zombie.removed = true;

    const p = this.getPool(zombie.type);
    p.push(zombie);
    this.activeCount = Math.max(0, this.activeCount - 1);
    return true;
  }

  /**
   * Returns current pool diagnostic metrics.
   */
  getStats() {
    const poolSizes = {};
    for (const [type, list] of this.pools.entries()) {
      poolSizes[type] = list.length;
    }
    return {
      totalAllocated: this.totalAllocated,
      totalReused: this.totalReused,
      activeCount: this.activeCount,
      maxActive: this.maxActive,
      poolSizes,
    };
  }

  clear() {
    this.pools.clear();
    this.totalAllocated = 0;
    this.totalReused = 0;
    this.activeCount = 0;
    this.maxActive = 0;
  }
}

// ------------------------------------------------------------------ Day 30: Offloadable Ragdoll Trajectory Batch Solver
export function stepRagdollBatch(bodies = [], dt = 0.016, gravity = 22, floorY = 0.04) {
  let active = 0;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (!b || b.settled) continue;
    b.vy -= gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.y <= floorY) {
      b.y = floorY;
      b.vx *= 0.35;
      b.vz *= 0.35;
      b.vy = 0;
      if (Math.hypot(b.vx, b.vz) < 0.08) {
        b.vx = 0;
        b.vz = 0;
        b.settled = true;
      }
    }
    if (!b.settled) active++;
  }
  return active;
}
