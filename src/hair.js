import * as T from 'three'
import {v,view,all} from './loader.js'
import {guides} from './locks.js'

// Positions are the five head-local curve groups. The same tapers are used at all viewing angles.
export function strands(bank,groups,head,rig){
 const motion=all.get('j'),simulation=guides(motion,head,rig)
 const paths=groups.map(([n,r])=>[n,bank.get(r,Int16Array)])
 const count=paths.reduce((k,[n,a])=>k+a.length/3,0)
 const point=new Float32Array(count*6),tan=new Int8Array(count*6),strand=new Float32Array(count*8)
 const skin=new Uint16Array(count*6)
 const tri=new Uint32Array(6*paths.reduce((k,[n,a])=>k+(n-1)*a.length/(3*n),0))
 let first=0,j=0
 const dir=v()
 for(let [id,[n,a]] of paths.entries()){
  const curves=a.length/(3*n)
  const bind=id>1?motion.get(motion.data.b[id-2],Uint16Array):null,coefficient=motion.get(motion.data.c[id])
  for(let c=0;c<curves;c++){
   const r=c*3*n,phase=((c*23827+id*671)%7841)/7841
   for(let k=0;k<n;k++){
    let p=r+3*k,l=Math.max(r,p-3),h=Math.min(r+3*(n-1),p+3),ratio=k/(n-1)
    dir.set(a[h]-a[l],a[h+1]-a[l+1],a[h+2]-a[l+2]).normalize().multiplyScalar(127)
    if(k) {
     tri[j++]=first-2;tri[j++]=first-1;tri[j++]=first
     tri[j++]=first;tri[j++]=first-1;tri[j++]=first+1
    }
    for(let d=0;d<2;d++,first++){
     const i=first*3,b=first*4
     point[i]=a[p]/160;point[i+1]=a[p+1]/160;point[i+2]=a[p+2]/160
     tan[i]=Math.round(dir.x);tan[i+1]=Math.round(dir.y);tan[i+2]=Math.round(dir.z)
     strand[b]=d*2-1;strand[b+1]=ratio;strand[b+2]=phase;strand[b+3]=id+coefficient[c*n+k]/512
     if(bind){skin[i]=bind[3*c];skin[i+1]=bind[3*c+1];skin[i+2]=bind[3*c+2]}
    }
   }
  }
 }
 const geom=new T.BufferGeometry()
 geom.setAttribute('position',new T.BufferAttribute(point,3))
 geom.setAttribute('direction',new T.BufferAttribute(tan,3,true))
 geom.setAttribute('fiber',new T.BufferAttribute(strand,4))
 geom.setAttribute('guideLink',new T.BufferAttribute(skin,3))
 geom.setIndex(new T.BufferAttribute(tri,1))
 const mat=new T.ShaderMaterial({
  // Thin strand ribbons use the coverage of the multisampled geometry itself.
  // A second alpha-to-coverage test drops entire subpixel ribbons on some drivers.
  side:T.DoubleSide,alphaToCoverage:false,
  uniforms:{clock:{value:0},path:{value:simulation.field},pixels:{value:810},sun:{value:view(v(-.51,.75,.44)).normalize()}},
  vertexShader:`
   uniform highp sampler2D path;
   uniform float clock,pixels;
   attribute vec3 guideLink;
   attribute vec3 direction;
   attribute vec4 fiber;
   centroid varying vec4 strand;
   centroid varying vec3 Tn,V;
   
   vec3 guidePoint(int x,ivec3 j,vec3 w){
    return texelFetch(path,ivec2(x,j.x),0).xyz*w.x+
           texelFetch(path,ivec2(x,j.y),0).xyz*w.y+
           texelFetch(path,ivec2(x,j.z),0).xyz*w.z;
   }
   void main(){
    float t=fiber.y,seed=fiber.z,kind=floor(fiber.w);
    float relativeWidth=fract(fiber.w)*2.;
    vec3 p=position,tangent=direction;
    if(kind>1.5){
     int x=int(t*15.+.5);
     ivec3 j=ivec3(guideLink)>>8;
     vec3 w=guideLink-vec3(j)*256.;
     w/=max(dot(w,vec3(1.)),1.);
     p+=guidePoint(x,j,w);
     tangent+=guidePoint(x+16,j,w);
     float breeze=(sin(clock*3.4-t*4.5+seed*2.)+.4*cos(clock*5.13-t*7.8+seed*6.28));
     p.z+=breeze*t*t*(kind<2.5?.58:.23);
    }
    vec4 at=modelViewMatrix*vec4(p,1.);
    V=normalize(-at.xyz);
    Tn=normalize(mat3(modelViewMatrix)*tangent);
    vec3 edge=normalize(cross(Tn,V)+vec3(.00001));
    float diameter=kind<.5?.047:kind<1.5?.040:kind<2.5?.054:kind<3.5?.025:.029;
    float px=max(.0001,-at.z*2./(projectionMatrix[1][1]*pixels));
    float r=.5*diameter*mix(.6,1.28,relativeWidth)*(1.-.78*pow(t,3.5));
    float minimum=mix(.272,.244,step(1.5,kind))*px;
    float width=max(r,minimum*(1.-.72*smoothstep(.7,1.,t)))*mix(.83,1.12,seed);
    at.xyz+=edge*width*fiber.x;
    strand=vec4(fiber.x,t,seed,step(1.5,kind));
    gl_Position=projectionMatrix*at;
   }`,
  fragmentShader:`
   centroid varying vec4 strand;
   centroid varying vec3 Tn;
   centroid varying vec3 V;
   uniform vec3 sun;
   
   void main(){
    vec3 L=normalize(mat3(viewMatrix)*sun),T0=normalize(Tn),eye=normalize(V);
    float t=strand.y,w=strand.z;
    float l=dot(T0,L),v=dot(T0,eye);
    float h=dot(normalize(eye+L),T0);
    float rough=mix(.355,.392,strand.w);
    float spec=mix(.58,.515,strand.w);
    vec3 tint=mix(vec3(.07,.05,.04),vec3(.026042,.018808,.014468),strand.w);
    float cuticle=.12+(w-.5)*.086;
    float s1=exp(-3.8*(h+cuticle)*(h+cuticle)/(rough*rough));
    float s2=exp(-1.25*(h-2.*cuticle)*(h-2.*cuticle)/(rough*rough));
    float scatter=sqrt(max(0.,1.-l*l));
    float opposition=max(dot(-L,eye),0.);
    float edge=pow(1.-clamp(abs(dot(normalize(cross(T0,cross(eye,T0))+vec3(.00001)),L)),0.,1.),2.);
    vec3 c=tint*mix(.085,.264,w*w)*(.43+.57*scatter);
    c+=vec3(.138,.149,.164)*s1*spec*(.52+.71*w)*scatter;
    c+=sqrt(tint)*vec3(.136,.107,.089)*s2*spec;
    c+=vec3(.033,.027,.023)*opposition*opposition*opposition*scatter;
    // A broader anisotropic reflection follows the clump, blended with a warm rim.
    vec3 fill=normalize(mat3(viewMatrix)*vec3(-.91,.39,-.23));
    float back=dot(T0,normalize(fill+eye));
    float lobe=exp(-13.*(back+.125)*(back+.125));
    float contrast=(.42+.74*w)*(.55+.45*scatter);
    c+=mix(vec3(.037,.029,.024),vec3(.015,.014,.014),strand.w)*lobe*contrast;
    c+=vec3(.0044,.0061,.009)*(.56+.67*edge);
    c*=mix(.66,1.,smoothstep(0.,.15,t))*(1.-.14*strand.w*t);
    gl_FragColor=vec4(c,1.);
    #ifndef TONE_MAPPING
     gl_FragColor.a=.58;
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 })
 const obj=new T.Mesh(geom,mat);obj.frustumCulled=false;head.add(obj)
 obj.userData.ready=simulation.ready
 obj.userData.animate=(unit,t,dt,reset)=>{
  mat.uniforms.clock.value=t
  simulation.animate(unit,t,dt,reset)
 }
 obj.onBeforeRender=renderer=>{mat.uniforms.pixels.value=renderer.getRenderTarget()?.height||renderer.domElement.height}
 return obj
}

