import {plan,family} from './family.js'
// Instrumentation is called only by local builds that enable scene inspection.
export function observePrograms(r){
 const gl=r.getContext(),seen=new WeakMap(),sets={},variants=[],texts=[],overlaps={},uniforms={}
 const getSource=t=>{let n=texts.indexOf(t);if(n<0){n=texts.length;texts.push(t)}return n}
 const observations=window.registry={sets,variants,texts,overlaps,uniforms}
 const draw=r.renderBufferDirect
 const attr=a=>!a?null:[a.itemSize,a.isGLBufferAttribute?a.type:a.array?.constructor?.name,!!a.normalized,!!a.isInstancedBufferAttribute,!!a.isInterleavedBufferAttribute]
 const fmt=t=>{if(!t)return null;return [t.format,t.type,t.isDepthTexture?1:t.isData3DTexture?2:0,t.compareFunction,t.colorSpace,t.minFilter,t.magFilter,t.wrapS,t.wrapT]}
 r.renderBufferDirect=function(cam,scene,g,m,o,group){
  const result=draw.apply(this,arguments)
  const prop=r.properties.get(m),p=prop.currentProgram
  if(!p?.program)return result
  const rt=r.getRenderTarget(),program=p.program
  let row=seen.get(program)
  if(row==null){
   const shaders=gl.getAttachedShaders(program)
   const pair=[]
   for(const s of shaders)pair[gl.getShaderParameter(s,gl.SHADER_TYPE)===gl.VERTEX_SHADER?0:1]=getSource(gl.getShaderSource(s))
   const a={},u=[]
   for(let i=0,n=gl.getProgramParameter(program,gl.ACTIVE_ATTRIBUTES);i<n;i++){
    const v=gl.getActiveAttrib(program,i)
    a[v.name]=[v.type,v.size,gl.getAttribLocation(program,v.name)]
   }
   for(let i=0,n=gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i<n;i++){
    const v=gl.getActiveUniform(program,i)
    u.push([v.name,v.type,v.size])
   }
   row={id:variants.length,pair,a,u,type:m.type,shapes:{},textures:{},calls:0}
   variants.push(row);seen.set(program,row)
  }
  row.calls++
  const key=family(plan(m,r),m,o,g,scene,!rt)
  if(!sets[key])sets[key]=[]
  if(!sets[key].includes(row.id))sets[key].push(row.id)
  if(sets[key].length>1)overlaps[key]=sets[key]
  const shape={}
  for(const name in row.a)shape[name]=attr(g.attributes[name]||o[name])
  const entry={attrs:shape,kind:o.type,flip:o.matrixWorld.determinant()<0,shadow:!!o.receiveShadow,side:m.side,
    depthFunc:m.depthFunc,depthWrite:m.depthWrite,depthTest:m.depthTest,
    blend:m.blending,transparent:m.transparent,single:m.forceSinglePass,atc:m.alphaToCoverage,
    packed:m.premultipliedAlpha,colour:m.colorWrite,poly:m.polygonOffset,
    b:[m.blendSrc,m.blendDst,m.blendEquation,m.blendSrcAlpha,m.blendDstAlpha,m.blendEquationAlpha],
    target:rt?[rt.texture.type,rt.depthBuffer,rt.samples,!!rt.depthTexture]:null}
  const id=JSON.stringify(entry)
  row.shapes[id]=(row.shapes[id]||0)+1
  if(row.calls<7){
   for(let [name,info]of Object.entries(prop.uniforms||{})){
    let val=info?.value
    if(val?.isTexture)row.textures[name]=fmt(val)
    if(val?.[0]?.isTexture)row.textures[name]=fmt(val[0])
    if(val?.isTexture&&name==='dfgLUT'&&!observations.dfg)observations.dfg=Array.from(val.image.data)
   }
  }
  return result
 }
}
