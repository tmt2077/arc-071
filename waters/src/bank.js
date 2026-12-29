// Only the encrypted ranges are cached. The URL fragment stays on this device.
import catalog from './catalog.json';
const root=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)?'./assets/':'https://raw.githubusercontent.com/tmt2077/arc-071/main/waters/assets/';
const nextMirror='https://api.github.com/repos/tmt2077/arc-071/contents/waters/assets/';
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
  let reason;
  for(let attempt=cached?-1:0;attempt<3;attempt++){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),attempt===0?18000:33000);
    try{
      const response=attempt<0?cached:await fetch(attempt===1&&root.startsWith('https')?nextMirror+file:url,{
        headers:attempt===1?{Accept:'application/vnd.github.raw+json'}:{},
        credentials:'omit',referrerPolicy:'no-referrer',cache:attempt?'reload':'default',signal:controller.signal
      });
      if(!response.ok)throw Error('HTTP '+response.status);
      let data;
      if(response.body&&attempt>=0){
        const reader=response.body.getReader(),out=new Uint8Array(n);let offset=0;
        for(;;){
          const {done,value}=await reader.read();if(done)break;
          out.set(value,offset);offset+=value.length;track(id,offset);
        }
        if(offset!==n)throw Error('不完整的数据');
        data=out.buffer;
      }else data=await response.arrayBuffer();
      if(data.byteLength!==n)throw Error('文件大小不匹配');
      const decoded=await consume(data,id);
      if(attempt>=0)cache?.put(url,new Response(data)).catch(()=>{});
      track(id,n);
      return decoded;
    }catch(e){
      reason=e;
      if(e.name==='OperationError')throw Error('审阅链接与场景不匹配，请重新打开完整链接。');
      if(attempt<0)await cache.delete(url).catch(()=>{});
    }finally{clearTimeout(timer)}
  }
  throw Error('场景资源下载中断，请检查网络后重试。'+(reason?.message||''));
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
