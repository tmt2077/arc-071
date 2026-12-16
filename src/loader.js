import * as T from 'three'
import groups from './records.json'

export const $=id=>document.getElementById(id)
export const clamp=(n,l=0,h=1)=>Math.max(l,Math.min(n,h))
export const mix=(x,y,w)=>x+(y-x)*w
export const smooth=(x,a,b)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
export const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const view=p=>v(p.y,p.z,-p.x)
export const local=p=>v(-p.z,p.x,p.y)
export const forward=a=>v(Math.cos(a),Math.sin(a),0)
export const angle=a=>Math.atan2(Math.sin(a),Math.cos(a))
export const rad=Math.PI/180
export const damp=(speed,dt)=>1-Math.exp(-speed*dt)
export const half=arr=>Float32Array.from(arr,x=>T.DataUtils.fromHalfFloat(x))
export const all=new Map()
class Bank{
 constructor(buf){
  let n=new DataView(buf).getUint32(0,true)
  this.o=4+n;this.buf=buf;this.data=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n)))
 }
 get([a,b],type=Uint8Array){return new type(this.buf,this.o+a,b/type.BYTES_PER_ELEMENT)}
 async image(ref){
  return await createImageBitmap(new Blob([this.get(ref)],{type:'image/webp'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'})
 }
 async tex(ref,c=false){
  if(!ref)return null
  let t=new T.Texture(await this.image(ref))
  if(c)t.colorSpace=T.SRGBColorSpace
  t.wrapS=t.wrapT=T.RepeatWrapping;t.flipY=false;t.anisotropy=4;t.needsUpdate=true
  return t
 }
}
export async function queue(items,count,act){
 let i=0
 await Promise.all(Array.from({length:count},async()=>{while(i<items.length){let j=i++;await act(items[j],j)}}))
}
export async function load(token,status){
 if(!crypto.subtle)throw Error('请使用安全的 HTTPS 页面或离线包')
 if(!/^[\w-]{43}$/.test(token))throw Error('请打开完整的审阅链接')
 let key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(token.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0)),'AES-GCM',false,['decrypt'])
 let arr=Object.values(groups).flat(),total=arr.reduce((a,b)=>a+b[1],0),loaded={},parts={}
 const progress=()=>status(.78*Object.values(loaded).reduce((a,b)=>a+b,0)/total,'载入场景')
 async function fetchOne([id,n,revision]){
  let raw
  if(window.__archive){
   let enc=window.__archive[id];raw=Uint8Array.fromBase64?Uint8Array.fromBase64(enc):Uint8Array.from(atob(enc),c=>c.charCodeAt(0));delete window.__archive[id]
  }else{
   for(let attempt=0;attempt<3;attempt++){
    try{
     const res=await fetch('data/'+id+'.bin?v='+revision,{signal:AbortSignal.timeout(120000)})
     if(!res.ok)throw Error('HTTP '+res.status)
     const stream=res.body.getReader();raw=new Uint8Array(n);let offset=0
     while(true){let {done,value}=await stream.read();if(done)break;raw.set(value,offset);offset+=value.length;loaded[id]=offset;progress()}
     if(offset!==n)throw Error('传输不完整')
     break
    }catch(e){if(attempt===2)throw Error('资源载入失败，请检查网络后重试');await new Promise(r=>setTimeout(r,700*(attempt+1)))}
   }
  }
  try{
   parts[id]=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.subarray(0,12),additionalData:new TextEncoder().encode(id)},key,raw.subarray(12))
  }catch{throw Error('无法解锁，请核对审阅链接。')}
  loaded[id]=n;progress()
 }
 await fetchOne(arr[0]);await queue(arr.slice(1),4,fetchOne)
 let j=0
 for(let [k,list] of Object.entries(groups)){
  const z=new Blob(list.map(([id])=>parts[id])).stream().pipeThrough(new DecompressionStream('gzip'))
  all.set(k,new Bank(await new Response(z).arrayBuffer()))
  for(let [id] of list)delete parts[id]
  status(.78+.07*++j/Object.keys(groups).length,'正在还原光影')
 }
 return key
}
export function geometry(b,o,skin=false){
 const g=new T.BufferGeometry(),q=b.get(o.p,Uint16Array)
 const pos=Float32Array.from(q,(n,i)=>o.low[i%3]+o.size[i%3]*(n/65535))
 g.setAttribute('position',new T.BufferAttribute(pos,3))
 g.setAttribute('normal',new T.BufferAttribute(b.get(o.n,Int8Array),3,true))
 g.setAttribute('uv',new T.BufferAttribute(half(b.get(o.uv,Uint16Array)),2))
 if(skin){
  g.setAttribute('extraSkin',new T.BufferAttribute(b.get(o.extra,Uint16Array),4))
  g.setAttribute('skinIndex',new T.BufferAttribute(b.get(o.idx),4))
  g.setAttribute('skinWeight',new T.BufferAttribute(b.get(o.w,Uint16Array),4,true))
 }
 const indices=[]
 for(let [slot,id] of o.parts){
  let prev=0,a=b.get(id,Int32Array)
  g.addGroup(indices.length,a.length,slot)
  for(let k of a){prev+=k;indices.push(prev)}
 }
 g.setIndex(indices);g.computeBoundingSphere()
 return g
}

