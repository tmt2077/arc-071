// Only the encrypted ranges are cached. The URL fragment stays on this device.
import catalog from './catalog.json';
const root=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)?'./assets/':'https://raw.githubusercontent.com/tmt2077/arc-071/main/waters/assets/';
// The same immutable bytes are available in the original GitHub revision.
const release=root.replace('/main/','/55a3c14429555395a0270031d7a3d906fbf9753c/');
const store=globalThis.caches?.open('arc071-waters-v1').catch(()=>null);
const received=new Map(),queue=[];
let capacity=5,secret;
export function keyReady(){
  const id=location.hash.slice(1).trim();
  if(!/^[a-zA-Z0-9_-]{43}$/.test(id))return false;
  const bytes=Uint8Array.from(atob(id.replaceAll('-','+').replaceAll('_','/')+'='),x=>x.charCodeAt(0));
  secret=crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
  return true;
}
function run(){
  while(capacity&&queue.length){
    capacity--;
    const {resolve,reject,job}=queue.shift();
    job().then(resolve,reject).finally(()=>{capacity++;run()});
  }
}
const schedule=(job,urgent)=>new Promise((resolve,reject)=>{
  queue[urgent?'unshift':'push']({resolve,reject,job});
  run();
});
const consume=(data,id)=>secret.then(key=>crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:new TextEncoder().encode(id)},key,data.slice(12)));
async function chunk(name,idx,track){
  const [file,n]=catalog[name][idx],url=root+file,id=name+'/'+idx;
  const cache=await store;
  const cached=await cache?.match(url).catch(()=>null);
  if(cached){
    try{
      const data=await cached.arrayBuffer();
      if(data.byteLength===n){
        const decoded=await consume(data,id);
        track(id,n);return decoded;
      }
    }catch{/* Resolve from the authenticated network copy below. */}
  }
  const controller=new AbortController();
  const {signal}=controller;
  let trigger,retryTimer,retrying=false,finished=false;
  const retry=new Promise(r=>{trigger=r});
  function heartbeat(){
    clearTimeout(retryTimer);
    if(!retrying&&!finished)retryTimer=setTimeout(trigger,4300);
  }
  async function get(path){
    const response=await fetch(path,{credentials:'omit',referrerPolicy:'no-referrer',signal});
    if(!response.ok)throw Error('HTTP '+response.status);
    const reader=response.body.getReader(),out=new Uint8Array(n);let offset=0;
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      out.set(value,offset);offset+=value.length;
      heartbeat();track(id,offset);
    }
    if(offset!==n)throw Error('不完整的数据');
    return {decoded:await consume(out.buffer,id),data:out.buffer};
  }
  // Slow but progressing transfers keep their connection. If the stream goes
  // idle, a second copy can finish without waiting for a long network timeout.
  const stop=setTimeout(()=>controller.abort(),72000);
  heartbeat();
  const first=get(url).catch(e=>{if(e.name!=='OperationError')trigger();else trigger(false);throw e});
  const second=retry.then(go=>{
    if(go===false||finished)throw Error('idle');
    retrying=true;
    return get(release===root?url+'?retry=1':release+file);
  });
  try{
    const {data,decoded}=await Promise.any([first,second]);
    cache?.put(url,new Response(data)).catch(()=>{});
    track(id,n);return decoded;
  }catch(e){
    if(e.errors?.some(x=>x.name==='OperationError'))throw Error('审阅链接与场景不匹配，请重新打开完整链接。');
    throw Error('场景下载中断，请检查网络后重试。');
  }finally{
    finished=true;clearTimeout(stop);clearTimeout(retryTimer);controller.abort();trigger(false);
  }
}
export const sizes=names=>names.reduce((n,name)=>n+catalog[name].reduce((s,x)=>s+x[1],0),0);
export function asset(name,progress=()=>{}){
  if(!Object.hasOwn(catalog,name)||!secret)throw Error('缺少场景访问凭据。');
  const track=(id,n)=>{received.set(id,Math.max(received.get(id)||0,n));progress([...received].filter(([k])=>k.startsWith(name+'/')).reduce((s,a)=>s+a[1],0))};
  return Promise.all(catalog[name].map((_,idx)=>schedule(()=>chunk(name,idx,track),['photo','surroundings','cover'].includes(name)))).then(pieces=>{
    if(pieces.length===1)return pieces[0];
    const out=new Uint8Array(pieces.reduce((s,b)=>s+b.byteLength,0));let offset=0;
    for(const b of pieces){out.set(new Uint8Array(b),offset);offset+=b.byteLength}
    return out.buffer;
  });
}
