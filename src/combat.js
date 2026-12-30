export const courtStart=[-16540-Math.sqrt(1500**2-267**2),-229]
import {bootPose85} from './pressure.js'
import {place78} from './sites78.js'
import {advance67,detour67} from './yard67.js'
import {angle,clamp,v,forward,mix,damp,smooth} from './loader.js'
import {capsule} from './contact.js'
import {rootAt,rootYaw} from './rig.js'

const skills=['Eye','Fly','Storm','Ray'], mp=[19,23,42,32], delays=[4.8,7.5,18,14]
const moveKeys=['KeyW','KeyS','KeyA','KeyD']
const cancel={Light:3.1,Heavy:2.5,Chain:4.1,Eye:1.58,Fly:6.44,Storm:23.63,Ray:7.63,
 Flinch:.58,FlinchR:.58,Stagger:.58,Block:.72,Riposte:.72}
const axes=v(0,0,1),rad=Math.PI/180
const turn=(a,b,max)=>angle(a+clamp(angle(b-a),-max,max))
const bearing=(a,b)=>Math.atan2(b.p.y-a.p.y,b.p.x-a.p.x)
const active=(a,type,id)=>a&&a.clip.ev.some(([p,t,d,k])=>p===type&&a.t>=t&&a.t<t+d&&(id===undefined||k===id))
const dec=(n,dt)=>Math.max(0,n-dt)
function unit(rig,x,y,yaw,floor){
 const hp=rig.foe?1920:240
 return {rig,p:v(x,y,floor(x,y)),yaw,max:hp,hp,lag:hp,vel:v(),push:v(),action:null,inv:0,delay:0,flash:0,hurt:0,feet:{},cycle:0}
}
function slipTime113(age){
 const x=clamp((age-.12)*10)
 return age*1.9+1.35*(.10*x*x*x*(1-.5*x)+Math.max(age-.22,0))
}
function nextTime(a,dt){
 let t=a.t
 const events=a.clip.ev
 let ticks=events
 if(a.name==='Eye'||a.name==='Ray'){
  if(!a.beamRates){
   const keys=a.name==='Ray'?[[1.869826,1.719529,3],[5.108914,1.919498,3]]:[[.716433,.1,.125]]
   const missing=keys.filter(([at])=>!events.some(([type,p])=>type==='rate'&&Math.abs(p-at)<.001))
   a.beamRates=missing.length?[...events,...missing.map(([start,len,rate])=>['rate',start,len,0,rate])]:events
  }
  ticks=a.beamRates
 }
 for(let step=0;step<24&&dt>1e-7&&t<a.clip.duration;step++){
  let edge=a.clip.duration,rate=1
  for(let [type,start,len,id,val] of ticks)if(type==='rate'){
   if(t+1e-6>=start&&t+1e-6<start+len)rate=clamp(val,.01,10)
   if(start>t+1e-6)edge=Math.min(edge,start)
   if(start+len>t+1e-6)edge=Math.min(edge,start+len)
  }
  let wait=(edge-t)/rate
  if(dt<wait)return t+dt*rate
  dt-=wait;t=edge
 }
 return t
}
export class Encounter{
 constructor(rigs,ground,fx,input){
  this.rigs=rigs;this.ground=ground;this.fx=fx;this.input=input;this.round=0;this.opponent=0;this.reset()
 }
 reset(){
  this.swing75=0;this.legacy75=0;this.lastCamera78=null
  this.kick70=null
  this.round++;this.rested=false;this.time=0;this.alert=false;this.lock=false;this.outcome='';this.endTime=0;this.intro=true
  this.impulse106=Array.from({length:16},()=>({age:1,force:0,side:0}));this.hits106=0
  this.charge107=null;this.view107=0;this.high107=0
  this.hpTonic=2;this.mana=100;this.stam=100;this.rest=0;this.winded=false;this.auto=0;this.lastSwing=null;this.stun=0;this.shake=0
  this.cd=[0,0,0,0];this.buffer=null;this.notice='';this.noticeTime=0;this.sinceAttack=20
  const start=this.ground.start??(this.opponent===2?[-17740,-862]:courtStart)
  const enemy=this.ground.enemy??[-16540,38]
  this.p=unit(this.rigs[0],start[0],start[1],0,this.ground.floor)
  this.e=unit(this.rigs[1],enemy[0],enemy[1],0,this.ground.floor)
  this.spawn=this.p.p.clone()
  this.hallView149=null
  if(this.opponent===2&&this.input.hallView149?.()){
   const front=this.ground.front??[-11746,0]
   this.p.p.set(...front,this.ground.floor(...front));this.p.yaw=Math.PI
   this.emptyView146=null
   this.hallView149={yaw:0,castYaw:Math.PI,cameraRound:-1}
  }
  this.echo=null
  this.p.rig.body.visible=true;this.p.rig.orbit.body.visible=false
  this.e.yaw=this.ground.enemyYaw??bearing(this.e,this.p)
  this.e.rig.body.visible=this.opponent!==2
  if(this.opponent===2)this.e.hp=this.e.lag=0
  this.fixed99=this.opponent===1?this.e.p.clone():null
  this.score={hits:0,received:0,parry:0,dodge:0,skills:[0,0,0,0],tracks:0,upper:0,light:0,heavy:0,heal:0,turns:0,sweeps:0}
  this.ground.reset();this.fx.reset();this.fx.sound?.reset();this.input.reset()
  for(let u of [this.p,this.e]){u.rig.phase=0;u.rig.update(u,0,0,true)}
 }
 hallTarget149(caster,height=205){
  const owner=this.p.action
  if(!owner?.hallCast149||this.e.hp||!this.input.hallView149?.())return null
  const point=caster.p.clone().addScaledVector(forward(owner.dir),2070)
  const floor=this.ground.floor(point.x,point.y)
  point.z=(Number.isFinite(floor)?floor:caster.p.z)+height
  return point
 }
 hallRig149(caster){
  const point=this.hallTarget149(caster,0)
  if(!point)return this.e.rig
  return {
   body:{position:point},
   pin:key=>point.clone().add(v(0,0,key==='head'?249:205))
  }
 }
 get gap(){if(!this.e.hp)return 2250;return Math.hypot(this.p.p.x-this.e.p.x,this.p.p.y-this.e.p.y)}
 get aim(){return this.e.hp>0&&this.p.hp>0&&this.lock&&!this.input.portrait}
 note(str,d=1.3){this.notice=str;this.noticeTime=d}
 toggleLock(){
  if(!this.p.hp)return
  if(!this.e.hp){this.note('当前没有可锁定的对手',.8);return}
  this.lock=!this.lock;this.input.portrait=false;this.intro=false;this.auto=0
  this.input.mouse=!this.lock;this.input.settling=0
  this.note(this.lock?'已锁定':'自由视角',.68)
 }
 awaken(){if(!this.alert&&!this.outcome){this.alert=true;this.e.delay=.58;this.fx.sound?.battle(true)}}
 // A held input only enters the wind-up. No stamina, attack, or impact
 // is committed until the matching button is released at full draw.
 begin107(key){
  if(!this.p.hp||this.charge107)return
  if(this.stam<32){this.note('气力不足',.8);return}
  this.noticeTime=0
  // Use the start montage duration for the meter. Ground locomotion stays live until release.
  this.charge107={key,time:0,elapsed:0,duration:0.45,active:false}
  this.bufferAction('Heavy')
 }
 end107(key='',cancel=false){
  const q=this.charge107
  if(!q||(key&&q.key!==key))return
  this.charge107=null
  this.fx.sound?.original?.release214()
  if(this.buffer?.name==='Heavy')this.buffer=null
  if(cancel||!q.active||!this.p.hp||this.p.action)return
  if(q.time<q.duration){this.note('按住蓄力，蓄满松开',.78);return}
  if(this.stam<32){this.note('气力不足',.8);return}
  this.stam-=32;this.rest=.76;this.lastSwing='Heavy';this.intro=false
  this.start(this.p,'Heavy')
 }
 bufferAction(name){
  if(name==='Heavy'&&!this.charge107)return
  if(name!=='Heavy'&&this.charge107)this.end107('',true)
  const p=this.p
  if(!p.hp)return
  if(name==='Heal'){
   if(!this.hpTonic){this.note('灵露已尽');return}
   if(p.hp>=p.max&&this.mana>=100){this.note('气血与法力已满');return}
   this.hpTonic--;p.hp=Math.min(p.max,p.hp+96);this.mana=Math.min(100,this.mana+22)
   this.score.heal++;this.fx.sound?.cue(20,.6);this.fx.burst(p.p.clone().add(v(0,0,215)),0x8be2bf,50);this.note('回元');return
  }
  let idx=skills.indexOf(name)
  if(idx>=0&&this.cd[idx]>0){this.note('法术尚未冷却');return}
  if(p.action&&!p.action.tm&&p.action.t<(cancel[p.action.name]||p.action.clip.duration)-.8&&!['Dodge','Block'].includes(name)){
   this.note('收势后可再出招',.65)
  }
  this.buffer={name,ttl:name==='Dodge'?.36:.74};this.input.portrait=false;this.intro=false
 }
 start(u,name){
  if(u===this.p&&name!=='Heavy'&&this.charge107)this.end107('',true)
  if(u.action)this.fx.sound?.original?.interrupt(u.action)
  const foe=u===this.e,other=foe?this.p:this.e,gap=this.gap,skill=skills.indexOf(name)
  const melee=['Light','Heavy','Chain','Hammer','Sweep','Rush'].includes(name)
  let scale=1
  if(name==='Heavy')scale=clamp((gap-180)/2210,.15,1)
  if(name==='Light'||name==='Chain')scale=clamp((gap-175)/780,.3,1)
  if(name.startsWith('Slip'))scale=name==='SlipB'?1:.91
  if(name==='Fall')scale=.62
  if(name.startsWith('R85'))scale=name==='R85h'?.42:.21
  else if(name.startsWith('Flinch')||name==='Stagger')scale=foe?.21:.40
  const aim=(melee||skill>=0)&&other.hp>0&&gap<3500
  u.vel.set(0,0,0)
  const hallCast149=!foe&&!other.hp&&(melee||skill>=0)&&!!this.hallView149&&this.input.hallView149?.()
  if(!foe&&!other.hp&&(melee||skill>=0)){
   if(hallCast149){
    const camera=this.emptyView146?this.lastCamera78:null
    const delta=camera?.clone().sub(u.p).setZ(0)
    u.yaw=delta&&delta.lengthSq()>22500?Math.atan2(delta.y,delta.x):this.hallView149.castYaw
   }else u.yaw=this.input.yaw
  }
  const dir=aim?bearing(u,other):u.yaw
  u.action={name,skill,melee,t:0,age:0,scale,dir,aim,spent:new Set(),clip:u.rig.clips[name],past:new Map()}
  if(hallCast149)u.action.hallCast149=true
  if(!foe&&skill===2){
   u.action.mark99=u.p.clone();u.action.front99=dir
  }
  if(skill>=0)this.fx.sound?.cue(10+skill,.76)
  else if(name.startsWith('Slip'))this.fx.sound?.cue(6,.72)
  else if(foe&&melee){this.fx.sound?.cue(9,.65,this,u.p);this.fx.sound?.cue(30,.88,this,u.p)}
  else if(melee)this.fx.sound?.cue(name==='Heavy'?8:7,name==='Heavy'?.83:.56)
  if(aim&&(foe||this.lock||skill>=0))u.yaw=turn(u.yaw,dir,13*rad)
  if(!foe&&(melee||skill>=0))this.sinceAttack=0
  if(!foe&&aim){
   this.awaken();this.sinceAttack=0;this.auto=0
  }
 }
 move(u,d){
  const p=u.p,x0=p.x
  if(this.ground.advance)return this.ground.advance(p,d,u===this.e)
  advance67(p,d,u===this.e)
  for(const [l,r,w] of [[536,2090,595],[3110,3960,605],[5800,6810,545],[6810,7300,245]]){
   if(p.x>l&&p.x<r&&Math.abs(p.y)>w){
    if(x0<=l)p.x=l
    else if(x0>=r)p.x=r
    else p.y=clamp(p.y,-w,w)
   }
  }
  p.z=this.ground.floor(p.x,p.y)
 }
 pivot(u,heading,difference){
  const foe=u===this.e
  const large=Math.abs(difference)>(foe?142:136)*rad
  this.start(u,(difference<0?'Left':'Right')+(large?'Big':''))
  u.action.to=heading
  if(!foe)this.score.turns++
 }
 finish(u){
  const a=u.action
  if(!a||!u.hp)return
  if(this.opponent===2&&u===this.p&&(a.name==='RightBig'||a.name==='LeftBig')&&a.to!==undefined&&a.t>=a.clip.duration*.69-1.e-5)
   a.finishedTurn199=true
  if(a.tm)this.destined.finish(u)
  else if(a.to!==undefined)u.yaw=a.to
  else if(a.melee||a.skill>=0||a.name.startsWith('Slip'))u.yaw=angle(u.yaw+rootYaw(a.clip,a.t))
  if(u===this.e)u.delay=a.to!==undefined?.09:a.melee?.83:.26
  u.action=null
 }
 walk(u,dir,speed,dt,face,aim=false){
  const before=u.p.clone(),enemy=u===this.e
  if(face!==undefined)u.yaw=turn(u.yaw,face,dt*(enemy?240:aim?525:810)*rad)
  if(!enemy&&this.destined?.active){
   const gait=speed<=.01?'':this.input.sprint&&!this.winded&&!this.charge107?.active?'Rush':this.input.down('KeyC')||this.input.down('ControlLeft')||this.input.down('ControlRight')?'Walk':'Run'
   this.destined.move(u,dir,gait,aim,dt)
  }else{
  const diff=dir.clone().multiplyScalar(speed).sub(u.vel)
  const stop=speed<=.01,reverse=!stop&&u.vel.dot(dir)<0
  const maxStep=(enemy?(stop?1470:880):stop?5600:reverse?6100:speed>500?3810:3290)*dt
  u.vel.add(diff.clampLength(0,maxStep))
  this.move(u,u.vel.clone().multiplyScalar(dt))
  }
  u.vel.subVectors(u.p,before).multiplyScalar(1/dt);u.vel.z=0
 }
 player(dt){
  const {p,e,input}=this,a=p.action
  if(!p.hp)return
  const dir=input.direction(),moving=dir.lengthSq()>.01
  if(moving)this.intro=false
  if(this.destined?.route(moving,dir))return
  if(!this.charge107&&input.down('Mouse0')&&!this.buffer&&(!a||a.t>(cancel[a.name]||9)-.2))this.buffer={name:'Light',ttl:.33}
  const queued=this.buffer?.name
  const canCancel=a&&(a.t>=cancel[a.name]||a.name.startsWith('Slip')&&a.t>.58&&!active(a,'buff',800013))
  const evade=queued==='Dodge'&&a&&(a.melee||a.skill>=0)&&a.t>.30&&!(a.name==='Storm'&&a.t>15.46&&a.t<20.83)
  if(a&&(canCancel&&(moving||queued)||a.to!==undefined&&queued||evade)){this.fx.sound?.original?.interrupt(a);this.finish(p)}
  if(!p.action&&queued){
   this.buffer=null
   let name=queued
   if(name==='Light'&&this.lastSwing==='Light'&&this.sinceAttack<5.3)name='Chain'
   const idx=skills.indexOf(name)
   const cost={Dodge:18,Light:19,Chain:24,Heavy:32,Block:8}[name]||0
    if(name==='Heavy'&&!this.charge107)return
    if(this.stam<cost){this.end107('',true);this.note('气力不足',.8);return}
   if(idx>=0){
    if(this.cd[idx]>0)return
    this.mana=100;this.cd[idx]=delays[idx]
   }
    if(cost&&name!=='Heavy'){this.stam-=cost;this.rest=.76}
   if(name==='Heavy'){
    this.charge107.active=true;this.auto=0
   }else if(name==='Dodge'){
    const towards=moving?Math.atan2(dir.y,dir.x):p.yaw+Math.PI
    const side=angle(towards-p.yaw)
    name=Math.cos(side)<-.55?'SlipB':Math.sin(side)<-.03?'SlipL':'SlipR'
    this.start(p,name)
    if(a?.name==='Storm'&&a.t>=20.83&&this.fx.storm109?.owner===a&&p.action?.name===name){
     const q=this.fx.storm109
     q.slip=p.action;q.released=this.time;q.from=a.t
    }
    const clip=p.action.clip,offset=rootAt(clip,clip.duration).sub(rootAt(clip,0))
    p.action.dir=angle(towards-Math.atan2(offset.y,offset.x))
   }else{
    if(['Light','Chain'].includes(name))this.lastSwing=name
    this.start(p,name)
   }
  }
  const held=this.charge107
  if(held?.active){
   this.fx.sound?.live?.hold214(held)
   held.elapsed+=dt
   held.time=Math.min(held.duration,held.elapsed)
  }
  if(!p.action||p.action.to!==undefined){
   const sprint=input.sprint&&!this.winded&&moving&&!held?.active
   const aim=this.lock&&e.hp>0&&!sprint
   const yaw=aim?bearing(p,e):moving?Math.atan2(dir.y,dir.x):undefined
   const diff=yaw===undefined?0:angle(yaw-p.yaw)
   if(!this.destined?.active&&!p.action&&!held?.active&&!aim&&Math.abs(diff)>73*rad&&p.vel.length()<60)this.pivot(p,yaw,diff)
   const pivot=p.action?.to!==undefined
   if(pivot&&moving&&Math.abs(angle(yaw-p.action.to))<55*rad)p.action.to=yaw
   const walk109=p.rig.clips.Step0
   const pace109=walk109.stride/walk109.duration
   const rush109=this.lock&&e.hp>0?278:416
   const speed=moving?(sprint?rush109:input.down('KeyC')||input.down('ControlLeft')?Math.min(116,pace109):pace109):0
   this.walk(p,dir,speed,dt,pivot?undefined:yaw,aim)
   if(sprint&&p.vel.length()>255){
    this.stam=Math.max(0,this.stam-dt*(this.alert&&e.hp?9.2:2.2));this.rest=.76
   }
  }
 }
 ai(dt){
  const {e,p,gap}=this
  if(this.fixed99||!e.hp||e.action||!p.hp)return
  if(gap<950&&(p.action||Math.hypot(p.p.x-this.spawn.x,p.p.y-this.spawn.y)>=7))this.awaken()
  if(!this.alert)return
  const dest67=(this.ground.route??detour67)(e.p,p.p),route67=dest67!==p.p
  const dir=dest67.clone().sub(e.p);dir.z=0;dir.normalize()
  const enter=e.cycle===0?652:e.cycle%3===1?438:560,yaw=Math.atan2(dir.y,dir.x),diff=angle(yaw-e.yaw)
  if(Math.abs(diff)>98*rad&&e.vel.length()<65){this.pivot(e,yaw,diff);return}
  if(route67||gap>enter||e.delay>0||Math.abs(diff)>39*rad)
   this.walk(e,dir,route67||gap>enter?Math.min(248,147+gap*.084):0,dt,yaw)
  else this.start(e,['Rush','Hammer','Sweep'][e.cycle++%3])
 }
 // Absolute look orientation is owned by the camera. Each confirmed
 // application of damage adds its own finite impulse to the rendered pose.
 pulse106(foe,kind,power,point,terminal,returning,shield,target){
  const shower=(kind===2||kind===3)&&power<60&&!terminal
  const force=!foe?(shield?.77:1.25):returning?1.39:terminal?.91:power>=60||kind===0||kind==='Heavy'?1.16:shower?.33:typeof kind==='number'?.81:.84
  const a=this.input.yaw
  const cross=(point.y-target.p.y)*Math.cos(a)-(point.x-target.p.x)*Math.sin(a)
  const sign=Math.abs(cross)>4?(cross>0?1:-1):((this.hits106&1)?1:-1)
  const j=this.impulse106[this.hits106++%16];j.age=0;j.force=force;j.side=sign
 }
 lens106(cam,dt,close,hold){
  let x=0,y=0,z=0,d=0
  for(const j of this.impulse106){
   if(j.age>=.286)continue
   j.age+=Math.max(0,Math.min(.06,dt));const t=j.age
   const f=j.force*Math.exp(-13.5*t)*(1-smooth(t,.188,.286))
   x+=f*(Math.sin(57*t)+.25*Math.sin(101*t))
   y+=f*j.side*Math.sin(71*t);z+=f*j.side*Math.sin(41*t);d+=f*Math.sin(37*t)
  }
  const k=close>=.01?0:1-.67*hold
  const rx=k*1.04*Math.tanh(1.13*x),ry=.63*k*Math.tanh(y),rz=k*.16*Math.tanh(z)
  const zoom=1.47*k*Math.tanh(d)
  if(__TEST__)this.audit106={rx,ry,rz,zoom,k}
  if(!k||!(rx||ry||rz||zoom))return
  cam.rotateX(rx*rad);cam.rotateY(-ry*rad);cam.rotateZ(rz*rad)
  const h=2*Math.atan(Math.tan(.5*cam.fov*rad)*cam.aspect)
  cam.fov=2*Math.atan(Math.tan(.5*(h-zoom*rad))/cam.aspect)/rad
 }
 hit(u,power,point,kind,terminal85=false){
  const {e,p}=this,foe=u===p,t=foe?e:p
  if(this.outcome||!u.hp||!t.hp)return
  let a=t.action
  if(!foe&&a?.name==='Block'&&a.t<.69){
   this.start(p,'Riposte');this.start(e,'FlinchR');p.inv=1.02;e.delay=.75
   e.action.scale=.32;this.fx.sound?.cue(5,.95);this.score.parry++;this.note('格挡');this.fx.burst(point,0xffc149,68);this.shake=.92;this.stun=.07
   return
  }
  if(!foe&&a?.tm&&a.mode==='dodge'&&[10106,10108,10109].some(id=>active(a,'buff',id))){
   if(!a.evaded){this.score.dodge++;a.evaded=true;this.note('闪身')}
   return
  }
  if(!foe&&a?.name.startsWith('Slip')&&active(a,'buff',800013)){
   if(!a.evaded){this.score.dodge++;this.mana=Math.min(100,this.mana+7);a.evaded=true;this.note('闪身');this.fx.burst(point,0xc0e3ff,36)}
   return
  }
  if(t.inv>0)return
  const shield=!foe&&(active(a,'armor')||a?.skill>=0&&active(a,'buff',800013))
  const flashBefore70=t.flash
  power=Math.min(t.hp,shield?Math.round(power*.24):power)
  t.hp=Math.max(0,t.hp-power);t.hurt=.48;t.flash=1
  if(foe){
   this.score.hits++
   if(typeof kind==='number')this.score.skills[kind]++
   if(typeof kind!=='number')this.mana=Math.min(100,this.mana+3.3)
   if(kind==='Heavy')this.score.heavy++
   if(kind==='Light'||kind==='Chain')this.score.light++
  }else{this.score.received++;t.inv=1.14;this.input.portrait=false}
  const acoustic=typeof kind==='number'?22+kind:kind==='Heavy'||kind==='Riposte'?21:3
  if(!foe&&this.charge107)this.end107('',true)
  this.fx.sound?.cue(foe?acoustic:4,foe?.92:.83,this,t.p)
  if(foe){
   const strong=acoustic===21||acoustic===22||acoustic===25
   this.fx.sound?.cue(!t.hp?31:strong?29:28,!t.hp?1.06:strong?.98:.88,this,t.p)
  }
  // Resolve VFX only after the original attack accepted this target.
  // The original sweep, side-of-hit, armour and damage keep their own point.
  const site78=foe&&typeof kind!=='number'?place78(t,point,this.lastCamera78,u.p):null
  this.fx.impact(site78?.point??point,power,foe,kind,site78)
  const big=kind==='Heavy'||kind==='Hammer'||kind===2
  const spell=typeof kind==='number'
  const finisher=kind===2&&power>=70
  const return99=foe&&terminal85&&kind==='Fly'
  const accent=return99||finisher||!foe||big&&!spell||kind==='Riposte'
  const direction70=t.p.clone().sub(u.p).setZ(0).normalize()
  t.push.addScaledVector(direction70,big?(kind===2&&power<60?49:168):66)
  this.pulse106(foe,kind,power,point,terminal85,return99,shield,t)
  if(foe&&power>0)this.fx.clay108.strike(this,site78?.point??point,kind,power,terminal85,return99)
  if(!spell)this.stun=Math.max(this.stun,big?.061:.036)
  // The damage callback has already resolved invulnerability, contact time
  // and the actual capped damage. An armour window prevents interruption,
  // while this separate upper-body reaction may still play.
  // Only accepted damage counts. This action owns the short accumulation
  // window, so unspent pressure cannot leak across attacks, retries or deaths.
  let open113=false
  if(foe&&a?.melee&&power>0&&t.hp>0&&!active(a,'buff',800013)){
   const carry=this.time-(a.last113??-1)<.48?(a.pressure113||0):0
   a.last113=this.time
   a.pressure113=carry+power
   open113=!active(a,'armor')||a.pressure113>=33||terminal85
   if(open113){
    this.score.interrupts113=(this.score.interrupts113||0)+1
    this.stun=Math.max(this.stun,spell?.025:.062)
   }
  }
  let reaction70=null
  if(foe&&t.hp>0){
   const pelvis70=t.rig.pin('pelvis'),lateral70=forward(t.yaw+Math.PI*.5)
   const side70=(point.x-pelvis70.x)*lateral70.x+(point.y-pelvis70.y)*lateral70.y
   const from70=(u.p.x-t.p.x)*lateral70.x+(u.p.y-t.p.y)*lateral70.y
   const right70=(Math.abs(side70)>6?side70:from70)>0
   const major70=return99||power>=60||kind===0||(!spell&&(kind==='Heavy'||kind==='Riposte'))
   const volley70=(kind===2||kind===3)&&!major70
   const prev70=t.impact70
   const allow70=open113||terminal85||!prev70||prev70.force<.01||prev70.time>(volley70?.146:.099)||major70
   const force70=terminal85?1.28:major70?1.18:volley70?.78:spell?.94:1.03
   if(allow70){
    const front85=-forward(t.yaw).dot(direction70)
    const behind85=front85<-.70710678,side85=Math.abs(front85)<=.70710678
    const quick85=behind85?'R85c':right70?'R85b':'R85a'
    const solid85=behind85?'R85g':side85?(from70>0?'R85f':'R85e'):'R85d'
    const clip70=terminal85?'R85h':major70?solid85:quick85
    t.impact70={clip:clip70,force:force70,time:0,at:this.time}
    this.kick70={time:0,force:force70,side:right70?1:-1}
    if(!spell)this.stun=Math.max(this.stun,major70?.077:.046)
   }
   reaction70=t.impact70?.clip
   if(volley70)t.flash=allow70?.62:flashBefore70
   if(major70)t.push.addScaledVector(direction70,spell?110:177)
   else if(!spell)t.push.addScaledVector(direction70,80)
  }
  if(return99){
   this.stun=Math.max(this.stun,.091)
   if(this.kick70)this.kick70.force=1.48
  }
  if(accent||!spell){
   const motor=navigator.getGamepads?.()?.[0]?.vibrationActuator
   motor?.playEffect?.('dual-rumble',{duration:accent?135:63,strongMagnitude:accent?.73:.26,weakMagnitude:.46})?.catch(()=>{})
  }
  if(!t.hp){
   this.fx.sound?.battle(false);this.fx.sound?.cue(foe?18:19,.72);this.outcome=foe?'won':'lost';this.lock=false;this.buffer=null
   this.fx.sound?.live?.hit(foe,kind,power,false,t)
   this.kick70=null;t.impact70=null
   this.start(t,'Fall');t.push.set(0,0,0);this.fx.burst(point,0xffd39b,62)
   return
  }
  const armor=a?.skill>=0||active(a,'armor')||a?.melee&&active(a,'buff',800013)
  // Don't re-enter the first pose on every pellet. A pulse may still
  // kick the upper body while the authored hit or armoured attack continues.
  const break95=terminal85||((big||kind===0)&&a?.t<.45&&a.name!=='R85h'&&(!a.name.startsWith('R85')||!spell||kind===0||power>=60))
  if(foe?open113||(!a||break95&&!armor)&&!active(a,'armor'):!armor){
   this.start(t,reaction70||( !foe&&big?'Stagger':(this.score.received+this.score.hits)%2?'Flinch':'FlinchR'))
   if(foe&&t.impact70?.time===0)t.impact70.full85=true
   t.delay=.30
  }
  this.fx.sound?.live?.hit(foe,kind,power,true,t)
 }
 stepAction(u,dt){
  const a=u.action,foe=u===this.e,t=foe?this.p:this.e
  if(!a)return
  if(a.tm){this.destined.step(u,dt);return}
  const prev=a.previous=a.t>0?a.t:-.0001
  const pivot=a.to!==undefined
  const tempo=pivot?(foe?1.84:a.name.endsWith('Big')?3.32:3.85):
    !foe&&a.melee?(a.name==='Heavy'?1.16:1.235):1
  a.age+=dt;a.t=a.name==='SlipB'?Math.min(a.clip.duration,slipTime113(a.age)):nextTime(a,dt*tempo)
  this.fx.sound?.live?.advance(+foe,a.name,prev,a.t,a)
  if(pivot&&!foe)return
  const gap=this.gap,to=bearing(u,t),aim=a.aim&&t.hp&&gap<3650
  let rate=a.t<.31?430:0,scale=a.scale
  for(const [type,start,len,,x,y,z] of a.clip.ev){
   if(a.t<start||a.t>=start+len)continue
   if(type==='rotate')rate=Math.max(rate,x)
   if(type==='reach'){
    const reach=rootAt(a.clip,start+len).x-rootAt(a.clip,start).x
    if(reach>5)scale=clamp((gap+z)/reach,x,Math.min(1.5,y))
   }
  }
  if(aim&&rate>0){
   u.yaw=turn(u.yaw,to,dt*rate*rad);a.dir=turn(a.dir,to,dt*rate*rad)
  }
  const delta=rootAt(a.clip,a.t).sub(rootAt(a.clip,prev)).multiplyScalar(scale).applyAxisAngle(axes,a.dir)
  if(aim){
   const dir=forward(to)
   const heavy82=this.p.action?.name==='Heavy'?this.p.action.t:0
   const air82=smooth(heavy82,.51,.887)*(1-smooth(heavy82,1.063,1.32))
   delta.addScaledVector(dir,-Math.max(0,delta.dot(dir)-Math.max(0,gap-(foe?(t.action?.name==='Heavy'?307:t.action?.melee?252:218):a.name==='Heavy'?319:251)-108*air82)))
  }
  this.move(u,delta)
 }
 resolve(u){
  const a=u.action,foe=u===this.e,t=foe?this.p:this.e
  if(a?.tm){this.destined.resolve(capsule);return}
  if(!a||!u.hp||(!a.melee&&a.skill<0))return
  if(!foe&&!a.skid104&&(a.name==='Light'&&a.t>=2.894288||a.name==='Chain'&&a.t>=3.786661)){
   this.fx.skid104.strike(this,+(a.name==='Chain'));a.skid104=true
  }
  let shape=null,now=null
  for(let i=0;i<a.clip.ev.length;i++){
   const event=a.clip.ev[i],[type,start,len,id,x,y,n,points]=event
   if(a.spent.has(i)||start>a.t+.06)continue
   if(type==='shot'&&!foe&&a.t>=start&&a.previous<start){
    a.spent.add(i);this.fx.fire(id,n,len,this,event)
   }
   if(type!=='sweep'||!t.hp||a.previous>=start+Math.max(.012,len))continue
   if(a.previous<start&&a.t>=start&&!foe)this.fx.sound?.cue(a.name==='Heavy'?8:7,a.name==='Heavy'?.84:.72,this,u.p)
   shape??=capsule(t);now??=new Map()
   let pt=null
   for(const [k,r] of points){
    let b=now.get(k)
    if(!b){b=u.rig.pin(k);now.set(k,b)}
    if(!pt&&a.t>=start)pt=shape(a.past.get(k)||b,b,r)
   }
   if(!pt)continue
   this.score.sweeps++
   a.spent.add(i)
   // Source skill 800083, terminal BANS_GSSweepCheck effect 80008304.
   const landing87=!foe&&a.name==='Storm'&&a.skill===2&&type==='sweep'&&id===0&&
    points.length===1&&points[0][0]==='root'&&Math.abs(points[0][1]-800.0)<.001&&
    Math.abs(start-19.9)<.0001&&Math.abs(len-0.35882378)<.0001
   const return99=!foe&&a.name==='Fly'&&id===800001&&Math.abs(start-5.833333)<.003&&Math.abs(len-.5)<.003
   this.hit(u,foe?({Rush:32,Hammer:47,Sweep:34}[a.name]):a.name==='Heavy'?98:a.name==='Chain'?36:44,pt,a.name,landing87||return99)
   if(u.action!==a||!t.hp)return
  }
  if(now)a.past=now
  else a.past.clear()
 }
 step(dt){
  this.time+=dt;if(this.outcome)this.endTime+=dt
  for(let k of ['noticeTime','rest','auto','shake'])this[k]=dec(this[k]||0,k==='shake'?dt*4:dt)
  this.sinceAttack+=dt
  for(let i=0;i<4;i++)this.cd[i]=dec(this.cd[i],dt)
  if(this.buffer&&(this.buffer.ttl-=dt)<0){this.buffer=null;if(this.charge107&&!this.charge107.active)this.end107('',true)}
  if(!(this.p.action?.skill>=0))this.mana=Math.min(100,this.mana+dt*2.5)
  if(!this.rest&&!this.p.action)this.stam=Math.min(100,this.stam+dt*22)
  if(this.stam<=1)this.winded=true
  if(this.stam>24)this.winded=false
  for(const u of [this.p,this.e]){
   u.delay=dec(u.delay,dt);u.hurt=dec(u.hurt,dt);u.flash=dec(u.flash,dt*6.4);u.inv=dec(u.inv,dt)
   u.lag=u.hurt?Math.max(u.lag,u.hp):mix(u.lag,u.hp,clamp(dt*5))
   if(Math.abs(u.push.x)>1||Math.abs(u.push.y)>1){this.move(u,u.push.clone().multiplyScalar(dt));u.push.multiplyScalar(Math.exp(-7.9*dt))}
   if(u.action){
    const end=u.action.clip.duration*(u===this.p&&u.action.to!==undefined?.69:1)
    if(u.action.t>=end-1.e-5)this.finish(u)
   }
  }
  this.player(dt);this.ai(dt)
  for(let u of [this.p,this.e])this.stepAction(u,dt)
  if(!this.outcome&&this.p.action?.name==='Heavy'){
   const time81=this.p.action.t
   if(time81>.51&&time81<1.32){
    const pull81=smooth(time81,.51,.887)*(1-smooth(time81,1.063,1.32))
    const free81=clamp(307+108*pull81-this.gap,0,384*dt)
    if(free81>0)this.move(this.p,forward(bearing(this.p,this.e)).multiplyScalar(-free81))
   }
  }
  if(this.fixed99){this.e.p.copy(this.fixed99);this.e.vel.set(0,0,0);this.e.push.set(0,0,0)}
  if(!this.outcome&&this.e.hp&&this.gap<182&&!this.p.action?.name.startsWith('Slip')){
   const shift=forward(bearing(this.p,this.e)).multiplyScalar(182-this.gap)
   if(!this.fixed99)this.move(this.e,shift.clone().multiplyScalar(.56));this.move(this.p,shift.multiplyScalar(this.fixed99?-1:-.44))
  }
  // Both poses must be evaluated for this simulation step before testing
  // the original contact sockets. Secondary motion runs once per display frame.
  this.e.rig.solve(this.e,this.time,dt)
  this.p.rig.walk127=this.lock&&this.e.hp>0&&(!this.input.sprint||this.winded)&&!this.input.down('KeyC')&&!this.input.down('ControlLeft')
  this.p.rig.locked=this.lock;this.p.rig.solve(this.p,this.time,dt,false,this.hallRig149(this.p))
  orbitStep63(this,dt)
  this.contact(dt)
  this.resolve(this.p);this.resolve(this.e)
  this.destined?.update(dt)
  this.fx.step(dt,this)
 }
 pose(dt){
  this.p.rig.update(this.p,this.time,dt)
  this.e.rig.update(this.e,this.time,dt)
  if(this.echo)this.echo.rig.update(this.echo,this.time,dt)
  if(!this.p.feet.ball_l)this.contact(dt)
 }
 contact(dt){
  const gapDt=Math.max(.0001,dt)
  for(let u of [this.p,this.e]){
   if(!u.hp)continue
   const foe=u===this.e,pins=foe?['foot_l_1','foot_r_1','foot_l_2','foot_r_2']:['ball_l','ball_r']
   const sink=u.sink||0,travel=u.vel.length()
   let target=0,first=false
   for(let slot=0;slot<pins.length;slot++){
    const pin=pins[slot],side=slot%2
    const joint=u.rig.pin(pin),heel=foe?joint.clone():u.rig.pin(pin.replace('ball','foot'))
    const toe=foe?joint.clone().addScaledVector(forward(u.yaw),22.8):joint.clone()
    const floor=this.ground.floor(toe.x,toe.y),groundA=this.ground.floor(heel.x,heel.y)
    const native=!!u.rig.avatar
    const elevation=toe.z+sink-floor-(foe?27.6:native?2.8:3.86),clearA=foe?elevation:heel.z+sink-groundA-(native?13.5:17.89)
    const f=u.feet[pin]??={contact:false,prev:null,last:null,cool:0,hold:0,depth:0,bearing:false}
    const snap=!f.prev
    first=first||snap
    const down=snap?0:(f.prev.z-toe.z-sink)/gapDt
    const lateral=snap?0:Math.hypot(f.prev.x-toe.x,f.prev.y-toe.y)/gapDt
    // A fast passing shoe can put the toe within the loose powder band
    // long before reaching the real landing. Evaluate the lower of heel
    // and ball and the speed of that contact patch, on both sides.
    const walk114=!foe&&!u.action
    const low114=Math.min(elevation,clearA)
    const descending114=snap?0:((f.low114??low114)-low114)/gapDt
    const vHeel114=f.ankle114?Math.hypot(heel.x-f.ankle114.x,heel.y-f.ankle114.y)/gapDt:lateral
    const across114=clearA<elevation?vHeel114:lateral
    const stable114=across114<=Math.max(107,travel*.88)*(f.bearing?1.21:1)
    const support114=walk114&&!snap?
     low114>-28&&low114<(f.bearing?2.9:1.65)&&Math.max(elevation,clearA)<16.5&&stable114&&(low114<.12||descending114>=-55):
     elevation<(foe?5.2:4.7)&&elevation>-28&&(down>=-45||snap)
    // Each pair is (time from maximum root-relative foot reach to
    // authored marker / loop length, phase until opposite marker).
    // The target rig contributes the *observed* peak and actual contact.
    const advancing114=walk114&&!snap&&travel>1
    let trigger114=true
    if(advancing114){
     const sync=this.sync114??=[0.049398251,0.530918690,0.080316941,0.469081310,0.033792851,0.504225873,0.038018724,0.495774127,0.039642822,0.513319559,0.052962381,0.486680441,0.034572570,0.505378471,0.010539276,0.494621529]
     const key=side*2+(u.rig.locked?4:0)+(travel>253?8:0)
     const reach=((heel.x-u.p.x)*u.vel.x+(heel.y-u.p.y)*u.vel.y)/travel
     if(reach<=0){
      f.reach114=0;f.spent114=false
     }else if(reach>(f.reach114||0)&&!f.spent114){
      f.reach114=reach;f.apex114=u.rig.phase
     }
     const age=(1+u.rig.phase-(f.apex114??u.rig.phase))%1
     const lag=sync[key]
     trigger114=reach>0&&!f.spent114&&age>=lag&&age<lag+sync[key+1]
     if(trigger114&&support114&&this.notifyFoot114)
      trigger114=!!this.notifyFoot114(side,u.rig.phase,travel,this.time)
    }else{f.reach114=0;f.spent114=false}
    // One continuous loaded shoe, even when the speed test sees a short turn.
    // Preserve the original sync trigger, launch events and lift checks.
    const prevRush128=f.afterRush128||0
    f.afterRush128=!advancing114?0:travel>253?.12:Math.max(0,prevRush128-dt)
    const bridge128=advancing114&&travel<=253&&f.afterRush128>0&&f.bearing&&f.spent114&&!f.bridge128&&
     !trigger114&&!stable114&&f.low114<=.12&&low114> -28&&low114<=.12&&descending114>=-55&&
     Math.max(elevation,clearA)<1.65&&Math.max(lateral,vHeel114)*gapDt<=3&&
     (1+u.rig.phase-f.phase128)%1<=.04
    const lostLock129=f.lock129===true&&!u.rig.locked
    f.lock129=!!u.rig.locked
    const keep129=lostLock129&&advancing114&&travel<130&&f.contact&&f.bearing&&f.hold>.12&&f.depth>.1&&
     !trigger114&&!stable114&&!f.bridge128&&!f.spent114&&f.low114<=.12&&low114> -28&&low114<=.12&&descending114>=-55&&
     elevation<=clearA&&clearA<=.12&&lateral*gapDt<=3&&vHeel114*gapDt<=4&&(1+u.rig.phase-f.phase128)%1<=.04
    f.phase128=u.rig.phase;f.bridge128=!!(bridge128||keep129)
    const planted=keep129||bridge128||support114&&(trigger114||f.bearing)
    f.low114=low114;f.ankle114=heel
    const gap=f.last?Math.hypot(f.last.x-toe.x,f.last.y-toe.y):1e5
    const skid=!!u.action?.name?.startsWith('Slip')&&gap>22,hard=down>175
    const replant=gap>(foe?72:78)&&lateral<(foe?133:115)
    f.cool=Math.max(0,f.cool-dt)
    f.a=heel.clone();f.a.z=groundA
    f.b=toe.clone();f.b.z=floor
    f.gain=clamp(1-Math.max(0,elevation-3)/40)
    const fresh=!keep129&&!bridge128&&(snap||!f.contact||skid||replant||f.wait114)&&planted&&trigger114&&(!walk114||advancing114||snap)&&f.cool<=0&&(snap||gap>13)
    const pose85=foe?null:bootPose85(u.rig,pin,sink)
    const span=f.bearing?Math.max(Math.hypot(toe.x-f.toe.x,toe.y-f.toe.y),foe?0:Math.hypot(heel.x-f.heel.x,heel.y-f.heel.y)):0
    const bearing=planted&&Math.min(elevation,clearA)<4.75
    const carry=bearing&&f.bearing&&span<24
    const speed=Math.hypot(lateral,down)
    let stepDepth=0
    const signal=(lift,record)=>{
     const a=record.heel.clone(),b=record.toe.clone(),point=b.clone().lerp(a,.43)
     point.z=b.z
     if(this.fx.snow75){
      this.fx.snow75({actor:u,pin,side,foe,heel:a,toe:b,point,velocity:u.vel.clone(),speed,down,
       depth:record.depth,layer:record.layer,skid,hard,lift,time:this.time})
     }else if(!lift||!foe&&travel>75)this.fx.puff(lift?b:point,travel>315||hard||skid,u.vel,foe,lift?record.depth:undefined)
    }
    if(!bearing){f.bearing=false;f.hold=0;f.depth=0;f.wait114=false}
    if(bearing&&(fresh||carry||!f.bearing)){
     let depth=carry?f.depth:0,layer=carry?f.layer:0
     if(!carry)f.hold=0
     if(!foe||fresh||!carry||f.hold<.081||span>.72||Math.abs(elevation-f.clearB)>.45||Math.abs(clearA-f.clearA)>.45){
      const count=carry?Math.min(8,Math.max(1,Math.ceil(span/3))):1
      const frame={velocity:speed,dt,layer:0,from85:f.pose85||pose85,to85:pose85}
      for(let n=1;n<=count;n++){
       const t=n/count
       const a=n===count?heel:f.heel.clone().lerp(heel,t)
       const b=n===count?toe:f.toe.clone().lerp(toe,t)
       frame.blend85=t
       frame.heel=n===count?clearA:mix(f.clearA,clearA,t)
       frame.ball=n===count?elevation:mix(f.clearB,elevation,t)
       depth=this.ground.press75(a,b,foe,side,frame);layer=frame.layer
      }
     }
     f.depth=depth;f.layer=layer;f.hold+=dt;f.heel=heel;f.toe=toe
     f.bearing=true;f.clearA=clearA;f.clearB=elevation
     target=Math.max(target,depth*(foe?.52:.77))
     if(fresh){
      f.wait114=advancing114&&depth<=.1;f.spent114=advancing114&&depth>.1
      stepDepth=depth
      if(!snap&&depth>.1){
       if(!foe&&(!f.contact||replant)&&!skid&&(travel>25||hard))this.fx.sound?.snowStep(travel)
      }else if(!snap&&!f.contact&&!skid&&(lateral>55||hard||travel>75))this.fx.sound?.cue(2,foe?.51:.64,this,toe)
      if(depth>.1){
       f.last=f.b.clone();f.cool=skid?.042:foe?.12:.095
       if(!snap){
        if(!foe){this.score.tracks++;if(layer===2)this.score.upper++}
        if(lateral>62||hard||skid||travel>75){
         f.loaded={depth,layer,heel:(foe?f.a:heel).clone(),toe:(foe?f.b:toe).clone()}
         if(walk114){
          // The original two scuff tables consume the 57% point. Shift
          // their inputs together to preserve the toe direction, but emit
          // at the end actually in contact. No second burst on release.
          const h=heel.clone(),b=toe.clone()
          const offset114=clamp((clearA-elevation)*.061,-.38,.30)
          const shift114=toe.clone().sub(heel).multiplyScalar(offset114)
          h.add(shift114);b.add(shift114)
          h.z=b.z=this.ground.floor(mix(h.x,b.x,.57),mix(h.y,b.y,.57))
          signal(false,{heel:h,toe:b,depth,layer})
         }else signal(false,f.loaded)
        }
       }
      }
     }
     if(f.loaded&&depth>f.loaded.depth)f.loaded={depth,layer,heel:(foe?f.a:heel).clone(),toe:(foe?f.b:toe).clone()}
    }else if(bearing&&!carry)f.bearing=false
    if(walk114?(!bearing&&(low114>3.4||!stable114)):elevation>7.5){
     if(!walk114&&f.contact&&f.loaded&&down<0)signal(true,f.loaded)
     f.contact=false;f.loaded=null
    }else if(planted)f.contact=true
    f.pose85=pose85
    f.prev=joint.clone();f.prev.z+=sink
    if(__TEST__&&window.review?.contactLog){
     window.review.contactLog({time:this.time,foot:pin,ground:floor,height:elevation,x:toe.x,y:toe.y,lateral,down,planted,depth:stepDepth>.1?1:0,pressure:f.depth,sink})
    }
   }
   target=Math.min(5.1,target)
   u.sink=first?target:mix(sink,target,clamp(dt*(target>sink?16:10)))
  }
  this.ground.commit75(this.p.p,this.e.hp?this.e.p:null)
 }
}

// A secondary actor lives entirely on its owner's montage clock. It has
// independent bones, drape, hair, optical history and trajectory.
function visible63(intervals,t){
 for(const [start,end] of intervals){
  if(t<start||t>=end)continue
  const u=clamp((t-start)/.2)
  return 1-u*u*(3-2*u)-.0017978588*u*u*(u-1)>.035
 }
 return true
}
function orbitStep63(c,dt){
 const {p,e}=c,a=p.action,rig=p.rig.orbit,table=p.rig.castClock.orbit
 const active=a?.name==='Storm'&&p.hp>0
 const origin=table.spawn+table.delay,t=active?a.t-origin:-1
 // During the crossing a concealed model is briefly parked below grade.
 p.rig.body.visible=!active||(visible63(table.fadesA,a.t)&&p.rig.pin('pelvis').z>=p.p.z-91)
 if(t<0||t+table.delay>=table.span){
  c.echo=null
  rig.body.visible=false
  return
 }
 let u=c.echo
 const fresh=!u||u.owner!==a||u.action.t>t+.001
 if(fresh){
  const clip=rig.clips.Orbit52
  c.echo=u={owner:a,rig,p:p.p.clone(),base:p.p.clone(),yaw:p.yaw,
    hp:p.hp,max:p.max,vel:v(),push:v(),feet:{},flash:0,hurt:0,sink:0,
    action:{name:'Orbit52',skill:2,t:0,age:0,clip}}
  rig.resetSecondary=true
 }
 const act=u.action,prev=act.previous=fresh?-.001:act.t
 act.t=t;act.age+=dt
 for(const [start,end,speed] of table.turnsB){
  if(t<start||t>=end)continue
  const aim=e.hp?e.rig.pin('pelvis').sub(u.base):forward(p.yaw)
  u.yaw=turn(u.yaw,Math.atan2(aim.y,aim.x),dt*speed*rad)
 }
 const delta=rootAt(act.clip,t).sub(rootAt(act.clip,Math.max(0,prev)))
 delta.z=0
 u.base.add(delta.applyAxisAngle(axes,u.yaw))
 const mount=smooth(t,4.595,5.24)
 u.p.copy(u.base).addScaledVector(rig.lensAt(a.t,6).applyAxisAngle(axes,p.yaw),mount)
 rig.solve(u,c.time,dt,fresh,c.hallRig149?.(u)??e.rig)
 rig.body.visible=visible63(table.fadesB,t)
 for(const event of act.clip.ev){
  const [type,start,len,id]=event
  if(type==='shot'&&id===80000005&&prev<start&&t>=start){
   const shifted=event.slice()
   shifted[1]=origin+start
   c.fx.fire(id,1,len,c,shifted,u)
  }
 }
}
