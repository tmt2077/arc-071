import * as T from 'three'
import {v,queue} from './loader.js'

// Read the size from the compressed header without creating a full-size bitmap.
function dimensions(a){
 const fmt=a[15]
 if(String.fromCharCode(...a.subarray(8,15))!=='WEBPVP8')return null
 if(fmt===32)return [(a[26]|a[27]<<8)&16383,(a[28]|a[29]<<8)&16383]
 if(fmt===88)return [1+(a[24]|a[25]<<8|a[26]<<16),1+(a[27]|a[28]<<8|a[29]<<16)]
 if(fmt===76)return [1+(a[21]|(a[22]&63)<<8),1+((a[22]>>6)|a[23]<<2|(a[24]&15)<<10)]
 return null
}
// Estimate surface length covered by one repetition of the image. Use a
// weighted high percentile so that a degenerate UV does not pin every mip.
function span(g){
 const p=g.attributes.position,u=g.attributes.uv,idx=g.index
 if(!p||!u||!idx)return 1e4
 let sizes=[],total=0
 const a=new T.Vector3(),b=a.clone(),c=a.clone()
 const step=3*Math.max(1,Math.floor(idx.count/684))
 for(let i=0;i+2<idx.count;i+=step){
  const x=idx.getX(i),y=idx.getX(i+1),z=idx.getX(i+2)
  a.fromBufferAttribute(p,x);b.fromBufferAttribute(p,y);c.fromBufferAttribute(p,z)
  const area=b.sub(a).cross(c.sub(a)).length()
  const tex=Math.abs((u.getX(y)-u.getX(x))*(u.getY(z)-u.getY(x))-(u.getX(z)-u.getX(x))*(u.getY(y)-u.getY(x)))
  if(!(area>.002&&tex>1e-10))continue
  const weight=Math.sqrt(area)
  sizes.push([Math.sqrt(area/tex),weight]);total+=weight
 }
 sizes.sort((a,b)=>a[0]-b[0])
 let lo=total*.87
 for(const [size,w]of sizes){lo-=w;if(lo<=0)return Math.max(1,size)}
 return 1e4
}
function background(){
 let worker=null,index=0,failed=false
 const active=new Map()
 return async (source,options)=>{
  if(failed)return null
  if(!worker){
   const url=URL.createObjectURL(new Blob([__PAGES__],{type:'text/javascript'}))
   try{
    worker=new Worker(url)
    worker.onmessage=({data})=>{
     const done=active.get(data.id)
     if(!done)return
     active.delete(data.id);done(data.data?data:null)
    }
    worker.onerror=e=>{
     e.preventDefault();worker.terminate();failed=true
     for(const done of active.values())done(null)
     active.clear()
    }
   }catch{failed=true;return null}
   finally{URL.revokeObjectURL(url)}
  }
  return new Promise(resolve=>{
   const id=++index
   active.set(id,resolve)
   worker.postMessage({id,source,options})
  })
 }
}

export function sheets(s){
 const decode=s.renderer.native?background():null
 const pages=new Map(),used=[],pending=[],parts=[],needs=[]
 const frustum=new T.Frustum(),projection=new T.Matrix4(),guard=new T.Matrix4()
 const stats={staged:0,transfers:0,cancelled:0,original:0,bytes:0,byBand:[0,0,0],counts:[0,0,0],levels:[0,0,0,0],swaps:0,failures:0,rejected:0,busy:0,encoded:0,delivered:0,upgraded:0,left:0}
 let tick=0,seconds=0,workers=0,settled=false,next=0
 function texture(bank,ref,srgb=false){
  if(!ref)return null
  const t=new T.Texture()
  if(srgb)t.colorSpace=T.SRGBColorSpace
  t.wrapS=t.wrapT=T.RepeatWrapping;t.flipY=false;t.anisotropy=4
  const a=bank.get(ref),wh=ref.length>=6?[ref[3],ref[4]]:dimensions(a)
  pages.set(t,{t,a,opaque:a[15]===32,id:ref[2],first:ref[5]||0,version:0,dirty:false,w:wh?.[0],h:wh?.[1],dim:wh?Math.max(...wh):0,views:[],alpha:false,level:-1,
   bytes:0,d:1e8,band:2,last:-10,drop:-1,hold:-1,pending:false})
  return t
 }
 function compressed(page){
  if(!page.blob){
   page.blob=new Blob([page.a],{type:'image/webp'})
   stats.encoded+=page.blob.size;page.a=null
  }
  return page.blob
 }
 async function read(page,l){
  const options={colorSpaceConversion:'none',premultiplyAlpha:'none'}
  if(l>page.first)Object.assign(options,{resizeWidth:Math.max(1,page.w>>l),resizeHeight:Math.max(1,page.h>>l),resizeQuality:'high'})
  const source=compressed(page)
  // Simple VP8 pages have no alpha plane. Preserve normal maps and masks
  // without a premultiply round trip on pages containing transparent pixels.
  if(decode&&settled&&page.opaque&&(Math.max(page.w,page.h)>>l)>=768){
   const raw=await decode(source,options)
   if(raw)return raw
  }
  const bitmap=await createImageBitmap(source,options)
  if(!page.dim){page.w=bitmap.width;page.h=bitmap.height;page.dim=Math.max(page.w,page.h)}
  return bitmap
 }
 function upload(page,l,image,hot,staging=null){
  const {t}=page
  const w=image.width,h=image.height
  if(page.level>=0){t.dispose();t.image?.close?.();stats.swaps++}
  t.image=staging?{width:w,height:h}:image;t.needsUpdate=true
  let size=0
  for(let x=w,y=h;;x=Math.max(1,x>>1),y=Math.max(1,y>>1)){size+=4*x*y;if(x===1&&y===1)break}
  page.level=l;page.bytes=size;page.last=seconds;page.drop=-1
  if(staging){staging.commit();stats.staged++}
  else if(hot){s.renderer.initTexture(t);close(page)}
 }
 function close(page){
  const h=s.renderer.native?s.renderer.images.bindings.get(page.t)?.tex:s.renderer.properties.get(page.t).__webglTexture
  if(h&&s.memory.has(h)&&page.t.image?.close){
   const {width,height}=page.t.image
   page.t.image.close()
   // The original compressed bytes remain available for any future mip upgrade.
   page.t.image={width,height}
  }
 }
 function choose(p,focal,initial){
  const d=p.d
  const bias=p.level>0?1.12:.93
  p.band=d<1600?0:d<9200?1:2
  if(!p.dim||p.alpha||p.band===0||p.pin)return 0
  const floor=p.band===1?Math.max(192,p.dim>>1):Math.max(128,p.dim>>2)
  const need=Math.max(floor,p.pixels*focal*(p.band===1?1.52:1.18))
  // Stay at native resolution until a complete mip can safely be skipped.
  let l=0
  const keep=initial?1:bias
  while(l<3&&(p.dim>>(l+1))>=need/keep)l++
  return l
 }
 function rate(where,initial=false){
  const cam=s.camera
  guard.copy(cam.projectionMatrix)
  guard.elements[0]*=.79;guard.elements[5]*=.82
  projection.multiplyMatrices(guard,cam.matrixWorldInverse)
  frustum.setFromProjectionMatrix(projection)
  for(const plane of frustum.planes)plane.constant+=90
  for(const p of used){p.d=1e9;p.pixels=0;p.ahead=false}
  for(const view of parts){
   let d=1e9,px=0,ahead=false
   for(const q of view.copies){
    const z=q.box.distanceToPoint(where)
    d=Math.min(d,z);px=Math.max(px,q.uv/Math.max(15,z))
    if(d<940){ahead=true;break}
    if(!ahead&&(initial||frustum.intersectsBox(q.box)))ahead=true
   }
   for(const p of view.pages){p.d=Math.min(p.d,d);p.pixels=Math.max(p.pixels,px);p.ahead||=ahead}
  }
  const f=s.renderer.domElement.height*.5*s.camera.projectionMatrix.elements[5]
  stats.byBand.fill(0);stats.counts.fill(0);stats.levels.fill(0);stats.bytes=0
  for(const p of used){
   // During a close portrait the focal plane and the depth-aware gather in
   // the lens keep the face sharp, but a distant texel cannot be resolved at
   // the full portrait magnification. Cap only that extra magnification.
   const bokeh=p.d>1600&&s.eye>0 ? 1-.33*s.eye : 1
   let l=Math.max(p.first,choose(p,f*bokeh,initial))
   // A turn should not stream a sharper image for a surface behind the lens.
   // Do keep all surrounding close surfaces ready for the next frame.
   if(!initial&&p.d>1700&&!p.ahead&&l<p.level)l=p.level
   if(initial)p.goal=l
   else if(l<=p.level){p.goal=l;p.drop=-1}
   else{
    if(p.drop<0)p.drop=seconds
    if(seconds-p.drop>3.1&&seconds-p.last>4.6)p.goal=l
    else p.goal=p.level
   }
   if(p.level<0)continue
   stats.byBand[p.band]+=p.bytes;stats.counts[p.band]++;stats.levels[p.level]=(stats.levels[p.level]||0)+1;stats.bytes+=p.bytes
   if(!initial&&(p.goal!==p.level||p.dirty)&&!p.pending&&p.hold<seconds)needs.push(p)
  }
 }
 const lowerSurface={"20":0,"204":0,"21":1,"205":1,"220":2,"221":3,"222":4,"224":5,"225":6,"226":7,"232":8,"233":9,"234":10,"612":11,"613":12,"614":13,"40":14,"41":15,"44":16,"45":17,"764":18,"765":19,"1024":20,"1025":21,"1026":22,"1040":23,"1041":24,"1042":25,"1064":26,"1065":27,"1066":28,"1076":29,"1077":30,"1078":31,"1096":32,"1097":33,"1098":34,"1100":35,"1101":36,"1102":37,"1108":38,"1109":39,"1110":40,"1112":41,"1113":42,"1114":43,"1116":44,"1117":45,"1118":46,"1120":47,"1121":48,"1122":49,"1124":50,"1125":51,"1126":52,"1128":53,"1129":54,"1130":55,"1208":56,"1209":57,"1210":58,"1212":59,"1213":60,"1214":61,"1240":62,"1241":63,"1242":64,"1244":65,"1245":66,"1246":67,"1248":68,"1249":69,"1250":70,"1252":71,"1253":72,"1254":73}
 async function prepare(groups,notify194){
  const matrix=new T.Matrix4(),uvMetric=new Map(),playMin=v(-4480,-4800,11600),playMax=v(4480,-2770,22300)
  for(const o of groups){
   const g=o.geometry
   if(!g.boundingBox)g.computeBoundingBox()
   const h=[]
   for(const name of ['map','normalMap','roughnessMap','alphaMap']){
    const page=pages.get(o.material[name])
    if(!page)continue
    if(name==='alphaMap')page.alpha=true
    const layer=name==='map'?0:name==='normalMap'?1:name==='roughnessMap'?2:-1
    const code=layer<0?null:lowerSurface[4*o.userData.mat+layer]
    if(code!=null)page.lowerSurface=code
    h.push(page)
   }
   if(!h.length)continue
   const pos=g.attributes.position
   if(!uvMetric.has(pos))uvMetric.set(pos,span(g))
   const copies=[]
   for(let i=0;i<o.count;i++){
    o.getMatrixAt(i,matrix);matrix.premultiply(o.matrixWorld)
    const box=g.boundingBox.clone().applyMatrix4(matrix)
    copies.push({box,uv:uvMetric.get(pos)*matrix.getMaxScaleOnAxis()})
    const delta=box.min.clone().sub(playMax).max(playMin.clone().sub(box.max)).max(v())
    for(const p of h){
     // Do not upload a new 4K page during an attack. Pin large nearby surfaces.
     p.pin||=(p.dim>=2048&&delta.length()<1300)||(p.dim>2048&&delta.length()<3500)
     p.relevant=true
    }
   }
   parts.push({pages:h,copies})
  }
  for(const page of pages.values())if(page.relevant)used.push(page)
  pages.clear()
  rate(v(-229,-3869.35,18016),true)
  let uploaded194=0
  notify194?.(0,used.length)
  await queue(used,4,async p=>{
   upload(p,p.goal,await read(p,p.goal),true)
   stats.original+=Math.floor(p.w*p.h*16/3)
   notify194?.(++uploaded194,used.length)
  })
  rate(v(-229,-3869.35,18016),true)
 }
 function receive(bank){
  // A material may be shared by many instances. Swap the encoded source once.
  // A lower-resolution image already in flight must not overwrite its replacement.
  const table=bank.data.levels
  for(const p of used){
   const lift=bank.data.richer
   const ref=lift?lift[p.lowerSurface]:table[p.id]
   if(!ref||(lift?p.upgradedSurface:!p.first))continue
   if(lift){
    p.w=ref[2];p.h=ref[3];p.dim=Math.max(p.w,p.h)
    p.upgradedSurface=true
   }
   // A base texture promotion and a supplemental promotion can arrive in
   // either order. Hold one outstanding upload token per actual page.
   if(p.dirty){stats.left--;stats.delivered--}
   if(p.blob)stats.encoded-=p.blob.size
   const bytes=bank.get(ref)
   p.opaque=bytes[15]===32
   p.blob=new Blob([bytes],{type:'image/webp'})
   stats.encoded+=p.blob.size
   p.first=0;p.version++;p.dirty=true;p.drop=-1;p.hold=-1
   stats.delivered++;stats.left++
  }
  bank.buf.transfer?.(0)
  next=0
 }
 function settle(){
  for(const p of used)close(p)
  settled=true;next=0
 }
 function refresh(dt){
  if(!settled)return
  seconds+=dt;tick++
  if(seconds>=next){
   needs.length=0
   rate(s.camera.position)
   needs.sort((a,b)=>Number(b.ahead)-Number(a.ahead)||a.band-b.band||(a.goal-a.level)-(b.goal-b.level)||a.d-b.d)
   next=seconds+.32
  }
  if(pending.length&&(stats.left||tick%2===0)){
   const [page,l,image,version]=pending[0]
   if(l===page.goal&&version===page.version){
    const win108=s.renderer.window108
    if(image.data){
     const want108=(s.busy103?1:4)*1024*1024
     const cap108=win108?win108.grant(1,want108,image.width*4):want108
     if(!cap108)return
     const promotion=image.stage??=s.renderer.images.staged(page.t,image)
     stats.transfers++
     if(!promotion.advance(cap108))return
    }else if(win108&&!win108.grant(1,image.width*image.height*4,4,true))return
    upload(page,l,image,true,image.stage)
    if(page.dirty){stats.upgraded++;stats.left--;page.dirty=false}
   }else{
    image.close?.()
    if(image.stage){image.stage.cancel();stats.cancelled++}
    stats.rejected++;next=0
   }
   pending.shift();page.pending=false
  }
  while(needs.length&&workers<2&&pending.length+workers<4){
   const page=needs.shift(),l=page.goal,version=page.version
   if(page.level===l&&!page.dirty||page.pending||page.hold>seconds)continue
   page.pending=true;workers++
   read(page,l).then(img=>pending.push([page,l,img,version])).catch(()=>{
    page.pending=false;page.hold=seconds+1.5;stats.failures++;page.faults=(page.faults||0)+1
   }).finally(()=>workers--)
  }
  stats.busy=workers+pending.length
 }
 return {texture,stats,prepare,settle,refresh,receive,settling:()=>stats.left>0&&!used.some(p=>p.dirty&&p.faults>=3),used:__TEST__?used:null}
}
