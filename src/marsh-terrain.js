import {v} from './loader.js'

// The renderer uses Y-up metres. Combat and sound query the Z-up centimetre grid.
// Clearance was computed after clipping the native pond to its contiguous arena.
export function marshTerrain({solid,floors,room,types,spawn}){
 const size=1025
 function sample(a,x,y){
  const i=512+y*.05,j=512-x*.05
  if(i<0||i>1023||j<0||j>1023)return 0
  const u=i|0,w=j|0,p=w*size+u,t=i-u,f=j-w
  return (1-f)*(a[p]*(1-t)+a[p+1]*t)+f*(a[p+size]*(1-t)+a[p+size+1]*t)
 }
 const floor=(x,y)=>sample(floors,x,y)-128
 const clearance=(x,y)=>sample(room,x,y)*2
 function surfaceAt(x,y){
  const col=Math.round(512+y*.05),row=Math.round(512-x*.05)
  return col>=0&&col<size&&row>=0&&row<size?types[col+row*size]:null
 }
 function advance(p,d,foe){
  const n=Math.max(1,Math.ceil(Math.hypot(d.x,d.y)/13)),dx=d.x/n,dy=d.y/n,r=foe?78:35
  for(let i=0;i<n;i++){
   if(clearance(p.x+dx,p.y+dy)>=r){p.x+=dx;p.y+=dy;continue}
   if(clearance(p.x+dx,p.y)>=r)p.x+=dx
   else if(clearance(p.x,p.y+dy)>=r)p.y+=dy
   else{
    const x=clearance(p.x+10,p.y)-clearance(p.x-10,p.y)
    const y=clearance(p.x,p.y+10)-clearance(p.x,p.y-10)
    const a=(dy*x-dx*y)/Math.max(x*x+y*y,.0001)
    if(clearance(p.x-y*a,p.y+x*a)>=r){p.x-=y*a;p.y+=x*a}
   }
  }
  p.z=floor(p.x,p.y)
 }
 // The three nav chunks meet in a narrow side channel. A direct pursuit is
 // cheap in open water. On obstruction route through the original walkable
 // clearance field, caching the next links until the target moves one metre.
 const step=40,side=513,n=side*side
 const nearest=(p,radius)=>{
  const x=Math.round(p.y/step)+256,z=256-Math.round(p.x/step)
  let closest=-1,distance=Infinity
  for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
   const d=dx*dx+dz*dz
   if(d>=distance||x+dx<1||z+dz<1||x+dx>511||z+dz>511)continue
   if(room[2*((z+dz)*size+x+dx)]<40)continue
   distance=d;closest=(z+dz)*side+x+dx
  }
  return closest
 }
 function clear(a,x,y){
  const dx=x-a.x,dy=y-a.y,steps=Math.ceil(Math.hypot(dx,dy)/20)
  for(let i=1;i<steps;i++){
   if(clearance(a.x+dx*i/steps,a.y+dy*i/steps)<78)return false
  }
  return true
 }
 const via=new Int32Array(n),queue=new Int32Array(n)
 const neighbors=[-1,1,-side,side,-side-1,-side+1,side-1,side+1]
 let aimX=Infinity,aimY=Infinity
 function route(a,b){
  if(Math.hypot(b.x-a.x,b.y-a.y)<150||clear(a,b.x,b.y))return b
  const origin=nearest(a,2)
  if(origin<0)return b
  if(Math.hypot(aimX-b.x,aimY-b.y)>=100){
   const goal=nearest(b,5)
   if(goal<0)return b
   aimX=b.x;aimY=b.y
   let head=0,tail=1
   via.fill(-1);via[goal]=goal;queue[0]=goal
   while(head<tail){
    const pos=queue[head++]
    for(const d of neighbors){
     const cell=pos+d
     if(via[cell]!==-1)continue
     const x=cell%side,z=(cell/side)|0
     if(x<1||z<1||x>511||z>511||room[2*(z*size+x)]<40)continue
     via[cell]=pos;queue[tail++]=cell
    }
   }
  }
  let stepTo=via[origin],target=b
  for(let i=0;i<16&&stepTo>=0;i++){
   const x=(256-((stepTo/side)|0))*step,y=(stepTo%side-256)*step
   if(i>0&&!clear(a,x,y))break
   target=v(x,y,floor(x,y))
   if(via[stepTo]===stepTo)break
   stepTo=via[stepTo]
  }
  return target
 }
 function trace(from,dir,len,pad){
  const n=Math.max(1,Math.ceil(len/12))
  for(let i=1;i<=n;i++){
   const d=len*i/n,x=from.x+dir.x*d,y=from.y+dir.y*d,h=from.z+dir.z*d
   const obstruction=Math.max(-1,sample(solid,x,y)-32768)
   if(h<obstruction+pad)return Math.max(0,d-pad-7)
  }
  return len
 }
 function collision(a,b){
  const delta=b.clone().sub(a),len=delta.length()
  return len<60?len:trace(a,delta.multiplyScalar(1/len),len,37)
 }
 const ground={
  marsh:true,start:spawn?.start??[-4410.089,-122.111],enemy:spawn?.enemy??[0,0],
  enemyYaw:spawn?.enemyYaw??(-169.323607*Math.PI/180),front:[2100,42],near:[-1485,-121],
  floor,surfaceAt,advance,route,
  atGate:p=>p.x>=4020&&Math.abs(p.y-180)<680,
  reset(){},press75(a,b,foe,side,frame){frame.layer=0;return 0},commit75(){}
 }
 const levels={stats:{pending:0,received:0},refresh(){},collision,beam68:(a,d,len)=>trace(a,d,len,0)}
 return {ground,levels}
}
