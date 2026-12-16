import {angle,clamp,v,forward,mix,damp} from './loader.js'
import {rootAt} from './rig.js'

const skills=['Eye','Fly','Storm','Ray'], mp=[19,23,42,32], delays=[4.8,7.5,18,14]
const moveKeys=['KeyW','KeyS','KeyA','KeyD']
const cancel={Light:3.1,Heavy:2.5,Chain:4.1,Eye:1.58,Fly:6.44,Storm:9.56,Ray:7.63,
 Flinch:.59,FlinchR:.59,Stagger:.79,SlipL:1.27,SlipR:.97,SlipB:1.27,Block:.72,Riposte:.82}
const axes=v(0,0,1)
const turn=(a,b,max)=>angle(a+clamp(angle(b-a),-max,max))
const bearing=(a,b)=>Math.atan2(b.p.y-a.p.y,b.p.x-a.p.x)
const active=(a,type,id)=>a&&a.clip.ev.some(([p,t,d,k])=>p===type&&a.t>=t&&a.t<t+d&&(id===undefined||k===id))
const dec=(n,dt)=>Math.max(0,n-dt)
function unit(rig,x,y,yaw,floor){
 const hp=rig.foe?640:240
 return {rig,p:v(x,y,floor(x,y)),yaw,max:hp,hp,lag:hp,vel:v(),push:v(),action:null,inv:0,delay:0,flash:0,hurt:0,feet:{},cycle:0}
}
function nextTime(a,dt){
 let t=a.t
 for(let step=0;step<24&&dt>1e-7&&t<a.clip.duration;step++){
  let edge=a.clip.duration,rate=1
  for(let [type,start,len,id,val] of a.clip.ev)if(type==='rate'){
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
  this.rigs=rigs;this.ground=ground;this.fx=fx;this.input=input;this.round=0;this.reset()
 }
 reset(){
  this.round++;this.rested=false;this.time=0;this.alert=false;this.lock=false;this.outcome='';this.endTime=0;this.intro=true
  this.hpTonic=2;this.mana=100;this.stam=100;this.rest=0;this.stun=0;this.shake=0
  this.cd=[0,0,0,0];this.buffer=null;this.notice='';this.noticeTime=0;this.sinceAttack=20
  this.p=unit(this.rigs[0],-544,-824,0,this.ground.floor);this.e=unit(this.rigs[1],403,-148,0,this.ground.floor)
  this.e.yaw=bearing(this.e,this.p)
  this.score={hits:0,received:0,parry:0,dodge:0,skills:[0,0,0,0],tracks:0,upper:0,light:0,heavy:0,heal:0}
  this.ground.reset();this.fx.reset();this.input.reset()
  for(let u of [this.p,this.e]){u.rig.phase=0;u.rig.update(u,0,0,true)}
 }
 get gap(){return this.p.p.distanceTo(this.e.p)}
 get aim(){return this.e.hp>0&&this.p.hp>0&&(this.lock||this.p.action?.skill>=0||this.auto>0)}
 note(str,d=1.3){this.notice=str;this.noticeTime=d}
 toggleLock(){
  if(this.e.hp<=0||this.p.hp<=0)return
  if(this.gap>3600){this.note('目标太远');return}
  this.lock=!this.lock;this.input.portrait=false;this.intro=false
 }
 awaken(){if(!this.alert&&!this.outcome){this.alert=true;this.e.delay=.58}}
 bufferAction(name){
  const p=this.p
  if(!p.hp)return
  if(name==='Heal'){
   if(!this.hpTonic){this.note('灵露已尽');return}
   if(p.hp>=p.max&&this.mana>=100){this.note('气血与法力已满');return}
   this.hpTonic--;p.hp=Math.min(p.max,p.hp+96);this.mana=Math.min(100,this.mana+22)
   this.score.heal++;this.fx.burst(p.p.clone().add(v(0,0,215)),0x8be2bf,50);this.note('回元');return
  }
  if(this.outcome==='won'&&!/^Slip/.test(name))return
  let idx=skills.indexOf(name)
  if(idx>=0&&this.cd[idx]>0){this.note('法术尚未冷却');return}
  if(idx>=0&&this.mana<mp[idx]){this.note('法力不足');return}
  if(p.action&&p.action.t<(cancel[p.action.name]||p.action.clip.duration)-.8&&!['Dodge','Block'].includes(name)){
   this.note('收势后可再出招',.65)
  }
  this.buffer={name,ttl:name==='Dodge'?.36:.74};this.input.portrait=false;this.intro=false
 }
 start(u,name){
  const foe=u===this.e,other=foe?this.p:this.e,gap=this.gap,skill=skills.indexOf(name)
  const melee=['Light','Heavy','Chain','Hammer','Sweep','Rush'].includes(name)
  let scale=1
  if(name==='Heavy')scale=clamp((gap-180)/2210,.15,1)
  if(name==='Light'||name==='Chain')scale=clamp((gap-175)/780,.3,1)
  if(name==='Fly')scale=.32
  if(name==='Storm')scale=.29
  if(name==='Block')scale=.24
  if(name==='Fall')scale=.52
  if(name.startsWith('Flinch')||name==='Stagger')scale=.25
  const aim=(melee||skill>=0)&&other.hp>0&&gap<3500
  u.vel.set(0,0,0)
  const dir=aim?bearing(u,other):u.yaw
  u.action={name,skill,melee,t:0,age:0,scale,dir,aim,spent:new Set(),clip:u.rig.clips[name]}
  if(!foe&&aim){
   this.awaken();this.sinceAttack=0;this.auto=skill>=0?.45:.72
  }
 }
 move(u,d){
  const p=u.p,x0=p.x
  p.add(d);p.x=clamp(p.x,-915,6970)
  for(const [l,r,w] of [[536,2090,595],[3110,3960,605],[5800,6810,545],[6810,7300,245]]){
   if(p.x>l&&p.x<r&&Math.abs(p.y)>w){
    if(x0<=l)p.x=l
    else if(x0>=r)p.x=r
    else p.y=clamp(p.y,-w,w)
   }
  }
  let hw=p.x<=536?2300:p.x<=3960?1335:1580
  p.y=clamp(p.y,-hw,hw);p.z=this.ground.floor(p.x,p.y)
 }
 walk(u,dir,speed,dt,face){
  const before=u.p.clone()
  if(face!==undefined)u.yaw=turn(u.yaw,face,dt*(u===this.e?4.2:6.9))
  u.vel.lerp(dir.clone().multiplyScalar(speed),damp(speed?11:16,dt))
  this.move(u,u.vel.clone().multiplyScalar(dt))
  u.vel.subVectors(u.p,before).multiplyScalar(1/dt);u.vel.z=0
 }
 player(dt){
  const {p,e,input}=this,a=p.action
  if(!p.hp)return
  const dir=input.direction(),moving=dir.lengthSq()>.01
  if(moving)this.intro=false
  if(input.down('Mouse0')&&!this.buffer&&e.hp&&(!a||a.t>(cancel[a.name]||9)-.2))this.buffer={name:'Light',ttl:.33}
  const queued=this.buffer?.name
  const canCancel=a&&(a.t>=cancel[a.name]||(queued==='Dodge'&&a.melee&&a.age>.45))
  if(a&&canCancel&&(moving||queued))p.action=null
  if(!p.action&&queued){
   this.buffer=null
   let name=queued
   if(name==='Light'&&this.lastSwing==='Light'&&this.sinceAttack<5.7)name='Chain'
   const idx=skills.indexOf(name)
   const cost={Dodge:18,Light:19,Chain:24,Heavy:32,Block:8}[name]||0
   if(this.stam<cost){this.note('气力不足',.8);return}
   if(idx>=0){
    if(this.mana<mp[idx]||this.cd[idx]>0)return
    this.mana-=mp[idx];this.cd[idx]=delays[idx]
   }
   if(cost){this.stam-=cost;this.rest=.76}
   if(name==='Dodge'){
    const towards=moving?Math.atan2(dir.y,dir.x):p.yaw+Math.PI
    const side=angle(towards-p.yaw)
    name=side<-.45&&side>-2.4?'SlipL':side>.45&&side<2.4?'SlipR':'SlipB'
    this.start(p,name)
    p.action.dir=towards-(name==='SlipB'?Math.PI:name==='SlipL'?-1.65:.98)
    if(name==='SlipB'&&Math.abs(side)<.45)p.yaw=angle(towards+Math.PI)
   }else{
    if(['Light','Chain','Heavy'].includes(name))this.lastSwing=name
    this.start(p,name)
   }
  }
  if(!p.action){
   const sprint=input.sprint&&this.stam>1&&moving
   let speed=moving?(sprint?512:input.down('KeyC')?116:225):0
   if(sprint){this.stam=Math.max(0,this.stam-dt*7);this.rest=.4}
   this.walk(p,dir,speed,dt,this.lock&&!sprint?bearing(p,e):moving?Math.atan2(dir.y,dir.x):undefined)
  }
 }
 ai(dt){
  const {e,p,gap}=this
  if(!e.hp||e.action||!p.hp)return
  if(gap<950)this.awaken()
  if(!this.alert)return
  const dir=p.p.clone().sub(e.p);dir.z=0;dir.normalize()
  const enter=[652,438,560][e.cycle%3],yaw=bearing(e,p)
  if(gap>enter||e.delay>0||Math.abs(angle(yaw-e.yaw))>.65)
   this.walk(e,dir,gap>enter?Math.min(248,147+gap*.084):0,dt,yaw)
  else this.start(e,['Rush','Hammer','Sweep'][e.cycle++%3])
 }
 hit(u,power,point,kind){
  const {e,p}=this,foe=u===p,t=foe?e:p
  if(this.outcome||!u.hp||!t.hp||t.inv>0)return
  let a=t.action
  if(!foe&&a?.name==='Block'&&a.t<.69){
   this.start(p,'Riposte');this.start(e,'FlinchR');p.inv=1.02;e.delay=.75
   this.score.parry++;this.note('格挡');this.fx.burst(point,0xffc149,68);this.shake=.85;this.stun=.07
   return
  }
  if(!foe&&a?.name.startsWith('Slip')&&active(a,'buff',800013)){
   if(!a.evaded){this.score.dodge++;a.evaded=true;this.note('闪身');this.fx.burst(point,0xc0e3ff,36)}
   return
  }
  const shield=!foe&&(active(a,'armor')||a?.skill>=0&&active(a,'buff',800013))
  power=shield?Math.round(power*.24):power
  t.hp=Math.max(0,t.hp-power);t.hurt=.43;t.flash=1
  if(foe){
   this.score.hits++
   if(typeof kind==='number')this.score.skills[kind]++
   if(typeof kind!=='number')this.mana=Math.min(100,this.mana+3.3)
   if(kind==='Heavy')this.score.heavy++
   if(kind==='Light'||kind==='Chain')this.score.light++
  }else{this.score.received++;t.inv=1.14;this.input.portrait=false}
  this.fx.impact(point,power,foe,kind)
  this.shake=Math.max(this.shake,power>50?.91:.38);this.stun=Math.max(this.stun,power>50?.052:power>26?.025:.004)
  if(!t.hp){
   this.outcome=foe?'won':'lost';this.lock=false;this.buffer=null
   this.start(t,'Fall');t.push.set(0,0,0);this.fx.burst(point,0xffd39b,62)
   return
  }
  const armor=shield||active(a,'armor')||(foe&&a?.melee)
  if(!armor&&power>=26&&!a?.name.startsWith('Flinch')){
   this.start(t,!foe&&power>=44?'Stagger':this.score.hits%2?'Flinch':'FlinchR')
   t.delay=.34
  }
  t.push.addScaledVector(forward(bearing(u,t)),kind==='Heavy'||kind==='Hammer'||kind===2?168:66)
 }
 stepAction(u,dt){
  const a=u.action,foe=u===this.e,t=foe?this.p:this.e
  if(!a)return
  const prev=a.t
  a.age+=dt;a.t=nextTime(a,dt)
  const gap=this.gap,to=bearing(u,t)
  if(a.aim&&t.hp){
   const rate=a.t<.38?7:a.skill>=0?3:foe?1.8:1.4
   u.yaw=turn(u.yaw,to,dt*rate);a.dir=turn(a.dir,to,dt*rate)
  }
  let delta=rootAt(a.clip,a.t).sub(rootAt(a.clip,prev)).multiplyScalar(a.scale).applyAxisAngle(axes,a.dir)
  if(a.aim&&t.hp){
   let dir=forward(to);delta.addScaledVector(dir,-Math.max(0,delta.dot(dir)-Math.max(0,gap-211)))
  }
  this.move(u,delta)
  for(let i=0;i<a.clip.ev.length;i++){
   const [type,start,len,id,x,y,n]=a.clip.ev[i]
   if(a.spent.has(i)||start>a.t||start+Math.max(.02,len)<prev)continue
   if(type==='sweep'&&t.hp&&(a.melee||a.skill>=0)){
    const reach=foe?({Rush:560,Hammer:484,Sweep:565}[a.name]):a.name==='Heavy'?645:558
    if(this.gap<=reach&&Math.abs(angle(to-u.yaw))<1.62&&Math.abs(t.p.z-u.p.z)<288){
     a.spent.add(i)
     const pt=t.p.clone().add(v(0,0,foe?185:175)).addScaledVector(forward(to),-56)
     this.hit(u,foe?({Rush:32,Hammer:47,Sweep:34}[a.name]):a.name==='Heavy'?98:a.name==='Chain'?36:44,pt,a.name)
     if(u.action!==a)break
    }
   }
   if(type==='shot'&&!foe){
    a.spent.add(i);this.fx.fire(id,n,len,this)
   }
  }
  if(a.t>=a.clip.duration-1e-5&&u.action===a&&u.hp){
   u.action=null;if(foe)u.delay=a.melee?.83:.28
  }
 }
 step(dt){
  if(this.stun>0){this.stun=dec(this.stun,dt);return}
  this.time+=dt;if(this.outcome)this.endTime+=dt
  for(let k of ['noticeTime','rest','auto','shake'])this[k]=dec(this[k]||0,k==='shake'?dt*4:dt)
  this.sinceAttack+=dt
  for(let i=0;i<4;i++)this.cd[i]=dec(this.cd[i],dt)
  if(this.buffer&&(this.buffer.ttl-=dt)<0)this.buffer=null
  if(!(this.p.action?.skill>=0))this.mana=Math.min(100,this.mana+dt*2.5)
  if(!this.rest&&!this.p.action)this.stam=Math.min(100,this.stam+dt*22)
  for(const u of [this.p,this.e]){
   u.delay=dec(u.delay,dt);u.hurt=dec(u.hurt,dt);u.flash=dec(u.flash,dt*6.8);u.inv=dec(u.inv,dt)
   u.lag=u.hurt?Math.max(u.lag,u.hp):mix(u.lag,u.hp,damp(6,dt))
   this.move(u,u.push.clone().multiplyScalar(dt));u.push.multiplyScalar(Math.exp(-8*dt))
  }
  this.player(dt);this.ai(dt)
  for(let u of [this.p,this.e])this.stepAction(u,dt)
  if(!this.outcome&&this.gap<205){
   let d=forward(bearing(this.p,this.e)).multiplyScalar((205-this.gap)*.5)
   this.move(this.e,d);this.move(this.p,d.negate())
  }
  this.fx.step(dt,this)
 }
 pose(dt){
  for(let u of [this.p,this.e]){
   u.rig.update(u,this.time,dt)
   if(!u.hp)continue
   const foe=u===this.e
   for(let pin of foe?['foot_l_1','foot_l_2','foot_r_1','foot_r_2']:['ball_l','ball_r']){
    const toe=u.rig.pin(pin),h=toe.z-this.ground.floor(toe.x,toe.y)-(foe?27.6:2.25)
    let f=u.feet[pin]??={contact:false,last:null,time:-1}
    const heel=foe?toe.clone().addScaledVector(forward(u.yaw),-22.8):u.rig.pin(pin.replace('ball','foot'))
    const floor=this.ground.floor(toe.x,toe.y)
    const down=f.prev?(f.prev-toe.z)/Math.max(.001,dt):0
    f.prev=toe.z
    f.a=heel.clone();f.a.z=this.ground.floor(heel.x,heel.y)
    f.b=toe.clone();f.b.z=floor;f.gain=clamp(1-Math.max(0,h-3)/40)
    if(h>7.5)f.contact=false
    const slide=u.action?.name?.startsWith('Slip')
    const gap=f.last?f.last.distanceTo(toe):1e5
    if(h<(foe?5.2:4.7)&&h>-28&&down>=-45&&(!f.contact||gap>(slide?22:foe?72:78))&&gap>13&&this.time-f.time>(slide?.042:foe?.12:.095)){
     const mid=toe.clone().lerp(heel,.43);mid.z=floor
     if(this.ground.stamp(heel,toe,foe,foe?6.45:down>175?7.6:slide?4.2:6.25)){
      if(!foe){this.score.tracks++;if(mid.x>1800)this.score.upper++}
      if(this.time>.2&&(u.vel.length()>50||u.action))this.fx.puff(mid,u.vel.length()>315||down>175||slide,u.vel,foe)
     }
     f.last=toe;f.time=this.time;f.contact=true
    }
   }
  }
 }
}
