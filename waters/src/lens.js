import {frame} from './forest.js';
export const lens = frame + /* wgsl */ `
@group(1) @binding(0) var sceneColor:texture_2d<f32>;
@group(1) @binding(1) var sceneZ:texture_depth_2d;
@group(1) @binding(2) var linearClamp:sampler;
struct History { m:mat4x4f, eye:vec4f, dt:vec4f }
@group(1) @binding(3) var last:texture_2d<f32>;
@group(1) @binding(4) var<uniform> previous:History;
struct Output { @location(0) display:vec4f,@location(1) history:vec4f }
fn sat(x:f32)->f32{return clamp(x,0.,1.);}
fn hdr(uv:vec2f)->vec3f{return textureSampleLevel(sceneColor,linearClamp,uv,0.).rgb;}
fn depth(uv:vec2f)->f32{return textureLoad(sceneZ,vec2i(clamp(uv*f.screen.xy,vec2f(0),f.screen.xy-1.)),0);}
fn curve(x:vec3f)->vec3f{
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),vec3f(0),vec3f(1));
}
fn lum(x:vec3f)->f32{return dot(x,vec3f(.299,.587,.114));}
fn soften(uv:vec2f,px:vec2f)->vec3f{
  let c=hdr(uv);
  let a=hdr(uv+px*vec2f(.6,.6));
  let b=hdr(uv+px*vec2f(-.6,.6));
  let r=hdr(uv+px*vec2f(.6,-.6));
  let l=hdr(uv+px*vec2f(-.6,-.6));
  let mn=min(min(lum(a),lum(b)),min(lum(r),lum(l)));
  let mx=max(max(lum(a),lum(b)),max(lum(r),lum(l)));
  let local=(a+b+r+l)*.25;
  let gradient=smoothstep(.2,.73,(mx-mn)/(mx+.113));
  // Avoid sharp halos around foliage against the sky.
  let high=clamp(c-local,-c*.41,(vec3f(.038)+c)*.49);
  return max(vec3f(0.),c+high*mix(.395,.074,gradient));
}
fn ambient(uv:vec2f,q:vec3f,n:vec3f,d:f32,seed:f32)->f32{
  var sum=0.;
  let radius=clamp(1./max(2.,d),.012,.16)*.64;
  for(var i=0u;i<10u;i++){
    let a=f32(i)*2.39996+seed*6.28;
    let u=uv+vec2f(cos(a)*f.screen.y/f.screen.x,sin(a))*radius*(.095+.091*f32(i));
    let v=world(u,depth(u))-q;
    let r=max(length(v),.00001);
    sum+=max(0.,dot(n,v)/r-.145)*sat(1.-r*1.22)*smoothstep(.008,.038,r);
  }
  return clamp(1.-sum*.17,.37,1.);
}
fn lightMist(eye:vec3f,ray:vec3f,d:f32,j:f32)->vec3f{
  let step=min(d,39.)/20.;
  var light=vec3f(0.);
  let halo=pow(sat(dot(f.sun.xyz,ray)),5.);
  let dir=vec3f(.989,1.,.874)*(.0076+.037*halo);
  let haze=vec3f(.00131,.00159,.00134);
  for(var i=0u;i<20u;i++){
    let r=step*(f32(i)+j);
    let p=eye+ray*r;
    let sc=sunXYZ(p);
    let sun=textureSampleCompareLevel(zsun,shadowSamp,sc.xy,sc.z-.00006);
    let mist=falloff((p-vec3f(-.076,7.9,-11.7))/vec3f(2.83,4.84,4.69));
    let cloud=falloff((p-vec3f(-1.6,.52,-15.6))/vec3f(2.2,.79,2.7));
    // Thin, angled beams pick out the humid air in the break in the canopy.
    let m=p.xz-vec2f(-.135,-.31)*p.y;
    let beam=exp(-dot(pow(abs(m-vec2f(-.69,-6.72)),vec2f(2.)),vec2f(8.91,.75)))+
             .8*exp(-dot(pow(abs(m-vec2f(1.44,-8.64)),vec2f(2.)),vec2f(3.73,.41)))+
             .57*exp(-dot(pow(abs(m-vec2f(.69,-8.04)),vec2f(2.)),vec2f(17.2,.75)));
    let v=.113+1.08*mist+cloud*.077+beam*1.31;
    light+=step*vec3f(.0111,.01186,.00983)*(beam*mist)*smoothstep(.36,7.36,p.y);
    light+=step*(sun*dir*v+haze*(mist*1.41+cloud*.63))*smoothstep(.2,5.7,r);
  }
  return light;
}
@fragment fn grade(v:ScreenVert)->Output{
  let uv=v.uv;
  let px=1./f.screen.xy;
  let z=depth(uv);
  let p=world(uv,z);
  let eye=f.eye.xyz;
  let ray=normalize(p-eye);
  let planeD=-eye.y/ray.y;
  let onWater=planeD>0. && planeD<length(p-eye);
  let d=select(length(p-eye),planeD,onWater);
  let n0=normalize(cross(dpdy(p),dpdx(p)));
  let n=select(n0,-n0,dot(n0,ray)>0.);
  let j=fract(52.982*fract(dot(floor(v.pos.xy)+vec2f(f.screen.w%32.)*5.588238,vec2f(.06711056,.00583715))));
  var c=soften(uv,px);
  if(!onWater && z<.9998){
    c*=ambient(uv,p,n,d,j);
  }
  if(eye.y>0.){
    c+=lightMist(eye,ray,d,j)*f.tune.w*min(1.,eye.y*14.);
  }
  // A small, energy limited halo around the brightest openings.
  var bloom=vec3f(0);
  for(var i=0;i<8;i++){
    let a=f32(i)*2.39996;
    let tap=hdr(uv+px*(3.+1.68*f32(i))*vec2f(cos(a),sin(a)));
    bloom+=tap*smoothstep(.39,1.9,lum(tap));
  }
  c+=min(bloom,vec3f(14.))*.009;
  let vignette=1.-.11*dot((uv-.5)*1.47,(uv-.5)*1.47);
  c*=vignette*f.tune.x;
  c*=vec3f(1.133,.983,1.135);
  c=curve(max((c-vec3f(.0127)) * 1.139,vec3f(0)));
  c=mix(vec3f(lum(c)),c,1.001);
  c=pow(max(c,vec3f(.000003)),vec3f(1./2.2));
  // Resolve in display space. Reject points hidden in the previous view and
  // favour the current sample for fast ripples, breaks in the leaf canopy and foam.
  let w=eye+ray*d;
  if(previous.eye.w>.5){
    let proj=previous.m*vec4f(w,1.);
    let u=proj.xy/proj.w*vec2f(.5,-.5)+.5;
    if(proj.w>.03 && all(u>vec2f(0.)) && all(u<vec2f(1.))){
      let samplePast=textureSampleLevel(last,linearClamp,select(u,uv,previous.dt.y>.5),0.);
      let d0=length(w-previous.eye.xyz);
      let diff=abs(samplePast.a-d0)/(.039+d0*.023);
      let change=abs(lum(samplePast.rgb)-lum(c));
      let motion=length((u-uv)*f.screen.xy);
      let occlusion=smoothstep(.56,2.31,diff);
      let reactive=smoothstep(.095,.33,change);
      let trust=select(mix(.64,.52,smoothstep(1.1,35.,motion)),.856,previous.dt.y>.5);
      var factor=trust*(1.-.67*occlusion)*(1.-.68*reactive);
      if(onWater){factor*=.365;}
      if(eye.y<0.){factor*=1.-.88*smoothstep(.017,.151,change);}
      if(w.z< -14.34 && w.y<4.86 && abs(w.x+1.65)<1.15){factor*=.19;}
      c=mix(c,samplePast.rgb,factor);
    }
  }
  return Output(vec4f(c+(j-.5)/255.,1.),vec4f(c,d));
}
`;
