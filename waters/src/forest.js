// Instanced Unreal meshes and a fixed sunlight shadow atlas. All lighting here is linear.
export const frame = /* wgsl */ `
struct Frame {
  vp:mat4x4f,
  inverse:mat4x4f,
  sunVP:mat4x4f,
  eye:vec4f,
  sun:vec4f,
  screen:vec4f,
  tune:vec4f,
}
@group(0) @binding(0) var<uniform> f:Frame;
@group(0) @binding(1) var zsun:texture_depth_2d;
@group(0) @binding(2) var shadowSamp:sampler_comparison;
@group(0) @binding(3) var ambientField:texture_3d<f32>;
@group(0) @binding(4) var trilinear:sampler;
@group(0) @binding(5) var moss:texture_2d<f32>;
@group(0) @binding(6) var mossN:texture_2d<f32>;
@group(0) @binding(7) var mossGold:texture_2d<f32>;
@group(0) @binding(8) var mossGoldN:texture_2d<f32>;
fn sunXYZ(q:vec3f)->vec3f {
  let p=f.sunVP*vec4f(q,1.);
  return p.xyz*vec3f(.5,-.5,1)+vec3f(.5,.5,0);
}
fn skyOcclusion(p:vec3f)->f32{
  let uv=(p+vec3f(12,4.5,19.2))/vec3f(24,19.2,38.4);
  let inside=clamp(min(min(min(uv.x,uv.y),uv.z),1.-max(max(uv.x,uv.y),uv.z))*14.,0.,1.);
  return mix(.72,textureSampleLevel(ambientField,trilinear,clamp(uv,vec3f(.008),vec3f(.992)),0.).r,inside);
}
fn hash(p:vec2f)->f32{
  var p3 = fract(vec3f(p.xyx)*.1031);
  p3 += vec3f(dot(p3,p3.yzx+33.33));
  return fract((p3.x+p3.y)*p3.z);
}
fn noise(p:vec2f)->f32{
  let i=floor(p); let a=fract(p); let w=a*a*(3.-2.*a);
  return mix(mix(hash(i),hash(i+vec2f(1,0)),w.x),mix(hash(i+vec2f(0,1)),hash(i+vec2f(1)),w.x),w.y);
}
fn falloff(q:vec3f)->f32 {return exp(-dot(q,q));}
fn world(uv:vec2f,z:f32)->vec3f{
  let v=f.inverse*vec4f(2.*uv.x-1.,1.-2.*uv.y,z,1);
  return v.xyz/v.w;
}
fn vis(p:vec3f,n:vec3f)->f32 {
  let t=sunXYZ(p+n*.021);
  let r=vec2f(1.1)/vec2f(textureDimensions(zsun));
  let z=t.z-.00022;
  let o=vec2f(.775,.413)*r;
  var sum=textureSampleCompareLevel(zsun,shadowSamp,t.xy+o,z);
  sum+=textureSampleCompareLevel(zsun,shadowSamp,t.xy-o,z);
  sum+=textureSampleCompareLevel(zsun,shadowSamp,t.xy+vec2f(o.y,-o.x),z);
  sum+=textureSampleCompareLevel(zsun,shadowSamp,t.xy+vec2f(-o.y,o.x),z);
  return select(sum*.25,1.,any(abs(t.xy-.5)>vec2f(.5)));
}
struct ScreenVert { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn plane(@builtin(vertex_index) i:u32)->ScreenVert{
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return ScreenVert(vec4f(p*vec2f(2,-2)+vec2f(-1,1),0,1),p);
}
`;
export const forest = frame + /* wgsl */ `
struct Material {kind:f32, wind:f32, ao:f32, style:f32};
@group(1) @binding(0) var albedo:texture_2d<f32>;
@group(1) @binding(1) var normalTex:texture_2d<f32>;
@group(1) @binding(2) var<uniform> mat:Material;
struct VIn {
  @location(0) p:vec3f,
  @location(1) normal:vec4f,
  @location(2) uv:vec2f,
  @location(3) mx:vec3f,
  @location(4) my:vec3f,
  @location(5) mz:vec3f,
  @location(6) offset:vec3f,
}
struct VOut {
  @builtin(position) cp:vec4f,
  @location(0) pos:vec3f,
  @location(1) n:vec3f,
  @location(2) uv:vec2f,
  @location(3) local:vec3f,
}
@vertex fn place(v:VIn)->VOut{
  let raw=v.mx*v.p.x+v.my*v.p.y+v.mz*v.p.z;
  var p=raw+v.offset;
  let norm=select(v.normal.xyz,vec3f(0,1,0),dot(v.normal.xyz,v.normal.xyz)<.025);
  let n=normalize(v.mx*(norm.x/dot(v.mx,v.mx))+v.my*(norm.y/dot(v.my,v.my))+v.mz*(norm.z/dot(v.mz,v.mz)));
  let tag=fract(sin(dot(v.offset.xz,vec2f(103.83,74.15)))*721.014);
  let h=clamp((length(raw)+.028)*1.15,0.,1.);
  if(mat.kind==5. && v.offset.y<-.56){
    // Let the submerged plants bow into the flow and unfurl wider blades.
    let w=smoothstep(.15,1.78,raw.y);
    let lean=w*(.17+.36*tag);
    p.x-=sign(v.offset.x)*lean;
    p.z+=lean*(.31+.16*sin(.98*f.eye.w+p.x*1.29));
    p.y-=.22*lean;
  }
  if(mat.wind>0.){
    let t=f.eye.w;
    let breeze=sin(p.x*.91+p.z*.48+t*1.19)+sin(p.z*1.81+p.y*1.3-t*2.04)*.31;
    let flutter=sin(p.z*6.1+p.x*7.22+t*3.1);
    p+=h*mat.wind*vec3f(breeze+.22*flutter, .26*flutter, -.33*breeze);
  }
  return VOut(f.vp*vec4f(p,1),p,n,v.uv,vec3f(tag,h,raw.y));
}
@fragment fn shadow(v:VOut){
  let cut=textureSample(albedo,trilinear,v.uv).a;
  if(mat.kind>=2. && mat.kind<4. && cut<.47){discard;}
}
fn mapped(n:vec3f,p:vec3f,uv:vec2f,m:vec2f)->vec3f{
  let dx=dpdx(p);let dy=dpdy(p);
  let ux=dpdx(uv);let uy=dpdy(uv);
  let q=cross(dy,n);let r=cross(n,dx);
  let t=q*ux.x + r*uy.x; let b=q*ux.y + r*uy.y;
  let inv=inverseSqrt(max(max(dot(t,t),dot(b,b)),1e-14));
  return normalize(n*sqrt(max(.055,1.-dot(m,m)))+inv*(t*m.x+b*m.y));
}
@fragment fn ground(v:VOut)->@location(0) vec4f{
  let p=v.pos; let uv=v.uv;
  let sampleColor=textureSampleBias(albedo,trilinear,uv,-.31);
  let map=textureSample(normalTex,trilinear,uv).rg*2.-1.;
  let leaf=mat.kind==2. || mat.kind==3. || mat.kind>4.;
  let V=normalize(f.eye.xyz-p);
  let L=f.sun.xyz;
  let d=distance(f.eye.xyz,p);
  let back=dot(v.n,V)<0.;
  let n0=select(v.n,-v.n,back)*inverseSqrt(max(dot(v.n,v.n),.00001));
  let muv=(p.xz+p.y*vec2f(.655,.37))*.68;
  let mt=textureSample(moss,trilinear,muv).rgb;
  let mm=textureSample(mossN,trilinear,muv*1.15).rg*2.-1.;
  var mn=mapped(n0,p,muv,mm*.64);
  var golden=mt;
  if(mat.kind==0. || mat.kind==4.){
    // Blend the natural scan on all three axes to retain fine texture on overhangs.
    let w0=pow(abs(n0),vec3f(5.));
    let w=w0/max(.00001,w0.x+w0.y+w0.z);
    let q=p*1.19;
    let gold1=textureSampleBias(mossGold,trilinear,q.yz,-.42).rgb;
    let gold2=textureSampleBias(mossGold,trilinear,q.zx,-.42).rgb;
    let gold3=textureSampleBias(mossGold,trilinear,q.xy,-.42).rgb;
    let mic1=textureSample(mossGoldN,trilinear,q.yz).rg*2.-1.;
    let mic2=textureSample(mossGoldN,trilinear,q.zx).rg*2.-1.;
    let mic3=textureSample(mossGoldN,trilinear,q.xy).rg*2.-1.;
    golden=gold1*w.x+gold2*w.y+gold3*w.z;
    mn=normalize(mn+(vec3f(0.,mic1)*w.x+vec3f(mic2.y,0.,mic2.x)*w.y+vec3f(mic3,0.)*w.z)*.71);
  }
  let tn=mapped(n0,p,uv,map*.84);
  var N=select(n0,tn,mat.kind==0.||mat.kind==4.);
  if(f.screen.z>.5 && select(p.y>.025,p.y<-.025,f.eye.y<0.)){discard;}
  if(leaf && sampleColor.a<mix(.41,.24,smoothstep(5.0,28.,d))){discard;}
  let seed=v.local.x;
  var base=sampleColor.rgb;
  let mLum=dot(mt,vec3f(.27,.65,.08));
  let glow=falloff((p-vec3f(-1.65,1.,-16.))/vec3f(2.5,5.,2.6));
  let wet=clamp(1.-smoothstep(-.14,.52,p.y+mt.g*.61)+glow,0.,1.);
  var gloss=.08;
  var rough=.78;
  var mossWeight=0.;
  if(mat.kind==0.){
    let lum=dot(base,vec3f(.29,.58,.13));
    base=mix(base,lum*vec3f(1.03,.984,.86),.28);
    let streak=noise(p.xz*1.06+p.y*.65);
    let thriving=.037+clamp(n0.y,-.39,1.)*.59+mat.style*.72+(.32+streak*.45)*(mLum*5.1-.26)+.33*(streak-.45)+.64*(golden.g-.23);
    let grit=smoothstep(1.57,3.49,p.x)*(1.-smoothstep(.24,.81,p.y))*smoothstep(-.19,.071,p.y);
    let veg=smoothstep(.29,.59,thriving+max(base.g-base.r,0.)*2.2)*smoothstep(-.26,.22,p.y)*(1.-.98*grit);
    mossWeight=veg;
    let chlorophyll=mix(vec3f(.20,.427,.089),vec3f(.536,.725,.166),smoothstep(.13,.72,streak*.62+seed*.29+max(n0.y,0.)*.13));
    let mossy=chlorophyll*(.009+lum*.18+pow(max(.002,golden.g),1.31)*(.91+5.6*mLum));
    base=mix(base*vec3f(.93,.88,.81)*(.68+golden.r*1.23),mossy,veg*.97);
    base=mix(base,lum*vec3f(.94,.86,.724)*(.76+golden.r*1.94),grit*.94);
    N=normalize(mix(tn,mn,veg*.87));
    base*=mix(1.,.49,wet);
    gloss=mix(.13,1.4,wet)*(1.-veg*.77);
    rough=mix(.56,.21,wet);
  }else if(mat.kind==1.){
    base*=vec3f(.55,.6,.49);
    N=normalize(n0+vec3f(mm.x,0.,mm.y)*.13);
    rough=.67;
  }else if(mat.kind==4.){
    let y=smoothstep(.04,.89,p.y);
    let s=dot(base,vec3f(.25,.65,.1));
    base=mix((.105+s*3.21)*vec3f(1.,.704,.375)*(.76+golden.g*.96),base*.74,y);
    base*=mix(.61,.93,smoothstep(-.17,.5,p.y));
    base=mix(base,mt*vec3f(.47,.61,.19),smoothstep(.74,1.75,p.y));
    rough=.56;
    gloss=.135+.61*wet;
  }else{
    let l=max(.012,dot(base,vec3f(.27,.36,.37)));
    let lime=clamp(.14+.73*seed+mat.style,0.,1.);
    base=(l*1.07+max(base.g,base.b)*.49+.008)*mix(vec3f(.216,.68,.202),vec3f(.66,.94,.143),lime)*1.18;
    base*=.63+.37*v.local.y;
    let young=clamp(.8*(seed-.3)+.37*(p.y-3.)*.21,0.,1.);
    base*=mix(vec3f(.99,.974,.956),vec3f(1.28,.996,.86),young);
    if(mat.kind==3.){base=vec3f(1.,.21,.46)*(.43+l*1.74);}
    rough=.37;
    gloss=.51;
  }
  if(mat.kind>4.){
    let ribs=1.-smoothstep(.014,.037,abs(uv.x-.5));
    let stripe=sin(uv.y*126.-abs(uv.x-.5)*31.);
    let vein=pow(abs(stripe),9.);
    let sheen=clamp(uv.y+.15,0.,1.);
    let l=.63+.38*seed+.13*sheen+.76*mLum;
    base=mix(vec3f(.026,.096,.024),vec3f(.135,.296,.039),seed*.75)*l;
    if(mat.kind==6.){
      base=mix(vec3f(.045,.137,.035),vec3f(.141,.108,.051),smoothstep(.82,.945,seed))*l*mix(.77,1.4,seed);
    }
    if(mat.kind==8.){base*=.7;}
    if(p.y<-.03 && mat.kind==5.){
      let flank=abs(uv.x-.5)*2.;
      let scale=vec2f(2.91,6.13);
      let cloud=noise(uv*scale+seed*22.+p.yz*1.9);
      let fleck=noise(uv*scale*3.63+seed*44.);
      let rust=smoothstep(.49,.79,cloud*.51+fleck*.28+flank*.33);
      base=mix(vec3f(.044,.086,.029),vec3f(.108,.068,.031),rust);
      base*=mix(.51,1.58,smoothstep(.0,.137,mLum))*(.61+.51*cloud+.22*fleck);
    }
    base*=.77+.31*sheen+.051*stripe+.075*vein+ribs*.48;
    let mottling=noise(vec2f(4.,6.3)*uv+seed*19.);
    base*=.69+.35*mottling+min(.23,1.35*mLum);
    if(mat.kind==6.){base*=1.11;}
    if(mat.kind==5. && p.y>.03){base*=vec3f(1.15,.927,.95);}
    N=normalize(n0+vec3f(.42*mm.x,.28*mm.y,.041*stripe));
    rough=.305;
    gloss=.79;
    if(mat.kind==7.){base=mix(vec3f(.98,.17,.36),vec3f(.99,.64,.76),uv.y)*1.16;}
  }
  let ao=skyOcclusion(p+n0*.16);
  let shadow=vis(p,N);
  let nl=clamp(dot(N,L),0.,1.);
  let hemi=N.y*.45+.55;
  let high=clamp((p.y-2.)*.088,0.,1.);
  let halfV=normalize(L+V);
  let nv=clamp(dot(N,V),0.,1.);
  let fresnel=.032+.968*pow(1.-nv,5.);
  let trans=clamp(-dot(V,L),0.,1.);
  let incidence=select(nl,.19+.53*abs(dot(n0,L))+.45*trans*trans,leaf);
  let spec=pow(max(dot(N,halfV),0.),max(6.,2./(rough*rough*rough)-1.));
  // Secondary light bounced from the opening and pale river stones
  let glade=falloff((p-vec3f(3.34,.22,-2.37))/vec3f(1.97,1.6,4.76));
  let bamboo=falloff((p-vec3f(4.56,7.6,1.1))/vec3f(2.9,2.03,5.17));
  let nearMoss=falloff((p-vec3f(-2.26,1.89,6.51))/vec3f(1.97,1.06,1.46));
  let overhang=falloff((p-vec3f(-4.07,5.8,3.7))/vec3f(2.23,3.44,3.76));
  let opening=falloff((p-vec3f(.29,6.1,-5.3))/vec3f(2.47,4.09,2.63));
  let drift=falloff((p-vec3f(-1.,8.,-10.))/vec3f(4.7,5.2,4.65));
  let dapple=smoothstep(.28,.73,noise(p.xz*2.1+p.y*vec2f(.72,.51))*.63+noise(p.xz*5.4+p.y*1.7)*.37);
  let amp=(.056+.98*ao)*(.36+.67*hemi);
  let sky=vec3f(.5,.65,.68)*amp*mix(.47,.84,high)*f.tune.y;
  let groundBounce=vec3f(.044,.061,.031)*(.34+.84*ao)+vec3f(.21,.16,.079)*glade*.8;
  let sunlight=shadow*f.sun.w;
  let sideGlow=falloff((p-vec3f(-2.56,3.24,6.42))/vec3f(.76,3.29,1.73));
  let shaft=falloff((p-vec3f(-.54,8.,-.3))/vec3f(2.45,3.2,7.8));
  let silt=falloff((p-vec3f(5.23,.53,2.61))/vec3f(1.4,1.09,2.29));
  let leftBank=falloff((p-vec3f(-2.74,2.86,2.61))/vec3f(.97,2.6,4.22));
  let glint=falloff((p-vec3f(1.08,4.7,-5.4))/vec3f(.59,2.93,2.41));
  let canopy=falloff((p-vec3f(5.5,3.56,2.16))/vec3f(2.41,2.92,1.8));
  let shelfLight=falloff((p-vec3f(1.37,1.51,-5.38))/vec3f(.72,1.93,1.12));
  let overhead=falloff((p-vec3f(.07,8.3,-3.3))/vec3f(1.99,3.5,5.6));
  let filtered=(.44+.86*dapple)*(.62+.46*ao);
  let spots=glade*(.32+1.54*dapple)+drift*(.22+.57*dapple)+filtered*(bamboo*2.17+nearMoss*.42+overhang*.18+opening*1.44+sideGlow*.98+shaft*1.72+silt*.81+leftBank*.78+glint*2.74+canopy*.38+shelfLight*.76+overhead*1.07);
  let direct=vec3f(1.,.923,.718)*(sunlight*incidence+spots*(.23+.76*hemi));
  var c=base*(sky+groundBounce+direct);
  if(leaf){
    c+=base*vec3f(1.,1.02,.45)*(.18+trans*.46)*sunlight;
    c*=.7+.45*ao;
  }
  c+=vec3f(1.,.975,.88)*gloss*spec*(.076+.95*fresnel)*(.12+sunlight+spots);
  c+=sky*fresnel*gloss*.41;
  if(p.y<0.){
    c*=vec3f(.81,1.,.88);
  }
  let density=1.-exp(-f.tune.z*d*d);
  let veil=vec3f(.251,.354,.329)*(.086+.79*ao+drift*.11);
  return vec4f(mix(c,veil,density),1.);
}
@fragment fn sky(v:ScreenVert)->@location(0) vec4f{
  let ray=normalize(world(v.uv,1.)-f.eye.xyz);
  let halo=pow(max(0.,dot(ray,f.sun.xyz)),25.);
  return vec4f(mix(vec3f(.64,.79,.76),vec3f(.4,.62,.96),clamp(ray.y,0.,1.))+vec3f(1.,.87,.6)*halo*3.5,1.);
}
`;
