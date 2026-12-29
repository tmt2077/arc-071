// Run from the repository with its pinned esbuild dependency installed.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {createRequire} from 'node:module';
const dir=path.dirname(fileURLToPath(import.meta.url));
const base=path.join(dir,'../docs/waters');
const local=createRequire(process.env.ARC_BUILD_PACKAGE||import.meta.url);
const {build}=local('esbuild');
const content=f=>fs.readFileSync(path.join(dir,f),'utf8');
const compile=async(entry)=>{const result=await build({
  entryPoints:[path.join(dir,entry)],bundle:true,write:false,minify:true,format:'iife',
  target:'es2022',charset:'utf8',legalComments:'inline',loader:{'.wgsl':'text'}
});return result.outputFiles[0].text};
const lakeProgram=(await compile('lake/main.js')).replaceAll('</script','<\\/script');
const lake=content('lake/index.html')
  .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+content('lake/style.css')+'</style>')
  .replace('<script type="module" src="./main.js"></script>',()=>'<script>'+lakeProgram+'<\/script>');
const sourceDir=path.join(dir,'src');
async function ship(){
  const compiled=await compile('src/main.js');
  const html=content('src/index.html');
  const head=html.slice(0,html.indexOf('<link rel="stylesheet"'));
  const body=html.slice(html.indexOf('<svg xmlns='),html.indexOf('<script type="module"'));
  const payload=gzipSync(JSON.stringify([content('src/style.css'),body,compiled]),{level:9}).toString('base64');
  const unpack='(async()=>{const bytes=Uint8Array.from(atob("'+payload+'"),c=>c.charCodeAt(0));const bundle=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();const [css,markup,code]=JSON.parse(bundle);const style=document.createElement("style");style.textContent=css;document.head.append(style);document.body.innerHTML=markup;const s=document.createElement("script");s.textContent=code;document.body.append(s)})().catch(()=>{document.body.textContent="请使用支持 WebGPU 的新版 Chrome 或 Edge。"})';
  const page=head+'<!--\n'+content('src/gl-matrix-LICENSE.txt')+'\n--><style>body{background:#102419;color:#fffef7}</style></head><body data-scene="falls" class="waiting"><noscript>请启用 JavaScript</noscript><script>'+unpack+'</script></body></html>';
  const n=Buffer.byteLength(page);
  if(n>96500)throw Error('Page is over its resource budget. '+n);
  fs.mkdirSync(base,{recursive:true});
  fs.writeFileSync(path.join(base,'index.html'),page);
  console.log('Packed',n,'bytes in one page');
}
if(fs.existsSync(path.join(sourceDir,'lake-document.js')))throw Error('Remove the temporary lake-document.js before building.');
try{
  fs.writeFileSync(path.join(sourceDir,'lake-document.js'),'export default '+JSON.stringify(lake));
  await ship();
}finally{
  if(fs.existsSync(path.join(sourceDir,'lake-document.js')))fs.unlinkSync(path.join(sourceDir,'lake-document.js'));
}
