import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EXTREME_MUTATIONS,
  utcDayKey,
  challengeFor,
  finalizeContractScore,
} from '../js/challenges.js';

import {
  recordLadder,
  ladderFor,
  clearLadder,
  rankBadgeFor,
} from '../js/ladder.js';

function makeMockStorage() {
  const store = new Map();
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
    clear() { store.clear(); },
  };
}

test('Day 25: EXTREME_MUTATIONS defines Fog of War, Glass Cannon, Crawl Space, and Heavy Metal', () => {
  assert.deepEqual(Object.keys(EXTREME_MUTATIONS), ['fogOfWar', 'glassCannon', 'crawlSpace', 'heavyMetal']);
  assert.equal(EXTREME_MUTATIONS.fogOfWar.mods.noRadar, true);
  assert.equal(EXTREME_MUTATIONS.glassCannon.mods.damageMul, 3.0);
  assert.equal(EXTREME_MUTATIONS.glassCannon.mods.oneHitKill, true);
  assert.equal(EXTREME_MUTATIONS.crawlSpace.mods.crawlSpace, true);
  assert.equal(EXTREME_MUTATIONS.heavyMetal.mods.disablePistol, true);
  assert.equal(EXTREME_MUTATIONS.heavyMetal.mods.startWeapon, 4);
  assert.equal(EXTREME_MUTATIONS.heavyMetal.mods.noReloadReduction, true);
});

test('Day 25 Bug Fix 1: Daily challenge seed & key use UTC date and do not drift across timezones', () => {
  const d1 = new Date('2026-12-02T23:30:00Z');
  const d2 = new Date('2026-12-02T00:30:00Z');
  assert.equal(utcDayKey(d1), '2026-12-02');
  assert.equal(utcDayKey(d2), '2026-12-02');

  const c1 = challengeFor('daily', d1);
  const c2 = challengeFor('daily', d2);
  assert.equal(c1.id, c2.id);
  assert.equal(c1.seed, c2.seed);
  assert.equal(c1.name, c2.name);
});

test('Day 25 Bug Fix 2: finalizeContractScore never applies scoreMul twice on victory', () => {
  assert.equal(finalizeContractScore(12500, 1.5, true), 12500);
  assert.equal(finalizeContractScore(10000, 1.5, false), 15000);
});

test('Day 25: Daily leaderboard ranks top 5 runs and assigns GOLD/SILVER/BRONZE badges', () => {
  globalThis.localStorage = makeMockStorage();
  clearLadder('daily:2026-12-02');

  const r1 = recordLadder('daily:2026-12-02', { score: 8500, wave: 7, kills: 140, seed: 12345 });
  const r2 = recordLadder('daily:2026-12-02', { score: 12000, wave: 9, kills: 210, seed: 12345 });
  const r3 = recordLadder('daily:2026-12-02', { score: 6000, wave: 6, kills: 95, seed: 12345 });

  assert.equal(r1.rank, 1);
  assert.equal(r1.badge, 'GOLD');
  assert.equal(r2.rank, 1);
  assert.equal(r2.badge, 'GOLD');
  assert.equal(r3.rank, 3);
  assert.equal(r3.badge, 'BRONZE');

  assert.equal(rankBadgeFor(2), 'SILVER');
  assert.equal(ladderFor('daily:2026-12-02').length, 3);
});
