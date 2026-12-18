import {Color,CatmullRomCurve3} from 'three'
import {v,forward,smooth} from './loader.js'

const ember=new Color(1,.145,.018),gold=new Color(1,.47,.071),white=new Color(1,.91,.64)
const up=v(0,0,1)
const floorAt=(p,c)=>c.ground.floor(p.x,p.y)
// A travelling front marks the moving probe span without drawing long
// socket-to-socket lines across the arena. Keep every stroke depth tested.
function front(batch,u,c,fx,state,keys,age,charge){
 if(age<-.21||age>.32)return
 const phase=smooth(age,-.21,.078),scale=smooth(age,-.21,-.095)*(1-smooth(age,.065,.32))
 const [id]=keys.at(-1)
 const p=u.rig.pin(keys[0][0]),end=u.rig.pin(id)
 const ray=end.clone().sub(p).normalize(),side=ray.clone().cross(up).normalize()
 const reach=p.distanceTo(end)
 if(reach<1)return
 const n=charge?24:12
 for(let j=0;j<n;j++){
  const y=j/(n-1)*2-1
  const width=charge?142:94
  const shift=width*(.47+.53*phase)*(y+.09*Math.sin(17*j+3*age))
  const pos=p.clone().lerp(end,phase).addScaledVector(side,shift)
  pos.addScaledVector(ray,-y*y*width*.73-49*Math.sin(j*34+age*17))
  pos.z+=Math.cos(j*4.2+age*13)*(charge?53:26)
  const z=floorAt(pos,c)
  pos.z=Math.max(pos.z,z+10+j%4*7)
  const tail=pos.clone().addScaledVector(ray,-Math.min(reach*phase*.56,21+(j*67%128)))
  tail.addScaledVector(side,-shift*.34);tail.z+=Math.cos(17*j)*24
  const k=scale*(.91-.63*y*y)*(.68+.32*Math.cos(13*j+15*age))
  batch.stroke(tail,pos,1.71,j%3?gold:white,k*1.36)
  batch.stroke(tail,pos,8.1,ember,k*.34)
 }
 const marker=state.fronts[id]??=-10
 if(phase>.16&&age<.15&&u.action.t-marker>.082){
  state.fronts[id]=u.action.t
  const pos=p.lerp(end,phase);pos.z=floorAt(pos,c)
  fx.puff(pos,charge,ray.multiplyScalar(-640),true)
 }
}
const feet=['foot_l_1','foot_r_1','foot_l_2','foot_r_2']

// Only draw from the physical weapon and feet. q0..q31 are broad-phase
// damage probes, including some that extend metres past the visible blade.
export function enemyStroke(batch,u,c,fx){
 const a=u.action
 if(!a?.melee||!u.hp)return
 const {thread,stroke}=batch
 const rush=a.name==='Rush',hammer=a.name==='Hammer',t=a.t
 const state=a.pathFX??={trail:[],feet:[],hits:new Map(),fronts:{},last:-1}
 const fresh=t>state.last
 const firstWindow=a.clip.ev.find(e=>e[0]==='sweep')?.[1]
 let warn=0,cut=0,run=0
 const tip=u.rig.pin('e0'),hand=u.rig.pin('e1')
 for(const [type,start,len,,,,,points] of a.clip.ev){
  if(type!=='sweep')continue
  const age=t-start
  if(age<-.54||age>len+.51)continue
  const charge=rush&&points[0][0]==='q0'
  if(!charge||start===firstWindow)
   warn=Math.max(warn,smooth(age,-.54,-.09)*(1-smooth(age,-.06,.14)))
  const strength=smooth(age,-.16,.04)*(1-smooth(age,len,len+.22))
  if(charge||a.name==='Sweep')front(batch,u,c,fx,state,points,age,charge)
  if(charge)run=Math.max(run,strength)
  else cut=Math.max(cut,strength)
  if((hammer||rush)&&!charge&&age>=0&&age<len+.085&&!state.hits.has(start)){
   const p=tip.clone(),z=floorAt(p,c)
   if(p.z>z+117)continue
   p.z=z+5
   state.hits.set(start,{p,t})
   for(let j=0;j<4;j++)fx.puff(p,true,forward(u.yaw+j*1.57).multiplyScalar(690),true)
  }
 }
 const dir=forward(u.yaw)
 const heat=warn*1.14+cut*.95+run*.42
 if(heat>0){
  const edge=tip.clone().lerp(hand,.46)
  stroke(edge,tip,26,ember,.38*heat)
  stroke(edge,tip,7,gold,1.12*heat)
  stroke(edge,tip,1.2,white,heat)
  for(let j=0;j<13;j++){
   const f=(t*2.41+j*.618)%1
   const p=tip.clone().lerp(edge,.66*f)
   const gust=forward(j*2.4+t).multiplyScalar(44*(1-f)).addScaledVector(up,(1-f)*(56+j*3))
   stroke(p.clone().add(gust),p.addScaledVector(gust,.57),2.02,gold,heat*Math.sin(f*Math.PI))
  }
 }
 // Track the outer third of the swinging weapon at the actual animated
 // pose, retaining angular history through the follow-through only.
 const trail=state.trail,life=hammer?.245:.185
 if(fresh){
  if(trail.length&&tip.distanceToSquared(trail.at(-1).tip)>370**2)trail.length=0
  while(trail.length&&t-trail[0].t>life)trail.shift()
  trail.push({t,tip,hand})
 }
 if(cut>0&&trail.length>1){
  // Subdivide fast swings at low render rates without altering the hit clock.
  const tipPath=new CatmullRomCurve3(trail.map(k=>k.tip))
  const handPath=new CatmullRomCurve3(trail.map(k=>k.hand))
  for(let i=1;i<trail.length;i++){
   const h=trail[i-1],b=trail[i]
   const segments=Math.max(1,Math.min(6,Math.ceil(h.tip.distanceTo(b.tip)/32)))
   let edge=h.tip,base=h.hand
   for(let j=1;j<=segments;j++){
    const at=(i-1+j/segments)/(trail.length-1)
    const cur=j===segments?b.tip:tipPath.getPoint(at)
    const end=j===segments?b.hand:handPath.getPoint(at)
    const gain=cut*(1-(t-h.t-(b.t-h.t)*(j-.5)/segments)/life)**1.4
    for(const [part,r,color,power] of [[.09,22,ember,.22],[.17,19,ember,.18],[.02,4.1,gold,1.1],[.025,1.54,white,1.15],[.11,2,gold,.66],[.23,1.29,ember,.72]]){
     thread(edge.clone().lerp(base,part),cur.clone().lerp(end,part),r*Math.sqrt(gain),color,power*gain)
    }
    edge=cur;base=end
   }
  }
 }
 // A charging beast kicks up the snow on contact. Trail length is capped
 // at the distance actually travelled, including when the attack stalls.
 if(fresh){
  for(let i=0;i<feet.length;i++){
   const p=u.rig.pin(feet[i]),f=state.feet[i]??={last:-1}
   const z=floorAt(p,c),landed=p.z-z<46
   if(run>0&&landed&&(!f.planted||t-f.last>.24)){
    f.last=t
    fx.puff(p.clone().setZ(z),false,dir.clone().multiplyScalar(810),true)
   }
   f.planted=landed
  }
  state.travel=state.pos?Math.min(221,Math.max((state.travel||0)*Math.exp(-14*(t-state.last)),u.p.distanceTo(state.pos)*.17/(t-state.last))):0
  state.pos=u.p.clone();state.last=t
 }
 if(run>0){
  for(const sign of [-1,1]){
   const p=u.rig.pin(sign>0?'hand_l':'hand_r')
   const offset=dir.clone().cross(up).multiplyScalar(-sign)
   const stride=state.travel||0
   for(let j=0;j<7;j++){
    const f=(t*3.6+j*.618)%1
    const start=p.clone().addScaledVector(offset,19+j*6).addScaledVector(dir,17-f*stride)
    start.z-=20+14*j+Math.sin(f*3.142)*36
    stroke(start,start.clone().addScaledVector(dir,-stride*.61),2.1,j%2?gold:ember,run*1.1*Math.sin(f*Math.PI))
   }
  }
 }
 // Ground splinters are anchored once at contact. Trace the snow surface
 // instead of leaving a projected shock decal at the weapon's old height.
 for(const {p,t:born} of state.hits.values()){
  const f=(t-born)/.43
  if(f<0||f>1)continue
  for(let j=0;j<24;j++){
   const ray=forward(j*2.39996)
   const travel=(87+155*((j*.618)%1))*Math.sqrt(f)
   const at=k=>{
    const q=p.clone().addScaledVector(ray,travel*k)
    q.z=floorAt(q,c)+6+(j%3===1?95:14)*f*(1-f)*4*k
    return q
   }
   const m=at(.35+.58*f),n=at(1)
   stroke(m,n,5*(1-f),ember,.86*(1-f))
   stroke(m,n,1.6*(1-f),white,1.7*(1-f))
  }
 }
}
