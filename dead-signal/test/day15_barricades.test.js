import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Barricade, BarricadeManager, BARRICADE_CONFIG } from '../js/barricade.js';
import { Zombie } from '../js/zombie.js';
import { resolveCircle } from '../js/world.js';

test('Day 15: Barricade board building (1 to 5), dynamic collider thickness & activation', () => {
  const barricade = new Barricade({
    x: 0,
    y: 0,
    z: 10,
    width: 2.8,
    angle: 0,
    initialBoards: 0,
  });

  // 1. Initial state with 0 boards
  assert.equal(barricade.boards.length, 0, 'Barricade starts with 0 boards');
  assert.equal(barricade.collider.active, false, 'Collider must be inactive when 0 boards installed');

  // 2. Add boards one by one up to maxBoards (5)
  for (let i = 1; i <= 5; i++) {
    const res = barricade.repairBoard();
    assert.equal(res.repaired, true, `Board ${i} repaired successfully`);
    assert.equal(res.remainingBoards, i, `Barricade now has ${i} boards`);
    assert.equal(barricade.collider.active, true, 'Collider active when at least 1 board installed');
    assert.equal(barricade.boards[i - 1].hp, BARRICADE_CONFIG.woodBoardHp, `Board ${i} starts at full HP`);
    assert.equal(res.score, BARRICADE_CONFIG.scorePerBoard, 'Awards 25 score per board');
  }

  // 3. Attempting to add beyond maxBoards (5) returns false
  const overCap = barricade.repairBoard();
  assert.equal(overCap, false, 'Cannot repair past 5 maximum boards');
  assert.equal(barricade.boards.length, 5, 'Board count remains capped at 5');
});

test('Day 15: Bug Fix 1 — No player walking through partially boarded barricade; collider deactivated when 0 boards remaining', () => {
  const barricade = new Barricade({
    x: 0,
    y: 0,
    z: 0,
    width: 3.0,
    angle: 0,
    initialBoards: 2, // Partially boarded window/doorway
  });

  const colliders = [barricade.collider];
  const playerRadius = 0.35;

  // Player attempts to walk through partially boarded barricade along Z axis from z = -1.0 to z = 0.0
  const playerPos = new THREE.Vector3(0, 0, -0.6);
  resolveCircle(colliders, playerPos, playerRadius);
  assert.ok(
    playerPos.z < -0.35,
    `Partially boarded barricade must block player movement (player pushed back to z=${playerPos.z.toFixed(2)})`
  );

  // Damage and break both boards
  barricade.damage(80);
  assert.equal(barricade.boards.length, 1, '1 board remaining after first break');
  assert.equal(barricade.collider.active, true, 'Collider remains active with 1 board');

  barricade.damage(80);
  assert.equal(barricade.boards.length, 0, '0 boards remaining after second break');
  assert.equal(barricade.collider.active, false, 'Collider deactivated upon total board destruction');

  // Player now walks through freely without clipping or phantom collision
  const walkThroughPos = new THREE.Vector3(0, 0, 0);
  resolveCircle(colliders, walkThroughPos, playerRadius);
  assert.equal(walkThroughPos.z, 0, 'Player can pass through destroyed barricade without collision obstruction');
});

test('Day 15: Bug Fix 2 — Zombie attacks cannot hit player through intact barricade; attacks damage and tear boards down one by one', () => {
  const barricade = new Barricade({
    x: 0,
    y: 0,
    z: 0,
    width: 2.8,
    angle: 0,
    initialBoards: 3,
  });

  const playerPos = new THREE.Vector3(0, 0, 1.2);
  const zombiePos = new THREE.Vector3(0, 0, -1.2);

  // Line between zombie and player is blocked by barricade
  assert.equal(barricade.isSegmentBlocked(zombiePos, playerPos), true, 'Barricade blocks segment between zombie and player');

  const zombie = new Zombie('walker', zombiePos);
  zombie.damage = 30;
  zombie.state = 'attack';
  zombie.windup = 0.40;
  zombie.struck = false;

  let playerDamageReceived = 0;
  let particlesSpawned = false;
  let tearAudioTriggered = false;

  const ctx = {
    playerPos,
    damage: (dmg) => { playerDamageReceived += dmg; },
    findBarricadeBlocking: (pA, pB) => barricade.isSegmentBlocked(pA, pB) ? barricade : null,
    spawnParticles: () => { particlesSpawned = true; },
    audio: {
      barricadeTear: () => { tearAudioTriggered = true; },
      barricadeBreak: () => {},
      snarl: () => {},
    },
    panOf: () => 0,
  };

  // Step windup across strike threshold (0.42s)
  zombie.update(0.05, ctx);

  // Bug Fix 2 Verification:
  assert.equal(playerDamageReceived, 0, 'Player must receive ZERO damage through intact barricade planks');
  assert.equal(zombie.struck, true, 'Zombie strike committed');
  assert.equal(barricade.boards[2].hp, 50, 'Outermost board absorbed 30 damage (80 -> 50 HP)');
  assert.equal(tearAudioTriggered, true, 'Barricade tear audio triggered');

  // Continue strikes to break the top board
  zombie.struck = false;
  zombie.windup = 0.43;
  zombie.update(0.02, ctx); // 50 -> 20 HP
  assert.equal(barricade.boards[2].hp, 20);

  zombie.struck = false;
  zombie.windup = 0.43;
  zombie.update(0.02, ctx); // 20 -> -10 HP (breaks board)

  assert.equal(barricade.boards.length, 2, 'Top board shattered; 2 boards remain');
  assert.equal(playerDamageReceived, 0, 'Player still protected behind remaining boards');
});

test('Day 15: Corrugated steel upgrade triples durability and changes visual tier', () => {
  const barricade = new Barricade({
    x: 0,
    y: 0,
    z: 0,
    width: 2.8,
    angle: 0,
    initialBoards: 4,
  });

  assert.equal(barricade.tier, 'wood');
  assert.equal(barricade.boards[0].maxHp, 80);

  // Upgrade to steel
  const upgradeRes = barricade.upgradeToSteel();
  assert.equal(upgradeRes.upgraded, true, 'Barricade upgraded to steel');
  assert.equal(barricade.tier, 'steel', 'Tier is steel');
  assert.equal(barricade.collider.material, 'metal', 'Collider material changed to metal');
  assert.equal(barricade.collider.penCost, 25.0, 'Bullet penetration resistance increased');

  for (const b of barricade.boards) {
    assert.equal(b.tier, 'steel');
    assert.equal(b.maxHp, 240, 'Max HP scaled to 240 (3x wood HP)');
  }

  // Adding a board to a steel barricade automatically adopts steel tier
  barricade.repairBoard();
  assert.equal(barricade.boards.length, 5);
  assert.equal(barricade.boards[4].tier, 'steel');
  assert.equal(barricade.boards[4].hp, 240);

  // Damage steel board with 50 damage
  barricade.damage(50);
  assert.equal(barricade.boards[4].hp, 190, 'Steel board has 190 HP remaining (survives heavy hits)');
});

test('Day 15: Full integration test — horde choke point defense, player repair, and breach', () => {
  const manager = new BarricadeManager();
  const colliders = [];
  manager.initDefaultChokePoints(colliders);

  assert.equal(manager.barricades.length, 4, '4 strategic choke points initialized');
  assert.equal(colliders.length, 4, '4 colliders added to world');

  const northGate = manager.barricades[0];
  assert.equal(northGate.id, 'barr_north_gate');

  // Player at (0, 0, 10.0) is within repair distance of north gate (z = 8.5)
  const playerPos = new THREE.Vector3(0, 0, 10.0);
  assert.equal(northGate.canRepair(playerPos), false, 'Already full (5/5 boards)');

  // Zombie damages 2 boards away
  northGate.damage(80);
  northGate.damage(80);
  assert.equal(northGate.boards.length, 3, '3 boards left on north gate');
  assert.equal(northGate.canRepair(playerPos), true, 'Can now repair north gate');

  // Player repairs 1 board with KeyE
  let hammerPlayed = false;
  const updateRes = manager.update(0.016, playerPos, { KeyE: true }, {
    credits: 50,
    audio: { barricadeHammer: () => { hammerPlayed = true; } },
  });

  assert.ok(updateRes && updateRes.interactionResult, 'Repair interaction processed');
  assert.equal(updateRes.interactionResult.type, 'repair');
  assert.equal(northGate.boards.length, 4, 'Board count restored to 4');
  assert.equal(hammerPlayed, true, 'Hammer audio played');

  // Simulate complete breach: break all remaining boards
  northGate.damage(80);
  northGate.damage(80);
  northGate.damage(80);
  northGate.damage(80);

  assert.equal(northGate.boards.length, 0, 'All boards destroyed');
  assert.equal(northGate.collider.active, false, 'North gate breached — collider disabled');

  // Reset restores full fortification state
  manager.reset();
  assert.equal(northGate.boards.length, 5, 'Reset restores 5 boards');
  assert.equal(northGate.collider.active, true, 'Collider re-activated');
});
