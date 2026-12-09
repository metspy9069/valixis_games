import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readPersistent,
  writePersistent,
  removePersistent,
  serializeRunCheckpoint,
  parseRunCheckpoint,
} from '../js/storage.js';

test('serializeRunCheckpoint and parseRunCheckpoint round-trip Infinity reserves and all run state', () => {
  const raw = serializeRunCheckpoint({
    wave: 7,
    endlessMode: true,
    selectedClass: 'recon',
    health: 82,
    maxHealth: 100,
    armor: 50,
    score: 12450,
    credits: 640,
    creditsEarned: 880,
    salvage: 35,
    kills: 118,
    headshots: 44,
    bossesKilled: 2,
    opLevel: 4,
    opXp: 65,
    opDamageMul: 1.15,
    meleeOnly: false,
    meleeTier: 2,
    weapon: 2,
    unlocked: [true, true, true, false, false],
    mag: [15, 32, 6, 10, 50],
    reserve: [Infinity, 120, 24, 40, 150],
    attachment: [null, 'redDot', 'laser', null, null],
    upgrades: { damage: 2, reload: 1 },
    perks: ['vampire', 'demolitionist'],
    throwables: { frag: 3, molotov: 1, pipeBomb: 1, flare: 2 },
    traps: { claymore: 2, sentry: 1, barbedwire: 2 },
  });

  assert.ok(raw && raw.length < 3600, 'Checkpoint JSON must stay compact enough for cookie mirror');
  const parsed = parseRunCheckpoint(raw);
  assert.equal(parsed.wave, 7);
  assert.equal(parsed.endlessMode, true);
  assert.equal(parsed.selectedClass, 'recon');
  assert.equal(parsed.reserve[0], Infinity);
  assert.equal(parsed.reserve[1], 120);
  assert.deepEqual(parsed.perks, ['vampire', 'demolitionist']);
  assert.equal(parsed.upgrades.damage, 2);
});

test('readPersistent falls back to document.cookie when localStorage is unavailable', () => {
  const prevDoc = globalThis.document;
  const cookieJar = new Map();
  globalThis.document = {
    get cookie() {
      return Array.from(cookieJar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    },
    set cookie(str) {
      const [pair, ...attrs] = str.split(';');
      const eq = pair.indexOf('=');
      if (eq < 0) return;
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (attrs.some((a) => a.trim().toLowerCase() === 'max-age=0')) cookieJar.delete(k);
      else cookieJar.set(k, v);
    },
  };
  try {
    writePersistent('testKey', '{"ok":true}');
    assert.equal(readPersistent('testKey'), '{"ok":true}');
    removePersistent('testKey');
    assert.equal(readPersistent('testKey'), null);
  } finally {
    globalThis.document = prevDoc;
  }
});
