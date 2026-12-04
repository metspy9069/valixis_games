import test from 'node:test';
import assert from 'node:assert/strict';

import {
  KILL_WEAPON_UNLOCKS,
  xpNeededForLevel,
  applyOperatorXp,
} from '../js/data.js';
import { SURVIVAL_TARGET_WAVE, VICTORY_CORE_BONUS } from '../js/waves.js';

test('Operator XP curve scales cleanly and handles multi-level-up', () => {
  assert.equal(xpNeededForLevel(1), 100);
  assert.equal(xpNeededForLevel(2), 175);

  const step1 = applyOperatorXp({ level: 1, xp: 0 }, 60);
  assert.equal(step1.level, 1);
  assert.equal(step1.xp, 60);
  assert.equal(step1.levelsGained, 0);
  assert.equal(step1.damageMul, 1);

  const lvlUp = applyOperatorXp({ level: 1, xp: 60 }, 220); // 280 total -> L1(100) + L2(175) = 275, 5 leftover -> L3
  assert.equal(lvlUp.level, 3);
  assert.equal(lvlUp.xp, 5);
  assert.equal(lvlUp.levelsGained, 2);
  assert.ok(Math.abs(lvlUp.damageMul - 1.10) < 1e-6);
});

test('Scavenger weapon unlocks and Wave 12 Victory Extraction constants are valid', () => {
  assert.equal(KILL_WEAPON_UNLOCKS.length, 5);
  assert.deepEqual(KILL_WEAPON_UNLOCKS.map((u) => u.kills), [5, 15, 30, 50, 80]);
  assert.equal(SURVIVAL_TARGET_WAVE, 12);
  assert.equal(VICTORY_CORE_BONUS, 5);
});
