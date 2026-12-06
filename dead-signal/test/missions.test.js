import test from 'node:test';
import assert from 'node:assert/strict';
import { STORY_ACTS, storyBeatForWave, rollWaveMission, advanceMission } from '../js/missions.js';

test('Story acts cover Waves 1-12 and transition to Overtime for Wave 13+', () => {
  assert.equal(STORY_ACTS.length, 4);
  const w1 = storyBeatForWave(1);
  assert.equal(w1.act, 1);
  assert.ok(w1.actTitle.includes('BLACKOUT'));
  assert.ok(w1.radio.length > 20);

  const w6 = storyBeatForWave(6);
  assert.equal(w6.act, 2);
  assert.ok(w6.radio.includes('Howler'));

  const w12 = storyBeatForWave(12);
  assert.equal(w12.act, 4);
  assert.ok(w12.radio.includes('CHOPPER'));

  const w14 = storyBeatForWave(14);
  assert.equal(w14.act, 5);
  assert.ok(w14.actTitle.includes('OVERTIME'));
});

test('Wave 1 starts with Blade Initiate and boss waves roll Boss Slayer', () => {
  const m1 = rollWaveMission(1, { hasGun: false, hasBoss: false });
  assert.equal(m1.id, 'blade_initiate');
  assert.equal(m1.kind, 'melee_kill');
  assert.equal(m1.target, 4);

  const m3 = rollWaveMission(3, { hasGun: true, hasBoss: true });
  assert.equal(m3.id, 'boss_slayer');
  assert.equal(m3.reward.cores, 1);
});

test('advanceMission tracks progress, completes once, and awards rewards', () => {
  let m = rollWaveMission(1);
  for (let i = 0; i < 3; i++) {
    const step = advanceMission(m, { type: 'kill', melee: true });
    m = step.mission;
    assert.equal(step.justCompleted, false);
    assert.equal(step.reward, null);
  }
  const finalStep = advanceMission(m, { type: 'kill', melee: true });
  assert.equal(finalStep.justCompleted, true);
  assert.equal(finalStep.mission.completed, true);
  assert.equal(finalStep.reward.credits, 60);

  // Subsequent events do not re-trigger rewards
  const extra = advanceMission(finalStep.mission, { type: 'kill', melee: true });
  assert.equal(extra.justCompleted, false);
  assert.equal(extra.reward, null);
});

test('Untouchable mission only completes on zero-damage wave clear', () => {
  const untouchable = {
    id: 'untouchable',
    title: 'UNTOUCHABLE',
    desc: 'Clear Wave With Zero HP Lost',
    kind: 'no_damage_clear',
    progress: 0,
    target: 1,
    completed: false,
    reward: { credits: 95, xp: 75, cores: 0, salvage: 0 },
  };
  const failed = advanceMission(untouchable, { type: 'waveClear', tookDamage: true });
  assert.equal(failed.justCompleted, false);

  const cleared = advanceMission(untouchable, { type: 'waveClear', tookDamage: false });
  assert.equal(cleared.justCompleted, true);
  assert.equal(cleared.reward.credits, 95);
});
