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
 const mat=new T.ShaderMaterial({
  depthTest:false,depthWrite:false,
  uniforms:{radiance:{value:target.texture},zAtlas:{value:target.depthTexture},
   invSize:{value:new T.Vector2()},portrait:{value:0},subject:{value:420},planes:{value:new T.Vector2()}},
  vertexShader:`
   varying vec2 at;
   void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}
  `,
  fragmentShader:`
   uniform sampler2D radiance;
   uniform highp sampler2D zAtlas;
   uniform vec2 invSize;
   uniform vec2 planes;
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
   vec3 focusColor(vec3 source,float depth){
    if(portrait<.01)return source;
    float c=clamp(abs(subject-depth)/max(depth,1.),0.,1.);
    float blur=portrait*smoothstep(.12,.94,c);
    if(blur<.045)return source;
    vec2 radius=mix(2.12,4.85,clamp((425.-subject)/142.,0.,1.))*invSize*blur;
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
    vec3 c=focusColor(screenSample(at),distanceZ);
    float sky=smoothstep(190000.,320000.,distanceZ);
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
  mat.uniforms.portrait.value=s.eye||0;mat.uniforms.subject.value=s.distance||415
  r.setRenderTarget(target);r.render(s.scene,s.camera)
  s.info={...r.info.render}
  r.setRenderTarget(null);r.render(scene,camera)
 }
 return {draw}
}
