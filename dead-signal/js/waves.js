// Wave curve for Dead Signal.
//
// Pure arithmetic, no DOM and no Three.js, so the same numbers can drive the
// game and be printed by a script to sanity-check the ramp before a run.
//
// Design rules:
//  - Waves 1 and 2 are the tutorial: a handful of walkers, loose spacing, full
//    speed, no bites worth worrying about. The run is meant to be winnable
//    before it is meant to be interesting.
//  - From wave 3 the ramp is steep: counts, density, speed and bite all climb,
//    and the mix keeps widening (runners, brutes, acid spitters).
//  - Enemy health never scales, so a headshot stays a one-shot kill forever.
//  - Body count is strictly non-decreasing and saturates at the cap. A surge
//    is therefore a DELIVERY spike, not extra bodies: the whole wave arrives
//    tighter and its first 45% lands as one opening burst.
//  - A boss closes every third wave.

/** Absolute ceiling on a single wave, surge included. */
export const MAX_WAVE_ENEMIES = 68;

/** Fraction of a surge wave that arrives in the opening burst. */
export const SURGE_LEAD = 0.45;

/** Boss cadence: one every third wave. */
export const BOSS_EVERY = 3;

/** Standard campaign extraction wave and victory core bonus. */
export const SURVIVAL_TARGET_WAVE = 12;
export const VICTORY_CORE_BONUS = 5;

/**
 * Late-wave modifiers. The 40-body cap leaves no room for count to grow, so
 * variety has to come from how a wave plays instead of how many arrive.
 *   sprinters - almost no walkers; the whole wave closes fast
 *   blackout  - the city lights go down and the fog thickens
 *   elites    - a heavy brute majority
 *   stalkers  - spitters and runners; the wave that shoots back
 */
export const MODIFIERS = ['sprinters', 'blackout', 'elites', 'stalkers'];

export function modifierFor(wave) {
  if (wave < 6) return 'none';
  if (wave % 10 === 0) return 'elites';
  if (wave % 9 === 0) return 'stalkers';
  if (wave % 7 === 0) return 'blackout';
  if (wave % 4 === 0) return 'sprinters';
  return 'none';
}

export function wavePlan(n) {
  const wave = Math.max(1, Math.round(n));
  const boss = wave % BOSS_EVERY === 0;

  // Bodies. Hand-set openings, then a curve that reaches the new cap around
  // wave 14 and holds it. Late waves now feel heavier instead of asymptoting at
  // a hard wall at wave 12.
  let count;
  if (wave === 1) count = 12;
  else if (wave === 2) count = 18;
  else if (wave === 3) count = 22;
  else count = Math.max(1, Math.min(MAX_WAVE_ENEMIES, Math.round(16 + 3.2 * (wave - 3) + 0.095 * (wave - 3) * (wave - 3))));

  // Boss waves trade escort bodies for one very large one.
  if (boss) count = Math.max(5, Math.round(count * 0.62));

  const surge = wave >= 5 && wave % 5 === 0 && !boss;

  // Spacing: wide open for the first two, then a steady squeeze.
  const baseSpacing = wave === 1 ? 1.6 : wave === 2 ? 1.15
    : Math.max(0.16, 0.8 - (wave - 2) * 0.055);
  const spacing = surge ? Math.max(0.1, baseSpacing * 0.5) : baseSpacing;
  const burstLead = surge ? Math.max(4, Math.round(count * SURGE_LEAD)) : 0;

  // Asymptotic, so late waves keep moving without ever outrunning a sprint
  // (runner base speed is 4.2 m/s against a 7.3 m/s sprint).
  const speedScale = wave <= 2 ? 1 : 1 + 0.54 * (1 - Math.exp(-(wave - 2) / 11));
  const damageScale = wave <= 2 ? 1 : 1 + 0.92 * (1 - Math.exp(-(wave - 2) / 13));

  // Mix. Wave 1 is pure walkers; everything else opens up in stages.
  let runnerChance = 0;
  if (wave === 2) runnerChance = 0.12;
  else if (wave >= 3) runnerChance = Math.min(0.6, 0.18 + (wave - 2) * 0.035);

  let bruteChance = 0;
  if (wave >= 4 && wave < 6) bruteChance = 0.08;
  else if (wave >= 6) bruteChance = Math.min(0.3, 0.16 + (wave - 6) * 0.009);

  let spitterChance = wave >= 5 ? Math.min(0.16, 0.06 + (wave - 5) * 0.007) : 0;
  // Bloaters appear once the player has met brutes and spitters. They are few:
  // one in the wrong place does more than a dozen walkers could.
  let bloaterChance = wave >= 7 ? Math.min(0.1, 0.04 + (wave - 7) * 0.005) : 0;
  // Lurkers enter early and climb hard: they are the new close-range pressure,
  // and their speed is what makes a denser wave feel tense rather than just busy.
  let lurkerChance = wave >= 2 ? Math.min(0.2, 0.06 + (wave - 2) * 0.01) : 0;
  let stalkerChance = wave >= 2 ? Math.min(0.18, 0.07 + (wave - 2) * 0.01) : 0;
  let screamerChance = wave >= 4 ? Math.min(0.12, 0.04 + (wave - 4) * 0.008) : 0;
  let juggernautChance = wave >= 5 ? Math.min(0.12, 0.04 + (wave - 5) * 0.008) : 0;

  const modifier = modifierFor(wave);
  if (modifier === 'sprinters') {
    bruteChance = 0.04;
    runnerChance = 0.64;
    spitterChance = 0.04;
    bloaterChance = 0.02;
    lurkerChance = 0.06;
    stalkerChance = 0.14;
    screamerChance = 0.02;
    juggernautChance = 0.02;
  } else if (modifier === 'elites') {
    bruteChance = 0.22;
    runnerChance = 0.22;
    spitterChance = 0.08;
    bloaterChance = 0.08;
    lurkerChance = 0.06;
    stalkerChance = 0.08;
    screamerChance = 0.06;
    juggernautChance = 0.14;
  } else if (modifier === 'stalkers') {
    bruteChance = 0.06;
    runnerChance = 0.26;
    spitterChance = 0.18;
    bloaterChance = 0.04;
    lurkerChance = 0.14;
    stalkerChance = 0.18;
    screamerChance = 0.08;
    juggernautChance = 0.02;
  }

  // Boss waves keep the escort lean but nasty.
  if (boss) {
    bruteChance = Math.max(bruteChance, 0.16);
    spitterChance = Math.max(spitterChance, 0.1);
  }

  const specials = bruteChance + runnerChance + spitterChance + bloaterChance + lurkerChance + stalkerChance + screamerChance + juggernautChance;
  if (specials > 0.94) {
    const k = 0.94 / specials;
    bruteChance *= k;
    runnerChance *= k;
    spitterChance *= k;
    bloaterChance *= k;
    lurkerChance *= k;
    stalkerChance *= k;
    screamerChance *= k;
    juggernautChance *= k;
  }
  const walkerChance = Math.max(0.06, 1 - bruteChance - runnerChance - spitterChance - bloaterChance - lurkerChance - stalkerChance - screamerChance - juggernautChance);

  // A horde wave is a mid-fight flanking pack; which direction it comes from
  // is rolled live in the game, not here.
  const horde = !boss && !surge && wave >= 6 && wave % 4 === 2;

  return {
    wave,
    count,
    surge,
    horde,
    modifier,
    boss,
    bossEvery: BOSS_EVERY,
    burstLead,
    spacing,
    speedScale,
    damageScale,
    bruteChance,
    runnerChance,
    spitterChance,
    bloaterChance,
    lurkerChance,
    stalkerChance,
    screamerChance,
    juggernautChance,
    walkerChance,
  };
}

/** Roll an enemy type against the plan's mix. */
export function rollType(plan, rng = Math.random) {
  const r = rng();
  let edge = plan.bruteChance;
  if (r < edge) return 'brute';
  edge += plan.runnerChance;
  if (r < edge) return 'runner';
  edge += plan.spitterChance || 0;
  if (r < edge) return 'spitter';
  edge += plan.bloaterChance || 0;
  if (r < edge) return 'bloater';
  edge += plan.lurkerChance || 0;
  if (r < edge) return 'lurker';
  edge += plan.stalkerChance || 0;
  if (r < edge) return 'stalker';
  edge += plan.screamerChance || 0;
  if (r < edge) return 'screamer';
  edge += plan.juggernautChance || 0;
  if (r < edge) return 'juggernaut';
  return 'walker';
}

/** Rounded expected mix, for tuning read-outs and the wave banner. */
export function expectedMix(plan) {
  const brutes = Math.round(plan.count * plan.bruteChance);
  let runners = Math.round(plan.count * plan.runnerChance);
  const spitters = Math.round(plan.count * (plan.spitterChance || 0));
  const bloaters = Math.round(plan.count * (plan.bloaterChance || 0));
  const lurkers = Math.round(plan.count * (plan.lurkerChance || 0));
  const stalkers = Math.round(plan.count * (plan.stalkerChance || 0));
  const screamers = Math.round(plan.count * (plan.screamerChance || 0));
  const juggernauts = Math.round(plan.count * (plan.juggernautChance || 0));
  const specialSum = brutes + runners + spitters + bloaters + lurkers + stalkers + screamers + juggernauts;
  if (specialSum > plan.count) {
    runners = Math.max(0, runners - (specialSum - plan.count));
  }
  const walkers = Math.max(0, plan.count - brutes - runners - spitters - bloaters - lurkers - stalkers - screamers - juggernauts);
  return {
    walkers,
    runners, brutes, spitters, bloaters, lurkers, stalkers, screamers, juggernauts,
  };
}

/** Every wave from 1..n, for inspection. */
export function waveTable(n = 20) {
  return Array.from({ length: n }, (_, i) => {
    const plan = wavePlan(i + 1);
    return { ...plan, mix: expectedMix(plan) };
  });
}
