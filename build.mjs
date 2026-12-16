import fs from 'node:fs'
import {build} from 'esbuild'
const debug=process.argv.includes('--test')
const decoder=await build({entryPoints:['src/decode.js'],bundle:true,minify:true,target:'es2022',write:false,format:'iife',legalComments:'inline'})
const result=await build({entryPoints:['src/main.js'],loader:{'.wasm':'binary'},bundle:true,minify:true,target:'es2022',write:false,format:'iife',legalComments:'inline',define:{__DECODER__:JSON.stringify(decoder.outputFiles[0].text),__TEST__:debug?'true':'false'}})
const html=fs.readFileSync('src/index.html','utf8')
 .replace('/*STYLE*/',()=>fs.readFileSync('src/style.css','utf8'))
 .replace('/*APP*/',()=>result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
fs.mkdirSync('docs',{recursive:true})
fs.writeFileSync('docs/'+(debug?'test.html':'index.html'),html)
fs.copyFileSync('node_modules/three/LICENSE','docs/THREE-LICENSE.txt')
fs.copyFileSync('node_modules/meshoptimizer/LICENSE.md','docs/MESH-LICENSE.txt')
fs.writeFileSync('docs/.nojekyll','')

