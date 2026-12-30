// Swamp Near_1_5_0_128m. The two lights have different transforms from
// the particle sockets. Preserve the offsets including their separate Y's.
// Units in this shader are metres, cd. The blueprint has no volume emission.
const fires=[
 {point:[5.321985,2.413872,-44.655802],cd:1,bowl:[5.287854,.65742,-45.890296]},
 {point:[-7.942968,3.584194,-52.906240],cd:2,bowl:[-7.655593,.86558,-52.54329]}
]
const position=v=>'vec3('+v.map(x=>x.toFixed(6)).join(',')+')'
const one=({point,cd,bowl})=>`
 {
  vec3 toLight=${position(point)}-p;
  float r2=dot(toLight,toLight);
  if(r2<100.){
   float cameraDistance=length(toLight-eye);
   float fade=clamp((50.-cameraDistance)*.1,0.,1.);
   float gain=max(0.,dot(faceN,toLight)*inversesqrt(max(.0001,r2)));
   float radiusFalloff=1.-r2*r2*.0001;
   // LightColor sRGB #FFD787 * black-body 2850 K / pi.
   vec3 radiance=vec3(.587880,.178633,.017757)*${cd.toFixed(1)};
   col+=radiance*dye*(gain*fade*radiusFalloff*radiusFalloff/max(.0001,r2));
   // The fire bowl mesh has one material slot. Confine emission to the
   // inset, upward-facing bed. Its outer metal wall and trim remain shaded.
   vec3 rel=p-${position(bowl)};
   float ring=dot(rel.xz,rel.xz);
   if(ring<.2025&&rel.y>-.46&&rel.y<-.025){
    float ember=(1.-smoothstep(.09,.2025,ring))*smoothstep(.0,.55,N.y);
    col+=ember*vec3(2.4,.8048973,.15);
   }
  }
 }
`
export const brazierLight=`
 if(abs(p.x+1.)<17.&&abs(p.z+49.)<14.&&p.y<14.){
  ${fires.map(one).join('')}
 }
`
