import test from 'node:test';
import assert from 'node:assert/strict';

import { migrateCareer } from '../js/career.js';
import { wavePlan } from '../js/waves.js';
import {
  SHOP_ITEMS,
  TECH_TREE,
  MASTERY_MILESTONES,
  techModifiers,
  masteryForKills,
  canAfford,
  computeQuickRestock,
} from '../js/shop.js';
import { SURVIVOR_CLASSES, RUN_PERKS } from '../js/data.js';
import { EXTREME_MUTATIONS } from '../js/challenges.js';
import { quarantineEscalation } from '../js/endless.js';

test('Day 28: Legacy v1 career save migrates cleanly to v2 without wiping progress', () => {
  const legacyV1 = {
    version: 1,
    runs: 14,
    kills: 820,
    headshots: 310,
    bosses: 4,
    bestWave: { survival: 12, daily: -1, weekly: 9 },
    history: [{ date: '2026-11-01', mode: 'survival', wave: 12, kills: 150, accuracy: 62, credits: 1400, cleared: false }],
    streak: { count: 3, best: 5, lastDay: '2026-11-01' },
  };

  const migrated = migrateCareer(legacyV1);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.runs, 14);
  assert.equal(migrated.kills, 820);
  assert.equal(migrated.headshots, 310);
  assert.equal(migrated.bosses, 4);
  assert.equal(migrated.bestWave.survival, 12);
  assert.equal(migrated.bestWave.daily, 0); // clamped from -1
  assert.equal(migrated.bestWave.weekly, 9);
  assert.equal(migrated.history.length, 1);
  assert.equal(migrated.streak.count, 3);
  assert.equal(migrated.cores, 0);
  assert.deepEqual(migrated.tech, {});
  assert.deepEqual(migrated.weaponKills, {});
});

test('Day 28: Credit economy Waves 1-8 funds ammo refills plus Longshot 7 and Ripper LMG', () => {
  const rifleCost = SHOP_ITEMS.find((i) => i.id === 'rifle').baseCost; // 240
  const ripperCost = SHOP_ITEMS.find((i) => i.id === 'ripper').baseCost; // 560
  const ammoCost = SHOP_ITEMS.find((i) => i.id === 'ammo').baseCost; // 80

  let credits = 0;
  for (let w = 1; w <= 8; w++) {
    const plan = wavePlan(w);
    credits += plan.count * 14 + 45 * w + (plan.boss ? 150 : 0);
  }

  // Buy 4 ammo refills, 2 armor plates, Longshot 7, and Ripper LMG
  const spend = ammoCost * 4 + 85 * 2 + rifleCost + ripperCost;
  assert.ok(canAfford(credits, spend), `Expected >= ${spend} CR by Wave 8, got ${credits} CR`);
});

test('Day 28 Milestone 4: Complete Week 4 meta-progression systems integrate cleanly', () => {
  assert.equal(TECH_TREE.length, 8);
  assert.equal(MASTERY_MILESTONES.length, 4);
  assert.equal(Object.keys(SURVIVOR_CLASSES).length, 3);
  assert.equal(RUN_PERKS.length, 12);
  assert.equal(Object.keys(EXTREME_MUTATIONS).length, 4);

  const tech = techModifiers({ logi_ammo: 2, eng_barricade: 1, surv_life: 1 });
  assert.ok(tech.reserveAmmoMul > 1.29 && tech.plankHpMul === 1.25 && tech.extraLives === 1);

  const mastery = masteryForKills(1000);
  assert.equal(mastery.tier, 'carbon');
  assert.equal(mastery.reticle, 'reddot');

  const restock = computeQuickRestock(165, { needsAmmo: true, needsArmor: true });
  assert.equal(restock.boughtAmmo, true);
  assert.equal(restock.boughtArmor, true);
  assert.equal(restock.remainingCredits, 0);

  const esc40 = quarantineEscalation(40);
  assert.equal(esc40.acidRain && esc40.frenzyHorde && esc40.bloodMoon && esc40.extractionReady, true);
});
