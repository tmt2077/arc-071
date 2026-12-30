import * as T from 'three'

// RawShaderMaterial receives the GLSL 300 es version line from Three. The
// optional ES 310 form has explicit locations, std140 blocks and descriptor
// bindings for an offline SPIR-V translation, without any Three includes.
// Consolidate terminal branches for ANGLE's D3D11 back end. Skip unknown revisions.
const edits80={"Band02":[2096,[[1963,"",";\n}\nreturn result80"],[1908,"urn ","80="],[1907,"","sul"],[1904,"","else{"],[1813,"urn ","80="],[1812,"","sul"],[105,"","\nvec3 result80=vec3(0.);\n"]]],"Band03":[2153,[[2020,"",";\n}\nreturn result80"],[1965,"urn ","80="],[1964,"","sul"],[1961,"","else{"],[1846,"urn ","80="],[1845,"","sul"],[105,"","\nvec3 result80=vec3(0.);\n"]]],"Band04":[2591,[[2303,"",";\n}\nreturn result80"],[2246,"urn ","80="],[2245,"","sul"],[2242,"","else{"],[2192,"urn ","80="],[2191,"","sul"],[105,"","\nvec3 result80=vec3(0.);\n"]]],"Band08":[1505,[[1372,"",";\n}\nreturn result80"],[1298,"urn ","80="],[1297,"","sul"],[1048,"","else{"],[1007,"urn ","80="],[1006,"","sul"],[56,"","\nvec3 result80=vec3(0.);\n"]]],"Band11":[1828,[[1695,"",";\n}\nreturn result80"],[1621,"urn ","80="],[1620,"","sul"],[1387,"","}else{"],[1318,"urn ","80="],[1317,"","sul"],[1065,"","else{"],[999,"urn ","80="],[998,"","sul"],[105,"","\nvec3 result80=vec3(0.);\n"]]],"Band19":[1879,[[1746,"",";\n}\nreturn result80"],[1697,"urn ","80="],[1696,"","sul"],[1342,"","else{"],[1285,"urn ","80="],[1284,"","sul"],[105,"","\nvec3 result80=vec3(0.);\n"]]],"Band21":[1407,[[1254,"",";\n}\nreturn result80"],[1192,"urn ","80="],[1191,"","sul"],[1117,"","else{"],[1070,"urn ","80="],[1069,"","sul"],[581,"","=vec4(0.)"],[106,"","\nfloat result80=float(0.);\n"]]],"Band41":[7110,[[7068,"","}\nreturn result80;\n}"],[7000,"urn ","80="],[6999,"","sul"],[4867,"","else{"],[4818,"urn ","80="],[4817,"","sul"],[2309,"","}}else{"],[2243,"urn ","80="],[2242,"","sul"],[1927,"","else{"],[1882,"urn ","80="],[1881,"","sul"],[1286,"","else{"],[1240,"urn ","80="],[1239,"","sul"],[109,"","\nvec4 result80=vec4(0.);\n"]]]}
function settled80(row){
 const entry=edits80[row.label]
 if(!entry||entry[0]!==row.source.length)return row.source
 let s=row.source
 for(const [at,old,next]of entry[1]){
  if(!s.startsWith(old,at))return row.source
  s=s.slice(0,at)+next+s.slice(at+old.length)
 }
 return s
}

const variants84={"Band32":[908,[[710,"","// Ray-plane separation in cm, same depth convention as the native layer.\nfloat z67_fill26=clamp(phase.y*z67Depth/(max(.001,1.-phase.y)*594.),0.,1.);\nz67_feather*=z67_fill26;\n"]]],"Band33":[861,[[710,"","// Ray-plane separation in cm, same depth convention as the native layer.\nfloat z67_fill26=clamp(phase.y*z67Depth/(max(.001,1.-phase.y)*239.),0.,1.);\nz67_feather*=z67_fill26;\n"]]],"Band53":[755,[[342,"","\nif(phase.x < -.5){\n float y27=4.*(st.y-.5);\n float line27=max(fwidth(y27),.0001);\n float cov27=max(0.,min(.5,y27+.5*line27)-max(-.5,y27-.5*line27))/line27;\n float born27=tint.b>.5?z67Sat((st.x-tint.g)/max(1.-tint.g,.0001)):0.;\n vec2 uv27=vec2(st.x,z67Sat(y27+.5));\n float tile27=texture(t0,uv27).g;\n float live27=z67Sat(1.-born27+tile27);\n return vec3(6.25*cov27*live27*z67_see,0.,0.);\n}\n"]]],"Band54":[785,[[321,"","\nif(phase.x < -.5){\n float clock27=-phase.x-1.;\n const uint noise27[64]=uint[64](0x806f4642u,0x6e777e87u,0x787b746fu,0x50515466u,0x62625452u,0x4537445fu,0x81796448u,0x5042425cu,0x352c3449u,0x1113244au,0x80664722u,0x5b56576fu,0x240c1941u,0x151e3737u,0x7948351eu,0x575f7192u,0x45292943u,0x3a476b62u,0x674c3633u,0x514a5b7bu,0x865d3e35u,0x797998a7u,0x5660687au,0x2e2a2e45u,0xa5845633u,0xd2bcb3b5u,0x5e80a9d9u,0x222b3640u,0x98957856u,0xf6d2b6a7u,0x6f9ddcfeu,0x4759574bu,0x8e99865eu,0xe8b7a5a2u,0x6ea9f0ffu,0x4964614cu,0x94835a3bu,0xa78e819du,0x6dacddccu,0x2f2a3641u,0x8b482c22u,0x6f6a78a1u,0x7294a48au,0x0d030b3au,0x693a2f3cu,0x72787d82u,0x65767874u,0x180d183du,0x64452e40u,0x6a797869u,0x50583f5du,0x2d213e3cu,0x7652272bu,0x3d4a636eu,0x2f272736u,0x2c3a4438u,0x987a5035u,0x47627e8bu,0x311a323du,0x34444f4eu,0x997a5138u,0x7297a5a5u,0x58485b69u,0x425d676au);\n vec2 pos27a=fract(st.xy*2.+vec2(-.5,0.)*clock27)*16.+15.5;\n int x27a=int(floor(pos27a.x));int y27a=int(floor(pos27a.y));\n int j27aA=((x27a+0)&15)+16*((y27a+0)&15);\n float q27aA=float((noise27[j27aA>>2]>>uint(8*(j27aA&3)))&255u);\n int j27aB=((x27a+1)&15)+16*((y27a+0)&15);\n float q27aB=float((noise27[j27aB>>2]>>uint(8*(j27aB&3)))&255u);\n int j27aC=((x27a+0)&15)+16*((y27a+1)&15);\n float q27aC=float((noise27[j27aC>>2]>>uint(8*(j27aC&3)))&255u);\n int j27aD=((x27a+1)&15)+16*((y27a+1)&15);\n float q27aD=float((noise27[j27aD>>2]>>uint(8*(j27aD&3)))&255u);\n float a27=mix(mix(q27aA,q27aB,fract(pos27a.x)),mix(q27aC,q27aD,fract(pos27a.x)),fract(pos27a.y))*(1./255.);\n vec2 pos27b=fract(st.xy+vec2(-1.,0.)*clock27)*16.+15.5;\n int x27b=int(floor(pos27b.x));int y27b=int(floor(pos27b.y));\n int j27bA=((x27b+0)&15)+16*((y27b+0)&15);\n float q27bA=float((noise27[j27bA>>2]>>uint(8*(j27bA&3)))&255u);\n int j27bB=((x27b+1)&15)+16*((y27b+0)&15);\n float q27bB=float((noise27[j27bB>>2]>>uint(8*(j27bB&3)))&255u);\n int j27bC=((x27b+0)&15)+16*((y27b+1)&15);\n float q27bC=float((noise27[j27bC>>2]>>uint(8*(j27bC&3)))&255u);\n int j27bD=((x27b+1)&15)+16*((y27b+1)&15);\n float q27bD=float((noise27[j27bD>>2]>>uint(8*(j27bD&3)))&255u);\n float b27=mix(mix(q27bA,q27bB,fract(pos27b.x)),mix(q27bC,q27bD,fract(pos27b.x)),fract(pos27b.y))*(1./255.);\n vec2 pan27=st.xy*vec2(5.,1.)+vec2(-clock27,0.)+.1*vec2(a27,b27);\n vec2 uv27=vec2(pan27.y,1.-pan27.x);\n vec4 sample27=texture(t0,uv27);\n float base27=max(0.,sample27.r);\n float shaped27=mix(3.*base27*sqrt(base27),base27,.5);\n float uMask27=z67Sat(4.*st.x*(1.-st.x));\n float flicker27=5.*fract(sin(6.283185*6.*clock27));\n float emission27=46.875*shaped27*sample27.a*uMask27*flicker27;\n return vec3(emission27*z67_see,0.,0.);\n}\n"]]]}
function mask84(row){
 let s=settled80(row)
 const entry=variants84[row.label]
 if(!entry)return s
 if(entry[0]!==s.length)throw Error('Shader length drift '+row.label)
 for(const [at,old,next]of entry[1]){
  if(!s.startsWith(old,at))throw Error('Shader content drift '+row.label)
  s=s.slice(0,at)+next+s.slice(at+old.length)
 }
 return s
}

export function sources74(row,opts={}){
 const spv=!!opts.spirv
 const soft=!!opts.depth&&row.depthCm>0
 const vary=(loc,kind,ty,name)=>(spv?'layout(location='+loc+') ':'')+kind+' '+ty+' '+name+';\n'
 const sampler=(n,k)=>(spv?'layout(set=0,binding='+k+') ':'')+'uniform sampler2D '+n+';\n'
 const top=(spv?'#version 310 es\n':'')+'precision highp float;\nprecision highp int;\nprecision highp sampler2D;\n'
 function varyings(kind){
  return vary(0,kind,'vec2','vST74')+vary(1,kind,'vec2','vPhase74')+vary(2,kind,'vec4','vTint74')+
   vary(3,kind,'float','vDepth74')+(row.facing?vary(4,kind,'vec3','vView74'):'')
 }
 let vs=top+(spv?
  'layout(std140,set=0,binding=0) uniform Transform74 { mat4 modelViewMatrix; mat4 projectionMatrix; };\n':
  'uniform mat4 modelViewMatrix,projectionMatrix;\n')
 vs+=vary(0,'in','vec3','position')+vary(1,'in','vec2','uv')+vary(2,'in','vec4','tint')+vary(3,'in','vec2','phase')+varyings('out')
 vs+='void main(){\n vec4 p=modelViewMatrix*vec4(position,1.);\n'
 vs+=' vDepth74=-p.z;\n vST74=uv; vPhase74=phase; vTint74=tint;\n'
 if(row.facing)vs+=' vView74=p.xyz;\n'
 vs+=' gl_Position=projectionMatrix*p;\n}\n'
 let fs=top+varyings('in')+'layout(location=0) out vec4 frag74;\n'
 fs+=spv?'layout(std140,set=0,binding=1) uniform Pass74 { vec4 planes74; float exposure74; };\n':
  'uniform vec4 planes74;\nuniform float exposure74;\n'
 for(const [slot]of row.slots)fs+=sampler('t'+slot,slot+3)
 if(soft){
  fs+=sampler('scene74',2)
  fs+='float depthFade74(){\n'+
    ' if(planes74.w<.5)return 1.;\n'+
    ' ivec2 q=clamp(ivec2(gl_FragCoord.xy),ivec2(0),textureSize(scene74,0)-ivec2(1));\n'+
    ' float d=texelFetch(scene74,q,0).r;\n'+
    ' if(planes74.w<1.5){\n'+
    '  d=planes74.z>.5?1.-d:d;\n'+
    '  if(d>=1.)return 1.;\n'+
    '  float n=planes74.x,f=planes74.y;\n'+
    '  d=(n*f)/max(n,n+(1.-d)*(f-n));\n'+
    ' }\n'+
    ' return clamp((d-vDepth74)/'+Number(row.depthCm).toFixed(7)+',0.,1.);\n}\n'
 }
 if(row.facing){
  fs+='float facing74(){\n'+
   ' vec3 n=cross(dFdx(vView74),dFdy(vView74));\n'+
   ' float scale=dot(n,n)*dot(vView74,vView74);\n'+
   ' return scale>1.e-18?clamp(abs(dot(n,vView74))*inversesqrt(scale),0.,1.):1.;\n}\n'+
   '#define SURFACE_FACING facing74()\n'
 }
 fs+='#define st vST74\n#define phase vPhase74\n#define tint vTint74\n'+mask84(row)+
  '\n#undef st\n#undef phase\n#undef tint\nvoid main(){\n vec4 result74=surface();\n'
 if(soft)fs+=row.premul?' result74*=depthFade74();\n':' result74.a*=depthFade74();\n'
 fs+=' frag74=vec4(max(result74.rgb,vec3(0.)),clamp(result74.a,0.,1.));\n}\n'
 return {vertexShader:vs,fragmentShader:fs}
}

function mask74(bank,desc){
 const [w,h]=desc.size
 const n=desc.channels.length
 const format=n===1?T.RedFormat:n===2?T.RGFormat:n===4?T.RGBAFormat:null
 if(!format||w*h*n!==desc.range[1])throw Error('Bad native mask '+desc.name)
 const data=bank.get(desc.range)
 if(data.byteLength!==w*h*n)throw Error('Truncated native mask '+desc.name)
 const tex=new T.DataTexture(data,w,h,format,T.UnsignedByteType)
 tex.name=desc.name
 tex.wrapS=tex.wrapT=T.RepeatWrapping
 tex.minFilter=T.LinearMipmapLinearFilter
 tex.magFilter=T.LinearFilter
 tex.flipY=false;tex.premultiplyAlpha=false;tex.unpackAlignment=1
 tex.colorSpace=T.NoColorSpace
 tex.generateMipmaps=true;tex.needsUpdate=true
 return tex
}

function debris74(row){
 const p=row.pbr
 return new T.MeshStandardMaterial({color:new T.Color(...p.baseColor),
  metalness:p.metallic,roughness:p.roughness,emissive:new T.Color(...p.emissive),side:T.DoubleSide})
}

export function matpack74(bank,options={}){
 const pack=bank.data.matpack74
 if(pack?.version!==74)throw Error('Missing native matpack74')
 const forkBytes=bank.get(pack.fork)
 if(forkBytes.byteLength!==16700)throw Error('Invalid Fork36 length')
 const depth=!!(options.depth||options.depthTexture)
 const materials={},cache=new Map()
 const shared={
  planes74:{value:new T.Vector4(.1,1e5,0,0)},
  exposure74:{value:1},
  scene74:{value:null}
 }
 const textures=pack.textures.map(desc=>{
  const id=desc.range[0]+','+desc.range[1]
  if(!cache.has(id))cache.set(id,mask74(bank,desc))
  return cache.get(id)
 })
 for(const [id,row]of Object.entries(pack.rows)){
  const uniforms={planes74:shared.planes74,exposure74:shared.exposure74}
  if(depth&&row.depthCm>0)uniforms.scene74=shared.scene74
  for(const [slot,ix]of row.slots){
   if(!textures[ix])throw Error('Unbound native mask '+id+'/'+slot)
   uniforms['t'+slot]={value:textures[ix]}
  }
  const opaque=row.blend==='opaque'||row.blend==='material'
  const mat=row.pbr&&!options.unlitDebris?debris74(row):new T.RawShaderMaterial({
   ...sources74(row,{depth}),
   uniforms,glslVersion:T.GLSL3,depthTest:true,depthWrite:opaque,
   side:T.DoubleSide,transparent:!opaque,toneMapped:false,
   blending:opaque?T.NoBlending:row.blend==='additive'?T.AdditiveBlending:T.NormalBlending,
   premultipliedAlpha:row.premul
  })
  mat.name='Vigil.Draw['+id+'].'+row.label
  mat.forceSinglePass=true
  materials[id]=mat
 }
 // Use a depth copy only, never the texture attached to the active target.
 // Standard perspective depth, reversed depth, and view-depth centimetres
 // share the same optional shader path. Native camera units are centimetres.
 let linear=false,reverse=false,disposed=false
 function update(camera,state){
  if(state){
   if(state.depthTexture!==undefined){
    if(state.depthTexture&&!depth)throw Error('Enable depth when creating matpack74')
    shared.scene74.value=state.depthTexture
   }
   if(state.exposure!==undefined)shared.exposure74.value=state.exposure
   if(state.linearDepth!==undefined)linear=!!state.linearDepth
   if(state.reverseDepth!==undefined)reverse=!!state.reverseDepth
  }
  const p=shared.planes74.value
  const near=camera?.near??p.x,far=camera?.far??p.y
  if(shared.scene74.value&&!linear&&!(near>0&&far>near&&Number.isFinite(far)))throw Error('Expected finite perspective clip planes')
  p.set(near,far,+reverse,shared.scene74.value?(linear?2:1):0)
 }
 update(options.camera,options)
 function dispose(){
  if(disposed)return
  disposed=true;shared.scene74.value=null
  for(const item of Object.values(materials))item.dispose()
  for(const tex of cache.values())tex.dispose()
  cache.clear()
 }
 // Swap complete images on frame boundaries. Keep texture identity so every
 // existing sampler (including the weapons) observes the same new revision.
 async function restore(original,renderer){
  if(!pack.preview)return
  const source=original.data.matpack74
  if(source.version!==pack.version||source.textures.length!==textures.length)throw Error('Invalid skill mask catalog')
  const swaps=[]
  for(const [i,d] of source.textures.entries()){
   const t=textures[i],[width,height]=d.size,previous=pack.textures[i]
   if(previous.name!==d.name||previous.channels!==d.channels||previous.sourceSHA256!==d.sourceSHA256||
      d.range[1]!==width*height*d.channels.length)throw Error('Mismatched skill mask '+i)
   if(t.image.width===width&&t.image.height===height)continue
   const data=original.get(d.range)
   swaps.push([t,{width,height,data}])
  }
  let available=0
  for(const [t,image]of swaps){
   if(image.data.length>available){
    await new Promise(requestAnimationFrame)
    available=4*1024*1024
   }
   if(disposed)return
   // The WebGL and WebGPU allocations have immutable dimensions.
   t.dispose();t.image=image;t.needsUpdate=true
   renderer.initTexture(t)
   available-=image.data.length
  }
  pack.preview=false
 }
 return {materials,textures,forkBytes,update,dispose,shared,rows:pack.rows,restore}
}
