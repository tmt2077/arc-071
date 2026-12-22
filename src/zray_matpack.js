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
 fs+='#define st vST74\n#define phase vPhase74\n#define tint vTint74\n'+settled80(row)+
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
 return {materials,textures,forkBytes,update,dispose,shared,rows:pack.rows}
}
