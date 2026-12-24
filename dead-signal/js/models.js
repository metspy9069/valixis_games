// Sculpted procedural models for Dead Signal.
//
// No model files ship with the game, so every shape here is built from
// capsules, lathes and jittered shells with canvas-painted skin and cloth.
// Geometry and materials are cached per type: forty zombies share the same
// buffers, which is what keeps the horde cheap to draw.
import * as THREE from 'three';

// ---------------------------------------------------------------- textures

function canvasTexture(size, paint) {
  if (typeof document === 'undefined') {
    return new THREE.Texture();
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  paint(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

const texCache = new Map();
function cached(key, make) {
  if (!texCache.has(key)) texCache.set(key, make());
  return texCache.get(key);
}

// Necrotic skin: bruised base, pale specular mottling, veins, and dark open wounds.
export function skinTexture(hex) {
  return cached(`skin${hex}`, () => canvasTexture(256, (ctx, s) => {
    const c = new THREE.Color(hex);
    ctx.fillStyle = `rgb(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0})`;
    ctx.fillRect(0, 0, s, s);

    // Subtle bruised mottling & pallor variation
    for (let i = 0; i < 650; i++) {
      const a = 0.05 + Math.random() * 0.14;
      const roll = Math.random();
      ctx.fillStyle = roll > 0.62
        ? `rgba(42,18,28,${a})`
        : roll > 0.28
          ? `rgba(28,22,18,${a})`
          : `rgba(198,200,178,${a * 0.62})`;
      const w = 3 + Math.random() * 11;
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s, w, w * (0.45 + Math.random()), Math.random() * 3, 0, 6.3);
      ctx.fill();
    }
    // Necrotic dark capillary veins
    for (let v = 0; v < 34; v++) {
      ctx.strokeStyle = `rgba(44,12,32,${0.25 + Math.random() * 0.28})`;
      ctx.lineWidth = 0.7 + Math.random() * 1.1;
      ctx.beginPath();
      let x = Math.random() * s;
      let y = Math.random() * s;
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (Math.random() - 0.5) * 34;
        y += (Math.random() - 0.5) * 34;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Open lacerations & coagulated blood streaks
    for (let w = 0; w < 9; w++) {
      ctx.fillStyle = `rgba(68,8,10,${0.62 + Math.random() * 0.28})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s, 3 + Math.random() * 10, 2 + Math.random() * 5, Math.random() * 3, 0, 6.3);
      ctx.fill();
    }
  }));
}

// Torn fabric: gritty woven threads, seam lines, grime gradient, and dried gore stains.
export function clothTexture(hex) {
  return cached(`cloth${hex}`, () => canvasTexture(128, (ctx, s) => {
    const c = new THREE.Color(hex);
    ctx.fillStyle = `rgb(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0})`;
    ctx.fillRect(0, 0, s, s);
    ctx.globalAlpha = 0.2;
    for (let y = 0; y < s; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? '#000' : '#fff';
      ctx.fillRect(0, y, s, 1);
    }
    for (let x = 0; x < s; x += 4) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x, 0, 1, s);
    }
    ctx.globalAlpha = 1;
    // Lower edge grime & dried blood splatter
    if (ctx.createLinearGradient) {
      const grad = ctx.createLinearGradient(0, s * 0.5, 0, s);
      if (grad && grad.addColorStop) {
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(26,10,8,0.48)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, s * 0.5, s, s * 0.5);
      }
    }
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = Math.random() > 0.35 ? `rgba(26,14,10,${0.25 + Math.random() * 0.32})` : `rgba(82,12,14,${0.32 + Math.random() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s, 3 + Math.random() * 11, 2 + Math.random() * 8, Math.random() * 3, 0, 6.3);
      ctx.fill();
    }
  }));
}

// Soft radial falloff, used for every additive glow in the game.
export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  return cached(`radial${inner}${outer}`, () => canvasTexture(128, (ctx, s) => {
    if (ctx.createRadialGradient) {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      if (g && g.addColorStop) {
        g.addColorStop(0, inner);
        g.addColorStop(0.45, inner.replace(/[\d.]+\)$/, '0.35)'));
        g.addColorStop(1, outer);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }
    }
  }));
}

// ---------------------------------------------------------------- effects

const glowMats = new Map();
/** Additive camera-facing halo: the cheap stand-in for a bloom pass. */
export function glowSprite(color, size, opacity = 0.85) {
  const key = `${color}|${opacity}`;
  if (!glowMats.has(key)) {
    glowMats.set(key, new THREE.SpriteMaterial({
      map: radialTexture(),
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
  }
  const sprite = new THREE.Sprite(glowMats.get(key));
  sprite.scale.setScalar(size);
  return sprite;
}

const coneMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  uniforms: {
    uColor: { value: new THREE.Color(0xffb066) },
    uIntensity: { value: 0.16 },
  },
  vertexShader: /* glsl */`
    varying float vH;
    varying vec3 vNormalW;
    varying vec3 vViewW;
    void main() {
      vH = clamp(position.y / 6.4 + 0.5, 0.0, 1.0);
      vec4 world = modelMatrix * vec4(position, 1.0);
      vNormalW = normalize(mat3(modelMatrix) * normal);
      vViewW = normalize(cameraPosition - world.xyz);
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: /* glsl */`
    uniform vec3 uColor;
    uniform float uIntensity;
    varying float vH;
    varying vec3 vNormalW;
    varying vec3 vViewW;
    void main() {
      // Edge-on faces are dimmest, which reads as light scattering in dust.
      float facing = pow(abs(dot(normalize(vNormalW), vViewW)), 1.6);
      float fall = pow(vH, 1.5) * 0.85 + 0.15;
      gl_FragColor = vec4(uColor, uIntensity * facing * fall);
    }
  `,
});

/** Faked volumetric shaft under a street lamp. */
const coneGeoCache = new Map();
function coneGeometry(radius, height) {
  const key = `${radius}|${height}`;
  if (!coneGeoCache.has(key)) {
    const geo = new THREE.ConeGeometry(radius, height, 18, 1, true);
    geo.translate(0, -height / 2, 0);
    coneGeoCache.set(key, geo);
  }
  return coneGeoCache.get(key);
}

export function lightCone(color = 0xffb066, radius = 3.2, height = 6.4, intensity = 0.16) {
  const geo = coneGeometry(radius, height);
  const mat = coneMat.clone();
  mat.uniforms = { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity } };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  return mesh;
}

// ---------------------------------------------------------------- zombies

const bodyCache = new Map();

function jitterHem(geometry, amount) {
  const pos = geometry.attributes.position;
  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) minY = Math.min(minY, pos.getY(i));
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) <= minY + 0.02) {
      pos.setY(i, minY + (Math.random() - 0.35) * amount);
    }
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function sharedBody(typeKey, def) {
  if (bodyCache.has(typeKey)) return bodyCache.get(typeKey);
  const thin = typeKey === 'runner';
  const heavy = typeKey === 'brute' || typeKey === 'bloater';

  const geo = {
    head: new THREE.SphereGeometry(0.145, 14, 12).scale(1, 1.16, 1.02),
    skull: new THREE.SphereGeometry(0.145, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    brow: new THREE.BoxGeometry(0.24, 0.045, 0.1),
    nose: new THREE.ConeGeometry(0.035, 0.09, 6).rotateX(Math.PI / 2),
    jaw: new THREE.CapsuleGeometry(0.075, 0.07, 3, 8).scale(1.25, 1, 1),
    socket: new THREE.SphereGeometry(0.045, 8, 6),
    eye: new THREE.SphereGeometry(0.022, 8, 6),
    neck: new THREE.CapsuleGeometry(0.055, 0.06, 3, 8),
    chest: new THREE.CapsuleGeometry(thin ? 0.145 : heavy ? 0.235 : 0.175, 0.18, 5, 12),
    belly: new THREE.CapsuleGeometry(thin ? 0.125 : heavy ? 0.22 : 0.155, 0.16, 4, 12),
    shoulder: new THREE.SphereGeometry(thin ? 0.072 : heavy ? 0.118 : 0.088, 10, 8),
    joint: new THREE.SphereGeometry(thin ? 0.048 : heavy ? 0.078 : 0.058, 8, 6),
    kneeJoint: new THREE.SphereGeometry(thin ? 0.056 : heavy ? 0.095 : 0.068, 8, 6),
    upperArm: new THREE.CapsuleGeometry(thin ? 0.05 : heavy ? 0.084 : 0.062, thin ? 0.29 : 0.27, 3, 8),
    foreArm: new THREE.CapsuleGeometry(thin ? 0.042 : heavy ? 0.072 : 0.052, thin ? 0.28 : 0.26, 3, 8),
    hand: new THREE.CapsuleGeometry(0.046, 0.065, 3, 7),
    thigh: new THREE.CapsuleGeometry(thin ? 0.064 : heavy ? 0.106 : 0.078, thin ? 0.32 : 0.30, 3, 8),
    shin: new THREE.CapsuleGeometry(thin ? 0.052 : heavy ? 0.09 : 0.064, thin ? 0.31 : 0.30, 3, 8),
    foot: new THREE.BoxGeometry(0.125, 0.08, 0.27).translate(0, 0, 0.06),
    // Ragged shirt shell: open-ended so the tear reads at the hem.
    shirt: jitterHem(new THREE.CylinderGeometry(
      thin ? 0.16 : heavy ? 0.26 : 0.195,
      thin ? 0.19 : heavy ? 0.3 : 0.225,
      heavy ? 0.52 : 0.46, 14, 3, true), heavy ? 0.16 : 0.11),
    hip: new THREE.CapsuleGeometry(thin ? 0.12 : heavy ? 0.2 : 0.15, 0.08, 3, 10),
    plate: new THREE.BoxGeometry(0.46, 0.34, 0.1),
    // Close-up detail (registered in `detail`, dropped past 40 m).
    rib: new THREE.CapsuleGeometry(0.011, 0.115, 3, 6),
    finger: new THREE.CapsuleGeometry(0.0075, 0.028, 3, 6),
    hair: new THREE.SphereGeometry(0.032, 6, 5),
    tongue: new THREE.CapsuleGeometry(0.017, 0.045, 3, 6),
    strip: new THREE.BoxGeometry(0.04, 0.11, 0.012),
    bandage: new THREE.BoxGeometry(0.2, 0.05, 0.024),
    stain: new THREE.SphereGeometry(0.07, 8, 6),
    tooth: new THREE.BoxGeometry(0.026, 0.038, 0.02),
    sac: new THREE.SphereGeometry(0.145, 14, 10),
  };
  bodyCache.set(typeKey, geo);
  return geo;
}

function part(geo, material, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  if (opts.castShadow) mesh.castShadow = true;
  if (opts.rotate) mesh.rotation.set(opts.rotate[0], opts.rotate[1], opts.rotate[2]);
  return mesh;
}

/**
 * Builds a zombie. The skeleton joint layout is fixed (hips / neck / shoulders /
 * elbows / hips / knees at the same offsets as the original rig) so the
 * animation and hit-detection code keeps working unchanged.
 */
const plateMat = new THREE.MeshStandardMaterial({ color: 0x3a3d38, roughness: 0.7, metalness: 0.35 });

const matCache = new Map();
function matsFor(typeKey, def) {
  if (matCache.has(typeKey)) return matCache.get(typeKey);
  const set = {
    skin: new THREE.MeshStandardMaterial({
      color: def.skin,
      map: skinTexture(def.skin),
      roughness: 0.86,
      metalness: 0.02,
    }),
    cloth: new THREE.MeshStandardMaterial({
      color: def.shirt,
      map: clothTexture(def.shirt),
      roughness: 0.95,
      side: THREE.DoubleSide,
    }),
    pants: new THREE.MeshStandardMaterial({
      color: def.pants,
      map: clothTexture(def.pants),
      roughness: 0.97,
    }),
    eye: new THREE.MeshStandardMaterial({
      color: def.eye,
      emissive: def.eye,
      emissiveIntensity: 4.2,
      roughness: 0.3,
      toneMapped: false,
    }),
    bone: new THREE.MeshStandardMaterial({ color: 0xd8d2b4, roughness: 0.75 }),
    socket: new THREE.MeshStandardMaterial({ color: 0x140c0a, roughness: 1 }),
    hair: new THREE.MeshStandardMaterial({ color: 0x16120f, roughness: 1 }),
    bandage: new THREE.MeshStandardMaterial({
      color: 0xa8a08a, map: clothTexture(0xa8a08a), roughness: 1, side: THREE.DoubleSide,
    }),
    blood: new THREE.MeshStandardMaterial({ color: 0x3f090b, roughness: 0.55 }),
    tongue: new THREE.MeshStandardMaterial({ color: 0x6b2b30, roughness: 0.45 }),
    acid: new THREE.MeshStandardMaterial({
      color: 0x9dff3d, emissive: 0x63ff14, emissiveIntensity: 2.4,
      roughness: 0.35, transparent: true, opacity: 0.92, toneMapped: false,
    }),
  };
  matCache.set(typeKey, set);
  return set;
}

export function buildZombieModel(typeKey, def) {
  if (typeKey === 'lurker') return buildLurkerModel(def);
  const g = sharedBody(typeKey, def);
  const heavy = typeKey === 'brute';
  const thin = typeKey === 'runner';
  const spitter = typeKey === 'spitter';
  const bloater = typeKey === 'bloater';
  const bulky = heavy || bloater;
  const M = matsFor(typeKey, def);
  const skinMat = M.skin;
  const clothMat = M.cloth;
  const pantsMat = M.pants;
  const eyeMat = M.eye;
  const boneMat = M.bone;

  const group = new THREE.Group();
  group.scale.setScalar(def.scale);

  const hips = new THREE.Group();
  hips.position.y = 0.9;
  group.add(hips);

  const pelvis = part(g.hip, pantsMat, 0, 0.02, 0);
  hips.add(pelvis);

  // Belly + chest: two overlapping shells give the torso a ribcage taper.
  const belly = part(g.belly, clothMat, 0, 0.24, 0.005, { castShadow: true });
  hips.add(belly);
  const chest = part(g.chest, clothMat, 0, 0.47, 0.01, { castShadow: true });
  chest.rotation.x = 0.08;
  hips.add(chest);

  const shirt = part(g.shirt, clothMat, 0, 0.34, 0);
  hips.add(shirt);

  if (heavy) {
    // Heavy cracked riot armor pauldrons, armored chest rig, warning stripe & steel bracers.
    const plate = part(g.plate, plateMat, 0, 0.50, 0.145);
    plate.rotation.x = 0.08;
    hips.add(plate);
    const hazardBar = part(propGeo('bruteHazard', () => new THREE.BoxGeometry(0.38, 0.055, 0.025)),
      propMat('hazardYellow', () => new THREE.MeshStandardMaterial({ color: 0xffc233, emissive: 0x9a6400, emissiveIntensity: 0.45, roughness: 0.45 })),
      0, 0.38, 0.205);
    hips.add(hazardBar);
    const strap = part(g.bandage, M.bandage, 0, 0.51, 0.21);
    strap.rotation.z = 0.48;
    hips.add(strap);
    const pauldronG = propGeo('brutePauldron', () => new THREE.BoxGeometry(0.16, 0.13, 0.22));
    for (const sx of [-1, 1]) {
      const pdr = part(pauldronG, plateMat, sx * 0.275, 0.56, 0);
      pdr.rotation.z = sx * -0.42;
      hips.add(pdr);
    }
  } else if (typeKey === 'juggernaut') {
    // Full ballistic riot vest, shoulder armor plates & steel collar guard.
    const riotMat = propMat('juggArmor', () => new THREE.MeshStandardMaterial({ color: 0x2c343e, roughness: 0.48, metalness: 0.72 }));
    const vest = part(propGeo('juggVest', () => new THREE.BoxGeometry(0.46, 0.42, 0.32)), riotMat, 0, 0.44, 0.04);
    hips.add(vest);
    const collarGuard = part(propGeo('juggCollar', () => new THREE.BoxGeometry(0.34, 0.11, 0.24)), riotMat, 0, 0.65, -0.02);
    hips.add(collarGuard);
    const pauldronG = propGeo('juggPauldron', () => new THREE.BoxGeometry(0.18, 0.16, 0.24));
    for (const sx of [-1, 1]) {
      const pdr = part(pauldronG, riotMat, sx * 0.29, 0.56, 0);
      pdr.rotation.z = sx * -0.38;
      hips.add(pdr);
    }
  } else if (typeKey === 'walker') {
    // Torn commuter jacket lapels & hanging dark necktie silhouette.
    const tieMat = propMat('walkerTie', () => new THREE.MeshStandardMaterial({ color: 0x4b1d20, roughness: 0.9 }));
    const collar = part(propGeo('walkerCollar', () => new THREE.CylinderGeometry(0.12, 0.17, 0.08, 10)), clothMat, 0, 0.62, 0.01);
    hips.add(collar);
    const tie = part(propGeo('walkerTieG', () => new THREE.BoxGeometry(0.055, 0.28, 0.022)), tieMat, 0, 0.42, 0.185);
    tie.rotation.x = 0.06;
    hips.add(tie);
  } else if (typeKey === 'runner') {
    // Gaunt exposed dorsal spine ridge studs along hunched back.
    const spineG = propGeo('runnerSpine', () => new THREE.BoxGeometry(0.045, 0.06, 0.07));
    for (let i = 0; i < 4; i++) {
      const stud = part(spineG, boneMat, 0, 0.24 + i * 0.1, -0.155);
      stud.rotation.x = -0.35;
      hips.add(stud);
    }
  } else if (typeKey === 'screamer') {
    // Torn clinical gown collar + pulsing magenta vocal throat resonance sac.
    const gownCollar = part(propGeo('scrCollar', () => new THREE.CylinderGeometry(0.11, 0.18, 0.09, 10)), clothMat, 0, 0.62, 0.01);
    hips.add(gownCollar);
    const throatSac = part(propGeo('scrSac', () => new THREE.SphereGeometry(0.095, 10, 8)),
      propMat('scrGlow', () => new THREE.MeshStandardMaterial({ color: 0xff44bb, emissive: 0xd81b8e, emissiveIntensity: 2.2, roughness: 0.35, toneMapped: false })),
      0, 0.60, 0.125);
    throatSac.scale.set(1.25, 0.9, 0.85);
    hips.add(throatSac);
  } else if (typeKey === 'stalker') {
    // Raised dark tactical cowl framing silhouette.
    const cowlMat = propMat('stalkerCowl', () => new THREE.MeshStandardMaterial({ color: 0x1e2636, roughness: 0.92, side: THREE.DoubleSide }));
    const cowl = part(propGeo('stalkerCowlG', () => new THREE.CylinderGeometry(0.16, 0.22, 0.24, 10, 1, true)), cowlMat, 0, 0.64, -0.02);
    cowl.rotation.x = 0.22;
    hips.add(cowl);
  }

  // ---- close-up detail ------------------------------------------------
  // Everything built below is registered in `detail`, so it is dropped past
  // 40 m and a forty-body wave stays cheap to draw.
  const detail = [];
  const extraHits = [];

  // Torn hem: a ring of loose cloth strips. They catch the light as a body
  // turns, which is most of what sells a ripped shirt at a glance.
  const hemR = bulky ? 0.29 : thin ? 0.19 : 0.22;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    const len = 0.6 + ((i * 37) % 11) / 18;
    const strip = part(g.strip, clothMat, Math.cos(a) * hemR, 0.12 - len * 0.055, Math.sin(a) * hemR);
    strip.rotation.set(Math.sin(a) * 0.32, a, Math.cos(a) * 0.34);
    strip.scale.y = len;
    hips.add(strip);
    detail.push(strip);
  }

  // Ribs showing through the tear on one flank.
  for (let i = 0; i < 4; i++) {
    const rib = part(g.rib, boneMat, heavy ? 0.245 : bloater ? 0.29 : 0.175, 0.33 + i * 0.052, 0.03);
    rib.rotation.z = Math.PI / 2;
    rib.rotation.y = -0.24;
    rib.scale.setScalar(1 - i * 0.09);
    hips.add(rib);
    detail.push(rib);
  }

  // Bloodied field dressing across the chest, and the dark soak under it.
  const wrap = part(g.bandage, M.bandage, -0.01, 0.5, 0.15);
  wrap.rotation.z = 0.55;
  hips.add(wrap);
  const stain = part(g.stain, M.blood, -0.025, 0.52, 0.155);
  stain.scale.set(1.5, 0.72, 0.32);
  hips.add(stain);
  detail.push(wrap, stain);

  // Neck + head.
  const neck = new THREE.Group();
  neck.position.set(0, 0.63, 0);
  hips.add(neck);
  const neckMesh = part(g.neck, skinMat, 0, 0.03, 0);
  neck.add(neckMesh);

  const head = part(g.head, skinMat, 0, 0.18, 0.01, { castShadow: true });
  neck.add(head);
  const brow = part(g.brow, skinMat, 0, 0.235, 0.115);
  neck.add(brow);
  const nose = part(g.nose, skinMat, 0, 0.175, 0.145);
  neck.add(nose);

  // Sunken dark orbital sockets + burning pupils + subtle ominous pinpoint eye-glint halos.
  const socketL = part(g.socket, M.socket, -0.062, 0.205, 0.112);
  const socketR = socketL.clone();
  socketR.position.x = 0.062;
  neck.add(socketL, socketR);
  if (typeKey === 'juggernaut') {
    // Ballistic riot helmet & glowing recessed amber visor slit (completely distinct boss-like tank silhouette!)
    const helmMat = propMat('juggArmor', () => new THREE.MeshStandardMaterial({ color: 0x2c343e, roughness: 0.48, metalness: 0.72 }));
    const helm = part(propGeo('juggHelm', () => new THREE.SphereGeometry(0.175, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62)), helmMat, 0, 0.205, 0.005);
    neck.add(helm);
    const brim = part(propGeo('juggBrim', () => new THREE.BoxGeometry(0.32, 0.045, 0.14)), helmMat, 0, 0.225, 0.115);
    neck.add(brim);
    const visor = part(propGeo('juggVisor', () => new THREE.BoxGeometry(0.24, 0.055, 0.03)), eyeMat, 0, 0.195, 0.165);
    neck.add(visor);
  } else {
    neck.add(part(g.eye, eyeMat, -0.062, 0.205, 0.128));
    neck.add(part(g.eye, eyeMat, 0.062, 0.205, 0.128));
    const eyeGlowL = glowSprite(def.eye, heavy ? 0.18 : 0.13, 0.55);
    eyeGlowL.position.set(-0.062, 0.205, 0.145);
    const eyeGlowR = glowSprite(def.eye, heavy ? 0.18 : 0.13, 0.55);
    eyeGlowR.position.set(0.062, 0.205, 0.145);
    neck.add(eyeGlowL, eyeGlowR);
  }
  if (typeKey === 'stalker') {
    const hoodMat = propMat('stalkerCowl', () => new THREE.MeshStandardMaterial({ color: 0x1e2636, roughness: 0.92, side: THREE.DoubleSide }));
    const hood = part(propGeo('stalkerHood', () => new THREE.SphereGeometry(0.185, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)), hoodMat, 0, 0.22, -0.02);
    hood.rotation.x = -0.3;
    neck.add(hood);
  }

  const jaw = part(g.jaw, skinMat, 0, 0.055, 0.055);
  jaw.rotation.x = 0.2;
  neck.add(jaw);
  // Teeth, top and bottom rows, unevenly spaced so the grin reads as broken.
  for (let i = -2; i <= 2; i++) {
    const tooth = part(g.tooth, boneMat, i * 0.038, 0.098, 0.118);
    tooth.rotation.z = i * 0.09;
    neck.add(tooth);
    const lower = part(g.tooth, boneMat, i * 0.034, 0.062, 0.112);
    lower.rotation.z = i * -0.12;
    lower.scale.setScalar(0.8);
    neck.add(lower);
    detail.push(tooth, lower);
  }
  const tongue = part(g.tongue, M.tongue, 0, 0.088, 0.108);
  tongue.rotation.x = 1.15;
  jaw.add(tongue);
  detail.push(tongue);

  // Matted hair on the crown: a cheap, unmistakable silhouette change.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    const tuft = part(g.hair, M.hair, Math.cos(a) * 0.086, 0.285 + (i % 3) * 0.014, Math.sin(a) * 0.086);
    tuft.scale.set(1, 0.65 + (i % 4) * 0.22, 1);
    neck.add(tuft);
    detail.push(tuft);
  }

  if (spitter || bloater) {
    // Swollen acid sac: the one thing you need to read from across the street.
    // It stays visible at every distance (unlike the LOD detail) because it is
    // the read that tells you to shoot at range.
    const sac = part(g.sac, M.acid, 0, 0.34, -0.15);
    sac.scale.set(bloater ? 1.85 : 1.05, bloater ? 1.6 : 0.92, bloater ? 1.3 : 0.8);
    hips.add(sac);
    sac.userData.part = 'lowerTorso';
    extraHits.push(sac);
    const sacGlow = glowSprite(0x9dff3d, bloater ? 1.7 : 0.85, bloater ? 0.62 : 0.5);
    sacGlow.position.set(0, 0.36, -0.22);
    hips.add(sacGlow);
    if (bloater) {
      // Flank sacs + yellow/black ruptured hazmat harness straps.
      for (const s of [-1, 1]) {
        const side = part(g.sac, M.acid, s * 0.21, 0.18, -0.01);
        side.scale.set(0.85, 1.25, 0.85);
        side.userData.part = 'lowerTorso';
        hips.add(side);
        extraHits.push(side);
      }
      const hazStrap = part(propGeo('bloatStrap', () => new THREE.BoxGeometry(0.56, 0.06, 0.44)),
        propMat('hazardYellow', () => new THREE.MeshStandardMaterial({ color: 0xffc233, emissive: 0x9a6400, emissiveIntensity: 0.45, roughness: 0.45 })),
        0, 0.46, 0.02);
      hips.add(hazStrap);
    }
    const drool = part(g.tongue, M.acid, 0, 0.045, 0.125);
    drool.scale.set(0.8, 1.5, 0.8);
    jaw.add(drool);
    detail.push(drool);
  }

  // Arms: shoulder -> upperArm -> elbow joint -> foreArm -> hand (zero gaps!).
  const shoulderX = thin ? 0.20 : heavy ? 0.295 : 0.235;
  const arm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderX, 0.54, 0);
    hips.add(shoulder);
    shoulder.add(part(g.shoulder, clothMat, 0, 0, 0));
    const upper = part(g.upperArm, skinMat, 0, -0.17, 0, { castShadow: true });
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.35, 0);
    shoulder.add(elbow);
    elbow.add(part(g.joint, skinMat, 0, 0, 0));
    const fore = part(g.foreArm, skinMat, 0, -0.16, 0);
    elbow.add(fore);
    const hand = part(g.hand, skinMat, 0, -0.34, 0.015);
    elbow.add(hand);
    // Fingers & thumb registered as close-up detail so hand base stays attached on Low.
    for (let f = 0; f < 4; f++) {
      const finger = part(g.finger, skinMat, -0.021 + f * 0.014, -0.046, 0.014);
      finger.rotation.x = 0.4;
      hand.add(finger);
      detail.push(finger);
    }
    const thumb = part(g.finger, skinMat, 0.03, -0.014, 0.004);
    thumb.rotation.z = -0.85;
    hand.add(thumb);
    detail.push(thumb);
    return { shoulder, elbow, hand, upper, fore };
  };
  const armL = arm(-1);
  const armR = arm(1);

  // Legs: hip -> thigh -> knee joint -> shin -> foot (zero gaps!).
  const hipX = thin ? 0.11 : heavy ? 0.17 : 0.13;
  const leg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * hipX, 0.02, 0);
    hips.add(hip);
    const thigh = part(g.thigh, pantsMat, 0, -0.21, 0, { castShadow: true });
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);
    knee.add(part(g.kneeJoint, pantsMat, 0, 0, 0));
    const shin = part(g.shin, pantsMat, 0, -0.21, 0);
    knee.add(shin);
    const foot = part(g.foot, skinMat, 0, -0.42, 0);
    knee.add(foot);
    return { hip, knee, foot, thigh, shin };
  };
  const legL = leg(-1);
  const legR = leg(1);

  // Locational anatomical hitboxes: loose outer `shirt` is kept cosmetic so
  // overlapping jacket/torso geometry never produces phantom duplicate hits.
  if (typeKey !== 'lurker') {
    head.userData.part = 'head';
    head.userData.limbId = 'head';
    neckMesh.userData.part = 'upperTorso';
    chest.userData.part = 'upperTorso';
    belly.userData.part = 'lowerTorso';
    pelvis.userData.part = 'lowerTorso';
  }
  armL.upper.userData.limbId = 'armL';
  armL.fore.userData.limbId = 'armL';
  armR.upper.userData.limbId = 'armR';
  armR.fore.userData.limbId = 'armR';
  legL.thigh.userData.limbId = 'legL';
  legL.shin.userData.limbId = 'legL';
  legR.thigh.userData.limbId = 'legR';
  legR.shin.userData.limbId = 'legR';

  const limbHits = [
    armL.upper, armL.fore, armR.upper, armR.fore,
    legL.thigh, legL.shin, legR.thigh, legR.shin,
  ];
  for (const limb of limbHits) limb.userData.part = 'limb';

  // Small facial and hand detail is skipped with distance: at forty bodies it
  // is the difference between a few hundred draw calls and a thousand.
  return {
    group,
    rig: {
      hips,
      torso: belly,
      neck,
      neckMesh,
      head,
      jaw,
      armL: { shoulder: armL.shoulder, elbow: armL.elbow, hand: armL.hand, upper: armL.upper, fore: armL.fore },
      armR: { shoulder: armR.shoulder, elbow: armR.elbow, hand: armR.hand, upper: armR.upper, fore: armR.fore },
      legL: { hip: legL.hip, knee: legL.knee, foot: legL.foot, thigh: legL.thigh, shin: legL.shin },
      legR: { hip: legR.hip, knee: legR.knee, foot: legR.foot, thigh: legR.thigh, shin: legR.shin },
      facialDetail: [brow, nose, jaw, socketL, socketR, tongue],
    },
    hitMeshes: [head, neckMesh, chest, belly, pelvis, ...limbHits, ...extraHits],
    detail,
  };
}

// ---------------------------------------------------------------- props

const propCache = new Map();

function propMat(key, make) {
  if (!propCache.has(key)) propCache.set(key, make());
  return propCache.get(key);
}

/** Shared cached procedural PBR-style textures for crisp vehicles, props, and weapons. */
function brushedMetalTex(baseHex = '#6c757e') {
  return cached(`bmetal_${baseHex}`, () => canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      const a = 0.04 + Math.random() * 0.08;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.1})`;
      ctx.fillRect(0, y, s, 1);
    }
    for (let i = 0; i < 45; i++) {
      ctx.strokeStyle = `rgba(220,230,240,${0.05 + Math.random() * 0.08})`;
      ctx.lineWidth = 0.8;
      const x = Math.random() * s;
      const y = Math.random() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 32, y + (Math.random() - 0.5) * 6);
      ctx.stroke();
    }
  }));
}

function knurledPolymerTex(baseHex = '#2a302e') {
  return cached(`kpoly_${baseHex}`, () => canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 6) {
      for (let x = 0; x < s; x += 6) {
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(x, y, 3, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x + 3, y + 3, 2, 2);
      }
    }
  }));
}

function weatheredPaintTex(hex) {
  return cached(`wpaint_${hex}`, () => canvasTexture(128, (ctx, s) => {
    const c = new THREE.Color(hex);
    const r = (c.r * 255) | 0;
    const g = (c.g * 255) | 0;
    const b = (c.b * 255) | 0;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, s, s);
    // Subtle satin automotive clearcoat gradient + light road dust near bottom
    if (ctx.createLinearGradient) {
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      if (grad && grad.addColorStop) {
        grad.addColorStop(0, 'rgba(255,255,255,0.08)');
        grad.addColorStop(0.55, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(22,20,18,0.28)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);
      }
    }
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = Math.random() > 0.5
        ? 'rgba(255,255,255,0.04)'
        : 'rgba(18,16,14,0.06)';
      ctx.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 4, 1 + Math.random() * 2);
    }
  }));
}

const propGeoCache = new Map();
function propGeo(key, make) {
  if (!propGeoCache.has(key)) propGeoCache.set(key, make());
  return propGeoCache.get(key);
}

/**
 * Street wreck: sedan, van or pickup, long axis on X.
 * Uses cached textured materials & shared wheel/trim geometries for potato-PC performance
 * with realistic multi-part proportions (sloped windshields, A/B/C pillars, bumpers, grilles).
 */
export function buildCar(rng, colors = [0x6e3a38, 0x3b5060, 0x525244, 0x584458, 0x6c543c, 0x3c524c]) {
  const color = colors[Math.floor(rng() * colors.length)];
  const g = new THREE.Group();
  const paint = propMat(`carPaint_${color}`, () => new THREE.MeshStandardMaterial({
    color: 0xffffff, map: weatheredPaintTex(color), roughness: 0.56, metalness: 0.38,
  }));
  const paintDark = propMat(`carDark_${color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(color).multiplyScalar(0.55), roughness: 0.82, metalness: 0.25,
  }));
  const glass = propMat('carGlass', () => new THREE.MeshStandardMaterial({
    color: 0x1a2a38, roughness: 0.14, metalness: 0.78,
  }));
  const rubber = propMat('carRubber', () => new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.94 }));
  const chrome = propMat('carChrome', () => new THREE.MeshStandardMaterial({ color: 0xb2bec6, roughness: 0.3, metalness: 0.86 }));
  const bumperMat = propMat('carBumper', () => new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.72, metalness: 0.4 }));
  const grilleMat = propMat('carGrille', () => new THREE.MeshStandardMaterial({ color: 0x121518, roughness: 0.85, metalness: 0.35 }));
  const headlightMat = propMat('headlight', () => new THREE.MeshStandardMaterial({
    color: 0xfff3d0, emissive: 0xffd9a0, emissiveIntensity: 0.75, roughness: 0.25,
  }));
  const taillightMat = propMat('taillight', () => new THREE.MeshStandardMaterial({
    color: 0x7c1414, emissive: 0xc21e1e, emissiveIntensity: 0.65, roughness: 0.35,
  }));

  const wheelGeo = propGeo('carWheel', () => new THREE.CylinderGeometry(0.41, 0.41, 0.26, 12));
  const hubGeo = propGeo('carHub', () => new THREE.CylinderGeometry(0.2, 0.2, 0.28, 8));
  const wheelArchGeo = propGeo('carArch', () => new THREE.BoxGeometry(0.96, 0.16, 0.12));
  const unitBox = propGeo('unitBox', () => new THREE.BoxGeometry(1, 1, 1));
  const boxM = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = false) => {
    const m = new THREE.Mesh(unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    if (cast) m.castShadow = true;
    return m;
  };

  const wheel = (wx, wz) => {
    const tyre = new THREE.Mesh(wheelGeo, rubber);
    tyre.rotation.x = Math.PI / 2;
    tyre.position.set(wx, 0.41, wz);
    tyre.castShadow = true;
    g.add(tyre);
    const hub = new THREE.Mesh(hubGeo, chrome);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(wx, 0.41, wz);
    g.add(hub);
    const arch = new THREE.Mesh(wheelArchGeo, bumperMat);
    arch.position.set(wx, 0.85, wz > 0 ? wz + 0.04 : wz - 0.04);
    g.add(arch);
  };

  const lightsAndBumpers = (frontX, backX, y, width = 1.88, spread = 0.64) => {
    g.add(boxM(0.18, 0.22, width + 0.06, bumperMat, frontX + 0.04, 0.48, 0));
    g.add(boxM(0.18, 0.22, width + 0.06, bumperMat, backX - 0.04, 0.5, 0));
    g.add(boxM(0.06, 0.26, 0.86, grilleMat, frontX + 0.02, y - 0.04, 0));
    for (const wz of [-spread, spread]) {
      g.add(boxM(0.08, 0.16, 0.34, headlightMat, frontX + 0.02, y, wz));
      g.add(boxM(0.08, 0.14, 0.32, taillightMat, backX - 0.02, y + 0.04, wz));
    }
    g.add(boxM(0.03, 0.13, 0.34, chrome, frontX + 0.13, 0.48, 0));
    g.add(boxM(0.03, 0.13, 0.34, chrome, backX - 0.13, 0.5, 0));
  };

  const roll = rng();
  const van = roll > 0.74;
  const pickup = roll > 0.5 && roll <= 0.74;

  if (van) {
    // Cargo van: tall body, sloped front cab hood, framed windshield, roof rack
    g.add(boxM(4.5, 1.48, 1.98, paint, -0.05, 1.18, 0, 0, 0, 0, true));
    g.add(boxM(0.9, 0.68, 1.94, paint, 2.05, 0.82, 0, 0, 0, 0, true));
    g.add(boxM(0.1, 0.68, 1.76, glass, 2.15, 1.54, 0, 0, 0, -0.34));
    g.add(boxM(3.0, 0.08, 0.08, paintDark, -0.5, 1.98, 0.82));
    g.add(boxM(3.0, 0.08, 0.08, paintDark, -0.5, 1.98, -0.82));
    for (const wz of [-1.0, 1.0]) {
      g.add(boxM(1.3, 0.52, 0.03, glass, 1.25, 1.52, wz));
      g.add(boxM(0.08, 1.38, 0.03, paintDark, 0.52, 1.18, wz));
      g.add(boxM(0.14, 0.12, 0.22, bumperMat, 1.85, 1.22, wz * 1.08));
    }
    g.add(boxM(0.04, 1.36, 1.84, paintDark, -2.31, 1.18, 0));
    wheel(1.52, 0.94); wheel(-1.48, 0.94); wheel(1.52, -0.94); wheel(-1.48, -0.94);
    lightsAndBumpers(2.48, -2.32, 0.86, 1.98, 0.68);
  } else if (pickup) {
    // Pickup: grounded chassis, cab with A/B pillars, flat roof, open cargo bed
    g.add(boxM(4.6, 0.34, 1.92, bumperMat, -0.05, 0.58, 0, 0, 0, 0, true));
    g.add(boxM(1.9, 0.54, 1.88, paint, 1.3, 0.88, 0, 0, 0, 0, true));
    g.add(boxM(1.52, 0.56, 1.72, glass, 0.45, 1.4, 0));
    g.add(boxM(1.32, 0.1, 1.78, paint, 0.38, 1.72, 0, 0, 0, 0, true));
    // A/B pillars framing cab windows
    for (const wz of [-0.84, 0.84]) {
      g.add(boxM(0.1, 0.62, 0.08, paintDark, 1.14, 1.4, wz, 0, 0, 0.36));
      g.add(boxM(0.1, 0.62, 0.08, paintDark, -0.26, 1.4, wz));
      g.add(boxM(0.14, 0.1, 0.2, bumperMat, 0.98, 1.18, wz * 1.18));
      g.add(boxM(2.15, 0.46, 0.1, paint, -1.28, 0.98, wz));
    }
    g.add(boxM(2.1, 0.12, 1.78, paintDark, -1.28, 0.78, 0));
    g.add(boxM(0.1, 0.46, 1.82, paint, -2.32, 0.98, 0));
    wheel(1.52, 0.93); wheel(-1.42, 0.93); wheel(1.52, -0.93); wheel(-1.42, -0.93);
    lightsAndBumpers(2.24, -2.36, 0.88, 1.9, 0.66);
  } else {
    // Realistic multi-part sedan: sloped hood & windshield, flat roof, A/B/C pillars, rear glass
    g.add(boxM(4.36, 0.56, 1.86, paint, 0, 0.68, 0, 0, 0, 0, true));
    g.add(boxM(1.36, 0.14, 1.78, paint, 1.42, 0.99, 0, 0, 0, -0.08)); // sloped hood
    g.add(boxM(1.06, 0.12, 1.76, paint, -1.6, 0.98, 0, 0, 0, 0.05));  // trunk deck
    // Glass greenhouse core
    g.add(boxM(1.88, 0.48, 1.56, glass, -0.14, 1.24, 0));
    // Solid flat roof cap
    g.add(boxM(1.48, 0.1, 1.62, paint, -0.18, 1.52, 0, 0, 0, 0, true));
    // Sloped front windshield & rear glass panes
    g.add(boxM(0.08, 0.62, 1.58, glass, 0.8, 1.24, 0, 0, 0, 0.66));
    g.add(boxM(0.08, 0.58, 1.56, glass, -1.1, 1.24, 0, 0, 0, -0.72));
    // A / B / C pillars + door seams + side mirrors
    for (const wz of [-0.82, 0.82]) {
      g.add(boxM(0.09, 0.64, 0.09, paintDark, 0.78, 1.24, wz, 0, 0, 0.66));
      g.add(boxM(0.09, 0.52, 0.08, paintDark, -0.14, 1.26, wz));
      g.add(boxM(0.11, 0.62, 0.09, paintDark, -1.06, 1.24, wz, 0, 0, -0.72));
      g.add(boxM(0.16, 0.1, 0.22, bumperMat, 0.76, 1.06, wz * 1.22));
      g.add(boxM(2.6, 0.07, 0.06, bumperMat, -0.1, 0.4, wz > 0 ? 0.94 : -0.94));
    }
    wheel(1.42, 0.92); wheel(-1.42, 0.92); wheel(1.42, -0.92); wheel(-1.42, -0.92);
    lightsAndBumpers(2.16, -2.16, 0.82, 1.86, 0.64);
  }

  return g;
}

/** Heavy military APC / troop transport wreck (shared cached materials). */
export function buildApc(rng) {
  const g = new THREE.Group();
  const armor = propMat('apcArmor', () => new THREE.MeshStandardMaterial({
    color: 0xffffff, map: weatheredPaintTex(0x3f4e3c), roughness: 0.78, metalness: 0.35,
  }));
  const darkArmor = propMat('apcDark', () => new THREE.MeshStandardMaterial({ color: 0x262e24, roughness: 0.88, metalness: 0.3 }));
  const wheelMat = propMat('carRubber', () => new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.94 }));
  const rimMat = propMat('apcRim', () => new THREE.MeshStandardMaterial({ color: 0x3b443c, roughness: 0.6, metalness: 0.5 }));
  const glass = propMat('carGlass', () => new THREE.MeshStandardMaterial({ color: 0x1a2a38, roughness: 0.14, metalness: 0.78 }));
  const hazard = propMat('apcHazard', () => new THREE.MeshStandardMaterial({
    color: 0xff9d2e, emissive: 0xcc5800, emissiveIntensity: 1.2, roughness: 0.35, toneMapped: false,
  }));
  const headMat = propMat('headlight', () => new THREE.MeshStandardMaterial({
    color: 0xfff3d0, emissive: 0xffd9a0, emissiveIntensity: 0.75, roughness: 0.25,
  }));

  const hull = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.38, 2.6), armor);
  hull.position.y = 1.28;
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  // Side armor skirts
  for (const s of [-1.34, 1.34]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.48, 0.14), darkArmor);
    skirt.position.set(0, 1.05, s);
    g.add(skirt);
  }

  // Sloped front glacis plate & headlights
  const glacis = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.15, 2.58), armor);
  glacis.position.set(2.65, 1.46, 0);
  glacis.rotation.z = -0.52;
  glacis.castShadow = true;
  g.add(glacis);
  for (const hz of [-0.88, 0.88]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.3), headMat);
    h.position.set(3.26, 1.22, hz);
    g.add(h);
  }

  // Armored viewport slits
  const slit = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 1.05), glass);
  slit.position.set(2.44, 1.72, 0);
  g.add(slit);

  // Commander's turret, hatch & autocannon barrel
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.98, 0.62, 10), armor);
  turret.position.set(-0.2, 2.28, 0);
  turret.castShadow = true;
  g.add(turret);
  const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 2.4, 8), darkArmor);
  gun.rotation.z = Math.PI / 2;
  gun.position.set(1.5, 2.35, 0);
  gun.castShadow = true;
  g.add(gun);
  const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 2.0, 5), darkArmor);
  whip.position.set(-1.6, 2.9, -0.7);
  g.add(whip);

  // 8 grounded combat wheels (exact contact at y = 0)
  const wheelGeo = propGeo('apcWheel', () => new THREE.CylinderGeometry(0.55, 0.55, 0.38, 12));
  const hubGeo = propGeo('apcHub', () => new THREE.CylinderGeometry(0.24, 0.24, 0.4, 8));
  for (const side of [-1.42, 1.42]) {
    for (let i = 0; i < 4; i++) {
      const wx = -2.1 + i * 1.4;
      const tyre = new THREE.Mesh(wheelGeo, wheelMat);
      tyre.rotation.x = Math.PI / 2;
      tyre.position.set(wx, 0.55, side);
      tyre.castShadow = true;
      g.add(tyre);
      const hub = new THREE.Mesh(hubGeo, rimMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, 0.55, side);
      g.add(hub);
    }
  }

  // Emergency roof strobe
  const strobelight = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.26, 8), hazard);
  strobelight.position.set(-1.4, 2.1, 0.7);
  g.add(strobelight);

  return g;
}

/** Street lamp: grounded steel flange, tapered pole, cobrahead arm, hooded fixture & light cone. */
export function buildLamp(sideSign = 1) {
  const g = new THREE.Group();
  const metal = propMat('lampMetal', () => new THREE.MeshStandardMaterial({
    color: 0x354048, roughness: 0.65, metalness: 0.6,
  }));
  const baseGeo = propGeo('lampBase', () => new THREE.CylinderGeometry(0.22, 0.28, 0.38, 8));
  const poleGeo = propGeo('lampPole', () => new THREE.CylinderGeometry(0.085, 0.125, 6.2, 8));
  const armGeo = propGeo('lampArm', () => new THREE.BoxGeometry(1.5, 0.11, 0.11));
  const hoodGeo = propGeo('lampHood', () => new THREE.BoxGeometry(0.56, 0.16, 0.34));
  const bulbGeo = propGeo('lampBulb', () => new THREE.BoxGeometry(0.42, 0.06, 0.22));

  const base = new THREE.Mesh(baseGeo, metal);
  base.position.y = 0.19;
  g.add(base);

  const pole = new THREE.Mesh(poleGeo, metal);
  pole.position.y = 3.2;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(armGeo, metal);
  arm.position.set(sideSign * 0.68, 6.26, 0);
  g.add(arm);

  const hood = new THREE.Mesh(hoodGeo, metal);
  hood.position.set(sideSign * 1.32, 6.2, 0);
  g.add(hood);

  const headMat = propMat('lampHead', () => new THREE.MeshStandardMaterial({
    color: 0xfff4d6, emissive: 0xffd092, emissiveIntensity: 3.4, roughness: 0.35, toneMapped: false,
  }));
  const bulb = new THREE.Mesh(bulbGeo, headMat);
  bulb.position.set(sideSign * 1.32, 6.1, 0);
  g.add(bulb);

  const halo = glowSprite(0xffcb88, 2.8, 0.72);
  halo.position.copy(bulb.position);
  g.add(halo);

  const shaft = lightCone(0xffbe76, 3.3, 6.1, 0.16);
  shaft.position.copy(bulb.position);
  g.add(shaft);

  g.userData.bulb = bulb.position.clone();
  return g;
}

/** Day 16: Shootable transformer box mounted on utility pole with power conduit & insulator horns. */
export function buildTransformerBox() {
  const g = new THREE.Group();
  const boxMat = propMat('transformerBody', () => new THREE.MeshStandardMaterial({
    color: 0x4a555e, roughness: 0.65, metalness: 0.7,
  }));
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.45), boxMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // High-voltage warning emblem
  const warnMat = propMat('hazardYellow', () => new THREE.MeshStandardMaterial({
    color: 0xffcc00, emissive: 0xffaa00, emissiveIntensity: 0.4, roughness: 0.5,
  }));
  const emblem = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25), warnMat);
  emblem.position.set(0, 0, 0.23);
  g.add(emblem);

  // Ceramic insulators on top
  const ceramicMat = propMat('insulatorCeramic', () => new THREE.MeshStandardMaterial({
    color: 0x8d5c41, roughness: 0.4,
  }));
  for (const ox of [-0.15, 0.15]) {
    const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.22, 8), ceramicMat);
    ins.position.set(ox, 0.45, 0);
    g.add(ins);
  }
  return g;
}

/** Day 16: Physics-enabled throwable propane tank cylinder with brass valve and collar. */
export function buildPropaneTank() {
  const g = new THREE.Group();
  const tankMat = propMat('propaneTankMat', () => new THREE.MeshStandardMaterial({
    color: 0xd9dedf, roughness: 0.45, metalness: 0.65,
  }));
  // Main pressurized cylinder
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.55, 14), tankMat);
  cyl.position.y = 0.28;
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  g.add(cyl);

  // Rounded top cap
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), tankMat);
  cap.position.y = 0.55;
  g.add(cap);

  // Brass valve & collar handle
  const brassMat = propMat('propaneBrass', () => new THREE.MeshStandardMaterial({
    color: 0xbfa15f, roughness: 0.35, metalness: 0.85,
  }));
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8), brassMat);
  valve.position.y = 0.66;
  g.add(valve);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 6, 12), tankMat);
  collar.position.y = 0.64;
  collar.rotation.x = Math.PI / 2;
  g.add(collar);

  return g;
}

/** Day 17: Directional Claymore mine with scissor legs and red laser sensor. */
export function buildClaymore() {
  const g = new THREE.Group();
  const mineMat = propMat('claymoreBody', () => new THREE.MeshStandardMaterial({
    color: 0x3d443a, roughness: 0.75, metalness: 0.45,
  }));
  // Curved rectangular body
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.1), mineMat);
  body.position.y = 0.22;
  body.castShadow = true;
  g.add(body);

  // Scissor legs
  const legMat = propMat('claymoreLegs', () => new THREE.MeshStandardMaterial({
    color: 0x222622, roughness: 0.5, metalness: 0.8,
  }));
  for (const lx of [-0.14, 0.14]) {
    const leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6), legMat);
    leg1.position.set(lx, 0.12, 0.06);
    leg1.rotation.x = 0.35;
    g.add(leg1);

    const leg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6), legMat);
    leg2.position.set(lx, 0.12, -0.06);
    leg2.rotation.x = -0.35;
    g.add(leg2);
  }

  // Front yellow embossed warning label
  const labelMat = propMat('claymoreLabel', () => new THREE.MeshStandardMaterial({
    color: 0xc8a832, roughness: 0.6,
  }));
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.08), labelMat);
  label.position.set(0, 0.22, -0.052);
  label.rotation.y = Math.PI;
  g.add(label);

  // Red optical laser sensor lens & tripwire beam
  const laserLensMat = propMat('laserLens', () => new THREE.MeshBasicMaterial({ color: 0xff1010 }));
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), laserLensMat);
  lens.position.set(0, 0.28, -0.05);
  g.add(lens);

  // Laser guide beam extending forward 3.5m
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xff0022, transparent: true, opacity: 0.65 });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.018, 3.5, 6), beamMat);
  beam.rotation.x = Math.PI / 2;
  beam.position.set(0, 0.28, -1.75);
  g.add(beam);
  g.userData.laser = beam;

  return g;
}

/** Day 17: Deployable automated sentry turret with tripod, swivel receiver, and 9mm barrels. */
export function buildSentryTurret() {
  const g = new THREE.Group();
  const metalMat = propMat('sentryMetal', () => new THREE.MeshStandardMaterial({
    color: 0x2e353b, roughness: 0.55, metalness: 0.75,
  }));
  const darkMat = propMat('sentryDark', () => new THREE.MeshStandardMaterial({
    color: 0x181c1f, roughness: 0.7, metalness: 0.6,
  }));

  // Tripod base legs
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.52, 8), metalMat);
    leg.position.set(Math.sin(angle) * 0.24, 0.24, Math.cos(angle) * 0.24);
    leg.rotation.x = Math.cos(angle) * 0.5;
    leg.rotation.z = -Math.sin(angle) * 0.5;
    leg.castShadow = true;
    g.add(leg);
  }

  // Central column pedestal
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.38, 10), darkMat);
  col.position.y = 0.38;
  g.add(col);

  // Swivel head (rotates with currentYaw)
  const head = new THREE.Group();
  head.position.y = 0.56;

  // Receiver housing
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.44), metalMat);
  receiver.castShadow = true;
  head.add(receiver);

  // Dual 9mm barrels extending forward (-Z)
  for (const bx of [-0.06, 0.06]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.38, 8), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(bx, 0.02, -0.32);
    head.add(barrel);
  }

  // Side cylindrical ammo drum
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 12), darkMat);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0.18, -0.02, 0.05);
  head.add(drum);

  // Sensor optic lens (Green active, Red tracking)
  const opticMat = new THREE.MeshBasicMaterial({ color: 0x00ff88 });
  const optic = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), opticMat);
  optic.position.set(0, 0.12, -0.2);
  head.add(optic);
  head.userData.optic = optic;

  g.add(head);
  g.userData.head = head;
  g.userData.muzzleOffset = new THREE.Vector3(0, 0.58, -0.5);

  return g;
}

/** Day 17: Deployable concertina razor barbed wire coil obstacle. */
export function buildBarbedWire() {
  const g = new THREE.Group();
  const wireMat = propMat('barbedWireMat', () => new THREE.MeshStandardMaterial({
    color: 0x6e767c, roughness: 0.6, metalness: 0.85,
  }));
  const stakeMat = propMat('wireStakeMat', () => new THREE.MeshStandardMaterial({
    color: 0x2a3138, roughness: 0.7, metalness: 0.65,
  }));

  // Support ground stakes
  for (const sx of [-0.95, 0.95]) {
    const stake = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.55, 0.05), stakeMat);
    stake.position.set(sx, 0.26, 0);
    stake.castShadow = true;
    g.add(stake);
  }

  // Concertina coiled wire loops (7 overlapping spiral rings across width)
  for (let i = 0; i < 7; i++) {
    const cx = -0.8 + i * 0.26;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.016, 6, 14), wireMat);
    ring.position.set(cx, 0.24, (i % 2 === 0 ? 0.05 : -0.05));
    ring.rotation.y = Math.PI / 2 + (i % 2 === 0 ? 0.2 : -0.2);
    ring.castShadow = true;
    g.add(ring);
  }

  // Cross razor strands
  for (const sy of [0.14, 0.26, 0.38]) {
    const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.1, 6), wireMat);
    strand.rotation.z = Math.PI / 2;
    strand.position.set(0, sy, 0);
    g.add(strand);
  }

  return g;
}

/** Day 18: Tactical emergency road flare with burning magnesium head. */
export function buildRoadFlare() {
  const g = new THREE.Group();
  const tubeMat = propMat('flareTube', () => new THREE.MeshStandardMaterial({
    color: 0xcc2626, roughness: 0.75, metalness: 0.1,
  }));
  const capMat = propMat('flareCap', () => new THREE.MeshStandardMaterial({
    color: 0x1a1a1a, roughness: 0.6, metalness: 0.3,
  }));
  const burningMat = new THREE.MeshBasicMaterial({ color: 0xffeedd });

  // Flare cylinder casing (length 0.32m, radius 0.024m)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.28, 10), tubeMat);
  body.rotation.z = Math.PI / 2;
  g.add(body);

  // Black bottom cap
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.04, 10), capMat);
  cap.rotation.z = Math.PI / 2;
  cap.position.x = -0.15;
  g.add(cap);

  // Incandescent burning magnesium head
  const burningTip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), burningMat);
  burningTip.position.x = 0.15;
  g.add(burningTip);
  g.userData.tip = burningTip;

  return g;
}

/** Day 19: Locked military supply locker with hinged swinging door. */
export function buildMilitaryLocker() {
  const g = new THREE.Group();
  const metalMat = propMat('milLockerMetal', () => new THREE.MeshStandardMaterial({
    color: 0x2b382e, roughness: 0.55, metalness: 0.65,
  }));
  const darkMetal = propMat('milLockerTrim', () => new THREE.MeshStandardMaterial({
    color: 0x161c18, roughness: 0.7, metalness: 0.8,
  }));
  const lootMat = propMat('milLockerLoot', () => new THREE.MeshStandardMaterial({
    color: 0x3d4d38, roughness: 0.5, metalness: 0.4,
  }));

  // Outer cabinet shell (width 0.75m, height 1.75m, depth 0.55m)
  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.75, 0.55), metalMat);
  shell.position.y = 0.875;
  shell.castShadow = true;
  shell.receiveShadow = true;
  g.add(shell);

  // Metal reinforcement rims
  const topRim = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.06, 0.59), darkMetal);
  topRim.position.y = 1.75;
  g.add(topRim);
  const baseRim = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.08, 0.59), darkMetal);
  baseRim.position.y = 0.04;
  g.add(baseRim);

  // Interior ammo canister and salvage box visible upon opening
  const ammoCan = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.38), lootMat);
  ammoCan.position.set(0.1, 0.6, 0.02);
  g.add(ammoCan);

  // Hinged door group (hinge located at x = -0.375)
  const doorGroup = new THREE.Group();
  doorGroup.position.set(-0.375, 0.875, 0.28);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.73, 1.68, 0.04), metalMat);
  doorPanel.position.set(0.365, 0, 0);
  doorPanel.castShadow = true;
  doorGroup.add(doorPanel);

  // Handle / digital lock housing
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.05), darkMetal);
  lock.position.set(0.64, 0, 0.03);
  doorGroup.add(lock);

  // Red/green lock LED indicator
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  led.position.set(0.64, 0.05, 0.06);
  doorGroup.add(led);

  g.add(doorGroup);
  g.userData.door = doorGroup;
  g.userData.led = led;

  return g;
}

/** Day 19: Abandoned vehicle trunk compartment with opening trunk lid. */
export function buildCarTrunk() {
  const g = new THREE.Group();
  const chassisMat = propMat('carTrunkBody', () => new THREE.MeshStandardMaterial({
    color: 0x2e353b, roughness: 0.6, metalness: 0.5,
  }));
  const bumperMat = propMat('carTrunkBumper', () => new THREE.MeshStandardMaterial({
    color: 0x141618, roughness: 0.85, metalness: 0.2,
  }));
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xb31a1a });

  // Rear vehicle chassis (width 1.35m, height 0.68m, depth 0.95m)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.68, 0.95), chassisMat);
  chassis.position.y = 0.34;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  g.add(chassis);

  // Rear bumper
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 0.2), bumperMat);
  bumper.position.set(0, 0.18, 0.52);
  g.add(bumper);

  // Red taillight lenses
  for (const sx of [-0.55, 0.55]) {
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.04), lightMat);
    light.position.set(sx, 0.44, 0.49);
    g.add(light);
  }

  // Trunk lid with top-front hinge (hinge at z = -0.42, y = 0.68)
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 0.68, -0.42);

  const lidPanel = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.86), chassisMat);
  lidPanel.position.set(0, 0, 0.43);
  lidPanel.castShadow = true;
  lidGroup.add(lidPanel);

  g.add(lidGroup);
  g.userData.lid = lidGroup;

  return g;
}

/** Day 19: High-value airdrop supply crate with parachute canopy and smoke beacon. */
export function buildAirdropCrate() {
  const g = new THREE.Group();
  const crateMat = propMat('airdropCrateMat', () => new THREE.MeshStandardMaterial({
    color: 0x3f4e3c, roughness: 0.5, metalness: 0.55,
  }));
  const trimMat = propMat('airdropTrimMat', () => new THREE.MeshStandardMaterial({
    color: 0x1a2118, roughness: 0.6, metalness: 0.7,
  }));
  const hazardMat = propMat('airdropHazardMat', () => new THREE.MeshStandardMaterial({
    color: 0xdeb830, roughness: 0.45, metalness: 0.2,
  }));
  const chuteMat = propMat('airdropChuteMat', () => new THREE.MeshStandardMaterial({
    color: 0xf55a2a, roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide,
  }));
  const cordMat = propMat('airdropCordMat', () => new THREE.MeshBasicMaterial({ color: 0xdddddd }));

  // Main reinforced crate body (width 1.2m, height 0.95m, depth 1.2m)
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 1.2), crateMat);
  body.position.y = 0.475;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Corner protective bumpers
  for (const cx of [-0.6, 0.6]) {
    for (const cz of [-0.6, 0.6]) {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.98, 0.12), trimMat);
      bumper.position.set(cx, 0.475, cz);
      g.add(bumper);
    }
  }

  // Yellow hazard diagonal trim bands
  const band1 = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 0.08), hazardMat);
  band1.position.set(0, 0.55, 0.61);
  g.add(band1);
  const band2 = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 0.08), hazardMat);
  band2.position.set(0, 0.55, -0.61);
  g.add(band2);

  // Top lid assembly
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 0.95, 0);

  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 1.24), trimMat);
  lidMesh.castShadow = true;
  lidGroup.add(lidMesh);

  // Smoke flare canister mounted on lid
  const flareCan = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 10), new THREE.MeshStandardMaterial({
    color: 0xcc2222, roughness: 0.5, metalness: 0.4,
  }));
  flareCan.position.set(0.35, 0.14, 0.35);
  lidGroup.add(flareCan);

  // Glowing beacon tip and point light
  const beaconTip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  beaconTip.position.set(0.35, 0.28, 0.35);
  lidGroup.add(beaconTip);

  const beaconLight = new THREE.PointLight(0xff3b30, 0.8, 14);
  beaconLight.position.set(0.35, 0.4, 0.35);
  lidGroup.add(beaconLight);

  g.add(lidGroup);

  // Parachute assembly (canopy dome + suspension lines)
  const chuteGroup = new THREE.Group();
  chuteGroup.position.set(0, 3.8, 0);

  // Hemispherical canopy dome
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.7, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), chuteMat);
  canopy.position.y = 0;
  chuteGroup.add(canopy);

  // 6 suspension lines connecting canopy hem to crate lid corners
  const attachPoints = [
    [-0.55, 0.95, -0.55],
    [0.55, 0.95, -0.55],
    [-0.55, 0.95, 0.55],
    [0.55, 0.95, 0.55],
    [0, 0.95, -0.58],
    [0, 0.95, 0.58],
  ];

  for (let i = 0; i < attachPoints.length; i++) {
    const pt = attachPoints[i];
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(pt[0], pt[1] - 3.8, pt[2]),
      new THREE.Vector3(Math.cos((i / 6) * Math.PI * 2) * 1.65, 0, Math.sin((i / 6) * Math.PI * 2) * 1.65),
    ]);
    const line = new THREE.Line(lineGeo, cordMat);
    chuteGroup.add(line);
  }

  g.add(chuteGroup);

  g.userData.lid = lidGroup;
  g.userData.chute = chuteGroup;
  g.userData.beaconLight = beaconLight;

  return g;
}


/** Skip / dumpster with a lid that is always half open (shared cached materials). */
export function buildDumpster(rng) {
  const g = new THREE.Group();
  const body = propMat('dumpBody', () => new THREE.MeshStandardMaterial({ color: 0x3b4e44, roughness: 0.82, metalness: 0.35 }));
  const wheelMat = propMat('carRubber', () => new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.94 }));
  const box = new THREE.Mesh(propGeo('dumpBox', () => new THREE.BoxGeometry(2.3, 1.35, 1.35)), body);
  box.position.y = 0.74;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  const lid = new THREE.Mesh(propGeo('dumpLid', () => new THREE.BoxGeometry(2.34, 0.08, 1.4)), body);
  lid.position.set(0, 1.44, -0.2);
  lid.rotation.x = -0.45 - rng() * 0.3;
  g.add(lid);

  const wGeo = propGeo('dumpWheel', () => new THREE.CylinderGeometry(0.14, 0.14, 0.1, 8));
  for (const wz of [-0.55, 0.55]) {
    const wheel = new THREE.Mesh(wGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0.9, 0.14, wz);
    g.add(wheel);
  }
  return g;
}

/** Police barricade (shared cached materials). */
export function buildBarrier(rng) {
  const g = new THREE.Group();
  const wood = propMat('barrierWood', () => new THREE.MeshStandardMaterial({ color: 0x9c8252, roughness: 0.92 }));
  const stripe = propMat('barrierStripe', () => new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.88 }));

  const plank = new THREE.Mesh(propGeo('barPlank', () => new THREE.BoxGeometry(2.4, 0.34, 0.07)), wood);
  plank.position.y = 0.95;
  plank.castShadow = true;
  g.add(plank);

  const markGeo = propGeo('barMark', () => new THREE.BoxGeometry(0.34, 0.34, 0.08));
  for (const sx of [-0.7, 0.7]) {
    const mark = new THREE.Mesh(markGeo, stripe);
    mark.position.set(sx, 0.95, 0.01);
    mark.rotation.z = 0.6;
    g.add(mark);
  }

  const legGeo = propGeo('barLeg', () => new THREE.BoxGeometry(0.08, 1.2, 0.07));
  for (const sx of [-1, 1]) {
    const legA = new THREE.Mesh(legGeo, wood);
    legA.position.set(sx, 0.6, 0.24);
    legA.rotation.x = 0.28;
    g.add(legA);
    const legB = new THREE.Mesh(legGeo, wood);
    legB.position.set(sx, 0.6, -0.24);
    legB.rotation.x = -0.28;
    g.add(legB);
  }
  g.rotation.y = (rng() - 0.5) * 0.6;
  return g;
}

/** Dead tree with a couple of bare forks. */
export function buildTree(rng) {
  const g = new THREE.Group();
  const bark = propMat('bark', () => new THREE.MeshStandardMaterial({ color: 0x2b221a, roughness: 1 }));
  const h = 4.2 + rng() * 3.4;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.3, h, 7), bark);
  trunk.position.y = h / 2;
  trunk.castShadow = true;
  g.add(trunk);

  const branches = 2 + Math.floor(rng() * 3);
  for (let b = 0; b < branches; b++) {
    const bl = 1.4 + rng() * 1.8;
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.1, bl, 5), bark);
    branch.position.set(0, h * (0.55 + rng() * 0.4), 0);
    branch.rotation.z = (rng() - 0.5) * 1.5;
    branch.rotation.x = (rng() - 0.5) * 1.5;
    branch.translateY(bl / 2);
    g.add(branch);
  }
  g.rotation.y = rng() * Math.PI;
  return g;
}

// ---------------------------------------------------------------- weapons

const gunMats = {
  steel: new THREE.MeshStandardMaterial({ color: 0xffffff, map: brushedMetalTex('#737e88'), roughness: 0.34, metalness: 0.72 }),
  dark: new THREE.MeshStandardMaterial({ color: 0xffffff, map: brushedMetalTex('#394048'), roughness: 0.54, metalness: 0.5 }),
  polymer: new THREE.MeshStandardMaterial({ color: 0xffffff, map: knurledPolymerTex('#28302c'), roughness: 0.84, metalness: 0.08 }),
  glove: new THREE.MeshStandardMaterial({ color: 0xffffff, map: knurledPolymerTex('#3c3e36'), roughness: 0.92, metalness: 0.04 }),
  bore: new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 1 }),
  reticle: new THREE.MeshStandardMaterial({ color: 0xff5533, emissive: 0xff2a12, emissiveIntensity: 2.2, toneMapped: false }),
  scopeLens: new THREE.MeshStandardMaterial({ color: 0x1b3a4a, emissive: 0x3fa0c8, emissiveIntensity: 0.95, roughness: 0.1, metalness: 0.45 }),
  glow: new THREE.MeshStandardMaterial({ color: 0xb6ff74, emissive: 0x86f02a, emissiveIntensity: 1.5, roughness: 0.35, toneMapped: false }),
};

function bx(w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

function cyl(r1, r2, h, mat, x, y, z, rx = 0, ry = 0, rz = 0, seg = 12) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

// A gloved hand: palm mass, four wrapped fingers and a thumb. It is the single
// biggest thing that sells a first-person weapon.
function glovedHand(g, gripY, gripZ, side = 1, tilt = 0) {
  const M = gunMats;
  const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.052, 4, 10), M.glove);
  palm.position.set(side * 0.028, gripY + 0.008, gripZ + 0.006);
  palm.rotation.set(0.12 + tilt, 0, side * 0.14);
  g.add(palm);

  for (let f = 0; f < 4; f++) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.026, 3, 7), M.glove);
    finger.position.set(side * 0.02, gripY + 0.026 - f * 0.022, gripZ - 0.026);
    finger.rotation.set(0.35, 0, side * 0.5);
    g.add(finger);
    const knuckle = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.022, 3, 7), M.glove);
    knuckle.position.set(side * 0.006, gripY + 0.024 - f * 0.022, gripZ - 0.036);
    knuckle.rotation.set(0.5, 0, side * 1.15);
    g.add(knuckle);
  }

  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.05, 3, 8), M.glove);
  thumb.position.set(side * 0.03, gripY + 0.05, gripZ - 0.008);
  thumb.rotation.set(-0.5, 0, side * 0.35);
  g.add(thumb);

  // Sleeve cuff, so the arm does not end in mid air.
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.12, 10), M.polymer);
  cuff.position.set(side * 0.055, gripY - 0.055, gripZ + 0.075);
  cuff.rotation.set(0.5, 0, side * 0.22);
  g.add(cuff);
}

function buildPistol() {
  const M = gunMats;
  const g = new THREE.Group();

  // Slide, with a bevelled top and a separate barrel hood.
  g.add(bx(0.034, 0.038, 0.198, M.steel, 0, 0.012, -0.07));
  g.add(bx(0.026, 0.012, 0.196, M.dark, 0, 0.033, -0.07));
  g.add(bx(0.03, 0.014, 0.05, M.steel, 0, 0.03, -0.155));

  // Cocking serrations.
  for (let i = 0; i < 6; i++) {
    g.add(bx(0.0355, 0.022, 0.003, M.dark, 0, 0.012, 0.004 - i * 0.008));
  }

  // Muzzle, bore and front sight.
  g.add(cyl(0.0105, 0.0105, 0.014, M.dark, 0, 0.012, -0.174, Math.PI / 2));
  g.add(cyl(0.0075, 0.0075, 0.006, M.bore, 0, 0.012, -0.178, Math.PI / 2));
  g.add(bx(0.007, 0.011, 0.007, M.dark, 0, 0.043, -0.155));
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 6), M.glow);
  dot.position.set(0, 0.048, -0.155);
  g.add(dot);

  // Rear sight notch.
  g.add(bx(0.008, 0.01, 0.008, M.dark, -0.011, 0.043, 0.012));
  g.add(bx(0.008, 0.01, 0.008, M.dark, 0.011, 0.043, 0.012));

  // Frame, trigger guard, trigger, hammer.
  g.add(bx(0.03, 0.026, 0.12, M.dark, 0, -0.014, -0.03));
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 6, 14, Math.PI * 1.25), M.dark);
  guard.position.set(0, -0.04, -0.03);
  guard.rotation.set(Math.PI / 2, 0, Math.PI * 0.9);
  g.add(guard);
  g.add(bx(0.007, 0.022, 0.006, M.steel, 0, -0.04, -0.028, 0.18));
  g.add(bx(0.011, 0.017, 0.012, M.steel, 0, 0.02, 0.045, -0.35));

  // Grip: raked back, with side panels and a magwell base.
  g.add(bx(0.031, 0.1, 0.042, M.polymer, 0, -0.078, 0.032, -0.17));
  g.add(bx(0.033, 0.092, 0.03, M.polymer, 0, -0.08, 0.03, -0.17));
  g.add(bx(0.036, 0.012, 0.05, M.dark, 0, -0.128, 0.045, -0.17));

  glovedHand(g, -0.08, 0.03, 1, 0);

  g.userData.muzzle = new THREE.Vector3(0, 0.012, -0.2);
  return g;
}

function buildSmg() {
  const M = gunMats;
  const g = new THREE.Group();

  // Receiver with a tapered top cover.
  g.add(bx(0.052, 0.075, 0.3, M.steel, 0, 0.005, -0.08));
  g.add(bx(0.044, 0.026, 0.3, M.dark, 0, 0.05, -0.08));
  g.add(bx(0.05, 0.03, 0.1, M.polymer, 0, -0.03, 0.04));

  // Barrel shroud with vent slots.
  g.add(cyl(0.019, 0.019, 0.16, M.steel, 0, 0.012, -0.28, Math.PI / 2, 0, 0, 14));
  for (let i = 0; i < 5; i++) {
    g.add(bx(0.042, 0.008, 0.016, M.dark, 0, 0.012, -0.24 - i * 0.026));
  }
  g.add(cyl(0.008, 0.008, 0.02, M.bore, 0, 0.012, -0.36, Math.PI / 2));

  // Red-dot optic.
  g.add(bx(0.03, 0.03, 0.07, M.dark, 0, 0.078, -0.1));
  g.add(bx(0.026, 0.026, 0.006, M.steel, 0, 0.08, -0.135));
  const reticle = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), M.reticle);
  reticle.position.set(0, 0.08, -0.128);
  g.add(reticle);

  // Magazine, forward grip, stock.
  g.add(bx(0.036, 0.16, 0.054, M.polymer, 0, -0.11, -0.06));
  g.add(bx(0.026, 0.1, 0.03, M.polymer, 0, -0.07, -0.22, 0.25));
  g.add(bx(0.03, 0.05, 0.14, M.polymer, 0, 0.0, 0.16));
  g.add(bx(0.036, 0.062, 0.05, M.polymer, 0, -0.028, 0.06, -0.15));

  glovedHand(g, -0.03, 0.055, 1, 0);

  g.userData.muzzle = new THREE.Vector3(0, 0.012, -0.37);
  return g;
}

function buildShotgun() {
  const M = gunMats;
  const g = new THREE.Group();

  // Receiver and long barrel.
  g.add(bx(0.06, 0.085, 0.26, M.dark, 0, 0.005, -0.06));
  g.add(cyl(0.017, 0.017, 0.5, M.steel, 0, 0.026, -0.42, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.022, 0.022, 0.3, M.dark, 0, -0.006, -0.32, Math.PI / 2, 0, 0, 12));

  // Pump with grooves.
  g.add(bx(0.062, 0.06, 0.14, M.polymer, 0, -0.01, -0.28));
  for (let i = 0; i < 4; i++) {
    g.add(bx(0.064, 0.05, 0.006, M.dark, 0, -0.01, -0.235 - i * 0.022));
  }

  // Bead sight and shell tube cap.
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 6), M.glow);
  bead.position.set(0, 0.045, -0.62);
  g.add(bead);
  g.add(cyl(0.02, 0.02, 0.02, M.steel, 0, 0.026, -0.665, Math.PI / 2));

  // Stock and grip.
  g.add(bx(0.048, 0.09, 0.2, M.polymer, 0, -0.005, 0.16, 0.06));
  g.add(bx(0.05, 0.12, 0.03, M.polymer, 0, -0.02, 0.26, 0.06));
  g.add(bx(0.038, 0.07, 0.05, M.polymer, 0, -0.05, 0.03, -0.2));
  g.add(bx(0.05, 0.05, 0.12, M.dark, 0, -0.05, -0.14));

  glovedHand(g, -0.05, 0.04, 1, 0);

  g.userData.muzzle = new THREE.Vector3(0, 0.026, -0.68);
  return g;
}

function buildRifle() {
  const M = gunMats;
  const g = new THREE.Group();

  // Receiver with a flat top rail.
  g.add(bx(0.05, 0.072, 0.36, M.steel, 0, 0.006, -0.1));
  g.add(bx(0.044, 0.016, 0.36, M.dark, 0, 0.049, -0.1));
  for (let i = 0; i < 7; i++) {
    g.add(bx(0.046, 0.008, 0.004, M.steel, 0, 0.057, -0.24 + i * 0.026));
  }

  // Barrel, muzzle brake and handguard venting.
  g.add(cyl(0.0125, 0.0125, 0.42, M.steel, 0, 0.012, -0.48, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.026, 0.024, 0.2, M.polymer, 0, 0.012, -0.36, Math.PI / 2, 0, 0, 12));
  for (let i = 0; i < 5; i++) {
    g.add(cyl(0.0275, 0.0275, 0.008, M.dark, 0, 0.012, -0.29 - i * 0.036, Math.PI / 2, 0, 0, 12));
  }
  g.add(cyl(0.021, 0.019, 0.07, M.dark, 0, 0.012, -0.71, Math.PI / 2, 0, 0, 12));
  g.add(cyl(0.008, 0.008, 0.012, M.bore, 0, 0.012, -0.748, Math.PI / 2));

  // Scope: tube, both bells, mounts, glowing glass.
  g.add(bx(0.022, 0.026, 0.05, M.dark, 0, 0.082, -0.16));
  g.add(bx(0.022, 0.026, 0.05, M.dark, 0, 0.082, -0.05));
  g.add(cyl(0.021, 0.021, 0.19, M.dark, 0, 0.104, -0.105, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.029, 0.023, 0.05, M.steel, 0, 0.104, -0.215, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.026, 0.023, 0.04, M.steel, 0, 0.104, 0.005, Math.PI / 2, 0, 0, 14));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16), M.scopeLens);
  lens.position.set(0, 0.104, -0.241);
  lens.rotation.y = Math.PI;
  g.add(lens);
  g.add(cyl(0.011, 0.011, 0.022, M.steel, 0, 0.128, -0.1));

  // Magazine, pistol grip, trigger, stock and cheek riser.
  g.add(bx(0.036, 0.15, 0.06, M.polymer, 0, -0.11, -0.06, 0.1));
  g.add(bx(0.034, 0.1, 0.048, M.polymer, 0, -0.08, 0.055, -0.22));
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 14, Math.PI * 1.3), M.dark);
  guard.position.set(0, -0.045, 0.008);
  guard.rotation.set(Math.PI / 2, 0, Math.PI * 0.92);
  g.add(guard);
  g.add(bx(0.007, 0.02, 0.006, M.steel, 0, -0.045, 0.005, 0.2));
  g.add(bx(0.036, 0.062, 0.2, M.polymer, 0, 0.0, 0.2, 0.04));
  g.add(bx(0.03, 0.03, 0.16, M.polymer, 0, 0.038, 0.2));
  g.add(bx(0.044, 0.1, 0.026, M.dark, 0, -0.01, 0.3));

  // Folded bipod under the handguard.
  for (const s of [-1, 1]) {
    g.add(bx(0.008, 0.008, 0.14, M.steel, s * 0.018, -0.026, -0.34, 0.3, s * 0.12));
  }

  glovedHand(g, -0.075, 0.075, 1, 0);
  const support = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.16, 4, 10), M.glove);
  support.position.set(-0.03, -0.055, -0.34);
  support.rotation.set(0.35, 0, -0.5);
  g.add(support);

  g.userData.muzzle = new THREE.Vector3(0, 0.012, -0.755);
  return g;
}

function buildLurker() {
  const g = new THREE.Group();
  const torsoMat = propMat('lurkerTorso', () => new THREE.MeshStandardMaterial({ color: 0x4f4742, roughness: 0.9, metalness: 0.04 }));
  const headMat = propMat('lurkerHead', () => new THREE.MeshStandardMaterial({ color: 0x62564d, roughness: 0.86 }));
  const eyeMat = propMat('lurkerEye', () => new THREE.MeshStandardMaterial({ color: 0xffb04d, emissive: 0xffb04d, emissiveIntensity: 4.5, toneMapped: false }));
  const armMat = propMat('lurkerArm', () => new THREE.MeshStandardMaterial({ color: 0x5c5048, roughness: 0.88 }));
  const legMat = propMat('lurkerLeg', () => new THREE.MeshStandardMaterial({ color: 0x302b27, roughness: 0.94 }));
  const cloakMat = propMat('lurkerCloak', () => new THREE.MeshStandardMaterial({ color: 0x262320, roughness: 0.98, side: THREE.DoubleSide }));
  const jawMat = propMat('lurkerJaw', () => new THREE.MeshStandardMaterial({ color: 0x3e3531, roughness: 0.9 }));

  const torso = new THREE.Mesh(propGeo('lurkerTorsoG', () => new THREE.CapsuleGeometry(0.13, 0.42, 5, 10)), torsoMat);
  torso.position.y = 0.5;
  torso.rotation.x = 0.18;
  g.add(torso);

  const head = new THREE.Mesh(propGeo('lurkerHeadG', () => new THREE.SphereGeometry(0.11, 10, 8)), headMat);
  head.position.set(0, 0.74, -0.04);
  head.scale.set(1, 0.82, 0.9);
  g.add(head);

  const eye = new THREE.Mesh(propGeo('lurkerEyeG', () => new THREE.SphereGeometry(0.028, 6, 5)), eyeMat);
  eye.position.set(0, 0.7, 0.06);
  g.add(eye);

  const upperArmG = propGeo('lurkerUAG', () => new THREE.CapsuleGeometry(0.04, 0.26, 3, 7));
  const foreArmG = propGeo('lurkerFAG', () => new THREE.CapsuleGeometry(0.032, 0.26, 3, 7));
  const handG = propGeo('lurkerHandG', () => new THREE.CapsuleGeometry(0.028, 0.06, 3, 5));
  const arm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.16, 0.56, 0);
    g.add(shoulder);
    const upper = new THREE.Mesh(upperArmG, armMat);
    upper.position.set(0, -0.16, 0);
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.34, 0);
    shoulder.userData.elbow = elbow;
    shoulder.add(elbow);
    const fore = new THREE.Mesh(foreArmG, armMat);
    fore.position.set(0, -0.13, 0);
    elbow.add(fore);
    const hand = new THREE.Mesh(handG, armMat);
    hand.position.set(0, -0.3, 0.04);
    elbow.add(hand);
    shoulder.userData.elbow = elbow;
    shoulder.userData.hand = hand;
    return shoulder;
  };
  const armL = arm(-1);
  const armR = arm(1);
  g.add(armL, armR);

  const thighG = propGeo('lurkerThG', () => new THREE.CapsuleGeometry(0.05, 0.18, 3, 7));
  const shinG = propGeo('lurkerShG', () => new THREE.CapsuleGeometry(0.04, 0.18, 3, 7));
  const footG = propGeo('lurkerFtG', () => new THREE.BoxGeometry(0.08, 0.05, 0.16));
  const leg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, 0.18, 0);
    g.add(hip);
    const thigh = new THREE.Mesh(thighG, legMat);
    thigh.position.set(0, -0.1, 0);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.26, 0);
    hip.userData.knee = knee;
    hip.add(knee);
    const shin = new THREE.Mesh(shinG, legMat);
    shin.position.set(0, -0.1, 0);
    knee.add(shin);
    const foot = new THREE.Mesh(footG, legMat);
    foot.position.set(0, -0.26, 0.03);
    knee.add(foot);
    hip.userData.foot = foot;
    return hip;
  };
  const legL = leg(-1);
  const legR = leg(1);
  g.add(legL, legR);

  const cloak = new THREE.Mesh(propGeo('lurkerCloakG', () => new THREE.CylinderGeometry(0.18, 0.32, 0.5, 10, 1, true)), cloakMat);
  cloak.position.y = 0.4;
  cloak.rotation.x = 0.35;
  g.add(cloak);

  const jaw = new THREE.Mesh(propGeo('lurkerJawG', () => new THREE.BoxGeometry(0.08, 0.035, 0.09)), jawMat);
  jaw.position.set(0, 0.67, 0.05);
  jaw.rotation.x = 0.2;
  g.add(jaw);

  g.userData.rig = {
    armL: { shoulder: armL, elbow: armL.userData.elbow, hand: armL.userData.hand },
    armR: { shoulder: armR, elbow: armR.userData.elbow, hand: armR.userData.hand },
    legL: { hip: legL, knee: legL.userData.knee, foot: legL.userData.foot },
    legR: { hip: legR, knee: legR.userData.knee, foot: legR.userData.foot },
  };
  g.userData.jaw = jaw;
  g.userData.muzzle = new THREE.Vector3(0, 0.7, -0.18);
  return g;
}

function buildLurkerModel(def) {
  const g = buildLurker();
  const scale = def.scale || 0.86;
  g.scale.setScalar(scale);

  // Lurkers keep head, torso, and limb hit volumes cleanly separated.
  const head = g.children.find((c) => c.position.y > 0.7 && c.geometry && c.geometry.type === 'SphereGeometry');
  const body = g.children.find((c) => c.geometry && c.geometry.type === 'CapsuleGeometry' && c.position.y < 0.6);
  const hitMeshes = [];
  if (head) {
    head.userData.part = 'head';
    hitMeshes.push(head);
  }
  if (body) {
    body.userData.part = 'upperTorso';
    hitMeshes.push(body);
  }
  const rig = g.userData.rig || {};
  for (const limbRoot of [rig.armL?.shoulder, rig.armR?.shoulder, rig.legL?.hip, rig.legR?.hip]) {
    if (!limbRoot) continue;
    limbRoot.traverse((child) => {
      if (child.isMesh) {
        child.userData.part = 'limb';
        hitMeshes.push(child);
      }
    });
  }

  // Minimal rig so the animator can still read a neck and hips from the lurker.
  const hips = new THREE.Group();
  hips.position.y = 0.18;
  g.add(hips);
  const neck = new THREE.Group();
  neck.position.set(0, 0.56, 0);
  hips.add(neck);

  const limbs = g.userData.rig || {};
  return {
    group: g,
    rig: {
      hips,
      torso: body || g,
      neck,
      head: head || g,
      jaw: g.userData.jaw || null,
      armL: limbs.armL || { shoulder: new THREE.Group(), elbow: new THREE.Group(), hand: new THREE.Group() },
      armR: limbs.armR || { shoulder: new THREE.Group(), elbow: new THREE.Group(), hand: new THREE.Group() },
      legL: limbs.legL || { hip: new THREE.Group(), knee: new THREE.Group(), foot: new THREE.Group() },
      legR: limbs.legR || { hip: new THREE.Group(), knee: new THREE.Group(), foot: new THREE.Group() },
    },
    hitMeshes,
    detail: [],
  };
}

function buildLmg() {
  const M = gunMats;
  const g = new THREE.Group();

  // Boxy receiver and top cover with a carry handle.
  g.add(bx(0.075, 0.095, 0.34, M.dark, 0, 0.005, -0.06));
  g.add(bx(0.06, 0.03, 0.3, M.steel, 0, 0.068, -0.06));
  for (const s of [-1, 1]) {
    g.add(bx(0.01, 0.03, 0.02, M.steel, s * 0.03, 0.092, -0.1));
  }
  g.add(bx(0.05, 0.012, 0.02, M.steel, 0, 0.108, -0.1));

  // Barrel shroud with cooling slots and a heavy flash hider.
  g.add(cyl(0.028, 0.028, 0.3, M.polymer, 0, 0.02, -0.34, Math.PI / 2, 0, 0, 14));
  for (let i = 0; i < 4; i++) {
    g.add(bx(0.058, 0.014, 0.022, M.dark, 0, 0.02, -0.26 - i * 0.06));
  }
  g.add(cyl(0.017, 0.017, 0.14, M.steel, 0, 0.02, -0.55, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.026, 0.022, 0.06, M.dark, 0, 0.02, -0.62, Math.PI / 2, 0, 0, 12));
  g.add(cyl(0.009, 0.009, 0.012, M.bore, 0, 0.02, -0.648, Math.PI / 2));

  // Ammo drum: a cylinder lying across the receiver.
  g.add(cyl(0.105, 0.105, 0.075, M.polymer, 0, -0.1, -0.05, 0, 0, Math.PI / 2, 18));
  g.add(cyl(0.108, 0.108, 0.012, M.steel, 0.04, -0.1, -0.05, 0, 0, Math.PI / 2, 18));

  // Bipod, angled out and planted, plus the sling loops.
  for (const s of [-1, 1]) {
    g.add(bx(0.008, 0.1, 0.008, M.steel, s * 0.05, -0.075, -0.4, 0, 0, s * 0.45));
  }
  g.add(bx(0.012, 0.012, 0.03, M.dark, -0.075, 0.0, -0.02));

  // Grip, trigger, stock.
  g.add(bx(0.036, 0.11, 0.052, M.polymer, 0, -0.085, 0.075, -0.2));
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 6, 14, Math.PI * 1.3), M.dark);
  guard.position.set(0, -0.045, 0.03);
  guard.rotation.set(Math.PI / 2, 0, Math.PI * 0.92);
  g.add(guard);
  g.add(bx(0.04, 0.07, 0.2, M.polymer, 0, -0.005, 0.24, 0.05));
  g.add(bx(0.05, 0.11, 0.028, M.dark, 0, -0.02, 0.34, 0.05));

  glovedHand(g, -0.08, 0.09, 1, 0);

  g.userData.muzzle = new THREE.Vector3(0, 0.02, -0.655);
  return g;
}

/**
 * Left hand melee weapon. Built around the wrist origin, blade forward on -Z,
 * so the viewmodel can bob it with the same root transform as the firearm.
 */
export function buildMelee(kind = 'machete') {
  const M = gunMats;
  const g = new THREE.Group();

  // Forearm + sleeve, entering from the lower left of frame.
  const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.22, 4, 10), M.glove);
  forearm.position.set(0.02, -0.05, 0.17);
  forearm.rotation.x = 0.5;
  g.add(forearm);

  // Glove: palm, wrapped fingers, thumb.
  const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.06, 4, 10), M.glove);
  palm.position.set(0, 0, 0.02);
  palm.rotation.set(0.1, 0, 0.2);
  g.add(palm);
  for (let f = 0; f < 4; f++) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.03, 3, 7), M.glove);
    finger.position.set(-0.012, 0.026 - f * 0.019, -0.012);
    finger.rotation.set(1.35, 0, 0.1);
    g.add(finger);
  }

  // Handle with grip rings, guard and pommel.
  const handleMat = kind === 'bat' ? M.steel : M.polymer;
  g.add(cyl(0.017, 0.017, 0.14, handleMat, 0, 0, 0.03, Math.PI / 2, 0, 0, 10));
  for (let i = 0; i < 5; i++) {
    g.add(cyl(0.019, 0.019, 0.006, M.dark, 0, 0, -0.02 + i * 0.024, Math.PI / 2, 0, 0, 10));
  }
  const wearMeshes = [];
  const bloodEdgeMat = new THREE.MeshStandardMaterial({ color: 0x6e0b10, roughness: 0.35, transparent: true, opacity: 0.0 });
  const scuffMat = new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.9, transparent: true, opacity: 0.0 });

  if (kind === 'knife') {
    // Short, thin, taped: visibly a worse tool than the machete.
    g.add(bx(0.05, 0.014, 0.012, M.dark, 0, 0, -0.04));
    g.add(bx(0.009, 0.036, 0.24, M.steel, 0, -0.003, -0.16));
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 4), M.steel);
    tip.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    tip.position.set(0, -0.003, -0.315);
    tip.scale.set(0.4, 1, 1);
    g.add(tip);
    g.add(bx(0.015, 0.015, 0.06, M.polymer, 0, 0.018, -0.07));
    const blood = bx(0.011, 0.02, 0.22, bloodEdgeMat, 0, -0.01, -0.17);
    const scuff = bx(0.012, 0.008, 0.14, scuffMat, 0, 0.006, -0.18);
    g.add(blood, scuff);
    wearMeshes.push(blood, scuff);
  } else if (kind === 'bat') {
    // Aluminium bat: thick barrel, taped grip, dented end cap.
    g.add(cyl(0.026, 0.038, 0.52, M.steel, 0, 0, -0.29, Math.PI / 2, 0, 0, 14));
    g.add(cyl(0.04, 0.04, 0.03, M.dark, 0, 0, -0.55, Math.PI / 2, 0, 0, 14));
    for (let i = 0; i < 3; i++) {
      g.add(cyl(0.03, 0.03, 0.018, M.polymer, 0, 0, -0.09 - i * 0.03, Math.PI / 2, 0, 0, 12));
    }
    const blood = cyl(0.039, 0.039, 0.18, bloodEdgeMat, 0, 0, -0.44, Math.PI / 2, 0, 0, 12);
    const scuff = cyl(0.0395, 0.0395, 0.06, scuffMat, 0, 0, -0.38, Math.PI / 2, 0, 0, 10);
    g.add(blood, scuff);
    wearMeshes.push(blood, scuff);
  } else {
    // Machete: guard, wide spine, tapered point.
    g.add(bx(0.075, 0.016, 0.014, M.steel, 0, 0, -0.045));
    const blade = bx(0.012, 0.062, 0.4, M.steel, 0, -0.004, -0.25);
    g.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.031, 0.12, 4), M.steel);
    tip.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    tip.position.set(0, -0.004, -0.51);
    tip.scale.set(0.4, 1, 1);
    g.add(tip);
    // Blood build-up and blunt wear scratches reflect blade durability.
    const blood = bx(0.014, 0.026, 0.34, bloodEdgeMat, 0, -0.018, -0.24);
    const scuff = bx(0.015, 0.01, 0.2, scuffMat, 0, 0.01, -0.26);
    g.add(blood, scuff);
    wearMeshes.push(blood, scuff);
    g.add(bx(0.016, 0.016, 0.1, M.polymer, 0, 0.026, -0.11));
  }
  g.userData.updateWear = (ratio = 0) => {
    const r = Math.max(0, Math.min(1, ratio));
    bloodEdgeMat.opacity = r * 0.92;
    scuffMat.opacity = r > 0.25 ? ((r - 0.25) / 0.75) * 0.85 : 0;
  };

  return g;
}

/** First-person weapon, pointing down -Z. */
export function buildGun(kind) {
  if (kind === 'smg') return buildSmg();
  if (kind === 'shotgun') return buildShotgun();
  if (kind === 'rifle') return buildRifle();
  if (kind === 'lmg') return buildLmg();
  return buildPistol();
}

/** Shared instance geometry for the many small props. */
export const PROP_GEO = {
  crate: new THREE.BoxGeometry(1, 1, 1),
  barrel: new THREE.CylinderGeometry(0.4, 0.4, 1.1, 12),
  sandbag: new THREE.BoxGeometry(0.8, 0.32, 0.45),
  barrier: new THREE.BoxGeometry(2.4, 0.95, 0.4),
  milCrate: new THREE.BoxGeometry(1.3, 0.65, 0.85),
  biohazardBarrel: new THREE.CylinderGeometry(0.42, 0.42, 1.15, 12),
  puddle: new THREE.CircleGeometry(1.4, 16),
  manhole: new THREE.CylinderGeometry(0.52, 0.52, 0.04, 16),
  debris: new THREE.DodecahedronGeometry(0.42, 0),
};

// Textured procedural prop materials (zero extra draw calls!)
function woodCrateTex() {
  return cached('propWoodCrate', () => canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#755636';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 22) {
      ctx.fillStyle = y % 44 === 0 ? 'rgba(0,0,0,0.14)' : 'rgba(255,220,170,0.08)';
      ctx.fillRect(0, y, s, 20);
      ctx.fillStyle = '#2d1e10';
      ctx.fillRect(0, y + 20, s, 2);
    }
    ctx.strokeStyle = '#3d2a16';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, s - 10, s - 10);
    ctx.beginPath();
    ctx.moveTo(8, 8); ctx.lineTo(s - 8, s - 8);
    ctx.moveTo(s - 8, 8); ctx.lineTo(8, s - 8);
    ctx.stroke();
    ctx.fillStyle = '#d8d2bc';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SUPPLY', s / 2, s / 2 + 5);
  }));
}

function barrelTex(baseHex, stripeHex, label) {
  return cached(`propBarrel_${baseHex}_${label}`, () => canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, s, s);
    // Horizontal steel drum ribs
    for (const y of [22, 64, 106]) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(0, y - 3, s, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(0, y, s, 4);
    }
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 42, s, 20);
    ctx.fillStyle = '#111416';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, s / 2, 56);
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = 'rgba(30,18,12,0.16)';
      ctx.fillRect(Math.random() * s, Math.random() * s, 4 + Math.random() * 8, 2 + Math.random() * 5);
    }
  }));
}

function barrierTex() {
  return cached('propBarrier', () => canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#8b908e';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 240; i++) {
      const v = 100 + Math.random() * 60;
      ctx.fillStyle = `rgba(${v},${v},${v},0.18)`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3);
    }
    // Bold yellow/black diagonal hazard chevron band along top edge
    ctx.fillStyle = '#f2b824';
    ctx.fillRect(0, 8, s, 24);
    ctx.fillStyle = '#1a1c1e';
    for (let x = -24; x < s + 24; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 8); ctx.lineTo(x + 12, 8); ctx.lineTo(x, 32); ctx.lineTo(x - 12, 32);
      ctx.closePath(); ctx.fill();
    }
  }));
}

function sandbagTex() {
  return cached('propSandbag', () => canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#a89670';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(55,44,26,0.28)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 6) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
    }
    ctx.strokeStyle = '#5a4a30';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, s - 8, s - 8);
  }));
}

function milCrateTex() {
  return cached('propMilCrate', () => canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#475c40';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#253122';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, s - 8, s - 8);
    ctx.fillStyle = '#1e261c';
    ctx.fillRect(28, 16, 12, 20);
    ctx.fillRect(s - 40, 16, 12, 20);
    ctx.fillStyle = '#e6ebd4';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AMMO', s / 2, s / 2 + 12);
  }));
}

function manholeTex() {
  return cached('propManhole', () => canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#33383c';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#181b1e';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(s / 2, s / 2, 56, 0, 6.3); ctx.stroke();
    ctx.beginPath(); ctx.arc(s / 2, s / 2, 36, 0, 6.3); ctx.stroke();
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(s / 2, s / 2);
      ctx.lineTo(s / 2 + Math.cos(ang) * 56, s / 2 + Math.sin(ang) * 56);
      ctx.stroke();
    }
  }));
}

export const PROP_MAT = {
  crate: new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodCrateTex(), roughness: 0.88 }),
  barrel: new THREE.MeshStandardMaterial({ color: 0xffffff, map: barrelTex('#3c5e48', '#d94c2e', 'FUEL'), roughness: 0.58, metalness: 0.45 }),
  sandbag: new THREE.MeshStandardMaterial({ color: 0xffffff, map: sandbagTex(), roughness: 0.96 }),
  barrier: new THREE.MeshStandardMaterial({ color: 0xffffff, map: barrierTex(), roughness: 0.88 }),
  milCrate: new THREE.MeshStandardMaterial({ color: 0xffffff, map: milCrateTex(), roughness: 0.72, metalness: 0.35 }),
  biohazardBarrel: new THREE.MeshStandardMaterial({ color: 0xffffff, map: barrelTex('#d9a42a', '#24241e', 'BIO'), roughness: 0.55, metalness: 0.35 }),
  puddle: new THREE.MeshStandardMaterial({ color: 0x203242, roughness: 0.1, metalness: 0.88, depthWrite: false }),
  manhole: new THREE.MeshStandardMaterial({ color: 0xffffff, map: manholeTex(), roughness: 0.74, metalness: 0.65 }),
  debris: new THREE.MeshStandardMaterial({ color: 0x5c6266, roughness: 0.95 }),
};
