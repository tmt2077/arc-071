import * as T from 'three'

// The weather simulation uses the same seed, centimetre intervals, wind,
// opacity mask and near/far fades as the desktop scene. Build the seeds once;
// world-space advection and velocity alignment happen in the vertex shader.
export function flurry(mask){
 const n=2140
 let state=182376
 const random=()=>((state=(Math.imul(state,196314165)+907633515)>>>0)>>>9)/8388608
 const shape=new Float32Array(n*3),offset=new Float32Array(n*3)
 for(let k=0;k<3*n;k+=3){
  shape[k]=random();shape[k+1]=1.1+2.2*random();shape[k+2]=42+74*random()
  offset[k+2]=(random()*2-1)*1140
  offset[k+1]=(random()*2-1)*1790
  offset[k]=(random()*2-1)*1790
 }
 const geo=new T.InstancedBufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute([-1,1,0,-1,-1,0,1,-1,0,1,1,0],3))
 geo.setAttribute('flake',new T.InstancedBufferAttribute(shape,3))
 geo.setAttribute('base',new T.InstancedBufferAttribute(offset,3))
 geo.setIndex([0,1,2,0,2,3]);geo.instanceCount=n
 const m=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{mask:{value:mask},t:{value:0},playerX:{value:0}},
  vertexShader:`
   attribute vec3 base,flake;
   uniform float t,playerX;
   varying float opacity;
   varying vec2 st;
   void main(){
    vec3 ext=vec3(1790.,1790.,1140.);
    float cycle=flake.x*31.+.81*t;
    vec3 eye=vec3(-cameraPosition.z,cameraPosition.xy);
    vec3 displacement=base-eye+vec3(24.*t+38.*sin(cycle),33.*t+51.*cos(cycle*.72),-t*flake.z);
    vec3 delta=mod(displacement+ext,ext*2.)-ext;
    vec3 point=mat3(modelViewMatrix)*delta;
    float dist=-point.z;
    opacity=smoothstep(20.,420.,dist)*(1.-smoothstep(1110.,1655.,dist))*
     (1.-smoothstep(930.,1120.,abs(delta.z)))*(1.-smoothstep(5400.,6670.,playerX));
    if(dist<55.||opacity<.012||abs(point.x)>dist*1.1||abs(point.y)>dist*.65){
     gl_Position=vec4(2.,2.,2.,1.);st=vec2(0.);return;
    }
    vec3 v=mat3(modelViewMatrix)*vec3(24.+30.78*cos(cycle),33.-29.75*sin(.72*cycle),-flake.z);
    vec2 b=normalize(vec2(-v.y,v.x)+vec2(.0001,0.));
    point.xy+=b*(flake.y*position.x)+vec2(-b.y,b.x)*((flake.y+.009*flake.z)*position.y);
    gl_Position=projectionMatrix*vec4(point,1.);
    st=.5+position.xy*vec2(.5,-.5);
    opacity*=.31+flake.x*.45;
   }`,
  fragmentShader:`
   varying float opacity;
   varying vec2 st;
   uniform sampler2D mask;
   void main(){
    gl_FragColor=vec4(vec3(.92,.965,1.)*2.,opacity*texture2D(mask,st).g);
   }`
 })
 // The simulation basis is left handed. Expansion happens in view
 // coordinates, so a model-space winding flip must not cull the flakes.
 m.forceSinglePass=true
 const mesh=new T.Mesh(geo,m)
 mesh.frustumCulled=false;mesh.renderOrder=474
 return mesh
}
