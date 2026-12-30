import * as T from 'three'
import {all,clamp,mix,v,smooth,angle,damp,local,geometry} from './loader.js'

import {clothAttributes,wardrobe} from './drape.js'
import {strands} from './hair.js'
import {surfaces} from './palette.js'
import {materials,expression} from './skin.js'
const pos=v(),scale=v(),qa=new T.Quaternion(),qb=new T.Quaternion()
// The second Yang uses the same source skin. Keep draw ranges and the
// simulated cloth per body, while reusing the already resident rest data.
function restSkin(source){
 const g=new T.BufferGeometry()
 for(const key of ['position','normal','uv','extraSkin','skinIndex','skinWeight'])
  g.setAttribute(key,source.attributes[key])
 g.setIndex(source.index)
 for(const part of source.groups)g.addGroup(part.start,part.count,part.materialIndex)
 g.boundingSphere=source.boundingSphere.clone()
 return g
}
function model(b,o,mats,source){
 const g=source?restSkin(source):geometry(b,o,true)
 clothAttributes(g)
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

function release126(phase,start,end){
 const u=Math.max(0,Math.min(1,(phase-start)/(end-start)))
 return 1-u*u*u*u*(5-4*u)
}
function stance126(rig,u,speed){
 if(speed<=253||speed>=459||Math.abs(rig.dir)>=.35||rig.blend<.99999)return
 const l=u.feet?.ball_l, r=u.feet?.ball_r, phase=rig.phase
 const held=l?.bearing&&l.hold>0?l.hold:0
 const heldR=true&&r?.bearing&&r.hold>0?r.hold:0
 if(!(held||heldR))return
 const orient=1-smooth(Math.abs(rig.dir),.065,.35)
 // Preserve the actual heel-to-ball handoff. Weight the two ends separately:
 // locked Step0/Jog heel approach and free Jog toe release.
 if(held&&speed<324&&phase>.157&&phase<.726){
  const blend=smooth(speed,253,276)*(1-smooth(speed,281,324))*smooth(held,0,.025)
  const carry=.64*smooth(phase,.157,.204)+.36*smooth(phase,.174,.222)
  const unload=.08*smooth(phase,.532,.59)+.92*smooth(phase,.587,.726)
  knee126(rig,118,-.48*(carry-unload)*blend*orient)
 }
 if(speed>350){
  const blend=smooth(speed,350,409)*(1-smooth(speed,422,459))*orient
  if(held&&phase>.606&&phase<.745)
   knee126(rig,118,.75*smooth(held,0,.044)*blend*smooth(phase,.606,88/121)*release126(phase,88/121,.745))
  if(heldR&&phase>.106&&phase<.245)
   knee126(rig,125,.71*smooth(heldR,0,.044)*blend*smooth(phase,.106,.224)*release126(phase,.224,.245))
 }
}
function knee126(rig,i,dx,dy=0,dz=0){
 if(Math.abs(dx)+Math.abs(dy)+Math.abs(dz)<.00001)return
 // Solve in the parent of the thigh. Rotate the original knee plane along
 // the shortest swing, preserving both segment lengths and ankle direction.
 const bones=rig.bones,h=bones[i],k=bones[i+1],b=bones[i+2]
 const s=rig.k126||(rig.k126={
  a:new T.Vector3(),c:new T.Vector3(),axis:new T.Vector3(),dest:new T.Vector3(),bend:new T.Vector3(),low:new T.Vector3(),
  parent:new T.Quaternion(),kq:new T.Quaternion(),bq:new T.Quaternion(),arc:new T.Quaternion()})
 const {a,c,axis,dest,bend,low,parent,kq,bq,arc}=s
 parent.copy(bones[0].quaternion).multiply(bones[1].quaternion).multiply(bones[3].quaternion).normalize().invert()
 kq.copy(h.quaternion).multiply(k.quaternion).normalize()
 bq.copy(kq).multiply(b.quaternion).normalize()
 a.copy(k.position).applyQuaternion(h.quaternion)
 c.copy(b.position).applyQuaternion(kq)
 const len=a.length(),shin=c.length()
 axis.addVectors(a,c)
 dest.set(dx,dy,dz).applyQuaternion(parent).add(axis)
 const d=dest.length()
 if(d<Math.abs(len-shin)+.1||d>len+shin-.18)return
 axis.normalize();dest.multiplyScalar(1/d)
 const x=(len*len-shin*shin+d*d)/(2*d)
 bend.copy(a).applyQuaternion(arc.setFromUnitVectors(axis,dest))
 bend.addScaledVector(dest,-bend.dot(dest))
 if(bend.lengthSq()<1e-8)return
 bend.setLength(Math.sqrt(Math.max(0,len*len-x*x))).addScaledVector(dest,x)
 low.copy(dest).multiplyScalar(d).sub(bend)
 h.quaternion.premultiply(arc.setFromUnitVectors(a.normalize(),bend.normalize())).normalize()
 kq.premultiply(arc.setFromUnitVectors(c.normalize(),low.normalize())).normalize()
 k.quaternion.copy(h.quaternion).invert().multiply(kq).normalize()
 b.quaternion.copy(kq).invert().multiply(bq).normalize()
}
const walkAxis224=new T.Vector3(),walkTurn224=new T.Quaternion()
function sample(c,f,bones,w,lo=0,hi=bones.length,yaw224=0){
 if(w<=0)return
 const t=clamp(f)*(c.n-1),j=Math.min(c.n-2,Math.floor(t)),x=t-j,a=c.frames
 for(let i=lo;i<hi;i++){
  const l=j*c.sz+10*i,h=l+c.sz,bone=bones[i]
  pos.set(mix(a[l],a[h],x),mix(a[l+1],a[h+1],x),mix(a[l+2],a[h+2],x))
  qa.fromArray(a,l+3).slerp(qb.fromArray(a,h+3),x).normalize()
  if(yaw224&&(i===118||i===125)){
   // Both femurs are children of Bip. Express actor-up in that parent.
   qb.copy(bones[0].quaternion).multiply(bones[1].quaternion).multiply(bones[3].quaternion).invert()
   walkAxis224.set(0,0,1).applyQuaternion(qb)
   walkTurn224.setFromAxisAngle(walkAxis224,yaw224)
   pos.applyQuaternion(walkTurn224)
   qa.premultiply(walkTurn224)
  }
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
const pitchNear=new Float32Array([1.433333,0.0,1.466666,0.0,1.5,0.0,1.533333,0.0,1.566666,0.0,1.599999,0.0,1.633333,0.0,1.666666,0.0,1.699999,0.0,1.733333,0.0,1.766666,0.0,1.799999,-1.754978,1.833333,-1.840809,1.866666,-1.948291,1.960346,-1.980465,2.060346,-2.002954,2.160346,-2.066451,2.260346,-2.158181,2.360346,-2.22562,2.460346,-2.231859,2.560346,-2.104905,2.660346,-1.759869,2.760346,-1.319908,2.860346,-1.052006,2.960346,-1.19869,3.060346,-2.542816,3.160346,-3.926812,3.260345,-4.016855,3.360346,-3.872706,3.460346,-3.819419,3.560346,-3.767648,3.613018,-3.766398,3.646352,-3.861213,3.679685,-4.033387,3.713018,-4.219634,3.746351,-4.174194,3.779685,-3.419215,3.813018,-2.000979,3.846352,-0.603159,3.879685,0.152154,3.913018,0.0,3.946352,0.0,3.979685,0.0,4.013019,0.0,4.046351,0.0,4.079684,0.0,4.113017,0.0,4.313015,0.0,4.346348,0.0,4.379681,0.0,4.413013,0.0,4.446346,0.0,4.479679,0.0,4.513013,0.0,4.546346,0.0,4.579679,0.0,4.613011,0.0,4.646344,0.0,4.679677,0.0,4.71301,0.0,4.746343,0.0,4.779675,2.981548,4.813009,2.501517,4.846342,1.967476,4.879675,1.598111,4.913008,1.472143,4.946341,1.600013,4.979673,1.928188,5.013007,2.464663,5.04634,3.111028,5.079673,3.595432,5.12119,3.603455,5.22119,3.018527,5.321191,1.947857,5.421191,0.371227,5.521192,-0.684634,5.621192,-0.834102,5.721192,-0.825751,5.821193,-0.545569,5.921193,0.461871,6.021194,1.540905,6.121195,0.840272,6.221195,-1.097686,6.321196,-2.089238,6.421196,-2.466286,6.521196,-2.714498,6.621197,-2.915022,6.721197,-3.037598,6.821198,-3.031572,6.921198,-2.914025,7.021198,-2.804433,7.05934,-2.777185,7.092673,-2.808076,7.126006,-2.856916,7.159339,-2.888235,7.192673,-2.888643,7.226006,-2.875692,7.259338,-2.833754,7.292671,-2.748402,7.326004,-2.630837,7.359337,-2.490154,7.39267,-2.262421,7.426003,-2.010495,7.459335,0.0,7.492668,0.0,7.526001,0.0,7.559334,0.0,7.592667,0.0,7.625999,0.0,7.659332,0.0,7.692666,0.0,7.725999,0.0])
const pitchFar=new Float32Array([1.655999,0.0,1.731999,0.249056,1.799999,0.429407,1.83972,0.294602,1.879442,0.193017,1.919163,0.143699,1.958885,0.143473,1.998606,0.161853,2.038328,0.16985,2.078049,0.159006,2.117771,0.129064,2.157492,0.083105,2.197214,0.030428,2.236935,-0.019762,2.276657,-0.066781,2.316378,-0.115177,2.3561,-0.163582,2.395821,-0.193079,2.435543,-0.183333,2.475264,-0.150183,2.514985,-0.143245,2.554707,-0.184092,2.594428,-0.156869,2.63415,0.090408,2.673871,0.516608,2.713593,0.807924,2.753314,0.696601,2.793036,0.424435,2.832757,0.466826,2.872479,1.00183,2.9122,1.560598,2.951922,1.626127,2.991643,1.164074,3.031365,0.481933,3.071086,-0.138554,3.110807,-0.528385,3.150529,-0.549896,3.19025,-0.255495,3.229972,0.098834,3.269693,0.28887,3.309415,0.319863,3.349136,0.275111,3.388858,0.212314,3.428579,0.14747,3.468301,0.091279,3.508022,0.040963,3.547744,-0.013437,3.587465,-0.07837,3.627187,-0.151288,3.666908,-0.228295,3.70663,-0.306216,3.746351,-0.382459,3.814351,-0.214177,3.889351,0.0,4.635675,0.0,4.711675,2.893332,4.779675,4.988504,4.819172,4.511071,4.85867,4.126015,4.898167,3.957485,4.937665,4.055594,4.977162,4.379945,5.01666,4.868825,5.056157,5.35961,5.095654,5.651055,5.135152,5.649554,5.174649,5.459998,5.214147,5.197969,5.253644,4.865698,5.293142,4.397174,5.332639,3.755246,5.372136,2.987411,5.411634,2.159209,5.451131,1.396325,5.490629,0.878845,5.530126,0.73199,5.569624,0.825863,5.609121,0.961071,5.648619,1.026666,5.688116,1.031352,5.727613,0.99963,5.767111,1.008679,5.806608,1.158507,5.846106,1.508615,5.885603,2.035344,5.925101,2.703151,5.964598,3.455758,6.004095,4.223008,6.043593,4.839999,6.08309,4.841343,6.122588,3.734081,6.162085,1.761769,6.201583,-0.09552,6.24108,-1.028045,6.280577,-1.246375,6.320075,-1.277694,6.359572,-1.416585,6.39907,-1.609044,6.438567,-1.779651,6.478065,-1.911762,6.517562,-2.017426,6.557059,-2.107114,6.596557,-2.187254,6.636054,-2.262924,6.675552,-2.328075,6.715049,-2.368433,6.754547,-2.372022,6.794044,-2.335748,6.833542,-2.258794,6.873039,-2.148519,6.912536,-2.021326,6.952034,-1.89184,6.991531,-1.761954,7.031029,-1.629155,7.070526,-1.496463,7.110024,-1.376091,7.149521,-1.279569,7.189018,-1.204055,7.228516,-1.138894,7.268013,-1.068623,7.307511,-0.965758,7.347008,-0.801933,7.386506,-0.565218,7.426003,-0.257128,7.494003,-0.143992,7.569003,0.0])
function beamPitch(keys,t){
 if(t<=keys[0]||t>keys[keys.length-2])return 0
 let lo=0,hi=keys.length/2-1
 while(hi>lo+1){
  const m=(lo+hi)>>>1
  if(keys[2*m]<t)lo=m
  else hi=m
 }
 const a=2*lo,b=2*hi
 return mix(keys[a+1],keys[b+1],(t-keys[a])/(keys[b]-keys[a]))
}
export class Rig {
 constructor(bank,role,mats,wrinkles,source=null){
  this.isOrbit=!!source
  this.castClock=all.get('u').data.castClock
  const o=bank.data[role];this.foe=role==='b'
  this.mat=materials(this,mats,wrinkles)
  // Keep the baked channels intact. These are private material instances.
  if(this.foe)this.contact95=this.mat.filter(m=>m.emissive).map(m=>[m,m.emissive.clone()])
  this.body=model(bank,o,this.mat,source?.body.geometry);this.bones=this.body.skeleton.bones;this.pins=o.pins
  if(this.foe)this.body.scale.setScalar(1.2)
  this.clips=source?{Orbit52:source.clips.Orbit52}:Object.fromEntries(Object.entries(o.a).map(([k,a])=>[k,clip(bank,a)]))
  this.prev=this.bones.map(()=>new T.Object3D())
  this.phase=0;this.dir=0;this.blend=1
  if(!this.foe){
   this.reference=Object.fromEntries(['eye_up_l_01','eye_m_02','jaw_01'].map(k=>[k,this.bones[this.pins[k]].quaternion.clone()]))
   this.hair=strands(bank,bank.data.h,this.bones[this.pins.head],this,source?.hair.geometry)
   this.gear=source?[]:['c','d'].map((r,i)=>{
    const g=model(bank,bank.data[r],this.mat);g.visible=false
    this.bones[this.pins[i?'weapon_fu_root':'weapon_l']].add(g)
    return g
   })
  }
 }
 pin(k){
  const actual=this.avatar?.pin(k)
  if(actual)return actual
  let p=this.pins[k]
  if(p===undefined)throw Error('Unbound joint '+k)
  const pt=Array.isArray(p)?v(...p.slice(1,4)).applyMatrix4(this.bones[p[0]].matrixWorld):v().setFromMatrixPosition(this.bones[p].matrixWorld)
  return local(pt)
 }
 lensAt(t,k){
  const {start,hz,rows}=this.castClock.lens
  const f=clamp((t-start)*hz,0,rows.length-1),i=Math.min(rows.length-2,Math.floor(f))
  return v().fromArray(rows[i],k).lerp(v().fromArray(rows[i+1],k),f-i)
 }
 jointRotation(key){
  const pin=this.pins[key],socket=Array.isArray(pin)
  const q=jointSpace63(this.bones[socket?pin[0]:pin])
  if(socket)q.multiply(nativeRot63(pin[4],pin[5],pin[6]))
  return q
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
  const axis=this.opticalAxis(),eye=this.pin('eye_m_01'),headMark=other.pin('head')
  const root=this.body.position,goal=other.body.position
  const wRoot=smooth(Math.hypot(goal.x-root.x,goal.y-root.y),640,1390)
  const grade=goal.z-root.z
  const center=v(goal.x,goal.y,root.z+244+grade*smooth(Math.abs(grade),18,82))
  const mark=headMark.lerp(center,wRoot).sub(eye)
  const fix=mix(beamPitch(pitchNear,t),beamPitch(pitchFar,t),wRoot)
  const pitch=Math.atan2(mark.z,Math.hypot(mark.x,mark.y))-((pass?3:1.1)-fix)*Math.PI/180
  const tilt=(pitch-Math.atan2(axis.z,Math.hypot(axis.x,axis.y)))*w
  // The tilt axis is expressed in the animated neck parent's frame.
  const neck=this.bones[77],head=this.bones[78]
  const hinge=v(axis.y,-axis.x,0).normalize()
  const parent=jointSpace63(neck.parent)
  hinge.applyQuaternion(parent.invert())
  const chin=hinge.clone().applyQuaternion(head.parent.quaternion.clone().invert())
  neck.quaternion.premultiply(qa.setFromAxisAngle(hinge,tilt*.43)).normalize()
  head.quaternion.premultiply(qb.setFromAxisAngle(chin,tilt*.57)).normalize()
  neck.updateMatrixWorld(true)
 }
 // Apply rotation deltas from the existing captured Flinch/FlinchR
 // tracks. Root, translation, scale, all four leg chains and action time
 // stay under the original clip and locomotion solver.
 recoil70(u,dt,reset){
  const reaction=u.impact70
  if(!reaction)return
  const c=this.clips[reaction.clip]
  reaction.time+=dt
  if(reset||!u.hp||u.action?.name==='Fall'||!c||c.n<2||reaction.time>=.32){
   u.impact70=null;return
  }
  const x=reaction.time
  const at=clamp(x/Math.max(.01,c.duration))*(c.n-1)
  const row=Math.min(c.n-2,Math.floor(at)),phase=at-row
  const whole=reaction.full85===true&&u.action?.name===reaction.clip
  const gain=reaction.force*(whole?.31*(1-smooth(this.blend,0,1)):1)*smooth(reaction.time,0,.026)*(1-smooth(reaction.time,.101,.305))
  const scratch=this.recoilScratch70??={
   first:new T.Quaternion(),prev:new T.Quaternion(),next:new T.Quaternion(),add:new T.Quaternion(),
   // spine_01, spine_02, spine_03, neck_01, head, clavicle_l, clavicle_r.
   joints:[[3,.66],[4,.66],[5,.66],[6,.66],[7,.61],[9,.55],[30,.55]]
  }
  const {first,prev,next,add,joints}=scratch
  const frames=c.frames
  let peak=0
  for(const [index,weight] of joints){
   const offset=index*10+3,lo=row*c.sz+offset
   first.fromArray(frames,offset).normalize().invert()
   prev.fromArray(frames,lo).normalize().slerp(next.fromArray(frames,lo+c.sz).normalize(),phase)
   prev.multiply(first).normalize()
   if(prev.w<0)prev.set(-prev.x,-prev.y,-prev.z,-prev.w)
   const theta=2*Math.acos(clamp(prev.w,0,1))
   const alpha=weight*gain
   add.identity().slerp(prev,alpha)
   this.bones[index].quaternion.premultiply(add).normalize()
   peak=Math.max(peak,theta*alpha)
  }
  reaction.peak=peak;reaction.whole=whole
 }
 solve(u,time,dt,reset=false,other=null){
  this.solved=time
  const act=u.action,c=act?.clip
  if(this.last!==act||reset){
   const rebase199=!reset&&!act&&this.last?.finishedTurn199
   this.blend=reset?1:0;this.last=act
   for(let i=0;i<this.bones.length;i++){
    let src=this.bones[i],dst=this.prev[i];dst.position.copy(src.position);dst.quaternion.copy(src.quaternion);dst.scale.copy(src.scale)
   }
   if(rebase199){
    // The turn clip already turns the root. The actor now owns the new heading.
    // Express only the outgoing pose in that frame, retaining its world yaw.
    const root199=this.prev[0]
    const change199=new T.Quaternion().setFromAxisAngle(v(0,0,1),this.body.rotation.z-u.yaw)
    root199.position.applyQuaternion(change199)
    root199.quaternion.premultiply(change199).normalize()
   }
  }
  this.body.position.copy(u.p);this.body.position.z-=u.sink||0;this.body.rotation.z=u.yaw
  this.avatar?.begin(u,reset)
  if(!this.foe&&this.destined?.pose(u,time,dt,reset,sample)){}
  else if(c)sample(c,act.t/c.duration,this.bones,1)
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
    if(!this.foe&&!reset&&speed>253)stance126(this,u,speed)
    else if(!this.foe&&!reset&&this.walk127&&speed>100&&speed<130)walk127(this,u,speed,a.Step0.stride/a.Step0.duration)
   }
   this.moving=speed>1
  }
  // The eight appended R85 clips retained source X/Y in both the first
  // bone and the collision motor. Exactly like UE, consume planar motion once.
  if(c&&this.foe&&act.name.startsWith('R85')){
   const root113=this.bones[0].position
   root113.x=0;root113.y=0
  }
  if(c&&act.name==='SlipB'&&act.t<.99&&!this.foe){
   // In the verified Hero bank, 4..76 run from spine_01 to the last
   // right arm twist. The pelvis, legs, root, face and cloth stay on SlipB.
   const guard=this.clips.Block
   const lead=.516667+act.t*.52
   sample(guard,lead/guard.duration,this.bones,smooth(act.t,-.03,.224)*(1-smooth(act.t,.45,.99)),4,77)
  }
  const fade=!act ? .19 : act.name.startsWith('R85')?(act.name==='R85d'?.058:.083):act.name.startsWith('Flinch')?.074:act.name==='Fall'?.17:act.to!==undefined&&!this.foe?.071:act.name.startsWith('Slip')?.076:.124
  this.blend=clamp(this.blend+dt/fade)
  if(this.blend<1){
   const w=1-smooth(this.blend,0,1)
   for(let i=0;i<this.bones.length;i++){
    const b=this.bones[i],a=this.prev[i]
    b.position.lerp(a.position,w);b.quaternion.slerp(a.quaternion,w);b.scale.lerp(a.scale,w)
   }
  }
  if(!act&&this.destined?.active){
   // Crossfading two valid poses can sink the foot between samples.
   // Correct only the penetration. Sink from snow compression is separate.
   const z=this.body.position.z
   for(const i of [118,125]){
    const ankle=this.bones[i+2],toe=this.bones[i+3]
    toe.updateWorldMatrix(true,false)
    const dz=Math.max(z+17.45-ankle.matrixWorld.elements[13],z+2.4-toe.matrixWorld.elements[13])
    if(dz>.03)knee126(this,i,0,0,dz)
   }
  }
  if(this.foe)this.recoil70(u,dt,reset)
  if(this.gear)for(let i=0;i<this.gear.length;i++){
   this.gear[i].visible=(!this.avatar||i===1)&&!!act?.clip.ev.some(([p,t,d,id,on])=>p==='equipment'&&id===i+1&&on>0&&act.t>=t&&act.t<t+d)
   if(i===0){
    // weapon_02b is exported with its origin at the point, the guard joint
    // sits 234.97906 cm down +Z. The actor's blade axis points the other way.
    const held101=act?.name==='Light'||act?.name==='Chain'
    const prop101=this.gear[i]
    prop101.position.z=held101?234.97906:0
    prop101.quaternion.set(held101?1:0,0,0,held101?0:1)
   }
  }
  this.body.updateMatrixWorld(true)
  if(act?.name==='Ray')this.sight(act.t,other)
  if(act?.name==='Storm'||act?.name==='Orbit52')orbitSight63(this,act.t,other,act.name==='Orbit52')
  this.avatar?.finish(u,time,dt)
 }
 update(u,time,dt,reset=false){
  if(reset||time!==this.solved)this.solve(u,time,dt,reset)
  if(this.foe&&(u.flash||this.contactLit95)){
   const k=reset?0:u.flash*u.flash
   for(const [m,b] of this.contact95)m.emissive.setRGB(b.r+1.1*k,b.g+.185*k,b.b+.045*k)
   this.contactLit95=k>0
  }
  if(this.avatar)return
  if(this.resetSecondary){reset=true;this.resetSecondary=false}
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
  // Keep the actor limb transforms and pelvis cadence. The old secondary
  // step table swapped contact anchors during stance (+7.03 to -7.03 cm).
  if(id==='Jog'||id==='Lock'){
   rig.clips[id]=clip;pos+=x.byteLength;continue
  }
  // The actor's own distance-matched, full-body walk is in the clip bank.
  // Skip the former lower-body override without offsetting the run records.
  if(id==='Step0'){
   // Local two-link deltas from Step0. Preserve the original three-joint
   // product so that the ankle has exactly the same orientation in space.
   if(clip.n!==122||clip.sz!==1990||Math.abs(clip.stride-234.8823547363)>.001)throw Error('Step0 110 motion mismatch')
   const rows110=new Int16Array([0,0,0,0,0,0,0,40,-295,-18,4,205,
           0,-1,-1,1,0,0,0,43,-239,-19,4,172,
           0,-8,-7,6,-3,3,0,45,-173,-19,4,126,
           0,-44,-30,31,-13,9,0,47,-98,-20,4,66,
           0,-144,-79,96,-37,-6,0,49,-10,-20,4,-11,
           0,-332,-134,208,-75,-100,0,51,93,-21,4,-111,
           0,-597,-149,350,-115,-351,0,56,214,-22,5,-236,
           0,-907,-76,492,-148,-820,0,61,352,-24,5,-384,
           0,-1213,110,605,-166,-1512,0,66,504,-26,5,-551,
           0,-1469,403,673,-170,-2366,0,69,663,-27,6,-729,
           0,-1645,746,695,-162,-3243,0,68,823,-28,6,-910,
           0,-1734,1066,686,-150,-3984,0,65,978,-27,6,-1084,
           0,-1760,1300,664,-139,-4497,0,57,1123,-24,5,-1248,
           0,-1758,1427,648,-133,-4776,0,45,1252,-19,4,-1394,
           0,-1750,1456,643,-132,-4865,0,27,1367,-12,3,-1527,
           0,-1743,1418,648,-134,-4829,0,5,1470,-2,1,-1648,
           0,-1749,1336,662,-140,-4729,0,-22,1562,10,-2,-1759,
           0,-1792,1242,693,-149,-4629,0,-56,1646,25,-6,-1867,
           0,-1886,1164,743,-163,-4594,0,-96,1726,44,-11,-1974,
           0,-2022,1059,825,-187,-4513,0,-143,1806,65,-16,-2083,
           0,-2189,913,940,-225,-4301,0,-195,1895,90,-23,-2203,
           0,-2352,787,1052,-262,-4073,0,-252,1999,118,-30,-2344,
           0,-2477,689,1139,-292,-3845,0,-312,2122,147,-38,-2510,
           0,-2544,618,1188,-309,-3597,0,-373,2264,177,-47,-2700,
           0,-2541,554,1198,-314,-3280,0,-435,2425,208,-56,-2917,
           0,-2460,494,1165,-306,-2885,0,-498,2605,240,-65,-3159,
           0,-2306,442,1091,-285,-2453,0,-561,2802,273,-74,-3425,
           0,-2110,396,995,-258,-2075,0,-622,3007,304,-84,-3703,
           0,-1923,300,933,-249,-1703,0,-674,3199,332,-92,-3966,
           0,-1759,229,871,-237,-1473,0,-709,3335,351,-98,-4159,
           0,-1609,166,808,-223,-1302,0,-721,3360,362,-103,-4199,
           0,-1452,103,739,-207,-1147,0,-710,3254,364,-106,-4060,
           0,-1281,44,658,-186,-1001,0,-676,3029,355,-106,-3768,
           0,-1098,-7,568,-162,-864,0,-618,2711,333,-102,-3360,
           0,-913,-49,473,-135,-739,0,-543,2307,301,-95,-2843,
           0,-741,-84,384,-109,-627,0,-453,1857,260,-85,-2270,
           0,-590,-111,305,-87,-530,0,-356,1402,212,-72,-1697,
           0,-465,-130,240,-68,-450,0,-260,981,161,-57,-1174,
           0,-365,-145,187,-53,-383,0,-174,627,112,-42,-741,
           0,-287,-158,146,-41,-327,0,-103,360,69,-27,-419,
           0,-227,-171,115,-32,-281,0,-54,180,37,-15,-206,
           0,-183,-184,93,-26,-241,0,-23,76,17,-7,-86,
           0,-151,-198,76,-21,-207,0,-8,26,6,-3,-29,
           0,-130,-213,65,-18,-178,0,-2,7,2,-1,-8,
           0,-116,-230,58,-16,-151,0,0,2,0,0,-2,
           0,-107,-247,54,-15,-126,0,0,0,0,0,0,
           0,-102,-264,51,-14,-101,0,0,0,0,0,0,
           0,-99,-282,49,-13,-75,0,0,0,0,0,0,
           0,-95,-299,47,-13,-49,0,0,0,0,0,0,
           0,-92,-315,45,-12,-21,0,0,0,0,0,0,
           0,-88,-330,43,-11,7,0,0,0,0,0,0,
           0,-85,-345,40,-10,37,0,0,0,0,0,0,
           0,-81,-358,38,-10,67,0,0,0,0,0,0,
           0,-77,-368,36,-9,96,0,0,0,0,0,0,
           0,-73,-376,33,-8,125,0,0,0,0,0,0,
           0,-68,-380,31,-7,153,0,0,0,0,0,0,
           0,-63,-381,28,-7,178,0,0,0,0,0,0,
           0,-58,-378,25,-6,201,0,0,0,0,0,0,
           0,-52,-370,22,-5,220,0,0,0,0,0,0,
           0,-46,-359,19,-4,235,0,0,0,0,0,0,
           0,-38,-345,15,-3,248,0,0,0,0,0,0,
           0,-30,-330,12,-2,259,0,0,0,0,0,0,
           0,-22,-311,8,-2,265,0,0,0,0,0,0,
           0,-13,-291,5,-1,268,0,0,0,0,0,0,
           0,-5,-268,2,0,266,0,0,0,0,0,0,
           0,4,-243,-1,0,259,0,0,0,0,0,0,
           0,13,-214,-4,1,245,0,0,0,0,0,0,
           0,23,-176,-6,1,217,0,0,0,0,0,0,
           0,38,-111,-9,1,150,0,0,0,0,0,0,
           0,62,13,-13,1,-6,0,0,0,0,0,0,
           0,100,199,-22,3,-249,0,0,0,0,0,0,
           0,150,404,-38,5,-502,0,0,0,0,0,0,
           0,207,615,-56,8,-763,0,0,0,0,0,0,
           0,267,823,-75,11,-1027,0,0,0,0,0,0,
           0,327,1018,-94,14,-1281,0,0,0,0,0,0,
           0,386,1200,-114,18,-1528,0,0,0,0,0,0,
           0,445,1376,-133,21,-1774,0,1,-1,0,0,3,
           0,502,1544,-151,24,-2018,0,2,-1,-1,0,8,
           0,558,1709,-170,28,-2262,0,5,-3,-2,0,16,
           0,612,1874,-188,31,-2514,0,9,-4,-4,1,28,
           0,664,2044,-206,34,-2777,0,14,-6,-5,1,42,
           0,714,2220,-224,38,-3048,0,17,-8,-7,1,58,
           0,763,2388,-246,43,-3294,0,15,-12,-6,1,79,
           0,811,2577,-268,49,-3569,0,-1,-21,0,0,113,
           0,857,2786,-291,54,-3867,0,-33,-38,11,-2,169,
           0,902,3017,-315,61,-4192,0,-74,-46,25,-4,207,
           0,945,3268,-338,67,-4544,0,-105,-37,39,-8,192,
           0,984,3536,-361,74,-4917,0,-119,-27,48,-10,154,
           0,1019,3813,-384,81,-5295,0,-120,-19,51,-11,102,
           0,1051,4098,-406,89,-5682,0,-116,-16,51,-12,52,
           0,1077,4371,-427,96,-6049,0,-110,-17,51,-12,9,
           0,1098,4602,-447,104,-6354,0,-103,-22,49,-13,-27,
           0,1113,4741,-467,112,-6524,0,-97,-30,48,-13,-57,
           0,1118,4772,-486,121,-6540,0,-91,-41,46,-13,-82,
           0,1109,4677,-499,129,-6383,0,-86,-55,44,-12,-102,
           0,1078,4452,-504,135,-6044,0,-81,-70,42,-12,-117,
           0,1019,4086,-498,139,-5508,0,-76,-88,40,-11,-128,
           0,927,3613,-472,137,-4832,0,-72,-108,37,-11,-134,
           0,806,3055,-428,129,-4052,0,-67,-129,35,-10,-137,
           0,664,2452,-367,116,-3221,0,-61,-153,33,-9,-137,
           0,513,1849,-296,97,-2401,0,-56,-178,30,-9,-132,
           0,368,1297,-220,76,-1663,0,-51,-203,27,-8,-124,
           0,241,833,-150,53,-1055,0,-45,-230,24,-7,-113,
           0,141,479,-91,34,-599,0,-40,-257,22,-6,-98,
           0,72,240,-48,19,-296,0,-35,-283,19,-6,-80,
           0,31,102,-22,9,-123,0,-31,-309,17,-5,-60,
           0,11,35,-8,3,-42,0,-26,-334,14,-4,-36,
           0,3,10,-2,1,-11,0,-21,-358,12,-3,-11,
           0,1,2,-1,0,-2,0,-17,-380,9,-3,15,
           0,0,0,0,0,0,0,-13,-401,7,-2,43,
           0,0,0,0,0,0,0,-8,-420,4,-1,72,
           0,0,0,0,0,0,0,-4,-435,2,-1,100,
           0,0,0,0,0,0,0,2,-447,-1,0,128,
           0,0,0,0,0,0,0,7,-455,-4,1,155,
           0,0,0,0,0,0,0,12,-459,-6,2,180,
           0,0,0,0,0,0,0,17,-458,-9,2,203,
           0,0,0,0,0,0,0,22,-451,-11,3,223,
           0,0,0,0,0,0,0,26,-437,-12,3,236,
           0,0,0,0,0,0,0,30,-414,-14,4,242,
           0,0,0,0,0,0,0,34,-383,-16,4,240,
           0,0,0,0,0,0,0,37,-344,-17,4,228,
           0,0,0,0,0,0,0,40,-295,-18,4,205])
   const h110=new T.Quaternion(),k110=h110.clone(),f110=h110.clone(),rot110=h110.clone(),dq110=h110.clone()
   const apply110=(v,j)=>{
    const x=rows110[j]/220000,y=rows110[j+1]/220000,z=rows110[j+2]/220000
    return v.multiply(dq110.set(x,y,z,Math.sqrt(1-x*x-y*y-z*z))).normalize()
   }
   for(let row=0;row<clip.n;row++)for(let side=0;side<2;side++){
    const j=row*12+side*6
    if(!(rows110[j]|rows110[j+1]|rows110[j+2]|rows110[j+3]|rows110[j+4]|rows110[j+5]))continue
    const a=row*clip.sz+(side?125:118)*10+3,F=clip.frames
    h110.fromArray(F,a).normalize();k110.fromArray(F,a+10).normalize();f110.fromArray(F,a+20).normalize()
    rot110.copy(h110).multiply(k110).multiply(f110)
    apply110(h110,j).toArray(F,a);apply110(k110,j+3).toArray(F,a+10)
    f110.copy(h110).multiply(k110).invert().multiply(rot110).normalize().toArray(F,a+20)
   }
  }
  if(id==='Step0'){pos+=x.byteLength;continue}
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
 a.orbit=new Rig(b,'a',mats,wrinkles,a)
 a.orbit.body.visible=false
 await legs(a,key)
 a.storage=library.summary();a.promote=library.promote
 world.add(a.body,e.body,a.orbit.body);world.updateMatrixWorld(true)
 await Promise.all([wardrobe(a),wardrobe(e),wardrobe(a.orbit),a.hair.userData.ready,a.orbit.hair.userData.ready])
 const blade=geometry(b,b.data.e)
 blade.clearGroups()
 return [a,e,blade]
}

// The stage permutes X,Y,Z -> Y,Z,-X. Its determinant is negative, so
// extract rotations only after returning the matrix to native coordinates.
const stageInverse63=new T.Matrix4().set(0,0,-1,0, 1,0,0,0, 0,1,0,0, 0,0,0,1)
const up63=v(0,0,1)
function jointSpace63(bone){
 const local=new T.Matrix4().multiplyMatrices(stageInverse63,bone.matrixWorld)
 const rot=new T.Matrix4().extractRotation(local)
 return new T.Quaternion().setFromRotationMatrix(rot).normalize()
}
function nativeRot63(pitch,yaw,roll){
 const r=Math.PI/180
 return new T.Quaternion().setFromEuler(new T.Euler(-roll*r,-pitch*r,yaw*r,'ZYX'))
}
function orbitSight63(rig,t,other,second){
 if(!other)return
 const table=rig.castClock.orbit
 const pose=(second?table.posesB:table.posesA).find(([a,b])=>t>=a&&t<b)
 if(!pose)return
 const [open,close,offset]=pose
 const w=smooth(t,open,open+.16)*(1-smooth(t,close-.14,close))
 if(w<=0)return
 const axis=rig.opticalAxis(),eye=rig.pin('eye_m_01')
 const mark=other.pin('pelvis').sub(eye)
 const tilt=(Math.atan2(mark.z,Math.hypot(mark.x,mark.y))-offset*Math.PI/180)*w
 const neck=rig.bones[77],head=rig.bones[78],upper=jointSpace63(neck.parent)
 const hinge=v(axis.y,-axis.x,0).normalize().applyQuaternion(upper.clone().invert())
 const chin=hinge.clone().applyQuaternion(neck.quaternion.clone().invert())
 neck.quaternion.premultiply(qa.setFromAxisAngle(hinge,tilt*.43)).normalize()
 head.quaternion.premultiply(qb.setFromAxisAngle(chin,tilt*.57)).normalize()
 neck.updateMatrixWorld(true)
 const on=second?smooth(t,5.25,5.40):smooth(t,6.33,6.70)
 if(on<=.001)return
 const at=second?t+table.spawn+table.delay:t
 const reference=rig.lensAt(at,second?3:0).normalize().applyAxisAngle(up63,rig.body.rotation.z)
 const now=rig.opticalAxis()
 if(!reference.lengthSq()||!now.lengthSq())return
 const short=new T.Quaternion().setFromUnitVectors(now,reference)
 const amount=on*w*Math.min(1,(49*Math.PI/180)/Math.max(1e-6,short.angleTo(new T.Quaternion())))
 const correction=upper.clone().invert().multiply(new T.Quaternion().slerp(short,amount)).multiply(upper)
 const swing=new T.Quaternion().slerp(correction,.42)
 const turn=neck.quaternion.clone().invert().multiply(new T.Quaternion().slerp(correction,.58)).multiply(neck.quaternion)
 neck.quaternion.premultiply(swing).normalize()
 head.quaternion.premultiply(turn).normalize()
 neck.updateMatrixWorld(true)
}

function walk127(rig,u,speed,pace){
 if(!rig.locked||rig.blend<.99999||Math.abs(speed-pace)>=.35)return
 const d=rig.dir,p=rig.phase,l=u.feet?.ball_l,r=u.feet?.ball_r
 const gain=smooth(-d,.12,.208)*(1-smooth(-d,.23,.33))*(1-smooth(Math.abs(speed-pace),.08,.35))
 if(!(gain>.00001))return
 const c=Math.cos(d),s=Math.sin(d)
 if(l?.bearing&&l.hold>0&&p>.16&&p<.837){
  const w=gain*smooth(l.hold,0,.009)
  const x=-.39*smooth(p,.16,.208)+.23*smooth(p,.26,.375)+.16*smooth(p,.518,.606)+.34*smooth(p,.775,.816)*(1-smooth(p,.82,.837))
  const y=.18*smooth(p,.194,.246)-.89*smooth(p,.237,.512)+.71*smooth(p,.558,.79)
  knee126(rig,118,w*(x*c-y*s),w*(x*s+y*c))
 }
 const t=p<.5?p+.5:p-.5
 if(r?.bearing&&r.hold>0&&t>.180&&t<.691){
  const w=gain*smooth(r.hold,0,.009)
  const x=-.44*smooth(t,.191,.257)+.15*smooth(t,.28,.36)+.29*smooth(t,.47,.691)
  const y=-.44*smooth(t,.18,.221)+.59*smooth(t,.25,.39)-.15*smooth(t,.41,.50)
  knee126(rig,125,w*(x*c-y*s),w*(x*s+y*c))
 }
}
