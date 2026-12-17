import fs from 'node:fs'
import {build} from 'esbuild'
const debug=process.argv.includes('--test')
const pageWorker=await build({entryPoints:['src/page-worker.js'],bundle:true,minify:true,target:'es2022',write:false,format:'iife',legalComments:'inline'})
const uncork=await build({entryPoints:['src/uncork.js'],loader:{'.wasm':'binary'},bundle:true,minify:true,target:'es2022',write:false,format:'iife',legalComments:'inline'})
const decoder=await build({entryPoints:['src/decode.js'],loader:{'.wasm':'binary'},bundle:true,minify:true,target:'es2022',write:false,format:'iife',legalComments:'inline'})
// Supply the optional indexed, instanced multi-draw that the regular backend lacks.
// Use individual WebGL 2 draws for the same index ranges without the extension.
const blockDraw={name:'block-submission',setup(builder){
 builder.onLoad({filter:/three\.module\.js$/},({path})=>{
  let code=fs.readFileSync(path,'utf8')
  // Allow the renderer to claim an already-linked program. Keep Three's own
  // uniform setup, link validation, disposal and shader-error callbacks intact.
  const createLine='const program = gl.createProgram();'
  const vertexLine='const glVertexShader = WebGLShader( gl, gl.VERTEX_SHADER, vertexGlsl );'
  const linkLine='gl.linkProgram( program );'
  const begin=code.indexOf(vertexLine)
  const end=code.indexOf(linkLine,begin)
  if(begin<0||end<begin||code.indexOf(createLine)<0||code.split(createLine).length!==2)throw Error('Unsupported program construction')
  const fresh=code.slice(begin,end+linkLine.length).replace('const glVertexShader =','glVertexShader =').replace('const glFragmentShader =','glFragmentShader =')
  code=(code.slice(0,begin)+
   'const hot = renderer.takePrepared?.(vertexGlsl,fragmentGlsl,parameters.index0AttributeName ?? (parameters.hasPositionAttribute ? "position" : ""));\n'+
   'let glVertexShader, glFragmentShader;\n'+
   'if(hot){program=hot.program;glVertexShader=hot.vert;glFragmentShader=hot.frag}else{program=gl.createProgram();\n'+
   fresh+'\n}\n'+code.slice(end+linkLine.length)).replace(createLine,'let program;')
  // Reflect a completed, successfully linked program during network idle time.
  // Unprepared, failed and mismatched entries follow the original code path.
  const sync=[
   ['this.getContext = function () {',`this.reflectReady = function ( entry ) {
     if (!_gl.getProgramParameter(entry.program, _gl.LINK_STATUS)) return false;
     entry.uniforms = new WebGLUniforms(_gl, entry.program);
     entry.locations = fetchAttributeLocations(_gl, entry.program);
     return true;
   };
   this.getContext = function () {`],
   ['if ( renderer.debug.checkShaderErrors ) {','if ( renderer.debug.checkShaderErrors && !hot?.locations ) {'],
   ['cachedUniforms = new WebGLUniforms( gl, program );','cachedUniforms = hot?.uniforms ?? new WebGLUniforms( gl, program );'],
   ['cachedAttributes = fetchAttributeLocations( gl, program );','cachedAttributes = hot?.locations ?? fetchAttributeLocations( gl, program );']
  ]
  for(const [line,replacement] of sync){
   if(code.split(line).length!==2)throw Error('Unsupported shader reflection API')
   code=code.replace(line,replacement)
  }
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
const result=await build({plugins:[blockDraw],entryPoints:['src/main.js'],loader:{'.wasm':'binary'},bundle:true,minify:true,target:'es2022',write:false,format:'iife',legalComments:'inline',define:{__PAGES__:JSON.stringify(pageWorker.outputFiles[0].text),__UNCORK__:JSON.stringify(uncork.outputFiles[0].text),__DECODER__:JSON.stringify(decoder.outputFiles[0].text),__TEST__:debug?'true':'false'}})
const html=fs.readFileSync('src/index.html','utf8')
 .replace('/*STYLE*/',()=>fs.readFileSync('src/style.css','utf8'))
 .replace('/*APP*/',()=>result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
fs.mkdirSync('docs',{recursive:true})
fs.writeFileSync('docs/'+(debug?'test.html':'index.html'),html)
fs.copyFileSync('node_modules/three/LICENSE','docs/THREE-LICENSE.txt')
fs.copyFileSync('node_modules/meshoptimizer/LICENSE.md','docs/MESH-LICENSE.txt')
fs.writeFileSync('docs/.nojekyll','')

