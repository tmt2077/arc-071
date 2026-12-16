import * as T from 'three'
import {v,view,clamp,angle,damp} from './loader.js'

// Positions are the five head-local curve groups. The same tapers are used at all viewing angles.
export function strands(bank,groups,head){
 const paths=groups.map(([n,r])=>[n,bank.get(r,Int16Array)])
 const count=paths.reduce((k,[n,a])=>k+a.length/3,0)
 const point=new Float32Array(count*6),tan=new Int8Array(count*6),strand=new Float32Array(count*8)
 const tri=new Uint32Array(6*paths.reduce((k,[n,a])=>k+(n-1)*a.length/(3*n),0))
 let first=0,j=0
 const dir=v()
 for(let [id,[n,a]] of paths.entries()){
  const curves=a.length/(3*n)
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
     strand[b]=d*2-1;strand[b+1]=ratio;strand[b+2]=phase;strand[b+3]=id
    }
   }
  }
 }
 const geom=new T.BufferGeometry()
 geom.setAttribute('position',new T.BufferAttribute(point,3))
 geom.setAttribute('direction',new T.BufferAttribute(tan,3,true))
 geom.setAttribute('fiber',new T.BufferAttribute(strand,4))
 geom.setIndex(new T.BufferAttribute(tri,1))
 const trail=Array.from({length:8},()=>v()),velocity=trail.map(()=>v())
 const mat=new T.ShaderMaterial({
  side:T.DoubleSide,alphaToCoverage:true,
  uniforms:{clock:{value:0},links:{value:trail},sun:{value:view(v(-.51,.75,.44)).normalize()}},
  vertexShader:`
   uniform vec3 links[8];
   uniform float clock;
   attribute vec3 direction;
   attribute vec4 fiber;
   varying vec4 strand;
   varying vec3 Tn;
   varying vec3 V;
   void main(){
    float t=fiber.y,seed=fiber.z,kind=fiber.w;
    vec3 p=position;
    float u=t*6.999;
    int i=int(u);
    vec3 def=mix(links[i],links[i+1],fract(u));
    float wave=sin(clock*3.4-4.5*t+seed*1.15)+.52*sin(clock*5.1-t*8.2+seed*6.28);
    float freeEnd=smoothstep(1.6,1.92,kind)*(1.-.58*step(2.8,kind));
    float bend=freeEnd*smoothstep(.08,.89,t);
    p+=def*bend*(.84+seed*.27);
    p.z+=wave*(.95+seed*1.12)*bend*t;
    p.y+=.65*cos(clock*3.6-8.*t+seed*4.)*bend;
    p.x+=bend*.006*(def.z*def.z+def.y*def.y);
    // Keep the back curtain outside the nape and shoulder envelope.
    if(kind>1.9&&kind<2.1&&p.x<3.){
     float plane=14.7+9.6*smoothstep(2.,47.,-p.x)-abs(p.z)*.13;
     p.y=max(p.y,plane);
    }
    vec4 at=modelViewMatrix*vec4(p,1.);
    V=normalize(-at.xyz);
    Tn=normalize(mat3(modelViewMatrix)*(direction+(links[i+1]-links[i])*.053*bend));
    vec3 edge=normalize(cross(Tn,V)+vec3(.00001));
    float radius=mix(.095,.066,freeEnd)*(.73+.48*seed);
    radius*=1.-.85*pow(t,4.);
    float halfWidth=max(radius,.000135*(-at.z)*(.80+.30*seed));
    at.xyz+=edge*halfWidth*fiber.x;
    strand=vec4(fiber.x,t,seed,freeEnd);
    gl_Position=projectionMatrix*at;
   }`,
  fragmentShader:`
   varying vec4 strand;
   varying vec3 Tn;
   varying vec3 V;
   uniform vec3 sun;
   void main(){
    vec3 L=normalize(mat3(viewMatrix)*sun),T0=normalize(Tn),eye=normalize(V);
    float t=strand.y,w=strand.z;
    float l=dot(T0,L),v=dot(T0,eye);
    float h=dot(normalize(eye+L),T0);
    float s1=exp(-24.*pow(abs(h+.135-w*.052),2.));
    float s2=exp(-9.*pow(abs(h-.29+w*.07),2.));
    float edge=pow(1.-min(1.,abs(dot(normalize(cross(T0,cross(eye,T0))),L))),2.);
    float scatter=sqrt(max(0.,1.-l*l));
    vec3 tint=vec3(.07,.05,.04);
    float value=(.12+.21*w*w)*(.56+.44*scatter);
    vec3 c=tint*value;
    c+=vec3(.019,.021,.024)*s1*(.47+.65*w);
    c+=vec3(.014,.010,.008)*s2;
    c+=vec3(.026,.024,.021)*pow(max(dot(-L,eye),0.),3.)*scatter;
    c+=vec3(.0065,.0081,.011)*(.65+.35*edge);
    c*=mix(.78,1.,smoothstep(0.,.13,t))*(1.-.18*strand.w*t);
    float fade=(1.-smoothstep(.54,1.,abs(strand.x)))*(1.-smoothstep(.89,1.04,t)*.7);
    gl_FragColor=vec4(c,fade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 })
 const obj=new T.Mesh(geom,mat);obj.frustumCulled=false;head.add(obj)
 let yaw=0,last=v(),smooth=v(),was=false
 const accel=v(),wish=v()
 obj.userData.animate=(unit,t,dt,reset)=>{
  if(!was||reset||t<mat.uniforms.clock.value){
   for(let a of [...trail,...velocity])a.set(0,0,0)
   last.copy(unit.vel);smooth.copy(last);yaw=unit.yaw;was=true
  }
  mat.uniforms.clock.value=t
  let h=clamp(dt,.001,.065)
  smooth.lerp(unit.vel,damp(16,h));accel.copy(smooth).sub(last).multiplyScalar(1/h)
  const sin=Math.sin(unit.yaw),cos=Math.cos(unit.yaw)
  const omega=clamp(angle(unit.yaw-yaw)/h,-6.7,6.7)
  const front=smooth.x*cos+smooth.y*sin,side=smooth.y*cos-smooth.x*sin
  const turn=clamp(omega*4.1-side*.04+(accel.x*sin-accel.y*cos)*.003,-29,29)
  const lag=clamp(front*.047+(accel.x*cos+accel.y*sin)*.0046,-11,35)
  const slices=Math.ceil(h*125),tick=h/slices
  for(let iter=0;iter<slices;iter++){
   for(let i=1;i<8;i++){
    let a=i/7,f=4.7-a*2.65,k=f*f*29
    wish.set(a*Math.min(5,Math.abs(lag)*.15),lag*a,turn*a+1.65*a*Math.sin(t*2.35-a*2))
    wish.lerp(trail[i-1],.39)
    velocity[i].addScaledVector(wish.sub(trail[i]),k*tick).multiplyScalar(Math.exp(-tick*f*5.2))
    trail[i].addScaledVector(velocity[i],tick).clampLength(0,38)
   }
  }
  yaw=unit.yaw;last.copy(smooth)
 }
 return obj
}

