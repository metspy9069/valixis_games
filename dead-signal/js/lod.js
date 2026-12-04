// Day 21: level of detail, distance/frustum culling and the frame budget.
//
// Three culls whole meshes against the frustum, which leaves two costs on the
// table: a building sixty metres away through fog draws exactly as much as one
// two metres away, and the shadow pass draws every caster in the scene no matter
// where the player is looking. Three passes fix both without touching gameplay:
//
//  1. Prop LOD  - buildings, wrecks, trees, lamps and dumpsters are hidden past
//                 the fog wall and drop out of the shadow map past the shadow
//                 radius. Separate show/hide distances add hysteresis, so a prop
//                 cannot flicker on the threshold as the player strafes.
//  2. Instances - crates, barrels, barriers, sandbags and puddles are one
//                 InstancedMesh per type, which Three can only cull as a unit.
//                 Instances outside the view/distance test are collapsed to a
//                 zero-scale matrix, and the attribute is only rewritten when the
//                 camera has actually moved or turned.
//  3. Budget    - the pass is throttled by refreshInterval and reports its own
//                 cost, measured against a 45 FPS frame (22.2 ms).
//
// Everything here mutates plain objects with `visible`, `castShadow` and an
// `instanceMatrix`, so the tests drive it from Node without a renderer.

/** The floor the day is measured against. */
export const FRAME_BUDGET = {
  fpsFloor: 45,
  budgetMs: 1000 / 45,
};

export const LOD_CONFIG = {
  // Fog is FogExp2 at 0.016: nothing past ~110 m contributes a visible pixel.
  detailDistance: 118,
  detailHysteresis: 7,
  // The moon's shadow camera covers +-72 m around the player; a caster beyond
  // the near half of that is a handful of pixels and a full shadow-map draw.
  shadowDistance: 58,
  shadowHysteresis: 6,
  instanceDistance: 104,
  instanceHysteresis: 6,
  // Seconds between passes. The camera rarely crosses a threshold faster.
  refreshInterval: 0.22,
  // How far the camera must move or turn before the instanced pass is redone.
  instanceMoveThreshold: 1.4,
  instanceTurnThreshold: 0.07,
  // A prop must be this far inside the horizontal frustum edge to count as
  // visible, so a wall corner does not pop at the screen edge.
  frustumPadding: 1.6,
};

/**
 * Horizontal half-FOV from a vertical FOV in degrees and the camera aspect.
 * A 16:9 window sees a much wider arc than a 4:3 one, and culling must know.
 */
export function horizontalHalfFov(vFovDeg, aspect = 1) {
  const v = (vFovDeg * Math.PI) / 180;
  return Math.atan(Math.tan(v / 2) * Math.max(0.2, aspect));
}

/**
 * Is a circle at (x, z) inside the horizontal view wedge in front of the
 * camera? `radius` widens the wedge by the angle the circle subtends, so a
 * large building is not culled while its near corner is still on screen.
 */
export function isInView(camX, camZ, forwardX, forwardZ, halfFovRad, x, z, radius = 0) {
  const dx = x - camX;
  const dz = z - camZ;
  const distSq = dx * dx + dz * dz;
  if (distSq <= radius * radius) return true;

  const dist = Math.sqrt(distSq);
  const forwardLen = Math.hypot(forwardX, forwardZ);
  if (dist < 1e-4 || forwardLen < 1e-4) return true;

  const cosAngle = (dx * forwardX + dz * forwardZ) / (dist * forwardLen);
  const pad = Math.asin(Math.min(1, radius / dist));
  const limit = Math.min(Math.PI, halfFovRad + pad);
  return cosAngle >= Math.cos(limit);
}

/**
 * Hysteresis for a distance threshold: once visible a prop stays visible until
 * `hideAt`, and once hidden it stays hidden until `showAt`. Without the gap a
 * prop at the exact threshold toggles every pass.
 */
export function distanceVisibility(distance, currentlyVisible, showAt, hideAt) {
  return currentlyVisible ? distance <= hideAt : distance <= showAt;
}

export class LodSystem {
  constructor(opts = {}) {
    this.cfg = Object.assign({}, LOD_CONFIG, opts);
    this.objects = [];
    this.instanced = [];
    this.enabled = true;
    this.stats = {
      objects: 0,
      hidden: 0,
      shadowsOff: 0,
      instances: 0,
      instancesHidden: 0,
      passes: 0,
      lastPassMs: 0,
    };
    this._timer = 0;
    this._lastX = Infinity;
    this._lastZ = Infinity;
    this._lastYaw = Infinity;
    this._forward = { x: 0, z: -1 };
    this._halfFov = 0.8;
    this._now = () => (typeof performance !== 'undefined' && performance.now
      ? performance.now()
      : Date.now());
  }

  /**
   * Track a whole prop. Coordinates default to the object's own position, so
   * callers that already know where it stands can pass them and skip a read.
   */
  registerObject(object, { x, z, detailDistance, shadowDistance, shadows = true, radius } = {}) {
    if (!object) return null;

    const showAt = detailDistance !== undefined ? detailDistance : this.cfg.detailDistance;
    const shadowOn = shadowDistance !== undefined ? shadowDistance : this.cfg.shadowDistance;
    const meshes = shadows ? this._shadowMeshes(object) : [];
    const visible = object.visible !== false;

    const entry = {
      object,
      x: Number.isFinite(x) ? x : (object.position ? object.position.x : 0),
      z: Number.isFinite(z) ? z : (object.position ? object.position.z : 0),
      showAt,
      hideAt: showAt + this.cfg.detailHysteresis,
      shadowOn,
      shadowOff: shadowOn + this.cfg.shadowHysteresis,
      // Half the prop's footprint: a wide building stays on screen while its
      // near corner does, even when its centre is past the frustum edge.
      radius: Number.isFinite(radius) ? radius : this.cfg.frustumPadding,
      meshes,
      // A prop the game hid itself (spent trap, opened cache) is never touched.
      managed: visible,
      visible,
      shadow: meshes.length > 0,
    };
    this.objects.push(entry);
    this.stats.objects = this.objects.length;
    return entry;
  }

  /**
   * Track an InstancedMesh whose instances can be culled one by one.
   * @param {object} mesh InstancedMesh (anything with instanceMatrix)
   * @param {Array<[number, number]|{x: number, z: number}>} positions
   */
  registerInstanced(mesh, positions = [], { distance } = {}) {
    if (!mesh || !mesh.instanceMatrix || !mesh.instanceMatrix.array || !positions.length) {
      return null;
    }

    // The set is now culled instance by instance, so Three must not throw the
    // whole thing away on a stale bounding sphere.
    mesh.frustumCulled = false;

    const showAt = distance !== undefined ? distance : this.cfg.instanceDistance;
    const entry = {
      mesh,
      positions,
      base: new Float32Array(mesh.instanceMatrix.array),
      showAt,
      hideAt: showAt + this.cfg.instanceHysteresis,
      hidden: new Uint8Array(positions.length),
    };
    this.instanced.push(entry);
    this.stats.instances += positions.length;
    return entry;
  }

  /** Run the throttled pass. `camera` is any object with position/rotation/fov/aspect. */
  update(camera, dt = 0) {
    if (!this.enabled || !camera) return this.stats;

    this._timer += dt;
    if (this._timer < this.cfg.refreshInterval) return this.stats;
    this._timer = 0;

    const camX = camera.position ? camera.position.x : 0;
    const camZ = camera.position ? camera.position.z : 0;
    const yaw = camera.rotation ? camera.rotation.y : 0;

    // YXZ first-person camera: yaw 0 looks down -Z.
    this._forward.x = -Math.sin(yaw);
    this._forward.z = -Math.cos(yaw);
    this._halfFov = horizontalHalfFov(camera.fov !== undefined ? camera.fov : 78, camera.aspect !== undefined ? camera.aspect : 1);

    const t0 = this._now();
    this._passObjects(camX, camZ);

    // Instanced matrices are the expensive part; skip them until the view has
    // actually changed enough to matter.
    const moved = !Number.isFinite(this._lastYaw)
      || Math.abs(camX - this._lastX) > this.cfg.instanceMoveThreshold
      || Math.abs(camZ - this._lastZ) > this.cfg.instanceMoveThreshold
      || Math.abs(yaw - this._lastYaw) > this.cfg.instanceTurnThreshold;

    if (moved) {
      this._passInstances(camX, camZ);
      this._lastX = camX;
      this._lastZ = camZ;
      this._lastYaw = yaw;
    }

    this.stats.passes++;
    this.stats.lastPassMs = this._now() - t0;
    return this.stats;
  }

  reset() {
    for (const entry of this.objects) {
      if (!entry.managed) continue;
      entry.object.visible = true;
      entry.visible = true;
      for (const mesh of entry.meshes) mesh.castShadow = true;
      entry.shadow = entry.meshes.length > 0;
    }
    for (const entry of this.instanced) {
      entry.mesh.instanceMatrix.array.set(entry.base);
      entry.mesh.instanceMatrix.needsUpdate = true;
      entry.hidden.fill(0);
    }
    this.stats.hidden = 0;
    this.stats.shadowsOff = 0;
    this.stats.instancesHidden = 0;
    this._lastYaw = Infinity;
    this._timer = 0;
  }

  /** One-line summary for the frame-time readout. */
  summary() {
    return `${this.stats.hidden}/${this.stats.objects} props · ${this.stats.instancesHidden}/${this.stats.instances} inst · ${this.stats.lastPassMs.toFixed(2)}ms`;
  }

  _passObjects(camX, camZ) {
    let hidden = 0;
    let shadowsOff = 0;

    for (let i = 0; i < this.objects.length; i++) {
      const entry = this.objects[i];
      if (!entry.managed) continue;

      const dist = Math.hypot(entry.x - camX, entry.z - camZ);
      const inView = isInView(
        camX, camZ,
        this._forward.x, this._forward.z,
        this._halfFov,
        entry.x, entry.z,
        entry.radius,
      );

      const visible = inView && distanceVisibility(dist, entry.visible, entry.showAt, entry.hideAt);
      if (visible !== entry.visible) {
        entry.object.visible = visible;
        entry.visible = visible;
      }
      if (!visible) hidden++;

      if (entry.meshes.length) {
        const shadow = inView && distanceVisibility(dist, entry.shadow, entry.shadowOn, entry.shadowOff);
        if (shadow !== entry.shadow) {
          for (let m = 0; m < entry.meshes.length; m++) entry.meshes[m].castShadow = shadow;
          entry.shadow = shadow;
        }
        if (!shadow) shadowsOff++;
      }
    }

    this.stats.hidden = hidden;
    this.stats.shadowsOff = shadowsOff;
  }

  _passInstances(camX, camZ) {
    let hidden = 0;

    for (let s = 0; s < this.instanced.length; s++) {
      const entry = this.instanced[s];
      const array = entry.mesh.instanceMatrix.array;
      let dirty = false;

      for (let i = 0; i < entry.positions.length; i++) {
        const point = entry.positions[i];
        const px = Array.isArray(point) ? point[0] : point.x;
        const pz = Array.isArray(point) ? point[1] : point.z;
        const dist = Math.hypot(px - camX, pz - camZ);
        const inView = isInView(
          camX, camZ,
          this._forward.x, this._forward.z,
          this._halfFov,
          px, pz,
          this.cfg.frustumPadding,
        );
        const show = inView && distanceVisibility(dist, entry.hidden[i] === 0, entry.showAt, entry.hideAt);
        const offset = i * 16;

        if (!show) {
          // Collapse the instance onto its own origin: no fragments, no shading.
          for (let k = 0; k < 16; k++) array[offset + k] = 0;
          array[offset + 12] = px;
          array[offset + 14] = pz;
          array[offset + 15] = 1;
          if (entry.hidden[i] === 0) { entry.hidden[i] = 1; dirty = true; }
          hidden++;
        } else if (entry.hidden[i] === 1) {
          for (let k = 0; k < 16; k++) array[offset + k] = entry.base[offset + k];
          entry.hidden[i] = 0;
          dirty = true;
        }
      }

      if (dirty) entry.mesh.instanceMatrix.needsUpdate = true;
    }

    this.stats.instancesHidden = hidden;
  }

  /** Every mesh under a prop that currently casts a shadow, for shadow LOD. */
  _shadowMeshes(object) {
    const meshes = [];
    if (object.isMesh && object.castShadow !== false) meshes.push(object);
    if (typeof object.traverse === 'function') {
      object.traverse((node) => {
        if (node !== object && node.isMesh && node.castShadow !== false) meshes.push(node);
      });
    }
    return meshes;
  }
}

// ------------------------------------------------------------------ Day 30: Texture Budget Telemetry
export const TEXTURE_MEMORY_BUDGET_MB = 35;

export function estimateTextureAtlasFootprintMB(textures = []) {
  let bytes = 0;
  for (const tex of textures) {
    if (!tex) continue;
    const img = tex.image || tex;
    const w = Number(img.width) || 64;
    const h = Number(img.height) || 64;
    // RGBA8 + 33% mipmap overhead
    bytes += w * h * 4 * 1.33;
  }
  return bytes / (1024 * 1024);
}
