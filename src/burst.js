import * as T from 'three'
import {v,local,clamp} from './loader.js'
const red=new T.Color(3,.105,.06),gold=new T.Color(2,1.6,.71),white=new T.Color(2,1.94,1.83)
export function thunder(s,c,fx){
 const p=c.p,t=p.action?.name==='Storm'?p.action.t:-1
 for(const shot of fx.shots){
  if(!shot.beam)continue
  const from=p.rig.pin(shot.origin).clone(),to=shot.end
  const dir=to.clone().sub(from),len=dir.length()
  if(len<52)continue
  dir.normalize()
  if(dir.dot(p.rig.opticalAxis())<.28)continue
  from.addScaledVector(dir,34)
  const a=clamp(Math.min(shot.age*24,(shot.life-shot.age)*15))
  const amber=new T.Color(2.9,1.24,.14)
  s.line(41,from,to,2,6,white,a*.86)
  s.line(41,from,to,7,17,amber,a*.31)
  s.line(41,from,to,14,39,amber,a*.084)
  const side=v(-dir.y,dir.x,0).normalize(),up=side.clone().cross(dir)
  for(let i=0;i<6;i++){
   let last=from
   for(let j=1;j<=19;j++){
    const q=j/19,h=q*14+i*2.4-shot.age*21,r=Math.sin(q*3.14)*(6+i*1.6)
    const b=from.clone().lerp(to,q).addScaledVector(side,r*Math.cos(h)).addScaledVector(up,r*Math.sin(h))
    s.line(41,last,b,.66,.75,amber,a*.54)
    last=b
   }
  }
 }
 const dt=fx.collapse?c.time-fx.collapse.at:10
 if(t>5.35&&t<8.47){
  const center=local(v().setFromMatrixPosition(p.rig.bones[6].matrixWorld))
  const yaw=p.yaw??p.a??0
  const side=v(-Math.sin(yaw),Math.cos(yaw),0),axis=v(side.y,-side.x,0)
  const r=clamp((t-6.29)*4,0,1),color=gold.clone().lerp(red,r)
  const fade=Math.min(1,(t-5.35)*3,(8.47-t)*4)
  for(let i=0;i<16;i++){
   const sign=i%2?1:-1,seed=i*37.8
   const reach=(.5+.5*r)*(1130+390*Math.sin(seed))
   const height=315*Math.cos(seed*2)+142
   let a
   for(let j=0;j<=22;j++){
    const u=j/22
    if(u>(t-5.35-.18*Math.abs(Math.sin(seed)))*3)break
    const noise=Math.sin(seed+j*73.6+t*8)+.5*Math.cos(seed*9+j*4+t*13)
    const b=center.clone().addScaledVector(side,sign*(90+reach*u+noise*13)).addScaledVector(axis,105+u*390*Math.sin(seed)+25*noise)
    b.z+=height*u+Math.sin(u*5+seed+t*3)*36+noise*16
    if(a){
     const w=(1-u*.78)*(i<6?3.1:1.65)
     const f=fade*(1-u*u)*(.64+.32*Math.sin(seed+17*t))
     s.line(41,a,b,w,w,color,f)
     if(i<6)s.line(41,a,b,w*6,w*6,color,f*.15)
     if(j%6===3)s.line(41,b,b.clone().addScaledVector(side,sign*77).add(v(0,0,noise*58)),w*.75,.1,color,f*.72)
    }
    a=b
   }
  }
  for(let i=0;i<13;i++){
   const k=(t*1.6+i*.618)%1,x=(i-6)*65
   const a=center.clone().addScaledVector(side,x*(.65+k)).addScaledVector(axis,152)
   a.z+=720*k-310
   s.line(41,a,a.clone().addScaledVector(side,x*.26).add(v(0,0,205)),1.8,.18,white,fade*Math.sin(k*3.14)*.71,white,0)
  }
 }
 if(dt>=0&&dt<.75){
  const origin=fx.collapse.pt,f=(1-dt/.75)**2
  for(let i=0;i<12;i++){
   let a=origin.clone();a.z+=15
   for(let j=1;j<=15;j++){
    const k=i*2.4+.095*Math.sin(j*49+i*11+dt*9),d=j*(10+32*(1-f))
    const b=v(origin.x+Math.cos(k)*d,origin.y+Math.sin(k)*d,c.ground.floor(origin.x+Math.cos(k)*d,origin.y+Math.sin(k)*d)+15+10*Math.sin(j*53+i))
    s.line(41,a,b,6-j*.36,5.8-j*.36,red,f)
    a=b
   }
  }
 }
}
