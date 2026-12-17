import * as T from 'three'
import {sinkLimit} from './pressure.js'
import {v,view,forward,all,queue,clamp,mix,smooth,geometry} from './loader.js'

import {glTimer} from './gpu-timer.js'
import {sheets} from './sheets.js'
import {storage} from './residency.js'
import {ranges} from './range.js'
import {carpet,landscape} from './surface.js'
import {weather,skyShader} from './weather.js'
import {powder,heightField,stampField} from './powder.js'
export function stage(canvas,backend=null){
 const memory=backend?.memory||storage(canvas.getContext('webgl2'))
 const renderer=backend||new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false})
 if(!backend)renderer.clock=glTimer(renderer.getContext())
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.026
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 const scene=new T.Scene(),world=new T.Group(),camera=new T.PerspectiveCamera(51,1,5,640000)
 scene.background=new T.Color(0xadbfcb)
 scene.fog=new T.FogExp2(0xa9bbd3,.00000335)
 world.matrixAutoUpdate=false
 world.matrix.set(0,1,0,0, 0,0,1,0, -1,0,0,0, 0,0,0,1)
 scene.add(world)
 const sky=new T.HemisphereLight(0xb3d7fe,0xc6deff,2.77)
 const sun=new T.DirectionalLight(new T.Color(1.,.826,.575),4.16)
 const origin=view(v(5200,0,1550)),offset=view(v(-.51,.75,.44)).multiplyScalar(24000)
 sun.target.position.copy(origin);sun.position.copy(origin).add(offset)
 sun.castShadow=true;sun.shadow.mapSize.set(4096,4096)
 Object.assign(sun.shadow.camera,{left:-11600,right:11600,top:10200,bottom:-10200,near:100,far:52000})
 sun.shadow.camera.updateProjectionMatrix()
 sun.shadow.bias=-.000037;sun.shadow.normalBias=3.4;sun.shadow.radius=3.85
 sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true
 const fill=new T.DirectionalLight(0xcadffb,.617)
 const portrait=new T.PointLight(0xfff8f2,0,730,2)
 scene.add(sky,sun,sun.target,fill,fill.target,portrait)
 const sunvec=offset.clone().normalize()
 // The sky receives completed ranges from a separate radiance integration.
 const dome=new T.Mesh(new T.SphereGeometry(448000,48,24),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:{dir:{value:sunvec},t:{value:0}},
  vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:skyShader
 }))
 dome.renderOrder=80;dome.frustumCulled=false;scene.add(dome)
 let density=1,quality=2,fixed=null,cap=false
 function resize(){
  const w=fixed?1920:innerWidth,h=fixed?1080:innerHeight
  camera.aspect=w/h;camera.updateProjectionMatrix()
  const ideal=Math.min(devicePixelRatio,Math.sqrt((quality===2?8400000:2400000)/(w*h)))*density
  renderer.setPixelRatio(fixed?1:cap?Math.min(ideal,Math.sqrt(2073600/(w*h))):ideal)
  renderer.setSize(w,h,false)
 }
 resize();window.addEventListener('resize',resize)
 function tune(q){
  quality=q;density=q===0?.72:q===2?1:.92;resize()
  sAdjust(q)
 }
 function sAdjust(q){renderer.toneMappingExposure=1.026}
 function light(h,t,close){
  const to=view(h.p)
  fill.target.position.copy(to);fill.position.copy(to).add(v(-3700,5100,-1250))
  portrait.position.copy(view(h.p.clone().addScaledVector(forward(h.yaw+.47),191).add(v(0,0,393))))
  portrait.intensity=4300+22000*close
  dome.position.copy(camera.position);dome.material.uniforms.t.value=t;dome.userData.cloudTime?.(t)
 }
 function compare(fit){
  fixed=fit;canvas.style.objectFit=fixed?'contain':''
  resize()
 }
 return {memory,renderer,scene,camera,world,light,sun,tune,dome,compare,
  limited(value){cap=value;resize()},get cap(){return cap},get quality(){return quality}}
}

export async function architecture(s,status){
 await weather(s)
 const g=all.get('g'),m=all.get('m')
 if(!g||!m)return
 const surface=s.sheets=sheets(s),picture=surface.texture
 const tex=[],srgb=new Set(m.data.r.map(r=>r[0]))
 let done=0
 await queue(m.data.m,10,async(p,i)=>{tex[i]=await picture(m,p,srgb.has(i));if(++done%20===0)status(.85+.07*done/m.data.m.length,'装配材质')})
 const details=[]
 await queue(m.data.p,8,async (r,i)=>{details[i]=await picture(m,r)})
 const fine=all.get('w'),extra=[]
 if(fine)await queue(fine.data.images,6,async([id,color],i)=>{extra[i]=await picture(fine,id,!!color)})
 const addition=all.get('y')
 if(addition){
  for(let [d,n,p,snow] of addition.data.materials){
   const id=tex.length
   tex.push(...await Promise.all([picture(addition,d,true),picture(addition,n)]))
   m.data.r.push([id,id+1,-1,snow,false])
   m.data.lookup.push(details.length)
   details.push(await picture(addition,p))
  }
 }
 const outer=all.get('z')
 if(outer){
  if(m.data.r.length!==outer.data.start)throw Error('外景材质表与模型不匹配')
  const layers=[]
  await queue(outer.data.materials,6,async([d,n,p,snow],j)=>{
   const [a,b,c]=await Promise.all([picture(outer,d,true),picture(outer,n),picture(outer,p)])
   layers[j]=[a,b,c,snow]
  })
  for(const [a,b,rma,snow] of layers){
   const id=tex.length
   tex.push(a,b)
   m.data.r.push([id,id+1,-1,snow,false])
   m.data.lookup.push(details.length)
   details.push(rma)
  }
 }
 const glacier=addition?await addition.tex(addition.data.ice):null
 const mats=m.data.r.map(([a,n,mask,snow,white],i)=>{
  const [baseId,normalId,rmaId]=fine?.data.rows[i]||[]
  const rough=extra[rmaId]||details[m.data.lookup[i]]||null
  const relief=(i>=137&&i<=158||i>=187&&i<=190||i===200)
  const steps=i===63||i===62||i===210
  const strength=relief?.92:steps?.79:.67
  const mat=new T.MeshStandardMaterial({map:extra[baseId]||tex[a],normalMap:extra[normalId]||tex[n]||null,normalScale:new T.Vector2(strength,-strength),
   roughnessMap:rough,roughness:.90,metalness:.016,side:T.DoubleSide})
  if(mask>=0){mat.alphaMap=tex[mask];mat.alphaTest=.30;mat.alphaToCoverage=true}
  if(white)mat.color.setScalar(1.06)
  if(relief)mat.color.setScalar(.73)
  if(i===155&&glacier){
   mat.roughness=.37;mat.color.setRGB(.68,.822,.92)
   mat.defines={...mat.defines,ICE_TINT:1}
  }
  // Material-wide switches share one compiled shader across the entire draw.
  let frostBits=0
  if(steps)mat.color.setRGB(.716,.733,.763)
  if(steps||i===52||i===67||i===68)mat.defines={...mat.defines,STONE_DECK:1}
  if(steps)frostBits|=2048 // STONE_RISER
  if(i===111||i===112||i===113||i===114)frostBits|=1024 // CARVED_BASE
  if(i===204||i===205||i===201||i===203)frostBits|=4 // SNOW_STATUE
  if(i===55||i===52||i===56)frostBits|=64 // COURT_PAVERS
  if(i===12)frostBits|=128 // DEEP_LEDGE
  if(i===64||i===65)frostBits|=256 // FRONT_STONE
  if(i===201)frostBits|=16 // PIERCED_RELIEF
  if(i===202||i===206)frostBits|=512 // CARVED_SHAFT
  if(i===205)frostBits|=8 // SCULPTED_TRIM
  if(i===204)frostBits|=32 // STATUE_FIGURE
  if(i===97||i===99||i===75)mat.color.setRGB(1.56,1.537,1.48)
  if(i===98)mat.color.setRGB(1.24,1.19,1.12)
  if(i===158)mat.color.multiplyScalar(1.36)
  if(i===39)mat.color.setScalar(.81)
  if(relief)frostBits|=2 // HIGH_SLOPE
  const flurry=snow&&!white&&mask<0
  if(flurry)frostBits|=1 // WINTER
  mat.onBeforeCompile=shader=>{
   shader.uniforms.frostBits={value:frostBits}
   if(i===155&&glacier){
    shader.uniforms.glossMask={value:glacier}
    shader.fragmentShader='uniform highp sampler2D glossMask;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      diffuseColor.rgb*=mix(vec3(.815,.887,.938),vec3(1.),texture2D(glossMask,vMapUv).r);
    `)
   }
   if(rough){
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
     vec3 surface=texture2D(roughnessMap,vRoughnessMapUv).rgb;
     float roughnessFactor=clamp(surface.r*.93+.09,.31,1.);
     diffuseColor.rgb*=mix(.78,1.,surface.b);
    `).replace('#include <metalnessmap_fragment>','float metalnessFactor=surface.g;')
   }
   {
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
     vec3 vertical=mat3(viewMatrix)*vec3(0.,1.,0.);
     float slope=dot(normal,vertical);
     #include <normal_fragment_maps>
     if((frostBits & 1)!=0){
     float frost=smoothstep(.57,.91,slope*.63+dot(normal,vertical)*.37);
     float age=dot(diffuseColor.rgb,vec3(.24,.67,.09));
     vec3 winter=mix(vec3(.21,.229,.256),vec3(.75,.77,.84),smoothstep(.003,.26,age));
     if((frostBits & 2)!=0){ // HIGH_SLOPE
      frost=smoothstep(.19,.81,.19*slope+.81*dot(normal,vertical));
      winter=mix(vec3(.286,.314,.361),vec3(.88,.885,.907),smoothstep(.025,.30,age));
     }
     if((frostBits & 4)!=0){ // SNOW_STATUE
      float upward=.8*slope+.2*dot(normal,vertical);
      frost=smoothstep(.43,.63,upward);
      winter=vec3(.86,.89,.935);
      if((frostBits & 8)!=0){ // SCULPTED_TRIM
       // Vertical relief keeps a thin dusting in upward-facing scale pits.
       frost=smoothstep(.693,.989,.56*slope+.44*dot(normal,vertical));
       winter=vec3(.123,.139,.159);
       diffuseColor.rgb*=1.42;
      }
      if((frostBits & 16)!=0){ // PIERCED_RELIEF
       frost=smoothstep(.785,.974,.52*slope+.48*dot(normal,vertical));
       winter=vec3(.25,.27,.295);
      }
      if((frostBits & 32)!=0){ // STATUE_FIGURE
       frost=smoothstep(.245,.548,.56*slope+.44*dot(normal,vertical));
       diffuseColor.rgb*=1.24;
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,winter,frost*.98);
     }else if((frostBits & 64)!=0){ // COURT_PAVERS
      // At distance the mineral faces subtend less than a pixel. Average
      // their upward coverage before mixing snow and low-reflectance stone.
      float compressed=smoothstep(4900.,13100.,length(vViewPosition));
      float frostCobbles=smoothstep(.49,.914,.8*slope+.2*dot(normal,vertical));
      vec3 patina=mix(vec3(.167,.174,.19),vec3(.38,.41,.453),smoothstep(.008,.32,age));
      vec3 slab=mix(diffuseColor.rgb,winter,frost*.72);
      diffuseColor.rgb=mix(slab,mix(diffuseColor.rgb*.67+vec3(.025),patina,frostCobbles*.65),compressed);
     }else if((frostBits & 128)!=0){ // DEEP_LEDGE
      frost=smoothstep(.205,.49,slope*.95+dot(normal,vertical)*.05);
      winter=vec3(.778,.8,.844);
      diffuseColor.rgb=mix(diffuseColor.rgb,winter,frost*.98);
     }else{
      diffuseColor.rgb=mix(diffuseColor.rgb,winter,frost*.72);
     }
     roughnessFactor=mix(roughnessFactor,.92,frost);
     }
    `)
   }
  }
  mat.userData.hook=mat.onBeforeCompile
  return s.illumination.surface(mat)
 })
 const M=new T.Matrix4(),R=new T.Matrix4().makeScale(-1,1,1),q=new T.Quaternion(),p=v(),z=v()
 s.materials=mats
 let groups=[],part=0,ref=0
 const originals=[]
 for(let group of [g,addition,outer])if(group)for(let entry of group.data.g){
  const geo=entry.reuse!=null?originals[entry.reuse]:geometry(group,entry)
  if(entry.reuse==null){
   const a=entry.anchor?group.get(entry.anchor,Uint32Array).slice():null
   const n=geo.attributes.position.count
   geo.userData.anchors=a
   const r=a?Float32Array.from(group.get(entry.relay,a.length<=65535?Uint16Array:Uint32Array)):Float32Array.from({length:n},(_,i)=>i)
   if(r.length!==n)throw Error('几何光照索引数量不匹配')
   geo.setAttribute('referencePoint',new T.BufferAttribute(r,1))
  }
  geo.clearGroups()
  originals.push(geo)
  for(let [mat,mir,pack] of entry.inst){
   let data=group.get(pack,Float32Array),len=data.length/10
   const [base,stride]=s.illumination.data.layout[ref++]
   const geom=new T.BufferGeometry()
   geom.index=geo.index;geom.attributes={...geo.attributes}
   const offsets=new Float32Array(len)
   for(let i=0;i<len;i++)offsets[i]=base+i*stride
   geom.setAttribute('sampleIndex',new T.InstancedBufferAttribute(offsets,1))
   const o=new T.InstancedMesh(geom,mats[mat],len)
   const anchors=geo.userData.anchors
   if((anchors?.length??geo.attributes.position.count)!==stride)throw Error('光照采样与网格不匹配')
   o.userData={part:entry.reuse??part,mat,base,stride,mir,anchors,outer:group===outer}
   o.matrixAutoUpdate=false
   if(mir)o.matrix.copy(R)
   for(let i=0;i<len;i++){
    let j=i*10;M.compose(p.fromArray(data,j),q.fromArray(data,j+3).normalize(),z.fromArray(data,j+7))
    if(mir)M.premultiply(R)
    o.setMatrixAt(i,M)
   }
   o.computeBoundingSphere();o.castShadow=o.receiveShadow=true
   o.matrixWorldNeedsUpdate=true;s.world.add(o);groups.push(o)
  }
  part++
 }
 if(ref!==s.illumination.data.layout.length)throw Error('光照采样与场景布局不匹配')
 s.world.updateMatrixWorld(true)
 s.staticGroups=groups
 await surface.prepare(groups)
}
export function terrain(s){
 const bank=all.get('s'),data=bank.data,fields=[]
 const materials=[]
 const snow=new T.MeshStandardMaterial({color:0xf7fbff,roughness:.94,vertexColors:true,side:T.DoubleSide})
 const loading=powder(bank).then(build=>{
  for(let i=0;i<2;i++)build(fields[i],materials[i])
  // Continue the snow across the entire original landscape with the same UV
  // scale and material, and an untouched pressure field outside the play area.
  for(let i=2;i<materials.length;i++)build({x0:0,y0:0,nx:1,ny:1,step:2},materials[i])
 })
 function layer(kind){
  const m=s.illumination.surface(snow.clone(),kind,s.illumination.data.snow[materials.length]?.[0]||0);materials.push(m)
  return m
 }
 for(let id of [0,1]){
  const [nx,ny,x0,y0,step,block]=data.full[id],z=Float32Array.from(bank.get(block,Int16Array),q=>q/32)
  const a=new Float32Array(z.length*3)
  for(let k=0;k<z.length;k++){
   a[k*3]=x0+step*(k%(nx+1));a[k*3+1]=y0+step*Math.floor(k/(nx+1));a[k*3+2]=z[k]
  }
  const g=carpet(s,nx,ny,a,1,layer('snow'))
  function height(x,y){
   const u=(x-x0)/step,v=(y-y0)/step
   if(u<0||u>=nx||v<0||v>=ny)return 0
   const l=Math.floor(u),h=Math.floor(v),k=l+(nx+1)*h,j=k+nx+1
   return mix(mix(z[k],z[k+1],u-l),mix(z[j],z[j+1],u-l),v-h)
  }
  fields.push({x0,y0,nx,ny,z,step,height,g,a})
  heightField(fields[id],bank,data.full[id])
 }
 landscape(s,layer('field'))
 s.highlands=ranges(s,layer('ridge'))
 function floor(x,y){
  const low=fields[0].height(x,y)
  if(x<600)return low
  const ramp=(a,b,h)=>clamp((x-a)/(b-a))*h
  const high=ramp(670,1850,481)+ramp(3200,3815,231)+ramp(6080,6620,193)+ramp(6870,6990,29)
  return Math.max(fields[1].height(x,y),mix(low,high,smooth(x,600,680)))
 }
 function compression(x,y){
  for(const f of fields){
   const u=(x-f.x0)/f.step,v=(y-f.y0)/f.step
   if(u<0||u>=f.nx||v<0||v>=f.ny)continue
   const i=Math.floor(u),j=Math.floor(v),k=i+j*(f.nx+1),b=k+f.nx+1
   const h=mix(mix(f.a[3*k+2],f.a[3*k+5],u-i),mix(f.a[3*b+2],f.a[3*b+5],u-i),v-j)
   return clamp(f.height(x,y)-h,0,sinkLimit)
  }
  return 0
 }
 const touched=new Set()
 function stamp(heel,toe,foe,power,side,frame){
  const upper=fields[1].height(toe.x,toe.y)
  const f=fields[upper>484&&upper>=floor(toe.x,toe.y)-.35?1:0]
  if(!f.pressure||f.x0<0&&Math.max(heel.x,toe.x)>685)return false
  for(let p of [heel,toe])if(p.x<f.x0||p.y<f.y0||p.x>=f.x0+f.step*f.nx||p.y>=f.y0+f.step*f.ny)return false
  const depth=stampField(f,heel,toe,foe,power*(f.x0>0?.8:1),side,frame)
  touched.add(f);return depth>.1?(f===fields[1]?2:1):0
 }
 function reset(){
  for(let f of touched){
   const {texture,values}=f.pressure
   values.fill(0);texture.clearUpdateRanges()
   // New contacts may enqueue partial uploads in the same frame as reset.
   const width=f.pressure.cols*4
   for(let i=0;i<values.length;i+=width)texture.addUpdateRange(i,width)
   texture.needsUpdate=true
   const {position,normal}=f.g.attributes
   const start=f.lo,end=f.hi+1
   if(end>start){
    for(let k=start;k<end;k++)f.a[k*3+2]=f.z[k]
    normal.array.set(f.rest.subarray(3*start,3*end),3*start)
    for(let b of [position,normal]){
     b.clearUpdateRanges()
     b.addUpdateRange(start*3,(end-start)*3)
     b.needsUpdate=true
    }
   }
   f.lo=f.z.length;f.hi=0
  }
  touched.clear()
 }
 return {floor,stamp,reset,loading,compression,...(__TEST__?{fields}:{})}
}

