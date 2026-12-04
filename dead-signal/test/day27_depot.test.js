import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canAfford,
  BLACK_MARKET_DEALS,
  rollBlackMarketDeals,
  computeQuickRestock,
} from '../js/shop.js';

test('Day 27 Bug Fix 1: canAfford strictly rejects exact cost minus 1 credit', () => {
  assert.equal(canAfford(80, 80), true);
  assert.equal(canAfford(79, 80), false);
  assert.equal(canAfford(79.9, 80), false);
  assert.equal(canAfford(0, 1), false);
  assert.equal(canAfford(NaN, 80), false);
});

test('Day 27: Black Market Deals rotate between waves with discounted prices', () => {
  assert.equal(BLACK_MARKET_DEALS.length, 4);
  const w1 = rollBlackMarketDeals(1);
  const w2 = rollBlackMarketDeals(2);
  assert.equal(w1.length, 2);
  assert.equal(w2.length, 2);
  assert.notEqual(w1[0].id, w2[0].id);
});

test('Day 27: Quick Restock [R] buys missing ammo and armor within credit budget', () => {
  const full = computeQuickRestock(200, { needsAmmo: true, needsArmor: true });
  assert.equal(full.boughtAmmo, true);
  assert.equal(full.boughtArmor, true);
  assert.equal(full.totalCost, 165);
  assert.equal(full.remainingCredits, 35);

  const partial = computeQuickRestock(90, { needsAmmo: true, needsArmor: true });
  assert.equal(partial.boughtAmmo, true);
  assert.equal(partial.boughtArmor, false);
  assert.equal(partial.totalCost, 80);
  assert.equal(partial.remainingCredits, 10);

  const broke = computeQuickRestock(79, { needsAmmo: true, needsArmor: true });
  assert.equal(broke.boughtAmmo, false);
  assert.equal(broke.boughtArmor, false);
  assert.equal(broke.totalCost, 0);
});
