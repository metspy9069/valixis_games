// Endless-plus.
//
// The 40-body cap means the late game cannot grow by adding zombies, and enemy
// health must not climb (a walker headshot has to stay a kill). So past wave
// 20 every fifth wave permanently stacks a pressure modifier instead: faster
// arrivals and tighter spacing, one new stack at a time and never reset.
export const ENDLESS_START = 20;
export const ENDLESS_STEP = 5;
export const ENDLESS_STACKS = ['SPRINTERS', 'ELITES', 'STALKERS', 'BLACKOUT'];

/** The stacks earned by a wave: one per five waves after 20, cycling. */
export function endlessStacksFor(wave) {
  if (!Number.isFinite(wave) || wave <= ENDLESS_START) return [];
  const count = Math.floor((wave - ENDLESS_START) / ENDLESS_STEP);
  return Array.from({ length: count }, (_, i) => ENDLESS_STACKS[i % ENDLESS_STACKS.length]);
}

/**
 * Pressure from those stacks. Speed climbs 6% and the delivery gap tightens 7%
 * per stack, floored so a wave never arrives as one instant. Counts are left
 * to wavePlan so the body cap is respected.
 */
export function endlessEffects(wave) {
  const stacks = endlessStacksFor(wave);
  const n = stacks.length;
  return {
    stacks,
    speedMul: 1 + n * 0.08,
    spacingMul: Math.max(0.35, 1 - n * 0.09),
    count: n,
  };
}

// ------------------------------------------------------------------ Day 26: Quarantine Escalation
export const MAX_SAFE_ZOMBIE_HP = 2_000_000_000;

/**
 * Day 26 Bug Fix 1: Prevents wave 30+ zombie HP from overflowing 32-bit signed
 * integer limits or producing Infinity/NaN.
 */
export function clampZombieHp(hp) {
  if (!Number.isFinite(hp)) return MAX_SAFE_ZOMBIE_HP;
  return Math.max(1, Math.min(MAX_SAFE_ZOMBIE_HP, Math.round(hp)));
}

export function quarantineEscalation(wave) {
  const w = Math.max(1, Math.round(Number(wave) || 1));
  const acidRain = w >= 20;
  const frenzyHorde = w >= 30;
  const bloodMoon = w >= 40;
  return {
    wave: w,
    acidRain,
    frenzyHorde,
    bloodMoon,
    doubleBoss: bloodMoon && w % 2 === 0,
    extractionReady: w >= 10 && w % 10 === 0,
  };
}

export function extractionRewards(score = 0, cores = 0, accepted = false) {
  const s = Math.max(0, Math.round(Number(score) || 0));
  const c = Math.max(0, Math.round(Number(cores) || 0));
  return {
    extracted: !!accepted,
    score: accepted ? s * 2 : s,
    cores: accepted ? c * 2 : c,
  };
}
