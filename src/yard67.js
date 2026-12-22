// Bilinear heights in the registered assembly's native centimetres.
export function unpack67(bank,ref,scale,bias){
 const data=bank.get(ref),n=data.length/2
 if(!Number.isInteger(n))throw Error('地面数据不完整')
 const out=new Float32Array(n)
 let last=0
 for(let i=0;i<n;i++){
  last=((last+data[i]+(data[n+i]<<8))<<16)>>16
  out[i]=last*scale+bias
 }
 return out
}
export function stair67(bank){
 const [cols,rows,x0,y0,step,ref]=bank.data.steps67
 const z=unpack67(bank,ref,.125,-2660)
 if(z.length!==cols*rows)throw Error('阶面尺寸不一致')
 return (x,y)=>{
  const a=Math.min(cols-1,Math.max(0,(x-x0)/step)),b=Math.min(rows-1,Math.max(0,(y-y0)/step))
  const i=Math.min(cols-2,Math.floor(a)),j=Math.min(rows-2,Math.floor(b))
  const k=i+j*cols,l=k+cols,u=a-i,t=b-j
  return ((1-u)*z[k]+u*z[k+1])*(1-t)+((1-u)*z[l]+u*z[l+1])*t
 }
}
function blend(a,b,v){
 const x=Math.min(1,Math.max(0,(v-a)/(b-a)))
 return x*x*(3-2*x)
}
export function advance67(p,d,foe){
 const margin=foe?79:0,sub=Math.min(256,Math.max(1,Math.ceil(Math.hypot(d.x,d.y)/36)))
 const edge=-9880-margin,crest=-958+margin,inside=1235+margin
 for(let i=0;i<sub;i++){
  let x=Math.min(6970,Math.max(-21320+margin,p.x+d.x/sub)),y=p.y+d.y/sub
  if(x>edge&&x<crest&&Math.abs(y)<inside){
   if(p.x<=edge)x=edge
   else if(p.x>=crest)x=crest
   else y=p.y<0?-inside:inside
  }
  let limit=x<=536?2300:x<=3960?1335:1580
  if(x<-954){
   const base=3160+110*blend(-10900,-9500,x)
   limit=base+(2300-base)*blend(-2920,-1000,x)-margin
   if(x<-19500)limit+=(2085-margin-limit)*blend(19500,21400,-x)
  }
  p.x=x
  p.y=Math.max(-limit,Math.min(limit,y))
 }
}
export function detour67(p,q){
 const bottom=p.x<=-10045,top=p.x>=-806,toBottom=q.x<=-10045,toTop=q.x>=-806
 if((bottom&&toBottom)||(top&&toTop))return q
 const side=((!bottom&&!top)?p.y:(!toBottom&&!toTop)?q.y:p.y+q.y)<0?-1:1
 const lane=side*1860
 if((bottom||top)&&Math.abs(p.y-lane)>290)return p.clone().set(bottom?-10376:-509,lane,p.z)
 if(!toBottom&&!toTop&&q.y*side>0&&Math.abs(q.y)>1440)return q
 const up=toTop||(!toBottom&&q.x+p.x>-10500)
 return p.clone().set(up?-491:-10466,lane,q.z)
}

