import {contactBurst78,tickBurst78} from './burst78.js'
import {bindPowder76} from './scuff76.js'
function curveAt(a,u){
 const z=Math.min(1,Math.max(0,u))*(a.length-1),i=Math.floor(z)
 return a[i]+((a[i+1]??a[i])-a[i])*(z-i)
}
import {flurry} from './flurry.js'
import {ornaments} from './notify.js'
import * as T from 'three'
import {capsule} from './contact.js'
import {nextContact} from './cadence.js'
import {all,clamp,v,view,forward,mix,smooth} from './loader.js'

const X=v(1),Y=v(0,1),Z=v(0,0,1),tau=2*Math.PI,rand=()=>Math.random()*2-1
const gold=0xffc26d,blue=0x82d8ff
const target=e=>e.rig.pin('pelvis')
export class Effects{
 constructor(stage,blade){
  this.s=stage;this.blade=blade;this.root=new T.Group()
  stage.world.add(this.root)
  this.glow=new T.PointLight(0xffcf82,0,760,2)
  this.root.add(this.glow)
  this.volley=81791;this.shots=[];this.dust=[];this.labels=[];this.history=[]
  this.unit=new T.CylinderGeometry(.55,1,1,9,1,true)
  this.steel=new T.MeshStandardMaterial({color:0x86a7bc,emissive:0x243745,metalness:.8,roughness:.23,side:T.DoubleSide})
  this.sparkMat=new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})
  this.spark=new T.InstancedMesh(this.unit,this.sparkMat,820);this.spark.frustumCulled=false;this.spark.count=0
  this.spark.setColorAt(0,new T.Color(1,1,1));this.root.add(this.spark);this.tmp=new T.Object3D()
  this.ribbon=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:0xffdaa8,transparent:true,opacity:.34,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}))
  this.ribbon.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(16*6),3))
  const tris=[];for(let i=0;i<30;i+=2)tris.push(i,i+1,i+2,i+1,i+3,i+2)
  this.ribbon.geometry.setAttribute('uv',new T.BufferAttribute(Float32Array.from({length:64},(_,i)=>i%2?Math.floor(i/2)%2:Math.floor(i/4)/15),2))
  this.ribbon.geometry.setIndex(tris);this.ribbon.frustumCulled=false;this.root.add(this.ribbon)
 }
 async init(key){
  this.powder76=await bindPowder76(this,all.get('s').get(all.get('s').data.zs76))
  this.decorate=await ornaments(this,key)
  const b=all.get('s'),[flake,trail]=await Promise.all([1,3].map(i=>b.tex(b.data.fx[i])))
  const mist=await b.tex(b.data.powder)
  const powderGeo=new T.BufferGeometry()
  this.spray=[];this.maxPowder=420
  for(let [key,n] of [['position',3],['billow',4]])powderGeo.setAttribute(key,new T.BufferAttribute(new Float32Array(this.maxPowder*n),n).setUsage(T.DynamicDrawUsage))
  this.mist=new T.Points(powderGeo,new T.ShaderMaterial({
   uniforms:{smoke:{value:mist},pixels:{value:900}},
   transparent:true,depthWrite:false,
   vertexShader:`
    varying vec4 state;
    attribute vec4 billow;
    uniform float pixels;
    void main(){
     vec4 p=modelViewMatrix*vec4(position,1.);
     gl_Position=projectionMatrix*p;
     gl_PointSize=clamp(billow.y*pixels*projectionMatrix[1][1]/max(1.,-p.z)*.5,1.,196.);
     state=billow;
    }`,
   fragmentShader:`
    varying vec4 state;uniform sampler2D smoke;
    void main(){
     vec2 v=gl_PointCoord-.5;
     float t=state.x,dist=length(v),frame=floor(t*49.);
     vec2 uv=(gl_PointCoord+vec2(mod(frame,8.),floor(frame/8.)))/8.;
     vec4 density=texture2D(smoke,uv);
     float alpha=state.z>0.?(.55*density.r+.32*density.g+.13*density.b):.95;
     alpha*=1.-smoothstep(.21,.50,dist);
     alpha*=smoothstep(0.,.07,t)*(1.-smoothstep(.21,1.,t));
     vec3 tint=mix(vec3(.52,.615,.734),vec3(1.,.987,.956),state.w);
     gl_FragColor=vec4(tint,alpha*(state.z>0.?.55:.91));
    }`
  }))
  this.mist.frustumCulled=false;this.root.add(this.mist)
  this.ribbon.material.map=trail
  this.snow=flurry(flake);this.root.add(this.snow)
 }
 prime(c){
  // Seed the actual effect materials and vertex layouts before accepting a first input.
  this.fire(80000001,1,.6,c);this.fire(80009904,1,.5,c)
  this.burst(c.p.rig.pin('pelvis'),gold,1,7)
  for(let s of this.shots)s.age=.17
  this.render(c,.001)
  this.powder76?.prime()
  const marker=new T.Object3D()
  marker.position.copy(c.p.rig.pin('pelvis'));marker.scale.setScalar(2);marker.updateMatrix()
  for(let o of this.root.children){
   if(o.isInstancedMesh){
    o.setMatrixAt(0,marker.matrix)
    o.instanceMatrix.needsUpdate=true;o.visible=true;o.count=1
   }
  }
  this.ribbon.visible=true
  for(let m of this.surfaces){m.mesh.visible=true;m.geo.setDrawRange(0,Math.max(6,m.i*6))}
  for(let shot of this.shots)for(let o of shot.objs)o.frustumCulled=false
 }
 reset(){
  this.powder76?.reset()
  this.volley=81791;this.collapse=null;this.afterStorm=-1000
  for(let shot of this.shots)this.drop(shot)
  this.shots.length=this.labels.length=this.history.length=this.dust.length=0
  this.site78=null;this.sparks78=[]
  this.impactAge=10;this.hitSpot=null;this.glow.intensity=0;this.charge=0;this.spark.count=0;this.spray.length=0
 }
 drop(s){
  for(const o of s.objs){
   this.root.remove(o)
   if(o.material!==this.steel)o.material.dispose()
  }
 }
 burst(p,color,n,force=315){
  for(let i=0;i<n;i++){
   const dir=v(rand(),rand(),rand()+.31).normalize().multiplyScalar(force*(.35+Math.random()))
   this.dust.push({p:p.clone(),v:dir,life:.22+Math.random()*.4,age:0,color:new T.Color(color),size:1+Math.random()*2})
  }
 }
 puff(p,fast,vel,foe,release=0){
  const strength=fast?1.65:foe?1.29:.95
  const clouds=fast?7:4
  const count=release?Math.ceil(clouds*release/8):Math.round(strength*13)
  for(let i=0;i<count;i++){
   const cloud=i<clouds
   const speed=v(rand()*94,rand()*94,(19+Math.random()*115)).multiplyScalar(strength)
   if(cloud){speed.multiplyScalar(.55);speed.z*=.70}
   if(release)speed.z+=Math.sqrt(2*981*release)
   speed.addScaledVector(vel,cloud?-.19:-.28)
   this.spray.push({p:p.clone().add(v(11*rand(),11*rand(),6)),v:speed,
    lut:cloud&&!foe&&vel.length()<1200?this.sound?.original?.powder?.[+!!fast]:null,
    size:(cloud?32+Math.random()*27:2.6+Math.random()*5)*strength,
    t:0,life:cloud?.35+Math.random()*.18:.19+Math.random()*.28,cloud,tone:Math.random()})
  }
  if(this.spray.length>this.maxPowder)this.spray.splice(0,this.spray.length-this.maxPowder)
 }
 impact(point,count,foe,k,site78=null){
  const color=k===1||k===2?blue:gold
  if(site78)contactBurst78(this,site78,k==='Heavy')
  else this.burst(point,color,count>40?47:17,390)
  this.hitSpot=point.clone();this.impactAge=0;this.incoming=!foe;this.hitSkill=foe?k:null;this.hitTint=new T.Color(color)
  this.labels.push({p:point.clone().add(v(0,rand()*48,70)),count,foe,age:0})
  if(!foe)this.red=.5
 }
 fire(id,n,len,c,event=[],second=null){
  const {p,e}=c,rig=(second||p).rig
  if(id===80000001||id===80000002||id===80000005){
   const bank=this.sound?.live
   if(bank?.events){
    const single=id===80000001
    const sound=bank.events[single?'tianyan_fire':'tianyan_loop']
    if(second||!bank.accept90(p.action,event[1],sound)){
     bank.play(sound,single?.57:second?.315:.51,single?null:p.action,bank.bus,0,0,null,single?null:[event[1]??0,len])
    }
   }
  }
  if(id===80000001)this.sound?.cue(14,.81)
  if(id===80009904||id===80009998)this.sound?.cue(15,id===80009904?.87:.89)
  if(id===80003101)this.sound?.cue(16,.52)
  if(id===80009900)this.sound?.cue(16,.62)
  if(id===80000002)this.sound?.cue(17,.87)
  if(id===80008801)this.sound?.cue(4,.83)
  const beam=id===80000001||id===80000002||id===80000005,reverse=id===80009910,rain=id===80009900,final=id===80009998
  if(id===80008801){this.burst(p.p.clone().addScaledVector(forward(p.yaw),195),gold,75,520);return}
  // Point formations and the reverse volley are evaluated in the rank pass.
  // The empty wave carries timing only. Never flash the player's pelvis here.
  if(id===80003101||id===80009902||id===80009999)return
  let point=e.hp?target(e):p.p.clone().addScaledVector(forward(p.yaw),2070).add(v(0,0,120))
  if(rain&&p.action?.name==='Storm')return launch43(this,c,event,point)
  const origin=event[8]||(beam?(id===80000001?'B_6001':'ray'):id===80009904?'B_Sword_1':'cloud')
  const from=reverse?e.rig.pin('sternum'):rig.pin(origin)
  if(reverse)point=rig.pin('cloud')
  let side=v(0,0,1).cross(point.clone().sub(from)).normalize()
  const count=beam?1:Math.max(1,n)
  for(let i=0;i<count;i++){
   const src=from.clone()
   if(rain){
    // Reproduce the native volley spread. Random decoration consumes no gameplay samples.
    this.volley=(Math.imul(this.volley,196314165)+907633515)>>>0
    const h=Math.fround((this.volley>>>9)*(800/8388608))-400
    src.addScaledVector(side,((i+.5)*2/count-1)*1000).add(v(0,0,h))
   }
   // Geometry is submitted by arcFlight, the same source as native.
   const objs=[],body=null
   this.shots.push({id,beam,second,elapsed:0,born:event[1]||0,reverse,rain,final,objs,body,src,p:src.clone(),end:point.clone(),age:0,origin,speed:event[4]||13800,
    wait:rain?event[5]+len*i/count:(event[5]||0),life:beam?Math.max(.12,len):reverse?1.46:rain?1.32:1.15,next:.2,owner:p.action})
  }
 }
 step(dt,c){
  if(this.collapse&&c.time-this.collapse.at>1.77)this.collapse=null
  tickBurst78(this,dt)
  this.impactAge+=dt;this.red=Math.max(0,(this.red||0)-dt)
  for(let f of this.labels){f.age+=dt;f.p.z+=dt*126}
  while(this.labels.length&&this.labels[0].age>.8)this.labels.shift()
  for(let i=this.dust.length-1;i>=0;i--){
   const f=this.dust[i];f.age+=dt
   if(f.age>f.life){this.dust.splice(i,1);continue}
   f.p.addScaledVector(f.v,dt);f.v.z-=560*dt
  }
  const {e,p}=c
  let touch
  for(let i=this.shots.length-1;i>=0;i--){
   let s=this.shots[i];const before=s.age
   const sweep=s.id===80000002||s.id===80000005
   s.elapsed+=dt
   s.age=sweep&&s.owner===p.action&&p.action?Math.max(0,p.action.t-s.born):s.age+dt
   if(s.age>=s.life+rayRelease(s)||!p.hp||(s.beam&&s.owner!==p.action)||
      (s.second&&s.second!==c.echo)||(s.volley43&&s.age<0&&s.owner!==p.action)){
    this.drop(s);this.shots.splice(i,1);continue
   }
   if(s.volley43){
    if(s.age<0)continue
    if(before<0)birth43(s,c)
    if(s.age<s.wait){
     if(e.hp)s.end.copy(target(e))
     s.dir.copy(s.end).sub(s.src).normalize()
     continue
    }
   }
   if(s.beam){
    if(s.age>=s.life){
     if(s.owner?.name==='Ray')rayFollow(s,p.rig)
     continue
    }
    const caster=(s.second||p).rig
    s.p.copy(caster.pin('eye_m_01'))
    const from=caster.pin(s.origin),aim=e.hp?target(e):s.end.clone()
    const dir=sweep?caster.opticalAxis():aim.clone().sub(from).normalize()
    s.src.copy(from)
    // The native environment is the only visual stop. Damage uses the
    // same finite ray with its existing independent cooldown and radius.
    let floorHit=false,limit=3850
    for(let d=80;d<=3920;d+=80){
     let hi=Math.min(d,3850),lo=d-80
     if(from.z+dir.z*hi>=c.ground.floor(from.x+dir.x*hi,from.y+dir.y*hi))continue
     for(let j=0;j<7;j++){
      const k=(lo+hi)*.5
      if(from.z+dir.z*k<c.ground.floor(from.x+dir.x*k,from.y+dir.y*k))hi=k
      else lo=k
     }
     floorHit=true;limit=lo;break
    }
    const stop=this.s.levels?.beam68?.(from,dir,limit)??limit
    const wall=stop<limit&&stop>8
    s.end.copy(from).addScaledVector(dir,wall?stop:limit)
    touch??=capsule(e)
    const impact=e.hp?touch(from,s.end,35):null
    s.surface=wall?2:(floorHit||s.end.z<=c.ground.floor(s.end.x,s.end.y)+10)?1:0
    s.contact=!!s.surface
    if(sweep)raySample(s,c.time,dir,s.surface)
    if(impact&&s.age>=s.next&&(!s.hit||sweep)){
     c.hit(p,sweep?17:92,impact,s.owner?.name==='Storm'?2:sweep?3:0)
     s.hit=true;s.next=nextContact(s.next,before,s.age)
    }
   }else if(s.reverse){
    const d=150*Math.min(s.age,1.2)+24000*Math.max(0,s.age-1.2)
    s.dir??=s.src.clone().sub(s.end).normalize()
    s.p.copy(s.src).addScaledVector(s.dir,d)
    if(s.p.z<c.ground.floor(s.p.x,s.p.y)-9)s.life=s.age
   }else if(!s.hit){
    const pt=target(e)
    if(s.age<s.wait){s.end.copy(pt);continue}
    if(!s.dir)s.dir=s.end.clone().sub(s.src).normalize()
    const length=s.speed*Math.min(dt,s.age-s.wait)
    const end=s.p.clone().addScaledVector(s.dir,length)
    touch??=capsule(e)
    const near=e.hp?touch(s.p,end,39):null
    if(near){
     if(s.final){
      this.sound?.cue(35,.96)
      const pt=near.clone();pt.z=c.ground.floor(pt.x,pt.y)
      this.collapse={pt,at:c.time}
      for(let j=0;j<10;j++){
       let dir=forward(j*.62831853)
       this.puff(pt.clone().addScaledVector(dir,83),true,dir.multiplyScalar(-1290),false)
      }
     }
     s.hit=true;s.p.copy(near);s.life=Math.min(s.life,s.age+(s.volley43?.537:.13))
     c.hit(p,s.rain?11:s.final?82:76,near,s.id===80009904?1:2,s.id===80009998)
    }else{
     s.p.copy(end)
     if(end.z<c.ground.floor(end.x,end.y)||end.distanceToSquared(s.src)>7350**2)s.life=s.age
    }
   }
  }
 }
 render(c,dt){
  this.powder76?.update(c)
  const {p,e,time}=c,a=p.action,eye=p.rig.pin('eye_m_01')
  this.mist.material.uniforms.pixels.value=this.s.renderer.domElement.height
  const particles=this.spray,geo=this.mist.geometry
  for(let i=particles.length-1;i>=0;i--){
   const f=particles[i],u=(f.t+=dt)/f.life
   if(u>=1){particles.splice(i,1);continue}
   f.p.addScaledVector(f.v,dt);f.v.z-=(f.cloud?21:685)*dt
   if(f.cloud)f.v.multiplyScalar(Math.exp(-dt*(f.lut?curveAt(f.lut.Drag,u):.69)))
  }
  particles.forEach((f,i)=>{
   const t=f.t/f.life
   geo.attributes.position.setXYZ(i,f.p.x,f.p.y,f.p.z)
   // Match integrated coverage on the shared point renderer using area.
   const scale=f.lut?curveAt(f.lut['Scale Factor'],t)*Math.sqrt(Math.max(0,curveAt(f.lut['Scale Alpha'],t))):f.cloud?.7+1.53*t:1
   geo.attributes.billow.setXYZW(i,t,f.size*scale,f.cloud?1:0,f.tone)
  })
  geo.attributes.position.needsUpdate=geo.attributes.billow.needsUpdate=true
  geo.setDrawRange(0,particles.length)
  const sky=this.snow.material.uniforms
  sky.t.value=time;sky.playerX.value=p.p.x
  const h=this.history
  if(a?.melee&&a.clip.ev.some(([k,t,l])=>k==='sweep'&&a.t>=t-.17&&a.t<t+l+.14)){
   const hand=p.rig.pin(a.name==='Heavy'?'a3':'a1'),tip=p.rig.pin(a.name==='Heavy'?'a2':'a0')
   if(tip.distanceTo(hand)<56)tip.copy(hand).addScaledVector(forward(p.yaw),126)
   if(h.length&&(tip.distanceTo(h[0].b)>184||h[0].s!==a||time-h[0].t>.076||tip.clone().sub(hand).dot(h[0].b.clone().sub(h[0].a))<=0))h.length=0
   h.unshift({a:hand,b:tip,t:time,s:a})
  }
  while(h.length&&(time-h.at(-1).t>.19||h.length>16))h.pop()
  this.ribbon.visible=h.length>1
  if(h.length>1){
   const g=this.ribbon.geometry,attr=g.attributes.position
   h.forEach((p,i)=>{
    const phase=Math.min(1,i/Math.max(1,h.length-1)),envelope=Math.sin(phase*Math.PI)
    const a=p.b.clone().addScaledVector(p.a.clone().sub(p.b).normalize(),.17+12.3*envelope)
    attr.setXYZ(i*2,a.x,a.y,a.z);attr.setXYZ(i*2+1,p.b.x,p.b.y,p.b.z)
   })
   attr.needsUpdate=true;g.setDrawRange(0,(h.length-1)*6)
  }
  this.flyLum82=0;this.flySite82=null
  this.decorate(c)
  // Reserve one point light in the forward pass and keep the strongest
  // event. Strikes illuminate their contact, never the full material.
  const light=this.glow,storm=a?.name==='Storm'
  const focus=storm?480:this.shots.some(s=>s.beam)?1650:780*this.charge
  let warning=0
  if(e.hp&&e.action)for(let [k,t,l] of e.action.clip.ev){
   let d=t-e.action.t
   if(k==='warn'&&d<=0&&d> -l)warning=1290
   if(k==='sweep'&&d>=0&&d<.47)warning=Math.max(warning,1290*(1-d/.47))
  }
  const pulse=this.hitSpot?1980*clamp(1-this.impactAge/.23)**2:0
  const contact81=this.site78?9820*this.site78.pulse*clamp(1-this.site78.age81/.218)**2:0
  light.intensity=Math.max(pulse,focus,warning,contact81)
  if(light.intensity>0){
   light.color.setRGB(1,.777,.361)
   if(contact81===light.intensity)light.position.copy(this.site78.point).addScaledVector(this.site78.normal,32)
   else if(pulse===light.intensity)light.position.copy(this.hitSpot)
   else if(focus===light.intensity){
    light.position.copy(storm?p.rig.pin('a4'):eye).addScaledVector(storm?forward(p.yaw):p.rig.opticalAxis(),70)
    if(storm)light.color.setRGB(.52,.78,1)
   }else{
    light.position.copy(e.rig.pin('aim'))
    light.color.setRGB(1,.385,.08)
   }
  }
  const surge=this.s.surge
  if(surge?.post63?.active&&surge.post63.Front.x<0&&surge.post63.Front.y>.01){
   light.intensity=surge.post63.Front.y*12.566371
   light.position.copy(c.p.rig.pin('a0'));light.distance=1300
   light.color.setRGB(1,.0005,.0005)
  }else if(surge?.post63&&this.collapse&&surge.post63.age>=0&&surge.post63.age<.68){
   const f=1-surge.post63.age/.68
   light.intensity=41700*f*f
   light.position.copy(this.collapse.pt).add(v(0,0,173));light.distance=1080
   light.color.setRGB(1,.079,.029)
  }else{
   light.distance=760
   if(a?.name==='Ray'&&surge?.beam?.enabled&&pulse<focus)rayLight(this.shots.find(s=>s.owner===a&&s.id===80000002),light,p.rig)
  }
  if(a?.name==='Fly'&&this.flySite82&&this.flyLum82>light.intensity){
   light.intensity=this.flyLum82
   light.position.copy(this.flySite82)
   light.distance=1300
   light.color.setRGB(1.000000000,0.881819966,0.294507346)
  }
  const count=Math.min(this.dust.length,820)
  this.spark.count=count
  for(let i=0;i<count;i++){
   const f=this.dust[i],t=1-f.age/f.life,o=this.tmp
   o.position.copy(f.p);o.scale.set(f.size*t,Math.max(2,f.v.length()*.057)*t,f.size*t)
   o.quaternion.setFromUnitVectors(Y,f.v.clone().normalize());o.updateMatrix()
   this.spark.setMatrixAt(i,o.matrix);this.spark.setColorAt(i,f.color.clone().multiplyScalar(t))
  }
  this.spark.instanceMatrix.needsUpdate=true
  if(this.spark.instanceColor)this.spark.instanceColor.needsUpdate=true
 }
}

// A shot owns the entire visual history. Sample during simulation, even if
// no presentation frame is submitted for this tick.
function rayStore(s,origin,heading){
 if(s.beamTrail)return s.beamTrail
 const state=s.beamTrail={
  anchor:origin.clone(),aim:heading.clone(),prior:new Float32Array(96),n:0,next:-Infinity,
  trail:new Float32Array(176*5),count:0,last:-Infinity,touch:0
 }
 return state
}
function raySample(s,clock,heading,kind){
 const h=rayStore(s,s.p,heading)
 if(clock>=h.next){
  h.prior.copyWithin(3,0,45)
  h.prior.copyWithin(51,48,93)
  heading.toArray(h.prior,0)
  s.p.toArray(h.prior,48)
  h.n=Math.min(16,h.n+1)
  h.next=clock+1/60-.002
 }
 if(h.count&&s.age-h.last<.0125&&kind===h.touch)return
 if(h.count>=176){
  h.trail.copyWithin(0,5)
  h.count--
 }
 const j=5*h.count++
 s.end.toArray(h.trail,j)
 h.trail[j+3]=s.age
 h.trail[j+4]=kind
 h.touch=kind
 h.last=s.age
}
function rayRelease(s){
 if(!s.beam)return 0
 if(s.id===80000001)return .096
 return s.owner?.name==='Ray'&&s.born>4?.734:.38
}
function rayFollow(s,rig){
 // The last obstruction fixes the length. During the optical tail only
 // root motion and the animated sight line still move. No contact samples.
 if(s.id===80000001)return
 const span=s.src.distanceTo(s.end)
 s.src.copy(rig.pin(s.origin))
 s.p.copy(rig.pin('eye_m_01'))
 s.end.copy(s.src).addScaledVector(rig.opticalAxis(),span)
}
function rayLight(s,light,rig){
 if(!s||s.id!==80000002||s.owner?.name!=='Ray')return
 const t=s.beamSeconds??s.elapsed
 const crest=smooth(t,-.03,.046)*(1-smooth(t,s.born>4?.45:.32,s.born>4?.825:.672))
 if(crest<.002)return
 const air=s.born>4?smooth(t,-.012,.139)*(1-smooth(t,.631,.936)):0
 const d=rig.opticalAxis()
 light.color.setRGB(1,.547,.093)
 light.position.copy(s.p).addScaledVector(d,116-17*air)
 light.position.addScaledVector(v(d.y,-d.x,0).normalize(),179*air)
 light.position.z-=77+142*air
 light.intensity=1470+(9250+16700*air)*crest
 light.distance=490+124*crest
}

// Phase 43 specifies 25 independent wall-time waits. Each point locks
// to the moving back socket once at birth, follows the target until launch,
// then continues ballistically. The delayed entries do not draw or collide.
function birth43(s,c){
 const at=c.p.rig.pin(s.origin).add(s.side)
 at.z=Math.max(at.z,c.ground.floor(at.x,at.y)+32)
 s.src.copy(at);s.p.copy(at)
}
function launch43(fx,c,event,point){
 const p=c.p,plan=p.rig.castClock.volley
 const heading=forward(p.yaw),side=v(-heading.y,heading.x,0)
 const roll=()=>{
  fx.volley=(Math.imul(fx.volley,196314165)+907633515)>>>0
  return (fx.volley>>>9)/8388608
 }
 for(let i=0;i<plan.count;i++){
  const a=roll()*tau
  const dx=40*roll()-20
  const dy=plan.radius*Math.cos(a)+(2*roll()-1)*event[11]
  const dz=plan.radius*Math.sin(a)+(2*roll()-1)*event[12]+plan.vertical
  const offset=heading.clone().multiplyScalar(dx).addScaledVector(side,dy).setZ(dz)
  const s={id:80009900,beam:false,rain:true,volley43:true,ordinal:i,elapsed:0,
    born:plan.time[i],objs:[],body:null,p:v(),src:v(),end:point.clone(),age:-plan.wait[i],
    origin:plan.socket,speed:plan.speed,wait:plan.delay,life:plan.delay+1.028,
    owner:p.action,side:offset}
  birth43(s,c)
  s.dir=s.end.clone().sub(s.src).normalize()
  fx.shots.push(s)
 }
}
