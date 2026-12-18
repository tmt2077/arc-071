import {sweepClock} from './shaft.js'
import {angle,clamp,v,forward,mix,damp} from './loader.js'
import {capsule} from './contact.js'
import {rootAt,rootYaw} from './rig.js'

const skills=['Eye','Fly','Storm','Ray'], mp=[19,23,42,32], delays=[4.8,7.5,18,14]
const moveKeys=['KeyW','KeyS','KeyA','KeyD']
const cancel={Light:3.1,Heavy:2.5,Chain:4.1,Eye:1.58,Fly:6.44,Storm:9.56,Ray:7.63,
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
  this.hpTonic=2;this.mana=100;this.stam=100;this.rest=0;this.winded=false;this.auto=0;this.lastSwing=null;this.stun=0;this.shake=0
  this.cd=[0,0,0,0];this.buffer=null;this.notice='';this.noticeTime=0;this.sinceAttack=20
  this.p=unit(this.rigs[0],-544,-824,0,this.ground.floor);this.e=unit(this.rigs[1],403,-148,0,this.ground.floor)
  this.e.yaw=bearing(this.e,this.p)
  this.score={hits:0,received:0,parry:0,dodge:0,skills:[0,0,0,0],tracks:0,upper:0,light:0,heavy:0,heal:0,turns:0,sweeps:0}
  this.ground.reset();this.fx.reset();this.fx.sound?.reset();this.input.reset()
  for(let u of [this.p,this.e]){u.rig.phase=0;u.rig.update(u,0,0,true)}
 }
 get gap(){return Math.hypot(this.p.p.x-this.e.p.x,this.p.p.y-this.e.p.y)}
 get aim(){return this.e.hp>0&&this.p.hp>0&&(this.lock||this.p.action?.skill>=0||this.auto>0)}
 note(str,d=1.3){this.notice=str;this.noticeTime=d}
 toggleLock(){
  if(this.e.hp<=0||this.p.hp<=0)return
  if(this.gap>3600){this.note('目标太远');return}
  this.lock=!this.lock;this.input.portrait=false;this.intro=false
 }
 awaken(){if(!this.alert&&!this.outcome){this.alert=true;this.e.delay=.58;this.fx.sound?.battle(true)}}
 bufferAction(name){
  const p=this.p
  if(!p.hp)return
  if(name==='Heal'){
   if(!this.hpTonic){this.note('灵露已尽');return}
   if(p.hp>=p.max&&this.mana>=100){this.note('气血与法力已满');return}
   this.hpTonic--;p.hp=Math.min(p.max,p.hp+96);this.mana=Math.min(100,this.mana+22)
   this.score.heal++;this.fx.sound?.cue(20,.6);this.fx.burst(p.p.clone().add(v(0,0,215)),0x8be2bf,50);this.note('回元');return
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
  if(u.action)this.fx.sound?.original?.interrupt(u.action)
  const foe=u===this.e,other=foe?this.p:this.e,gap=this.gap,skill=skills.indexOf(name)
  const melee=['Light','Heavy','Chain','Hammer','Sweep','Rush'].includes(name)
  let scale=1
  if(name==='Heavy')scale=clamp((gap-180)/2210,.15,1)
  if(name==='Light'||name==='Chain')scale=clamp((gap-175)/780,.3,1)
  if(name.startsWith('Slip'))scale=.91
  if(name==='Fall')scale=.62
  if(name.startsWith('Flinch')||name==='Stagger')scale=foe?.21:.40
  const aim=(melee||skill>=0)&&other.hp>0&&gap<3500
  u.vel.set(0,0,0)
  const dir=aim?bearing(u,other):u.yaw
  u.action={name,skill,melee,t:0,age:0,scale,dir,aim,spent:new Set(),clip:u.rig.clips[name],past:new Map()}
  if(skill>=0)this.fx.sound?.cue(10+skill,.76)
  else if(name.startsWith('Slip'))this.fx.sound?.cue(6,.72)
  else if(foe&&melee){this.fx.sound?.cue(9,.65,this,u.p);this.fx.sound?.cue(30,.88,this,u.p)}
  else if(melee)this.fx.sound?.cue(name==='Heavy'?8:7,name==='Heavy'?.83:.56)
  if(aim&&(foe||this.lock||skill>=0))u.yaw=turn(u.yaw,dir,13*rad)
  if(!foe&&aim){
   this.awaken();this.sinceAttack=0;this.auto=this.input.mouse&&!this.lock?0:1.7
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
  if(a.to!==undefined)u.yaw=a.to
  else if(a.melee||a.skill>=0||a.name.startsWith('Slip'))u.yaw=angle(u.yaw+rootYaw(a.clip,a.t))
  if(u===this.e)u.delay=a.to!==undefined?.09:a.melee?.83:.26
  u.action=null
 }
 walk(u,dir,speed,dt,face,aim=false){
  const before=u.p.clone(),enemy=u===this.e
  if(face!==undefined)u.yaw=turn(u.yaw,face,dt*(enemy?240:aim?525:810)*rad)
  const diff=dir.clone().multiplyScalar(speed).sub(u.vel)
  const stop=speed<=.01,reverse=!stop&&u.vel.dot(dir)<0
  const maxStep=(enemy?(stop?1470:880):stop?5600:reverse?6100:speed>500?3810:3290)*dt
  u.vel.add(diff.clampLength(0,maxStep))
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
  const canCancel=a&&(a.t>=cancel[a.name]||a.name.startsWith('Slip')&&a.t>.58&&!active(a,'buff',800013))
  const evade=queued==='Dodge'&&a&&(a.melee||a.skill>=0)&&a.t>.30&&!(a.name==='Storm'&&a.t>1.1&&a.t<8.6)
  if(a&&(canCancel&&(moving||queued)||a.to!==undefined&&queued||evade)){this.fx.sound?.original?.interrupt(a);this.finish(p)}
  if(!p.action&&queued){
   this.buffer=null
   let name=queued
   if(name==='Light'&&this.lastSwing==='Light'&&this.sinceAttack<5.3)name='Chain'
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
    name=Math.cos(side)<-.55?'SlipB':Math.sin(side)<-.03?'SlipL':'SlipR'
    this.start(p,name)
    const clip=p.action.clip,offset=rootAt(clip,clip.duration).sub(rootAt(clip,0))
    p.action.dir=angle(towards-Math.atan2(offset.y,offset.x))
   }else{
    if(['Light','Chain','Heavy'].includes(name))this.lastSwing=name
    this.start(p,name)
   }
  }
  if(!p.action||p.action.to!==undefined){
   const sprint=input.sprint&&!this.winded&&moving
   const aim=this.lock&&e.hp>0&&!sprint
   const yaw=aim?bearing(p,e):moving?Math.atan2(dir.y,dir.x):undefined
   const diff=yaw===undefined?0:angle(yaw-p.yaw)
   if(!p.action&&!aim&&Math.abs(diff)>73*rad&&p.vel.length()<60)this.pivot(p,yaw,diff)
   const pivot=p.action?.to!==undefined
   if(pivot&&moving&&Math.abs(angle(yaw-p.action.to))<55*rad)p.action.to=yaw
   const speed=moving?(sprint?744:input.down('KeyC')||input.down('ControlLeft')?116:aim?278:416):0
   this.walk(p,dir,speed,dt,pivot?undefined:yaw,aim)
   if(sprint&&p.vel.length()>255){
    this.stam=Math.max(0,this.stam-dt*(this.alert&&e.hp?9.2:2.2));this.rest=.76
   }
  }
 }
 ai(dt){
  const {e,p,gap}=this
  if(!e.hp||e.action||!p.hp)return
  if(gap<950)this.awaken()
  if(!this.alert)return
  const dir=p.p.clone().sub(e.p);dir.z=0;dir.normalize()
  const enter=e.cycle===0?652:e.cycle%3===1?438:560,yaw=bearing(e,p),diff=angle(yaw-e.yaw)
  if(Math.abs(diff)>98*rad&&e.vel.length()<65){this.pivot(e,yaw,diff);return}
  if(gap>enter||e.delay>0||Math.abs(diff)>39*rad)
   this.walk(e,dir,gap>enter?Math.min(248,147+gap*.084):0,dt,yaw)
  else this.start(e,['Rush','Hammer','Sweep'][e.cycle++%3])
 }
 hit(u,power,point,kind){
  const {e,p}=this,foe=u===p,t=foe?e:p
  if(this.outcome||!u.hp||!t.hp)return
  let a=t.action
  if(!foe&&a?.name==='Block'&&a.t<.69){
   this.start(p,'Riposte');this.start(e,'FlinchR');p.inv=1.02;e.delay=.75
   e.action.scale=.32;this.fx.sound?.cue(5,.95);this.score.parry++;this.note('格挡');this.fx.burst(point,0xffc149,68);this.shake=.92;this.stun=.07
   return
  }
  if(!foe&&a?.name.startsWith('Slip')&&active(a,'buff',800013)){
   if(!a.evaded){this.score.dodge++;this.mana=Math.min(100,this.mana+7);a.evaded=true;this.note('闪身');this.fx.burst(point,0xc0e3ff,36)}
   return
  }
  if(t.inv>0)return
  const shield=!foe&&(active(a,'armor')||a?.skill>=0&&active(a,'buff',800013))
  power=shield?Math.round(power*.24):power
  t.hp=Math.max(0,t.hp-power);t.hurt=.48;t.flash=1
  if(foe){
   this.score.hits++
   if(typeof kind==='number')this.score.skills[kind]++
   if(typeof kind!=='number')this.mana=Math.min(100,this.mana+3.3)
   if(kind==='Heavy')this.score.heavy++
   if(kind==='Light'||kind==='Chain')this.score.light++
  }else{this.score.received++;t.inv=1.14;this.input.portrait=false}
  this.fx.sound?.live?.hit(foe,kind,power,t.hp>0)
  const acoustic=typeof kind==='number'?22+kind:kind==='Heavy'||kind==='Riposte'?21:3
  this.fx.sound?.cue(foe?acoustic:4,foe?.92:.83,this,t.p)
  if(foe){
   const strong=acoustic===21||acoustic===22||acoustic===25
   this.fx.sound?.cue(!t.hp?31:strong?29:28,!t.hp?1.06:strong?.98:.88,this,t.p)
  }
  this.fx.impact(point,power,foe,kind)
  const big=kind==='Heavy'||kind==='Hammer'||kind===2
  const spell=typeof kind==='number'
  const finisher=kind===2&&power>=70
  const accent=finisher||!foe||big&&!spell||kind==='Riposte'
  this.shake=Math.max(this.shake,finisher?1.48:accent?1.21:spell?(power>40?.96:.45):.89)
  if(!spell||finisher||power>=70)this.stun=Math.max(this.stun,finisher?.087:accent?.073:.043)
  if(accent||!spell){
   const motor=navigator.getGamepads?.()?.[0]?.vibrationActuator
   motor?.playEffect?.('dual-rumble',{duration:accent?135:63,strongMagnitude:accent?.73:.26,weakMagnitude:.46})?.catch(()=>{})
  }
  if(!t.hp){
   this.fx.sound?.battle(false);this.fx.sound?.cue(foe?18:19,.72);this.outcome=foe?'won':'lost';this.lock=false;this.buffer=null
   this.start(t,'Fall');t.push.set(0,0,0);this.fx.burst(point,0xffd39b,62)
   return
  }
  const armor=a?.skill>=0||active(a,'armor')||a?.melee&&active(a,'buff',800013)
  if(foe?(!a||big&&!armor&&a.t<.45)&&!active(a,'armor'):!armor){
   this.start(t,!foe&&big?'Stagger':(this.score.received+this.score.hits)%2?'Flinch':'FlinchR')
   t.delay=.30
  }
  t.push.addScaledVector(forward(bearing(u,t)),kind==='Heavy'||kind==='Hammer'||kind===2?204:83)
 }
 stepAction(u,dt){
  const a=u.action,foe=u===this.e,t=foe?this.p:this.e
  if(!a)return
  const prev=a.previous=a.t>0?a.t:-.0001
  const pivot=a.to!==undefined
  const tempo=pivot?(foe?1.84:a.name.endsWith('Big')?3.32:3.85):
    !foe&&a.melee?(a.name==='Heavy'?1.16:1.235):1
  a.age+=dt;a.t=a.name==='Ray'?Math.min(a.clip.duration,sweepClock(a.age)):nextTime(a,dt*tempo)
  this.fx.sound?.live?.advance(+foe,a.name,prev,a.t,a)
  if(!foe&&a.name==='Storm'&&prev<5.907&&a.t>=5.907)this.fx.sound?.cue(34,.84)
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
   delta.addScaledVector(dir,-Math.max(0,delta.dot(dir)-Math.max(0,gap-(foe?218:210))))
  }
  this.move(u,delta)
 }
 resolve(u){
  const a=u.action,foe=u===this.e,t=foe?this.p:this.e
  if(!a||!u.hp||(!a.melee&&a.skill<0))return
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
   this.hit(u,foe?({Rush:32,Hammer:47,Sweep:34}[a.name]):a.name==='Heavy'?98:a.name==='Chain'?36:44,pt,a.name)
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
  if(this.buffer&&(this.buffer.ttl-=dt)<0)this.buffer=null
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
  if(!this.outcome&&this.gap<182&&!this.p.action?.name.startsWith('Slip')){
   const shift=forward(bearing(this.p,this.e)).multiplyScalar(182-this.gap)
   this.move(this.e,shift.clone().multiplyScalar(.56));this.move(this.p,shift.multiplyScalar(-.44))
  }
  // Both poses must be evaluated for this simulation step before testing
  // the original contact sockets. Secondary motion runs once per display frame.
  this.e.rig.solve(this.e,this.time,dt)
  this.p.rig.locked=this.lock;this.p.rig.solve(this.p,this.time,dt,false,this.e.rig)
  this.contact(dt)
  this.resolve(this.p);this.resolve(this.e)
  this.fx.step(dt,this)
 }
 pose(dt){
  this.p.rig.update(this.p,this.time,dt)
  this.e.rig.update(this.e,this.time,dt)
  if(!this.p.feet.ball_l)this.contact(dt)
 }
 contact(dt){
  for(let u of [this.p,this.e]){
   if(!u.hp)continue
   const foe=u===this.e
   let compression=0
   for(let pin of foe?['foot_l_1','foot_l_2','foot_r_1','foot_r_2']:['ball_l','ball_r']){
    const joint=u.rig.pin(pin)
    const heel=foe?joint.clone():u.rig.pin(pin.replace('ball','foot'))
    const toe=foe?joint.clone().addScaledVector(forward(u.yaw),22.8):joint
    const floor=this.ground.floor(toe.x,toe.y),elevation=toe.z+(u.sink||0)-floor-(foe?27.6:3.86)
    const f=u.feet[pin]??={contact:false,prev:null,last:null,cool:0}
    const snap=!f.prev
    const down=snap?0:(f.prev.z-toe.z)/Math.max(.0001,dt)
    const lateral=snap?0:Math.hypot(f.prev.x-toe.x,f.prev.y-toe.y)/Math.max(.0001,dt)
    const planted=elevation<(foe?5.2:4.7)&&elevation>-28&&(down>=-45||snap)
    const gap=f.last?Math.hypot(f.last.x-toe.x,f.last.y-toe.y):1e5
    const skid=u.action?.name?.startsWith('Slip')&&gap>22
    const replant=gap>(foe?72:78)&&lateral<(foe?133:115)
    f.cool=Math.max(0,f.cool-dt)
    f.prev=joint
    const side=pin==='ball_r'?1:0
    const frame={heel:heel.z+(u.sink||0)-this.ground.floor(heel.x,heel.y)-17.89,ball:elevation,radius:17.89,velocity:Math.hypot(lateral,down),dt}
    f.a=heel;f.a.z=this.ground.floor(heel.x,heel.y)
    f.b=toe.clone();f.b.z=floor
    f.gain=clamp(1-Math.max(0,elevation-3)/40)
    if((snap||!f.contact||skid||replant)&&planted&&f.cool<=0&&(snap||gap>13)){
     const mid=toe.clone().lerp(heel,.43);mid.z=floor
     const power=foe?6.45:down>175?7.6:skid?3.1:5.3
     const layer=this.ground.stamp(heel,toe,foe,power,side,frame)
     if(layer&&!snap){
      // Snow always uses recorded takes, including in the alternate mix.
      if(!foe&&(!f.contact||replant)&&!skid&&(u.vel.length()>25||down>175))this.fx.sound?.snowStep(u.vel.length())
     }
     else if(!snap&&!f.contact&&!skid&&(lateral>55||down>175||u.vel.length()>75))this.fx.sound?.cue(2,foe?.51:.64,this,toe)
     if(layer){
      f.last=toe;f.cool=skid?.042:foe?.12:.095
      if(!snap){
       if(!foe){this.score.tracks++;if(layer===2)this.score.upper++}
       if(lateral>62||down>175||skid||u.vel.length()>75)this.fx.puff(mid,u.vel.length()>315||down>175||skid,u.vel,foe)
      }
     }
    }
    if(!foe&&f.last&&elevation<7.5){
     if(f.contact&&gap<24&&dt>0){
      this.ground.stamp(heel,toe,false,0,side,frame)
     }
     compression=Math.max(compression,this.ground.compression((heel.x+toe.x)/2,(heel.y+toe.y)/2)*f.gain)
    }
    // Release powder at toe-off only for a boot leaving compressed snow.
    if(!foe&&f.contact&&elevation>7.5&&f.loaded&&down<0&&u.vel.length()>75){
     this.fx.puff(f.loaded.point,u.vel.length()>315,u.vel,false,f.loaded.depth)
    }
    if(!foe){
     if(elevation>7.5)f.loaded=null
     else if(planted&&f.last&&gap<24){
      const depth=this.ground.compression((heel.x+toe.x)/2,(heel.y+toe.y)/2)
      if(depth>0&&(!f.loaded||depth>=f.loaded.depth))f.loaded={point:f.b.clone(),depth}
     }
    }
    if(elevation>7.5)f.contact=false
    else if(planted)f.contact=true
    if(__TEST__&&window.review?.contactLog){
     window.review.contactLog({time:this.time,foot:pin,ground:floor,height:elevation,x:toe.x,y:toe.y,lateral,down,planted,depth:f.last===toe?1:0})
    }
   }
   if(!foe)u.sink=mix(u.sink||0,compression,damp(22,dt))
  }
 }
}
