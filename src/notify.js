import {renderBurst78} from './burst78.js'
import {bindEmission63} from './lens.js'
import {makeShaft} from './shaft.js'
import {enemyStroke} from './strike.js'
import clocks from './clock159.json'
import lensData from './lens158.json'
import * as T from 'three'
import {matpack74} from './zray_matpack.js'
import {geometry74} from './zray_geometry.js'
import {all, v, view, local, forward, clamp, smooth, mix} from './loader.js'

import {connectRanks} from './ranks.js'


const X=v(1),Z=v(0,0,1)
const shifted=[0,7,8,9,10,11,12,13,20,21,22,23,24,5]
function readCore(b,e){
 const bytes=b.get(b.data.corona)
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 let head=0,at=e.__heap_base.value
 const block=new Uint8Array(e.memory.buffer)
 const id=()=>{let k=dv.getUint32(head,true);head+=4;return k}
 if(id()!==0x34435241||id()!==26||id()!==9)throw Error('特效表校验未通过')
 const meshes=[]
 for(let i=0;i<26;i++){
  const n=id(),m=id()
  const body=new T.InterleavedBuffer(new Float32Array(bytes.buffer,bytes.byteOffset+head,n*8),8)
  head+=n*32
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.InterleavedBufferAttribute(body,3,0))
  g.setAttribute('normal',new T.InterleavedBufferAttribute(body,3,3))
  g.setAttribute('uv',new T.InterleavedBufferAttribute(body,2,6))
  g.setIndex(new T.BufferAttribute(new Uint32Array(bytes.buffer,bytes.byteOffset+head,m),1))
  head+=m*4
  meshes.push(g)
 }
 function upload(index,n,words){
  const len=words*4
  if(head+len>bytes.length||at+len>block.length)throw Error('特效曲线超出缓存')
  block.set(bytes.subarray(head,head+len),at);e.colorTable(index,at,n)
  head+=len;at+=len
 }
 const count=dv.getFloat32(head+16,true)
 upload(9,count,6+count*6)
 for(let i=0;i<9;i++){const n=id();upload(i,n,n*4)}
 if(head!==bytes.length||count!==559)throw Error('特效曲线数量不符')
 return meshes
}
// Mesh masks are supplied in local UVs. Keep a soft falloff transverse to the
// strip and at the tips. Only a blade core is opaque, all strokes test depth.
function brush(b){
 const masks=b.data.coronaMaps.map(([w,h,r])=>{
  const t=new T.DataTexture(b.get(r),w,h,T.RedFormat)
  t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter
  t.wrapS=T.RepeatWrapping;t.wrapT=T.RepeatWrapping;t.needsUpdate=true
  return t
 })
 const types=[0,0,0,1,0,4,0,5,5,2,3,4,6,7,-1,-1,-1,-1,-1,-1,5,5,5,5,8,0]
 const slots=[0,4,2,3,5,6,7,0,8]
 const inks=["vec2 q=vec2(st.x,st.y);\n float a=texture2D(m,q).r;\n core=(pow(a,5.)*2.15+a*.15)*fade*(1.-smoothstep(.86,1.,tip));","vec2 q=vec2(st.x*.7+.192,st.y*4.5);\n float a=texture2D(m,q).r;\n core=(a*2.8+.019*exp(-transverse*transverse*48.))*fade;","float frame=mod(floor(phase*7.99+.25),8.);\n vec2 q=(vec2(mod(frame,4.),floor(frame*.25))+.014+.972*st)/vec2(4.,2.);\n float a=texture2D(m,q).r;\n core=(2.83*pow(a,.92)+.055*exp(-transverse*transverse*46.))*fade*(1.-smoothstep(.89,1.,tip));","vec2 q=vec2(st.x*3.-phase*.1,st.y);\n float a=texture2D(m,q).r;\n core=(pow(a,1.36)*1.76+.13*exp(-transverse*transverse*122.))*fade;","vec2 q=vec2(st.x,st.y);\n float a=texture2D(m,q).r;\n core=(a*.71+.22*exp(-transverse*transverse*118.))*fade;","vec2 q=vec2(st.x*1.29+phase*.36,st.y);\n float a=texture2D(m,q).r;\n core=pow(a,1.9)*fade*.45*(1.-smoothstep(.65,1.,tip));","float a=texture2D(m,st).r;\n core=.18*sqrt(a)+.24*exp(-transverse*transverse*34.)*fade;","core=.23+.47*pow(clamp(1.-transverse,0.,1.),1.41);","vec2 q=vec2(st.x+phase*.08,st.y);\n float a=texture2D(m,q).r;\n core=(a*1.8+.022*exp(-transverse*transverse*19.))*fade;"]
 const make=mode=>{
  const mat=new T.ShaderMaterial({
   transparent:true,depthWrite:false,depthTest:true,toneMapped:false,
   side:T.DoubleSide,blending:T.AdditiveBlending,
   uniforms:{m:{value:masks[slots[mode]]}},
   vertexShader:`
    attribute float clockAt;
    varying vec2 st;
    varying vec3 glow;
    varying float dist,phase;
    void main(){
     st=uv;glow=instanceColor;phase=clockAt;
     vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
     dist=-p.z;gl_Position=projectionMatrix*p;
    }`,
   fragmentShader:`uniform sampler2D m;
    varying vec2 st;varying vec3 glow;varying float dist,phase;
    void main(){
     float transverse=abs(st.y*2.-1.);
     float tip=abs(st.x*2.-1.);
     float fade=1.-smoothstep(.46,.999,transverse);
     float core;
     ${inks[mode]}
     float strength=core*smoothstep(57.,157.,dist);
     gl_FragColor=vec4(glow*6.1,strength);
    }`
  })
  mat.forceSinglePass=true;return mat
 }
 const programs=inks.map((_,i)=>make(i))
 const chip=new T.MeshStandardMaterial({color:0x755850,roughness:.68,metalness:.16,emissive:0x321006,side:T.DoubleSide})
 return i=>types[i]<0?chip:programs[types[i]]
}
function resolveField(fx,b,e){
 const bank=readCore(b,e),select=brush(b)
 const limits=[48,50,64,256,44,22,48,18,24,24,15,46,16,8,4,4,4,4,4,4,6,6,6,6,10,28,112]
 const mtx=new T.Object3D(),rgb=new T.Color(),aim=v(),pivot=v(),across=v()
 const stack=limits.map((n,i)=>{
  const mesh=new T.InstancedMesh(i===26?fx.blade:bank[i],i===26?fx.steel:select(i),n)
  if(i<26)mesh.geometry.setAttribute('clockAt',new T.InstancedBufferAttribute(new Float32Array(n),1).setUsage(T.DynamicDrawUsage))
  mesh.count=0;mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=i===26?10:i>=14&&i<=19?9:439
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.setColorAt(0,rgb)
  mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  fx.root.add(mesh)
  return mesh
 })
 const pack74=matpack74(all.get('mm'),{camera:fx.s.camera})
 const surface=geometry74(fx,pack74.materials,pack74.forkBytes,{inspect:__TEST__})
 fx.freeCast78=()=>{surface.dispose();pack74.dispose()}
 if(__TEST__)fx.stats78=surface.stats
 const raw=new Float32Array(e.memory.buffer,e.readMarks(),17*24576)
 const telemetry=fx.coronaStats={rows:0,models:0,blades:0,lost:0,loss:{},peak:0,clips:[]}
 function start(){
  pack74.update(fx.s.camera,{exposure:1});surface.begin();telemetry.rows=0;telemetry.models=telemetry.blades=0;telemetry.clips.length=0
  for(let batch of stack)batch.count=0
 }
 function push(foe,motion=-1){
  let max=e.capacity()
  telemetry.lost+=e.dropped();telemetry.rows+=max;telemetry.peak=Math.max(telemetry.peak,max)
  for(let j=0;j<max;j++){
   const x=j*17,k=raw[x],angle=raw[x+10],intensity=raw[x+14],phase=raw[x+16]
   if(surface.mark?.(raw,x,motion,foe,e))continue
   pivot.fromArray(raw,x+1);aim.fromArray(raw,x+4);rgb.fromArray(raw,x+11)
   if(k>=60){
    surface.line(k-60,pivot,aim,raw[x+7],raw[x+8],rgb,intensity,rgb,raw[x+15],phase,motion)
   }else if(k>=30){
    if(foe)continue
    surface.sprite(k-30,pivot,raw[x+7],raw[x+8],angle,rgb,intensity,phase)
   }else{
    const m=stack[k]
    if(m.count>=limits[k]){telemetry.lost++;telemetry.loss[k]=(telemetry.loss[k]||0)+1;continue}
    if(__TEST__){
     const usage82=telemetry.usage82??={}
     usage82[k]=Math.max(usage82[k]||0,m.count+1)
    }
    const i=m.count++,long=shifted.includes(k)?Z:X
    if(k===26){
     telemetry.blades++
     rgb.setRGB(1,1,1)
    }else{
     m.geometry.attributes.clockAt.setX(i,phase)
     telemetry.models++
     rgb.multiplyScalar(intensity)
    }
    mtx.position.copy(pivot);mtx.scale.fromArray(raw,x+7)
    // Construct an orthonormal basis in the same convention as the native decoder.
    across.crossVectors(Z,aim)
    if(across.lengthSq()<1e-7)across.set(0,1,0)
    else across.normalize()
    const vertical=axisY.crossVectors(aim,across).normalize()
    if(long===X)basis.makeBasis(aim,across,vertical)
    else basis.makeBasis(axisX.crossVectors(across,aim),across,aim)
    mtx.quaternion.setFromRotationMatrix(basis);mtx.rotateOnAxis(long,angle)
    mtx.updateMatrix();m.setMatrixAt(i,mtx.matrix);m.setColorAt(i,rgb)
   }
  }
 }
 const basis=new T.Matrix4(),axisX=v(),axisY=v()
 function finish(){
  surface.flush()
  telemetry.quadLoss=surface.loss
  for(const mesh of stack){
   if(mesh.count&&mesh.geometry.attributes.clockAt)mesh.geometry.attributes.clockAt.needsUpdate=true
   mesh.visible=mesh.count>0
   if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true}
  }
 }
 return {start,push,finish,surface,telemetry}
}
const has=(a,id)=>a.clip.ev.some(([k,t,d,n])=>k==='buff'&&id===n&&a.t>=t&&a.t<t+d)
const gate=(a,id)=>id===0||id===-800014?!id||![800014,800015,800016,800017].some(k=>has(a,k)):id<0?!has(a,-id):has(a,id)
const lifespan=(k,d)=>d>.0001?d:k===30?1.76:k===21||k===34?.83:k===20||k===33?.56:k===26||k===27?1.02:k===25||k===35?.55:k===24?.53:.36
// Existing hero motion and T_Streak_Soft_Trail_06, additive layer 11.
function edges101(fx,surface){
 const windows101={"Light":[[[0.468735009431839,1.9601459801197052],[2.4713966846466064,2.979902982711792]],[[0.7806860208511353,1.0589890480041504]]],"Chain":[[[0.4402121901512146,1.7780980467796326],[2.329200506210327,3.667086601257324]],[[0.5918350219726562,1.8385130167007446],[2.3810009956359863,2.767003059387207]]]},path101=[[66, 65, 64, 43, 42, 41, 40, 6, 5, 4, 3, 1, 0], [31, 10, 9, 8, 7, 6, 5, 4, 3, 1, 0]]
 const lanes=[0,1].map(()=>({i:0,n:0,key:-1,points:Array.from({length:48},()=>({tip:v(),axis:v(),time:0,weight:0}))}))
 const qa=new T.Quaternion(),qb=new T.Quaternion(),scale=v(),off=v(),step=v(),previous=v(),corners=[v(),v(),v(),v()]
 const scratch=v(),up=v(0,0,1)
 let owner=null,oldT=0,oldClock=0,oldYaw=0
 const bands=[
  // outer edge, inward extent, tint gain, transverse mask range.
  [5,67,.102,.393,.993],[3.6,12,.155,.005,.991],[-14,31,.044,.005,.991]
 ]
 function locate(dst,side,rig,clip,at,u,world,yaw){
  const tip=dst.tip,axis=dst.axis,path=path101[side]
  if(side)tip.set(0,0,234.97906)
  else tip.set(-11.877,-.002,261.572)
  axis.set(0,0,1)
  if(u>=.999999){
   const mat=rig.bones[path[0]].matrixWorld
   tip.applyMatrix4(mat);axis.transformDirection(mat)
   tip.set(-tip.z,tip.x,tip.y);axis.set(-axis.z,axis.x,axis.y)
   return
  }
  // Intermediate animation samples, not a straight chord through the actor.
  // Only traverse the 11 / 13 bones that lead to the real weighted tip.
  const f=Math.min(1,at/clip.duration)*(clip.n-1),j=Math.min(clip.n-2,Math.floor(f)),k=f-j,x=clip.frames
  for(let h=0;h<path.length;h++){
   const i=path[h],l=j*clip.sz+i*10,r=l+clip.sz
   qa.fromArray(x,l+3).slerp(qb.fromArray(x,r+3),k).normalize()
   scale.set(mix(x[l+7],x[r+7],k),mix(x[l+8],x[r+8],k),mix(x[l+9],x[r+9],k))
   if(i===65)off.set(0,0,0)
   else off.set(i?mix(x[l],x[r],k):0,i?mix(x[l+1],x[r+1],k):0,mix(x[l+2],x[r+2],k))
   tip.multiply(scale).applyQuaternion(qa).add(off);axis.multiply(scale).applyQuaternion(qa)
  }
  const a=oldYaw+Math.atan2(Math.sin(yaw-oldYaw),Math.cos(yaw-oldYaw))*u
  tip.applyAxisAngle(up,a).add(off.lerpVectors(previous,world,u));axis.applyAxisAngle(up,a).normalize()
 }
 function submit(item,l,r,ul,ur,wl,wr,scaleSide){
  const {position,uv,tint,phase}=item.geo.attributes
  for(let band=0;band<bands.length;band++){
   if(item.i>=item.n)return
   const spec=bands[band],k=4*item.i++
   const outer=spec[0]*scaleSide,inner=-spec[1]*scaleSide,amp=spec[2]
   corners[0].copy(l.tip).addScaledVector(l.axis,outer)
   corners[1].copy(l.tip).addScaledVector(l.axis,inner)
   corners[2].copy(r.tip).addScaledVector(r.axis,inner)
   corners[3].copy(r.tip).addScaledVector(r.axis,outer)
   for(let n=0;n<4;n++){
    const v=corners[n],gain=Math.min(1,amp*(n<2?wl:wr))
    position.setXYZ(k+n,v.x,v.y,v.z)
    uv.setXY(k+n,.125+.805*(n<2?ul:ur),n===0||n===3?spec[3]:spec[4])
    tint.setXYZW(k+n,.84,.91,1,Math.floor(gain*255.999)/255)
    phase.setXY(k+n,0,0)
   }
  }
 }
 function draw(lane,side,now,envelope){
  const item=surface.entries[11]
  if(!item||lane.n<2)return
  let r=lane.points[lane.i],distance=0
  const life=side?.083:.101,arc=side?174:258,scaleSide=side?.535:1
  let ur=Math.max(0,(now-r.time)/life)
  if(ur>=1)return
  for(let j=1;j<lane.n&&j<=30;j++){
   const l=lane.points[(lane.i+48-j)%48]
   distance+=l.tip.distanceTo(r.tip)
   const ul=Math.min(1,Math.max((now-l.time)/life,distance/arc)),wr=r.weight*envelope*(1-ur*ur),wl=l.weight*envelope*(1-ul*ul)
   if(Math.max(wl,wr)>.035&&ul>ur+.0001)submit(item,l,r,ul,ur,wl,wr,scaleSide)
   if(ul>=1)break
   r=l;ur=ul
  }
 }
 return c=>{
  const rig=c.p.rig,a=c.p.action,win=windows101[a?.name],now=c.time
  if(!win){owner=null;return}
  const t=a.t,world=rig.body.position,yaw=rig.body.rotation.z
  const dt=now-oldClock,dc=t-oldT
  const cut=owner!==a||dt<0||dc<0||dt>.102||dc>.155||previous.distanceToSquared(world)>90000
  for(let side=0;side<2;side++){
   const lane=lanes[side],rows=win[side]
   let selector=-1
   for(let j=0;j<rows.length;j++)if(t>=rows[j][0]&&t<rows[j][1]){selector=j;break}
   if(side&&!rig.gear?.[0]?.visible)selector=-1
   if(cut||lane.key!==selector)lane.n=0
   lane.key=selector
   if(selector<0)continue
   const [start,end]=rows[selector]
   if(dc>1e-6&&dt>1e-6||cut){
    const begin=cut?t:Math.max(oldT,start),n=Math.max(1,Math.min(40,Math.ceil((t-begin)*300)))
    for(let j=!cut&&!lane.n&&t>begin+1e-5?0:1;j<=n;j++){
     const at=mix(begin,t,j/n),u=cut||j===n?1:Math.max(0,(at-oldT)/dc)
     const last=lane.points[lane.i],idx=(lane.i+1)%48,node=lane.points[idx]
     locate(node,side,rig,a.clip,at,u,world,yaw)
     node.time=oldClock+dt*u;node.weight=0
     if(lane.n){
      step.subVectors(node.tip,last.tip)
      const len=step.length(),elapsed=node.time-last.time
      if(len<.20||elapsed<1e-6)continue
      if(len>228||elapsed>.067||node.axis.dot(last.axis)<.10)lane.n=0
      else{
       const lateral=scratch.crossVectors(step,node.axis).length()/elapsed
       node.weight=smooth(lateral,620,2450)
       if(lane.n===1)last.weight=node.weight
      }
     }
     lane.i=idx;lane.n=Math.min(48,lane.n+1)
    }
   }
   draw(lane,side,now,smooth(end-t,0,.042)*smooth(t-start,0,.021))
  }
  previous.copy(world);oldYaw=yaw;oldT=t;oldClock=now;owner=a
 }
}

export async function ornaments(fx,key){
 const bytes=Uint8Array.from(atob(lensData.data),ch=>ch.charCodeAt(0))
 const curves=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},key,bytes.subarray(12))))
 const lookup=(arr,t,n=1,k=0)=>{
  const z=clamp(t)*(arr.length/n-1),i=Math.floor(z)
  return mix(arr[i*n+k],arr[(i+1)*n+k]??arr[i*n+k],z-i)
 }
 const b=all.get('u'),timeline=b.data.timeline
 const unit80=b.get(b.data.unit80)
 const {exports:e}=await WebAssembly.instantiate(await WebAssembly.compile(unit80))
 const phase78=b.get(b.data.skillPhase78)
 const phaseAt78=(e.__heap_base.value+131072+b.data.ranks[1]+15)&~15
 if(phase78.byteLength!==e.tellBytes()||phase78.byteLength+phaseAt78>e.memory.buffer.byteLength)throw Error('技能轨迹缓存长度异常')
 new Uint8Array(e.memory.buffer,phaseAt78,phase78.byteLength).set(phase78)
 if(!e.bindPhase(phaseAt78,phase78.byteLength))throw Error('技能轨迹加载失败')
 const field=resolveField(fx,b,e),shaft=makeShaft(fx)
 const blade101=edges101(fx,field.surface)
 const marks=new Float32Array(e.memory.buffer,e.readMarks(),17*24576)
 const mem=new Float32Array(e.memory.buffer)
 const [normal,white,tile,strength,roughness,metalness,gain,...tint]=b.data.steel
 const [n,em]=await Promise.all([b.tex(normal),b.tex(white)])
 n.repeat.setScalar(tile)
 const metal=fx.steel
 metal.color.fromArray(tint);metal.emissive.setRGB(gain,gain,gain);metal.emissiveMap=em
 metal.normalMap=n;metal.normalScale.set(strength,-strength);metal.roughness=roughness;metal.metalness=metalness
 let bound=false
 const localFX=fx.s.surge={focus:new T.Vector4(),tone:new T.Vector4(),echo:new T.Vector4(),power:new T.Vector4()}
 const optical=nativeLight(e,mem,fx,localFX)
 const grade63=await bindEmission63(fx,e,b.get(b.data.zp))
 const put=(u,k,x)=>x.toArray(mem,u+k*3)
 const orient63=(base,rot,pitch,yaw,roll)=>{
  const r=Math.PI/180
  rot.multiply(new T.Quaternion().setFromEuler(new T.Euler(-roll*r,-pitch*r,yaw*r,'ZYX')))
  put(base,16,v(1,0,0).applyQuaternion(rot))
  put(base,17,v(0,1,0).applyQuaternion(rot))
  put(base,18,v(0,0,1).applyQuaternion(rot))
 }
 const screen=(p,out,edge)=>{
  const point=view(p).project(fx.s.camera)
  out.setComponent(edge,clamp(.5+.5*point.x,-.12,1.12));out.setComponent(edge+1,clamp(.5+.5*point.y,-.12,1.12))
 }
 // Source HighLightEmitter. Use the same 120 Hz table and event time
 // as the native effect. One shared point light remains in the scene.
 const flyLamp82=Float32Array.from([0.0,400.0,397.1991,394.3982,391.2599,383.8487,376.4374,368.5691,358.0347,347.5003,336.6068,324.4365,312.2661,300.0522,287.7332,275.4141,263.5848,252.6042,241.6236,231.8836,223.7287,215.5738,209.628,205.7861,201.9441,199.3053,197.5187,195.732,193.75,191.6667,189.5833,187.5,185.4167,183.3333,181.25,179.1667,177.0833,175.0,172.9167,170.8333,168.75,166.6667,164.5833,162.5,160.4167,158.3333,156.25,154.1667,152.0833,150.0,147.9167,145.8334,143.75,141.6667,139.5834,137.5,135.4167,133.3334,131.25,129.1667,127.0834,125.0,122.9167,120.8334,118.75,116.6667,114.5834,112.5,110.4167,108.3334,106.25,104.1667,102.0834,100.0001,97.91673,95.8334,93.75007,91.66673,89.5834,87.50007,85.41673,83.33341,81.25008,79.16675,77.08341,75.00008,72.91675,70.83342,68.75009,66.66676,64.58343,62.5001,60.41676,58.33343,56.2501,54.16677,52.08344,50.00011,47.91678,45.83345,43.75011,41.66679,39.58346,37.50013,35.41679,33.33345,31.25012,29.16678,27.08345,25.00013,22.9168,20.83347,18.75014,16.6668,14.58347,12.50014,10.41681,8.333479,6.250149,4.16682,2.08349,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0])
 const ranks=connectRanks(fx,b,e,field.telemetry)
 const seen=new WeakMap()
 function emit(u,other,foe,c){
  const a=u.action,t=a?.t||0,name=a?.name||''
  const rig=u.rig,pin=k=>rig.pin(k),target=other.rig.pin('pelvis')
  const motion=foe?-1:name==='Storm'?4:(a?.skill??-1)
  const base=e.stage(c.time,t,motion,+foe)/4
  // A fresh ArcRig is zeroed each frame in native code. No previous shot
  // may provide the next actor's orientation, source, or lens controls.
  mem.fill(0,base,base+144)
  const camera=fx.s.camera
  put(base,21,local(camera.getWorldDirection(v())).multiplyScalar(1/camera.projectionMatrix.elements[0]))
  const lens=local(camera.position)
  e.beamView(lens.x,lens.y,lens.z)
  const H=u.p
  put(base,0,H);put(base,1,forward(u.yaw));put(base,2,target);put(base,3,other.p)
  if(foe){
   put(base,4,pin('e3'));put(base,5,pin('e4'));put(base,6,pin('e2'));put(base,7,pin('e2'))
   put(base,8,pin('e1'));put(base,9,pin('e0'));put(base,13,pin('aim'))
  }else{
   const eye=pin('a6'),back=pin('a7')
   put(base,4,pin('a13'));put(base,5,pin('a12'));put(base,6,eye);put(base,7,pin('a11'))
   put(base,8,pin('a1'));put(base,9,pin('a0'));put(base,10,pin('a10'))
   put(base,11,back);put(base,12,pin('a8'));put(base,13,pin('a4'));put(base,14,pin('a5'));put(base,15,rig.opticalAxis())
   const {focus,tone,echo,power}=localFX
   tone.set(0,0,1,1);echo.set(1,0,0,0);power.set(0,0,0,0)
   screen(eye,focus,0);screen(back,focus,2)
   optical.begin(a,eye,rig.opticalAxis(),c)
   if(name==='Storm'){
    // z15. Same joint as a0, using the original long socket's local offset.
    const hold15=mem[base+66],hy15=mem[base+67],hz15=mem[base+68]
    if(t>=19.736&&t<20.18){
     const bone15=rig.bones[rig.pins.a0[0]??64]
     put(base,22,local(v(-7.8227858543396,-1.0526052252046725e-11,657.8261108398438).applyMatrix4(bone15.matrixWorld)))
    }
    e.charge()
    mem[base+66]=hold15;mem[base+67]=hy15;mem[base+68]=hz15
    screen(pin('a5'),focus,0)
    screen(pin('a5'),focus,2)
   }
   if(name==='Fly')power.w=Math.max(0,...[.84,2.391,4.275,5.907].map(k=>1-smooth(Math.abs(t-k),0,.27)))
   // The contact projection runs after both emitters below.
   for(let s of fx.shots){
    if(s.beam){
     optical.draw(s,a,base)
     // Action-scoped, so retries and interrupted casts cannot inherit a trail.
     if(name==='Eye'&&s.id===80000001&&s.owner===a&&s.age>=0&&
        (!a.embers88||s.age<s.life&&t-s.born<s.life)){
      const heading=rig.opticalAxis()
      const cast=eye.clone().sub(pin('a11')).normalize().multiplyScalar(2.35).add(eye).addScaledVector(heading,4.1)
      const axis=s.end.clone().sub(cast)
      const len=axis.length()
      if(len>=29&&len<=4100&&axis.dot(heading)>.01*len){
       const m=a.embers88??={birth:cast.clone(),first:s.end.clone(),last:cast.clone(),end:s.end.clone()}
       m.last.copy(cast);m.end.copy(s.end);m.touch=+!!s.surface
      }
     }
    }else{
     const {src:h,p:z}=s,d=s.dir||s.end.clone().sub(z).normalize()
     if(s.age<0||s.age>=s.life)continue
     if(s.volley43)e.rain(h.x,h.y,h.z,z.x,z.y,z.z,d.x,d.y,d.z,s.age,s.wait,s.life,+!!s.hit)
     else{
      if(s.id===80009904&&s.owner===a&&a&&!a.fly63)a.fly63={h:h.clone(),d:d.clone(),born:c.time-s.age}
      e.flight(s.id,h.x,h.y,h.z,z.x,z.y,z.z,d.x,d.y,d.z,s.age,s.wait,s.life,+!!s.hit)
     }
    }
   }
   if(name==='Eye'&&a.embers88){
    const {birth:h,first:f,last:l,end:q,touch}=a.embers88
    e.eyeResidualWeb88(h.x,h.y,h.z,f.x,f.y,f.z,l.x,l.y,l.z,q.x,q.y,q.z,touch)
   }
   if(name==='Fly'&&a.fly63){
    const {h,d,born}=a.fly63
    e.flyLine63(h.x,h.y,h.z,d.x,d.y,d.z,c.time-born-.072)
   }
  }
  if(!foe&&(name==='Eye'||name==='Ray')){
   const existing=timeline[0][1][name]||[]
   for(const [start,end] of clocks[name].warm){
    if(t<start||t>=end||existing.some(([k,,,at])=>k===0&&Math.abs(at-start)<.001))continue
    const joint=pin('a6')
    e.command(0,joint.x,joint.y,joint.z,0,0,0,0,0,0,start,end-start,0,0)
    fx.charge=Math.max(fx.charge,clamp((t-start)/(end-start)))
   }
  }
  let ordinal=-1
  for(const [k,joint,id,start,duration,x,y,z,pitch,yaw,roll,index]of timeline[+foe][1][name]||[]){
   const row=!foe&&name==='Storm'?k===58?0:k===59?1:k===54?2:k===53?3:k===8?4:-1:-1
   if(row<0&&k>=48)continue
   ++ordinal
   if(row>=0){
    const age=e.wallFrame(t)-e.wallFrame(start)
    if(age<0||age>(row===3?6.84:4.95))continue
    const rot=rig.jointRotation(joint)
    let point=pin(joint).add(v(x,y,z).applyQuaternion(rot))
    if(row<2){
     orient63(base,rot,pitch,yaw,roll)
     const cache=a.still??=new Map()
     if(!cache.has(index))cache.set(index,point.clone())
     point=cache.get(index)
     if(row===0)a.light22=age>=2.3?null:{p:point,at:age,foot:e.wallFrame(t)-e.wallFrame(20.022232055664062)}
     if(row===0&&age<.18)fx.collapse={pt:point.clone().add(v(0,0,-30)),at:c.time-age}
    }else{
     put(base,19,point)
     const face=forward(u.yaw)
     put(base,16,face);put(base,17,v(-face.y,face.x,0));put(base,18,Z)
     point=u.p
    }
    e.later(point.x,point.y,point.z,row,start)
    if(__TEST__)field.telemetry.clips.push(k)
    continue
   }
   const age=t-start,span=/* Eye97 */ k===0&&name==='Eye'&&duration>.099999&&duration<.100001?.98310506-.71643317:k===16&&name==='Fly'&&duration>2.57703&&duration<2.57706?duration+.65:
    k===20&&name==='Fly'&&start>5.4?1.53:lifespan(k,duration)
   if(age<0||age>=span||!gate(a,id))continue
   let pt=pin(joint)
   if(!foe&&k===8&&name==='Fly'){
    const sec82=e.beamClock(1,t)-e.beamClock(1,start)
    if(sec82>=0&&sec82<1.02){
     fx.flyLum82=flyLamp82[Math.floor(sec82*120)]*12.566371
     fx.flySite82=pt
    }
   }
   if(k===8||k===7||k===26||k===27||k===9||k===29||k===30||k===10){
    orient63(base,rig.jointRotation(joint),pitch,yaw,roll)
    put(base,19,k===7&&rig.pins.FX_Weapon_shandian!=null?pin('FX_Weapon_shandian'):pt)
   }
   if(k===0)fx.charge=Math.max(fx.charge,clamp(age/span))
   if(duration<.0001&&(k===20||k===21||k===24||k===25||k===26||k===27||k===30||k>=33)){
    const cache=a.still??=new Map()
    if(!cache.has(index))cache.set(index,pt.clone())
    if(!foe&&name==='Fly'&&(k===26||k===27)){
     // Non-attached emitters retain the complete rotation at birth.
     const slot89=-76000000-index
     if(!cache.has(slot89))cache.set(slot89,mem.slice(base+48,base+57))
     mem.set(cache.get(slot89),base+48)
    }
    pt=cache.get(index)
   }
   const before=e.capacity()
   e.command(k,pt.x,pt.y,pt.z,x,y,z,pitch,yaw,roll,start,duration,id,ordinal)
   if(__TEST__){
    field.telemetry.clips.push(k)
    if(window.review?.auditing){
     if(!seen.has(a))seen.set(a,new Map())
     const reports=seen.get(a)
     if(!reports.has(index)){
      const m={name,k,index,id,start,duration,first:t,last:t,frames:0,peak:0,spot:[pt.x,pt.y,pt.z]}
      reports.set(index,m);(window.review.cueLog??=[]).push(m)
     }
     const q=reports.get(index)
     q.last=t;q.frames++;q.peak=Math.max(q.peak,e.capacity()-before+([5,6,29].includes(k)?field.telemetry.ranks:0))
    }
   }
  }
  if(!foe){
   e.filterBody()
  }
  field.push(foe,motion)
 }
 return function update(c){
  const {p,e:foe}=c
  if(!bound){[p,foe].forEach((u,i)=>Object.assign(u.rig.pins,timeline[i][0]));bound=true}
  field.start();fx.charge=0;optical.clear()
  // These four IDs come from the same welded motion table as the skin.
  const points=e.survey()/4
  if(p.action||fx.shots.length||fx.collapse){
   const add=(i,k)=>local(v().setFromMatrixPosition(p.rig.bones[k].matrixWorld)).toArray(mem,points+3*i)
   add(0,78);add(1,79);add(2,77);add(3,6)
  }
  const protection=e.sampleSpace()
  shaft.clear()
  ranks(p,foe)
  renderBurst78(fx,field.surface)
  if(!fx.site78&&!fx.incoming&&p.action?.name!=='Eye'&&p.action?.name!=='Ray'&&fx.hitSpot&&fx.impactAge<.21&&fx.hitSkill!==0&&fx.hitSkill!==3){
   const t=fx.impactAge/.21
   const color=fx.hitTint??new T.Color(1,.67,.214)
   field.surface.sprite(0,fx.hitSpot,111+79*t,88+61*t,.18,color,1-t)
   field.surface.sprite(0,fx.hitSpot,210,17,.11,new T.Color(1,.96,.81),.68*(1-t))
  }
  if(p.action||fx.shots.length||fx.collapse||c.time<fx.afterStorm)emit(p,foe,false,c)
  else{
   localFX.power.set(0,0,0,0);localFX.tone.set(0,0,1,1);localFX.echo.set(1,0,0,0)
  }
  if(foe.action){emit(foe,p,true,c);enemyStroke(shaft,foe,c,fx)}
  shaft.finish()
  blade101(c)
  field.finish()
  if(__TEST__&&window.review?.auditing){
   const a=new Int32Array(mem.buffer,protection,6)
   const stats=field.telemetry.clearance??={}
   const key=p.action?.name||'tail'
   const x=stats[key]??=[0,0,0,0,0,0,0,0]
   for(let j=0;j<6;j++)x[j]+=a[j]
   x[6]++
   if(a[1]||a[2]||a[5])x[7]++
   ;(window.review.clearLog??=[]).push([key,p.action?.t||0,...a])
  }
  localFX.active=!!(field.telemetry.rows||fx.sparks78?.length||fx.impactAge<.21||localFX.echo.z>.001||localFX.power.w>.001)
  fx.ribbon.material.opacity=.28
  grade63(c)
 }
}

// Drive the native emitters with simulation state from Effects.step. Do not
// derive shot times from display ticks: pause, cancels and frame skips matter.
function nativeLight(e,mem,fx,localFX){
 const words=new Int32Array(mem.buffer)
 const scratch=new Float32Array(144)
 const camera=fx.s.camera
 const span=(t,a,b,c,d)=>smooth(t,a,b)*(1-smooth(t,c,d))
 const frustum=localFX.beam={enabled:false,column:new T.Vector3(),height:0,front:new T.Vector3(),zenith:new T.Vector3(),
                           flow:new T.Vector3(),vortex:new T.Vector3()}
 const clear=()=>{
  frustum.enabled=false;frustum.column.set(0,0,0);frustum.height=0
  frustum.front.set(0,0,0)
  frustum.zenith.set(0,0,0)
  frustum.flow.set(0,0,0)
  frustum.vortex.set(0,0,0)
  if(__TEST__)fx.inspectBeam=null
 }
 const begin=(a,eye,axis,c)=>{
  const lens=local(camera.position)
  e.beamView(lens.x,lens.y,lens.z)
  if(a?.name!=='Eye'&&a?.name!=='Ray')return
  const eye69=local(view(eye).applyMatrix4(camera.matrixWorldInverse))
  // Source behind the camera must never project an eye flare onto the floor.
  frustum.enabled=eye69.x>camera.near
  if(a.name==='Ray'&&frustum.enabled){
   const hero=c.p.p
   const floor=c.ground.floor(hero.x,hero.y)
   frustum.height=Number.isFinite(floor)?Math.max(0,lens.z-floor):0
   frustum.column.copy(local(v(0,1,0).transformDirection(camera.matrixWorldInverse)))
  }
  const t=a.t,sight=smooth(lens.sub(eye).normalize().dot(axis),-.43,.14)
  const {tone,power}=localFX
  let weight=0
  for(const [at,,id] of clocks[a.name].shot){
   const age=t-at
   weight=Math.max(weight,sight*span(age,-.42,-.015,.035,.184))
   if(id===80000001){
    const gate=span(age,-.002,.012,.0507,.0815)
    tone.x=-gate*weight*e.beamPulse(0,Math.max(0,age))
   }else{
    const second=at>4
    const gap=e.beamClock(3,t)-e.beamClock(3,at)
    if(gap<=-.05||gap>=(second?1.49:1.20))continue
    const stop=second?1.409:1.112
    frustum.front.set(gap+.10,second?-1:1,0)
    power.w=Math.max(power.w,.15*span(gap,-.04,.01,stop-.268,stop))
   }
  }
  power.w=Math.max(power.w,.30*weight)
  tone.y=-weight
 }
 const draw=(s,a,base)=>{
  if(!a||s.owner!==a||s.age<0||!(s.life>0))return
  const h=s.beamTrail
  const sweep=s.id===80000002||s.id===80000005
  const motion=a.name==='Storm'?4:a.skill
  const at=e.beamClock(motion,s.born)
  const age=s.beamSeconds=e.beamClock(motion,a.t)-at
  const life=e.beamClock(motion,s.born+s.life)-at
  const contact=sweep?h?.touch||0:+!!s.surface
  const from=base+33
  scratch.set(mem.subarray(base,base+144))
  const start=e.capacity()
  const ptr=e.beamState(h?.n||0,h?.count||0,+!!contact,+!!s.second)/4
  try{
   if(s.second){
    const u=s.second,r=u.rig
    u.p.toArray(mem,base);forward(u.yaw).toArray(mem,base+3)
    r.pin('eye_m_01').toArray(mem,base+18);r.pin('head').toArray(mem,base+21)
    r.pin('spine_02').toArray(mem,base+39);r.pin('eye_m_03').toArray(mem,base+42)
    r.opticalAxis().toArray(mem,base+45)
   }
   // The historical pose slots replace the camera vector in this private
   // light rig. Copy all 16 entries, including zero samples during warm-up.
   mem.fill(0,base+48,base+144)
   if(h){
    if(sweep&&motion===3){
     h.anchor.toArray(mem,from)
     h.aim.toArray(mem,from+3)
    }
    mem.set(h.prior,base+48)
    for(let i=0;i<h.count;i++){
     const off=5*i,out=ptr+off
     mem[out]=h.trail[off]
     mem[out+1]=h.trail[off+1]
     mem[out+2]=h.trail[off+2]
     mem[out+3]=e.beamClock(motion,s.born+h.trail[off+3])-at
     words[out+4]=h.trail[off+4]
    }
   }
   e.beam(s.end.x,s.end.y,s.end.z,s.age,s.life,+sweep)
  }finally{
   mem.set(scratch,base)
   e.beamState(0,-1,0,0)
  }
  if(motion===3){
   const off=s.born>4?Math.max(0,(age-life-.244)*1.044):Math.max(0,age-life)*1.72
   const target=s.end.clone().sub(s.p)
   frustum.zenith.copy(local(view(s.p).applyMatrix4(camera.matrixWorldInverse)))
   frustum.flow.copy(local(view(target).transformDirection(camera.matrixWorldInverse)))
   const head74=Math.max(0,age)+(s.born>4?.038*smooth(age,0,.012)*(1-smooth(age,.04,.119)):0)
   frustum.vortex.set(target.length()*e.beamPulse(1,head74),
    e.beamPulse(2,Math.max(0,off-.073))*smooth(age,0,.047),frustum.height)
  }
  localFX.power.w=Math.max(localFX.power.w,.69*Math.min(1,s.age*9,(s.life-s.age)*12))
  if(s.age<s.life)fx.charge=1
  if(__TEST__){
   // The first node and measured half-width of the rendered primary band.
   const rows=e.readMarks()/4
   const band=sweep?106:103
   fx.inspectBeam=null
   for(let i=start;i<e.capacity();i++){
    const j=rows+17*i
    if(mem[j]!==band)continue
    const first=v().fromArray(mem,j+1),last=v().fromArray(mem,j+4)
    fx.inspectBeam=[age,first.distanceTo(s.p),mem[j+7],first.distanceTo(last),first.toArray(),last.toArray()]
    break
   }
  }
 }
 return {clear,begin,draw}
}
