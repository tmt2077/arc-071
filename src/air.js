// Scene-linear winter irradiance, evaluated before tone mapping. The sky,
// cloud integration and distant surfaces must share a single horizon.
export const polarAir=/* glsl */`
vec3 northSky(float h){
 float f=smoothstep(-.064,.56,max(h,0.));
 return mix(vec3(.619,.793,1.032),vec3(.203,.311,.465),pow(f,.785));
}
vec3 solarIce(float mu){
 return vec3(1.,.826,.555)*(pow(mu,6.)*.231+pow(mu,41.)*.135);
}
`
export const groundAir=/* glsl */`
if(vViewPosition.z>2600.){
 vec3 q=worldSample-cameraPosition;
 float path=length(q)*.01;
 vec3 direction=q/max(1.,path*100.);
 float h=max(0.,direction.y),mu=max(0.,dot(direction,airSun));
 // First term models diffuse snow in the lower air. The second integrates
 // extinction across the camera-to-surface segment inside the cold valley.
 float altitude=worldSample.y*.01;
 float distanceInAir=max(0.,path-27.)*smoothstep(26.,50.,vViewPosition.z*.01);
 float basin=1.-smoothstep(-79.,91.,altitude);
 float ceiling=1.-smoothstep(65.,333.,altitude);
 float lowCloud=1.-smoothstep(-95.,-4.,altitude);
 float slope=mix(.00052,.00147,ceiling);
 // Project into the valley, independent of the camera. Thin drifting
 // veils are confined to the lower air and fade out at courtyard range.
 vec2 local=(cameraPosition.xz*.01+direction.xz*min(470.,path*.83))*.009;
 float gust=sin(dot(local,vec2(.93,.54))+.026*airSeconds);
 float veil=sin(dot(local,vec2(-1.68,1.85))+gust+.039*airSeconds);
 float cold=smoothstep(57.,375.,path)*(1.-smoothstep(-52.,161.,altitude+veil*16.));
 float thickness=distanceInAir*(slope+.00064*basin)*mix(.39,1.,smoothstep(29.,213.,path))
   +cold*(.254+.088*gust+.101*veil);
 // Glancing rays pick out two denser ranges. Fade the bottom of the rock
 // sheets into the same air as the snowline rather than adding a flat strip.
 float layer=smoothstep(345.,1180.,path);
 float bank=smoothstep(622.,1690.,path)*lowCloud;
 vec3 air=northSky(h)+solarIce(mu);
 vec3 shadowedAir=mix(vec3(.237,.379,.567),air*.751,smoothstep(92.,631.,path));
 vec3 scatter=mix(shadowedAir,air*.889,layer);
 float stone101=smoothstep(117.,270.,path)*(1.-smoothstep(1520.,2310.,path))*smoothstep(-24.,92.,altitude);
 float pass=exp(-thickness*(1.-.205*stone101))*(1.-bank);
 scatter*=1.-.069*stone101;
 vec3 base=gl_FragColor.rgb;
 float underSnow=smoothstep(67.,360.,path)*ceiling;
 float energy=dot(base,vec3(.2126,.7152,.0722));
 base=mix(base,vec3(energy)*vec3(.732,1.,1.384),underSnow*.37);
 gl_FragColor.rgb=mix(scatter,base,pass);
}
`
