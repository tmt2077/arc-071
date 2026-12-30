import fs from 'node:fs'
import zlib from 'node:zlib'
import assert from 'node:assert/strict'
import {createHash,randomBytes,createCipheriv} from 'node:crypto'
import {obtain} from './src/sealed.js'

// Bake a small first-visit mip directly from the sealed combat material bank.
// Use a new unused record ID for each bake. Never change the original bank.
const [mode,secret,id]=process.argv.slice(2)
if(!secret||!['--bake','--verify'].includes(mode))throw Error('Use --verify KEY_FILE or --bake KEY_FILE rvmmNN')
const bytes=fs.readFileSync(secret)
const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
const sha=data=>createHash('sha256').update(data).digest('hex')
const file=id=>'docs/data/'+id+'.bin'
const catalog='src/skill-lod.json'
const rows=JSON.parse(fs.readFileSync('src/records.json')).mm
const stamp=rows.map(t=>t[2]).join(':')
async function read(row){
 const data=fs.readFileSync(file(row[0]))
 assert.equal(data.length,row[1])
 assert.equal(sha(data).slice(0,12),row[2])
 return Buffer.from(await obtain(row,key,'',data.toString('base64')))
}
const raw=zlib.zstdDecompressSync(Buffer.concat(await Promise.all(rows.map(read))))
const begin=raw.readUInt32LE()+4
const meta=JSON.parse(raw.subarray(4,begin))
assert.deepEqual(Object.keys(meta),['matpack74'])
const pack=meta.matpack74
assert.equal(pack.version,74)
const get=([offset,n])=>raw.subarray(begin+offset,begin+offset+n)
let offset=0
const blocks=[],known=new Map(),sources=new Map()
function add(block){
 const pos=offset
 const pad=(4-block.length%4)%4
 blocks.push(block,Buffer.alloc(pad))
 offset+=block.length+pad
 return [pos,block.length]
}
pack.fork=add(get(pack.fork))
let reduced=0
for(const texture of pack.textures){
 let [w,h]=texture.size,src=get(texture.range)
 const channels=texture.channels.length
 assert.equal(src.length,w*h*channels)
 const initial=w
 // The axe distortion field is also sampled on the CPU. Keep it exact.
 while(texture.name!=='T_Noise63'&&Math.max(w,h)>256&&w%2===0&&h%2===0){
  const out=Buffer.alloc(w*h*channels/4)
  const row=w*channels
  for(let y=0,b=0;y<h;y+=2)for(let x=0;x<w;x+=2){
   let a=y*row+x*channels
   for(let c=0;c<channels;c++,a++)out[b++]=(src[a]+src[a+channels]+src[a+row]+src[a+row+channels]+2)>>2
  }
  w/=2;h/=2;src=out
 }
 const hash=sha(src)
 // A shared preview may only promote to the same complete texture.
 const identity=[texture.size,texture.channels,sha(get(texture.range))].join(':')
 if(sources.has(hash))assert.equal(sources.get(hash),identity,'Preview would alias distinct originals')
 sources.set(hash,identity)
 if(initial!==w)reduced++
 if(!known.has(hash))known.set(hash,add(src))
 texture.range=known.get(hash)
 texture.size=[w,h];texture.sha256=hash
}
pack.preview=true
const json=Buffer.from(JSON.stringify(meta))
const header=Buffer.alloc(4+Math.ceil(json.length/4)*4,32)
header.writeUInt32LE(header.length-4)
json.copy(header,4)
const lod=Buffer.concat([header,...blocks])
if(mode==='--bake'){
 assert.match(id,/^rvmm[0-9]{2}$/)
 assert.ok(!fs.existsSync(file(id))&&!fs.existsSync(catalog),'Choose a new record and preserve prior releases')
 const zipped=zlib.zstdCompressSync(lod,{params:{[zlib.constants.ZSTD_c_compressionLevel]:15}})
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',bytes,iv)
 cipher.setAAD(Buffer.from(id))
 const sealed=Buffer.concat([iv,cipher.update(zipped),cipher.final(),cipher.getAuthTag()])
 const record=[id,sealed.length,sha(sealed).slice(0,12)]
 fs.writeFileSync(file(id),sealed,{flag:'wx'})
 fs.writeFileSync(catalog,JSON.stringify({stamp,record})+'\n',{flag:'wx'})
}
const manifest=JSON.parse(fs.readFileSync(catalog))
assert.equal(manifest.stamp,stamp)
const check=zlib.zstdDecompressSync(await read(manifest.record))
assert.ok(lod.equals(check),'Different preview pixels or metadata')
console.log('Skill masks:',pack.textures.length,'reduced:',reduced,'first:',manifest.record[1],'full:',rows.reduce((a,t)=>a+t[1],0))
