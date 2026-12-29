import * as T from 'three'
import {queue} from './loader.js'
import {expand} from './expand.js'
import {obtain} from './sealed.js'
import {iceTerrain} from './ice-terrain.js'
import {surfaces} from './ice-shaders.js'
import catalog from './ice-list.json'

const revision='b2e88d9ec82fdc826c4c74bb763f0072b562e5e4'
const alpineRevision='5cd044cc2a5e24398c193599beb1622a9bcd0470'
const repo='https://raw.githubusercontent.com/tmt2077/arc-071/'
const local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
const paint=()=>new Promise(resolve=>requestAnimationFrame(resolve))
async function readLake(key,notify,signal){
 const assets=catalog.chunks.concat(catalog.alpine)
 const parts=[],counts=assets.map(()=>0)
 const total=assets.reduce((a,b)=>a+b[1],0)
 await queue(assets,4,async(asset,i)=>{
  signal.throwIfAborted()
  // Keep the base URLs stable for visitors who have already loaded the lake.
  const version=i<catalog.chunks.length?revision:alpineRevision
  const source=local?new URL('ice/',document.baseURI).href:repo+version+'/ice/'
  const suffix=asset[0]+'.bin?v='+asset[2]
  parts[i]=await obtain(asset,key,source+suffix,null,bytes=>{
   counts[i]=Math.max(counts[i],bytes)
   if(!signal.aborted)notify('载入冰湖',counts.reduce((a,b)=>a+b,0)/total*.73)
  },false,{signal,timeout:48000,fallback:local?null:repo+'main/ice/'+suffix})
 })
 signal.throwIfAborted()
 notify('校验冰湖',.74)
 await paint()
 const cliffs=parts.pop()
 const buffer=await expand(parts)
 parts.length=0
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))
 if(buffer.byteLength!==catalog.bytes||Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==catalog.signature)throw Error('Invalid lake data')
 const size=new DataView(buffer).getUint32(0,true)
 const map=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size)))
 if(map.schema!==1)throw Error('Unsupported lake scene')
 const start=4+Math.ceil(size/4)*4
 const range=([offset,n],Type=Uint8Array)=>new Type(buffer,start+offset,n/Type.BYTES_PER_ELEMENT)
 const textures=map.tex.map(ref=>range(ref))
 const head=new DataView(cliffs).getUint32(0,true)
 const data=JSON.parse(new TextDecoder().decode(new Uint8Array(cliffs,4,head)))
 if(data.schema!==1||data.base!==catalog.signature)throw Error('Invalid mountain data')
 let offset=4+head
 const first=textures.length
 for(const length of data.sizes){
  textures.push(new Uint8Array(cliffs,offset,length))
  offset+=length
 }
 if(offset!==cliffs.byteLength)throw Error('Invalid mountain textures')
 map.alpine={first,...data}
 return {map,range,textures}
}
function geometry(rec,range){
 const {n,lo,size,parts}=rec
 const f=new Float32Array(n*8),raw=range(rec.v,Uint16Array)
 for(let i=0;i<f.length;i+=8){
  for(let j=0;j<5;j++)f[i+j]=lo[j]+raw[i+j]*size[j]/65535
  for(let j=5;j<8;j++)f[i+j]=(raw[i+j]-32768)/32767
 }
 const data=new T.InterleavedBuffer(f,8),g=new T.BufferGeometry()
 g.setAttribute('position',new T.InterleavedBufferAttribute(data,3,0))
 g.setAttribute('uv',new T.InterleavedBufferAttribute(data,2,3))
 g.setAttribute('normal',new T.InterleavedBufferAttribute(data,3,5))
 g.setIndex(new T.BufferAttribute(range(rec.index,n>65535?Uint32Array:Uint16Array).slice(),1))
 for(const part of parts)g.addGroup(...part)
 g.computeBoundingSphere()
 return g
}
function reflections(s,rt){
 // Reflect the island in a separate layer. The ice never samples the
 // attachment currently being drawn. No simulation or pose updates here.
 const mirror=new T.PerspectiveCamera(),sky=new T.Color(.215,.278,.369)
 return ()=>{
  const {camera,scene,renderer:r}=s,bg=scene.background,last=r.getRenderTarget()
  mirror.copy(camera,false)
  mirror.position.y=-camera.position.y
  const q=camera.quaternion
  mirror.quaternion.set(-q.x,q.y,-q.z,q.w)
  mirror.layers.set(4)
  mirror.updateMatrix()
  mirror.updateMatrixWorld(true)
  scene.background=sky
  try{r.setRenderTarget(rt);r.render(scene,mirror)}
  finally{r.setRenderTarget(last);scene.background=bg}
 }
}
export async function loadLake(s,key,notify,signal){
 const {map,range,textures}=await readLake(key,notify,signal)
 signal.throwIfAborted()
 const {ground,levels}=iceTerrain(range(map.collider,Uint16Array).slice(),range(map.stairs,Uint16Array).slice())
 const images=[],geos=[],group=new T.Group()
 let loaded=0,failed=false
 const heights=new T.DataTexture(range(map.sun).slice(),2048,2048,T.RGFormat)
 heights.minFilter=heights.magFilter=T.LinearFilter
 heights.needsUpdate=true
 const rt=new T.WebGLRenderTarget(576,324,{minFilter:T.LinearFilter,generateMipmaps:false})
 try{
  await queue(textures,4,async(bytes,i)=>{
   signal.throwIfAborted()
   const img=await createImageBitmap(new Blob([bytes],{type:'image/webp'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'})
   if(failed||signal.aborted){img.close();signal.throwIfAborted();throw Error('Interrupted lake upload')}
   const t=images[i]=new T.Texture(img)
   t.flipY=false
   t.wrapS=t.wrapT=T.RepeatWrapping
   t.anisotropy=4
   t.needsUpdate=true
   s.renderer.initTexture(t)
   if(s.renderer.native)img.close()
   notify('铺设冰面',.75+.17*++loaded/textures.length)
  })
  const mats=surfaces(s,map,images,heights,rt.texture)
  const all=Object.entries(map.geo)
  let next=performance.now()+11
  for(const [i,g] of all){
   signal.throwIfAborted()
   geos[i]=geometry(g,range)
   if(performance.now()>next){
    notify('布置山门',.92+.065*geos.length/all.length)
    await paint();next=performance.now()+11
   }
  }
  signal.throwIfAborted()
  for(const [index,slots,ref] of map.items){
   const matrices=range(ref,Float32Array),set=slots.map(i=>mats[i])
   const mesh=new T.InstancedMesh(geos[index],set.length===1?set[0]:set,matrices.length/16)
   mesh.instanceMatrix.array.set(matrices)
   mesh.instanceMatrix.needsUpdate=true
   mesh.matrixAutoUpdate=false
   mesh.computeBoundingSphere()
   const kind=set[0].name
   if(!['ridge','coast','snow','fog','ice'].includes(kind))mesh.layers.enable(4)
   mesh.name=kind
   group.add(mesh)
  }
  group.scale.setScalar(100)
  group.updateMatrix()
  group.matrixAutoUpdate=false
  group.updateMatrixWorld(true)
  group.visible=false
  notify('准备倒影',.99)
  return {group,ground,levels,reflect:reflections(s,rt)}
 }catch(error){
  failed=true
  for(const t of images){t?.image?.close();t?.dispose()}
  for(const g of geos)g?.dispose()
  heights.dispose();rt.dispose()
  throw error
 }
}

// Move only the animated objects, in their original coordinate system.
// The hall streamer may still be receiving secondary meshes while hidden.
export function sceneSwitch(s,c,fx,lake){
 const {world,scene}=s
 const moving=[c.rigs[0].body,c.rigs[0].orbit.body,c.rigs[1].body,fx.root]
 const hall={ground:c.ground,levels:s.levels,shade:s.sun.shadow.intensity}
 const actors=new T.Group()
 actors.matrixAutoUpdate=false
 actors.matrix.copy(world.matrix)
 actors.visible=false
 for(const obj of moving.slice(0,3))obj.traverse(o=>{if(o.isMesh)o.layers.enable(4)})
 for(const light of scene.children)if(light.isLight)light.layers.enable(4)
 scene.add(actors,lake.group)
 return enabled=>{
  const active=enabled?lake:hall
  s.onIce=enabled?lake:null
  s.levels=active.levels
  s.sun.shadow.intensity=enabled?0:hall.shade
  c.ground=active.ground
  world.visible=!enabled
  actors.visible=lake.group.visible=enabled
  const parent=enabled?actors:world
  parent.add(...moving)
  parent.updateMatrixWorld(true)
  return c.ground
 }
}
