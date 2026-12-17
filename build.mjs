import fs from 'node:fs'
import {build} from 'esbuild'
const debug=process.argv.includes('--test')
const decoder=await build({entryPoints:['src/decode.js'],loader:{'.wasm':'binary'},bundle:true,minify:true,target:'es2022',write:false,format:'iife',legalComments:'inline'})
// Supply the optional indexed, instanced multi-draw that the regular backend lacks.
// Use individual WebGL 2 draws for the same index ranges without the extension.
const blockDraw={name:'block-submission',setup(builder){
 builder.onLoad({filter:/three\.module\.js$/},({path})=>{
  let code=fs.readFileSync(path,'utf8')
  const anchor=/if \( object\.isBatchedMesh \) \{\s*if \( ! extensions\.get\( 'WEBGL_multi_draw' \) \) \{/
  if(!anchor.test(code))throw Error('Unsupported renderer build')
  code=code.replace(anchor,match=>`const table=object.userData.blockDraw;
   if(table && table.active && !material.wireframe){
    if(table.size){
     const type=table.scalar===2?_gl.UNSIGNED_SHORT:_gl.UNSIGNED_INT;
     if(table.multi){
      const ext=extensions.get('WEBGL_multi_draw');
      ext.multiDrawElementsInstancedWEBGL(_gl.TRIANGLES,table.counts,0,type,table.offsets,0,table.replicas,0,table.size);
      info.update(table.elements,_gl.TRIANGLES,1);
     }else{
      for(let i=0;i<table.size;i++){
       const count=table.counts[i],replicas=table.replicas[i];
       if(replicas===1&&!object.isInstancedMesh)_gl.drawElements(_gl.TRIANGLES,count,type,table.offsets[i]);
       else _gl.drawElementsInstanced(_gl.TRIANGLES,count,type,table.offsets[i],replicas);
       info.update(count,_gl.TRIANGLES,replicas);
      }
     }
    }
   }else `+match)
  return {contents:code,loader:'js'}
 })
}}
const result=await build({plugins:[blockDraw],entryPoints:['src/main.js'],loader:{'.wasm':'binary'},bundle:true,minify:true,target:'es2022',write:false,format:'iife',legalComments:'inline',define:{__DECODER__:JSON.stringify(decoder.outputFiles[0].text),__TEST__:debug?'true':'false'}})
const html=fs.readFileSync('src/index.html','utf8')
 .replace('/*STYLE*/',()=>fs.readFileSync('src/style.css','utf8'))
 .replace('/*APP*/',()=>result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
fs.mkdirSync('docs',{recursive:true})
fs.writeFileSync('docs/'+(debug?'test.html':'index.html'),html)
fs.copyFileSync('node_modules/three/LICENSE','docs/THREE-LICENSE.txt')
fs.copyFileSync('node_modules/meshoptimizer/LICENSE.md','docs/MESH-LICENSE.txt')
fs.writeFileSync('docs/.nojekyll','')

