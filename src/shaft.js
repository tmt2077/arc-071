import * as T from 'three'
import {clamp,v,smooth,mix,local} from './loader.js'
import clock from './clock159.json'

// Single-caster timing adaptation. Reference: 60 Hz recording, first ignition
// near frame 260, crossing at 336, split near 450, hot pass at 540, last
// visible trail near 825. Keep the original event order and socket curves.
const [[first,off],[second,done]]=clock.Ray.shot
const knots=[[0,0],[first,first],[first+76/60,2.77],[first+168/60,off],
 [first+190/60,second],[first+280/60,5.59],[first+565/60,done]]
export function sweepClock(elapsed){
 for(let i=1;i<knots.length;i++){
  const [end,to]=knots[i], [start,from]=knots[i-1]
  if(elapsed<=end)return mix(from,to,(elapsed-start)/(end-start))
 }
 return done+elapsed-knots.at(-1)[0]
}
const Y=v(0,1,0),Z=v(0,0,1)
const gold=new T.Color(1,.49,.054),fire=new T.Color(1,.24,.019),hot=new T.Color(1,.93,.69)
const rand=i=>{
 let a=(Math.imul(i,0x9e3779b9)+0xb5297a4d)|0
 a^=a>>>16;a=Math.imul(a,0x68e31da4);a^=a>>>13;return (a&65535)/65536
}
// Open tapered shells. Every ring is perpendicular to the beam in world
// space. Both ends converge to points. No cap, billboard or eye decal.
export function makeShaft(fx){
 const geo=new T.CylinderGeometry(1,1,1,12,14,true)
 const pos=geo.attributes.position
 const profile=[0,.009,.025,.048,.08,.17,.32,.5,.72,.86,.93,.96,.98,.994,1]
 for(let i=0;i<pos.count;i++){
  const t=profile[14-Math.floor(i/13)]
  const radius=Math.sqrt(smooth(t,0,.074)*smooth(1-t,0,.065))*(.71+.35*t)
  pos.setXYZ(i,pos.getX(i)*radius,t-.5,pos.getZ(i)*radius)
 }
 const mesh=new T.InstancedMesh(geo,fx.sparkMat,430)
 mesh.count=0;mesh.setColorAt(0,hot);mesh.frustumCulled=false;mesh.renderOrder=465
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.instanceColor.setUsage(T.DynamicDrawUsage)
 fx.root.add(mesh)
 // A separate, low-poly open tube batch keeps subpixel filaments continuous
 // on both renderers. Endpoints overlap only by the local thread radius.
 const wires=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,6,1,true),fx.sparkMat,1320)
 wires.count=0;wires.setColorAt(0,hot);wires.frustumCulled=false;wires.renderOrder=466
 wires.instanceMatrix.setUsage(T.DynamicDrawUsage);wires.instanceColor.setUsage(T.DynamicDrawUsage)
 fx.root.add(wires)
 const axis=v(),temp=new T.Object3D(),tint=new T.Color()
 function stroke(p,q,r,color,energy){
  if(energy<.001||r<.02||mesh.count>=mesh.instanceMatrix.count)return
  axis.subVectors(q,p)
  const length=axis.length()
  if(length<.15)return
  temp.position.lerpVectors(p,q,.5);temp.quaternion.setFromUnitVectors(Y,axis.multiplyScalar(1/length))
  temp.scale.set(r,length,r);temp.updateMatrix()
  mesh.setMatrixAt(mesh.count,temp.matrix)
  mesh.setColorAt(mesh.count++,tint.copy(color).multiplyScalar(energy))
 }
 function thread(p,q,r,color,energy){
  if(energy<.005||r<.05||wires.count>=wires.instanceMatrix.count)return
  axis.subVectors(q,p)
  const length=axis.length()
  if(length<.08)return
  temp.position.lerpVectors(p,q,.5)
  temp.quaternion.setFromUnitVectors(Y,axis.multiplyScalar(1/length))
  temp.scale.set(r,length+Math.min(r*.36,length*.12),r);temp.updateMatrix()
  wires.setMatrixAt(wires.count,temp.matrix)
  wires.setColorAt(wires.count++,tint.copy(color).multiplyScalar(energy))
 }
 function clear(){mesh.count=0;wires.count=0}
 function finish(){
  wires.visible=wires.count>0
  if(wires.visible)wires.instanceMatrix.needsUpdate=wires.instanceColor.needsUpdate=true
  mesh.visible=mesh.count>0
  if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
 }
 function draw(u,eye,head,fx,curves,lookup,body){
  clear()
  const a=u.action
  if(__TEST__)fx.inspectBeam=null
  if(!a||!u.hp||!['Eye','Ray'].includes(a.name))return
  const look=u.rig.opticalAxis()
  const start=eye.clone().addScaledVector(eye.clone().sub(head).normalize(),2.35).addScaledVector(look,4.1)
  const side=v().crossVectors(look,Z).normalize(),up=v().crossVectors(look,side)
  const record=clock[a.name]
  for(const [i,[on]] of record.shot.entries()){
   const warm=record.warm[i][0],t=a.t
   const k=smooth(t,warm,on)*(1-smooth(t,on,on+.08))
   if(k<=0)continue
   const p=start.clone().addScaledVector(look,6)
   for(let j=0;j<15;j++){
    const r=(a.age*3.71+rand(47+j))%1
    const angle=j*2.39996+r*.42
    const radial=side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle))
    const tail=p.clone().addScaledVector(radial,3+31*(1-r)**2).addScaledVector(look,8*(1-r))
    stroke(tail,tail.clone().lerp(p,.6),.44,gold,k*Math.sin(r*Math.PI))
   }
   stroke(start,p.clone().addScaledVector(look,k*13),1.3*k,hot,2*k)
  }
  for(const s of fx.shots){
   if(!s.beam||s.owner!==a)continue
   const dir=s.end.clone().sub(start),dist=dir.length()
   if(dist<41||dir.normalize().dot(look)<.06)continue
   const age=clamp(s.age/s.life),quick=s.id===80000001
   const power=smooth(s.elapsed,0,quick?.044:.087)*smooth(s.life-s.age,0,quick?.061:.078)
   const glow=quick?curves[5]:curves[0]
   const gain=lookup(glow[quick?1:4],age)
   const col=new T.Color(...[0,1,2].map(i=>lookup(glow[2],age,4,i))).lerp(gold,.68)
   // Reuse the exported glow envelope for the short attack overshoot.
   const w=(quick?1:1.035)*Math.sqrt(power)*(.94+.06*Math.sqrt(gain/2))*(1+.115*smooth(gain,2,9))
   const from=start.clone()
   // Clip the axis against the head, neck and upper chest proxies from arcs.h.
   let trim=0
   for(const [pt,r] of body){
    const h=pt.clone().sub(start),at=h.dot(dir),gap=(r+4)**2-h.lengthSq()+at*at
    if(gap>0)trim=Math.max(trim,at+Math.sqrt(gap))
   }
   if(trim>dist-32)continue
   from.addScaledVector(dir,trim)
   const end=s.end.clone()
   const len=from.distanceTo(end)
   const width=w*Math.min(1,len/172)
   if(__TEST__)fx.inspectBeam=[s.elapsed,trim,width,len,from.toArray(),end.toArray()]
   // Nested densities preserve a white centre with an amber outer scatter.
   for(let j=0;j<16;j++){
    const r=j/15
    stroke(from,end,(7.5+5.4*r+25*r*r)*width,r<.32?hot:r<.63?col:fire,
      power*(r<.32?.61:r<.63?.146:.048)*(1-r*r))
   }
   const across=v().crossVectors(dir,Z)
   if(across.lengthSq()<1e-5)across.set(1,0,0)
   across.normalize()
   const vertical=v().crossVectors(dir,across)
   // Two authored lightning ribbons. The radius LUT describes the spawn
   // cross-section, not world width. Project two strips of the original
   // tiled vector field into the plane orthogonal to the beam. At grazing
   // camera angles merge the filaments into the core to avoid a halo.
   const prev=v(),next=v(),clock=s.elapsed
   const sight=from.clone().sub(local(fx.s.camera.position)).normalize()
   const lateral=smooth(1-Math.abs(sight.dot(dir)),.012,.21)
   const steps=clamp(Math.ceil(len/12),32,170)
   for(const [j,rows] of curves[6].entries()){
    const phase=clock*(quick?22:12),frame=Math.floor(phase)%rows.length
    const now=rows[frame],after=rows[(frame+1)%rows.length]
    const spin=clock*(quick?6.15:2.83)+j*Math.PI+.58
    for(let i=0;i<=steps;i++){
     const x=i/steps,t=.025+.969*x
     const offset=i+clock*27,k=Math.floor(offset)%64,n=(k+1)%64
     const sample=axis=>mix(mix(now[k][axis],now[n][axis],offset%1),
       mix(after[k][axis],after[n][axis],offset%1),phase%1)
     const dx=sample(0),dy=sample(1)
     const r=lookup(curves[4],x)*width*lateral
     const angle=spin+x*(1.05+Math.min(len/950,2.45))
     next.lerpVectors(from,end,t)
       .addScaledVector(across,r*(4.18*Math.sin(angle)+.59*dx))
       .addScaledVector(vertical,r*(4.18*Math.cos(angle)+.59*dy))
     if(i>0){
      const pulse=.67+.26*dx+.18*Math.cos(24*x-14*clock)
      const bright=pulse*power*lateral
      thread(prev,next,r*.286,gold,bright*2.31)
      thread(prev,next,r*.58,fire,bright*.29)
     }
     prev.copy(next)
    }
   }
   // A short travelling density crest and thrown-off sparks, never a disk.
   const crest=(.09+clock*(quick?2.92:1.13))%1
   const lead=from.clone().lerp(end,Math.min(1,crest+.16))
   const rear=from.clone().lerp(end,Math.max(0,crest-.14))
   for(let i=0;i<6;i++)stroke(rear,lead,(10+2.4*i)*width,i<2?hot:gold,power*(.47-.061*i)*Math.sin(Math.PI*crest))
   const count=quick?47:79
   for(let j=0;j<count;j++){
    const seed=1739+79*j
    const phase=(s.elapsed*(1.8+.58*rand(Math.floor(j/5)+61))+rand(117+Math.floor(j/5))+.14*rand(seed))%1
    const envelope=smooth(phase,0,.13)*(1-smooth(phase,.86,1))
    const t=.018+.982*phase*(.3+.7*phase)
    const tail=Math.max(.012,t-Math.min(.18,(18+86*rand(seed+2))/len))
    const angle=6.283*rand(seed+3)+t*1.53
    const radial=across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(vertical,Math.sin(angle))
    const span=width*(10+12*rand(seed+4))*Math.sin(Math.PI*t)*lateral
    const tip=from.clone().lerp(end,t).addScaledVector(radial,span)
    const back=from.clone().lerp(end,tail).addScaledVector(radial,span*.81)
    stroke(back,tip,(.39+.83*rand(seed+7))*width,j%4?gold:hot,1.65*envelope*power)
   }
   // Intermittent flecks shedding below the swept ray.
   if(!quick)for(let j=1;j<=64;j++){
    const f=(clock*2.2+rand(j*61))%1,t=rand(j*89)*.83+.13
    const tail=from.clone().lerp(end,t).addScaledVector(across,(rand(j)-.5)*31)
    tail.z-=width*(13+73*f*f*rand(35*j))
    const tip=tail.clone().addScaledVector(dir,-6-15*rand(j*7))
    tip.z+=3+13*f
    stroke(tail,tip,.55+rand(j*11),gold,power*lateral*1.69*Math.sin(f*Math.PI))
   }
   if(s.contact){
    for(let i=0;i<21;i++){
     const f=(s.elapsed*3.6+rand(i*43))%1
     const angle=i*2.39996,radial=across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(vertical,Math.sin(angle))
     radial.addScaledVector(dir,-.62).multiplyScalar(Math.min(155,len*.3)*(.35+rand(i*19)))
     const p=end.clone().addScaledVector(radial,f);p.z-=f*f*35
     stroke(end.clone().lerp(p,.63),p,1.55*(1-f),i%3?gold:hot,1.61*power*(1-f))
    }
   }
  }
 }
 return {draw,stroke,thread,clear,finish}
}
