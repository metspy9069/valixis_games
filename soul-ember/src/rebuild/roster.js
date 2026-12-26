export const VERSION = 4;
const heroRows = [
 ['cinder','Cinder Witch','#cb704b','Ember staff','Scorching bolts ignite enemies.','Pyre Crown','bolt',42,.56,115,7.3,['Kindling','Forked Flame','Ash Mantle']],
 ['grave','Grave Knight','#aaa68d','Graveblade','Heavy sweeping strikes stagger nearby foes.','Last Oath','cleave',68,.80,180,6.9,['Gravestone','Execution','Iron Oath']],
 ['thorn','Thorn Ranger','#8da66b','Thornbow','Fast arrows pierce a line of enemies.','Wild Hunt','arrow',36,.38,120,7.8,['Barbed Arrow','Briar Volley','Fleetwood']],
 ['frost','Frost Oracle','#94bcc7','Frost prism','Crystal shards slow advancing enemies.','Winter Veil','shard',44,.44,130,7.5,['Permafrost','Shatterglass','Ice Ward']],
 ['bone','Bone Shepherd','#c4bc98','Soul lantern','Orbiting spirits seek nearby enemies.','Pale Procession','spirit',36,.56,125,7.1,['Soul Tether','Restless Choir','Grave Shelter']],
 ['storm','Storm Duelist','#a0a4c8','Twin sabers','Lightning jumps between close enemies.','Thunderstep','chain',42,.50,115,7.9,['Live Wire','Forked Sky','Static Guard']],
 ['plague','Plague Alchemist','#a6ad61','Plague flask','Flasks leave damaging pools and harvest extra souls.','Black Harvest','flask',44,.62,130,7.3,['Virulence','Glass Garden','Antidote']],
 ['bell','Bellkeeper','#c8ad72','Vesper bell','Resonant waves push back approaching enemies.','Final Toll','wave',48,.75,140,6.9,['Resonance','Echo Chamber','Sanctuary']],
];

export const ASCENDED_WEAPONS = {
 cinder: { id: 'sol-invictus', name: 'Sol Invictus', baseWeapon: 'Ember staff', pattern: 'plasma', desc: 'Twin orbiting solar orbs firing continuous piercing plasma rays.', damageMult: 1.55, cooldownMult: 0.85 },
 grave: { id: 'executioner-cleaver', name: "Executioner's Cleaver", baseWeapon: 'Graveblade', pattern: 'cleaver', desc: 'Devastating cleave strikes that rupture seismic fault lines in the ground.', damageMult: 1.65, cooldownMult: 0.95 },
 thorn: { id: 'heartwood-ballista', name: 'Heartwood Ballista', baseWeapon: 'Thornbow', pattern: 'ballista', desc: 'Fires heavy triple piercing bolts that splinter into razor briar shards on impact.', damageMult: 1.45, cooldownMult: 0.90 },
 frost: { id: 'glacial-monolith', name: 'Glacial Monolith', baseWeapon: 'Frost prism', pattern: 'monolith', desc: 'Summons cascading ice spikes that freeze enemies on contact and erupt outward.', damageMult: 1.70, cooldownMult: 1.05 },
 bone: { id: 'reapers-judgement', name: "Reaper's Judgement", baseWeapon: 'Soul lantern', pattern: 'wraithSpirit', desc: 'Releases autonomous spectral wraiths. Slain foes manifest additional homing wraiths upon death.', damageMult: 1.50, cooldownMult: 0.88 },
 storm: { id: 'thunderbolt-fangs', name: 'Thunderbolt Fangs', baseWeapon: 'Twin sabers', pattern: 'thunderbolt', desc: 'Fires chaining lightning arcs. Every 3rd finisher attack teleports behind the target in a lightning flash.', damageMult: 1.60, cooldownMult: 0.82 },
 plague: { id: 'pandemic-alembic', name: 'Pandemic Alembic', baseWeapon: 'Plague flask', pattern: 'alembic', desc: 'Hurls volatile alembics leaving persistent boiling acid pools that dissolve enemy armor and amplify damage.', damageMult: 1.55, cooldownMult: 0.90 },
 bell: { id: 'doomsday-chime', name: 'Doomsday Chime', baseWeapon: 'Vesper bell', pattern: 'doomsdayWave', desc: 'Unleashes colossal resonant sonic waves that trigger secondary harmonic shockwaves across the chamber.', damageMult: 1.65, cooldownMult: 0.92 }
};

const UNLOCK_RUNS=[0,0,0,1,1,2,2,3];
export const HEROES=Object.fromEntries(heroRows.map(([id,name,color,weapon,trait,ultName,pattern,damage,cooldown,hp,speed,branches],index)=>[id,{id,name,color,weapon,trait,ultName,pattern,damage,cooldown,hp,speed,branches,unlockRuns:UNLOCK_RUNS[index]??0,initialXp:[75,90,75,80,85,90,85,90][index],soulYield:id==='plague'?1.25:1}]));
export const REGIONS=[
 {name:'Ashen Cathedral',color:0xc78c5f,ground:0x282422},
 {name:'Drowned Catacombs',color:0x79a6a3,ground:0x1c2b2c},
 {name:'Thornbound Ossuary',color:0x9faa75,ground:0x282c22},
 {name:'The Void Citadel',color:0xa78bfa,ground:0x120e24,sky:0x090618},
 {name:'Sunscorched Necropolis',color:0xc99846,ground:0x2d1f11,sky:0x1b1209},
 {name:'Rimebound Belfry',color:0x7bb6d4,ground:0x112230,sky:0x0b1620},
 {name:'Sanguine Foundry',color:0xa84432,ground:0x26110e,sky:0x160907},
 {name:'The Shattered Crown',color:0xc4b5fd,ground:0x140b26,sky:0x090516}
];
const rows=[
 ['thrall','Ash Thrall','chase',42,2.7,2,0],['shield','Shieldbearer','guard',105,1.85,4,0],['censer','Censer Acolyte','ranged',65,2.25,4,0],['ringer','Bell Ringer','pulse',90,2.2,5,0],['hound','Ember Hound','charge',48,4.45,3,0],['gargoyle','Gargoyle','ambush',140,2.55,8,0],['golem','Obsidian Golem','guard',380,1.55,14,0],['priest','Pyre Priest','summon',110,2.3,7,0],
 ['husk','Drowned Husk','chase',78,2.5,3,1],['archer','Bone Archer','ranged',62,2.7,4,1],['leech','Leech Swarm','swarm',30,4.7,2,1],['mimic','Coffin Mimic','ambush',135,4.05,6,1],['spitter','Mire Spitter','pool',90,2.2,5,1],['wraith','Lantern Wraith','ranged',70,3.3,5,1],['siren','Abyssal Siren','ranged',135,2.6,8,1],['hulk','Barnacle Hulk','chase',420,1.7,14,1],
 ['thornling','Thornling','swarm',62,4.15,3,2],['root','Root Brute','pulse',210,1.95,9,2],['stalker','Carrion Stalker','charge',95,4.4,5,2],['brood','Brood Mother','summon',165,1.95,7,2],['hex','Hex Weaver','pool',105,2.55,6,2],['sentinel','Ossuary Sentinel','guard',240,2.15,12,2],['shifter','Bramble Shifter','ambush',150,3.8,7,2],['weaver','Spore Weaver','ranged',95,2.4,7,2],
 ['void_stalker','Void Stalker','ambush',165,4.2,8,3],['siphon','Null Siphon','guard',280,2.1,10,3],['chrono','Chrono Warden','ranged',220,2.4,10,3],['devourer','Astral Devourer','charge',480,3.2,16,3],
 ['dune_mummy','Dune Mummy','chase',145,2.55,6,4],['jackal_raider','Jackal Raider','charge',130,4.2,7,4],['solar_acolyte','Solar Acolyte','ranged',120,2.45,7,4],['obelisk_guard','Obelisk Guard','guard',290,1.95,11,4],
 ['frost_thrall','Frost Thrall','chase',165,2.6,7,5],['glacier_hound','Glacier Hound','charge',150,4.35,8,5],['rime_archer','Rime Archer','ranged',135,2.7,8,5],['ice_colossus','Ice Colossus','guard',360,1.75,13,5],
 ['slag_brute','Slag Brute','chase',240,2.25,9,6],['cinder_stalker','Cinder Stalker','charge',165,4.45,9,6],['bellows_mage','Bellows Mage','pool',155,2.3,9,6],['anvil_golem','Anvil Golem','guard',430,1.65,15,6],
 ['star_wraith','Star Wraith','ranged',190,3.1,10,7],['prism_sentinel','Prism Sentinel','guard',350,2.25,13,7],['crown_weaver','Crown Weaver','pool',190,2.5,11,7],['eclipse_hound','Eclipse Hound','charge',205,4.5,11,7],
 ['abbot','Cinder Abbot','boss',4200,2.35,40,0],['warden','Drowned Warden','boss',6800,2.25,55,1],['regent','Thorn Regent','boss',9600,2.15,70,2],['malakor','Malakor, The Eclipse Sovereign','boss',6800,2.55,100,3],
 ['ramesk','Ramesk, The Ember Pharaoh','boss',10500,2.3,120,4],['vaelis','Vaelis, The Pale Cantor','boss',12000,2.25,135,5],['korrath','Korrath, The Forge Tyrant','boss',13800,2.2,150,6],['vespera','Vespera, The Star-Eater','boss',16000,2.45,175,7]
];
export const MONSTERS=Object.fromEntries(rows.map(([id,name,behavior,hp,speed,xp,region])=>[id,{id,name,behavior,hp,speed,xp,region,boss:behavior==='boss'}]));
export const BOSSES=['abbot','warden','regent','malakor','ramesk','vaelis','korrath','vespera'];
export const ANIMATION_MANIFEST={version:5,source:'Articulated procedural 3D actors with batched geometry and weapon-specific equipment',collisionRadius:.45,states:{idle:{duration:1.6},run:{duration:.48},attack:{duration:.28},cast:{duration:.42},dodge:{duration:.24},hit:{duration:.18},death:{duration:.65}},directions:['north','south','east','west']};
export function branchEffect(hero,branch,rank){
 const h=HEROES[hero];
 if(branch===0)return `${Math.round((1+rank*.22)*100)}% weapon damage${rank===3?' · '+h.weapon+' evolution: empowered impacts':''}`;
 if(branch===1)return `${1+rank} attack ${h.pattern==='cleave'?'arcs':'strands'} (${Math.round((1+rank*(h.pattern==='cleave'||h.pattern==='wave'?.14:.45))*100)}% total power)${rank===3?' · converging spread evolution':''}`;
 return `${Math.round(rank*8)}% damage reduction · ${Math.round(rank*12)}% faster signature charge${rank===3?' · dodge releases a protective pulse':''}`;
}
export function upgradeOffers(game){
 const h=HEROES[game.hero], p=game.player;
 const choices=h.branches.map((name,branch)=>{const rank=p.ranks[branch];return {id:`branch-${branch}`,branch,name,rank,max:3,desc:`${branchEffect(h.id,branch,rank)} → ${branchEffect(h.id,branch,rank+1)}`,connection:branch===0?'Power → empowered impact':branch===1?'Pattern → converging spread':'Defense → protective dodge'};}).filter(c=>c.rank<3);
 for(const [id,name,desc] of [['vitality','Mended Vessel','+15 maximum health; restore 15 health'],['stride','Sure Footing','+5% movement speed; +8% stamina recovery']]){const rank=p.shared[id]||0;if(rank<2)choices.push({id,name,desc,rank,max:2,connection:'Shared survival blessing'});}
 const echoes=[
  ['emberMight','Ember Temper','+8% damage','Endless echo · damage',20],
  ['emberTempo','Ashen Rhythm','+6% weapon speed','Endless echo · weapon cadence',20],
  ['emberGuard','Vessel Memory','+10 maximum vitality and restore 10','Endless echo · survival',20],
  ['emberReach','Soul Current','+0.4 pickup reach and +1% movement speed','Endless echo · mobility',20],
  ['emberRecovery','Runic Memory','+4% skill and signature recovery','Endless echo · abilities',20],
 ];
 if(!choices.length||p.level>=12)for(const [id,name,desc,connection,max] of echoes){const rank=p.shared[id]||0;if(rank<max)choices.push({id,name,desc,rank,max,connection});}
 for(let i=choices.length-1;i>0;i--){const j=Math.floor(game.rng()*(i+1));[choices[i],choices[j]]=[choices[j],choices[i]];}
 return choices.slice(0,3);
}
