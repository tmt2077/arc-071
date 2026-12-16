import * as T from 'three'
import {clamp} from './loader.js'

// The ordinary four-weight skin transform also accepts two additional influences.
// The same vertex program runs for silhouettes and the visible material.
export function influences(shader){
 const code=T.ShaderChunk
 shader.vertexShader='\n#ifdef USE_SKINNING\nattribute vec4 extraSkin;attribute vec3 weave;attribute vec3 fold;\n#endif\n'+shader.vertexShader
  .replace('#include <defaultnormal_vertex>',`
   #ifdef USE_SKINNING
    objectNormal=normalize(objectNormal+fold);
   #endif
   #include <defaultnormal_vertex>`)
  .replace('#include <project_vertex>',`
   #ifdef USE_SKINNING
    transformed+=weave;
   #endif
   #include <project_vertex>`)
  .replace('#include <skinbase_vertex>',code.skinbase_vertex+`
   #ifdef USE_SKINNING
    vec2 pairWeight=extraSkin.zw/65535.;
    mat4 carry=mat4(0.);
    if(pairWeight.x>0.)carry+=getBoneMatrix(extraSkin.x)*pairWeight.x;
    if(pairWeight.y>0.)carry+=getBoneMatrix(extraSkin.y)*pairWeight.y;
    float primary=1.-pairWeight.x-pairWeight.y;
   #endif`)
  .replace('#include <skinnormal_vertex>',code.skinnormal_vertex.replace('skinMatrix = bindMatrixInverse','skinMatrix = primary*skinMatrix+carry;\n skinMatrix = bindMatrixInverse'))
  .replace('#include <skinning_vertex>',code.skinning_vertex.replace('transformed = ( bindMatrixInverse','skinned=primary*skinned+carry*skinVertex;\n transformed = ( bindMatrixInverse'))
}
const layer=`
uniform sampler2D expression0;
uniform sampler2D expression1;
uniform sampler2D expression2;
uniform sampler2D normal0;
uniform sampler2D normal1;
uniform sampler2D normal2;
uniform vec3 expression;
`
function face(shader,weights,wrinkles){
 shader.uniforms.expression={value:weights}
 for(let i=0;i<3;i++){
  shader.uniforms['expression'+i]={value:wrinkles[i][0]}
  shader.uniforms['normal'+i]={value:wrinkles[i][1]}
 }
 const normal=T.ShaderChunk.normal_fragment_maps
 shader.fragmentShader=layer+shader.fragmentShader
  .replace('#include <map_fragment>',`
    vec3 complexion=texture2D(map,vMapUv).rgb;
    complexion=mix(complexion,texture2D(expression0,vMapUv).rgb,expression.x);
    complexion=mix(complexion,texture2D(expression1,vMapUv).rgb,expression.y);
    complexion=mix(complexion,texture2D(expression2,vMapUv).rgb,expression.z);
    diffuseColor.rgb*=complexion;
   `)
  .replace('#include <normal_fragment_maps>',`
    vec3 fineNormal=texture2D(normalMap,vNormalMapUv).xyz;
    fineNormal=mix(fineNormal,texture2D(normal0,vNormalMapUv).rgb,expression.x);
    fineNormal=mix(fineNormal,texture2D(normal1,vNormalMapUv).rgb,expression.y);
    fineNormal=mix(fineNormal,texture2D(normal2,vNormalMapUv).rgb,expression.z);
   `+normal.replace(/texture2D\(\s*normalMap,\s*vNormalMapUv\s*\)\.xyz/g,'fineNormal'))
}
function iris(shader){
 shader.fragmentShader=shader.fragmentShader
 .replace('#include <map_fragment>',`
  vec2 delta=vMapUv-vec2(.5);
  float irisR=length(delta);
  vec3 irisSample=texture2D(map,clamp(vMapUv,vec2(.001),vec2(.999))).rgb;
  float rim=1.-smoothstep(.011,.045,abs(irisR-.409));
  vec3 irisColor=irisSample*(1.-.61*rim);
  vec3 sclera=mix(irisSample,vec3(.31,.302,.293),.41);
  diffuseColor.rgb*=mix(irisColor,sclera,smoothstep(.405,.467,irisR));
  `)
 .replace('#include <emissivemap_fragment>',`
  vec2 glintAt=vec2(.5)-vec2(.046,.072)*(.5/.22);
  float dist=length(vMapUv-glintAt);
  float radius=mix(.092,.044,smoothstep(440.,1540.,length(vViewPosition)));
  float glint=max(0.,1.-dist/max(radius,.35*length(fwidth(vMapUv))));
  totalEmissiveRadiance+=vec3(.786268,.846737,1.)*2.35*glint;
  totalEmissiveRadiance+=vec3(.33,.41,.50)*.125*exp(-42.*abs(irisR-.317))*smoothstep(.525,.80,vMapUv.y);
 `)
}
export function materials(rig,mats,wrinkles){
 rig.weights=new T.Vector3()
 return mats.map((original,index)=>{
  const m=original.clone(),skin=index===1||index===5
  m.customProgramCacheKey=()=> 'channel-'+(skin?index:index===14?'iris':m.roughnessMap?'metal':'plain')
  m.onBeforeCompile=shader=>{
   influences(shader)
   if(index===5)face(shader,rig.weights,wrinkles)
   if(index===14)iris(shader)
   if(m.roughnessMap){
    const r=skin?'mix(.70,1.,packedSurface.r)':'clamp(roughness*packedSurface.r,.105,1.)'
    shader.fragmentShader=shader.fragmentShader
     .replace('#include <roughnessmap_fragment>','vec3 packedSurface=texture2D(roughnessMap,vRoughnessMapUv).rgb; float roughnessFactor='+r+';')
     .replace('#include <metalnessmap_fragment>','float metalnessFactor=metalness*packedSurface.g;')
     .replace('#include <lights_fragment_end>',`
       #include <lights_fragment_end>
       float occluded=mix(.18,1.,packedSurface.b);
       float incidence=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
       totalEmissiveRadiance*=mix(.16,1.42,pow(1.-incidence,1.6));
       reflectedLight.indirectDiffuse*=occluded;
       reflectedLight.indirectSpecular*=occluded;
      `)
   }
   if(skin){
    shader.fragmentShader=shader.fragmentShader
     .replace('#include <opaque_fragment>',`
      vec3 keyL=normalize(mat3(viewMatrix)*vec3(.75,.44,.51));
      float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
      float diffuseWrap=smoothstep(-.6,.38,dot(normal,keyL));
      float facing=smoothstep(-.2,.84,dot(normal,keyL));
      vec3 warmth=vec3(.165,.071,.052)*(diffuseWrap-facing)+vec3(.047,.034,.03);
      outgoingLight+=diffuseColor.rgb*warmth*mix(.35,1.,packedSurface.b);
      outgoingLight+=diffuseColor.rgb*vec3(.072,.023,.014)*grazing*grazing;
      #include <opaque_fragment>
     `)
   }
  }
  return m
 })
}
export function expression(rig){
 function swing(k,r){
  const id=rig.pins[k]
  return clamp(rig.bones[id].quaternion.angleTo(rig.reference[k])/(r*Math.PI/180))
 }
 rig.weights.set(.63*swing('eye_up_l_01',30.4),.81*swing('eye_m_02',29.9),.22*swing('jaw_01',20.3))
}

