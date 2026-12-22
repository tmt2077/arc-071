import * as T from 'three'
import {v,smooth,clamp,mix,half} from './loader.js'

// Pressure and ridges have their own 2 cm field and retain the geometry of the height tiles.
const depthHeader=`
uniform vec4 trackExtent;
uniform sampler2D track;
uniform sampler2D snowB;
uniform sampler2D normalB;
uniform sampler2D grainA;
uniform sampler2D grainB;
uniform sampler2D grainNear;
uniform sampler2D crystals;
uniform sampler2D grainEdge80;
varying float baseWeight;
varying vec3 powderPoint;
`
const tint=`
 vec2 tc=vec2(-powderPoint.z,powderPoint.x);
 vec2 frostUV=(tc-trackExtent.xy)*trackExtent.zw;
 vec4 impression=texture2D(track,frostUV);
 float compact=clamp(impression.b,0.,1.);
 float lip=clamp(impression.a,0.,1.);
 float weight=mix(baseWeight,.38,.098*compact);
 vec3 baseSnow=mix(texture2D(snowB,vMapUv*1.5).rgb,texture2D(map,vMapUv).rgb,weight);
 vec3 grains=mix(texture2D(grainB,vMapUv*1.5).rgb,texture2D(grainA,vMapUv).rgb,weight);
 vec3 tinge=mix(vec3(1.),vec3(.069173,.175563,.265625),compact*.28);
 diffuseColor.rgb*=baseSnow*mix(tinge,vec3(1.085,1.091,1.095),lip);
 diffuseColor.rgb*=vec3(1.26,1.234,1.184);
`
export async function powder(bank){
 if(!bank.data.edge80)throw Error('Snow edge normal missing from surface packet')
 const [d,n,b,bn,grainA,grainB,fine,large,edge80]=await Promise.all([...bank.data.s,...bank.data.winter,bank.data.edge80].map((k,i)=>bank.tex(k,i===0||i===2)))
 return (field,m)=>{
  const {x0,y0,nx,ny,step}=field
  const {texture,pitch,cols,rows}=init75(field,m)
  m.map=d;m.normalMap=n;m.normalScale.set(1,-1)
  const prepare=m.onBeforeCompile,signature=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>signature+'-relief80'
  m.onBeforeCompile=(shader,renderer)=>{
   prepare(shader,renderer)
   // Preserve the original visibility interpolation on inserted vertices.
   // Only the touched snow material has a nonzero lattice scale.
   const lookup75='radianceField=texelFetch(visibilityField,ivec2(indexField & 2047,indexField >> 11),0);'
   if(shader.vertexShader.includes('uniform int fieldBase;')&&shader.vertexShader.includes(lookup75)){
    shader.uniforms.lattice75={value:new T.Vector4(0,0,0,0)}
    shader.vertexShader='uniform vec4 lattice75;\n'+shader.vertexShader.replace(lookup75,
     lookup75+`
     if(lattice75.z>0.){
      vec2 grid75=(position.xy-lattice75.xy)*lattice75.z;
      ivec2 ij75=ivec2(floor(grid75));
      vec2 f75=fract(grid75);
      int width75=int(lattice75.w);
      int key75=fieldBase+ij75.x+width75*ij75.y;
      // At an exact final column/row the vertex already has a valid
      // referencePoint. Only fractional coordinates need neighbours.
      if(f75.x>0.00005||f75.y>0.00005){
       bool other75=f75.x+f75.y>1.;
       int i0=other75?key75+width75+1:key75;
       int i1=other75?key75+width75:key75+1;
       int i2=other75?key75+1:key75+width75;
       vec2 w75=other75?1.-f75:f75;
       if(w75.x<0.00005)i1=i0;
       if(w75.y<0.00005)i2=i0;
       vec4 l0=texelFetch(visibilityField,ivec2(i0&2047,i0>>11),0);
       vec4 l1=texelFetch(visibilityField,ivec2(i1&2047,i1>>11),0);
       vec4 l2=texelFetch(visibilityField,ivec2(i2&2047,i2>>11),0);
       radianceField=l0*(1.-w75.x-w75.y)+l1*w75.x+l2*w75.y;
      }
     }`)
   }
   const assign={track:texture,trackExtent:new T.Vector4(x0-pitch*.5,y0-pitch*.5,1/(cols*pitch),1/(rows*pitch)),
    snowB:b,normalB:bn,grainA,grainB,grainNear:fine,crystals:large,grainEdge80:edge80}
   for(let [name,t]of Object.entries(assign))shader.uniforms[name]={value:t}
   shader.vertexShader='attribute float cover; varying float baseWeight; varying vec3 powderPoint;\n'+shader.vertexShader
    .replace('#include <fog_vertex>','#include <fog_vertex>\nbaseWeight=cover;powderPoint=wPosition.xyz;')
   shader.fragmentShader=depthHeader+shader.fragmentShader
    .replace('#include <map_fragment>',tint)
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(grains.r,.50,compact);')
    .replace('#include <normal_fragment_maps>',`
     float micro=clamp((1500.-vViewPosition.z)/500.,0.,1.);
     vec3 bulk=mix(texture2D(normalB,vNormalMapUv*1.5).xyz,texture2D(normalMap,vNormalMapUv).xyz,weight)*2.-1.;
     vec3 nearSnow=texture2D(grainNear,vNormalMapUv*2.5).xyz*2.-1.;
     vec3 flake=texture2D(crystals,vNormalMapUv*4.5).xyz*2.-1.;
     vec3 rim80=mix(bulk,nearSnow,baseWeight);
     vec3 edge80=texture2D(grainEdge80,vNormalMapUv*1.25).xyz*2.-1.;
     vec3 mass=mix(rim80,edge80,.10*lip)+vec3(flake.xy*.34*micro,0.);
     mass.xy*=normalScale;
     mass.xy+=impression.rg;
     normal=normalize(tbn*mass);

    `)
    .replace('#include <aomap_fragment>',`
     #include <aomap_fragment>
     // Local cavity affects ambient response only. Do not tint the
     // albedo again after mixing in the exported snow shadow colour.
     float occlusion80=grains.b*mix(1.,.70,compact);
     reflectedLight.indirectDiffuse*=occlusion80;
     reflectedLight.indirectSpecular*=occlusion80;
    `)
    .replace('#include <lights_physical_fragment>',T.ShaderChunk.lights_physical_fragment
      .replace('material.specularColor = vec3( 0.04 );','material.specularColor = vec3(0.08*mix(.33,.39,compact));'))
    .replace('#include <opaque_fragment>',`
     float sparkle=smoothstep(.989,.9999,dot(normalize(mat3(viewMatrix)*vec3(.75,.44,.51)+normalize(vViewPosition)),normal));
     outgoingLight+=vec3(.18,.2,.22)*sparkle*micro*(1.-compact);
     #include <opaque_fragment>`)
  }
  m.needsUpdate=true
 }
}
// 2 x 512 square, linear G from the corresponding cooked mips.
// Input is Uint8Array from the existing decompressed record.
function relief115(bytes){
 if(bytes.length!==196608)throw Error('Height atlas length')
 const out=new Uint8Array(524288)
 for(let q=0;q<2;q++){
  const base=q*98304,start=q*262144
  for(let i=0;i<16384;i++){
   const g=bytes[base+i],h=bytes[base+16384+i],j=h&63
   const a=(g<<2)|(g>>4),b=(j<<2)|(j>>4)
   const c=h&64?(a+b)>>1:(2*a+b)/3|0
   const d=h&64?0:(2*b+a)/3|0
   let p=start+((i>>7)<<11)+((i&127)<<2)
   for(let y=0;y<4;y++,p+=512){
    let k=bytes[base+32768+i*4+y]
    for(let x=0;x<4;x++,k>>=2){
     const key=k&3
     out[p+x]=key<2?(key?b:a):(key===2?c:d)
    }
   }
  }
 }
 return [out.subarray(0,262144),out.subarray(262144)]
}

let cached116
function bed116(f,bank) {
 if(!cached116){
  const z=bank.get(bank.data.bed116),fields=[]
  let off=0
  for(const [x,y,w,h,pitch] of [[-22200,-5120,1665,1281,8],[-1184,-2560,513,1281,4],[1820,-2560,449,1025,5]]){
   const u=z.slice(off,off+w*h)
   for(let i=w;i<u.length;i++)u[i]+=u[i-w]
   fields.push({x,y,w,h,pitch,u})
   off+=w*h
  }
  cached116={fields,maps:relief115(z.subarray(off))}
 }
 const m=cached116.fields.find(v=>f.x0===v.x&&f.y0===v.y)
 if(!m||f.nx+1!==m.w||f.ny+1!==m.h||f.step!==m.pitch)throw Error('Snow surface registration')
 f.bed115=m.u
 f.maps116=cached116.maps
}

export function heightField(f,bank,hi){
 const {nx,ny,g}=f
 bed116(f,bank)
 const attr=g.attributes.position
 const cover=new T.BufferAttribute(bank.get(hi[6]),1,true)
 const p=new Float32Array(attr.count),uv=hi.length>8?new Float32Array(attr.count*2):half(bank.get(hi[7],Uint16Array))
 for(let i=0;i<p.length;i++){
  const col=i%(nx+1),row=(i-col)/(nx+1)
  p[i]=i
  if(hi.length>8){
   const t=hi[7]
   uv[2*i]=t[0]+col*t[2]+row*t[4]
   uv[2*i+1]=t[1]+col*t[3]+row*t[5]
  }
 }
 for(let i=0;i<uv.length;i++)uv[i]*=.02
 g.setAttribute('uv',new T.BufferAttribute(uv,2))
 g.setAttribute('referencePoint',new T.BufferAttribute(p,1))
 g.setAttribute('cover',cover)
}
import {press75,tap75,relief75,compact75,stage78} from './pressure.js'
const brick75=8,tile75=64
const tx75=Math.cos(-125.595863*Math.PI/180),ty75=Math.sin(-125.595863*Math.PI/180)
const half75=T.DataUtils.toHalfFloat
function track75(width=1,height=1){
 const tex=new T.DataTexture(new Uint16Array(width*height*4),width,height,T.RGBAFormat,T.HalfFloatType)
 tex.minFilter=tex.magFilter=T.LinearFilter;tex.generateMipmaps=false
 tex.wrapS=tex.wrapT=T.ClampToEdgeWrapping;tex.needsUpdate=true
 return tex
}
function init75(f,m){
 const fine=Math.max(1,Math.ceil(f.step*.5)),pitch=f.step/fine
 // An unmarked field has a single shared clear sample. No full-size texture,
 // no device-memory fallback, and no change to the physical sample spacing.
 const p={pages:new Map(),sleeping:new Map(),tiles:new Map(),marks:[],dirty:new Set(),fine,pitch,
  cols:f.nx*fine+1,rows:f.ny*fine+1,tileCols:Math.ceil(f.nx/tile75),tileRows:Math.ceil(f.ny/tile75),
  material:m,texture:track75(),rebuilds:0,transfer:0}
 f.pressure=p
 p.tap=(i,j,c)=>tap75(p,i,j,c)
 p.stats=()=>{
  let vertices=0,triangles=0,texels=0,bricks=0,geometryBytes=0
  for(const t of p.tiles.values()){
   const g=t.mesh?.geometry
   if(!g)continue
   vertices+=g.attributes.position.count;triangles+=g.index.count/3;texels+=t.width*t.height;bricks+=t.blocks.size
   geometryBytes+=Object.values(g.attributes).reduce((a,b)=>a+b.array.byteLength,0)+g.index.array.byteLength
  }
  return {pitch,sleeping:p.sleeping.size,pages:p.pages.size,cpuBytes:p.pages.size*16384,tiles:p.tiles.size,vertices,triangles,bricks,geometryBytes,textureBytes:texels*8,rebuilds:p.rebuilds,transfer:p.transfer}
 }
 return p
}
function sector75(f,key,tx,ty){
 const p=f.pressure,x=tx*tile75,y=ty*tile75
 const width=Math.min(f.nx-x,tile75)*p.fine+1,height=Math.min(f.ny-y,tile75)*p.fine+1
 const texture=track75(width,height),extent=new T.Vector4(f.x0+x*f.step-.5*p.pitch,f.y0+y*f.step-.5*p.pitch,1/(width*p.pitch),1/(height*p.pitch))
 const source=p.material,m=source.clone()
 m.customProgramCacheKey=source.customProgramCacheKey
 m.onBeforeCompile=(shader,renderer)=>{
  source.onBeforeCompile(shader,renderer)
  shader.uniforms.track={value:texture}
  shader.uniforms.trackExtent={value:extent}
  if(shader.uniforms.lattice75)shader.uniforms.lattice75={value:new T.Vector4(f.x0,f.y0,1/f.step,f.nx+1)}
 }
 const sector={x,y,key,links:new Set(),saved:null,u:x*p.fine,v:y*p.fine,width,height,texture,m,mesh:null,blocks:new Map(),grow:false,rect:null}
 p.tiles.set(key,sector)
 return sector
}
// carpet() groups 128x128 bounded index windows in a shared stream. Suppress
// only the coarse triangles we actually replace. Seams on the unchanged
// surface stay collinear because the fine grid uses exactly its two planes.
function replace75(f,b,restore=false){
 const index=f.g.index,ar=index.array,unit=128
 const top=Math.floor(b.y/unit)*unit,left=Math.floor(b.x/unit)*unit
 const cols=Math.min(unit,f.nx-left),rows=Math.min(unit,f.ny-top)
 const begin=(top*f.nx+left*rows+(b.y-top)*cols+b.x-left)*6,len=b.nx*6
 if(!restore)b.original=new ar.constructor(len*b.ny)
 for(let i=0;i<b.ny;i++){
  const offset=begin+i*cols*6
  if(restore)ar.set(b.original.subarray(i*len,(i+1)*len),offset)
  else{
   if(ar[offset]!==b.x+(b.y+i)*(f.nx+1))throw Error('Snow index grouping changed')
   b.original.set(ar.subarray(offset,offset+len),i*len)
   ar.fill(ar[offset],offset,offset+len)
  }
  index.addUpdateRange(offset,len)
 }
 index.needsUpdate=true
}
function register75(f,x,y,left,bottom,right,top){
 const p=f.pressure,key=x+y*p.tileCols,step=tile75*p.fine
 const l=Math.max(x*step,left),r=Math.min((x+1)*step+1,p.cols,right)
 const d=Math.max(y*step,bottom),t=Math.min((y+1)*step+1,p.rows,top)
 if(l>=r||d>=t)return
 const s=p.tiles.get(key)||restore75(f,key)||sector75(f,key,x,y),ext=s.rect
 s.rect=ext?[Math.min(l,ext[0]),Math.min(d,ext[1]),Math.max(r,ext[2]),Math.max(t,ext[3])]:[l,d,r,t]
 if(!s.grow){
  const regions=s.regions93??=[]
  // Combine repeated impressions on one foot. Only merge rectangles
  // belonging to this update, never the actual pressure stamps.
  let found=false
  for(let i=regions.length-4;i>=0;i-=4){
   const x=regions[i],y=regions[i+1],u=regions[i+2],v=regions[i+3]
   if(l>=u||d>=v||x>=r||y>=t)continue
   const a=Math.min(x,l),b=Math.min(y,d),c=Math.max(u,r),e=Math.max(v,t)
   if((c-a)*(e-b)>(u-x)*(v-y)+(r-l)*(t-d))continue
   regions[i]=a;regions[i+1]=b;regions[i+2]=c;regions[i+3]=e
   found=true;break
  }
  if(!found)regions.push(l,d,r,t)
 }
 p.dirty.add(s)
 const edge=3*p.fine,w=brick75*p.fine
 const x0=Math.max(0,Math.floor((l-s.u-edge)/w)),y0=Math.max(0,Math.floor((d-s.v-edge)/w))
 const x1=Math.min(Math.floor((s.width-2)/w),Math.floor((r-s.u+edge)/w))
 const y1=Math.min(Math.floor((s.height-2)/w),Math.floor((t-s.v+edge)/w))
 for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
  const id=i+8*j
  if(!s.blocks.has(id))append75(f,s,id)
 }
 return s
}
function append75(f,s,id){
 const p=f.pressure,bx=s.x+(id%8)*brick75,by=s.y+(id>>3)*brick75
 const nx=Math.min(f.nx-bx,brick75),ny=Math.min(f.ny-by,brick75)
 const block={x:bx,y:by,nx,ny,u:bx*p.fine,v:by*p.fine,w:nx*p.fine+1,h:ny*p.fine+1}
 replace75(f,block);s.blocks.set(id,block);s.grow=true
}
function release75(f,s){
 const o=s.mesh
 if(!o)return
 const gpu=f.scene75.renderer?.streams
 if(gpu){
  gpu.forget(o)
  for(const attr of Object.values(o.geometry.attributes))gpu.drop(attr)
  gpu.drop(o.geometry.index)
 }
 o.geometry.dispose()
}
function build75(f,s){
 const p=f.pressure,nx=f.nx,stride=nx+1
 let n=0,t=0
 for(const b of s.blocks.values()){b.base=n;n+=b.w*b.h;t+=6*(b.w-1)*(b.h-1)}
 const xyz=new Float32Array(3*n),uv=new Float32Array(2*n),normal=new Float32Array(3*n),rest=new Float32Array(n)
 const cover=new Uint8Array(n),rgb=new Uint8Array(3*n).fill(255),ref=new Float32Array(n),indices=new (n>65535?Uint32Array:Uint16Array)(t)
 const src=f.g.attributes,baseUV=src.uv.array,low=src.cover.array,z=f.z,baseNormal=src.normal.array
 let cursor=0,existing=0
 // Block insertion order is stable. Preserve existing vertices when another
 // brick joins, then fill only the new area and reapply this step's deltas.
 if(s.mesh){
  const old=s.mesh.geometry,pa=old.attributes
  existing=pa.position.count
  xyz.set(pa.position.array);uv.set(pa.uv.array);normal.set(pa.normal.array)
  cover.set(pa.cover.array);ref.set(pa.referencePoint.array);rest.set(s.rest)
  indices.set(old.index.array);cursor=old.index.count
 }
 for(const b of s.blocks.values()){
  if(b.base<existing)continue
  for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++){
  const k=b.base+j*b.w+i,fx=b.x+i/p.fine,fy=b.y+j/p.fine
  const a=Math.min(Math.floor(fx),nx-1),d=Math.min(Math.floor(fy),f.ny-1),base=a+stride*d
  const u=fx-a,v=fy-d,other=u+v>1
  const k0=other?base+stride+1:base,k1=other?base+stride:base+1,k2=other?base+1:base+stride
  const w1=other?1-u:u,w2=other?1-v:v,w0=1-w1-w2
  const height=z[k0]*w0+z[k1]*w1+z[k2]*w2
  xyz[3*k]=f.x0+fx*f.step;xyz[3*k+1]=f.y0+fy*f.step
  rest[k]=height;xyz[3*k+2]=rest[k]
  for(let c=0;c<2;c++)uv[k*2+c]=baseUV[k0*2+c]*w0+baseUV[k1*2+c]*w1+baseUV[k2*2+c]*w2
  cover[k]=Math.round(low[k0]*w0+low[k1]*w1+low[k2]*w2)
  ref[k]=Math.round(fx)+Math.round(fy)*stride
  for(let c=0;c<3;c++)normal[3*k+c]=baseNormal[3*k0+c]*w0+baseNormal[3*k1+c]*w1+baseNormal[3*k2+c]*w2
  if(i+1===b.w||j+1===b.h)continue
  indices[cursor++]=k;indices[cursor++]=k+1;indices[cursor++]=k+b.w
  indices[cursor++]=k+b.w;indices[cursor++]=k+1;indices[cursor++]=k+b.w+1
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage))
 g.setAttribute('normal',new T.BufferAttribute(normal,3))
 g.setAttribute('color',new T.BufferAttribute(rgb,3,true))
 g.setAttribute('cover',new T.BufferAttribute(cover,1,true))
 g.setAttribute('uv',new T.BufferAttribute(uv,2))
 g.setAttribute('referencePoint',new T.BufferAttribute(ref,1))
 g.setIndex(new T.BufferAttribute(indices,1))
 g.computeBoundingBox();g.boundingBox.expandByScalar(16);g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere())
 if(!s.mesh){
  const o=new T.Mesh(g,s.m)
  o.matrixAutoUpdate=false;o.renderOrder=2;o.receiveShadow=true
  f.scene75.world.add(o);s.mesh=o
 }else{
  release75(f,s);s.mesh.geometry=g
 }
 s.rest=rest;s.grow=false;p.rebuilds++
}
function write75(f,s){
 const reg=s.regions93,all=s.rect
 // The halo and five taps are local to a dirty rectangle. Keep the union for
 // restoration and uploads, but do not blur unmodified space between prints.
 if(!s.grow&&reg&&reg.length>4){
  let cost=0
  for(let j=0;j<reg.length;j+=4)cost+=(reg[j+2]-reg[j]+6)*(reg[j+3]-reg[j+1]+6)
  if(cost*1.1<(all[2]-all[0]+6)*(all[3]-all[1]+6)){
   for(let i=0;i<reg.length;i+=4){
    s.rect=[reg[i],reg[i+1],reg[i+2],reg[i+3]]
    chunk93(f,s)
   }
   reg.length=0
   return
  }
 }
 if(reg)reg.length=0
 chunk93(f,s)
}
function chunk93(f,s){
 const p=f.pressure,[l,d,r,t]=s.rect,h=p.pitch,tex=s.texture,a=tex.image.data
 const output=stage78(p,l,d,r,t),row=2*(r-l+2)
 const delta=k=>output[k+1]-output[k]
 for(let y=d;y<t;y++){
  let k=((y-s.v)*s.width+l-s.u)*4
  if(!f.scene75.renderer?.native)tex.addUpdateRange(k,4*(r-l))
  for(let x=l;x<r;x++){
   const j=(y-d+1)*row+2*(x-l+1)
   const dx=(delta(j+2)-delta(j-2))/(2*h)
   const dy=(delta(j+row)-delta(j-row))/(2*h)
   const gain=(f.x0===-22200?.42:.72)/Math.sqrt(1+.5*(dx*dx+dy*dy))
   a[k++]=half75((-dx*tx75-dy*ty75)*gain||0);a[k++]=half75((dx*ty75-dy*tx75)*gain||0)
   a[k++]=half75(output[j]*(f.x0===-22200?1.65:31)/255);a[k++]=half75(output[j+1]*(f.x0===-22200?2.4:106)/255)
  }
 }
 if(f.scene75.renderer?.native){
  const e=tex.userData.rect75,x=l-s.u,y=d-s.v,x1=r-s.u,y1=t-s.v
  tex.userData.rect75=e?[Math.min(e[0],x),Math.min(e[1],y),Math.max(e[2],x1),Math.max(e[3],y1)]:[x,y,x1,y1]
 }
 tex.needsUpdate=true;p.transfer+=8*(t-d)*(r-l)
 const rebuilding=s.grow
 if(rebuilding)build75(f,s)
 {
  const attr=s.mesh.geometry.attributes.position
  for(const b of s.blocks.values()){
   const x0=Math.max(l,b.u),y0=Math.max(d,b.v),x1=Math.min(r,b.u+b.w),y1=Math.min(t,b.v+b.h)
   if(x0>=x1||y0>=y1)continue
   for(let y=y0;y<y1;y++){
    const start=b.base+(y-b.v)*b.w+x0-b.u
    for(let x=x0;x<x1;x++){
     const k=start+x-x0
     attr.array[3*k+2]=s.rest[k]+delta((y-d+1)*row+2*(x-l+1))
    }
    if(!rebuilding)attr.addUpdateRange(3*start,3*(x1-x0))
   }
  }
  attr.needsUpdate=true
 }
 const e=s.saved
 s.saved=e?[Math.min(e[0],l),Math.min(e[1],d),Math.max(e[2],r),Math.max(e[3],t)]:s.rect
 s.rect=null
}
function dispose75(f,s){
 for(const b of s.blocks.values())replace75(f,b,true)
 if(s.mesh){f.scene75.world.remove(s.mesh);release75(f,s)}
 s.texture.dispose();s.m.dispose()
}
// Only the drawable copies become dormant. Retain the original four-channel
// pressure field, the order of occupied blocks and any shared-edge links.
function sleep75(f,s){
 const p=f.pressure
 if(p.later97?.delete(s))write75(f,s)
 p.sleeping.set(s.key,{x:s.x,y:s.y,key:s.key,links:s.links,saved:s.saved,ids:Array.from(s.blocks.keys())})
 p.tiles.delete(s.key)
 dispose75(f,s)
}
function restore75(f,key){
 const p=f.pressure,first=p.sleeping.get(key)
 if(!first)return
 const queue=[first]
 for(let n=0;n<queue.length;n++){
  const item=queue[n]
  if(!p.sleeping.delete(item.key))continue
  const s=sector75(f,item.key,item.x/tile75,item.y/tile75)
  s.links=item.links;s.rect=item.saved
  for(const id of item.ids)append75(f,s,id)
  p.dirty.add(s)
  for(const link of item.links){
   const mate=p.sleeping.get(link)
   if(mate)queue.push(mate)
  }
 }
 return p.tiles.get(key)
}
function visible75(f,player,enemy){
 if(!player)return
 const p=f.pressure
 const z=p.center75,ex=enemy?.x,ey=enemy?.y
 if(!p.pending75&&z&&Math.abs(z.x-player.x)+Math.abs(z.y-player.y)<40&&
   (ex==null?z.ex==null:Math.abs(z.ex-ex)+Math.abs(z.ey-ey)<40))return
 p.center75={x:player.x,y:player.y,ex,ey}
 const distance=(s,a)=>{
  const u=(a.x-f.x0)/f.step-s.x,v=(a.y-f.y0)/f.step-s.y
  const dx=Math.max(0,-u,u-tile75),dy=Math.max(0,-v,v-tile75)
  return (dx*dx+dy*dy)*f.step*f.step
 }
 const near=s=>enemy?Math.min(distance(s,player),distance(s,enemy)):distance(s,player)
 // An impression straddling two or four sectors must leave and return as
 // one unit. Never drop just one side of a shared border.
 const visited=new Set()
 for(const key of p.tiles.keys()){
  if(visited.has(key))continue
  const group=new Set([key])
  let keep=false
  for(const k of group){
   visited.add(k)
   const s=p.tiles.get(k)
   if(!s)continue
   for(const link of s.links)group.add(link)
   if(p.dirty.has(s)||near(s)<2400*2400)keep=true
  }
  if(!keep)for(const k of group){
   const s=p.tiles.get(k)
   if(s)sleep75(f,s)
  }
 }
 let nearest=null,min=1800*1800,waiting=0
 for(const s of p.sleeping.values()){
  const d=near(s)
  if(d>=1800*1800)continue
  if(d<min){min=d;nearest=s}
  waiting++
 }
 // Refill one connected group per frame to keep uploads bounded during a
 // turn. A stamp always restores its own group immediately via register75.
 if(nearest)restore75(f,nearest.key)
 p.pending75=waiting>1
}
export function commit75(f,player,enemy,more97=false){
 const p=f.pressure
 if(!p)return
 const stride=p.fine*tile75
 for(const [l,d,r,t] of p.marks){
  const lo=Math.max(0,Math.floor((l-1)/stride)),hi=Math.min(p.tileCols-1,Math.floor(r/stride))
  const y0=Math.max(0,Math.floor((d-1)/stride)),y1=Math.min(p.tileRows-1,Math.floor(t/stride))
  let first
  for(let y=y0;y<=y1;y++)for(let x=lo;x<=hi;x++){
   const s=register75(f,x,y,l,d,r,t)
   if(!s)continue
   if(!first)first=s
   else{first.links.add(s.key);s.links.add(first.key)}
  }
 }
 p.marks.length=0
 visible75(f,player,enemy)
 // Defer existing sector uploads only. Registration, rebuilds and visibility
 // still run per physics step. Keep p.dirty separate for the exact sleep rule.
 const pending=p.later97
 if(!more97&&pending?.size){
  for(const s of pending)p.dirty.add(s)
  pending.clear()
 }
 for(const s of p.dirty){
  if(more97&&!s.grow){(p.later97??=new Set()).add(s);continue}
  pending?.delete(s)
  write75(f,s)
 }
 p.dirty.clear()
}
export function reset75(f){
 const p=f.pressure
 if(!p)return
 for(const s of p.tiles.values())dispose75(f,s)
 p.sleeping.clear();p.center75=null;p.pending75=false
 p.later97?.clear();p.dirty.clear();p.tiles.clear();p.pages.clear();p.marks.length=0;p.transfer=0;p.rebuilds=0
}
export function stampField(f,heel,toe,foe,power,side,frame){
 return press75(f,heel,toe,foe?-1:side,frame)
}
export {compact75}
