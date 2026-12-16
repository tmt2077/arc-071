import * as T from 'three'
import {all,v} from './loader.js'

// Sample the three-dimensional density field directly on rays in source coordinates (km).
export async function weather(s){
 const b=all.get('v'),d=b.data
 const field=await b.tex(d.m,true)
 const noise=new T.Data3DTexture(b.get(d.n),128,128,128)
 const curve=new T.DataTexture(b.get(d.p),256,256)
 for(const t of [curve,noise]){
  t.format=T.RedFormat;t.type=T.UnsignedByteType
  t.minFilter=t.magFilter=T.LinearFilter;t.wrapR=t.wrapS=t.wrapT=T.RepeatWrapping
  t.unpackAlignment=1;t.needsUpdate=true
 }
 const params={field,noise,curve,worldMatrix:new T.Vector4(...d.matrix),shift:v(...d.offset),span:new T.Vector4(...d.field),
  weatherShape:new T.Vector4(...d.shape),sizeAB:new T.Vector4(...d.detail.slice(0,4)),gainAB:new T.Vector4(...d.detail.slice(4)),
  windA:v(...d.wind[0]),windB:v(...d.wind[1]),albedo:v(...d.color),extinct:v(...d.extinction)}
 for(const [k,value] of Object.entries(params))s.dome.material.uniforms[k]={value}
}
export const skyShader=/* glsl */`
varying vec3 d;
uniform vec3 dir,shift,windA,windB,albedo,extinct;
uniform float t;
uniform vec4 worldMatrix,span,weatherShape,sizeAB,gainAB;
uniform sampler2D field,curve;
uniform highp sampler3D noise;
float density(vec3 q,float h){
 vec3 p=vec3(mat2(worldMatrix.x,-worldMatrix.y,worldMatrix.y,worldMatrix.x)*q.xy,q.z);
 vec2 src=p.xy/span.xy-.5;
 vec2 uv=mat2(worldMatrix.z,worldMatrix.w,-worldMatrix.w,worldMatrix.z)*src+.5+span.zw;
 vec4 region=textureLod(field,uv,0.);
 vec3 d=(region.rgb-weatherShape.x)/(1.-weatherShape.x);
 vec3 m=d*weatherShape.y;
 vec3 layers=vec3(textureLod(curve,vec2(h,m.r),0.).r,textureLod(curve,vec2(h,m.g),0.).r,textureLod(curve,vec2(h,m.b),0.).r)-max(-d,0.);
 float n=textureLod(noise,p/sizeAB.x+t*.15*windA,0.).r;
 float erosion=textureLod(noise,p/sizeAB.y-t*.1*windB,0.).r;
 float detail=(n-gainAB.x)*sizeAB.z+(erosion-gainAB.y)*sizeAB.w*gainAB.z;
 return max(0.,max(layers.r,max(layers.g,layers.b))-weatherShape.z+detail)*region.a*gainAB.w*.01*h;
}
void main(){
 vec3 ray=normalize(d);
 float h=max(0.,ray.y),mu=max(0.,dot(ray,dir));
 vec3 air=mix(vec3(.78,.886,1.09),vec3(.093,.137,.239),smoothstep(-.085,.579,h));
 vec3 c=air;
 if(h>.022){
  vec3 q=vec3(-cameraPosition.z,cameraPosition.x,cameraPosition.y)*.00001-shift;
  vec3 D=vec3(-ray.z,ray.x,h);
  float bound=min(1.,weatherShape.w+.48);
  float stepLength=10.*bound/20.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  float column=0.,weight=0.;
  for(int i=0;i<20;i++){
   float z=stepLength*(float(i)+.5+(jitter-.5)*.26);
   float path=(z+5.-q.z)/h;
   float rho=density(q+D*path,z*.1);
   column+=rho;weight+=rho*z;
  }
  vec3 transmission=exp(-extinct*column*stepLength*2.5/max(h,.28));
  float scatter=.48+.43*smoothstep(1.,4.8,weight/max(.001,column));
  vec3 illuminated=mix(air,albedo*(scatter+.12+.85*pow(mu,6.)),.88);
  c=mix(air,mix(illuminated,air,transmission),smoothstep(.022,.193,h));
 }
 c+=vec3(1.,.91,.76)*(pow(mu,10.)*.32+pow(mu,155.)*1.36+7.*pow(mu,3200.));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`
