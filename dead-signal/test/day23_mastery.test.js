import test from 'node:test';
import assert from 'node:assert/strict';

import { MASTERY_MILESTONES, masteryForKills } from '../js/shop.js';
import { recordWeaponKill, weaponKillsFor } from '../js/career.js';
import { ViewModel } from '../js/weapons.js';

function makeMockStorage() {
  const store = new Map();
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
    clear() { store.clear(); },
  };
}

test('Day 23: MASTERY_MILESTONES defines 250, 500, 1000, and 2500 kill tiers', () => {
  assert.equal(MASTERY_MILESTONES.length, 4);
  assert.deepEqual(
    MASTERY_MILESTONES.map((m) => m.kills),
    [250, 500, 1000, 2500],
  );
  assert.equal(masteryForKills(0).tier, null);
  assert.equal(masteryForKills(0).reticle, 'default');
  assert.equal(masteryForKills(250).tier, 'bronze');
  assert.equal(masteryForKills(250).reticle, 'night');
  assert.equal(masteryForKills(500).tier, 'woodland');
  assert.equal(masteryForKills(500).reticle, 'green');
  assert.equal(masteryForKills(1000).tier, 'carbon');
  assert.equal(masteryForKills(1000).reticle, 'reddot');
  assert.equal(masteryForKills(2500).tier, 'gold');
  assert.equal(masteryForKills(2500).reticle, 'gold');
});

test('Day 23: recordWeaponKill persists per-weapon kills across runs', () => {
  globalThis.localStorage = makeMockStorage();
  assert.equal(weaponKillsFor('vector9'), 0);
  recordWeaponKill('vector9', 150);
  recordWeaponKill('vector9', 100);
  assert.equal(weaponKillsFor('vector9'), 250);
  assert.equal(masteryForKills(weaponKillsFor('vector9')).tier, 'bronze');
});

test('Day 23 Bug Fix: ViewModel inspect [Y] is blocked while firing/reloading and cancels cleanly', () => {
  const vm = new ViewModel({ add() {} }, {});
  assert.equal(vm.isInspecting(), false);

  // Blocked while firing
  assert.equal(vm.triggerInspect({ firing: true }), false);
  assert.equal(vm.isInspecting(), false);

  // Blocked while reloading
  assert.equal(vm.triggerInspect({ reloading: true }), false);
  assert.equal(vm.isInspecting(), false);

  // Succeeds when idle
  assert.equal(vm.triggerInspect({ firing: false, reloading: false, ads: false }), true);
  assert.equal(vm.isInspecting(), true);

  // Cancels cleanly if firing starts mid-inspect
  vm.update(0.016, { firing: true });
  assert.equal(vm.isInspecting(), false);
});
