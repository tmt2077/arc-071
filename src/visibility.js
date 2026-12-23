import * as T from 'three'
import {v} from './loader.js'

// Immutable partitions shared by every placement of the same surface.
// The draw index is never re-ordered. All ray hits still use the source triangles.
function partition(g){
 const ix=g.index.array,xyz=g.attributes.position.array
 const n=ix.length/3,order=new Uint32Array(n),center=new Float32Array(n*3)
 for(let j=0;j<n;j++){
  order[j]=j
  const x=ix[3*j]*3,y=ix[3*j+1]*3,z=ix[3*j+2]*3
  for(let i=0;i<3;i++)center[3*j+i]=(xyz[x+i]+xyz[y+i]+xyz[z+i])/3
 }
 function split(lo,hi,depth){
  const b=new T.Box3(),mn=b.min,mx=b.max
  for(let j=lo;j<hi;j++){
   const k=order[j]*3
   for(let h=0;h<3;h++){
    const o=ix[k+h]*3,x=xyz[o],y=xyz[o+1],z=xyz[o+2]
    if(x<mn.x)mn.x=x;if(x>mx.x)mx.x=x
    if(y<mn.y)mn.y=y;if(y>mx.y)mx.y=y
    if(z<mn.z)mn.z=z;if(z>mx.z)mx.z=z
   }
  }
  return {b,lo,hi,depth,l:null,r:null}
 }
 function divide(node){
  const {b,lo,hi,depth}=node,mn=b.min,mx=b.max
  if(hi-lo<=14||depth>=29)return node
  const dx=mx.x-mn.x,dy=mx.y-mn.y,dz=mx.z-mn.z
  const axis=dx>=dy&&dx>=dz?0:dy>=dz?1:2
  const cut=(mn.getComponent(axis)+mx.getComponent(axis))*.5
  let mid=lo
  for(let k=lo;k<hi;k++)if(center[order[k]*3+axis]<cut){
   const a=order[k];order[k]=order[mid];order[mid++]=a
  }
  if(mid<=lo||mid>=hi)mid=(lo+hi)>>>1
  node.l=split(lo,mid,depth+1);node.r=split(mid,hi,depth+1)
  return node
 }
 return {tree:split(0,n,0),order,ix,xyz,divide}
}
export function visibility(){
 const models=new WeakMap(),ray=new T.Ray(),a=v(),b=v(),c=v(),hit=v(),work=[],diff=v()
 const inverse=v()
 function intersects(node,limit){
  const {min,max}=node.b,o=ray.origin
  const {x,y,z}=inverse
  let a=((x>=0?min.x:max.x)-o.x)*x,b=((x>=0?max.x:min.x)-o.x)*x
  const c=((y>=0?min.y:max.y)-o.y)*y,d=((y>=0?max.y:min.y)-o.y)*y
  if(a>d||c>b)return false
  if(c>a||a!==a)a=c
  if(d<b||b!==b)b=d
  const e=((z>=0?min.z:max.z)-o.z)*z,f=((z>=0?max.z:min.z)-o.z)*z
  if(a>f||e>b)return false
  if(e>a||a!==a)a=e
  if(f<b||b!==b)b=f
  return !(b<0||a>limit)
 }
 function beamScale(matrix,dir){
  const m=matrix.elements,{x,y,z}=dir
  if(m[3]||m[7]||m[11]||m[15]!==1)return 0
  const a=m[0]*x+m[4]*y+m[8]*z,b=m[1]*x+m[5]*y+m[9]*z,c=m[2]*x+m[6]*y+m[10]*z
  const scale=Math.sqrt(a*a+b*b+c*c)/dir.lengthSq()
  return Number.isFinite(scale)?scale:0
 }
 function beamLimit(distance,scale){
  const t=distance*scale
  // Include boxes at the world-to-local cut despite floating point error.
  return t+Math.max(.0001,Math.abs(t)*1e-8)
 }
 function setup(row){
  const geometry=row.set.base.geometry
  const key=geometry.index
  if(!models.has(key))models.set(key,partition(geometry))
  row.partition=models.get(key)
  row.toLocal=row.matrixWorld.clone().invert()
 }
 function closest(q,worldRay,focus,front,prev,near,far,margin){
  if(!q.partition)setup(q)
  ray.copy(worldRay).applyMatrix4(q.toLocal)
  inverse.set(1/ray.direction.x,1/ray.direction.y,1/ray.direction.z)
  const scale=margin===0?beamScale(q.toLocal,worldRay.direction):0
  let limit=scale?beamLimit(Math.min(prev,far),scale):Infinity
  const {tree,order,ix,xyz}=q.partition
  let count=0
  work[count++]=tree
  while(count){
   const n=work[--count]
   if(!intersects(n,limit))continue
   if(!n.l&&n.hi-n.lo>14&&n.depth<29)q.partition.divide(n)
   if(n.l){work[count++]=n.l;work[count++]=n.r;continue}
   for(let j=n.lo;j<n.hi;j++){
    const t=order[j]*3
    a.fromArray(xyz,ix[t]*3);b.fromArray(xyz,ix[t+1]*3);c.fromArray(xyz,ix[t+2]*3)
    if(ray.intersectTriangle(a,b,c,false,hit)){
     hit.applyMatrix4(q.matrixWorld)
     const d=diff.subVectors(hit,worldRay.origin).dot(worldRay.direction)
     if(d<near||d>far)continue
     prev=Math.min(prev,margin===0?d:Math.max(margin===18?58:125,diff.subVectors(hit,focus).dot(front)-margin))
     if(scale)limit=beamLimit(Math.min(prev,far),scale)
    }
   }
  }
  return prev
 }
 return {setup,closest}
}
