import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TECH_BRANCHES,
  TECH_TREE,
  techById,
  techCost,
  techLevel,
  techModifiers,
} from '../js/shop.js';

import {
  loadCareer,
  recordRun,
  awardCores,
  coreBalance,
  techLevels,
  buyTech,
} from '../js/career.js';

// Mock localStorage for Node.js test environment
function makeMockStorage({ throwOnSet = false } = {}) {
  const store = new Map();
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      if (throwOnSet) throw new Error('QuotaExceededError: private browsing');
      store.set(k, String(v));
    },
    removeItem(k) { store.delete(k); },
    clear() { store.clear(); },
  };
}

test('Day 22: TECH_TREE defines all 4 branches and 8 permanent perks', () => {
  assert.deepEqual(TECH_BRANCHES, ['LOGISTICS', 'WEAPONRY', 'ENGINEERING', 'SURVIVAL']);
  assert.equal(TECH_TREE.length, 8);
  assert.ok(techById('logi_ammo'));
  assert.ok(techById('logi_medkit'));
  assert.ok(techById('logi_salvage'));
  assert.ok(techById('weap_ads'));
  assert.ok(techById('weap_melee'));
  assert.ok(techById('eng_barricade'));
  assert.ok(techById('eng_turret'));
  assert.ok(techById('surv_life'));
});

test('Day 22: techModifiers computes exact per-level bonuses and neutral defaults', () => {
  const empty = techModifiers({});
  assert.equal(empty.reserveAmmoMul, 1);
  assert.equal(empty.medkits, 0);
  assert.equal(empty.startSalvage, 0);
  assert.equal(empty.adsSpeedMul, 1);
  assert.equal(empty.meleeStaminaMul, 1);
  assert.equal(empty.plankHpMul, 1);
  assert.equal(empty.turretMagMul, 1);
  assert.equal(empty.extraLives, 0);

  const maxed = techModifiers({
    logi_ammo: 3,
    logi_medkit: 2,
    logi_salvage: 3,
    weap_ads: 3,
    weap_melee: 3,
    eng_barricade: 2,
    eng_turret: 2,
    surv_life: 1,
  });
  assert.ok(Math.abs(maxed.reserveAmmoMul - 1.45) < 1e-6);
  assert.equal(maxed.medkits, 2);
  assert.equal(maxed.startSalvage, 6);
  assert.ok(Math.abs(maxed.adsSpeedMul - 1.15) < 1e-6);
  assert.ok(Math.abs(maxed.meleeStaminaMul - 0.70) < 1e-6);
  assert.ok(Math.abs(maxed.plankHpMul - 1.50) < 1e-6);
  assert.ok(Math.abs(maxed.turretMagMul - 1.40) < 1e-6);
  assert.equal(maxed.extraLives, 1);
});

test('Day 22: Relay Signal Cores persist across runs and buyTech upgrades levels', () => {
  globalThis.localStorage = makeMockStorage();

  assert.equal(coreBalance(), 0);
  awardCores(5);
  assert.equal(coreBalance(), 5);

  const r1 = buyTech('logi_ammo'); // costs 1
  assert.equal(r1.ok, true);
  assert.equal(r1.level, 1);
  assert.equal(coreBalance(), 4);

  const r2 = buyTech('surv_life'); // costs 12, should fail
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'cores');
  assert.equal(techLevels().logi_ammo, 1);
});

test('Day 22 Bug Fix 1: Private browsing localStorage failure falls back gracefully in memory', () => {
  globalThis.localStorage = makeMockStorage({ throwOnSet: true });
  const c = awardCores(4);
  assert.equal(c, 4);
  assert.equal(coreBalance(), 4);
  const res = buyTech('logi_ammo');
  assert.equal(res.ok, true);
  assert.equal(coreBalance(), 3);
});

test('Day 22 Bug Fix 2: Negative legacy bestWave values clamp to 0', () => {
  globalThis.localStorage = makeMockStorage();

  recordRun({ mode: 'survival', wave: -1, kills: 10, headshots: 2, accuracy: 20, credits: 50, bosses: 0, cleared: false });
  assert.equal(loadCareer().bestWave.survival, 0);

  recordRun({ mode: 'survival', wave: 4, kills: 20, headshots: 5, accuracy: 50, credits: 100, bosses: 0, cleared: false });
  assert.equal(loadCareer().bestWave.survival, 4);
});
