struct Scene {
  eye: vec4f,
  right: vec4f,
  up: vec4f,
  forward: vec4f,
  reference: vec4f,
  extent: vec4f,
  control: vec4f,
  pebble: vec4f,
  hits: array<vec4f,10>
}
@group(0) @binding(0) var<uniform> s: Scene;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var layers: texture_2d<f32>;
@group(0) @binding(3) var ground: texture_2d<f32>;
@group(0) @binding(4) var linearSampler: sampler;
@group(0) @binding(5) var distant:texture_2d<f32>;
const size = vec2f(960,1280);
const middle = size*.5;
const PI = 3.14159265;

fn hash(p:vec2f)->f32{
  var h=fract(p.xyx*vec3f(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
fn noise(p:vec2f)->f32{
  let i=floor(p);
  let v=fract(p);
  let f=v*v*(3.0-2.0*v);
  return mix(mix(hash(i),hash(i+vec2f(1,0)),f.x),mix(hash(i+vec2f(0,1)),hash(i+1.),f.x),f.y);
}
fn fbm(p:vec2f)->f32{
  let r=mat2x2f(.8,.6,-.6,.8);
  let p1=r*p*2.05+4.3;
  let p2=r*p1*2.07-3.8;
  return .56*noise(p)+.28*noise(p1)+.16*noise(p2);
}
fn clip(point:vec3f)->vec4f{
  let p=point-s.eye.xyz;
  let z=dot(s.forward.xyz,p);
  let xy=vec2f(dot(p,s.right.xyz),dot(p,s.up.xyz))*s.reference.y/vec2f(s.right.w,s.up.w);
  return vec4f(xy,z-.02,z);
}
fn original(p:vec3f)->vec2f{
  var v=p-vec3f(0,s.reference.x,0);
  var extra=0.;
  // Cylindrical continuation outside the original pinhole field of view.
  if(abs(v.x)>.4369*v.z){
    let theta=atan2(abs(v.x),v.z);
    let r=length(v.xz);
    let side=sign(v.x);
    v.z=r*.91635912;
    v.x=r*.4003573*side;
    let away=max(0.,theta-.4119067);
    extra=side*1160.*away/(1.+.41*away);
  }
  let sinAngle=s.reference.z;
  let cosAngle=s.reference.w;
  let uv=vec2f(v.x,-v.y*cosAngle-v.z*sinAngle);
  return middle+vec2f(extra,0)+uv*s.reference.y/max(.05, v.z*cosAngle-v.y*sinAngle);
}
// Invert Snell's law for a point on the bed. The argument is the real
// underwater point, not its apparent image in the reference camera.
fn submerged(p:vec3f)->vec2f{
  let radius=max(length(p.xz),.0001);
  let h=s.reference.x;
  let k=1.333*1.333;
  let h2=k*h*h;
  var x=radius;
  for(var i=0;i<4;i++){
    let inv=inverseSqrt(h2+(k-1.)*x*x);
    let value=x-p.y*x*inv-radius;
    let deriv=1.-p.y*h2*inv*inv*inv;
    x-=value/deriv;
  }
  return original(vec3f(p.x*x/radius,0,p.z*x/radius));
}
// Rasterization can quantize very steep or grazing triangles. Stabilize samples
// lying within the same texel at the unperturbed calibration resolution.
fn calibrated(p:vec2f)->vec2f{
  if(s.forward.w==0.&&s.extent.y==960.&&s.extent.z==1280.){return floor(p)+.5;}
  return p;
}
fn sampleFilm(uv:vec2f)->vec3f{
  return textureSampleLevel(source,linearSampler,calibrated(uv)/size,0.).rgb;
}
fn labelAt(uv:vec2f)->vec4f{
  return clamp((textureSampleLevel(layers,linearSampler,calibrated(uv)/size,0.)-.125)/.875,vec4f(0.),vec4f(1.));
}
fn panorama(p:vec2f)->vec3f{
  let shore=mix(521.5,504.4,smoothstep(0.,960.,p.x));
  let h=p.y-shore;
  let x=(p.x-480.)/1480.;
  let u=select(x,sign(x)*(.79+.209*tanh((abs(x)-.79)/.209)),abs(x)>.79)*.5+.5;
  let v=(448.+select(444.*tanh(h*.00145),480.*tanh(h*.000985),h>0.))/941.;
  let uv=vec2f(u,v);
  let c=textureSampleLevel(distant,linearSampler,uv,0.).rgb;
  let detail=(hash(floor(p))-.5)*.043;
  let mist=smoothstep(-28.,48.,h)*(1.-smoothstep(52.,365.,h));
  let lifted=c*vec3f(.968,.975,.977)+vec3f(.019,.035,.052);
  let open=mix(c*vec3f(1.06,1.03,1.),vec3f(.94,.945,.93),mist*.26);
  return mix(lifted,open,smoothstep(-21.,57.,h))+detail;
}
fn plate(p:vec2f)->vec3f{
  let q=calibrated(p)/size;
  let c=textureSampleLevel(ground,linearSampler,q,0.).rgb;
  let label=textureSampleLevel(layers,linearSampler,q,0.);
  let code=max(max(label.r,label.g),max(label.b,label.a));
  if(code<.21&&code>.002){
    let motion=clamp(length(s.eye.xyz-vec3f(0,s.reference.x,0))*4.7+s.forward.w*.08,0.,1.);
    return mix(sampleFilm(p),c,motion);
  }
  return c;
}
fn overlap(p:vec2f)->f32{
  let d=abs(p-middle)-middle;
  if(any(d>vec2f(0.))){return 1.;}
  let side=clamp((s.right.w-480.)*.012+abs(s.forward.x)*6.,0.,1.);
  let upper=clamp((s.up.w-640.)*.009+abs(s.forward.y+s.reference.z)*6.,0.,1.);
  if(side+upper<=0.){return 0.;}
  let radius=vec2f(104.+89.*smoothstep(410.,1110.,p.y),119.)*vec2f(side,upper);
  if(all(d< -radius)){return 0.;}
  let warp=.79+.37*fbm(p*.0173);
  let ratio=1.+min(vec2f(0.),d/max(radius*warp,vec2f(.5)));
  return smoothstep(0.,.94,max(ratio.x,ratio.y));
}
fn backdrop(p:vec2f)->vec3f{
  let f=overlap(p);
  if(f==0.){return plate(p);}
  let sky=panorama(p);
  if(any(p<vec2f(0.))||any(p>=size)){return sky;}
  let local=plate(p);
  if(p.x>779.&&p.y>1208.){
    // Preserve the supplied photograph's credit in the original sector only.
    let mark=length((p-vec2f(917.,1224.))/vec2f(26.,14.));
    let letters=smoothstep(.36,.52,local.r)*smoothstep(1243.,1248.,p.y)*(1.-smoothstep(1261.,1266.,p.y));
    let alpha=max(letters,1.-smoothstep(.92,1.07,mark));
    return mix(local,sky,f*(1.-alpha));
  }
  return mix(local,sky,f);
}
// A wave component returns height and spatial gradient (dx, dz).
fn swell(x:vec2f,k:vec2f,h:f32,shift:f32)->vec3f{
  let phase=dot(x,k)-s.eye.w*sqrt(9.81*length(k))+shift;
  return vec3f(sin(phase),cos(phase)*k)*h;
}
fn waves(x:vec2f)->vec3f{
  let amp=s.forward.w;
  var field=swell(x,vec2f(3.15,5.1),.0018,1.2)+swell(x,vec2f(-8.1,9.6),.00068,3.25);
  field+=swell(x,vec2f(4.7,17.1),.00039,5.3)+swell(x,vec2f(23.9,-17.3),.00023,.57);
  field+=swell(x,vec2f(-13.,43.),.00016,2.41)+swell(x,vec2f(7.1,66.),.000062,.97);
  field*=amp;
  for(var i=0;i<10;i++){
    let hit=s.hits[i];
    let t=s.eye.w-hit.z;
    if(hit.w<.001||t<0.||t>5.6){continue;}
    let delta=x-hit.xy;
    let r=max(.001,length(delta));
    let d=r-1.03*t;
    if(d>1.||d< -2.3){continue;}
    let w=.105+.23*t;
    let k=45.-9.*clamp(t,0.,2.);
    let envelope=exp(-d*d/(w*w)-t*.72)*hit.w*.012/(1.+r*.44)*smoothstep(0.,.06,t);
    let phase=k*d+t*4.5;
    let h=sin(phase)*envelope;
    let dh=k*cos(phase)*envelope-2.*d/(w*w)*h;
    field+=vec3f(h,dh*delta/r);
    field.x+=hit.w*.075*exp(-r*r*145.-t*11.);
  }
  return field;
}
struct Varying {
  @builtin(position) pos:vec4f,
  @location(0) p:vec3f,
  @location(1) uv:vec2f,
  @location(2) @interpolate(flat) kind:u32,
  @location(3) light:f32
}
@vertex fn vert(@location(0) p0:vec3f,@location(1) uv:vec2f,@location(2) kind:f32)->Varying{
  var p=p0;
  let t=s.eye.w;
  let wind=sin(.63*t+p.z*.86+p.x)+.4*sin(1.72*t+p.x*2.2+p.y*3.9);
  if(kind==1.){
    p.y=waves(p.xz).x;
  }else if(kind==2.||kind==4.){
    p.x+=.003*s.forward.w*wind;
    p.y+=.0011*s.forward.w*wind;
  }else if(kind==3.||kind>=5.){
    let tip=smoothstep(.13,1.36,p.y);
    p.x+=.009*s.forward.w*tip*wind;
    p.y+=.003*s.forward.w*tip*wind;
    if(kind>5.&&kind<6.){p.x+=.0049*s.forward.w*sin(t*1.47+dot(uv,vec2f(.08,.063)));}
  }
  return Varying(clip(p),p,uv,u32(kind),fract(kind));
}
fn veil(p:vec3f,t:f32)->f32{
  let flow=vec2f(t*.044,-t*.009);
  let q=vec2f(p.x,p.z*.72)*.68;
  let n=fbm(q-flow*2.3);
  let e=fbm(q*.64+flow+n*.77);
  return smoothstep(.24,.84,e+n*.28-.14);
}
fn skyPaint(p:vec3f,uv:vec2f)->vec3f{
  var base=backdrop(uv);
  if(s.forward.w>0.){
    let drift=vec2f(-.028,.004)*s.eye.w;
    let wind=fbm(p.xy*.17+drift);
    let shaft=fbm(vec2f(.091*p.x-.039*p.y,p.y*.015)+drift*.25);
    let haze=smoothstep(368.,513.,uv.y);
    let plume=max(0.,wind-.42)*haze;
    let sun=smoothstep(.5,.83,shaft)*smoothstep(0.,.75,wind)*.085;
    base=mix(base,vec3f(.97,.985,1.),s.forward.w*(.28*plume+sun));
  }
  return base;
}
// An analytical colour estimate for the water hidden by the canopy. This
// separates semi-transparent edge light from the original bright fog as the
// eye moves. Poses are evaluated with the same foreground projection.
fn underCrown(uv:vec2f)->vec3f{
  let top=mix(vec3f(.872,.876,.835),vec3f(.716,.756,.761),smoothstep(556.,620.,uv.y));
  let mid=mix(top,vec3f(.606,.679,.708),smoothstep(595.,644.,uv.y));
  let low=mix(mid,vec3f(.392,.561,.617),smoothstep(661.,751.,uv.y));
  let deep=mix(vec3f(.396,.598,.651),vec3f(.24,.488,.573),smoothstep(785.,910.,uv.y));
  return mix(low,deep,smoothstep(750.,782.,uv.y));
}
fn parallax()->f32{
  return smoothstep(0.,.9,length(s.eye.xyz-vec3f(0,s.reference.x,0)));
}
fn unmixLeaf(uv:vec2f,c:vec3f,sky:vec3f)->vec4f{
  let foreground=sky.g-c.g;
  let warm=(c.r-c.b)-(sky.r-sky.b);
  let sun=smoothstep(607.,650.,uv.y)*smoothstep(.015,.29,c.r-sky.r);
  let leaf=smoothstep(.035,.272,warm);
  let bark=smoothstep(.039,.325,foreground);
  let rim=clamp((.195*max(c.r-c.g,c.g-c.b))+.035,0.,.235);
  let alpha=clamp(max(bark,max(leaf,sun))+rim,0.,1.);
  let confidence=mix(1.,alpha,parallax());
  let object=clamp((c-(1.-confidence)*sky)/max(.01,confidence),vec3f(0),vec3f(1));
  return vec4f(object,confidence);
}
fn clarity(uv:vec2f,c:vec3f)->vec3f{
  let zoom=smoothstep(1.2,5.8,s.eye.z);
  if(zoom<.01){return c;}
  let mean=.25*(sampleFilm(uv+vec2f(1,0))+sampleFilm(uv-vec2f(1,0))+
              sampleFilm(uv+vec2f(0,1))+sampleFilm(uv-vec2f(0,1)));
  return clamp(c+(c-mean)*zoom*.64,vec3f(0),vec3f(1));
}
fn waterPaint(p:vec3f)->vec3f{
  let view=normalize(p-s.eye.xyz);
  let gradient=waves(p.xz);
  let normal=normalize(vec3f(-gradient.y*.45,1.,-gradient.z*.45));
  let ray=refract(view,normal,1./1.333);
  let reflected=reflect(view,normal);
  let uv0=original(vec3f(p.x,0,p.z));
  let depth=1.07+.22*noise(p.xz*.49);
  let floorP=p+ray*((-p.y-depth)/min(-.01,ray.y));
  let beamP=p+ray*((-p.y-depth*.56)/min(-.01,ray.y));
  let floorUV=submerged(floorP);
  let woodUV=submerged(beamP);
  let farPoint=p+reflected*(66.-p.z)/max(.065,reflected.z);
  let mirrorUV=original(farPoint*vec3f(1,-1,1));
  let fresnel=.021+.979*pow(1.-clamp(-dot(view,normal),0.,1.),5.);
  // Project reflection and transmission independently; the reflected forest
  // is carried by a vertical image plane behind the virtual camera.
  let rip=clamp(gradient.yz,vec2f(-.094),vec2f(.094));
  let blendUV=mix(uv0,floorUV,smoothstep(570.,883.,uv0.y));
  let deep=backdrop(blendUV);
  var reflectionUV=mix(uv0,mirrorUV,.31)+rip*26.;
  reflectionUV.y=max(reflectionUV.y,mix(522.,504.,smoothstep(0.,960.,reflectionUV.x)));
  let glare=backdrop(mix(mix(uv0,mirrorUV,.31)+rip*26.,reflectionUV,s.forward.w));
  let cover=(1.-smoothstep(611.,1029.,uv0.y))*.80+fresnel*.20;
  var result=mix(deep,glare,clamp(cover,0.,1.));
  if(all(woodUV>=vec2f(0.))&&all(woodUV<size)){
    let raw=sampleFilm(woodUV);
    let wood=labelAt(woodUV).a*(1.-overlap(woodUV));
    let submergedLight=clamp((result.g-raw.g)*5.+.23,.02,.93);
    let heat=mix(.5,.035,smoothstep(800.,900.,woodUV.y)*(1.-smoothstep(945.,1010.,woodUV.y)));
    let grade=mix(raw,mix(result*vec3f(.65,.66,.73),raw,heat),parallax());
    result=mix(result,grade,wood*mix(1.,submergedLight,parallax()));
  }
  // Water vapour advects over a finite layer in front of the trunks.
  if(s.forward.w>0.){
    let fogBand=smoothstep(496.,561.,uv0.y)*(1.-smoothstep(597.,862.,uv0.y));
    if(fogBand>.001){
      let v=veil(p,s.eye.w);
      result=mix(result,vec3f(.99,.985,.958),v*.205*fogBand*s.forward.w);
    }
    let sunlight=normalize(vec3f(.36,.27,1.));
    let light=pow(max(dot(reflected,sunlight),0.),1150.);
    let spark=smoothstep(.018,.22,length(gradient.yz));
    let caustic=sin(floorP.x*7.+floorP.z*4.+sin(floorP.z*6.4+s.eye.w*.45)*1.6)
        +cos(floorP.x*4.-floorP.z*13.+sin(floorP.x*3.6-s.eye.w*.59));
    result+=(vec3f(.95,.947,.827)*light*.21+vec3f(.11,.13,.13)*spark
      +vec3f(.029,.072,.075)*pow(clamp(caustic*.53,0.,1.),4.)*(1.-cover))*s.forward.w;
  }
  let z=s.extent.x;
  if(reflected.z>.06&&p.z<=z+.81){
    let virtualP=p+reflected*((z-p.z)/reflected.z);
    let uv=original(virtualP*vec3f(1,-1,1));
    if(uv.x>=240.&&uv.x<=672.&&uv.y>=727.&&uv.y<943.){
      let mask=labelAt(uv).b;
      let image=sampleFilm(uv);
      let specular=unmixLeaf(uv,image,underCrown(uv));
      let t=smoothstep(784.,844.,uv.y);
      let colour=mix(image,specular.rgb,t*.215);
      let dye=clamp((.598-image.g)*3.0,0.,1.);
      let ember=smoothstep(-.19,.064,image.r-image.b);
      let fade=.69+.31*(1.-smoothstep(834.,916.,uv.y));
      let strength=mix(1.,fade*max(ember,dye),parallax());
      result=mix(result,colour*(1.+s.forward.w*clamp(.27*gradient.z,-.15,.17)),mask*strength);
    }
  }
  let glint=clamp(gradient.y*.72-gradient.z*.35,-.075,.14);
  return result+vec3f(glint);
}
@fragment fn fragment(v:Varying)->@location(0) vec4f{
  if(v.kind==0u){
    if(v.p.y<-.001){discard;}
    return vec4f(skyPaint(v.p,original(v.p)),1.);
  }
  if(v.kind==1u){return vec4f(waterPaint(v.p),1.);}
  if(v.kind>=5u){
    let close=parallax()*mix(.45,.93,smoothstep(.78,5.7,s.eye.z));
    if(close<.007){discard;}
    if(v.kind==6u){
      let bark=vec3f(.031,.024,.028)+vec3f(.20,.153,.078)*v.light*(.75+.6*noise(v.uv));
      return vec4f(bark,close*.82);
    }
    let tint=select(vec3f(1.03,1.01,.86),vec3f(.82,1.10,.69),v.kind==7u);
    let albedo=sampleFilm(v.uv)*tint;
    let warm=vec3f(1.,.907,.731)*pow(v.light,3.5);
    return vec4f(albedo*(.58+.80*v.light)+warm*.41,close);
  }
  if(v.kind==4u){
    let bark=noise(vec2f(v.uv.y*.33,v.uv.x*2.));
    let highlight=smoothstep(.32,1.,-v.uv.x)*(.25+.68*bark);
    let a=1.-smoothstep(.74,1.08,abs(v.uv.x));
    return vec4f(vec3f(.062,.048,.051)+vec3f(.052,.031,.012)*bark+highlight*vec3f(.97,.91,.81),a);
  }
  if(any(v.uv<vec2f(0.))||any(v.uv>=size)){discard;}
  let mask=labelAt(v.uv);
  let alpha=select(mask.g,mask.r,v.kind==2u);
  if(alpha<.002){discard;}
  var colour=sampleFilm(v.uv);
  if(v.kind==3u){
    let fg=unmixLeaf(v.uv,clarity(v.uv,colour),underCrown(v.uv));
    return vec4f(fg.rgb,alpha*fg.a);
  }
  return vec4f(colour,alpha);
}
// Analytic ballistics keep droplets synchronized with the surface impulses.
struct Sprite {
  @builtin(position) pos:vec4f,
  @location(0) xy:vec2f,
  @location(1) tint:vec4f,
  @location(2) @interpolate(flat) pebble:u32
}
@vertex fn particle(@builtin(vertex_index) vi:u32,@builtin(instance_index) n:u32)->Sprite{
  let corner=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1));
  let uv=corner[vi];
  var centre=s.pebble.xyz;
  var radius=s.pebble.w;
  var tint=vec4f(.16,.21,.25,1);
  if(n!=0u){
    let e=s.hits[(n-1u)/28u];
    let seed=f32(n);
    let a=seed*2.399963+e.z;
    let t=s.eye.w-e.z;
    let speed=(.48+hash(vec2f(seed,.24))*.76)*e.w;
    let vertical=(1.26+hash(vec2f(seed,.86))*1.36)*e.w;
    let y=vertical*t-4.905*t*t;
    centre=vec3f(e.x+sin(a)*speed*t,y+.008,e.y+cos(a)*speed*t);
    radius=select(.0,(.0022+.0038*hash(vec2f(a,seed)))*e.w,y>-.001&&t>=0.&&t<.9&&e.w>.001);
    tint=vec4f(.92,.98,1.,.86);
  }
  let xy=uv*vec2f(1,select(1.38,.68,n==0u));
  let pos=clip(centre+radius*(s.right.xyz*xy.x+s.up.xyz*xy.y));
  return Sprite(pos,uv,tint,select(0u,1u,n==0u));
}
@fragment fn drops(v:Sprite)->@location(0) vec4f{
  let d=dot(v.xy,v.xy);
  if(d>1.){discard;}
  let norm=vec3f(v.xy,sqrt(max(0.,1.-d)));
  let l=max(dot(norm,normalize(vec3f(.28,.85,-.34))),0.);
  var rgb=v.tint.rgb*(.65+l);
  if(v.pebble==0u){rgb+=vec3f(pow(l,4.)+.32*d);}
  return vec4f(rgb,v.tint.w*(1.-smoothstep(.68,1.,d)));
}
