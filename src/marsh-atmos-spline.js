import * as T from 'three'
import {terrainVertex,terrainVariant} from './ice-shaders.js'

// liquidSplit_trans SM5 material, table 33723. The two displacement maps
// and both detail normals are data fields; all animation uses spline UVs.
const trace=`
 vec2 uv=vec2(st.x,pow(clamp(st.y,0.,1.),1.01));
 vec2 flow0=uv-vec2(0.,.2)*optics.x;
 vec2 flow1=uv*.5-vec2(0.,.7)*optics.x;
 vec2 flow2=uv*.5-vec2(0.,.3)*optics.x;
 vec4 field=sampleDisplacement(flow0);
 vec4 motion=sampleRibbon(flow2);
 vec2 splitSlope=(motion.ba*2.-vec2(1.));
 vec2 lift=(field.gb*2.-vec2(1.));
 float remaining=1.-uv.y;
 vec2 shift=(splitSlope+lift*remaining)*(-.2)*sqrt(max(.001,uv.y));
 vec4 first=sampleDisplacement(flow0+shift);
 vec4 second=sampleRibbon(flow1+shift);
 vec4 third=sampleRibbon(flow2+shift);
 vec2 slope=remaining*(first.gb*2.-vec2(1.))*5.+splitSlope;
 vec3 X=dFdx(p);
 vec3 Y=dFdy(p);
 vec2 S=dFdx(st);
 vec2 T=dFdy(st);
 vec3 U=X*T.y-Y*S.y;
 vec3 W=Y*S.x-X*T.x;
 vec3 tangent=U*inversesqrt(max(1.e-12,dot(U,U)));
 vec3 bitangent=W*inversesqrt(max(1.e-12,dot(W,W)));
 vec3 face=normalize(N+tangent*slope.x+bitangent*slope.y);
 vec3 eye=cameraPosition*.01-p;
 vec3 V=normalize(eye);
 vec3 L=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 float side=pow(clamp(sin(st.x*3.14159265)*3.,0.,1.),4.);
 float exposure=clamp(.48+.52*abs(dot(face,L)),0.,1.);
 float sum=pow(first.r,2.2)+pow(third.g,2.2);
 float body=min(1.,pow(max(.0001,sum),uv.y*uv.y));
 float contact=smoothstep(0.,.06,st.y)*(1.-smoothstep(.83,1.,st.y));
 float erosion=smoothstep(.06,.6,body+.4*first.a);
 float depth=clamp(length(eye)/200.,0.,1.);
 float thread=smoothstep(.33,.82,sum*.83+first.a*.21);
 float opacity=side*body*erosion*contact*(.22+.78*thread);
 float ridge=clamp(.66*first.r+.5*second.r+.43*third.g+.32*first.a,0.,1.6);
 float roll=1.-abs(dot(V,face));
 float white=smoothstep(.64,1.26,ridge+.22*roll);
 float lit=(.75+.25*lightFactor)*exposure;
 vec3 base=vec3(.477558,.536458,.473981);
 vec3 col=base*lit*body+vec3(1.)*(.09+.84*white)*lit;
 col=mix(col,vec3(dot(col,vec3(.213,.715,.072))),depth*.55);
 vec4 resultColor=vec4(col,opacity);
`
export function placeSplines(s,group,lights,images,row,raw){
 if(!row||!images['sheet-fields'])return null
 const offset=raw.byteOffset+row.offset
 const data=new Float32Array(raw.buffer,offset,row.vertices*8)
 const ids=new Uint16Array(raw.buffer,offset+data.byteLength,row.indices)
 const columns=new T.InterleavedBuffer(data,8)
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.InterleavedBufferAttribute(columns,3,0))
 g.setAttribute('uv',new T.InterleavedBufferAttribute(columns,2,3))
 g.setAttribute('normal',new T.InterleavedBufferAttribute(columns,3,5))
 g.setIndex(new T.BufferAttribute(ids,1))
 const shader=terrainVariant('marsh-liquid-split',['Ribbon','Displacement'],trace)
 const uniforms={...lights.uniforms,...s.illumination.contacts,...s.illumination.casters,
  props:{value:new T.Vector4()},biome:{value:new T.Vector4()},detail:{value:new T.Vector4()},
  texRibbon:{value:images['sheet-fields']},texDisplacement:{value:images['sheet-displacement']??images['sheet-fields']}}
 const mat=new T.ShaderMaterial({vertexShader:terrainVertex,fragmentShader:shader.gl,uniforms,side:T.DoubleSide,
   forceSinglePass:true,transparent:true,depthWrite:false,depthTest:true})
 mat.name='marsh-liquid-split'
 mat.icePass=shader.pair
 const mesh=new T.InstancedMesh(g,mat,1)
 mesh.name=mat.name
 mesh.layers.enable(4)
 mesh.renderOrder=2
 mesh.matrixAutoUpdate=false
 mesh.computeBoundingSphere()
 group.add(mesh)
 return {dispose(){group.remove(mesh);mesh.dispose();g.dispose();mat.dispose()}}
}
