// Scene-linear winter irradiance, evaluated before tone mapping. The sky,
// cloud integration and distant surfaces must share a single horizon.
export const polarAir=/* glsl */`
vec3 northSky(float h){
 float f=smoothstep(-.064,.56,max(h,0.));
 return mix(vec3(.578,.717,.885),vec3(.157,.211,.296),pow(f,.785));
}
vec3 solarIce(float mu){
 return vec3(1.,.945,.866)*(pow(mu,9.)*.261+pow(mu,117.)*1.04+5.6*pow(mu,2110.));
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
 float slope=mix(.00031,.00091,ceiling);
 float thickness=distanceInAir*(slope+.00049*basin)*mix(.42,1.,smoothstep(29.,235.,path));
 // Glancing rays pick out two denser ranges. Fade the bottom of the rock
 // sheets into the same air as the snowline rather than adding a flat strip.
 float layer=smoothstep(345.,1180.,path);
 float bank=smoothstep(622.,1690.,path)*lowCloud;
 vec3 air=northSky(h)+solarIce(mu);
 vec3 shadowedAir=mix(vec3(.231,.288,.355),air*.649,smoothstep(130.,715.,path));
 vec3 scatter=mix(shadowedAir,air*.687,layer);
 float pass=exp(-thickness)*(1.-bank);
 vec3 base=gl_FragColor.rgb;
 float underSnow=smoothstep(67.,360.,path)*ceiling;
 float energy=dot(base,vec3(.2126,.7152,.0722));
 base=mix(base,vec3(energy)*vec3(.9,1.,1.096),underSnow*.23);
 gl_FragColor.rgb=mix(scatter,base,pass);
}
`
