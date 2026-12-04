import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TEXTURE_MEMORY_BUDGET_MB,
  estimateTextureAtlasFootprintMB,
} from '../js/lod.js';
import { stepRagdollBatch } from '../js/pool.js';

test('Day 30: Procedural texture atlas footprint stays well below 35 MB budget', () => {
  const proceduralTextures = [
    { width: 512, height: 512 },
    { width: 512, height: 512 },
    { width: 256, height: 256 },
    { width: 256, height: 256 },
    { width: 64, height: 64 },
    { width: 64, height: 64 },
  ];
  const mb = estimateTextureAtlasFootprintMB(proceduralTextures);
  assert.ok(mb > 0 && mb < TEXTURE_MEMORY_BUDGET_MB, `Expected < ${TEXTURE_MEMORY_BUDGET_MB} MB, got ${mb.toFixed(2)} MB`);
});

test('Day 30: stepRagdollBatch integrates trajectories and settles bodies cleanly at floor', () => {
  const bodies = [
    { x: 0, y: 1.5, z: 0, vx: 2.0, vy: 1.0, vz: -1.5, settled: false },
    { x: 3, y: 0.5, z: 1, vx: 0.05, vy: 0, vz: 0.02, settled: false },
  ];

  for (let i = 0; i < 120; i++) {
    stepRagdollBatch(bodies, 0.016, 22, 0.04);
  }

  assert.equal(bodies[0].y, 0.04);
  assert.equal(bodies[0].settled, true);
  assert.equal(bodies[1].y, 0.04);
  assert.equal(bodies[1].settled, true);
});
