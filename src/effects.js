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
  this.powder76?.reset();this.skid104?.reset();this.clay108?.reset()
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
  this.powder76?.update(c);this.clay108?.update(c)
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
