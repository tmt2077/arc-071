import {castDynamics} from './castDynamics.js'
import clocks from './clock159.json'
const [[gradeStart,gradeEnd],[echoStart,echoEnd]]=clocks.Storm.post
const discharge=clocks.Storm.shot.find(row=>row[2]===80009998)[0]
import lensData from './lens158.json'
import * as T from 'three'
import {layers} from './glints.js'
import {all, v, view, local, forward, clamp, smooth, mix} from './loader.js'
import code from './arcs.wasm'
import {connectRanks} from './ranks.js'

const build=WebAssembly.compile(code)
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
 const limits=[48,50,64,75,44,22,48,18,24,24,15,46,16,8,4,4,4,4,4,4,6,6,6,6,10,28,112]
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
 const surface=layers(fx,b)
 const raw=new Float32Array(e.memory.buffer,e.readMarks(),17*6144)
 const telemetry=fx.coronaStats={rows:0,models:0,blades:0,lost:0,loss:{},peak:0,clips:[]}
 function start(){
  surface.begin();telemetry.rows=0;telemetry.models=telemetry.blades=0;telemetry.clips.length=0
  for(let batch of stack)batch.count=0
 }
 function push(){
  let max=e.capacity()
  telemetry.lost+=e.dropped();telemetry.rows+=max;telemetry.peak=Math.max(telemetry.peak,max)
  for(let j=0;j<max;j++){
   const x=j*17,k=raw[x],angle=raw[x+10],intensity=raw[x+14],phase=raw[x+16]
   pivot.fromArray(raw,x+1);aim.fromArray(raw,x+4);rgb.fromArray(raw,x+11)
   if(k>=60){
    surface.line(k-60,pivot,aim,raw[x+7],raw[x+8],rgb,intensity,rgb,raw[x+15],phase)
   }else if(k>=30){
    surface.sprite(k-30,pivot,raw[x+7],raw[x+8],angle,rgb,intensity,phase)
   }else{
    const m=stack[k]
    if(m.count>=limits[k]){telemetry.lost++;telemetry.loss[k]=(telemetry.loss[k]||0)+1;continue}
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
const lifespan=(k,d)=>d>.0001?d:k===30?1.76:k===21||k===34?.83:k===20||k===33?.56:k===25||k===27||k===35?.55:k===24?.53:.36
export async function ornaments(fx,key){
 const bytes=Uint8Array.from(atob(lensData.data),ch=>ch.charCodeAt(0))
 const curves=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},key,bytes.subarray(12))))
 const lookup=(arr,t,n=1,k=0)=>{
  const z=clamp(t)*(arr.length/n-1),i=Math.floor(z)
  return mix(arr[i*n+k],arr[(i+1)*n+k]??arr[i*n+k],z-i)
 }
 const b=all.get('u'),timeline=b.data.timeline
 const {exports:e}=await WebAssembly.instantiate(await build)
 const field=resolveField(fx,b,e)
 const marks=new Float32Array(e.memory.buffer,e.readMarks(),17*6144)
 const mem=new Float32Array(e.memory.buffer)
 const [normal,white,tile,strength,roughness,metalness,gain,...tint]=b.data.steel
 const [n,em]=await Promise.all([b.tex(normal),b.tex(white)])
 n.repeat.setScalar(tile)
 const metal=fx.steel
 metal.color.fromArray(tint);metal.emissive.setRGB(gain,gain,gain);metal.emissiveMap=em
 metal.normalMap=n;metal.normalScale.set(strength,-strength);metal.roughness=roughness;metal.metalness=metalness
 let bound=false
 const localFX=fx.s.surge={focus:new T.Vector4(),tone:new T.Vector4(),echo:new T.Vector4(),power:new T.Vector4()}
 const put=(u,k,x)=>x.toArray(mem,u+k*3)
 const screen=(p,out,edge)=>{
  const point=view(p).project(fx.s.camera)
  out.setComponent(edge,clamp(.5+.5*point.x,-.12,1.12));out.setComponent(edge+1,clamp(.5+.5*point.y,-.12,1.12))
 }
 const ranks=connectRanks(fx,b,e,field.telemetry)
 const seen=new WeakMap()
 function emit(u,other,foe,c){
  const a=u.action,t=a?.t||0,name=a?.name||''
  const rig=u.rig,pin=k=>rig.pin(k),target=other.rig.pin('pelvis')
  const base=e.stage(c.time,t,a?.skill??-1,+foe)/4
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
   // The authored grade outlives the motion segment. Keep its time advancing
   // independently, starting only after the discharge was actually reached.
   if(name==='Storm')fx.afterStorm=t>=discharge?c.time+gradeEnd-t:-1000
   if(name==='Storm'||c.time<fx.afterStorm){
    const postTime=name==='Storm'?t:gradeEnd+c.time-fx.afterStorm
    const o=e.postGrades(postTime)/4
    tone.fromArray(mem,o);echo.set(mem[o+4],mem[o+5],smooth(postTime,1.26667,2.295)*(1-smooth(postTime,9.64,11.23351)),postTime)
    if(postTime<echoStart||postTime>=echoEnd)echo.y=0
    screen(pin('a5'),focus,0)
    power.x=smooth(postTime,gradeStart,echoStart)*(1-smooth(postTime,discharge,gradeEnd))
   }

   const sh=fx.collapse
   if(sh&&c.time>=sh.at&&c.time-sh.at<1.76){
    e.scatterAt(sh.pt.x,sh.pt.y,sh.pt.z,c.time-sh.at,1)
    power.y=1-smooth(c.time-sh.at,.02,.53)
    power.z=c.time-sh.at
    screen(sh.pt,focus,2)
   }
   power.w=(name==='Fly'?Math.max(0,...[.84,2.391,4.275,5.907].map(k=>1-smooth(Math.abs(t-k),0,.27))):0)
   if((name==='Eye'||name==='Ray')&&echo.z===0&&!(c.time<fx.afterStorm)){
    // The pulse surfaces are refractive only. Attenuate them behind the
    // skull and tie both pulses to their own launch, even under time warps.
    const sight=local(fx.s.camera.position).sub(eye).normalize().dot(rig.opticalAxis())
    let weight=0
    for(const [i,[start,end]] of clocks[name].shot.entries()){
     const [warm]=clocks[name].warm[i]
     weight=Math.max(weight,smooth(t,warm,start)*(1-smooth(t,start,end)))
    }
    tone.y=-weight*smooth(sight,-.43,.14)
    power.w=Math.max(power.w,-tone.y*.30)
   }
   for(let s of fx.shots){
    if(s.beam){
     const end=s.end
     const first=e.capacity()
     e.beam(end.x,end.y,end.z,s.age,s.life,+(s.id===80000002))
     // Adapt the four source emitter envelopes to the existing strip passes.
     // Width mapping is a browser approximation, applied before body clipping.
     const age=s.age/s.life
     for(let j=first;j<e.capacity();j++){
      const at=j*17,id=marks[at]-60
      const channel=[3,4,11,42].indexOf(id)
      if(channel<0||marks[at+8]<1)continue
      const lut=curves[channel],scale=lookup(lut[4]??lut[1],age)
      // A ribbon width spans both sides of the axis. Retain the narrow
      // socket connector and let the two glow passes share the source LUT.
      const gain=lut[4]?scale:lookup(curves[0][4],age)
      const span=Math.hypot(marks[at+4]-marks[at+1],marks[at+5]-marks[at+2],marks[at+6]-marks[at+3])
      if(span<41)continue
      const long=s.id===80000002
      const attack=1-smooth(s.age,.048,.23)
      const tail=smooth(s.age,s.life-.16,s.life)
      const size=(long?(s.born>4?2.85:2.12):2.6)*(1+.39*attack)*(1-.56*tail)
      const spine=channel<2
      marks[at+7]*=Math.sqrt(gain)*(spine?size*1.45:Math.sqrt(size))
      marks[at+8]*=gain*(spine?size*1.48:Math.sqrt(size))
      if(spine){marks[at+14]*=1.2;marks[at+15]*=1.2}
      if(lut[2])for(let k=0;k<3;k++)marks[at+11+k]*=lookup(lut[2],age,4,k)
     }
     power.w=Math.max(power.w,.69*Math.min(1,s.age*9,(s.life-s.age)*12))
     fx.charge=1
    }else{
     const {src:h,p:z}=s,d=s.dir||s.end.clone().sub(z).normalize()
     const begin=e.capacity()
     e.flight(s.id,h.x,h.y,h.z,z.x,z.y,z.z,d.x,d.y,d.z,s.age,s.wait,s.life,+!!s.hit)
     for(let j=begin;j<e.capacity();j++){
      const at=17*j,id=marks[at]-60
      if(id!==3&&id!==11)continue
      const width=s.final?1.14:s.rain?1.72:2.25
      marks[at+7]*=width;marks[at+8]*=width
     }
    }
   }
  }
  let leader=null
  for(const [k,joint,id,start,duration,x,y,z,pitch,yaw,roll,index]of timeline[+foe][1][name]||[]){
   const age=t-start,span=lifespan(k,duration)
   if(age<0||age>=span||!gate(a,id))continue
   let pt=pin(joint)
   if(k===0)fx.charge=Math.max(fx.charge,clamp(age/span))
   if(duration<.0001&&(k===20||k===21||k===24||k===25||k===30||k>=33)){
    const cache=a.still??=new Map()
    if(!cache.has(index))cache.set(index,pt.clone())
    pt=cache.get(index)
   }
   const before=e.capacity()
   e.command(k,pt.x,pt.y,pt.z,x,y,z,pitch,yaw,roll,start,duration,id,index)
   if(!foe&&k===9&&e.capacity()>before)leader=v().fromArray(marks,before*17+1)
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
   castDynamics(field.surface,u,target,pin,fx,leader,localFX.power)
   e.filterBody()
  }
  field.push()
 }
 return function update(c){
  const {p,e:foe}=c
  if(!bound){[p,foe].forEach((u,i)=>Object.assign(u.rig.pins,timeline[i][0]));bound=true}
  field.start();fx.charge=0
  // These four IDs come from the same welded motion table as the skin.
  const points=e.survey()/4
  if(p.action||fx.shots.length||fx.collapse){
   const add=(i,k)=>local(v().setFromMatrixPosition(p.rig.bones[k].matrixWorld)).toArray(mem,points+3*i)
   add(0,78);add(1,79);add(2,77);add(3,6)
  }
  const protection=e.sampleSpace()
  ranks(p,foe)
  if(fx.hitSpot&&fx.impactAge<.21){
   const t=fx.impactAge/.21
   const color=fx.hitTint??new T.Color(1,.67,.214)
   field.surface.sprite(0,fx.hitSpot,111+79*t,88+61*t,.18,color,1-t)
   field.surface.sprite(0,fx.hitSpot,210,17,.11,new T.Color(1,.96,.81),.68*(1-t))
  }
  if(p.action||fx.shots.length||fx.collapse||c.time<fx.afterStorm)emit(p,foe,false,c)
  else{
   localFX.power.set(0,0,0,0);localFX.tone.set(0,0,1,1);localFX.echo.set(1,0,0,0)
  }
  if(foe.action)emit(foe,p,true,c)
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
  localFX.active=!!(field.telemetry.rows||fx.impactAge<.21||localFX.echo.z>.001||localFX.power.w>.001)
  fx.ribbon.material.opacity=.28
 }
}
