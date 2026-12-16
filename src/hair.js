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
 let first=0,j=0,fringeFirst=0,fringeEnd=0
 const dir=v()
 for(let [id,[n,a]] of paths.entries()){
  if(id===3)fringeFirst=j
  if(id===4)fringeEnd=j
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
   centroid varying vec3 clump;
   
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
    // The scalp and knot each have their own centre in the original head space.
    // Interpolate a growth envelope normal in addition to the fibre tangent.
    vec3 radial=kind<.5?(p-vec3(22.,-1.65,0.))*vec3(.80,.94,1.07):
     kind<1.5?p-vec3(50.,3.,0.):vec3(0.,(position.y-24.)*.66,position.z);
    clump=normalize(mat3(modelViewMatrix)*radial);
    Tn=normalize(mat3(modelViewMatrix)*tangent);
    vec3 edge=normalize(cross(Tn,V)+vec3(.00001));
    float diameter=kind<.5?.047:kind<1.5?.040:kind<2.5?.054:kind<3.5?.025:.029;
    float px=max(.0001,-at.z*2./(projectionMatrix[1][1]*pixels));
    float r=.5*diameter*mix(.6,1.28,relativeWidth)*(1.-.78*pow(t,3.5));
    float minimum=mix(.255,.246,step(1.5,kind))*px;
    #ifdef TEMPLE_LOCK
     minimum=.176*px;
    #endif
    float width=max(r,minimum*(1.-.72*smoothstep(.7,1.,t)))*mix(.83,1.12,seed);
    at.xyz+=edge*width*fiber.x;
    strand=vec4(fiber.x,t,seed,step(1.5,kind));
    gl_Position=projectionMatrix*at;
   }`,
  fragmentShader:`
   centroid varying vec4 strand;
   centroid varying vec3 Tn,clump;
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
    float s1=exp(-4.05*(h+cuticle)*(h+cuticle)/(rough*rough));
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
    vec3 N=normalize(clump);
    float alignment=dot(L,N),silhouette=1.-clamp(dot(eye,N),0.,1.);
    float visible=mix(smoothstep(-.28,.57,alignment),.48,strand.w);
    vec3 specDir=normalize(eye+L);
    float band=pow(max(0.,dot(N,specDir)),5.);
    c*=mix(.65,1.,visible);
    float glare=band*mix(.33,1.,silhouette)*pow(s2,.72);
    vec3 key=vec3(1.,.795,.605)*(.016+.493*w*w*w);
    c+=key*mix(1.,.28,strand.w)*visible*(glare+.24*s1+.29*silhouette*silhouette*scatter);
    vec3 fibreNormal=normalize(N-dot(N,T0)*T0+vec3(.0001));
    float secondary=pow(max(0.,dot(fibreNormal,specDir)),17.)*s2;
    c+=vec3(1.,.855,.69)*secondary*(.09+1.45*w*w*w)*visible*mix(1.,.21,strand.w);
    // The tips and back fibres transmit a warm, broader secondary lobe.
    float transmission=pow(1.-max(dot(eye,N),0.),3.)*(.25+.75*scatter);
    c+=vec3(.099,.076,.055)*strand.w*(.34+.74*w*w)*(transmission+.18*s2);
    c*=mix(.76,1.16,w);
    c*=mix(.66,1.,smoothstep(0.,.15,t))*(1.-.14*strand.w*t);
    gl_FragColor=vec4(c,1.);
    #ifndef TONE_MAPPING
     gl_FragColor.a=.58;
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef TEMPLE_LOCK
     gl_FragColor.a=(.148+.124*w)*(1.-.59*t*t);
    #endif
   }`
 })
 // Forty-nine isolated strands fall across the face. Allow skin to contribute
 // through them, while the dense masses continue to write their full depth.
 const fringe=mat.clone();fringe.uniforms=mat.uniforms
 fringe.defines={TEMPLE_LOCK:1};fringe.transparent=true
 fringe.forceSinglePass=true;fringe.depthWrite=false
 geom.addGroup(0,fringeFirst,0)
 geom.addGroup(fringeFirst,fringeEnd-fringeFirst,1)
 geom.addGroup(fringeEnd,tri.length-fringeEnd,0)
 const obj=new T.Mesh(geom,[mat,fringe]);obj.frustumCulled=false;head.add(obj)
 obj.userData.ready=simulation.ready
 obj.userData.animate=(unit,t,dt,reset)=>{
  mat.uniforms.clock.value=t
  simulation.animate(unit,t,dt,reset)
 }
 obj.onBeforeRender=renderer=>{mat.uniforms.pixels.value=renderer.getRenderTarget()?.height||renderer.domElement.height}
 return obj
}

