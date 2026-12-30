import {feetGL,feetGPU,microfacet} from './ice-optics.js'

// M_baseDirtyWater_Baiyi_SLW, SM5 permutation 26970. The original
// optical layer receives the two local Fluid Flux wave materials.
// Only the reflected component samples the CLS sky balance and differential
// phase below. HFS01_Swamp: g=.2, scatter=.6, extinction=.002/m, range=100m.
// Estimate two equal air segments for the planar mirror. Fade the estimate
// near normal incidence. This leaves the main camera volume, water absorption,
// and the full-resolution Fluid Flux lobe on moving water independent.
const surface=`
 vec3 eye=cameraPosition*.01-p;
 float rangeM=max(.01,length(eye));
 vec3 V=eye/rangeM;
 vec2 bedUV=p.xz*(1024./(1025.*204.8))+vec2(.5);
 vec2 rawBed=sampleBed(clamp(bedUV,vec2(.0006),vec2(.9994))).rg;
 float height=(dot(rawBed,vec2(255.,65280.))-32768.)*.01;
 float edgeGrid=smoothstep(.487,.5,max(abs(bedUV.x-.5),abs(bedUV.y-.5)));
 float depth=mix(max(0.,p.y-height),.78,edgeGrid);
 float shore=smoothstep(0.,.054,depth);
 float distanceFade=1.-smoothstep(20.,71.,rangeM);
 vec2 locationUV=(p.xz-p.y*sunSlope)/160.+vec2(.5);
 float border=1.-smoothstep(.478,.5,max(abs(locationUV.x-.5),abs(locationUV.y-.5)));
 vec2 du=vec2(.76,.38)/1024.;
 vec2 dv=vec2(-du.y,du.x);
 float canopy=sampleWaterSun(locationUV).r*.32;
 canopy+=.17*(sampleWaterSun(locationUV+du).r+sampleWaterSun(locationUV-du).r+sampleWaterSun(locationUV+dv).r+sampleWaterSun(locationUV-dv).r);
 float sunlit=mix(1.,canopy,border);
 vec3 coord=sunUV.xyz/sunUV.w;
 float people=1.;
 if(max(max(abs(coord.x-.5),abs(coord.y-.5)),abs(coord.z-.5))<.498){
  vec2 px=actorTexel*1.13;
  people=.25*(testDepth(coord.xy+px,coord.z-.00042)+testDepth(coord.xy-px,coord.z-.00042)+testDepth(coord.xy+vec2(px.x,-px.y),coord.z-.00042)+testDepth(coord.xy+vec2(-px.x,px.y),coord.z-.00042));
 }
 float lightFactor=sunlit*people;
 // Original horizontal world-space UVs before the level anchor and yaw
 // were subtracted. This chart stays continuous over all four water cards.
 vec2 ue=vec2(.74146218*p.z-.67099466*p.x,-.67099466*p.z-.74146218*p.x)+vec2(-203.1985,662.6571);
 vec4 wake=vec4(0.);
 if(fieldA.w+fieldB.w>0.){
  vec2 brush=sampleVelocity(p.xz*.5+vec2(0.,seconds*.2)).rg;
  vec2 probe=p.xz+(brush*brush-vec2(.5))*(16./128.);
  wake=localFlow(probe,fieldA,0.)+localFlow(probe,fieldB,.5);
 }
 float current=clamp(length(wake.xy)*4.1+abs(wake.z)*.38+wake.w*.3,0.,1.);
 vec2 worldSlope=vec2(0.);
 vec2 wave=vec2(0.);
 float gloss=.03;
 float gust=0.;
 float flowWeight=0.;
 float footprint=max(length(dFdx(p.xz)),length(dFdy(p.xz)));
 if(fluxState>=0.){
  // A 32 m crop contains the moving cells near the waterfall out of
  // the full 102.4 m Flux domain. Other regions use the calm lake profile.
  vec2 grid=(p.xz-vec2(12.,-12.))/32.;
  float dist=max(abs(grid.x-.5),abs(grid.y-.5));
  vec4 movement=vec4(0.);
  if(fluxState>0.&&dist<.5){
   float phaseTime=fract(seconds);
   float phaseB=fract(phaseTime+.5);
   float amount=.5-.5*cos(phaseTime*6.2831853);
   movement=mix(flowFrame(grid,phaseB),flowFrame(grid,phaseTime),amount)*(1.-smoothstep(.475,.499,dist));
  }
  vec2 vel=movement.xy;
  vec2 bedGradient=movement.zw;
  flowWeight=clamp(current+smoothstep(.012,.36,length(vel)+length(bedGradient)),0.,1.);
  vec2 small=sampleFluxNoise(vec2(-p.z,p.x)*.049+vec2(.0019,.0026)*seconds).rg-vec2(.5);
  vec2 v=vel*inversesqrt(1.+.71*dot(vel,vel));
  vec2 lakeV=vec2(-.037,.016)+vec2(.095,.085)*small+v;
  vec2 riverV=vec2(.019,.163)+vec2(.186,.158)*small+v;
  vec4 waves=detailWave(p.xz,seconds,footprint,lakeV,0.);
  if(flowWeight>.001){
   waves=mix(waves,detailWave(p.xz,seconds,footprint,riverV,1.),flowWeight);
  }
  gust=smoothstep(.273,.762,waves.w);
  wave=waves.xy+bedGradient;
  worldSlope=vec2(.74146218*wave.y-.67099466*wave.x,-.67099466*wave.y-.74146218*wave.x);
  gloss=mix(.019,.036,flowWeight)+mix(.173,.217,flowWeight)*abs(V.y)*.381;
 }else{
  // Original HFS01 incoming texture, only for earlier evaluation packs.
  vec2 q=ue*.25;
  float drift=seconds*.035;
  vec2 n0=sampleWave(q+vec2(drift)).rg*2.-vec2(1.);
  vec2 n1=sampleWave((q+vec2(.41810,.35480))*.618047-vec2(drift)).rg*2.-vec2(1.);
  vec2 n2=sampleWave((q+vec2(.864861,.148384))*.809+vec2(-drift,drift)).rg*2.-vec2(1.);
  float vertical=sqrt(max(0.,1.-dot(n0,n0)))+sqrt(max(0.,1.-dot(n1,n1)))+sqrt(max(0.,1.-dot(n2,n2)));
  worldSlope=(n0+n1+n2)*(.055/max(.01,vertical));
  wave=vec2(-.67099466*worldSlope.x-.74146218*worldSlope.y,.74146218*worldSlope.x-.67099466*worldSlope.y);
 }
 // DXT5 texture T_Water_01a_M carries all variation in its alpha. A
 // 500 cm projection, 20 m fade after 4 m and normal wobble are material values.
 vec2 flowUE=vec2(.74146218*wake.y-.67099466*wake.x,-.67099466*wake.y-.74146218*wake.x);
 float fleck=sampleFloaters(ue*.2+(worldSlope+flowUE)*.05).r;
 float dirt=fleck*clamp((24.-rangeM)/20.,0.,1.);
 vec2 slope=(wave+wake.xy)*(1.-dirt);
 vec3 faceN=normalize(vec3(slope.x,1.,slope.y));
 vec3 L=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 vec3 sunPower=sunFlux.rgb*(sunFlux.w/.228);
 vec3 skyPower=skyFlux.rgb*(skyFlux.w/.235)*upIrradiance;
 vec3 lampDelta=lampPose.xyz-p;
 float lampDist2=max(dot(lampDelta,lampDelta),.0001);
 vec3 lampDir=lampDelta*inversesqrt(lampDist2);
 float cutoff=clamp(1.-pow(lampDist2/max(lampPose.w*lampPose.w,.01),2.),0.,1.);
 vec3 incident=lampFlux.rgb*lampFlux.w*cutoff*cutoff/(lampDist2+.31);
 vec2 dx=dFdx(slope);
 vec2 dy=dFdy(slope);
 float variance=(dot(dx,dx)+dot(dy,dy))/12.;
 float roughness=mix(sqrt(min(1.,gloss*gloss+variance)),.5,dirt);
 float f0=mix(mix(.04,mix(.043,.046,flowWeight),step(0.,fluxState)),.032,dirt);
 ${microfacet}
 vec2 refCoord=clipUV.xy/clipUV.z*vec2(.5,-.5)+vec2(.5);
 vec3 perturbed=reflect(-V,faceN)-vec3(-V.x,V.y,-V.z);
 vec2 deltaUV=(viewMatrix*vec4(perturbed.x,-perturbed.y,perturbed.z,0.)).xy*vec2(.32,.56);
 vec2 rUV=refCoord+deltaUV*mix(.25,.96,smoothstep(.05,.48,nv));
 float margin=max(abs(rUV.x-.5),abs(rUV.y-.5));
 float fadeEdges=smoothstep(.46,.52,margin);
 rUV=mix(rUV,refCoord,fadeEdges);
 float blur=clamp(1.24+roughness*7.+(.77+.62*current)*(1.-distanceFade)+.4*current,.42,3.9);
 vec3 reflection=blurMirror(clamp(rUV,vec2(.001),vec2(.999)),blur).rgb;

 if(fluxState>=0.){
  // The second mirror lobe samples the same frame, including foreground
  // objects, along the two windward offsets of the river shader.
  float agitation=.33+.93*gust+.51*flowWeight;
  vec3 facet=normalize(faceN+vec3(wave.x*1.09,0.,wave.y*.914)*agitation);
  vec3 ray2=reflect(-V,facet);
  vec3 diff=ray2-vec3(-V.x,V.y,-V.z);
  vec2 pert=(viewMatrix*vec4(diff.x,-diff.y,diff.z,0.)).xy*vec2(.32,.56);
  vec2 refined=refCoord+pert*mix(.25,.96,smoothstep(.05,.48,nv));
  vec2 spread=vec2(.00171,.00361);
  float edgeFade=smoothstep(.46,.52,max(abs(refined.x-.5),abs(refined.y-.5)));
  refined=clamp(mix(refined,refCoord,edgeFade),vec2(.004),vec2(.996));
  vec3 fine=blurMirror(refined,0.).rgb*.48+(blurMirror(refined+spread,0.).rgb+blurMirror(refined-spread,0.).rgb)*.26;
  float clarity=.42+.58*gust;
  reflection=mix(reflection,fine,smoothstep(.008,.084,ray2.y)*(.229+.531*clarity)*mix(.4,1.,flowWeight));
 }
 // SphereReflectionCapture_0 (component 568). The camera pass resolves
 // moving objects. Fill clipped and rough directions from the original
 // BC6H capture using its sphere projection, brightness and coverage.
 if(probeWeight>0.){
  vec3 relative=p-vec3(-5.232631,.49999,-16.764816);
  vec3 ray=reflect(-V,faceN);
  float b=dot(relative,ray);
  float radius2=10000.;
  float inside=dot(relative,relative)/radius2;
  float exitLength=sqrt(max(0.,b*b+radius2-dot(relative,relative)))-b;
  vec3 hit=relative+ray*exitLength;
  vec3 d=vec3(.74146218*hit.z-.67099466*hit.x,-.67099466*hit.z-.74146218*hit.x,hit.y);
  vec3 ad=abs(d);
  vec2 tile=vec2(0.);
  vec2 dirUV=vec2(0.);
  if(ad.x>=max(ad.y,ad.z)){
   if(d.x>0.){tile=vec2(0.,0.);dirUV=vec2(-d.z,d.y);}
   else{tile=vec2(1.,0.);dirUV=vec2(d.z,d.y);}
  }else if(ad.y>=ad.z){
   if(d.y>0.){tile=vec2(2.,0.);dirUV=vec2(d.x,-d.z);}
   else{tile=vec2(0.,1.);dirUV=vec2(d.x,d.z);}
  }else{
   if(d.z>0.){tile=vec2(1.,1.);dirUV=vec2(d.x,d.y);}
   else{tile=vec2(2.,1.);dirUV=vec2(-d.x,d.y);}
  }
  vec2 coordProbe=dirUV*vec2(.5,-.5)/max(.001,max(ad.x,max(ad.y,ad.z)))+vec2(.5);
  vec4 stored=sampleProbe((tile*514.+vec2(1.)+coordProbe*512.)/vec2(1542.,1028.));
  vec3 sq=stored.rgb*stored.rgb;
  vec3 capture=sq/max(vec3(.0001),vec3(1.)-sq);
  float weight=(1.-smoothstep(.81,1.,inside))*max(fadeEdges,roughness);
  reflection=mix(reflection,capture*probeWeight+reflection*(1.-stored.a),weight);
 }

 vec3 mirrorRay=vec3(-V.x,V.y,-V.z);
 float alignment=dot(mirrorRay,L);
 float forwardAir=.96/pow(1.04-.4*alignment,1.5);
 float backAir=.96/pow(1.04+.4*alignment,1.5);
 float mistLength=min(100.,rangeM*2.);
 float phaseDelta=(forwardAir-backAir)*(1.-exp(-mistLength*.002));
 vec3 lightScatter=sunFlux.rgb*(sunFlux.w*.6)*vec3(.854167,.895601,1.);
 vec3 skyBalance=skyPower/max(.001,skyPower.g);
 reflection=max(vec3(0.),reflection*skyBalance+lightScatter*phaseDelta*(1.-smoothstep(.14,.36,V.y)));
 // Beer attenuation along the refracted path. Coefficients, opacity and
 // tints come from the two gradient stops and the SLW material instance.
 float eta=(1.-sqrt(f0))/(1.+sqrt(f0));
 float refCos=sqrt(max(.01,1.-eta*eta*(1.-nv*nv)));
 // Trace the refracted view direction to the actual wetland floor. Use
 // one predictor and one depth correction, fading toward the waterline
 // to keep high banks from bleeding through the foreground.
 vec3 refracted=refract(-V,faceN,eta);
 vec2 bedRay=refracted.xz/max(.5,-refracted.y);
 if(fluxState>=0.){
  float refractionUV=mix(mix(1.018,1.024,flowWeight),mix(1.01,1.013,flowWeight),clamp(rangeM/20.,0.,1.));
  bedRay=bedRay*refractionUV;
 }
 vec2 prediction=p.xz+bedRay*min(1.8,depth);
 vec2 refineUV=prediction*(1024./(1025.*204.8))+vec2(.5);
 vec2 refine=sampleBed(clamp(refineUV,vec2(.0006),vec2(.9994))).rg;
 float riverFloor=(dot(refine,vec2(255.,65280.))-32768.)*.01;
 float bedDepth=clamp(p.y-riverFloor,.44*depth,1.5*depth);
 float corrected=mix(depth,bedDepth,.8*(1.-edgeGrid));
 vec2 bedPoint=p.xz+bedRay*min(1.8,corrected);
 float waterPath=min(4.,corrected/refCos);
 // PS 136194 lines 1344–1394, cb5[40,41,50,51]. For this permutation
 // the two RGB gradients have units of coefficients per centimetre
 // after the original preshader. Work in metres by cancelling .01.
 float tintMix=1.-exp2(-1.438293*waterPath*100./20.);
 vec3 scatter=vec3(.177412,.21875,.101117)*mix(.1,1.,tintMix);
 vec3 shallow=vec3(1.)/vec3(.126723,.15625,.072226);
 vec3 deep=vec3(1.)/vec3(.566029,.697917,.322611);
 vec3 extinction=scatter+mix(shallow,deep,tintMix);
 float phase=.5;
 float k=1.55*phase-.55*phase*phase*phase;
 float angle=1.+k*dot(-L,refracted);
 float forwardScattering=(1.-k*k)/(12.566371*angle*angle);
 vec3 sunlight=sunPower*lightFactor*nlSun;
 // Sun to bed, then bed to eye. The in-scattering integral only
 // covers the latter segment. No extra colour correction is applied.
 vec3 transmitted=exp(-extinction*(waterPath+corrected));
 float transmittance=dot(transmitted,vec3(.3,.59,.11));
 vec3 irradiance=skyPower*.25+sunPower*lightFactor*forwardScattering;
 vec3 medium=irradiance*scatter/extinction*(vec3(1.)-exp(-extinction*waterPath));
 // M_CausticDecal, shader map 2209. Three offset volume samples
 // crossfade with a sum-of-cosines envelope. The level's dynamic
 // instance (509) chooses 10, overriding 20 from its parent instance.
 vec3 rayToSun=refract(-L,faceN,eta);
 vec2 bottomUE=vec2(.74146218*bedPoint.y-.67099466*bedPoint.x,-.67099466*bedPoint.y-.74146218*bedPoint.x)+vec2(-203.1985,662.6571);
 vec2 sunUE=vec2(.74146218*L.z-.67099466*L.x,-.67099466*L.z-.74146218*L.x);
 float heightCM=(p.y-corrected)*100.-2200.895;
 vec2 bendUV=bottomUE*.45-sunUE*(.003*heightCM);
 vec2 sparkUV=bendUV+.03*sin((bendUV.yx*.7+vec2(seconds*.3))*6.2831853);
 vec3 phaseUV=vec3(fract(seconds*(-.8)))+vec3(0.,.33333333,.66666667);
 vec3 weights=(vec3(1.)-cos(phaseUV*6.2831853))/3.;
 float tick=seconds*(-2.)+heightCM*.02;
 vec3 taps=vec3(volumeAt(sparkUV,tick+.112),volumeAt(sparkUV+vec2(.66,.33),tick+.323),volumeAt(sparkUV+vec2(.33,.66),tick+.6345));
 float caustic=dot(taps,weights);
 float focus=caustic*(caustic+.3)*10.;
 // Share all three source maps with the opaque bank. Retain a direct
 // view of actual submerged geometry (boots, roots, stones) underneath.
 vec2 soilUV=bedPoint*vec2(.352,-.352);
 vec3 sediment=sampleBottom(bedPoint/204.8+vec2(.5)).rgb;
 vec3 grain=sampleGrain(soilUV).rgb;
 vec2 bedSlope=sampleBottomNormal(soilUV).rg-vec2(.5);
 vec3 bottomN=normalize(vec3(bedSlope.x*1.46,1.,bedSlope.y*1.46));
 vec3 silt=pow(max(sediment*(vec3(.72)+grain*1.46),vec3(.001)),vec3(2.14));
 vec3 bedLight=skyPower+sunPower*lightFactor*max(0.,dot(-rayToSun,bottomN))/3.14159265;
 vec3 substrate=silt*(bedLight+focus*sunlight/3.14159265);
 float refraction=(1.-edgeGrid)*smoothstep(.0,.2,corrected)*nv;
 float spec=f0+(1.-f0)*pow(max(0.,1.-nv),5.);
 if(fluxState>=0.){
  // MistLake's two polarization terms for a camera above a dielectric
  // surface, and a rough river response for the moving areas.
  float invIOR=1./1.333;
  float cosOut=sqrt(max(0.,1.-invIOR*invIOR*(1.-nv*nv)));
  float fs=(nv*invIOR-cosOut)/max(.001,nv*invIOR+cosOut);
  float fp=(cosOut*invIOR-nv)/max(.001,cosOut*invIOR+nv);
  float physical=clamp(.5*(fs*fs+fp*fp),0.,1.);
  // At normal incidence use the source Fresnel curve. Ramp the lake's
  // grazing lift out as the viewing angle approaches the surface normal.
  float foreshore=smoothstep(.10,.43,nv);
  float still=pow(physical,mix(.612,1.,foreshore));
  float riverSpec=f0+(.828-gloss*.368)*pow(1.-nv,4.72);
  spec=mix(still,riverSpec,flowWeight);
 }
 float reflectance=spec*(1.-dirt);
 float through=transmittance*(1.-reflectance);
 vec3 radiance=medium*(1.-reflectance)+reflection*reflectance;
 radiance+=sunPower*lightFactor*specSun/(1.+.37*specSun);
 radiance+=incident*(scatter/extinction*nlEvent+vec3(specEvent/(1.+.38*specEvent)));
 radiance+=transmitted*(1.-reflectance)*refraction*substrate;
 // A film of water remains over floating leaves, including a narrow
 // reflected sky lobe, so their source tint does not cut black voids.
 vec3 floater=vec3(.015625,.009725,.003825)*fleck*(skyPower+sunlight/3.14159265)+reflection*spec;
 radiance=mix(radiance,floater,dirt);
 // PS 136194 t22 is a second, desaturated +Z environment lookup by
 // world normal. The original is sampled at the water normal, not R.
 if(iblIntensity>0.){
  vec2 ueSlope=vec2(.74146218*slope.y-.67099466*slope.x,-.67099466*slope.y-.74146218*slope.x);
  vec2 iblUV=clamp(ueSlope*vec2(.5,-.5)+vec2(.5),vec2(.004),vec2(.996));
  float encoded=dot(sampleIbl(iblUV).rg,vec2(256.,1.)/257.);
  float iblValue=encoded*encoded/max(.00001,1.-encoded*encoded);
  float edge=clamp((nv-.44)/.12,0.,1.);
  radiance+=vec3(iblValue*iblIntensity*edge*nv*nv);
 }
 float opacity=1.-through*(1.-dirt)*(1.-refraction);
 float contact=mix(.72,1.,footContact(p));
 if(shore<.001){discard;}
 vec4 resultColor=vec4(max(vec3(0.),radiance*contact/max(opacity,.01)),opacity*shore);
`

// Match the courtyard's clip convention on both front ends.
const varyings='varying vec3 p,clipUV;varying vec4 sunUV;'
const vertexShader=varyings+`
 uniform mat4 sunMatrix;
 void main(){
  vec4 q=vec4(position,1.);
  vec4 wp=modelMatrix*q;
  p=wp.xyz*.01;
  sunUV=sunMatrix*wp;
  gl_Position=projectionMatrix*modelViewMatrix*q;
  clipUV=gl_Position.xyw;
 }`
const varyingGPU=`
 struct Varyings {
  @builtin(position) pos:vec4f,@location(0) p:vec3f,
  @location(1) sunUV:vec4f,@location(2) clipUV:vec3f
 };`
const vertexGPU={
 vert:true,textures:[],bytes:272,attrs:[[0,'position','vec3',null]],
 table:[['modelMatrix','mat4',0,0],['modelViewMatrix','mat4',16,0],['projectionMatrix','mat4',32,0],['sunMatrix','mat4',48,0],['clipToTexture','float',64,0]],
 code:varyingGPU+`
 struct Transform {model:mat4x4f,mv:mat4x4f,proj:mat4x4f,sun:mat4x4f,flip:f32};
 @group(0) @binding(0) var<uniform> u:Transform;
 @vertex fn main(@location(0) position:vec3f)->Varyings {
  let q=vec4f(position,1.);
  let wp=u.model*q;
  let clip=u.proj*u.mv*q;
  var o:Varyings;
  o.p=wp.xyz*.01;
  o.sunUV=u.sun*wp;
  o.pos=vec4f(clip.x,clip.y*u.flip,(clip.z+clip.w)*.5,clip.w);
  o.clipUV=clip.xyw;
  return o;
 }`
}
// Three overlapping material phases from the existing web ports of
// MI_Flux_Mist and MI_Flux_River. Position, velocity, wavelength and
// screen footprint are in metres. UVs wrap within each atlas cell.
const fluxDetail=`
 float wavelength=mix(7.55,6.17,river);
 float amplitude=mix(.00734,.0196,river);
 float frequency=mix(.309,.492,river);
 float uvOffset=mix(-.345,-.47,river);
 float advection=mix(.827,1.1,river);
 vec3 parcel=fract(vec3(time*frequency)+vec3(0.,.33333333,.66666667));
 vec3 parcelWeight=(vec3(1.)-cos(parcel*6.2831853))/3.;
 vec2 uv=vec2(-atPoint.y,atPoint.x)/wavelength;
 vec2 wind=vec2(-velocity.y,velocity.x)*advection/(wavelength*frequency);
 float lod=clamp(log2(max(.001,footprint*512./wavelength))-.19,0.,3.);
 vec2 originUV=vec2(8.+528.*river,8.);
 vec2 dims=vec2(1056.,528.);
 vec2 q0=(originUV+fract(uv-wind*(parcel.x+uvOffset))*512.)/dims;
 vec2 q1=(originUV+fract(uv+vec2(.381,.691)-wind*(parcel.y+uvOffset))*512.)/dims;
 vec2 q2=(originUV+fract(uv+vec2(.769,.293)-wind*(parcel.z+uvOffset))*512.)/dims;
 vec4 s=fluxAt(q0,lod)*parcelWeight.x+fluxAt(q1,lod)*parcelWeight.y+fluxAt(q2,lod)*parcelWeight.z;
 vec2 n=(s.xy-vec2(.5))*(26.6666667*amplitude/wavelength);
 return vec4(-n.y,n.x,(s.z-.446)*amplitude,s.w);`
const fluxRead=`
 // The height solver uses nonuniform sample times. Map seconds to the
 // original integration indices, then interpolate *decoded* velocities.
 float t=phase*480.;
 float frame=clamp(t,0.,1.)+clamp((t-1.)/7.,0.,1.)+clamp((t-8.)/16.,0.,1.)+clamp((t-24.)/40.,0.,1.)+clamp((t-64.)/64.,0.,1.)+clamp((t-128.)/128.,0.,1.)+clamp((t-256.)/224.,0.,1.);
 float i=floor(frame);
 float j=min(7.,i+1.);
 vec2 t0=vec2(i-4.*floor(i*.25),floor(i*.25));
 vec2 t1=vec2(j-4.*floor(j*.25),floor(j*.25));
 vec2 sub=pixel*160.+vec2(2.);
 vec4 offset=vec4(.501960784);
 vec4 scale=vec4(1.9921875,1.9921875,.498046875,.498046875);
 vec4 a=(readState((t0*164.+sub)/vec2(656.,328.))-offset)*scale;
 vec4 b=(readState((t1*164.+sub)/vec2(656.,328.))-offset)*scale;
 vec2 va=a.xy/max(vec2(.001),vec2(1.)-abs(a.xy));
 vec2 vb=b.xy/max(vec2(.001),vec2(1.)-abs(b.xy));
 return mix(vec4(va,a.zw),vec4(vb,b.zw),fract(frame));`
const field=`
 vec2 uv=(point-region.xy)*region.z;
 vec2 edge=abs(uv-vec2(.5));
 float weight=(1.-smoothstep(.397,.483,max(edge.x,edge.y)))*region.w;
 vec2 box=clamp(uv,vec2(.016),vec2(.984));
 vec4 flow=sampleField(vec2(offset+.5*box.x,box.y));
 return vec4((flow.xy-vec2(.501960784))*.99609375,(flow.z-.501960784)*2.,flow.w)*weight;`
const caustic=`
 float row=floor(indexFrame*.25);
 vec2 tile=vec2(indexFrame-row*4.,row);
 vec2 uv=(tile*258.+vec2(1.)+uvCell*256.)/1032.;
 return sampleCaustic(uv).r;`
const volume=`
 float at=fract(t)*16.-.5;
 float index0=mod16(floor(at));
 vec2 uv=fract(point);
 return mix(causticAt(uv,index0),causticAt(uv,mod16(index0+1.)),fract(at));`
function native(code){
 return code.replace(/\binversesqrt\(/g,'inverseSqrt(').replace(/\b(?:vec[234]|float) (\w+)=/g,'var $1=')
  .replace(/\b(vec[234])\(/g,'$1f(').replace(/\bdFdx\(/g,'dpdx(').replace(/\bdFdy\(/g,'dpdy(')
}
export const fluxReadGL='vec4 readState(vec2 uv){return textureLod(texFluxFlow,uv,0.);}\nvec4 flowFrame(vec2 pixel,float phase){'+fluxRead+'}\n'
export const fluxReadGPU='fn readState(uv:vec2f)->vec4f{return textureSampleLevel(texFluxFlow,smpFluxFlow,uv,0.);}\nfn flowFrame(pixel:vec2f,phase:f32)->vec4f{'+native(fluxRead)+'}\n'
function build(){
 let gl=varyings+`
 uniform float seconds,fluxState,probeWeight,iblIntensity;
 uniform vec3 upIrradiance;
 uniform vec4 sunFlux,skyFlux,lampPose,lampFlux,fieldA,fieldB;
 uniform vec2 sunSlope,actorTexel;
 uniform highp sampler2DShadow actorsDepth;
 float testDepth(vec2 q,float z){return texture(actorsDepth,vec3(q,z));}
 float mod16(float t){return mod(t,16.);}
 `
 let gpu='diagnostic(off, derivative_uniformity);'+varyingGPU+`
 struct Inputs {
  camera:vec3f,seconds:f32,sunSlope:vec2f,actorTexel:vec2f,
  sunFlux:vec4f,skyFlux:vec4f,lampPose:vec4f,lampFlux:vec4f,
  fieldA:vec4f,fieldB:vec4f,view:mat4x4f,
  contactA:array<vec4f,6>,contactB:array<vec4f,6>,lowContact:vec3f,probeWeight:f32,highContact:vec3f,fluxState:f32,upIrradiance:vec3f,iblIntensity:f32
 };
 @group(0) @binding(1) var<uniform> u:Inputs;
 @group(2) @binding(0) var actorsDepth:texture_depth_2d;
 @group(2) @binding(1) var compareSampler:sampler_comparison;
 fn testDepth(q:vec2f,z:f32)->f32{return textureSampleCompareLevel(actorsDepth,compareSampler,q,z);}
 fn mod16(t:f32)->f32{return t-floor(t*.0625)*16.;}
 `
 const textures=[[0,'actorsDepth','sampler2DShadow',true]]
 for(const name of ['WaterSun','Bed','Wave','Field','Velocity','Floaters','Caustic','Bottom','BottomNormal','Grain','Probe','Ibl','Mirror','FluxFlow','FluxNoise']){
  const at=2*textures.length
  textures.push([at,'tex'+name,'sampler2D',true])
  gl+='uniform sampler2D tex'+name+';\n'
  gpu+='@group(2) @binding('+at+') var tex'+name+':texture_2d<f32>; @group(2) @binding('+(at+1)+') var smp'+name+':sampler;\n'
  if(name==='Mirror'){
   gl+='vec4 blurMirror(vec2 uv,float lod){return textureLod(texMirror,uv,max(0.,lod+log2(float(textureSize(texMirror,0).x)/1024.)));}\n'
   gpu+='fn blurMirror(uv:vec2f,lod:f32)->vec4f{return textureSampleLevel(texMirror,smpMirror,uv,max(0.,lod+log2(f32(textureDimensions(texMirror).x)/1024.)));}\n'
  }else if(name==='Probe'){
   gl+='vec4 sampleProbe(vec2 uv){return textureLod(texProbe,uv,0.);}\n'
   gpu+='fn sampleProbe(uv:vec2f)->vec4f{return textureSampleLevel(texProbe,smpProbe,uv,0.);}\n'
  }else if(name==='Caustic'){
   gl+='vec4 sampleCaustic(vec2 uv){return textureLod(texCaustic,uv,0.);}\n'
   gpu+='fn sampleCaustic(uv:vec2f)->vec4f{return textureSampleLevel(texCaustic,smpCaustic,uv,0.);}\n'
  }else{
   gl+='vec4 sample'+name+'(vec2 q){return texture2D(tex'+name+',q);}\n'
   gpu+='fn sample'+name+'(q:vec2f)->vec4f{return textureSample(tex'+name+',smp'+name+',q);}\n'
  }
 }
 gl+='vec4 fluxAt(vec2 uv,float lod){return textureLod(texWave,uv,lod); }\nvec4 detailWave(vec2 atPoint,float time,float footprint,vec2 velocity,float river){'+fluxDetail+'}\n'
 gpu+='fn fluxAt(uv:vec2f,lod:f32)->vec4f{return textureSampleLevel(texWave,smpWave,uv,lod);}\nfn detailWave(atPoint:vec2f,time:f32,footprint:f32,velocity:vec2f,river:f32)->vec4f{'+native(fluxDetail)+'}\n'
 gl+=fluxReadGL
 gpu+=fluxReadGPU
 gl+=feetGL+'vec4 localFlow(vec2 point,vec4 region,float offset){'+field+'}\nfloat causticAt(vec2 uvCell,float indexFrame){'+caustic+'}\n'
 gpu+=feetGPU+'fn localFlow(point:vec2f,region:vec4f,offset:f32)->vec4f{'+native(field)+'}\nfn causticAt(uvCell:vec2f,indexFrame:f32)->f32{'+native(caustic)+'}\n'
 gl+='float volumeAt(vec2 point,float t){'+volume+'}\n'
 gpu+='fn volumeAt(point:vec2f,t:f32)->f32{'+native(volume)+'}\n'
 gl+='void main(){\n'+surface+`
  gl_FragColor=resultColor;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`
 gpu+=`
 @fragment fn main(i:Varyings)->@location(0) vec4f{
  let p=i.p;let sunUV=i.sunUV;let clipUV=i.clipUV;let viewMatrix=u.view;
  let cameraPosition=u.camera;let seconds=u.seconds;let fluxState=u.fluxState;let probeWeight=u.probeWeight;let upIrradiance=u.upIrradiance;let iblIntensity=u.iblIntensity;let sunSlope=u.sunSlope;let actorTexel=u.actorTexel;
  let sunFlux=u.sunFlux;let skyFlux=u.skyFlux;let lampPose=u.lampPose;let lampFlux=u.lampFlux;
  let fieldA=u.fieldA;let fieldB=u.fieldB;
 `+native(surface)+'\nreturn resultColor;}'
 const frag={
  vert:false,code:gpu,bytes:432,attrs:[],textures,
  table:[['cameraPosition','vec3',0,0],['seconds','float',3,0],['sunSlope','vec2',4,0],['actorTexel','vec2',6,0],
   ['sunFlux','vec4',8,0],['skyFlux','vec4',12,0],['lampPose','vec4',16,0],['lampFlux','vec4',20,0],
   ['fieldA','vec4',24,0],['fieldB','vec4',28,0],['viewMatrix','mat4',32,0],
   ['contactA','vec4',48,6],['contactB','vec4',72,6],['lowContact','vec3',96,0],['probeWeight','float',99,0],['highContact','vec3',100,0],['fluxState','float',103,0],['upIrradiance','vec3',104,0],['iblIntensity','float',107,0]]
 }
 return {vertexShader,fragmentShader:gl,pair:[vertexGPU,frag]}
}
export const waterShader=build()
