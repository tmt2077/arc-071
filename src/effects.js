import {uploadInstances} from './gpu-geometry.js'
import {clay108} from './clay108.js'
import {groundStrokes104} from './skid104.js'
const body22=Float32Array.from([1,2.00705361,4.01737595,6.0652914,8.11649227,10.1849384,12.2534323,14.3220787,16.3842831,18.4327965,20.465126,22.473175,24.4520454,26.3993053,28.3011341,30.1672668,31.9684696,33.7331467,35.4101334,37.0530205,38.5822144,40.0829849,41.4407959,42.77911,43.9419556,45.0893631,46.04179,46.9673996,47.6963768,48.3765984,48.8618011,49.2730522,49.4941444,49.6386757,49.6470985,49.6447601,49.6287193,49.6059456,49.5769539,49.5403442,49.4986534,49.448494,49.3943481,49.3309288,49.2645836,49.1881905,49.1098862,49.0208092,48.9307976,48.8293266,48.7269554,48.6142731,48.4998322,48.3761864,48.2499695,48.1156082,47.9778976,47.8330727,47.6841583,47.5291138,47.3692856,47.2042732,47.0338135,46.8590813,46.6782837,46.4940758,46.3032265,46.1097908,45.9091797,45.706768,45.496685,45.2855492,45.0662727,44.8463249,44.6184807,44.389679,44.1538506,43.9164734,43.6729088,43.4272499,43.1762009,42.9225464,42.6642609,42.4028969,42.1376228,41.8688431,41.5968246,41.3209114,41.0424004,40.7596474,40.4748917,40.185585,39.8948364,39.5992584,39.3027611,39.0012054,38.6992111,38.3919601,38.0843124,37.7720642,37.459053,37.1420479,36.8239632,36.5024567,36.1795845,35.853817,35.5264473,35.1966705,34.8650932,34.5315552,34.1960487,33.8590012,33.5198631,33.1795502,32.8370667,32.4937401,32.1481934,31.8020935,31.453783,31.1051693,30.7543755,30.40341,30.050499,29.6973763,29.3426933,28.9877052,28.6314983,28.2749348,27.91745,27.5595932,27.2010784,26.8422203,26.4829254,26.123354,25.7635288,25.403532,25.0434227,24.6832867,24.3231373,23.9631519,23.6032181,23.2436714,22.884201,22.525383,22.1666222,21.808815,21.4511032,21.0945034,20.7381382,20.3829937,20.0282574,19.6748161,19.3219986,18.9705086,18.6198978,18.2706089,17.922493,17.5756474,17.2303123,16.8861637,16.5439014,16.2026978,15.8637991,15.5257959,15.1905384,14.8559675,14.5246449,14.1937656,13.8666687,13.539897,13.2171421,12.8949184,12.5765982,12.2592144,11.9455795,11.6333227,11.3246145,11.0177746,10.7142563,10.4131212,10.1150227,9.81987667,9.52745628,9.23859024,8.95209503,8.66979599,8.38947392,8.11402988,7.84012651,7.57182503,7.30459213,7.04372978,6.78342247,6.53027296,6.27771664,6.03198481,5.78747845,5.54940939,5.31323862,5.08308363,4.85553694,4.63353777,4.41490126,4.20131254,3.99187636,3.78694177,3.58699608,3.39097238,3.2008028,3.01392865,2.83382058,2.65634608,2.48659468,2.31877589,2.15966272,2.00173831,1.85355115,1.7061857,1.56880307,1.4326961,1.30595887,1.1813978,1.06555033,0.952820182,0.848112822,0.74750334,0.654184401,0.565983653,0.484301507,0.408797592,0.339000612,0.276482791,0.218821317,0.169574589,0.124290995,0.0886055976,0.0559542067,0.0341201276,0.0143492846,0.00664913468])
const range22=Float32Array.from([3500,2712.12427,2809.05688,3273.62817,3392.90991,3490.18066,3219.29468,2951.30127,3487.68237,3372.60815,3335.27808,3231.69092,3389.53955,2867.81714,3179.10986,3462.04468,3135.8811,3373.92603,3409.95337,2606.70605,2616.68774,3243.64478,3467.83936,3063.17651,3286.79785,3221.44043,2936.72388,3303.39185,3246.84741,3467.27637,3233.81787,2453.34619,3161.09863,3283.33569,3214.63599,2755.5166,2818.1499,2833.34741,3368.01636,3144.06226,3470.64014,2574.50171,2985.32983,3349.21387,2884.6665,3442.31177,3036.06592,3019.55054,3177.4856,2956.28467,3251.13989,3042.35498,3234.06616,2560.41382,2626.21729,2530.29004,3179.75171,3414.12964,3222.67554,3207.37329,2992.51807,3190.30786,2856.04419,2930.65991,3436.25977,3128.19165,2836.12183,2799.42188,2790.82617,2953.56934,2593.5918,2980.59058,2524.91187,2611.42993,2824.24854,3220.52002,2841.93506,3077.83374,3100.84155,2558.66479,2555.17944,2820.58374,3370.23145,2721.96265,3432.04272,2738.5415,3203.51172,2706.06836,3084.28247,2638.35181,2851.97461,3178.73438,3421.46631,2917.69067,2679.40942,3421.23242,2493.81128,2732.46021,3359.62109,3143.66138,3373.16675,3337.62793,2853.42114,3353.47388,2820.22339,2795.00635,3220.12329,3393.31567,2855.57617,2856.99146,3034.24194,2840.07886,2955.40063,3266.16235,2763.47656,3435.81299,2944.04663,3466.05054,3151.59863,2868.2876,2673.44482,2555.40356,2523.37622,3044.37598,2971.65552,2977.698,2912.63232,3462.24829,3159.36108,3088.39258,3314.09082,2630.64355,3454.86792,3095.01538,2941.37451,2569.49658,3343.33765,3319.38062,2533.51733,2467.64453,3327.64697,3120.66479,2648.51099,2903.94653,3092.96118,3359.83081,3168.73022,2695.94702,2682.13062,3026.65869,2458.13867,3076.7915,3479.22388,2567.7334,3306.19458,3087.53149,3371.3894,3051.9519,3213.74341,3029.32007,2591.89966,3299.0979,3122.74536,3102.15137,2922.4187,2940.75806,2627.65527,2452.46558,2607.37036,2752.68555,3065.40649,3004.12866,3333.04785,2913.46484,2969.40088,2813.85327,3030.71973,3459.67603,3349.34741,3439.91724,2874.8479,3244.34937,3043.0481,2694.63452,2672.3855,2970.96387,3196.59424,3022.12305,2634.74414,3111.49365,3005.68042,3388.6438,3415.71436,2527.58765,2456.02246,2953.37085,2454.76611,3499.58398,3424.0166,2952.51953,3132.63354,2857.56592,2642.08887,3074.48291,2718.8291,3277.52295,3187.84229,3007.28271,3307.68091,2917.5874,2676.53467,3080.82251,3484.87451,3131.01587,2921.54175,2952.02808,2900.83813,2688.56177,3351.69971,3219.02539,2984.88257,3481.41602,2999.37573,2882.6333,3140.39526,2782.08813,2462.43066,2746.93213,3225.10522,2555.52441,3148.16748,3229.36987,3420.71655,2719.01636,3114.55591,3392.78125,2739.06226,3436.47339,3185.20728,2465.28809])
const foot22=Float32Array.from([100,498.939026,497.878113,496.161255,493.132721,490.104156,485.918182,481.153534,476.388885,470.119629,463.850311,457.156647,449.614197,442.071777,433.834839,425.250763,416.666656,407.272339,397.878082,388.290894,378.317871,368.344879,358.140411,347.82016,337.499939,327.063965,316.627991,306.230591,295.91037,285.590149,275.501434,265.528473,255.555481,246.161179,236.766891,227.642654,219.058578,210.474518,202.584869,195.042419,187.499969,181.230698,174.961426,169.19368,164.429016,159.664352,156.057114,153.028564,150.000031,147.941895,145.883789,143.842346,141.834274,139.826187,137.851059,135.89241,133.933762,132.023941,130.11412,128.220383,126.35878,124.497177,122.667328,120.853355,119.039368,117.272423,115.50547,113.753998,112.033447,110.312912,108.622917,106.948196,105.273483,103.643967,102.014458,100.399818,98.8149033,97.2299957,95.6744308,94.1335373,92.5926361,91.0951462,89.5976486,88.114418,86.6597214,85.2050323,83.7784653,82.3659668,80.9534683,79.5825577,78.2116623,76.8544159,75.5245056,74.1945953,72.8916016,71.6020889,70.3125687,69.0628204,67.8130798,66.5764008,65.3658524,64.1552963,62.9704666,61.7984886,60.6265182,59.4925156,58.3585205,57.2369766,56.1403503,55.0437279,53.9716187,52.9117699,51.8519173,50.8282318,49.8045464,48.7927208,47.8046074,46.816494,45.8516884,44.8985329,43.9453812,43.0265846,42.1077919,41.2002487,40.3152122,39.4301758,38.5672455,37.7153664,36.8634872,36.0441628,35.2248383,34.4161606,33.6287804,32.8414001,32.0749207,31.3188877,30.5628605,29.8375664,29.1122761,28.3970299,27.7018814,27.0067329,26.3312759,25.6656609,25.0000515,24.3633785,23.7267056,23.099474,22.4911327,21.8827915,21.2929325,20.7123203,20.1317062,19.5782223,19.0247402,18.480093,17.9531288,17.4261665,16.916481,16.4154415,15.9144001,15.4386806,14.962965,14.4954815,14.0444727,13.5934649,13.1585283,12.7316322,12.3047371,11.9013491,11.497963,11.1022091,10.7217293,10.3412495,9.97563839,9.61746597,9.2592926,8.92281628,8.58634186,8.25690079,7.9415307,7.62616158,7.32445145,7.02957344,6.73469591,6.45970917,6.18472528,5.91616964,5.66047907,5.40478897,5.16154766,4.92453432,4.68752146,4.4686017,4.24968433,4.03658915,3.8351469,3.63370395,3.44351244,3.25895,3.07438731,2.9060986,2.73781252,2.57474828,2.42213535,2.26952219,2.12695646,1.9894172,1.85187817,1.72879827,1.60572076,1.48726344,1.37805295,1.26884246,1.16847217,1.07252514,0.976578116,0.893289149,0.810002148,0.730730474,0.659495533,0.588260651,0.524662137,0.464884669,0.4051072,0.356172979,0.307240605,0.26172474,0.223047331,0.184369907,0.15211916,0.123084269,0.0940493867,0.074051924,0.0540560745,0.0368735269,0.0253221579,0.0137707889,0.00743934419,0.00372001808])
function sample22(values,tick){const i=tick|0;return values[i]+(values[Math.min(239,i+1)]-values[i])*(tick-i)}
import {contactBurst78,tickBurst78} from './burst78.js'
import {bindPowder76} from './scuff76.js'
function curveAt(a,u){
 const z=Math.min(1,Math.max(0,u))*(a.length-1),i=Math.floor(z)
 return a[i]+((a[i+1]??a[i])-a[i])*(z-i)
}
import {flurry} from './flurry.js'
import {ornaments} from './notify.js'
import * as T from 'three'
import {capsule} from './contact.js'
import {nextContact} from './cadence.js'
import {all,clamp,v,view,forward,mix,smooth} from './loader.js'

const X=v(1),Y=v(0,1),Z=v(0,0,1),tau=2*Math.PI,rand=()=>Math.random()*2-1
const gold=0xffc26d,blue=0x82d8ff
const target=e=>e.rig.pin('pelvis')
export class Effects{
 constructor(stage,blade){
  this.s=stage;this.blade=blade;this.root=new T.Group()
  stage.world.add(this.root)
  this.glow=new T.PointLight(0xffcf82,0,760,2)
  this.root.add(this.glow)
  this.volley=81791;this.shots=[];this.dust=[];this.labels=[];this.history=[]
  this.beamDirection=v();this.shotTail=v()
  this.unit=new T.CylinderGeometry(.55,1,1,9,1,true)
  this.steel=new T.MeshStandardMaterial({color:0x86a7bc,emissive:0x243745,metalness:.8,roughness:.23,side:T.DoubleSide})
  this.sparkMat=new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})
  this.spark=new T.InstancedMesh(this.unit,this.sparkMat,820);this.spark.frustumCulled=false;this.spark.count=0
  this.spark.setColorAt(0,new T.Color(1,1,1));this.root.add(this.spark);this.tmp=new T.Object3D();this.sparkDirection=new T.Vector3();this.sparkColor=new T.Color()
  this.ribbon=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:0xffdaa8,transparent:true,opacity:.34,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}))
  this.ribbon.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(16*6),3))
  const tris=[];for(let i=0;i<30;i+=2)tris.push(i,i+1,i+2,i+1,i+3,i+2)
  this.ribbon.geometry.setAttribute('uv',new T.BufferAttribute(Float32Array.from({length:64},(_,i)=>i%2?Math.floor(i/2)%2:Math.floor(i/4)/15),2))
  this.ribbon.geometry.setIndex(tris);this.ribbon.frustumCulled=false;this.root.add(this.ribbon)
 }
 async init(key){
  this.powder76=await bindPowder76(this,all.get('s').get(all.get('s').data.zs76))
  this.skid104=await groundStrokes104(this,all.get('s'))
  this.clay108=await clay108(this,all.get('s'))
  this.decorate=await ornaments(this,key)
  const b=all.get('s'),[flake,trail]=await Promise.all([1,3].map(i=>b.tex(b.data.fx[i])))
  const mist=await b.tex(b.data.powder)
  const powderGeo=new T.BufferGeometry()
  this.spray=[];this.maxPowder=420
  for(let [key,n] of [['position',3],['billow',4]])powderGeo.setAttribute(key,new T.BufferAttribute(new Float32Array(this.maxPowder*n),n).setUsage(T.DynamicDrawUsage))
  this.mist=new T.Points(powderGeo,new T.ShaderMaterial({
   uniforms:{smoke:{value:mist},pixels:{value:900}},
   transparent:true,depthWrite:false,
   vertexShader:`
    varying vec4 state;
    attribute vec4 billow;
    uniform float pixels;
    void main(){
     vec4 p=modelViewMatrix*vec4(position,1.);
     gl_Position=projectionMatrix*p;
     gl_PointSize=clamp(billow.y*pixels*projectionMatrix[1][1]/max(1.,-p.z)*.5,1.,196.);
     state=billow;
    }`,
   fragmentShader:`
    varying vec4 state;uniform sampler2D smoke;
    void main(){
     vec2 v=gl_PointCoord-.5;
     float t=state.x,dist=length(v),frame=floor(t*49.);
     vec2 uv=(gl_PointCoord+vec2(mod(frame,8.),floor(frame/8.)))/8.;
     vec4 density=texture2D(smoke,uv);
     float alpha=state.z>0.?(.55*density.r+.32*density.g+.13*density.b):.95;
     alpha*=1.-smoothstep(.21,.50,dist);
     alpha*=smoothstep(0.,.07,t)*(1.-smoothstep(.21,1.,t));
     vec3 tint=mix(vec3(.52,.615,.734),vec3(1.,.987,.956),state.w);
     gl_FragColor=vec4(tint,alpha*(state.z>0.?.55:.91));
    }`
  }))
  this.mist.frustumCulled=false;this.root.add(this.mist)
  this.ribbon.material.map=trail
  this.charging=await bindCharge(this)
  this.snow=flurry(flake);this.root.add(this.snow)
 }
 prime(c){
  // Seed the actual effect materials and vertex layouts before accepting a first input.
  this.fire(80000001,1,.6,c);this.fire(80009904,1,.5,c)
  this.burst(c.p.rig.pin('pelvis'),gold,1,7)
  for(let s of this.shots)s.age=.17
  this.render(c,.001)
  this.powder76?.prime();this.skid104.prime();this.clay108.prime()
  const marker=new T.Object3D()
  marker.position.copy(c.p.rig.pin('pelvis'));marker.scale.setScalar(2);marker.updateMatrix()
  for(let o of this.root.children){
   if(o.isInstancedMesh){
    o.setMatrixAt(0,marker.matrix)
    o.instanceMatrix.needsUpdate=true;o.visible=true;o.count=1
   }
  }
  this.ribbon.visible=true
  for(let m of this.surfaces){m.mesh.visible=true;m.geo.setDrawRange(0,Math.max(6,m.i*6))}
  for(let shot of this.shots)for(let o of shot.objs)o.frustumCulled=false
 }
 syncStorm109(c){
  const q=this.storm109
  if(!q)return
  const p=c.p,a=p.action
  const age=c.time-q.at
  const valid=p.hp>0&&c.time>=q.last&&age>=0&&age<=4.96
  const carry=valid&&q.slip&&(a===q.slip||!a)
  if(!carry&&(!valid||q.slip||a!==q.owner||a.t+.00001<q.tick)){
   if(q.source===this.collapse)this.collapse=null
   this.storm109=null
   return
  }
  q.last=c.time
  if(!carry)return
  // Inverse of e.wallFrame from the accepted Dodge onward (0.8x then 1x).
  const join=22.6333328
  const w=q.wall(q.from)+(c.time-q.released)
  const d=w-q.wall(join)
  q.tick=join+d*(d<0?.8:1)
  q.carry=true
  q.lamp.at=w-q.wall(20.016666412353516)
  q.lamp.foot=w-q.wall(20.022232055664062)
 }
 reset(){
  this.storm109=null
  this.powder76?.reset();this.skid104?.reset();this.clay108?.reset();this.charging?.clear()
  this.volley=81791;this.collapse=null;this.afterStorm=-1000
  for(let shot of this.shots)this.drop(shot)
  this.shots.length=this.labels.length=this.history.length=this.dust.length=0
  this.site78=null;this.sparks78=[]
  this.impactAge=10;this.hitSpot=null;this.glow.intensity=0;this.charge=0;this.spark.count=0;this.spray.length=0
 }
 drop(s){
  for(const o of s.objs){
   this.root.remove(o)
   if(o.material!==this.steel)o.material.dispose()
  }
 }
 burst(p,color,n,force=315){
  for(let i=0;i<n;i++){
   const dir=v(rand(),rand(),rand()+.31).normalize().multiplyScalar(force*(.35+Math.random()))
   this.dust.push({p:p.clone(),v:dir,life:.22+Math.random()*.4,age:0,color:new T.Color(color),size:1+Math.random()*2})
  }
 }
 puff(p,fast,vel,foe,release=0){
  const strength=fast?1.65:foe?1.29:.95
  const clouds=fast?7:4
  const count=release?Math.ceil(clouds*release/8):Math.round(strength*13)
  for(let i=0;i<count;i++){
   const cloud=i<clouds
   const speed=v(rand()*94,rand()*94,(19+Math.random()*115)).multiplyScalar(strength)
   if(cloud){speed.multiplyScalar(.55);speed.z*=.70}
   if(release)speed.z+=Math.sqrt(2*981*release)
   speed.addScaledVector(vel,cloud?-.19:-.28)
   this.spray.push({p:p.clone().add(v(11*rand(),11*rand(),6)),v:speed,
    lut:cloud&&!foe&&vel.length()<1200?this.sound?.original?.powder?.[+!!fast]:null,
    size:(cloud?32+Math.random()*27:2.6+Math.random()*5)*strength,
    t:0,life:cloud?.35+Math.random()*.18:.19+Math.random()*.28,cloud,tone:Math.random()})
  }
  if(this.spray.length>this.maxPowder)this.spray.splice(0,this.spray.length-this.maxPowder)
 }
 impact(point,count,foe,k,site78=null){
  const color=k===1||k===2?blue:gold
  if(site78)contactBurst78(this,site78,k==='Heavy')
  else this.burst(point,color,count>40?47:17,390)
  this.hitSpot=point.clone();this.impactAge=0;this.incoming=!foe;this.hitSkill=foe?k:null;this.hitTint=new T.Color(color)
  this.labels.push({p:point.clone().add(v(0,rand()*48,70)),count,foe,age:0})
  if(!foe)this.red=.5
 }
 fire(id,n,len,c,event=[],second=null){
  const {p,e}=c,caster=second||p,rig=caster.rig
  if(id===80000001||id===80000002||id===80000005){
   const bank=this.sound?.live
   if(bank?.events){
    const single=id===80000001
    const sound=bank.events[single?'tianyan_fire':'tianyan_loop']
    if(!bank.accept90(p.action,event[1],sound)){
     const at=event[1]??0,table=second&&p.rig?.castClock?.orbit
     const life=table?Math.min(len,Math.max(0,table.spawn+table.span-at)):len
     bank.play(sound,single?.57:second?.315:.51,single?null:p.action,bank.bus,0,0,null,single?null:[at,life,!!second,id])
    }
   }
  }
  if(id===80000001)this.sound?.cue(14,.81)
  if(id===80009904||id===80009998)this.sound?.cue(15,id===80009904?.87:.89)
  if(id===80003101)this.sound?.cue(16,.52)
  if(id===80009900)this.sound?.cue(16,.62)
  if(id===80000002)this.sound?.cue(17,.87)
  const beam=id===80000001||id===80000002||id===80000005,reverse=id===80009910,rain=id===80009900,final=id===80009998
  if(id===80008801){this.sound?.live?.playDonut153(c.p.action);this.skid104.strike(c,2);return}
  // Point formations and the reverse volley are evaluated in the rank pass.
  // The empty wave carries timing only. Never flash the player's pelvis here.
  if(id===80003101||id===80009902||id===80009999)return
  const hall=c.hallTarget149?.(caster,120)
  let point=hall??(e.hp?target(e):p.p.clone().addScaledVector(forward(p.yaw),2070).add(v(0,0,120)))
  if(rain&&p.action?.name==='Storm')return launch43(this,c,event,point)
  const origin=event[8]||(beam?(id===80000001?'B_6001':'ray'):id===80009904?'B_Sword_1':'cloud')
  const from=reverse?(hall?.clone()??e.rig.pin('sternum')):rig.pin(origin)
  if(reverse)point=rig.pin('cloud')
  let side=v(0,0,1).cross(point.clone().sub(from)).normalize()
  const count=beam?1:Math.max(1,n)
  for(let i=0;i<count;i++){
   const src=from.clone()
   if(rain){
    // Reproduce the native volley spread. Random decoration consumes no gameplay samples.
    this.volley=(Math.imul(this.volley,196314165)+907633515)>>>0
    const h=Math.fround((this.volley>>>9)*(800/8388608))-400
    src.addScaledVector(side,((i+.5)*2/count-1)*1000).add(v(0,0,h))
   }
   // Geometry is submitted by arcFlight, the same source as native.
   const objs=[],body=null
   this.shots.push({id,beam,second,elapsed:0,born:event[1]||0,reverse,rain,final,objs,body,src,p:src.clone(),end:point.clone(),age:0,origin,speed:event[4]||13800,
    wait:rain?event[5]+len*i/count:(event[5]||0),life:beam?Math.max(.12,len):reverse?1.46:rain?1.32:1.15,next:.2,owner:p.action})
  }
 }
 step(dt,c){
  if(this.collapse&&c.time-this.collapse.at>1.77)this.collapse=null
  tickBurst78(this,dt)
  this.impactAge+=dt;this.red=Math.max(0,(this.red||0)-dt)
  for(let f of this.labels){f.age+=dt;f.p.z+=dt*126}
  while(this.labels.length&&this.labels[0].age>.8)this.labels.shift()
  for(let i=this.dust.length-1;i>=0;i--){
   const f=this.dust[i];f.age+=dt
   if(f.age>f.life){this.dust.splice(i,1);continue}
   f.p.addScaledVector(f.v,dt);f.v.z-=560*dt
  }
  const {e,p}=c
  let touch
  for(let i=this.shots.length-1;i>=0;i--){
   let s=this.shots[i];const before=s.age
   const sweep=s.id===80000002||s.id===80000005
   s.elapsed+=dt
   s.age=sweep&&s.owner===p.action&&p.action?Math.max(0,p.action.t-s.born):s.age+dt
   if(s.age>=s.life+rayRelease(s)||!p.hp||(s.beam&&s.owner!==p.action)||
      (s.second&&s.second!==c.echo)||(s.volley43&&s.age<0&&s.owner!==p.action)){
    this.drop(s);this.shots.splice(i,1);continue
   }
   if(s.volley43){
    if(s.age<0)continue
    if(before<0)birth43(s,c)
    if(s.age<s.wait){
     if(e.hp)s.end.copy(target(e))
     s.dir.copy(s.end).sub(s.src).normalize()
     continue
    }
   }
   if(s.beam){
    if(s.age>=s.life){
     if(s.owner?.name==='Ray')rayFollow(s,p.rig)
     continue
    }
    const caster=(s.second||p).rig
    s.p.copy(caster.pin('eye_m_01'))
    const from=caster.pin(s.origin)
    const dir=sweep?caster.opticalAxis():this.beamDirection.subVectors(e.hp?target(e):s.end,from).normalize()
    s.src.copy(from)
    // The native environment is the only visual stop. Damage uses the
    // same finite ray with its existing independent cooldown and radius.
    let floorHit=false,limit=3850
    for(let d=80;d<=3920;d+=80){
     let hi=Math.min(d,3850),lo=d-80
     if(from.z+dir.z*hi>=c.ground.floor(from.x+dir.x*hi,from.y+dir.y*hi))continue
     for(let j=0;j<7;j++){
      const k=(lo+hi)*.5
      if(from.z+dir.z*k<c.ground.floor(from.x+dir.x*k,from.y+dir.y*k))hi=k
      else lo=k
     }
     floorHit=true;limit=lo;break
    }
    const stop=this.s.levels?.beam68?.(from,dir,limit)??limit
    const wall=stop<limit&&stop>8
    s.end.copy(from).addScaledVector(dir,wall?stop:limit)
    touch??=capsule(e)
    const impact=e.hp?touch(from,s.end,35):null
    s.surface=wall?2:(floorHit||s.end.z<=c.ground.floor(s.end.x,s.end.y)+10)?1:0
    s.contact=!!s.surface
    if(sweep)raySample(s,c.time,dir,s.surface)
    if(impact&&s.age>=s.next&&(!s.hit||sweep)){
     c.hit(p,sweep?17:92,impact,s.owner?.name==='Storm'?2:sweep?3:0)
     s.hit=true;s.next=nextContact(s.next,before,s.age)
    }
   }else if(s.reverse){
    const d=150*Math.min(s.age,1.2)+24000*Math.max(0,s.age-1.2)
    s.dir??=s.src.clone().sub(s.end).normalize()
    s.p.copy(s.src).addScaledVector(s.dir,d)
    if(s.p.z<c.ground.floor(s.p.x,s.p.y)-9)s.life=s.age
   }else if(!s.hit){
    const pt=e.hp?target(e):s.end
    if(s.age<s.wait){s.end.copy(pt);continue}
    if(!s.dir)s.dir=s.end.clone().sub(s.src).normalize()
    const length=s.speed*Math.min(dt,s.age-s.wait)
    const end=this.shotTail.copy(s.p).addScaledVector(s.dir,length)
    touch??=capsule(e)
    const near=e.hp?touch(s.p,end,39):null
    if(near){
     if(s.final){
      this.sound?.cue(35,.96)
      const pt=near.clone();pt.z=c.ground.floor(pt.x,pt.y)
      this.collapse={pt,at:c.time}
      for(let j=0;j<10;j++){
       let dir=forward(j*.62831853)
       this.puff(pt.clone().addScaledVector(dir,83),true,dir.multiplyScalar(-1290),false)
      }
     }
     s.hit=true;s.p.copy(near);s.life=Math.min(s.life,s.age+(s.volley43?.537:.13))
     c.hit(p,s.rain?11:s.final?82:76,near,s.id===80009904?1:2,s.id===80009998)
    }else{
     s.p.copy(end)
     if(end.z<c.ground.floor(end.x,end.y)||end.distanceToSquared(s.src)>7350**2)s.life=s.age
    }
   }
  }
 }
 render(c,dt){
  this.powder76?.update(c);this.clay108?.update(c);this.charging?.update(c)
  const {p,e,time}=c,a=p.action,eye=p.rig.pin('eye_m_01')
  this.mist.material.uniforms.pixels.value=this.s.renderer.domElement.height
  const particles=this.spray,geo=this.mist.geometry
  for(let i=particles.length-1;i>=0;i--){
   const f=particles[i],u=(f.t+=dt)/f.life
   if(u>=1){particles.splice(i,1);continue}
   f.p.addScaledVector(f.v,dt);f.v.z-=(f.cloud?21:685)*dt
   if(f.cloud)f.v.multiplyScalar(Math.exp(-dt*(f.lut?curveAt(f.lut.Drag,u):.69)))
  }
  particles.forEach((f,i)=>{
   const t=f.t/f.life
   geo.attributes.position.setXYZ(i,f.p.x,f.p.y,f.p.z)
   // Match integrated coverage on the shared point renderer using area.
   const scale=f.lut?curveAt(f.lut['Scale Factor'],t)*Math.sqrt(Math.max(0,curveAt(f.lut['Scale Alpha'],t))):f.cloud?.7+1.53*t:1
   geo.attributes.billow.setXYZW(i,t,f.size*scale,f.cloud?1:0,f.tone)
  })
  geo.attributes.position.needsUpdate=geo.attributes.billow.needsUpdate=true
  geo.setDrawRange(0,particles.length)
  const sky=this.snow.material.uniforms
  sky.t.value=time;sky.playerX.value=p.p.x
  const h=this.history
     if(a?.name==='Light'||a?.name==='Chain'||a?.name==='Heavy')h.length=0
   else if(a?.melee&&a.clip.ev.some(([k,t,l])=>k==='sweep'&&a.t>=t-.17&&a.t<t+l+.14)){
   const hand=p.rig.pin(a.name==='Heavy'?'a3':'a1'),tip=p.rig.pin(a.name==='Heavy'?'a2':'a0')
   if(tip.distanceTo(hand)<56)tip.copy(hand).addScaledVector(forward(p.yaw),126)
   if(h.length&&(tip.distanceTo(h[0].b)>184||h[0].s!==a||time-h[0].t>.076||tip.clone().sub(hand).dot(h[0].b.clone().sub(h[0].a))<=0))h.length=0
   h.unshift({a:hand,b:tip,t:time,s:a})
  }
  while(h.length&&(time-h.at(-1).t>.19||h.length>16))h.pop()
  this.ribbon.visible=h.length>1
  if(h.length>1){
   const g=this.ribbon.geometry,attr=g.attributes.position
   h.forEach((p,i)=>{
    const phase=Math.min(1,i/Math.max(1,h.length-1)),envelope=Math.sin(phase*Math.PI)
    const a=p.b.clone().addScaledVector(p.a.clone().sub(p.b).normalize(),.17+12.3*envelope)
    attr.setXYZ(i*2,a.x,a.y,a.z);attr.setXYZ(i*2+1,p.b.x,p.b.y,p.b.z)
   })
   attr.needsUpdate=true;g.setDrawRange(0,(h.length-1)*6)
  }
  this.flyLum82=0;this.flySite82=null
  this.decorate(c)
  // Reserve one point light in the forward pass and keep the strongest
  // event. Strikes illuminate their contact, never the full material.
  const light=this.glow,storm=a?.name==='Storm'
  const focus=storm?480:this.shots.some(s=>s.beam)?1650:780*this.charge
  let warning=0
  if(e.hp&&e.action)for(let [k,t,l] of e.action.clip.ev){
   let d=t-e.action.t
   if(k==='warn'&&d<=0&&d> -l)warning=1290
   if(k==='sweep'&&d>=0&&d<.47)warning=Math.max(warning,1290*(1-d/.47))
  }
  const pulse=this.hitSpot?1980*clamp(1-this.impactAge/.23)**2:0
  const contact81=this.site78?9820*this.site78.pulse*clamp(1-this.site78.age81/.218)**2:0
  light.intensity=Math.max(pulse,focus,warning,contact81)
  if(light.intensity>0){
   light.color.setRGB(1,.777,.361)
   if(contact81===light.intensity)light.position.copy(this.site78.point).addScaledVector(this.site78.normal,32)
   else if(pulse===light.intensity)light.position.copy(this.hitSpot)
   else if(focus===light.intensity){
    light.position.copy(storm?p.rig.pin('a4'):eye).addScaledVector(storm?forward(p.yaw):p.rig.opticalAxis(),70)
    if(storm)light.color.setRGB(.52,.78,1)
   }else{
    light.position.copy(e.rig.pin('aim'))
    light.color.setRGB(1,.385,.08)
   }
  }
  const surge=this.s.surge
  if(surge?.post63?.active&&surge.post63.Front.x<0&&surge.post63.Front.y>.01){
   light.intensity=surge.post63.Front.y*12.566371
   light.position.copy(c.p.rig.pin('a0'));light.distance=1300
   light.color.setRGB(1,.0005,.0005)
  }else if(surge?.post63&&this.collapse&&surge.post63.age>=0&&surge.post63.age<.68){
   const f=1-surge.post63.age/.68
   light.intensity=41700*f*f
   light.position.copy(this.collapse.pt).add(v(0,0,173));light.distance=1080
   light.color.setRGB(1,.079,.029)
  }else{
   light.distance=760
   if(a?.name==='Ray'&&surge?.beam?.enabled&&pulse<focus)rayLight(this.shots.find(s=>s.owner===a&&s.id===80000002),light,p.rig)
  }
  if(a?.name==='Fly'&&this.flySite82&&this.flyLum82>light.intensity){
   light.intensity=this.flyLum82
   light.position.copy(this.flySite82)
   light.distance=1300
   light.color.setRGB(1.000000000,0.881819966,0.294507346)
  }
  light.decay=2
  const lamp109=this.storm109?.carry?this.storm109.lamp:null
  if(lamp109||storm&&a.light22){
   const h22=lamp109||a.light22,j22=h22.at*120-23,g22=h22.foot*120
   if(j22>=0&&j22<240&&h22.at<2.192){
    light.position.copy(h22.p);light.position.z+=100
    light.decay=0
    // UE's pow(max(0,1-d^2),5) -> Three's pow(max(0,1-d^4),2).
    // Match both peak brightness and the source half-energy radius.
    light.distance=sample22(range22,j22)*0.4890719478
    light.color.setRGB(1,.058805801,.009046970)
    light.intensity=sample22(body22,j22)
   }else if(g22>=0&&g22<240){
    light.position.copy(h22.p);light.position.z+=33
    light.distance=1300
    light.color.setRGB(1,.061973501,.052026100)
    light.intensity=12.566371*sample22(foot22,g22)
   }
  }
  const count=Math.min(this.dust.length,820)
  this.spark.count=count
  for(let i=0;i<count;i++){
   const f=this.dust[i],t=1-f.age/f.life,o=this.tmp,speed=f.v.length()
   o.position.copy(f.p);o.scale.set(f.size*t,Math.max(2,speed*.057)*t,f.size*t)
   o.quaternion.setFromUnitVectors(Y,this.sparkDirection.copy(f.v).multiplyScalar(1/(speed||1)));o.updateMatrix()
   this.spark.setMatrixAt(i,o.matrix);this.spark.setColorAt(i,this.sparkColor.copy(f.color).multiplyScalar(t))
  }
  if(count){
   const native=this.s.renderer.native
   uploadInstances(this.spark.instanceMatrix,count,native)
   if(this.spark.instanceColor)uploadInstances(this.spark.instanceColor,count,native)
  }
 }
}

// A shot owns the entire visual history. Sample during simulation, even if
// no presentation frame is submitted for this tick.
function rayStore(s,origin,heading){
 if(s.beamTrail)return s.beamTrail
 const state=s.beamTrail={
  anchor:origin.clone(),aim:heading.clone(),prior:new Float32Array(96),n:0,next:-Infinity,
  trail:new Float32Array(176*5),count:0,last:-Infinity,touch:0
 }
 return state
}
function raySample(s,clock,heading,kind){
 const h=rayStore(s,s.p,heading)
 if(clock>=h.next){
  h.prior.copyWithin(3,0,45)
  h.prior.copyWithin(51,48,93)
  heading.toArray(h.prior,0)
  s.p.toArray(h.prior,48)
  h.n=Math.min(16,h.n+1)
  h.next=clock+1/60-.002
 }
 if(h.count&&s.age-h.last<.0125&&kind===h.touch)return
 if(h.count>=176){
  h.trail.copyWithin(0,5)
  h.count--
 }
 const j=5*h.count++
 s.end.toArray(h.trail,j)
 h.trail[j+3]=s.age
 h.trail[j+4]=kind
 h.touch=kind
 h.last=s.age
}
function rayRelease(s){
 if(!s.beam)return 0
 if(s.id===80000001)return .096
 return s.owner?.name==='Ray'&&s.born>4?.734:.38
}
function rayFollow(s,rig){
 // The last obstruction fixes the length. During the optical tail only
 // root motion and the animated sight line still move. No contact samples.
 if(s.id===80000001)return
 const span=s.src.distanceTo(s.end)
 s.src.copy(rig.pin(s.origin))
 s.p.copy(rig.pin('eye_m_01'))
 s.end.copy(s.src).addScaledVector(rig.opticalAxis(),span)
}
function rayLight(s,light,rig){
 if(!s||s.id!==80000002||s.owner?.name!=='Ray')return
 const t=s.beamSeconds??s.elapsed
 const crest=smooth(t,-.03,.046)*(1-smooth(t,s.born>4?.45:.32,s.born>4?.825:.672))
 if(crest<.002)return
 const air=s.born>4?smooth(t,-.012,.139)*(1-smooth(t,.631,.936)):0
 const d=rig.opticalAxis()
 light.color.setRGB(1,.547,.093)
 light.position.copy(s.p).addScaledVector(d,116-17*air)
 light.position.addScaledVector(v(d.y,-d.x,0).normalize(),179*air)
 light.position.z-=77+142*air
 light.intensity=1470+(9250+16700*air)*crest
 light.distance=490+124*crest
}

// Phase 43 specifies 25 independent wall-time waits. Each point locks
// to the moving back socket once at birth, follows the target until launch,
// then continues ballistically. The delayed entries do not draw or collide.
function birth43(s,c){
 const at=c.p.rig.pin(s.origin).add(s.side)
 at.z=Math.max(at.z,c.ground.floor(at.x,at.y)+32)
 s.src.copy(at);s.p.copy(at)
}
function launch43(fx,c,event,point){
 const p=c.p,plan=p.rig.castClock.volley
 const heading=forward(p.yaw),side=v(-heading.y,heading.x,0)
 const roll=()=>{
  fx.volley=(Math.imul(fx.volley,196314165)+907633515)>>>0
  return (fx.volley>>>9)/8388608
 }
 for(let i=0;i<plan.count;i++){
  const a=roll()*tau
  const dx=40*roll()-20
  const dy=plan.radius*Math.cos(a)+(2*roll()-1)*event[11]
  const dz=plan.radius*Math.sin(a)+(2*roll()-1)*event[12]+plan.vertical
  const offset=heading.clone().multiplyScalar(dx).addScaledVector(side,dy).setZ(dz)
  const s={id:80009900,beam:false,rain:true,volley43:true,ordinal:i,elapsed:0,
    born:plan.time[i],objs:[],body:null,p:v(),src:v(),end:point.clone(),age:-plan.wait[i],
    origin:plan.socket,speed:plan.speed,wait:plan.delay,life:plan.delay+1.028,
    owner:p.action,side:offset}
  birth43(s,c)
  s.dir=s.end.clone().sub(s.src).normalize()
  fx.shots.push(s)
 }
}

// Two sprite emitters captured at 60 Hz. Track start times wrap independently,
// so the previous cycle finishes its contraction during the next one.
async function bindCharge(fx){
 const payload=Uint8Array.from(atob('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'),x=>x.charCodeAt(0))
 const raw=await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()
 const data=new DataView(raw)
 let off=0
 const samples=5
 function layer(streak){
  const width=64,capacity=20*samples
  const pixels=new Uint8Array(raw,off,width*width*4)
  off+=pixels.length
  const map=new T.DataTexture(pixels,width,width)
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  const count=data.getUint16(off,true);off+=2
  const tracks=[]
  for(let i=0;i<count;i++){
   const first=data.getUint8(off++),frames=data.getUint8(off++),a=data.getUint16(off,true)*Math.PI/(128*180)
   off+=2
   const stride=5,keys=new Int16Array(raw,off,stride*frames)
   off+=keys.byteLength
   tracks.push({first,frames,keys,stride,cos:Math.cos(a),sin:Math.sin(a)})
  }
  const material=fx.ribbon.material.clone()
  material.map=map
  material.color.setRGB(5.3,4.2,3.64)
  material.opacity=.50/samples
  const geometry=new T.BufferGeometry()
  const vertices=new T.BufferAttribute(new Float32Array(12*capacity),3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',vertices)
  const uv=[],indices=[]
  for(let i=0;i<capacity;i++){
   const j=i*4
   uv.push(0,0,1,0,1,1,0,1)
   indices.push(j,j+1,j+2,j,j+2,j+3)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false;mesh.visible=false
  fx.root.add(mesh)
  return {streak,mesh,tracks,capacity}
 }
 const layers=[layer(false),layer(true)]
 if(off!==raw.byteLength)throw Error('Invalid charge tracks')
 const right=v(),up=v(),center=v(),pos=v(),dx=v(),dy=v()
 const state={sparks:0}
 function clear(){
  for(const layer of layers)layer.mesh.visible=false
  state.sparks=0
 }
 function update(c){
  clear()
  const q=c.charge107
  if(!q?.active||!c.p.hp||c.p.action)return
  const e=fx.s.camera.matrixWorld.elements
  right.set(-e[2],e[0],e[1]);up.set(-e[6],e[4],e[5])
  center.copy(c.p.rig.pin('spine_02'))
  const tick=q.elapsed*60
  const fill=clamp(q.time/q.duration)
  const beat=.5+.5*Math.cos(tau*(q.elapsed*1.25-.13))
  const pull=smooth(fill,.68,1)
  const reach=.72+.24*fill+.18*beat
  for(const {streak,mesh,tracks,capacity} of layers){
   let n=0
   for(const t of tracks){
    const dt=tick-t.first
    if(dt<0)continue
    const u=dt%120
    if(u>=t.frames)continue
    const j=Math.floor(u),w=u-j,last=j===t.frames-1
    const a=j*t.stride,b=last?a:a+t.stride
    const val=k=>mix(t.keys[a+k],t.keys[b+k],w)
    let size,height,cos=t.cos,sin=t.sin,blurX=0,blurY=0
    const cycle=Math.floor(dt/120)
    const angle=cycle*2.39996
    const ca=Math.cos(angle),sa=Math.sin(angle)
    const xx=val(0),yy=val(1)
    pos.set(ca*xx-sa*yy,sa*xx+ca*yy,val(2)).multiplyScalar(reach/47).add(center)
    {
     const start=Math.max(0,a-t.stride),end=Math.min((t.frames-1)*t.stride,a+t.stride)
     const tx=t.keys[end]-t.keys[start],ty=t.keys[end+1]-t.keys[start+1],z=t.keys[end+2]-t.keys[start+2]
     const x=ca*tx-sa*ty,y=sa*tx+ca*ty
     const vx=x*right.x+y*right.y+z*right.z,vy=x*up.x+y*up.y+z*up.z
     const length=Math.hypot(vx,vy)
     if(length>0){cos=vy/length;sin=-vx/length}
     const span=Math.max(1,(end-start)/t.stride)
     const shutter=reach/47*1.35/span
     blurX=vx*shutter;blurY=vy*shutter
    }
    if(streak){
     size=val(3)/142*(.76+.34*pull)
     height=val(4)/144*(.51+.63*beat+.22*t.sin)
    }else{
    // Preserve coverage on the shared spark batch without per-sprite uniforms.
    size=val(3)/128*Math.sqrt(val(4)/20480)*(1.17-.38*beat)
    }
    if(n*samples>=capacity)break
    const attr=mesh.geometry.attributes.position
    dx.copy(right).multiplyScalar(cos).addScaledVector(up,sin).multiplyScalar(size*.5)
    dy.copy(up).multiplyScalar(cos).addScaledVector(right,-sin).multiplyScalar((height??size)*.5)
    for(let h=0;h<samples;h++){
     if(h)pos.addScaledVector(right,-blurX*.25).addScaledVector(up,-blurY*.25)
     const i=4*(n*samples+h)
     attr.setXYZ(i,pos.x-dx.x-dy.x,pos.y-dx.y-dy.y,pos.z-dx.z-dy.z)
     attr.setXYZ(i+1,pos.x+dx.x-dy.x,pos.y+dx.y-dy.y,pos.z+dx.z-dy.z)
     attr.setXYZ(i+2,pos.x+dx.x+dy.x,pos.y+dx.y+dy.y,pos.z+dx.z+dy.z)
     attr.setXYZ(i+3,pos.x-dx.x+dy.x,pos.y-dx.y+dy.y,pos.z-dx.z+dy.z)
    }
    mesh.visible=true;n++
   }
   if(n){
    mesh.geometry.attributes.position.needsUpdate=true
    mesh.geometry.setDrawRange(0,n*6*samples)
    state.sparks+=n
   }
  }
 }
 return {update,clear,state:__TEST__?state:null}
}
