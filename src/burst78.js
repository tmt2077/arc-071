import * as T from 'three'
import {v,smooth} from './loader.js'

const amber78=new T.Color(1,.56,.19),cream78=new T.Color(1,.879,.613)
const core78=new T.Color(1,.777,.361),white78=new T.Color(1,1,1)
const hot78=new T.Color(1,.918,.742),warm78=new T.Color(1,.439,.115)
const rand78=(a,b)=>a+Math.random()*(b-a)
export function contactBurst78(fx,site,heavy){
 const out=site.normal.clone().addScaledVector(site.eye,.37).normalize()
 const sparks=fx.sparks78??=[]
 const scatter=(col,n,speed,gravity,radius,time,carry)=>{
  for(let i=0;i<n&&sparks.length<710;i++){
   const vel=v().randomDirection()
   vel.z=Math.abs(vel.z)+.15
   vel.multiplyScalar(rand78(.22,1.07)*speed).addScaledVector(out,carry)
   sparks.push({p:site.point.clone(),vel,col,size:radius*rand78(.54,1.28),age:0,
    life:time*rand78(.63,1.17),drag:rand78(.58,1.22),gravity})
  }
 }
 scatter(amber78,heavy?36:20,heavy?612:421,875,heavy?7.4:6.2,.325,heavy?235:145)
 scatter(cream78,heavy?13:7,heavy?840:554,1230,heavy?5.7:4,.214,106)
 fx.site78=site;site.age81=0;site.pulse=heavy?1:.71
}
export function tickBurst78(fx,dt){
 if(fx.site78&&(fx.site78.age81+=dt)>.245)fx.site78=null
 const sparks=fx.sparks78
 if(!sparks?.length)return
 for(let i=sparks.length-1;i>=0;i--){
  const s=sparks[i]
  s.age+=dt
  if(s.age>=s.life){
   sparks[i]=sparks[sparks.length-1];sparks.pop();continue
  }
  s.vel.multiplyScalar(Math.exp(-s.drag*dt));s.vel.z-=s.gravity*dt
  s.p.addScaledVector(s.vel,dt)
 }
}
export function renderBurst78(fx,surface){
 const site=fx.site78,t=(site?.age81??1)/.245
 if(site&&t<1){
  const m=fx.s.camera.matrixWorld.elements
  const eye=v(-m[14],m[12],m[13]),right=v(-m[2],m[0],m[1]),up=v(-m[6],m[4],m[5])
  const peak=site.pulse*(1-t)**2,r=site.pulse*(75+46*t)
  const p=site.point.clone().addScaledVector(eye.sub(site.point).normalize(),7.9)
  surface.sprite(0,p,r,r*.857,.15,core78,peak)
  surface.sprite(0,p,1.72*r,15,.394,white78,.93*peak)
  const gain=peak*(1-smooth(t,.12,.66))
  if(gain>.004){
   const beam=site.normal.clone().multiplyScalar(.47).addScaledVector(right,.94).addScaledVector(up,.41).normalize()
   const short=up.clone().multiplyScalar(.83).addScaledVector(right,-.48).normalize()
   for(const side of [-1,1]){
    surface.line(3,p,p.clone().addScaledVector(beam,side*r*1.31),5.8,.07,hot78,gain,warm78,0)
    surface.line(3,p,p.clone().addScaledVector(short,side*r*.616),3.43,.07,hot78,gain,warm78,0)
   }
  }
 }
 if(fx.sparks78?.length){
  const end=v()
  for(const s of fx.sparks78){
   const f=s.age/s.life
   surface.line(3,s.p,end.copy(s.p).addScaledVector(s.vel,-.044),s.size*(.24-.165*f),.03,s.col,1-f,s.col,0)
   if(s.size>4.6)surface.sprite(0,s.p,9,9,0,s.col,.53*(1-f))
  }
 }
}
