// Verdant Falls. World space is measured in metres, Y up. Linear HDR in and out.
// The RG channels store the slope of a seamless, multi-directional wave
// spectrum. B is periodic turbulence. A is light density after refraction.
function makeFields(device) {
  const n = 256, mask = n - 1, count = n * n, tau = 2 * Math.PI;
  const field = () => new Float32Array(count);
  const dx = field(), dy = field(), lensX = field(), lensY = field();
  const density = field(), cloud = field();
  const phase = Float32Array.from({ length:n }, (_, i) => Math.sin(tau * i / n));
  let seed = 4758633;
  function rand() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  for (let i=0; i<74; ++i) {
    const a = rand() * tau, k = i<28 ? 3+9*rand() : 12*Math.pow(5.2,rand());
    const kx = Math.round(k*Math.cos(a)*.8), ky = Math.round(k*Math.sin(a));
    const start = Math.floor(rand()*n), amp = (.8+.4*rand())/Math.hypot(kx,ky);
    const vx = kx*amp, vy = ky*amp;
    for (let y=0; y<n; ++y) {
      for (let x=0, j=y*n, p=y*ky+start; x<n; ++x,++j,p+=kx) {
        const s = phase[p & mask];
        dx[j] += vx*s;
        dy[j] += vy*s;
        if (i<28) {
          lensX[j] += .0085*n*vx*s;
          lensY[j] += .0085*n*vy*s;
        }
      }
    }
  }

  // Trace a bundle of rays through each lens cell. Bilinear splats collect
  // energy at the folds of the refracted field, creating organic caustics.
  const sub = 3;
  for (let y=0; y<n*sub; ++y) {
    const fy = (y+.5)/sub, iy = fy|0, v = fy-iy;
    for (let x=0; x<n*sub; ++x) {
      const fx = (x+.5)/sub, ix = fx|0, u = fx-ix;
      const a = n*iy+ix, b = n*iy+((ix+1)&mask);
      const c = (a+n)&(count-1), d = (b+n)&(count-1);
      const w0 = (1-u)*(1-v), w1 = u*(1-v), w2 = (1-u)*v, w3 = u*v;
      const lx = fx+n+lensX[a]*w0+lensX[b]*w1+lensX[c]*w2+lensX[d]*w3;
      const ly = fy+n+lensY[a]*w0+lensY[b]*w1+lensY[c]*w2+lensY[d]*w3;
      const px = lx|0, py = ly|0, du = lx-px, dv = ly-py;
      const left = px&mask, right = (px+1)&mask;
      const top = (py&mask)*n, bottom = ((py+1)&mask)*n;
      density[left+top] += (1-du)*(1-dv);
      density[right+top] += du*(1-dv);
      density[left+bottom] += (1-du)*dv;
      density[right+bottom] += du*dv;
    }
  }
  for (let f=4, gain=.57; f<=128; f*=2, gain*=.56) {
    const lattice = Float32Array.from({ length:f*f }, () => rand()-.5);
    for (let y=0; y<n; ++y) {
      const fy = y*f/n, y0 = fy|0, y1 = (y0+1)%f;
      const v = fy-y0, sv = v*v*(3-2*v);
      for (let x=0; x<n; ++x) {
        const fx = x*f/n, x0 = fx|0, x1 = (x0+1)%f;
        const u = fx-x0, su = u*u*(3-2*u);
        const p = lattice[y0*f+x0]*(1-su)+lattice[y0*f+x1]*su;
        const q = lattice[y1*f+x0]*(1-su)+lattice[y1*f+x1]*su;
        cloud[y*n+x] += gain*(p*(1-sv)+q*sv);
      }
    }
  }
  let bytes = new Uint8ClampedArray(count*4);
  for (let i=0; i<count; ++i) {
    bytes[4*i] = 127.5+10.4*dx[i];
    bytes[4*i+1] = 127.5+9.2*dy[i];
    bytes[4*i+2] = 127.5+270*cloud[i];
    bytes[4*i+3] = 255*(1-Math.exp(-density[i]*.42/(sub*sub)));
  }
  const tex = device.createTexture({
    label:'Surface waves and caustics', size:[n,n], mipLevelCount:Math.log2(n)+1,
    format:'rgba8unorm', usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST
  });
  for (let w=n, mip=0; ; w>>=1, ++mip) {
    device.queue.writeTexture({texture:tex,mipLevel:mip},bytes,{bytesPerRow:w*4},[w,w]);
    if (w === 1) break;
    const small = new Uint8ClampedArray(w*w);
    for (let y=0; y<w/2; ++y) for (let x=0; x<w/2; ++x) {
      const i = (y*w+x)*8, j = (y*w/2+x)*4;
      for (let k=0; k<4; ++k) {
        small[j+k]=(bytes[i+k]+bytes[i+4+k]+bytes[i+4*w+k]+bytes[i+4*w+4+k])*.25;
      }
    }
    bytes = small;
  }
  return tex;
}

const shader = `
struct WaterFrame {
  vp: mat4x4f,
  invVP: mat4x4f,
  mirrorVP: mat4x4f,
  eyeTime: vec4f,
  flags: vec4f, // mirror, width, height, eye height
  sunVP: mat4x4f,
  sunDir: vec4f, // xyz: direction, w: shadow map available
}
@group(0) @binding(0) var<uniform> view: WaterFrame;
@group(0) @binding(1) var waveSampler: sampler;
@group(0) @binding(2) var waves: texture_2d<f32>;
@group(1) @binding(0) var screenSampler: sampler;
@group(1) @binding(1) var sceneColor: texture_2d<f32>;
@group(1) @binding(2) var sceneDepth: texture_depth_2d;
@group(1) @binding(3) var mirrorColor: texture_2d<f32>;
@group(1) @binding(4) var mirrorDepth: texture_depth_2d;
@group(1) @binding(5) var sunDepth: texture_depth_2d;
@group(1) @binding(6) var sunCompare: sampler_comparison;

const fogColor = vec3f(.216, .31, .30);
const lip = vec3f(-1.65, 4.49, -16.8);
const plunge = vec2f(-1.65, -15.8);
const airWater = .7501875;

fn rnd(n: f32) -> f32 {
  var p = fract(vec3f(n) * vec3f(.1031, .1030, .0973));
  p += vec3f(dot(p, p.yzx + vec3f(33.33)));
  return fract((p.x + p.y) * p.z);
}
fn random3(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(.1031, .11369, .13787));
  q += vec3f(dot(q, q.yxz + vec3f(19.19)));
  return fract((q.xxy + q.yxx) * q.zyx);
}
fn quadCorner(i: u32) -> vec2f {
  let v = i % 6u;
  let id = min(v, 6u-v);
  return vec2f(f32(id & 1u), f32(id >> 1u));
}
fn airFog(rgb: vec3f, d: f32) -> vec3f {
  return mix(fogColor, rgb, exp(-.000137*d*d));
}
fn removeAirFog(rgb: vec3f, d: f32) -> vec3f {
  return max((rgb - fogColor) * exp(min(.00016*d*d, 1.7)) + fogColor, vec3f(0));
}
fn mistNoise(p: vec2f, lod: f32) -> f32 {
  return textureSampleLevel(waves, waveSampler, p, lod).b;
}
fn unit3(v: vec3f) -> vec3f {
  return v * inverseSqrt(max(dot(v,v), .0000001));
}
fn imageUV(clip: vec4f) -> vec2f {
  return vec2f(.5,-.5) * clip.xy / max(clip.w,.0001) + vec2f(.5);
}
fn submerged(p: vec3f) -> bool {
  return p.y < -.002;
}
fn directSun(p: vec3f) -> f32 {
  if (view.sunDir.w < .5) { return .45; }
  let s = view.sunVP*vec4f(p,1.);
  let uv = s.xy*vec2f(.5,-.5)+vec2f(.5);
  let z = s.z-.00028;
  return textureSampleCompareLevel(sunDepth,sunCompare,uv,z);
}
fn sunPatch(p: vec3f) -> f32 {
  let a = vec3f(.019,.025,.039);
  let b = vec3f(.039,.025,-.019);
  return .25*(directSun(p+a)+directSun(p-a)+directSun(p+b)+directSun(p-b));
}

// Time-of-flight coordinates stretch the ribbons as gravity accelerates them.
struct FallV {
  @builtin(position) pos: vec4f,
  @location(0) p: vec3f,
  @location(1) st: vec2f,
  @location(2) @interpolate(flat) id: u32,
}
@vertex fn vsFall(@builtin(vertex_index) vi: u32, @builtin(instance_index) id: u32) -> FallV {
  let yarn = id >= 3u;
  let nx = select(14u, 2u, yarn);
  let tile = vi / 6u;
  let st = (vec2f(f32(tile % nx), f32(tile / nx)) + quadCorner(vi)) / vec2f(f32(nx), 44.);
  let u = st.x * 2. - 1.;
  let t = mix(-.36, 1.035, st.y);
  let age = max(t, 0.);
  let seed = f32(id) * 9.219 + .35;
  let h = random3(vec3f(seed, seed*.91, seed+4.));
  let spin = t - view.eyeTime.w * (1.044 + h.y * .06);
  let pulse = sin(spin*26.+h.z*12.) * .7 + sin(spin*43.+h.y*13.) * .3;
  let crosswind = (.011+.014*age)*sin(spin*11.7 + .53) + .029*age*age;
  let width = .56-.14*sin(age*2.36)+age*age*.098;
  var x = u * width + (.014+.037*age)*pulse + .024*sin(spin*6.+9.*u)*age;
  var z = t + (f32(id) - 1.)*.086 + .086*sin(x*9. + t*2.6) + .04*pulse*age;
  if (yarn) {
    let center = (h.x*2.-1.) * width * .93;
    let stray = (h.y - .5) * age * age;
    let offset = vec2f(center + stray * .24, t + .012 + .22*(h.z - .5) + stray*.72);
    let toEye = view.eyeTime.xz - lip.xz - offset;
    let tangent = vec2f(toEye.y,-toEye.x) * inverseSqrt(max(.001, dot(toEye,toEye)));
    let halfWidth = (.004 + .048*h.z*h.z) * (.84 + .64*pulse+.16*age);
    let draft = .027*sin(spin*8.1+h.x*4.)+.019*sin(spin*18.1+h.y*4.);
    let p = offset + tangent * (u * halfWidth+age*draft) + vec2f(.039,.071)*pulse*age;
    x = p.x;
    z = p.y;
  }
  let rise = (.012*sin(13.*x+18.*spin)+.016*sin(24.*x-3.)+.011*cos(x*9.)
      - .21*x*x - .033*x - .029) * (1.-smoothstep(0.,.4,age));
  let p = lip + vec3f(x + crosswind, rise - lip.y * age * (.065 + .935*age), z);
  var o: FallV;
  o.pos = view.vp * vec4f(p,1.);
  o.st = vec2f(u, t);
  o.p = p;
  o.id = id;
  return o;
}
fn shadeFall(i: FallV) -> vec4f {
  let u = i.st.x;
  let t = max(0.,i.st.y);
  let fine = i.id >= 3u;
  let h = rnd(f32(i.id) * 3.12 + .71);
  let ft = i.st.y - view.eyeTime.w * (1.044+.046*h);
  let x = u * select(.51,.059,fine) + h*1.53;
  let drift = .031*t*sin(17.6*ft+5.*u) + .007*sin(12.4*ft+7.4*h);
  let q = vec2f(x+drift,ft);
  let pack = textureSample(waves, waveSampler, q*vec2f(1.,.51)).b;
  let streak = textureSample(waves, waveSampler, q*vec2f(5.13,.83)+vec2f(.032*pack, h)).b;
  let wisps = textureSample(waves, waveSampler, q*vec2f(20.,2.9)+vec2f(.069*pack, u*.011)).b;
  let beads = textureSample(waves, waveSampler, q*vec2f(42.,13.2)+vec2f(.09*wisps,0.)).b;
  let flowNoise = textureSample(waves,waveSampler,vec2f(i.p.x*1.36 + drift,ft*1.21)).b;
  let runnel = textureSample(waves,waveSampler,vec2f(i.p.x*1.87, .28*ft+1.7)).b;
  let billow = textureSample(waves,waveSampler,vec2f(i.p.x*2.8 + drift,ft*4.9)).b;
  let value = pack*.16 + streak*.23 + wisps*.2 + beads*.08 + flowNoise*.17 + billow*.16;
  let cave = textureSample(waves,waveSampler,vec2f(i.p.x*2.4+.09*flowNoise,ft*1.73)).b;
  let cuts = smoothstep(.26,.69,cave + .55*flowNoise-.275);
  let margin = abs(u) + (pack-.5)*(.62+.5*t*t) + (streak-.5)*.36;
  let edge = 1.-smoothstep(.46,1.,margin);
  let air = smoothstep(.388,.57,value);
  let breakup = smoothstep(.45,.61,value + .38*wisps-.19);
  let cohesion = smoothstep(.26,.61,runnel + .41*flowNoise-.205);
  let base = mix(vec3f(.011,.024,.028), vec3f(.181,.27,.32), air);
  let coreLight = vec3f(.51,.62,.704) * (breakup*.61 + max(beads-.62,0.));
  let rim = .062*max(0.,.6+u*.46) + .73*(1.-smoothstep(.09,.57,t));
  let radiance = (base + coreLight) * (.453 + rim + .21*pack - .17*t);
  let shade = (.618-.346*smoothstep(.28,.82,t))*(.021 + 1.92*billow);
  let lum = mix(radiance, vec3f(.261,.433,.391), select(0.,.25,fine))*shade;
  var alpha = edge * (.17 + air*.59 + breakup*.25);
  alpha *= mix(.21+.61*cohesion,.17+.47*cohesion,smoothstep(.21,.88,t));
  alpha *= (.31+.85*smoothstep(.19,.73,billow))*(.26+1.09*cuts);
  if (i.id == 0u) {
    alpha *= .92 - .39*t*t;
  } else if (i.id == 1u) {
    alpha *= .61 + .3*streak;
  } else {
    alpha *= select(.29,.18,fine) + .79*breakup;
  }
  // Rivulets share stable channels carved by the rocks at the lip.
  let rockX = i.p.x-lip.x + .34*drift;
  let channel = .49 + .23*sin(19.*rockX+1.9) + .22*sin(35.*rockX-.81) + .37*(runnel-.5);
  alpha *= mix(.34+.71*smoothstep(.23,.72,channel),.93,smoothstep(.13,.61,t));
  alpha *= smoothstep(-.36,-.03,i.st.y);
  if (submerged(i.p) || alpha < select(.017,.073,i.id==0u)) { discard; }
  // Thread-sized gaps preserve glimpses of dark wet rock through falling spray.
  let clumps=smoothstep(.375,.62,.49*billow+.28*flowNoise+.23*pack);
  let ribbon=lum*mix(.41,1.19,clumps)*vec3f(.94,1.0,.919);
  return vec4f(airFog(ribbon,distance(view.eyeTime.xyz,i.p)*.84),min(.97,alpha*mix(.67,1.03,clumps)));
}
@fragment fn fsFall(i: FallV) -> @location(0) vec4f {
  return shadeFall(i);
}
@fragment fn fsFreeFall(i: FallV) -> @location(0) vec4f {
  let rgba = shadeFall(i);
  if (i.pos.z > textureLoad(sceneDepth,vec2i(i.pos.xy),0)) { discard; }
  return rgba;
}

struct PlumeV {
  @builtin(position) pos: vec4f,
  @location(0) p: vec3f,
  @location(1) uv: vec2f,
  @location(2) attr: vec4f, // fade, seed, age, kind
}
@vertex fn vsPlume(@builtin(vertex_index) vi: u32, @builtin(instance_index) id: u32) -> PlumeV {
  let now = view.eyeTime.w;
  let h = random3(vec3f(f32(id)+.34, f32(id)*.27+1., 11.613));
  let g = random3(h.zxy * 271.62);
  let uv = quadCorner(vi) * 2. - 1.;
  let azimuth = h.y * 6.283185;
  let dir = vec2f(cos(azimuth),sin(azimuth));
  var p: vec3f;
  var velocity = vec3f(0,1,0);
  var radius: vec2f;
  var alpha: f32;
  var kind: f32;
  var age: f32;
  if (id < 118u) {
    // Soft puffs bloom above the plunge and drift away.
    age = fract(h.x + now*(.21+.25*g.y));
    let plume = plunge + dir*(.17 + age*(.42+g.x*.93)) + vec2f(.38*(h.z-.5), .18*age);
    p = vec3f(plume.x,.056+age*age*(.16+.61*g.z),plume.y);
    radius = vec2f(.43,.23) * (.44+age*1.19) * (.72+g.z*.62);
    alpha = (.0057+.007*h.z) * smoothstep(0.,.23,age) * (1.-smoothstep(.3,1.,age));
    kind = 0.;
  } else if (id < 5800u) {
    // Fast drops breaking off the lip.
    age = fract(1.046*now+h.x);
    let k = age*age;
    let width = .535 - .144*sin(age*2.21) + k*.095;
    let vx = (g.x-.5)*.57;
    let vz = .59+.81*g.y;
    p = lip + vec3f((h.z*2.-1.)*width + k*vx, -(lip.y+.04)*k, vz*age);
    velocity = vec3f(vx*2.*age, -2.*lip.y*age, vz);
    let size = .0015 + .005*g.z*g.z;
    radius = vec2f(size, size + .041*age);
    alpha = (.056+.22*g.y) * smoothstep(.04,.31,age);
    kind = 1.;
  } else {
    // Secondary droplets fly outward with ballistic lifetimes.
    let up = .88 + 1.88*g.y*g.y;
    let life = up * (2./9.81);
    age = fract(now/life+h.x);
    let t = life*age;
    let v = dir*(.57+1.49*g.z);
    let place = plunge + vec2f((h.z-.5)*1.21,.34*(g.x-.32)) + t*v;
    p = vec3f(place.x, .012+t*(up-4.905*t), place.y);
    velocity = vec3f(v.x, up-9.81*t, v.y);
    let size = .0012+.0039*g.x*g.x;
    radius = vec2f(size, size+.0067*length(velocity));
    alpha = (.062+.16*g.y) * (1.-smoothstep(.67,1.,age));
    kind = 2.;
  }
  let toEye = unit3(view.eyeTime.xyz-p);
  let right = unit3(cross(velocity,toEye));
  let up = cross(toEye,right);
  let pixel = length(view.eyeTime.xyz-p) / max(view.flags.z,1.);
  let wide = max(radius,vec2f(.53*pixel));
  p += right * (uv.x*wide.x) + up * (uv.y*wide.y);
  var o: PlumeV;
  o.pos = view.vp * vec4f(p,1.);
  o.p = p;
  o.uv = uv;
  o.attr = vec4f(alpha*min(1.,radius.x/wide.x),g.y,age,kind);
  return o;
}
fn shadePlume(i: PlumeV) -> vec4f {
  if (submerged(i.p)) { discard; }
  let a = max(0.,1.-dot(i.uv,i.uv));
  var alpha = i.attr.x * a*a;
  var col = vec3f(.57,.72,.82);
  if (i.attr.w < .5) {
    let q = vec2f(i.uv.x-.17*i.attr.z, i.uv.y-.35*i.attr.z) + vec2f(i.attr.y);
    let n = mistNoise(.33*q, .8)*.71 + mistNoise(.94*q,.3)*.29;
    alpha *= smoothstep(.1,.73,n)*1.64*smoothstep(-.001,.086,i.p.y);
    col = vec3f(.18,.294,.302);
  } else {
    col *= .76 + i.attr.y*.65;
  }
  if (alpha < .002) { discard; }
  return vec4f(airFog(col, distance(view.eyeTime.xyz,i.p)), alpha);
}
@fragment fn fsPlume(i: PlumeV) -> @location(0) vec4f {
  return shadePlume(i);
}
@fragment fn fsFreePlume(i: PlumeV) -> @location(0) vec4f {
  if (i.pos.z>textureLoad(sceneDepth,vec2i(i.pos.xy),0)) {discard;}
  return shadePlume(i);
}

// A shallow hydraulic jump rolls outwards where the current hits the pool.
// The crests rise above the free surface and are visible in the reflection.
@vertex fn vsCrest(@builtin(vertex_index) vi: u32) -> PlumeV {
  let tile = vi/6u;
  let st = (vec2f(f32(tile%320u),f32(tile/320u)) + quadCorner(vi)) / vec2f(320.,40.);
  let a = st.x*6.2831853;
  let t = view.eyeTime.w;
  let dir = vec2f(cos(a),sin(a));
  let r = .04+st.y;
  let s = r*13.-6.*t;
  let curl = .13*sin(3.*a+1.) + .071*sin(8.*a-2.7*t) + .053*cos(17.*a+.741*t);
  let q = plunge + vec2f(.0,.092) + dir * (r*(1.+curl)) * vec2f(1.15,.711);
  let surge = sin(s+1.64*sin(a*5.+1.9*t));
  let fold = cos(2.26*s+2.4*sin(a*13.-1.4*t)+a*3.);
  let froth = sin(a*29.-s*2.6) + sin(51.*a+3.*s);
  let vertical = .059+.035*surge+.027*fold+.021*froth+.027*sin(a*9.-t*5.);
  let jump = smoothstep(.028,.41,r)*(1.-smoothstep(.45,1.09,r+.22*curl));
  let h = max(.0,vertical)*jump;
  let p = vec3f(q.x,h-.0045,q.y);
  var o: PlumeV;
  o.pos = view.vp*vec4f(p,1.);
  o.p = p;
  o.uv = st;
  o.attr = vec4f(jump,fold,surge,h);
  return o;
}
fn shadeCrest(i: PlumeV) -> vec4f {
  let n = textureSample(waves,waveSampler,i.p.xz*.56+vec2f(.0,-.21)*view.eyeTime.w);
  let m = textureSample(waves,waveSampler,i.p.xz*2.18+vec2f(.25,-.34)*view.eyeTime.w+.16*n.rg);
  let froth = smoothstep(.27,.72,n.b*.46+m.b*.54+i.attr.w*.79);
  let veil = (.86+.49*i.attr.z+.42*i.attr.y)*(.41+m.a);
  let coverage = clamp(smoothstep(.0,.73,i.attr.x)*(.033+.49*froth*froth)*veil,0.,.87);
  if (submerged(i.p) || coverage<.01) { discard; }
  let gleam = m.a*m.a*.81+.12*smoothstep(.11,.156,i.attr.w);
  let tone = .17+.49*froth*froth+.072*i.attr.y+.11*i.attr.z+gleam;
  let color = vec3f(.028,.082,.09)+vec3f(.238,.359,.336)*tone;
  return vec4f(airFog(color,distance(i.p,view.eyeTime.xyz)),coverage);
}
@fragment fn fsCrest(i: PlumeV) -> @location(0) vec4f {
  return shadeCrest(i);
}
@fragment fn fsFreeCrest(i: PlumeV) -> @location(0) vec4f {
  let rgba = shadeCrest(i);
  if (i.pos.z>textureLoad(sceneDepth,vec2i(i.pos.xy),0)) {discard;}
  return rgba;
}

// Main-depth reconstruction keeps the flooded banks and river bed in sync
// with the current scene, including when the camera crosses the waterline.
fn unproject(uv: vec2f, z: f32) -> vec3f {
  let w = view.invVP * vec4f(uv*vec2f(2,-2)+vec2f(-1,1), z, 1.);
  return w.xyz / max(w.w,.000001);
}
fn depthAt(uv: vec2f) -> f32 {
  let size = vec2i(textureDimensions(sceneDepth));
  let xy = clamp(vec2i(uv*vec2f(size)),vec2i(0),size-vec2i(1));
  return textureLoad(sceneDepth,xy,0);
}
fn reflectedDepthAt(uv: vec2f) -> f32 {
  let size = vec2i(textureDimensions(mirrorDepth));
  let xy = clamp(vec2i(uv*vec2f(size)),vec2i(0),size-vec2i(1));
  return textureLoad(mirrorDepth,xy,0);
}
fn colorAt(uv: vec2f) -> vec3f {
  return textureSampleLevel(sceneColor,screenSampler,uv,0.).rgb;
}
fn safeOffset(origin: vec2f, projected: vec2f) -> vec2f {
  let diff = clamp(projected-origin,vec2f(-.19),vec2f(.19));
  // Bound the displacement by the remaining distance along each axis.
  // Clamping to the image border would stretch a single row over the bank.
  let room = .63*max(vec2f(.0),select(origin,1.-origin,diff>vec2f(.0)));
  return origin+diff*room*inverseSqrt(room*room+diff*diff+vec2f(.000001));
}
fn swell(p: vec2f, t: f32) -> vec3f {
  let kx = vec3f(2.4,-4.1,6.3);
  let kz = vec3f(3.2,2.7,-7.6);
  let phi = kx*p.x + kz*p.y + vec3f(-2.17,-2.83,3.74)*t;
  let amplitude = vec3f(.0029,.00175,.00074);
  let d = amplitude*cos(phi);
  return vec3f(dot(amplitude,sin(phi)),dot(kx,d),dot(kz,d));
}
fn swirl(v: vec2f) -> vec2f { return vec2f(.6*v.x-.8*v.y,.8*v.x+.6*v.y); }
fn unswirl(v: vec2f) -> vec2f { return vec2f(.6*v.x+.8*v.y,.6*v.y-.8*v.x); }

fn ripples(p: vec2f, du: vec2f, dv: vec2f, t: f32, base: vec2f) -> vec3f {
  let flow = vec2f(.017*t,-.059*t);
  let a = textureSampleGrad(waves,waveSampler,p*.275+flow,du*.275,dv*.275);
  let b = textureSampleGrad(waves,waveSampler,swirl(p)*.406-flow*.88,
    swirl(du)*.406,swirl(dv)*.406);
  let c = textureSampleGrad(waves,waveSampler,p*.85+flow.yx*1.12,du*.85,dv*.85);
  let capScale = vec2f(.284,.776);
  let cap = textureSampleGrad(waves,waveSampler,p*capScale+flow*1.28,
    du*capScale*.62,dv*capScale*.247);
  let d = p-plunge;
  let r = max(.001,length(d));
  let attenuation = exp(-r*.54);
  let breaking = (.67+.83*a.b) * (1.+attenuation*1.76);
  var slope = (a.rg-.5)*.108 + unswirl(b.rg-.5)*.091 + (c.rg-.5)*.041;
  slope += (cap.rg-.5)*vec2f(.079,.218);
  slope = base + slope*breaking;
  let ring = sin(r*11.-t*6.6+a.b*2.1) + .48*sin(r*23.-t*9.4-b.b*3.4);
  slope += .063*d/r * ring * attenuation;
  return unit3(vec3f(-slope.x,1.,-slope.y));
}

// The polished faces of capillary waves catch small gaps in the canopy.
// Evaluate their fine slope separately from the much broader gravity waves
// used to displace the reflected and refracted scene.
fn fineSlope(p: vec2f, du: vec2f, dv: vec2f, t: f32) -> vec3f {
  let f = vec2f(.47,1.03);
  let a = textureSampleGrad(waves,waveSampler,p*f+vec2f(.02,-.083)*t,du*f*.57,dv*f*.24);
  let q = vec2f(.38*p.x-.16*p.y,.29*p.x+.64*p.y);
  let b = textureSampleGrad(waves,waveSampler,q+vec2f(-.027,.061)*t,du*.31,dv*.21);
  let g = vec2f(.88,2.06);
  let c = textureSampleGrad(waves,waveSampler,p*g+vec2f(-.032,-.1)*t,du*g*.57,dv*g*.22);
  let h = vec2f(2.98,3.08);
  let d = textureSampleGrad(waves,waveSampler,p*h+vec2f(.022,.12)*t,du*h*.44,dv*h*.163);
  let small = (d.rg-.5)*.68 + vec2f(d.a-.28,c.a-.28)*.53;
  let sl = (a.rg-.5)*.51 + (b.rg-.5)*.35 + (c.rg-.5)*.49 + small;
  return vec3f(sl,.27*a.b+.38*b.b+.35*c.b);
}

// Light is projected along the sun vector. Two moving fields of focused
// light are advected in opposite directions and fade in the deeper water.
fn caustics(p: vec3f, t: f32, dist: f32) -> f32 {
  let sun = view.sunDir.xyz;
  let q = p.xz - p.y*(sun.xz/sun.y) + vec2f(.056,.13)*p.y;
  let lod = max(0., log2(max(.001,dist*132./view.flags.z)));
  let w = textureSampleLevel(waves,waveSampler,q*.147+vec2f(.025,-.014)*t,lod);
  let k = .376*q+.095*(w.rg-.5);
  let a = textureSampleLevel(waves,waveSampler,k+vec2f(.031,-.037)*t,lod).a;
  let b = textureSampleLevel(waves,waveSampler,swirl(k)*1.18-vec2f(.048,.026)*t,lod).a;
  let radiance = max(0., min(a,b)*2.2 + .24*(a+b) - .71);
  return radiance*(.35+1.42*w.b)*exp(min(0.,.46*p.y));
}

// Outgoing waves tear the foam into irregular, slowly revolving lace.
fn whitewater(p: vec2f, t: f32, footprint: f32) -> vec2f {
  let d = p-plunge;
  let r = max(.0001,length(d*vec2f(.88,1.53)));
  if (r>3.2) { return vec2f(0.); }
  let lod = max(0.,log2(max(.0001,footprint*74.)));
  let q = swirl(d)*.51+vec2f(.035*t,-.14*t);
  let n = textureSampleLevel(waves,waveSampler,q,lod);
  let m = textureSampleLevel(waves,waveSampler,d*1.19+(n.rg-.5)*.26+vec2f(-.17,.23)*t,lod+.35);
  let angle = d/max(.17,r);
  let band = sin(r*16.-6.2*t + n.b*5.1+angle.y*2.3+m.b*2.);
  let fog = exp(-r*r*1.63);
  let turbulence = (n.b-.5)*1.09+(m.b-.5)*.62+band*.071;
  let fringe = (1.-smoothstep(.41,1.23,r+turbulence));
  let bubbles = textureSampleLevel(waves,waveSampler,q*5.26+.16*m.rg,lod+.71);
  let holes = smoothstep(.21,.64,min(n.b,m.b)+fog*.29 + .23*(bubbles.a-.23));
  let foam = clamp(fringe*holes + fog*(.14+.31*bubbles.a)
    + max(0.,band-.54)*holes*exp(-r)*(.34+.4*m.a),0.,1.);
  return vec2f(foam,.14+.56*m.b+.27*n.b+.45*bubbles.a);
}

fn driftingLeaf(p: vec2f, t: f32, footprint: f32, col: vec3f) -> vec3f {
  let cell = p*.83 - vec2f(.007,.034)*t;
  let h = random3(vec3f(floor(cell),12.46));
  if (h.x>.57 || footprint>.067) {return col;}
  let center = vec2f(.5)+.59*(h.yz-.5)+.062*sin(t*.27+18.*h.zx);
  let q = (fract(cell)-center)*1.205;
  let angle = h.y*6.283 + .35*sin(t*.43+h.z*8.);
  let axis = vec2f(cos(angle),sin(angle));
  let size = .028+.044*h.z;
  let x = dot(axis,q)/size;
  if (abs(x)>1.4) { return col; }
  let y = (dot(vec2f(-axis.y,axis.x),q)/size-.116*x*x)*mix(2.17,3.48,h.x);
  let jag = sin(x*31.+h.z*12.)*.062 + sin(y*9.+x*22.)*.047;
  let outline = x*x+abs(y)*(.81+.136*x)+y*y*.19+jag;
  let aa = clamp(footprint*1.48/size,.025,.97);
  let stem = max(abs(x+1.)/.28, abs(y)/.041);
  let coverage = (1.-smoothstep(1.-aa,1.+aa,min(outline,stem))) * (1.-smoothstep(.035,.067,footprint));
  let shadow = 1.-smoothstep(.38,2.74,outline);
  let pigment = mix(vec3f(.068,.069,.011),vec3f(.48,.16,.025),h.x*1.91);
  let shade = .33 + .33*smoothstep(-.18,.18,y) + .38*h.z;
  let vein = 1.-smoothstep(.01,.085+aa*.077,abs(y));
  let fibers = max(.0,cos((x-abs(y)*.52)*19.+.86))*max(.0,1.-abs(y));
  let contact = 1.-smoothstep(.01,.34,abs(outline-1.));
  return mix(col*(1.-shadow*.4)+vec3f(contact*.019),pigment*(shade+.27*vein+.064*fibers),coverage);
}

fn underwater(rgb: vec3f, ray: vec3f, d: f32, t: f32, jitter: f32) -> vec3f {
  let eye = view.eyeTime.xyz;
  let sun = view.sunDir.xyz;
  let depth = max(.0,-eye.y);
  let forward = pow(max(dot(ray,sun),0.),4.);
  let trans = exp(-d*vec3f(.458,.226,.17));
  // Absorbed red and amber leave a blue-green path. Sun columns are
  // evaluated at the moving coordinates of the refracting water above.
  let tint = mix(vec3f(.011,.017,.021), vec3f(.021,.093,.105),
                 clamp(.57+.75*ray.y+.28*forward,0.,1.));
  let rayLength = min(12.,d);
  let origin = eye.xz - eye.y*sun.xz*airWater;
  let step = (ray.xz-ray.y*sun.xz*airWater)*(rayLength/12.);
  var shafts = 0.;
  for (var j=0; j<12; j++) {
    let q = origin + step*(f32(j)+mix(.5,jitter,.74));
    let near = mistNoise(q*vec2f(.53,.16)+vec2f(.006,-.014)*t,.43);
    let far = mistNoise(q*.104+vec2f(.005,-.007)*t,1.26);
    let focus = smoothstep(.43,.75,near*.59+far*.41);
    let inSun = directSun(vec3f(q.x,.015,q.y));
    shafts += (focus*.76+inSun*.29+inSun*.55*focus)/12.;
  }
  let scattering = (.74+.45*smoothstep(3.7,12.6,d))*exp(-.254*depth);
  let glow = (tint + vec3f(.028,.077,.077)*shafts*(.84+.62*forward))*scattering;
  let color = mix(glow,rgb,trans);
  // A soft column of air is carried below the impact. Integrate the part
  // visible along the eye ray, capped by the bed or by the free surface.
  let center = vec3f(plunge.x,-.59,plunge.y);
  let closest = clamp(dot(center-eye,ray),0.,d);
  let delta = eye + ray*closest - center;
  let ellipse = delta*vec3f(1.34,1.41,1.85);
  var foam = exp(-dot(ellipse,ellipse))*exp(-closest*.335);
  if (foam>.001) {
    let cell = vec2f(delta.x+.7*delta.z,delta.y);
    let field = mistNoise(cell*.88-vec2f(.06,.74)*t,.71);
    let froth = mistNoise(cell*2.3+vec2f(.27,-.85)*t,1.6);
    foam *= (.19+field*.81+froth*.42)*smoothstep(0.,.54,d);
  }
  return mix(color,vec3f(.17,.43,.413),clamp(foam,0.,.71));
}
fn underside(uv: vec2f, ray: vec3f, p: vec3f, n: vec3f, t: f32) -> vec3f {
  // Snell's window: rays beyond the critical angle reflect back into the pool.
  let facing = max(0.,dot(n,ray));
  let toAir = refract(ray,-n,1./airWater);
  let back = reflect(ray,-n);
  let eye = view.eyeTime.xyz;
  let uvAir = safeOffset(uv,imageUV(view.vp*vec4f(p+toAir*3.5,1.)));
  let flatUV = imageUV(view.mirrorVP*vec4f(p,1.));
  let flatObject = unproject(vec2f(flatUV.x,1.-flatUV.y),reflectedDepthAt(flatUV));
  let dist = distance(eye,p);
  let reach = clamp(distance(eye,flatObject)-dist,.57,11.);
  let q = p+vec3f(back.x,min(-.02,back.y),back.z)*reach;
  let uvPool = safeOffset(flatUV,imageUV(view.mirrorVP*vec4f(q,1.)));
  let z = reflectedDepthAt(uvPool);
  let object = unproject(vec2f(uvPool.x,1.-uvPool.y),z)*vec3f(1,-1,1);
  let optical = clamp(distance(p,object),0.,17.);
  let shimmers = caustics(object,t,dist+optical);
  let reflected = textureSampleLevel(mirrorColor,screenSampler,uvPool,0.).rgb;
  let pool = removeAirFog(reflected,dist+optical);
  let dark = vec3f(.015,.038,.043);
  let tr = exp(-optical*vec3f(.43,.193,.21));
  let ground = pool * vec3f(1.16,1.28,.903) * (.94+1.23*shimmers);
  let bounce = mix(dark,ground,tr*select(1.,0.,z>=.999997));
  let visible = colorAt(uvAir)*vec3f(.63,.91,.86) + vec3f(.014,.025,.028);
  let through = smoothstep(.654,.701,facing);
  let sparkle = 1.-smoothstep(.0,.011,abs(facing-.671));
  return mix(bounce,visible,through) + vec3f(.027,.047,.066)*sparkle;
}

fn submergedBed(raw: vec3f, ground: vec3f, d: f32, ray: vec3f, t: f32, jitter: f32) -> vec3f {
  let bed = removeAirFog(raw,d);
  let incident = exp(.183*min(0.,ground.y));
  let light = sunPatch(ground+vec3f(0.,.034,0.));
  let nearLight = smoothstep(-4.,-.28,ground.y);
  let canopy = mistNoise(ground.xz*.18+vec2f(.014,-.032)*t,1.);
  let ambient = smoothstep(.17,.64,canopy)*nearLight*(.23+.77*smoothstep(-1.,2.7,ground.x));
  let caustic = caustics(ground,t,d);
  let direct = (.97+.16*light+1.44*ambient) + (1.46+1.75*light+2.17*ambient)*caustic;
  let lit = bed * vec3f(1.21,1.04,.85) * incident * direct / (1.+1.05*bed.g);
  return underwater(lit,ray,d,t,jitter);
}

// A small curved lens straddles the surface during a dive. Resolve the
// near meniscus at its own position so the horizon travels across the eye.
fn lensContact(ray: vec3f, h0: f32, t: f32) -> vec2f {
  let eye = view.eyeTime.xyz;
  let forward = unit3(unproject(vec2f(.5),.5)-eye);
  let probe = eye+ray*(.142/max(.57,.27+.73*dot(forward,ray)));
  let beads = mistNoise(probe.xz*3.56+vec2f(.054,-.31)*t,.77);
  let curve = swell(probe.xz,t).x-swell(eye.xz,t).x+.009*(beads-.5);
  let local = .59*abs(eye.y-h0);
  let height = probe.y-h0-clamp(curve,-local,local);
  return vec2f(smoothstep(-.0015,.0015,height),exp(-height*height*887000.));
}

@vertex fn vsScreen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i<<1u)&2u)*2.-1., f32(i&2u)*2.-1., 0.,1.);
}
@fragment fn fsScreen(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let sun = view.sunDir.xyz;
  let uv = pos.xy/view.flags.yz;
  let eye = view.eyeTime.xyz;
  let t = view.eyeTime.w;
  let raw = textureLoad(sceneColor,vec2i(pos.xy),0).rgb;
  let ground = unproject(uv,depthAt(uv));
  let distanceToGround = length(ground-eye);
  let ray = unit3(unproject(uv,.5)-eye);
  let h0 = swell(eye.xz,t).x*smoothstep(.001,.017,abs(eye.y));
  let below = eye.y < h0;
  let approx = min(100.,max(.001,abs(eye.y-h0))/max(.0001,abs(ray.y)));
  let p0 = eye + ray*approx;
  let du = dpdx(p0.xz);
  let dv = dpdy(p0.xz);
  let wave = swell(p0.xz,t);
  let delta = clamp((wave.x-h0)*sign(ray.y)/max(.002,abs(ray.y)),-.16*approx,.16*approx);
  let dist = approx+delta;
  let p = eye+ray*dist;
  let crossing = ((ray.y>0.) == below) && abs(ray.y)>.0001;
  let jitter = fract(52.982*fract(dot(floor(pos.xy),vec2f(.06711056,.00583715))));
  if (!crossing || dist>distanceToGround || dist>85.) {
    if (!below) { return vec4f(raw,1.); }
    return vec4f(submergedBed(raw,ground,distanceToGround,ray,t,jitter),1.);
  }
  var contact = vec2f(select(1.,0.,below),0.);
  if (abs(eye.y)<.264) {
    contact = lensContact(ray,h0,t);
    if (below && contact.x>.999 && contact.y<.003) { return vec4f(raw,1.); }
    if (!below && contact.x<.001 && contact.y<.003) {
      return vec4f(submergedBed(raw,ground,distanceToGround,ray,t,jitter),1.);
    }
  }
  let n = ripples(p.xz,du,dv,t,wave.yz);
  if (below) {
    let s = fineSlope(p.xz,du,dv,t);
    let waveSlope = vec3f(n.x*.78+.109*s.x,0.,n.z*.76+.138*s.y);
    let upN = unit3(vec3f(0.,1.,0.)+waveSlope*(.42+.58*smoothstep(.16,1.82,dist)));
    let above = underside(uv,ray,p,upN,t);
    let color = mix(underwater(above,ray,dist,t,jitter),raw,contact.x);
    return vec4f(color+vec3f(.013,.027,.024)*contact.y,1.);
  }

  // Resolve one screen-space refraction step against the depth of the bed.
  // Reject foreground silhouettes to prevent dragging dry rocks across water.
  let bent = refract(ray,n,airWater);
  let thickness = max(.0,p.y-ground.y);
  let range = min(8.,thickness / max(.34,-bent.y));
  let projected = imageUV(view.vp*vec4f(p+bent*range,1.));
  let ruv = safeOffset(uv,projected);
  let rpos = unproject(ruv,depthAt(ruv));
  let valid = smoothstep(.012,.086,p.y-rpos.y)*smoothstep(dist-.04,dist+.03,length(rpos-eye));
  let bed = mix(ground,rpos,valid);
  let bedDist = length(bed-eye);
  let bedColor = removeAirFog(mix(raw,colorAt(ruv),valid),bedDist);
  let mediumLength = clamp((p.y-bed.y)/max(.34,-bent.y),0.,14.);
  let sunlit = sunPatch(p);
  let offscreen = smoothstep(.46,.79,max(abs(projected.x-.5),abs(projected.y-.5)));
  let trans = exp(-mediumLength*vec3f(1.93,1.146,1.52))
              *(1.-.63*offscreen*smoothstep(.06,1.48,mediumLength));
  let sunlight = caustics(bed,t,bedDist);
  let shafts = mistNoise(p.xz*.073+vec2f(.005*t,.0),1.);
  // Coloured light from exposed sand fades over the darker aquatic leaves.
  let plants = smoothstep(.02,.49,(bedColor.g-bedColor.r)/(.013+bedColor.g));
  let bank = max(smoothstep(.28,2.56,mediumLength),.86*plants);
  let waterTint = mix(vec3f(.036,.053,.0105),vec3f(.0091,.0378,.0139),bank)
                      *(.472+.84*shafts+.29*sunlit);
  let bedLight = bedColor * vec3f(.726,.718,.407) * (.55+.12*sunlit + (1.41+.72*sunlit)*sunlight);
  let bright = max(.0,max(bedLight.r,bedLight.g)-.038);
  let wetBed = bedLight / (1.+11.8*bright*smoothstep(.014,.36,mediumLength));
  let stoneShade=smoothstep(.26,1.5,-p.x)*smoothstep(.57,2.01,mediumLength);
  let shadeTint=mix(waterTint,vec3f(.0091,.029,.012),stoneShade*.76);
  let volume = airFog(mix(shadeTint,wetBed,trans),dist);

  // Project through the actual reflection matrix, allowing either handedness.
  let nearGloss = smoothstep(.23,3.5,dist);
  // At very low incidence the sample spans an elongated footprint. Integrate
  // its capillary component, without losing the longer gravity waves.
  let grazing=smoothstep(.11,.33,-ray.y);
  let lowView=smoothstep(1.19,3.57,eye.y);
  let bandpass=.53+.43*lowView+.04*grazing;
  let longFlow=textureSampleGrad(waves,waveSampler,p.xz*vec2f(.048,.131)+vec2f(.007,-.014)*t,
    du*vec2f(.048,.131),dv*vec2f(.048,.131)).rg-.5;
  let longSlope=(1.-lowView)*longFlow*vec2f(.117,.166);
  let broad=unit3(vec3f(-wave.y-longSlope.x,1.,-wave.z-longSlope.y));
  let glossyN=unit3(mix(broad,n,(.26+.74*nearGloss)*bandpass));
  let rayOut = reflect(ray,glossyN);
  let flatUV = imageUV(view.mirrorVP*vec4f(p,1.));
  let depth0 = reflectedDepthAt(flatUV);
  let hit = unproject(vec2f(flatUV.x,1.-flatUV.y),depth0);
  let reach = clamp(distance(hit,eye)-dist,.84,13.);
  let dirAbove = vec3f(rayOut.x,max(.007,rayOut.y),rayOut.z);
  let tiltedUV = imageUV(view.mirrorVP*vec4f(p+dirAbove*reach,1.));
  let reflectionUV = safeOffset(flatUV,tiltedUV);
  var reflection = textureSampleLevel(mirrorColor,screenSampler,reflectionUV,0.).rgb;
  // The footprint of a pixel spans many waves at a grazing angle.
  // Resolve the subpixel range as a vertically elongated reflection lobe.
  let dvLength = length(dv);
  let blur = smoothstep(.11,.63,dvLength) * .31;
  if (blur>.005) {
    let spread = vec2f(.005,.013)*blur;
    let offset = vec2f(spread.x,-spread.y)*.52;
    let taps = textureSampleLevel(mirrorColor,screenSampler,reflectionUV+spread,0.).rgb
       + textureSampleLevel(mirrorColor,screenSampler,reflectionUV-spread,0.).rgb
       + textureSampleLevel(mirrorColor,screenSampler,reflectionUV+offset,0.).rgb
       + textureSampleLevel(mirrorColor,screenSampler,reflectionUV-offset,0.).rgb;
    reflection = mix(reflection,.25*taps,blur);
  }
  let cosNV = clamp(-dot(glossyN,ray),0.,1.);
  let fresnel = .044 + .902*pow(1.-cosNV,3.47+1.19*nearGloss);
  let horizon = smoothstep(-.17,.026,rayOut.y);
  let edgeSky = reflectedDepthAt(reflectionUV) > .999998 && rayOut.y < .22;
  reflection = mix(volume,reflection,horizon*select(1.,.14,edgeSky));
  reflection *= vec3f(.72,.822,.716);
  // Grazing light through the openings in the high canopy. Use reflected
  // directions so the glitter follows the facets, including when flying.
  let micro = fineSlope(p.xz,du,dv,t);
  let facet = unit3(glossyN+vec3f(.18*micro.x,0.,.264*micro.y)*(.67+.33*lowView));
  let rayFine = reflect(ray,facet);
  let aperture = unit3(vec3f(1.2,3.76,-11.69)-p);
  let dapple = (rayFine-aperture)/vec3f(.038,.119,.102);
  let skylight = unit3(vec3f(-1.47,3.52,-16.8)-p);
  let deltaSky = (rayFine-skylight)/vec3f(.055,.141,.135);
  let streak = exp(-dot(dapple,dapple));
  let sparkle = exp(-dot(deltaSky,deltaSky));
  let farFacet = smoothstep(1.1,5.4,dist);
  let open = .28 + .72*smoothstep(.27,.77,micro.z);
  let through = smoothstep(.17,1.08,mediumLength)*smoothstep(.01,.56,rayFine.y);
  let polished = clamp(.237+.91*micro.y+.21*micro.x+.64*n.z,0.,.93);
  let scatter = smoothstep(.04,.48,polished);
  let shelter = smoothstep(.15,3.46,p.z);
  let lobe = vec3f(1.19,1.24,.289)*streak*open*(.49+1.02*shafts)*(1.-.76*shelter)*(.53+.47*lowView)
       + vec3f(.138,.22,.21)*sparkle*(.07+2.37*scatter*scatter)*(.54+.46*lowView);
  let whiteLight = vec3f(.234,.266,.258)*polished*polished*polished*(.157+1.02*open);
  let rim = exp(-54.*thickness)*(1.-smoothstep(.0,.041,thickness));
  let meniscus = rim*vec3f(.26,.24,.173)*(.035+polished*polished*1.43+.078*shafts);
  // The reflected canopy keeps a downward view of sun glints independent
  // of the much coarser resolution of the terrain shadow map.
  let brightSky = smoothstep(.094,.61,dot(reflection,vec3f(.25,.56,.19)));
  let glint = pow(max(dot(rayFine,sun),0.),1750.);
  var water = mix(volume,reflection+lobe*farFacet,fresnel)+vec3f(.94,.89,.68)*glint*brightSky;
  let facetMask = smoothstep(.025,.28,eye.y)*smoothstep(.2,1.65,eye.y);
  let glints=(.88+.91*sunlit)*(1.-.58*shelter)*(.41+1.17*shafts)*(.42+.58*lowView);
  water += whiteLight * (.12 + through) * farFacet*facetMask*glints + meniscus;
  let footprint = max(length(du),length(dv));
  let foam = whitewater(p.xz,t,footprint);
  let froth = airFog(vec3f(.164,.302,.287)*foam.y,dist);
  water = mix(water,froth,foam.x);
  water = driftingLeaf(p.xz,t,footprint,water);
  let beyond = max(smoothstep(19.,22.,abs(p.x)),smoothstep(28.,35.,abs(p.z)));
  water = mix(water,vec3f(.011,.027,.02),beyond);
  if (contact.x<.999 || contact.y>.003) {
    let lower = submergedBed(raw,ground,distanceToGround,ray,t,jitter);
    water = mix(lower,water,contact.x)+vec3f(.013,.027,.024)*contact.y;
  }
  return vec4f(mix(raw,water,smoothstep(0.,.016,thickness)),1.);
}

// Submerged motes are world-anchored and depth-tested against the bed. The
// same pass draws entrained bubbles where the waterfall penetrates the pool.
@vertex fn vsBubbles(@builtin(vertex_index) vi: u32, @builtin(instance_index) id: u32) -> PlumeV {
  let eye = view.eyeTime.xyz;
  let t = view.eyeTime.w;
  let uv = quadCorner(vi)*2.-1.;
  var p: vec3f;
  var alpha: f32;
  var size: f32;
  var kind: f32;
  if (id < 3600u) {
    let cell = vec3f(f32(id%20u),f32((id/20u)%9u),f32(id/180u));
    let origin = floor(eye/.61)-vec3f(10.,4.,10.);
    let world = origin+cell;
    let h = random3(world);
    p = (world+h)*.61 + .074*sin(vec3f(.23,.38,.21)*t+h.zxy*12.);
    alpha = (.013+.073*h.y)*(1.-smoothstep(1.6,4.95,distance(eye,p)));
    size = .0011+.0021*h.z;
    kind = 0.;
  } else if (id<4860u) {
    let h = random3(vec3f(f32(id),.921,f32(id)*.81));
    let age = fract(h.z+t*(.36+.42*h.y));
    let angle = h.x*6.283;
    let spread = vec2f(cos(angle),sin(angle))*(age+.24)*(.32+1.3*h.z);
    let q = plunge+spread+vec2f(h.y-.5,.2*h.x);
    p = vec3f(q.x,-(.31+h.y*1.8)*4.*age*(1.-age),q.y);
    alpha = (.13+.37*h.z)*exp(-.34*distance(eye,p));
    size = .002+.012*h.y*h.y;
    kind = 1.;
  } else {
    let idx = id-4860u;
    let cell = vec2f(f32((idx/4u)%13u),f32(idx/52u)) - vec2f(6.,8.) + floor(eye.xz);
    let h = random3(vec3f(cell,14.));
    let g = random3(vec3f(cell,f32(idx%4u)+.91));
    let age = fract(h.z + .12*g.y + .117*t);
    let offset = vec2f(.041,.053)*sin(vec2f(4.12,3.36)*t + 6.28*h.xy);
    let base = cell + h.xy + offset + (g.xz-.5)*.21;
    p = vec3f(base.x, -4.68*(1.-age),base.y);
    alpha = (.39+.51*g.y)*exp(-.141*distance(eye,p))*smoothstep(.54,.84,h.x);
    size = .005+.012*g.x;
    kind = 1.;
  }
  let clip = view.vp*vec4f(p,1.);
  let px = max(.71,view.flags.z*size/max(clip.w,.04));
  let fade = smoothstep(.026,.34,clip.w)*smoothstep(0.,.097,-p.y);
  var o: PlumeV;
  o.p = p;
  o.pos = clip+vec4f(uv*px*clip.w*2./view.flags.yz,0.,0.);
  o.uv = uv;
  o.attr = vec4f(alpha*fade,kind,0.,0.);
  return o;
}
@fragment fn fsBubbles(i: PlumeV) -> @location(0) vec4f {
  let d = length(i.uv);
  if (d>=1. || i.attr.x<.002 || i.pos.z>textureLoad(sceneDepth,vec2i(i.pos.xy),0)) {discard;}
  let hot = 1.-smoothstep(.04,.53,length(i.uv-vec2f(-.26,.48)));
  let ring = smoothstep(.49,.84,d)*(1.-smoothstep(.84,1.,d));
  let opacity = mix(1.-d*d,.035+ring*.79+hot*.79,i.attr.y);
  let sheen = vec3f(.384,.72,.78)*(.62+hot*.95);
  return vec4f(mix(sheen,sheen*(.56+.44*i.uv.y),i.attr.y),i.attr.x*opacity);
}
`;


export function createWater(device) {
  const module = device.createShaderModule({ label:'Falls, spray and pool', code:shader });
  const fields = makeFields(device);
  const waveSampler = device.createSampler({
    addressModeU:'repeat', addressModeV:'repeat',
    minFilter:'linear', magFilter:'linear', mipmapFilter:'linear', maxAnisotropy:4
  });
  const screenSampler = device.createSampler({ minFilter:'linear', magFilter:'linear' });
  const sunCompare = device.createSampler({ minFilter:'linear', magFilter:'linear', compare:'less-equal' });
  const frag = GPUShaderStage.FRAGMENT, both = frag|GPUShaderStage.VERTEX;
  const shared = device.createBindGroupLayout({entries:[
    { binding:0, visibility:both, buffer:{type:'uniform'} },
    { binding:1, visibility:frag, sampler:{type:'filtering'} },
    { binding:2, visibility:frag, texture:{sampleType:'float'} }
  ]});
  const images = device.createBindGroupLayout({entries:[
    { binding:0, visibility:frag, sampler:{type:'filtering'} },
    { binding:1, visibility:frag, texture:{sampleType:'float'} },
    { binding:2, visibility:frag, texture:{sampleType:'depth'} },
    { binding:3, visibility:frag, texture:{sampleType:'float'} },
    { binding:4, visibility:frag, texture:{sampleType:'depth'} },
    { binding:5, visibility:frag, texture:{sampleType:'depth'} },
    { binding:6, visibility:frag, sampler:{type:'comparison'} }
  ]});
  const geometry = device.createPipelineLayout({bindGroupLayouts:[shared]});
  const resolve = device.createPipelineLayout({bindGroupLayouts:[shared,images]});
  function pipeline(name, layout, useDepth, transparent, write=false, vertex=name) {
    const target = {format:'rgba16float'};
    if (transparent) target.blend = {
      color:{ srcFactor:'src-alpha', dstFactor:'one-minus-src-alpha' },
      alpha:{ srcFactor:'one', dstFactor:'one-minus-src-alpha' }
    };
    const desc = {
      label:'Water '+name, layout,
      vertex:{module,entryPoint:'vs'+vertex},
      fragment:{module,entryPoint:'fs'+name,targets:[target]},
      primitive:{topology:'triangle-list',cullMode:'none'}
    };
    if (useDepth) desc.depthStencil = {
      format:'depth32float',depthCompare:'less',depthWriteEnabled:write
    };
    return device.createRenderPipeline(desc);
  }
  const core = pipeline('Fall',geometry,true,true,true);
  const ribbons = pipeline('Fall',geometry,true,true);
  const spray = pipeline('Plume',geometry,true,true);
  const crest = pipeline('Crest',geometry,true,true);
  const upperRibbons = pipeline('FreeFall',resolve,false,true,false,'Fall');
  const upperSpray = pipeline('FreePlume',resolve,false,true,false,'Plume');
  const upperCrest = pipeline('FreeCrest',resolve,false,true,false,'Crest');
  const surface = pipeline('Screen',resolve,false,false);
  const bubbles = pipeline('Bubbles',resolve,false,true);
  const fieldView = fields.createView();
  const views = [0,1].map(mirror => {
    const data = new Float32Array(76);
    const buffer = device.createBuffer({
      label:mirror?'Water mirror':'Water view',
      size:data.byteLength, usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST
    });
    data[52]=mirror;
    const group = device.createBindGroup({layout:shared,entries:[
      {binding:0,resource:{buffer}},
      {binding:1,resource:waveSampler},
      {binding:2,resource:fieldView}
    ]});
    return {data,buffer,group};
  });
  let sourceGroup = null;
  let haveShadows = false;
  function translucent(pass, above) {
    pass.setPipeline(above ? upperRibbons : ribbons);
    pass.draw(6*14*44,above?3:2,0,above?0:1);
    pass.draw(6*2*44,29,0,3);
    pass.setPipeline(above ? upperCrest : crest);
    pass.draw(6*320*40);
    pass.setPipeline(above ? upperSpray : spray);
    pass.draw(6,10700);
  }
  return {
    resize({scene,depth,mirror,dMirror=depth,sunMap,width=scene.width,height=scene.height}) {
      haveShadows = Boolean(sunMap);
      for (const v of views) {
        v.data[53]=width;
        v.data[54]=height;
      }
      sourceGroup = device.createBindGroup({layout:images,entries:[
        {binding:0,resource:screenSampler},
        {binding:1,resource:scene.createView()},
        {binding:2,resource:depth.createView()},
        {binding:3,resource:mirror.createView()},
        {binding:4,resource:dMirror.createView()},
        {binding:5,resource:(sunMap || depth).createView()},
        {binding:6,resource:sunCompare}
      ]});
    },
    update({vp,invVP,eye,mirrorVP,mirrorEye,time,sunVP,sun}) {
      for (let i=0; i<2; ++i) {
        const {data,buffer} = views[i];
        data.set(i ? mirrorVP : vp,0);
        data.set(invVP,16);
        data.set(mirrorVP,32);
        data.set(i ? mirrorEye : eye,48);
        data[51]=time;
        data[55]=eye[1];
        if (sunVP) data.set(sunVP,56);
        data.set(sun || [.083,.934,-.348],72);
        data[75]=haveShadows && sunVP ? 1 : 0;
        device.queue.writeBuffer(buffer,0,data);
      }
    },
    drawFalls(pass,mirrored=false) {
      if (mirrored !== (views[0].data[55]>=0)) return;
      pass.setPipeline(core);
      pass.setBindGroup(0,views[mirrored ? 1 : 0].group);
      pass.draw(6*14*44,1);
      // From below, resolve the spray into the scene before refraction.
      // From above, it belongs in front of the reflected water surface.
      translucent(pass,false);
    },
    composite(pass) {
      pass.setPipeline(surface);
      pass.setBindGroup(0,views[0].group);
      pass.setBindGroup(1,sourceGroup);
      pass.draw(3);
      if (views[0].data[55] >= 0) translucent(pass,true);
      if (views[0].data[55] < .007) {
        pass.setPipeline(bubbles);
        pass.draw(6,4860+13*17*4);
      }
    },
    destroy() {
      for (const {buffer} of views) buffer.destroy();
      fields.destroy();
      sourceGroup = null;
    }
  };
}
