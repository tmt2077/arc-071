import * as T from 'three'
import {v,view,all} from './loader.js'
import {guides} from './locks.js'

// Positions are the five head-local curve groups. The same tapers are used at all viewing angles.
function strandGeometry(bank,groups,motion){
 const paths=groups.map(([n,r])=>[n,bank.get(r,Int16Array)])
 const f=all.get('f'),detail=f.data.hair
 paths[0][1]=f.get(detail[0],Int16Array)
 const count=paths.reduce((k,[n,a])=>k+a.length/3,0)
 const point=new Float32Array(count*6),tan=new Int8Array(count*6),strand=new Float32Array(count*8)
 const skin=new Uint16Array(count*6)
 // Occlusion on the two rigid hair groups stays in head space.
 const cube=f.get(detail[2],Uint8Array),pairs=cube.length/6
 if(pairs!==paths.slice(0,2).reduce((n,[,p])=>n+p.length/3,0))throw Error('Strand volume mismatch')
 const minus=new Uint8Array(count*8),plus=new Uint8Array(count*8)
 for(let k=0;k<2*pairs;k++){
  const a=(k>>1)*6,b=4*k
  minus[b]=cube[a];minus[b+1]=cube[a+1];minus[b+2]=cube[a+2]
  plus[b]=cube[a+3];plus[b+1]=cube[a+4];plus[b+2]=cube[a+5]
 }
 const tri=new Uint32Array(6*paths.reduce((k,[n,a])=>k+(n-1)*a.length/(3*n),0))
 // Reserve the first two intervals of each scalp curve for a feathered
 // transition to the underlying hairline. They use the same points and tangents.
 const startRoots=tri.length-12*paths[0][1].length/(3*paths[0][0])
 let first=0,j=0,fringeFirst=0,fringeEnd=0,jRoot=startRoots
 const dir=v()
 for(let [id,[n,a]] of paths.entries()){
  if(id===3)fringeFirst=j
  if(id===4)fringeEnd=j
  const curves=a.length/(3*n)
  const bind=id>1?motion.get(motion.data.b[id-2],Uint16Array):null,coefficient=id===0?f.get(detail[1]):motion.get(motion.data.c[id])
  for(let c=0;c<curves;c++){
   const r=c*3*n,phase=((c*23827+id*671)%7841)/7841
   for(let k=0;k<n;k++){
    let p=r+3*k,l=Math.max(r,p-3),h=Math.min(r+3*(n-1),p+3),ratio=k/(n-1)
    dir.set(a[h]-a[l],a[h+1]-a[l+1],a[h+2]-a[l+2]).normalize().multiplyScalar(127)
    if(k) {
     const root=id===0&&k<=2
     let slot=root?jRoot:j
     tri[slot++]=first-2;tri[slot++]=first-1;tri[slot++]=first
     tri[slot++]=first;tri[slot++]=first-1;tri[slot++]=first+1
     if(root)jRoot=slot;else j=slot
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
 if(jRoot!==tri.length||j!==startRoots)throw Error('Strand interval count')
 const geom=new T.BufferGeometry()
 geom.setAttribute('position',new T.BufferAttribute(point,3))
 geom.setAttribute('direction',new T.BufferAttribute(tan,3,true))
 geom.setAttribute('tauN',new T.BufferAttribute(minus,4,true))
 geom.setAttribute('tauP',new T.BufferAttribute(plus,4,true))
 geom.setAttribute('fiber',new T.BufferAttribute(strand,4))
 geom.setAttribute('guideLink',new T.BufferAttribute(skin,3))
 geom.setIndex(new T.BufferAttribute(tri,1))
 geom.addGroup(0,fringeFirst,0)
 geom.addGroup(fringeFirst,fringeEnd-fringeFirst,1)
 geom.addGroup(fringeEnd,startRoots-fringeEnd,0)
 geom.addGroup(startRoots,tri.length-startRoots,2)
 return geom
}

export function strands(bank,groups,head,rig,shared){
 const motion=all.get('j'),simulation=guides(motion,head,rig)
 // Rest curves never move. Only the head transform and guide texture are per rig.
 const geom=shared||strandGeometry(bank,groups,motion)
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
   attribute vec4 fiber,tauN,tauP;
   uniform vec3 sun;
   centroid varying vec2 transmissionFit;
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
     p.z+=breeze*t*t*(kind<2.5?.031:.018);
    }
    vec4 at=modelViewMatrix*vec4(p,1.);
    V=normalize(-at.xyz);
    // The scalp and knot each have their own centre in the original head space.
    // Interpolate a growth envelope normal in addition to the fibre tangent.
    vec3 radial=kind<.5?(p-vec3(22.,-1.65,0.))*vec3(.80,.94,1.07):
     kind<1.5?p-vec3(50.,3.,0.):vec3(0.,(position.y-24.)*.66,position.z);
    clump=normalize(mat3(modelViewMatrix)*radial);
    if(kind<1.5){
     vec3 source=normalize(mat3(viewMatrix)*sun*mat3(modelViewMatrix));
     float beam=dot(mix(tauN.xyz,tauP.xyz,greaterThan(source,vec3(0.))),source*source);
     float ambient=dot(tauP.xyz+tauN.xyz,vec3(1./6.));
     transmissionFit=vec2(beam,ambient);
    }else transmissionFit=vec2(1.);
    Tn=normalize(mat3(modelViewMatrix)*tangent);
    vec3 edge=normalize(cross(Tn,V)+vec3(.00001));
    float diameter=kind<.5?.054:kind<1.5?.040:kind<2.5?.054:kind<3.5?.025:.029;
    float px=max(.0001,-at.z*2./(projectionMatrix[1][1]*pixels));
    float r=.5*diameter*mix(.6,1.28,relativeWidth)*(1.-.78*pow(t,3.5));
    float minimum=mix(.284,.246,step(1.5,kind))*px;
    #ifdef TEMPLE_LOCK
     minimum=.176*px;
    #endif
    float width=max(r,minimum*(1.-.72*smoothstep(.7,1.,t)))*mix(.83,1.12,seed);
    #ifdef SCALP_ROOT
     width*=mix(.54,1.,smoothstep(.0,.103,t));
    #endif
    at.xyz+=edge*width*fiber.x;
    strand=vec4(fiber.x,t,seed,step(1.5,kind));
    gl_Position=projectionMatrix*at;
   }`,
  fragmentShader:`
   centroid varying vec4 strand;
   centroid varying vec2 transmissionFit;
   centroid varying vec3 Tn,clump;
   centroid varying vec3 V;
   uniform vec3 sun;
   
   void main(){
    vec3 L=normalize(mat3(viewMatrix)*sun),T0=normalize(Tn),eye=normalize(V);
    float t=strand.y,w=strand.z;
    float l=dot(T0,L),v=dot(T0,eye);
    float h=dot(normalize(eye+L),T0);
    float rough=mix(.359,.419,strand.w);
    float spec=mix(.41,.47,strand.w);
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
    float direct=transmissionFit.x;
    float lift=mix(.30,1.06,smoothstep(.04,.48,transmissionFit.y));
    float litCore=smoothstep(.055,.79,direct);
    c*=mix(vec3(.68,.74,.83),vec3(1.05,1.02,.98),lift)*(.65+.35*lift);
    visible*=.16+.97*litCore;
    float band=pow(max(0.,dot(N,specDir)),11.);
    c*=mix(.65,1.,visible);
    float glare=band*mix(.33,1.,silhouette)*pow(s2,.72);
    vec3 key=vec3(1.,.795,.605)*(.008+.42*w*w*w);
    c+=key*mix(.88,.28,strand.w)*visible*(glare+.18*s1+.108*silhouette*silhouette*scatter);
    vec3 fibreNormal=normalize(N-dot(N,T0)*T0+vec3(.0001));
    float secondary=pow(max(0.,dot(fibreNormal,specDir)),39.)*s2;
    c+=vec3(1.,.855,.69)*secondary*(.022+3.2*pow(w,5.))*visible*mix(1.,.21,strand.w);
    // Narrow the primary highlight. Longitudinal variations come from the
    // tangent of each strand, not from the tessellation of the head surface.
    vec3 upSky=normalize(mat3(viewMatrix)*vec3(.08,.99,.035));
    float glint=dot(normalize(eye+upSky),T0);
    float sunward=pow(max(dot(N,upSky),0.),1.3);
    float silk=exp(-108.*(glint+.12)*(glint+.12))*sunward;
    c+=(1.-strand.w)*(.17+.83*lift)*(.024+.53*w*w*w*w)*silk*vec3(1.,.866,.73);
    // Cuticle reflection and through-light have different penetration depths.
    c+=(1.-strand.w)*(.008+1.11*w*w*w*w)*litCore*visible*max(0.,2.25*s1+.32*s2)*vec3(1.,.872,.74);
    c+=mix(vec3(.014,.012,.010),vec3(.007,.005,.003),litCore)*lift*(1.-strand.w)*(.12+.88*w*w);
    c+=vec3(.0032,.0046,.0071)*(1.-strand.w)*(1.-lift);
    c+=(1.-strand.w)*(.13+.87*w*w*w)*vec3(.019,.020,.021)*(.46+.54*sunward);
    // The tips and back fibres transmit a warm, broader secondary lobe.
    float transmission=pow(1.-max(dot(eye,N),0.),3.)*(.25+.75*scatter);
    c+=vec3(.099,.076,.055)*strand.w*(.34+.74*w*w)*(transmission+.18*s2);
    float shaft=mix(.49,.79,pow(w,3.))+.06*litCore;
    // Gloss peaks on the exposed sunward strands stay white.
    float glintPeak=smoothstep(.13,.67,dot(c,vec3(.21,.72,.07)));
    c*=mix(mix(shaft,1.19,glintPeak),1.,strand.w);
    c*=mix(.76,1.16,w);
    c*=mix(.66,1.,smoothstep(0.,.15,t))*(1.-.14*strand.w*t);
    // Separate glints reflected from the cuticle from a softer sky return
    // spread through neighbouring guard hairs. Neither lobe is screen fixed.
    if(strand.w<.5){
     vec3 highLight=normalize(L+eye+.70*upSky);
     float strandBand=pow(max(dot(N,highLight),0.),13.)*(.08+.92*sunward)*(.47+.53*lift);
     float skyBand=pow(max(dot(N,normalize(eye+upSky)),0.),16.)*(.15+.85*sunward);
     float rim=pow(silhouette,4.)*sunward*(1.-clamp(alignment*4.,0.,1.));
     float w4=w*w*w*w,w5=w4*w;
     float forwardScatter=2.71*strandBand*(.43+.57*s1)*(.108+2.04*w4)*(.56+.50*litCore);
     forwardScatter+=band*band*band*(.026+.66*w5)*(.24+.76*litCore)*(.5+.5*s2);
     float skyScatter=skyBand*(.001+.115*w4)+.56*rim*(.153+1.33*w5);
     float exposure=mix(.65,.91,smoothstep(.0,.165,t));
     c+=exposure*(forwardScatter*vec3(1.19,1.,.82)+skyScatter*vec3(.89,1.,1.16));
     // Longer paths through the bundle remove the white grazing flash.
     // The forward lobe remains strongest with the light behind the fibre.
     float through=smoothstep(.323,.665,opposition);
     vec3 floorLight=vec3(.019,.016,.013);
     vec3 filtered=max(c-floorLight,vec3(0.))*mix(vec3(.134,.111,.089),vec3(1.04,1.,.958),through);
     c=min(c,floorLight)+filtered;
     c+=vec3(.0055,.0031,.0018)*(.38+.62*w)*smoothstep(.12,.63,alignment);
    }
    // Match the broken edge at the base to the shaft. Keep the direction
    // and cuticle response while rolling the brightest samples into the bundle.
    vec3 tintRoot=vec3(.0148,.0119,.0125);
    float rootMask=(1.-strand.w)*(1.-smoothstep(.0,.32+.12*w,t));
    c=mix(c,max(c,tintRoot*(.49+1.76*w*w)),rootMask*.8);
    c=c/(1.+c*mix(2.82,.97,strand.w));
    c*=mix(.923,1.,strand.w);
    gl_FragColor=vec4(c,1.);
    #ifndef TONE_MAPPING
     // Encode the screen-space fibre axis for directional HDR resolve.
     // Tangents have no preferred sign. A half-circle covers all directions.
     vec2 guide=T0.xy;
     guide*=guide.y<0.?-1.:1.;
     gl_FragColor.a=.58+.08912677*atan(guide.x,max(.00001,guide.y));
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef SCALP_ROOT
     // Vary the first visible point of each curve to avoid a comb-like edge.
     float hairline=mix(.41,1.,smoothstep(.0,.059+.035*w,t));
     // From grazing angles the hair itself forms the silhouette. Carry its
     // depth through the aerial perspective and focus passes.
     gl_FragColor.a=mix(1.,hairline,smoothstep(.13,.51,dot(eye,N)));
    #endif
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
 const roots=mat.clone();roots.uniforms=mat.uniforms
 roots.defines={SCALP_ROOT:1};roots.transparent=true
 roots.forceSinglePass=true;roots.depthWrite=true
 roots.blending=T.CustomBlending;roots.blendSrc=T.SrcAlphaFactor;roots.blendDst=T.OneMinusSrcAlphaFactor
 roots.blendSrcAlpha=T.ZeroFactor;roots.blendDstAlpha=T.OneFactor
 const obj=new T.Mesh(geom,[mat,fringe,roots]);obj.frustumCulled=false;head.add(obj)
 obj.userData.ready=simulation.ready
 obj.userData.animate=(unit,t,dt,reset)=>{
  mat.uniforms.clock.value=t
  simulation.animate(unit,t,dt,reset)
 }
 obj.onBeforeRender=renderer=>{mat.uniforms.pixels.value=renderer.getRenderTarget()?.height||renderer.domElement.height}
 return obj
}

