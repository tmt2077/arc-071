import {ornaments} from './notify.js'
import * as T from 'three'
import {capsule} from './contact.js'
import {all,clamp,v,view,forward,mix,smooth} from './loader.js'

const X=v(1),Y=v(0,1),Z=v(0,0,1),tau=2*Math.PI,rand=()=>Math.random()*2-1
const gold=0xffc26d,blue=0x82d8ff
const target=e=>e.rig.pin('pelvis')
function segment(mesh,a,b,w){
 const d=b.clone().sub(a)
 mesh.position.lerpVectors(a,b,.5)
 mesh.scale.set(w,d.length(),w)
 mesh.quaternion.setFromUnitVectors(Y,d.normalize())
}
export class Effects{
 constructor(stage,blade){
  this.s=stage;this.blade=blade;this.root=new T.Group()
  stage.world.add(this.root)
  this.glow=new T.PointLight(0xffcf82,0,760,2)
  this.root.add(this.glow)
  this.shots=[];this.dust=[];this.labels=[];this.history=[]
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
 async init(){
  this.decorate=await ornaments(this)
  const b=all.get('s'),[light,flake,halo,trail]=await Promise.all(b.data.fx.map(k=>b.tex(k)))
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
  this.flare=new T.Sprite(new T.SpriteMaterial({map:light,color:0xffd388,depthWrite:false,blending:T.AdditiveBlending,transparent:true,toneMapped:false}))
  this.root.add(this.flare)
  this.halo=halo;this.ribbon.material.map=trail
  const g=new T.BufferGeometry(),count=7200,positions=new Float32Array(count*3)
  for(let i=0;i<positions.length;i++)positions[i]=Math.random()
  g.setAttribute('position',new T.BufferAttribute(positions,3))
  const snow=new T.Points(g,new T.ShaderMaterial({
   transparent:true,depthWrite:false,uniforms:{t:{value:0},tex:{value:flake}},
   vertexShader:'uniform float t;varying float op;void main(){vec3 a=position;float s=.55+a.x;a.z=fract(a.z-t*.078*s);a.x=fract(a.x+t*.007+sin(t*.86+a.y*47.)*.011);a.y=fract(a.y+cos(t*.61+a.z*5.)*.009);vec4 p=modelViewMatrix*vec4((a-.5)*vec3(7600.,7400.,2100.),1.);op=smoothstep(85.,570.,-p.z)*(.24+position.y*.47);gl_Position=projectionMatrix*p;gl_PointSize=clamp(4700.*s/max(1.,-p.z),1.4,19.);}',
   fragmentShader:'varying float op;uniform sampler2D tex;void main(){vec2 p=gl_PointCoord-.5;float d=length(p);float a=texture2D(tex,gl_PointCoord).r;gl_FragColor=vec4(.95,.975,1.,op*max(a,.5)*(1.-smoothstep(.13,.5,d)));}'
  }))
  snow.frustumCulled=false;this.root.add(snow);this.snow=snow
 }
 prime(c){
  // Seed the actual effect materials and vertex layouts before accepting a first input.
  this.fire(80000001,1,.6,c);this.fire(80009904,1,.5,c)
  this.burst(c.p.rig.pin('pelvis'),gold,1,7)
  for(let s of this.shots)s.age=.17
  this.render(c,.001)
  const marker=new T.Object3D()
  marker.position.copy(c.p.rig.pin('pelvis'));marker.scale.setScalar(2);marker.updateMatrix()
  for(let o of this.root.children){
   if(o.isInstancedMesh){
    o.setMatrixAt(0,marker.matrix)
    o.instanceMatrix.needsUpdate=true;o.visible=true;o.count=1
   }
  }
  this.ribbon.visible=this.flare.visible=true
  this.flare.position.copy(c.p.rig.pin('head'))
  for(let shot of this.shots)for(let o of shot.objs)o.frustumCulled=false
 }
 reset(){
  for(let shot of this.shots)this.drop(shot)
  this.shots.length=this.labels.length=this.history.length=this.dust.length=0
  this.glow.intensity=0;this.flash=0;this.spark.count=0;this.spray.length=0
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
 puff(p,fast,vel,foe){
  const strength=fast?1.65:foe?1.29:.95
  for(let i=0;i<Math.round(strength*13);i++){
   const cloud=i<4
   const speed=v(rand()*94,rand()*94,(19+Math.random()*115)).multiplyScalar(strength)
   if(cloud)speed.multiplyScalar(.55)
   speed.addScaledVector(vel,-.18)
   this.spray.push({p:p.clone().add(v(11*rand(),11*rand(),6)),v:speed,
    size:(cloud?44+Math.random()*34:2.6+Math.random()*5)*strength,
    t:0,life:cloud?.52+Math.random()*.17:.19+Math.random()*.28,cloud,tone:Math.random()})
  }
  if(this.spray.length>this.maxPowder)this.spray.splice(0,this.spray.length-this.maxPowder)
  if(!foe)this.sound?.foot(fast)
 }
 impact(point,count,foe,k){
  const color=k===1||k===2?blue:gold
  this.burst(point,color,count>40?47:17,390)
  this.glow.position.copy(point);this.glow.color.setHex(color)
  this.flash=82000+count*2400
  this.labels.push({p:point.clone().add(v(0,rand()*48,70)),count,foe,age:0})
  this.sound?.strike(count);if(!foe)this.red=.5
 }
 fire(id,n,len,c,event=[]){
  const {p,e}=c,rig=p.rig
  const beam=id===80000001||id===80000002,ring=id===80003101,rain=id===80009900,final=id===80009998
  if(id===80008801){this.burst(p.p.clone().addScaledVector(forward(p.yaw),195),gold,75,520);return}
  if([80009902,80009910,80009999].includes(id)){this.burst(rig.pin('pelvis'),blue,53,483);return}
  let point=e.hp?target(e):p.p.clone().addScaledVector(forward(p.yaw),2070).add(v(0,0,120))
  const origin=beam?(id===80000001?'B_6001':'ray'):id===80009904?'B_Sword_1':'cloud'
  const from=rig.pin(origin)
  let side=v(0,0,1).cross(point.clone().sub(from)).normalize()
  const count=ring?6:Math.max(1,n)
  for(let i=0;i<count;i++){
   const src=from.clone(),phi=tau*(i+.5)/count
   if(ring)src.copy(point).addScaledVector(forward(phi),611).add(v(0,0,687))
   if(rain)src.addScaledVector(side,((i+.5)*2/count-1)*1000).add(v(0,0,rand()*400))
   const objs=[]
   function bar(unit,col,opacity){
    const o=new T.Mesh(unit,new T.MeshBasicMaterial({transparent:true,opacity,depthWrite:false,color:col,blending:T.AdditiveBlending,toneMapped:false}))
    objs.push(o);return o
   }
   const body=beam?bar(this.unit,0xfff3b1,.97):new T.Mesh(this.blade,this.steel)
   if(!beam)objs.push(body)
   const line=bar(this.unit,beam?0xffa04b:0x6cb4ff,beam?.21:.31)
   const spr=new T.Sprite(new T.SpriteMaterial({map:this.halo,color:beam?gold:blue,blending:T.AdditiveBlending,toneMapped:false,opacity:.91,depthWrite:false}))
   objs.push(spr);this.root.add(...objs)
   for(let o of objs)o.visible=false
   this.shots.push({id,beam,ring,rain,final,phi,objs,body,line,spr,src,p:src.clone(),end:point.clone(),age:0,origin,speed:event[4]||13800,
    wait:rain?event[5]+len*i/count:0,life:beam?len:ring?6.55:rain?1.32:1.15,next:.2,owner:p.action})
  }
 }
 step(dt,c){
  this.flash*=Math.exp(-dt*14);this.red=Math.max(0,(this.red||0)-dt)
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
   let s=this.shots[i];s.age+=dt
   if(s.age>=s.life||!p.hp||((s.beam||s.ring)&&s.owner!==p.action)){
    this.drop(s);this.shots.splice(i,1);continue
   }
   if(s.beam){
    s.p.copy(p.rig.pin('eye_m_01'));s.end.copy(target(e))
    if(s.age>=s.next&&e.hp&&(!s.hit||s.id===80000002)){
     const from=p.rig.pin(s.origin),to=s.end.clone().sub(from).setLength(3850).add(from)
     touch??=capsule(e)
     const impact=touch(from,to,35)
     if(impact){
      c.hit(p,s.id===80000001?92:17,impact,s.id===80000001?0:3)
      s.hit=true;s.next=s.age+.292
     }
    }
   }else if(s.ring){
    s.p.copy(s.end).addScaledVector(forward(s.phi+s.age*.41),611).add(v(0,0,687+17*Math.sin(s.age*2.4+i)))
   }else if(!s.hit){
    const pt=target(e)
    if(s.age<s.wait){s.end.copy(pt);continue}
    if(!s.dir)s.dir=s.end.clone().sub(s.src).normalize()
    const length=s.speed*Math.min(dt,s.age-s.wait)
    const end=s.p.clone().addScaledVector(s.dir,length)
    touch??=capsule(e)
    const near=e.hp?touch(s.p,end,39):null
    if(near){
     s.hit=true;s.p.copy(near);s.life=Math.min(s.life,s.age+.13)
     c.hit(p,s.rain?11:s.final?82:76,near,s.id===80009904?1:2)
    }else{
     s.p.copy(end)
     if(end.z<c.ground.floor(end.x,end.y)||end.distanceToSquared(s.src)>7350**2)s.life=s.age
    }
   }
  }
 }
 render(c,dt){
  const {p,e,time}=c,a=p.action,eye=p.rig.pin('eye_m_01')
  this.mist.material.uniforms.pixels.value=this.s.renderer.domElement.height
  const particles=this.spray,geo=this.mist.geometry
  for(let i=particles.length-1;i>=0;i--){
   const f=particles[i],u=(f.t+=dt)/f.life
   if(u>=1){particles.splice(i,1);continue}
   f.p.addScaledVector(f.v,dt);f.v.z-=(f.cloud?21:685)*dt
   if(f.cloud)f.v.multiplyScalar(Math.exp(-dt*.69))
  }
  particles.forEach((f,i)=>{
   const t=f.t/f.life
   geo.attributes.position.setXYZ(i,f.p.x,f.p.y,f.p.z)
   geo.attributes.billow.setXYZW(i,t,f.size*(f.cloud?.7+1.53*t:1.),f.cloud?1:0,f.tone)
  })
  geo.attributes.position.needsUpdate=geo.attributes.billow.needsUpdate=true
  geo.setDrawRange(0,particles.length)
  this.snow.position.copy(p.p).add(v(0,0,400));this.snow.material.uniforms.t.value=time
  this.glow.intensity=this.flash
  const on=a?.name==='Eye'&&a.t>.36&&a.t<1.31||a?.name==='Ray'&&a.t>1.1&&a.t<6.75
  this.flare.visible=!!on
  if(on){
   this.flare.position.copy(eye).addScaledVector(forward(p.yaw),17)
   this.flare.scale.setScalar(186+Math.sin(time*52)*46)
   this.glow.position.copy(eye).addScaledVector(forward(p.yaw),54);this.glow.color.setHex(gold)
   this.glow.intensity=Math.max(37500,this.flash)
  }
  for(const s of this.shots){
   for(let o of s.objs)o.visible=true
   const dir=s.dir||s.end.clone().sub(s.p).normalize()
   if(s.beam){
    const w=(s.id===80000001?17:24)*(.56+.055*Math.sin(time*93))*Math.min(1,s.age*19,(s.life-s.age)*18)
    segment(s.body,s.p,s.end,w*.59);segment(s.line,s.p,s.end,w*1.8)
    s.spr.position.copy(s.end);s.spr.scale.setScalar(235+rand()*30)
   }else{
    const size=s.ring?.92:s.final?2.2:s.rain?.75:1.25
    s.body.position.copy(s.p);s.body.scale.setScalar(size)
    s.body.quaternion.setFromUnitVectors(X,dir);s.body.rotateX(time*2.3);s.body.visible=!s.hit
    s.line.visible=s.age>s.wait&&!s.ring
    const tail=s.p.clone().addScaledVector(dir,-Math.min(780*size,s.src.distanceTo(s.p)))
    s.line.material.color.setRGB(.42,.76,1.58)
    s.line.material.opacity=.45*clamp((s.life-s.age)*15)
    segment(s.line,tail,s.p,s.final?27:9*size)
    s.spr.position.copy(s.p);s.spr.scale.setScalar(size*101)
   }
  }
  const h=this.history
  if(a?.melee&&a.clip.ev.some(([k,t,l])=>k==='sweep'&&a.t>=t-.17&&a.t<t+l+.14)){
   const hand=p.rig.pin(a.name==='Heavy'?'a3':'a1'),tip=p.rig.pin(a.name==='Heavy'?'a2':'a0')
   if(tip.distanceTo(hand)<56)tip.copy(hand).addScaledVector(forward(p.yaw),126)
   if(h.length&&tip.distanceTo(h[0].b)>380)h.length=0
   h.unshift({a:hand,b:tip,t:time})
  }
  while(h.length&&(time-h.at(-1).t>.19||h.length>16))h.pop()
  this.ribbon.visible=h.length>1
  if(h.length>1){
   const g=this.ribbon.geometry,attr=g.attributes.position
   h.forEach((p,i)=>{
    const a=p.a.clone().lerp(p.b,.4+i/h.length*.56)
    attr.setXYZ(i*2,a.x,a.y,a.z);attr.setXYZ(i*2+1,p.b.x,p.b.y,p.b.z)
   })
   attr.needsUpdate=true;g.setDrawRange(0,(h.length-1)*6)
  }
  this.decorate(c)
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
