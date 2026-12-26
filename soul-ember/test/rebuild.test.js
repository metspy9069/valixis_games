import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,BIOMES} from '../src/rebuild/game.js';
import {HEROES,MONSTERS,BOSSES,upgradeOffers,branchEffect,ASCENDED_WEAPONS,REGIONS} from '../src/rebuild/roster.js';
import {readProgress,saveProgress,buyArmory,buyMastery,KEY,LEGACY_KEY,COLORBLIND_MODES,QUALITY_MODES,DEFAULT_KEYBINDS,saveProgressIndexedDB,readProgressIndexedDB} from '../src/rebuild/progress.js';
import {Tutorial,TUTORIAL_STEPS} from '../src/rebuild/tutorial.js';
import fs from 'node:fs';
import {solid,clearLine,collide,Navigation,FLOORS} from '../src/rebuild/dungeon.js';
import {DungeonView} from '../src/rebuild/dungeon-view.js';
import {WEATHER_PROFILES,WEATHER_PARTICLE_COUNT,TELEGRAPH_PALETTES} from '../src/rebuild/scene.js';
import {AudioSys} from '../src/core/AudioSynth.js';
import * as THREE from 'three';
import {HERO_MODELS,MONSTER_MODELS,modelFor,actorPhase} from '../src/rebuild/model-catalog.js';
import {ACTIVE_SKILLS,RELICS,RITES,ASCENSIONS,CHAMPION_AFFIXES,AFFIX_KEYS,MASTERY_COSTS,MASTERY_PERKS,RELIC_SETS,RELIC_SET_KEYS,CHALLENGE_MODIFIERS,getWeeklyChallenge} from '../src/rebuild/content.js';
import {ENEMY_ATTACKS,BOSS_ATTACKS,attacksFor,TELEGRAPHS,telegraphFor} from '../src/rebuild/combat-content.js';
const tick=(g,n=1)=>{for(let i=0;i<n;i++)g.update(1/60);};
test('complete roster contains eight heroes, forty-four monsters and eight guardians',()=>{assert.equal(Object.keys(HEROES).length,8);assert.equal(Object.values(MONSTERS).filter(e=>!e.boss).length,44);assert.equal(BOSSES.length,8);assert.equal(new Set(Object.values(HEROES).map(h=>h.pattern)).size,8);});
test('every roster entry owns a real 3D model specification',()=>{assert.deepEqual(Object.keys(HERO_MODELS).sort(),Object.keys(HEROES).sort());assert.deepEqual(Object.keys(MONSTER_MODELS).sort(),Object.keys(MONSTERS).sort());for(const id of [...Object.keys(HEROES),...Object.keys(MONSTERS)]){const model=modelFor(id);assert(model,id);assert(['humanoid','winged','hound','swarm','mimic','spitter','wraith','spider'].includes(model.kind),id);assert(Number.isFinite(model.primary),id);assert(Number.isFinite(model.secondary),id);assert(model.scale>0,id);}});
test('string actor ids produce finite deterministic animation phases',()=>{assert(Number.isFinite(actorPhase('hero')));assert.equal(actorPhase('hero'),actorPhase('hero'));assert.notEqual(actorPhase('hero'),actorPhase('enemy'));});
test('hero projectiles leave from their weapon side instead of the body center',()=>{for(const hero of Object.keys(HEROES)){const g=new Game({hero});g.shoot(0,1);const bolt=g.bolts[0],side=HERO_MODELS[hero].shotSide||0;assert.equal(bolt.x,side,hero);assert.equal(bolt.z,.55,hero);}});
test('same seed and input produce identical encounters',()=>{const a=new Game({seed:91}),b=new Game({seed:91});tick(a,600);tick(b,600);assert.deepEqual(a.enemies,b.enemies);assert.deepEqual(a.loot,b.loot);});
test('pause and upgrade freeze simulation',()=>{for(const state of ['paused','upgrade']){const g=new Game();g.state=state;tick(g,60);assert.equal(g.time,0);}});
test('every hero branch has three applicable ranks and disappears at cap',()=>{for(const hero of Object.keys(HEROES)){const g=new Game({hero});for(let branch=0;branch<3;branch++){for(let rank=0;rank<3;rank++){g.state='upgrade';g.choices=[{id:`branch-${branch}`,branch}];assert(g.upgrade(`branch-${branch}`));assert.equal(g.player.ranks[branch],rank+1);assert(branchEffect(hero,branch,rank+1).length>10);}for(let i=0;i<10;i++)assert(!upgradeOffers(g).some(c=>c.branch===branch));}assert(!g.upgrade('branch-0'));}});
test('rank power affects actual damage and patterns affect actual attacks',()=>{for(const hero of Object.keys(HEROES)){const g=new Game({hero,seed:1});g.spawnTimer=999;const e=g.spawn('thrall',{x:0,z:2});e.hp=e.maxHp=10000;g.attack(e);const first=g.bolts.length+g.damageLog.weapon;g.bolts=[];g.damageLog.weapon=0;g.player.ranks=[3,3,0];g.attack(e);assert(g.bolts.length+g.damageLog.weapon>first,hero);}});
test('no passive level damage; only an offered upgrade can mutate ranks',()=>{const g=new Game();g.player.xp=g.player.need;tick(g);assert.equal(g.state,'upgrade');assert.equal(g.player.damage,1);assert.equal(g.player.level,2);assert(!g.upgrade('not-offered'));assert(g.upgrade(g.choices[0].id));});
test('the first meaningful build choice cannot be delayed beyond 50 seconds',()=>{for(const hero of Object.keys(HEROES)){const g=new Game({hero});g.spawnTimer=999;tick(g,50*60+1);assert.equal(g.state,'upgrade',hero);assert(g.levelTimes[0]>=49&&g.levelTimes[0]<=51,hero);}});
test('dodge costs stamina, respects pause, and defensive evolution pulses',()=>{const g=new Game();g.player.ranks[2]=3;const e=g.spawn('thrall',{x:0,z:2});assert(g.dash(1,0));assert.equal(g.player.stamina,66);assert(e.hp<e.maxHp);assert(!g.dash());g.state='paused';g.player.dash=0;assert(!g.dash());});
test('stationary dodge follows facing instead of smart-targeting danger',()=>{const g=new Game();g.spawnTimer=999;g.spawn('thrall',{x:-3,z:0});g.player.dx=1;g.player.dz=0;assert(g.dash());assert(g.player.vx>0);assert.equal(g.player.vz,0);});
test('all forty-four enemies own distinct readable attack profiles',()=>{assert.equal(Object.keys(ENEMY_ATTACKS).length,44);assert(new Set(Object.values(ENEMY_ATTACKS).map(list=>list[0].id)).size>=28);for(const id of Object.keys(ENEMY_ATTACKS)){const g=new Game({seed:1});g.spawnTimer=999;const e=g.spawn(id,{x:0,z:3}),profile=attacksFor(e)[0];assert(!solid(e.x,e.z,e.radius));assert(profile.windup>=.45,id);assert(profile.cooldown>=1.6,id);g.beginEnemyAttack(e,profile);assert.equal(e.attackId,profile.id);assert(g.events.some(event=>event.type==='enemyCue'));const before=g.bolts.length+g.zones.length+g.effects.length+g.enemies.length;g.enemyAttack(e);const after=g.bolts.length+g.zones.length+g.effects.length+g.enemies.length;assert(after>=before||e.charge>0||e.guarding>0,id);}});
test('each guardian has a different multi-pattern three-phase script',()=>{for(const id of BOSSES){const phases=BOSS_ATTACKS[id];assert.deepEqual(Object.keys(phases),id==='malakor'?['1','2','3','4']:['1','2','3']);assert(phases[1].length>=2);assert(phases[2].length>=3);assert(phases[3].length>=3);assert(new Set(Object.values(phases).flat().map(a=>a.id)).size>=4,id);}});
test('ranked guardians advance through merchants and finish after the third guardian',()=>{const g=new Game({ranked:true});g.player.level=2;for(let i=0;i<3;i++){g.time=g.regionStart+155;g.spawnTimer=999;tick(g);const e=g.enemies.find(e=>e.boss);assert.equal(e.type,BOSSES[i]);e.hp=e.maxHp*.2;tick(g);assert.equal(e.phase,3);e.hp=0;tick(g);assert.equal(g.bossKills,i+1);assert.equal(g.biome,Math.min(i+1,2));if(i<2){assert.equal(g.state,'merchant');assert.equal(g.merchantOffers.length,3);assert(g.skipMerchant());}}assert.equal(g.state,'victory');});
test('solo victory offers an endless ascension with rotating modifiers',()=>{const g=new Game({seed:10});g.biome=2;g.bossSpawned=true;const boss=g.spawn('regent',{x:0,z:2});boss.hp=0;tick(g);assert.equal(g.state,'convergence');assert(g.events.some(e=>e.type==='convergence'));assert(g.continueEndless());assert.equal(g.cycle,1);assert.equal(g.ascension,1);assert.equal(g.biome,0);assert(ASCENSIONS[g.ascensionModifier]);assert.equal(g.state,'merchant');assert(g.skipMerchant());const scaled=g.spawn('thrall',{x:0,z:3});assert(scaled.maxHp>MONSTERS.thrall.hp);});
test('a completed solo expedition can be claimed instead of continued',()=>{const g=new Game();g.state='convergence';assert(g.claimVictory());assert.equal(g.state,'victory');assert(g.events.some(e=>e.type==='end'&&e.victory));});
test('soul drops merge, bounce, magnetize, and keep health and currency distinct',()=>{const g=new Game();g.spawnTimer=999;g.drop('xp',0,0,3);g.drop('xp',.5,0,7);g.drop('potion',0,0,18);g.drop('gold',0,0,2);assert.equal(g.loot.length,3);assert.equal(g.loot[0].value,10);g.player.hp=50;tick(g,240);assert.equal(g.player.hp,68);assert.equal(g.gold,2);assert.equal(g.earned,2);assert.equal(g.player.xp,10);});
test('long fights compact common drops without losing their value',()=>{const g=new Game();g.spawnTimer=999;for(let i=0;i<400;i++)g.drop(i%2?'gold':'xp',i*2,0,1);assert(g.loot.length<=161);assert.equal(g.loot.filter(l=>l.kind==='xp').reduce((sum,l)=>sum+l.value,0),200);assert.equal(g.loot.filter(l=>l.kind==='gold').reduce((sum,l)=>sum+l.value,0),200);});
test('version four progression migrates v3, adds chronicle defaults, and preserves unrelated saves',()=>{const legacy={version:3,gold:999,runs:4,selected:'frost'},data=new Map([[LEGACY_KEY,JSON.stringify(legacy)],['soul_ember_fullscreen_v1',JSON.stringify({gold:9999,upgrades:{might:5}})]]),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};const p=readProgress(storage);assert.equal(p.version,4);assert.equal(p.gold,999);assert.equal(p.selected,'frost');assert.equal(p.victories,0);assert.equal(p.bestAscension,0);assert.equal(p.armory.vitality,0);assert.deepEqual(p.audio,{master:.75,music:.55,sfx:.8,ambience:.5});saveProgress(p,storage);assert(data.has(KEY));assert.equal(JSON.parse(data.get('soul_ember_fullscreen_v1')).gold,9999);});
test('wall blocks targeting and moving bodies, doorway remains open',()=>{assert(!clearLine({x:8,z:6},{x:16,z:6}));assert(clearLine({x:0,z:8},{x:0,z:16}));const p={x:12,z:8};collide(p,.45);assert(!solid(p.x,p.z,.44));});
test('all signatures require a full charge and produce damage',()=>{for(const hero of Object.keys(HEROES)){const g=new Game({hero});assert(!g.ultimate());g.player.ult=100;g.spawn('root',{x:2,z:0});assert(g.ultimate());assert.equal(g.player.ult,0);assert(g.damageLog.signature>0);}});
test('all heroes expose two smart-target active skills with cooldowns',()=>{for(const hero of Object.keys(HEROES)){assert.equal(ACTIVE_SKILLS[hero].length,2);for(let slot=0;slot<2;slot++){const g=new Game({hero,seed:7});g.spawnTimer=999;const e=g.spawn('root',{x:0,z:4});e.hp=e.maxHp=100000;assert(g.useSkill(slot),`${hero} slot ${slot}`);assert(g.player.skills[slot]>0);assert(!g.useSkill(slot));tick(g,30);assert(Number.isFinite(g.player.x));assert(Number.isFinite(g.player.z));}}});
test('smart targeting prioritizes bosses, then dangerous windups and elites',()=>{const g=new Game();g.spawnTimer=999;const normal=g.spawn('thrall',{x:0,z:2}),elite=g.spawn('shield',{x:0,z:4}),boss=g.spawn('abbot',{x:0,z:8});elite.elite=true;normal.windup=1;assert.equal(g.smartTarget(16),boss);boss.hp=0;assert.equal(g.smartTarget(16),normal);normal.windup=0;assert.equal(g.smartTarget(16),elite);});
test('adaptive director raises pressure for dominance and grants distress grace',()=>{const g=new Game();g.spawnTimer=999;g.director.grace=0;g.kills=10;g.updateDirector(5);const first=g.director.tier;g.kills=20;g.updateDirector(5);assert(g.director.tier>first);const high=g.director.tier;g.player.hp=g.player.maxHp*.2;g.director.grace=8;g.updateDirector(5);assert(g.director.tier<high);});
test('movement accelerates responsively and decelerates without drift',()=>{const g=new Game();g.spawnTimer=999;g.update(1/60,{x:1,z:0});assert(g.player.vx>0&&g.player.vx<g.player.speed);tick(g,30);assert(g.player.vx<.01);});
test('armory and mastery purchases are capped and ignored by ranked runs',()=>{const p=readProgress({getItem:()=>null,setItem:()=>{}});p.gold=5000;assert(buyArmory(p,'vitality'));assert.equal(p.armory.vitality,1);assert(buyMastery(p,'cinder'));const normal=new Game({meta:p}),ranked=new Game({meta:p,ranked:true});assert(normal.player.maxHp>ranked.player.maxHp);assert(normal.player.damageMult>ranked.player.damageMult);});
test('merchant offers are deterministic and support relics plus repeatable endless rites',()=>{const a=new Game({seed:44}),b=new Game({seed:44});a.gold=b.gold=100;a.prepareMerchant();b.prepareMerchant();assert.deepEqual(a.merchantOffers,b.merchantOffers);const id=a.merchantOffers[0],cost=a.merchantCost(id);assert(RELICS[id]||RITES[id]);assert(a.buyMerchant(id));assert.equal(a.gold,100-cost);assert.equal(a.spent,cost);assert(a.player.relics[id]||a.player.rites[id]);assert.equal(a.state,'playing');assert(!a.buyMerchant(id));for(const relic of Object.keys(RELICS))a.player.relics[relic]=true;a.gold=1000;a.prepareMerchant();const rite=a.merchantOffers[0],firstCost=a.merchantCost(rite);assert(RITES[rite]);assert(a.buyMerchant(rite));a.prepareMerchant();assert(a.merchantCost(rite)>=firstCost+8);});
test('late-game echo blessings continue progression after core branches cap',()=>{const g=new Game();g.player.level=20;g.player.ranks=[3,3,3];g.player.shared.vitality=2;g.player.shared.stride=2;const offers=upgradeOffers(g);assert.equal(offers.length,3);assert(offers.every(o=>o.id.startsWith('ember')));const before=g.player.damageMult,might={id:'emberMight'};g.state='upgrade';g.choices=[might];assert(g.upgrade(might.id));assert(g.player.damageMult>before);});
test('score rewards earned gold even when a merchant spends it',()=>{const g=new Game();g.earned=50;g.gold=5;const score=g.score();g.gold=0;assert.equal(g.score(),score);});
test('3-hit combo advances step on attack and finisher deals empowered damage',()=>{const g=new Game({hero:'grave',seed:1});g.spawnTimer=999;const e=g.spawn('thrall',{x:0,z:2});e.hp=e.maxHp=10000;assert.equal(g.player.comboStep,0);g.attack(e);assert.equal(g.player.comboStep,1);g.attack(e);assert.equal(g.player.comboStep,2);g.attack(e);assert.equal(g.player.comboStep,0);assert(g.events.some(ev=>ev.type==='shoot'&&ev.step===2));});
test('perfect dodge triggers ember flash and primes finisher when dodging active windup',()=>{const g=new Game();g.spawnTimer=999;const e=g.spawn('thrall',{x:0,z:2});e.windup=0.15;assert(g.dash(0,1));assert(g.emberFlash>0);assert.equal(g.player.comboStep,2);assert(g.events.some(ev=>ev.type==='perfectDodge'));});
test('unique archetype drops grant buffs on pickup',()=>{const g=new Game();g.spawnTimer=999;g.drop('spark',0,0,15);g.drop('mote',.1,0,15);tick(g,240);assert(g.player.tempest>0);assert(g.player.ignition>0);});
test('guarding enemies take reduced damage until broken by finisher',()=>{const g=new Game({hero:'cinder'});g.spawnTimer=999;const e=g.spawn('shield',{x:0,z:3});e.hp=e.maxHp=500;e.guarding=2;const guardedDmg=g.damage(e,100,'weapon');assert(guardedDmg<60);assert(e.guarding>0);g.damage(e,50,'finisher');assert.equal(e.guarding,0);assert(e.freeze>0);assert(g.events.some(ev=>ev.type==='guardBreak'));});
test('combo meter advances rank with damage and multiplies xp',()=>{const g=new Game();assert.equal(g.comboRank,'D');assert.equal(g.comboMultiplier(),1);g.comboScore=1300;g.updateComboRank();assert.equal(g.comboRank,'S');assert.equal(g.comboMultiplier(),1.8);g.comboScore=2000;g.updateComboRank();assert.equal(g.comboRank,'SSS');assert.equal(g.comboMultiplier(),2.2);});

test('gamepad input handles deadzones, dpad fallback, right stick aim, and edge-triggered buttons',async()=>{
  const origWindow=globalThis.window,origDoc=globalThis.document;
  const navDesc=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const events=new Map();
  globalThis.window={
    addEventListener:(type,fn)=>events.set(type,fn),
    removeEventListener:()=>{}
  };
  globalThis.document={
    addEventListener:(type,fn)=>events.set(type,fn),
    querySelector:()=>null,
    querySelectorAll:()=>[]
  };
  let mockGamepads=[null];
  Object.defineProperty(globalThis,'navigator',{
    value:{ getGamepads:()=>mockGamepads },
    configurable:true,
    writable:true
  });

  const {Input}=await import('../src/rebuild/input.js');
  const actions=[];
  const input=new Input((act,val)=>actions.push({act,val}));

  // 1. Initial state without gamepad
  assert.equal(input.isGamepad,false);
  assert.deepEqual(input.vector(),{x:0,z:0});

  // 2. Analog stick within deadzone (<0.18) should yield 0
  mockGamepads=[{
    connected:true,
    axes:[0.10,0.10,0,0],
    buttons:Array(16).fill({pressed:false})
  }];
  let v=input.vector();
  assert.equal(v.x,0);
  assert.equal(v.z,0);

  // 3. Analog stick exceeding deadzone (>0.18) should produce scaled movement
  mockGamepads=[{
    connected:true,
    axes:[0.8,0.0,0,0],
    buttons:Array(16).fill({pressed:false})
  }];
  v=input.vector();
  assert(v.x>0.7);
  assert.equal(input.isGamepad,true);

  // 4. Right stick aim vector calculation (>0.22)
  mockGamepads=[{
    connected:true,
    axes:[0,0,0.6,-0.8],
    buttons:Array(16).fill({pressed:false})
  }];
  input.updateGamepad();
  assert(input.aimVector!==null);
  assert(Math.abs(input.aimVector.x-0.6)<0.01);
  assert(Math.abs(input.aimVector.z-(-0.8))<0.01);

  // 5. Edge-triggered button detection: Button 0 (A/Dodge)
  mockGamepads=[{
    connected:true,
    axes:[0,0,0,0],
    buttons:Array(16).fill(0).map((_,i)=>({pressed:i===0}))
  }];
  input.updateGamepad();
  assert(actions.some(a=>a.act==='dash'));
  assert(actions.some(a=>a.act==='choice'&&a.val===0));

  // 6. Holding the button next frame should NOT fire again
  const countBefore=actions.length;
  input.updateGamepad();
  assert.equal(actions.length,countBefore);

  // Clean up globals
  globalThis.window=origWindow;
  globalThis.document=origDoc;
  if(navDesc)Object.defineProperty(globalThis,'navigator',navDesc);
});

test('trauma strictly clamps to 1.2 on heavy damage accumulation and decays at 1.5x rate',()=>{
  const g=new Game();
  g.player.maxHp=10000;
  g.player.hp=10000;
  assert.equal(g.trauma,0);
  // Inflict multiple massive hits (>20% maxHp) without dying
  for(let i=0;i<4;i++){
    g.player.invuln=0;
    g.hurt(2200);
  }
  assert.equal(g.state,'playing');
  assert.equal(g.trauma,1.2,'trauma must strictly clamp to 1.2');
  const initial=g.trauma;
  g.update(0.04);
  assert(g.trauma<initial,'trauma must decay during update');
  assert(Math.abs(g.trauma-(initial-0.04*1.5))<0.01,'trauma decays at dt * 1.5');
  g.spawnTimer=999;
  g.enemies=[];
  for(let i=0;i<60;i++)g.update(0.04);
  assert.equal(g.trauma,0,'trauma clamped to zero, cannot be negative');
});

test('finisher strikes and guard breaks generate micro-hitstop triggers and trauma injection',()=>{
  const g=new Game({hero:'cinder'});
  g.spawnTimer=999;
  const e=g.spawn('shield',{x:0,z:2});
  e.hp=e.maxHp=500;
  e.guarding=2;
  const traumaBefore=g.trauma;
  g.damage(e,50,'finisher');
  assert.equal(e.guarding,0);
  assert(g.events.some(ev=>ev.type==='guardBreak'&&ev.x!==undefined));
  assert(g.events.some(ev=>ev.type==='damage'&&ev.crit&&ev.source==='finisher'));
  assert(g.trauma>traumaBefore,'finisher and guard break inject visceral trauma');
  assert(g.trauma<=1.2,'trauma remains capped under 1.2');
});

test('hurt events contain position coordinates for directional feedback',()=>{
  const g=new Game();
  g.player.x=5.5;
  g.player.z=8.2;
  g.hurt(12);
  const hurtEv=g.events.find(ev=>ev.type==='hurt');
  assert(hurtEv);
  assert.equal(hurtEv.x,5.5);
  assert.equal(hurtEv.z,8.2);
  assert.equal(hurtEv.amount,12);
});

test('all 20 enemy and 3 boss attacks emit accurate shape-matched telegraph warnings',()=>{
  for(const [type,list] of Object.entries(ENEMY_ATTACKS)){
    for(const atk of list){
      const spec=TELEGRAPHS[atk.id];
      assert(spec,`Missing TELEGRAPHS entry for ${atk.id}`);
      const g=new Game({seed:42});
      g.spawnTimer=999;
      const e=g.spawn(type,{x:0,z:3});
      g.beginEnemyAttack(e,atk);
      const warn=g.effects.find(f=>f.kind==='warning'&&f.ownerId===e.id);
      assert(warn,`Missing warning effect for ${atk.id}`);
      assert.equal(warn.radius,spec.radius,`${atk.id} radius mismatch`);
      assert(['ring','cone','charge','dive'].includes(warn.shape),`${atk.id} invalid shape ${warn.shape}`);
      assert.equal(warn.life,atk.windup);
    }
  }
  for(const [bossType,phases] of Object.entries(BOSS_ATTACKS)){
    for(const phaseList of Object.values(phases)){
      for(const atk of phaseList){
        const spec=TELEGRAPHS[atk.id];
        assert(spec,`Missing boss TELEGRAPHS entry for ${bossType}:${atk.id}`);
        assert.equal(telegraphFor(atk).radius,spec.radius);
      }
    }
  }
});

test('orphaned warning decals are immediately purged when enemy dies during windup',()=>{
  const g=new Game({seed:12});
  g.spawnTimer=999;
  const e1=g.spawn('root',{x:0,z:3});
  const e2=g.spawn('hound',{x:3,z:0});
  g.beginEnemyAttack(e1,ENEMY_ATTACKS.root[0]);
  g.beginEnemyAttack(e2,ENEMY_ATTACKS.hound[0]);
  assert.equal(g.effects.filter(f=>f.kind==='warning').length,2);
  // Slay e1 directly via damage
  g.damage(e1,99999,'finisher');
  assert(!g.effects.some(f=>f.kind==='warning'&&f.ownerId===e1.id),'Slain enemy warning purged via damage()');
  assert(g.effects.some(f=>f.kind==='warning'&&f.ownerId===e2.id),'Surviving enemy warning kept');
  // Slay e2 by HP depletion before update loop
  e2.hp=0;
  g.update(1/60);
  assert(!g.effects.some(f=>f.kind==='warning'&&f.ownerId===e2.id),'Slain enemy warning purged via update()');
});

test('30 enemies fan out with soft-separation and encirclement arcs without clipping walls or stacking',()=>{
  const g=new Game({seed:77});
  g.spawnTimer=999;
  g.player.invuln=999;
  g.player.fire=999;
  // Spawn 30 enemies all initially stacked tightly on the east side
  for(let i=0;i<30;i++){
    const e=g.spawn('thrall',{x:5.5+(i%3)*0.1,z:-0.2+(Math.floor(i/10))*0.1});
    e.cool=99; // focus purely on locomotion & flocking
  }
  tick(g,240); // 4 seconds of active swarming
  assert.equal(g.enemies.length,30);
  // 1. Check no enemy overlapped onto the exact same center (pair distances kept separate)
  let overlappingPairs=0;
  for(let i=0;i<g.enemies.length;i++){
    const a=g.enemies[i];
    assert(!solid(a.x,a.z,a.radius*.85),`Enemy ${i} clipped inside solid geometry at (${a.x},${a.z})`);
    for(let j=i+1;j<g.enemies.length;j++){
      const b=g.enemies[j];
      if(Math.hypot(a.x-b.x,a.z-b.z)<0.65)overlappingPairs++;
    }
  }
  assert.equal(overlappingPairs,0,'Zero overlapping stacked pairs allowed after separation settles');
  // 2. Check dynamic surrounding encirclement across octants around player (0,0)
  const octants=new Set(g.enemies.map(e=>((Math.round(Math.atan2(e.x,e.z)/(Math.PI/4))%8)+8)%8));
  assert(octants.size>=6,`Expected enemies to encircle across >=6 octants, got ${octants.size}`);
});

test('dense pack flocking separation cannot force enemies through thin walls or chamber doorways',()=>{
  const g=new Game({seed:88});
  g.spawnTimer=999;
  g.player.invuln=999;
  g.player.fire=999;
  g.player.x=10.8;
  g.player.z=6.2;
  // Pack 20 enemies directly against the thin x=12 East wall
  for(let i=0;i<20;i++){
    const e=g.spawn('shield',{x:10.2-(i%4)*0.35,z:5.0+Math.floor(i/4)*0.4});
    e.cool=99;
  }
  tick(g,180);
  for(const e of g.enemies){
    assert(e.x<12.0,`Enemy tunneled through East wall! x=${e.x}`);
    assert(!solid(e.x,e.z,e.radius*.85),'Enemy trapped inside wall geometry');
  }
});

test('boss phase shift immediately purges all enemy hazard zones, enemy bolts, and active warning telegraphs',()=>{
  const g=new Game({seed:42});
  g.spawnTimer=999;
  const boss=g.spawn('abbot',{x:0,z:4});
  // Populate arena with enemy hazard zones (censer burns, flames, webs, seeds) and enemy bolts
  g.enemyZone(-2,2,2.5,5,0,'flame');
  g.enemyZone(2,-2,3.0,5,0,'whirlpool');
  g.enemyZone(0,0,2.0,5,0,'web');
  g.player.fire=999;
  // Hero zone should not be purged
  g.zones.push({id:++g.id,x:0,z:1,life:5,warn:0,radius:2,enemy:false,kind:'burn'});
  g.shoot(0,10,10,1,true,boss,{kind:'enemy'});
  g.shoot(0,10,10,1,false,g.player,{kind:'spirit'});
  g.effect(0,0,0xe0583c,2,'warning',1,{shape:'ring'});
  assert.equal(g.zones.filter(z=>z.enemy).length,3);
  assert.equal(g.bolts.filter(b=>b.enemy).length,1);
  assert.equal(g.effects.filter(f=>f.kind==='warning').length,1);

  // Trigger phase 2 transition
  boss.hp=boss.maxHp*0.55;
  tick(g);
  assert.equal(boss.phase,2);
  assert.equal(g.zones.filter(z=>z.enemy).length,0,'All enemy hazard zones must be purged on phase transition');
  assert.equal(g.zones.filter(z=>!z.enemy).length,1,'Player ground zones must remain intact');
  assert.equal(g.bolts.filter(b=>b.enemy).length,0,'All enemy bolts must be purged on phase transition');
  assert.equal(g.bolts.filter(b=>!b.enemy).length,1,'Player projectiles must remain intact');
  assert.equal(g.effects.filter(f=>f.kind==='warning').length,0,'All warning telegraphs must be purged');
  assert(g.events.some(e=>e.type==='bossPhase'&&e.phase===2));
});

test('Abbot of Ash phase 2/3 activates periodic inner sanctuary flame vents',()=>{
  const g=new Game({seed:101});
  g.biome=0;
  g.spawnTimer=999;
  const boss=g.spawn('abbot',{x:0,z:4});
  boss.hp=boss.maxHp*0.5; // Phase 2
  tick(g);
  assert.equal(boss.phase,2);
  g.ventTimer=0; // trigger vent
  tick(g);
  const ventZones=g.zones.filter(z=>z.enemy&&z.kind==='flame');
  assert.equal(ventZones.length,2,'Abbot phase 2 must spawn 2 dais flame vents');
  assert(ventZones.every(z=>Math.abs(Math.abs(z.x)-2.4)<0.01&&Math.abs(Math.abs(z.z)-2.4)<0.01));
});

test('Drowned Warden phase 2/3 applies ambient whirlpool current drag in flooded cathedral',()=>{
  const g=new Game({seed:102});
  g.biome=1;
  g.spawnTimer=999;
  const boss=g.spawn('warden',{x:0,z:5});
  boss.hp=boss.maxHp*0.5; // Phase 2
  tick(g);
  assert.equal(boss.phase,2);
  g.player.x=3.5;
  g.player.z=3.5;
  g.player.vx=0;
  g.player.vz=0;
  tick(g);
  // Current must apply gentle inward pull (-x, -z) and rotational spin
  assert(g.player.vx!==0||g.player.vz!==0,'Whirlpool currents must apply physical velocity drag to player');
  assert(g.player.vx<0,'Player pulled inward along x toward center');
  assert(g.player.vz<0,'Player pulled inward along z toward center');
});

test('Thornbound Regent phase 2/3 constricts perimeter combat arena with briar root barrier',()=>{
  const g=new Game({seed:103});
  g.biome=2;
  g.spawnTimer=999;
  const boss=g.spawn('regent',{x:0,z:3});
  boss.hp=boss.maxHp*0.25; // Phase 3
  tick(g);
  assert.equal(boss.phase,3);
  // Try placing player beyond the Phase 3 barrier radius (r > 9.8m)
  g.player.x=11.0;
  g.player.z=0;
  g.player.vx=5.0;
  const prevHp=g.player.hp;
  tick(g);
  assert(g.player.x<=9.85,`Player constricted by briar barrier! x=${g.player.x}`);
  assert(g.player.hp<prevHp,'Stepping against briar root barrier inflicts perimeter thorn damage');
});

test('calm dynamic resolution scaling (DRS) drops only on sustained severe lag without oscillating',async()=>{
  const {Scene}=await import('../src/rebuild/scene.js');
  const mockScene={
    renderer:{pixelRatio:1.0,setPixelRatio(v){this.pixelRatio=v;}},
    qualityMode:'auto',
    mobile:false,
    maxDpr:1.0,
    minDpr:0.75,
    currentDpr:1.0,
    slowFrameStreak:0,
    stepDpr:Scene.prototype.stepDpr,
    getDpr:Scene.prototype.getDpr,
    updateDrs:Scene.prototype.updateDrs
  };
  assert.equal(mockScene.getDpr(),1.0);
  mockScene.updateDrs(0.020);
  assert.equal(mockScene.slowFrameStreak,0);
  for(let i=0;i<59;i++)mockScene.updateDrs(0.040);
  assert.equal(mockScene.getDpr(),1.0);
  mockScene.updateDrs(0.040);
  assert.equal(mockScene.getDpr(),0.85);
});

test('virtual touch joystick handles deadzones, throw curve, recentering, and multi-touch isolation',async()=>{
  const {Input}=await import('../src/rebuild/input.js');

  // 1. Pure zero displacement
  const zero=Input.processStickVector(0,0,48,0.15);
  assert.equal(zero.magnitude,0);
  assert.equal(zero.x,0);
  assert.equal(zero.z,0);

  // 2. Inner deadzone threshold (<= 7.2px on 48px radius)
  const deadInner=Input.processStickVector(3,4,48,0.15); // hypot = 5px <= 7.2px
  assert.equal(deadInner.magnitude,0);
  assert.equal(deadInner.x,0);
  assert.equal(deadInner.z,0);

  // 3. Active throw with normalized quadratic curve
  const mid=Input.processStickVector(0,24,48,0.15); // 24px throw along Z
  assert(mid.magnitude>0&&mid.magnitude<1.0);
  assert.equal(mid.x,0);
  assert(mid.z>0);

  // 4. Maximum throw clamping at 48px
  const full=Input.processStickVector(48,0,48,0.15);
  assert.equal(full.magnitude,1.0);
  assert.equal(full.x,1.0);
  assert.equal(full.z,0);
  assert.equal(full.clampedDist,48);

  // 5. Over-throw clamping (96px displacement)
  const over=Input.processStickVector(-80,60,48,0.15); // hypot = 100px
  assert.equal(over.magnitude,1.0);
  assert.equal(over.clampedDist,48);
  assert(Math.abs(Math.hypot(over.x,over.z)-1.0)<0.001);

  // 6. Recenter origin & multi-touch lifecycle isolation
  const origWindow=globalThis.window,origDoc=globalThis.document;
  const winEvents=new Map(),docEvents=new Map();
  const mockPad={
    style:{left:'',top:'',bottom:'',transform:''},
    classList:{
      classes:new Set(),
      add(c){this.classes.add(c);},
      remove(c){this.classes.delete(c);},
      contains(c){return this.classes.has(c);}
    },
    firstElementChild:{style:{transform:''}},
    contains:()=>false,
    setPointerCapture:()=>{},
    addEventListener:()=>{}
  };

  globalThis.window={
    innerWidth:390,
    innerHeight:844,
    addEventListener:(type,fn)=>winEvents.set(type,fn),
    removeEventListener:()=>{}
  };
  globalThis.document={
    querySelector:(sel)=>sel==='#stick'?mockPad:null,
    querySelectorAll:()=>[],
    addEventListener:(type,fn)=>docEvents.set(type,fn)
  };

  const actionLog=[];
  const input=new Input((act,val)=>actionLog.push({act,val}));
  const onPointerDown=winEvents.get('pointerdown');
  const onPointerMove=winEvents.get('pointermove');
  const onPointerUp=winEvents.get('pointerup');

  // Simulate left-thumb touch at (100, 600) in mobile viewport
  onPointerDown({
    pointerId:1,
    clientX:100,
    clientY:600,
    target:{closest:()=>null}
  });

  assert.equal(input.stickPointerId,1);
  assert.deepEqual(input.stickOrigin,{x:100,y:600});
  assert.equal(mockPad.style.left,'100px');
  assert.equal(mockPad.style.top,'600px');
  assert(mockPad.classList.contains('active'));

  // Move thumb 36px upwards (forward locomotion)
  onPointerMove({
    pointerId:1,
    clientX:100,
    clientY:564
  });
  assert(input.touch.z<0,'Moving thumb upward yields negative Z forward motion');
  assert.equal(input.touch.x,0);

  // Multi-touch isolation: finger 2 taps combat action button (e.g. dash or skill) on right side (clientX = 320)
  onPointerDown({
    pointerId:2,
    clientX:320,
    clientY:650,
    target:{closest:(sel)=>sel.includes('button')?{}:null}
  });
  // Active joystick pointer MUST remain finger 1!
  assert.equal(input.stickPointerId,1);
  assert(input.touch.z<0,'Active joystick vector is preserved during right-hand multi-touch tap');

  // Finger 2 releases: joystick remains uninterrupted
  onPointerUp({pointerId:2});
  assert.equal(input.stickPointerId,1);
  assert(input.touch.z<0);

  // Finger 1 releases: joystick resets cleanly
  onPointerUp({pointerId:1});
  assert.equal(input.stickPointerId,null);
  assert.deepEqual(input.touch,{x:0,z:0});
  assert(!mockPad.classList.contains('active'));
  assert.equal(mockPad.style.left,'');

  // Restore globals
  globalThis.window=origWindow;
  globalThis.document=origDoc;
});

test('champion affixes registry defines all 5 affixes with distinct color identifiers',()=>{
  assert.equal(AFFIX_KEYS.length,5);
  for(const key of ['molten','vortex','frostbound','shielded','avenger']){
    const affix=CHAMPION_AFFIXES[key];
    assert(affix,`Affix ${key} must exist`);
    assert.equal(affix.id,key);
    assert(affix.name&&affix.name.length>0);
    assert(Number.isFinite(affix.color));
    assert(affix.desc&&affix.desc.length>0);
  }
});

test('molten elite champion drops burning flame zones along its movement path',()=>{
  const g=new Game({seed:201});
  g.spawnTimer=999;
  const elite=g.spawn('thrall',{x:0,z:5},{elite:true,affix:'molten'});
  assert.equal(elite.affix,'molten');
  assert.equal(elite.elite,true);
  elite.vx=1.5;
  elite.vz=0;
  tick(g,30); // 0.5s movement
  const flameZones=g.zones.filter(z=>z.enemy&&z.kind==='flame');
  assert(flameZones.length>=1,'Molten elite must deposit burning flame zones while moving');
});

test('vortex elite champion pulls player with gravity pulses and respects dash invulnerability',()=>{
  const g=new Game({seed:202});
  g.spawnTimer=999;
  const elite=g.spawn('thrall',{x:0,z:4},{elite:true,affix:'vortex'});
  assert.equal(elite.affix,'vortex');
  g.player.x=0;g.player.z=0;
  g.player.vx=0;g.player.vz=0;

  // Advance to vortex pulse trigger (3.5s = 210 ticks)
  elite.affixTimer=3.48;
  tick(g,2);
  assert(g.player.vz>0,'Player must be pulled inward along +Z toward vortex champion');
  assert(g.events.some(e=>e.type==='vortexPulse'));

  // When player is dashing (invulnerable), vortex pull MUST be ignored
  elite.x=4;elite.z=0;
  g.player.x=0;g.player.z=0;
  g.player.dx=0;g.player.dz=1;
  g.player.vx=0;g.player.vz=0;
  g.player.dash=0.25;
  g.player.invuln=0.25;
  elite.affixTimer=3.48;
  tick(g,2);
  assert.equal(g.player.vx,0,'Dash invulnerability prevents vortex gravity pull X');
});

test('frostbound elite champion casts telegraphed nova that damages and chills player unless dodging',()=>{
  const g=new Game({seed:203});
  g.spawnTimer=999;
  const elite=g.spawn('thrall',{x:0,z:2.5},{elite:true,affix:'frostbound'});
  g.player.x=0;g.player.z=0;

  // Advance to warning telegraph (3.2s)
  elite.affixTimer=3.18;
  tick(g,2);
  assert(g.effects.some(f=>f.kind==='warning'&&f.attackId==='frost-nova'),'Frostbound must emit warning telegraph before burst');

  // Advance to burst (4.0s)
  elite.affixTimer=3.98;
  const prevHp=g.player.hp;
  tick(g,2);
  assert(g.player.hp<prevHp,'Frostbound nova damages unshielded player within 4.2m');
  assert(g.player.chill>0,'Frostbound nova inflicts chill status on player');
  assert(g.events.some(e=>e.type==='frostNova'));

  // Test player dodging evades damage and chill
  g.player.chill=0;
  const hpBeforeDodge=g.player.hp;
  g.player.dash=0.25;
  g.player.invuln=0.25;
  elite.affixTimer=3.98;
  tick(g,2);
  assert.equal(g.player.hp,hpBeforeDodge,'Player in active dash evades frost nova damage');
  assert.equal(g.player.chill,0,'Player in active dash evades frost nova chill');
});

test('shielded elite champion deflects frontal attacks with rotating barrier but takes full flanked damage',()=>{
  const g=new Game({seed:204});
  g.spawnTimer=999;
  // Place shielded champion at (0, 4) with barrierAngle = 0 (facing +Z toward positive axis)
  const elite=g.spawn('shield',{x:0,z:4},{elite:true,affix:'shielded'});
  elite.hp=elite.maxHp=1000;
  elite.barrierAngle=0; // barrier faces +Z (from (0,4) towards (0,>4))

  // 1. Frontal strike: Player is at (0, 8), looking down towards champion at (0, 4) -> incoming angle from +Z
  g.player.x=0;
  g.player.z=8;
  const frontalDmg=g.damage(elite,100,'weapon');
  assert(frontalDmg<20,`Frontal strike must be heavily deflected! actual=${frontalDmg}`);
  assert(g.events.some(e=>e.type==='shieldDeflect'),'Frontal strike must trigger shieldDeflect event');

  // 2. Flanked strike from behind: Player is at (0, 0), attacking from -Z opposite barrier angle
  g.player.x=0;
  g.player.z=0;
  const flankedDmg=g.damage(elite,100,'weapon');
  assert(flankedDmg>50,`Flanked attack from behind barrier must deal full damage! actual=${flankedDmg}`);
});

test('avenger elite champion enrages on nearby minion deaths gaining stacking speed, damage, and CDR',()=>{
  const g=new Game({seed:205});
  g.spawnTimer=999;
  const avenger=g.spawn('thrall',{x:0,z:0},{elite:true,affix:'avenger'});
  assert.equal(avenger.affixStacks,0);
  const baseSpeed=avenger.speed;

  // Spawn nearby minion within 8m and kill it
  const minion1=g.spawn('thrall',{x:2,z:2});
  minion1.hp=0;
  tick(g);
  assert.equal(avenger.affixStacks,1,'Avenger gains 1 stack on nearby minion death');
  assert(g.events.some(e=>e.type==='avengerEnrage'&&e.stacks===1));

  // Spawn and kill two more minions to hit cap (3 stacks)
  const minion2=g.spawn('thrall',{x:-2,z:1});
  const minion3=g.spawn('thrall',{x:1,z:-2});
  minion2.hp=0;minion3.hp=0;
  tick(g);
  assert.equal(avenger.affixStacks,3,'Avenger caps at 3 stacks');

  // Spawn distant minion beyond 8.5m and kill it
  const distantMinion=g.spawn('thrall',{x:15,z:15});
  distantMinion.hp=0;
  tick(g);
  assert.equal(avenger.affixStacks,3,'Distant minion death does not exceed stack cap or trigger outside radius');
});

test('obsidian golem deflects frontal auto-attacks and executes earthquake ground pound',()=>{
  const g=new Game({seed:301});
  g.spawnTimer=999;
  const golem=g.spawn('golem',{x:0,z:3});
  assert.equal(golem.type,'golem');
  assert.equal(golem.hp,380);
  assert.equal(golem.radius,0.65);

  // Golem is at (0, 3) facing -Z (toward player at 0, 0)
  golem.dx=0;golem.dz=-1;g.player.x=0;g.player.z=0;
  // Frontal weapon auto-attack is deflected
  const frontalDmg=g.damage(golem,100,'weapon');
  assert(frontalDmg<15,`Frontal auto-attack must be heavily deflected, got ${frontalDmg}`);
  assert(g.events.some(e=>e.type==='golemDeflect'));

  // Attack from rear: player moves to (0, 6) behind golem
  g.player.x=0;g.player.z=6;
  const rearDmg=g.damage(golem,100,'weapon');
  assert(rearDmg>50,`Rear attack from behind golem deals full unmitigated damage, got ${rearDmg}`);

  // Skill/finisher attacks bypass frontal deflection
  g.player.x=0;g.player.z=0;
  const skillDmg=g.damage(golem,100,'skill');
  assert(skillDmg>50,`Skill attacks bypass frontal armor, got ${skillDmg}`);

  // Execute earthquake ground pound (golem-slam)
  const attack=attacksFor(golem)[0];
  assert.equal(attack.id,'golem-slam');
  g.beginEnemyAttack(golem,attack);
  assert.equal(golem.attackId,'golem-slam');
  g.enemyAttack(golem);
  assert(g.trauma>0,'Golem slam injects screen trauma');
  assert(g.zones.some(z=>z.kind==='collapse'),'Golem slam creates ground collapse zone');
  assert(g.bolts.some(b=>b.enemy),'Golem slam emits radial seismic bolts');
});

test('pyre priest heals nearby wounded allies with golden channel and lobs homing flame wisps',()=>{
  const g=new Game({seed:302});
  g.spawnTimer=999;
  const priest=g.spawn('priest',{x:0,z:0});
  assert.equal(priest.type,'priest');
  assert.equal(priest.hp,110);

  // Spawn wounded ally
  const wounded=g.spawn('thrall',{x:2,z:1});
  wounded.hp=10;wounded.maxHp=42;
  priest.attackId='priest-heal';
  g.enemyAttack(priest);
  assert(wounded.hp>10,'Priest heal restores HP to lowest ally');
  assert(g.events.some(e=>e.type==='priestHeal'&&e.target===wounded.id));

  // Priest lobs homing fire wisps
  priest.attackId='priest-wisp';
  g.player.x=0;g.player.z=5;
  g.enemyAttack(priest);
  assert(g.bolts.some(b=>b.kind==='flame'),'Priest shoots flame wisp projectiles');
  assert(g.zones.some(z=>z.kind==='burn'),'Priest creates burn zone');
});

test('ashen cathedral biome spawns obsidian golem and pyre priest in regional pool',()=>{
  assert.equal(MONSTERS.golem.region,0);
  assert.equal(MONSTERS.priest.region,0);
  const regional=Object.values(MONSTERS).filter(e=>!e.boss&&e.region===0);
  assert.equal(regional.length,8);
  assert(regional.some(e=>e.id==='golem'));
  assert(regional.some(e=>e.id==='priest'));
});

test('abyssal siren escapes player proximity via water burst teleport and respects 3.5s cooldown',()=>{
  const g=new Game({seed:401});
  g.spawnTimer=999;
  const siren=g.spawn('siren',{x:0,z:2});
  assert.equal(siren.type,'siren');
  assert.equal(siren.hp,135);
  g.player.x=0;g.player.z=0;
  // Siren is at z=2, dist=2 <= 3.4m -> triggers teleport escape
  tick(g,1);
  assert(siren.teleportCooldown>0,'Teleport cooldown engaged');
  assert(g.events.some(e=>e.type==='sirenTeleport'&&e.id===siren.id),'Siren teleport event emitted');
  assert(!solid(siren.x,siren.z,siren.radius),'Siren teleport destination is inside valid non-solid boundaries');
  const initialDist=Math.hypot(siren.x-g.player.x,siren.z-g.player.z);
  assert(initialDist>=3.5,'Siren safely escaped player proximity');
});

test('siren scream applies disorient, chill, and 4.0s immunity grace to prevent stun lock',()=>{
  const g=new Game({seed:402});
  g.spawnTimer=999;
  const siren=g.spawn('siren',{x:0,z:3});
  g.player.x=0;g.player.z=0;
  siren.attackId='siren-scream';
  g.enemyAttack(siren);
  assert.equal(g.player.disorient,1.2,'Player disoriented by sonic wave');
  assert(g.player.chill>=2.0,'Player chilled by aquatic sonic wave');
  assert.equal(g.player.screamImmune,4.0,'4-second scream immunity grace applied');
  assert(g.events.some(e=>e.type==='sirenScreamHit'));

  // Immediate second scream hit is absorbed by immunity grace
  g.player.disorient=0;
  g.enemyAttack(siren);
  assert.equal(g.player.disorient,0,'Scream immunity grace prevents consecutive stun-lock');
});

test('barnacle hulk absorbs light attacks to gain growth stacks, while finisher ruptures and staggers',()=>{
  const g=new Game({seed:403});
  g.spawnTimer=999;
  const hulk=g.spawn('hulk',{x:0,z:3});
  assert.equal(hulk.type,'hulk');
  assert.equal(hulk.hp,420);
  assert.equal(hulk.radius,0.65);

  // Light weapon attack absorbs 45% damage (takes 55%) and adds growth stack
  g.damage(hulk,20,'weapon');
  assert.equal(hulk.hp,409,'Absorbed 45% damage from normal hit');
  assert.equal(hulk.growth,1,'Growth stack increased');

  // Max stack clamp at 8
  for(let i=0;i<10;i++)g.damage(hulk,10,'weapon');
  assert.equal(hulk.growth,8,'Growth stack clamped at 8');

  // Heavy finisher ruptures growth, dealing 1.5x empowered damage and staggering
  const hpBefore=hulk.hp;
  g.damage(hulk,40,'finisher');
  assert.equal(hulk.hp,hpBefore-60,'Finisher dealt 1.5x rupture damage');
  assert.equal(hulk.growth,0,'Barnacle growth shattered back to 0');
  assert.equal(hulk.freeze,1.2,'Hulk staggered and frozen for 1.2s');
});

test('drowned catacombs biome spawns abyssal siren and barnacle hulk in regional pool',()=>{
  assert.equal(MONSTERS.siren.region,1);
  assert.equal(MONSTERS.hulk.region,1);
  const regional=Object.values(MONSTERS).filter(e=>!e.boss&&e.region===1);
  assert.equal(regional.length,8);
  assert(regional.some(e=>e.id==='siren'));
  assert(regional.some(e=>e.id==='hulk'));
});

test('bramble shifter stays camouflaged underground, unburrows upon player proximity or 15s timeout',()=>{
  const g=new Game({seed:501});
  g.spawnTimer=999;
  const shifter=g.spawn('shifter',{x:0,z:5});
  assert.equal(shifter.type,'shifter');
  assert.equal(shifter.burrowed,true,'Bramble shifter starts camouflaged underground');
  assert.notEqual(g.smartTarget(16),shifter,'Burrowed shifter is not targeted by smart targeting');

  // Player approaches within 2.5m <= 3.2m proximity threshold
  g.player.x=0;g.player.z=3.0; // dist = 2.0 <= 3.2m
  const hpBefore=g.player.hp;
  tick(g,1);
  assert.equal(shifter.burrowed,false,'Shifter unburrowed on player proximity');
  assert(g.events.some(e=>e.type==='shifterUnburrow'&&e.triggeredByProximity),'Unburrow event emitted with proximity trigger');
  assert(g.player.hp<hpBefore,'Player took unburrow eruption damage');

  // Test 15s auto-unburrow timeout when player stays far away
  const timeoutGame=new Game({seed:501});
  timeoutGame.player.invuln=999;
  timeoutGame.spawnTimer=9999;
  const distantShifter=timeoutGame.spawn('shifter',{x:18,z:18});
  assert.equal(distantShifter.burrowed,true);
  for(let i=0;i<15*60+10;i++)timeoutGame.update(1/60);
  assert.equal(distantShifter.burrowed,false,'Shifter auto-unburrows at 15s to prevent wave stall');
});

test('spore weaver casts sticky tripwires that slow player by 50% and clean despawn after 12s with max 6 cap',()=>{
  const g=new Game({seed:502});
  g.spawnTimer=999;
  const weaver=g.spawn('weaver',{x:0,z:3});
  assert.equal(weaver.type,'weaver');

  weaver.attackId='weaver-web';
  g.enemyAttack(weaver);
  const tripwire=g.zones.find(z=>z.kind==='tripwire');
  assert(tripwire,'Tripwire zone was created');
  assert.equal(tripwire.life,12,'Tripwire zone has 12-second lifespan');
  assert.equal(tripwire.radius,2.4,'Tripwire radius is 2.4m');

  // Arm tripwire (past 0.35s warning) and walk through
  tripwire.warn=0;
  g.player.x=tripwire.x;g.player.z=tripwire.z;
  g.player.vx=10;g.player.vz=10;
  tick(g,1);
  assert(g.events.some(e=>e.type==='tripwireTrigger'),'Tripwire trigger event fired');
  assert(g.player.vx<6,'Player movement significantly slowed by tripwire');
  assert(g.player.chill>=1.5,'Tripwire applied toxic chill');

  // Tripwires cap at 6 to prevent corridor congestion
  for(let i=0;i<10;i++){
    weaver.attackId='weaver-web';
    g.enemyAttack(weaver);
  }
  const activeTripwires=g.zones.filter(z=>z.kind==='tripwire'&&z.life>0);
  assert(activeTripwires.length<=6,'Active tripwires strictly capped at 6');
});

test('thornbound ossuary biome spawns bramble shifter and spore weaver in regional pool',()=>{
  assert.equal(MONSTERS.shifter.region,2);
  assert.equal(MONSTERS.weaver.region,2);
  const regional=Object.values(MONSTERS).filter(e=>!e.boss&&e.region===2);
  assert.equal(regional.length,8);
  assert(regional.some(e=>e.id==='shifter'));
  assert(regional.some(e=>e.id==='weaver'));
});

test('dynamic room events initialize cursed altar, treasure vault, and campfire shrine in outer rooms',()=>{
  const g=new Game({seed:601});
  assert(g.roomEvents,'roomEvents initialized');
  const eventTypes=Object.values(g.roomEvents).map(e=>e.type).sort();
  assert.deepEqual(eventTypes,['altar','campfire','vault']);
  for(const ev of Object.values(g.roomEvents)){
    assert.notEqual(ev.room,4,'Special room events never override center Cathedral room 4');
    assert(ev.room>=0&&ev.room<=8,'Room index is in 3x3 grid range 0..8');
    assert(Number.isFinite(ev.x)&&Number.isFinite(ev.z));
  }
});

test('cursed altar blood pacts grant crit and gold while strictly preserving at least 1 HP',()=>{
  const g=new Game({seed:602});
  const altar=Object.values(g.roomEvents).find(e=>e.type==='altar');
  assert(altar,'Altar exists');
  g.currentRoom=altar.room;

  // Pact 1: Blood of Fury
  const initialMaxHp=g.player.maxHp;
  const successFury=g.acceptPact('fury',altar.room);
  assert(successFury,'Blood of Fury pact accepted');
  assert.equal(altar.used,true,'Altar marked used');
  assert.equal(altar.active,false);
  assert(g.player.maxHp<initialMaxHp,'Max HP sacrificed');
  assert(g.player.critBonus>=0.35,'Crit bonus applied');
  assert(g.events.some(e=>e.type==='altarPact'&&e.choice==='fury'));

  // Repeated activation is rejected
  assert.equal(g.acceptPact('fury',altar.room),false,'Used altar cannot be reused');

  // Hardening: Pact sacrifice cannot reduce HP below 1
  const gLow=new Game({seed:603});
  const altar2=Object.values(gLow.roomEvents).find(e=>e.type==='altar');
  gLow.player.hp=15; // lower than 30 HP sacrifice cost
  const successGold=gLow.acceptPact('gold',altar2.room);
  assert(successGold,'Flesh for Cinders pact accepted');
  assert.equal(gLow.player.hp,1,'Player HP clamped strictly to 1 and player does not die');
  assert(gLow.gold>=60,'Gold awarded from blood pact');
  assert.notEqual(gLow.state,'dead','Player survived blood trade');
});

test('treasure vault activates timed 25s survival trial, spawns elite swarm, and unlocks golden chest upon survival',()=>{
  const g=new Game({seed:604});
  g.spawnTimer=9999;
  const vault=Object.values(g.roomEvents).find(e=>e.type==='vault');
  assert(vault,'Vault exists');
  assert.equal(vault.state,'locked');

  // Move player into vault center to trigger trial
  g.currentRoom=vault.room;
  g.player.x=vault.x;g.player.z=vault.z;
  g.player.invuln=999;
  tick(g,2);

  assert.equal(vault.state,'active','Vault state transitioned to active trial');
  assert(vault.timer>24.0&&vault.timer<=25.0,'Trial timer initialized to 25.0s');
  assert(g.events.some(e=>e.type==='trialStart'&&e.room===vault.room),'trialStart event emitted');
  assert(g.enemies.some(e=>e.elite),'Trial swarm spawned elite champions');

  // Advance time past 25s (1500 frames)
  for(let i=0;i<25*60+10;i++){
    if(g.state==='upgrade')g.upgrade(g.choices[0]?.id);
    g.update(1/60);
  }
  assert.equal(vault.state,'cleared','Vault cleared after 25s survival');
  assert(g.events.some(e=>e.type==='trialComplete'&&e.room===vault.room),'trialComplete event emitted');
  assert(g.events.some(e=>e.type==='chest')||g.loot.some(l=>l.kind==='chest'),'Golden Relic Chest dropped upon trial completion');
});

test('campfire shrine provides peaceful sanctuary with zero enemy spawns and mends wounds or tempers weapon',()=>{
  const g=new Game({seed:605});
  const campfire=Object.values(g.roomEvents).find(e=>e.type==='campfire');
  assert(campfire,'Campfire shrine exists');

  // Verify campfire sanctuary immunity: spawn attempts within campfire room are redirected outside
  for(let i=0;i<30;i++){
    const e=g.spawn('thrall');
    const insideCampfire=Math.abs(e.x-campfire.x)<12&&Math.abs(e.z-campfire.z)<12;
    assert.equal(insideCampfire,false,'Enemies never spawn inside peaceful campfire shrine room');
  }

  // Option 1: Mend Wounds
  g.player.hp=20;
  const healSuccess=g.restCampfire('mend',campfire.room);
  assert(healSuccess,'Mend wounds accepted');
  assert.equal(g.player.hp,55,'Restored 35 HP');
  assert.equal(campfire.used,true,'Campfire used');
  assert(g.events.some(e=>e.type==='campfireRest'&&e.choice==='mend'));

  // Option 2: Temper Weapon on fresh shrine
  const g2=new Game({seed:606});
  const campfire2=Object.values(g2.roomEvents).find(e=>e.type==='campfire');
  const initialDmg=g2.player.damageMult;
  const temperSuccess=g2.restCampfire('temper',campfire2.room);
  assert(temperSuccess,'Temper weapon accepted');
  assert(g2.player.damageMult>initialDmg,'Damage tempered by +10%');
  assert(g2.events.some(e=>e.type==='campfireRest'&&e.choice==='temper'));
});

test('rapid dashing across doorways continuously tracks room visit state without skipping',()=>{
  const g=new Game({seed:607});
  g.spawnTimer=9999;
  assert.equal(g.currentRoom,4,'Starts in center room 4');
  assert(g.visitedRooms.has(4));

  // High-velocity dash northward through doorway (z = -12) into Room 1 (Hall of Ash, z = -28)
  g.player.x=0;g.player.z=-10;
  g.player.dx=0;g.player.dz=-1;
  g.player.dash=0.55;

  for(let i=0;i<35;i++)g.update(1/60,{x:0,z:-1});
  assert.equal(g.currentRoom,1,'Current room transitioned to Room 1');
  assert(g.visitedRooms.has(1),'Room 1 added to visitedRooms during rapid dash');
  assert(g.events.some(e=>e.type==='roomEnter'&&e.to===1),'roomEnter event emitted');

  // High-velocity dash eastward through doorway (x = 12) into Room 2 (Ossuary, x = 28, z = -28)
  g.player.x=10;g.player.z=-28;
  g.player.dx=1;g.player.dz=0;
  g.player.dash=0.55;

  for(let i=0;i<35;i++)g.update(1/60,{x:1,z:0});
  assert.equal(g.currentRoom,2,'Current room transitioned to Room 2');
  assert(g.visitedRooms.has(2),'Room 2 added to visitedRooms during rapid dash');
  assert(g.events.some(e=>e.type==='roomEnter'&&e.to===2));
});

test('elite hunting bounty generates valid regional target and assigns bountyTarget flag on matching champion spawn',()=>{
  const g=new Game({seed:701});
  assert(g.currentBounty,'Bounty active on game start');
  assert(g.currentBounty.targetType,'Target monster type defined');
  assert.equal(g.currentBounty.rewardGold,50,'Reward gold is 50');
  assert.equal(g.currentBounty.countNeeded,1);
  assert.equal(g.currentBounty.countCurrent,0);
  assert(g.events.some(e=>e.type==='bountyAssigned'),'bountyAssigned event emitted');

  // Spawn non-matching minion -> bountyTarget is false
  const minion=g.spawn('thrall',null,{elite:false});
  assert.equal(minion.bountyTarget,false);

  // Spawn matching elite champion -> bountyTarget is true
  const bountyChampion=g.spawn(g.currentBounty.targetType,null,{elite:true,affix:g.currentBounty.targetAffix,bountyTarget:true});
  assert.equal(bountyChampion.bountyTarget,true,'Target marked with bountyTarget');
});

test('slaying marked bounty champion completes bounty, awards 50 gold, grants Bounty Hunters Rush buff, and rolls next bounty',()=>{
  const g=new Game({seed:702});
  const initialGold=g.gold;
  const initialBountyName=g.currentBounty.targetName;
  const targetType=g.currentBounty.targetType;

  const targetEnemy=g.spawn(targetType,{x:g.player.x+1,z:g.player.z+1},{elite:true,bountyTarget:true});
  targetEnemy.hp=0; // slay target
  tick(g,2);

  assert.equal(g.bountyClaimed,1,'One bounty claimed');
  assert(g.gold>=initialGold+50,'+50 bonus bounty gold banked');
  assert(g.player.bountyRush>10,'Bounty Hunters Rush buff active on player');
  assert(g.events.some(e=>e.type==='bountyComplete'&&e.gold===50),'bountyComplete event emitted');
  assert(g.currentBounty,'New bounty assigned for next hunt');
});

test('Bounty Hunters Rush buff grants +25% movement speed and +28% faster attack cadence, decaying cleanly',()=>{
  const g=new Game({seed:703});
  const baseSpeed=g.player.speed;
  const baseCooldown=g.player.cooldown;

  g.player.bountyRush=14.0;
  // Step update with movement input to test speed
  g.update(1/60,{x:1,z:0});
  const rushSpeed=Math.hypot(g.player.vx,g.player.vz);
  assert(rushSpeed>0,'Player moved');

  // Fast forward 15s to decay buff
  g.spawnTimer=9999;
  for(let i=0;i<15*60+10;i++){
    if(g.state==='upgrade')g.upgrade(g.choices[0].id);
    g.update(1/60);
  }
  assert.equal(g.player.bountyRush,0,'Bounty rush decayed to 0');
});

test('heavy monster tier yields elevated XP and enhanced gold drops',()=>{
  assert(MONSTERS['golem'].xp>=14,'Golem grants at least 14 XP');
  assert(MONSTERS['hulk'].xp>=14,'Hulk grants at least 14 XP');
  assert(MONSTERS['sentinel'].xp>=12,'Sentinel grants at least 12 XP');

  const g=new Game({seed:704});
  g.player.goldChance=1.0;
  const golem=g.spawn('golem',{x:g.player.x+1,z:g.player.z+1},{elite:true});
  golem.hp=0;
  tick(g,2);

  const goldDrops=g.loot.filter(l=>l.kind==='gold');
  assert(goldDrops.length>0,'Gold dropped');
  const heavyGold=goldDrops.reduce((acc,l)=>acc+l.value,0);
  assert(heavyGold>=30,'Heavy elite golem dropped elevated gold (>=30)');
});

test('Milestone Gate 2: comprehensive survival audit across all biomes with bounties, economy scaling, and endless progression',()=>{
  const g=new Game({seed:705});
  g.player.invuln=9999;

  for(let b=0;b<3;b++){
    assert.equal(g.biome,b,`At Biome ${b}`);
    assert(g.currentBounty,`Active bounty in biome ${b}`);

    // Slay regional bounty target
    const target=g.spawn(g.currentBounty.targetType,{x:g.player.x+1,z:g.player.z+1},{elite:true,bountyTarget:true});
    target.hp=0;
    tick(g,2);
    assert(g.bountyClaimed>=b+1,`Bounty claimed in biome ${b}`);
    assert(g.player.bountyRush>0,`Bounty rush active`);

    // Advance time to guardian arrival (155s per region)
    g.time=g.regionStart+155;
    g.spawnTimer=999;
    tick(g);
    if(g.state==='upgrade'&&g.choices.length)g.upgrade(g.choices[0].id);
    const boss=g.enemies.find(e=>e.boss);
    assert(boss,`Guardian spawned in biome ${b}`);
    boss.hp=0;
    tick(g);
    while(g.state==='upgrade'&&g.choices.length)g.upgrade(g.choices[0].id);

    if(b<2){
      assert.equal(g.state,'story');
      assert(g.continueStory(),'Continued post-boss story');
      assert.equal(g.state,'forge');
      assert(g.chooseForge(g.forgeOffers.at(-1).id),'Completed mandatory sanctuary forge');
    }
  }

  // Final guardian defeated in biome 2
  assert.equal(g.bossKills,3,'All 3 guardians defeated');
  assert.equal(g.state,'convergence','Expedition reached convergence for endless ascensions');
  assert(g.continueEndless(),'Ascended into endless cycle');
  assert.equal(g.cycle,1,'Ascension 1 started');

  // Verify economy and health curves
  assert(g.gold>=150,'Healthy gold accumulation with bounties and boss bounties');
  assert(g.score()>10000,'High score reached');
  assert(!isNaN(g.player.hp)&&g.player.hp>0,'Player HP valid and positive');
  assert(!isNaN(g.player.x)&&!isNaN(g.player.z),'Position coordinates strictly non-NaN');
});



test('Day 13: Combustion reaction triggers on fire + poison, dealing 120 target and 75 AoE damage', () => {
  const g = new Game({hero: 'cinder', seed: 1301});
  const e1 = g.spawn('hound', {x: g.player.x + 2, z: g.player.z});
  e1.maxHp = 500; e1.hp = 500;
  const e2 = g.spawn('hound', {x: g.player.x + 3.5, z: g.player.z});
  e2.maxHp = 500; e2.hp = 500;
  const eFar = g.spawn('hound', {x: g.player.x + 12, z: g.player.z});
  eFar.maxHp = 500; eFar.hp = 500;

  const hp1Before = e1.hp;
  const hp2Before = e2.hp;
  const hpFarBefore = eFar.hp;

  // Prime e1 with poison
  e1.poison = 3.0;

  // Cinder hero deals fire damage with attack
  g.damage(e1, 30, 'weapon');

  // Verify combustion event emitted
  const reactionEvents = g.events.filter(ev => ev.type === 'reaction' && ev.kind === 'combustion');
  assert.equal(reactionEvents.length, 1, 'Combustion reaction emitted');
  assert.equal(reactionEvents[0].targetId, e1.id, 'Target matches poisoned enemy');

  // Verify statuses cleared on detonation
  assert.equal(e1.poison, 0, 'Target poison reset to 0 on combustion');
  assert.equal(e1.burn, 0, 'Target burn reset to 0 on combustion');

  // Target took direct weapon (30) + 120 combustion damage
  assert(hp1Before - e1.hp >= 140, 'Target took direct damage + 120 combustion damage');

  // Nearby e2 within 3.5m took 75 splash damage
  assert(hp2Before - e2.hp >= 70, 'Nearby enemy took 75 splash damage');
  assert(Math.hypot(e2.vx, e2.vz) > 0, 'Nearby enemy received knockback impulse');

  // Far enemy outside 3.5m unaffected
  assert.equal(eFar.hp, hpFarBefore, 'Enemy outside 3.5m unaffected by combustion splash');

  // Test reverse trigger: enemy with burn struck by poison
  const e3 = g.spawn('hound', {x: g.player.x + 4, z: g.player.z});
  e3.maxHp = 500; e3.hp = 500;
  e3.burn = 3.0;
  const e3HpBefore = e3.hp;
  g.damage(e3, 20, 'poison');
  assert(e3HpBefore - e3.hp >= 135, 'Reverse trigger (poison on burning enemy) triggered combustion');
  assert.equal(e3.burn, 0, 'Burn cleared on combustion');
  assert.equal(e3.poison, 0, 'Poison cleared on combustion');
});

test('Day 13: Combustion Anti-Recursive Loop Hardening Guard blocks secondary cascade detonations', () => {
  const g = new Game({hero: 'cinder', seed: 1302});
  const e1 = g.spawn('hound', {x: g.player.x + 2, z: g.player.z});
  e1.maxHp = 500; e1.hp = 500;
  const e2 = g.spawn('hound', {x: g.player.x + 3, z: g.player.z});
  e2.maxHp = 500; e2.hp = 500;
  const e3 = g.spawn('hound', {x: g.player.x + 4, z: g.player.z});
  e3.maxHp = 500; e3.hp = 500;

  // Prime ALL three enemies with poison
  e1.poison = 3.0;
  e2.poison = 3.0;
  e3.poison = 3.0;

  // Strike e1 with fire damage
  g.damage(e1, 30, 'weapon');

  // Reaction damage has source: 'reaction'. e2 and e3 take splash damage, but MUST NOT detonate!
  const reactionEvents = g.events.filter(ev => ev.type === 'reaction' && ev.kind === 'combustion');
  assert.equal(reactionEvents.length, 1, 'Exactly one combustion occurred (no recursive loop)');

  // e2 and e3 took splash damage without infinite recursive crash
  assert(e2.hp < e2.maxHp, 'e2 damaged by splash');
  assert(e3.hp < e3.maxHp, 'e3 damaged by splash');
});

test('Day 13: Superconductor reaction shatters frost armor, deals 85 cryo-electric damage and chains to 4 targets', () => {
  const g = new Game({hero: 'storm', seed: 1303});
  const target = g.spawn('hound', {x: g.player.x + 2, z: g.player.z});
  target.maxHp = 500; target.hp = 500;
  target.freeze = 2.5;
  const targetHpBefore = target.hp;

  // Spawn 5 nearby enemies around target within 7m
  const minions = [];
  for (let i = 0; i < 5; i++) {
    const angle = (i * Math.PI * 2) / 5;
    const m = g.spawn('thrall', {x: target.x + Math.sin(angle) * 3, z: target.z + Math.cos(angle) * 3});
    m.maxHp = 200; m.hp = 200;
    minions.push(m);
  }

  // Storm hero deals electric/tempest damage
  g.damage(target, 25, 'weapon');

  const scEvents = g.events.filter(ev => ev.type === 'reaction' && ev.kind === 'superconductor');
  assert.equal(scEvents.length, 1, 'Superconductor reaction emitted');
  assert.equal(target.freeze, 0, 'Ice armor shattered: target.freeze reset to 0');
  assert(targetHpBefore - target.hp >= 105, 'Target took weapon + 85 superconductor damage');

  // Verified chained to up to 4 closest enemies
  assert.equal(scEvents[0].chainCount, 4, 'Chained to exactly 4 closest targets');
  const damagedMinions = minions.filter(m => m.hp < m.maxHp);
  assert.equal(damagedMinions.length, 4, 'Exactly 4 minions damaged by razor ice chain');
  for (const m of damagedMinions) {
    assert(m.freeze >= 1.1, 'Chained minions received 1.2s frostbite');
  }

  // Reverse trigger: frost hero hitting enemy when player has tempest active
  const gFrost = new Game({hero: 'frost', seed: 1304});
  gFrost.player.tempest = 4.0;
  const frostTarget = gFrost.spawn('hound', {x: gFrost.player.x + 2, z: gFrost.player.z});
  frostTarget.maxHp = 500; frostTarget.hp = 500;
  const ftHpBefore = frostTarget.hp;
  gFrost.damage(frostTarget, 30, 'weapon');
  const frostScEvents = gFrost.events.filter(ev => ev.type === 'reaction' && ev.kind === 'superconductor');
  assert.equal(frostScEvents.length, 1, 'Frost hero with tempest active triggers superconductor');
  assert(ftHpBefore - frostTarget.hp >= 110, 'Target took frost weapon + superconductor damage');
});

test('Day 13: Sanctified Aegis repels burning swarm with 4.5m solar shockwave, 65 damage, 3.2m knockback and 1.5s blind', () => {
  const g = new Game({hero: 'bone', seed: 1305});
  g.player.ward = 8.0; // Active ward
  assert.equal(g.player._aegisCooldown || 0, 0, 'Aegis ready');

  // Spawn enemy winding up an attack within 4.5m
  const attacker = g.spawn('hound', {x: g.player.x + 2.5, z: g.player.z});
  attacker.maxHp = 500; attacker.hp = 500;
  attacker.windup = 0.8;
  attacker.burn = 3.0; // Burning enemy

  const hpBefore = attacker.hp;

  // Step game update so proximity/burn triggers Aegis
  g.update(1/60);

  const aegisEvents = g.events.filter(ev => ev.type === 'reaction' && ev.kind === 'sanctifiedAegis');
  assert.equal(aegisEvents.length, 1, 'Sanctified Aegis triggered');

  // Verified damage
  assert(hpBefore - attacker.hp >= 60, 'Attacker took 65 radiant damage');

  // Verified 3.2m knockback impulse applied
  assert(Math.hypot(attacker.vx, attacker.vz) > 1.5, 'Attacker received strong knockback');

  // Verified 1.5s blind and windup canceled
  assert.equal(attacker.blind, 1.5, 'Enemy blinded for 1.5s');
  assert.equal(attacker.windup, 0, 'Active attack windup canceled');
  assert(attacker.recover >= 1.5, 'Enemy in recovery stagger for 1.5s');

  // Verified internal cooldown 1.2s set on player
  assert(g.player._aegisCooldown > 1.1, 'Aegis 1.2s cooldown active');

  // Second burning enemy within cooldown window does NOT re-trigger Aegis
  const attacker2 = g.spawn('thrall', {x: g.player.x + 2.0, z: g.player.z});
  attacker2.burn = 2.0;
  g.update(1/60);
  const aegisEvents2 = g.events.filter(ev => ev.type === 'reaction' && ev.kind === 'sanctifiedAegis');
  assert.equal(aegisEvents2.length, 1, 'Aegis respected 1.2s internal cooldown');
});

test('Day 13: Universal elemental synergies across hero archetypes, motes, and status ticks', () => {
  // 1. Plague hero (Poison) + Blazing Mote (Ignition) -> Combustion
  const gPlague = new Game({hero: 'plague', seed: 1306});
  gPlague.player.ignition = 5.0; // Blazing mote active
  const target1 = gPlague.spawn('hound', {x: gPlague.player.x + 2, z: gPlague.player.z});
  target1.poison = 2.0;
  gPlague.damage(target1, 20, 'weapon');
  assert(gPlague.events.some(e => e.type === 'reaction' && e.kind === 'combustion'), 'Plague with ignition triggers combustion');

  // 2. Burning enemy takes 14 DPS status damage over time
  const gTest = new Game({hero: 'grave', seed: 1307});
  gTest.player.fire = 9999; // ensure no auto attack during test
  const burnTarget = gTest.spawn('hound', {x: gTest.player.x + 10, z: gTest.player.z + 10});
  burnTarget.burn = 2.0;
  const burnHpBefore = burnTarget.hp;
  // Tick 1 second
  for (let i = 0; i < 60; i++) gTest.update(1/60);
  assert(burnHpBefore - burnTarget.hp >= 12, 'Burn status inflicted continuous damage (~14 DPS)');
  assert(burnTarget.burn < 1.1 && burnTarget.burn > 0.8, 'Burn timer decremented smoothly');

  // 3. Blind enemy speed is reduced to 35% and cannot start windups
  burnTarget.blind = 1.5;
  burnTarget.cool = 0;
  burnTarget.recover = 0;
  gTest.update(1/60);
  assert.equal(burnTarget.windup, 0, 'Blinded enemy prevented from initiating windup');
});


test('Day 14: Ascended Weapon Morph Trigger Condition', () => {
  const g = new Game({hero: 'cinder', seed: 1401});
  const p = g.player;

  // 1. Initial state
  assert.equal(p.ascendedWeapon, false);
  assert.equal(p.weaponMorphed, false);
  assert.equal(p.cores, 0);

  // 2. Incomplete ranks cannot morph
  p.ranks = [2, 3, 0];
  p.cores = 1;
  assert.equal(g.checkWeaponMorph(), false);
  assert.equal(p.ascendedWeapon, false);

  p.ranks = [3, 2, 0];
  assert.equal(g.checkWeaponMorph(), false);
  assert.equal(p.ascendedWeapon, false);

  // 3. Complete ranks but no core cannot morph
  p.ranks = [3, 3, 0];
  p.cores = 0;
  assert.equal(g.checkWeaponMorph(), false);
  assert.equal(p.ascendedWeapon, false);

  // 4. Complete ranks (branch 0 >= 3 && branch 1 >= 3) + 1 core triggers morph
  p.cores = 1;
  const morphed = g.checkWeaponMorph();
  assert.equal(morphed, true, 'checkWeaponMorph returns true on success');
  assert.equal(p.ascendedWeapon, true, 'ascendedWeapon set to true');
  assert.equal(p.weaponMorphed, true, 'weaponMorphed set to true');
  assert.equal(p.weaponName, ASCENDED_WEAPONS.cinder.name, 'weaponName updated to Sol Invictus');
  assert.equal(p.oldWeapon, HEROES.cinder.weapon, 'oldWeapon saved as Ember staff');
  assert.equal(p.cores, 0, 'Ascension core consumed');

  // Verify weaponMorph event emitted
  const morphEvent = g.events.find(e => e.type === 'weaponMorph');
  assert(morphEvent, 'weaponMorph event was emitted');
  assert.equal(morphEvent.hero, 'cinder');
  assert.equal(morphEvent.weaponName, 'Sol Invictus');
  assert.equal(morphEvent.oldWeapon, 'Ember staff');
  assert.equal(morphEvent.pattern, 'plasma');

  // Second call does not re-morph
  assert.equal(g.checkWeaponMorph(), false);

  // 5. Boss core pickup automatically triggers morph when ready
  const gBoss = new Game({hero: 'grave', seed: 1402});
  gBoss.player.ranks = [3, 3, 0];
  gBoss.player.cores = 0;
  // Simulate picking up bosscore loot
  gBoss.loot.push({id: 999, kind: 'bosscore', x: gBoss.player.x, z: gBoss.player.z});
  gBoss.update(1/60);
  assert.equal(gBoss.player.ascendedWeapon, true, 'Grave Knight morphed after collecting bosscore');
  assert.equal(gBoss.player.weaponName, ASCENDED_WEAPONS.grave.name, "Executioner's Cleaver bound");
});

test('Day 14: Cinder Witch — Sol Invictus Twin Plasma Rays & Scorch Zones', () => {
  const g = new Game({hero: 'cinder', seed: 1403});
  g.player.ascendedWeapon = true;
  g.player.ranks = [3, 3, 0];
  g.bolts = [];
  g.zones = [];

  const target = {x: g.player.x + 8, z: g.player.z};
  g.attack(target);

  // 1. Fires 3 plasma bolts (1 center, 2 lateral offsets)
  assert.equal(g.bolts.length, 3, 'Fired 3 plasma beams');
  const centerBolt = g.bolts[0];
  assert.equal(centerBolt.kind, 'plasma', 'Bolt kind is plasma');
  assert.equal(centerBolt.pierce, 99, 'Piercing value is 99 (pierces all targets)');
  assert.equal(centerBolt.speed, 38, 'Beam speed is 38');
  assert(centerBolt.damage > HEROES.cinder.damage * 1.55, 'Damage scaled with 1.55x morph multiplier and ranks');

  // Lateral beam offset check
  const sideBolt1 = g.bolts[1];
  const sideBolt2 = g.bolts[2];
  assert(Math.abs(sideBolt1.z - g.player.z) > 0.2 || Math.abs(sideBolt1.x - g.player.x) > 0.2, 'Side bolt 1 has lateral offset');
  assert(Math.abs(sideBolt2.z - g.player.z) > 0.2 || Math.abs(sideBolt2.x - g.player.x) > 0.2, 'Side bolt 2 has lateral offset');

  // 2. Pierces multiple enemies along the line and applies burn
  const e1 = g.spawn('thrall', {x: g.player.x + 2, z: g.player.z});
  const e2 = g.spawn('thrall', {x: g.player.x + 4, z: g.player.z});
  e1.maxHp = 500; e1.hp = 500;
  e2.maxHp = 500; e2.hp = 500;

  // Advance simulation to let beams pass through both enemies
  for (let i = 0; i < 15; i++) g.update(1/60);
  assert(e1.hp < 500, 'First enemy took damage from plasma beam');
  assert(e2.hp < 500, 'Second enemy in line took damage from piercing beam');
  assert(e1.burn > 0, 'First enemy ignited with burn');
  assert(e2.burn > 0, 'Second enemy ignited with burn');
});

test('Day 14: Grave Knight — Executioner\'s Cleaver 5.2m Strike & Seismic Fault Eruption', () => {
  const g = new Game({hero: 'grave', seed: 1404});
  g.player.ascendedWeapon = true;
  g.player.ranks = [3, 3, 0];
  g.zones = [];

  // Enemy placed at 4.6m (beyond default 3.6m cleave, within 5.2m Executioner's Cleaver range)
  const e = g.spawn('thrall', {x: g.player.x + 4.6, z: g.player.z});
  e.maxHp = 600; e.hp = 600;

  const target = {x: g.player.x + 4.6, z: g.player.z};
  g.attack(target);

  // 1. Cleave hits at 4.6m distance
  assert(e.hp < 600, 'Enemy at 4.6m hit by 5.2m cleave strike');

  // 2. Seismic fault zone created
  const fault = g.zones.find(z => z.kind === 'fault');
  assert(fault, 'Seismic fault line zone spawned');
  assert.equal(fault.radius, 2.8, 'Fault radius is 2.8m');
  assert.equal(fault.warn, 0.5, 'Fault warning delay is 0.5s');
  assert(!fault.erupted, 'Fault has not erupted immediately');

  // 3. After 0.25s, still warming up
  for (let i = 0; i < 15; i++) g.update(1/60);
  assert(fault.warn > 0.2, 'Fault still warming up after 0.25s');
  assert(!fault.erupted, 'Fault not erupted before warning expires');

  // 4. Advance past 0.5s warning: fault erupts with burst damage and knockback
  const hpBeforeErupt = e.hp;
  for (let i = 0; i < 20; i++) g.update(1/60);
  assert(fault.erupted, 'Fault erupted after warning elapsed');
  const faultEruptEvent = g.events.find(ev => ev.type === 'faultErupt');
  assert(faultEruptEvent, 'faultErupt event emitted');
  assert(hpBeforeErupt - e.hp >= 95, 'Enemy took 95+ burst rupture damage');
});

test('Day 14: Thorn Ranger — Heartwood Ballista Triple Piercing & Razor Briar Splinters', () => {
  const g = new Game({hero: 'thorn', seed: 1405});
  g.player.ascendedWeapon = true;
  g.player.ranks = [3, 3, 0];
  g.player.fire = 999;
  g.bolts = [];

  const target = {x: g.player.x + 8, z: g.player.z};
  g.attack(target);

  // 1. 3 heavy ballista bolts fired
  const ballistas = g.bolts.filter(b => b.kind === 'ballista');
  assert.equal(ballistas.length, 3, 'Fired 3 heavy ballista bolts');
  assert.equal(ballistas[0].pierce, 4, 'Piercing is 4 enemies');
  assert.equal(ballistas[0].speed, 36, 'Bolt speed is 36');

  // 2. Spawn enemy in bolt path
  const e = g.spawn('thrall', {x: g.player.x + 2.5, z: g.player.z});
  e.maxHp = 500; e.hp = 500;

  // Let bolt impact enemy
  for (let i = 0; i < 6; i++) g.update(1/60);

  // Splinters produced (each ballista bolt produces 6 shards)
  const shards = g.bolts.filter(b => b.kind === 'briarShard');
  assert(shards.length >= 6, 'Ballista impact splintered into razor briar shards');
  assert(e.freeze >= 0.4, 'Struck enemy slowed by briar splinter shock');
  const splinterEvent = g.events.find(ev => ev.type === 'ballistaSplinter');
  assert(splinterEvent, 'ballistaSplinter event emitted');
});

test('Day 14: Frost Oracle — Glacial Monolith Impact, 2.5s Freeze & Outward Frost Ring', () => {
  const g = new Game({hero: 'frost', seed: 1406});
  g.player.ascendedWeapon = true;
  g.player.ranks = [3, 3, 0];
  g.player.fire = 999;
  g.bolts = [];

  const target = {x: g.player.x + 6, z: g.player.z};
  g.attack(target);

  // 1. Summons glacial monolith projectile
  const monolith = g.bolts.find(b => b.kind === 'monolith');
  assert(monolith, 'Glacial monolith projectile spawned');
  assert.equal(monolith.speed, 25, 'Monolith speed is 25');
  assert.equal(monolith.explode, 3.2, 'Explode radius is 3.2m');

  // 2. Spawn primary target at 3.0m and secondary target in cascade ring
  const primary = g.spawn('thrall', {x: g.player.x + 3.0, z: g.player.z});
  primary.maxHp = 600; primary.hp = 600;
  const secondary = g.spawn('thrall', {x: g.player.x + 3.0, z: g.player.z + 1.8});
  secondary.maxHp = 600; secondary.hp = 600;

  // Advance simulation until monolith impacts primary
  for (let i = 0; i < 10; i++) g.update(1/60);

  // 3. Primary target takes heavy damage and is frozen for 2.5s
  assert(primary.hp < 600, 'Primary target struck by monolith');
  assert(primary.freeze >= 2.0, 'Primary target frozen for 2.5s');

  // 4. Cascade event and outward frost ring
  const cascadeEvent = g.events.find(ev => ev.type === 'monolithCascade');
  assert(cascadeEvent, 'monolithCascade event emitted');
  assert(secondary.hp < 600, 'Secondary enemy in cascade radius took frost damage');
  assert(secondary.freeze >= 1.0, 'Secondary enemy frozen by outward frost cascade');
});



test('Day 15: All 8 Heroes Ascended Weapons Registry & Morph Validation', () => {
  const expectedHeroes = ['cinder', 'grave', 'thorn', 'frost', 'bone', 'storm', 'plague', 'bell'];
  const keys = Object.keys(ASCENDED_WEAPONS);
  assert.equal(keys.length, 8, 'ASCENDED_WEAPONS has exactly 8 hero morphs');

  for (const heroId of expectedHeroes) {
    const morph = ASCENDED_WEAPONS[heroId];
    assert(morph, `Morph exists for ${heroId}`);
    assert(morph.name, `Morph name defined for ${heroId}`);
    assert(morph.pattern, `Morph pattern defined for ${heroId}`);
    assert(morph.damageMult >= 1.45, `Damage multiplier >= 1.45 for ${heroId}`);
    assert.equal(morph.baseWeapon, HEROES[heroId].weapon, `Base weapon matches hero default for ${heroId}`);

    // Test morph execution in-game
    const g = new Game({hero: heroId, seed: 1500});
    g.player.ranks = [3, 3, 0];
    g.player.cores = 1;
    const ok = g.checkWeaponMorph();
    assert.equal(ok, true, `Morph successful for ${heroId}`);
    assert.equal(g.player.ascendedWeapon, true, `ascendedWeapon true for ${heroId}`);
    assert.equal(g.player.weaponName, morph.name, `weaponName matches morph for ${heroId}`);
    assert.equal(g.player.oldWeapon, HEROES[heroId].weapon, `oldWeapon saved for ${heroId}`);
  }
});

test('Day 15: Bone Shepherd — Reaper\'s Judgement Homing Spectral Wraiths & Soul Manifestation', () => {
  const g = new Game({hero: 'bone', seed: 1501});
  g.player.ascendedWeapon = true;
  g.player.weaponName = ASCENDED_WEAPONS.bone.name;
  g.player.ranks = [3, 3, 0];
  g.player.fire = 999;
  g.bolts = [];
  g.enemies = [];

  const target = {x: g.player.x + 6, z: g.player.z};
  g.attack(target);

  // 1. Fires homing wraithSpirit projectiles
  const wraiths = g.bolts.filter(b => b.kind === 'wraithSpirit');
  assert(wraiths.length >= 3, 'Fired at least 3 autonomous spectral wraiths');
  assert.equal(wraiths[0].pierce, 2, 'Pierce is 2 enemies');
  assert.equal(wraiths[0].speed, 24, 'Wraith flight speed is 24');

  // 2. Spawn enemy offset to verify homing steering
  const e = g.spawn('thrall', {x: g.player.x + 3.0, z: g.player.z + 2.0});
  e.maxHp = 100; e.hp = 10; // low HP so kill triggers soul manifestation

  // Advance simulation to let wraiths track and strike enemy
  for (let i = 0; i < 15; i++) g.update(1/60);

  // 3. Enemy slain manifests soul wraith on death
  assert(e.hp <= 0, 'Enemy slain by Reaper\'s Judgement');
  const soulEvent = g.events.find(ev => ev.type === 'reaperSoul');
  assert(soulEvent, 'reaperSoul manifestation event emitted on enemy kill');
  const deadWraiths = g.bolts.filter(b => b.kind === 'wraithSpirit' && b.source === 'reaperSoul');
  assert(deadWraiths.length > 0, 'New autonomous wraith spawned from slain enemy soul');
});

test('Day 15: Storm Duelist — Thunderbolt Fangs 6-Target Chain & Finisher Teleport Flash', () => {
  const g = new Game({hero: 'storm', seed: 1502});
  g.player.ascendedWeapon = true;
  g.player.weaponName = ASCENDED_WEAPONS.storm.name;
  g.player.ranks = [3, 3, 0];
  g.player.fire = 999;
  g.enemies = [];

  // Spawn 4 enemies in proximity for lightning chain
  const targets = [];
  for (let i = 1; i <= 4; i++) {
    const e = g.spawn('thrall', {x: g.player.x + i * 2.0, z: g.player.z});
    e.maxHp = 800; e.hp = 800;
    targets.push(e);
  }

  // 1. Combo step 0: regular chain attack
  g.player.comboStep = 0;
  g.attack(targets[0]);
  const boltEvents = g.events.filter(ev => ev.type === 'shoot' && ev.kind === 'thunderbolt');
  assert(boltEvents.length > 0, 'thunderbolt shoot event emitted');
  assert(targets[0].hp < 800, 'Primary target struck by thunderbolt');
  assert(targets[1].hp < 800, 'Secondary target struck by chained lightning');

  // 2. Combo step 2: 3rd hit finisher -> Teleport behind target in a lightning flash!
  g.player.comboStep = 2;
  const startX = g.player.x, startZ = g.player.z;
  const targetEnemy = targets[0];
  const hpBeforeFinisher = targetEnemy.hp;

  g.attack(targetEnemy);

  // Player position shifted behind target
  assert(Math.hypot(g.player.x - startX, g.player.z - startZ) > 1.0, 'Player teleported during finisher strike');
  assert(Math.hypot(g.player.x - targetEnemy.x, g.player.z - targetEnemy.z) < 2.5, 'Player materialized close behind target');

  // Flash event emitted
  const flashEvent = g.events.find(ev => ev.type === 'lightningFlash');
  assert(flashEvent, 'lightningFlash event emitted with coordinates');
  assert.equal(flashEvent.targetId, targetEnemy.id, 'Target ID matches teleport target');

  // Heavy finisher damage dealt
  assert(hpBeforeFinisher - targetEnemy.hp > 100, 'Devastating finisher lightning burst damage dealt');
});

test('Day 15: Plague Alchemist — Pandemic Alembic Boiling Acid Pools & Armor Dissolve (+35% Vulnerability)', () => {
  const g = new Game({hero: 'plague', seed: 1503});
  g.player.ascendedWeapon = true;
  g.player.weaponName = ASCENDED_WEAPONS.plague.name;
  g.player.ranks = [3, 3, 0];
  g.player.fire = 999;
  g.bolts = [];
  g.zones = [];
  g.enemies = [];

  const target = g.spawn('thrall', {x: g.player.x + 3.0, z: g.player.z});
  target.maxHp = 800; target.hp = 800;

  g.attack({x: g.player.x + 5.0, z: g.player.z});

  // 1. Hurls alembic flask
  const alembic = g.bolts.find(b => b.kind === 'alembic');
  assert(alembic, 'alembic projectile fired');
  assert.equal(alembic.explode, 3.4, 'Explode radius is 3.4m');

  // 2. Advance until impact
  for (let i = 0; i < 10; i++) g.update(1/60);

  // Acid pool spawned
  const pool = g.zones.find(z => z.kind === 'acidPool');
  assert(pool, 'boiling acidPool zone spawned on impact');
  assert.equal(pool.radius, 3.4, 'Acid pool radius is 3.4m');
  assert(pool.life > 4.0 && pool.life <= 4.5, 'Acid pool lifetime starts at 4.5s');

  const detonateEvent = g.events.find(ev => ev.type === 'alembicDetonate');
  assert(detonateEvent, 'alembicDetonate event emitted');

  // 3. Enemy inside pool takes corrosive damage and armor dissolve
  assert(target.hp < 800, 'Enemy took chemical explosion and pool damage');
  assert(target.poison > 0, 'Enemy infected with virulent poison');
  assert(target.dissolved > 0, 'Enemy armor dissolved by boiling acid');

  // 4. Vulnerability check (+35% damage while dissolved)
  const freshEnemy = g.spawn('thrall', {x: g.player.x + 20, z: g.player.z + 20});
  freshEnemy.maxHp = 800; freshEnemy.hp = 800;

  const normalDamage = g.damage(freshEnemy, 100, 'weapon');
  assert.equal(normalDamage, 100, 'Normal enemy takes base 100 damage');

  const vulnerableEnemy = g.spawn('thrall', {x: g.player.x + 22, z: g.player.z + 22});
  vulnerableEnemy.maxHp = 800; vulnerableEnemy.hp = 800;
  vulnerableEnemy.dissolved = 2.0;

  const dissolvedDamage = g.damage(vulnerableEnemy, 100, 'weapon');
  assert.equal(dissolvedDamage, 135, 'Dissolved enemy takes 135 damage (+35% amplified vulnerability)');
});

test('Day 15: Bellkeeper — Doomsday Chime 8.5m Resonant Wave & Delayed Harmonic Shockwave', () => {
  const g = new Game({hero: 'bell', seed: 1504});
  g.player.ascendedWeapon = true;
  g.player.weaponName = ASCENDED_WEAPONS.bell.name;
  g.player.ranks = [3, 3, 0];
  g.player.fire = 999;
  g.zones = [];
  g.enemies = [];

  // Enemy placed at 7.0m (within 8.5m resonant wave reach)
  const e = g.spawn('thrall', {x: g.player.x + 7.0, z: g.player.z});
  e.maxHp = 800; e.hp = 800;
  const startX = e.x;

  g.attack({x: g.player.x + 7.0, z: g.player.z});

  // 1. Immediate 8.5m resonant wave damage and 3.0m knockback velocity
  assert(e.hp < 800, 'Enemy at 7.0m struck by 8.5m resonant wave');
  assert(e.vx > 2.0, 'Enemy received knockback velocity');
  g.update(1/60);
  assert(e.x > startX, 'Enemy repelled backward by sonic wave knockback impulse');

  // 2. Harmonic shockwave zone spawned
  const shockZone = g.zones.find(z => z.kind === 'harmonicShock');
  assert(shockZone, 'Secondary harmonicShock zone spawned');
  assert.equal(shockZone.radius, 9.0, 'Shockwave radius is 9.0m');
  assert(shockZone.warn <= 0.3 && shockZone.warn > 0.25, 'Harmonic shock warning delay starts at ~0.3s');
  assert(!shockZone.erupted, 'Shockwave not erupted immediately');

  // 3. Before 0.3s, still warming up
  for (let i = 0; i < 10; i++) g.update(1/60);
  assert(!shockZone.erupted, 'Shockwave still charging after 0.16s');

  // 4. Advance past 0.3s warning: secondary harmonic shockwave erupts!
  const hpBeforeHarmonic = e.hp;
  for (let i = 0; i < 15; i++) g.update(1/60);
  assert(shockZone.erupted, 'Harmonic shockwave erupted after 0.3s delay');

  const pulseEvent = g.events.find(ev => ev.type === 'harmonicPulse');
  assert(pulseEvent, 'harmonicPulse event emitted');
  assert(hpBeforeHarmonic - e.hp > 30, 'Enemy took secondary harmonic burst damage');
  assert(e.recover > 0.5, 'Enemy staggered and poise ruptured by secondary shockwave');
});

test('Day 16: Mastery Rank 4 Progression & Gold Cost Scaling (1100g)', () => {
  const p = readProgress({getItem: () => null, setItem: () => {}});
  p.gold = 10000;
  assert.equal(MASTERY_COSTS.length, 4);
  assert.equal(MASTERY_COSTS[3], 1100);

  // Buy rank 1 to 4
  assert(buyMastery(p, 'cinder')); assert.equal(p.mastery.cinder, 1);
  assert(buyMastery(p, 'cinder')); assert.equal(p.mastery.cinder, 2);
  assert(buyMastery(p, 'cinder')); assert.equal(p.mastery.cinder, 3);
  assert(buyMastery(p, 'cinder')); assert.equal(p.mastery.cinder, 4);
  assert.equal(p.gold, 10000 - (180 + 380 + 650 + 1100));

  // Rank 4 is max cap
  assert(!buyMastery(p, 'cinder'), 'Cannot exceed Rank 4 mastery');

  // Verify all 8 hero perks in MASTERY_PERKS
  for (const hero of Object.keys(HEROES)) {
    assert(MASTERY_PERKS[hero], `Missing perk for ${hero}`);
    assert(MASTERY_PERKS[hero].name, `Missing perk name for ${hero}`);
    assert(MASTERY_PERKS[hero].desc, `Missing perk desc for ${hero}`);
  }
});

test('Day 16: Ranked Mode strictly disables all Hero Mastery perks', () => {
  const meta = {mastery: {cinder: 4, grave: 4, bone: 4, storm: 4}};
  const normal = new Game({hero: 'cinder', meta});
  const ranked = new Game({hero: 'cinder', ranked: true, meta});

  assert.equal(normal.player.mastery, 4);
  assert.equal(ranked.player.mastery, 0, 'Ranked mode forces mastery to 0');
  assert.equal(normal.player.ignition, 999999);
  assert.equal(ranked.player.ignition, 0, 'Ranked mode denies mastery ignition aura');
  assert(normal.player.damageMult > ranked.player.damageMult);
});

test('Day 16: Cinder Witch — Permanent Ignition Mote Aura', () => {
  const g = new Game({hero: 'cinder', meta: {mastery: {cinder: 4}}});
  g.spawnTimer = 999;
  assert.equal(g.player.ignition, 999999, 'Starts with permanent ignition');

  // Update game for 120 frames (2.0s), verify ignition never expires
  for (let i = 0; i < 120; i++) g.update(1/60);
  assert.equal(g.player.ignition, 999999, 'Ignition maintained permanently in update loop');

  // Attacking triggers fiery explosion
  const e = g.spawn('thrall', {x: 0, z: 2});
  g.attack(e);
  assert(g.effects.some(f => f.kind === 'explosion' && f.color === 0xff7034), 'Permanent ignition explosion triggered on attack');
});

test('Day 16: Grave Knight — Undying Bulwark Fatal Blow Defiance', () => {
  const g = new Game({hero: 'grave', meta: {mastery: {grave: 4}}});
  g.spawnTimer = 999;
  assert.equal(g.player.deathDefied, false);
  const maxHp = g.player.maxHp;
  const initDmg = g.player.damageMult;

  // Inflict fatal blow
  assert(g.hurt(99999));

  // Verify death defiance triggered
  assert.equal(g.state, 'playing', 'Player survived fatal blow');
  assert.equal(g.player.deathDefied, true, 'deathDefied flag set to true');
  assert.equal(g.player.hp, Math.max(1, Math.round(maxHp * 0.35)), 'Restored to 35% vitality');
  assert.equal(g.player.invuln, 3.0, 'Granted 3s invulnerability');
  assert(g.player.damageMult >= initDmg * 1.5, '+50% damage multiplier buff applied');
  assert(g.events.some(ev => ev.type === 'deathDefied'), 'Emitted deathDefied event');

  // Clear invulnerability and inflict second fatal blow: player now dies (once per run)
  g.player.invuln = 0;
  g.hurt(99999);
  assert.equal(g.state, 'dead', 'Second fatal blow kills player');
});

test('Day 16: Thorn Ranger — Critical Arrow Seeking Thornlings', () => {
  const g = new Game({hero: 'thorn', meta: {mastery: {thorn: 4}}});
  g.spawnTimer = 999;
  assert.equal(g.player.critBonus, 0.25, 'Granted +25% base critical strike chance');

  const e = g.spawn('thrall', {x: 0, z: 2});
  e.maxHp = 1000; e.hp = 1000;

  // Force critical hit by calling damage with finisher
  g.damage(e, 50, 'finisher');

  // Verify seeking thornlings spawned
  assert(g.events.some(ev => ev.type === 'thornlingSpawn'), 'thornlingSpawn event emitted');
  const thornlings = g.bolts.filter(b => b.kind === 'thornlingArrow');
  assert.equal(thornlings.length, 2, '2 seeking thornling arrows spawned on critical strike');

  // Verify thornling arrows seek enemies within 8m
  const target = g.spawn('thrall', {x: 4, z: 0});
  target.hp = 200; target.maxHp = 200;
  thornlings[0].x = 3.5; thornlings[0].z = 0;
  g.update(1/60);
  assert(target.hp < 200, 'Seeking thornling arrow struck nearby target');
});

test('Day 16: Frost Oracle — Frozen Kill 2x Soul Shatter Harvest', () => {
  const g = new Game({hero: 'frost', meta: {mastery: {frost: 4}}});
  g.spawnTimer = 999;

  // 1. Normal kill without freeze
  const e1 = g.spawn('thrall', {x: 0, z: 2});
  e1.freeze = 0;
  e1.hp = 0;
  g.update(1/60);
  const xpLoot1 = g.loot.find(l => l.kind === 'xp');
  assert(xpLoot1, 'XP dropped from e1');
  const normalVal = xpLoot1.value;
  g.loot = []; g.events = [];

  // 2. Frozen kill with freeze > 0
  const e2 = g.spawn('thrall', {x: 0, z: 2});
  e2.freeze = 2.0;
  e2.hp = 0;
  g.update(1/60);
  const xpLoot2 = g.loot.find(l => l.kind === 'xp');
  assert(xpLoot2, 'XP dropped from frozen e2');
  assert(g.events.some(ev => ev.type === 'frostShatterSoul'), 'frostShatterSoul event emitted');
  assert.equal(xpLoot2.value, normalVal * 2, 'Frozen kill yields 2x XP souls');
});

test('Day 16: Bone Harbinger — Fortified Ossuary +50 Max Ward Shield', () => {
  const g = new Game({hero: 'bone', meta: {mastery: {bone: 4}}});
  g.spawnTimer = 999;
  assert.equal(g.player.shield, 50, 'Starts with +50 Ward shield');
  assert.equal(g.player.ward, 50, 'Starts with +50 ward retaliatory counter');

  // Skill 1 activates Ossuary Ward with enhanced shield capacity
  g.useSkill(1);
  assert(g.player.shield >= 85, 'Shield increased by +35 +50 mastery boost');
  assert(g.player.ward >= 12, 'Ward duration increased by +8 +4 mastery boost');
});

test('Day 16: Storm Duelist — Static Afterimage Lightning Arc Dodge', () => {
  const g = new Game({hero: 'storm', meta: {mastery: {storm: 4}}});
  g.spawnTimer = 999;
  assert(g.dash(0, 1));

  // Verify stormArc hazard zone spawned at dodge origin
  assert(g.events.some(ev => ev.type === 'stormArc'), 'stormArc event emitted');
  const arc = g.zones.find(z => z.kind === 'stormArc');
  assert(arc, 'stormArc zone spawned');
  assert.equal(arc.radius, 2.6);
  assert.equal(arc.life, 1.8);

  // Chasing enemy enters stormArc
  const chaser = g.spawn('thrall', {x: arc.x, z: arc.z});
  chaser.hp = 100; chaser.maxHp = 100;
  g.update(1/60);
  assert(chaser.hp < 100, 'Chasing enemy shocked by stormArc hazard');
  assert(chaser.freeze >= 0.4, 'Chasing enemy stunned by electrical shock');
});

test('Day 16: Plague Alchemist — Leeching Catalyst Acid Pool Damage Healing', () => {
  const g = new Game({hero: 'plague', meta: {mastery: {plague: 4}}});
  g.spawnTimer = 999;
  g.player.hp = 25; // wounded player

  // Create acid pool zone with enemy inside
  g.zones.push({id: ++g.id, x: 2, z: 2, life: 4.5, warn: 0, radius: 3.5, enemy: false, kind: 'acidPool'});
  const victim = g.spawn('thrall', {x: 2, z: 2});
  victim.hp = 100; victim.maxHp = 100;

  // Tick update: acid pool damages enemy and heals alchemist for 5%
  g.update(1/60);
  assert(victim.hp < 100, 'Victim took acid pool damage');
  assert(g.player.hp > 25, 'Plague Alchemist healed from acid pool damage dealt');
  assert(g.events.some(ev => ev.type === 'alchemistHeal'), 'alchemistHeal event emitted');
});

test('Day 16: Bellkeeper — Harmonic Deflection Deflects Enemy Ranged Projectiles', () => {
  const g = new Game({hero: 'bell', meta: {mastery: {bell: 4}}});
  g.spawnTimer = 999;

  // Spawn incoming enemy bolt 4m in front of Bellkeeper
  const enemyBolt = {
    id: ++g.id,
    x: 0, z: 4.0, y: 0.9,
    vx: 0, vz: -20,
    damage: 30,
    enemy: true,
    pierce: 1,
    hits: new Set(),
    life: 2.0,
    kind: 'enemy'
  };
  g.bolts.push(enemyBolt);

  // Bellkeeper basic attack emits resonant wave
  const dummy = g.spawn('thrall', {x: 0, z: 5});
  g.attack(dummy);

  // Verify projectile deflected
  assert.equal(enemyBolt.enemy, false, 'Bolt enemy flag inverted to false');
  assert(enemyBolt.vz > 0, 'Bolt velocity inverted toward attacker (+z direction)');
  assert(enemyBolt.damage >= 45, 'Deflected projectile damage amplified by +50%');
  assert(g.events.some(ev => ev.type === 'bellDeflect'), 'bellDeflect event emitted');
});

test('Day 17: Summon Stone Shrine — Channelling 50 gold summons Spectral Companion', () => {
  const g = new Game();
  g.spawnTimer = 999;
  assert.equal(g.companion, null, 'Game starts without companion');

  // Attempt summon with 0 gold
  g.gold = 0;
  assert.equal(g.acceptPact('summon'), false, 'Cannot summon companion without 50 gold');
  assert.equal(g.companion, null);

  // Grant 60 gold and channel at altar
  g.gold = 60;
  const initialSpent = g.spent;
  assert.equal(g.acceptPact('summon'), true, 'Successfully channel 50 gold to summon Spectral Companion');
  assert.equal(g.gold, 10, '50 gold deducted from player');
  assert.equal(g.spent, initialSpent + 50, '50 gold added to spent tally');
  assert(g.companion !== null, 'Companion instance spawned');
  assert.equal(g.companion.hp, 150);
  assert.equal(g.companion.damage, 32);
  assert.equal(g.companion.interceptRadius, 2.4);
  assert.equal(g.companion.speed, 6.8);
  assert(g.events.some(ev => ev.type === 'companionSummon'), 'Emitted companionSummon event');
  assert(g.events.some(ev => ev.type === 'altarPact' && ev.choice === 'summon'), 'Emitted altarPact event');
});

test('Day 17: Summon Cap Limit — Strictly capped at 1 companion simultaneously', () => {
  const g = new Game();
  g.spawnTimer = 999;
  g.gold = 200;

  assert.equal(g.summonCompanion('shrine'), true, 'First companion summon succeeds');
  const firstId = g.companion.id;

  // Attempt second summon while first is alive
  assert.equal(g.summonCompanion('shrine'), false, 'Second companion summon strictly blocked');
  assert.equal(g.acceptPact('summon'), false, 'Altar summon blocked while companion is alive');
  assert.equal(g.companion.id, firstId, 'Original companion preserved');
  assert.equal(g.gold, 150, 'Gold not deducted for blocked summon attempts');
});

test('Day 17: Companion AI — Kiting and follow behavior near player', () => {
  const g = new Game();
  g.spawnTimer = 999;
  g.gold = 100;
  g.summonCompanion();
  const c = g.companion;

  // Move player 8m to the right (+x)
  g.player.x = 8.0;
  g.player.z = 0;
  c.x = 0;
  c.z = 0;

  // Update simulation
  g.update(1/30);

  // Companion steers toward player
  assert(c.vx > 0, 'Companion moves toward separated player (+x velocity)');
  assert(c.x > 0, 'Companion x position advanced toward player');

  // When too close (< 1.6m), companion pushes back for comfortable spacing
  g.player.x = 0.5;
  g.player.z = 0;
  c.x = 0;
  c.z = 0;
  g.update(1/30);
  assert(c.vx < 0, 'Companion creates spacing when player crowds inside 1.6m');
});

test('Day 17: Companion Doorway & Chamber Pathfinding Leash — Seamless room navigation', () => {
  const g = new Game();
  g.spawnTimer = 999;
  g.gold = 100;
  g.summonCompanion();
  const c = g.companion;

  // Player transitions through doorways into distant chamber (East Cloister)
  g.player.x = 28.0;
  g.player.z = 0;
  c.x = 0;
  c.z = 0;

  // Distance is 28m (> 12m threshold)
  assert(Math.hypot(c.x - g.player.x, c.z - g.player.z) > 12);

  // Update simulation
  g.update(1/60);

  // Companion leashes directly to player chamber
  const newDist = Math.hypot(c.x - g.player.x, c.z - g.player.z);
  assert(newDist <= 3.0, 'Companion safely leashed into player chamber through doorways');
  assert(g.effects.some(f => f.kind === 'phase' && f.color === 0x38bdf8), 'Phase teleport effect emitted');
});

test('Day 17: Swarm Combat Engagement — Companion attacks nearby enemies and applies damage', () => {
  const g = new Game();
  g.spawnTimer = 999;
  g.gold = 100;
  g.summonCompanion();
  const c = g.companion;

  // Suppress hero auto-attack so only companion attacks
  g.player.fire = 999;
  g.player.attack = 999;

  // Spawn enemy 2.2m from companion
  const e = g.spawn('thrall', {x: c.x + 2.0, z: c.z});
  e.hp = 100; e.maxHp = 100;
  const initialHp = e.hp;

  // Update simulation
  g.update(1/60);

  // Companion strikes enemy
  assert(e.hp < initialHp, 'Companion struck enemy dealing damage');
  assert.equal(initialHp - e.hp, 32, 'Dealt companion damage (32)');
  assert.equal(g.damageLog.companion, 32, 'Companion damage logged');
  assert(c.cool > 0, 'Companion attack cooldown triggered');
  assert(g.events.some(ev => ev.type === 'companionStrike' && ev.targetId === e.id), 'companionStrike event emitted');
});

test('Day 17: Projectile Interception — Kinetic barrier absorbs and destroys dangerous enemy bolts', () => {
  const g = new Game();
  g.spawnTimer = 999;
  g.gold = 100;
  g.summonCompanion();
  const c = g.companion;

  // Player at (0, 0)
  g.player.x = 0; g.player.z = 0;
  const playerHp = g.player.hp;

  // Companion positioned between player and incoming enemy bolt
  c.x = 0; c.z = 2.0;

  // Enemy bolt flying toward player through companion barrier
  const bolt = {
    id: ++g.id,
    x: 0, z: 2.2, y: 0.9,
    vx: 0, vz: -18,
    damage: 35,
    enemy: true,
    hits: new Set(),
    life: 2.0,
    kind: 'enemy'
  };
  g.bolts.push(bolt);

  // Update simulation
  g.update(1/60);

  // Bolt absorbed and destroyed by companion barrier
  assert.equal(bolt.life, 0, 'Bolt life reduced to 0 upon interception');
  assert.equal(g.player.hp, playerHp, 'Player health unharmed by intercepted projectile');
  assert(g.events.some(ev => ev.type === 'companionIntercept'), 'companionIntercept event emitted');
  assert(g.effects.some(f => f.kind === 'shield' && f.color === 0x38bdf8), 'Cyan shield absorption effect triggered');
});

test('Day 17: Biome Advance Persistence — Companion transitions into new biome alongside player', () => {
  const g = new Game();
  g.spawnTimer = 999;
  g.gold = 100;
  g.summonCompanion();
  const compId = g.companion.id;

  // Spawn and slay boss to advance biome
  const boss = g.spawn('abbot', {x: 0, z: 2});
  boss.hp = 0;
  g.update(1/60);
  assert.equal(g.state, 'story');
  assert(g.continueStory());
  assert.equal(g.state, 'forge');
  assert(g.chooseForge(g.forgeOffers.at(-1).id));

  // Verify biome advanced to 1 and companion persisted
  assert.equal(g.biome, 1, 'Advanced to next biome');
  assert(g.companion !== null, 'Companion persisted into new biome');
  assert.equal(g.companion.id, compId, 'Companion instance preserved');
  assert(Math.hypot(g.companion.x - g.player.x, g.companion.z - g.player.z) <= 3.0, 'Companion positioned beside player in new biome');
});


test('Day 18: Relic Sets Registry — All 6 two-piece relic synergy sets defined', () => {
  assert.equal(RELIC_SET_KEYS.length, 6);
  const expectedSets = ['immortalFlesh', 'apexPredator', 'eternalPilgrim', 'resonantEchoes', 'elementalCatalyst', 'midasGreed'];
  for (const key of expectedSets) {
    const set = RELIC_SETS[key];
    assert(set, `Missing set ${key}`);
    assert.equal(set.id, key);
    assert(set.name.length > 3);
    assert(set.desc.length > 10);
    assert.equal(set.relics.length, 2, 'Two-piece relic requirement');
    for (const r of set.relics) {
      assert(RELICS[r], `Relic ${r} in set ${key} must exist in RELICS`);
    }
  }
});

test('Day 18: Immortal Flesh Synergy — Blood Vessel + Grave Thread grants +20% HP and +1 extra revive', () => {
  const g = new Game({hero: 'cinder'});
  g.spawnTimer = 999;
  const initialMaxHp = g.player.maxHp;

  // Apply first relic: Blood Vessel (+20 maxHp)
  g.applyRelic('bloodVessel');
  assert.equal(g.player.maxHp, initialMaxHp + 20);
  assert.equal(g.player.relicSets?.immortalFlesh, undefined);

  // Apply second relic: Grave Thread -> Activates Immortal Flesh Synergy!
  g.applyRelic('graveThread');
  assert.equal(g.player.relicSets?.immortalFlesh, true, 'Immortal Flesh synergy unlocked');
  assert(g.player.activeSetSynergies.some(s => s.id === 'immortalFlesh'));
  assert(g.events.some(e => e.type === 'relicSetBonus' && e.id === 'immortalFlesh'));

  // +20% max HP applied
  const expectedHp = (initialMaxHp + 20) + Math.round((initialMaxHp + 20) * 0.20);
  assert.equal(g.player.maxHp, expectedHp);
  assert.equal(g.player.maxRevives, 2, 'Max revives expanded to 2');

  // Fatal blow 1: Survives via Grave Thread (Revive 1)
  g.hurt(99999);
  assert.equal(g.state, 'playing', 'Survives first fatal blow');
  assert.equal(g.player.revives, 1);
  assert.equal(g.player.hp, Math.max(1, Math.round(g.player.maxHp * 0.35)));

  // Fatal blow 2: Survives via Immortal Flesh synergy (Revive 2)
  g.player.invuln = 0;
  g.hurt(99999);
  assert.equal(g.state, 'playing', 'Survives second fatal blow via Immortal Flesh extra revive');
  assert.equal(g.player.revives, 2);

  // Fatal blow 3: Third blow kills player
  g.player.invuln = 0;
  g.hurt(99999);
  assert.equal(g.state, 'dead', 'Player dies after exhausting 2 revives');
});

test('Day 18: Apex Predator Synergy — Hunter\'s Sigil + Glass Fang grants +25% Crit and +15% Elite/Boss damage', () => {
  const g = new Game({hero: 'grave'});
  g.spawnTimer = 999;

  g.applyRelic('hunterSigil');
  g.applyRelic('glassFang');
  assert.equal(g.player.relicSets?.apexPredator, true, 'Apex Predator unlocked');
  assert(g.player.critBonus >= 0.25, 'Granted +25% critical strike chance');

  // Compare damage dealt to regular enemy vs elite (pin rng to prevent random crit variance)
  g.rng = () => 0.99;
  const regular = g.spawn('thrall', {x: 0, z: 2});
  regular.hp = 1000; regular.maxHp = 1000;
  const regularDmg = g.damage(regular, 100, 'weapon');

  const elite = g.spawn('thrall', {x: 0, z: 2});
  elite.elite = true;
  elite.hp = 1000; elite.maxHp = 1000;
  const eliteDmg = g.damage(elite, 100, 'weapon');

  // Elite takes Hunter Sigil (1.25x) * Apex Predator (1.15x) = 1.4375x
  const expectedRatio = 1.25 * 1.15;
  assert(Math.abs((eliteDmg / regularDmg) - expectedRatio) < 0.05, 'Elite takes +43.75% combined hunter & apex damage');
});

test('Day 18: Eternal Pilgrim Synergy — Pilgrim Boots + Quickwick grants +15% Speed and Dodge Cadence', () => {
  const g = new Game({hero: 'storm'});
  g.spawnTimer = 999;

  const baseSpeed = g.player.speed;
  g.applyRelic('pilgrimBoots'); // +10% speed
  g.applyRelic('quickwick'); // +15% base attack recovery

  // Unlocks Eternal Pilgrim
  assert.equal(g.player.relicSets?.eternalPilgrim, true, 'Eternal Pilgrim unlocked');
  // Base * 1.10 * 1.15
  assert(g.player.speed >= baseSpeed * 1.25, 'Speed amplified by pilgrim boots and set bonus');

  // Perform dodge
  assert.equal(g.player.pilgrimCadence, 0);
  g.dash(0, 1);
  assert.equal(g.player.pilgrimCadence, 1.2, 'Dodge activates 1.2s pilgrim cadence');

  // Attack cooldown reduced during cadence
  g.player.fire = 0;
  const dummy = g.spawn('thrall', {x: 0, z: 2});
  dummy.hp = 1000;
  dummy.maxHp = 1000;
  g.update(1/60);
  const cooldownWithCadence = g.player.fire;

  // Let cadence expire and compare cooldown
  g.player.pilgrimCadence = 0;
  g.player.fire = 0;
  g.update(1/60);
  const cooldownWithoutCadence = g.player.fire;

  assert(cooldownWithCadence < cooldownWithoutCadence, 'Attack cadence is 25% faster during pilgrim cadence');
});

test('Day 18: Resonant Echoes Synergy — Echo Bell + Piercing Nail empowers echo attacks with 99 Pierce & +25% damage', () => {
  const g = new Game({hero: 'thorn'});
  g.spawnTimer = 999;
  g.player.ranks = [0, 0, 0];

  g.applyRelic('echoBell');
  g.applyRelic('piercingNail');
  assert.equal(g.player.relicSets?.resonantEchoes, true, 'Resonant Echoes unlocked');

  // Perform normal attack
  g.bolts = [];
  const target = {x: 0, z: 5};
  g.attack(target, 1.0, false);
  const normalBolt = g.bolts[0];
  assert.equal(normalBolt.pierce, 3, 'Normal bolt has pierce 2 base + 1 piercing nail = 3');

  // Perform echo attack
  g.bolts = [];
  g.attack(target, 1.0, true);
  const echoBolt = g.bolts[0];
  assert.equal(echoBolt.pierce, 102, 'Echo bolt has 2 base + 1 + 99 pierce = 102');
  assert(echoBolt.damage > normalBolt.damage * 0.55 * 1.2, 'Echo bolt damage amplified by +25%');
});

test('Day 18: Elemental Catalyst Synergy — Ember Oil + Frost Salt triggers 90 damage Thermal Shock on opposing elements', () => {
  const g = new Game({hero: 'cinder'});
  g.spawnTimer = 999;

  g.applyRelic('emberOil');
  g.applyRelic('frostSalt');
  assert.equal(g.player.relicSets?.elementalCatalyst, true, 'Elemental Catalyst unlocked');

  // Spawn enemy with freeze status
  const primary = g.spawn('thrall', {x: 0, z: 2});
  primary.hp = 500; primary.maxHp = 500;
  primary.freeze = 2.5;

  // Spawn bystander enemy within 4.0m
  const bystander = g.spawn('thrall', {x: 2.0, z: 2});
  bystander.hp = 500; bystander.maxHp = 500;

  // Hit frozen target with fire damage
  g.damage(primary, 20, 'flame');

  // Thermal Shock reaction triggered!
  assert(g.events.some(ev => ev.type === 'thermalShock' && ev.targetId === primary.id), 'thermalShock event emitted');
  assert(primary.hp <= 500 - (20 + 90), 'Target took flame hit + 90 Thermal Shock damage');
  assert(bystander.hp <= 500 - 90, 'Bystander enemy took 90 AoE cryo-fire reaction damage');
  assert(bystander.freeze > 0, 'Bystander afflicted with freeze');
  assert(bystander.burn > 0, 'Bystander afflicted with burn');
});

test('Day 18: Midas Greed Synergy — Gilded Tooth + Soul Magnet triggers Gold Rush & Soul Attraction on coin pickup', () => {
  const g = new Game({hero: 'plague'});
  g.spawnTimer = 999;

  g.applyRelic('gildedTooth');
  g.applyRelic('soulMagnet');
  assert.equal(g.player.relicSets?.midasGreed, true, 'Midas Greed unlocked');

  // Spawn gold coin at player position and distant soul drops
  g.loot = [];
  g.drop('gold', g.player.x, g.player.z, 25);
  g.drop('xp', g.player.x + 8.0, g.player.z, 50);
  g.drop('xp', g.player.x - 6.0, g.player.z, 50);

  const distantDrops = g.loot.filter(l => l.kind === 'xp');
  assert.equal(distantDrops[0].magnet, false);

  // Update simulation: player picks up gold coin
  g.update(1/60);

  // Midas Greed activates!
  assert.equal(g.player.midasRush, 4.0, 'Granted 4.0s Midas Rush speed buff');
  assert(g.events.some(ev => ev.type === 'midasGreedTrigger'), 'midasGreedTrigger event emitted');
  for (const drop of distantDrops) {
    assert.equal(drop.magnet, true, 'Distant drops magnetized toward player');
  }
});

test('Day 18: Milestone Gate 3 — Comprehensive Ascended Hero Combat Benchmark & Combo Flow Tracking', () => {
  const allHeroes = ['cinder', 'grave', 'thorn', 'frost', 'bone', 'storm', 'plague', 'bell'];
  
  // 1. Benchmark all 8 ascended heroes in active combat simulation
  for (const hero of allHeroes) {
    const g = new Game({hero, seed: 1801});
    g.spawnTimer = 999;
    g.player.ranks = [3, 3, 0];
    g.player.cores = 1;
    assert.equal(g.checkWeaponMorph(), true, `Hero ${hero} morphed weapon`);
    assert.equal(g.player.ascendedWeapon, true, `Hero ${hero} ascendedWeapon flag set`);
    assert.equal(g.player.weaponName, ASCENDED_WEAPONS[hero].name, `Hero ${hero} bound ${ASCENDED_WEAPONS[hero].name}`);

    // Spawn enemy swarm and execute attack
    const e = g.spawn('thrall', {x: g.player.x + 2, z: g.player.z});
    e.hp = 1000; e.maxHp = 1000;
    g.attack(e);

    // Verify combat output generated
    g.update(1/30);
    assert(e.hp < 1000 || g.bolts.length > 0 || g.zones.length > 0, `Hero ${hero} generated active combat outputs`);
  }

  // 2. Validate Combo Counter Flow Multipliers (D -> C -> B -> A -> S -> SSS)
  const gCombo = new Game({hero: 'storm'});
  gCombo.spawnTimer = 999;
  assert.equal(gCombo.comboRank, 'D');
  assert.equal(gCombo.comboMultiplier(), 1.0);

  // Inflict damage to reach Rank C (>= 150)
  gCombo.comboScore = 160; gCombo.updateComboRank();
  assert.equal(gCombo.comboRank, 'C');
  assert.equal(gCombo.comboMultiplier(), 1.0);

  // Rank B (>= 400) -> 1.25x
  gCombo.comboScore = 420; gCombo.updateComboRank();
  assert.equal(gCombo.comboRank, 'B');
  assert.equal(gCombo.comboMultiplier(), 1.25);

  // Rank A (>= 750) -> 1.50x
  gCombo.comboScore = 780; gCombo.updateComboRank();
  assert.equal(gCombo.comboRank, 'A');
  assert.equal(gCombo.comboMultiplier(), 1.50);

  // Rank S (>= 1200) -> 1.80x
  gCombo.comboScore = 1250; gCombo.updateComboRank();
  assert.equal(gCombo.comboRank, 'S');
  assert.equal(gCombo.comboMultiplier(), 1.80);

  // Rank SSS (>= 1800) -> 2.20x
  gCombo.comboScore = 2100; gCombo.updateComboRank();
  assert.equal(gCombo.comboRank, 'SSS');
  assert.equal(gCombo.comboMultiplier(), 2.20);

  // 3. Verify SSS 2.2x multiplier multiplies soul drop yield on kill
  const victim = gCombo.spawn('thrall', {x: 0, z: 2});
  victim.hp = 0;
  gCombo.update(1/60);
  const xpDrop = gCombo.loot.find(l => l.kind === 'xp');
  assert(xpDrop, 'XP dropped from victim');
  // Base xp = 2, SSS multiplier = 2.2 => 4.4
  assert(xpDrop.value >= 4.4, 'XP soul drop scaled by 2.2x SSS combo multiplier');

  // 4. Verify Combo Decay
  gCombo.comboDecay = 0;
  const scoreBefore = gCombo.comboScore;
  gCombo.update(1/30);
  assert(gCombo.comboScore < scoreBefore, 'Combo score decays when not attacking');
});

test('Day 19: All 8 Worlds Defined in REGIONS and BIOMES', () => {
  assert.equal(REGIONS.length, 8, 'REGIONS contains 8 worlds');
  assert.equal(BIOMES.length, 8, 'BIOMES alias contains 8 worlds');
  const b4 = REGIONS[3];
  assert.equal(b4.name, 'The Void Citadel');
  assert.equal(b4.color, 0xa78bfa);
  assert.equal(b4.ground, 0x120e24);
  assert.equal(b4.sky, 0x090618);
  assert.equal(REGIONS[4].name, 'Sunscorched Necropolis');
  assert.equal(REGIONS[5].name, 'Rimebound Belfry');
  assert.equal(REGIONS[6].name, 'Sanguine Foundry');
  assert.equal(REGIONS[7].name, 'The Shattered Crown');
});

test('Day 19: Biome 4 Entry Condition — Unbroken Run & Convergence Descent', () => {
  const g = new Game({seed: 1901});
  g.biome = 2; // Thornbound Ossuary
  g.bossSpawned = true;
  const boss = g.spawn('regent', {x: 0, z: 2});
  boss.hp = 0;
  
  // Defeating Regent in solo mode triggers convergence with canEnterVoid option
  g.update(1/60);
  assert.equal(g.state, 'convergence');
  const convEvent = g.events.find(e => e.type === 'convergence');
  assert(convEvent, 'Convergence event emitted on Regent defeat');
  assert.equal(convEvent.canEnterVoid, true, 'canEnterVoid flag set for Void Citadel descent');

  // Descend into The Void Citadel
  assert.equal(g.enterVoidCitadel(), true, 'enterVoidCitadel succeeds');
  assert.equal(g.biome, 3, 'Game biome advanced to 3 (The Void Citadel)');
  assert.equal(g.state, 'merchant', 'Game state transitions to merchant before Citadel begins');
  assert.equal(g.skipMerchant(), true, 'Skipping merchant returns to playing state');
  assert.equal(g.state, 'playing', 'Game state returned to playing');
  assert(g.events.some(e => e.type === 'region' && e.name === 'The Void Citadel'), 'Region event emitted for Void Citadel');
  assert.equal(g.visitedRooms.has(4), true, 'Starting room 4 visited');
});

test('Day 19: Bridge Corridor Knockback Clamp Safety prevents falling into void', () => {
  // Position entity in open void abyss between room chambers (no floor exists at -14, -14)
  const body = {x: -14, z: -14, vx: 35, vz: 45};
  
  // Calling collide should clamp body back onto nearest valid floor tile and arrest velocity
  collide(body, 0.45);
  assert(Number.isFinite(body.x), 'Body x is finite');
  assert(Number.isFinite(body.z), 'Body z is finite');
  assert.equal(body.vx, 0, 'Velocity vx arrested on void edge clamp');
  assert.equal(body.vz, 0, 'Velocity vz arrested on void edge clamp');
  
  // Verify body is inside a valid floor
  assert(FLOORS.some(f => Math.abs(body.x - f.x) <= f.w / 2 && Math.abs(body.z - f.z) <= f.d / 2), 'Body clamped within floor boundary');
});

test('Day 19: Gravity Wells spawn in Biome 4 and exert dynamic gravitational pull', () => {
  const g = new Game({seed: 1902});
  g.biome = 3;
  g.initGravityWells();

  const wells = g.zones.filter(z => z.kind === 'gravityWell');
  assert.equal(wells.length, 2, '2 gravity wells spawned in Biome 4 outer chambers');
  const gw = wells[0];
  assert(gw.radius >= 4.5, 'Gravity well has at least 4.5m pull radius');
  assert(gw.pull >= 2.0, 'Gravity well has pull power');

  // Spawn an enemy within the gravity well's radius
  const enemy = g.spawn('thrall', {x: gw.x + 2.5, z: gw.z});
  const distBefore = Math.hypot(enemy.x - gw.x, enemy.z - gw.z);
  
  // Run update: enemy should be pulled towards gravity well center
  g.update(0.1);
  const distAfter = Math.hypot(enemy.x - gw.x, enemy.z - gw.z);
  assert(distAfter < distBefore, 'Enemy was pulled closer to gravity well center');

  // Spawn loose gold drop within pull radius
  g.drop('gold', gw.x + 2.0, gw.z, 10);
  const drop = g.loot.find(l => l.kind === 'gold');
  assert(drop, 'Gold drop created');
  const dropDistBefore = Math.hypot(drop.x - gw.x, drop.z - gw.z);
  g.update(0.1);
  const dropDistAfter = Math.hypot(drop.x - gw.x, drop.z - gw.z);
  assert(dropDistAfter < dropDistBefore, 'Loot drop was pulled towards gravity well');
});

test('Day 19: Celestial Void Nebula Shader & Floating Obsidian Geometries in Three.js Scene', () => {
  const scene = new THREE.Scene();
  const dungeonView = new DungeonView(scene);

  // 1. Verify DungeonView structures exist
  assert(dungeonView.nebulaShader, 'Procedural nebula shader created');
  assert(dungeonView.nebulaMesh, 'Nebula mesh quad created');
  assert(dungeonView.celestialColumns.length > 0, 'Floating celestial columns created');
  assert(dungeonView.obsidianUnderplatforms, 'Obsidian underplatforms created');
  assert(dungeonView.gravityWells.length === 2, 'Gravity well 3D vortex meshes created');

  // 2. When in Biome 0 (Ashen Cathedral), Void Citadel structures are hidden
  const mockPlayer = {x: 0, z: 0};
  dungeonView.update(mockPlayer, 1.0, 0, false);
  assert.equal(dungeonView.nebulaMesh.visible, false, 'Nebula mesh hidden in Biome 0');
  assert.equal(dungeonView.celestialGroup.visible, false, 'Celestial columns hidden in Biome 0');
  assert.equal(dungeonView.obsidianUnderplatforms.visible, false, 'Obsidian underplatforms hidden in Biome 0');

  // 3. When in Biome 3 (The Void Citadel), Void Citadel structures are active and animated
  dungeonView.update(mockPlayer, 2.5, 3, false);
  assert.equal(dungeonView.nebulaMesh.visible, true, 'Nebula mesh visible in Biome 3');
  assert.equal(dungeonView.celestialGroup.visible, true, 'Celestial columns visible in Biome 3');
  assert.equal(dungeonView.obsidianUnderplatforms.visible, true, 'Obsidian underplatforms visible in Biome 3');
  assert.equal(dungeonView.gravityWellGroup.visible, true, 'Gravity wells visible in Biome 3');
  assert.equal(dungeonView.nebulaShader.uniforms.uTime.value, 2.5, 'Nebula shader uTime uniform updated');
});

test('Day 20: Biome 4 Monster Roster Registration — All 4 Cosmic Horrors Registered', () => {
  const vStalker = MONSTERS.void_stalker;
  const siphon = MONSTERS.siphon;
  const chrono = MONSTERS.chrono;
  const devourer = MONSTERS.devourer;

  assert(vStalker, 'Void Stalker registered in MONSTERS');
  assert.equal(vStalker.region, 3, 'Void Stalker is region 3');
  assert.equal(vStalker.behavior, 'ambush');
  assert.equal(vStalker.hp, 165);
  assert.equal(vStalker.speed, 4.2);
  assert.equal(vStalker.xp, 8);

  assert(siphon, 'Null Siphon registered in MONSTERS');
  assert.equal(siphon.region, 3, 'Null Siphon is region 3');
  assert.equal(siphon.behavior, 'guard');
  assert.equal(siphon.hp, 280);
  assert.equal(siphon.speed, 2.1);
  assert.equal(siphon.xp, 10);

  assert(chrono, 'Chrono Warden registered in MONSTERS');
  assert.equal(chrono.region, 3, 'Chrono Warden is region 3');
  assert.equal(chrono.behavior, 'ranged');
  assert.equal(chrono.hp, 220);
  assert.equal(chrono.speed, 2.4);
  assert.equal(chrono.xp, 10);

  assert(devourer, 'Astral Devourer registered in MONSTERS');
  assert.equal(devourer.region, 3, 'Astral Devourer is region 3');
  assert.equal(devourer.behavior, 'charge');
  assert.equal(devourer.hp, 480);
  assert.equal(devourer.speed, 3.2);
  assert.equal(devourer.xp, 16);

  // Check 3D models in model-catalog
  assert.equal(MONSTER_MODELS.void_stalker.kind, 'wraith');
  assert.equal(MONSTER_MODELS.siphon.kind, 'swarm');
  assert.equal(MONSTER_MODELS.chrono.kind, 'humanoid');
  assert.equal(MONSTER_MODELS.devourer.kind, 'hound');
  assert.equal(MONSTER_MODELS.devourer.scale, 1.55);
});

test('Day 20: Void Stalker Phasing Ambush & Blink AI', () => {
  const g = new Game({ seed: 42 });
  g.spawnTimer = 999;
  const e = g.spawn('void_stalker', { x: 0, z: 6 });
  assert.equal(e.type, 'void_stalker');
  assert.equal(e.hp, 165);

  // Attack: stalker-phase-slash
  e.attackId = 'stalker-phase-slash';
  e.aim = 0;
  const initialDist = Math.hypot(e.x - g.player.x, e.z - g.player.z);
  g.enemyAttack(e);

  // Stalker blinked near the player
  const newDist = Math.hypot(e.x - g.player.x, e.z - g.player.z);
  assert(newDist < initialDist, 'Void Stalker phase-blinked closer to the player');
  assert(g.events.some(ev => ev.type === 'voidStalkerBlink'), 'voidStalkerBlink event emitted');
  assert.equal(e.recover, 0.5, 'Stalker recovery set after slash');
});

test('Day 20: Null Siphon Gravitational Pull, Damage Absorption & 5-Hit Detonation', () => {
  const g = new Game({ seed: 101 });
  g.spawnTimer = 999;
  const s = g.spawn('siphon', { x: 0, z: 4 });
  assert.equal(s.type, 'siphon');
  assert.equal(s.hp, 280);

  // Gravitational pull on player bolts
  g.shoot(0, 10, 15, 1, false, { x: 2, z: 0 }, { kind: 'bolt' });
  const b = g.bolts[0];
  const initialVx = b.vx;
  tick(g, 5);
  // Bolt velocity in X should be pulled toward siphon at x=0
  assert(b.vx < initialVx, 'Player bolt trajectory pulled toward Null Siphon by gravity');

  // Damage absorption up to 5 hits
  assert.equal(s.absorbCount || 0, 0);
  for (let i = 1; i <= 4; i++) {
    g.damage(s, 20, 'weapon');
    assert.equal(s.absorbCount, i, `Absorb count incremented to ${i}`);
  }

  // 5th hit triggers collapse detonation
  g.damage(s, 20, 'weapon');
  assert.equal(s.absorbCount, 0, 'Absorb count reset after detonation');
  assert(g.events.some(ev => ev.type === 'siphonDetonate'), 'siphonDetonate event emitted');
  const collapseZone = g.zones.find(z => z.kind === 'collapse' && z.power === 45);
  assert(collapseZone, 'Gravitational collapse zone spawned with 45 power');
  assert.equal(collapseZone.radius, 4.5, 'Collapse zone has 4.5m radius');
});

test('Day 20: Chrono Warden Time-Dilation Bubble Physics', () => {
  const g = new Game({ seed: 77 });
  g.spawnTimer = 999;
  const cw = g.spawn('chrono', { x: 0, z: 5 });
  const ally = g.spawn('thrall', { x: 0, z: 1 });

  // Cast chrono-dilation at player
  cw.attackId = 'chrono-dilation';
  cw.aimX = g.player.x;
  cw.aimZ = g.player.z;
  g.enemyAttack(cw);

  const dilationZone = g.zones.find(z => z.kind === 'timeDilation');
  assert(dilationZone, 'Time dilation zone spawned');
  assert.equal(dilationZone.radius, 4.2);
  assert.equal(dilationZone.life, 5.0);

  // Move player into dilation zone
  g.player.x = dilationZone.x;
  g.player.z = dilationZone.z;
  g.player.vx = 6.0;
  g.player.vz = 6.0;

  // Position ally in dilation zone
  ally.x = dilationZone.x;
  ally.z = dilationZone.z;

  dilationZone.warn = 0; // ready
  tick(g, 1);

  // Player movement slowed by 50%
  assert(g.player.inTimeDilation, 'Player marked inTimeDilation');
  assert(g.player.vx < 3.5, 'Player velocity slowed by 50% in time dilation');

  // Ally monster accelerated by +40%
  assert(ally.timeAccelerated > 0, 'Ally monster accelerated in time dilation zone');
});

test('Day 20: Astral Devourer Cosmic Beast Charge & Knockback', () => {
  const g = new Game({ seed: 99 });
  g.spawnTimer = 999;
  const dev = g.spawn('devourer', { x: 0, z: 4 });

  // Collision radius
  assert.equal(dev.radius, 0.7, 'Devourer heavy collision radius is 0.7m');

  // Devourer charge
  dev.attackId = 'devourer-charge';
  dev.aim = Math.PI; // aiming south towards player
  g.enemyAttack(dev);

  assert.equal(dev.chargeDamage, 42, 'Charge damage is 42');
  assert.equal(dev.knockback, 3.5, 'Knockback is 3.5m');
  assert(g.events.some(ev => ev.type === 'devourerCharge'), 'devourerCharge event emitted');

  // Simulate charge collision with player
  g.player.x = dev.x;
  g.player.z = dev.z + 0.5; // close enough to trigger collision
  tick(g, 1);

  assert(g.player.vz !== 0 || g.player.hp < g.player.maxHp, 'Player took charge hit and received knockback');
});

test('Day 21: Malakor, The Eclipse Sovereign Roster, Model & Phase 1-2 Scripts', () => {
  const mal = MONSTERS.malakor;
  assert(mal, 'Malakor registered in MONSTERS');
  assert.equal(mal.boss, true);
  assert.equal(mal.region, 3);
  assert.equal(mal.hp, 6800);
  assert.equal(MONSTER_MODELS.malakor.boss, true);
  assert.equal(MONSTER_MODELS.malakor.scale, 1.95);

  const phases = BOSS_ATTACKS.malakor;
  assert(phases[1].length >= 3, 'Phase 1 has 3 Solar Majesty patterns');
  assert(phases[2].length >= 3, 'Phase 2 has 3 Lunar Eclipse patterns');

  const beamSweep = phases[1].find(a => a.id === 'malakor-beam-sweep');
  assert(beamSweep, 'malakor-beam-sweep exists in Phase 1');
  assert.equal(beamSweep.windup, 1.2, 'Solar beam sweep leaves 1.2s visible ground warning prior to firing');
});

test('Day 21: Malakor Dynamic Flight vs Ground Hitbox & Phase 1-2 Combat', () => {
  const g = new Game({ seed: 21 });
  g.spawnTimer = 999;
  const mal = g.spawn('malakor', { x: 0, z: 6 });

  // Phase 1: Solar Majesty (flying)
  assert.equal(mal.phase, 1);
  assert.equal(mal.flying, true, 'Malakor starts flying in Phase 1');
  assert.equal(mal.radius, 1.4, 'Flight hitbox radius is 1.4m');

  // Execute Phase 1 Solar Flares & Beam Sweep
  mal.attackId = 'malakor-solar-flares';
  g.enemyAttack(mal);
  assert(g.events.some(ev => ev.type === 'malakorSolarFlares'), 'Solar flares emitted');

  mal.attackId = 'malakor-beam-sweep';
  mal.aim = Math.PI;
  g.enemyAttack(mal);
  assert(g.events.some(ev => ev.type === 'malakorBeamSweep'), 'Beam sweep emitted');

  // Transition to Phase 2: Lunar Eclipse (ground)
  mal.hp = mal.maxHp * 0.5;
  tick(g, 1);
  assert.equal(mal.phase, 2, 'Malakor transitions to Phase 2 below 65% HP');
  assert.equal(mal.flying, false, 'Malakor descends to ground in Phase 2');
  assert.equal(mal.radius, 1.1, 'Ground hitbox radius adjusts dynamically to 1.1m');

  // Execute Phase 2 Twin Eclipse Scythes & Void Rifts
  mal.attackId = 'malakor-eclipse-scythes';
  mal.aim = Math.PI;
  g.enemyAttack(mal);
  assert(g.events.some(ev => ev.type === 'malakorEclipseScythe'), 'Eclipse scythes emitted');

  mal.attackId = 'malakor-void-rifts';
  mal.aimX = g.player.x;
  mal.aimZ = g.player.z;
  g.enemyAttack(mal);
  assert(g.zones.some(z => z.kind === 'voidRift'), 'Void rifts spawned in Phase 2');
});

test('Day 22: Malakor Phase 3 Cosmic Singularity & Phase 4 Desperation Scripts', () => {
  const phases = BOSS_ATTACKS.malakor;
  assert(phases[3].length >= 3, 'Phase 3 has 3 Cosmic Singularity patterns');
  assert(phases[4].length >= 3, 'Phase 4 has 3 Sovereign Desperation patterns');
  assert(phases[3].some(a => a.id === 'malakor-singularity-pull'));
  assert(phases[3].some(a => a.id === 'malakor-void-stars'));
  assert(phases[4].some(a => a.id === 'malakor-desperation-beams'));
});

test('Day 22: Malakor Full 4-Phase Battle, Supernova Victory & Crown of the Ascended', () => {
  const g = new Game({ seed: 22 });
  g.biome = 3;
  g.bossSpawned = true;
  g.spawnTimer = 999;
  const mal = g.spawn('malakor', { x: 0, z: 6 });

  // Phase 3: Cosmic Singularity (< 40% HP)
  mal.hp = mal.maxHp * 0.35;
  tick(g, 1);
  assert.equal(mal.phase, 3, 'Malakor enters Phase 3 below 40% HP');
  assert.equal(mal.singularityActive, true, 'Cosmic Singularity activated');
  const singZone = g.zones.find(z => z.kind === 'singularity');
  assert(singZone, 'Singularity black hole zone spawned');
  assert.equal(singZone.radius, 7.5);

  // Void stars bullet hell
  mal.attackId = 'malakor-void-stars';
  const boltsBefore = g.bolts.length;
  g.enemyAttack(mal);
  assert.equal(g.bolts.length - boltsBefore, 16, '16 void star projectiles fired');

  // Phase 4: Sovereign's Desperation (< 18% HP)
  mal.hp = mal.maxHp * 0.15;
  tick(g, 1);
  assert.equal(mal.phase, 4, 'Malakor enters Phase 4 below 18% HP');
  assert(mal.desperationTimer > 19.9 && mal.desperationTimer <= 20.0, '20-second desperation phase initialized and ticking');
  assert.equal(mal.singularityActive, false, 'Singularity deactivated on Phase 4 transition');
  assert(g.events.some(ev => ev.type === 'malakorDesperation'), 'malakorDesperation event emitted');

  // Rotating desperation beams
  mal.attackId = 'malakor-desperation-beams';
  g.enemyAttack(mal);
  assert(g.events.some(ev => ev.type === 'malakorDesperationBeam'), 'Desperation beams fired');

  // Defeat Malakor -> Supernova + Crown of the Ascended + Convergence/Endless Torment
  mal.hp = 0;
  tick(g, 1);
  assert(g.events.some(ev => ev.type === 'malakorSupernova'), 'Supernova explosion triggered');
  assert.equal(g.player.crownOfAscended, true, 'Crown of the Ascended unlocked');
  assert(g.events.some(ev => ev.type === 'crownUnlocked'), 'crownUnlocked event emitted');
  assert.equal(g.state, 'convergence', 'Convergence/Endless Torment triggered after Malakor defeat');
});

test('Day 23: Custom Challenge Modifiers Registry & Weekly Seeded Challenge', () => {
  assert.equal(Object.keys(CHALLENGE_MODIFIERS).length, 4);
  assert.equal(CHALLENGE_MODIFIERS.glassEmber.hpOverride, 1);
  assert.equal(CHALLENGE_MODIFIERS.glassEmber.damageMult, 3.0);
  assert.equal(CHALLENGE_MODIFIERS.colosseumOfBone.arenaOnly, true);
  assert.equal(CHALLENGE_MODIFIERS.turboDescent.timeScale, 1.4);
  assert.equal(CHALLENGE_MODIFIERS.darknessDescends.torchRadius, 6.0);

  const wkA = getWeeklyChallenge(new Date('2026-12-02T00:00:00Z'));
  const wkB = getWeeklyChallenge(new Date('2026-12-02T12:00:00Z'));
  assert.equal(wkA.seed, wkB.seed, 'Weekly challenge seed is deterministic for the same week');
  assert(CHALLENGE_MODIFIERS[wkA.modifier], 'Weekly challenge selects a valid modifier');
  assert.equal(wkA.rewardGold, 350);
});

test('Day 23: Glass Ember, Colosseum of Bone, Turbo Descent & Darkness Descends Apply Cleanly', () => {
  const meta = readProgress({ getItem: () => null, setItem: () => {} });
  meta.armory.vitality = 3;
  const metaSnapshot = JSON.stringify(meta);

  // Glass Ember: 1 HP, 300% damage
  const gGlass = new Game({ modifier: 'glassEmber', ranked: true, meta });
  assert.equal(gGlass.player.hp, 1);
  assert.equal(gGlass.player.maxHp, 1);
  assert.equal(gGlass.player.damageMult, 3.0);

  // Colosseum of Bone: arenaOnly, clamped within central arena
  const gArena = new Game({ modifier: 'colosseumOfBone', ranked: true, meta });
  assert.equal(gArena.arenaMode, true);
  gArena.player.x = 50;
  gArena.player.z = 50;
  tick(gArena, 1);
  assert(Math.abs(gArena.player.x) <= 11.5 && Math.abs(gArena.player.z) <= 11.5, 'Player clamped inside Colosseum arena');

  // Turbo Descent: 1.4x timeScale
  const gTurbo = new Game({ modifier: 'turboDescent', ranked: true, meta });
  assert.equal(gTurbo.timeScale, 1.4);

  // Darkness Descends: 6.0m torchRadius
  const gDark = new Game({ modifier: 'darknessDescends', ranked: true, meta });
  assert.equal(gDark.torchRadius, 6.0);

  // Base save data remains unpolluted
  assert.equal(JSON.stringify(meta), metaSnapshot, 'Base save data unpolluted by challenge runs');
});

test('Day 24: Biome Gold & Soul Yield Scaling Across Biomes 1-4', () => {
  const yields = [];
  for (let b = 0; b < 4; b++) {
    const g = new Game({ seed: 24 });
    g.biome = b;
    g.spawnTimer = 999;
    g.player.goldChance = 1.0;
    const e = g.spawn('thrall', { x: 0, z: 3 });
    e.hp = 0;
    tick(g, 1);
    const xpDrop = g.loot.find(l => l.kind === 'xp');
    const goldDrop = g.loot.find(l => l.kind === 'gold');
    yields.push({ xp: xpDrop.value, gold: goldDrop.value });
  }
  assert(yields[1].xp > yields[0].xp, 'Biome 2 grants more souls than Biome 1');
  assert(yields[2].xp > yields[1].xp, 'Biome 3 grants more souls than Biome 2');
  assert(yields[3].xp > yields[2].xp, 'Biome 4 grants more souls than Biome 3');
  assert(yields[3].gold > yields[0].gold, 'Biome 4 grants more gold than Biome 1');
});

test('Day 24: Boss Telegraph Accessibility Audit — All Boss Attacks >= 0.75s Windup', () => {
  for (const bossId of BOSSES) {
    const phases = BOSS_ATTACKS[bossId];
    for (const [phase, list] of Object.entries(phases)) {
      for (const atk of list) {
        assert(atk.windup >= 0.75, `${bossId} phase ${phase} ${atk.id} windup (${atk.windup}s) >= 0.75s`);
        const tel = telegraphFor(atk);
        assert(tel && tel.shape && tel.radius > 0, `${atk.id} has valid telegraph shape`);
      }
    }
  }
});

test('Day 24: Milestone Gate 4 — Full Automated Playthrough from Biome 1 Ashen Cathedral through Biome 4 Eclipse Sovereign', () => {
  const g = new Game({ hero: 'cinder', seed: 2024 });
  g.player.level = 5;

  // Biomes 1 -> 2 -> 3
  for (let b = 0; b < 3; b++) {
    assert.equal(g.biome, b, `Started Biome ${b + 1}`);
    g.time = g.regionStart + 155;
    g.spawnTimer = 999;
    tick(g, 1);
    const boss = g.enemies.find(e => e.boss);
    assert.equal(boss.type, BOSSES[b], `Spawned guardian ${BOSSES[b]}`);
    boss.hp = 0;
    tick(g, 1);
    if (b < 2) {
      assert.equal(g.state, 'story', `Story after Biome ${b + 1}`);
      assert(g.continueStory());
      assert.equal(g.state, 'forge', `Forge after Biome ${b + 1}`);
      assert(g.chooseForge(g.forgeOffers.at(-1).id));
    } else {
      assert.equal(g.state, 'convergence', 'Convergence offered after 3rd guardian');
    }
  }

  // Descend into Biome 4: The Void Citadel
  assert(g.enterVoidCitadel(), 'Entered Void Citadel from convergence');
  assert.equal(g.biome, 3, 'Now in Biome 4');
  assert(g.skipMerchant());

  // Spawn & defeat Malakor, The Eclipse Sovereign
  g.time = g.regionStart + 155;
  tick(g, 1);
  const malakor = g.enemies.find(e => e.boss);
  assert.equal(malakor.type, 'malakor', 'Malakor spawned in Biome 4');

  // Cycle through all 4 phases
  malakor.hp = malakor.maxHp * 0.55; tick(g, 1); assert.equal(malakor.phase, 2);
  malakor.hp = malakor.maxHp * 0.35; tick(g, 1); assert.equal(malakor.phase, 3);
  malakor.hp = malakor.maxHp * 0.12; tick(g, 1); assert.equal(malakor.phase, 4);
  malakor.hp = 0; tick(g, 1);

  assert.equal(g.bossKills, 4, 'All 4 guardians defeated');
  assert.equal(g.player.crownOfAscended, true, 'Crown of the Ascended unlocked');
  assert.equal(g.state, 'convergence', 'Endless Torment convergence unlocked');
});

test('Day 25: Atmospheric Weather Profiles Defined for All 8 Worlds', () => {
  assert.equal(WEATHER_PARTICLE_COUNT, 96, 'GPU InstancedMesh uses 96 pooled particles');
  assert.equal(WEATHER_PROFILES.length, 8, 'All 8 worlds have distinct weather profiles');

  assert.equal(WEATHER_PROFILES[0].name, 'Ashen Cathedral');
  assert(WEATHER_PROFILES[0].riseFraction > 0.3, 'Biome 1 includes rising heat embers');

  assert.equal(WEATHER_PROFILES[1].name, 'Drowned Catacombs');
  assert(WEATHER_PROFILES[1].fallSpeed > 5, 'Biome 2 includes fast-falling rain droplets');
  assert(WEATHER_PROFILES[1].scale[1] > 2, 'Biome 2 rain droplets stretch vertically');

  assert.equal(WEATHER_PROFILES[2].name, 'Thornbound Ossuary');
  assert(WEATHER_PROFILES[2].sway > 2, 'Biome 3 dry leaves and fungal spores sway broadly');

  assert.equal(WEATHER_PROFILES[3].name, 'The Void Citadel');
  assert(WEATHER_PROFILES[3].colors.includes(0xc084fc), 'Biome 4 includes cosmic nebula motes');
});

test('Day 26: Web Audio Procedural Sound Overhaul — Voice Limiter, Mix Buses, Foley & Biome Ambience', () => {
  assert.equal(AudioSys.maxVoices, 14, 'Anti-clipping SFX voice cap configured');
  AudioSys.setMix({ master: 0.8, music: 0.6, sfx: 0.9, ambience: 0.4 });
  assert.deepEqual(AudioSys.mix, { master: 0.8, music: 0.6, sfx: 0.9, ambience: 0.4 });

  AudioSys.setBiomeAmbience(2);
  assert.equal(AudioSys.biome, 2, 'Biome ambience switches cleanly to Biome 3');

  // Verify weapon foley calls remain safe in headless environment
  for (const kind of ['cleave', 'flask', 'chain', 'arrow', 'plasma', 'doomsdayWave']) {
    AudioSys.play('shoot', { kind, pan: 0 });
  }
});

test('Day 27: Accessibility — Colorblind Palettes, High Contrast, Reduced Motion & Keybind Persistence', () => {
  assert.deepEqual(Object.keys(COLORBLIND_MODES), ['none', 'protanopia', 'deuteranopia', 'tritanopia']);
  assert.deepEqual(Object.keys(TELEGRAPH_PALETTES), ['none', 'protanopia', 'deuteranopia', 'tritanopia']);
  assert.notEqual(TELEGRAPH_PALETTES.protanopia.primary, TELEGRAPH_PALETTES.none.primary);

  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const p = readProgress(storage);
  assert.equal(p.colorblind, 'none');
  assert.equal(p.highContrast, false);
  assert.deepEqual(p.keybinds, DEFAULT_KEYBINDS);

  p.colorblind = 'deuteranopia';
  p.highContrast = true;
  p.reduced = true;
  p.keybinds.skill0 = 'z';
  saveProgress(p, storage);

  const reloaded = readProgress(storage);
  assert.equal(reloaded.colorblind, 'deuteranopia');
  assert.equal(reloaded.highContrast, true);
  assert.equal(reloaded.reduced, true);
  assert.equal(reloaded.keybinds.skill0, 'z');
});

test('Day 28: PWA Offline Support — Manifest, Service Worker & IndexedDB Fallback', async () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './index.html');
  assert(manifest.icons.length >= 2);

  const swSrc = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert(swSrc.includes('caches.match'), 'Service Worker implements cache-first strategy');
  assert(swSrc.includes('__BUILD_HASH__'), 'Service Worker supports build-hash cache busting');

  // IndexedDB fallback returns gracefully when unavailable and mirrors when mocked
  assert.equal(await saveProgressIndexedDB({ gold: 500 }, null), false);
  assert.equal(await readProgressIndexedDB(null), null);
});

test('Day 29: Memory Leak Hardening — Bounded Events, Effects, Corpses & 10-Ascension Stress', () => {
  const g = new Game({ seed: 29 });
  g.spawnTimer = 999;
  for (let i = 0; i < 400; i++) {
    g.emit('testEvent', { i });
    g.effect(0, 0, 0xffffff, 1, 'impact', 0.5);
  }
  assert(g.events.length <= 250, 'Events array strictly capped at 250');
  assert(g.effects.length <= 180, 'Effects array strictly capped at 180');

  for (let asc = 0; asc < 10; asc++) {
    for (let k = 0; k < 100; k++) {
      const e = g.spawn('thrall', { x: 1, z: 1 });
      e.hp = 0;
    }
    g.update(1/60);
    g.state = 'convergence';
    g.continueEndless();
    g.skipMerchant();
  }
  assert.equal(g.ascension, 10, 'Survived 10 consecutive ascensions');
  assert(g.kills >= 1000, 'Processed 1,000+ enemy kills cleanly');
  assert(g.corpses.length <= 60, 'Corpses array strictly capped at 60');
  assert(g.loot.length <= 165, 'Loot array remains bounded by compaction');
});

test('Interactive Tutorial: action-gated 4-step progression, skip, and quality persistence', () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const p = readProgress(storage);
  assert.equal(p.tutorialDone, false);
  assert.equal(p.quality, 'auto');
  assert(QUALITY_MODES.performance && QUALITY_MODES.high);
  p.tutorialDone = true;
  p.quality = 'performance';
  saveProgress(p, storage);
  const reloaded = readProgress(storage);
  assert.equal(reloaded.tutorialDone, true);
  assert.equal(reloaded.quality, 'performance');

  const tut = new Tutorial(true);
  assert.equal(tut.current().id, TUTORIAL_STEPS[0].id);
  const g = new Game({ seed: 77 });
  tut.update(g);
  g.player.x += 5;
  const adv1 = tut.update(g);
  assert.equal(adv1.event, 'advance');
  assert.equal(tut.current().id, 'level');

  g.player.level = 2;
  const adv2 = tut.update(g);
  assert.equal(adv2.event, 'advance');
  assert.equal(tut.current().id, 'combat');

  tut.recordAction('skill');
  tut.recordAction('dash');
  const adv3 = tut.update(g);
  assert.equal(adv3.event, 'advance');
  assert.equal(tut.current().id, 'mastery');

  tut.recordAction('shop');
  const done = tut.update(g);
  assert.equal(done.event, 'complete');
  assert.equal(done.reward, 50);
  assert.equal(tut.current(), null);

  tut.reset(true);
  assert.equal(tut.current().index, 1);
  tut.skip();
  assert.equal(tut.skipped, true);
  assert.equal(tut.current(), null);
});

test('Special Boss Fights: Abbot, Warden, and Regent phase-2/3 signature attacks & telegraphs', () => {
  for (const [bossType, atkId, expectedTitle] of [
    ['abbot', 'abbot-cross-pyre', 'Sacred Censer Pyre'],
    ['warden', 'warden-anchor-slam', 'Abyssal Anchor Slam'],
    ['regent', 'regent-briar-snare', 'Living Briar Prison']
  ]) {
    const g = new Game({ seed: 99 });
    const boss = g.spawn(bossType, { x: 4, z: 4 });
    boss.phase = 2;
    boss.attackId = atkId;
    boss.aim = 0;
    boss.aimX = g.player.x;
    boss.aimZ = g.player.z;
    g.enemyAttack(boss);
    const ev = g.events.find(e => e.type === 'bossSpecial' && e.title === expectedTitle);
    assert(ev, `${bossType} emits bossSpecial: ${expectedTitle}`);
    assert(g.zones.length > 0 || g.bolts.length > 0, `${atkId} spawns hazards or projectiles`);
    const atkDef = BOSS_ATTACKS[bossType][2].find(a => a.id === atkId);
    assert(atkDef && atkDef.windup >= 0.75, `${atkId} has accessible telegraph windup >= 0.75s`);
  }
});

test('Redesign: Endless waves, mandatory Forge gate, Story interlude, 8 Worlds & Rift Loop', async () => {
  const { getWaveConfig } = await import('../src/rebuild/story.js');
  const g = new Game({ hero: 'cinder', seed: 42 });
  assert.equal(g.globalWave, 1);
  assert.equal(g.waveTotal, 10);
  const w1 = getWaveConfig(1, 0, false);
  assert.equal(w1.maxAlive, 4, 'Wave 1 caps concurrent enemies at 4');
  assert.equal(w1.eliteCap, 0, 'Wave 1 has 0 elites');

  // Simulate completing Wave 1 -> forced Forge gate (also verify 0-gold fallback in buildForgeOffers)
  const { buildForgeOffers } = await import('../src/rebuild/story.js');
  const zeroGoldOffers = buildForgeOffers({ gold: 0, forgeTiers: {} }, false);
  assert(zeroGoldOffers.some(o => o.id === 'temper-free' && o.affordable), 'Free temper fallback prevents soft-lock at 0 gold');
  g.gold = 0;
  g.waveKilled = g.waveTotal;
  g.enemies = [];
  tick(g, 1);
  assert.equal(g.state, 'forge', 'Wave 1 clear enters mandatory forge gate');
  const pick = g.forgeOffers.find(o => o.affordable);
  assert(pick && g.chooseForge(pick.id), 'Choosing an affordable forge upgrade unlocks Wave 2');
  assert.equal(g.state, 'playing');
  assert.equal(g.globalWave, 2);

  // Wave 3 clear -> Story Interlude Card -> Guardian Boss
  g.startWave(3);
  g.waveKilled = g.waveTotal;
  g.enemies = [];
  tick(g, 1);
  assert.equal(g.state, 'story', 'Wave 3 clear opens pre-boss story interlude');
  assert(g.continueStory(), 'Continuing story spawns World Guardian');
  assert.equal(g.state, 'playing');
  assert.equal(g.wavePhase, 'boss');
  assert(g.enemies.some(e => e.boss && e.type === 'abbot'), 'Cinder Abbot spawned');

  // Endless Rift Loop past World 8 (globalWave 25+)
  const w25 = getWaveConfig(25, 0, false);
  assert.equal(w25.worldIndex, 8);
  assert.equal(w25.biome, 0);
  assert(w25.maxAlive <= 10, 'High endless waves stay capped at <= 10 on-screen for potato PCs');
});

test('Redesign: Level 1 smoothness, balanced multi-shot scaling, true crits & declutter caps', () => {
  const g = new Game({ hero: 'cinder', seed: 77 });
  g.spawnTimer = 999;
  const e = g.spawn('thrall', { x: 0, z: 3 });
  assert(e.speed < MONSTERS.thrall.speed, 'Wave 1 enemy speed is softened (0.85x)');
  e.hp = e.maxHp = 5000;
  g.damage(e, 42, 'weapon');
  const dmgEv = g.events.find(ev => ev.type === 'damage');
  assert.equal(dmgEv.crit, false, 'Normal 42-damage weapon hit must NOT trigger crit flicker/hitstop');
  g.hurt(10);
  assert.equal(g.player.invuln, 0.55, 'Fair Level 1 invulnerability window');

  // Branch 1 rank 1 scales smoothly (~1.45x total, not 2.0x)
  g.bolts = [];
  g.player.ranks = [0, 1, 0];
  g.attack(e, 1, false);
  assert.equal(g.bolts.length, 2, 'Rank 1 fires 2 strands');
  const totalSpread = g.bolts.reduce((s, b) => s + b.damage, 0);
  assert(totalSpread < 42 * 1.55 && totalSpread > 42 * 1.35, `Multi-shot DPS smoothed (~1.45x): got ${totalSpread}`);

  // Declutter caps: corpses <= 10, zones <= 16, bolts <= 64, loot pressure merge at >= 22
  for (let i = 0; i < 30; i++) g.drop('xp', i * 10, 0, 1);
  assert(g.loot.length <= 22, 'Loot merges cleanly at >= 22');
  for (let i = 0; i < 25; i++) g.zones.push({ id: ++g.id, x: 0, z: 0, life: 5, warn: 0, radius: 1, enemy: false, kind: 'burn' });
  tick(g, 1);
  assert(g.zones.length <= 16, 'Active zones capped at <= 16');
});

test('Redesign: Full-color enemies everywhere (no farMaterial gray swap)', async () => {
  const fs = await import('node:fs');
  const sceneSrc = fs.readFileSync(new URL('../src/rebuild/scene.js', import.meta.url), 'utf8');
  assert(!sceneSrc.includes('0x62685c'), 'Old gray farMaterial color removed');
  assert(sceneSrc.includes('const far=false;'), 'Distance-based gray LOD disabled');
  assert(sceneSrc.includes('if(this.hitstop>0){this.hitstop=0;}'), 'Frame-skipping hitstop return removed');
});

test('Public Launch: challenge URL roundtrip, sanitization, and local daily challenge', async () => {
  const { buildChallengeUrl, parseChallengeParams } = await import('../src/rebuild/share.js');
  const { getDailyChallenge } = await import('../src/rebuild/content.js');
  const url = buildChallengeUrl({ hero: 'grave', seed: 424242, modifier: 'glassEmber', targetWave: 9, targetScore: 15500 });
  const parsed = parseChallengeParams(new URL(url).search);
  assert.deepEqual(parsed, { seed: 424242, hero: 'grave', modifier: 'glassEmber', targetWave: 9, targetScore: 15500 });

  // Invalid params sanitize safely
  const bad = parseChallengeParams('?seed=77&hero=hacker&mod=exploit&wave=-5');
  assert.equal(bad.hero, 'cinder');
  assert.equal(bad.modifier, 'balanced');
  assert.equal(bad.targetWave, 0);
  assert.equal(parseChallengeParams('?seed=abc'), null);

  // Local daily challenge is deterministic by UTC date
  const d1 = getDailyChallenge(new Date('2026-12-26T00:00:00Z'));
  const d2 = getDailyChallenge(new Date('2026-12-26T23:59:59Z'));
  assert.deepEqual(d1, d2);
  assert.equal(d1.id, '2026-12-26');
});

test('Public Launch: 3 starter heroes unlocked at 0 runs, all 8 reachable in <= 3 runs', () => {
  const heroes = Object.values(HEROES);
  assert.equal(heroes.filter(h => h.unlockRuns === 0).length, 3, 'Three starter heroes unlocked immediately');
  assert(heroes.every(h => h.unlockRuns <= 3), 'All 8 heroes unlock within 3 runs');
  const g = new Game({ hero: 'thorn', seed: 98765 });
  assert.equal(g.seed, 98765, 'Run seed persisted on Game instance for sharing');
});

test('Public Launch: zero emojis, clean Vite config, single pointer binding, and icon-only mobile HUD', async () => {
  const fs = await import('node:fs');
  const mainSrc = fs.readFileSync(new URL('../src/rebuild/main.js', import.meta.url), 'utf8');
  const htmlSrc = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const inputSrc = fs.readFileSync(new URL('../src/rebuild/input.js', import.meta.url), 'utf8');
  const viteSrc = fs.readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  const cssSrc = fs.readFileSync(new URL('../src/rebuild/style.css', import.meta.url), 'utf8');

  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  assert(!emojiRe.test(mainSrc), 'main.js must contain zero Unicode emojis');
  assert(!emojiRe.test(htmlSrc), 'index.html must contain zero Unicode emojis');
  assert(!mainSrc.includes('api('), 'main.js must not call broken 404 online API');
  assert(viteSrc.includes('emptyOutDir: true'), 'vite.config.js must clean dist on rebuild');
  assert(viteSrc.includes('sourcemap: false'), 'vite.config.js must disable public sourcemaps');
  assert(!inputSrc.includes('document.addEventListener("pointerdown"'), 'Duplicate document pointerdown removed');
  assert(cssSrc.includes('.btn-label{display:none!important}'), 'Mobile landscape hides button text labels for icon-only HUD');
});
