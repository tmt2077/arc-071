import * as T from 'three'
import {all,v} from './loader.js'

// Preserve all sample positions. One vertex stream is shared by bounded index ranges.
export function carpet(s,nx,ny,points,tiles,m,uv,weight){
 const size=(nx+1)*(ny+1)
 const g=new T.BufferGeometry(),colors=new Uint8Array(points.length).fill(255)
 const index=new Uint32Array(tiles*nx*ny*6)
 const position=new T.BufferAttribute(points,3)
 g.setAttribute('position',position)
 g.setAttribute('color',new T.BufferAttribute(colors,3,true))
 if(weight)g.setAttribute('cover',new T.BufferAttribute(weight,1,true))
 if(uv)g.setAttribute('uv',new T.BufferAttribute(uv,2))
 else position.setUsage(T.DynamicDrawUsage)
 const unit=tiles===1?128:nx,segments=[]
 let cursor=0
 const temp=v()
 for(let t=0;t<tiles;t++){
  let o=t*size
  const neg=(points[3*o+3]-points[3*o])*(points[3*(o+nx+1)+1]-points[3*o+1])<(points[3*o+4]-points[3*o+1])*(points[3*(o+nx+1)]-points[3*o])
  for(let top=0;top<ny;top+=unit)for(let left=0;left<nx;left+=unit){
   const endX=Math.min(nx,left+unit),endY=Math.min(ny,top+unit)
   const box=new T.Box3(),start=cursor
   for(let y=top;y<=endY;y++){
    let i=o+y*(nx+1)+left
    for(let x=left;x<=endX;x++,i++){
     box.expandByPoint(temp.fromArray(points,3*i))
     if(weight){
      const val=Math.round(229+weight[i]*.1019)
      colors[i*3]=colors[i*3+1]=colors[i*3+2]=val
     }
     if(x===endX||y===endY)continue
     const r=i+1,d=i+nx+1
     index[cursor++]=i;index[cursor++]=neg?d:r;index[cursor++]=neg?r:d
     index[cursor++]=d;index[cursor++]=neg?d+1:r;index[cursor++]=neg?r:d+1
    }
   }
   segments.push([box.expandByScalar(14),start,cursor-start])
  }
 }
 if(cursor!==index.length)throw Error('雪层数据不完整')
 g.setIndex(new T.BufferAttribute(index,1));gridNormals(g,points,index)
 if(s.renderer.native)s.renderer.streams.prepareGrid(g)
 if(!weight)g.attributes.normal.setUsage(T.DynamicDrawUsage)
 for(let [box,start,length] of segments){
  const part=new T.BufferGeometry()
  part.attributes=g.attributes;part.index=g.index
  part.setDrawRange(start,length)
  part.boundingBox=box;part.boundingSphere=box.getBoundingSphere(new T.Sphere())
  const o=new T.Mesh(part,m)
  o.renderOrder=weight?3:2
  o.matrixAutoUpdate=false;o.receiveShadow=true
  s.world.add(o)
 }
 return g
}

function support103(x,y,z){
 // Slabs 29..36; both mirrored temples have different original offsets.
 const dy=Math.abs(y),east=y>0
 if(dy<10300||dy>24600||x<-13000||x> -4370||z< -3620)return z
 const u=east?x:x-319
 const t=Math.max(0,Math.min(1,(dy-12200)/2100,(24050-dy)/1720,(u+13000)/2400,(-4900-u)/1700))
 // Leave lower source heights untouched. Flatten only where the winter
 // surface pokes above the stone slab. Retain the original tangents
 // where the recovered profile meets the unmodified outer heightfield.
 const d=Math.max(0,z+3620),q=d*d/(d+111)
 return z-q*t*t*(3-2*t)
}
function tread107(x,y,z){
 if(x< -9340||x> -790||Math.abs(y)>3900)return z
 // Both original flights share the same plan rotation. The separate
 // balustrades are not centred about world y=0, so keep their signed bounds.
 const u=x+.015335*y,v=y-.015335*x
 const span=v<0?Math.min(v+3390,-860-v):Math.min(v-1050,3630-v)
 if(span<=0)return z
 // Preserve the surveyed relief where it is already below the stair.
 // The lowest measured stone sample is 16 cm below the fitted grade.
 const edge=Math.max(0,Math.min(1,(u+9250)/145,(-923-u)/170,span/72))
 const d=Math.max(0,z-(.518607*u+574.))
 return z-d*edge*edge*(3-2*edge)
}
export function landscape(s,m,trim97){
 const data=all.get('x'),n=data.data.count
 const a=data.get(data.data.mat,Float32Array),z=data.get(data.data.z,Float32Array)
 const w=data.get(data.data.weight),p=new Float32Array(z.length*3),uv=new Float32Array(z.length*2)
 for(let t=0;t<n;t++)for(let j=0;j<64;j++)for(let i=0;i<64;i++){
  const k=t*4096+j*64+i,b=12*t,x=i/63,y=j/63
  p[3*k]=a[b]+x*a[b+4]+y*a[b+8]
  p[3*k+1]=a[b+1]+x*a[b+5]+y*a[b+9]
  const rim67=Math.min(p[3*k]+22200,-8888-p[3*k],5120-Math.abs(p[3*k+1]))
  const valley67=Math.min(1,Math.max(0,(rim67-19)/139))
  p[3*k+2]=trim97(p[3*k],p[3*k+1],z[k]-21.5*valley67*valley67*(3-2*valley67))
  p[3*k+2]=support103(p[3*k],p[3*k+1],p[3*k+2])
  p[3*k+2]=tread107(p[3*k],p[3*k+1],p[3*k+2])
  uv[k*2]=.02*(a[b+2]+x*a[b+6]+y*a[b+10])
  uv[k*2+1]=.02*(a[b+3]+x*a[b+7]+y*a[b+11])
 }
 return carpet(s,63,63,p,n,m,uv,w)
}

// Same winding, area weights, accumulation order and Float32 rounding as
// computeVertexNormals. These grids always have dense Float32 positions.
function gridNormals(g,p,ix){
 const out=new Float32Array(p.length)
 for(let k=0;k<ix.length;k+=3){
  const a=3*ix[k],b=3*ix[k+1],c=3*ix[k+2]
  const x=p[c]-p[b],y=p[c+1]-p[b+1],z=p[c+2]-p[b+2]
  const u=p[a]-p[b],v=p[a+1]-p[b+1],w=p[a+2]-p[b+2]
  const i=y*w-z*v,j=z*u-x*w,h=x*v-y*u
  out[a]+=i;out[a+1]+=j;out[a+2]+=h
  out[b]+=i;out[b+1]+=j;out[b+2]+=h
  out[c]+=i;out[c+1]+=j;out[c+2]+=h
 }
 for(let k=0;k<out.length;k+=3){
  const x=out[k],y=out[k+1],z=out[k+2],inv=1/(Math.sqrt(x*x+y*y+z*z)||1)
  out[k]*=inv;out[k+1]*=inv;out[k+2]*=inv
 }
 const attr=new T.BufferAttribute(out,3)
 attr.needsUpdate=true
 g.setAttribute('normal',attr)
}
