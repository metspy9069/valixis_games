/**
 * Day 14: High-Density Horde Stress Testing & Performance Profiler
 *
 * Verifies that 60+ active zombies, crawlers, and ragdolls run smoothly
 * within a 16.6ms frame budget (>= 60 FPS) with zero garbage-collection spikes.
 */

import * as THREE from 'three';
import { Zombie } from './zombie.js';
import { ZombiePool } from './pool.js';
import { initZombieDismemberment, severZombieLimb } from './dismemberment.js';

export function runHordeStressBenchmark({
  entityCount = 60,
  crawlerRatio = 0.35,
  ragdollRatio = 0.25,
  frames = 60,
  dt = 0.016,
  colliders = [],
  rng = Math.random,
} = {}) {
  const pool = new ZombiePool(null, rng);
  const entities = [];
  const playerPos = new THREE.Vector3(0, 0, 0);

  // 1. Spawn entity mix using memory pool
  for (let i = 0; i < entityCount; i++) {
    const angle = (i / entityCount) * Math.PI * 2;
    const dist = 6.0 + (i % 6) * 3.5;
    const pos = new THREE.Vector3(
      Math.sin(angle) * dist,
      0,
      Math.cos(angle) * dist
    );

    const type = i % 5 === 0 ? 'brute' : i % 3 === 0 ? 'runner' : i % 4 === 0 ? 'lurker' : 'walker';
    const z = pool.acquire(type, pos);

    // Apply crawler or ragdoll states
    if (i < entityCount * crawlerRatio) {
      severZombieLimb(z, 'legL');
      z.isCrawler = true;
    } else if (i < entityCount * (crawlerRatio + ragdollRatio)) {
      z.alive = false;
      z.deadTimer = (i % 3) * 0.8;
    }

    entities.push(z);
  }

  // Context with spatial data
  const ctx = {
    playerPos,
    colliders,
    zombies: entities,
    audio: {
      snarl: () => {},
      groan: () => {},
      hit: () => {},
      death: () => {},
      crawlerHiss: () => {},
      startMusic: () => {},
      setMusicIntensity: () => {},
    },
    panOf: () => 0,
    damage: () => {},
    onDeath: () => {},
  };

  const frameTimes = [];
  let peakFrameTime = 0;

  // 2. Step simulation across frames and profile execution
  for (let f = 0; f < frames; f++) {
    const tStart = performance.now();

    for (let i = 0; i < entities.length; i++) {
      const z = entities[i];
      z.update(dt, ctx);
    }

    const elapsed = performance.now() - tStart;
    frameTimes.push(elapsed);
    if (elapsed > peakFrameTime) peakFrameTime = elapsed;
  }

  // 3. Compute benchmark statistics
  const sum = frameTimes.reduce((a, b) => a + b, 0);
  const meanFrameTime = sum / frameTimes.length;
  const sorted = [...frameTimes].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  const p99 = sorted[Math.floor(sorted.length * 0.99)];
  const fpsEquivalent = meanFrameTime > 0 ? 1000 / meanFrameTime : 9999;

  // 4. Test memory recycling through recycling loop
  const recycleStatsBefore = pool.getStats();
  for (let i = 0; i < entities.length; i++) {
    pool.release(entities[i]);
  }

  // Re-acquire same entities
  const recycledList = [];
  for (let i = 0; i < entityCount; i++) {
    const type = i % 5 === 0 ? 'brute' : i % 3 === 0 ? 'runner' : i % 4 === 0 ? 'lurker' : 'walker';
    recycledList.push(pool.acquire(type, new THREE.Vector3(i, 0, i)));
  }
  const recycleStatsAfterReacquire = pool.getStats();

  return {
    entityCount,
    frames,
    meanFrameTime,
    peakFrameTime,
    p95,
    p99,
    fpsEquivalent,
    passedBudget: meanFrameTime < 16.67,
    poolStats: {
      totalAllocated: recycleStatsAfterReacquire.totalAllocated,
      totalReused: recycleStatsAfterReacquire.totalReused,
      flatAllocation: recycleStatsAfterReacquire.totalAllocated === recycleStatsBefore.totalAllocated,
    },
  };
}
