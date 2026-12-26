import './style.css';
import {Game,BIOMES} from './game.js';
import {HEROES,MONSTERS,branchEffect,VERSION} from './roster.js';
import {ACTIVE_SKILLS,ARMORY,ARMORY_COSTS,MASTERY_COSTS,MASTERY_PERKS,RELICS,RELIC_SETS,RITES,ASCENSIONS,CHALLENGE_MODIFIERS,getDailyChallenge,getWeeklyChallenge} from './content.js';
import {Scene} from './scene.js';
import {Input} from './input.js';
import {readProgress,saveProgress,buyArmory,buyMastery,COLORBLIND_MODES,QUALITY_MODES,DEFAULT_KEYBINDS} from './progress.js';
import {Tutorial} from './tutorial.js';
import {getStoryBeat} from './story.js';
import {parseChallengeParams,shareRun,downloadShareCard,copyChallengeLink} from './share.js';
import {metric} from './services.js';
import {AudioSys} from '../core/AudioSynth.js';

const ICON_SOUND_ON='<svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
const ICON_SOUND_OFF='<svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
const GAME_TITLE='Soul Ember — The Last Light';

class DamageTextPool{
 constructor(container){this.container=container;this.pool=[];this.active=[];}
 get(){const el=this.pool.pop()||document.createElement('div');el.className='dmg-num';el.style.cssText='position:absolute;pointer-events:none;font:bold 14px/1 "system-ui",sans-serif;text-shadow:0 1px 3px #000;transition:none;z-index:40;';this.active.push(el);this.container.appendChild(el);return el;}
 spawn(x,y,amount,crit,reaction){const el=this.get();el.textContent=reaction?`${Math.round(amount)}!`:crit?`${Math.round(amount)}!`:Math.round(amount);el.style.color=reaction?'#38bdf8':crit?'#f5c842':'#e8dfc8';el.style.fontSize=reaction?'17px':crit?'18px':'13px';el.style.left=`${x}px`;el.style.top=`${y}px`;el.style.opacity='1';el._age=0;el._life=reaction?.9:crit?.8:.6;el._startY=y;}
 spawnGold(x,y,value){const el=this.get();el.textContent=`+${value}g`;el.style.color='#facc15';el.style.fontSize='13px';el.style.left=`${x}px`;el.style.top=`${y}px`;el.style.opacity='1';el._age=0;el._life=.7;el._startY=y;}
 update(dt){for(let i=this.active.length-1;i>=0;i--){const el=this.active[i];el._age+=dt;const t=el._age/el._life;el.style.top=`${el._startY-t*34}px`;el.style.opacity=`${1-Math.pow(t,1.5)}`;if(el._age>=el._life){el.remove();this.pool.push(el);this.active.splice(i,1);}}}
 clear(){for(const el of this.active){el.remove();this.pool.push(el);}this.active=[];}
}

const $=id=>document.getElementById(id),progress=readProgress(),tutorial=new Tutorial(false);
let game,scene,hero=HEROES[progress.selected]?progress.selected:'cinder',settled=false,lastFocus,toastTimer,whisperTimer,dmgPool=null,activeChallenge=parseChallengeParams(typeof location!=='undefined'?location.search:''),activeModeKey=null,lastToastAt=0,lastToastMsg='';
if(activeChallenge){hero=activeChallenge.hero;progress.selected=hero;}

function save(){if(!saveProgress(progress))toast('Progress cannot be saved on this device.',true);}
function telemetryMilestone(name,val){try{window.ValixisTelemetry?.milestone?.('soul-ember',name,val);}catch{}}
function setButtonLabel(id,text){const btn=$(id);if(!btn)return;const lbl=btn.querySelector('.btn-label');if(lbl)lbl.textContent=text;else btn.textContent=text;}
function syncMuteIcons(){const svg=progress.muted?ICON_SOUND_OFF:ICON_SOUND_ON,label=progress.muted?'Unmute audio':'Mute audio';for(const id of ['menu-mute','hud-mute']){const el=$(id);if(el){el.innerHTML=svg;el.setAttribute('aria-label',label);el.title=label;}}}
function toggleMute(){progress.muted=!progress.muted;applyAudio();syncMuteIcons();save();toast(progress.muted?'Audio muted':'Audio enabled',true);}
function toast(text,priority=false){if(!text)return;const nowMs=performance.now();if(!priority&&text===lastToastMsg&&nowMs-lastToastAt<1600)return;if(!priority&&nowMs-lastToastAt<650)return;lastToastAt=nowMs;lastToastMsg=text;$('toast').textContent=text;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2400);}
function whisper(text){const el=$('story-banner');if(!el||!text)return;el.textContent=text;el.hidden=false;clearTimeout(whisperTimer);whisperTimer=setTimeout(()=>{el.hidden=true;},4500);}
function on(id,fn){$(id)?.addEventListener('click',fn);}
function modal(title,html){lastFocus=document.activeElement;$('modal-title').textContent=title;$('modal-body').innerHTML=html;$('modal').hidden=false;$('modal-body').querySelector('button:not(:disabled)')?.focus();}
function close(){$('modal').hidden=true;lastFocus?.focus?.();}
function initials(name){return name.split(' ').map(word=>word[0]).join('');}
function updateMenu(){
 $('banked-gold').textContent=`${progress.gold.toLocaleString()} gold`;
 $('records').hidden=false;
 $('records').textContent=progress.bestAscension?`Chronicle · Ascension ${progress.bestAscension}`:'Chronicle & daily challenge';
 const cb=$('challenge-banner');
 if(cb){
  if(activeChallenge){
   const beat=activeChallenge.targetWave?` · Beat Wave ${activeChallenge.targetWave}`:'';
   cb.hidden=false;
   cb.textContent=`Seeded Challenge: ${HEROES[activeChallenge.hero]?.name||'Cinder Witch'} · Seed #${activeChallenge.seed}${beat}`;
  }else cb.hidden=true;
 }
 syncMuteIcons();
}
function applyAudio(){AudioSys.init();AudioSys.setMix({...progress.audio,master:progress.muted?0:progress.audio.master});}
function formatKey(k){return k===' '?'Space':String(k||'').toUpperCase();}
function applyAccessibility(){
 document.body.dataset.colorblind=progress.colorblind||'none';
 document.body.classList.toggle('high-contrast',!!progress.highContrast);
 document.body.classList.toggle('reduced-motion',!!progress.reduced);
 input?.setKeybinds?.(progress.keybinds);input?.setMouseAim?.(progress.mouseAim);scene?.setQuality?.(progress.quality||'auto');if(game)game.highVisuals=(progress.quality==='high');
 syncMuteIcons();
}
function select(id){hero=id;progress.selected=id;const h=HEROES[id];$('selected-name').textContent=h.name;document.documentElement.style.setProperty('--selected-hero',h.color);save();updateMenu();}
select(hero);applyAccessibility();
on('menu-mute',toggleMute);
try{scene=new Scene($('world'));scene.setQuality?.(progress.quality||'auto');const hudEl=$('hud');dmgPool=hudEl?new DamageTextPool(hudEl):null;}catch(e){$('start').disabled=true;toast('WebGL is unavailable. Enable hardware acceleration.',true);console.error(e);}

function heroes(){modal('Eight souls. Eight oaths.',`<p class="muted">Choose your hero. Three oaths are unlocked immediately; complete expeditions to awaken the rest.</p><div class="hero-grid">${Object.values(HEROES).map(h=>`<button class="hero-card ${h.id===hero?'selected':''}" data-hero="${h.id}" style="--hero-color:${h.color}" ${progress.runs<h.unlockRuns?'disabled':''}><div class="model-crest"><span>${initials(h.name)}</span></div><h3>${h.name}</h3><p>${h.trait}</p><small>${progress.runs<h.unlockRuns?`Complete ${h.unlockRuns} ${h.unlockRuns===1?'run':'runs'} (${progress.runs}/${h.unlockRuns})`:h.weapon}</small></button>`).join('')}</div><button id="back">Return</button>`);document.querySelectorAll('[data-hero]').forEach(b=>b.onclick=()=>{select(b.dataset.hero);close();});on('back',close);}
on('heroes',heroes);

function armory(){const mastery=progress.mastery[hero]||0,perk=MASTERY_PERKS[hero]||{name:'Awakening',desc:'Ascended oath perk.'};const masteryDesc=mastery===0?'+4% weapon damage':mastery===1?'-5% active-skill cooldown':mastery===2?'+10 starting signature charge and mastery aura':mastery===3?`Tier 4 Awakening: ${perk.name} — ${perk.desc}`:`Ascended Oath: ${perk.name} — ${perk.desc}`;modal('The Ember Armory',`<div class="armory-head"><p>Recovered gold strengthens every unranked descent. Ranked challenges ignore these bonuses.</p><strong>${progress.gold.toLocaleString()} GOLD</strong></div><h3>Shared forge</h3><div class="armory-grid">${Object.entries(ARMORY).map(([id,item])=>{const rank=progress.armory[id]||0,cost=ARMORY_COSTS[rank];return `<button class="armory-card" data-armory="${id}" ${rank>=item.max||progress.gold<cost?'disabled':''}><small>RANK ${rank} / ${item.max}</small><h3>${item.name}</h3><p>${item.desc}</p><span>${rank>=item.max?'MASTERED':`${cost} gold`}</span></button>`;}).join('')}</div><h3>${HEROES[hero].name} mastery</h3><div class="mastery-card"><p>${masteryDesc}</p><button id="mastery-buy" ${mastery>=MASTERY_COSTS.length||progress.gold<MASTERY_COSTS[mastery]?'disabled':''}>${mastery>=MASTERY_COSTS.length?'Ascended Mastery Awoken':`Awaken rank ${mastery+1} · ${MASTERY_COSTS[mastery]} gold`}</button></div><button id="back">Return</button>`);document.querySelectorAll('[data-armory]').forEach(b=>b.onclick=()=>{if(buyArmory(progress,b.dataset.armory)){save();armory();}});on('mastery-buy',()=>{if(buyMastery(progress,hero)){save();armory();}});on('back',()=>{updateMenu();close();});}
on('armory',armory);

function settings(returnToPause=false){const slider=(id,label)=>`<label class="volume-setting"><span>${label}</span><input type="range" id="${id}" min="0" max="1" step=".05" value="${progress.audio[id]}"><output>${Math.round(progress.audio[id]*100)}</output></label>`;modal('Sound & accessibility',`<div class="settings-grid"><div><h3>Original procedural audio</h3><p class="muted">Music and effects are generated live in your browser. No recordings or copyrighted samples are used.</p>${slider('master','Master')}${slider('music','Music')}${slider('sfx','Combat effects')}${slider('ambience','Cathedral ambience')}<label class="setting"><input type="checkbox" id="sound" ${progress.muted?'':'checked'}> Audio enabled</label><label class="setting"><input type="checkbox" id="spatial" ${progress.spatialAudio?'checked':''}> Spatial audio</label></div><div><h3>Display & controls</h3><label class="setting"><input type="checkbox" id="motion" ${progress.reduced?'checked':''}> Reduce motion</label><label class="setting"><input type="checkbox" id="high-contrast" ${progress.highContrast?'checked':''}> High-contrast text</label><label class="setting"><input type="checkbox" id="mouse-aim" ${progress.mouseAim?'checked':''}> Mouse-cursor manual aim</label><label class="volume-setting"><span>Colorblind</span><select id="colorblind">${Object.entries(COLORBLIND_MODES).map(([k,v])=>`<option value="${k}" ${progress.colorblind===k?'selected':''}>${v}</option>`).join('')}</select></label><label class="volume-setting"><span>Graphics</span><select id="quality">${Object.entries(QUALITY_MODES).map(([k,v])=>`<option value="${k}" ${progress.quality===k?'selected':''}>${v}</option>`).join('')}</select></label><label class="setting"><input type="checkbox" id="dmg-num" ${progress.damageNumbers?'checked':''}> Floating damage numbers</label><label class="volume-setting"><span>Screen-shake</span><input type="range" id="shake" min="0" max="2" step=".05" value="${progress.screenShake??1}"><output>${Math.round((progress.screenShake??1)*100)}%</output></label><div class="keybinds">${[['skill0','Skill 1'],['skill1','Skill 2'],['ultimate','Signature'],['dash','Dodge'],['shop','Build']].map(([k,lbl])=>`<div class="keybind-row"><span>${lbl}</span><button class="keybind-btn" data-bind="${k}">${formatKey((progress.keybinds||DEFAULT_KEYBINDS)[k])}</button></div>`).join('')}</div><p class="muted">WASD / arrows or Gamepad: move<br>Q / E (X / Y): smart-target skills · R (B): signature<br>Space (A): dodge · F: interact shrine · B / LB: build</p><button id="fullscreen">Fullscreen</button></div></div><button id="back">Return</button>`);for(const id of ['master','music','sfx','ambience'])$(id).oninput=e=>{progress.audio[id]=Number(e.target.value);e.target.nextElementSibling.value=Math.round(progress.audio[id]*100);applyAudio();save();};$('sound').onchange=e=>{progress.muted=!e.target.checked;applyAudio();syncMuteIcons();save();};$('spatial').onchange=e=>{progress.spatialAudio=e.target.checked;save();};$('motion').onchange=e=>{progress.reduced=e.target.checked;applyAccessibility();save();};$('high-contrast').onchange=e=>{progress.highContrast=e.target.checked;applyAccessibility();save();};$('mouse-aim').onchange=e=>{progress.mouseAim=e.target.checked;applyAccessibility();save();};$('colorblind').onchange=e=>{progress.colorblind=e.target.value;applyAccessibility();save();};$('quality').onchange=e=>{progress.quality=e.target.value;applyAccessibility();save();};document.querySelectorAll('[data-bind]').forEach(btn=>btn.onclick=()=>{const actionKey=btn.dataset.bind;btn.textContent='Press key...';input.listeningForBind=true;const onKey=ev=>{ev.preventDefault();ev.stopPropagation();const key=ev.key==='Escape'?null:ev.key.toLowerCase();if(key){progress.keybinds={...DEFAULT_KEYBINDS,...(progress.keybinds||{}),[actionKey]:key};save();applyAccessibility();btn.textContent=formatKey(key);}else{btn.textContent=formatKey((progress.keybinds||DEFAULT_KEYBINDS)[actionKey]);}input.listeningForBind=false;window.removeEventListener('keydown',onKey,true);};window.addEventListener('keydown',onKey,true);});$('dmg-num').onchange=e=>{progress.damageNumbers=e.target.checked;save();};$('shake').oninput=e=>{progress.screenShake=Number(e.target.value);e.target.nextElementSibling.value=Math.round(progress.screenShake*100)+'%';save();};on('fullscreen',()=>document.documentElement.requestFullscreen?.().catch(()=>toast('Fullscreen unavailable.',true)));on('back',()=>{if(returnToPause&&game?.state==='paused'){game.state='playing';pause();}else close();});}
on('settings',()=>settings());

async function start(kind='solo',customMod=null,forceTutorial=false){
 if(!scene)return;$('start').disabled=true;
 try{
  let challenge=null;activeModeKey=null;
  if(kind==='daily_local'){
   const dy=getDailyChallenge();challenge={hero:dy.hero,seed:dy.seed,modifier:dy.modifier,version:VERSION};activeModeKey=`daily:${dy.id}`;telemetryMilestone('challenge_launch',`daily:${dy.id}`);
  }else if(kind==='weekly_local'){
   const wk=getWeeklyChallenge();challenge={hero:wk.hero,seed:wk.seed,modifier:wk.modifier,version:VERSION};activeModeKey=`weekly:${wk.id}`;telemetryMilestone('challenge_launch',`weekly:${wk.id}`);
  }else if(kind==='custom'){
   challenge={hero,seed:crypto.getRandomValues(new Uint32Array(1))[0],modifier:customMod,version:VERSION};
  }else if(kind==='link'&&activeChallenge){
   challenge={hero:activeChallenge.hero,seed:activeChallenge.seed,modifier:activeChallenge.modifier,version:VERSION};telemetryMilestone('challenge_launch',`link:${activeChallenge.seed}`);
  }
  const seed=challenge?.seed??crypto.getRandomValues(new Uint32Array(1))[0];
  game=new Game({hero:challenge?.hero||hero,seed,ranked:!!challenge,modifier:challenge?.modifier,meta:progress});
  game.highVisuals=(progress.quality==='high');
  tutorial.reset(forceTutorial||(!progress.tutorialDone&&kind==='solo'&&!activeChallenge));
  settled=false;close();$('menu').hidden=true;$('hud').hidden=false;hud();document.body.classList.add('playing');applyAudio();AudioSys.setScene('exploration');whisper(getStoryBeat(game.biome)?.intro);metric('run_start');
 }catch(e){toast(e.message,true);}finally{$('start').disabled=false;}
}
on('start',()=>{try{screen.orientation?.lock?.('landscape').catch(()=>{});}catch{}start(activeChallenge?'link':'solo');});
on('tutorial-btn',()=>start('solo',null,true));

function runStats(){
 if(!game)return{hero,heroName:HEROES[hero]?.name||'Cinder Witch',seed:1,modifier:'balanced',worldNumber:1,worldName:'Ashen Cathedral',globalWave:1,kills:0,bossKills:0,score:0,victory:false};
 const wh=game.getWaveHud();
 return{hero:game.hero,heroName:HEROES[game.hero]?.name||'Cinder Witch',seed:game.seed||1,modifier:game.modifier||'balanced',worldNumber:wh.worldNumber,worldName:wh.worldName,globalWave:wh.globalWave,kills:game.kills,bossKills:game.bossKills,score:game.score(),victory:game.state==='victory'};
}

function settle(){
 if(!game||settled)return;settled=true;
 if(['dead','victory'].includes(game.state)||game.time>=60)progress.runs++;
 if(game.state==='victory'){
  progress.victories++;
  const cm=game.challengeModifier?.id;
  if(cm&&!progress.challengesCleared?.[cm]){progress.challengesCleared={...(progress.challengesCleared||{}),[cm]:true};progress.gold+=250;toast(`Challenge cleared (${game.challengeModifier.name}): +250 Camp Gold`,true);}
 }
 const finalScore=game.score();
 if(activeModeKey?.startsWith('daily:')){
  const id=activeModeKey.slice(6);if(finalScore>(progress.dailyBest?.[id]||0))progress.dailyBest={...(progress.dailyBest||{}),[id]:finalScore};
 }else if(activeModeKey?.startsWith('weekly:')){
  const id=activeModeKey.slice(7);if(finalScore>(progress.weeklyBest?.[id]||0))progress.weeklyBest={...(progress.weeklyBest||{}),[id]:finalScore};
 }
 progress.bestAscension=Math.max(progress.bestAscension||0,game.ascension||0);
 progress.gold+=game.gold;progress.totalKills+=game.kills;progress.bossKills+=game.bossKills;
 progress.records.push({version:VERSION,hero:game.hero,duration:Math.floor(game.time),kills:game.kills,gold:game.earned,score:finalScore,wave:game.globalWave,world:(game.worldIndex||0)+1,seed:game.seed,victory:game.state==='victory',ascension:game.ascension||0});
 progress.records.sort((a,b)=>b.score-a.score);progress.records=progress.records.slice(0,10);save();
 try{window.ValixisTelemetry?.gameOver?.('soul-ember',GAME_TITLE,{hero:game.hero,world:(game.worldIndex||0)+1,wave:game.globalWave,kills:game.kills,score:finalScore});}catch{}
}
function menu(){settle();game=null;close();$('menu').hidden=false;$('hud').hidden=true;document.body.classList.remove('playing');updateMenu();if(AudioSys.ctx)AudioSys.setScene('menu');}
function resume(){close();game.state='playing';AudioSys.setScene(game.enemies.some(e=>e.boss)?'boss':'exploration');}
function confirmQuit(){modal('Abandon this expedition?',`<p>Your recovered run gold will be banked, but this descent will end.</p><div class="row"><button id="cancel" class="primary">Continue fighting</button><button id="confirm-quit" class="danger">Abandon expedition</button></div>`);on('cancel',()=>{game.state='playing';pause();});on('confirm-quit',menu);}
function pause(){if(!game||game.state!=='playing')return;game.state='paused';AudioSys.setScene('menu');const p=game.player,modifier=ASCENSIONS[game.ascensionModifier];modal('Expedition paused',`<div class="pause-layout"><div class="pause-hero"><small>${BIOMES[game.biome].name}${game.ascension?` · ASCENSION ${game.ascension}`:''}</small><h3>${HEROES[game.hero].name}</h3><p>${modifier?`${modifier.name} — ${modifier.desc}`:(p.ascendedWeapon?p.weaponName:HEROES[game.hero].weapon)}</p><div class="pause-stats"><strong>${formatTime(game.time)}<span>TIME</span></strong><strong>${game.kills}<span>SLAIN</span></strong><strong>${Math.ceil(p.hp)} / ${p.maxHp}<span>VITALITY</span></strong><strong>${game.gold}<span>GOLD</span></strong></div></div><div class="pause-actions"><button id="resume" class="primary">Resume expedition <span>ESC</span></button><button id="build">Inspect build</button><button id="pause-settings">Sound & accessibility</button><button id="quit" class="danger">Return to camp</button></div></div>`);on('resume',resume);on('build',build);on('pause-settings',()=>settings(true));on('quit',confirmQuit);}
function build(){if(!game||!['playing','paused'].includes(game.state))return;game.state='paused';const h=HEROES[game.hero],skills=ACTIVE_SKILLS[game.hero],relics=Object.keys(game.player.relics),rites=Object.entries(game.player.rites).filter(([,rank])=>rank),p=game.player;const shopItems=game.merchantOffers&&game.merchantOffers.length?game.merchantOffers:game.merchantPool().slice(0,3);const canHeal=game.gold>=15&&p.hp<p.maxHp;modal(`${h.name} / Build & Reliquary Shop`,`<div class="merchant-head"><p>${h.weapon} · ${h.trait}</p><strong>${game.gold} RUN GOLD</strong></div><div class="skill-summary">${skills.map((s,i)=>`<div><small>${i?'E':'Q'} ACTIVE</small><strong>${s.name}</strong><span>${s.desc}</span></div>`).join('')}</div><div class="cards">${h.branches.map((name,i)=>`<div class="card"><small>BRANCH ${i+1} / ${p.ranks[i]} OF 3</small><h3>${name}</h3><p>${branchEffect(h.id,i,p.ranks[i])}</p><div class="ranks">${[1,2,3].map(n=>`<span class="${p.ranks[i]>=n?'lit':''}">${n}</span>`).join(' → ')}</div></div>`).join('')}</div><div class="merchant-head" style="margin-top:12px"><h4>Reliquary Blessings</h4><span>Spend run gold to power your expedition</span></div><div class="cards">${shopItems.map(id=>{const item=RELICS[id]||RITES[id],cost=game.merchantCost(id),owned=p.relics[id]||p.rites[id];return `<button class="card merchant-card" data-shop="${id}" ${game.gold<cost||(p.relics[id]&&!RITES[id])?'disabled':''}><small>${cost} GOLD${owned?` · BOUND`:''}</small><h3>${item?.name||id}</h3><p>${item?.desc||''}</p><span>${RITES[id]?'Repeatable Rite':'Run Relic'}</span></button>`;}).join('')}<button class="card merchant-card" id="altar-heal" ${!canHeal?'disabled':''}><small>15 GOLD</small><h3>Vessel Mend</h3><p>Restore 35 Vitality and gain 25 Ward shield immediately.</p><span>Altar Infusion</span></button></div><p class="muted">Relics: ${relics.length?relics.map(id=>RELICS[id]?.name).join(' · '):'None yet'}${rites.length?`<br>Rites: ${rites.map(([id,rank])=>`${RITES[id].name} ${rank}`).join(' · ')}`:''}</p><div class="row"><button id="resume" class="primary">Return to battle</button></div>`);document.querySelectorAll('[data-shop]').forEach(b=>b.onclick=()=>{const id=b.dataset.shop,cost=game.merchantCost(id),item=RELICS[id]||RITES[id];if(game.gold>=cost&&item){game.gold-=cost;game.spent+=cost;game.applyRelic(id);AudioSys.play('uiClick');toast(`${item.name} bound to your ember.`,true);build();}});on('altar-heal',()=>{if(game.gold>=15&&p.hp<p.maxHp){game.gold-=15;game.spent+=15;p.hp=Math.min(p.maxHp,p.hp+35);p.shield+=25;AudioSys.play('pickup',{kind:'potion'});toast('Vessel mended: +35 Vitality, +25 Ward',true);build();}});on('resume',resume);}
function level(){const list=game.choices?.length?game.choices:[];if(!list.length){modal(`Level ${game.player.level} / Ember Tribute`,`<p class="muted">All branches mastered. Claim your sanctuary tribute.</p><div class="cards"><button class="card upgrade" id="level-fallback"><small>TRIBUTE</small><h3>Ember Tribute</h3><p>+20 Run Gold & Restore 20 Vitality</p><span>Sanctuary Blessing</span></button></div>`);on('level-fallback',()=>{game.gold+=20;game.earned+=20;if(!game.challengeModifier?.hpOverride)game.player.hp=Math.min(game.player.maxHp,game.player.hp+20);game.state='playing';close();});return;}modal(`Level ${game.player.level} / Choose your path`,`<p class="muted">Each branch has three ranks. The third transforms its effect. Keys 1-3 select.</p><div class="cards">${list.map((c,i)=>`<button class="card upgrade" data-choice="${c.id}"><small>${i+1} / RANK ${c.rank+1} OF ${c.max}</small><h3>${c.name}</h3><p>${c.desc}</p><span>${c.connection}</span></button>`).join('')}</div>`);document.querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{if(game.upgrade(b.dataset.choice))close();});}
function synergyHint(id){
 const owned=game?.player?.relics||{};
 for(const set of Object.values(RELIC_SETS)){
  if(set.relics.includes(id)){
   const partner=set.relics.find(r=>r!==id);
   if(partner&&owned[partner])return `SYNERGY READY: ${set.name}`;
  }
 }
 return '';
}
function merchant(){const offers=game.merchantOffers;modal('The Reliquary Merchant',`<div class="merchant-head"><p>Bind one relic or repeatable rite before the next sanctuary.</p><strong>${game.gold} RUN GOLD</strong></div><div class="cards">${offers.map(id=>{const r=RELICS[id]||RITES[id],cost=game.merchantCost(id),rank=game.player.rites[id]||0;return `<button class="card merchant-card" data-relic="${id}" ${game.gold<cost?'disabled':''}><small>${cost} GOLD${rank?` · RANK ${rank+1}`:''}</small><h3>${r.name}</h3><p>${r.desc}</p><span>${synergyHint(id)||(RITES[id]?'Repeatable endless rite':'Run relic · lost after the expedition')}</span></button>`;}).join('')}</div><div class="row"><button id="reroll" ${game.merchantRerolled||game.gold<5?'disabled':''}>Reroll · 5 gold</button><button id="skip">Continue without a binding</button></div>`);document.querySelectorAll('[data-relic]').forEach(b=>b.onclick=()=>{const item=RELICS[b.dataset.relic]||RITES[b.dataset.relic];if(game.buyMerchant(b.dataset.relic)){close();toast(`${item.name} bound to your ember.`,true);}});on('reroll',()=>{if(game.rerollMerchant())merchant();});on('skip',()=>{game.skipMerchant();close();});}
function openForge(){if(!game||game.state!=='forge')return;const offers=game.forgeOffers||[],isBoss=!!game.isBossForge,wh=game.getWaveHud(),title=isBoss?'Grand Sanctuary Forge':`Wave ${wh.globalWave} Cleared — Forge Gate`;modal(title,`<div class="merchant-head"><p>${isBoss?'Temper your arms before stepping into the next world.':'Upgrade your gear to unlock the next wave (keys 1-4). Each wave grows stronger.'}</p><strong>${game.gold} RUN GOLD</strong></div><div class="cards">${offers.map((o,idx)=>`<button class="card forge-card ${o.free?'free':''}" data-forge="${o.id}" ${!o.affordable?'disabled':''}><small>${idx+1} · ${o.tag}</small><h3>${o.name}</h3><p>${o.desc}</p><strong>${o.free?'FREE · CONTINUE':`${o.cost} GOLD${o.affordable?'':' (NEED MORE)'}`}</strong></button>`).join('')}</div><p class="muted">Mandatory upgrade checkpoint · Weapon Tier ${game.forgeTiers?.weapon||0} · Armor Tier ${game.forgeTiers?.armor||0} · Arcane Tier ${game.forgeTiers?.arcane||0}</p>`);document.querySelectorAll('[data-forge]').forEach(b=>b.onclick=()=>{const id=b.dataset.forge;if(game.chooseForge(id)){telemetryMilestone('forge_pick',id);AudioSys.play('uiClick');close();hud();}});}
function openStory(beat){if(!game||game.state!=='story'||!beat)return;modal(beat.title,`<p class="story-card-body">${beat.body}</p><div class="row"><button id="story-continue" class="primary">${beat.button||'Continue'}</button></div>`);on('story-continue',()=>{if(game.continueStory()){close();hud();}});}
function bindShareButtons(stats){
 on('share-run',async()=>{
  telemetryMilestone('share_click','score');
  const res=await shareRun(stats);
  await downloadShareCard(stats);
  if(res.method==='clipboard')toast('Score copied & run poster downloaded.',true);
  else if(res.method==='native')toast('Shared & run poster downloaded.',true);
  else toast('Run poster PNG downloaded.',true);
 });
 on('copy-seed',async()=>{
  telemetryMilestone('share_click','challenge_link');
  const res=await copyChallengeLink(stats);
  toast(res.ok?`Challenge link copied (Seed #${stats.seed})`:`Seed #${stats.seed}`,true);
 });
}
function convergence(){
 const stats=runStats(),isW3=game.biome===2,isW4=game.biome===3,isW8=game.biome===7;
 const heading=isW8?'The Eight Worlds Yield':isW4?'Malakor, The Eclipse Sovereign has fallen':game.cycle?'The cycle is broken again':'The three guardians have fallen';
 const sub=isW8?`Bank this victory now or plunge into Endless Rift Tier ${game.cycle+1} with escalating waves.`:isW4?'Claim victory now, or forge ahead into World 5: Sunscorched Necropolis and beyond.':'Bank this victory now, or continue to The Void Citadel and the outer worlds.';
 modal(heading,`<p>${sub}</p><div class="statline"><strong>${formatTime(game.time)}<small>SURVIVED</small></strong><strong>${game.kills}<small>SLAIN</small></strong><strong>${game.globalWave}<small>WAVE</small></strong></div><div class="row">${isW3?'<button id="enter-void" class="primary">World 4: Void Citadel</button>':''}${isW4?'<button id="next-world" class="primary">World 5: Necropolis</button>':''}${isW8?`<button id="next-world" class="primary">Endless Rift Tier ${game.cycle+1}</button>`:''}<button id="claim">Claim victory &amp; bank</button><button id="endless">Ascension ${game.cycle+1}</button></div><div class="share-actions"><button id="share-run">Share Score &amp; Card</button><button id="copy-seed">Copy Challenge Link</button></div>`);
 on('claim',()=>game.claimVictory());on('enter-void',()=>{close();game.enterVoidCitadel();});on('next-world',()=>{close();game.continueNextWorld();});on('endless',()=>{close();game.continueEndless();});
 bindShareButtons(stats);
}
function finish(victory){
 const stats=runStats();settle();metric('run_complete');
 const victoryCopy=game.ascension?`The ember returned from Rift Ascension ${game.ascension}. Your record is sealed.`:game.biome===7?'All eight worlds yield to your ember. Vespera, The Star-Eater has fallen.':game.biome===3?'Malakor, The Eclipse Sovereign has fallen. The Void Citadel is silent.':`The guardians fell across ${stats.worldNumber} fallen worlds. Your legend is sealed.`;
 const goldBox=`<div class="death-gold-box" style="background:rgba(212,175,55,0.12);border:1px solid #d4af37;border-radius:4px;padding:12px;margin:12px 0;text-align:center;"><strong style="color:#ffd700;font-size:15px;font-family:'Cinzel',serif;display:block;">+${game.gold} GOLD BANKED FOR UPGRADES</strong><p style="margin:4px 0 0;font-size:11px;color:#d5d3ba;">Camp Treasury: <strong>${progress.gold.toLocaleString()} gold</strong> · Seed #${stats.seed}</p></div>`;
 modal(victory?'The last light endures':'The Ember Diminishes',`<p>${victory?victoryCopy:'The horde overwhelmed your vessel. Your recovered gold is safe in camp.'}</p><div class="statline"><strong>${formatTime(game.time)}<small>SURVIVED</small></strong><strong>${game.kills}<small>SLAIN</small></strong><strong>${stats.score.toLocaleString()}<small>SCORE</small></strong></div>${goldBox}<div class="row"><button id="to-armory" class="primary">Upgrade in Armory</button><button id="again" ${victory?'class="primary"':''}>Descend again</button><button id="return">Camp menu</button></div><div class="share-actions"><button id="share-run">Share Score &amp; Card</button><button id="copy-seed">Copy Challenge Link</button></div>`);
 on('to-armory',()=>{close();armory();});on('again',()=>start(activeChallenge?'link':'solo'));on('return',menu);
 bindShareButtons(stats);
}
function records(kind='local'){
 const tabButtons=`<div class="row"><button id="local" ${kind==='local'?'class="primary"':''}>This device</button><button id="daily" ${kind==='daily'?'class="primary"':''}>Daily</button><button id="weekly" ${kind==='weekly'?'class="primary"':''}>Weekly</button></div>`;
 modal('The Ember Chronicle',`${tabButtons}<p id="board-status"></p><div id="record-list"></div><button id="back">Return</button>`);
 on('back',close);on('local',()=>records('local'));on('daily',()=>records('daily'));on('weekly',()=>records('weekly'));
 const target=$('record-list'),status=$('board-status');
 if(kind==='local'){
  const milestones=[['First Light',progress.victories>=1,'Claim one victory'],['Deepwalker',progress.bestAscension>=1,'Reach ascension 1'],['Unbroken',progress.bestAscension>=3,'Reach ascension 3'],['Gravetide',progress.totalKills>=1000,'Slay 1,000 enemies'],['Guardian Bane',progress.bossKills>=25,'Defeat 25 guardians']];
  status.textContent=`${progress.runs} expeditions · ${progress.victories} victories · ascension ${progress.bestAscension||0} · ${progress.totalKills.toLocaleString()} slain`;
  const chronicle=document.createElement('div');chronicle.className='chronicle';
  for(const [name,done,desc] of milestones){const p=document.createElement('p');p.className=done?'complete':'';p.textContent=`${done?'SEALED':'UNLIT'} · ${name} — ${desc}`;chronicle.appendChild(p);}
  target.appendChild(chronicle);
  for(const r of progress.records){const p=document.createElement('p');p.textContent=`${HEROES[r.hero]?.name||'Unknown'} · W${r.world||1} Wave ${r.wave||1} · ${Number(r.score).toLocaleString()} pts`;target.appendChild(p);}
  const cWrap=document.createElement('div');cWrap.className='row';cWrap.style.marginTop='10px';
  for(const [modId,mod] of Object.entries(CHALLENGE_MODIFIERS)){const btn=document.createElement('button');btn.textContent=mod.name;btn.title=mod.desc;btn.onclick=()=>start('custom',modId);cWrap.appendChild(btn);}
  target.appendChild(cWrap);
 }else if(kind==='daily'){
  const dy=getDailyChallenge(),best=progress.dailyBest?.[dy.id]||0;
  status.textContent='Same hero, seed, and modifier for every player today. Armory bonuses disabled.';
  const box=document.createElement('div');box.className='chronicle';
  box.innerHTML=`<p class="complete">DAILY ${dy.id} · ${HEROES[dy.hero].name} · ${dy.modifierInfo.name}${best?` · Best: ${best.toLocaleString()} pts`:''}</p>`;
  target.appendChild(box);
  const row=document.createElement('div');row.className='row';
  const btn=document.createElement('button');btn.className='primary';btn.textContent=`Play Daily: ${dy.modifierInfo.name}`;btn.onclick=()=>start('daily_local');row.appendChild(btn);
  const copy=document.createElement('button');copy.textContent='Copy Daily Link';copy.onclick=async()=>{const r=await copyChallengeLink({hero:dy.hero,seed:dy.seed,modifier:dy.modifier});toast(r.ok?'Daily challenge link copied.':'Link ready.',true);};row.appendChild(copy);
  target.appendChild(row);
 }else{
  const wk=getWeeklyChallenge(),best=progress.weeklyBest?.[wk.id]||0;
  status.textContent='Same hero, seed, and modifier all week. Armory bonuses disabled.';
  const box=document.createElement('div');box.className='chronicle';
  box.innerHTML=`<p class="complete">WEEKLY ${wk.id} · ${HEROES[wk.hero].name} · ${wk.modifierInfo.name}${best?` · Best: ${best.toLocaleString()} pts`:''}</p>`;
  target.appendChild(box);
  const row=document.createElement('div');row.className='row';
  const btn=document.createElement('button');btn.className='primary';btn.textContent=`Play Weekly: ${wk.modifierInfo.name}`;btn.onclick=()=>start('weekly_local');row.appendChild(btn);
  const copy=document.createElement('button');copy.textContent='Copy Weekly Link';copy.onclick=async()=>{const r=await copyChallengeLink({hero:wk.hero,seed:wk.seed,modifier:wk.modifier});toast(r.ok?'Weekly challenge link copied.':'Link ready.',true);};row.appendChild(copy);
  target.appendChild(row);
 }
}
on('records',()=>records('local'));

function nearbyRoomEvent(){
 if(!game||game.state!=='playing'||!game.roomEvents)return null;
 for(const ev of Object.values(game.roomEvents)){
  if(!ev||ev.used||ev.state==='cleared'||!['altar','campfire','summonStone'].includes(ev.type))continue;
  if(Math.hypot(game.player.x-ev.x,game.player.z-ev.z)<=3.6)return ev;
 }
 return null;
}

let input;
function action(name,value){
 if(name==='fullscreen'){document.documentElement.requestFullscreen?.();return;}
 if(name==='mute'){toggleMute();return;}
 if(name==='toast'){toast(value);return;}
 if(!game)return;
 if(name==='choice'){
  if(game.state==='upgrade'){const c=game.choices[value];if(c&&game.upgrade(c.id))close();return;}
  if(game.state==='forge'){const o=game.forgeOffers[value];if(o&&o.affordable&&game.chooseForge(o.id)){telemetryMilestone('forge_pick',o.id);AudioSys.play('uiClick');close();hud();}return;}
  return;
 }
 if(game.state==='upgrade'||game.state==='forge'||game.state==='story')return;
 tutorial.recordAction(name);
 if(name==='interact'){const ev=nearbyRoomEvent();if(ev)openRoomEvent(ev.room);return;}
 if(name==='pause'){if(!$('modal').hidden&&game.state==='playing'){close();return;}if(game.state==='playing')pause();else if(game.state==='paused')resume();return;}
 if(name==='autopause'){if(game.state==='playing')pause();return;}
 if(name==='dash'){const v=input.vector();game.dash(v.x,v.z);return;}
 if(name==='skill'){game.useSkill(value);return;}
 if(name==='ultimate'){game.ultimate();return;}
 if(name==='shop'){build();}
}
input=new Input(action,progress.keybinds);
document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>action(b.dataset.action));
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!$('modal').hidden&&(!game||!['forge','story','upgrade','merchant','convergence','dead','victory'].includes(game.state))){
  e.preventDefault();e.stopPropagation();if(game?.state==='paused')resume();else close();return;
 }
 if(game?.state==='story'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();if(game.continueStory()){close();hud();}return;}
 if(e.key!=='Tab'||$('modal').hidden)return;
 const els=[...$('modal').querySelectorAll('button:not(:disabled),input,select')],first=els[0],last=els.at(-1);
 if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus?.();}
 else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus?.();}
});
function formatTime(s){return `${Math.floor(s/60).toString().padStart(2,'0')}:${Math.floor(s%60).toString().padStart(2,'0')}`;}
const ROOM_NAMES=['Reliquary','Hall of Ash','Ossuary','West Cloister','Ember Cathedral','East Cloister','Forgotten Vault','Processional Hall','The Sepulchre'];let lastComboRank='D';
function cooldownLabel(skill,value,key){return value>0?`${skill.name} ${value.toFixed(1)}s`:`${skill.name} [${key}]`;}
function hud(){
 if(!game||!game.player)return;
 const p=game.player,skills=ACTIVE_SKILLS[game.hero],modifier=ASCENSIONS[game.ascensionModifier],cMod=game.challengeModifier;
 $('realm').textContent=`${BIOMES[game.biome].name}${game.ascension?` · A${game.ascension} ${modifier?.name||''}`:cMod?` · ${cMod.name}`:''}`;
 $('time').textContent=formatTime(game.time);
 $('totals').textContent=`${game.kills} / ${game.gold}`;
 const wBadge=$('wave-badge');
 if(wBadge&&game.getWaveHud){
  const wh=game.getWaveHud(),wLbl=$('wave-label'),wRem=$('wave-remaining');
  if(wLbl)wLbl.textContent=`WORLD ${wh.worldNumber}${wh.cycle?` · RIFT ${wh.cycle}`:''} · WAVE ${wh.waveInWorld}/${wh.wavesPerWorld}`;
  if(wRem)wRem.textContent=wh.phase==='boss'?'GUARDIAN':wh.phase==='forge'?'FORGE':wh.phase==='story'?'STORY':`${wh.remaining} LEFT`;
 }
 const bBadge=$('bounty-badge');
 if(bBadge&&game.currentBounty){
  bBadge.hidden=false;const bLabel=$('bounty-label');
  if(bLabel)bLabel.textContent=`HUNT: ${game.currentBounty.targetName.toUpperCase()}${game.currentBounty.targetAffix?' ['+game.currentBounty.targetAffix.toUpperCase()+']':''}`;
  bBadge.classList.toggle('target-present',game.enemies.some(e=>e.hp>0&&e.bountyTarget));
 }
 $('health-label').textContent=`VITALITY ${Math.ceil(p.hp)} / ${p.maxHp}`;$('health').max=p.maxHp;$('health').value=p.hp;
 $('shield-label').textContent=p.shield>0?`WARD ${Math.ceil(p.shield)}`:'WARD EMPTY';$('shield').max=Math.max(1,p.maxHp);$('shield').value=p.shield;
 $('level').textContent=`LEVEL ${p.level} / ${Math.floor(p.xp)} OF ${p.need} SOULS`;$('xp').value=p.xp/p.need;
 const isGP=!!input?.isGamepad,kb=progress.keybinds||DEFAULT_KEYBINDS;
 setButtonLabel('skill-0',cooldownLabel(skills[0],p.skills[0],isGP?'X':formatKey(kb.skill0)));
 setButtonLabel('skill-1',cooldownLabel(skills[1],p.skills[1],isGP?'Y':formatKey(kb.skill1)));
 setButtonLabel('ultimate',p.ult>=100?`${HEROES[game.hero].ultName} [${isGP?'B':formatKey(kb.ultimate)}]`:`Signature ${Math.floor(p.ult)}%`);
 setButtonLabel('dash',p.stamina>=p.dashCost?(isGP?'Dodge [A]':`Dodge [${formatKey(kb.dash)}]`):'Recovering');
 const shopBtn=document.querySelector('[data-action="shop"]');
 if(shopBtn){const sl=shopBtn.querySelector('.btn-label');const txt=isGP?'Build [LB]':`Build [${formatKey(kb.shop)}]`;if(sl)sl.textContent=txt;else shopBtn.textContent=txt;}
 const iPill=$('interact-pill'),evNear=nearbyRoomEvent();
 if(iPill){
  if(evNear){iPill.hidden=false;iPill.textContent=`F · ${evNear.type==='altar'?'Cursed Altar':evNear.type==='campfire'?'Sacred Embers':'Summon Stone'}`;}
  else iPill.hidden=true;
 }
 const boss=game.enemies.find(e=>e.boss);$('boss').hidden=!boss;
 if(boss){
  const hpRatio=Math.max(0,Math.min(1,boss.hp/boss.maxHp));$('boss-hp').value=hpRatio;
  const hpFill=$('boss-hp-fill');if(hpFill)hpFill.style.width=`${(hpRatio*100).toFixed(1)}%`;
  $('boss-name').textContent=`${MONSTERS[boss.type].name}${game.ascension?` · A${game.ascension}`:''}`;
  const badge=$('boss-phase-badge');if(badge){badge.textContent=`PHASE ${boss.phase}`;badge.className=`boss-phase-badge phase-${boss.phase}`;}
 }
 const tut=tutorial.current(),guideEl=$('guide');
 if(tut&&guideEl){
  const keyHtml=tut.keys.map(k=>`<kbd>${k}</kbd>`).join(''),tutKey=`${tut.index}:${tut.title}`;
  if(guideEl.dataset.tutKey!==tutKey){guideEl.dataset.tutKey=tutKey;guideEl.innerHTML=`<div class="tut-card"><div><small>TUTORIAL ${tut.index} / ${tut.total}</small><strong>${tut.title}</strong><p>${tut.hint}</p><div class="tut-keys">${keyHtml}</div></div><button class="tut-skip" id="skip-tutorial">Skip</button></div>`;on('skip-tutorial',()=>{tutorial.skip();progress.tutorialDone=true;save();hud();});}
 }else if(guideEl&&guideEl.dataset.tutKey){delete guideEl.dataset.tutKey;guideEl.innerHTML='';}
 const ranks=['D','C','B','A','S','SS','SSS'],cm=$('combo-meter');
 if(cm){
  if(game.comboRank!=='D'){
   cm.hidden=false;cm.className='combo-meter rank-'+game.comboRank.toLowerCase();cm.innerHTML=`<span class="combo-rank">${game.comboRank}</span><small>${Math.round(game.comboScore)} FLOW</small>`;
   if(ranks.indexOf(game.comboRank)>ranks.indexOf(lastComboRank)){AudioSys.play('comboRank',{rank:game.comboRank});cm.classList.remove('combo-flare');void cm.offsetWidth;cm.classList.add('combo-flare');setTimeout(()=>cm.classList.remove('combo-flare'),650);}
  }else cm.hidden=true;lastComboRank=game.comboRank;
 }
 const maxCd0=skills[0].cooldown/p.skillRate,cdPct0=Math.max(0,Math.min(100,(p.skills[0]/maxCd0)*100)),s0=$('skill-0');if(s0){s0.style.setProperty('--cd',`${cdPct0.toFixed(1)}%`);s0.style.setProperty('--cd-active',p.skills[0]>0?'1':'0');}
 const maxCd1=skills[1].cooldown/p.skillRate,cdPct1=Math.max(0,Math.min(100,(p.skills[1]/maxCd1)*100)),s1=$('skill-1');if(s1){s1.style.setProperty('--cd',`${cdPct1.toFixed(1)}%`);s1.style.setProperty('--cd-active',p.skills[1]>0?'1':'0');}
 const dashActive=p.stamina<p.dashCost,dashPct=Math.max(0,Math.min(100,(1-p.stamina/p.dashCost)*100)),dashEl=$('dash');if(dashEl){dashEl.style.setProperty('--cd',`${dashPct.toFixed(1)}%`);dashEl.style.setProperty('--cd-active',dashActive?'1':'0');}
 const minimap=$('minimap');
 if(minimap){
  const cur=game.currentRoom??4,visited=game.visitedRooms||new Set([4]),bossRoom=boss?Math.max(-1,Math.min(1,Math.round(boss.z/28)))*3+Math.max(-1,Math.min(1,Math.round(boss.x/28)))+4:-1;
  minimap.querySelectorAll('.minimap-cell').forEach((cell,idx)=>{const ev=game.roomEvents?.[idx];cell.classList.toggle('visited',visited.has(idx));cell.classList.toggle('current',idx===cur);cell.classList.toggle('boss-active',idx===bossRoom&&!!boss);cell.classList.toggle('altar',ev?.type==='altar');cell.classList.toggle('vault',ev?.type==='vault');cell.classList.toggle('campfire',ev?.type==='campfire');cell.classList.toggle('trial-active',ev?.type==='vault'&&ev.state==='active');cell.classList.toggle('cleared',!!(ev?.used||ev?.state==='cleared'));});
  const label=$('minimap-label');if(label){const ev=game.roomEvents?.[cur];const evTag=ev?` · ${ev.type==='altar'?'Altar':ev.type==='vault'?(ev.state==='active'?`Trial ${Math.ceil(ev.timer)}s`:'Vault'):'Campfire'}`:'';label.textContent=(ROOM_NAMES[cur]||'Sanctuary')+evTag;}
 }
 const compass=$('boss-compass');
 if(compass){
  if(boss&&scene){
   const bpos=scene.toScreen(boss.x,1.2,boss.z),off=!bpos.visible||bpos.x<60||bpos.x>innerWidth-60||bpos.y<60||bpos.y>innerHeight-60;
   if(off){compass.hidden=false;const margin=48,cx=innerWidth/2,cy=innerHeight/2,dx=bpos.x-cx,dy=bpos.y-cy,angle=Math.atan2(dy,dx),hw=innerWidth/2-margin,hh=innerHeight/2-margin,scale=Math.min(Math.abs(hw/(Math.cos(angle)||0.001)),Math.abs(hh/(Math.sin(angle)||0.001)));let px=cx+Math.cos(angle)*scale,py=cy+Math.sin(angle)*scale;if(py<115&&px<340)py=120;if(py<105&&px>innerWidth-340)py=108;compass.style.left=`${px}px`;compass.style.top=`${py}px`;const needle=compass.querySelector('.compass-needle');if(needle)needle.style.transform=`rotate(${angle+Math.PI/2}rad)`;const text=compass.querySelector('.compass-text');if(text)text.textContent=`${MONSTERS[boss.type]?.name.toUpperCase()||'GUARDIAN'} · ${Math.round(Math.hypot(boss.x-p.x,boss.z-p.z))}M`;}
   else compass.hidden=true;
  }else compass.hidden=true;
 }
}
let last=performance.now(),acc=0,hudClock=0,audioScene='menu';
document.addEventListener('visibilitychange',()=>{if(document.hidden&&game?.state==='playing')pause();});
function frame(now){try{const dt=Math.min(.05,(now-last)/1000);last=now;acc+=dt;while(acc>=1/60){game?.update(1/60,input.vector());if(input?.aimVector&&game?.player){game.player.dx=input.aimVector.x;game.player.dz=input.aimVector.z;}const tutEv=tutorial.update(game);if(tutEv?.event==='complete'){if(!progress.tutorialDone){progress.tutorialDone=true;progress.gold+=tutEv.reward;save();toast(`Tutorial complete: +${tutEv.reward} Camp Gold`,true);}else toast('Tutorial complete.',true);}acc-=1/60;}if(game){for(const e of game.events.splice(0)){if(e.type==='level'){level();AudioSys.play('level');}if(e.type==='altarPact'){AudioSys.play('altarPact',e);toast(e.choice==='fury'?'Blood of Fury: +35% Crit':e.choice==='summon'?'Spectral Companion awakened':'Flesh for Cinders: +60 Gold',true);}if(e.type==='trialStart'){AudioSys.play('trialStart',e);toast('Treasure Vault: survive 25s for the Relic Chest.',true);}if(e.type==='trialComplete'){AudioSys.play('trialComplete',e);toast('Vault cleared: Golden Relic Chest unlocked.',true);}if(e.type==='campfireRest'){AudioSys.play('campfireRest',e);toast(e.choice==='mend'?'Sacred Embers: +35 Vitality':'Sacred Embers: +10% Damage',true);}
if(e.type==='reaction'){AudioSys.play('reaction',e);const labels={combustion:'COMBUSTION: Concussive Blast',superconductor:'SUPERCONDUCTOR: Cryo-Electric Shatter',sanctifiedAegis:'SANCTIFIED AEGIS: Solar Shockwave'};const nowMs=performance.now();if(labels[e.kind]&&nowMs-(window.__lastReactToast||0)>12000){window.__lastReactToast=nowMs;toast(labels[e.kind]);}}
if(e.type==='lightningFlash'){AudioSys.play('lightningFlash',e);document.body.classList.add('crit-flash');setTimeout(()=>document.body.classList.remove('crit-flash'),100);}
if(e.type==='reaperSoul')AudioSys.play('reaperSoul',e);
if(e.type==='alembicDetonate')AudioSys.play('alembicDetonate',e);
if(e.type==='deathDefied'){AudioSys.play('deathDefied',e);toast('Death Defied: Undying Bulwark awakened.',true);}
if(e.type==='thornlingSpawn')AudioSys.play('thornlingSpawn',e);
if(e.type==='frostShatterSoul')AudioSys.play('frostShatterSoul',e);
if(e.type==='stormArc')AudioSys.play('stormArc',e);
if(e.type==='alchemistHeal')AudioSys.play('alchemistHeal',e);
if(e.type==='bellDeflect'){AudioSys.play('bellDeflect',e);toast(`Deflected ${e.count} attacks.`);}
if(e.type==='harmonicPulse')AudioSys.play('harmonicPulse',e);
if(e.type==='weaponMorph'){AudioSys.play('weaponMorph',e);toast(`Ascended Weapon: ${e.weaponName}`,true);document.body.classList.add('weapon-morph-flash');setTimeout(()=>document.body.classList.remove('weapon-morph-flash'),800);}
if(e.type==='faultErupt')AudioSys.play('faultErupt',e);
if(e.type==='ballistaSplinter')AudioSys.play('ballistaSplinter',e);
if(e.type==='monolithCascade')AudioSys.play('monolithCascade',e);
if(e.type==='companionSummon'){AudioSys.play('companionSummon',e);toast('Spectral Companion awakened.',true);}
if(e.type==='companionStrike')AudioSys.play('companionStrike',e);
if(e.type==='companionIntercept'){AudioSys.play('companionIntercept',e);toast('Projectile intercepted.');}
if(e.type==='relicSetBonus'){AudioSys.play('relicSetBonus',e);toast(`Synergy awakened: ${e.name}`,true);}
if(e.type==='thermalShock'){AudioSys.play('thermalShock',e);toast('Thermal Shock: cryo-fire blast.');}
if(e.type==='midasGreedTrigger'){AudioSys.play('midasGreedTrigger',e);toast('Midas Greed: gold rush pulse.');}
if(e.type==='phaseBlink'||e.type==='voidStalkerBlink')AudioSys.play('phaseBlink',e);
if(e.type==='siphonDetonate'){AudioSys.play('siphonDetonate',e);toast('Null Siphon: gravitational collapse.');}
if(e.type==='timeDilationCast'){AudioSys.play('timeDilationBubble',e);toast('Chrono Warden: time dilation zone.');}
if(e.type==='devourerCharge')AudioSys.play('devourerCharge',e);
if(e.type==='malakorSolarFlares')AudioSys.play('malakorSolarFlares',e);
if(e.type==='malakorBeamSweep')AudioSys.play('malakorBeamSweep',e);
if(e.type==='malakorEclipseScythe')AudioSys.play('malakorEclipseScythe',e);
if(e.type==='malakorSingularity'){AudioSys.play('malakorSingularity',e);toast('Malakor: cosmic singularity.');}
if(e.type==='malakorDesperation')toast("Sovereign's desperation (20s).",true);
if(e.type==='malakorSupernova')AudioSys.play('malakorSupernova',e);
if(e.type==='crownUnlocked')toast('Crown of the Ascended unlocked.',true);
if(e.type==='kill'&&e.boss)telemetryMilestone('boss_kill',e.type);
if(e.type==='forge')openForge();
if(e.type==='story')openStory(e);
if(e.type==='storyWhisper')whisper(e.text);
if(e.type==='waveComplete'){telemetryMilestone('wave_clear',e.wave);toast(`Wave ${e.wave} cleared · +${e.goldBonus} gold`,true);}
if(e.type==='bountyComplete'){AudioSys.play('bountyComplete',e);toast(`Bounty claimed: +${e.gold} gold · Rush active`,true);}
if(e.type==='merchant')merchant();
if(e.type==='convergence')convergence();
if(e.type==='ascension')toast(`Ascension ${e.level}: ${e.name}. ${ASCENSIONS[e.modifier].desc}`,true);
if(e.type==='end'){AudioSys.play(e.victory?'victory':'defeat');finish(e.victory);}
if(e.type==='boss'){toast(`${e.name} awakens. Watch the windup.`,true);AudioSys.play('bossAwaken',{name:e.name});}
if(e.type==='bossPhase'){toast(`${e.name} enters phase ${e.phase}.`,true);AudioSys.play('bossPhase',e);const bossEl=$('boss');if(bossEl){bossEl.classList.remove('boss-phase-flare');void bossEl.offsetWidth;bossEl.classList.add('boss-phase-flare');setTimeout(()=>bossEl?.classList.remove('boss-phase-flare'),700);}}
if(e.type==='bossSpecial')toast(`${e.name}: ${e.title}`,true);
if(e.type==='region')toast(e.name,true);
if(e.type==='revive')toast('The Grave Thread refuses death.',true);
if(e.type==='perfectDodge'){AudioSys.play('perfectDodge',e);toast('EMBER FLASH — +8 Ward & Stamina',true);document.body.classList.add('ember-flash');setTimeout(()=>document.body.classList.remove('ember-flash'),420);}
if(e.type==='guardBreak'){AudioSys.play('guardBreak',e);toast('Guard shattered.');}
if(e.type==='motePickup'){AudioSys.play('motePickup',e);const labels={mote:'Blazing Mote: ignition active.',spark:'Tempest Spark: speed surge.',aegis:'Aegis Shard: ward & magnet pulse.',toxic:'Toxic Spore: miasma detonation.',crest:'Elite Crest: XP surge & cooldowns reset.'};if(labels[e.kind])toast(labels[e.kind]);}
if(e.type==='damage'&&e.crit&&e.source==='finisher'){document.body.classList.add('crit-flash');setTimeout(()=>document.body.classList.remove('crit-flash'),90);}
if(e.type==='damage'&&progress.damageNumbers&&scene&&game&&e.amount>=1){const pos=scene.toScreen(e.x,1.4,e.z);if(pos.visible)dmgPool?.spawn(pos.x,pos.y,e.amount,e.crit,e.source==='reaction');}
if(e.type==='hurt'&&game?.player&&game.player.hp/game.player.maxHp<.3&&!progress.muted)AudioSys.heartbeat?.(1-game.player.hp/game.player.maxHp);
if(!progress.muted){if(['shoot','skill','hurt','dash','ultimate','chest','enemyCue'].includes(e.type)){const panE={...e};if(progress.spatialAudio&&game&&(e.type==='enemyCue')&&e.ex!==undefined)panE.pan=AudioSys.panFromPlayer?.(e.ex,e.ez,game.player.x,game.player.z)||0;AudioSys.play(e.type,panE);}if(e.type==='pickup'){if(['gold','potion','bosscore'].includes(e.kind))AudioSys.play(e.type,e);if(e.kind==='gold'&&progress.damageNumbers&&scene&&game){const pos=scene.toScreen(game.player.x+(Math.random()*.8-.4),.8,game.player.z+(Math.random()*.8-.4));if(pos.visible)dmgPool?.spawnGold(pos.x,pos.y,e.value);}}}}const boss=game.enemies.some(e=>e.boss),nextScene=game.state==='paused'||game.state==='convergence'?'menu':boss?'boss':game.player.hp/game.player.maxHp<.3||game.director.tier>=3?'danger':'exploration';if(nextScene!==audioScene){audioScene=nextScene;AudioSys.setScene(nextScene);}if(AudioSys.biome!==game.biome)AudioSys.setBiomeAmbience?.(game.biome);hudClock+=dt;if(hudClock>.1){hud();hudClock=0;}}dmgPool?.update(dt);try{scene?.draw(game,now/1000,hero,progress.reduced,progress.colorblind);}catch(err){console.error('Render error:',err);}}catch(frameErr){console.error('Frame error:',frameErr);}finally{requestAnimationFrame(frame);}}
requestAnimationFrame(frame);
document.addEventListener('pointerover',e=>{if(e.target.closest('button')&&!progress.muted){applyAudio();AudioSys.play('uiHover');}});
document.addEventListener('click',e=>{if(e.target.closest('button')&&!progress.muted){applyAudio();AudioSys.play('uiClick');}});

function openRoomEvent(roomIndex=game?.currentRoom){
 const ev=game?.roomEvents?.[roomIndex];
 if(!ev||ev.used||ev.state==='cleared')return;
 if(ev.type==='altar'){
  const maxHpCost=Math.max(5,Math.round(game.player.maxHp*0.30));
  modal('The Cursed Altar',`<div class="altar-dialog" style="text-align:center;padding:8px 0;"><p style="color:#f87171;font-size:14px;margin-bottom:16px;">An ancient blood altar pulses with dark embers. Seal a pact or walk away.</p><div class="cards" style="display:flex;flex-direction:column;gap:10px;"><button class="card" id="pact-fury" style="border-color:#dc2626;background:rgba(220,38,38,0.12);"><small style="color:#ef4444;">SACRIFICE ${maxHpCost} MAX VITALITY</small><h3 style="color:#ffd700;">Blood of Fury</h3><p>Gain +35% Critical Chance and +15% Damage.</p></button><button class="card" id="pact-gold" style="border-color:#eab308;background:rgba(234,179,8,0.12);"><small style="color:#facc15;">SACRIFICE 30 VITALITY</small><h3 style="color:#ffd700;">Flesh for Cinders</h3><p>Gain +60 Armory Gold for permanent upgrades.</p></button><button class="card" id="pact-summon" style="border-color:#38bdf8;background:rgba(56,189,248,0.12);" ${game.gold<50||game.companion?'disabled':''}><small style="color:#67e8f9;">CHANNEL 50 GOLD</small><h3 style="color:#ffd700;">Spectral Companion</h3><p>Awaken an ethereal ghost warrior to cleave enemy swarms and intercept enemy projectiles.</p></button></div><div class="row" style="margin-top:16px;"><button id="pact-leave">Walk Away</button></div></div>`);
  on('pact-fury',()=>{if(game.acceptPact('fury',roomIndex)){close();toast('Blood of Fury bound: +35% Crit',true);}});
  on('pact-gold',()=>{if(game.acceptPact('gold',roomIndex)){close();toast('Flesh for Cinders: +60 Gold recovered',true);}});
  on('pact-summon',()=>{if(game.acceptPact('summon',roomIndex)){close();toast('Spectral Companion bound to your side',true);}});
  on('pact-leave',close);
 }else if(ev.type==='summonStone'){
  const canAfford=game.gold>=50&&!game.companion;
  modal('The Summon Stone Shrine',`<div class="summon-dialog" style="text-align:center;padding:8px 0;"><p style="color:#38bdf8;font-size:14px;margin-bottom:16px;">An ethereal cyan glyph glows upon ancient runestones. Channel 50 gold to awaken a Spectral Companion.</p><div class="cards" style="display:flex;flex-direction:column;gap:10px;"><button class="card" id="summon-channel" style="border-color:#38bdf8;background:rgba(56,189,248,0.12);" ${!canAfford?'disabled':''}><small style="color:#67e8f9;">CHANNEL 50 GOLD</small><h3 style="color:#ffd700;">Awaken Spectral Companion</h3><p>Summons a loyal ghost warrior that kites beside you, cleaves enemy swarms, and intercepts incoming projectiles.</p></button></div><div class="row" style="margin-top:16px;"><button id="summon-leave">Leave Shrine</button></div></div>`);
  on('summon-channel',()=>{if(game.channelSummonShrine(roomIndex)){close();toast('Spectral Companion awakened.',true);}});
  on('summon-leave',close);
 }else if(ev.type==='campfire'){
  modal('The Sacred Embers',`<div class="campfire-dialog" style="text-align:center;padding:8px 0;"><p style="color:#fb923c;font-size:14px;margin-bottom:16px;">A peaceful fire crackles safely in the forgotten crypt. Tend to the flame.</p><div class="cards" style="display:flex;flex-direction:column;gap:10px;"><button class="card" id="rest-mend" style="border-color:#22c55e;background:rgba(34,197,94,0.12);"><small style="color:#4ade80;">RESTORE +35 VITALITY</small><h3 style="color:#ffd700;">Mend Wounds</h3><p>Soothe deep wounds and replenish health.</p></button><button class="card" id="rest-temper" style="border-color:#f59e0b;background:rgba(245,158,11,0.12);"><small style="color:#fbbf24;">TEMPER WEAPON</small><h3 style="color:#ffd700;">Embers of the Forge</h3><p>Temper weapon for +10% Damage for this expedition.</p></button></div><div class="row" style="margin-top:16px;"><button id="rest-leave">Leave Embers</button></div></div>`);
  on('rest-mend',()=>{if(game.restCampfire('mend',roomIndex)){close();toast('Vitality restored: +35 HP',true);}});
  on('rest-temper',()=>{if(game.restCampfire('temper',roomIndex)){close();toast('Weapon tempered: +10% Damage',true);}});
  on('rest-leave',close);
 }
}

window.__soulEmber={get game(){return game;},get scene(){return scene;},get input(){return input;},tutorial,start,action,armory,openRoomEvent,runStats};
