// Pure game data: no DOM, no Three.js.
//
// Both the browser game and tools/balance-sim.mjs import this file, so the
// arithmetic in the simulator can never drift from what the game actually
// uses. Keep it free of imports and side effects.

export const WEAPONS = [
  // Baseline targets: a walker (100 hp) dies to one pistol headshot, three
  // pistol body shots, six SMG rounds or one point-blank shell. Kept
  // deliberately stable so headshots never stop working.
  //
  // Design rule (deliberate, not an oversight): the sidearm has an infinite
  // reserve. The pistol is the guaranteed fallback, so a run can never soft
  // lock on ammo; scarcity therefore only ever constrains the secondaries.
  {
    id: 'pistol', name: 'M9 SIDEARM', key: '1',
    damage: 40, magSize: 15, reserveMax: Infinity,
    rpm: 300, spread: 0.011, adsSpread: 0.0035, recoil: 1.6,
    pellets: 1, reloadTime: 0.95, auto: false, sound: 'pistol',
    falloffStart: 30, falloffEnd: 65, falloffMin: 0.6,
    penPower: 0.72, maxTargets: 1,
  },
  {
    id: 'smg', name: 'VECTOR-9', key: '2',
    damage: 21, magSize: 32, reserveMax: 224,
    rpm: 820, spread: 0.03, adsSpread: 0.014, recoil: 0.8,
    pellets: 1, reloadTime: 1.2, auto: true, sound: 'smg',
    falloffStart: 15, falloffEnd: 40, falloffMin: 0.5,
    penPower: 0.85, maxTargets: 2,
  },
  {
    id: 'shotgun', name: 'BREACHER 12', key: '3',
    damage: 12, magSize: 6, reserveMax: 48,
    rpm: 78, spread: 0.06, adsSpread: 0.04, recoil: 5.6,
    pellets: 12, reloadTime: 1.6, auto: false, sound: 'shotgun',
    falloffStart: 7, falloffEnd: 20, falloffMin: 0.3,
    penPower: 0.52, maxTargets: 2,
  },
  {
    // Marksman rifle: the answer to a brute at forty metres and to the
    // spitters that sit back and lob acid. Bought in the depot.
    id: 'rifle', name: 'LONGSHOT 7', key: '4',
    damage: 62, magSize: 10, reserveMax: 70,
    rpm: 165, spread: 0.009, adsSpread: 0.0007, recoil: 3.4,
    pellets: 1, reloadTime: 1.3, auto: false, sound: 'rifle',
    falloffStart: 60, falloffEnd: 120, falloffMin: 0.85,
    penPower: 2.15, maxTargets: 4,
    locked: true,
  },
  {
    // Drop-only heavy. Locked until a weapon cache is recovered, which gives
    // the pickup table something better than another magazine to offer.
    id: 'ripper', name: 'RIPPER LMG', key: '5',
    damage: 18, magSize: 75, reserveMax: 300,
    rpm: 880, spread: 0.052, adsSpread: 0.026, recoil: 1.0,
    pellets: 1, reloadTime: 2.4, auto: true, sound: 'lmg',
    falloffStart: 18, falloffEnd: 46, falloffMin: 0.55,
    penPower: 1.45, maxTargets: 3,
    locked: true,
  },
];

/**
 * Alt-fire. Every gun keeps its normal trigger; this is the one-shot decision
 * underneath it, so two guns with the same DPS still ask different questions.
 * The numbers live here because the HUD, the depot and the weapon code all
 * read the same table.
 */
export const ALT_FIRE = {
  pistol: { name: 'QUICK DRAW', desc: 'Two-shot double tap, both on the sights.', cooldown: 1.6 },
  smg: { name: 'MAG DUMP', desc: 'Empty the magazine in one burst.', cooldown: 3.4 },
  shotgun: { name: 'SLUG', desc: 'One heavy slug: five times the damage, a third of the spread.', cooldown: 1.8 },
  rifle: { name: 'STEADY BREATH', desc: '3.2 s of dead-still aim.', cooldown: 6.5 },
  ripper: { name: 'BIPOD', desc: 'Brace in place for 6 s of tight fire.', cooldown: 9 },
  lmg: { name: 'BIPOD', desc: 'Brace in place for 6 s of tight fire.', cooldown: 9 },
};

/**
 * Attachments are found, not bought: one per gun, and a new find swaps the
 * old one out. They are the reason a weapon cache is worth crossing the street
 * for even after every gun is unlocked.
 */
export const ATTACHMENTS = [
  { id: 'reddot', gun: 0, name: 'RED DOT', desc: 'Tighter sight picture while aiming.' },
  { id: 'exttube', gun: 1, name: 'EXTENDED TUBE', desc: '+12 rounds per magazine.' },
  { id: 'choke', gun: 2, name: 'CHOKE', desc: '40% tighter pellet spread.' },
  { id: 'compensator', gun: 3, name: 'COMPENSATOR', desc: '35% less recoil per shot.' },
];

export const TYPES = {
  walker: {
    hp: 100, speed: 2.05, damage: 11, reach: 1.9, scale: 1, score: 100,
    skin: 0x6f8a5a, shirt: 0x33382c, pants: 0x262a22, eye: 0xd6ff5c,
  },
  runner: {
    hp: 58, speed: 4.2, damage: 7, reach: 1.75, scale: 0.93, score: 160,
    skin: 0xa88a68, shirt: 0x48282a, pants: 0x2a2020, eye: 0xff7a3d,
  },
  brute: {
    // 340 rather than 430: the balance sim showed the late curve was almost
    // entirely brute hit points, and elite waves spiked 73% in health.
    hp: 340, speed: 1.4, damage: 30, reach: 2.3, scale: 1.6, score: 450,
    skin: 0x7d7452, shirt: 0x2c2822, pants: 0x1f1c18, eye: 0xff2f2f,
  },
  spitter: {
    // Holds range and lobs acid. Fragile enough that the rifle answers it
    // cleanly, dangerous enough that ignoring one is not an option.
    hp: 130, speed: 1.9, damage: 13, reach: 2.0, scale: 1.02, score: 300,
    ranged: true, spitRange: 24, spitCooldown: 2.7,
    skin: 0x94a06a, shirt: 0x3b452c, pants: 0x23271d, eye: 0xb6ff3d,
  },
  bloater: {
    // A walking gas bag: slow and tough, and it ruptures when it dies. Killing
    // one inside the horde is a trade, which is the point.
    hp: 195, speed: 1.15, damage: 24, reach: 2.25, scale: 1.38, score: 380,
    skin: 0x8f9a52, shirt: 0x3a3a24, pants: 0x23251c, eye: 0xffc23d,
    explode: true, burstRadius: 4.6, burstDamage: 95,
  },
  // Lurkers are the new read. Low, fast, tireless at night, and they close
  // hard instead of biting on a timer that the player can see coming. Fragile
  // enough that a shotgun sweep or a rifle burst answers them, fast enough that
  // ignoring one is a mistake.
  lurker: {
    hp: 86, speed: 5.0, damage: 15, reach: 1.85, scale: 0.86, score: 200,
    skin: 0x3a3532, shirt: 0x221f1c, pants: 0x161412, eye: 0xffb04d,
    nightSpeed: 6.5,
  },
  stalker: {
    // Weaves laterally and bursts forward at close-mid range to break crosshair tracking.
    hp: 95, speed: 4.1, damage: 16, reach: 1.9, scale: 0.96, score: 240,
    skin: 0x5c6878, shirt: 0x1a1e2a, pants: 0x11141c, eye: 0x44f2ff,
    zigZag: true,
  },
  screamer: {
    // Holds mid-range and unleashes a sonic shriek that rallies nearby infected into a sprint.
    hp: 115, speed: 2.35, damage: 12, reach: 1.9, scale: 1.0, score: 340,
    ranged: true, spitRange: 18, spitCooldown: 5.5,
    skin: 0x7e5478, shirt: 0x3b1838, pants: 0x221024, eye: 0xff33aa,
  },
  juggernaut: {
    // Riot-armored tank: takes 50% reduced body damage (aim for head/explosives) and bull-charges.
    hp: 420, speed: 1.65, damage: 34, reach: 2.35, scale: 1.52, score: 520,
    armoredFront: true,
    skin: 0x565a5e, shirt: 0x1c2026, pants: 0x14171c, eye: 0xffaa22,
  },
};

/**
 * Boss roster. A boss lands on every third wave (3, 6, 9 ...), and the same
 * three archetypes keep rotating with a health tier that climbs every cycle,
 * so wave 27 is not wave 3 with a bigger number.
 */
export const BOSSES = [
  {
    id: 'gatekeeper', name: 'GATEKEEPER', base: 'brute',
    hpMul: 4.5, dmgMul: 1.85, scaleMul: 1.35, speedMul: 1.12, scoreMul: 10,
    line: 'It does not flinch. Upgrade and aim for its spine.',
    // Signature move: both arms overhead, then the ground answers.
    ability: 'slam',
  },
  {
    id: 'howler', name: 'THE HOWLER', base: 'runner',
    hpMul: 38, dmgMul: 5.2, scaleMul: 1.22, speedMul: 0.72, scoreMul: 12,
    line: 'Fast. Loud. It closes before you can reload.',
    // Signature move: a committed, telegraphed straight-line charge.
    ability: 'charge',
  },
  {
    id: 'butcher', name: 'THE BUTCHER', base: 'brute',
    hpMul: 9.5, dmgMul: 2.35, scaleMul: 1.6, speedMul: 1.02, scoreMul: 15,
    line: 'Every swing is a two-hit kill. Do not let it reach you.',
    // Signature move: a wide, slow cleave that covers the dodging lane.
    ability: 'cleave',
  },
];

/** The boss that closes a given wave, with its tier growth baked in. */
export function bossFor(wave) {
  const cycle = Math.max(0, Math.floor((wave - 3) / 9));
  const boss = BOSSES[Math.floor(Math.max(0, wave - 3) / 3) % BOSSES.length];
  const tier = 1 + cycle * 0.45;
  return { ...boss, hpMul: boss.hpMul * tier, dmgMul: boss.dmgMul * (1 + cycle * 0.2) };
}

/** Seconds between bites from a single zombie (windup + recovery). */
export const ATTACK_CYCLE = { walker: 1.47, runner: 1.47, brute: 2.12, spitter: 2.7, lurker: 1.28, stalker: 1.25, screamer: 2.1, juggernaut: 1.95 };

/**
 * Left-hand melee, in tiers. Free, always available, and the reason to close
 * distance. A knife starts the run; blade caches dropped by the dead upgrade
 * it to a machete and then a bat. Each blade has a swing life, so a tool can
 * wear out mid-fight and be replaced with a fresh one of the same tier.
 */
export const MELEE_TIERS = [
  { id: 'knife', name: 'COMBAT KNIFE', damage: 75, range: 2.35, halfAngle: 0.58, cooldown: 0.36, maxUses: 90 },
  { id: 'machete', name: 'MACHETE', damage: 120, range: 2.8, halfAngle: 0.72, cooldown: 0.46, maxUses: 130 },
  { id: 'bat', name: 'BALL BAT', damage: 165, range: 3.0, halfAngle: 0.82, cooldown: 0.48, maxUses: 170 },
];
export const MELEE_KNOCKBACK = 0.6;

/** Frag grenade: the answer to a horde that has closed the distance. */
export const GRENADE = {
  startCount: 2,
  maxCount: 6,
  damage: 300,
  minDamage: 45,
  radius: 5.6,
  fuse: 1.9,
  throwSpeed: 17,
  gravity: 20,
};

/** Armour soaks part of every hit until it is stripped away. */
export const ARMOR_MAX = 100;
export const ARMOR_ABSORB = 0.6;

// ------------------------------------------------------------------ Day 24: Survivor Classes & 12 Perks
export const SURVIVOR_CLASSES = {
  enforcer: {
    id: 'enforcer',
    name: 'THE ENFORCER',
    desc: '+25% Shotgun damage, starts with heavy plate carrier (75 armor), immune to zombie knockback.',
    shotgunDmgMul: 1.25,
    startArmor: 75,
    knockbackImmune: true,
    sniperAdsMul: 1,
    moveSpeedMul: 1,
    revealLurkers: false,
    healMul: 1,
    lowHpRegen: 0,
    throwableCapMul: 1,
  },
  recon: {
    id: 'recon',
    name: 'THE RECON',
    desc: '+40% Sniper ADS speed, +15% movement speed, reveals lurkers through walls.',
    shotgunDmgMul: 1,
    startArmor: 0,
    knockbackImmune: false,
    sniperAdsMul: 1.4,
    moveSpeedMul: 1.15,
    revealLurkers: true,
    healMul: 1,
    lowHpRegen: 0,
    throwableCapMul: 1,
  },
  medic: {
    id: 'medic',
    name: 'THE COMBAT MEDIC',
    desc: 'Stims heal 50% more, passive regen below 25% HP, double throwable capacity.',
    shotgunDmgMul: 1,
    startArmor: 0,
    knockbackImmune: false,
    sniperAdsMul: 1,
    moveSpeedMul: 1,
    revealLurkers: false,
    healMul: 1.5,
    lowHpRegen: 2.5,
    throwableCapMul: 2,
  },
};

export const RUN_PERKS = [
  { id: 'headhunter', name: 'HEADHUNTER', desc: 'Headshot kills instantly reload 3 rounds.' },
  { id: 'vampire', name: 'VAMPIRE', desc: 'Zombie kills restore 4 HP (never triggers on self-damage).' },
  { id: 'juggernaut', name: 'JUGGERNAUT', desc: '+35 Max HP and +25 Armor immediately.' },
  { id: 'quickhands', name: 'QUICK HANDS', desc: '+25% reload speed.' },
  { id: 'scavenger', name: 'SCAVENGER', desc: '+30% salvage and credit rewards.' },
  { id: 'pyromaniac', name: 'PYROMANIAC', desc: '+35% explosive and fire damage.' },
  { id: 'ghoststep', name: 'GHOST STEP', desc: '+10% base movement speed.' },
  { id: 'ironclad', name: 'IRONCLAD', desc: '+15% armor damage absorption.' },
  { id: 'deadeye', name: 'DEADEYE', desc: '+15% headshot critical damage.' },
  { id: 'marathon', name: 'MARATHON', desc: '+35% stamina recovery rate.' },
  { id: 'hollowpoint', name: 'HOLLOW POINT', desc: '+12% weapon damage.' },
  { id: 'demolitionist', name: 'DEMOLITIONIST', desc: '+1 frag grenade on every wave clear.' },
];

export function rollPerkChoices(ownedIds = [], rng = Math.random) {
  const owned = new Set(ownedIds);
  const pool = RUN_PERKS.filter((p) => !owned.has(p.id));
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, 3);
}

/**
 * Day 24 Bug Fix 1: Stateless movement speed calculation prevents exponential
 * speed stacking when sprint is toggled rapidly.
 */
export function computeMovementSpeed(baseSpeed, opts = {}) {
  const {
    sprinting = false,
    sprintMul = 1.48,
    classSpeedMul = 1,
    perkSpeedMul = 1,
    slowMul = 1,
  } = opts;
  const mul = (sprinting ? sprintMul : 1) * classSpeedMul * perkSpeedMul * slowMul;
  return baseSpeed * Math.min(2.25, Math.max(0.25, mul));
}

/**
 * Day 24 Bug Fix 2: Vampire healing strictly ignores explosive self-damage.
 */
export function applyVampireHeal(health, maxHealth, { isSelfDamage = false, source = 'kill', amount = 4 } = {}) {
  if (isSelfDamage || source === 'self_explosion') return health;
  if (health <= 0) return health;
  return Math.min(maxHealth, health + Math.max(0, amount));
}

// ------------------------------------------------------------------ Kill-Based Scavenger Unlocks
export const KILL_WEAPON_UNLOCKS = [
  { kills: 5, index: 0, id: 'pistol', name: 'M9 SIDEARM' },
  { kills: 15, index: 1, id: 'smg', name: 'VECTOR-9' },
  { kills: 30, index: 2, id: 'shotgun', name: 'BREACHER 12' },
  { kills: 50, index: 3, id: 'rifle', name: 'LONGSHOT 7' },
  { kills: 80, index: 4, id: 'ripper', name: 'RIPPER LMG' },
];

// ------------------------------------------------------------------ Operator XP & Level-Up
export function xpNeededForLevel(level = 1) {
  const lv = Math.max(1, Math.round(Number(level) || 1));
  return 100 + (lv - 1) * 75;
}

export function applyOperatorXp(state, amount) {
  const gained = Math.max(0, Math.round(Number(amount) || 0));
  let level = Math.max(1, Math.round(Number(state && state.level) || 1));
  let xp = Math.max(0, Math.round(Number(state && state.xp) || 0)) + gained;
  let levelsGained = 0;

  while (xp >= xpNeededForLevel(level)) {
    xp -= xpNeededForLevel(level);
    level += 1;
    levelsGained += 1;
  }

  return {
    level,
    xp,
    xpToNext: xpNeededForLevel(level),
    levelsGained,
    damageMul: Math.min(1.5, 1 + (level - 1) * 0.05),
  };
}
