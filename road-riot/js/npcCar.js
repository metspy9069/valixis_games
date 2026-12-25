// road-riot/js/npcCar.js – Lightweight Highway NPC Racer (Zero Transmission, Zero Failed Stub Loads)
import * as THREE from 'three';
import { getTierConfig, createSurfaceMaterial } from './perfConfig.js';

const SHARED_NPC_GEOS = {
  body: new THREE.BoxGeometry(2.0, 0.55, 4.0),
  roof: new THREE.BoxGeometry(1.5, 0.45, 2.0),
  lamp: new THREE.BoxGeometry(0.35, 0.1, 0.08),
  wheel: (() => {
    const g = new THREE.CylinderGeometry(0.38, 0.38, 0.25, 8);
    g.rotateZ(Math.PI / 2);
    return g;
  })()
};

const SHARED_NPC_MATS = {
  tail: new THREE.MeshBasicMaterial({ color: 0xff1644 }),
  head: new THREE.MeshBasicMaterial({ color: 0xddf4ff }),
  wheel: new THREE.MeshLambertMaterial({ color: 0x111620 }),
  roof: new THREE.MeshLambertMaterial({ color: 0x0b1522 })
};

export class NPCCar {
  constructor(scene, pathPoints, color = 0x00d9ff, speed = 21, tierConfig = null) {
    this.scene = scene;
    this.pathPoints = pathPoints || [];
    this.tierConfig = tierConfig || getTierConfig('mid');
    this.car = null;
    this.progress = Math.random();
    this.speed = speed;
    this.color = color;

    this.lanes = [-6, 0, 6];
    this.currentLane = this.lanes[Math.floor(Math.random() * this.lanes.length)];
    this.targetX = this.currentLane;
    this.laneChangeTimer = 4.0 + Math.random() * 6.0;
    this.isColliding = false;

    this.buildProceduralCarMesh();
  }

  async loadModel() {
    // Stub placeholder GLB removed to eliminate 3 failed startup HTTP requests
    if (!this.car) this.buildProceduralCarMesh();
  }

  buildProceduralCarMesh() {
    this.car = new THREE.Group();

    const bodyMat = createSurfaceMaterial(THREE, this.tierConfig, {
      color: this.color,
      roughness: 0.26,
      metalness: 0.65
    });
    const body = new THREE.Mesh(SHARED_NPC_GEOS.body, bodyMat);
    body.position.y = 0.55;
    this.car.add(body);

    // Opaque dark tinted glass canopy (NO transmission -> eliminates double scene render pass!)
    const roof = new THREE.Mesh(SHARED_NPC_GEOS.roof, SHARED_NPC_MATS.roof);
    roof.position.set(0, 0.95, -0.1);
    this.car.add(roof);

    [-0.65, 0.65].forEach(x => {
      const tail = new THREE.Mesh(SHARED_NPC_GEOS.lamp, SHARED_NPC_MATS.tail);
      tail.position.set(x, 0.55, 2.02);
      this.car.add(tail);

      const head = new THREE.Mesh(SHARED_NPC_GEOS.lamp, SHARED_NPC_MATS.head);
      head.position.set(x, 0.55, -2.02);
      this.car.add(head);
    });

    [-1.0, 1.0].forEach(wx => {
      [-1.2, 1.2].forEach(wz => {
        const wheel = new THREE.Mesh(SHARED_NPC_GEOS.wheel, SHARED_NPC_MATS.wheel);
        wheel.position.set(wx, 0.38, wz);
        this.car.add(wheel);
      });
    });

    const spawnZ = -50 - Math.random() * 120;
    this.car.position.set(this.currentLane, 0, spawnZ);
    this.scene.add(this.car);
  }

  setVisible(visible) {
    if (this.car) this.car.visible = Boolean(visible);
  }

  update(delta, playerSpeed = 0) {
    if (!this.car) return;

    if (playerSpeed > 0) {
      this.car.position.z += (playerSpeed - this.speed) * delta;

      this.laneChangeTimer -= delta;
      if (this.laneChangeTimer <= 0) {
        this.laneChangeTimer = 5.0 + Math.random() * 8.0;
        this.currentLane = this.lanes[Math.floor(Math.random() * this.lanes.length)];
        this.targetX = this.currentLane;
      }

      const dx = this.targetX - this.car.position.x;
      this.car.position.x += dx * Math.min(1, delta * 3.5);
      this.car.rotation.y = -dx * 0.08;

      if (this.car.position.z > 35) {
        this.car.position.z = -180 - Math.random() * 70;
        this.currentLane = this.lanes[Math.floor(Math.random() * this.lanes.length)];
        this.targetX = this.currentLane;
        this.car.position.x = this.targetX;
        this.speed = 19 + Math.random() * 6;
      }
      return;
    }

    if (this.pathPoints.length < 2) return;
    const len = this.pathLength();
    if (len <= 0) return;

    this.progress += (this.speed * delta) / len;
    if (this.progress > 1) this.progress -= 1;

    const pos = this.interpolate(this.progress);
    this.car.position.copy(pos);

    const nextT = (this.progress + 0.01) % 1;
    const nextPos = this.interpolate(nextT);
    this.car.lookAt(nextPos);
  }

  pathLength() {
    let len = 0;
    for (let i = 0; i < this.pathPoints.length; i++) {
      const p1 = this.pathPoints[i];
      const p2 = this.pathPoints[(i + 1) % this.pathPoints.length];
      len += p1.distanceTo(p2);
    }
    return len;
  }

  interpolate(t) {
    const totalLen = this.pathLength();
    let target = (t % 1) * totalLen;
    if (target < 0) target += totalLen;

    let accumulated = 0;
    const count = this.pathPoints.length;

    for (let i = 0; i < count; i++) {
      const p1 = this.pathPoints[i];
      const p2 = this.pathPoints[(i + 1) % count];
      const segLen = p1.distanceTo(p2);

      if (accumulated + segLen >= target) {
        const segT = segLen > 0.0001 ? (target - accumulated) / segLen : 0;
        return new THREE.Vector3().lerpVectors(p1, p2, segT);
      }
      accumulated += segLen;
    }

    return this.pathPoints[0].clone();
  }

  reset(zOffset = 0) {
    if (!this.car) return;
    this.currentLane = this.lanes[Math.floor(Math.random() * this.lanes.length)];
    this.targetX = this.currentLane;
    this.car.position.set(this.currentLane, 0, -85 - zOffset - Math.random() * 50);
    this.car.rotation.set(0, 0, 0);
    this.isColliding = false;
    this.laneChangeTimer = 4.0 + Math.random() * 5.0;
    this.speed = 19 + Math.random() * 6;
  }

  destroy() {
    if (this.car) {
      this.scene.remove(this.car);
      this.car = null;
    }
  }
}
