import * as T from 'three'
import {Bank,geometry,local,v,clamp,smooth} from './loader.js'
import {decode} from './destined.js'
import {obtain} from './sealed.js'
import {expand} from './expand.js'
import {clothAttributes} from './drape.js'
import sources from './avatar-list.json'
import {hairLayer} from './avatar-fur.js'

const host='https://raw.githubusercontent.com/tmt2077/arc-071/'
const revision='d44cb0c2200a5e4184ef9b5f49cf959554d721b5'
const localHost=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
const plain=buf=>JSON.parse(new TextDecoder().decode(buf))
async function load(key,meta,signal,progress){
 const tail='avatar/'+meta[2]+'.bin?rev='+meta[2]
 const url=localHost?new URL(tail,document.baseURI).href:host+revision+'/'+tail
 const fallback=localHost?null:host+'main/'+tail
 const buf=await obtain(meta,key,url,null,progress,false,{fallback,signal,timeout:50000})
 signal?.throwIfAborted()
 return expand([buf])
}
function concat(files){
 const out=new Uint8Array(files.reduce((s,b)=>s+b.byteLength,0))
 let n=0
 for(const b of files){out.set(new Uint8Array(b),n);n+=b.byteLength}
 return out.buffer
}
const draw=()=>new Promise(ok=>requestAnimationFrame(ok))
function rest(b,t){
 b.position.fromArray(t,1);b.quaternion.fromArray(t,4).normalize();b.scale.fromArray(t,8)
}
const axis=v(0,0,1)
const basis=new T.Matrix4().set(0,0,-1,0,1,0,0,0,0,1,0,0,0,0,0,1)
const z=v(),p=v(),s=v(),q=new T.Quaternion(),q1=new T.Quaternion(),delta=new T.Quaternion()
const temp=new T.Matrix4()
const clipFrame=(b,c,j)=>{
 b.position.fromArray(c,j);b.quaternion.fromArray(c,j+3).normalize();b.scale.fromArray(c,j+7)
}
// Only the additional, non-combat selections share rotation channels. Their
// native translations, scales, prop, toe and twist tracks stay in the companion bank.
// Face joints live below the animated head. The tail is a separate two-way
// blend inside the original mount, with independent idle and run clocks.
function unpackLayer(data,row){
 const lo=data.get(row.lo,Float32Array),step=data.get(row.step,Float32Array),keys=data.get(row.keys,Uint16Array)
 const stride=lo.length,values=new Float32Array(keys.length)
 for(let j=0;j<keys.length;j+=stride)for(let h=0;h<stride;h++)values[j+h]=lo[h]+step[h]*keys[j+h]
 return {indices:row.b,n:row.n,d:row.duration,stride,values}
}
function animateLayer(bones,clip,time,w=1){
 if(!w)return
 const {indices,n,d,stride,values:a}=clip
 const phase=time/d,t=(phase-Math.floor(phase))*(n-1),frame=Math.min(n-2,Math.floor(t)),mix=t-frame
 let j=frame*stride
 for(const i of indices){
  const h=j+stride,el=bones[i]
  p.fromArray(a,j).lerp(z.fromArray(a,h),mix)
  q.fromArray(a,j+3).slerp(q1.fromArray(a,h+3),mix).normalize()
  s.fromArray(a,j+7).lerp(z.fromArray(a,h+7),mix)
  el.position.lerp(p,w);el.quaternion.slerp(q,w);el.scale.lerp(s,w)
  j+=10
 }
}
class Poses{
 constructor(key,main,lookup,start,axes){
  this.key=key;this.main=main;this.axes=axes;this.slots=lookup.slots;this.parts=lookup.parts
  if(this.parts[0][2]!==sources.start[2])throw Error('人物动作清单不匹配')
  this.hot=new Map();this.pending=new Map();this.cache=new Map();this.resident=new WeakMap()
  for(const [id,[i,offset,size]] of Object.entries(this.slots)){
   if(i)continue
   const c=decode(start,offset,size,main.d.sequences[id]);c.id=id
   this.hot.set(id,c)
  }
  if(!this.hot.has(main.d.gaits.Idle))throw Error('缺少待机姿态')
 }
 get(c){return this.hot.get(c.id)||this.resident.get(c)}
 async data(i){
  if(this.cache.has(i))return this.cache.get(i)
  if(!this.pending.has(i))this.pending.set(i,load(this.key,this.parts[i]).then(buffer=>{
   if(this.cache.size>=3)this.cache.delete(this.cache.keys().next().value)
   this.cache.set(i,buffer);return buffer
  }).finally(()=>this.pending.delete(i)))
  return this.pending.get(i)
 }
 async prepare(c){
  if(!this.slots[c.id]||this.get(c))return
  const [i,offset,size]=this.slots[c.id]
  const data=await this.data(i)
  const a=decode(data,offset,size,this.main.d.sequences[c.id])
  if(a.n!==c.n)throw Error('动作长度不匹配')
  for(let k=0;k<a.n;k++){
   for(const [j,h,pre,post] of this.axes){
    q.fromArray(c.frames,k*c.sz+10*h+3).premultiply(pre).multiply(post).normalize()
    q.toArray(a.frames,k*a.sz+10*j+3)
   }
   if(k%600===599)await draw()
  }
  a.id=c.id;this.resident.set(c,a)
 }
}
function materials(rig,textures,scene){
 return textures.map(([family,tint,maps,fibre])=>{
  if(fibre)return hairLayer(rig,scene,tint,maps,fibre)
  const src=rig.mat[family],m=src.clone()
  // Same lit/skinned WebGPU pipelines and shadow receivers as the original actor.
  m.onBeforeCompile=src.onBeforeCompile;m.customProgramCacheKey=src.customProgramCacheKey
  if(maps[0]){
   m.map=maps[0]
   if(family===14){
    m.map.wrapS=m.map.wrapT=T.ClampToEdgeWrapping
    m.map.center.set(.5,.5);m.map.repeat.setScalar(.5/.221)
   }
   if(family===1){m.color.setRGB(1,1,1);m.normalScale.set(1.2,-1.2)}
   if(maps[1])m.normalMap=maps[1]
   if(maps[2]){
    m.roughnessMap=maps[2];if(src.metalnessMap)m.metalnessMap=maps[2]
    m.color.multiply(new T.Color().fromArray(tint))
   }
  }
  return m
 })
}
export async function prepareAvatar(key,rig,main,notify,signal,scene){
 const list=[sources.lookup,sources.start,...sources.shape,...sources.texture]
 const total=list.reduce((n,x)=>n+x[1],0),at=list.map(()=>0)
 let cursor=0,results=[]
 async function transfer(){
  while(cursor<list.length){
   let i=cursor++
   signal.throwIfAborted()
   const report=bytes=>{
    at[i]=Math.max(at[i],bytes)
    if(!signal.aborted)notify('载入天命人',.78*at.reduce((n,x)=>n+x,0)/total)
   }
   results[i]=await load(key,list[i],signal,report);report(list[i][1])
  }
 }
 await Promise.all(Array.from({length:4},transfer))
 signal.throwIfAborted()
 notify('装配衣甲与兵器',.79)
 const data=new Bank(concat(results.slice(2,2+sources.shape.length)))
 const textiles=new Bank(concat(results.slice(2+sources.shape.length)))
 const params=data.data
 params.secondary=params.secondary.map(row=>unpackLayer(data,row))
 const axes=params.axes.map(([i,h,...a])=>[i,h,new T.Quaternion().fromArray(a).normalize(),new T.Quaternion().fromArray(a,4).normalize()])
 const poses=new Poses(key,main,plain(results[0]),results[1],axes)
 results.length=0
 await draw()
 const g=geometry(data,params,true)
 clothAttributes(g)
 const axesHair=new T.InterleavedBuffer(data.get(params.fibre,Int8Array),8)
 g.setAttribute('hairBend',new T.InterleavedBufferAttribute(axesHair,4,0,true))
 g.setAttribute('hairEdge',new T.InterleavedBufferAttribute(axesHair,4,4,true))
 g.setAttribute('dressing',new T.BufferAttribute(new Uint8Array(g.attributes.position.count*4).fill(255),4,true))
 const images=[]
 const materials=textiles.data.mats.map(([f,c,maps,fibre])=>[f,c,maps.slice(),fibre])
 const ids=materials.flatMap(([fam,_,maps])=>maps.map((id,i)=>[maps,id,i,i===0&&fam!==18]))
 let failed=false,n=0
 cursor=0
 const read=async()=>{
  while(cursor<ids.length&&!failed){
   signal.throwIfAborted()
   const [maps,id,i,srgb]=ids[cursor++],tex=await textiles.tex(id,srgb)
   if(failed||signal.aborted){tex.image.close();tex.dispose();signal.throwIfAborted();return}
   images.push(tex);maps[i]=tex
   notify('整理随身装备',.81+.17*++n/ids.length)
  }
 }
 try{
  await Promise.all(Array.from({length:4},read))
  signal.throwIfAborted()
  const hero=new Avatar(rig,g,params,materials,poses,scene)
  hero.second=new Avatar(rig.orbit,g,params,materials,poses,scene)
  return hero
 }catch(error){
  failed=true;g.dispose()
  for(const t of images){t.image.close();t.dispose()}
  throw error
 }
}
class Avatar{
 constructor(rig,geometry,o,tex,poses,scene){
  this.rig=rig;this.o=o;this.poses=poses
  const mesh=this.mesh=new T.SkinnedMesh(geometry,materials(rig,tex,scene))
  this.fur=mesh.material.filter(m=>m.refreshHair)
  mesh.name=rig.isOrbit?'天命人 · 分身':'天命人'
  const bones=this.bones=o.names.map(k=>{const b=new T.Bone();b.name=k;return b})
  for(let i=0;i<bones.length;i++){
   const a=o.bones[i]
   rest(bones[i],a)
   ;(a[0]<0?mesh:bones[a[0]]).add(bones[i])
  }
  const skin=o.binds.map(a=>bones[a[0]])
  const inv=o.binds.map(a=>new T.Matrix4().fromArray(a,1))
  mesh.bind(new T.Skeleton(skin,inv),new T.Matrix4())
  mesh.frustumCulled=false;mesh.castShadow=true;mesh.receiveShadow=true
  mesh.layers.mask=rig.body.layers.mask
  mesh.layers.enable(4)
  mesh.visible=false
  this.index=Object.fromEntries(o.names.map((k,i)=>[k,i]))
  this.pins=o.pins
  this.previous=bones.map(()=>new T.Object3D())
  this.direct=Array.from({length:o.main},(_,k)=>k)
  this.right=poses.axes.filter(a=>a[1]>=40&&a[1]<77||a[1]>=199&&o.names[a[0]].startsWith('weapon_r')).map(x=>x[0])
  this.upper=this.direct.filter(i=>i>=3&&i<61||i===105||i===106)
  this.snap=true;this.used=false
 }
 activate(on){
  const r=this.rig
  if(!this.mesh.parent)r.body.add(this.mesh)
  r.avatar=on?this:null
  this.mesh.visible=on
  // The parent remains the actor's world transform and controls visibility and fades.
  // Suppress its geometry in every camera, including the planar reflection.
  r.body.geometry.setDrawRange(0,on?0:Infinity)
  r.hair.visible=!on
  r.resetSecondary=true;r.solved=null
  this.snap=true
  this.second?.activate(on)
 }
 begin(u,reset){
  const cut=this.snap||reset
  if(cut||this.action!==u.action){
   this.action=u.action
   this.fade=cut?1:0
   for(let i=0;i<this.bones.length;i++){
    const a=this.bones[i],b=this.previous[i]
    b.position.copy(a.position);b.quaternion.copy(a.quaternion);b.scale.copy(a.scale)
   }
  }
  this.used=false
  this.snap=false
 }
 sample(c,f,w,lo=0,hi=199,turn=0){
  if(!w)return
  const source=this.poses.get(c)
  if(!source){this.used=false;return}
  const t=clamp(f)*(source.n-1),k=Math.min(source.n-2,Math.floor(t)),b=t-k
  const a=source.frames,offset=k*source.sz
  const list=lo===40&&hi===77?this.right:lo===4&&hi===102?this.upper:this.direct
  for(const i of list){
   const j=offset+i*10,h=j+source.sz,el=this.bones[i]
   p.fromArray(a,j).lerp(z.fromArray(a,h),b)
   q.fromArray(a,j+3).slerp(q1.fromArray(a,h+3),b).normalize()
   s.fromArray(a,j+7).lerp(z.fromArray(a,h+7),b)
   if(turn&&(i===this.index.thigh_l||i===this.index.thigh_r)){
    q1.copy(this.bones[0].quaternion).multiply(this.bones[1].quaternion).multiply(this.bones[2].quaternion).invert()
    delta.setFromAxisAngle(z.copy(axis).applyQuaternion(q1),turn)
    p.applyQuaternion(delta);q.premultiply(delta)
   }
   el.position.lerp(p,w);el.quaternion.slerp(q,w);el.scale.lerp(s,w)
  }
  this.used=true
  if(__TEST__)this.latest=c.id
 }
 fromOtherRig(){
  // The other fighting style and legacy performances have a different skeleton.
  // Map the shared axes but never use Yangjian's limb lengths or spear offset.
  const {o,rig,bones}=this
  for(let i=0;i<o.main;i++)clipFrame(bones[i],o.neutral[i],0)
  for(const [i,h,pre,post]of this.poses.axes){
   if(h>=rig.bones.length)continue
   const b=rig.bones[h],out=bones[i]
   out.quaternion.copy(b.quaternion).premultiply(pre).multiply(post).normalize()
   if(i<2)out.position.copy(b.position).multiplyScalar(1/o.hip)
  }
  if(__TEST__)this.latest='transfer'
 }
 finish(u,time,dt){
  const b=this.bones
  if(!this.used){this.fromOtherRig();this.fade=1}
  if(this.fade<1){
   this.fade=Math.min(1,this.fade+dt/(u.action?.tm?.082:.15))
   const w=1-smooth(this.fade,0,1)
   for(let i=0;i<this.o.main;i++){
    const a=b[i],prev=this.previous[i]
    a.position.lerp(prev.position,w);a.quaternion.slerp(prev.quaternion,w);a.scale.lerp(prev.scale,w)
   }
  }
  for(const layer of this.fur)layer.refreshHair()
  const [face,idle,run]=this.o.secondary
  animateLayer(b,face,time)
  const speed=smooth(u.vel.length(),12,this.poses.main.d.speeds.free.Run)
  this.tail=T.MathUtils.lerp(this.tail??speed,speed,1-Math.exp(-10*dt))
  animateLayer(b,idle,time)
  animateLayer(b,run,time,this.tail)
  this.mesh.updateMatrixWorld(true)
 }
 socket(key){
  const k=key.toLowerCase(),i=this.index[k]
  const pin=this.pins[k]
  const el=this.bones[pin?.[0]??i]
  if(!el)return null
  const m=el.matrixWorld
  const pt=local((pin?v().fromArray(pin,1):v()).applyMatrix4(m))
  temp.multiplyMatrices(basis,m);temp.extractRotation(temp)
  const rotation=new T.Quaternion().setFromRotationMatrix(temp)
  if(pin)rotation.multiply(q1.fromArray(pin,4))
  return {p:pt,q:rotation.normalize()}
 }
 pin(k){
  const i=this.index[k==='ball_l'||k==='ball_r'?k+'_05':k]
  if(i!==undefined)return local(v().setFromMatrixPosition(this.bones[i].matrixWorld))
  return null
 }
}
