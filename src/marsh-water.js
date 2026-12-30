import * as T from 'three'
import {lakeMirror} from './ice-light.js'
import {rippleField} from './marsh-water-field.js'
import {waterShader} from './marsh-water-shader.js'

// HFS01_Swamp, BP_InteractiveWater components 548–551. The four plane128
// cards overlap. Use their union, preserving every footprint corner and
// the matching vertices on both sides of each seam. Drawing overlapping
// transparent cards twice leaves a dark stripe through the back channel.
function wetland(){
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute([
  -78.44168,0,-71.47167,-106.03373,.168496,-72.9526,-81.74696,0,-57.32618,
  -56.90116,0,-66.43845,-54.86103,0,-69.60925,-99.19326,.168496,-98.13317,
  -103.00652,.168496,-100.58667,-116.46733,.168496,-79.66571,-74.65042,.168496,-188.4782,
  -326.21092,.168496,-256.81633,-389.34859,.168496,-24.39933,-137.78808,.168496,43.9388,
  -68.32184,0,-48.68829,-102.16378,0,30.05102,-24.33531,0,48.23666,-15.22015,0,27.248,
  16.64126,0,41.08508,10.04643,0,56.2704,32.52891,0,61.52373,56.25101,0,-39.99897,
  -6.01233,.03736,93.24748,-37.87374,.03736,79.41039
 ],3))
 geometry.setIndex([
  0,1,2,0,3,4,1,0,5,0,4,5,5,6,7,7,1,5,6,5,8,7,9,10,7,11,1,9,6,8,11,7,10,6,9,7,
  0,12,3,12,0,2,12,2,13,13,14,15,16,17,18,15,19,3,15,12,13,19,16,18,12,15,3,19,15,16,
  15,17,16,17,15,14,20,14,21,14,20,17
 ])
 geometry.computeBoundingSphere()
 return geometry
}
// Classify the original centimetre height cells before bilinear filtering.
// Comparing a filtered 25 m cliff against 12 cm water gives hard square
// shadows. The level surface lets us resolve 2x2 coverage once at load.
function waterVisibility(terrain){
 const {width,height,data}=terrain.image
 const heights=new Uint16Array(data.buffer,data.byteOffset,width*height)
 const visibility=new Uint8Array(width*height/4)
 const sample=i=>Math.max(0,Math.min(32,44-heights[i]))
 let k=0
 for(let y=0;y<height;y+=2)for(let i=y*width;i<(y+1)*width;i+=2){
  visibility[k++]=Math.round((sample(i)+sample(i+1)+sample(i+width)+sample(i+width+1))*(255/128))
 }
 const tex=new T.DataTexture(visibility,width/2,height/2,T.RedFormat)
 tex.magFilter=tex.minFilter=T.LinearFilter
 tex.needsUpdate=true
 return tex
}
export function marshWater(s,group,lights,images,ground){
 const flux=images.fluxWave?.isTexture&&images.fluxNoise?.isTexture
 if(!flux&&!images.wave?.isTexture)throw Error('Missing water wave profiles')
 for(const id of ['floaters','velocity','caustic','bottom','bottomNormal','grain','probe']){
  if(!images[id]?.isTexture)throw Error('Missing water texture '+id)
 }
 const mirror=lakeMirror(s),flow=rippleField(ground)
 const visibility=waterVisibility(lights.uniforms.texTerrain.value)
 // At the level water plane (+Z in UE), only SH basis functions
 // 0, 2 and 6 are nonzero. They use the same source as the bank.
 const sh=images.lighting?.sh
 const up=sh?new T.Vector3(...[0,1,2].map(i=>.282094792*sh[0][i]+.325735008*sh[2][i]+.157695782*sh[6][i])):new T.Vector3(1,1,1)
 const uniforms={
  fluxState:{value:flux?(images.fluxFlow?.isTexture?1:0):-1},
  texFluxFlow:{value:images.fluxFlow||images.velocity},texFluxNoise:{value:images.fluxNoise||images.velocity},
  upIrradiance:{value:up},
  texProbe:{value:images.probe},probeWeight:{value:.3},
  texIbl:{value:images.ibl||images.probe},iblIntensity:{value:images.ibl?.isTexture ? 40 : 0},
  texBottom:{value:images.bottom},texBottomNormal:{value:images.bottomNormal},texGrain:{value:images.grain},
  ...lights.uniforms,...s.illumination.contacts,...s.illumination.casters,...flow.uniforms,
  texWaterSun:{value:visibility},seconds:{value:0},texWave:{value:flux?images.fluxWave:images.wave},texFloaters:{value:images.floaters},
  texVelocity:{value:images.velocity},texCaustic:{value:images.caustic},texMirror:{value:mirror.rt.texture}
 }
 const {vertexShader,fragmentShader,pair}=waterShader
 const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:true})
 mat.icePass=pair
 mat.name='Marsh surface'
 const mesh=new T.Mesh(wetland(),mat)
 mesh.name='Water'
 mesh.renderOrder=-40
 mesh.matrixAutoUpdate=false
 group.add(mesh)
 // The original low spray discs share the same current and mirror. An
 // optics consumer must stay off reflection layer 4 to avoid a feedback loop.
 const {texMirror,texFluxFlow,texWave,texFluxNoise,fluxState,seconds}=uniforms
 return {
  optics:{texMirror,texFluxFlow,texWave,texFluxNoise,fluxState,seconds},
  reflect(c,vegetation){
   uniforms.seconds.value=c?.time??s.dome?.material.uniforms.t.value??0
   flow.update(c)
   mirror.reflect(vegetation)
  },
  dispose(){
   mesh.removeFromParent()
   mesh.geometry.dispose()
   mat.dispose()
   flow.dispose()
   visibility.dispose()
   mirror.rt.dispose()
  }
 }
}
