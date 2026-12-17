// Decode a complete opaque page off the presentation thread. The fallback
// preserves alpha and colour-space handling on browsers without worker canvas.
let canvas,ctx
self.onmessage=async({data:{id,source,options}})=>{
 let bitmap
 try{
  bitmap=await createImageBitmap(source,options)
  const w=bitmap.width,h=bitmap.height
  if(!canvas){
   canvas=new OffscreenCanvas(w,h)
   ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  }
  if(canvas.width!==w)canvas.width=w
  if(canvas.height!==h)canvas.height=h
  ctx.drawImage(bitmap,0,0)
  const data=ctx.getImageData(0,0,w,h).data
  postMessage({id,width:w,height:h,data},[data.buffer])
  if(w*h>4194304){canvas.width=canvas.height=1}
 }catch{postMessage({id})}
 finally{bitmap?.close()}
}
