// Road Riot 3D - Tiered Performance Configuration & Hardware Auto-Detection
// Supports Potato PC (integrated/mobile/weak GPU), Mid-Range PC (default desktop), and opt-in High.

export const TIER_CONFIGS = {
  potato: {
    id: 'potato',
    label: 'POTATO',
    maxDpr: 1.0,
    minDpr: 0.85,
    antialias: false,
    precision: 'mediump',
    toneMapping: false,
    shadowMap: false,
    bloom: false,
    pmrem: false,
    anisotropy: 1,
    segments: 14,
    cameraFar: 180,
    fogNear: 60,
    fogFar: 165,
    maxTraffic: 7,
    lodThreshold: 40,
    useLowPolyTraffic: true,
    useLowPolyPlayer: true,
    instancedWorld: true,
    pedestrians: 0,
    worldPeds: false,
    catEyes: false,
    soundBarriers: false,
    monorail: false,
    skywalk: false,
    dustDevils: false,
    tumbleweeds: false,
    billboardEvery: 10,
    gantryEvery: 14,
    streetLightEvery: 6,
    buildingEvery: 2,
    cliffDensity: 'low',
    rainCount: 200,
    snowCount: 120,
    tireSpray: false,
    tireSprayCap: 0,
    screenDroplets: false,
    screenDropletsCap: 0,
    speedLines: false,
    speedLinesCount: 0,
    skidMax: 16,
    smokeMax: 0,
    emberMax: 0,
    wheelBlur: false,
    sparkMax: 12,
    hudHz: 12,
    allowClearcoat: false,
    allowLights: false,
    allowTransmission: false,
    materialType: 'lambert',
    audioProfile: 'lite',
    tunnelReverb: false,
    atmosphereLoops: false
  },
  mid: {
    id: 'mid',
    label: 'MID',
    maxDpr: 1.15,
    minDpr: 0.90,
    antialias: false,
    precision: 'mediump',
    toneMapping: true,
    shadowMap: false,
    bloom: false,
    pmrem: false,
    anisotropy: 2,
    segments: 20,
    cameraFar: 300,
    fogNear: 95,
    fogFar: 280,
    maxTraffic: 11,
    lodThreshold: 48,
    useLowPolyTraffic: false,
    useLowPolyPlayer: false,
    instancedWorld: true,
    pedestrians: 4,
    worldPeds: true,
    worldPedCap: 12,
    catEyes: 'instanced',
    soundBarriers: 'simple',
    monorail: 'simple',
    skywalk: 'simple',
    dustDevils: 'simple',
    tumbleweeds: 'simple',
    billboardEvery: 6,
    gantryEvery: 12,
    streetLightEvery: 4,
    buildingEvery: 1,
    cliffDensity: 'mid',
    rainCount: 450,
    snowCount: 300,
    tireSpray: true,
    tireSprayCap: 40,
    screenDroplets: 'cached',
    screenDropletsCap: 20,
    speedLines: 'lite',
    speedLinesCount: 24,
    skidMax: 30,
    smokeMax: 12,
    emberMax: 12,
    wheelBlur: true,
    sparkMax: 28,
    hudHz: 15,
    allowClearcoat: false,
    allowLights: false,
    allowTransmission: false,
    materialType: 'standard',
    audioProfile: 'active',
    tunnelReverb: 'tunnel-only',
    atmosphereLoops: true
  },
  high: {
    id: 'high',
    label: 'HIGH',
    maxDpr: 1.25,
    minDpr: 1.0,
    antialias: true,
    precision: 'highp',
    toneMapping: true,
    shadowMap: true,
    bloom: false,
    pmrem: false,
    anisotropy: 4,
    segments: 30,
    cameraFar: 480,
    fogNear: 120,
    fogFar: 420,
    maxTraffic: 14,
    lodThreshold: 75,
    useLowPolyTraffic: false,
    useLowPolyPlayer: false,
    instancedWorld: false,
    pedestrians: 6,
    worldPeds: true,
    worldPedCap: 24,
    catEyes: 'instanced',
    soundBarriers: 'simple',
    monorail: true,
    skywalk: true,
    dustDevils: true,
    tumbleweeds: true,
    billboardEvery: 5,
    gantryEvery: 10,
    streetLightEvery: 3,
    buildingEvery: 1,
    cliffDensity: 'full',
    rainCount: 800,
    snowCount: 800,
    tireSpray: true,
    tireSprayCap: 120,
    screenDroplets: 'cached',
    screenDropletsCap: 55,
    speedLines: 'full',
    speedLinesCount: 40,
    skidMax: 30,
    smokeMax: 22,
    emberMax: 24,
    wheelBlur: true,
    sparkMax: 40,
    hudHz: 20,
    allowClearcoat: true,
    allowLights: true,
    allowTransmission: false, // Disabled across ALL tiers to eliminate double-scene render pass
    materialType: 'physical',
    audioProfile: 'full',
    tunnelReverb: 'tunnel-only',
    atmosphereLoops: true
  }
};

export function normalizeQualityTier(rawTier) {
  const t = String(rawTier || '').toLowerCase().trim();
  if (t === 'potato' || t === 'low' || t === 'ultra-low') return 'potato';
  if (t === 'mid' || t === 'med' || t === 'medium' || t === 'balanced') return 'mid';
  if (t === 'high' || t === 'ultra') return 'high';
  return 'mid';
}

export function getTierConfig(rawTier = 'high') {
  return TIER_CONFIGS[normalizeQualityTier(rawTier)] || TIER_CONFIGS.mid;
}

export function detectDefaultQualityTier(renderer = null) {
  if (typeof window === 'undefined') return 'high';

  // Mobile / coarse pointer defaults to Potato PC tier for stable frame rates
  const isMobile = (
    (window.matchMedia && (window.matchMedia('(max-width: 768px)').matches || window.matchMedia('(pointer: coarse)').matches)) ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  );
  if (isMobile) return 'potato';

  // Low CPU core count or low device memory -> Potato
  const cores = Number(navigator.hardwareConcurrency) || 4;
  const memGb = Number(navigator.deviceMemory) || 8;
  if (cores <= 4 || memGb <= 4) return 'potato';

  // Inspect GPU string when available
  if (renderer && typeof renderer.getContext === 'function') {
    try {
      const gl = renderer.getContext();
      const dbg = gl && gl.getExtension && gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      if (/swiftshader|llvmpipe|software|intel.*hd\s*(2|3|4|5|6)\d{2}|intel.*uhd\s*6\d{2}|intel.*gma|mali-[gt]?[3456]|adreno\s*[2345]\d{2}|radeon.*(r[234]|hd\s*[4567])/i.test(gpu)) {
        return 'potato';
      }
    } catch (e) {}
  }

  return 'mid';
}

export function createSurfaceMaterial(THREE, tierConfig, opts = {}) {
  const type = tierConfig && tierConfig.materialType ? tierConfig.materialType : 'standard';
  const base = { color: opts.color !== undefined ? opts.color : 0xffffff };
  if (opts.map) base.map = opts.map;
  if (opts.transparent !== undefined) base.transparent = opts.transparent;
  if (opts.opacity !== undefined) base.opacity = opts.opacity;
  if (opts.depthWrite !== undefined) base.depthWrite = opts.depthWrite;
  if (opts.side !== undefined) base.side = opts.side;
  if (opts.emissive !== undefined) base.emissive = opts.emissive;
  if (opts.emissiveIntensity !== undefined) base.emissiveIntensity = opts.emissiveIntensity;

  if (type === 'lambert') {
    return new THREE.MeshLambertMaterial(base);
  }
  const std = {
    ...base,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.4,
    metalness: opts.metalness !== undefined ? opts.metalness : 0.4
  };
  if (type === 'physical' && tierConfig.allowClearcoat && (opts.clearcoat || 0) > 0) {
    return new THREE.MeshPhysicalMaterial({
      ...std,
      clearcoat: opts.clearcoat,
      clearcoatRoughness: opts.clearcoatRoughness !== undefined ? opts.clearcoatRoughness : 0.08,
      reflectivity: opts.reflectivity !== undefined ? opts.reflectivity : 0.9
    });
  }
  return new THREE.MeshStandardMaterial(std);
}

let _sharedGlowTex = null;
export function getSharedGlowTexture(THREE) {
  if (_sharedGlowTex) return _sharedGlowTex;
  if (typeof document === 'undefined' || !document.createElement) {
    _sharedGlowTex = new THREE.Texture();
    return _sharedGlowTex;
  }
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  _sharedGlowTex = new THREE.CanvasTexture(c);
  _sharedGlowTex.colorSpace = THREE.SRGBColorSpace;
  return _sharedGlowTex;
}
