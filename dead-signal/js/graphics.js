// System configuration auto-detection, adaptive FPS resolution/quality scaling,
// and user-facing graphics profile resolution. Pure logic so Node tests can
// verify every tier, hardware profile, and scaling transition without WebGL.

export const QUALITY_TIERS = [
  { id: 'low', name: 'low', ratio: 0.72, shadow: 0, shadows: false, grade: false, lodScale: 0.48, fxScale: 0.0 },
  { id: 'medium', name: 'medium', ratio: 1.0, shadow: 512, shadows: true, grade: false, lodScale: 0.75, fxScale: 0.5 },
  { id: 'high', name: 'high', ratio: 1.5, shadow: 1024, shadows: true, grade: true, lodScale: 1.0, fxScale: 0.8 },
  { id: 'ultra', name: 'ultra', ratio: 2.0, shadow: 2048, shadows: true, grade: true, lodScale: 1.2, fxScale: 1.0 },
];

export const DEFAULT_GRAPHICS_SETTINGS = {
  preset: 'auto', // 'auto' | 'low' | 'medium' | 'high' | 'ultra'
  autoOptimize: true,
  targetFps: 60, // 30 | 45 | 60 | 120 | 0 (MAX / Unlimited)
  resolutionScale: 1.0, // 0.5 .. 1.5
  brightness: 1.35, // 0.9 .. 2.2 (multiplier on exposure)
  shadows: 'auto', // 'auto' | 'off' | 'low' | 'medium' | 'high'
  postFx: 'auto', // 'auto' | 'on' | 'off'
  lod: 'auto', // 'auto' | 'near' | 'balanced' | 'far'
  showPerf: false,
};

const VALID_PRESETS = new Set(['auto', 'low', 'medium', 'high', 'ultra']);
const VALID_SHADOWS = new Set(['auto', 'off', 'low', 'medium', 'high']);
const VALID_POST_FX = new Set(['auto', 'on', 'off']);
const VALID_LOD = new Set(['auto', 'near', 'balanced', 'far']);
const VALID_FPS = new Set([0, 30, 45, 60, 120]);

export function normalizeGraphicsSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const preset = VALID_PRESETS.has(src.preset) ? src.preset : DEFAULT_GRAPHICS_SETTINGS.preset;
  const targetFpsNum = Number(src.targetFps);
  const targetFps = VALID_FPS.has(targetFpsNum) ? targetFpsNum : DEFAULT_GRAPHICS_SETTINGS.targetFps;
  const resNum = Number(src.resolutionScale);
  const resolutionScale = Number.isFinite(resNum)
    ? Math.max(0.5, Math.min(1.5, Math.round(resNum * 20) / 20))
    : DEFAULT_GRAPHICS_SETTINGS.resolutionScale;
  const brightNum = Number(src.brightness);
  const brightness = Number.isFinite(brightNum)
    ? Math.max(0.9, Math.min(2.2, Math.round(brightNum * 20) / 20))
    : DEFAULT_GRAPHICS_SETTINGS.brightness;

  return {
    preset,
    autoOptimize: src.autoOptimize === undefined ? DEFAULT_GRAPHICS_SETTINGS.autoOptimize : !!src.autoOptimize,
    targetFps,
    resolutionScale,
    brightness,
    shadows: VALID_SHADOWS.has(src.shadows) ? src.shadows : DEFAULT_GRAPHICS_SETTINGS.shadows,
    postFx: VALID_POST_FX.has(src.postFx) ? src.postFx : DEFAULT_GRAPHICS_SETTINGS.postFx,
    lod: VALID_LOD.has(src.lod) ? src.lod : DEFAULT_GRAPHICS_SETTINGS.lod,
    showPerf: !!src.showPerf,
  };
}

export function tierIndexForPreset(preset, fallbackTier = 2) {
  const idx = QUALITY_TIERS.findIndex((t) => t.id === preset);
  return idx >= 0 ? idx : Math.max(0, Math.min(QUALITY_TIERS.length - 1, fallbackTier));
}

export function probeWebGLCapabilities(gl) {
  if (!gl || typeof gl.getParameter !== 'function') {
    return { rendererName: '', maxTextureSize: 4096, softwareRenderer: false };
  }
  let rendererName = '';
  try {
    const ext = gl.getExtension ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    if (ext && ext.UNMASKED_RENDERER_WEBGL) {
      rendererName = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    } else {
      rendererName = String(gl.getParameter(gl.RENDERER) || '');
    }
  } catch (err) {
    rendererName = '';
  }
  let maxTextureSize = 4096;
  try {
    const sz = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
    if (Number.isFinite(sz) && sz > 0) maxTextureSize = sz;
  } catch (err) { /* ignore */ }

  const softwareRenderer = /swiftshader|llvmpipe|software|microsoft basic render|lavapipe/i.test(rendererName);
  return { rendererName, maxTextureSize, softwareRenderer };
}

export function detectSystemConfig(env = {}) {
  const cores = Math.max(1, Number(env.cores) || 4);
  const memoryGb = Number(env.memoryGb) > 0 ? Number(env.memoryGb) : 0;
  const dpr = Math.max(1, Number(env.dpr) || 1);
  const isTouch = !!env.isTouch;
  const gpu = env.gpu || probeWebGLCapabilities(env.gl);
  const rendererName = String(gpu.rendererName || '');
  const softwareRenderer = !!gpu.softwareRenderer;
  const maxTextureSize = Number(gpu.maxTextureSize) || 4096;

  const integratedOrMobileGpu = /intel|uhd|iris|hd graphics|vega\s?\d|mali|adreno|powervr|apple gpu/i.test(rendererName);
  const discreteGpu = /nvidia|geforce|rtx|gtx|radeon|rx\s?\d|arc\s?a/i.test(rendererName) && !softwareRenderer;
  const lowEndMobile = isTouch && (cores <= 4 || (memoryGb > 0 && memoryGb <= 3));
  const weakIntegrated = /intel.*(hd|uhd)\s*(3|4|5|6)\d{2}|intel.*hd graphics\b/i.test(rendererName);

  // Conservative default so laptops and unknown/masked GPUs start smooth
  // instead of booting on High and immediately stuttering down to Low.
  let recommendedTier = 1;
  let recommendedResolutionScale = 0.9;
  let recommendedTargetFps = 60;

  if (softwareRenderer || maxTextureSize <= 2048 || (cores <= 2 && memoryGb > 0 && memoryGb <= 2)) {
    recommendedTier = 0;
    recommendedResolutionScale = 0.75;
  } else if (lowEndMobile || weakIntegrated) {
    recommendedTier = 0;
    recommendedResolutionScale = 0.85;
    recommendedTargetFps = isTouch ? 45 : 60;
  } else if (isTouch) {
    recommendedTier = cores >= 6 && (!memoryGb || memoryGb >= 6) ? 1 : 0;
    recommendedResolutionScale = recommendedTier >= 1 ? 0.9 : 0.8;
  } else if (discreteGpu && cores >= 6 && (!memoryGb || memoryGb >= 8)) {
    recommendedTier = 3;
    recommendedResolutionScale = 1.0;
  } else if (discreteGpu) {
    recommendedTier = 2;
    recommendedResolutionScale = 1.0;
  } else if (!integratedOrMobileGpu && cores >= 8 && (!memoryGb || memoryGb >= 16)) {
    recommendedTier = 2;
    recommendedResolutionScale = 1.0;
  } else if (integratedOrMobileGpu || cores <= 4 || (memoryGb > 0 && memoryGb <= 4)) {
    recommendedTier = cores >= 6 && memoryGb >= 8 ? 1 : 0;
    recommendedResolutionScale = recommendedTier === 0 ? 0.85 : 0.9;
  }

  const parts = [
    QUALITY_TIERS[recommendedTier].name.toUpperCase(),
    isTouch ? 'MOBILE' : 'DESKTOP',
    `${cores}C`,
  ];
  if (memoryGb > 0) parts.push(`${memoryGb}GB`);
  parts.push(`DPR ${dpr.toFixed(1)}`);
  if (softwareRenderer) parts.push('SW-GPU');

  return {
    cores,
    memoryGb,
    dpr,
    isTouch,
    rendererName,
    maxTextureSize,
    softwareRenderer,
    recommendedTier,
    recommendedResolutionScale,
    recommendedTargetFps,
    summary: parts.join(' · '),
  };
}

export function resolveRenderProfile({
  gfx,
  activeTier = 2,
  dynamicScale = 1.0,
  isTouch = false,
  devicePixelRatio = 1,
}) {
  const cfg = normalizeGraphicsSettings(gfx);
  const tierIndex = cfg.preset === 'auto'
    ? Math.max(0, Math.min(QUALITY_TIERS.length - 1, activeTier))
    : tierIndexForPreset(cfg.preset, activeTier);
  const tier = QUALITY_TIERS[tierIndex];

  const baseDpr = Math.max(1, Number(devicePixelRatio) || 1);
  const tierCap = isTouch ? Math.min(1.5, tier.ratio) : tier.ratio;
  const clampedDpr = Math.min(baseDpr, tierCap);
  const scaleMul = cfg.autoOptimize ? Math.max(0.6, Math.min(1.0, dynamicScale)) : 1.0;
  const pixelRatio = Math.max(0.5, Math.min(2.25, clampedDpr * cfg.resolutionScale * scaleMul));

  let shadowsEnabled = !isTouch && tier.shadows;
  let shadowMapSize = tier.shadow;
  if (cfg.shadows === 'off') {
    shadowsEnabled = false;
    shadowMapSize = 0;
  } else if (cfg.shadows === 'low') {
    shadowsEnabled = true;
    shadowMapSize = 512;
  } else if (cfg.shadows === 'medium') {
    shadowsEnabled = true;
    shadowMapSize = 1024;
  } else if (cfg.shadows === 'high') {
    shadowsEnabled = true;
    shadowMapSize = 2048;
  }

  let gradeEnabled = tier.grade && !isTouch;
  if (cfg.postFx === 'on') gradeEnabled = true;
  else if (cfg.postFx === 'off') gradeEnabled = false;

  let lodScale = tier.lodScale;
  if (cfg.lod === 'near') lodScale = 0.65;
  else if (cfg.lod === 'balanced') lodScale = 0.95;
  else if (cfg.lod === 'far') lodScale = 1.2;

  return {
    tierIndex,
    tier,
    pixelRatio,
    brightness: cfg.brightness,
    shadowsEnabled,
    shadowMapSize,
    gradeEnabled,
    lodScale,
    fxScale: tier.fxScale,
  };
}

export function createAdaptiveState(initialTier = 1, initialScale = 1.0) {
  return {
    activeTier: Math.max(0, Math.min(QUALITY_TIERS.length - 1, initialTier)),
    dynamicScale: Math.max(0.65, Math.min(1.0, initialScale)),
    perfAccum: 0,
    perfFrames: 0,
    perfCooldown: 4.5,
    highHeadroomStreak: 0,
    lastMeasuredFps: 60,
  };
}

export function stepAdaptivePerformance(state, rawDt, { gfx, maxTier = QUALITY_TIERS.length - 1 } = {}) {
  const cfg = normalizeGraphicsSettings(gfx);
  if (!cfg.autoOptimize) return { changed: false, reason: 'disabled' };

  if (state.perfCooldown > 0) {
    state.perfCooldown -= rawDt;
    return { changed: false, reason: 'cooldown' };
  }
  state.perfAccum += Math.min(0.5, Math.max(0.001, rawDt));
  state.perfFrames++;
  if (state.perfAccum < 2.2) {
    return { changed: false, reason: 'sampling' };
  }

  const fps = state.perfFrames / state.perfAccum;
  state.lastMeasuredFps = fps;
  state.perfAccum = 0;
  state.perfFrames = 0;

  const target = cfg.targetFps > 0 ? cfg.targetFps : 60;
  const dropThreshold = target === 120 ? 88 : Math.max(24, target - 8);
  const recoverThreshold = target === 120 ? 112 : Math.max(28, target - 3);
  const tierCeiling = cfg.preset === 'auto'
    ? Math.min(QUALITY_TIERS.length - 1, maxTier)
    : tierIndexForPreset(cfg.preset, state.activeTier);

  if (fps < dropThreshold) {
    state.highHeadroomStreak = 0;
    if (state.dynamicScale > 0.72) {
      state.dynamicScale = Math.max(0.68, Math.round((state.dynamicScale - 0.12) * 100) / 100);
      state.perfCooldown = 4.0;
      return { changed: true, reason: 'down-scale', fps, activeTier: state.activeTier, dynamicScale: state.dynamicScale };
    }
    if (cfg.preset === 'auto' && state.activeTier > 0) {
      state.activeTier--;
      state.dynamicScale = 0.95;
      state.perfCooldown = 5.0;
      return { changed: true, reason: 'down-tier', fps, activeTier: state.activeTier, dynamicScale: state.dynamicScale };
    }
    return { changed: false, reason: 'floor', fps };
  }

  if (fps >= recoverThreshold) {
    state.highHeadroomStreak++;
    if (state.highHeadroomStreak >= 3) {
      state.highHeadroomStreak = 0;
      if (state.dynamicScale < 1.0) {
        state.dynamicScale = Math.min(1.0, Math.round((state.dynamicScale + 0.1) * 100) / 100);
        state.perfCooldown = 6.0;
        return { changed: true, reason: 'up-scale', fps, activeTier: state.activeTier, dynamicScale: state.dynamicScale };
      }
      if (cfg.preset === 'auto' && state.activeTier < tierCeiling) {
        state.activeTier++;
        state.perfCooldown = 8.0;
        return { changed: true, reason: 'up-tier', fps, activeTier: state.activeTier, dynamicScale: state.dynamicScale };
      }
    }
    return { changed: false, reason: 'headroom', fps };
  }

  state.highHeadroomStreak = 0;
  return { changed: false, reason: 'steady', fps };
}
