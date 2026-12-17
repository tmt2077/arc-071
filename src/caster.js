import * as T from 'three'

// Project the support of *all* skin weights, including the two secondary
// influences. Convex combinations cannot leave the union's enclosing box.
// Drape is an additive displacement after skinning, padded by its actual
// maximum length in the current solver output. Units are centimetres.
function prepare(mesh){
 const a=mesh.geometry.attributes,n=a.position.count
 const idx=a.skinIndex.array,weights=a.skinWeight.array,extra=a.extraSkin.array
 const p=new T.Vector3(),boxes=mesh.skeleton.bones.map(()=>new T.Box3())
 for(let j=0;j<n;j++){
  p.fromBufferAttribute(a.position,j)
  for(let i=4*j;i<4*j+4;i++)if(weights[i])boxes[idx[i]].expandByPoint(p)
  for(let i=4*j;i<4*j+2;i++)if(extra[i+2])boxes[extra[i]].expandByPoint(p)
 }
 const axes=[]
 boxes.forEach((box,i)=>{
  if(box.isEmpty())return
  const center=box.getCenter(new T.Vector3()),half=box.getSize(new T.Vector3()).multiplyScalar(.5)
  axes.push({bone:mesh.skeleton.bones[i],bind:mesh.skeleton.boneInverses[i].clone().multiply(mesh.bindMatrix),
   x:center.x,y:center.y,z:center.z,a:half.x,b:half.y,c:half.z})
 })
 return {mesh,axes}
}

export function silhouette(rig){
 const parts=[rig.body,...rig.gear||[]].map(prepare)
 const m=new T.Matrix4(),pose=new T.Matrix4()
 return (transform,scale,out)=>{
  let x0=2,x1=-1,y0=2,y1=-1
  for(const part of parts){
   const {mesh,axes}=part
   if(!mesh.visible)continue
   for(const r of axes){
    pose.multiplyMatrices(r.bone.matrixWorld,r.bind)
    m.multiplyMatrices(transform,pose)
    const p=m.elements
    const x=p[0]*r.x+p[4]*r.y+p[8]*r.z+p[12],y=p[1]*r.x+p[5]*r.y+p[9]*r.z+p[13]
    const w=Math.abs(p[0])*r.a+Math.abs(p[4])*r.b+Math.abs(p[8])*r.c
    const h=Math.abs(p[1])*r.a+Math.abs(p[5])*r.b+Math.abs(p[9])*r.c
    x0=Math.min(x0,x-w);x1=Math.max(x1,x+w);y0=Math.min(y0,y-h);y1=Math.max(y1,y+h)
   }
  }
  let offset=0
  for(const r of rig.clothStats)offset=Math.max(offset,r.last||0)
  const guard=scale*(offset*rig.body.matrixWorld.getMaxScaleOnAxis()+18.5)+2/2048
  out.set((x0+x1)*.5,(y0+y1)*.5,(x1-x0)*.5+guard,(y1-y0)*.5+guard)
 }
}
