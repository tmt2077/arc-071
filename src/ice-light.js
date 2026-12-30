import * as T from 'three'

// Capture the live scene lights once per frame, after the pose and world
// matrices are current. All surface calculations in the lake use metres.
export function lakeLights(s,solid){
 const terrain=new T.DataTexture(new Uint8Array(solid.buffer,solid.byteOffset,solid.byteLength),1441,1701,T.RGFormat)
 terrain.minFilter=terrain.magFilter=T.LinearFilter
 terrain.unpackAlignment=1
 terrain.needsUpdate=true
 const hemi=s.scene.children.find(x=>x.isHemisphereLight)
 const vec=()=>({value:new T.Vector4()})
 const uniforms={sunFlux:vec(),skyFlux:vec(),lampPose:vec(),lampFlux:vec(),texShelter:{value:terrain}}
 const set=(v,light,scale)=>{
  const c=light.color
  v.value.set(c.r,c.g,c.b,Math.max(0,light.intensity)*scale)
 }
 return {
  uniforms,terrain,lamp:null,
  refresh(){
   set(uniforms.sunFlux,s.sun,.228)
   set(uniforms.skyFlux,hemi,.235)
   const l=this.lamp
   if(!l||!l.visible||l.intensity<=0){
    uniforms.lampFlux.value.set(0,0,0,0)
    return
   }
   const m=l.matrixWorld.elements
   uniforms.lampPose.value.set(m[12]*.01,m[13]*.01,m[14]*.01,l.distance*.01)
   set(uniforms.lampFlux,l,.00023)
  }
 }
}

// Keep the image plane parallel to the lake. Reflecting the camera also
// captures objects above and behind the main view, including the actors.
// The capture never draws the ice itself or advances the simulation.
export function lakeMirror(s){
 const r=s.renderer
 const hdr=r.native||r.extensions.has('EXT_color_buffer_float')
 const rt=new T.WebGLRenderTarget(1,1,{
  minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,
  type:hdr?T.HalfFloatType:T.UnsignedByteType
 })
 const mirror=new T.PerspectiveCamera(),size=new T.Vector2()
 const reflect=vegetation=>{
  const {camera,scene,quality}=s
  r.getDrawingBufferSize(size)
  const scale=Math.min([.37,.46,.55][quality],[576,768,960][quality]/Math.max(1,size.x,size.y))
  rt.setSize(Math.max(2,Math.round(size.x*scale)),Math.max(2,Math.round(size.y*scale)))
  mirror.copy(camera,false)
  mirror.position.y=-camera.position.y
  const q=camera.quaternion
  mirror.quaternion.set(-q.x,q.y,-q.z,q.w)
  mirror.layers.set(4)
  mirror.updateMatrix()
  mirror.updateMatrixWorld(true)
  const last=r.getRenderTarget()
  vegetation?.select(mirror,rt)
  try{
   r.setRenderTarget(rt);r.render(scene,mirror)
   vegetation?.capture(mirror,rt)
  }
  finally{r.setRenderTarget(last)}
 }
 return {rt,reflect}
}
