import * as T from 'three'
import {queue} from './loader.js'
import {expand} from './expand.js'
import {obtain} from './sealed.js'
import {marshTerrain} from './marsh-terrain.js'
import {mountAtmos} from './marsh-atmos.js'
import {marshWater} from './marsh-water.js'
import {buildStand,fetchStand} from './marsh-stand.js'
import {woodland} from './marsh-shaders.js'
import catalog from './marsh-list.json'

const revision='87f74eb73d75860bf4662b43cb60ee3e2fdddfac'
const forestRevision='e876dcaf3e27e7b236d02f333cbf87a69e3d9b18'
const repo='https://raw.githubusercontent.com/tmt2077/arc-071/'
const local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
const paint=()=>new Promise(resolve=>requestAnimationFrame(resolve))

async function readMarsh(key,notify,signal){
 const parts=[],counts=catalog.chunks.map(()=>0)
 const total=catalog.chunks.reduce((n,x)=>n+x[1],0)
 const dir=local?new URL('marsh/',document.baseURI).href:repo+revision+'/marsh/'
 await queue(catalog.chunks,4,async(asset,i)=>{
  signal.throwIfAborted()
  const file=asset[0]+'.bin?v='+asset[2]
  parts[i]=await obtain(asset,key,dir+file,null,n=>{
   counts[i]=Math.max(counts[i],n)
   if(!signal.aborted)notify('载入白雾泽',counts.reduce((a,b)=>a+b,0)/total*.66)
  },false,{signal,timeout:48000,fallback:local?null:repo+'main/marsh/'+file})
 })
 signal.throwIfAborted()
 notify('校验水榭',.67)
 await paint()
 const buffer=await expand(parts)
 parts.length=0
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))
 if(buffer.byteLength!==catalog.bytes||Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==catalog.signature)throw Error('Invalid marsh data')
 const size=new DataView(buffer).getUint32(0,true)
 const map=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size)))
 if(map.schema!==1)throw Error('Unknown marsh revision')
 const start=4+Math.ceil(size/4)*4
 const range=([offset,n],Type=Uint8Array)=>new Type(buffer,start+offset,n/Type.BYTES_PER_ELEMENT)
 return {map,range}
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
 if(rec.flora)g.setAttribute('flora',new T.BufferAttribute(Float32Array.from(range(rec.flora),n=>n/255),2))
 g.setIndex(new T.BufferAttribute(range(rec.index,n>65535?Uint32Array:Uint16Array).slice(),1))
 for(const part of parts)g.addGroup(...part)
 g.computeBoundingSphere()
 return g
}

function grid(bytes,n){
 const texture=new T.DataTexture(bytes.slice(),n,n,T.RGFormat)
 texture.minFilter=texture.magFilter=T.LinearFilter
 texture.unpackAlignment=1
 texture.needsUpdate=true
 return texture
}

function forestLight(s,map,bed,terrain){
 const hemi=s.scene.children.find(x=>x.isHemisphereLight)
 const vec=()=>({value:new T.Vector4(0,0,0,0)})
 const uniforms={texBed:{value:bed},texTerrain:{value:terrain},sunSlope:{value:new T.Vector2(...map.light)},
  sunFlux:vec(),skyFlux:vec(),lampFlux:vec(),lampPose:vec(),optics:vec()}
 const set=(v,light,scale)=>{
  const c=light.color
  v.value.set(c.r,c.g,c.b,Math.max(0,light.intensity)*scale)
 }
 return {
  uniforms,lamp:null,
  refresh(c){
   set(uniforms.sunFlux,s.sun,.228)
   set(uniforms.skyFlux,hemi,.235)
   uniforms.optics.value.x=c?.time??s.dome?.material.uniforms.t.value??0
   const l=this.lamp
   if(!l||!l.visible||l.intensity<=0){uniforms.lampFlux.value.set(0,0,0,0);return}
   const m=l.matrixWorld.elements
   uniforms.lampPose.value.set(m[12]*.01,m[13]*.01,m[14]*.01,l.distance*.01)
   set(uniforms.lampFlux,l,.00023)
  }
 }
}

export async function loadMarsh(s,key,notify,signal){
 // The index-only bank can arrive at any time. It never blocks entry,
 // and a cache miss retains the original full-detail rendering.
 const forestDir=local?new URL('marsh/',document.baseURI).href:repo+forestRevision+'/marsh/'
 let available=null,stand=null
 fetchStand(key,catalog.signature,forestDir,local?null:repo+'main/marsh/',signal).then(bank=>{
  if(signal.aborted)return
  if(stand)stand.promote(bank)
  else available=bank
 }).catch(error=>{if(__TEST__&&!signal.aborted)console.warn('Vegetation bank',error.message)})
 const {map,range}=await readMarsh(key,notify,signal)
 signal.throwIfAborted()
 const {ground,levels}=marshTerrain({
  solid:range(map.field_solid,Uint16Array).slice(),floors:range(map.field_floor).slice(),
  spawn:map.spawn,room:range(map.field_room).slice(),types:range(map.field_surface).slice()
 })
 const bed=grid(range(map.field_bed),1025),terrain=grid(range(map.field_sun),2048)
 const lights=forestLight(s,map,bed,terrain)
 const horizon=map.horizon?grid(range(map.horizon),1024):null
 if(horizon)lights.uniforms.texHorizon={value:horizon}
 const images=[],geos=[],group=new T.Group()
 const waterImages={},atmosImages={}
 let loaded=0,failed=false,water,art,atmos
 function dispose(){
  failed=true
  stand?.dispose()
  atmos?.dispose()
  water?.dispose()
  for(const img of images){img?.image?.close();img?.dispose()}
  for(const mesh of group.children)mesh.dispose?.()
  for(const g of geos)g?.dispose()
  for(const mat of art?.materials||[])mat.dispose()
  art?.sky.geometry.dispose();art?.sky.material.dispose()
  bed.dispose();terrain.dispose();horizon?.dispose()
 }
 try{
  await queue(map.tex,4,async(ref,i)=>{
   signal.throwIfAborted()
   const blob=new Blob([range(ref)],{type:i===map.lut?'image/png':'image/webp'})
   const img=await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none'})
   if(failed||signal.aborted){img.close();signal.throwIfAborted();throw Error('Interrupted marsh upload')}
   const t=images[i]=new T.Texture(img)
   t.flipY=false
   t.wrapS=t.wrapT=T.RepeatWrapping
   if(i===map.sky)t.wrapT=T.ClampToEdgeWrapping
   t.anisotropy=i===map.water.caustic||i===map.water.velocity||i===map.water.probe||i===map.water.ibl||i===map.water.fluxFlow?1:4
   if(i===map.lut){
    t.wrapS=t.wrapT=T.ClampToEdgeWrapping
    t.minFilter=t.magFilter=T.LinearFilter
    t.anisotropy=1;t.generateMipmaps=false
   }
   t.needsUpdate=true
   s.renderer.initTexture(t)
   if(s.renderer.native)img.close()
   notify('铺设林地',.69+.21*++loaded/map.tex.length)
  })
  for(const [name,i]of Object.entries(map.water))waterImages[name]=images[i]
  for(const [name,i]of Object.entries(map.atmos??{}))atmosImages[name]=images[i]
  if(map.tracks)atmosImages.tracks=range(map.tracks).slice()
  const bedSlot=map.surface.find(a=>a[0]==='bed')
  waterImages.bottom=images[bedSlot[1]]
  waterImages.bottomNormal=images[bedSlot[2]]
  waterImages.grain=images[map.grain]
  waterImages.lighting=map.lighting
  art=woodland(s,map,images,lights)
  let next=performance.now()+10
  for(const g of map.geo){
   signal.throwIfAborted()
   geos.push(geometry(g,range))
   if(performance.now()>next){
    notify('布置水榭',.9+.074*geos.length/map.geo.length)
    await paint();next=performance.now()+10
   }
  }
  signal.throwIfAborted()
  const vegetation=[]
  for(const [index,slots,ref,kind]of map.items){
   const ms=range(ref,Float32Array),mats=slots.map(i=>art.materials[i])
   const material=mats.length===1?mats[0]:mats
   // Repeated rocks and stumps share the same spatial rejection, with
   // their authored index buffers unchanged at every distance.
   const fixed=(kind==='stone'||kind==='wood')&&ms.length>16
   if(fixed||kind==='canopy'||kind==='plant'||kind==='grove'){
    vegetation.push({kind,id:index,fixed,material,transforms:ms.slice(),base:geos[index],geos:[geos[index]],bins:[[],[]]})
    continue
   }
   const mesh=new T.InstancedMesh(geos[index],material,ms.length/16)
   mesh.instanceMatrix.array.set(ms);mesh.instanceMatrix.needsUpdate=true
   mesh.matrixAutoUpdate=false;mesh.computeBoundingSphere()
   if(kind!=='bed'&&kind!=='plant')mesh.layers.enable(4)
   mesh.name=kind
   group.add(mesh)
  }
  group.add(art.sky)
  notify('准备水面倒影',.982)
  water=marshWater(s,group,lights,waterImages,ground)
  atmos=mountAtmos(s,group,lights,atmosImages,water.optics)
  group.scale.setScalar(100);group.updateMatrix();group.matrixAutoUpdate=false
  group.updateMatrixWorld(true);group.visible=false
  stand=buildStand(s,group,vegetation,available)
  available=null
  const sunDirection=new T.Vector3(map.light[0],1,map.light[1]).normalize()
  return {group,ground,levels,lights,stand,sunDirection,lighting:map.lighting,lut:images[map.lut],dispose,
   reflect(c){
    lights.refresh(c);atmos?.update(c?.time??0)
    stand.main.select(s.camera)
    water.reflect(c,stand.mirror)
   }
  }
 }catch(error){dispose();throw error}
}
