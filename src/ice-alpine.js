// Lake rim only. Work in world metres so rock shelves, snow and valley
// haze remain attached to the ridgeline while the player orbits the island.
export const fieldLookup=`
 vec2 offset=p.xz-vec2(0.,42.);
 float radius=max(length(offset),1.);
 float azimuth=atan(offset.x,-offset.y)*.159154943+.5;
 float elevation=atan(p.y,radius)*1.13176848+.000434028;
 vec2 fieldUV=vec2(azimuth,clamp(elevation,.002,.996));
 vec4 field=sampleField(fieldUV);
`
export const alpine=`
 if(cameraPosition.y<0.&&p.y<-.012){discard;}
 vec3 ray=p-cameraPosition*.01;
 float distanceM=length(ray);
 vec3 geom=normalize(N);
 vec3 sunlight=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 vec3 baseColor=sampleBase(st).rgb;
 // Independent vertical and oblique projections of the original cliffs.
 // Bias for the height quantisation and fade at the footprint boundaries.
 vec2 over=p.xz/2048.+vec2(.5003255);
 vec2 proj=(p.xz-p.y*sunSlope+vec2(1984.,1408.))/3072.+vec2(.0003255);
 float zenith=sampleDepths(over).r*637.5;
 float caster=sampleDepths(proj).g*637.5;
 float blocked=(1.-smoothstep(.46,.495,max(abs(proj.x-.5),abs(proj.y-.5))))*smoothstep(3.,14.,caster-p.y);
 float recess=(1.-smoothstep(.46,.495,max(abs(over.x-.5),abs(over.y-.5))))*smoothstep(4.,34.,zenith-p.y);

 // Look up the unsimplified slope and lighting using the actual surface
 // position. Reject samples across an occlusion, never lock to the camera.
 ${fieldLookup}
 float errorZ=abs(field.a*7.96875+5.-log2(radius));
 float valid=smoothstep(75.,132.,radius)*(1.-smoothstep(.115,.37,errorZ))*(1.-smoothstep(.94,.99,elevation));
 float up=smoothstep(-.28,.98,geom.y);
 float high=smoothstep(84.,278.,p.y);
 // Only accumulate where the local shelf can carry a snowpack. Give
 // contiguous deposits a much steeper edge than the dusting on steep rock.
 vec2 stratum=vec2(.854*p.x+.523*p.z,-p.y*.91+.14*p.z);
 vec2 ravine=vec2(.817*p.z-.577*p.x,p.y-.21*p.x);
 float wind=sampleDrift(ravine*.0027+vec2(.13,.57)).r;
 float powder=sampleWinter(stratum/39.085444).r;
 vec2 rimUV=vec2(azimuth*9.-.26*elevation,-elevation*1.82)+vec2(.57,.87);
 vec3 bands=sampleStrata(rimUV+vec2(.032*wind,.011*powder)).rgb-vec3(.496,.506,.541);
 vec3 crust=sampleStrata(vec2(azimuth*24.+elevation*.45,elevation*4.65)+vec2(.64,.45)+bands.xy*.078).rgb-vec3(.496,.506,.541);
 vec4 average=lowField(fieldUV,2.0);
 float commonLayer=valid*(1.-smoothstep(.009,.036,abs(average.a-field.a)));
 vec3 bed=field.rgb*(255./254.);
 float value=mix(.395,dot(baseColor,vec3(.2126,.7152,.0722)),biome.x);
 float summit=smoothstep(.29,.83,value);
 float daylight=clamp(dot(sunlight,geom)*.79+.085,0.,1.)*lightFactor*(1.-.73*blocked);
 float slopeFallback=clamp(geom.y*.87+.057*high-.14*recess+.032,0.,1.);
 float drift=mix(slopeFallback,bed.r,valid);
 float gain=mix(.263+.29*up+.415*daylight,bed.g,valid);
 float scatter=mix(.215+.277*up+.35*daylight,bed.b,valid);
 vec3 ridges=clamp(field.rgb-average.rgb,vec3(-.235),vec3(.217))*commonLayer;
 vec2 topUV=vec2(azimuth*24.+elevation*.23,elevation*4.29)+vec2(.19,.17)+.004*bands.xy;
 vec2 pad=abs(fract(topUV)-vec2(.5));
 float fade=1.-smoothstep(.412,.483,max(pad.x,pad.y));
 float spall=(sampleSummit(topUV).g-lowSummit(topUV,3.35).g)*fade;
 vec3 seams=sampleStrata(vec2(azimuth*17.+elevation*1.42,elevation*7.71)+vec2(.209,.78)+.0036*bands.yz).rgb-vec3(.496,.506,.541);
 vec3 fine=sampleStrata(vec2(azimuth*39.+1.51*elevation,11.2*elevation)+vec2(.55,.233)+.0019*crust.xy).rgb-vec3(.496,.506,.541);
 float viewY=max(0.,ray.y/distanceM);
 float sunMask=1.-smoothstep(.048,.47,viewY);
 vec2 panelUV=vec2(2.*azimuth,3.*fieldUV.y);
 vec4 faces=samplePockets(panelUV);
 vec2 quadrants=step(vec2(1.),panelUV);
 vec2 elevations=mix(faces.xy,faces.zw,quadrants.y);
 float pores=(mix(elevations.x,elevations.y,quadrants.x)-.50196)*valid;
 float fineRise=.65*crust.y+.28*bands.y+.104*crust.z+.179*bands.z+1.02*seams.y+1.152*spall+1.27*fine.y;
 float breeze=(wind-.405)*.108+(powder-.5)*.176;
 float distant=smoothstep(1310.,2090.,radius);
 // A steep ledge facing away from the overcast opening receives less
 // loose snow. Large scale wind and the source rock affect the snow line.
 float sheltered=smoothstep(.16,.56,scatter);
 float scour=(1.-smoothstep(.23,.52,drift))*(1.-smoothstep(.31,.68,scatter));
 float bedSlope=mix(.81*drift+.104,.89*drift+.073,smoothstep(.03,.46,drift));
 float fineHeight=1.57*pores+.28*ridges.r+fineRise*.875;
 float depth=bedSlope+breeze+fineHeight+.05*high-.115*sunMask+.107*distant-.038*scour;
 float deposit=smoothstep(.466,.552,depth);
 float frost=smoothstep(.245,.366,depth+.49*spall+.6*seams.y+.48*fine.y);
 float cover=mix(.131*frost+.869*deposit,.06+.236*deposit+.7*smoothstep(.374,.742,value),detail.x);
 float micro=.76*pores+.53*fine.x+.62*bands.x+.75*crust.x-.52*crust.y+.53*seams.x+.58*spall;
 float tonality=clamp(.98+(value-.39)*.76+.27*(wind-.39)+.39*bands.z+.51*crust.z+micro,.47,1.47);
 float exposure=clamp(gain+.35*ridges.g,.03,1.);
 vec3 granite=(vec3(.046,.057,.077)+vec3(.365,.367,.376)*exposure*exposure)*tonality;
 float gloss=clamp(scatter+.13*ridges.b+.158*micro+.105*(powder-.5),.03,1.);
 float cap=(.711+.289*smoothstep(.36,.73,depth))*(.87+.13*sheltered);
 vec3 snow=(vec3(.658,.694,.832)+vec3(2.98,2.93,2.77)*gloss*gloss)*cap*(.96+.28*distant-.41*sunMask);
 vec3 lit=mix(granite,snow,cover);
 float elevationView=max(0.,ray.y/distanceM);
 float farAir=smoothstep(125.,2000.,distanceM);
 float foot=exp(-max(0.,p.y)/(29.+26.*wind));
 float layer=sampleMist(vec2(p.x*.00106+p.z*.00042+.52,p.y*.00325+.39)).r;
 float bank=1.-smoothstep(4.,142.,p.y+(wind-.42)*59.);
 float veil=1.-smoothstep(.018,.395,elevationView+.063*(wind-.412)+.079*(layer-.55));
 // Keep the blocked side of the lower valley legible with diffuse air.
 float basin=exp(-max(p.y,0.)/(8.8+9.*wind+15.*layer))*smoothstep(100.,310.,distanceM);
 float wisps=sampleMist(vec2((p.x+.37*p.z)*.00156+.76,p.y*.0034+.498+.124*bands.x+.121*wind)).r;
 float fog=clamp(.029+farAir*.035+foot*.244+bank*(.094+.097*layer)+veil*(.286*layer+.19*farAir+.12),.036,.944);
 fog=fog*smoothstep(12.,195.,distanceM);
 fog=mix(fog,.96,clamp(.84*basin+wisps*.27*veil+.063*bank,0.,1.));
 vec3 air=mix(vec3(.502,.61,.917),vec3(.589,.731,1.083),foot);
 vec3 col=mix(lit,air,fog);
 vec4 resultColor=vec4(col,1.);
`
