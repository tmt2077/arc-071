import {v,clamp} from './loader.js'

// Simulation is Z-up in centimetres. The island and its two height grids
// are Y-up in metres. The second grid excludes the eaves above the steps.
export function iceTerrain(solid,steps){
 function sample(a,w,h,x,y){
  if(x<0||y<0||x>=w-1||y>=h-1)return 0
  const i=Math.floor(x),j=Math.floor(y),p=i+j*w,dx=x-i,dy=y-j
  return (1-dy)*(a[p]*(1-dx)+a[p+1]*dx)+dy*(a[p+w]*(1-dx)+a[p+w+1]*dx)
 }
 const top=(x,y)=>sample(solid,1441,1701,(y+7200)*.1,(4800-x)*.1)
 const step=(x,y)=>sample(steps,161,401,(y+400)*.2,(-x-400)*.2)
 const stairwell=(x,y)=>x>=-2399&&x< -465&&Math.abs(y)<261
 function floor(x,y){
  if(stairwell(x,y)){
   // Smooth each tread over one boot length. Leave the side rails out.
   const b=clamp(y,-182,196)
   return .5*step(x,b)+.25*(step(x-12,b)+step(x+12,b))
  }
  return top(x,y)
 }
 function obstruction(x,y){
  if(x> -549&&x<240&&Math.abs(y)<710)return 1500
  if(stairwell(x,y))return floor(x,y)
  return top(x,y)
 }
 function trace(from,dir,len,pad){
  const n=Math.ceil(len/12)
  for(let i=1;i<=n;i++){
   const d=len*i/n,x=from.x+dir.x*d,y=from.y+dir.y*d,h=from.z+dir.z*d
   if(h<obstruction(x,y)+pad)return Math.max(0,d-pad-10)
  }
  return len
 }
 function collision(from,to){
  const dir=to.clone().sub(from),len=dir.length()
  return len<60?len:trace(from,dir.multiplyScalar(1/len),len,37)
 }
 // A continuous strip of open ice connects both sides of the arena.
 // The narrow central aisle between the lions leads up to the landing.
 function canEnter(x,y,foe){
  const r=foe?76:41,side=Math.abs(y)
  if(x< -8600||x> -671-r||side>3270)return false
  if(x> -2530){
   const half=x> -1080?176:x> -2220?222:213
   if(side<=half-r)return true
   if(x> -1910||side<478)return false
  }
  if(x< -3920)return true
  return top(x+r,y)<51&&top(x-r,y)<51&&top(x,y-r)<51&&top(x,y+r)<51&&top(x,y)<51
 }
 function advance(p,d,foe){
  const n=Math.max(1,Math.ceil(Math.hypot(d.x,d.y)/15))
  const dx=d.x/n,dy=d.y/n
  for(let i=0;i<n;i++){
   if(canEnter(p.x+dx,p.y+dy,foe)){p.x+=dx;p.y+=dy}
   else if(canEnter(p.x+dx,p.y,foe))p.x+=dx
   else if(canEnter(p.x,p.y+dy,foe))p.y+=dy
  }
  p.z=floor(p.x,p.y)
 }
 function route(a,b){
  const ascent=p=>p.x> -2520&&Math.abs(p.y)<215
  if(ascent(a)!==ascent(b)){
   const level=ascent(a)?b:a
   if(Math.abs(level.y)>92)return v(-2700,0,0)
  }
  if(!ascent(a)&&!ascent(b)&&(a.x> -2550||b.x> -2550)&&Math.abs(a.y-b.y)>430){
   return v(-2760,(a.y+b.y)*.5,0)
  }
  return b
 }
 const ground={
  ice:true,surfaceAt:(x,y)=>Math.abs(floor(x,y))<.01&&!stairwell(x,y)?11:null,start:[-5550,-129],enemy:[-4067,96],front:[-3850,0],floor,advance,route,
  atGate:p=>p.x>=-970&&Math.abs(p.y)<213,
  // Bare solid ice does not take persistent snow imprints.
  reset(){},press75(a,b,foe,side,frame){frame.layer=0;return 0},commit75(){}
 }
 const levels={stats:{pending:0,received:0},refresh(){},collision,beam68:(a,b,len)=>trace(a,b,len,0)}
 return {ground,levels}
}
