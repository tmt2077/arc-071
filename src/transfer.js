// Reassemble GPU blocks without re-encoding endpoints, indices or mipmaps.
export function undoBlocks(bytes,codec,mode){
 if(!mode)return
 const widths=(mode&3)===1?Array(codec===1?8:16).fill(1):
  (mode&3)===2?({1:[2,2,4],3:[1,1,6,2,2,4],5:[1,1,6,1,1,6]})[codec]:
  (mode&3)===3?({1:[4,4],3:[2,6,4,4],5:[2,6,2,6]})[codec]:
   ({1:[1,1,1,1,4],3:[1,1,6,1,1,1,1,4],5:[1,1,6,1,1,6]})[codec]
 const stride=codec===1?8:16,n=bytes.length/stride
 if(!widths||!Number.isInteger(n))throw Error('贴图块尺寸异常')
 let offset=0,source=bytes.slice()
 for(const w of widths){
  for(let k=0;k<w;k++){
   for(let j=k+offset*n,a=offset+k;a<bytes.length;a+=stride,j+=w)bytes[a]=source[j]
  }
  offset+=w
 }
 if(mode>=4){
  if(codec!==1)for(let a=1;a<bytes.length;a+=codec===5?8:16)bytes[a]+=bytes[a-1]
  if(codec!==5){
   const u=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2)
   for(let a=codec===1?1:5;a<u.length;a+=stride/2)u[a]+=u[a-1]
  }
 }
}
export async function rebuild(bank){
 const info=bank.data
 if(info.shuffle){
  for(let i=0;i<info.t.length;i++){
   const [n,codec,ref]=info.t[i]
   if(n!=='ref'&&info.shuffle[i])undoBlocks(bank.get(ref),codec,info.shuffle[i])
  }
 }
 if(info.lossless){
  // Decode at the source rate. Mixing and device-rate conversion are shared
  // by the browser and desktop backends, including the first line of dialogue.
  const ctx=new OfflineAudioContext(2,1,48000)
  const compressed=bank.get(info.lossless).slice()
  const b=await ctx.decodeAudioData(compressed.buffer)
  if(b.sampleRate!==48000||b.length!==info.frames||b.numberOfChannels!==2)throw Error('音轨长度不符')
  const left=b.getChannelData(0),right=b.getChannelData(1)
  const header=bank.get(info.toc),pcm=new Uint8Array(header.length+4*b.length)
  pcm.set(header)
  const samples=new Int16Array(pcm.buffer,header.length)
  // Some audio stacks normalize positive s16 by 32767 and nonpositive
  // samples by 32768. Only accept an exact reconstruction of the source.
  let match=false
  for(const [minus,plus] of [[32768,32768],[32768,32767],[32767,32767]]){
   for(let i=0;i<b.length;i++){
    const l=left[i],r=right[i]
    samples[2*i]=Math.round((l<=0?minus:plus)*l)
    samples[2*i+1]=Math.round((r<=0?minus:plus)*r)
   }
   const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',pcm))
   if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')===info.sum){match=true;break}
  }
  if(!match)throw Error('音轨校验失败')
  bank.o=0;bank.buf=pcm.buffer;bank.data={pcm:[0,pcm.length]}
 }
 return bank
}
