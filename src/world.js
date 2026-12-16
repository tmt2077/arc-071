import * as T from 'three'
import {v,view,forward,all,queue,clamp,mix,smooth,geometry} from './loader.js'

import {powder,heightField,stampField} from './powder.js'
export function stage(canvas){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.96
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 const scene=new T.Scene(),world=new T.Group(),camera=new T.PerspectiveCamera(51,1,5,640000)
 scene.background=new T.Color(0xadbfcb)
 scene.fog=new T.FogExp2(0xbacbd7,.0000103)
 world.matrixAutoUpdate=false
 world.matrix.set(0,1,0,0, 0,0,1,0, -1,0,0,0, 0,0,0,1)
 scene.add(world)
 const sky=new T.HemisphereLight(0xdce6f4,0xc7b5a3,1.66)
 const sun=new T.DirectionalLight(0xffeed9,5.5)
 const origin=view(v(5200,0,1550)),offset=view(v(-.51,.75,.44)).multiplyScalar(24000)
 sun.target.position.copy(origin);sun.position.copy(origin).add(offset)
 sun.castShadow=true;sun.shadow.mapSize.set(4096,4096)
 Object.assign(sun.shadow.camera,{left:-11600,right:11600,top:10200,bottom:-10200,near:100,far:52000})
 sun.shadow.camera.updateProjectionMatrix()
 sun.shadow.bias=-.000037;sun.shadow.normalBias=3.4;sun.shadow.radius=1.5
 sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true
 const fill=new T.DirectionalLight(0xd5dff2,.49)
 const portrait=new T.PointLight(0xffeee2,0,730,2)
 scene.add(sky,sun,sun.target,fill,fill.target,portrait)
 const sunvec=offset.clone().normalize()
 // A sky dome follows the camera. Noise is evaluated only on sky pixels.
 const dome=new T.Mesh(new T.SphereGeometry(448000,48,24),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:{dir:{value:sunvec},t:{value:0}},
  vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:skyShader
 }))
 dome.renderOrder=80;dome.frustumCulled=false;scene.add(dome)
 let density=1,quality=2
 function resize(){
  const w=innerWidth,h=innerHeight
  camera.aspect=w/h;camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt((quality===2?8400000:2400000)/(w*h)))*density)
  renderer.setSize(w,h,false)
 }
 resize();window.addEventListener('resize',resize)
 function tune(q){
  quality=q;density=q===0?.72:q===2?1:.92;resize()
  sAdjust(q)
 }
 function sAdjust(q){renderer.toneMappingExposure=.96}
 function light(h,t,close){
  const to=view(h.p)
  fill.target.position.copy(to);fill.position.copy(to).add(v(-3700,5100,-1250))
  portrait.position.copy(view(h.p.clone().addScaledVector(forward(h.yaw+.47),191).add(v(0,0,393))))
  portrait.intensity=8700+46900*close
  dome.position.copy(camera.position);dome.material.uniforms.t.value=t
 }
 return {renderer,scene,camera,world,light,sun,tune,get quality(){return quality}}
}

const skyShader=/* glsl */`
varying vec3 d;
uniform vec3 dir;
uniform float t;
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 v){
 vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float field(vec2 p){
 float sum=0.,f=.52;
 for(int i=0;i<7;i++){sum+=noise(p)*f;p=mat2(1.6,1.28,-1.28,1.6)*p+5.;f*=.49;}
 return sum;
}
void main(){
 vec3 ray=normalize(d);
 float h=max(0.,ray.y), mu=max(0.,dot(ray,dir));
 vec3 c=mix(vec3(.75,.836,.994),vec3(.083,.140,.225),smoothstep(-.03,.63,h));
 vec2 u=ray.xz/(h+.075)*3.7+t*.0015;
 float f=field(u)*.75+.25*field(u*3.73+5.2);
 vec3 cloud=mix(vec3(.46,.51,.59),vec3(1.8,1.75,1.65),smoothstep(.46,.58,f)*smoothstep(-.23,.19,f-field(u-vec2(.09,.13))));
 c=mix(c,cloud,smoothstep(.51,.69,f)*smoothstep(.009,.235,h)*.86);
 c+=vec3(1.,.89,.72)*(pow(mu,8.)*.42+pow(mu,130.)*1.42+10.*pow(mu,3500.));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`

export async function architecture(s,status){
 const g=all.get('g'),m=all.get('m')
 if(!g||!m)return
 const tex=[],srgb=new Set(m.data.r.map(r=>r[0]))
 let done=0
 await queue(m.data.m,10,async(p,i)=>{tex[i]=await m.tex(p,srgb.has(i));if(++done%20===0)status(.85+.07*done/m.data.m.length,'装配材质')})
 const panorama=await m.tex(m.data.sky,true);panorama.mapping=T.EquirectangularReflectionMapping
 s.scene.environment=panorama;s.scene.environmentIntensity=.38;s.scene.environmentRotation.y=4.09
 const details=[]
 await queue(m.data.p,8,async (r,i)=>{details[i]=await m.tex(r)})
 const mats=m.data.r.map(([a,n,mask,snow,white],i)=>{
  const rough=details[m.data.lookup[i]]||null
  const mat=new T.MeshStandardMaterial({map:tex[a],normalMap:tex[n]||null,normalScale:new T.Vector2(.67,-.67),
   roughnessMap:rough,roughness:.90,metalness:.016,side:T.DoubleSide})
  if(mask>=0){mat.alphaMap=tex[mask];mat.alphaTest=.30;mat.alphaToCoverage=true}
  if(white)mat.color.setScalar(1.06)
  const flurry=snow&&!white&&mask<0
  if(flurry)mat.defines={...mat.defines,WINTER:1}
  mat.onBeforeCompile=shader=>{
   if(rough){
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
     vec3 surface=texture2D(roughnessMap,vRoughnessMapUv).rgb;
     float roughnessFactor=clamp(surface.r*.93+.09,.31,1.);
     diffuseColor.rgb*=mix(.78,1.,surface.b);
    `).replace('#include <metalnessmap_fragment>','float metalnessFactor=surface.g;')
   }
   if(flurry){
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
     vec3 vertical=mat3(viewMatrix)*vec3(0.,1.,0.);
     float slope=dot(normal,vertical);
     #include <normal_fragment_maps>
     float frost=smoothstep(.57,.91,slope*.63+dot(normal,vertical)*.37);
     float age=dot(diffuseColor.rgb,vec3(.24,.67,.09));
     vec3 winter=mix(vec3(.21,.229,.256),vec3(.75,.77,.84),smoothstep(.003,.26,age));
     diffuseColor.rgb=mix(diffuseColor.rgb,winter,frost*.71);
     roughnessFactor=mix(roughnessFactor,.92,frost);
    `)
   }
  }
  mat.userData.hook=mat.onBeforeCompile
  return s.illumination.surface(mat)
 })
 const M=new T.Matrix4(),R=new T.Matrix4().makeScale(-1,1,1),q=new T.Quaternion(),p=v(),z=v()
 s.materials=mats
 let groups=[],part=0,ref=0
 for(let entry of g.data.g){
  const geo=geometry(g,entry);geo.clearGroups()
  for(let [mat,mir,pack] of entry.inst){
   let data=g.get(pack,Float32Array),len=data.length/10
   const [base,stride]=s.illumination.data.layout[ref++]
   const geom=new T.BufferGeometry()
   geom.index=geo.index;geom.attributes={...geo.attributes}
   const offsets=new Float32Array(len)
   for(let i=0;i<len;i++)offsets[i]=base+i*stride
   geom.setAttribute('sampleIndex',new T.InstancedBufferAttribute(offsets,1))
   const o=new T.InstancedMesh(geom,mats[mat],len)
   o.userData={part,mat,base,stride,mir}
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
 s.world.updateMatrixWorld(true)
 s.staticGroups=groups
}
export function terrain(s){
 const bank=all.get('s'),data=bank.data,fields=[]
 const materials=[]
 const snow=new T.MeshStandardMaterial({color:0xf7fbff,roughness:.94,vertexColors:true,side:T.DoubleSide})
 const loading=powder(bank).then(build=>{
  for(let i=0;i<2;i++)build(fields[i],materials[i])
  return Promise.all([bank.tex(data.s[0],true),bank.tex(data.s[1])])
 }).then(([d,n])=>{materials[2].map=d;materials[2].normalMap=n;materials[2].normalScale.set(.74,-.74);materials[2].needsUpdate=true})
 function grid(nx,ny,positions,ground){
  const g=new T.BufferGeometry(),tri=[],uv=[],colors=new Float32Array(positions.length).fill(1)
  for(let j=0;j<positions.length;j+=3){
   const x=positions[j],y=positions[j+1]
   uv.push((x*.582+y*.813)/292,(y*.582-x*.813)/292)
  }
  for(let o=0;o<positions.length/3;o+=(nx+1)*(ny+1)){
   for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    let i=o+y*(nx+1)+x,h=i+nx+1
    tri.push(i,i+1,h,h,i+1,h+1)
   }
  }
  g.setAttribute('position',new T.BufferAttribute(positions,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.BufferAttribute(colors,3))
  g.setIndex(tri);g.computeVertexNormals()
  const m=s.illumination.surface(snow.clone(),ground?'field':'snow',s.illumination.data.snow[materials.length][0]);materials.push(m)
  const obj=new T.Mesh(g,m);obj.receiveShadow=true;s.world.add(obj)
  return g
 }
 for(let id of [0,1]){
  const [nx,ny,x0,y0,step,block]=data.full[id],z=Float32Array.from(bank.get(block,Int16Array),q=>q/32)
  const a=new Float32Array(z.length*3)
  for(let k=0;k<z.length;k++){
   a[k*3]=x0+step*(k%(nx+1));a[k*3+1]=y0+step*Math.floor(k/(nx+1));a[k*3+2]=z[k]
  }
  const g=grid(nx,ny,a)
  function height(x,y){
   const u=(x-x0)/step,v=(y-y0)/step
   if(u<0||u>=nx||v<0||v>=ny)return 0
   const l=Math.floor(u),h=Math.floor(v),k=l+(nx+1)*h,j=k+nx+1
   return mix(mix(z[k],z[k+1],u-l),mix(z[j],z[j+1],u-l),v-h)
  }
  fields.push({x0,y0,nx,ny,z,step,height,g,a})
  heightField(fields[id],bank,data.full[id])
 }
 const [cnt,stride,raw]=data.g,outer=Float32Array.from(bank.get(raw,Int16Array))
 const land=grid(stride-1,stride-1,outer,true)
 // Correct winding for landscape components whose sampled rows run south.
 if(land.attributes.normal.getZ(5)<0){
  let idx=land.index.array
  for(let i=0;i<idx.length;i+=3){let t=idx[i];idx[i]=idx[i+1];idx[i+1]=t}
  land.computeVertexNormals()
 }
 function floor(x,y){
  const low=fields[0].height(x,y)
  if(x<600)return low
  const ramp=(a,b,h)=>clamp((x-a)/(b-a))*h
  const high=ramp(670,1850,481)+ramp(3200,3815,231)+ramp(6080,6620,193)+ramp(6870,6990,29)
  return Math.max(fields[1].height(x,y),mix(low,high,smooth(x,600,680)))
 }
 const touched=new Set()
 function stamp(heel,toe,foe,power){
  const f=fields[toe.x>1500?1:0]
  if(!f.pressure||f.x0<0&&Math.max(heel.x,toe.x)>685)return false
  for(let p of [heel,toe])if(p.x<f.x0||p.y<f.y0||p.x>=f.x0+f.step*f.nx||p.y>=f.y0+f.step*f.ny)return false
  const high=f.height(toe.x,toe.y)
  if(high<floor(toe.x,toe.y)-1)return false
  const depth=stampField(f,heel,toe,foe,power*(f.x0>0?.8:1))
  touched.add(f);return depth>.1
 }
 function reset(){
  for(let f of touched){
   f.pressure.values.fill(0);f.pressure.texture.clearUpdateRanges();f.pressure.texture.needsUpdate=true
   for(let k=0;k<f.z.length;k++)f.a[k*3+2]=f.z[k]
   const {color,position,normal}=f.g.attributes
   for(let b of [color,position,normal]){b.clearUpdateRanges();b.needsUpdate=true}
   color.array.fill(1);f.g.computeVertexNormals()
  }
  touched.clear()
 }
 return {floor,stamp,reset,loading}
}

