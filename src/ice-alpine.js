// Lake rim only. Work in world metres so rock shelves, snow and valley
// haze remain attached to the ridgeline while the player orbits the island.
export const fieldLookup=`
 vec2 offset=p.xz-vec2(0.,42.);
 float radius=max(length(offset),1.);
 float azimuth=atan(offset.x,-offset.y)*.159154943+.5;
 float elevation=atan(p.y,radius)*1.13176848+.000434028;
 vec4 field=sampleField(vec2(azimuth,clamp(elevation,.002,.996)));
`
export const alpine=`
 vec3 ray=p-cameraPosition*.01;
 float distanceM=length(ray);
 vec3 geom=normalize(N);
 vec3 sunlight=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 vec3 baseColor=sampleBase(st).rgb;
 vec2 normalXY=(sampleBump(st).rg-vec2(.5))*vec2(2.,-2.)*biome.z;

 // Reconstruct the frame after instancing. The source meshes have UVs
 // but no stored tangent. Mirrored charts retain their handedness.
 vec3 dx=dFdx(p);
 vec3 dy=dFdy(p);
 vec2 du=dFdx(st);
 vec2 dv=dFdy(st);
 float flip=sign(du.x*dv.y-du.y*dv.x);
 vec3 tU=(dx*dv.y-dy*du.y)*flip;
 vec3 tV=(dy*du.x-dx*dv.x)*flip;
 tU=tU-geom*dot(tU,geom);
 tV=tV-geom*dot(tV,geom);
 vec3 tangent=tU/max(length(tU),.0000001);
 vec3 bitangent=tV/max(length(tV),.0000001);
 vec3 crag=normalize(geom+(tangent*normalXY.x+bitangent*normalXY.y)*1.28);
 // Independent vertical and oblique projections of the original cliffs.
 // Bias for the height quantisation and fade at the footprint boundaries.
 vec2 over=p.xz/2048.+vec2(.5003255);
 vec2 proj=(p.xz-p.y*sunSlope+vec2(1984.,1408.))/3072.+vec2(.0003255);
 vec3 surface=sampleDepths(over).rgb;
 float zenith=surface.r*637.5;
 float caster=sampleDepths(proj).g*637.5;
 float blocked=(1.-smoothstep(.46,.495,max(abs(proj.x-.5),abs(proj.y-.5))))*smoothstep(3.,14.,caster-p.y);
 float recess=(1.-smoothstep(.46,.495,max(abs(over.x-.5),abs(over.y-.5))))*smoothstep(4.,34.,zenith-p.y);

 // Look up the unsimplified slope and lighting using the actual surface
 // position. Reject samples across an occlusion, never lock to the camera.
 ${fieldLookup}
 float errorZ=abs(field.a*7.96875+5.-log2(radius));
 float observed=1.-smoothstep(.46,.495,max(abs(over.x-.5),abs(over.y-.5)));
 float valid=smoothstep(75.,132.,radius)*(1.-smoothstep(.115,.37,errorZ))*(1.-smoothstep(.94,.99,elevation));
 float up=smoothstep(-.2,.81,geom.y);
 float terrace=mix(field.r,field.b,.19);
 float slope=mix(.275+.325*up,terrace,valid);
 float pitch=mix(slope,surface.b,observed*.115);
 float high=smoothstep(135.,425.,p.y);
 float plateau=pitch+.126*high-.074*recess;
 float mantle=smoothstep(.492,.732,plateau);

 vec2 stratum=vec2(.81*p.x+.59*p.z,-p.y*.91+.14*p.z);
 vec2 ravine=vec2(.73*p.z-.69*p.x,p.y-.21*p.x);
 float wind=sampleDrift(ravine*.0027+vec2(.13,.57)).r;
 float powder=sampleWinter(stratum/39.085444).r;
 float vein=sampleSummit(stratum*.0024+vec2(.71,.18)).g;
 vec2 chips=sampleStrata(stratum*.0031+vec2(.32,.19)).rg-vec2(.5);
 float value=mix(.395,dot(baseColor,vec3(.2126,.7152,.0722)),biome.x);
 // The distant LYS peaks have painted summit snow in their base map.
 float summit=smoothstep(.31,.81,value);
 float cover=mix(mantle,.19+.33*mantle+.47*summit,detail.x);
 float fine=dot(sunlight,crag-geom);
 float fieldLight=field.g+.48*(field.b-field.r);
 float relief=mix(.485+.22*dot(sunlight,geom)+.09*geom.y,fieldLight,valid);
 float wrap=clamp((relief-.48)*1.52+.452+.68*fine+.59*chips.x,0.,1.)*lightFactor*(1.-blocked*.56);
 float tone=clamp(1.+1.85*(value-.395)+.425*(vein-.395)+.27*(wind-.39),.51,1.63);
 vec3 granite=vec3(.131,.154,.199)*(.54+1.39*wrap)*tone;
 vec3 snow=(vec3(.419,.505,.638)+vec3(1.02,.992,.935)*wrap)*(.665+.495*value+.255*powder);
 // Let the original light and dark streaks describe the rock below the lip.
 // Fade them on both the bare faces and the undisturbed snow above.
 float lip=4.*cover*(1.-cover);
 float tracing=sampleSummit(vec2(stratum.x*.00181+.13,.89-.55*plateau-stratum.y*.00035)).g;
 float detailLight=(tracing-.46)*.5*lip*(1.-detail.x);
 float groove=clamp((field.g-.51)*.31+(field.b-field.r)*.5,-.163,.17)*valid;
 vec3 lit=mix(granite,snow,cover)*(1.-.16*recess+groove+detailLight);
 float farAir=smoothstep(175.,1200.,distanceM);
 float foot=exp(-max(0.,p.y)/(45.+33.*wind));
 float layer=sampleMist(vec2(p.x*.00106+p.z*.00042+.52,p.y*.00325+.39)).r;
 float bank=1.-smoothstep(4.,138.,p.y+(wind-.42)*60.);
 float veil=smoothstep(16.,87.,p.y)*(1.-smoothstep(110.,205.,p.y));
 float fog=clamp(.037+farAir*.217+foot*.41+bank*(.177+.22*layer)+veil*(.118*layer+.093*wind),.05,.975);
 fog=fog*smoothstep(12.,195.,distanceM);
 vec3 air=mix(vec3(.449,.548,.748),vec3(.706,.811,1.059),foot);
 vec3 col=mix(lit,air,fog);
 vec4 resultColor=vec4(col,1.);
`
