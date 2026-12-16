import * as T from 'three'

export function optics(s){
 const r=s.renderer
 if(!r.extensions.has('EXT_color_buffer_float'))return null
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const target=new T.WebGLRenderTarget(1,1,{
  type:T.HalfFloatType,format:T.RGBAFormat,
  depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),samples:4,
  generateMipmaps:false,stencilBuffer:false
 })
 const size=new T.Vector2()
 const graded=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:false,stencilBuffer:false})
 const mat=new T.ShaderMaterial({
  depthTest:false,depthWrite:false,
  uniforms:{lensY:{value:1},passId:{value:0},radiance:{value:target.texture},zAtlas:{value:target.depthTexture},
   viewBasis:{value:new T.Matrix3()},eyeLevel:{value:0},sunAxis:{value:s.dome.material.uniforms.dir.value},
   invSize:{value:new T.Vector2()},portrait:{value:0},subject:{value:420},planes:{value:new T.Vector2()}},
  vertexShader:`
   varying vec2 at;
   void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}
  `,
  fragmentShader:`
   uniform int passId;
   uniform float lensY;
   uniform sampler2D radiance;
   uniform highp sampler2D zAtlas;
   uniform vec2 invSize;
   uniform vec2 planes;
   uniform mat3 viewBasis;
   uniform vec3 sunAxis;
   uniform float eyeLevel;
   uniform float portrait;
   uniform float subject;
   varying vec2 at;
   float distanceAt(vec2 coord){
    float depth=textureLod(zAtlas,coord,0.).r;
    return planes.x*planes.y/max(planes.x,planes.y*(1.-depth)+planes.x*depth);
   }
   bool invalidColor(vec3 c){return any(equal(floatBitsToUint(c)&uvec3(0x7f800000u),uvec3(0x7f800000u)))||any(greaterThan(abs(c),vec3(3200.)));}
   vec3 screenSample(vec2 coord){
    vec3 c=textureLod(radiance,coord,0.).rgb;
    if(invalidColor(c)){
     c=texelFetch(radiance,clamp(ivec2(coord/invSize),ivec2(0),textureSize(radiance,0)-ivec2(1)),0).rgb;
     if(invalidColor(c))c=textureLod(radiance,coord+invSize*vec2(1.9,2.8),0.).rgb;
     if(invalidColor(c))c=vec3(.095,.09,.085);
    }
    return clamp(c,vec3(0.),vec3(34.));
   }
   // The detached subsurface profile stores the diffuse mean free path in centimetres.
   // Evaluate a normalized two-exponential diffusion kernel in linear HDR. The actor
   // tag and scene depth keep the lobes out of the eye, brows and background.
   vec3 skinScatter(vec3 source,float depth,float a){
    if(depth>692.||a<.065||a>.19)return source;
    float cmPerPixel=2.*max(1.,depth)*invSize.y/lensY;
    float strength=1.-smoothstep(.14,.43,cmPerPixel);
    if(strength<.012)return source;
    vec3 base=vec3(.609375,.394274,.317383);
    vec3 mfp=.55*vec3(.890625,.157173,.060303);
    vec3 falloff=1.9-base+3.5*(base-.8)*(base-.8);
    vec3 d=mfp/falloff;
    vec3 sum=source*vec3(.92,1.35,1.58),norm=vec3(.92,1.35,1.58);
    vec2 dir=vec2(.927,.375);
    for(int i=0;i<12;i++){
     float ring=float(i/4);
     float r=(.69+ring*(.616+.28*ring))*cmPerPixel;
     vec2 addr=at+dir*(r/cmPerPixel)*invSize;
     vec4 tap=textureLod(radiance,addr,0.);
     float keep=1.-smoothstep(.028,.135,abs(a-tap.a));
     keep*=1.-smoothstep(.14,.46+r*2.6,abs(depth-distanceAt(addr)));
     float albedoEdge=dot(abs(source-tap.rgb),vec3(.3,.52,.18));
     keep*=1.-smoothstep(.12,.475,albedoEdge);
     vec3 e=exp(-r/(3.*d));
     vec3 weight=(e+e*e*e)*(.32+.043*ring)*keep;
     sum+=tap.rgb*weight;norm+=weight;
     dir=(i==3||i==7)?mat2(.73737,-.67549,.67549,.73737)*dir:vec2(dir.y,-dir.x);
    }
    vec3 result=sum/norm;
    return mix(source,result,vec3(.84,.75,.64)*strength);
   }
   vec3 fibreEdge(vec3 source,float depth,float a){
    if(depth>812.||a<.32||a>.94)return source;
    vec2 d=invSize*.69;
    vec3 sum=source*1.46;
    float weight=1.46;
    for(int i=0;i<4;i++){
     vec2 off=vec2(i<2?1.:-1.,(i==0||i==2)?1.:-1.);
     vec4 tap=textureLod(radiance,at+d*off,0.);
     float scale=.66*(1.-.9*smoothstep(.128,.309,abs(tap.a-a)));
     scale/=1.+9.*abs(dot(tap.rgb-source,vec3(.22,.68,.1)));
     sum+=tap.rgb*scale;weight+=scale;
    }
    return mix(source,sum/weight,.76);
   }
   vec3 focusColor(vec3 source,float depth){
    if(portrait<.01)return source;
    float c=clamp(abs(subject-depth)/max(depth,1.),0.,1.);
    float blur=portrait*smoothstep(.12,.94,c);
    if(blur<.045)return source;
    vec2 radius=mix(1.18,3.82,clamp((425.-subject)/142.,0.,1.))*invSize*blur;
    vec2 d=vec2(.25,.177);
    vec3 sum=source;
    float total=1.;
    for(int i=0;i<16;i++){
     vec2 uv=at+d*radius;
     float z=distanceAt(uv);
     float valid=smoothstep(subject*.98,subject*1.43,z);
     sum+=screenSample(uv)*valid;
     total+=valid;
     d=mat2(-.73737,-.67549,.67549,-.73737)*d;
     d*=sqrt(float(i+2)/float(i+1));
    }
    return mix(source,sum/total,blur);
   }
   void main(){
    float distanceZ=distanceAt(at);
    vec3 c=screenSample(at);
    if(passId==2){
     c=focusColor(c,distanceZ);
    }else{
    if(distanceZ<812.){
     float materialAlpha=textureLod(radiance,at,0.).a;
     c=skinScatter(c,distanceZ,materialAlpha);
     c=fibreEdge(c,distanceZ,materialAlpha);
    }
    float sky=smoothstep(292000.,415000.,distanceZ);
    if(distanceZ>3600.&&distanceZ<447000.){
     vec3 look=viewBasis*vec3(2.*at-1.,1.);
     float height=eyeLevel+look.y*distanceZ;
     vec3 rayDir=normalize(look);
     float h=max(0.,rayDir.y),mu=max(0.,dot(rayDir,sunAxis));
     vec3 air=mix(vec3(.76,.891,1.168),vec3(.095,.134,.21),smoothstep(-.084,.56,h));
     air+=vec3(1.,.91,.76)*(pow(mu,10.)*.32+pow(mu,155.)*1.36+7.*pow(mu,3200.));
     // Integrate scattered light across the gate, then merge low mountain roots into the sky.
     float lengthM=distanceZ*.01;
     float gate=max(0.,lengthM-36.);
     float density=mix(.126,1.,smoothstep(94.,211.,lengthM));
     float fog=(1.-exp(-gate*.00275))*density*(.51+.28*(1.-smoothstep(600.,6100.,height)))*(1.-smoothstep(640.,1920.,lengthM)*.72);
     vec3 inLight=mix(vec3(.59,.525,.49),air*.93,smoothstep(180.,744.,lengthM));
     c=mix(c,inLight,fog);
     float valley=smoothstep(58000.,171000.,distanceZ)*(1.-smoothstep(-1250.,20200.,height));
     c=mix(c,air,valley);
     sky=mix(sky,1.,valley);
    }
    float farLayer=smoothstep(4200.,27000.,distanceZ);
    float closeField=smoothstep(160.,4400.,distanceZ);
    vec3 winterLight=mix(vec3(.031,.024,.019),vec3(.093,.085,.079),farLayer);
    // Low winter sun illuminates the suspended snow in front of the timber gallery.
    float mist=(1.-sky)*(.13+.765*closeField)*(1.-.43*farLayer);
    vec3 grade=mix(vec3(1.07,1.06,1.03),vec3(1.11,1.065,.997),closeField);
    float lum=dot(c,vec3(.2126,.7152,.0722));
    float exposure=mix(1.265,.89,sky);
    c*=grade*exposure;
    c=mix(c,c*.94+winterLight,mist*(1.-.59*smoothstep(.04,.7,lum)));
    float ray=pow(clamp(1.-abs(at.y-.53)*1.6,0.,1.),1.5);
    c+=vec3(.006,.005,.004)*ray*mist;
    c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,mix(.91,.89,sky));
    c*=1.-.135*dot(at-.5,at-.5);
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }
  `
 })
 const lens=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 lens.frustumCulled=false;scene.add(lens)
 function draw(){
  if(s.quality===0){r.render(s.scene,s.camera);s.info={...r.info.render};return}
  r.getDrawingBufferSize(size)
  if(size.x!==target.width||size.y!==target.height){
   target.samples=size.x*size.y>3800000?2:4
   target.setSize(size.x,size.y)
   mat.uniforms.invSize.value.set(1/size.x,1/size.y)
  }
  mat.uniforms.planes.value.set(s.camera.near,s.camera.far)
  const m=s.camera.matrixWorld.elements,f=s.camera.projectionMatrix.elements
  mat.uniforms.lensY.value=f[5]
  mat.uniforms.viewBasis.value.set(m[0]/f[0],m[4]/f[5],-m[8],m[1]/f[0],m[5]/f[5],-m[9],m[2]/f[0],m[6]/f[5],-m[10])
  mat.uniforms.eyeLevel.value=m[13]
  mat.uniforms.portrait.value=s.eye||0;mat.uniforms.subject.value=s.distance||415
  r.setRenderTarget(target);r.render(s.scene,s.camera)
  s.info={...r.info.render}
  // Scatter and grade the background before sampling the circle of confusion.
  // This keeps the raw mountain edge from bleeding into adjacent sky texels.
  const layers=s.eye>.01
  mat.uniforms.passId.value=layers?1:0
  mat.uniforms.radiance.value=target.texture
  if(layers){
   if(size.x!==graded.width||size.y!==graded.height)graded.setSize(size.x,size.y)
   r.setRenderTarget(graded);r.render(scene,camera)
   mat.uniforms.passId.value=2
   mat.uniforms.radiance.value=graded.texture
  }
  r.setRenderTarget(null);r.render(scene,camera)
 }
 return {draw}
}
