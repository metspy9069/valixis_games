// Navigation flow field, Boids swarm flocking & dynamic obstacle avoidance for the horde.
// Implements:
// 1. Coarse flowfield BFS with continuous central-difference corner-smoothing (Day 9).
// 2. Boids-inspired two-tier swarm separation (lateral fan-out across broad avenues, eliminating conga lines).
// 3. Predictive whisker / ray lookahead obstacle avoidance (smoothly steering around building corners and barricades).
// 4. Runner & Lurker perimeter flanking pincer behavior.
// 5. Horde encirclement ring arcs surrounding the player.
import * as THREE from 'three';
import { isRooftopEdge } from './verticality.js';

export class NavGrid {
  constructor(colliders, cell = 2, extent = 72, radius = 64, platforms = []) {
    this.cell = cell;
    this.extent = extent;
    this.radius = radius;
    this.platforms = platforms;
    this.n = Math.ceil((extent * 2) / cell);
    this.size = this.n * this.n;
    this.blocked = new Uint8Array(this.size);
    this.dist = new Uint16Array(this.size);
    this.queue = new Int32Array(this.size);
    this.blocked.fill(0);
    this.dist.fill(65535);
    this._out = new THREE.Vector3();
    this.build(colliders, platforms);
  }

  cellOf(x) {
    return Math.floor((x + this.extent) / this.cell);
  }

  centreOf(i) {
    return -this.extent + (i + 0.5) * this.cell;
  }

  build(colliders, platforms = this.platforms) {
    const n = this.n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = this.centreOf(i);
        const z = this.centreOf(j);
        let blocked = 0;

        if (Math.hypot(x, z) > this.radius) blocked = 1;

        if (!blocked) {
          for (const c of colliders) {
            if (c.height !== undefined && c.height < 0.6) continue;
            if (x > c.minX - 0.5 && x < c.maxX + 0.5 && z > c.minZ - 0.5 && z < c.maxZ + 0.5) {
              blocked = 1;
              break;
            }
          }
        }

        // Day 20 Bug Fix 2: Mask rooftop edges / sheer drops from walkable ground
        if (!blocked && platforms && platforms.length) {
          if (isRooftopEdge(x, z, platforms, Math.max(1.2, this.cell * 0.6))) {
            blocked = 1;
          }
        }

        this.blocked[j * n + i] = blocked;
      }
    }
  }

  rebuild(px, pz) {
    const n = this.n;
    const dist = this.dist;
    const queue = this.queue;
    dist.fill(65535);

    const si = this.cellOf(px);
    const sj = this.cellOf(pz);
    if (si < 1 || sj < 1 || si >= n - 1 || sj >= n - 1) return;
    let start = sj * n + si;
    if (this.blocked[start]) return;

    let head = 0;
    let tail = 0;
    dist[start] = 0;
    queue[tail++] = start;

    while (head < tail) {
      const idx = queue[head++];
      const d = dist[idx] + 1;
      const i = idx % n;
      const j = (idx - i) / n;

      if (i > 0) {
        const k = idx - 1;
        if (!this.blocked[k] && dist[k] > d) { dist[k] = d; queue[tail++] = k; }
      }
      if (i < n - 1) {
        const k = idx + 1;
        if (!this.blocked[k] && dist[k] > d) { dist[k] = d; queue[tail++] = k; }
      }
      if (j > 0) {
        const k = idx - n;
        if (!this.blocked[k] && dist[k] > d) { dist[k] = d; queue[tail++] = k; }
      }
      if (j < n - 1) {
        const k = idx + n;
        if (!this.blocked[k] && dist[k] > d) { dist[k] = d; queue[tail++] = k; }
      }
    }
  }

  // Direction toward the player along the flow field, with corner-smoothing gradient fallback.
  direction(x, z, out = this._out) {
    const n = this.n;
    const i = this.cellOf(x);
    const j = this.cellOf(z);
    if (i < 1 || j < 1 || i >= n - 1 || j >= n - 1) return null;

    const here = this.dist[j * n + i];
    let best = here;
    let bi = 0;
    let bj = 0;

    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di;
        const nj = j + dj;
        const k = nj * n + ni;
        if (this.blocked[k]) continue;
        if (di && dj) {
          // No cutting through wall corners.
          if (this.blocked[j * n + ni] || this.blocked[nj * n + i]) continue;
        }
        const d = this.dist[k];
        if (d < best) {
          best = d;
          bi = di;
          bj = dj;
        }
      }
    }

    if (bi === 0 && bj === 0) {
      // Corner Smoothing Fallback (Day 9):
      // When discrete diagonals are blocked by an adjacent corner, evaluate central differences
      // across cardinal neighbors so entities smoothly wrap around building corners without freezing.
      const kLeft = j * n + (i - 1);
      const kRight = j * n + (i + 1);
      const kUp = (j - 1) * n + i;
      const kDown = (j + 1) * n + i;

      let gx = 0;
      let gz = 0;

      if (!this.blocked[kLeft] && !this.blocked[kRight]) {
        gx = (this.dist[kLeft] < 60000 && this.dist[kRight] < 60000) ? (this.dist[kLeft] - this.dist[kRight]) : 0;
      } else if (!this.blocked[kLeft] && this.dist[kLeft] < here) {
        gx = -1;
      } else if (!this.blocked[kRight] && this.dist[kRight] < here) {
        gx = 1;
      }

      if (!this.blocked[kUp] && !this.blocked[kDown]) {
        gz = (this.dist[kUp] < 60000 && this.dist[kDown] < 60000) ? (this.dist[kUp] - this.dist[kDown]) : 0;
      } else if (!this.blocked[kUp] && this.dist[kUp] < here) {
        gz = -1;
      } else if (!this.blocked[kDown] && this.dist[kDown] < here) {
        gz = 1;
      }

      if (Math.abs(gx) + Math.abs(gz) > 1e-4) {
        return out.set(gx, 0, gz).normalize();
      }
      return null;
    }

    return out.set(bi, 0, bj).normalize();
  }
}

/**
 * Checks if a 2D world coordinate lies inside any static obstacle collider.
 */
export function isPointBlocked(x, z, colliders, margin = 0.25) {
  if (!colliders || !colliders.length) return null;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.height !== undefined && c.height < 0.4) continue;
    if (
      x >= c.minX - margin &&
      x <= c.maxX + margin &&
      z >= c.minZ - margin &&
      z <= c.maxZ + margin
    ) {
      return c;
    }
  }
  return null;
}

// Reusable scratch vectors to eliminate per-frame GC spikes during horde steering.
const _wDir = new THREE.Vector3();
const _wLat = new THREE.Vector3();
const _wSteer = new THREE.Vector3();
const _fSep = new THREE.Vector3();
const _fAli = new THREE.Vector3();
const _fPlayerDir = new THREE.Vector3();
const _fLatDir = new THREE.Vector3();
const _flankOut = new THREE.Vector3();
const _encircleOut = new THREE.Vector3();
const _hMove = new THREE.Vector3();
const _hToPlayer = new THREE.Vector3();
const _zeroPos = new THREE.Vector3();

/**
 * Predictive Whisker Obstacle Avoidance (Day 9).
 * Projects forward, left, and right tactile whiskers to steer around barricades, cars,
 * and building corner intersections before physical collision occurs.
 */
export function probeWhiskerAvoidance(pos, moveDir, colliders, lookahead = 1.35, out = null) {
  if (!moveDir || moveDir.lengthSq() < 1e-4 || !colliders || !colliders.length) return null;

  const steer = out || new THREE.Vector3();
  _wDir.copy(moveDir).normalize();
  _wLat.set(-_wDir.z, 0, _wDir.x);

  // 1. Center Feeler (ahead 1.35m & 0.7m)
  const hitCenter =
    isPointBlocked(pos.x + _wDir.x * lookahead, pos.z + _wDir.z * lookahead, colliders, 0.22) ||
    isPointBlocked(pos.x + _wDir.x * 0.7, pos.z + _wDir.z * 0.7, colliders, 0.22);

  // 2. Left Whisker (+35 degrees)
  const lx = pos.x + (_wDir.x * 0.82 + _wLat.x * 0.57) * lookahead * 0.9;
  const lz = pos.z + (_wDir.z * 0.82 + _wLat.z * 0.57) * lookahead * 0.9;
  const hitLeft = isPointBlocked(lx, lz, colliders, 0.18);

  // 3. Right Whisker (-35 degrees)
  const rx = pos.x + (_wDir.x * 0.82 - _wLat.x * 0.57) * lookahead * 0.9;
  const rz = pos.z + (_wDir.z * 0.82 - _wLat.z * 0.57) * lookahead * 0.9;
  const hitRight = isPointBlocked(rx, rz, colliders, 0.18);

  if (hitCenter || hitLeft || hitRight) {
    if (hitLeft && !hitRight) {
      steer.copy(_wLat).multiplyScalar(-1.5);
    } else if (hitRight && !hitLeft) {
      steer.copy(_wLat).multiplyScalar(1.5);
    } else if (hitCenter) {
      const leftClearance = isPointBlocked(pos.x + _wLat.x * 1.5, pos.z + _wLat.z * 1.5, colliders, 0.3) === null;
      steer.copy(_wLat).multiplyScalar(leftClearance ? 1.5 : -1.5);
    } else {
      return null;
    }
    return steer;
  }

  return null;
}

/**
 * Boids-Inspired Swarm Flocking & Lateral Avenue Fan-Out (Day 9).
 * Eliminates single-file conga lines by pushing trailing zombies horizontally across broad streets.
 */
export function computeSwarmFlocking(zombie, zombies, toPlayer, distToPlayer) {
  const pos = zombie.group ? zombie.group.position : (zombie.pos || _zeroPos);
  _fSep.set(0, 0, 0);
  _fAli.set(0, 0, 0);
  let neighborCount = 0;

  const pLen = toPlayer.length();
  if (pLen > 1e-6) {
    _fPlayerDir.set(toPlayer.x / pLen, 0, toPlayer.z / pLen);
  } else {
    _fPlayerDir.set(0, 0, 1);
  }
  _fLatDir.set(-_fPlayerDir.z, 0, _fPlayerDir.x);

  const SEPARATION_RADIUS = 2.4;
  const SEP_SQ = SEPARATION_RADIUS * SEPARATION_RADIUS;
  const CRITICAL_RADIUS = (zombie.radius || 0.4) * 2 + 0.18;

  for (let i = 0; i < zombies.length; i++) {
    const other = zombies[i];
    if (other === zombie || !other.alive) continue;
    const oPos = other.group ? other.group.position : (other.pos || _zeroPos);

    const dx = pos.x - oPos.x;
    const dz = pos.z - oPos.z;
    const d2 = dx * dx + dz * dz;

    if (d2 > 1e-5 && d2 < SEP_SQ) {
      const d = Math.sqrt(d2);

      if (d < CRITICAL_RADIUS) {
        const push = (CRITICAL_RADIUS - d) / CRITICAL_RADIUS;
        _fSep.x += (dx / d) * push * 2.4;
        _fSep.z += (dz / d) * push * 2.4;
      } else {
        const inFront = ((-dx) * _fPlayerDir.x + (-dz) * _fPlayerDir.z) / d;
        if (inFront > -0.25) {
          const lateralDot = dx * _fLatDir.x + dz * _fLatDir.z;
          const latSign = lateralDot >= 0 ? 1 : -1;
          const softPush = ((SEPARATION_RADIUS - d) / SEPARATION_RADIUS) * 1.45;
          _fSep.x += _fLatDir.x * latSign * softPush;
          _fSep.z += _fLatDir.z * latSign * softPush;
        }
      }

      if (other.moveDir && d < 3.0) {
        _fAli.x += other.moveDir.x;
        _fAli.z += other.moveDir.z;
        neighborCount++;
      }
    }
  }

  if (neighborCount > 0) {
    _fAli.multiplyScalar(1 / neighborCount);
  }

  return { separation: _fSep, alignment: _fAli };
}

/**
 * Runner & Lurker Agile Perimeter Flanking Ambush (Day 9).
 * Projects a wide pincer arc around the player's blind spots when approaching from range.
 */
export function computeFlankingVector(zombie, toPlayer, distToPlayer, out = null) {
  if (zombie.type !== 'runner' && zombie.type !== 'lurker') return null;
  if (distToPlayer < 4.2 || distToPlayer > 36) return null;

  const target = out || new THREE.Vector3();
  const flankSign = zombie.flankSign || 1;
  const invLen = distToPlayer > 1e-6 ? 1 / distToPlayer : 0;
  const dx = toPlayer.x * invLen;
  const dz = toPlayer.z * invLen;
  const weight = Math.min(0.55, Math.max(0.18, (distToPlayer - 3.8) / 16));
  target.set(-dz * flankSign * weight, 0, dx * flankSign * weight);
  return target;
}

/**
 * Horde Encirclement Ring Arc (Day 9).
 * Assigns an angular offset around the player so horde surrounds rather than clumping.
 */
export function computeEncirclementVector(zombie, toPlayer, distToPlayer, out = null) {
  if (distToPlayer > 12.0 || distToPlayer < 2.0) return null;

  const target = out || new THREE.Vector3();
  const offset = zombie.encirclementOffset || 0;
  const invLen = distToPlayer > 1e-6 ? 1 / distToPlayer : 0;
  const dx = toPlayer.x * invLen;
  const dz = toPlayer.z * invLen;
  const arcStrength = Math.min(0.45, ((12.0 - distToPlayer) / 12.0) * 0.45);
  target.set(-dz * offset * arcStrength, 0, dx * offset * arcStrength);
  return target;
}

/**
 * Master Horde Steering Integration (Day 9).
 * Combines Flowfield Navigation, Flanking, Encirclement, Swarm Flocking & Obstacle Whiskers.
 */
export function computeHordeSteering({ zombie, zombies, playerPos, colliders, nav, dt }) {
  const pos = zombie.group ? zombie.group.position : (zombie.pos || _zeroPos);
  _hToPlayer.set(playerPos.x - pos.x, 0, playerPos.z - pos.z);
  const dist = _hToPlayer.length();

  _hMove.set(0, 0, 0);

  if (nav && dist > 2.8) {
    const navDir = nav.direction(pos.x, pos.z);
    if (navDir) _hMove.copy(navDir);
    else if (dist > 1e-6) _hMove.set(_hToPlayer.x / dist, 0, _hToPlayer.z / dist);
  } else if (dist > 1e-6) {
    _hMove.set(_hToPlayer.x / dist, 0, _hToPlayer.z / dist);
  }

  const flank = computeFlankingVector(zombie, _hToPlayer, dist, _flankOut);
  if (flank) _hMove.add(flank);

  const encircle = computeEncirclementVector(zombie, _hToPlayer, dist, _encircleOut);
  if (encircle) _hMove.add(encircle);

  if (zombies && zombies.length > 1) {
    const { separation, alignment } = computeSwarmFlocking(zombie, zombies, _hToPlayer, dist);
    _hMove.add(separation);
    if (alignment.lengthSq() > 1e-4) {
      _hMove.addScaledVector(alignment, 0.16);
    }
  }

  if (colliders && colliders.length) {
    const obstacleSteer = probeWhiskerAvoidance(pos, _hMove, colliders, 1.4, _wSteer);
    if (obstacleSteer) {
      _hMove.add(obstacleSteer);
    }
  }

  if (_hMove.lengthSq() > 1e-4) _hMove.normalize();
  return { move: _hMove, toPlayer: _hToPlayer, dist };
}
