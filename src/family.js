import * as T from 'three'

// Shared definition of a shader variant. Material names, object id allocation
// order and minified JS function names do not enter a variant key.
export function fingerprint(text){
 let h=0x811c9dc5
 for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619)
 return (h>>>0).toString(36)
}
const primary=['map','normalMap','roughnessMap','metalnessMap','alphaMap','emissiveMap','bumpMap','lightMap','aoMap','displacementMap','envMap','colorWrite','vertexColors','flatShading','alphaTest','alphaToCoverage','transparent','premultipliedAlpha','toneMapped','forceSinglePass','fog','dithering']
const masks=new WeakMap()
export function plan(mat,renderer){
 let entry=masks.get(mat)
 if(entry)return entry
 const slot=mat.isMeshDepthMaterial?'depth':mat.isMeshStandardMaterial?'standard':mat.isMeshBasicMaterial?'basic':null
 const base=slot?T.ShaderLib[slot]:mat
 const b={vertexShader:base.vertexShader,fragmentShader:base.fragmentShader,uniforms:slot?{}:mat.uniforms}
 mat.onBeforeCompile(b,renderer)
 let bits=0
 for(let i=0;i<primary.length;i++)if(mat[primary[i]])bits|=1<<i
 const defines=Object.keys(mat.defines||{}).sort().map(k=>k+'='+mat.defines[k]).join(';')
 const prefix=[mat.type.slice(0,6),bits.toString(36),mat.depthPacking||0,fingerprint(defines),fingerprint(b.vertexShader),fingerprint(b.fragmentShader)].join('-')
 masks.set(mat,entry={prefix,u:b.uniforms})
 return entry
}
export function family(entry,m,obj,g,scene,screen,face=m.side){
 const f=face+(+!!obj.isSkinnedMesh)*4+(+!!obj.isInstancedMesh)*8+
  (+!!g.attributes.normal)*16+(+!!obj.instanceColor)*32+(+!!scene?.fog)*64+
  (+!!screen)*128+(+!!obj.isPoints)*256+(+!!g.attributes.tangent)*512+
  (+!!g.attributes.color)*1024
 return entry.prefix+'-'+f.toString(36)
}
