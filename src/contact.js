import {clamp,v} from './loader.js'

// The capsule follows the head and the pelvis through the current interpolated
// pose. Both the attack path and the spine are finite, possibly zero-length.
export function capsule(unit){
 const first=unit.rig.pin('pelvis'),last=unit.rig.pin('head')
 first.z-=unit.rig.foe?59:96
 last.z-=unit.rig.foe?26:12
 const axis=last.sub(first)
 const height=axis.lengthSq(),size=unit.rig.foe?151.2:62
 const delta=v(),offset=v()
 return function sweep(a,b,radius){
  delta.subVectors(b,a);offset.subVectors(a,first)
  const len=delta.lengthSq(),u=delta.dot(offset),v=axis.dot(offset),w=delta.dot(axis)
  let i=0,j=0
  if(len<1.e-7){
   if(height>1.e-7)j=clamp(v/height)
  }else if(height<1.e-7)i=clamp(-u/len)
  else{
   const det=len*height-w*w
   if(det>1.e-8*len*height)i=clamp((w*v-height*u)/det)
   j=(v+w*i)/height
   if(j<0){j=0;i=clamp(-u/len)}
   else if(j>1){j=1;i=clamp((w-u)/len)}
  }
  offset.addScaledVector(delta,i).addScaledVector(axis,-j)
  if(offset.lengthSq()>(size+radius)**2)return null
  return offset.clampLength(0,size).add(first).addScaledVector(axis,j).clone()
 }
}
