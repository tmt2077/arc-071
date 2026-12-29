// Build a disocclusion texture once. Only texels hidden by measured geometry
// need a fill; the supplied photograph is read-only throughout the pipeline.
@group(0) @binding(0) var film:texture_2d<f32>;
@group(0) @binding(1) var labels:texture_2d<f32>;
@group(0) @binding(2) var clean:texture_storage_2d<rgba8unorm,write>;
fn rnd(p:vec2f)->f32 {
  var q=fract(vec3f(p.xyx)*vec3f(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
fn available(p:vec2i)->bool {
  if(any(p<vec2i(0))||any(p>=vec2i(960,1280))){return false;}
  return all(textureLoad(labels,p,0)==vec4f(0));
}
fn fetch(p:vec2i)->vec3f {
  return textureLoad(film,clamp(p,vec2i(0),vec2i(959,1279)),0).rgb;
}
@compute @workgroup_size(8,8)
fn fill(@builtin(global_invocation_id) id:vec3u) {
  let p=vec2i(id.xy);
  if(any(p>=vec2i(960,1280))){return;}
  let tag=textureLoad(labels,p,0);
  if(all(tag==vec4f(0))){
    textureStore(clean,p,textureLoad(film,p,0));
    return;
  }
  var colour=vec3f(0);
  var density=0.0;
  var closest=900.0;
  let xy=vec2f(p);
  let offset=(rnd(xy)-.5)*.375;
  for(var j=0;j<12;j++){
    let a=f32(j)*.52359878+offset;
    let step=vec2f(cos(a),sin(a));
    var r=select(1.65,2.65,tag.x>0);
    for(var k=0;k<15;k++){
      let q=p+vec2i(round(step*r));
      if(available(q)&&available(q+vec2i(round(step*1.5)))){
        let w=1.0/(1.0+r*r);
        colour+=w*fetch(q);
        density+=w;
        closest=min(r,closest);
        break;
      }
      r=r*1.31+.75;
    }
  }
  let local=colour/max(density,.00001);
  let shift=vec2i(round(2.7*sin(xy.yx*.022)+2.0*cos(xy.yx*.081)));
  let x1=24+i32(201.*abs(sin(.0035*xy.x+.37)));
  let x2=702+i32(216.*abs(cos(.0031*xy.x+.49)));
  let row=mix(fetch(vec2i(x1,p.y)+shift),fetch(vec2i(x2,p.y)-shift),smoothstep(227.,671.,xy.x));
  let average=mix(fetch(p+vec2i(0,-41)+shift),fetch(p+vec2i(0,select(47,-52,p.y>1157))-shift),.53);
  let fillColour=select(row,average,tag.a>0&&tag.b==0);
  let weight=select(smoothstep(3.,24.,closest),0.,tag.x>0);
  let detail=(rnd(xy+11.3)-.5)*select(.035,.071,tag.x>0);
  textureStore(clean,p,vec4f(mix(local,fillColour,weight)+detail,1));
}
