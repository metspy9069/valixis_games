// Road Riot 3D - Progression, Settings, Achievements & Viral Challenge Engine

export const PAINT_PALETTE_16 = [
  'd71920', 'ff3b30', 'ff9500', 'ffb800',
  '00ff88', '00b894', '00d9ff', '0066ff',
  '6c5ce7', '9d4edd', 'ff2a85', 'ffffff',
  '94a3b8', '2c3e50', '101622', '090a0c'
];
export const PAINT_FINISHES = ['gloss', 'matte', 'metallic'];
export const LIVERY_DECALS = ['none', 'stripes', 'carbon_hood', 'sponsor', 'number'];
export const UNDERGLOW_MODES = ['solid', 'pulse', 'rainbow', 'strobe'];

// Day 27: Modular HUD & Accessibility Suite
export const COLORBLIND_MODES = ['none', 'deuteranopia', 'protanopia', 'tritanopia'];
export const RADAR_POSITIONS = ['bottom-left', 'bottom-right', 'top-right'];

// Day 28: Security Hardening, Anti-Cheat Bounds & Handle Sanitization
export const ANTI_CHEAT_BOUNDS = {
  maxSpeedKmh: 520,
  maxDistanceMetersPerRun: 250000,
  maxCoinsPerRun: 50000,
  maxScorePerRun: 5000000
};

export function sanitizeProfileHandle(rawHandle = 'Rival') {
  const cleaned = String(rawHandle || 'Rival')
    .replace(/[<>"'&\/\\`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return cleaned || 'Rival';
}

export function clampRunTelemetryBounds(stats = {}) {
  const safeSpeed = Math.max(0, Math.min(ANTI_CHEAT_BOUNDS.maxSpeedKmh, Number(stats.topSpeed) || 0));
  const safeDist = Math.max(0, Math.min(ANTI_CHEAT_BOUNDS.maxDistanceMetersPerRun, Number(stats.distance) || 0));
  const safeCoins = Math.max(0, Math.min(ANTI_CHEAT_BOUNDS.maxCoinsPerRun, Math.floor(Number(stats.coinsEarned) || 0)));
  const safeScore = Math.max(0, Math.min(ANTI_CHEAT_BOUNDS.maxScorePerRun, Math.floor(Number(stats.score) || 0)));
  const exploitFlagged = (
    (Number(stats.topSpeed) || 0) > ANTI_CHEAT_BOUNDS.maxSpeedKmh ||
    (Number(stats.distance) || 0) > ANTI_CHEAT_BOUNDS.maxDistanceMetersPerRun ||
    (Number(stats.coinsEarned) || 0) > ANTI_CHEAT_BOUNDS.maxCoinsPerRun
  );
  return {
    topSpeed: safeSpeed,
    distance: safeDist,
    coinsEarned: safeCoins,
    score: safeScore,
    exploitFlagged
  };
}

// Day 26: Global Radar Speed Trap & Endless Survival Leaderboards
export const DEFAULT_SPEED_TRAP_LEADERBOARD = {
  neon: [
    { driver: 'Kurogane_GT', speedKmh: 368, vehicleId: 'lmp1' },
    { driver: 'ApexValkyrie', speedKmh: 342, vehicleId: 'valkyrie' },
    { driver: 'NeonSpectre', speedKmh: 318, vehicleId: 'spectre' }
  ],
  sunset: [
    { driver: 'SolarFlare', speedKmh: 355, vehicleId: 'hyperion' },
    { driver: 'ViperZero', speedKmh: 329, vehicleId: 'venom' }
  ],
  canyon: [
    { driver: 'DustRunner', speedKmh: 348, vehicleId: 'phantom' },
    { driver: 'Titan6x6', speedKmh: 305, vehicleId: 'juggernaut' }
  ],
  arctic: [
    { driver: 'IceBreaker', speedKmh: 352, vehicleId: 'spectre' },
    { driver: 'FrostApex', speedKmh: 324, vehicleId: 'apex' }
  ]
};

export const DEFAULT_ENDLESS_LEADERBOARD = [
  { driver: 'GhostRacer', distance: 18400, score: 245000, vehicleId: 'lmp1' },
  { driver: 'ValixisPro', distance: 14200, score: 182000, vehicleId: 'hyperion' },
  { driver: 'NightOwl', distance: 9800, score: 115000, vehicleId: 'valkyrie' }
];

// Day 24: Balanced Economy Rates, Daily Bounty Pool & 30-Tier Season Mileage Pass
export const ECONOMY_REWARDS = {
  overtake: 10,
  nearMiss: 25,
  speedTrap: 50,
  podium1st: 1500,
  podium2nd: 1000,
  podium3rd: 500
};

export const DAILY_BOUNTY_POOL = [
  { id: 'slingshot', desc: 'Execute 5 Slingshot Catapults', target: 5, reward: 450 },
  { id: 'top_speed', desc: 'Reach 350 KM/H in Midnight', target: 350, reward: 500 },
  { id: 'near_miss', desc: 'Score 15 Near Misses', target: 15, reward: 400 },
  { id: 'overtake', desc: 'Execute 20 Clean Overtakes', target: 20, reward: 350 },
  { id: 'speed_trap', desc: 'Trigger 3 Speed Traps', target: 3, reward: 400 },
  { id: 'distance', desc: 'Drive 5,000m in a single run', target: 5000, reward: 550 }
];

export const MILEAGE_PASS_TIERS = Array.from({ length: 30 }, (_, idx) => {
  const tier = idx + 1;
  const requiredKm = tier * 5;
  let rewardType = 'credits';
  let rewardValue = 250 + tier * 50;
  let rewardLabel = `+${rewardValue} CR`;

  if (tier === 5) {
    rewardType = 'paint';
    rewardValue = 'chrome_gold';
    rewardLabel = 'Exclusive Paint: Chrome Gold';
  } else if (tier === 10) {
    rewardType = 'rims';
    rewardValue = 'forged_carbon';
    rewardLabel = 'Exclusive Rims: Forged Carbon';
  } else if (tier === 20) {
    rewardType = 'paint';
    rewardValue = 'cyber_iridescent';
    rewardLabel = 'Exclusive Paint: Cyber Iridescent';
  } else if (tier === 30) {
    rewardType = 'vehicle';
    rewardValue = 'phantom';
    rewardLabel = 'Legendary Supercar: Valixis Phantom GT';
  }

  return { tier, requiredKm, rewardType, rewardValue, rewardLabel };
});

export const TUNING_CATEGORIES = [
  { key: 'topSpeed', icon: '🚀', label: 'POWERTRAIN & ECU', badge: 'ECU STAGE', dynoGain: '+15 KM/H / +200 RPM' },
  { key: 'accel', icon: '⚡', label: 'FORCED INDUCTION', badge: 'TURBO / SC', dynoGain: '+0.4 ACCEL / +18 HP' },
  { key: 'handling', icon: '🎯', label: 'SUSPENSION & CAMBER', badge: 'COILOVER', dynoGain: '+0.3 GRIP / -2.5° SLIP' },
  { key: 'braking', icon: '🛑', label: 'CERAMIC BRAKING & ABS', badge: 'CARBON-CERAMIC', dynoGain: '+14% DECEL / -18% FADE' },
  { key: 'nitro', icon: '💨', label: 'NITROUS OXIDE (N2O)', badge: 'TWIN-BOTTLE', dynoGain: '+12% TANK / +10% REGEN' },
  { key: 'armor', icon: '🛡️', label: 'LIGHTWEIGHT CARBON CHASSIS', badge: 'MONOCOQUE', dynoGain: '-45 KG MASS / +25 HP' }
];

export const ACHIEVEMENTS = [
  { id: 'first_burnout', title: 'First Burnout', desc: 'Complete your first run on the highway.', reward: 150, icon: 'INIT' },
  { id: 'mach_speeder', title: 'Mach Speeder', desc: 'Break the speed limit and reach 280+ KM/H.', reward: 300, icon: 'MACH' },
  { id: 'drift_master', title: 'Drift Master', desc: 'Score 1,000 drift points in a single run.', reward: 400, icon: 'DRIFT' },
  { id: 'needle_threader', title: 'Threading the Needle', desc: 'Execute 15 Near Misses in a single run.', reward: 500, icon: 'APEX' },
  { id: 'stunt_driver', title: 'Stunt Driver', desc: 'Launch off 5 Stunt Jump Ramps.', reward: 400, icon: 'AERO' },
  { id: 'highway_enforcer', title: 'Highway Enforcer', desc: 'Slam 10 rival vehicles with solid ramming.', reward: 600, icon: 'IMPACT' },
  { id: 'untouchable', title: 'Untouchable', desc: 'Survive 3,000m without taking hull damage.', reward: 750, icon: 'SHIELD' },
  { id: 'rival_vanquisher', title: 'Rival Vanquisher', desc: 'Conquer a friend\'s challenger beacon.', reward: 1000, icon: 'PODIUM' }
];

// Day 25: Encrypted LocalStorage Save & Checksum Verification
const SAVE_SALT = 'VALIXIS_ROAD_RIOT_V2_SALT_2026';

export function computeSaveChecksum(str) {
  let hash = 0x811c9dc5;
  const input = `${SAVE_SALT}:${str}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function toBase64(str) {
  if (typeof btoa === 'function') {
    return btoa(unescape(encodeURIComponent(str)));
  }
  return Buffer.from(str, 'utf8').toString('base64');
}

function fromBase64(b64) {
  if (typeof atob === 'function') {
    return decodeURIComponent(escape(atob(b64)));
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function encodeEncryptedSave(dataObj) {
  const json = JSON.stringify(dataObj);
  return JSON.stringify({
    v: 2,
    ts: Date.now(),
    payload: toBase64(json),
    sig: computeSaveChecksum(json)
  });
}

export function decodeEncryptedSave(rawStr) {
  if (!rawStr) return { ok: false, data: null, tamperDetected: false };
  try {
    const parsed = JSON.parse(rawStr);
    if (parsed && parsed.v === 2 && typeof parsed.payload === 'string' && typeof parsed.sig === 'string') {
      const json = fromBase64(parsed.payload);
      const expectedSig = computeSaveChecksum(json);
      if (parsed.sig !== expectedSig) {
        return { ok: false, data: null, tamperDetected: true };
      }
      return { ok: true, data: JSON.parse(json), tamperDetected: false, ts: parsed.ts || 0 };
    }
    // Legacy unencrypted JSON fallback
    return { ok: true, data: parsed, tamperDetected: false, ts: 0 };
  } catch (e) {
    return { ok: false, data: null, tamperDetected: true };
  }
}

export function mergeCloudProfile(localData, cloudData) {
  if (!cloudData) return localData;
  if (!localData) return cloudData;

  const mergedUpgrades = { ...(localData.upgrades || {}) };
  Object.keys(cloudData.upgrades || {}).forEach(carId => {
    const loc = mergedUpgrades[carId] || {};
    const cld = cloudData.upgrades[carId] || {};
    mergedUpgrades[carId] = {
      topSpeed: Math.max(loc.topSpeed || 0, cld.topSpeed || 0),
      accel: Math.max(loc.accel || 0, cld.accel || 0),
      handling: Math.max(loc.handling || 0, cld.handling || 0),
      braking: Math.max(loc.braking || 0, cld.braking || 0),
      nitro: Math.max(loc.nitro || 0, cld.nitro || 0),
      armor: Math.max(loc.armor || 0, cld.armor || 0)
    };
  });

  const union = (a = [], b = []) => Array.from(new Set([...a, ...b]));
  const newestCoins = (cloudData.lastActiveTimestamp || 0) > (localData.lastActiveTimestamp || 0)
    ? cloudData.coins
    : localData.coins;

  return {
    ...localData,
    ...cloudData,
    coins: Math.max(localData.coins || 0, newestCoins || 0),
    highScore: Math.max(localData.highScore || 0, cloudData.highScore || 0),
    bestDistance: Math.max(localData.bestDistance || 0, cloudData.bestDistance || 0),
    bestTopSpeed: Math.max(localData.bestTopSpeed || 0, cloudData.bestTopSpeed || 0),
    totalRuns: Math.max(localData.totalRuns || 0, cloudData.totalRuns || 0),
    totalMileageKm: Math.max(localData.totalMileageKm || 0, cloudData.totalMileageKm || 0),
    unlockedVehicles: union(localData.unlockedVehicles, cloudData.unlockedVehicles),
    unlockedCosmetics: union(localData.unlockedCosmetics, cloudData.unlockedCosmetics),
    unlockedAchievements: union(localData.unlockedAchievements, cloudData.unlockedAchievements),
    claimedMileageTiers: union(localData.claimedMileageTiers, cloudData.claimedMileageTiers),
    upgrades: mergedUpgrades,
    liveries: { ...(localData.liveries || {}), ...(cloudData.liveries || {}) },
    lastActiveTimestamp: Math.max(localData.lastActiveTimestamp || 0, cloudData.lastActiveTimestamp || 0)
  };
}

export class ProgressionManager {
  constructor() {
    this.storageKey = 'valixis_roadriot_save_v2';
    this.cloudClient = null;
    this.cloudState = {
      authenticated: false,
      anonymous: true,
      profileId: 'anon-local',
      lastSyncedAt: 0,
      pendingSync: false,
      offlineQueueCount: 0,
      tamperDetected: false,
      encryptedSaveActive: true
    };
    this.data = this.loadData();
    this.activeRunStats = {
      distance: 0,
      score: 0,
      topSpeed: 0,
      nearMisses: 0,
      combos: 0,
      coinsEarned: 0,
      vehiclesDestroyed: 0,
      driftPoints: 0,
      rampsJumped: 0,
      damageTaken: 0
    };

    this.checkDailyReset();
  }

  getDefaultData() {
    return {
      coins: 300, // Default base starter
      driverHandle: '',
      highScore: 0,
      bestDistance: 0,
      bestTopSpeed: 0,
      totalRuns: 0,
      selectedVehicle: 'apex',
      selectedPaint: 0xd71920,
      selectedGlow: 0x00d9ff,
      liveries: {},
      unlockedVehicles: ['apex'],
      upgrades: {
        apex: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        venom: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        phantom: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        interceptor: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        titan: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        hyperion: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        valkyrie: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        spectre: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        juggernaut: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 },
        lmp1: { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 }
      },
      settings: {
        masterVolume: 0.85,
        engineVolume: 0.75,
        sfxVolume: 0.85,
        musicVolume: 0.50,
        steeringSensitivity: 1.0,
        counterSteerAssist: 1.0,
        mouseSteerEnabled: false,
        touchControlMode: 'buttons',
        hapticFeedbackEnabled: true,
        gamepadRumbleEnabled: true,
        graphicsQuality: 'high', // 'high', 'med', 'low'
        speedUnit: 'kmh', // 'kmh' | 'mph'
        radarPosition: 'bottom-left', // 'bottom-left' | 'bottom-right' | 'top-right'
        cockpitHudMode: false,
        colorblindMode: 'none', // 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia'
        screenShakeScale: 1.0, // 0.0 to 1.5
        motionBlurEnabled: true
      },
      unlockedAchievements: [],
      totalMileageKm: 0,
      claimedMileageTiers: [],
      unlockedCosmetics: [],
      lastActiveTimestamp: Date.now(),
      lastDailyDate: '',
      dailyQuests: [
        { id: 'near_miss', desc: 'Pull off 8 Near Misses', target: 8, current: 0, reward: 300, claimed: false },
        { id: 'top_speed', desc: 'Reach 270 KM/H in Nitro', target: 270, current: 0, reward: 250, claimed: false },
        { id: 'distance', desc: 'Reach 3,500m in a single run', target: 3500, current: 0, reward: 450, claimed: false }
      ],
      // Day 17: Time Attack Ghost Telemetry Records
      timeAttack: {
        bestTimes: { 2000: null, 5000: null },
        ghosts: {}
      },
      leaderboards: {
        speedTrap: JSON.parse(JSON.stringify(DEFAULT_SPEED_TRAP_LEADERBOARD)),
        endless: [...DEFAULT_ENDLESS_LEADERBOARD]
      }
    };
  }

  loadData() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(this.storageKey);
        const def = this.getDefaultData();
        let parsed = {};
        if (raw) {
          const decoded = decodeEncryptedSave(raw);
          if (decoded.tamperDetected) {
            if (this.cloudState) this.cloudState.tamperDetected = true;
          } else if (decoded.ok && decoded.data) {
            parsed = decoded.data;
          }
        }
        const storedCredits = localStorage.getItem('credits');
        if (storedCredits !== null) {
          const num = parseInt(storedCredits, 10);
          if (!isNaN(num) && num > (parsed.coins || 0)) {
            parsed.coins = num;
          }
        }
        return {
          ...def,
          ...parsed,
          coins: parsed.coins !== undefined ? parsed.coins : def.coins,
          settings: { ...def.settings, ...(parsed.settings || {}) },
          upgrades: { ...def.upgrades, ...(parsed.upgrades || {}) },
          liveries: { ...(parsed.liveries || {}) },
          claimedMileageTiers: Array.isArray(parsed.claimedMileageTiers) ? parsed.claimedMileageTiers : [],
          unlockedCosmetics: Array.isArray(parsed.unlockedCosmetics) ? parsed.unlockedCosmetics : [],
          totalMileageKm: typeof parsed.totalMileageKm === 'number' ? parsed.totalMileageKm : 0,
          lastActiveTimestamp: typeof parsed.lastActiveTimestamp === 'number' ? parsed.lastActiveTimestamp : Date.now(),
          timeAttack: {
            bestTimes: { ...(def.timeAttack.bestTimes), ...(parsed.timeAttack?.bestTimes || {}) },
            ghosts: { ...(def.timeAttack.ghosts), ...(parsed.timeAttack?.ghosts || {}) }
          }
        };
      }
    } catch (e) {}
    return this.getDefaultData();
  }

  save() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.storageKey, encodeEncryptedSave(this.data));
        localStorage.setItem('credits', this.data.coins.toString());
        localStorage.setItem('ownedCars', JSON.stringify(this.data.unlockedVehicles));
      }
    } catch (e) {}
  }

  configureCloudClient(supabaseClient = null, profileId = null) {
    this.cloudClient = supabaseClient;
    this.cloudState.authenticated = Boolean(supabaseClient && profileId);
    this.cloudState.anonymous = !this.cloudState.authenticated;
    if (profileId) this.cloudState.profileId = profileId;
  }

  async syncToCloud(reason = 'auto') {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline || !this.cloudClient) {
      this.cloudState.pendingSync = true;
      this.cloudState.offlineQueueCount++;
      return { synced: false, queued: true, reason };
    }
    try {
      const payload = encodeEncryptedSave(this.data);
      if (typeof this.cloudClient.upsertProfile === 'function') {
        await this.cloudClient.upsertProfile(this.cloudState.profileId, payload, this.data.lastActiveTimestamp || Date.now());
      }
      this.cloudState.pendingSync = false;
      this.cloudState.offlineQueueCount = 0;
      this.cloudState.lastSyncedAt = Date.now();
      return { synced: true, queued: false, reason, lastSyncedAt: this.cloudState.lastSyncedAt };
    } catch (e) {
      this.cloudState.pendingSync = true;
      this.cloudState.offlineQueueCount++;
      return { synced: false, queued: true, reason };
    }
  }

  async pullAndMergeCloudProfile() {
    if (!this.cloudClient || typeof this.cloudClient.fetchProfile !== 'function') {
      return { merged: false };
    }
    const cloudRecord = await this.cloudClient.fetchProfile(this.cloudState.profileId);
    if (!cloudRecord) return { merged: false };
    const decoded = typeof cloudRecord === 'string' ? decodeEncryptedSave(cloudRecord) : { ok: true, data: cloudRecord };
    if (!decoded.ok || !decoded.data) return { merged: false };
    this.data = mergeCloudProfile(this.data, decoded.data);
    this.save();
    return { merged: true, data: this.data };
  }

  getCloudSyncTelemetry() {
    return { ...this.cloudState };
  }

  checkDailyReset(forceRandom = false) {
    const today = new Date().toISOString().slice(0, 10);
    if (this.data.lastDailyDate !== today || forceRandom) {
      this.data.lastDailyDate = today;
      const pool = [...DAILY_BOUNTY_POOL];
      // Fisher-Yates shuffle to pick 3 randomized daily objectives
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      this.data.dailyQuests = pool.slice(0, 3).map(b => ({
        id: b.id,
        desc: b.desc,
        target: b.target,
        current: 0,
        reward: b.reward,
        claimed: false
      }));
      this.save();
    }
  }

  unlockVehicle(vehicleId, cost) {
    if (this.data.coins >= cost && !this.data.unlockedVehicles.includes(vehicleId)) {
      this.data.coins -= cost;
      this.data.unlockedVehicles.push(vehicleId);
      this.data.selectedVehicle = vehicleId;
      this.save();
      this.syncToCloud('car_unlock');
      return true;
    }
    return false;
  }

  upgradeStat(vehicleId, statName, cost) {
    if (!this.data.upgrades[vehicleId]) {
      this.data.upgrades[vehicleId] = { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 };
    }
    const currentLvl = this.data.upgrades[vehicleId][statName] || 0;
    if (currentLvl < 5 && this.data.coins >= cost) {
      this.data.coins -= cost;
      this.data.upgrades[vehicleId][statName] = currentLvl + 1;
      this.save();
      this.syncToCloud('car_unlock');
      return true;
    }
    return false;
  }

  getVehicleTuningSummary(vehicleId) {
    const upg = this.data.upgrades[vehicleId] || { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 };
    return {
      vehicleId,
      categoriesCount: TUNING_CATEGORIES.length,
      stages: {
        topSpeed: upg.topSpeed || 0,
        accel: upg.accel || 0,
        handling: upg.handling || 0,
        braking: upg.braking || 0,
        nitro: upg.nitro || 0,
        armor: upg.armor || 0
      },
      totalStagesInstalled: (upg.topSpeed || 0) + (upg.accel || 0) + (upg.handling || 0) + (upg.braking || 0) + (upg.nitro || 0) + (upg.armor || 0),
      maxPossibleStages: TUNING_CATEGORIES.length * 5,
      dynoGains: {
        topSpeedBonusKmh: (upg.topSpeed || 0) * 15,
        accelBonus: Number(((upg.accel || 0) * 0.4).toFixed(1)),
        handlingBonus: Number(((upg.handling || 0) * 0.3).toFixed(1)),
        brakingBonusPct: (upg.braking || 0) * 14,
        nitroBonusPct: (upg.nitro || 0) * 12,
        massReductionKg: (upg.armor || 0) * 45,
        armorBonusHp: (upg.armor || 0) * 25
      }
    };
  }

  getVehicleLivery(vehicleId) {
    if (!this.data.liveries) this.data.liveries = {};
    const saved = this.data.liveries[vehicleId] || {};
    return {
      paint: saved.paint !== undefined ? saved.paint : this.data.selectedPaint,
      finish: PAINT_FINISHES.includes(saved.finish) ? saved.finish : 'metallic',
      decal: LIVERY_DECALS.includes(saved.decal) ? saved.decal : 'none',
      number: saved.number || '64',
      glow: saved.glow !== undefined ? saved.glow : this.data.selectedGlow,
      glowMode: UNDERGLOW_MODES.includes(saved.glowMode) ? saved.glowMode : 'solid'
    };
  }

  setVehicleLivery(vehicleId, patch = {}) {
    if (!this.data.liveries) this.data.liveries = {};
    const current = this.getVehicleLivery(vehicleId);
    const updated = {
      ...current,
      ...patch
    };
    if (!PAINT_FINISHES.includes(updated.finish)) updated.finish = 'metallic';
    if (!LIVERY_DECALS.includes(updated.decal)) updated.decal = 'none';
    if (!UNDERGLOW_MODES.includes(updated.glowMode)) updated.glowMode = 'solid';

    this.data.liveries[vehicleId] = updated;
    if (vehicleId === this.data.selectedVehicle) {
      this.data.selectedPaint = updated.paint;
      this.data.selectedGlow = updated.glow;
    }
    this.save();
    return updated;
  }

  resetRunStats() {
    this.activeRunStats = {
      distance: 0,
      score: 0,
      topSpeed: 0,
      nearMisses: 0,
      overtakes: 0,
      speedTraps: 0,
      slingshots: 0,
      combos: 0,
      coinsEarned: 0,
      vehiclesDestroyed: 0,
      driftPoints: 0,
      rampsJumped: 0,
      damageTaken: 0
    };
  }

  recordEconomyEvent(eventType, count = 1) {
    const rate = ECONOMY_REWARDS[eventType] || 0;
    const earned = rate * count;
    if (earned > 0) {
      this.activeRunStats.coinsEarned += earned;
    }
    if (eventType === 'overtake') this.activeRunStats.overtakes = (this.activeRunStats.overtakes || 0) + count;
    if (eventType === 'nearMiss') this.activeRunStats.nearMisses += count;
    if (eventType === 'speedTrap') this.activeRunStats.speedTraps = (this.activeRunStats.speedTraps || 0) + count;
    return earned;
  }

  awardPodiumBonus(rank = 1) {
    let bonus = 0;
    if (rank === 1) bonus = ECONOMY_REWARDS.podium1st;
    else if (rank === 2) bonus = ECONOMY_REWARDS.podium2nd;
    else if (rank === 3) bonus = ECONOMY_REWARDS.podium3rd;
    if (bonus > 0) {
      this.activeRunStats.coinsEarned += bonus;
    }
    return bonus;
  }

  recordRunEnd() {
    const raw = this.activeRunStats;
    const clamped = clampRunTelemetryBounds(raw);
    raw.topSpeed = clamped.topSpeed;
    raw.distance = clamped.distance;
    raw.coinsEarned = clamped.coinsEarned;
    raw.score = clamped.score;
    if (clamped.exploitFlagged && this.cloudState) {
      this.cloudState.tamperDetected = true;
    }
    const s = raw;
    this.data.totalRuns++;
    this.data.coins += s.coinsEarned;
    this.data.totalMileageKm = Number(((this.data.totalMileageKm || 0) + (s.distance || 0) / 1000).toFixed(3));

    if (s.score > this.data.highScore) {
      this.data.highScore = s.score;
    }
    if (s.distance > this.data.bestDistance) {
      this.data.bestDistance = Math.floor(s.distance);
    }
    if (s.topSpeed > this.data.bestTopSpeed) {
      this.data.bestTopSpeed = Math.floor(s.topSpeed);
    }

    // Check Daily Bounties
    this.data.dailyQuests.forEach(q => {
      if (q.id === 'near_miss') q.current = Math.min(q.target, q.current + (s.nearMisses || 0));
      if (q.id === 'overtake') q.current = Math.min(q.target, q.current + (s.overtakes || 0));
      if (q.id === 'speed_trap') q.current = Math.min(q.target, q.current + (s.speedTraps || 0));
      if (q.id === 'slingshot') q.current = Math.min(q.target, q.current + (s.slingshots || 0));
      if (q.id === 'coins') q.current = Math.min(q.target, q.current + (s.coinsEarned || 0));
      if (q.id === 'distance') q.current = Math.max(q.current, Math.min(q.target, Math.floor(s.distance || 0)));
      if (q.id === 'top_speed') q.current = Math.max(q.current, Math.min(q.target, Math.floor(s.topSpeed || 0)));
    });

    // Check Achievements on run finish
    this.checkAchievements();
    this.data.lastActiveTimestamp = Date.now();
    this.save();
    this.syncToCloud('race_complete');
  }

  getMileagePassStatus() {
    const km = this.data.totalMileageKm || 0;
    const claimed = this.data.claimedMileageTiers || [];
    const unlockedTiers = MILEAGE_PASS_TIERS.filter(t => km >= t.requiredKm).map(t => t.tier);
    const currentTier = unlockedTiers.length;
    const nextTierObj = MILEAGE_PASS_TIERS.find(t => km < t.requiredKm) || null;
    return {
      totalMileageKm: km,
      currentTier,
      maxTier: 30,
      unlockedTiers,
      claimedTiers: claimed,
      nextTierRequiredKm: nextTierObj ? nextTierObj.requiredKm : 150
    };
  }

  claimMileageTier(tierNumber) {
    const tierObj = MILEAGE_PASS_TIERS.find(t => t.tier === tierNumber);
    if (!tierObj) return null;
    const km = this.data.totalMileageKm || 0;
    if (km < tierObj.requiredKm) return null;
    if (!this.data.claimedMileageTiers) this.data.claimedMileageTiers = [];
    if (this.data.claimedMileageTiers.includes(tierNumber)) return null;

    this.data.claimedMileageTiers.push(tierNumber);
    if (tierObj.rewardType === 'credits') {
      this.data.coins += tierObj.rewardValue;
    } else if (tierObj.rewardType === 'paint' || tierObj.rewardType === 'rims') {
      if (!this.data.unlockedCosmetics) this.data.unlockedCosmetics = [];
      if (!this.data.unlockedCosmetics.includes(tierObj.rewardValue)) {
        this.data.unlockedCosmetics.push(tierObj.rewardValue);
      }
    } else if (tierObj.rewardType === 'vehicle') {
      if (!this.data.unlockedVehicles.includes(tierObj.rewardValue)) {
        this.data.unlockedVehicles.push(tierObj.rewardValue);
      } else {
        this.data.coins += 5000;
      }
    }
    this.save();
    return tierObj;
  }

  calculateOfflineBank(nowMs = Date.now()) {
    const lastMs = this.data.lastActiveTimestamp || nowMs;
    const elapsedHours = Math.max(0, (nowMs - lastMs) / 3600000);
    const cappedHours = Math.min(24, elapsedHours);
    const ratePerHour = 120;
    return {
      elapsedHours: Number(elapsedHours.toFixed(2)),
      cappedHours: Number(cappedHours.toFixed(2)),
      ratePerHour,
      bankedCredits: Math.floor(cappedHours * ratePerHour)
    };
  }

  claimOfflineBank(nowMs = Date.now()) {
    const info = this.calculateOfflineBank(nowMs);
    if (info.bankedCredits > 0) {
      this.data.coins += info.bankedCredits;
      this.data.lastActiveTimestamp = nowMs;
      this.save();
    }
    return info.bankedCredits;
  }

  checkAchievements() {
    const s = this.activeRunStats;
    const unlocked = [];

    if (this.data.totalRuns >= 1) unlocked.push(this.unlockAchievement('first_burnout'));
    if (s.topSpeed >= 280) unlocked.push(this.unlockAchievement('mach_speeder'));
    if (s.driftPoints >= 1000) unlocked.push(this.unlockAchievement('drift_master'));
    if (s.nearMisses >= 15) unlocked.push(this.unlockAchievement('needle_threader'));
    if (s.rampsJumped >= 5) unlocked.push(this.unlockAchievement('stunt_driver'));
    if (s.vehiclesDestroyed >= 10) unlocked.push(this.unlockAchievement('highway_enforcer'));
    if (s.distance >= 3000 && s.damageTaken === 0) unlocked.push(this.unlockAchievement('untouchable'));

    return unlocked.filter(Boolean);
  }

  unlockAchievement(id) {
    if (!this.data.unlockedAchievements) this.data.unlockedAchievements = [];
    if (!this.data.unlockedAchievements.includes(id)) {
      const ach = ACHIEVEMENTS.find(a => a.id === id);
      if (ach) {
        this.data.unlockedAchievements.push(id);
        this.data.coins += ach.reward;
        this.save();
        return ach;
      }
    }
    return null;
  }

  claimQuest(questId) {
    const q = this.data.dailyQuests.find(item => item.id === questId);
    if (q && !q.claimed && q.current >= q.target) {
      q.claimed = true;
      this.data.coins += q.reward;
      this.save();
      return q.reward;
    }
    return 0;
  }

  getRank(distance) {
    if (distance >= 15000) return { title: 'S+ RANK HIGHWAY LEGEND', color: '#ffb800' };
    if (distance >= 10000) return { title: 'SPEED DEMON', color: '#ff2a85' };
    if (distance >= 6000) return { title: 'CYBER DRIFTER', color: '#9d4edd' };
    if (distance >= 3000) return { title: 'HIGHWAY OUTLAW', color: '#00d9ff' };
    if (distance >= 1200) return { title: 'STREET RACER', color: '#00ff88' };
    return { title: 'ROOKIE SPEEDER', color: '#8fa0b5' };
  }

  // Day 17: Time Attack Ghost & Lap Storage
  getTimeAttackBest(courseLength = 2000) {
    if (!this.data.timeAttack) return null;
    const bestTimes = this.data.timeAttack.bestTimes || {};
    const bestTime = bestTimes[courseLength] ?? null;
    const ghost = this.getTimeAttackGhost(courseLength);
    if (!bestTime && !ghost) return null;
    return {
      bestTime,
      date: ghost ? ghost.date : null,
      sectorSplits: ghost ? (ghost.sectors || {}) : {}
    };
  }

  getTimeAttackGhost(courseLength = 2000) {
    if (!this.data.timeAttack || !this.data.timeAttack.ghosts) return null;
    return this.data.timeAttack.ghosts[courseLength] || null;
  }

  saveTimeAttackLap(courseLength, lapTime, sectors = {}, samples = [], vehicleId = 'apex') {
    if (!this.data.timeAttack) {
      this.data.timeAttack = { bestTimes: {}, ghosts: {} };
    }
    if (!this.data.timeAttack.bestTimes) {
      this.data.timeAttack.bestTimes = {};
    }
    if (!this.data.timeAttack.ghosts) {
      this.data.timeAttack.ghosts = {};
    }
    const currentBest = this.data.timeAttack.bestTimes[courseLength];
    const isNewRecord = currentBest === null || currentBest === undefined || lapTime < currentBest;

    if (isNewRecord) {
      this.data.timeAttack.bestTimes[courseLength] = parseFloat(lapTime.toFixed(2));
      this.data.timeAttack.ghosts[courseLength] = {
        lapTime: parseFloat(lapTime.toFixed(2)),
        vehicleId,
        date: new Date().toISOString().slice(0, 10),
        sectors: { ...sectors },
        samples: samples.slice(0, 1500) // bounded storage limit (~50s of 30Hz telemetry)
      };
      this.save();
    }

    return {
      isNewRecord,
      lapTime: parseFloat(lapTime.toFixed(2)),
      bestTime: this.data.timeAttack.bestTimes[courseLength],
      previousBest: currentBest ?? null,
      difference: currentBest !== undefined && currentBest !== null ? parseFloat((lapTime - currentBest).toFixed(2)) : null
    };
  }

  // --- VIRAL CHALLENGE & SOCIAL SHARING ---
  getChallengeDataFromUrl() {
    if (typeof window === 'undefined' || !window.location) return null;
    const params = new URLSearchParams(window.location.search);
    const challenge = params.get('challenge');
    const name = params.get('name') || 'Rival';
    const score = params.get('score');
    const car = params.get('car') || 'apex';
    if (challenge && !isNaN(parseInt(challenge, 10))) {
      let decodedName = name;
      try { decodedName = decodeURIComponent(name); } catch (e) {}
      return {
        distance: Math.max(100, Math.min(ANTI_CHEAT_BOUNDS.maxDistanceMetersPerRun, parseInt(challenge, 10))),
        score: score && !isNaN(parseInt(score, 10)) ? Math.max(0, Math.min(ANTI_CHEAT_BOUNDS.maxScorePerRun, parseInt(score, 10))) : 0,
        car: String(car).replace(/[^a-z0-9_-]/gi, '').slice(0, 16) || 'apex',
        name: sanitizeProfileHandle(decodedName)
      };
    }
    return null;
  }

  getDriverHandle() {
    return sanitizeProfileHandle(this.data.driverHandle || 'Driver');
  }

  setDriverHandle(raw) {
    this.data.driverHandle = sanitizeProfileHandle(raw);
    this.save();
    return this.data.driverHandle;
  }

  generateShareUrl(distance, score, name = 'Rival', vehicleId = 'apex') {
    const base = 'https://games.valixis.tech/road-riot/';
    const safeName = encodeURIComponent(sanitizeProfileHandle(name));
    const safeDist = Math.max(0, Math.min(ANTI_CHEAT_BOUNDS.maxDistanceMetersPerRun, Math.floor(Number(distance) || 0)));
    const safeScore = Math.max(0, Math.min(ANTI_CHEAT_BOUNDS.maxScorePerRun, Math.floor(Number(score) || 0)));
    const safeCar = encodeURIComponent(String(vehicleId || 'apex').slice(0, 16));
    return `${base}?challenge=${safeDist}&score=${safeScore}&name=${safeName}&car=${safeCar}`;
  }

  recordSpeedTrapLeaderboard(biome = 'neon', speedKmh = 0, driver = 'You', vehicleId = 'apex') {
    if (!this.data.leaderboards) {
      this.data.leaderboards = {
        speedTrap: JSON.parse(JSON.stringify(DEFAULT_SPEED_TRAP_LEADERBOARD)),
        endless: [...DEFAULT_ENDLESS_LEADERBOARD]
      };
    }
    const board = this.data.leaderboards.speedTrap[biome] || [];
    board.push({ driver, speedKmh: Math.round(speedKmh), vehicleId });
    board.sort((a, b) => b.speedKmh - a.speedKmh);
    this.data.leaderboards.speedTrap[biome] = board.slice(0, 10);
    this.save();
    return this.data.leaderboards.speedTrap[biome];
  }

  recordEndlessLeaderboard(distance = 0, score = 0, driver = 'You', vehicleId = 'apex') {
    if (!this.data.leaderboards) {
      this.data.leaderboards = {
        speedTrap: JSON.parse(JSON.stringify(DEFAULT_SPEED_TRAP_LEADERBOARD)),
        endless: [...DEFAULT_ENDLESS_LEADERBOARD]
      };
    }
    const board = this.data.leaderboards.endless || [];
    board.push({ driver, distance: Math.floor(distance), score: Math.floor(score), vehicleId });
    board.sort((a, b) => b.distance - a.distance);
    this.data.leaderboards.endless = board.slice(0, 10);
    this.save();
    return this.data.leaderboards.endless;
  }

  getLeaderboardTelemetry() {
    return this.data.leaderboards || {
      speedTrap: DEFAULT_SPEED_TRAP_LEADERBOARD,
      endless: DEFAULT_ENDLESS_LEADERBOARD
    };
  }

  getShareText(distance, score, topSpeed, name = null, vehicleId = null) {
    const driver = name || this.getDriverHandle();
    const car = vehicleId || this.data.selectedVehicle || 'apex';
    const url = this.generateShareUrl(distance, score, driver, car);
    return `I just hit ${Math.round(topSpeed)} KM/H and ${Math.floor(distance).toLocaleString()}m in Road Riot 3D! Think you can beat my run? Play free in your browser: ${url}`;
  }
}

export const progression = new ProgressionManager();
