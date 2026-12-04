import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_SAFE_ZOMBIE_HP,
  clampZombieHp,
  quarantineEscalation,
  extractionRewards,
} from '../js/endless.js';
import { wavePlan } from '../js/waves.js';

test('Day 26: Quarantine Escalation tiers activate at Waves 20, 30, and 40', () => {
  const w10 = quarantineEscalation(10);
  assert.equal(w10.acidRain, false);
  assert.equal(w10.frenzyHorde, false);
  assert.equal(w10.bloodMoon, false);
  assert.equal(w10.extractionReady, true);

  const w20 = quarantineEscalation(20);
  assert.equal(w20.acidRain, true);
  assert.equal(w20.frenzyHorde, false);
  assert.equal(w20.extractionReady, true);

  const w30 = quarantineEscalation(30);
  assert.equal(w30.acidRain, true);
  assert.equal(w30.frenzyHorde, true);
  assert.equal(w30.bloodMoon, false);

  const w40 = quarantineEscalation(40);
  assert.equal(w40.bloodMoon, true);
  assert.equal(w40.doubleBoss, true);

  const w41 = quarantineEscalation(41);
  assert.equal(w41.bloodMoon, true);
  assert.equal(w41.doubleBoss, false);
});

test('Day 26: Endless Extraction Evac doubles score and cores when accepted', () => {
  const evac = extractionRewards(12500, 10, true);
  assert.equal(evac.extracted, true);
  assert.equal(evac.score, 25000);
  assert.equal(evac.cores, 20);

  const stay = extractionRewards(12500, 10, false);
  assert.equal(stay.extracted, false);
  assert.equal(stay.score, 12500);
  assert.equal(stay.cores, 10);
});

test('Day 26 Bug Fix 1: Endless wave 30+ zombie HP clamps safely below 32-bit integer overflow', () => {
  assert.equal(clampZombieHp(3_500_000_000), MAX_SAFE_ZOMBIE_HP);
  assert.equal(clampZombieHp(Infinity), MAX_SAFE_ZOMBIE_HP);
  assert.equal(clampZombieHp(-50), 1);
  assert.equal(clampZombieHp(340), 340);
});

test('Day 26 Bug Fix 2: Endless waves 50+ always spawn non-zero enemies', () => {
  for (const w of [30, 40, 50, 75, 100]) {
    const plan = wavePlan(w);
    assert.ok(plan.count >= 1, `Wave ${w} should have >= 1 enemies, got ${plan.count}`);
  }
});
