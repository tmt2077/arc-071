import * as T from 'three'
import files from './destined-list.json'
import {obtain} from './sealed.js'
import {expand} from './expand.js'
import {angle,clamp,smooth,v,local} from './loader.js'
import {createDestinedFX} from './destined-fx.mjs'

const zAxis=v(0,0,1),basis=new T.Matrix4().set(0,0,-1,0,1,0,0,0,0,1,0,0,0,0,0,1)
const mod=(x,n)=>(x%n+n)%n
const parse=x=>JSON.parse(new TextDecoder().decode(x))
const inside=(event,t)=>t>=event[1]-1e-6&&t<event[1]+event[2]-1e-6
const has=(a,name)=>a.clip.ev.some(x=>x[0]===name&&inside(x,a.t))
const clipped=x=>Math.max(0,Math.min(1,x))
const lerp=(a,b,t)=>a+(b-a)*t
const motionRepo='https://raw.githubusercontent.com/tmt2077/arc-071/'
const motionRevision='d8f94a644af4c614a880d62c34ae47a0b60fd9e5'
const nearby=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
const fetchPart=async(key,meta)=>{
 const path='destined/'+meta[2]+'.bin?rev='+meta[2]
 const url=nearby?new URL(path,document.baseURI).href:motionRepo+motionRevision+'/'+path
 const fallback=nearby?null:motionRepo+'main/'+path
 const part=await obtain(meta,key,url,null,null,false,{fallback,timeout:35000})
 return expand([part])
}
export function decode(buffer,offset,size,meta){
 const view=new DataView(buffer,offset,size)
 if(view.getUint32(0)!==0x44545231)throw Error('动作包版本不匹配')
 const n=view.getUint32(4,true),j=view.getUint16(8,true),channels=view.getUint16(10,true),sz=10*j
 if(n<1||j<199||j>512||channels>sz||12+n*8+sz*4+channels*(6+2*n)!==size)throw Error('动作轨道不完整')
 let at=offset+12
 const take=(C,count)=>{const a=new C(buffer,at,count);at+=a.byteLength;return a}
 const root=take(Float32Array,n*2).slice(),base=take(Float32Array,sz),scale=take(Float32Array,channels),ix=take(Uint16Array,channels)
 const q=take(Uint16Array,n*channels),acc=new Uint16Array(channels)
 const frames=new Float32Array(sz*Math.max(n,2))
 for(let i=0;i<n;i++){
  frames.set(base,i*sz)
  for(let k=0;k<channels;k++){
   acc[k]+=q[i*channels+k]
   frames[i*sz+ix[k]]+=acc[k]*scale[k]
  }
 }
 if(n===1)frames.copyWithin(sz,0,sz)
 return {n:Math.max(n,2),sz,frames,root:n===1?Float32Array.of(...root,...root):root,
  key:meta[0],duration:Math.max(.00001,meta[1]),rate:meta[2],kind:meta[3],additive:!!meta[4]}
}
function frame(c,t){
 const f=clipped(t/c.duration)*(c.n-1),k=Math.min(c.n-2,Math.floor(f))
 return [k,f-k]
}
function rootAt(c,t){
 const [k,f]=frame(c,t),d=k*2,r=c.root
 return v(lerp(r[d],r[d+2],f),lerp(r[d+1],r[d+3],f))
}
function yawAt(c,t){
 const [k,f]=frame(c,t),d=k*c.sz+3,r=c.frames
 const {x,y,z,w}=new T.Quaternion().fromArray(r,d).slerp(new T.Quaternion().fromArray(r,d+c.sz),f).normalize()
 return Math.atan2(2*(x*y+w*z),1-2*(y*y+z*z))
}
function span(s){
 return Math.abs(s[3]-s[2])/Math.max(1e-7,Math.abs(s[4]*s.clip.rate))
}
function atSegment(s,t){
 const len=span(s),count=s[5]||1
 const phase=clamp((t-s[1])/Math.max(.00001,len),0,count)
 const u=phase-Math.min(Math.floor(phase),count-1)
 return lerp(s[2],s[3],s[4]*s.clip.rate<0?1-u:u)
}
function evalPose(desc,t){
 let slot=desc.parts[0]
 for(const step of desc.parts){if(step[1]>t+.000001)break;slot=step}
 return {c:slot.clip,t:atSegment(slot,t),id:slot[0],slot:slot[6]}
}
function displacement(desc,t){
 const p=v()
 let heading=0
 for(const part of desc.parts){
  if(t<=part[1])break
  const c=part.clip,dt=span(part),loops=part[5]||1
  const start=part[4]*c.rate<0?part[3]:part[2],end=start===part[3]?part[2]:part[3]
  const origin=rootAt(c,start),r0=yawAt(c,start)
  for(let j=0;j<loops&&part[1]+dt*j<t;j++){
   const to=t>=part[1]+dt*(j+1)?end:atSegment(part,t)
   p.add(rootAt(c,to).sub(origin).applyAxisAngle(zAxis,heading-r0))
   heading+=angle(yawAt(c,to)-r0)
  }
 }
 return {p,heading}
}
function tickRate(a,dt){
 const max=a.clip.duration,r=a.clip.rate
 let t=a.t,budget=dt
 for(let i=0;budget>1e-8&&t<max&&i<128;i++){
  let rate=r,edge=max
  for(const e of a.clip.ev){
   if(e[0]!=='rate')continue
   if(inside(e,t))rate=r*e[4]
   if(e[1]>t+.000001)edge=Math.min(edge,e[1])
   if(e[1]+e[2]>t+.000001)edge=Math.min(edge,e[1]+e[2])
  }
  if(rate<=0)return t
  if(budget*rate<edge-t)return t+budget*rate
  budget-=(edge-t)/rate;t=edge
 }
 return t
}
export async function prepareDestined(key){
 const [core,early,particles,bitmap]=await Promise.all([files.core,files.first,files.fx,files.sprite].map(f=>fetchPart(key,f)))
 const data=parse(core)
 if(data.parts[0][2]!==files.first[2])throw Error('动作与清单版本不符')
 const url=URL.createObjectURL(new Blob([bitmap],{type:'image/png'}))
 let atlas
 try{atlas=await new T.TextureLoader().loadAsync(url)}finally{URL.revokeObjectURL(url)}
 atlas.colorSpace=T.SRGBColorSpace
 const bank=new Bank(data,key)
 bank.buffers.set(0,early)
 for(const [id,[part]] of Object.entries(data.locations))if(!part)bank.clip(id)
 bank.particles=parse(particles)
 return {bank,atlas,particles:bank.particles}
}
class Bank{
 constructor(data,key){
  if(__TEST__)this.timeStep=tickRate
  this.d=data;this.key=key;this.buffers=new Map();this.loading=new Map();this.resident=new Map();this.bytes=0;this.effects=new Map()
 }
 async load(i){
  if(this.buffers.has(i))return
  if(!this.loading.has(i))this.loading.set(i,fetchPart(this.key,this.d.parts[i]).then(b=>{
   this.buffers.set(i,b)
   while(this.buffers.size>7)this.buffers.delete([...this.buffers.keys()].find(x=>x!==0))
  }).finally(()=>this.loading.delete(i)))
  return this.loading.get(i)
 }
 clip(id){
  let value=this.resident.get(id)
  if(value){this.resident.delete(id);this.resident.set(id,value);return value}
  const [part,offset,size]=this.d.locations[id]
  if(!this.buffers.has(part))return null
  value=decode(this.buffers.get(part),offset,size,this.d.sequences[id])
  value.id=id
  if(part!==0){
   this.bytes+=value.frames.byteLength
   for(const [key,old] of this.resident){
    if(this.bytes<=72*1024*1024)break
    if(this.d.locations[key][0]!==0){this.bytes-=old.frames.byteLength;this.resident.delete(key)}
   }
  }
  this.resident.set(id,value)
  return value
 }
 async request(id){
  const value=this.clip(id)
  if(value)return value
  await this.load(this.d.locations[id][0])
  return this.clip(id)
 }
 async effectsFor(key){
  const source=this.d.sequences[key]?.[0]??key
  const list=this.d.fxUse[source]||[]
  await Promise.all(list.map(i=>{
   if(!this.effects.has(i))this.effects.set(i,fetchPart(this.key,this.d.fxParts[i]).then(b=>{
    Object.assign(this.particles.trajectories,parse(b))
   }).catch(e=>{this.effects.delete(i);throw e}))
   return this.effects.get(i)
  }))
 }
 action(key,skill=0,loaded=null){
  const d=this.d,m=d.montages[key],single=d.sequences[key]
  if(!m&&!single)throw Error('没有找到动作')
  const parts=(m?.segments||[[key,0,0,single[1],1/single[2],1,'']]).map(e=>{
   const step=e.slice();step.clip=loaded?.get(e[0])??this.clip(e[0]);return step
  }).sort((a,b)=>a[1]-b[1])
  if(parts.some(s=>!s.clip))throw Error('动作仍在加载')
  const ev=m?.events||d.events[key]||[]
  const sourceRate=m?.skills.find(x=>x[0]===skill)?.[1]??1
  return {duration:Math.max(.00001,m?.length??single[1]),key:single?.[0]??key,ev,parts,rate:(m?.rate??single?.[2]??1)*sourceRate,skill}
 }
 async select(key,skill=0){
  const parts=this.d.montages[key]?.segments||[[key]]
  const [clips]=await Promise.all([
   Promise.all(parts.map(s=>this.request(s[0]))),this.effectsFor(key)
  ])
  if(this.native)await Promise.all(clips.map(c=>this.native.prepare(c)))
  return this.action(key,skill,new Map(clips.map(c=>[c.id,c])))
 }
}

const STEP={Walk:'ASWalkStartFwd',Run:'ASRunStartFwd',Rush:'ASFreeSprintStartFwd'}
const STOP={Walk:'ASFreeWalkStop',Run:'ASFreeRunStop',Rush:'ASFreeSprintStop'}
function curve(points,x){
 if(!points?.length)return 0
 let p=points[0]
 for(let i=1;i<points.length;i++){
  const n=points[i]
  if(x<=n[0])return lerp(p[1],n[1],clipped((x-p[0])/(n[0]-p[0])))
  p=n
 }
 return p[1]
}
function lockDirection(u,dir){
 const a=angle(Math.atan2(dir.y,dir.x)-u.yaw),f=Math.cos(a)
 if(f>.7)return 'Fwd'
 if(f<-.7)return 'Bwd'
 return (Math.sin(a)>0?'Right':'Left')+(f<-.06?'B':'F')
}
export class Destined{
 constructor(assets,c,s){
  this.c=c;this.bank=assets.bank;this.d=this.bank.d;this.enabled=true;this.session=0
  this.flags=new Set();this.live=new Map();this.aux=new Map();this.audit=[]
  this.card=null;this.pos=null
  this.stage=s
  this.runner=createDestinedFX({T,root:c.fx.root,camera:s.camera,data:assets.particles,atlas:assets.atlas,
   resolve:name=>this.point(name),resolveRotation:name=>this.rotation(name),
   surfaceAt:(x,y)=>c.ground.surfaceAt?.(x,y)??null,hasBuff:id=>this.flags.has(id),ground:(x,y)=>c.ground.floor(x,y)})
  this.reset()
 }
 reset(){
  this.mode='Idle';this.gait='Idle';this.clock=0;this.fade=1;this.blendFrom=null
  this.prevTime=-1e-5;this.phaseToken=++this.session
  this.flags.clear();this.live.clear();this.aux.clear();this.runner.reset()
  this.hold=null;this.footYaw=0;this.moveYaw=0;this.starting=null;this.lastFacing='';this.stopping=false;this.want='';this.facing='';this.selected=null;this.activePose=null;this.last=null;this.lastCombo=0;this.lastSwing=0;this.roll=null
 }
 get rig(){return this.c.p.rig}
 get active(){return this.enabled&&this.c.p.hp>0}
 gaitClip(name){return this.bank.clip(this.d.gaits[name])}
 move(u,dir,base,aim,dt){
  const c=this.c,braking=!base,mode=base||this.mode
  const run=mode==='Rush'?3:mode==='Run'?2:1
  const lock=!!(aim&&mode!=='Rush')
  const g=this.d.curves[lock?'Lock':'Free']
  const speed=braking?0:this.d.speeds[lock?'lock':'free'][base]
  const accel=curve(g[braking?1:0],run)
  const desired=dir.clone().multiplyScalar(speed)
  if(!braking&&u.vel.lengthSq()>1){
   const old=u.vel.length()
   u.vel.lerp(dir.clone().multiplyScalar(old),clipped(curve(g[2],run)*dt))
  }
  u.vel.add(desired.sub(u.vel).clampLength(0,accel*dt))
  if(braking)u.vel.multiplyScalar(Math.max(0,1-curve(g[2],run)*dt))
  c.move(u,u.vel.clone().multiplyScalar(dt))
  // During deceleration keep the fast gait through a near-simultaneous
  // release of Sprint and Forward, instead of restarting the run for a tick.
  const coast=this.mode==='Rush'&&base==='Run'&&u.vel.length()>(this.d.speeds.free.Rush+speed)*.5
  this.want=coast?'Rush':base;this.facing=!coast&&lock&&base?lockDirection(u,dir):''
  if(this.facing){
   const axis=this.facing==='Fwd'?0:this.facing==='Bwd'?Math.PI:(this.facing.startsWith('Right')?1:-1)*Math.PI/2
   this.moveYaw=angle(Math.atan2(dir.y,dir.x)-u.yaw-axis)
  }else if(base)this.moveYaw=0
 }
 gaitChange(next,time=0,fade=.115){
  if(next===this.gait)return
  this.blendFrom={c:this.gaitClip(this.gait),t:this.clock,yaw:this.footYaw,loop:this.gait.includes('Loop')||['Walk','Run','Rush','Idle'].includes(this.gait)}
  this.gait=next;this.clock=time;this.fade=0;this.fadeTime=fade
  this.prevTime=-1e-5;this.phaseToken=++this.session
 }
 phaseMatch(name){
  const a=this.gaitClip(this.gait),b=this.gaitClip(name)
  const markers=this.d.marks[a.id]||[],targets=this.d.marks[b.id]||[]
  const choices=markers.map(([side,stamp])=>[side,mod(this.clock-stamp,a.duration)]).filter(m=>/^(left|right)$/.test(m[0])).sort((u,w)=>u[1]-w[1])
  if(choices.length){
   const target=targets.find(m=>m[0]===choices[0][0])
   if(target)return mod(target[1]+choices[0][1]*b.duration/a.duration,b.duration)
  }
  return mod(this.clock/a.duration,1)*b.duration
 }
 stride(bones,dt,sample,reset){
  const current=this.gaitClip(this.gait),u=this.c.p
  const moving=this.want&&u.vel.lengthSq()>.01
  if(moving){
   const name=this.facing?'ASLock'+this.want+'Loop'+this.facing:this.want
   if(this.mode==='Idle'||this.stopping){
    let start=STEP[this.want]
    if(this.facing){
     const side=this.facing==='Fwd'||this.facing==='Bwd'?'L':''
     const key='ASLock'+this.want+'Start'+this.facing+side
     if(this.d.gaits[key])start=key
    }
    this.starting=name;this.stopping=false
    this.gaitChange(start,0,.105)
   }else if(this.starting===name){
    const markers=this.d.marks[current.id]||[]
    const target=this.d.speeds[this.facing?'lock':'free'][this.want]
    const accel=curve(this.d.curves[this.facing?'Lock':'Free'][0],this.want==='Walk'?1:this.want==='Run'?2:3)
    const end=markers.find(m=>m[1]>=target/accel)?.[1]??current.duration
    if(this.clock+dt>=end){this.starting=null;this.gaitChange(name,this.phaseMatch(name))}
   }else if(this.gait!==name){
    this.starting=null
    this.gaitChange(name,this.phaseMatch(name),.145)
   }
   this.lastFacing=this.facing;this.mode=this.want
  }else if(this.mode!=='Idle'){
   if(!this.stopping){
    let end=STOP[this.mode]
    if(this.lastFacing){
     const key='ASLock'+this.mode+'Stop'+this.lastFacing
     if(this.d.gaits[key])end=key
     else if(this.d.gaits[key+'L']){
      const last=this.d.marks[current.id]?.filter(m=>m[1]<=this.clock).at(-1)
      end=key+(last?.[0]==='right'?'R':'L')
     }
    }
    this.starting=null;this.stopping=true
    this.gaitChange(end,0,.155)
   }else if(this.clock>=current.duration-.13){
    this.gaitChange('Idle',0,.19);this.mode='Idle';this.stopping=false;this.lastFacing=''
   }
  }
  const c=this.gaitClip(this.gait)
  const oneShot=this.starting||this.stopping
  // Keep the locked torso and weapon facing the opponent. Rotate the base
  // footprint by the angle left over from the closest directional cycle.
  if(moving)this.footYaw=this.moveYaw
  else if(!this.stopping)this.footYaw=0
  this.prevTime=this.clock
  this.clock+=dt*c.rate
  if(!oneShot&&this.clock>=c.duration){
   this.clock=mod(this.clock,c.duration);this.prevTime=-.00001;this.phaseToken=++this.session
  }
  if(this.blendFrom&&!reset){
   const from=this.blendFrom
   from.t+=dt*from.c.rate
   sample(from.c,from.loop?mod(from.t/from.c.duration,1):Math.min(1,from.t/from.c.duration),bones,1,0,bones.length,from.yaw)
   this.fade=clipped(this.fade+dt/this.fadeTime)
   sample(c,this.clock/c.duration,bones,smooth(this.fade,0,1),0,bones.length,this.footYaw)
   if(this.fade>=1)this.blendFrom=null
  }else sample(c,this.clock/c.duration,bones,1,0,bones.length,this.footYaw)
  this.activePose={c,t:this.clock}
  this.rig.moving=!!moving
  this.rig.phase=this.clock/c.duration
 }
 pose(u,time,dt,reset,sample){
  const action=u.action,bones=u.rig.bones
  if(!this.enabled||u!==this.c.p||!u.hp||action&&!action.tm){
   this.activePose=null
   if(action)this.want=''
   return false
  }
  if(reset)this.reset()
  const avatar=u.rig.avatar
  if(avatar){
   const base=sample
   sample=(c,f,joints,w,lo,hi,turn)=>{
    base(c,f,joints,w,lo,hi,turn)
    avatar.sample(c,f,w,lo,hi,turn)
   }
  }
  if(action?.tm){
   const at=this.activePose=evalPose(action.clip,action.t)
   const binding=this.d.bindings[at.c.kind]
   if(binding.mode||at.slot==='RightArm'||at.slot==='UpperBody'){
    const idle=this.gaitClip('Idle')
    sample(idle,mod(time/idle.duration,1),bones,1)
    if(at.slot==='RightArm')sample(at.c,at.t/at.c.duration,bones,1,40,77)
    else if(at.slot==='UpperBody')sample(at.c,at.t/at.c.duration,bones,1,4,102)
    else for(const i of binding.targets)sample(at.c,at.t/at.c.duration,bones,1,i,i+1)
   }else sample(at.c,at.t/at.c.duration,bones,1)
   u.rig.moving=false
   this.gait='Idle';this.clock=0;this.mode='Idle';this.blendFrom=null;this.stopping=false;this.starting=null;this.footYaw=0
  }else this.stride(bones,dt,sample,reset)
  this.live.clear();this.aux.clear()
  return true
 }
 // Virtual transforms carry the source-only staff and prop sockets. No
 // virtual node is inserted into the skinned mesh or rebound by array index.
 matrix(i){
  const rig=this.rig
  if(i<rig.bones.length)return rig.bones[i].matrixWorld
  if(this.aux.has(i))return this.aux.get(i)
  const {c,t}=this.activePose
  const binding=this.d.bindings[c.kind]
  const parent=binding.virtual[i-rig.bones.length][1]
  const [idx,f]=frame(c,t),o=idx*c.sz+i*10,k=o+c.sz
  const read3=n=>v().fromArray(c.frames,o+n).lerp(v().fromArray(c.frames,k+n),f)
  const q=new T.Quaternion().fromArray(c.frames,o+3).slerp(new T.Quaternion().fromArray(c.frames,k+3),f).normalize()
  const m=new T.Matrix4().compose(read3(0),q,read3(7)).premultiply(this.matrix(parent))
  this.aux.set(i,m)
  return m
 }
 socket(name){
  if(!this.activePose||!name)return null
  const n=name.toLowerCase(),record=this.live.get(n)
  if(record)return record
  const native=this.rig.avatar?.socket(n)
  if(native){this.live.set(n,native);return native}
  const b=this.d.bindings[this.activePose.c.kind],def=b.pins[n]
  if(!def){
   if(this.rig.pins[n]===undefined)return null
   const a={p:this.rig.pin(n),q:this.rig.jointRotation(n)}
   this.live.set(n,a);return a
  }
  const m=this.matrix(def[0])
  const p=local(v().fromArray(def,1).applyMatrix4(m))
  const rot=new T.Matrix4().multiplyMatrices(basis,m)
  const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(rot)).multiply(new T.Quaternion().fromArray(def,4)).normalize()
  const a={p,q};this.live.set(n,a);return a
 }
 point(name){return this.socket(name)?.p.clone()??null}
 rotation(name){return this.socket(name)?.q.clone()??null}


 // This is the authored full-focus starter. Its four increases come
 // from the montage, never from time spent holding a UI progress bar.
 beginStaff(){
  const c=this.c
  if(!this.active||c.p.action||c.charge107||this.hold)return
  const src=this.d.charge.skills[10839]
  if(!src)return
  if(this.play(this.selectSkill(10839),'build')){
   this.hold={src,level:0,flags:[],start:this.c.time}
   this.staffLevel(0)
  }
 }
 staffLevel(level){
  const h=this.hold
  for(const id of h.flags)this.flags.delete(id)
  h.level=level
  const config=this.d.charge.configs[h.src.config].at(-1)[level]
  h.flags=[...config.BuffList,...config.LoopBuffList]
  for(const id of h.flags)this.flags.add(id)
 }
 releaseStaff(cancel=false){
  if(!this.hold)return
  const {level}=this.hold
  this.hold=null
  if(this.c.p.action?.mode!=='build')return
  this.c.finish(this.c.p)
  if(!cancel)this.play(this.selectSkill(10830+level),'heavy')
 }
 holdStep(a){
  const h=this.hold
  if(!h||a.mode!=='build')return
  if(a.clip.skill===10839){
   let level=0
   for(const e of h.src.increments)if(a.t>=e.t+(e.offset||0))level+=e.value
   if(level!==h.level)this.staffLevel(level)
  }
  if(a.t>=a.clip.duration-1e-5){
   const loop=this.bank.action(h.src.loop)
   a.clip=loop;a.tm=++this.session;a.t=0;a.previous=-1e-5
   a.prevRoot=displacement(loop,0)
  }
 }

 play(clip,mode='inspect',towards=null){
  const c=this.c,u=c.p
  if(!u.hp)return false
  if(mode!=='build')this.hold=null
  const costEvent=clip.ev.find(x=>x[0]==='cost')
  const entry=this.d.effects[costEvent?.[3]]
  const cost=entry?.[0]===87?entry[1][0]:0
  // The 100-point demo gauge can bottom out on a committed release.
  // Never discard a successfully started charge on key-up.
  if(mode!=='inspect'&&mode!=='heavy'&&cost>c.stam){c.note('气力不足',.65);return false}
  if(mode!=='inspect'){c.stam=Math.max(0,c.stam-cost);c.rest=.76}
  if(c.charge107)c.end107('',true)
  if(u.action)c.fx.sound?.original?.interrupt(u.action)
  const e=c.e,aim=mode!=='dodge'&&mode!=='inspect'&&e.hp>0&&c.gap<3500
  if(aim&&c.lock)u.yaw=Math.atan2(e.p.y-u.p.y,e.p.x-u.p.x)
  else if(c.hallView149&&!e.hp&&c.input.hallView149?.())u.yaw=c.hallView149.castYaw
  let dir=u.yaw
  if(towards!==null){
   const end=displacement(clip,clip.duration).p
   dir=angle(towards-Math.atan2(end.y,end.x))
   u.yaw=dir
  }
  const instance=++this.session
  const a=u.action={tm:instance,name:'Tianming',mode,clip,skill:-1,melee:mode==='light'||mode==='heavy',
   t:0,age:0,dir,aim,scale:1,spent:new Set(),past:new Map(),prevRoot:displacement(clip,0)}
  c.buffer=null;c.intro=false;c.input.portrait=false
  u.vel.set(0,0,0);this.want='';this.flags.clear()
  if(a.melee){c.sinceAttack=0;if(aim)c.awaken()}
  if(mode==='dodge')this.roll=clip.skill
  this.last=a
  if(__TEST__){this.audit.push({id:clip.skill,action:clip.key,time:c.time,hit:[],instance});if(this.audit.length>100)this.audit.shift()}
  return true
 }
 selectSkill(id){return this.bank.action(this.d.skills[id],id)}
 route(moving,dir){
  const c=this.c,u=c.p,a=u.action,queued=c.buffer?.name
  if(!this.enabled||!u.hp)return false
  if(a&&!a.tm){this.hold=null;return false}
  if(a?.mode==='build'&&this.hold){if(!c.input.down('KeyB'))this.releaseStaff(true);return true}
  if(!a&&c.charge107)return false
  if(a?.mode==='inspect'&&(moving||queued)){c.finish(u);return false}
  if((queued==='Dodge'||queued==='Light'||!queued&&c.input.down('Mouse0'))&&!c.charge107){
   const dodge=queued==='Dodge',prior=a?.clip.skill
   if(a&&dodge&&!has(a,'avoid'))return true
   const toward=moving?Math.atan2(dir.y,dir.x):u.yaw+Math.PI
   let id=dodge?(a?.mode==='dodge'?this.d.rolls[prior]:this.d.firstRoll):10801
   if(a&&!dodge){
    // The combo window names the legal successor. Holding and a single
    // buffered tap are both evaluated in montage time, not wall-clock time.
    const next=prior>=10801&&prior<10805?prior+1:10801
    if(prior===10805)return true
    const allowed=a.clip.ev.some(e=>e[0]==='combo'&&inside(e,a.t)&&(!e[3].length||e[3].includes(next))&&!e[4].includes(next))
    if(!allowed){
     if(queued==='Light'&&!has(a,'cache')&&a.t>0)c.buffer=null
     return true
    }
    id=next
   }
   if(!id)return true
   const go=this.play(this.selectSkill(id),dodge?'dodge':'light',dodge?toward:null)
   if(!go)c.buffer=null
   return true
  }
  if(a?.tm&&queued){
   const release=queued==='Heavy'||queued==='Block'?has(a,'combo'):has(a,'magic')
   if(release)c.finish(u)
   return !release
  }
  if(a?.tm&&moving&&a.mode!=='inspect'&&has(a,'combo')&&!queued)c.finish(u)
  return !!u.action?.tm
 }
 step(u,dt){
  const c=this.c,a=u.action,clip=a.clip
  a.previous=a.t||-.00001;a.age+=dt
  a.t=tickRate(a,dt)
  const e=c.e
  for(const ev of clip.ev){
   const [type,start,len,id]=ev
   if(type==='buff'&&inside(ev,a.t))this.flags.add(id)
   if(type==='buff'&&a.previous<start+len&&a.t>=start+len||type==='clear'&&a.previous<start&&a.t>=start)this.flags.delete(id)
   if(type==='rotate'&&a.aim&&inside(ev,a.t)&&e.hp){
    const max=ev[4]*Math.PI/180*dt
    a.dir=angle(a.dir+clamp(angle(Math.atan2(e.p.y-u.p.y,e.p.x-u.p.x)-a.dir),-max,max))
    u.yaw=a.dir
   }
  }
  const root=displacement(clip,a.t)
  const delta=root.p.clone().sub(a.prevRoot.p)
  if(a.aim&&e.hp){
   const r=clip.ev.find(ev=>ev[0]==='reach'&&inside(ev,a.t))
   if(r){
    if(a.reach!==r){
     const length=displacement(clip,r[1]+r[2]).p.x-displacement(clip,r[1]).p.x
     a.reach=r;a.scale=length>1?clamp((c.gap+r[6])/length,r[4],r[5]):1
    }
    delta.x*=a.scale
   }
  }
  delta.applyAxisAngle(zAxis,a.dir)
  a.prevRoot=root
  c.move(u,delta)
  this.holdStep(a)
 }
 finish(u){
  const a=u.action
  if(a?.tm){
   this.hold=null
   u.yaw=angle(u.yaw+a.prevRoot.heading)
   this.flags.clear()
   this.phaseToken=++this.session
   if(__TEST__&&this.audit.length)this.audit.at(-1).end=a.t
  }
 }
 resolve(capsule){
  const c=this.c,a=c.p.action,e=c.e
  if(!a?.tm||!e.hp||a.mode==='dodge')return
  let shape
  const byPoint=new Map()
  let prior,group=0
  for(const ev of a.clip.ev){
   if(ev[0]!=='sweep'||!ev[4].length)continue
   const [,start,len,id,values,,,points]=ev
   const effect=values.find(i=>this.d.effects[i]?.[0]===1)
   if(!effect)continue
   // Adjacent slices of one hit share the same payload and group.
   if(!prior||prior[3]!==id||prior[4][0]!==values[0]||Math.abs(prior[1]+prior[2]-start)>.002)group++
   prior=ev
   if(a.spent.has(group)||a.previous>=start+Math.max(.0001,len)||a.t<start-.055)continue
   shape??=capsule(e)
   let point
   for(const [socket,r] of points){
    if(!byPoint.has(socket))byPoint.set(socket,this.point(socket))
    const p=byPoint.get(socket)
    if(!p)continue
    if(!point&&a.t>=start)point=shape(a.past.get(socket)||p,p,r)
   }
   if(!point)continue
   const values0=this.d.effects[effect][1]
   const multiplier=values0[2]/10000
   // Original effect coefficients, scaled to the local demo's encounter.
   // The host has no inventory, talents, resistances or difficulty model.
   const power=Math.round((values0[0]||0)+this.d.combatValue14*multiplier)
   if(!Number.isFinite(power)||power<=0)continue
   a.spent.add(group)
   c.score.sweeps++
   if(__TEST__)this.audit.at(-1)?.hit.push([a.t,effect,power])
   c.hit(c.p,power,point,'Tianming')
   if(!e.hp||a!==c.p.action)break
  }
  for(const [name,p] of byPoint)if(p)a.past.set(name,p)
 }
 update(dt){
  const a=this.c.p.action
  if(!this.activePose||!this.enabled){
   if(this.runningFX)this.runner.reset()
   this.runningFX=false
   return
  }
  this.runningFX=true
  const tm=a?.tm
  this.runner.update({key:tm?a.clip.key:this.activePose.c.key,
    t:tm?a.t:this.clock,prev:tm?a.previous:this.prevTime,dt,token:tm||this.phaseToken,buffs:this.flags,
    gait:this.mode,surface:this.c.ground.surfaceAt?.(this.c.p.p.x,this.c.p.p.y)??null})
 }
}
