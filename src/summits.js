import * as T from 'three'
import {all,queue} from './loader.js'
import {groundAir,polarAir} from './air.js'

// Each sheet is fixed in surveyed coordinates. The shallow grid stores the
// larger ridges, the coverage channel stores their full-resolution outline.
export async function summits(s){
 const bank=all.get('o'),{passes,ranges}=bank.data
 const cards=[]
 const dir=s.dome.material.uniforms.dir,t=s.dome.material.uniforms.t
 await queue(passes,5,async ([picture,points,indices,part,origin],i)=>{
  const g=new T.BufferGeometry(),b=new T.InterleavedBuffer(bank.get(points,Float32Array),5)
  g.setAttribute('position',new T.InterleavedBufferAttribute(b,3,0))
  g.setAttribute('uv',new T.InterleavedBufferAttribute(b,2,3))
  g.setIndex(new T.BufferAttribute(bank.get(indices,Uint16Array),1))
  g.computeBoundingSphere()
  const tile=await bank.tex(picture)
  tile.wrapS=tile.wrapT=T.ClampToEdgeWrapping
  const m=new T.ShaderMaterial({
   uniforms:{tile:{value:tile},airSeconds:t,airSun:dir},
   side:T.DoubleSide,depthWrite:true,alphaToCoverage:true,
   vertexShader:`
   varying vec2 st; varying vec3 worldSample,vViewPosition;
   void main(){
    st=uv;worldSample=(modelMatrix*vec4(position,1.)).xyz;
    vec4 mv=viewMatrix*vec4(worldSample,1.);
    vViewPosition=-mv.xyz;
    gl_Position=projectionMatrix*mv;
   }`,
   fragmentShader:`
   varying vec2 st; varying vec3 worldSample,vViewPosition;
   uniform sampler2D tile;uniform float airSeconds;uniform vec3 airSun;
   ${polarAir}
   void main(){
    vec4 sampleRange=texture2D(tile,st);
    if(sampleRange.a<.34)discard;
    gl_FragColor=vec4(sampleRange.rgb*sampleRange.rgb/.62,smoothstep(.34,.68,sampleRange.a));
    ${groundAir}
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
  })
  const mesh=new T.Mesh(g,m)
  mesh.matrixAutoUpdate=false;mesh.renderOrder=17
  s.world.add(mesh)
  cards[i]={mesh,part,origin,bound:0}
 })
 s.summits={cards,byPart:new Set(ranges)}
}
