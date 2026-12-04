// Supply depot catalogue.
//
// Pure data, no DOM: game.js owns the wallet and applies the effects, this file
// only describes what can be bought, what it costs and how far it goes. Costs
// climb with each level so the last tier of anything is a real decision.

export const SHOP_SECTIONS = ['SUPPLIES', 'ARMORY', 'DEFENSE GEAR', 'WEAPON UPGRADES', 'BODY'];

export const SHOP_ITEMS = [
  {
    id: 'ammo', section: 'SUPPLIES', name: 'AMMO CRATE',
    desc: 'Top every reserve back to full.', baseCost: 80, repeat: true,
  },
  {
    id: 'medkit', section: 'SUPPLIES', name: 'FIELD DRESSING',
    desc: 'Restore 100 health immediately.', baseCost: 60, repeat: true,
  },
  {
    id: 'armor', section: 'SUPPLIES', name: 'PLATE CARRIER',
    desc: 'Restore 60 armour.', baseCost: 85, repeat: true,
  },
  {
    id: 'grenade', section: 'SUPPLIES', name: 'FRAG GRENADE',
    desc: 'One grenade. Carries up to six.', baseCost: 70, repeat: true,
  },
  {
    id: 'flare', section: 'SUPPLIES', name: 'ROAD FLARE',
    desc: 'Emergency road flare. Illuminates 15m in vivid crimson for 25s, blinding lurkers.', baseCost: 35, repeat: true, maxCarry: 3,
  },
  {
    id: 'claymore', section: 'DEFENSE GEAR', name: 'CLAYMORE TRIPMINE',
    desc: 'Directional anti-personnel mine with laser sensor. 220 dmg.', baseCost: 75, repeat: true, maxCarry: 3,
  },
  {
    id: 'sentry', section: 'DEFENSE GEAR', name: 'SENTRY TURRET',
    desc: 'Automated 9mm turret. 150 rounds, 90° arc, strict line-of-sight.', baseCost: 220, repeat: true, maxCarry: 1,
  },
  {
    id: 'barbedwire', section: 'DEFENSE GEAR', name: 'BARBED WIRE COIL',
    desc: 'Deployable obstacle. Slows horde by 70% and shreds flesh.', baseCost: 45, repeat: true, maxCarry: 4,
  },
  {
    id: 'rifle', section: 'ARMORY', name: 'LONGSHOT 7',
    desc: 'Scoped marksman rifle. Unlocks slot 4.', baseCost: 240, once: true, weaponIndex: 3,
  },
  {
    id: 'ripper', section: 'ARMORY', name: 'RIPPER LMG',
    desc: '75-round heavy machine gun. Unlocks slot 5.', baseCost: 560, once: true, weaponIndex: 4,
  },
  {
    id: 'damage', section: 'WEAPON UPGRADES', name: 'MATCH-GRADE BARREL',
    desc: '+12% damage on every weapon.', baseCost: 190, max: 5,
  },
  {
    id: 'mag', section: 'WEAPON UPGRADES', name: 'EXTENDED MAGAZINES',
    desc: '+4 rounds per magazine (+1 shotgun shell).', baseCost: 165, max: 4,
  },
  {
    id: 'reload', section: 'WEAPON UPGRADES', name: 'QUICK HANDS',
    desc: '-10% reload time.', baseCost: 175, max: 4,
  },
  {
    id: 'stability', section: 'WEAPON UPGRADES', name: 'RECOIL CONTROL',
    desc: '-12% recoil and bullet spread.', baseCost: 155, max: 3,
  },
  {
    id: 'health', section: 'BODY', name: 'COMBAT STIMULANTS',
    desc: '+20 maximum health.', baseCost: 210, max: 4,
  },
  {
    id: 'armorcap', section: 'BODY', name: 'REINFORCED PLATES',
    desc: '+25 maximum armour.', baseCost: 195, max: 3,
  },
  {
    id: 'stamina', section: 'BODY', name: 'CONDITIONING',
    desc: '+15% stamina pool and recovery.', baseCost: 145, max: 3,
  },
];

/** Cost of the next level of an item. */
export function itemCost(item, level = 0) {
  if (item.repeat || item.once) return item.baseCost;
  return Math.round(item.baseCost * (1 + level * 0.6));
}

export function itemMaxed(item, level = 0) {
  if (item.repeat || item.once) return false;
  return level >= item.max;
}

// ---------------------------------------------------------------- tech tree
// Permanent progression, bought with Relay Signal Cores. Unlike everything
// above, these are paid for with a currency that survives the run, so the
// effects are read once when a run starts (or through a scale a system reads)
// and never drift mid-fight.

export const TECH_BRANCHES = ['LOGISTICS', 'WEAPONRY', 'ENGINEERING', 'SURVIVAL'];

export const TECH_TREE = [
  {
    id: 'logi_ammo', branch: 'LOGISTICS', name: 'SURPLUS RESERVES',
    desc: '+15% reserve ammunition at the start of every run.',
    max: 3, baseCost: 1, step: 1,
  },
  {
    id: 'logi_medkit', branch: 'LOGISTICS', name: 'FIELD DRESSING',
    desc: 'One auto-injector per level. It fires itself the moment health falls under 35%.',
    max: 2, baseCost: 3, step: 2,
  },
  {
    id: 'logi_salvage', branch: 'LOGISTICS', name: 'SALVAGE CACHE',
    desc: 'Start each run with 2 salvage parts per level.',
    max: 3, baseCost: 1, step: 1,
  },
  {
    id: 'weap_ads', branch: 'WEAPONRY', name: 'CQB DRILLS',
    desc: '+5% aimed movement speed per level.',
    max: 3, baseCost: 3, step: 2,
  },
  {
    id: 'weap_melee', branch: 'WEAPONRY', name: 'BLADE CONDITIONING',
    desc: 'Melee and shove stamina costs drop 10% per level.',
    max: 3, baseCost: 1, step: 1,
  },
  {
    id: 'eng_barricade', branch: 'ENGINEERING', name: 'CARPENTRY',
    desc: '+25% plank HP on every barricade, per level.',
    max: 2, baseCost: 3, step: 2,
  },
  {
    id: 'eng_turret', branch: 'ENGINEERING', name: 'FEED MECHANISM',
    desc: '+20% sentry turret magazine capacity per level.',
    max: 2, baseCost: 3, step: 2,
  },
  {
    id: 'surv_life', branch: 'SURVIVAL', name: "DEAD MAN'S SWITCH",
    desc: 'Once per run a fatal hit leaves you at 1 HP and fires a shockwave that staggers the horde.',
    max: 1, baseCost: 12, step: 0,
  },
];

export function techById(id) {
  for (const tech of TECH_TREE) if (tech.id === id) return tech;
  return null;
}

/** Cores for the next level of a tech, or Infinity once there is no next. */
export function techCost(tech, level = 0) {
  if (!tech) return Infinity;
  const owned = Math.max(0, Math.round(level || 0));
  if (owned >= tech.max) return Infinity;
  return tech.baseCost + owned * (tech.step || 0);
}

/** A stored level, clamped to what the tree allows. Junk reads as zero. */
export function techLevel(levels, id) {
  const tech = techById(id);
  if (!tech) return 0;
  const raw = levels ? levels[id] : 0;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(tech.max, Math.round(raw)));
}

/**
 * Everything a run needs from the tree, in one plain object. Every multiplier
 * is 1 at level zero, so an empty profile changes nothing.
 */
export function techModifiers(levels = {}) {
  const lvl = (id) => techLevel(levels, id);
  return {
    reserveAmmoMul: 1 + 0.15 * lvl('logi_ammo'),
    medkits: lvl('logi_medkit'),
    startSalvage: 2 * lvl('logi_salvage'),
    adsSpeedMul: 1 + 0.05 * lvl('weap_ads'),
    meleeStaminaMul: Math.max(0.5, 1 - 0.10 * lvl('weap_melee')),
    plankHpMul: 1 + 0.25 * lvl('eng_barricade'),
    turretMagMul: 1 + 0.20 * lvl('eng_turret'),
    extraLives: lvl('surv_life'),
  };
}

// ------------------------------------------------------------------ Day 23: Weapon Mastery
export const MASTERY_MILESTONES = [
  { id: 'bronze', kills: 250, name: 'Bronze Skin / Night Sights', reticle: 'night', color: 0xcd7f32 },
  { id: 'woodland', kills: 500, name: 'Woodland Camo / Custom Green Reticle', reticle: 'green', color: 0x4b6b3c },
  { id: 'carbon', kills: 1000, name: 'Tactical Carbon Fiber / Red Dot Sights', reticle: 'reddot', color: 0x1e2226 },
  { id: 'gold', kills: 2500, name: 'Hazmat Gold Finish', reticle: 'gold', color: 0xe6b800 },
];

export function masteryForKills(kills = 0) {
  const k = Math.max(0, Math.floor(Number(kills) || 0));
  const unlocked = MASTERY_MILESTONES.filter((m) => k >= m.kills);
  const top = unlocked.length ? unlocked[unlocked.length - 1] : null;
  return {
    kills: k,
    tier: top ? top.id : null,
    name: top ? top.name : null,
    reticle: top ? top.reticle : 'default',
    camoColor: top ? top.color : null,
    unlocked,
  };
}

// ------------------------------------------------------------------ Day 27: Supply Depot Rework
/**
 * Day 27 Bug Fix 1: Strict integer affordability check — exact cost minus 1
 * credit must always return false.
 */
export function canAfford(credits, cost) {
  if (!Number.isFinite(credits) || !Number.isFinite(cost)) return false;
  return Math.floor(credits) >= Math.ceil(cost);
}

export const BLACK_MARKET_DEALS = [
  { id: 'bm_ammo', targetId: 'ammo', name: 'CONTRABAND AMMO', desc: 'Black-market full reserve refill (-30%).', cost: 56 },
  { id: 'bm_armor', targetId: 'armor', name: 'SURPLUS PLATES', desc: 'Discounted 60 armor carrier (-30%).', cost: 60 },
  { id: 'bm_medkit', targetId: 'medkit', name: 'STIMULANT PACK', desc: 'Emergency 100 HP field dressing (-30%).', cost: 42 },
  { id: 'bm_claymore', targetId: 'claymore', name: 'STOLEN CLAYMORE', desc: 'Discounted directional tripmine (-30%).', cost: 52 },
];

export function rollBlackMarketDeals(wave = 1) {
  const w = Math.max(1, Math.round(Number(wave) || 1));
  const i1 = (w - 1) % BLACK_MARKET_DEALS.length;
  const i2 = (w + 1) % BLACK_MARKET_DEALS.length;
  return [BLACK_MARKET_DEALS[i1], BLACK_MARKET_DEALS[i2]];
}

export function computeQuickRestock(credits, { needsAmmo = false, needsArmor = false, ammoCost = 80, armorCost = 85 } = {}) {
  let wallet = Math.max(0, Math.floor(Number(credits) || 0));
  let boughtAmmo = false;
  let boughtArmor = false;
  let totalCost = 0;

  if (needsAmmo && canAfford(wallet, ammoCost)) {
    wallet -= ammoCost;
    totalCost += ammoCost;
    boughtAmmo = true;
  }
  if (needsArmor && canAfford(wallet, armorCost)) {
    wallet -= armorCost;
    totalCost += armorCost;
    boughtArmor = true;
  }

  return { boughtAmmo, boughtArmor, totalCost, remainingCredits: wallet };
}
