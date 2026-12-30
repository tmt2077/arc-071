import {attachShore} from './ice-shore.js'
import * as T from 'three'
import {queue} from './loader.js'
import {expand} from './expand.js'
import {obtain} from './sealed.js'
import {iceTerrain} from './ice-terrain.js'
import {lakeLights,lakeMirror} from './ice-light.js'
import {surfaces} from './ice-shaders.js'
import catalog from './ice-list.json'

const revision='b2e88d9ec82fdc826c4c74bb763f0072b562e5e4'
const alpineRevision='a9d68b49c079db8cb2a95db11846d848fd0b3dfd'
const shoreRevision='ac32415becc7abc30522f6a82de7da395ce00ab1'
const repo='https://raw.githubusercontent.com/tmt2077/arc-071/'
const local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
const paint=()=>new Promise(resolve=>requestAnimationFrame(resolve))
async function readLake(key,notify,signal){
 const assets=catalog.chunks.concat(catalog.alpine,catalog.shore)
 const parts=[],counts=assets.map(()=>0)
 const total=assets.reduce((a,b)=>a+b[1],0)
 await queue(assets,4,async(asset,i)=>{
  signal.throwIfAborted()
  // Keep the base URLs stable for visitors who have already loaded the lake.
  const version=i<catalog.chunks.length?revision:i<catalog.chunks.length+catalog.alpine.length?alpineRevision:shoreRevision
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
 const shore=parts.pop()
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
 if(data.schema!==4||!Number.isInteger(data.volume)||data.volume!==data.sizes.length-1||data.iceMaterial?.length!==6||data.base!==catalog.signature||!Array.isArray(data.painted))throw Error('Invalid mountain data')
 let offset=4+head
 const first=textures.length
 for(const length of data.sizes){
  textures.push(new Uint8Array(cliffs,offset,length))
  offset+=length
 }
 if(offset!==cliffs.byteLength)throw Error('Invalid mountain textures')
 map.alpine={first,...data}
 const meshRange=await attachShore(shore,catalog.signature,map,textures,range)
 return {map,range,textures,meshRange}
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
export async function loadLake(s,key,notify,signal){
 const {map,range,textures,meshRange}=await readLake(key,notify,signal)
 signal.throwIfAborted()
 const solid=range(map.collider,Uint16Array).slice()
 const {ground,levels}=iceTerrain(solid,range(map.stairs,Uint16Array).slice())
 const images=[],geos=[],group=new T.Group()
 let loaded=0,failed=false
 const heights=new T.DataTexture(range(map.sun).slice(),2048,2048,T.RGFormat)
 heights.minFilter=heights.magFilter=T.LinearFilter
 heights.needsUpdate=true
 const lights=lakeLights(s,solid)
 const mirror=lakeMirror(s)
 try{
  // Resolve after replacement. Some base slots are shared by other meshes,
  // while displaced maps and the superseded mountain masks can stay packed.
  const used=new Set([map.grain,map.mist,...map.ice])
  for(const [kind,id,mask,bump] of map.surface){
   if(kind==='ridge'||kind==='coast'){
    if(!map.alpine.painted.includes(id))used.add(id)
   }else if(kind==='snow')used.add(id)
   else if(kind!=='ice'&&kind!=='fog'){used.add(id);used.add(mask);used.add(bump)}
  }
  const slots=textures.map((_,i)=>i).filter(i=>i>=map.alpine.first||used.has(i))
  await queue(slots,4,async i=>{
   const bytes=textures[i]
   signal.throwIfAborted()
   const img=await createImageBitmap(new Blob([bytes],{type:'image/webp'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'})
   if(failed||signal.aborted){img.close();signal.throwIfAborted();throw Error('Interrupted lake upload')}
   const t=images[i]=new T.Texture(img)
   t.flipY=false
   t.wrapS=t.wrapT=T.RepeatWrapping
   if(i===map.alpine.first+map.alpine.relief)t.wrapT=T.ClampToEdgeWrapping
   if(i===map.alpine.first+map.alpine.volume){
    t.wrapS=t.wrapT=T.ClampToEdgeWrapping
    t.generateMipmaps=false
    t.minFilter=t.magFilter=T.LinearFilter
   }else t.anisotropy=4
   t.needsUpdate=true
   s.renderer.initTexture(t)
   if(s.renderer.native)img.close()
   notify('铺设冰面',.75+.17*++loaded/slots.length)
  })
  const mats=surfaces(s,map,images,heights,mirror.rt.texture,lights.uniforms)
  const all=Object.entries(map.geo)
  let next=performance.now()+11
  for(const [i,g] of all){
   signal.throwIfAborted()
   geos[i]=geometry(g,meshRange(i))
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
   if(!['snow','ice'].includes(kind))mesh.layers.enable(4)
   mesh.name=kind
   group.add(mesh)
  }
  group.scale.setScalar(100)
  group.updateMatrix()
  group.matrixAutoUpdate=false
  group.updateMatrixWorld(true)
  group.visible=false
  notify('准备倒影',.99)
  return {group,ground,levels,lights,reflect(){lights.refresh();mirror.reflect()}}
 }catch(error){
  failed=true
  for(const t of images){t?.image?.close();t?.dispose()}
  for(const g of geos)g?.dispose()
  heights.dispose();lights.terrain.dispose();mirror.rt.dispose()
  throw error
 }
}

// Move only the animated objects, in their original coordinate system.
// The hall streamer may still be receiving secondary meshes while hidden.
export function sceneSwitch(s,c,fx){
 const {world,scene,sun,sky,fill}=s
 const moving=[c.rigs[0].body,c.rigs[0].orbit.body,c.rigs[1].body,fx.root]
 const hall={ground:c.ground,levels:s.levels,shade:sun.shadow.intensity,
  sun:sun.color.clone(),light:sun.intensity,position:sun.position.clone(),sky:sky.color.clone(),
  under:sky.groundColor.clone(),ambient:sky.intensity,fill:fill.intensity}
 const actors=new T.Group()
 actors.matrixAutoUpdate=false
 actors.matrix.copy(world.matrix)
 actors.visible=false
 for(const obj of moving.slice(0,3))obj.traverse(o=>{if(o.isMesh)o.layers.enable(4)})
 for(const light of scene.children)if(light.isLight)light.layers.enable(4)
 s.dome.layers.enable(4)
 fx.glow.layers.enable(4)
 scene.add(actors)
 let current
 return map=>{
  if(current)current.group.visible=false
  current=map
  const active=map??hall
  if(map){
   if(!map.group.parent)scene.add(map.group)
   map.lights.lamp=fx.glow
   map.group.visible=true
  }
  s.onIce=active.ground.ice?map:null
  s.onMarsh=active.ground.marsh?map:null
  s.onMarsh?.stand.reset()
  s.levels=active.levels
  sun.shadow.intensity=map?0:hall.shade
  s.dome.visible=fx.snow.visible=!s.onMarsh
  if(s.onMarsh){
   const a=map.lighting
   sun.position.copy(sun.target.position).addScaledVector(map.sunDirection,hall.position.distanceTo(sun.target.position))
   sun.color.setHex(a.sunColor);sun.intensity=a.sunIntensity
   sky.color.setHex(a.skyColor);sky.groundColor.copy(sky.color);sky.intensity=a.skyIntensity
   fill.intensity=0
  }else{
   sun.color.copy(hall.sun);sun.intensity=hall.light;sun.position.copy(hall.position)
   sky.color.copy(hall.sky);sky.groundColor.copy(hall.under);sky.intensity=hall.ambient
   fill.intensity=hall.fill
  }
  s.illumination.syncDirection()
  c.ground=active.ground
  world.visible=!map
  actors.visible=!!map
  const parent=map?actors:world
  parent.add(...moving)
  parent.updateMatrixWorld(true)
  return c.ground
 }
}
