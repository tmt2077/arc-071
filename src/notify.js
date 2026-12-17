import * as T from 'three'
import {layers} from './glints.js'
import {all,v,clamp,smooth,mix,forward} from './loader.js'

const X=v(1),Y=v(0,1),Z=v(0,0,1)
const amber=new T.Color(1,.777,.361),frost=new T.Color(.52,.78,1),red=new T.Color(1,.385,.08)
// Every mesh in this batch is visual only. The combat simulation owns hit volumes.
export async function ornaments(fx){
 const b=all.get('u'),timeline=b.data.timeline
 const surface=layers(fx,b)
 const tap=surface.sprite,band=surface.line
 const whiteCore=new T.Color(1,1,1),rush=new T.Color(.86,.93,1.)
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
  surface.begin();fx.charge=0
  if(fx.hitSpot&&fx.impactAge<.19){
   const t=fx.impactAge/.19
   tap(0,fx.hitSpot,91+59*t,83+42*t,.18,amber,1-t)
   tap(0,fx.hitSpot,214,29,.04,whiteCore,.58*(1-t))
  }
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
     tap(10,pt,w*1.32,w*1.18,time,amber,f)
     tap(0,pt,w*2.4,w*.4,0,amber,.9*f)
     if(!kind){
      fx.charge=t0
      circle(pt.clone().addScaledVector(axis,29),axis,73-49*t0,amber,.86*f)
      tap(12,pt,w*1.7,w*1.7,-time*3.4,amber,.62*f,t0)
     }
    }else if(kind<5){
     const col=key(2,t0)
     tap(0,pt,52,41,time,col,col.alpha);tap(1,pt,59,67,-time*1.8,col,.36*col.alpha)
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
      const dir=aim.clone().addScaledVector(axis,178).sub(pos).normalize()
      const tip=pos.clone().addScaledVector(dir,136*size),hilt=pos.clone().addScaledVector(dir,-78*size)
      const edgeColor=rear?frost:amber
      marker.position.copy(pos);marker.scale.setScalar(size)
      marker.quaternion.setFromUnitVectors(X,dir);marker.rotateX(phase*.24);swords()
      tap(10,tip,28*size,26*size,phase,edgeColor,reveal)
      band(11,hilt,tip,9*size,1.65*size,edgeColor,reveal,edgeColor,.85*reveal)
      band(3,hilt,tip,1.6*size,.38*size,edgeColor,.81*reveal,edgeColor,reveal)
      if(!rear)band(13,hilt,hilt.clone().addScaledVector(dir,-109*size),24*size,47*size,edgeColor,.56*reveal,edgeColor,0,Math.min(1,t0*.91+.078*(i%3)/2))
     }
    }else if(kind<=8){
     const end=p.rig.pin('a0')
     band(12,p.rig.pin('a1'),end,39,51,frost,.43,frost,.76,(t0*3)%1)
     tap(10,end,81,53,-time,frost,.91)
    }else if(kind<=10){
     const col=kind===9?red:amber,f=Math.min(1,t0*5,(1-t0)*6),dir=aim.clone().sub(pt).normalize()
     tap(10,pt,215,158,time,col,f)
     const arm=dir.clone().cross(Z).normalize(),high=arm.clone().cross(dir)
     let prev=null
     for(let j=0;j<=24;j++){
      const q=time*.64+j*Math.PI/12
      const pt1=pt.clone().addScaledVector(arm,146*f*Math.cos(q)).addScaledVector(high,146*f*Math.sin(q))
      if(prev)band(14,prev,pt1,4,4,col,.65*f,col,.65*f,j/24+time*.42)
      prev=pt1
     }
     if(kind===9){
      blade(pt,dir,1.7*f,time,col,f)
      band(12,pt.clone().addScaledVector(dir,-276),pt.clone().addScaledVector(dir,228),110,90,col,f,col,.69*f,(t0*2)%1)
     }
    }else if(kind===11){
     const f=Math.min(1,t0*7,(1-t0)*6)
     for(let i=0;i<3;i++){
      const a=i*2.0944+time*2.3
      const dir=v(Math.cos(a),Math.sin(a),.41*Math.sin(2*a))
      const position=pt.clone().addScaledVector(dir,215)
      const front=position.clone().sub(p.rig.pin('a4')).normalize().dot(axis)
      const phase=.74*t0+.115*i,light=.405*f*(.44+.56*smooth(front,-.85,.33))
      tap(13,position,77+13*t0,94,a,frost,light,phase)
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
    const col=s.final?amber:s.id===80009904?rush:frost
    const thickness=s.final?34:s.ring?6:s.rain?9:11
    if(!s.hit){
     const tip=s.p.clone().addScaledVector(dir,139*size),hilt=s.p.clone().addScaledVector(dir,-82*size)
     band(3,hilt,tip,1.1*size,.47*size,col,.62*f,amber,f)
     band(1,hilt,tip,15*size,8*size,col,.46*f,col,.25*f,-time*1.1)
     tap(0,hilt,34*size,19*size,time*.7,col,.64*f)
     tap(0,tip,20*size,18*size,-time*.67,amber,.64*f)
    }
    if(s.age>s.wait&&!s.ring){
     const distance=s.src.distanceTo(s.p),offset=Math.min(138*size,distance)
     const tail=s.p.clone().addScaledVector(dir,-Math.min(780*size,distance))
     const start=s.p.clone().addScaledVector(dir,-offset)
     if(distance>2)band(11,s.p,tail,thickness*1.1,thickness*2.6,col,.88*(s.hit?.93:1)*f,col,.1*f)
     if(distance>offset+2){
      band(4,start,s.p.clone().addScaledVector(dir,-Math.min(distance,offset+461*size)),thickness*2,.6,col,f,col,0,time*2)
      band(3,start,s.p.clone().addScaledVector(dir,-Math.min(distance,offset+517*size)),.83,thickness*.21,col,f,col,0)
     }
    }
    continue
   }
   const col=key(0,s.age/s.life),k=Math.min(1,(s.life-s.age)*18,s.age*19)
   const w=(s.id===80000001?17:24)*(.56+.055*Math.sin(time*93))*k
   const A=s.p,delta=s.end.clone().sub(A).normalize()
   const B=s.end.clone().addScaledVector(delta,-Math.min(72,A.distanceTo(s.end)*.30))
   const right=delta.clone().cross(Z).normalize(),up=right.clone().cross(delta).normalize()
   band(1,A,B,w*3.3,w*4.1,col,k,col,k,time*2.15)
   band(11,A,B,w*2.4,w*2.6,col,.41*k,amber,.59*k)
   band(4,A,B,w*1.05,w*1.51,amber,.79*k,col,.6*k,-time*4.1)
   band(3,A,B,w*.23,w*.33,whiteCore,k,amber,k)
   tap(10,A,123,73,-time,col,k);tap(0,A,175,17,.035,whiteCore,.83*k)
   tap(10,B,148,129,time*2,col,k);tap(0,B,185,28,.24,col,k)
   for(let i=0;i<2;i++){
    let prev=A
    for(let j=1;j<=15;j++){
     const t=j/15,ang=time*21+t*20+Math.PI*i,amp=w*1.36*Math.sin(Math.PI*t)
     const next=v().lerpVectors(A,B,t).addScaledVector(right,Math.cos(ang)*amp).addScaledVector(up,Math.sin(ang)*amp)
     band(3,prev,next,.51,.61,amber,.73*k,col,.62*k);prev=next
    }
   }
  }
  surface.flush()
  fx.ribbon.material.opacity=.51*key(3,fx.history.length?(time-fx.history[0].t)/.19:0).alpha
  for(const m of batches){
   m.visible=m.count>0
   if(m.count){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true}
  }
 }
}
