export const ACTIVE_SKILLS={
 cinder:[{id:'flame-lance',name:'Flame Lance',cooldown:6,kind:'flame',desc:'Piercing 160% damage beam.'},{id:'cinderstep',name:'Cinderstep',cooldown:9,kind:'dash',desc:'Invulnerable dash with a burning trail.'}],
 grave:[{id:'reaping-arc',name:'Reaping Arc',cooldown:5,kind:'cleave',desc:'Wide 180% graveblade cleave.'},{id:'iron-oath',name:'Iron Oath',cooldown:12,kind:'guard',desc:'Raise a shield and punish attackers.'}],
 thorn:[{id:'fan-thorns',name:'Fan of Thorns',cooldown:5,kind:'volley',desc:'Fire seven piercing arrows.'},{id:'briar-trap',name:'Briar Trap',cooldown:10,kind:'trap',desc:'Root enemies inside a thorn field.'}],
 frost:[{id:'crystal-spear',name:'Crystal Spear',cooldown:6,kind:'spear',desc:'A piercing shard that shatters on impact.'},{id:'winter-ring',name:'Winter Ring',cooldown:12,kind:'nova',desc:'Freeze nearby enemies in a crystal burst.'}],
 bone:[{id:'soul-command',name:'Soul Command',cooldown:7,kind:'spirits',desc:'Release three seeking spirits.'},{id:'ossuary-ward',name:'Ossuary Ward',cooldown:12,kind:'ward',desc:'Gain a shield that retaliates with spirits.'}],
 storm:[{id:'crosscut',name:'Crosscut',cooldown:5,kind:'crosscut',desc:'Dash through enemies with crossed blades.'},{id:'chain-tempest',name:'Chain Tempest',cooldown:11,kind:'chain',desc:'Lightning repeatedly leaps through a crowd.'}],
 plague:[{id:'volatile-flask',name:'Volatile Flask',cooldown:6,kind:'volatile',desc:'Throw an explosive plague flask.'},{id:'miasma-trail',name:'Miasma Trail',cooldown:12,kind:'miasma',desc:'Carry a poisonous field while moving.'}],
 bell:[{id:'resonant-strike',name:'Resonant Strike',cooldown:6,kind:'wave',desc:'Directional wave that staggers enemies.'},{id:'sanctuary-chime',name:'Sanctuary Chime',cooldown:14,kind:'sanctuary',desc:'Heal, shield, and repel nearby enemies.'}],
};

export const ARMORY={
 vitality:{name:'Tempered Vessel',desc:'+10 maximum vitality per rank.',max:5},
 footwork:{name:'Pilgrim Footwork',desc:'+4% movement and +6% stamina recovery per rank.',max:5},
 magnetism:{name:'Soul Lodestone',desc:'+0.6 pickup radius per rank.',max:5},
 focus:{name:'Runic Focus',desc:'+5% active-skill recovery per rank.',max:5},
 fortune:{name:'Gilded Ember',desc:'+8% gold-drop chance per rank.',max:5},
};
export const ARMORY_COSTS=[60,130,240,400,650];
export const MASTERY_COSTS=[180,380,650,1100];

export const MASTERY_PERKS={
 cinder:{name:'Ascended Ignition',desc:'Permanent Ignition Mote aura.'},
 grave:{name:'Undying Bulwark',desc:'Fatal blows grant 3s invulnerability, +50% damage, and 35% vitality once per run.'},
 thorn:{name:'Seeking Briars',desc:'Critical arrow strikes spawn 2 seeking thornlings.'},
 frost:{name:'Shatter Harvest',desc:'Enemies killed while frozen drop 2x souls.'},
 bone:{name:'Fortified Ossuary',desc:'Max Ward shield capacity increased by +50.'},
 storm:{name:'Static Afterimage',desc:'Dodges leave a lightning arc that shocks chasing enemies.'},
 plague:{name:'Leeching Catalyst',desc:'Acid pools heal the alchemist for 5% of damage dealt.'},
 bell:{name:'Harmonic Deflection',desc:'Resonant waves deflect enemy ranged projectiles back at attackers.'}
};

export const RELICS={
 quickwick:{name:'Quickwick',cost:25,desc:'Auto attacks recover 15% faster.'},
 piercingNail:{name:'Piercing Nail',cost:25,desc:'Projectiles pierce one additional enemy.'},
 echoBell:{name:'Echo Bell',cost:35,desc:'20% chance to echo an attack at 55% power.'},
 soulMagnet:{name:'Soul Magnet',cost:15,desc:'+2 soul pickup radius.'},
 bloodVessel:{name:'Blood Vessel',cost:20,desc:'+20 maximum vitality and restore 20.'},
 pilgrimBoots:{name:'Pilgrim Boots',cost:20,desc:'+10% speed and dodges cost 6 less stamina.'},
 glassFang:{name:'Glass Fang',cost:30,desc:'+18% damage, but -10 maximum vitality.'},
 gildedTooth:{name:'Gilded Tooth',cost:25,desc:'+15% gold-drop chance.'},
 graveThread:{name:'Grave Thread',cost:40,desc:'Prevent one fatal blow in each region.'},
 emberOil:{name:'Ember Oil',cost:35,desc:'Slain enemies leave a brief burning pool.'},
 frostSalt:{name:'Frost Salt',cost:35,desc:'Weapon hits briefly slow enemies.'},
 hunterSigil:{name:"Hunter's Sigil",cost:30,desc:'+25% damage against elites and guardians.'},
};

export const RELIC_SETS={
 immortalFlesh:{
  id:'immortalFlesh',
  name:'Immortal Flesh',
  relics:['bloodVessel','graveThread'],
  desc:'+20% max vitality and grants +1 additional revive.'
 },
 apexPredator:{
  id:'apexPredator',
  name:'Apex Predator',
  relics:['hunterSigil','glassFang'],
  desc:'+25% critical strike chance and +15% damage against Elites and Guardians.'
 },
 eternalPilgrim:{
  id:'eternalPilgrim',
  name:'Eternal Pilgrim',
  relics:['pilgrimBoots','quickwick'],
  desc:'+15% movement speed and dodges grant 1.2s of +25% attack cadence.'
 },
 resonantEchoes:{
  id:'resonantEchoes',
  name:'Resonant Echoes',
  relics:['echoBell','piercingNail'],
  desc:'Echo attacks pierce all enemies in their path with +25% damage.'
 },
 elementalCatalyst:{
  id:'elementalCatalyst',
  name:'Elemental Catalyst',
  relics:['emberOil','frostSalt'],
  desc:'Inflicting opposing elements triggers Thermal Shock (90 AoE cryo-fire blast).'
 },
 midasGreed:{
  id:'midasGreed',
  name:'Midas Greed',
  relics:['gildedTooth','soulMagnet'],
  desc:'Collecting gold motes draws in all room drops and grants +12% movement speed.'
 }
};
export const RELIC_SET_KEYS=Object.keys(RELIC_SETS);

export const RITES={
 warfire:{name:'Rite of Warfire',cost:35,desc:'+6% damage. Repeatable in the endless descent.'},
 warding:{name:'Rite of Warding',cost:30,desc:'+12 maximum vitality and restore 12. Repeatable.'},
 celerity:{name:'Rite of Celerity',cost:35,desc:'+5% skill recovery and +3% weapon speed. Repeatable.'},
 harvest:{name:'Rite of Harvest',cost:25,desc:'+5% gold chance and +0.25 soul reach. Repeatable.'},
};

export const ASCENSIONS={
 relentless:{name:'Relentless',desc:'Enemies move and recover faster.',speed:1.12,recovery:.9,hp:1,spawn:1,elite:0,reward:1.12},
 legion:{name:'The Legion',desc:'Larger waves arrive more frequently.',speed:1.03,recovery:1,hp:1.08,spawn:.72,elite:.02,reward:1.15},
 ironbound:{name:'Ironbound',desc:'Foes gain heavier bodies and more elites awaken.',speed:1,recovery:.96,hp:1.35,spawn:1.04,elite:.09,reward:1.22},
 hunted:{name:'The Hunted',desc:'Swift elites track the ember through every room.',speed:1.08,recovery:.93,hp:1.12,spawn:.88,elite:.14,reward:1.25},
};

export const CHAMPION_AFFIXES={
 molten:{id:'molten',name:'Molten',color:0xff4411,desc:'Leaves a scorching fire trail while tracking.'},
 vortex:{id:'vortex',name:'Vortex',color:0xa855f7,desc:'Periodically pulses an intense gravitational well.'},
 frostbound:{id:'frostbound',name:'Frostbound',color:0x38bdf8,desc:'Pulses chilling frost novas that slow speed and recovery.'},
 shielded:{id:'shielded',name:'Shielded',color:0xfacc15,desc:'Protected by a rotating kinetic barrier that deflects frontal strikes.'},
 avenger:{id:'avenger',name:'Avenger',color:0xef4444,desc:'Enrages upon minion deaths, gaining stacking speed and attack power.'}
};
export const AFFIX_KEYS=['molten','vortex','frostbound','shielded','avenger'];

export function blankArmory(){return Object.fromEntries(Object.keys(ARMORY).map(id=>[id,0]));}
export function blankMastery(heroIds=[]){return Object.fromEntries(heroIds.map(id=>[id,0]));}

export const CHALLENGE_MODIFIERS={
 glassEmber:{id:'glassEmber',name:'Glass Ember',desc:'Player has 1 HP, but deals 300% damage.',hpOverride:1,damageMult:3.0,rewardMult:1.5},
 colosseumOfBone:{id:'colosseumOfBone',name:'Colosseum of Bone',desc:'Infinite enemy spawns in a single open arena without doors.',arenaOnly:true,spawnMult:0.55,rewardMult:1.4},
 turboDescent:{id:'turboDescent',name:'Turbo Descent',desc:'Game runs at 1.4x global speed.',timeScale:1.4,rewardMult:1.35},
 darknessDescends:{id:'darknessDescends',name:'Darkness Descends',desc:'View distance limited to a 6-meter torchlight circle.',torchRadius:6.0,rewardMult:1.45}
};

export function getDailyChallenge(date=new Date()){
 const y=date.getUTCFullYear(),m=date.getUTCMonth()+1,d=date.getUTCDate();
 const seed=y*10000+m*100+d;
 const modKeys=['balanced','swarm',...Object.keys(CHALLENGE_MODIFIERS)];
 const modId=modKeys[(y+m*3+d)%modKeys.length];
 const heroes=['cinder','grave','thorn','frost','bone','storm','plague','bell'];
 const hero=heroes[(y*7+m*11+d)%heroes.length];
 const modInfo=CHALLENGE_MODIFIERS[modId]||{id:modId,name:modId==='swarm'?'Swarm Tide':'Standard Rite',desc:modId==='swarm'?'Faster wave spawns with boosted score.':'Classic balanced expedition rules.',rewardMult:modId==='swarm'?1.25:1.0};
 return {id:`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`,seed,hero,modifier:modId,modifierInfo:modInfo,rewardGold:200};
}

export function getWeeklyChallenge(date=new Date()){
 const start=new Date(Date.UTC(date.getUTCFullYear(),0,1));
 const days=Math.floor((date-start)/86400000);
 const week=Math.ceil((days+start.getUTCDay()+1)/7);
 const year=date.getUTCFullYear();
 const seed=year*1000+week*17+42;
 const modKeys=Object.keys(CHALLENGE_MODIFIERS);
 const modId=modKeys[week%modKeys.length];
 const heroes=['cinder','grave','thorn','frost','bone','storm','plague','bell'];
 const hero=heroes[week%heroes.length];
 return {id:`${year}-W${week}`,seed,hero,modifier:modId,modifierInfo:CHALLENGE_MODIFIERS[modId],rewardGold:350};
}
