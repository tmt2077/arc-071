import {Color} from 'three'
import {v,smooth,forward} from './loader.js'
import clock from './clock159.json'

const ice=new Color(.39,.72,1), ivory=new Color(1,.94,.72)
const copper=new Color(1,.37,.046), blood=new Color(1,.019,.009)
const scatter=n=>{
 let x=Math.imul(n^0x7191,0x45d9f3b)
 x=Math.imul(x^(x>>>16),0x45d9f3b)
 return ((x^(x>>>16))>>>0)/2147483648-1
}
const waves=clock.Storm.shot.filter(r=>r[2]===80009900).map(r=>r[0])
const release=clock.Storm.shot.find(r=>r[2]===80009998)[0]
const launch=clock.Fly.shot[0][0]
const pulse=(t,at,rise,tail)=>smooth(t,at-rise,at)*(1-smooth(t,at,at+tail))
// Reuse the supplied streak and discharge masks. Geometry is animated in
// world coordinates and never participates in hit detection.
export function castDynamics(surface,u,target,pin,fx,leader,power){
 const a=u.action,t=a?.t,name=a?.name
 const flash=(p,color,k,size)=>{
  surface.sprite(0,p,size,size*.16,.08,color,k)
  surface.sprite(0,p,size*.44,size*.44,.08,color,k*.7)
 }
 // Kick only on confirmed contact. A narrow leading edge outruns the glow.
 if(fx.hitSpot&&fx.impactAge<.31&&[0,1,3].includes(fx.hitSkill)){
  const p=fx.hitSpot,age=fx.impactAge,blue=fx.hitSkill===1
  const gain=1-smooth(age,.025,.31),col=blue?ice:copper
  const sideways=forward(u.yaw+Math.PI/2)
  for(let j=0;j<13;j++){
   const angle=2.4*j+fx.hitSkill
   const dir=sideways.clone().multiplyScalar(Math.cos(angle))
   dir.z=Math.sin(angle)
   const span=(blue?245:204)*(.72+.28*Math.cos(8*j))
   const tip=p.clone().addScaledVector(dir,span*smooth(age,-.024,.14))
   const tail=p.clone().addScaledVector(dir,span*smooth(age,.012,.31))
   surface.line(11,tail,tip,16*gain,1,col,.57*gain,ivory,.05*gain)
   surface.line(3,tail,tip,2.6*gain,.34,ivory,gain,col,.06*gain)
  }
  flash(p,col,gain,222)
  power.w=Math.max(power.w,gain)
 }
 for(const s of fx.shots){
  if(s.beam){
   const k=pulse(s.age,.055,.055,.28)
   if(s.end.distanceToSquared(s.p)>10000){
    flash(s.end,copper,k,178)
    flash(s.end,ivory,k,88)
   }
   power.w=Math.max(power.w,k)
  }
  if(s.id===80009904&&s.age>0){
   const k=1-smooth(s.age,0,s.life)
   if(s.hit)flash(s.p,ice,k,178)
  }
 }
 if(name==='Fly'){
  const k=pulse(t,launch,.34,.35)
  if(k>0){
   const p=pin('B_Sword_1'),dir=target.clone().sub(p).normalize()
   const axis=v(0,0,1).cross(dir).normalize()
   const root=p.clone().addScaledVector(dir,85)
   const peak=root.clone().addScaledVector(dir,Math.min(320,root.distanceTo(target)))
   flash(root,ice,k,143)
   for(let j=-2;j<=2;j++){
    const tip=root.clone().addScaledVector(axis,43*j)
    tip.z+=18*j*j
    surface.line(11,tip,peak,17,3,ice,k*.32,ivory,k*.7)
    surface.line(3,tip,peak,1,2,ice,k*.42,ivory,k)
   }
   power.w=Math.max(power.w,k)
  }
 }
 if(name!=='Storm')return
 const origin=pin('a5'),side=forward(u.yaw+Math.PI/2)
 for(const [i,at] of waves.entries()){
  const k=pulse(t,at+.04,.28,.43)
  if(!k)continue
  const q=smooth(t,at-.17,at+.39)
  for(let j=-5;j<=5;j++){
   const from=origin.clone().addScaledVector(side,j*186)
   from.z+=620+137*Math.sin(j*8+i*2)
   const tip=from.clone().lerp(target,q*(.79+.12*Math.cos(j*3+i)))
   const back=from.lerp(target,Math.max(0,q-.48))
   surface.line(11,back,tip,24,7,ice,.04*k,ice,.69*k)
   surface.line(3,back,tip,1,3,ice,.08*k,ivory,k)
  }
  power.w=Math.max(power.w,k*.68)
 }
 const age=t-release
 const arc=pulse(age,-.16,1.15,.39)
 if(!arc)return
 // Fan the red charge across the elevated weapon plane. Each fork retains
 // its shape between pulses, with delayed ignition towards the tips.
 if(!leader)return
 const center=leader
 const front=forward(u.yaw)
 for(const sign of [-1,1])for(let j=0;j<4;j++){
  let prev=center
  const phase=j*7.13+sign*2.6
  const reach=smooth(age,-1.25+.13*j,-.53+.12*j)
  const k=arc*(.68+.32*Math.cos(phase+age*24))
  for(let n=1;n<=48;n++){
   const f=n/48
   if(f>reach)break
   const pt=center.clone().addScaledVector(side,sign*f*(2210-j*190))
   pt.addScaledVector(front,Math.sin(phase+n*.57)*95+(j-1)*f*254)
   const seed=n+53*j+401*sign
   pt.z+=f*(320*j-438)+Math.sin(n*.31+phase)*54+scatter(seed)*33+scatter(61*seed)*14*Math.cos(age*28+j)
   pt.addScaledVector(side,scatter(seed+71)*19)
   const fade=k*(1-f*f)
   surface.line(41,prev,pt,8,6,blood,fade,blood,fade)
   if(n%7===2){
    const end=pt.clone().addScaledVector(side,sign*(160+scatter(seed)*85));end.z+=142*Math.sin(phase+n)
    const fork=pt.clone().lerp(end,.41);fork.z+=38*scatter(seed+509)
    surface.line(41,pt,fork,4,3,blood,fade*.74,blood,fade*.46)
    surface.line(41,fork,end,3,1,blood,fade*.46,blood,0)
   }
   prev=pt
  }
  surface.line(11,center,prev,121,38,blood,k*.38,blood,0)
 }
 flash(center,blood,arc,405)
 power.w=Math.max(power.w,pulse(age,0,.1,.29))
}
