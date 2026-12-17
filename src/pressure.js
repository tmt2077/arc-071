import encoded from './sole.json'
import {contact,remap,accumulate} from './interaction.js'
let sole,noise
export async function prepareSoles(key){
 const b=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
 const raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12)},key,b.subarray(12)))
 const area=176*96
 sole=[raw.subarray(0,area),raw.subarray(area,2*area)]
 noise=raw.subarray(2*area)
}
// Source simulation: 4096 cm / 512, 30 cm landscape range. The browser
// stores fine history in terrain space rather than scrolling the camera grid.
const cell=4096/512,scale=30,base=.8549,edge=.5
// Match the visual rig's maximum ground following travel in cm.
export const sinkLimit=7.5,reliefRange=2*cell
const offsets=[]
accumulate({angleSeed:0,radius:cell,pressure:0,sample:(x,y)=>{offsets.push([x,y,Math.hypot(x,y)]);return 0}})
const total=offsets.reduce((n,o)=>n+o[2],0)
function sample(a,w,x,y){
 const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,k=j*w+i
 return (1-v)*((1-u)*a[k]+u*a[k+1])+v*((1-u)*a[k+w]+u*a[k+w+1])
}
const scratch=new Float32Array(128*128)
const heights=new Float32Array(scratch.length)
const mask=new Float32Array(scratch.length)
export function solve(f,heel,toe,side,frame){
 const {pitch,cols,rows,values,texture}=f.pressure
 const {step,nx,g,x0,y0}=f
 const dx=toe.x-heel.x,dy=toe.y-heel.y,len=Math.hypot(dx,dy)
 if(len<pitch)return
 const rx=dx/len,ry=dy/len
 const pad=len+cell*2
 const u=Math.max(1,Math.floor((Math.min(heel.x,toe.x)-x0-pad)/pitch))
 const v=Math.max(1,Math.floor((Math.min(heel.y,toe.y)-y0-pad)/pitch))
 const end=Math.min(cols-2,Math.ceil((Math.max(heel.x,toe.x)-x0+pad)/pitch))
 const top=Math.min(rows-2,Math.ceil((Math.max(heel.y,toe.y)-y0+pad)/pitch))
 const w=end-u+3,h=top-v+3
 if(w*h>scratch.length)return
 scratch.fill(0,0,w*h);heights.fill(0,0,w*h);mask.fill(0,0,w*h)
 const radius=frame.radius
 // Reconstruct a local minimum surface from the boot mesh. The motion rig
 // is referenced to snow top, so use the ankle clearance as contact reach.
 for(let j=v;j<=top;j++)for(let i=u;i<=end;i++){
  const x=x0+i*pitch-heel.x,y=y0+j*pitch-heel.y
  const t=(x*rx+y*ry)/len,lateral=y*rx-x*ry
  const a=48*(1+t),b=48*(1+lateral/len)
  if(a<0||b<0||a>=175||b>=95)continue
  const soleZ=sample(sole[side],176,a,b)/8
  const clearance=frame.heel+(frame.ball-frame.heel)*Math.max(0,Math.min(1,t))
  // Animation can put the ankle below the undeformed surface on stairs.
  // Do not count that overlap as extra snow thickness.
  const dz=soleZ+Math.max(0,clearance)-radius
  if(soleZ>=scale||dz>=0)continue
  const wave=noise[((j*pitch)&511)*512+((i*pitch)&511)]/255
  const k=(j-v+1)*w+i-u+1
  scratch[k]=contact({dx:0,dy:lateral,dz,radius,velocity:frame.velocity,noise:wave,groundScale:base,maxHeight:scale,valid:true})
 }
 let lost=0,raised=0,touch=false,changed=false
 for(let j=v;j<=top;j++)for(let i=u;i<=end;i++){
  const k=(j-v+1)*w+i-u+1,idx=4*(j*cols+i)
  const cover=g.attributes.cover.getX(Math.round(i*pitch/step)+(nx+1)*Math.round(j*pitch/step))
  if(!cover)continue
  const previous=values[idx+2]/255
  const {pressure,height}=remap({center:scratch[k],left:scratch[k-1],right:scratch[k+1],up:scratch[k-w],down:scratch[k+w],blurWeight:20*frame.dt,previous,inside:1,fade:1,base,edge,scale})
  if(scratch[k]>0)touch=true
  mask[k]=previous
  if(Math.round(pressure*255)<=values[idx+2])continue
  changed=true
  values[idx+2]=Math.round(pressure*255)
  // Match the occupied part of the sole even where the height curve
  // alone predicts a lip. Budget only the displacement we actually draw.
  const shallow=scratch[k]>0?cell*pressure*cover:0
  const z=Math.max(-sinkLimit,shallow?Math.min(height*cover,-shallow):height*cover)
  heights[k]=z;mask[k]=pressure
  if(z<0)lost-=z
  else raised+=z
 }
 // Do not create more raised snow than this patch displaced.
 const budget=raised?Math.min(1,lost/raised):0
 if(!changed)return {touch,changed}
 let maxDepth=0
 for(let j=v;j<=top;j++){
  for(let i=u;i<=end;i++){
   const k=(j-v+1)*w+i-u+1,idx=4*(j*cols+i)
   if(!mask[k]||!heights[k])continue
   let sum=0
   for(const [x,y,r] of offsets){
    const sx=i-u+1+x/pitch,sy=j-v+1+y/pitch
    if(sx<0||sy<0||sx>=w-1||sy>=h-1)continue
    const q=Math.min(1,sample(mask,w,sx,sy)*10)
    sum+=r*q*q*(3-2*q)
   }
   const z=heights[k],depth=Math.max(0,-z)
   maxDepth=Math.max(maxDepth,depth)
   const history=Math.min(1,mask[k]+sum/total)
   values[idx]=Math.max(values[idx],Math.round(255*depth/reliefRange))
   values[idx+1]=values[idx]?0:Math.round(255*z*budget*mask[k]*history/reliefRange)
   values[idx+3]=Math.max(values[idx+3],Math.round(history*255))
  }
  texture.addUpdateRange((j*cols+u)*4,(end-u+1)*4)
 }
 return {touch,changed,maxDepth,left:u*pitch,right:end*pitch,bottom:v*pitch,top:top*pitch}
}
