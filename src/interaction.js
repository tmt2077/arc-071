// Local reference for archive SM5 map 625. Inputs are sampled fields,
// not substitutes for the runtime collision buffers. See pass3/5/1.txt.
const sat=x=>Math.max(0,Math.min(1,x))
export function contact({dx,dy,dz,radius,velocity,noise,groundScale,maxHeight,valid}){
 if(!valid||radius<=0)return 0
 const d=Math.hypot(dx,dy,1.2*dz)
 if(!d||!(d<radius||dz<0))return 0
 const m=sat(radius*.02)
 const lateral=Math.max((Math.hypot(dx,dy)-.8*noise*radius)*(.5+1.5*m)/(2*radius),0)
 const attenuation=1-Math.min(lateral**.2,1)
 const strength=sat((1-.2*sat((velocity-120)*.004545))*(.4+.6*m)*Math.abs(1.2*dz/d)*d/(groundScale*maxHeight))
 return sat((.88+Math.min(velocity*.05,1)*(noise-.88))*attenuation*strength*sat(radius))
}
export function remap({center,left,right,up,down,blurWeight,previous,inside,fade,base,edge,scale}){
 const mean=(center+blurWeight*(left+right+up+down))/(1+4*blurWeight)
 const p=previous*fade
 const pressure=sat(p+.8*sat(Math.max(mean*inside,p)-p))
 const x=1-pressure
 const y=sat((((-12.3853*x+20.3267)*x-7.292)*x-.0042)*x+.2097)-base
 return {pressure,height:scale*(y>0?edge*sat((y*7)**.45):y)}
}
export function accumulate({sample,angleSeed,radius,pressure}){
 let weighted=0,sum=0,r=0
 for(let ring=0;ring<3;ring++){
  r+=radius*.333333
  for(let i=1;i<=3;i++){
   const theta=(angleSeed+ring*.618+i)*2.094395
   const a=sat(10*sample(Math.cos(theta)*r,Math.sin(theta)*r))
   weighted+=r*a*a*(3-2*a);sum+=r
  }
 }
 return sat(pressure+weighted/sum)
}
