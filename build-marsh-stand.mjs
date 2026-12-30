// Bake two index-only LODs for the existing, sealed marsh. All attributes,
// slot numbers, instance transforms and full-detail indices stay in that bank.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash,createCipheriv,randomBytes} from 'node:crypto'
import {zstdCompressSync,zstdDecompressSync,constants} from 'node:zlib'
import {MeshoptSimplifier as M} from 'meshoptimizer'
import {Box3,Triangle,Vector3} from 'three'
import assert from 'node:assert/strict'
import {obtain} from './src/sealed.js'

const [action,auth]=process.argv.slice(2)
assert.ok(auth&&['--bake','--verify','--measure'].includes(action),'Use --measure, --bake or --verify followed by a local key file')
const key=readFileSync(auth)
const reader=await crypto.subtle.importKey('raw',key,'AES-GCM',false,['decrypt'])
const hash=b=>createHash('sha256').update(b).digest('hex')
const source=JSON.parse(readFileSync('src/marsh-list.json'))
const catalog='src/marsh-stand.json'
async function read(row){
 const b=readFileSync('marsh/'+row[0]+'.bin')
 assert.equal(b.length,row[1])
 assert.equal(hash(b).slice(0,12),row[2])
 return Buffer.from(await obtain(row,reader,'',b.toString('base64')))
}
const raw=zstdDecompressSync(Buffer.concat(await Promise.all(source.chunks.map(read))))
assert.equal(hash(raw),source.signature)
const size=raw.readUInt32LE(),base=4+Math.ceil(size/4)*4
const map=JSON.parse(raw.subarray(4,4+size))
const array=([start,len],Type)=>new Type(raw.buffer,raw.byteOffset+base+start,len/Type.BYTES_PER_ELEMENT)
const use=new Map()
for(const [i,,ref,kind]of map.items){
 if(!['plant','grove','canopy'].includes(kind))continue
 const row=use.get(i)||{kind,count:0}
 assert.equal(row.kind,kind)
 row.count+=ref[1]/64
 use.set(i,row)
}

// Deterministic area-weighted samples measured against actual triangles,
// independently in both directions. A missing island cannot get zero error
// simply because the retained vertices are shared with the source mesh.
function surface(positions,index){
 const count=index.length/3
 const triangles=[],ids=[],areas=new Float64Array(count)
 let total=0
 const v=i=>new Vector3().fromArray(positions,3*index[i])
 for(let i=0;i<count;i++){
  const t=new Triangle(v(i*3),v(i*3+1),v(i*3+2))
  total+=t.getArea();areas[i]=total
  triangles.push(t);ids.push(i)
 }
 function split(start,end){
  const box=new Box3()
  for(let j=start;j<end;j++){
   const t=triangles[ids[j]]
   box.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c)
  }
  const node={box,start,end}
  if(end-start>12){
   const d=box.getSize(new Vector3())
   const axis=d.x>=d.z&&d.x>=d.y?'x':d.y>=d.z?'y':'z'
   const mid=(end+start)>>1
   const coord=i=>{const t=triangles[i];return t.a[axis]+t.b[axis]+t.c[axis]}
   const order=ids.slice(start,end).sort((a,b)=>coord(a)-coord(b))
   for(let j=start;j<end;j++)ids[j]=order[j-start]
   node.left=split(start,mid);node.right=split(mid,end)
  }
  return node
 }
 const root=split(0,count),q=new Vector3(),r=new Vector3()
 function nearest(p,node=root,best=Infinity){
  if(node.left){
   const a=node.left,b=node.right
   const l=a.box.clampPoint(p,q).distanceToSquared(p),h=b.box.clampPoint(p,r).distanceToSquared(p)
   if(Math.min(l,h)<best)best=nearest(p,l<h?a:b,best)
   if(Math.max(l,h)<best)best=nearest(p,l<h?b:a,best)
  }else for(let i=node.start;i<node.end;i++){
   const dist=triangles[ids[i]].closestPointToPoint(p,q).distanceToSquared(p)
   if(dist<best)best=dist
  }
  return best
 }
 function sample(other){
  const n=Math.min(1024,Math.max(100,Math.ceil(Math.sqrt(count)*6)))
  const p=new Vector3(),a=[]
  for(let i=0,j=0;i<n;i++){
   while(j<count-1&&areas[j]<total*(i+.5)/n)j++
   const t=triangles[j],u=Math.sqrt(((i+1)*.754877666)%1),v=((i+1)*.569840296)%1
   p.copy(t.a).multiplyScalar(1-u).addScaledVector(t.b,u*(1-v)).addScaledVector(t.c,u*v)
   const dist=other.nearest(p)
   if(Number.isFinite(dist))a.push(Math.sqrt(dist))
  }
  a.sort((a,b)=>a-b)
  return Math.max(a[Math.floor(a.length*.7)],.28*a[Math.floor(a.length*.93)])
 }
 return {nearest,sample}
}
await M.ready
const slices=[],descriptors=[],totals={}
let length=0
for(const [id,{count,kind}]of use){
 const g=map.geo[id],{n}=g,Type=n>65535?Uint32Array:Uint16Array
 const v=array(g.v,Uint16Array),index=array(g.index,Type)
 const p=new Float32Array(n*3),attr=new Float32Array(n*5)
 for(let j=0;j<n;j++){
  for(let a=0;a<3;a++)p[j*3+a]=g.lo[a]+v[j*8+a]*g.size[a]/65535
  for(let a=0;a<2;a++)attr[j*5+a]=g.lo[3+a]+v[j*8+a+3]*g.size[3+a]/65535
  for(let a=0;a<3;a++)attr[j*5+a+2]=(v[j*8+5+a]-32768)/32767
 }
 const span=M.getScale(p,3),tree=kind==='canopy'
 const original=surface(p,index)
 const layers=[]
 const summary=totals[kind]??={models:0,instances:0,triangles:[0,0,0],error:[[],[]]}
 summary.models++;summary.instances+=count;summary.triangles[0]+=index.length*count/3
 for(let l=0;l<2;l++){
  const parts=[],out=new Type(index.length)
  let used=0
  for(const [start,len,slot]of g.parts){
   const ix=index.slice(start,start+len)
   const ratio=tree?[.56,.265][l]:[.56,.26][l]
   const target=3*Math.max(6,Math.round(len/3*ratio))
   let result=ix
   if(len>target){
    const [simple]=M.simplifyWithAttributes(ix,p,3,attr,5,[.015,.015,.012,.012,.012],null,target,
      l===0?.045:.105,['Sparse','Permissive','RegularizeLight'])
    if(simple.length>=3)result=simple
   }
   out.set(result,used);parts.push([used,result.length,slot]);used+=result.length
  }
  assert.ok(used>0&&used%3===0&&used<=index.length)
  const idx=out.subarray(0,used)
  for(const i of idx)assert.ok(i<n)
  const proxy=surface(p,idx)
  // Guard thin alpha-tested edges, even when the underlying flat cards
  // have no geometric error. A coarse tier can never refine its parent.
  const floor=tree?[.004,.010][l]:[.032,.069][l]
  const error=Math.max(span*floor,original.sample(proxy),proxy.sample(original),l?layers[0].error*1.4:0)
  assert.ok(Number.isFinite(error)&&error>=0)
  const buf=Buffer.from(idx.buffer,idx.byteOffset,idx.byteLength)
  const pad=(4-buf.length%4)%4
  layers.push({error:+error.toFixed(6),index:[length,buf.length],parts})
  slices.push(buf,Buffer.alloc(pad));length+=buf.length+pad
  summary.triangles[l+1]+=used*count/3;summary.error[l].push(error)
 }
 descriptors.push([id,layers])
}
for(const [kind,data]of Object.entries(totals)){
 const error=data.error.map(a=>{a.sort((x,y)=>x-y);return [.1,.5,.9].map(i=>+a[Math.floor(i*a.length)].toFixed(4))})
 console.log(kind,{...data,error})
}
const header=Buffer.from(JSON.stringify({source:source.signature,models:descriptors}))
const pad=Buffer.alloc(4+Math.ceil(header.length/4)*4,32)
pad.writeUInt32LE(pad.length-4);header.copy(pad,4)
const payload=Buffer.concat([pad,...slices]),digest=hash(payload)
console.log('LOD bytes',payload.length,'signature',digest.slice(0,12))
if(action==='--measure')process.exit(0)
if(action==='--bake'){
 const zipped=zstdCompressSync(payload,{params:{[constants.ZSTD_c_compressionLevel]:13}})
 if(!existsSync(catalog)||JSON.parse(readFileSync(catalog)).signature!==digest){
  const iv=randomBytes(12),id=iv.toString('hex').slice(0,12)
  const writer=createCipheriv('aes-256-gcm',key,iv)
  writer.setAAD(Buffer.from(id))
  const sealed=Buffer.concat([iv,writer.update(zipped),writer.final(),writer.getAuthTag()])
  writeFileSync('marsh/'+id+'.bin',sealed,{flag:'wx'})
  const record=[id,sealed.length,hash(sealed).slice(0,12)]
  writeFileSync(catalog,JSON.stringify({source:source.signature,signature:digest,bytes:payload.length,count:use.size,record})+'\n')
 }
}
const baked=JSON.parse(readFileSync(catalog))
assert.equal(baked.source,source.signature)
assert.equal(baked.count,descriptors.length)
assert.equal(baked.bytes,payload.length)
assert.equal(baked.signature,digest)
assert.ok(zstdDecompressSync(await read(baked.record)).equals(payload))
console.log('Verified index bank',baked.record)
