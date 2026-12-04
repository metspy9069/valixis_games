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

// Necrotic skin: bruised base, veins, and dark open wounds.
export function skinTexture(hex) {
  return cached(`skin${hex}`, () => canvasTexture(256, (ctx, s) => {
    const c = new THREE.Color(hex);
    ctx.fillStyle = `rgb(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0})`;
    ctx.fillRect(0, 0, s, s);

    for (let i = 0; i < 900; i++) {
      const a = 0.04 + Math.random() * 0.12;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(30,18,16,${a})` : `rgba(190,190,160,${a * 0.7})`;
      const w = 2 + Math.random() * 9;
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s, w, w * (0.5 + Math.random()), Math.random() * 3, 0, 6.3);
      ctx.fill();
    }
    // Veins.
    for (let v = 0; v < 26; v++) {
      ctx.strokeStyle = `rgba(46,20,40,${0.18 + Math.random() * 0.25})`;
      ctx.lineWidth = 0.6 + Math.random();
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
    // Wounds.
    for (let w = 0; w < 7; w++) {
      ctx.fillStyle = `rgba(58,8,10,${0.55 + Math.random() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s, 3 + Math.random() * 9, 2 + Math.random() * 6, Math.random() * 3, 0, 6.3);
      ctx.fill();
    }
  }));
}

// Torn fabric: weave plus stains and holes.
export function clothTexture(hex) {
  return cached(`cloth${hex}`, () => canvasTexture(128, (ctx, s) => {
    const c = new THREE.Color(hex);
    ctx.fillStyle = `rgb(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0})`;
    ctx.fillRect(0, 0, s, s);
    ctx.globalAlpha = 0.16;
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = i % 2 ? '#000' : '#fff';
      ctx.fillRect(Math.random() * s, Math.random() * s, 1, 1 + Math.random() * 3);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(28,14,10,${0.25 + Math.random() * 0.35})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s, 3 + Math.random() * 12, 2 + Math.random() * 9, Math.random() * 3, 0, 6.3);
      ctx.fill();
    }
  }));
}

// Soft radial falloff, used for every additive glow in the game.
export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  return cached(`radial${inner}${outer}`, () => canvasTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.45, inner.replace(/[\d.]+\)$/, '0.35)'));
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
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
    shoulder: new THREE.SphereGeometry(thin ? 0.075 : heavy ? 0.125 : 0.093, 10, 8),
    upperArm: new THREE.CapsuleGeometry(thin ? 0.048 : heavy ? 0.082 : 0.06, thin ? 0.24 : 0.20, 3, 8),
    foreArm: new THREE.CapsuleGeometry(thin ? 0.042 : heavy ? 0.072 : 0.052, thin ? 0.22 : 0.18, 3, 8),
    hand: new THREE.CapsuleGeometry(0.045, 0.07, 3, 7),
    thigh: new THREE.CapsuleGeometry(thin ? 0.062 : heavy ? 0.105 : 0.077, thin ? 0.26 : 0.21, 3, 8),
    shin: new THREE.CapsuleGeometry(thin ? 0.05 : heavy ? 0.09 : 0.062, thin ? 0.25 : 0.21, 3, 8),
    foot: new THREE.BoxGeometry(0.12, 0.075, 0.26).translate(0, 0, 0.05),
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
    // One shared plate material: a fresh MeshStandardMaterial per brute leaked
    // a material every time a heavy spawned during a long run.
    const plate = part(g.plate, plateMat, 0, 0.52, 0.13);
    plate.rotation.x = 0.1;
    hips.add(plate);
    const strap = part(g.bandage, M.bandage, 0, 0.52, 0.19);
    strap.rotation.z = 0.24;
    hips.add(strap);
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

  // Sunken sockets + burning pupils.
  const socketL = part(g.socket, M.socket, -0.062, 0.205, 0.112);
  const socketR = socketL.clone();
  socketR.position.x = 0.062;
  neck.add(socketL, socketR);
  neck.add(part(g.eye, eyeMat, -0.062, 0.205, 0.128));
  neck.add(part(g.eye, eyeMat, 0.062, 0.205, 0.128));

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
      // Flank sacs: the silhouette that separates a bloater from a brute.
      for (const s of [-1, 1]) {
        const side = part(g.sac, M.acid, s * 0.21, 0.18, -0.01);
        side.scale.set(0.85, 1.25, 0.85);
        side.userData.part = 'lowerTorso';
        hips.add(side);
        extraHits.push(side);
      }
    }
    const drool = part(g.tongue, M.acid, 0, 0.045, 0.125);
    drool.scale.set(0.8, 1.5, 0.8);
    jaw.add(drool);
    detail.push(drool);
  }

  // Arms: shoulder -> elbow -> hand.
  const arm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.28, 0.56, 0);
    hips.add(shoulder);
    shoulder.add(part(g.shoulder, clothMat, 0, 0, 0));
    const upper = part(g.upperArm, skinMat, 0, -0.2, 0, { castShadow: true });
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.4, 0);
    shoulder.add(elbow);
    const fore = part(g.foreArm, skinMat, 0, -0.18, 0);
    elbow.add(fore);
    const hand = part(g.hand, skinMat, 0, -0.39, 0.015);
    elbow.add(hand);
    // Fingers and a thumb, parented to the hand so the distance LOD drops
    // them together with it.
    for (let f = 0; f < 4; f++) {
      const finger = part(g.finger, skinMat, -0.021 + f * 0.014, -0.046, 0.014);
      finger.rotation.x = 0.4;
      hand.add(finger);
    }
    const thumb = part(g.finger, skinMat, 0.03, -0.014, 0.004);
    thumb.rotation.z = -0.85;
    hand.add(thumb);
    return { shoulder, elbow, hand, upper, fore };
  };
  const armL = arm(-1);
  const armR = arm(1);

  // Legs: hip -> knee -> foot.
  const leg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.14, 0.02, 0);
    hips.add(hip);
    const thigh = part(g.thigh, pantsMat, 0, -0.23, 0, { castShadow: true });
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.45, 0);
    hip.add(knee);
    const shin = part(g.shin, pantsMat, 0, -0.22, 0);
    knee.add(shin);
    const foot = part(g.foot, skinMat, 0, -0.45, 0);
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
    detail: [brow, nose, jaw, socketL, socketR, ...detail, armL.hand, armR.hand],
  };
}

// ---------------------------------------------------------------- props

const propCache = new Map();

function propMat(key, make) {
  if (!propCache.has(key)) propCache.set(key, make());
  return propCache.get(key);
}

/**
 * Street wreck: sedan, van or pickup, long axis on X. Three silhouettes keep
 * the roads from reading as the same car cloned twelve times, and the trim
 * (chrome, rust, plates, mirrors) is what makes them look abandoned rather
 * than freshly modelled.
 */
export function buildCar(rng, colors = [0x4a2b2b, 0x2c3a44, 0x3b3b30, 0x40323f, 0x51402f, 0x2b3a35]) {
  const color = colors[Math.floor(rng() * colors.length)];
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.35 });
  const paintDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color).multiplyScalar(0.52), roughness: 0.85, metalness: 0.2,
  });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a1218, roughness: 0.14, metalness: 0.7 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.95 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0x98a2a8, roughness: 0.34, metalness: 0.85 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x6b3a22, roughness: 1, metalness: 0.05 });
  const headlightMat = propMat('headlight', () => new THREE.MeshStandardMaterial({
    color: 0xfff3d0, emissive: 0xffd9a0, emissiveIntensity: 0.6, roughness: 0.3,
  }));
  const taillightMat = propMat('taillight', () => new THREE.MeshStandardMaterial({
    color: 0x5a0d0d, emissive: 0x8a1010, emissiveIntensity: 0.45, roughness: 0.4,
  }));

  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.26, 16);
  const hubGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.27, 12);
  const wheel = (wx, wz) => {
    const tyre = new THREE.Mesh(wheelGeo, rubber);
    tyre.rotation.x = Math.PI / 2;
    tyre.position.set(wx, 0.42, wz);
    tyre.castShadow = true;
    g.add(tyre);
    const hub = new THREE.Mesh(hubGeo, chrome);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(wx, 0.42, wz);
    g.add(hub);
  };

  const lights = (frontX, backX, y, spread = 0.64) => {
    for (const wz of [-spread, spread]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.15, 0.3), headlightMat);
      head.position.set(frontX, y, wz);
      g.add(head);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.26), taillightMat);
      tail.position.set(backX, y + 0.03, wz);
      g.add(tail);
    }
  };

  // Rust blooms sit low on the doors, where water actually collects.
  const rustPatches = (len, y, side) => {
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.18 + rng() * 0.4, 0.08 + rng() * 0.16, 0.015), rust);
      p.position.set((rng() - 0.5) * len, y - 0.1 + rng() * 0.18, side);
      g.add(p);
    }
  };

  const roll = rng();
  const van = roll > 0.74;
  const pickup = roll > 0.5 && roll <= 0.74;

  if (van) {
    // Box van: tall slab sides, a raked windscreen and a roof rack.
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.55, 2.0), paint);
    body.position.y = 1.06;
    body.castShadow = true;
    g.add(body);
    const roofRail = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.09, 0.09), paintDark);
    roofRail.position.set(-0.5, 2.2, 0.85);
    g.add(roofRail);
    const roofRail2 = roofRail.clone();
    roofRail2.position.z = -0.85;
    g.add(roofRail2);
    const windscreen = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 1.78), glass);
    windscreen.position.set(2.14, 1.62, 0);
    windscreen.rotation.z = -0.22;
    g.add(windscreen);
    for (const wz of [-0.94, 0.94]) {
      const window = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.03), glass);
      window.position.set(0.55, 1.58, wz);
      g.add(window);
      const doorLine = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.1, 0.02), paintDark);
      doorLine.position.set(0.4, 0.95, wz);
      g.add(doorLine);
      rustPatches(3.4, 0.75, wz * 1.01);
    }
    const rearDoor = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.5, 1.9), paintDark);
    rearDoor.position.set(-2.26, 1.06, 0);
    g.add(rearDoor);
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 2.02), chrome);
    bumper.position.set(-2.32, 0.55, 0);
    g.add(bumper);
    wheel(1.55, 0.94); wheel(-1.5, 0.94); wheel(1.55, -0.94); wheel(-1.5, -0.94);
    lights(2.26, -2.3, 0.92, 0.7);
  } else if (pickup) {
    // Pickup: separate cab and open bed, with a tailgate and bed rails.
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.34, 1.9), paintDark);
    chassis.position.y = 0.62;
    chassis.castShadow = true;
    g.add(chassis);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.92, 1.86), paint);
    cab.position.set(0.55, 1.16, 0);
    cab.castShadow = true;
    g.add(cab);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.5, 1.68), glass);
    cabin.position.set(0.5, 1.62, 0);
    g.add(cabin);
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 1.76), paintDark);
    bedFloor.position.set(-1.35, 0.84, 0);
    g.add(bedFloor);
    for (const wz of [-0.88, 0.88]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.08), paint);
      wall.position.set(-1.35, 1.06, wz);
      g.add(wall);
      rustPatches(2.2, 1.0, wz * 1.06);
    }
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 1.78), paint);
    tailgate.position.set(-2.4, 1.06, 0);
    g.add(tailgate);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.34), chrome);
    plate.position.set(-2.46, 0.92, 0);
    g.add(plate);
    wheel(1.55, 0.92); wheel(-1.45, 0.92); wheel(1.55, -0.92); wheel(-1.45, -0.92);
    lights(2.28, -2.44, 0.9);
  } else {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.6, 1.86), paint);
    lower.position.y = 0.62;
    lower.castShadow = true;
    g.add(lower);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 1.8), paint);
    hood.position.set(1.45, 0.99, 0);
    g.add(hood);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.2, 1.8), paint);
    boot.position.set(-1.65, 0.98, 0);
    g.add(boot);

    // Tapered cabin: a scaled capsule reads far better than a box.
    const cabin = new THREE.Mesh(new THREE.CapsuleGeometry(0.86, 1.05, 4, 12), glass);
    cabin.scale.set(1, 0.62, 0.98);
    cabin.position.set(-0.15, 1.24, 0);
    cabin.castShadow = true;
    g.add(cabin);

    // Door seams, mirrors, plate and a rusted sill.
    for (const wz of [-0.93, 0.93]) {
      for (const dx of [0.2, -0.6]) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.44, 0.018), paintDark);
        seam.position.set(dx, 0.68, wz);
        g.add(seam);
      }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.08, 0.06), paintDark);
      sill.position.set(-0.2, 0.36, wz);
      g.add(sill);
      rustPatches(3.2, 0.6, wz * 1.02);
    }
    for (const wz of [-1.0, 1.0]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.2), paintDark);
      mirror.position.set(0.72, 1.18, wz);
      g.add(mirror);
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.34), chrome);
    plate.position.set(2.14, 0.63, 0);
    g.add(plate);

    wheel(1.4, 0.92); wheel(-1.4, 0.92); wheel(1.4, -0.92); wheel(-1.4, -0.92);
    lights(2.12, -2.16, 0.86, 0.66);
  }

  return g;
}

/** Heavy military APC / troop transport wreck. */
export function buildApc(rng) {
  const g = new THREE.Group();
  const armor = new THREE.MeshStandardMaterial({ color: 0x2e382c, roughness: 0.88, metalness: 0.25 });
  const darkArmor = new THREE.MeshStandardMaterial({ color: 0x1f261e, roughness: 0.95 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x252a26, roughness: 0.7, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x050c10, roughness: 0.2, metalness: 0.8 });
  const hazard = new THREE.MeshStandardMaterial({ color: 0xff8811, emissive: 0x994400, emissiveIntensity: 0.8, roughness: 0.4 });

  // Main hull: lower chassis + sloped upper hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.4, 2.6), armor);
  hull.position.y = 1.3;
  hull.castShadow = true;
  g.add(hull);

  // Sloped glacis plate at the front
  const glacis = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 2.58), armor);
  glacis.position.set(2.6, 1.5, 0);
  glacis.rotation.z = -0.52;
  glacis.castShadow = true;
  g.add(glacis);

  // Armored viewing slits
  const slit = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.9), glass);
  slit.position.set(2.4, 1.7, 0);
  g.add(slit);

  // Commander's cupola / low turret
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.95, 0.6, 10), armor);
  turret.position.set(-0.2, 2.3, 0);
  turret.castShadow = true;
  g.add(turret);

  // Autocannon barrel
  const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.2, 8), darkArmor);
  gun.rotation.z = Math.PI / 2;
  gun.position.set(1.4, 2.35, 0);
  gun.castShadow = true;
  g.add(gun);

  // 8 Heavy combat wheels (4 per side)
  const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.36, 16);
  const hubGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.38, 10);
  for (const side of [-1.45, 1.45]) {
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

  // Emergency hazard light on roof
  const strobelight = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.25, 8), hazard);
  strobelight.position.set(-1.4, 2.15, 0.7);
  g.add(strobelight);

  return g;
}

/** Street lamp: pole, arm, lit head, halo and a faked light shaft. */
export function buildLamp(sideSign = 1) {
  const g = new THREE.Group();
  const metal = propMat('lampMetal', () => new THREE.MeshStandardMaterial({
    color: 0x232a2e, roughness: 0.72, metalness: 0.55,
  }));

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 6.4, 10), metal);
  pole.position.y = 3.2;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), metal);
  arm.position.set(sideSign * 0.65, 6.3, 0);
  g.add(arm);

  const headMat = propMat('lampHead', () => new THREE.MeshStandardMaterial({
    color: 0xfff0cf, emissive: 0xffc98a, emissiveIntensity: 3.4, roughness: 0.4, toneMapped: false,
  }));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), headMat);
  head.position.set(sideSign * 1.3, 6.15, 0);
  g.add(head);

  const halo = glowSprite(0xffc07a, 2.6, 0.7);
  halo.position.copy(head.position);
  g.add(halo);

  const shaft = lightCone(0xffb066, 2.9, 6.2, 0.13);
  shaft.position.copy(head.position);
  g.add(shaft);

  g.userData.bulb = head.position.clone();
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


/** Skip / dumpster with a lid that is always half open. */
export function buildDumpster(rng) {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x2c3a33, roughness: 0.85, metalness: 0.35 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.35, 1.35), body);
  box.position.y = 0.7;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.08, 1.4), body);
  lid.position.set(0, 1.4, -0.2);
  lid.rotation.x = -0.45 - rng() * 0.3;
  g.add(lid);

  for (const wz of [-0.55, 0.55]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 8),
      new THREE.MeshStandardMaterial({ color: 0x111314, roughness: 0.9 }));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0.9, 0.14, wz);
    g.add(wheel);
  }
  return g;
}

/** Police barricade. */
export function buildBarrier(rng) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a7448, roughness: 0.95 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.9 });

  const plank = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.34, 0.07), wood);
  plank.position.y = 0.95;
  plank.castShadow = true;
  g.add(plank);

  for (const sx of [-0.7, 0.7]) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.08), stripe);
    mark.position.set(sx, 0.95, 0.01);
    mark.rotation.z = 0.6;
    g.add(mark);
  }

  for (const sx of [-1, 1]) {
    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.07), wood);
    legA.position.set(sx, 0.6, 0.24);
    legA.rotation.x = 0.28;
    g.add(legA);
    const legB = legA.clone();
    legB.position.z = -0.24;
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
  steel: new THREE.MeshStandardMaterial({ color: 0x4c5359, roughness: 0.4, metalness: 0.62 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x24292d, roughness: 0.62, metalness: 0.42 }),
  polymer: new THREE.MeshStandardMaterial({ color: 0x1d2320, roughness: 0.88, metalness: 0.05 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x2b2c26, roughness: 0.95, metalness: 0.02 }),
  glow: new THREE.MeshStandardMaterial({ color: 0xb6ff74, emissive: 0x86f02a, emissiveIntensity: 1.4, roughness: 0.4, toneMapped: false }),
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
  g.add(cyl(0.0075, 0.0075, 0.006, new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 1 }), 0, 0.012, -0.178, Math.PI / 2));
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
  g.add(cyl(0.008, 0.008, 0.02, new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 1 }), 0, 0.012, -0.36, Math.PI / 2));

  // Red-dot optic.
  g.add(bx(0.03, 0.03, 0.07, M.dark, 0, 0.078, -0.1));
  g.add(bx(0.026, 0.026, 0.006, M.steel, 0, 0.08, -0.135));
  const reticle = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff5533, emissive: 0xff2a12, emissiveIntensity: 2.2, toneMapped: false }));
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
  g.add(cyl(0.008, 0.008, 0.012, new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 1 }), 0, 0.012, -0.748, Math.PI / 2));

  // Scope: tube, both bells, mounts, glowing glass.
  g.add(bx(0.022, 0.026, 0.05, M.dark, 0, 0.082, -0.16));
  g.add(bx(0.022, 0.026, 0.05, M.dark, 0, 0.082, -0.05));
  g.add(cyl(0.021, 0.021, 0.19, M.dark, 0, 0.104, -0.105, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.029, 0.023, 0.05, M.steel, 0, 0.104, -0.215, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.026, 0.023, 0.04, M.steel, 0, 0.104, 0.005, Math.PI / 2, 0, 0, 14));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16), new THREE.MeshStandardMaterial({
    color: 0x1b3a4a, emissive: 0x3fa0c8, emissiveIntensity: 0.9, roughness: 0.1, metalness: 0.4,
  }));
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
  const M = gunMats;
  const g = new THREE.Group();

  // Lurkers are built low and forward: a short, bent torso with long arms and a
  // sunken head, so they read as something crawling through the dark rather than
  // a re-skinned walker. The silhouette is the whole point.
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.13, 0.42, 5, 10),
    new THREE.MeshStandardMaterial({ color: 0x3a3532, roughness: 0.92, metalness: 0.02 }),
  );
  torso.position.y = 0.5;
  torso.rotation.x = 0.18;
  g.add(torso);

  // Head: sunk into the shoulders.
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0x4a4039, roughness: 0.88 }),
  );
  head.position.set(0, 0.74, -0.04);
  head.scale.set(1, 0.82, 0.9);
  g.add(head);

  // Burning eye, low and forward.
  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xffb04d, emissive: 0xffb04d, emissiveIntensity: 4.2, toneMapped: false }),
  );
  eye.position.set(0, 0.7, 0.06);
  g.add(eye);

  // Long arms: the read that separates a lurker from a runner.
  const armMat = new THREE.MeshStandardMaterial({ color: 0x4a4039, roughness: 0.9 });
  const arm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.16, 0.56, 0);
    g.add(shoulder);
    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.04, 0.26, 4, 8),
      armMat,
    );
    upper.position.set(0, -0.16, 0);
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.34, 0);
    shoulder.userData.elbow = elbow;
    shoulder.add(elbow);
    const fore = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.032, 0.26, 4, 8),
      armMat,
    );
    fore.position.set(0, -0.13, 0);
    elbow.add(fore);
    const hand = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.028, 0.06, 4, 6),
      armMat,
    );
    hand.position.set(0, -0.3, 0.04);
    elbow.add(hand);
    shoulder.userData.elbow = elbow;
    shoulder.userData.hand = hand;
    return shoulder;
  };
  const armL = arm(-1);
  const armR = arm(1);
  g.add(armL, armR);

  // Legs: short and bent, so the whole body sits lower.
  const legMat = new THREE.MeshStandardMaterial({ color: 0x221f1c, roughness: 0.95 });
  const leg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, 0.18, 0);
    g.add(hip);
    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.05, 0.18, 4, 8),
      legMat,
    );
    thigh.position.set(0, -0.1, 0);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.26, 0);
    hip.userData.knee = knee;
    hip.add(knee);
    const shin = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.04, 0.18, 4, 8),
      legMat,
    );
    shin.position.set(0, -0.1, 0);
    knee.add(shin);
    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.05, 0.16),
      legMat,
    );
    foot.position.set(0, -0.26, 0.03);
    knee.add(foot);
    hip.userData.foot = foot;
    return hip;
  };
  const legL = leg(-1);
  const legR = leg(1);
  g.add(legL, legR);

  // A ragged little cloak-like shell so the lurker reads as hunched even at a
  // glance, and so it blends into the dark streets it comes out of.
  const cloak = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.32, 0.5, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 1, side: THREE.DoubleSide }),
  );
  cloak.position.y = 0.4;
  cloak.rotation.x = 0.35;
  g.add(cloak);

  // The animator drives these joints; without them the lurker's first update
  // threw on a null rig and aborted the whole simulation frame.
  const jaw = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.035, 0.09),
    new THREE.MeshStandardMaterial({ color: 0x2e2724, roughness: 0.9 })
  );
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
  g.add(cyl(0.009, 0.009, 0.012, new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 1 }), 0, 0.02, -0.648, Math.PI / 2));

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

export const PROP_MAT = {
  crate: new THREE.MeshStandardMaterial({ color: 0x4a3b28, roughness: 0.95 }),
  barrel: new THREE.MeshStandardMaterial({ color: 0x2f4535, roughness: 0.72, metalness: 0.4 }),
  sandbag: new THREE.MeshStandardMaterial({ color: 0x8a7b5a, roughness: 0.98 }),
  barrier: new THREE.MeshStandardMaterial({ color: 0x6e7270, roughness: 0.92 }),
  milCrate: new THREE.MeshStandardMaterial({ color: 0x2f3d2b, roughness: 0.85, metalness: 0.15 }),
  biohazardBarrel: new THREE.MeshStandardMaterial({ color: 0xd49b28, roughness: 0.65, metalness: 0.35 }),
  puddle: new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.12, metalness: 0.82, depthWrite: false }),
  manhole: new THREE.MeshStandardMaterial({ color: 0x222527, roughness: 0.8, metalness: 0.6 }),
  debris: new THREE.MeshStandardMaterial({ color: 0x3d4144, roughness: 0.95 }),
};
