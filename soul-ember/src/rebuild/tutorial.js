export const TUTORIAL_STEPS=[
 {
  id:'move',
  title:'Move & Auto-Attack',
  hint:'Move with WASD or Arrows. Your weapon attacks nearby foes automatically.',
  keys:['WASD'],
  check:(t)=>t.moved>=4
 },
 {
  id:'level',
  title:'Gather Souls & Level Up',
  hint:'Collect glowing Soul orbs to reach Level 2 and choose your first upgrade.',
  keys:['SOULS'],
  check:(t,game)=>((game?.player?.level||1)>=2)
 },
 {
  id:'combat',
  title:'Active Skills & Dodge',
  hint:'Cast an active skill [Q] or [E], and Dodge [Space] through red enemy telegraphs.',
  keys:['Q','E','SPACE'],
  check:(t)=>t.skilled&&t.dashed
 },
 {
  id:'mastery',
  title:'Signature & Reliquary',
  hint:'Unleash your Signature [R] when charged, or inspect Build & Altar [B].',
  keys:['R','B'],
  check:(t)=>t.ulted||t.openedBuild
 }
];

export class Tutorial{
 constructor(active=false){
  this.active=!!active;
  this.step=0;
  this.moved=0;
  this.skilled=false;
  this.dashed=false;
  this.ulted=false;
  this.openedBuild=false;
  this.completed=false;
  this.skipped=false;
  this._lastX=null;
  this._lastZ=null;
 }
 reset(active=true){
  this.active=!!active;
  this.step=0;
  this.moved=0;
  this.skilled=false;
  this.dashed=false;
  this.ulted=false;
  this.openedBuild=false;
  this.completed=false;
  this.skipped=false;
  this._lastX=null;
  this._lastZ=null;
 }
 skip(){
  this.active=false;
  this.skipped=true;
 }
 recordAction(name){
  if(!this.active||this.completed)return;
  if(name==='skill')this.skilled=true;
  else if(name==='dash')this.dashed=true;
  else if(name==='ultimate')this.ulted=true;
  else if(name==='shop')this.openedBuild=true;
 }
 update(game){
  if(!this.active||this.completed||!game?.player)return null;
  const p=game.player;
  if(this._lastX!==null){
   this.moved+=Math.hypot(p.x-this._lastX,p.z-this._lastZ);
  }
  this._lastX=p.x;
  this._lastZ=p.z;
  const cur=TUTORIAL_STEPS[this.step];
  if(!cur)return null;
  if(cur.check(this,game)){
   this.step++;
   if(this.step>=TUTORIAL_STEPS.length){
    this.completed=true;
    this.active=false;
    return {event:'complete',reward:50};
   }
   return {event:'advance',step:this.step};
  }
  return null;
 }
 current(){
  if(!this.active||this.completed)return null;
  const def=TUTORIAL_STEPS[this.step];
  return def?{...def,index:this.step+1,total:TUTORIAL_STEPS.length}:null;
 }
}
