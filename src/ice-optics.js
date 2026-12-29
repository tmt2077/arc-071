// Generate the same bounded texture lookups for GLSL and WGSL. The two
// terrain grids contain centimetres encoded little-endian in RG8.
export const penumbra=`
 float widthUV=mix(.55,2.35,smoothstep(19.,546.,delta))/2048.;
 vec2 offA=vec2(.89,.39)*widthUV;
 vec2 offB=vec2(-offA.y,offA.x);
 float shadeA=dot(sampleTerrain(locationUV+offA).rg,vec2(255.,65280.))-p.y*100.;
 float shadeB=dot(sampleTerrain(locationUV-offA).rg,vec2(255.,65280.))-p.y*100.;
 float shadeC=dot(sampleTerrain(locationUV+offB).rg,vec2(255.,65280.))-p.y*100.;
 float shadeD=dot(sampleTerrain(locationUV-offB).rg,vec2(255.,65280.))-p.y*100.;
 vec4 shadeSum=smoothstep(vec4(12.),vec4(43.),vec4(shadeA,shadeB,shadeC,shadeD));
 sunlit=.23*sunlit+.77*(1.-border*dot(shadeSum,vec4(.25)));
`

// Trace six horizon directions in the original solid grid, using two
// distances per direction. A slope parallel to the surface cannot shade
// itself. Reduce the contribution of high overhangs to the ground.
function horizon(i){
 const angle=(i+.105)*Math.PI/3
 const d='vec2('+Math.cos(angle).toFixed(5)+','+Math.sin(angle).toFixed(5)+')'
 return `
  vec2 axis${i}=${d};
  float rise${i}=dot(faceN.xz,axis${i});
  float nearH${i}=topAt(gridXZ+axis${i}*.38)-p.y;
  float farH${i}=topAt(gridXZ+axis${i}*2.24)-p.y;
  float nearO${i}=clamp((nearH${i}*faceN.y+.38*rise${i}-.063)*inversesqrt(.1444+nearH${i}*nearH${i}),0.,1.);
  float farO${i}=clamp((farH${i}*faceN.y+2.24*rise${i}-.13)*inversesqrt(5.0176+farH${i}*farH${i}),0.,1.);
  occlusion+=max(nearO${i}*(1.-.62*smoothstep(1.,7.,nearH${i})),farO${i}*.73);
 `
}
export const shelter=`
 vec3 sunPower=sunFlux.rgb*sunFlux.w;
 vec3 skyPower=skyFlux.rgb*skyFlux.w;
 vec2 gridXZ=p.xz+.081*faceN.xz;
 float occlusion=0.;
 float fieldEdge=1.-smoothstep(.85,.992,max(abs(gridXZ.x/72.),abs((gridXZ.y-37.)/85.)));
 if(fieldEdge>.001&&p.y<31.){
 ${Array.from({length:6},(_,i)=>horizon(i)).join('')}
 }
 float openness=1.-min(.72,occlusion*.207*fieldEdge);
`

// Short-range visibility for the strongest light chosen by the original
// action track. Only march inside its volume. Samples use explicit LOD.
export const flash=`
 vec3 lampDelta=lampPose.xyz-p;
 float lampDist2=max(dot(lampDelta,lampDelta),.0001);
 vec3 lampDir=lampDelta*inversesqrt(lampDist2);
 vec3 incident=vec3(0.);
 if(lampFlux.w>0.&&lampDist2<lampPose.w*lampPose.w){
  float falloff=lampDist2/(lampPose.w*lampPose.w);
  float cutoff=1.-falloff*falloff;
  float visibility=1.;
  if(abs(p.x)<32.&&abs(p.z-7.8)<32.){
   visibility=marchLamp(p+faceN*.246,lampPose.xyz);
  }
  incident=lampFlux.rgb*(lampFlux.w*visibility*cutoff*cutoff/(lampDist2+.31));
 }
 float cosLamp=max(0.,dot(faceN,lampDir));
`

// GGX, height-correlated Smith visibility, Schlick Fresnel. Include N.L
// so a grazing light cannot introduce an unbounded specular contribution.
function specular(id,dir){
 return `
 vec3 half${id}=normalize(V+${dir}+vec3(.000001));
 float nh${id}=clamp(dot(faceN,half${id}),0.,1.);
 float nl${id}=clamp(dot(faceN,${dir}),0.,1.);
 float vd${id}=clamp(dot(V,half${id}),0.,1.);
 float f${id}=mix(f0,1.,pow(1.-vd${id},5.));
 float den${id}=1.+nh${id}*nh${id}*(a2-1.);
 float vis${id}=nl${id}*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl${id}*nl${id}*(1.-a2)+a2);
 float spec${id}=(.159155*a2*f${id}*nl${id})/max(.0000001,vis${id}*den${id}*den${id});
 `
}
export const microfacet=`
 float nv=clamp(dot(faceN,V),.001,1.);
 float a2=pow(roughness,4.);
 ${specular('Sun','L')}
 ${specular('Event','lampDir')}
`
// Trilinear sampling in a slice atlas keeps the same texture format on
// both backends. The fourth channel is distance to the nearest island
// surface, not opacity. Bound the march to the live light's segment.
const probeBody=`
 vec3 cell=(pos+vec3(24.,.6,16.2))/.30;
 vec2 pixels=clamp(cell.xz,vec2(.5),vec2(159.5));
 float y=clamp(cell.y-.5,0.,78.99999);
 float row=floor(y*.1);
 float next=floor((y+1.)*.1);
 vec2 u=(pixels+160.*vec2(floor(y)-10.*row,row))/vec2(1600.,1280.);
 vec2 v=(pixels+160.*vec2(floor(y)+1.-10.*next,next))/vec2(1600.,1280.);
 return mix(probeAt(u),probeAt(v),fract(y));
`
const marchBody=`
 vec3 path=targetPoint-origin;
 float span=max(.0001,length(path));
 vec3 direction=path/span;
 float distanceM=.039;
 float visible=1.;
 for(int i=0;i<14;i++){
  if(distanceM>=span-.055||visible<.015){break;}
  vec3 spot=origin+direction*distanceM;
  vec3 bounds=abs(spot-vec3(0.,11.4,7.8))-vec3(23.7,11.7,23.7);
  float outside=max(bounds.x,max(bounds.y,bounds.z));
  float gap=max(outside,(probe(spot).a*255.-1.)/42.);
  visible=min(visible,smoothstep(.048,.16+.039*distanceM,gap));
  distanceM+=max(.127,gap-.144);
 }
 return .085+.915*visible;
`
const wgsl=body=>body.replace(/\b(?:vec[234]|float) (\w+)=/g,'var $1=')
 .replace(/\b(vec[234])\(/g,'$1f(').replace('int i=0','var i=0')
export const probeGL=`
vec4 probeAt(vec2 q){return textureLod(texProbe,q,0.);}
vec4 probe(vec3 pos){${probeBody}}
float marchLamp(vec3 origin,vec3 targetPoint){${marchBody}}
`
export const probeGPU=`
fn probeAt(q:vec2f)->vec4f{return textureSampleLevel(texProbe,smpProbe,q,0.);}
fn probe(pos:vec3f)->vec4f{${wgsl(probeBody)}}
fn marchLamp(origin:vec3f,targetPoint:vec3f)->f32{${wgsl(marchBody)}}
`
export const integrate=`
 // Offset the receiver toward the visible side to avoid bleeding through
 // the island. The 30 cm field covers the roof, not just the ground.
 vec3 samplePos=p+faceN*.267;
 vec3 fromCentre=abs(samplePos-vec3(0.,11.4,7.8))/vec3(24.,12.,24.);
 float weight=1.-smoothstep(.86,.99,max(fromCentre.x,max(fromCentre.z,(samplePos.y-11.4)/12.)));
 vec3 irradiance=mix(vec3(1.,.31,1.),probe(samplePos).rgb*vec3(1.0119,.56217,1.0119),weight);
 vec3 sunPower=sunFlux.rgb*sunFlux.w;
 vec3 skyPower=skyFlux.rgb*skyFlux.w;
 float openness=mix(.34,1.,smoothstep(.076,.736,irradiance.r));
`

// The animated heel and toe segments are already updated for the plaza.
// Evaluate that same contact kernel on the lake, including its snow cards.
const soles=`
 vec3 loc=vec3(-point.z,point.x,point.y)*100.;
 vec3 margin=min(loc-lowContact,highContact-loc);
 if(min(margin.x,min(margin.y,margin.z))<0.){return 1.;}
 float darkness=0.;
 for(int k=0;k<6;k++){
  vec3 delta=loc-contactA[k].xyz;
  if(dot(delta,delta)<16900.){
   vec3 ab=contactB[k].xyz-contactA[k].xyz;
   vec3 gap=delta-ab*clamp(dot(delta,ab)/max(dot(ab,ab),.1),0.,1.);
   gap.z*=1.4;
   float r2=dot(gap,gap)*contactA[k].w;
   darkness=max(darkness,(.63*exp(-.82*r2)+.27*exp(-.122*r2))*contactB[k].w);
  }
 }
 return 1.-darkness;
`
export const feetGL=`
uniform vec4 contactA[6],contactB[6];
uniform vec3 lowContact,highContact;
float footContact(vec3 point){${soles}}
`
export const feetGPU=`
fn footContact(point:vec3f)->f32{
 ${wgsl(soles).replace('int k=0','var k=0').replace(/\b(contactA|contactB|lowContact|highContact)\b/g,'u.$1')}
}
`
