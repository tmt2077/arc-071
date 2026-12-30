import fs from 'node:fs'
import * as zlib from 'node:zlib'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {fingerprint} from './src/family.js'
import {nextContact} from './src/cadence.js'
function sustained(length, hz, offset, fp) {
 let t=0, due=fp(.2), count=0
 for(let i=0;t<length;i++){
  const before=t
  const dt=i===0 ? (offset||1)/hz : 1/hz
  t=fp(t+dt)
  if(t<length && t>=due){
   count++
   due=fp(nextContact(due,before,t))
  }
 }
 return count
}
for(const period of [60,72,75,80,90,96,99,100,108,120,144,165,240]){
 for(const offset of [0,.1,.32,.6,.84,.95]){
  for(const fp of [Math.fround,Number]){
   assert.equal(sustained(1.9333332,period,offset,fp),6)
   assert.equal(sustained(2,period,offset,fp),7)
  }
 }
}
assert.ok(Math.abs(nextContact(.492,.76,.77)-1.062)<1e-7)
const read=name=>JSON.parse(fs.readFileSync(name,'utf8'))
const groups=read('src/records.json'),tiles=read('src/levels.json')
const mip=read('src/skill-lod.json')
assert.equal(mip.stamp,groups.mm.map(row=>row[2]).join(':'))
assert.ok(mip.record[1]<groups.mm.reduce((n,row)=>n+row[1],0))
const blocks=new Map()
for(const a of [mip.record,...Object.values(groups).flat(),...Object.values(tiles).flatMap(v=>v.slice(1,3)).filter(Boolean)]){
 const [code,len,hash]=a
 assert.match(code,/^(?:[rhm][0-9]{4}|rv(?:mm|[csu])[0-9]{2}|lv(?:6[3-8]a|78s)|dp[0-9][0-9][a-z])$/)
 if(blocks.has(code)){assert.deepEqual(blocks.get(code),a);continue}
 blocks.set(code,a)
 const bytes=fs.readFileSync('docs/data/'+code+'.bin')
 assert.equal(bytes.length,len,code)
 assert.ok(createHash('sha256').update(bytes).digest('hex').startsWith(hash),code)
}
assert.equal(fs.readdirSync('docs/data').length,blocks.size)
const home=fs.readFileSync('docs/index.html','utf8')
assert.ok(home.includes(mip.record[2])&&home.includes(mip.stamp))
const marsh=read('src/marsh-list.json')
assert.match(marsh.signature,/^[0-9a-f]{64}$/)
assert.ok(marsh.bytes>0&&marsh.chunks.length>0)
assert.equal(new Set(marsh.chunks.map(a=>a[0])).size,marsh.chunks.length)
for(const [id,size,prefix] of marsh.chunks){
 assert.match(id,/^[0-9a-f]{12}$/)
 const part=fs.readFileSync('marsh/'+id+'.bin')
 assert.equal(part.length,size,id)
 assert.equal(createHash('sha256').update(part).digest('hex').slice(0,12),prefix,id)
 assert.ok(home.includes(id)&&home.includes(prefix))
}
for(const mark of ['toMarsh','secondScene'])assert.ok(home.includes('id="'+mark+'"'),mark)
assert.ok(home.includes(marsh.signature))
console.log('Verified marsh files',marsh.chunks.length)
const forest=read('src/marsh-stand.json')
assert.equal(forest.source,marsh.signature)
assert.ok(home.includes(forest.signature)&&forest.count>0)
{
 const [id,size,prefix]=forest.record
 assert.match(id,/^[0-9a-f]{12}$/)
 const bytes=fs.readFileSync('marsh/'+id+'.bin')
 assert.equal(bytes.length,size)
 assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,12),prefix)
 assert.ok(home.includes(id)&&home.includes(prefix))
}
await import('./check-stand.mjs')
const lake=read('src/ice-list.json')
assert.match(lake.signature,/^[0-9a-f]{64}$/)
assert.ok(lake.bytes>0&&lake.chunks.length>0)
assert.equal(lake.alpine.length,1)
assert.equal(lake.shore.length,1)
assert.match(lake.shoreHash,/^[0-9a-f]{64}$/)
const lakeFiles=lake.chunks.concat(lake.alpine,lake.shore)
assert.equal(new Set(lakeFiles.map(a=>a[0])).size,lakeFiles.length)
for(const [id,size,prefix] of lakeFiles){
 assert.match(id,/^ice[0-9a-f]{16}$/)
 assert.match(prefix,/^[0-9a-f]{12}$/)
 const bytes=fs.readFileSync('ice/'+id+'.bin')
 assert.equal(bytes.length,size,id)
 assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,12),prefix,id)
 assert.ok(home.includes(id)&&home.includes(prefix))
}
for(const mark of ['toLake','toHall','switchScene','travelRetry'])assert.ok(home.includes('id="'+mark+'"'),mark)
for(const mark of ['id="begin"','webgl2','webgpu','createRenderPipelineAsync','beginComputePass','id="compare"','id="engine"','id="pixelCap"'])assert.ok(home.includes(mark),mark)
const moves=read('src/destined-list.json')
for(const [id,size,prefix] of Object.values(moves)){
 assert.match(id,/^t224\/(index|p0|fx|atlas)$/)
 assert.match(prefix,/^[0-9a-f]{12}$/)
 const part=fs.readFileSync('destined/'+prefix+'.bin')
 assert.equal(part.length,size,id)
 assert.equal(createHash('sha256').update(part).digest('hex').slice(0,12),prefix)
 assert.ok(home.includes(prefix))
}
for(const id of ['styleYang224','styleDest224','changeStyle224','browse224'])assert.ok(home.includes('id="'+id+'"'),id)
assert.ok(home.includes('library224')&&home.includes('arc-071.motion-style'))
const avatar=read('src/avatar-list.json')
const person=[...avatar.shape,...avatar.texture,avatar.start,avatar.lookup]
assert.ok(avatar.shape.length&&avatar.texture.length)
assert.equal(new Set(person.map(row=>row[0])).size,person.length)
for(const [id,size,prefix] of person){
 assert.match(id,/^w225\/(model\d+|cloth\d+|pose0|index)$/)
 assert.match(prefix,/^[0-9a-f]{12}$/)
 const data=fs.readFileSync('avatar/'+prefix+'.bin')
 assert.equal(data.length,size,id)
 assert.equal(createHash('sha256').update(data).digest('hex').slice(0,12),prefix,id)
 assert.ok(home.includes(prefix),id)
}
for(const id of ['heroYang','heroDest','changeHero'])assert.ok(home.includes('id="'+id+'"'),id)
assert.ok(home.includes('arc-071.avatar'))
const warm=read('src/warm.json')
assert.ok(warm.layouts.length===warm.signatures.length)
assert.ok(warm.streams.main.length>80&&warm.streams.alt.length>80)
for(const i of [...warm.streams.main,...warm.streams.alt])assert.ok(warm.rows[i]?.length===20)
if(zlib.zstdDecompressSync){
 const programs=JSON.parse(zlib.zstdDecompressSync(Buffer.from(read('src/pipeline.json').z,'base64')))
 // Text changes inside GLSL templates, including whitespace, change the baked WebGPU key.
 const lens=fs.readFileSync('src/lens.js','utf8').replaceAll('\r\n','\n')
 const pass=Array.from(lens.matchAll(/fragmentShader:\s*`([^`]+)`/g),m=>m[1]).filter(s=>s.includes('uniform int passId;')&&s.includes('mist167'))
 assert.equal(pass.length,1,'expected one compositing shader')
 const signature=fingerprint(pass[0])
 for(const suffix of ['40','g']){
  const entry=programs.keys['Shader-gwe8-0-ztntfp-1tf4o4o-'+signature+'-'+suffix]
  assert.ok(entry && programs.sources[entry[1]]?.textures.some(t=>t[1]==='mist167'),'missing WebGPU compositor '+signature+'-'+suffix)
 }
 assert.ok(home.includes(read('src/pipeline.json').z),'entry and shader bank are from different builds')
 for(const [v,f,sig] of warm.rows){
  assert.ok(programs.sources[v].code.includes('@vertex'))
  assert.ok(programs.sources[f].code.includes('@fragment'))
  assert.ok(warm.layouts[sig]&&warm.layouts[sig].length<=8)
 }
}
assert.ok(!home.includes('/*APP*/')&&!home.includes('window.review')&&!home.includes('/*STYLE*/'))
assert.ok(!/#[a-zA-Z0-9_-]{43}(?:["'<>]|\s)/.test(home))
assert.ok(fs.existsSync('docs/.nojekyll'))
console.log(blocks.size,'base files and',lakeFiles.length,'lake files verified')
