import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORY_ACTS,
  storyBeatForWave,
  rollWaveMission,
  advanceMission,
  chapterForWave,
  chapterStarterLoadout,
} from '../js/missions.js';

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

test('Story chapters map waves 1-12 and scale starter loadouts for Chapters 2-4', () => {
  assert.equal(chapterForWave(1).act, 1);
  assert.equal(chapterForWave(4).act, 2);
  assert.equal(chapterForWave(9).act, 3);
  assert.equal(chapterForWave(12).act, 4);

  const l1 = chapterStarterLoadout(1);
  assert.equal(l1.startWave, 1);
  assert.equal(l1.unlockedWeapons.length, 0);

  const l2 = chapterStarterLoadout(2);
  assert.equal(l2.startWave, 4);
  assert.deepEqual(l2.unlockedWeapons, [0, 1]);
  assert.ok(l2.bonusCredits >= 180 && l2.bonusArmor >= 50);

  const l4 = chapterStarterLoadout(4);
  assert.equal(l4.startWave, 10);
  assert.equal(l4.unlockedWeapons.length, 4);
});

test('New tactical missions advance on melee hits, barricades, lurkers, depot, weakpoint, and iron guard', () => {
  const blade = advanceMission({ id: 'blade_dancer', title: 'BLADE DANCER', desc: 'x', kind: 'melee_hit', progress: 0, target: 4, completed: false, reward: { credits: 75 } }, { type: 'meleeHit', count: 4 });
  assert.equal(blade.justCompleted, true);

  const bar = advanceMission({ id: 'fortify_line', title: 'FORTIFY', desc: 'x', kind: 'barricade', progress: 1, target: 2, completed: false, reward: { credits: 80, salvage: 2 } }, { type: 'barricade' });
  assert.equal(bar.justCompleted, true);

  const lurk = advanceMission({ id: 'lights_out', title: 'LIGHTS OUT', desc: 'x', kind: 'lurker', progress: 1, target: 2, completed: false, reward: { credits: 95 } }, { type: 'kill', lurker: true });
  assert.equal(lurk.justCompleted, true);

  const depot = advanceMission({ id: 'depot_prep', title: 'ARMED', desc: 'x', kind: 'depot', progress: 0, target: 1, completed: false, reward: { credits: 60 } }, { type: 'depot' });
  assert.equal(depot.justCompleted, true);

  const ironFail = advanceMission({ id: 'iron_guard', title: 'IRON', desc: 'x', kind: 'hp_above_half_clear', progress: 0, target: 1, completed: false, reward: { credits: 85, armor: 15 } }, { type: 'waveClear', hpRatio: 0.4 });
  assert.equal(ironFail.justCompleted, false);

  const ironOk = advanceMission({ id: 'iron_guard', title: 'IRON', desc: 'x', kind: 'hp_above_half_clear', progress: 0, target: 1, completed: false, reward: { credits: 85, armor: 15 } }, { type: 'waveClear', hpRatio: 0.75 });
  assert.equal(ironOk.justCompleted, true);
  assert.equal(ironOk.reward.armor, 15);
});
