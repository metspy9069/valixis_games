// road-riot/js/pedestrians.js – Optimized Sidewalk Pedestrians (Shared Geometries & Materials, Zero Lights/Shadows)
import * as THREE from 'three';
import { getTierConfig, createSurfaceMaterial } from './perfConfig.js';

const SHARED_GEOS = {
  leg: new THREE.CylinderGeometry(0.08, 0.065, 0.72, 6),
  shoe: new THREE.BoxGeometry(0.14, 0.10, 0.26),
  chest: new THREE.BoxGeometry(0.44, 0.52, 0.25),
  head: new THREE.SphereGeometry(0.13, 8, 6),
  hair: new THREE.BoxGeometry(0.26, 0.12, 0.26),
  visor: new THREE.BoxGeometry(0.22, 0.05, 0.06),
  arm: new THREE.CylinderGeometry(0.055, 0.045, 0.52, 6),
  phone: new THREE.BoxGeometry(0.08, 0.14, 0.02),
  screen: new THREE.PlaneGeometry(0.07, 0.12)
};

export class PedestrianManager {
  constructor(scene, tierConfig = null) {
    this.scene = scene;
    this.tierConfig = tierConfig || getTierConfig('high');
    this.pedestrians = [];
    this.spawnCount = this.tierConfig.pedestrians ?? 0;
    this.sidewalkOffsets = [-10.8, 10.8];
    this.sharedMats = null;

    if (this.spawnCount > 0) {
      this.spawnPedestrians();
    }
  }

  getSharedMaterials() {
    if (this.sharedMats && this.sharedMats._tier === this.tierConfig.id) {
      return this.sharedMats;
    }
    const mk = (opts) => createSurfaceMaterial(THREE, this.tierConfig, opts);
    this.sharedMats = {
      _tier: this.tierConfig.id,
      skin: mk({ color: 0xe2b997, roughness: 0.65, metalness: 0.05 }),
      hair: mk({ color: 0x1e1b18, roughness: 0.8, metalness: 0.05 }),
      pants: mk({ color: 0x141b27, roughness: 0.75, metalness: 0.1 }),
      shoe: mk({ color: 0x111622, roughness: 0.85, metalness: 0.05 }),
      phone: mk({ color: 0x050b14, metalness: 0.8, roughness: 0.2 }),
      screen: new THREE.MeshBasicMaterial({ color: 0x00f0ff }),
      visor: new THREE.MeshBasicMaterial({ color: 0x00f0ff }),
      jackets: [
        mk({ color: 0x00d9ff, roughness: 0.45, metalness: 0.2 }),
        mk({ color: 0xff2a85, roughness: 0.45, metalness: 0.2 }),
        mk({ color: 0xffb800, roughness: 0.45, metalness: 0.2 }),
        mk({ color: 0xe6edf3, roughness: 0.45, metalness: 0.1 }),
        mk({ color: 0x9d4edd, roughness: 0.45, metalness: 0.2 }),
        mk({ color: 0x00ff88, roughness: 0.45, metalness: 0.2 })
      ]
    };
    return this.sharedMats;
  }

  setQualityTier(tierConfig) {
    this.tierConfig = tierConfig || getTierConfig('mid');
    const desired = this.tierConfig.pedestrians ?? 0;
    if (desired === this.spawnCount && this.sharedMats && this.sharedMats._tier === this.tierConfig.id) {
      return;
    }
    this.clear();
    this.spawnCount = desired;
    this.sharedMats = null;
    if (this.spawnCount > 0) {
      this.spawnPedestrians();
    }
  }

  spawnPedestrians() {
    const mats = this.getSharedMaterials();
    for (let i = 0; i < this.spawnCount; i++) {
      const side = this.sidewalkOffsets[i % 2];
      const zBase = -25 - i * 32;
      const jacketMat = mats.jackets[i % mats.jackets.length];
      const hasPhone = i % 3 === 0;

      const pedGroup = this.buildLifelikePedestrian(mats, jacketMat, hasPhone);
      pedGroup.position.set(side + (Math.random() - 0.5) * 0.6, 0, zBase);
      this.scene.add(pedGroup);

      this.pedestrians.push({
        mesh: pedGroup,
        baseX: side,
        speed: 1.15 + Math.random() * 0.25,
        direction: Math.random() < 0.5 ? 1 : -1,
        walkCycle: Math.random() * Math.PI * 2,
        hasPhone,
        targetRotY: 0,
        currentRotY: 0,
        head: pedGroup.userData.head,
        torso: pedGroup.userData.torso,
        leftLeg: pedGroup.userData.leftLeg,
        rightLeg: pedGroup.userData.rightLeg,
        leftArm: pedGroup.userData.leftArm,
        rightArm: pedGroup.userData.rightArm,
        phoneGlow: null // Dynamic PointLights removed for GPU performance
      });
    }
  }

  buildLifelikePedestrian(mats, jacketMat, hasPhone = false) {
    const group = new THREE.Group();

    const pelvis = new THREE.Group();
    pelvis.position.y = 0.82;
    group.add(pelvis);

    const createLeg = (isLeft) => {
      const legGroup = new THREE.Group();
      legGroup.position.set(isLeft ? -0.15 : 0.15, 0, 0);

      const legMesh = new THREE.Mesh(SHARED_GEOS.leg, mats.pants);
      legMesh.position.y = -0.36;
      legGroup.add(legMesh);

      const shoe = new THREE.Mesh(SHARED_GEOS.shoe, mats.shoe);
      shoe.position.set(0, -0.73, -0.04);
      legGroup.add(shoe);

      pelvis.add(legGroup);
      return legGroup;
    };

    const leftLeg = createLeg(true);
    const rightLeg = createLeg(false);

    const torso = new THREE.Group();
    torso.position.y = 0.85;
    group.add(torso);

    const chestMesh = new THREE.Mesh(SHARED_GEOS.chest, jacketMat);
    chestMesh.position.y = 0.26;
    torso.add(chestMesh);

    const head = new THREE.Group();
    head.position.set(0, 0.56, 0);
    torso.add(head);

    const headMesh = new THREE.Mesh(SHARED_GEOS.head, mats.skin);
    headMesh.scale.set(1.0, 1.15, 1.05);
    head.add(headMesh);

    const hairMesh = new THREE.Mesh(SHARED_GEOS.hair, mats.hair);
    hairMesh.position.set(0, 0.10, -0.01);
    head.add(hairMesh);

    const visorMesh = new THREE.Mesh(SHARED_GEOS.visor, mats.visor);
    visorMesh.position.set(0, 0.02, -0.13);
    head.add(visorMesh);

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.27, 0.44, 0);
    const leftLimb = new THREE.Mesh(SHARED_GEOS.arm, jacketMat);
    leftLimb.position.y = -0.26;
    leftArm.add(leftLimb);
    torso.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.27, 0.44, 0);
    const rightLimb = new THREE.Mesh(SHARED_GEOS.arm, jacketMat);
    rightLimb.position.y = -0.26;
    rightArm.add(rightLimb);
    torso.add(rightArm);

    if (hasPhone) {
      rightArm.rotation.x = -0.85;
      rightArm.rotation.z = -0.15;

      const phone = new THREE.Mesh(SHARED_GEOS.phone, mats.phone);
      phone.position.set(0.02, -0.48, -0.06);
      rightArm.add(phone);

      const screen = new THREE.Mesh(SHARED_GEOS.screen, mats.screen);
      screen.position.set(0.02, -0.48, -0.05);
      screen.rotation.y = Math.PI;
      rightArm.add(screen);

      head.rotation.x = 0.22;
    }

    // Zero shadow casting/receiving on sidewalk pedestrians (saves dozens of shadow draw calls)
    group.userData = {
      head,
      torso,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      phoneGlow: null
    };

    return group;
  }

  setVisible(visible) {
    for (let i = 0; i < this.pedestrians.length; i++) {
      if (this.pedestrians[i].mesh) this.pedestrians[i].mesh.visible = Boolean(visible);
    }
  }

  update(delta, playerSpeed = 0, playerX = 0, playerZ = -8) {
    const count = this.pedestrians.length;
    if (count === 0) return;

    for (let i = 0; i < count; i++) {
      const p = this.pedestrians[i];
      if (!p.mesh) continue;

      p.mesh.position.z += (playerSpeed + p.direction * p.speed) * delta;

      const dzToPlayer = p.mesh.position.z - playerZ;
      if (Math.abs(dzToPlayer) < 60) {
        p.walkCycle += delta * (p.speed * 2.8);
        const legAngle = Math.sin(p.walkCycle) * 0.38;
        if (p.leftLeg && p.rightLeg) {
          p.leftLeg.rotation.x = legAngle;
          p.rightLeg.rotation.x = -legAngle;
        }
        if (p.leftArm) p.leftArm.rotation.x = -legAngle * 0.72;
        if (p.rightArm && !p.hasPhone) p.rightArm.rotation.x = legAngle * 0.72;
        if (p.torso) p.torso.rotation.y = Math.sin(p.walkCycle) * 0.06;
        p.mesh.position.y = Math.abs(Math.sin(p.walkCycle)) * 0.035;

        if (p.head) {
          if (Math.abs(dzToPlayer) < 28 && !p.hasPhone) {
            const streetDir = p.baseX < 0 ? 0.45 : -0.45;
            p.head.rotation.y = THREE.MathUtils.lerp(p.head.rotation.y, streetDir, delta * 6.0);
          } else if (!p.hasPhone) {
            p.head.rotation.y = THREE.MathUtils.lerp(p.head.rotation.y, 0, delta * 4.0);
          }
        }
      }

      p.targetRotY = p.direction > 0 ? Math.PI : 0;
      p.currentRotY = THREE.MathUtils.lerp(p.currentRotY, p.targetRotY, Math.min(1, delta * 5.0));
      p.mesh.rotation.y = p.currentRotY;

      if (Math.random() < 0.002) {
        p.direction *= -1;
      }

      if (p.mesh.position.z > 22) {
        p.mesh.position.z -= 240;
        p.direction = Math.random() < 0.5 ? 1 : -1;
      }
    }
  }

  clear() {
    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      if (p.mesh) this.scene.remove(p.mesh);
    }
    this.pedestrians = [];
  }
}
