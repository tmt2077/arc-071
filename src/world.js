import {unpack67,stair67} from './yard67.js'
import * as T from 'three'
import {v,view,forward,all,queue,clamp,mix,smooth,geometry} from './loader.js'

import {glTimer} from './gpu-timer.js'
import {sheets} from './sheets.js'
import {storage} from './residency.js'
import {ranges} from './range.js'
import {carpet,landscape} from './surface.js'
import {weather,skyShader} from './weather.js'
import {powder,heightField,stampField,commit75,reset75,compact75} from './powder.js'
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
 // Some static meshes arrive after the first frame, including new
 // fine snow sectors. Always recompute a new or reparented child's world.
 const pending101=scene.attached101=new Set()
 const attached101=e=>pending101.add(e.child)
 scene.addEventListener('childadded',attached101)
 world.addEventListener('childadded',attached101)
 world.matrixWorldNeedsUpdate=true
 scene.add(world)
 const master=1.01
 const elevation=26.9*(Math.PI/180),azimuth=69.5*(Math.PI/180)
 function tint(c,temp){
  const L=t=>.2126*t.r+.7152*t.g+.0722*t.b,before=L(c)
  c.r*=Math.exp(.45*temp);c.b*=Math.exp(-.56*temp)
  if(before>0)c.multiplyScalar(before/L(c))
 }
 const sky=new T.HemisphereLight(new T.Color(.583,.761,1),new T.Color(.667,.777,.992),3.08*master)
 const sun=new T.DirectionalLight(new T.Color(.976,.969,.776),8.5*master)
 const origin=view(v(-6200,-85,-1164)),offset=view(v(Math.cos(elevation)*Math.cos(azimuth),Math.cos(elevation)*Math.sin(azimuth),Math.sin(elevation))).multiplyScalar(24000)
 sun.target.position.copy(origin);sun.position.copy(origin).add(offset)
 sun.castShadow=true;sun.shadow.mapSize.set(renderer.capabilities.maxTextureSize>=6144?6144:4096,4096)
 Object.assign(sun.shadow.camera,{left:-17400,right:17400,top:12500,bottom:-11200,near:100,far:52000})
 sun.shadow.camera.updateProjectionMatrix()
 sun.shadow.bias=-.000037;sun.shadow.normalBias=3.4;sun.shadow.radius=10.4
 sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true
 const fill=new T.DirectionalLight(0xcadffb,.55*master)
 const portrait=new T.PointLight(0xfff8f2,0,730,2)
 // Overall -19, direct -35, ambient +19 cancels the overall shift.
 tint(sun.color,-.54);tint(portrait.color,-.19)
 scene.add(sky,sun,sun.target,fill,fill.target,portrait)
 const sunvec=view(v(-.51,.75,.44)).normalize()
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
  portrait.intensity=this.onMarsh?0:(4300+22000*close)*master
  dome.position.copy(camera.position);dome.material.uniforms.t.value=t;dome.userData.cloudTime?.(t)
 }
 function compare(fit){
  fixed=fit;canvas.style.objectFit=fixed?'contain':''
  resize()
 }
 return {memory,renderer,scene,camera,world,light,sun,sky,fill,tune,dome,compare,
  limited(value){cap=value;resize()},get cap(){return cap},get quality(){return quality}}
}

export async function architecture(s,status,sky194){
 const report194=__TEST__?(s.boot194={enter:performance.now(),groups:0,pages:0,reuse:0}):null
 if(report194&&s.delivery)s.delivery.boot194=report194
 status(.85,'装配天空光照')
 await weather(s)
 if(report194)report194.weather=performance.now()
 status(.853,'整理场景材质')
 const g=all.get('g'),m=all.get('m')
 if(!g||!m)return sky194?.()
 const surface=s.sheets=sheets(s),picture=surface.texture
 const tex=[],srgb=new Set(m.data.r.map(r=>r[0]))
 let done=0
 await queue(m.data.m,10,async(p,i)=>{tex[i]=await picture(m,p,srgb.has(i));if(++done%20===0)status(.853+.004*done/m.data.m.length,'整理场景材质')})
 const details=[]
 await queue(m.data.p,8,async (r,i)=>{details[i]=await picture(m,r)})
 const fine=all.get('w'),extra=[]
 if(fine)await queue(fine.data.images,6,async([id,color],i)=>{extra[i]=await picture(fine,id,!!color)})
 const extra99=all.get('dp99'),offset99=extra.length
 if(extra99)await queue(extra99.data.images,6,async([ref,color],k)=>{extra[offset99+k]=await extra99.tex(ref,!!color)})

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
 if(report194)report194.geometryBegin=performance.now()
 status(.86,'装配场景网格')
 const mats=m.data.r.map(([a,n,mask,snow,white],i)=>{
  const originals99=fine?.data.rows[i]||[]
  const [baseId,normalId,rmaId]=extra99?.data.rows[i]?.map((j,k)=>j>=0?offset99+j:originals99[k])||originals99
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
 const lips99=new Map((__TEST__&&window.review?.originalCap?[]:[[2771,[0.210260234,-0.001639094,0.0,-1291.9896694,0.0,1.0,0.0,0.0,0.0,0.0,0.282368244,56.836097676]],[2780,[0.210260234,-0.001639094,0.0,-1291.9896694,0.0,1.0,0.0,0.0,0.0,0.0,0.282368244,56.836097676]],[2784,[0.198978033,0.001522261,0.0,-1399.902253639,0.0,1.0,0.0,0.0,0.0,0.0,0.269369821,57.224351155]],[2776,[0.198978033,0.001522261,0.0,-1399.902253639,0.0,1.0,0.0,0.0,0.0,0.0,0.269369821,57.224351155]],[2770,[0.297113145,-0.001391677,0.0,-1737.068490546,0.0,0.968093555,0.0,271.817722793,0.0,0.0,0.320347595,-646.246103714]],[2781,[0.297113145,-0.001391677,0.0,-1737.068490546,0.0,0.968093555,0.0,271.817722793,0.0,0.0,0.320347595,-646.246103714]],[2778,[0.250545981,-0.001488262,0.0,-1838.14108263,0.0,0.968093555,0.0,271.817722793,0.0,0.0,0.397153025,-575.070181746]],[2790,[0.250545981,-0.001488262,0.0,-1838.14108263,0.0,0.968093555,0.0,271.817722793,0.0,0.0,0.397153025,-575.070181746]],[2779,[0.214450135,-0.001563128,0.0,-1918.787309308,0.0,0.968093555,0.0,271.817722793,0.0,0.0,0.31227124,-650.007791236]],[2789,[0.214450135,-0.001563128,0.0,-1918.787309308,0.0,0.968093555,0.0,271.817722793,0.0,0.0,0.31227124,-650.007791236]],[5785,[0.252519099,-0.00148417,0.0,-1837.48280623,0.0,0.968093555,0.0,271.817722793,0.0,0.0,0.291532299,-659.228606915]],[5787,[0.252519099,-0.00148417,0.0,-1837.48280623,0.0,0.968093555,0.0,271.817722793,0.0,0.0,0.291532299,-659.228606915]],[2773,[0.294422241,0.001145507,0.0,-1780.797223859,0.0,0.897389274,0.0,-1266.412476667,0.0,0.0,0.394334697,-601.113041976]],[2787,[0.294422241,0.001145507,0.0,-1780.797223859,0.0,0.897389274,0.0,-1266.412476667,0.0,0.0,0.394334697,-601.113041976]],[2774,[0.305682595,0.001124115,0.0,-1766.382968687,0.0,0.897389274,0.0,-1266.412476667,0.0,0.0,0.320349819,-642.077554187]],[2788,[0.305682595,0.001124115,0.0,-1766.382968687,0.0,0.897389274,0.0,-1266.412476667,0.0,0.0,0.320349819,-642.077554187]],[2775,[0.301057417,0.001132902,0.0,-1757.654608579,0.0,0.897389274,0.0,-1266.412476667,0.0,0.0,0.225292394,-729.549839105]],[2786,[0.301057417,0.001132902,0.0,-1757.654608579,0.0,0.897389274,0.0,-1266.412476667,0.0,0.0,0.225292394,-729.549839105]],[2783,[0.260474657,0.001210001,0.0,-1864.903498087,0.0,0.897389274,0.0,-1266.412476667,0.0,0.0,0.223024709,-729.553229166]],[2777,[0.260474657,0.001210001,0.0,-1864.903498087,0.0,0.897389274,0.0,-1266.412476667,0.0,0.0,0.223024709,-729.553229166]]]).map(([id,m])=>[id,new T.Matrix4().set(...m,0,0,0,1)]))
 let paired99=0
 const lowerMarks=new Map([[481,[18,-17534.307,2948.228,-4120.709,6.0]],[483,[18,-10846.738,-3940.421,-4104.678,31.5]],[484,[18,-11240.657,-3940.967,-4108.68,27.5]],[506,[18,-5923.032,-3199.35,-2494.4,15.0]],[510,[18,-2787.053,-3259.415,-854.481,3.5]],[511,[18,-5726.255,-3042.276,-2396.82,7.75]],[512,[18,-7449.475,-3268.245,-3295.242,20.0]],[513,[18,-8036.946,-3287.337,-3589.188,40.0]],[514,[18,-8703.496,-3318.838,-3925.846,80.75]],[515,[18,-9063.686,-3994.066,-3933.188,242.0]],[516,[18,-8451.278,-4195.778,-3866.379,134.0]],[517,[18,-8901.185,-3894.571,-3865.297,255.0]],[518,[18,-8543.654,-4368.431,-4016.047,49.5]],[520,[18,-7158.844,-1690.018,-3151.648,4.5]],[521,[18,-6448.714,-1455.953,-2771.572,15.25]],[522,[18,-6059.276,-1300.258,-2564.86,3.0]],[523,[18,-6398.486,-3025.697,-2748.156,11.25]],[552,[18,-9083.082,4662.716,-4054.057,172.0]],[553,[18,-8203.497,5313.371,-4057.064,53.75]],[556,[18,-9756.058,3592.0,-4096.842,56.25]],[565,[18,-10981.668,5888.97,-4134.719,25.0]],[573,[18,-6760.646,1497.691,-2907.002,11.75]],[574,[18,-7193.997,3198.928,-3111.428,7.0]],[578,[18,-8771.598,3109.11,-3925.652,21.0]],[643,[18,-8796.646,1722.994,-3967.682,6.0]],[724,[18,-15521.021,2844.148,-4121.307,0.25]],[797,[18,-13647.521,-2539.873,-4118.348,12.25]],[802,[18,-16896.955,5391.993,-4129.45,16.5]],[803,[18,-14562.613,4437.035,-4113.166,14.75]],[819,[18,-3002.367,1326.898,-958.371,3.5]],[823,[18,-1451.455,1725.228,-156.137,16.75]],[834,[18,-1655.388,-1165.135,-274.682,2.5]],[835,[18,-2101.937,-1135.977,-507.119,7.25]],[836,[18,-2584.938,-1147.023,-761.799,3.5]],[837,[18,-1588.384,-1770.663,-256.57,5.75]],[838,[18,-1411.005,-1827.573,-166.27,4.75]],[867,[18,-6121.85,-2415.103,-2611.824,7.75]],[868,[18,-6728.186,-2572.435,-2926.355,9.75]],[869,[18,-7733.983,-2780.678,-3452.713,6.5]],[870,[18,-8228.313,-2475.243,-3708.078,5.75]],[874,[18,-7489.323,-3070.513,-3317.447,7.75]],[876,[18,-6481.322,-2462.861,-2799.047,3.75]],[880,[18,-4031.172,-3195.395,-1518.445,14.25]],[881,[18,-3631.286,-3104.881,-1315.176,8.5]],[932,[18,-3539.775,3393.578,-1175.855,34.75]],[933,[18,-4776.744,1437.605,-1878.152,7.5]],[947,[18,-1839.761,2892.353,-339.525,4.25]],[948,[18,-1657.25,1550.1,-269.68,12.5]],[1491,[76,-16257.464,3809.104,-4123.322,12.0]],[1496,[76,-9485.695,4609.585,-4134.238,73.25]],[1497,[76,-6357.385,5647.843,-4126.154,8.5]],[1498,[76,-11785.716,-3994.587,-4138.908,8.0]],[5721,[76,-15957.16,-4055.156,-4125.818,20.75]],[5722,[76,-16398.021,-3257.302,-4137.246,9.25]],[5723,[76,-17040.854,-4652.224,-4063.12,40.5]],[5746,[76,-19557.635,-6399.064,-3983.738,265.5]],[5748,[76,-21533.562,3505.785,-4082.424,33.0]],[5751,[76,-11210.468,-5230.312,-4138.908,23.5]],[5770,[76,-10956.739,-2827.421,-4135.918,1.0]],[5772,[76,-19167.783,-2354.226,-4134.842,1.0]],[5775,[76,-20811.537,1545.742,-4135.693,0.25]],[5777,[76,-20703.58,-1506.954,-4135.693,0.25]],[5780,[76,-21320.447,1867.466,-4133.674,3.5]],[5781,[76,-9215.442,-4720.135,-4122.87,7.5]],[5817,[18,-9337.007,-270.624,-4101.523,38.25]],[5818,[18,-9102.613,-885.266,-4093.703,37.0]],[5819,[18,-10595.172,-3156.103,-4114.83,21.25]],[5820,[18,-17602.449,-4078.813,-4094.72,28.0]],[5821,[18,-21032.506,-2955.082,-4100.89,49.75]],[5822,[18,-8878.027,-1340.799,-4026.559,38.25]],[5828,[18,-22322.455,-143.85,-4124.951,3.0]],[5829,[18,-21986.0,-88.605,-4123.422,1.0]],[5830,[18,-22228.461,-419.128,-4122.941,27.0]],[5831,[18,-22272.762,52.618,-4124.701,17.5]],[5834,[18,-21077.078,144.072,-4117.453,0.25]],[5835,[18,-21236.402,-272.538,-4113.932,0.25]],[5836,[18,-20774.619,-857.635,-4113.21,15.5]],[5842,[18,-22652.625,4219.8,-4068.11,167.0]],[5908,[18,-20917.887,3362.215,-4053.178,73.5]],[5909,[18,-19674.508,2806.475,-4134.371,0.25]],[5910,[18,-18904.064,5124.52,-4074.057,143.75]],[5911,[18,-19282.426,3686.41,-4104.97,116.75]],[5915,[18,-20873.707,3286.354,-4041.365,152.0]],[5934,[18,-9241.611,3157.328,-4075.914,150.25]],[5935,[18,-9691.006,-3694.819,-4086.725,58.0]],[5936,[18,-10404.361,-3813.631,-4110.195,23.75]],[5937,[18,-20347.881,-3909.411,-4027.951,160.0]],[5939,[18,-9075.546,-3303.359,-4061.213,162.0]],[5940,[18,-9484.719,-2969.709,-4129.93,31.5]],[5941,[18,-9784.156,-3777.88,-4068.932,72.0]],[5942,[18,-9523.644,-4095.198,-4041.777,200.5]],[5943,[18,-8568.538,-3012.55,-3884.336,50.5]],[5944,[18,-8460.654,-1373.546,-3813.834,14.0]],[5947,[18,-12102.262,4675.551,-4138.916,0.5]],[5948,[18,-9653.742,3195.521,-4146.959,58.5]],[5949,[18,-8644.396,1823.002,-3896.365,0.25]],[5950,[18,-9169.789,1681.885,-4168.684,5.5]],[5951,[18,-8174.188,1460.271,-3645.686,7.5]],[5952,[18,-7785.164,1871.715,-3446.945,4.75]],[5960,[18,-4406.764,3323.766,-1625.713,44.0]],[5961,[18,-4723.134,3164.48,-1823.547,16.0]],[5962,[18,-5427.431,3162.618,-2198.611,13.0]],[5968,[18,-7223.382,1472.188,-3143.965,8.25]],[5979,[18,-20582.848,-907.274,-4122.883,2.5]],[5981,[18,-21126.975,576.459,-4119.11,13.5]],[5982,[18,-21644.027,558.698,-4123.283,10.5]],[5983,[18,-21768.471,-124.423,-4125.816,6.25]],[5984,[18,-21603.957,-580.38,-4124.31,9.75]],[5985,[18,-21083.254,-888.361,-4120.121,14.0]],[5986,[18,-21115.738,-232.219,-4127.725,6.5]],[5987,[18,-22288.785,-160.227,-4124.09,25.25]],[5988,[18,-22171.066,-560.761,-4124.875,26.75]],[6004,[18,-20840.254,230.284,-4114.03,0.25]],[6005,[18,-20851.832,601.853,-4119.244,11.25]],[6006,[18,-21101.471,-374.007,-4114.26,17.0]],[6009,[18,-21400.006,-393.183,-4115.81,14.75]],[6010,[18,-21118.164,-626.304,-4120.943,9.75]],[6016,[18,-21103.312,-1087.926,-4119.49,10.5]],[6019,[18,-8912.711,-1514.719,-4047.783,3.0]],[6023,[18,-13274.432,-2403.687,-4120.367,1.5]],[6027,[18,-13467.489,-2335.702,-4119.299,0.25]],[6028,[18,-13362.684,-2350.944,-4120.2,0.25]],[6044,[18,-12306.389,-2419.334,-4120.28,10.75]],[6045,[18,-12158.245,-2556.395,-4120.133,10.25]],[6046,[18,-12202.089,-2410.503,-4121.602,8.75]],[6047,[18,-12220.756,-2353.865,-4120.824,6.25]],[6049,[18,-12279.978,-2319.971,-4120.586,1.25]],[6050,[18,-12175.255,-2637.781,-4119.316,12.0]],[6058,[18,-12785.843,-2452.105,-4119.525,11.75]],[6059,[18,-12637.687,-2589.148,-4119.379,11.0]],[6060,[18,-12681.547,-2443.271,-4120.85,10.0]],[6061,[18,-12700.209,-2386.636,-4120.072,9.25]],[6062,[18,-12929.936,-2466.172,-4119.309,11.5]],[6063,[18,-12759.431,-2352.729,-4119.832,2.5]],[6064,[18,-12654.709,-2670.551,-4118.562,13.0]],[6065,[18,-13655.987,-2744.378,-4119.414,13.0]],[6066,[18,-13631.411,-2644.537,-4119.248,11.0]],[6068,[18,-20723.809,1494.16,-4117.932,3.75]],[6116,[18,-22386.99,1400.521,-4117.932,30.0]],[6155,[18,-22152.299,183.434,-4124.602,18.0]],[6185,[18,-8601.142,-2114.102,-3896.326,11.25]],[6186,[18,-8952.415,-2310.876,-4074.92,18.75]],[6187,[18,-9073.572,-2332.925,-4121.955,4.75]],[6188,[18,-8689.81,-1680.524,-3935.031,6.25]],[6191,[18,-7515.774,-1217.141,-3313.215,6.75]],[6194,[18,-3218.527,-1995.62,-1104.984,4.5]],[6195,[18,-2916.658,-1822.731,-943.705,3.5]],[6199,[18,-8987.671,2386.049,-4062.459,7.25]],[6200,[18,-8953.143,1987.401,-4047.607,3.25]],[6211,[78,-20327.125,-2633.854,-4116.82,28.25]],[6212,[78,-21327.115,-1582.689,-4123.521,23.5]],[6219,[78,-21937.713,409.147,-4122.188,45.25]],[6223,[78,-13370.567,5552.304,-4113.04,22.25]],[6224,[78,-12754.482,5314.805,-4120.264,32.5]],[6225,[78,-12658.581,4264.717,-4118.395,28.0]],[6227,[156,-8825.114,753.448,-4039.42,15.75]]])
 // Omit only the approved outer draw instances, also during initial shadow capture.
 // Physics and all vertex/lighting offsets keep the complete placement order.
 const exit112=new Map([[5509,[1193,72,52,-27755.919,-312.891,-5442.23]],[6112,[2179,18,55,-27669.573,513.878,-5450.25]],[6113,[2180,18,55,-27224.138,661.648,-5448.518]],[6114,[2181,18,55,-27923.807,697.02,-5450.377]],[6147,[2521,18,55,-28680.471,527.476,-5447.771]],[6151,[2527,18,55,-28211.459,66.863,-5448.027]],[6152,[2528,18,55,-27776.626,26.389,-5447.025]],[6170,[2587,18,55,-27467.973,18.966,-5453.771]]]),masked112=[]
 let lowerSlot=0,lowerCount=0
 let groups=[],part=0,ref=0
 const originals=[]
 for(let group of [g,addition,outer])if(group)for(let entry of group.data.g){
  const geo=entry.reuse!=null?originals[entry.reuse]:geometry(group,entry)
  if(entry.reuse==null){
   const a=entry.anchor?group.get(entry.anchor,Uint32Array).slice():null
   const n=geo.attributes.position.count
   geo.userData.anchors=a
   const r=a?Float32Array.from(group.get(entry.relay,a.length<=65535?Uint16Array:Uint32Array)):new Float32Array(n)
   if(!a)for(let j194=0;j194<n;j194++)r[j194]=j194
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
   if(!geo.boundingBox)geo.computeBoundingBox()
   else if(report194)report194.reuse++
   geom.boundingBox=geo.boundingBox.clone()
   if(geo.boundingSphere)geom.boundingSphere=geo.boundingSphere.clone()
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
    const j=i*10,lower=lowerMarks.get(lowerSlot++)
    p.fromArray(data,j)
    if(lower){
     if(lower[0]!==o.userData.part||Math.max(Math.abs(p.x-lower[1]),Math.abs(p.y-lower[2]),Math.abs(p.z-lower[3]))>.02)throw Error('Placement mismatch')
     // Still in author space. The parent basis maps (x,y,z) to (y,z,-x).
     p.z-=lower[4]
     lowerCount++
    }
    M.compose(p,q.fromArray(data,j+3).normalize(),z.fromArray(data,j+7))
    if(o.userData.part===195){
     const fit99=lips99.get(lowerSlot-1)
     if(fit99){ M.premultiply(fit99);paired99++ }
    }
    if(mir)M.premultiply(R)
    o.setMatrixAt(i,M)
    const mark112=exit112.get(lowerSlot-1)
    if(mark112&&o.userData.outer&&o.userData.part===mark112[1]&&mat===mark112[2]&&
       Math.abs(p.x-mark112[3])<.08&&Math.abs(p.y-mark112[4])<.08&&Math.abs(p.z-mark112[5])<.08){
      ;(o.userData.exit112??=new Map()).set(i,mark112[0])
      masked112.push([o,i,mark112[0]])
    }
   }
   o.computeBoundingBox();o.computeBoundingSphere();o.castShadow=o.receiveShadow=true
   o.matrixWorldNeedsUpdate=true;s.world.add(o);groups.push(o)
  }
  part++
  if(part%48===0)await new Promise(requestAnimationFrame)
 }
 if(ref!==s.illumination.data.layout.length)throw Error('光照采样与场景布局不匹配')
 s.world.updateMatrixWorld(true)
 if(lowerCount!==lowerMarks.size)throw Error('Missing placements')
 if(paired99!==lips99.size)throw Error('Missing paired ice')
 if(__TEST__)s.world.userData.iceLips=paired99
 if(masked112.length!==8)throw Error('Doorway placement check failed')
 s.occlusion112=masked112
 s.staticGroups=groups
 if(report194){report194.groups=groups.length;report194.geometryEnd=performance.now()}
 status(.872,'测算可见材质')
 let last194=-Infinity,skyDone194=!sky194,ready194=0,total194=0
 function note194(done,n,forced=false){
  ready194=done;total194=n
  const now=performance.now()
  if(!forced&&done<n&&now-last194<90)return
  last194=now
  if(report194)report194.pagesBegin??=now
  const label=done<n?'上传场景贴图 '+done+' / '+n:skyDone194?'场景贴图已就绪':'装配环境光与远山'
  status(.878+.055*(n?done/n:1)+(skyDone194 ? .004 : 0),label)
 }
 // All opaque geometry has already joined the world. The synchronous
 // renderer calls never overlap one another: each page decode yields, and
 // only its completion uploads to a standalone texture. The environment
 // generator runs synchronously on its own targets, then the distant cards
 // are appended in their original queue. Never start the first frame early.
 const pages194=surface.prepare(groups,note194).then(()=>{
  if(report194){report194.pages=total194;report194.pagesEnd=performance.now()}
 })
 const skyWork194=sky194?.().then(()=>{
  skyDone194=true
  if(report194)report194.skyEnd=performance.now()
  note194(ready194,total194,true)
 })
 await Promise.all([pages194,skyWork194])
 if(report194)report194.end=performance.now()
}
 // Only the inaccessible, surveyed apron between the two stair runs.
 // Roll a continuous upper lip under the coping, then bury its last
 // samples in the ramp. Give the coarse, rotated winter grid clearance.
 function edge99(x,y){
  return Math.max(0,Math.min(1,(y+1175)/121,(1230-y)/93,(x+1510)/180,(-982-x)/78))
 }
 function curb97(x,y,z,upper=false){
  if(x< -1510||x> -982||y< -1175||y>1230)return z
  const b=x+.016188*y,t=edge99(x,y),w=t*t*(3-2*t)
  const run=Math.max(0,-b-1068)
  const bank=-18-1.285*(Math.sqrt(100+run*run)-10)
  const floor=-232+.51*(b+1184)
  const target=upper?bank+Math.max(-13,Math.min(13,z-bank))*.18:Math.min(z,Math.max(floor,bank-49))
  return z+(target-z)*w
 }
export async function terrain(s){
 const bank=all.get('s'),data=bank.data,fields=[]
 const materials=[]
 const snow=new T.MeshStandardMaterial({color:0xf7fbff,roughness:.94,vertexColors:true,side:T.DoubleSide})
 const finishSnow=build=>{
  for(let i=0;i<fields.length;i++)build(fields[i],materials[i])
  // Continue the snow across the entire original landscape with the same UV
  // scale and material, and an untouched pressure field outside the play area.
  for(let i=fields.length;i<materials.length;i++)build({x0:0,y0:0,nx:1,ny:1,step:2},materials[i])
 }
 function layer(kind){
  const m=s.illumination.surface(snow.clone(),kind,materials.length===2?-1:(s.illumination.data.snow[materials.length>2?materials.length-1:materials.length]?.[0]||0));materials.push(m)
  return m
 }
 const stairs=stair67(bank)
 for(let id of [0,1,2]){
  const [nx,ny,x0,y0,step,block]=data.full[id],z=id===2?unpack67(bank,block,1/16,data.full[id][8]):Float32Array.from(bank.get(block,Int16Array),q=>q/32)
  // Thicken the loose courtyard layer, tapering out before the stairs.
  // Ground contact and render triangles share this same rest array.
  if(x0===-22200&&y0===-5120&&nx===1664&&ny===1280){
   const coat=bank.get(data.full[id][6])
   for(let j=0,k=0;j<=ny;j++)for(let i=0;i<=nx;i++,k++){
    const edge=clamp((6455-4*i)/220)*clamp(i/40)*clamp(j/40)*clamp((ny-j)/40)
    const cover147=coat[k]/255,full147=clamp(cover147/.46)
    z[k]+=edge*(14*cover147+10*full147*full147*(3-2*full147))
   }
  }
  const a=new Float32Array(z.length*3)
  for(let k=0;k<z.length;k++){
   a[k*3]=x0+step*(k%(nx+1));a[k*3+1]=y0+step*Math.floor(k/(nx+1));a[k*3+2]=z[k]
  }
  if(id===0)for(let j=0;j<=ny;j++)for(let i=0;i<=53;i++){
   const k=3*(j*(nx+1)+i),x=a[k],y=a[k+1],edge=edge99(x,y)
   if(!edge)continue
   const u=Math.max(0,1-i/24),w=u*u*(3-2*u)*edge*edge*(3-2*edge)
   a[k]-=w*96
   a[k+2]=curb97(a[k],y,a[k+2],true)
  }
  const g=carpet(s,nx,ny,a,1,layer('snow'))
  function height(x,y){
   const u=(x-x0)/step,v=(y-y0)/step
   if(u<0||u>=nx||v<0||v>=ny)return 0
   const l=Math.floor(u),h=Math.floor(v),k=l+(nx+1)*h,j=k+nx+1
   return mix(mix(z[k],z[k+1],u-l),mix(z[j],z[j+1],u-l),v-h)
  }
  fields.push({x0,y0,nx,ny,z,step,height,g,a,scene75:s})
  heightField(fields[id],bank,data.full[id])
  await new Promise(requestAnimationFrame)
 }
 s.plazaSnow91=fields[2]
 landscape(s,layer('field'),curb97)
 s.highlands=ranges(s,layer('ridge'))
 const loading=powder(bank).then(finishSnow)
 loading.catch(()=>{})
 const rise=(x,a,b,h)=>clamp((x-a)/(b-a))*h
 function floor(x,y){
  if(x< -9290)return fields[2].height(clamp(x,-22200,-9290),clamp(y,-5120,5119.99))
  if(x< -955)return stairs(x,y)
  const low=fields[0].height(x,y)
  if(x<600)return low
  const high=rise(x,670,1850,481)+rise(x,3200,3815,231)+rise(x,6080,6620,193)+rise(x,6870,6990,29)
  return Math.max(fields[1].height(x,y),mix(low,high,smooth(x,600,680)))
 }
 function active75(x,y){
  const upper=fields[1].height(x,y)
  return fields[x< -9060?2:upper>484&&upper>=floor(x,y)-.35?1:0]
 }
 function compression(x,y){
  const field=active75(x,y)
  return field.pressure?compact75(field,x,y):0
 }
 const touched=new Set()
 function press75(heel,toe,foe,side,frame){
  const f=active75(toe.x,toe.y)
  const depth=stampField(f,heel,toe,foe,0,side,frame)
  frame.layer=depth>.1?(f===fields[1]?2:1):0
  if(f.pressure?.marks.length)touched.add(f)
  return depth
 }
 function commit(player,enemy){for(const f of touched)commit75(f,player,enemy,this?.more97)}
 function stamp(heel,toe,foe,power,side,frame){
  press75(heel,toe,foe,side,frame);commit()
  return frame.layer
 }
 function reset(){
  for(const f of touched)reset75(f)
  touched.clear()
 }
 function surfaceAt(x,y){
  const f=active75(x,y),ix=Math.round((x-f.x0)/f.step),iy=Math.round((y-f.y0)/f.step)
  return ix>=0&&ix<=f.nx&&iy>=0&&iy<=f.ny&&f.g.attributes.cover.getX(iy*(f.nx+1)+ix)>0?10:null
 }
 return {floor,stamp,press75,commit75:commit,reset,loading,compression,surfaceAt,...(__TEST__?{fields}:{})}
}

