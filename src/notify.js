import * as T from 'three'
import {all,v,clamp,smooth,mix,forward} from './loader.js'

const X=v(1),Y=v(0,1),Z=v(0,0,1)
const amber=new T.Color(1,.777,.361),frost=new T.Color(.52,.78,1),red=new T.Color(1,.385,.08)
// Every mesh in this batch is visual only. The combat simulation owns hit volumes.
export async function ornaments(fx){
 const b=all.get('u'),timeline=b.data.timeline
 const curves=b.data.keys.map(k=>b.get(k,Float32Array))
 const [normal,white,tile,strength,roughness,metalness,gain,...tint]=b.data.steel
 const [n,em]=await Promise.all([b.tex(normal),b.tex(white)])
 n.repeat.setScalar(tile)
 const metal=fx.steel
 metal.color.fromArray(tint);metal.emissive.setRGB(gain,gain,gain);metal.emissiveMap=em
 metal.normalMap=n;metal.normalScale.set(strength,-strength);metal.roughness=roughness;metal.metalness=metalness
 function key(id,x){
  const a=curves[id],t=clamp(x)*(a.length/4-1),k=Math.min(a.length-8,Math.floor(t)*4)
  const get=j=>mix(a[k+j],a[k+j+4],t-k/4)
  const rgb=new T.Color(get(0),get(1),get(2))
  rgb.multiplyScalar(1/Math.max(1,rgb.r,rgb.g,rgb.b));rgb.alpha=clamp(get(3));return rgb
 }
 const marker=new T.Object3D(),tintWork=new T.Color()
 const batches=[]
 function batch(g,m,capacity){
  const o=new T.InstancedMesh(g,m,capacity)
  o.frustumCulled=false;o.count=0
  if(m!==metal)o.setColorAt(0,new T.Color(1,1,1))
  o.instanceMatrix.setUsage(T.DynamicDrawUsage)
  fx.root.add(o);batches.push(o)
  return (color,alpha=1)=>{
   if(o.count>=capacity||alpha<=.001)return
   const i=o.count++
   marker.updateMatrix();o.setMatrixAt(i,marker.matrix)
   if(color)o.setColorAt(i,tintWork.copy(color).multiplyScalar(alpha))
  }
 }
 const swords=batch(fx.blade,metal,36)
 const traces=batch(fx.unit,new T.MeshBasicMaterial({depthWrite:false,transparent:true,blending:T.AdditiveBlending}),320)
 const rings=batch(new T.TorusGeometry(1,.012,5,64),new T.MeshBasicMaterial({depthWrite:false,transparent:true,blending:T.AdditiveBlending}),12)
 const flares=batch(new T.PlaneGeometry(),new T.ShaderMaterial({
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  vertexShader:`varying vec2 st;
   varying vec3 glow;
   void main(){
    st=uv*2.-1.;glow=instanceColor;
    vec4 eye=modelViewMatrix*instanceMatrix[3];
    eye.xy+=position.xy*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
    gl_Position=projectionMatrix*eye;
   }`,
  fragmentShader:`varying vec2 st;varying vec3 glow;
   void main(){
    float r=dot(st,st);
    float a=(exp(-4.5*r)*.51+exp(-38.*r)*1.52)*(1.-smoothstep(.34,1.,r));
    gl_FragColor=vec4(glow,a);
   }`
 }),160)
 const flare=(pos,w,h,col,a)=>{marker.position.copy(pos);marker.scale.set(w,h,1);marker.quaternion.identity();flares(col,a)}
 function line(a,b,r,col,k){
  const dir=b.clone().sub(a),l=dir.length()
  if(l<.01)return
  marker.position.lerpVectors(a,b,.5);marker.scale.set(r,l,r)
  marker.quaternion.setFromUnitVectors(Y,dir.normalize());traces(col,k)
 }
 function circle(pos,axis,r,col,k){
  marker.position.copy(pos);marker.quaternion.setFromUnitVectors(Z,axis)
  marker.scale.setScalar(r);rings(col,k)
 }
 function edge(pos,direction,size,col,light){
  const h=pos.clone().addScaledVector(direction,-82*size),tip=pos.clone().addScaledVector(direction,139*size)
  line(h,tip,1.2*size,col,1.53*light);line(h,tip,6*size,col,.16*light)
  flare(tip,34*size,21*size,amber,light*1.7);flare(h,30*size,17*size,col,.7*light)
 }
 function blade(pos,dir,size,spin,col,f){
  marker.position.copy(pos);marker.scale.setScalar(size)
  marker.quaternion.setFromUnitVectors(X,dir);marker.rotateX(spin);swords()
  edge(pos,dir,size,col,f)
 }
 let connected=false
 return function update(c){
  const {p,e,time}=c,axis=forward(p.yaw),side=forward(p.yaw+Math.PI/2),aim=e.rig.pin('pelvis')
  for(let m of batches)m.count=0
  if(!connected){[p,e].forEach((u,i)=>Object.assign(u.rig.pins,timeline[i][0]));connected=true}
  for(const [who,u] of [p,e].entries()){
   const a=u.action
   if(!a)continue
   for(const [kind,joint,id,t,duration] of (timeline[who][1][a.name]||[])){
    const t0=(a.t-t)/duration
    if(t0<0||t0>=1)continue
    if(id&&!a.clip.ev.some(([k,o,l,i])=>k==='buff'&&id===i&&a.t>=o&&a.t<o+l))continue
    const pt=u.rig.pin(joint)
    if(kind<2){
     const f=key(4,t0).alpha*Math.min(1,(1-t0)*17),w=kind?21:32+37*t0
     flare(pt,w*1.32,w*1.18,amber,f*2);flare(pt,w*2.4,w*.4,amber,f)
     if(!kind)circle(pt.addScaledVector(axis,29),axis,73-49*t0,amber,.86*f)
    }else if(kind<5){
     const col=key(2,t0);flare(pt,65,56,col,col.alpha*1.9)
    }else if(kind<=6){
     const rear=kind===6,count=rear?15:11,r=rear?747:534
     const f=smooth(t0,0,.135)*(1-smooth(t0,.73,1))
     if(f<.04)continue
     const center=p.rig.pin('a4').addScaledVector(axis,rear?289:76)
     for(let i=0;i<count;i++){
      const arc=2*(i+.5)/count-1,theta=arc*1.61+.082*Math.sin(time*.82+i*.35)
      const phase=time*.79+i*1.24,reveal=f*smooth(t0+.047*Math.sin(3*i+.2),0,.23)
      const size=(rear?.72:.94)*reveal
      if(size<.04)continue
      const pos=center.clone().addScaledVector(side,r*Math.sin(theta)).addScaledVector(Z,r*.75*Math.cos(theta)+93+22*Math.sin(phase)).addScaledVector(axis,58*Math.cos(phase)+77*Math.cos(theta))
      const dir=aim.clone().sub(pos).normalize()
      blade(pos,dir,size,phase,rear?frost:amber,reveal)
     }
    }else if(kind<=8){
     const end=p.rig.pin('a0')
     line(p.rig.pin('a1'),end,4,frost,.46);flare(end,81,53,frost,1.03)
    }else if(kind<=10){
     const col=kind===9?red:amber,f=Math.min(1,t0*5,(1-t0)*6),dir=aim.clone().sub(pt).normalize()
     flare(pt,215,158,col,f*1.36);circle(pt,dir,146*f,col,f)
     if(kind===9)blade(pt,dir,1.7*f,time,col,f)
    }else if(kind===11){
     const f=Math.min(1,t0*7,(1-t0)*6)
     for(let i=0;i<3;i++){
      const a=i*2.0944+time*2.3
      flare(pt.clone().addScaledVector(v(Math.cos(a),Math.sin(a),.41*Math.sin(2*a)),207),97,106,frost,.94*f)
     }
    }else{
     const col=key(1,t0),w=kind===13?188:118
     flare(pt,w,w,col,1.72);flare(pt,w*.69,w*.24,col,1.23)
    }
   }
  }
  for(const s of fx.shots){
   const f=clamp((s.life-s.age)*15)
   if(!s.beam){
    const dir=s.dir||s.end.clone().sub(s.p).normalize(),size=s.body.scale.x
    const col=s.final?amber:frost
    if(!s.hit)edge(s.p,dir,size,col,f)
    if(s.age>s.wait&&!s.ring){
     const tail=s.p.clone().addScaledVector(dir,-Math.min(780*size,s.src.distanceTo(s.p)))
     line(tail,s.p,1.24*size,col,2.1*f)
     flare(s.p,106*size,45*size,col,.44*f)
    }
    continue
   }
   const col=key(0,s.age/s.life),k=Math.min(f,s.age*19),w=s.body.scale.x
   const right=s.end.clone().sub(s.p).cross(Z).normalize()
   s.line.material.color.copy(col).multiplyScalar(2.25)
   s.body.material.color.copy(amber).multiplyScalar(2.92)
   flare(s.p,123,73,col,k);flare(s.end,184,36,col,1.46*k)
   for(let i=0;i<2;i++){
    let prev=s.p
    for(let j=1;j<=15;j++){
     const t=j/15,ang=time*21+t*20+Math.PI*i,amp=w*1.36*Math.sin(Math.PI*t)
     const next=v().lerpVectors(s.p,s.end,t).addScaledVector(right,Math.cos(ang)*amp).addScaledVector(Z,Math.sin(ang)*amp)
     line(prev,next,.66,amber,1.56*k);prev=next
    }
   }
  }
  fx.ribbon.material.opacity=.51*key(3,fx.history.length?(time-fx.history[0].t)/.19:0).alpha
  for(const m of batches){
   m.visible=m.count>0
   if(m.count){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true}
  }
 }
}
