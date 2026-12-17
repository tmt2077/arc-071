import * as T from 'three'
import {all,clamp,mix,v,smooth,angle,damp,local,geometry} from './loader.js'

import {clothAttributes,wardrobe} from './drape.js'
import {strands} from './hair.js'
import {surfaces} from './palette.js'
import {materials,expression} from './skin.js'
const pos=v(),scale=v(),qa=new T.Quaternion(),qb=new T.Quaternion()
function model(b,o,mats){
 const g=geometry(b,o,true);clothAttributes(g)
 const body=new T.SkinnedMesh(g,mats),bones=o.bones.map(()=>new T.Bone())
 for(let i=0;i<bones.length;i++){
  const a=o.bones[i],bone=bones[i]
  bone.position.fromArray(a,1);bone.quaternion.fromArray(a,4).normalize();bone.scale.fromArray(a,8)
  ;(a[0]<0?body:bones[a[0]]).add(bone)
 }
 body.updateMatrixWorld(true)
 body.bind(new T.Skeleton(bones))
 body.frustumCulled=false;body.castShadow=body.receiveShadow=true
 return body
}
function clip(b,[duration,stride,n,ev,a,r,h,q,root]){
 const lo=b.get(a,Float32Array),range=b.get(r,Float32Array),ch=b.get(h,Uint16Array),x=b.get(q,Uint16Array),sz=lo.length
 let frames=new Float32Array(n*sz)
 for(let i=0;i<n;i++)frames.set(lo,i*sz)
 for(let j=0;j<ch.length;j++){
  const k=ch[j],factor=range[k]/65535
  for(let i=0;i<n;i++)frames[k+i*sz]+=factor*x[j*n+i]
 }
 return {duration,stride,n,ev,frames,root:b.get(root,Float32Array),sz}
}
function sample(c,f,bones,w){
 if(w<=0)return
 const t=clamp(f)*(c.n-1),j=Math.min(c.n-2,Math.floor(t)),x=t-j,a=c.frames
 for(let i=0;i<bones.length;i++){
  const l=j*c.sz+10*i,h=l+c.sz,bone=bones[i]
  pos.set(mix(a[l],a[h],x),mix(a[l+1],a[h+1],x),mix(a[l+2],a[h+2],x))
  qa.fromArray(a,l+3).slerp(qb.fromArray(a,h+3),x).normalize()
  scale.set(mix(a[l+7],a[h+7],x),mix(a[l+8],a[h+8],x),mix(a[l+9],a[h+9],x))
  if(w===1){bone.position.copy(pos);bone.quaternion.copy(qa);bone.scale.copy(scale)}
  else{bone.position.lerp(pos,w);bone.quaternion.slerp(qa,w);bone.scale.lerp(scale,w)}
 }
}
export function rootAt(c,t){
 const p=clamp(t/c.duration)*(c.n-1),j=Math.min(c.n-2,Math.floor(p)),k=2*j,u=p-j,a=c.root
 return v(mix(a[k],a[k+2],u),mix(a[k+1],a[k+3],u))
}
export function rootYaw(c,t){
 const f=clamp(t/c.duration)*(c.n-1),n=Math.min(c.n-2,Math.floor(f)),d=n*c.sz+3
 const {x,y,z,w}=qa.fromArray(c.frames,d).slerp(qb.fromArray(c.frames,d+c.sz),f-n).normalize()
 return Math.atan2(2*(x*y+w*z),1-2*(y*y+z*z))
}
export class Rig {
 constructor(bank,role,mats,wrinkles){
  const o=bank.data[role];this.foe=role==='b'
  this.mat=materials(this,mats,wrinkles)
  this.body=model(bank,o,this.mat);this.bones=this.body.skeleton.bones;this.pins=o.pins
  if(this.foe)this.body.scale.setScalar(1.2)
  this.clips=Object.fromEntries(Object.entries(o.a).map(([k,a])=>[k,clip(bank,a)]))
  this.prev=this.bones.map(()=>new T.Object3D())
  this.phase=0;this.dir=0;this.blend=1
  if(!this.foe){
   this.reference=Object.fromEntries(['eye_up_l_01','eye_m_02','jaw_01'].map(k=>[k,this.bones[this.pins[k]].quaternion.clone()]))
   this.hair=strands(bank,bank.data.h,this.bones[this.pins.head],this)
   this.gear=['c','d'].map((r,i)=>{
    const g=model(bank,bank.data[r],this.mat);g.visible=false
    this.bones[this.pins[i?'weapon_fu_root':'weapon_l']].add(g)
    return g
   })
  }
 }
 pin(k){
  let p=this.pins[k]
  if(p===undefined)throw Error('Unbound joint '+k)
  const pt=Array.isArray(p)?v(...p.slice(1,4)).applyMatrix4(this.bones[p[0]].matrixWorld):v().setFromMatrixPosition(this.bones[p].matrixWorld)
  return local(pt)
 }
 opticalAxis(){
  // Hit_Eye_01 has identity relative rotation on joint 99.
  return local(v(1,0,0).transformDirection(this.bones[99].matrixWorld))
 }
 sight(t,other){
  // Two pitch-only IK intervals. Preserve the animated azimuth of the sweep.
  const pass=t>4.1,open=pass?4.513011:1.591255,close=pass?7.565413:3.88113
  const w=smooth(t,open,open+.16)*(1-smooth(t,close-.14,close))
  if(w<=0||!other)return
  const axis=this.opticalAxis(),eye=this.pin('eye_m_01'),mark=other.pin('head').sub(eye)
  const pitch=Math.atan2(mark.z,Math.hypot(mark.x,mark.y))-(pass?3:1.1)*Math.PI/180
  const tilt=(pitch-Math.atan2(axis.z,Math.hypot(axis.x,axis.y)))*w
  // The tilt axis is expressed in the animated neck parent's frame.
  const neck=this.bones[77],head=this.bones[78]
  const hinge=v(axis.y,-axis.x,0).normalize()
  const parent=new T.Quaternion().setFromRotationMatrix(neck.parent.matrixWorld)
  hinge.set(hinge.y,hinge.z,-hinge.x).applyQuaternion(parent.invert())
  const chin=hinge.clone().applyQuaternion(head.parent.quaternion.clone().invert())
  neck.quaternion.premultiply(qa.setFromAxisAngle(hinge,tilt*.43)).normalize()
  head.quaternion.premultiply(qb.setFromAxisAngle(chin,tilt*.57)).normalize()
  neck.updateMatrixWorld(true)
 }
 solve(u,time,dt,reset=false,other=null){
  this.solved=time
  const act=u.action,c=act?.clip
  if(this.last!==act||reset){
   this.blend=reset?1:0;this.last=act
   for(let i=0;i<this.bones.length;i++){
    let src=this.bones[i],dst=this.prev[i];dst.position.copy(src.position);dst.quaternion.copy(src.quaternion);dst.scale.copy(src.scale)
   }
  }
  this.body.position.copy(u.p);this.body.position.z-=u.sink||0;this.body.rotation.z=u.yaw
  if(c)sample(c,act.t/c.duration,this.bones,1)
  else{
   const a=this.clips,speed=u.vel.length()
   sample(a.Idle,(time/a.Idle.duration)%1,this.bones,1)
   if(speed>1){
    const dir=this.foe?0:angle(Math.atan2(u.vel.y,u.vel.x)-u.yaw)
    if(!this.moving)this.dir=dir
    this.dir=angle(this.dir+clamp(angle(dir-this.dir),-8.11578*dt,8.11578*dt))
    const d=(this.dir*4/Math.PI+8)%8,l=Math.floor(d),w=d-l
    const p=a['Step'+l],q=this.foe?p:a['Step'+((l+1)%8)]
    const fast=this.foe?0:smooth(speed,253,402)*(1-smooth(Math.abs(this.dir),.20943951,.92502450))
    const effort=a.Jog?smooth(speed,453,703):1
    const stride=a.Sprint?mix(a.Jog?.stride??a.Sprint.stride,a.Sprint.stride,effort):p.stride
    this.phase=(this.phase+speed*dt/Math.max(1,mix(mix(p.stride,q.stride,w),stride,fast)))%1
    const moving=smooth(speed,4,this.foe?115:96)
    const idle=1-moving,m0=moving*(1-w)*(1-fast),m1=moving*w*(1-fast)
    sample(p,this.phase,this.bones,m0/Math.max(.00001,idle+m0))
    if(w>.0001)sample(q,this.phase,this.bones,m1/Math.max(.00001,idle+m0+m1))
    if(a.Jog&&fast&&effort<1)sample(this.locked?a.Lock:a.Jog,this.phase,this.bones,(1-effort)*fast*moving/Math.max(.00001,1-effort*fast*moving))
    if(fast&&effort)sample(a.Sprint,this.phase,this.bones,fast*moving*effort)
   }
   this.moving=speed>1
  }
  const fade=!act ? .19 : act.name.startsWith('Flinch')?.074:act.name==='Fall'?.17:act.to!==undefined&&!this.foe?.071:act.name.startsWith('Slip')?.076:.124
  this.blend=clamp(this.blend+dt/fade)
  if(this.blend<1){
   const w=1-smooth(this.blend,0,1)
   for(let i=0;i<this.bones.length;i++){
    const b=this.bones[i],a=this.prev[i]
    b.position.lerp(a.position,w);b.quaternion.slerp(a.quaternion,w);b.scale.lerp(a.scale,w)
   }
  }
  if(this.gear)for(let i=0;i<2;i++)this.gear[i].visible=!!act?.clip.ev.some(([p,t,d,id,on])=>p==='equipment'&&id===i+1&&on>0&&act.t>=t&&act.t<t+d)
  this.body.updateMatrixWorld(true)
  if(act?.name==='Ray')this.sight(act.t,other)
 }
 update(u,time,dt,reset=false){
  if(reset||time!==this.solved)this.solve(u,time,dt,reset)
  if(this.hair){expression(this);this.hair.userData.animate(u,time,dt,reset)}
  this.fabric(u,time,dt,reset)
 }
}
import gait from './stride.json'
async function legs(rig,key){
 const body=Uint8Array.from(atob(gait.data),ch=>ch.charCodeAt(0))
 const buffer=await crypto.subtle.decrypt({name:'AES-GCM',iv:body.subarray(0,12)},key,body.subarray(12))
 const view=new DataView(buffer)
 let pos=0
 for(const id of ['Step0','Jog','Sprint','Lock']){
  const clip=rig.clips[id]||{...rig.clips.Jog,frames:rig.baseRun.slice()}
  if(id==='Jog')rig.baseRun=clip.frames.slice()
  if(clip.n!==view.getUint32(pos,true))throw Error('步态帧数不符')
  pos+=4
  const x=new Float32Array(buffer,pos,25*clip.n)
  for(let j=0;j<clip.n;j++){
   const offset=j*clip.sz
   clip.frames[offset+12]+=x[j*25]
   let q=1+j*25
   for(const k of [118,119,120,125,126,127]){
    clip.frames.set(x.subarray(q,q+4),offset+k*10+3);q+=4
   }
  }
  rig.clips[id]=clip;pos+=x.byteLength
 }
 delete rig.baseRun
}
export async function actors(world,key){
 const b=all.get('c'),bank=all.get('qf')||all.get('at')
 const library=surfaces(bank,all)
 const mats=await Promise.all(bank.data.t.map(async(refs,i)=>{
  const [map,normalMap=null,packed]=await library.layer(i<13?i:null,refs)
  let skin=i===1||i===5
  const m=new T.MeshStandardMaterial({map,normalMap,normalScale:new T.Vector2(.83,-.83),side:T.DoubleSide,roughness:skin?.65:.94,metalness:0})
  if(packed){m.roughnessMap=packed;if(!skin){m.metalnessMap=packed;m.metalness=.96}}
  if(i===5)m.color.setRGB(.88125,.9609372,1.20)
  if(i===1)m.color.setRGB(1.1,1.0174,1.06377)
  if(i===14){m.roughness=.12;m.color.setScalar(.8);map.wrapS=map.wrapT=T.ClampToEdgeWrapping;map.center.set(.5,.5);map.repeat.setScalar(.5/.22)}
  return m
 }))
 const wrinkles=await Promise.all(bank.data.wm.map((refs,i)=>library.layer(13+i,refs)))
 const mask=await bank.tex(bank.data.lashes,true)
 const detail=(color,roughness,extra={})=>new T.MeshStandardMaterial({color,roughness,side:T.DoubleSide,...extra})
 const invisible=detail(0,.5);invisible.visible=false
 mats.push(detail(0x21130e,.54,{transparent:true,opacity:.71,depthWrite:false}),detail(0x372923,.15,{transparent:true,opacity:.085,depthWrite:false}),detail(0x271611,.92,{transparent:true,opacity:.33,depthWrite:false}),detail(0x331e13,.54,{map:mask,alphaTest:.018,opacity:.76,transparent:true,depthWrite:false}),invisible)
 const a=new Rig(b,'a',mats,wrinkles),e=new Rig(b,'b',mats,wrinkles)
 await legs(a,key)
 a.storage=library.summary();a.promote=library.promote
 world.add(a.body,e.body);world.updateMatrixWorld(true)
 await Promise.all([wardrobe(a),wardrobe(e),a.hair.userData.ready])
 const blade=geometry(b,b.data.e)
 blade.clearGroups()
 return [a,e,blade]
}
