// Dynamic Weather, Lighting & Blackout Events Engine for Dead Signal (Day 18).
// Implements:
// 1. Dynamic Blackout Events: City streetlights flicker and fail every 5th wave; fog thickens to 0.025.
// 2. Volumetric Rain & Atmospheric Lightning: Heavy rainfall with thunder rumblings and rooftop silhouettes.
//    - Bug Fix 2: Rain particles strictly occluded by interior ceilings (Central Relay Citadel, warehouses, overpasses).
// 3. Smooth Flashlight Attenuation:
//    - Bug Fix 1: Eliminates abrupt 15-meter hard cutoff with quadratic physical distance attenuation.
// 4. Tactical Road Flares: Throwable emergency flares providing 15m radius vivid crimson illumination for 25s.

import * as THREE from 'three';

export const WEATHER_CONFIG = {
  rain: {
    dropCount: 1200,
    fallSpeed: 32.0,
    horizontalDrift: -3.8, // Wind blowing along -X
    areaRadius: 40.0,
    heightMin: 0.05,
    heightMax: 22.0,
    streakLength: 0.65,
  },
  lightning: {
    minInterval: 14.0,
    maxInterval: 28.0,
    duration: 0.18,
    peakIntensity: 18.0,
    ambientSpike: 3.5,
    lightColor: 0xd6eaff,
  },
  blackout: {
    waveCadence: 5, // Triggers every 5th wave (5, 10, 15...)
    fogDensity: 0.025, // Thick pitch-black fog per Day 18 spec
    normalFogDensity: 0.016,
    ambientBlackout: 0.14,
    hemiBlackout: 0.22,
    moonBlackout: 0.55,
    flickerDuration: 1.8,
  },
  flare: {
    radius: 15.0,
    burnDuration: 25.0,
    lightColor: 0xff1622,
    intensity: 16.0,
    throwSpeed: 15.0,
    upwardVel: 4.8,
    gravity: 20.0,
    bounciness: 0.24,
    friction: 0.82,
    maxCarry: 3,
  },
  citadelRoof: {
    minX: -4.0,
    maxX: 4.0,
    minZ: -73.5,
    maxZ: -66.5,
    height: 3.8,
  },
  overpassRoof: {
    minX: -100.0,
    maxX: 100.0,
    minZ: 32.5,
    maxZ: 39.5,
    height: 7.6,
  },
};

/**
 * Checks whether a 2D world coordinate (x, z) is underneath a roof or interior ceiling.
 * Solves Bug 2: Rain particles falling through interior citadel roof ceilings.
 */
export function isPositionUnderRoof(x, z, colliders = []) {
  // 1. Central Relay Citadel bunker roof ceiling (Day 18 primary test target)
  const c = WEATHER_CONFIG.citadelRoof;
  if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) {
    return { underRoof: true, roofHeight: c.height, type: 'citadel' };
  }

  // 2. Broken highway overpass concrete deck (z = 36)
  const o = WEATHER_CONFIG.overpassRoof;
  if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ) {
    return { underRoof: true, roofHeight: o.height, type: 'overpass' };
  }

  // 3. Buildings, warehouses, and solid architectural structures
  if (colliders && colliders.length) {
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      if (!col || col.active === false) continue;
      if (col.height !== undefined && col.height >= 2.5) {
        if (x >= col.minX && x <= col.maxX && z >= col.minZ && z <= col.maxZ) {
          return { underRoof: true, roofHeight: col.height, type: 'building' };
        }
      }
    }
  }

  return { underRoof: false, roofHeight: 0, type: 'none' };
}

/**
 * Calculates smooth physical inverse-square / quadratic attenuation for flashlight illumination.
 * Solves Bug 1: Flashlight light cone cutting off abruptly at 15 meters without falloff attenuation.
 */
export function calculateFlashlightAttenuation(dist, maxRange = 32.0, minRange = 0.4) {
  if (dist > maxRange || dist < minRange) return 0.0;
  // Normalized distance across active beam
  const norm = (dist - minRange) / (maxRange - minRange);
  // Quadratic falloff yields smooth gradient without hard edge cutoff
  return Math.max(0, Math.pow(1.0 - norm, 2));
}

/**
 * Volumetric falling rain particle system with interior roof ceiling occlusion.
 */
export class RainSystem {
  constructor(scene = null, opts = {}) {
    this.scene = scene;
    this.cfg = Object.assign({}, WEATHER_CONFIG.rain, opts);
    this.dropCount = this.cfg.dropCount;
    this.drops = new Float32Array(this.dropCount * 3);
    this.active = true;

    // Line segments geometry for realistic falling rain streaks
    const linePositions = new Float32Array(this.dropCount * 6);
    this.geo = new THREE.BufferAttribute(linePositions, 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', this.geo);

    this.mat = new THREE.LineBasicMaterial({
      color: 0x98b4cc,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });

    this.lines = new THREE.LineSegments(lineGeo, this.mat);
    this.lines.frustumCulled = false;
    if (this.scene) this.scene.add(this.lines);

    this._initDrops();
  }

  _initDrops() {
    for (let i = 0; i < this.dropCount; i++) {
      this._resetDrop(i, Math.random() * this.cfg.heightMax);
    }
    this._syncBuffer();
  }

  _resetDrop(i, initialY = null) {
    const idx = i * 3;
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * this.cfg.areaRadius;

    this.drops[idx] = Math.cos(angle) * r;
    this.drops[idx + 1] = initialY !== null ? initialY : this.cfg.heightMax;
    this.drops[idx + 2] = Math.sin(angle) * r;
  }

  _syncBuffer() {
    const arr = this.geo.array;
    const streak = this.cfg.streakLength;
    const drift = (this.cfg.horizontalDrift / this.cfg.fallSpeed) * streak;

    for (let i = 0; i < this.dropCount; i++) {
      const src = i * 3;
      const dst = i * 6;
      const x = this.drops[src];
      const y = this.drops[src + 1];
      const z = this.drops[src + 2];

      // Top of rain streak
      arr[dst] = x;
      arr[dst + 1] = y;
      arr[dst + 2] = z;

      // Bottom of rain streak angled with wind drift
      arr[dst + 3] = x + drift;
      arr[dst + 4] = Math.max(0, y - streak);
      arr[dst + 5] = z;
    }
    this.geo.needsUpdate = true;
  }

  update(dt, playerPos = { x: 0, y: 0, z: 0 }, colliders = []) {
    if (!this.active) return;
    const px = playerPos.x || 0;
    const pz = playerPos.z || 0;
    const speed = this.cfg.fallSpeed * dt;
    const drift = this.cfg.horizontalDrift * dt;

    for (let i = 0; i < this.dropCount; i++) {
      const idx = i * 3;
      this.drops[idx] += drift;
      this.drops[idx + 1] -= speed;

      const wx = this.drops[idx];
      const wy = this.drops[idx + 1];
      const wz = this.drops[idx + 2];

      // Bug Fix 2: Check interior roof occlusion (Citadel, buildings, overpasses)
      const roof = isPositionUnderRoof(wx, wz, colliders);

      // If raindrop collides with a roof ceiling, splash/terminate at roof level!
      if (roof.underRoof && wy <= roof.roofHeight) {
        // Respawn at top above the roof, preventing entry into interior
        this.drops[idx] = px + (Math.random() - 0.5) * this.cfg.areaRadius * 1.5;
        this.drops[idx + 1] = this.cfg.heightMax + Math.random() * 2.0;
        this.drops[idx + 2] = pz + (Math.random() - 0.5) * this.cfg.areaRadius * 1.5;
        continue;
      }

      // Ground hit or out-of-range wrap around player
      const distFromPlayer = Math.hypot(wx - px, wz - pz);
      if (wy <= this.cfg.heightMin || distFromPlayer > this.cfg.areaRadius) {
        const angle = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * this.cfg.areaRadius;
        this.drops[idx] = px + Math.cos(angle) * r;
        this.drops[idx + 1] = this.cfg.heightMax;
        this.drops[idx + 2] = pz + Math.sin(angle) * r;
      }
    }

    this._syncBuffer();
  }

  dispose() {
    if (this.lines && this.scene) {
      this.scene.remove(this.lines);
      this.lines.geometry.dispose();
      this.lines.material.dispose();
    }
  }
}

/**
 * Atmospheric Lightning Flash System with dynamic shadow projection.
 */
export class LightningSystem {
  constructor(scene = null, audio = null) {
    this.scene = scene;
    this.audio = audio;
    this.cfg = WEATHER_CONFIG.lightning;
    this.timer = this.cfg.minInterval + Math.random() * (this.cfg.maxInterval - this.cfg.minInterval);
    this.active = false;
    this.flashDuration = 0;
    this.intensity = 0;

    // High-altitude directional flash light
    this.light = new THREE.DirectionalLight(this.cfg.lightColor, 0);
    this.light.position.set(-20, 80, -30);
    if (this.scene) this.scene.add(this.light);
  }

  triggerFlash(ctx = {}) {
    this.active = true;
    this.flashDuration = this.cfg.duration;
    this.intensity = this.cfg.peakIntensity;
    this.light.intensity = this.intensity;

    if (this.audio && typeof this.audio.lightningStrike === 'function') {
      const pan = (Math.random() - 0.5) * 0.8;
      this.audio.lightningStrike(pan);
    }

    if (ctx.onFlash) ctx.onFlash(this.intensity);
    return { triggered: true, intensity: this.intensity };
  }

  update(dt, ctx = {}) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.cfg.minInterval + Math.random() * (this.cfg.maxInterval - this.cfg.minInterval);
      this.triggerFlash(ctx);
    }

    if (this.active) {
      this.flashDuration -= dt;
      if (this.flashDuration <= 0) {
        this.active = false;
        this.intensity = 0;
        this.light.intensity = 0;
      } else {
        // Multi-strobe flicker
        const flicker = (Math.sin(this.flashDuration * 45.0) > 0 ? 1.0 : 0.4);
        this.light.intensity = this.cfg.peakIntensity * (this.flashDuration / this.cfg.duration) * flicker;
      }
    }
  }

  dispose() {
    if (this.light && this.scene) {
      this.scene.remove(this.light);
    }
  }
}

/**
 * Creates a tactical road flare instance.
 */
export function createRoadFlare(pos, vel, opts = {}) {
  const cfg = WEATHER_CONFIG.flare;
  const p = new THREE.Vector3(pos.x, pos.y !== undefined ? pos.y : 0.8, pos.z);
  const v = vel ? vel.clone() : new THREE.Vector3(0, 0, 0);

  return {
    id: 'flare_' + Math.random().toString(36).slice(2, 9),
    pos: p,
    vel: v,
    active: true,
    ignited: true,
    life: opts.burnDuration || cfg.burnDuration,
    maxLife: opts.burnDuration || cfg.burnDuration,
    radius: cfg.radius,
    lightColor: cfg.lightColor,
    intensity: cfg.intensity,
    landed: false,
    bounciness: cfg.bounciness,
    friction: cfg.friction,
    gravity: cfg.gravity,
    light: opts.light || null,
    mesh: opts.mesh || null,
    burnTimer: 0,
  };
}

/**
 * Updates road flare physics, crimson point light illumination, and lurker blinding.
 */
export function updateRoadFlare(flare, dt, zombies = [], colliders = [], ctx = {}) {
  if (!flare || !flare.active) return null;

  // 1. Ballistic flight physics
  if (!flare.landed) {
    flare.vel.y -= flare.gravity * dt;
    flare.pos.addScaledVector(flare.vel, dt);

    if (flare.pos.y <= 0.12) {
      flare.pos.y = 0.12;
      flare.vel.y = -flare.vel.y * flare.bounciness;
      flare.vel.x *= flare.friction;
      flare.vel.z *= flare.friction;

      if (Math.abs(flare.vel.y) < 0.6 && flare.vel.length() < 0.8) {
        flare.landed = true;
        flare.vel.set(0, 0, 0);
      }
    }
  }

  // 2. Burning lifetime
  flare.life -= dt;
  if (flare.life <= 0) {
    flare.active = false;
    if (flare.light && ctx.scene) {
      ctx.scene.remove(flare.light);
    }
    if (flare.mesh && ctx.scene) {
      ctx.scene.remove(flare.mesh);
    }
    return { burnedOut: true, flare };
  }

  // 3. Update 3D mesh & PointLight position
  if (flare.mesh) {
    flare.mesh.position.copy(flare.pos);
  }
  if (flare.light) {
    flare.light.position.set(flare.pos.x, flare.pos.y + 0.35, flare.pos.z);
    // Flickering burning magnesium intensity
    const flicker = 0.85 + Math.sin(flare.life * 18.0) * 0.15;
    flare.light.intensity = flare.intensity * flicker;
  }

  // 4. Illumination exposure & Lurker blinding within 15m radius
  const exposedZombies = [];
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const zPos = z.group ? z.group.position : z.pos;
    if (!zPos) continue;

    const dist = flare.pos.distanceTo(zPos);
    if (dist <= flare.radius) {
      exposedZombies.push(z);
      // Blind / flinch lurkers caught in the flare light
      if (z.type === 'lurker' || (z.name && z.name.toLowerCase().includes('lurker'))) {
        z.flinch = Math.max(z.flinch || 0, 0.85);
        if (z.blindedTimer !== undefined) {
          z.blindedTimer = Math.max(z.blindedTimer, 1.0);
        }
      }
    }
  }

  // 5. Procedural flare burn audio & sparks
  flare.burnTimer -= dt;
  if (flare.burnTimer <= 0) {
    flare.burnTimer = 0.25;
    if (ctx.spawnParticles) {
      const sparkPos = flare.pos.clone();
      sparkPos.y += 0.2;
      ctx.spawnParticles(sparkPos, 3, 'spark', 1.2);
    }
    if (ctx.audio && typeof ctx.audio.flareBurn === 'function') {
      const pan = ctx.panOf ? ctx.panOf(flare.pos) : 0;
      ctx.audio.flareBurn(pan);
    }
  }

  return {
    burning: true,
    remainingTime: flare.life,
    exposedCount: exposedZombies.length,
    exposedZombies,
  };
}

/**
 * Central Weather, Lighting & Blackout Manager.
 */
export class WeatherManager {
  constructor(scene = null, audio = null) {
    this.scene = scene;
    this.audio = audio;
    this.rain = new RainSystem(scene);
    this.lightning = new LightningSystem(scene, audio);
    this.flares = [];
    this.blackoutActive = false;
    this.flickerTimer = 0;
  }

  isBlackoutWave(wave) {
    return wave >= WEATHER_CONFIG.blackout.waveCadence && wave % WEATHER_CONFIG.blackout.waveCadence === 0;
  }

  setBlackout(active, world = null, scene = null) {
    this.blackoutActive = !!active;
    const s = scene || this.scene;
    const cfg = WEATHER_CONFIG.blackout;

    if (s && s.fog) {
      s.fog.density = active ? cfg.fogDensity : cfg.normalFogDensity;
    }

    if (world && typeof world.setBlackout === 'function') {
      world.setBlackout(active);
    }

    if (this.audio) {
      if (active && typeof this.audio.blackoutPowerDown === 'function') {
        this.audio.blackoutPowerDown();
      }
    }
  }

  spawnRoadFlare(pos, forwardDir, ctx = {}) {
    const cfg = WEATHER_CONFIG.flare;
    const vel = forwardDir.clone().multiplyScalar(cfg.throwSpeed);
    vel.y += cfg.upwardVel;

    let light = null;
    if (this.scene) {
      light = new THREE.PointLight(cfg.lightColor, cfg.intensity, cfg.radius * 1.4, 2);
      light.position.copy(pos);
      this.scene.add(light);
    }

    const flare = createRoadFlare(pos, vel, { light, mesh: ctx.mesh || null });
    this.flares.push(flare);

    if (this.audio && typeof this.audio.flareIgnite === 'function') {
      const pan = ctx.panOf ? ctx.panOf(pos) : 0;
      this.audio.flareIgnite(pan);
    }

    return flare;
  }

  update(dt, player = null, colliders = [], zombies = [], ctx = {}) {
    const playerPos = player ? player.pos : { x: 0, y: 0, z: 0 };

    // 1. Rain system update with roof occlusion
    if (this.rain) {
      this.rain.update(dt, playerPos, colliders);
    }

    // 2. Atmospheric lightning
    if (this.lightning) {
      this.lightning.update(dt, ctx);
    }

    // 3. Active road flares
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      if (!f.active) {
        this.flares.splice(i, 1);
        continue;
      }
      updateRoadFlare(f, dt, zombies, colliders, Object.assign({ scene: this.scene, audio: this.audio }, ctx));
    }
  }

  reset() {
    for (const f of this.flares) {
      if (f.light && this.scene) this.scene.remove(f.light);
      if (f.mesh && this.scene) this.scene.remove(f.mesh);
    }
    this.flares.length = 0;
    this.setBlackout(false);
  }
}
