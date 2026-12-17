import * as T from 'three'
import {all} from './loader.js'
// Terrain extensions share the original height samples, including their 1/128 scale.
// Terrain is grouped in bounded patches so only visible portions are submitted.
export function ranges(s,m){
 const bank=all.get('r')
 const b=bank.get(bank.data.ridge),d=new DataView(b.buffer,b.byteOffset,b.byteLength)
 let k=0
 const uint=()=>{let a=d.getUint32(k,true);k+=4;return a}
 const double=()=>{let a=d.getFloat64(k,true);k+=8;return a}
 const read=n=>{let a=k;k+=n;return a}
 if(uint()!==0x33304752)throw Error('地形版本不匹配')
 const count=uint(),blocks=uint(),cs=double(),sn=double(),ox=double(),oy=double()
 const types=[],draws=[]
 for(let i=0;i<count;i++){
  const n=uint(),size=uint(),xy=read(n*2),faces=read(size*2)
  types.push({n,size,xy,faces})
 }
 function patch(n,ni){
  const geo=new T.BufferGeometry(),pos=new Float32Array(n*3),normal=new Float32Array(n*3)
  const uv=new Float32Array(n*2),color=new Uint8Array(n*3),w=new Uint8Array(n),light=new Uint8Array(n*4)
  const idx=n<65535?new Uint16Array(ni):new Uint32Array(ni)
  for(const [key,a,len,norm]of [['position',pos,3],['normal',normal,3],['uv',uv,2],['color',color,3,true],['cover',w,1,true],['localLight',light,4,true]])
   geo.setAttribute(key,new T.BufferAttribute(a,len,norm))
  geo.setIndex(new T.BufferAttribute(idx,1))
  const put=(i,x,y,h,ww=46,dx=0,dy=0,r=176,g=170,blue=119,a=0)=>{
   const z=(h-32768)*.78125-12360
   pos[3*i]=ox+cs*x-sn*y;pos[3*i+1]=oy+sn*x+cs*y;pos[3*i+2]=z
   normal[3*i]=dx;normal[3*i+1]=dy;normal[3*i+2]=Math.sqrt(Math.max(0,1-dx*dx-dy*dy))
   uv[2*i]=.0004*(x+45810);uv[2*i+1]=.0004*(y+351530)
   color[3*i]=color[3*i+1]=color[3*i+2]=Math.round(211+.1725*ww)
   w[i]=ww
   light[4*i]=r;light[4*i+1]=g;light[4*i+2]=blue;light[4*i+3]=a
  }
  const finish=()=>{
   geo.computeBoundingBox();geo.computeBoundingSphere()
   const o=new T.Mesh(geo,m)
   o.matrixAutoUpdate=false;o.renderOrder=14;o.userData.highlands=true
   s.world.add(o);draws.push(o)
  }
  return {put,idx,finish}
 }
 for(let block=0;block<blocks;block++){
  const entries=uint(),cells=[]
  let np=0,nt=0
  for(let j=0;j<entries;j++){
   const x=uint()|0,y=uint()|0,t=types[uint()],n=t.n
   cells.push({x,y,t,h:read(n*2),w:read(n),ns:read(n*2),rgb:read(n*4)})
   np+=n;nt+=t.size
  }
  const {put,idx,finish}=patch(np,nt)
  let vertex=0,cursor=0
  for(const {x,y,t,h,w,ns,rgb}of cells){
   for(let i=0;i<t.size;i++)idx[cursor++]=vertex+d.getUint16(t.faces+i*2,true)
   for(let i=0;i<t.n;i++){
    const a=t.xy+2*i,l=rgb+4*i
    put(vertex++,x+b[a]*50,y+b[a+1]*50,d.getUint16(h+i*2,true),b[w+i],
      d.getInt8(ns+2*i)/127,d.getInt8(ns+2*i+1)/127,b[l],b[l+1],b[l+2],b[l+3])
   }
  }
  finish()
 }
 const gap=uint()
 if(gap){
  const {put,idx,finish}=patch(gap*4,gap*6)
  for(let i=0;i<gap;i++){
   const x=uint()|0,y=uint()|0,dx=uint()
   for(let j=0;j<4;j++)put(4*i+j,x+dx*(j&1),y,d.getUint16(read(2),true))
   const f=i*4
   idx.set([f,f+1,f+2,f+2,f+1,f+3],i*6)
  }
  finish()
 }
 if(k!==d.byteLength)throw Error('山地数据有误')
 const aux=all.get('p')
 if(aux){
  const bytes=aux.get(aux.data.foot),data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let off=0
  const u32=()=>{const n=data.getUint32(off,true);off+=4;return n}
  if(u32()!==0x314d4952)throw Error('山体边界版本不匹配')
  const n=u32()
  // The original mountain mesh is open underneath. Stitch a separate skirt
  // only to its lower boundary, without modifying the visible rock faces.
  for(let i=0;i<n;i++){
   const nv=u32(),tri=u32()
   const g=new T.BufferGeometry()
   const pos=new Float32Array(3*nv),uv=new Float32Array(2*nv),tint=new Uint8Array(3*nv).fill(211)
   const cover=new Uint8Array(nv).fill(46),direct=new Uint8Array(4*nv),ix=new Uint16Array(3*tri)
   for(let j=0;j<pos.length;j++,off+=4)pos[j]=data.getFloat32(off,true)
   for(let j=0;j<ix.length;j++,off+=2)ix[j]=data.getUint16(off,true)
   for(let j=0;j<nv;j++){
    const x=pos[j*3],y=pos[j*3+1],z=pos[j*3+2]
    uv[j*2]=(x+y*.42)*.0004;uv[j*2+1]=z*.0004
    direct.set([146,117,82,0],4*j)
   }
   for(const [name,a,count]of [['position',pos,3],['uv',uv,2],['color',tint,3],['cover',cover,1],['localLight',direct,4]])
    g.setAttribute(name,new T.BufferAttribute(a,count,a instanceof Uint8Array))
   g.setIndex(new T.BufferAttribute(ix,1));g.computeVertexNormals()
   g.computeBoundingBox();g.computeBoundingSphere()
   const o=new T.Mesh(g,m)
   o.matrixAutoUpdate=false;o.renderOrder=15;o.userData.contour=true
   s.world.add(o)
  }
  if(off!==bytes.byteLength)throw Error('山体边界数据有误')
 }
 return draws
}
