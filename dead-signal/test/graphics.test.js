import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUALITY_TIERS,
  normalizeGraphicsSettings,
  detectSystemConfig,
  resolveRenderProfile,
  createAdaptiveState,
  stepAdaptivePerformance,
} from '../js/graphics.js';

test('detectSystemConfig classifies low-end mobile, software renderer, and high-end desktop accurately', () => {
  const sw = detectSystemConfig({
    cores: 8,
    memoryGb: 16,
    dpr: 2,
    isTouch: false,
    gpu: { rendererName: 'Google SwiftShader', maxTextureSize: 4096, softwareRenderer: true },
  });
  assert.equal(sw.recommendedTier, 0);
  assert.equal(sw.recommendedResolutionScale, 0.75);

  const lowMobile = detectSystemConfig({
    cores: 4,
    memoryGb: 3,
    dpr: 2,
    isTouch: true,
    gpu: { rendererName: 'Mali-G52', maxTextureSize: 4096, softwareRenderer: false },
  });
  assert.equal(lowMobile.recommendedTier, 0);
  assert.equal(lowMobile.recommendedTargetFps, 45);

  const highDesktop = detectSystemConfig({
    cores: 12,
    memoryGb: 16,
    dpr: 1.5,
    isTouch: false,
    gpu: { rendererName: 'NVIDIA GeForce RTX 4070', maxTextureSize: 16384, softwareRenderer: false },
  });
  assert.equal(highDesktop.recommendedTier, 3);
  assert.equal(highDesktop.recommendedTargetFps, 60);
});

test('normalizeGraphicsSettings clamps out-of-range values and preserves valid overrides', () => {
  const norm = normalizeGraphicsSettings({
    preset: 'ultra',
    autoOptimize: false,
    targetFps: 120,
    resolutionScale: 2.5,
    shadows: 'off',
    postFx: 'off',
    lod: 'near',
    showPerf: true,
  });
  assert.equal(norm.preset, 'ultra');
  assert.equal(norm.autoOptimize, false);
  assert.equal(norm.targetFps, 120);
  assert.equal(norm.resolutionScale, 1.5);
  assert.equal(norm.shadows, 'off');
  assert.equal(norm.postFx, 'off');
  assert.equal(norm.lod, 'near');
  assert.equal(norm.showPerf, true);
});

test('resolveRenderProfile applies resolution scale, shadows, post-FX, and LOD overrides', () => {
  const profile = resolveRenderProfile({
    gfx: { preset: 'high', autoOptimize: false, resolutionScale: 0.75, shadows: 'off', postFx: 'off', lod: 'near' },
    activeTier: 2,
    dynamicScale: 0.7,
    isTouch: false,
    devicePixelRatio: 2,
  });
  assert.equal(profile.tier.id, 'high');
  assert.equal(profile.shadowsEnabled, false);
  assert.equal(profile.shadowMapSize, 0);
  assert.equal(profile.gradeEnabled, false);
  assert.equal(profile.lodScale, 0.65);
  assert.ok(Math.abs(profile.pixelRatio - 1.5 * 0.75) < 1e-6);
});

test('stepAdaptivePerformance scales resolution down first on low FPS, then quality tier, and recovers on headroom', () => {
  const state = createAdaptiveState(2, 1.0);
  const gfx = normalizeGraphicsSettings({ preset: 'auto', autoOptimize: true, targetFps: 60 });
  state.perfCooldown = 0;

  // Simulate ~30 FPS for 2.5s -> should step down dynamicScale first
  for (let i = 0; i < 75; i++) {
    stepAdaptivePerformance(state, 1 / 30, { gfx });
  }
  assert.ok(state.dynamicScale < 1.0, `Expected dynamicScale < 1.0, got ${state.dynamicScale}`);
  assert.equal(state.activeTier, 2);

  // Force cooldown to 0 and continue low FPS until tier drops
  for (let round = 0; round < 4; round++) {
    state.perfCooldown = 0;
    for (let i = 0; i < 75; i++) {
      stepAdaptivePerformance(state, 1 / 25, { gfx });
    }
  }
  assert.ok(state.activeTier < 2, `Expected activeTier < 2, got ${state.activeTier}`);

  // Simulate sustained 60 FPS headroom -> should recover scale/tier
  const lowTier = state.activeTier;
  const lowScale = state.dynamicScale;
  for (let round = 0; round < 4; round++) {
    state.perfCooldown = 0;
    for (let i = 0; i < 140; i++) {
      stepAdaptivePerformance(state, 1 / 60, { gfx });
    }
  }
  assert.ok(state.activeTier > lowTier || state.dynamicScale > lowScale, 'Expected adaptive recovery on 60 FPS headroom');
  assert.equal(QUALITY_TIERS.length, 4);
});
