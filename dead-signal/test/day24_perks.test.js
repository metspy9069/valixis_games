import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SURVIVOR_CLASSES,
  RUN_PERKS,
  rollPerkChoices,
  computeMovementSpeed,
  applyVampireHeal,
} from '../js/data.js';

test('Day 24: 3 Survivor Classes & 12 Active Perks are registered', () => {
  assert.deepEqual(Object.keys(SURVIVOR_CLASSES), ['enforcer', 'recon', 'medic']);
  assert.equal(SURVIVOR_CLASSES.enforcer.shotgunDmgMul, 1.25);
  assert.equal(SURVIVOR_CLASSES.enforcer.startArmor, 75);
  assert.equal(SURVIVOR_CLASSES.enforcer.knockbackImmune, true);

  assert.equal(SURVIVOR_CLASSES.recon.sniperAdsMul, 1.4);
  assert.equal(SURVIVOR_CLASSES.recon.moveSpeedMul, 1.15);
  assert.equal(SURVIVOR_CLASSES.recon.revealLurkers, true);

  assert.equal(SURVIVOR_CLASSES.medic.healMul, 1.5);
  assert.equal(SURVIVOR_CLASSES.medic.lowHpRegen, 2.5);
  assert.equal(SURVIVOR_CLASSES.medic.throwableCapMul, 2);

  assert.equal(RUN_PERKS.length, 12);
});

test('Day 24: rollPerkChoices returns 3 unique unowned perks', () => {
  const choices = rollPerkChoices(['headhunter', 'vampire']);
  assert.equal(choices.length, 3);
  const ids = new Set(choices.map((c) => c.id));
  assert.equal(ids.size, 3);
  assert.equal(ids.has('headhunter'), false);
  assert.equal(ids.has('vampire'), false);
});

test('Day 24 Bug Fix 1: Rapid sprint toggling does not stack movement speed exponentially', () => {
  let speed = 0;
  for (let i = 0; i < 50; i++) {
    // Toggle sprint on and off repeatedly
    speed = computeMovementSpeed(4.6, {
      sprinting: i % 2 === 0,
      sprintMul: 1.58,
      classSpeedMul: 1.15,
      perkSpeedMul: 1.1,
    });
  }
  const expectedWalk = computeMovementSpeed(4.6, { sprinting: false, sprintMul: 1.58, classSpeedMul: 1.15, perkSpeedMul: 1.1 });
  assert.ok(Math.abs(speed - expectedWalk) < 1e-6);
});

test('Day 24 Bug Fix 2: Vampire healing strictly ignores explosive self-damage', () => {
  // Normal zombie kill heals +4 HP
  assert.equal(applyVampireHeal(60, 100, { isSelfDamage: false, source: 'kill', amount: 4 }), 64);

  // Explosive self-damage must NOT trigger vampire healing
  assert.equal(applyVampireHeal(60, 100, { isSelfDamage: true, source: 'self_explosion', amount: 4 }), 60);
  assert.equal(applyVampireHeal(60, 100, { isSelfDamage: false, source: 'self_explosion', amount: 4 }), 60);
});
