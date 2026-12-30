// The original M_pubu_01_Inst1 texture transforms and opacity on its own UVs.
// The secondary M_pubu_02 sheet uses the local FluidFlux MI_WaterfallOver
// foam profile. All three source textures come from the marsh slot table.
export const cascadeStream=`
 vec2 distA=st*4.+vec2(-.05,-1.)*optics.x;
 vec2 distB=st*2.+vec2(.10,-.3)*optics.x;
 float dA=sampleBump(distA).r;
 float dB=sampleMask(distB).r;
 vec2 wiggle=.03*(vec2(dA,dB)-vec2(.5));
 vec2 uv=st+wiggle;
 float a=sampleBase(uv*vec2(3.,2.)+vec2(0.,-.4)*optics.x).r*1.2;
 float b=sampleBump(uv*2.+vec2(.03,-.2)*optics.x).r*.942708;
 float c=sampleMask(uv*vec2(1.,2.)+vec2(-.03,-.3)*optics.x).r;
 float breakup=sampleMask(st+vec2(.02,-.3)*optics.x).r;
 float filament=smoothstep(.50,.97,(a+b+c)/3.+(breakup-.37)*.34);
 float side=smoothstep(.005,.14,min(st.x,1.-st.x));
 float fallOpacity=side*.4*(.36+filament*1.6);
 float slope=1.-abs(normalize(N).y);
 vec2 reach=vec2(2.80,9.99);
 vec2 q=st*reach;
 float drag=sampleMask(q*.652+vec2(0.,-.14)*optics.x).r;
 vec2 run=vec2(q.x+.32*(drag-.5),q.y-1.3*optics.x);
 float fluxA=sampleBase(run*.321+wiggle).r;
 float fluxB=sampleBump(run*.321*vec2(1.44,1.)-vec2(0.,1.271)*optics.x).r;
 float froth=smoothstep(.367,.85,fluxA*.67+fluxB*.57+wiggle.x);
 float density=mix(filament,froth,biome.w);
 float blend=mix(fallOpacity,side*froth*.695,biome.w);
 // #793 has neutral BaseA=1, BaseB=.90625. The secondary sheet's
 // authored base and subsurface colour are specific to M_pubu_02_Inst3.
 vec3 bedTint=mix(vec3(.90625),vec3(.21875),biome.w);
 vec3 crestTint=mix(vec3(1.),vec3(.97,1.,.9961),biome.w);
 vec3 col=mix(bedTint,crestTint,density)*(.76+.24*lightFactor);
 col+=crestTint*(.057+.26*slope)*density;
`

import * as T from 'three'
import {atmosphereMaterial} from './marsh-atmos-shader.js'
import {placeSplines} from './marsh-atmos-spline.js'
import {meshBatches} from './marsh-atmos-mesh.js'

// Each source actor keeps its own depth-tested bounds. Curves are sampled in
// Niagara local space and transformed once, using the original component axes.
function readTracks(binary){
 const bytes=new DataView(binary.buffer,binary.byteOffset,binary.byteLength)
 const size=bytes.getUint32(0,true)
 const header=JSON.parse(new TextDecoder().decode(binary.subarray(4,size+4)))
 if(header.schema!==1||size+4>binary.byteLength)throw Error('Marsh atmosphere version mismatch')
 const view=binary.subarray(size+4)
 const raw=view.byteOffset%4?Uint8Array.from(view):view
 const values=raw.byteOffset%2?new Int16Array(raw.slice().buffer):new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2)
 for(const layer of header.layers){
  const data=layer.values=new Float32Array(layer.n*14)
  if(layer.start+data.length>values.length)throw Error('Incomplete atmosphere trajectories')
  for(let i=0;i<data.length;i++)data[i]=values[layer.start+i]*layer.mul[i%14]
  let offset=0
  for(const run of layer.tracks){
   run.push(offset)
   offset+=run[3]*14
  }
  if(offset!==data.length)throw Error('Marsh particle sample mismatch')
 }
 return {layers:header.layers,ribbon:header.ribbon,splash:header.splash,raw}
}
function field(group,material,actor,sets){
 let capacity=0,radius=0
 const pos=sets[0].pose[1]
 for(const {layer,pose} of sets){
  for(const run of layer.tracks)capacity+=Math.ceil(run[1]/layer.cycle)
  const d=layer.values
  for(let i=0;i<d.length;i+=14)radius=Math.max(radius,(Math.hypot(d[i],d[i+1],d[i+2])+Math.hypot(d[i+3],d[i+4]))*.01*Math.max(pose[3],pose[4],Math.hypot(...pose[2].slice(0,3))))
 }
 const plane=new T.PlaneGeometry()
 const dynamic=new T.InstancedInterleavedBuffer(new Float32Array(capacity*6),6)
 dynamic.setUsage(T.DynamicDrawUsage)
 plane.setAttribute('travel',new T.InterleavedBufferAttribute(dynamic,3,0))
 plane.setAttribute('tile',new T.InterleavedBufferAttribute(dynamic,3,3))
 const batch=new T.InstancedMesh(plane,material,capacity)
 batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
 batch.name='marsh-atmos-'+actor
 batch.boundingSphere=new T.Sphere(new T.Vector3(...pos),radius+.1)
 batch.matrixAutoUpdate=false
 batch.layers.enable(4)
 batch.renderOrder=actor===73||actor===74?9:6
 group.add(batch)
 const dst=batch.instanceMatrix.array,attr=dynamic.array
 const v=new Float32Array(14)
 function refresh(time){
  let count=0
  for(const {layer:l,pose} of sets){
   const [id,p,m,sw,sh]=pose
   const {cycle,values:d,rect,cells}=l
   // A stable initial phase keeps separate instances from moving in lockstep.
   const phase=(time*l.hz+(id*.61803398875%1)*cycle)%cycle
   for(const run of l.tracks){
    const [birth,span,stride,n,base]=run
    for(let age=(phase+cycle-birth)%cycle;age<span;age+=cycle){
     const k=Math.min(n-1,Math.floor(age/stride))
     const start=base+k*14,end=start+(k+1<n?14:0)
     const t=Math.min(1,(age-stride*k)/Math.max(1,Math.min(stride,span-1-stride*k)))
     for(let j=0;j<14;j++)v[j]=d[start+j]+(d[end+j]-d[start+j])*t
     if(v[9]<.002||Math.abs(v[3]*v[4])<.01)continue
     const x=v[0]*.01,y=v[1]*.01,z=v[2]*.01
     const h=p[1]+m[1]*x+m[4]*y+m[7]*z
     if(h+Math.abs(v[4])*.01*sh<-.015)continue
     const i=count*16,j=count*6
     dst[i]=p[0]+m[0]*x+m[3]*y+m[6]*z
     dst[i+1]=h
     dst[i+2]=p[2]+m[2]*x+m[5]*y+m[8]*z
     dst[i+3]=v[9]
     dst[i+4]=v[3]*sw*.01
     dst[i+5]=v[4]*sh*.01
     dst[i+6]=v[5];dst[i+7]=l.pivot
     dst[i+8]=rect[0];dst[i+9]=rect[1];dst[i+10]=rect[2];dst[i+11]=rect[3]
     dst[i+12]=v[6];dst[i+13]=v[7];dst[i+14]=v[8];dst[i+15]=l.mode+(l.crest?8:0)
     if(l.axis===1){
      attr[j]=m[0]*v[11]+m[3]*v[12]+m[6]*v[13]
      attr[j+1]=m[1]*v[11]+m[4]*v[12]+m[7]*v[13]
      attr[j+2]=m[2]*v[11]+m[5]*v[12]+m[8]*v[13]
     }else{attr[j]=attr[j+1]=attr[j+2]=0}
     attr[j+3]=v[10];attr[j+4]=cells[0];attr[j+5]=cells[1]
     count++
    }
   }
  }
  batch.count=count
  batch.visible=count>0
  if(count>0){batch.instanceMatrix.needsUpdate=true;dynamic.needsUpdate=true}
 }
 return {refresh,dispose(){group.remove(batch);batch.dispose();plane.dispose()}}
}
export function mountAtmos(s,group,lights,images,water){
 const bank=images['embers-and-falls']
 if(!bank||!images.tracks?.byteLength)return {update(){},dispose(){}}
 const {layers,ribbon,splash,raw}=readTracks(images.tracks)
 const sheet=placeSplines(s,group,lights,images,ribbon,raw)
 const buckets=new Map()
 for(const layer of layers){
  // NG_TopSplash_2 has a distinct unlit water-impact layer and an
  // emissive mist renderer. They share the crest's source poses #35,36.
  layer.crest=layer.entry.startsWith('NG_TopSplash_2-')
  for(const pose of layer.anchors){
   const index=layer.mode===3?pose[0]+1000:pose[0]
   if(!buckets.has(index))buckets.set(index,[])
   buckets.get(index).push({layer,pose})
  }
 }
 const mat=atmosphereMaterial(bank)
 const flame=atmosphereMaterial(bank)
 flame.blending=T.AdditiveBlending
 flame.name='marsh-fire'
 const fields=Array.from(buckets,([actor,sets])=>field(group,actor>1000?flame:mat,actor,sets))
 fields.push(...meshBatches(group,images,water,splash,raw))
 let last=NaN
 function update(time){
  if(!Number.isFinite(time)||time===last)return
  last=time
  for(const layer of fields)layer.refresh(Math.max(0,time))
 }
 update(lights.uniforms.optics.value.x||0)
 return {update,dispose(){
  for(const f of fields)f.dispose()
  sheet?.dispose();flame.dispose();mat.dispose()
 }}
}
