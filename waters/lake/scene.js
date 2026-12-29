// The coordinates of every landmark are measured in the supplied photograph.
// +X points to camera-right, +Y up. Distances in metres.
export const W=960,H=1280,F=1320,EYE=2.2,HORIZON=454;
export const TILT=Math.atan((H/2-HORIZON)/F);
const S=Math.sin(TILT),C=Math.cos(TILT);
export const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
export function ray(x,y,pitch=TILT,yaw=0) {
  const u=(x-W/2)/F,v=(y-H/2)/F;
  const sn=Math.sin(yaw),cs=Math.cos(yaw),s=Math.sin(pitch),c=Math.cos(pitch);
  return [u*cs+(c-v*s)*sn,-s-v*c,(c-v*s)*cs-u*sn];
}
export function projectAtZ(x,y,z) {
  const [rx,ry,rz]=ray(x,y);
  return [z*rx/rz,EYE+z*ry/rz,z];
}
export function waterAt(x,y) {
  const [rx,ry,rz]=ray(x,y);
  return [-rx*EYE/ry,0,-rz*EYE/ry];
}
export const ROOT=waterAt(498,753)[2];
// These radii follow the branches. They also give us local tangent directions
// for hiding seams where the bough exits the portrait frame.
const branches=[
 [[577,-6,1],[588,9,1.7],[603,34,2.3],[626,40,1.9],[636,40,1.8],[649,35,1.6],[656,29,2.5],[679,29,1.4],[696,31,2],[710,38,4],[735,30,3],[771,19,2.8],[805,9,4],[821,-4,2.5]],
 [[589,10,1.4],[596,-1,1]],
 [[664,-4,1],[685,10,1],[697,14,1.7]],
 [[693,-5,2],[695,9,2.1],[697,26,2.7],[705,37,2.6]],
 [[727,-4,1.3],[725,8,1.6],[735,31,2.6]],
 [[779,-4,1],[790,11,1.2]],
 [[714,38,3.3],[707,47,2.8],[700,58,2.2],[694,66,2.8],[687,79,3],[682,91,2.2],[677,97,2],[662,103,2.1],[648,107,1.8],[630,108,3.5],[617,128,2],[614,143,1.6],[610,149,1.2],[590,145,1.4],[581,144,1.1],[569,136,1.3],[565,122,1.1]],
 [[591,145,1.4],[596,131,1.3],[598,112,1.2],[602,103,1.4]],
 [[619,128,1.4],[610,119,1.1],[598,121,1.2]],
 [[630,108,1.8],[621,103,1.5],[611,91,1.3],[593,67,1.6],[583,55,1.4],[576,51,1.8],[571,38,1.1]],
 [[584,56,1.3],[587,42,1]],
 [[687,79,1.2],[686,98,1.3],[690,112,1.8],[706,120,1.4],[731,127,1.9],[761,132,1.8],[783,138,2.2],[823,139,2.3],[850,140,2],[862,142,3.6],[883,138,2],[895,139,1.4],[914,131,1.4],[938,117,1.6],[947,111,1.4]],
 [[693,112,1],[694,101,1]],
 [[733,127,1.7],[730,97,1.1],[717,79,1.1]],
 [[729,98,1],[739,87,1]],
 [[762,131,1.4],[757,120,1.1],[759,112,1]],
 [[823,139,1.3],[823,124,1.2],[812,107,1.3],[801,95,1.4],[792,85,2.2],[786,70,1.4],[778,64,1.4],[771,48,1.1],[765,42,1.2]],
 [[814,109,1],[828,120,1],[830,108,1]],
 [[854,139,1.1],[857,124,1.3],[854,110,1]],
 [[860,142,3.6],[876,130,3.4],[891,115,3],[905,97,4],[921,87,3],[942,77,3.8],[965,66,4]],
 [[876,128,1.4],[871,110,1.4],[868,98,1.1]],
 [[885,137,1.3],[875,119,1.1]],
 [[940,118,1.2],[941,102,1.2]],
 [[946,76,1.8],[931,66,1.3],[914,51,1.4],[901,29,1.8],[894,8,1.2]],
 [[950,23,1.2],[966,51,1.1]],
 [[706,37,2.3],[722,57,2.1],[748,72,1.6],[762,79,1.8],[791,85,2.2],[820,87,2.1],[840,85,2.5],[866,88,2.2],[891,93,2.2],[908,98,3.5]],
 [[722,58,1.3],[702,57,1],[680,57,1.1],[675,50,1.2]]
];
export function masksFor(rgb) {
  const masks=new Uint8Array(W*H*4);
  const polygons=(points,which,f)=>{
    const ys=points.map(p=>p[1]);
    for(let y=Math.max(0,Math.floor(Math.min(...ys)));y<=Math.min(H-1,Math.ceil(Math.max(...ys)));y++){
      const xs=[];
      for(let i=0,j=points.length-1;i<points.length;j=i++){
        const [x0,y0]=points[j],[x1,y1]=points[i];
        if((y0<=y)!=(y1<=y))xs.push(x0+(y-y0)/(y1-y0)*(x1-x0));
      }
      xs.sort((a,b)=>a-b);
      for(let k=0;k<xs.length;k+=2)for(let x=Math.max(0,Math.ceil(xs[k]));x<Math.min(W,xs[k+1]);x++){
        const i=(y*W+x)*4;
        if(!f||f(rgb[i],rgb[i+1],rgb[i+2],x,y,i))masks[i+which]=255;
      }
    }
  };
  const stroke=(points,which,condition)=>{
    for(let j=0;j+1<points.length;j++){
      const [x0,y0,r0]=points[j],[x1,y1,r1]=points[j+1],a=x1-x0,b=y1-y0,r=Math.max(r0,r1)+1;
      for(let y=Math.max(0,Math.floor(Math.min(y0,y1)-r));y<=Math.min(H-1,Math.max(y0,y1)+r);y++){
        for(let x=Math.max(0,Math.floor(Math.min(x0,x1)-r));x<=Math.min(W-1,Math.max(x0,x1)+r);x++){
          const t=clamp(((x-x0)*a+(y-y0)*b)/(a*a+b*b),0,1);
          const d=Math.hypot(x-x0-t*a,y-y0-t*b)/(r0+(r1-r0)*t);
          if(d<1.15){
            const i=(y*W+x)*4;
            if(!condition||condition(d,rgb[i],rgb[i+1],rgb[i+2]))masks[which+i]=255;
          }
        }
      }
    }
  };
  for(const path of branches)stroke(path,0,(d,r,g,b)=>d<.62||g<95||r>167||r>g+8);
  // Sub-pixel dark twigs and bright edge light that fall between the strokes.
  for(let y=0;y<154;y++)for(let x=560;x<W;x++){
    const i=(y*W+x)*4;
    if(rgb[i+1]<68||rgb[i+2]<57&&rgb[i]<77)masks[i]=255;
  }
  // The alder, its root plate and cantilevered mossy trunk.
  const foliage=(r,g,b,x,y)=>{
    const ice=clamp((y-595)/45,0,1);
    return g<171-ice*53 || r-b>17-ice*25 || g-b>17-ice*13 || r>241 || (y>674&&r>185);
  };
  polygons([[366,662],[373,636],[387,632],[400,620],[403,605],[415,599],[406,570],[423,559],[439,573],[439,550],[520,542],[519,571],[541,590],[550,610],[537,618],[552,640],[579,633],[609,648],[603,669],[591,677],[608,690],[644,676],[663,691],[662,732],[637,756],[500,752],[461,719],[453,693],[445,683],[425,701],[426,676],[398,667],[387,668]],1,foliage);
  stroke([[490,726,5],[480,701,4],[454,672,2.3],[443,661,1.8]],1);
  polygons([[249,701],[257,700],[285,701],[299,704],[379,706],[382,695],[388,696],[397,706],[422,704],[467,718],[485,708],[522,719],[572,740],[646,737],[652,757],[590,760],[498,753],[406,751],[395,744],[357,742],[345,753],[323,754],[311,746],[294,750],[280,737],[271,728],[267,742],[252,740]],1,
    (r,g,b,x,y)=>g<123||b<132||r-b>-28||r>150||y<738&&x>313&&x<473);
  // Short, partly submerged twigs beyond the root.
  const twigs=[[[679,754,1],[680,748,1]],[[698,755,2.4],[695,749,1.8]],[[709,749,2.4],[711,727,1.4]],[[785,754,2.6],[791,749,2.5],[796,739,1.4]],[[917,753,1.5],[914,733,1.7]]];
  for(const path of twigs)stroke(path,1);
  // The mirror image has independent optical depth and wave response.
  polygons([[249,741],[293,748],[353,740],[411,742],[437,748],[509,747],[617,753],[653,745],[666,774],[655,817],[612,834],[579,846],[541,903],[519,919],[470,926],[410,903],[362,858],[380,823],[423,806],[441,793],[385,791],[341,793],[249,787]],2,
  (r,g,b,x,y,i)=>masks[i+1]===0&&(g<100||y<786&&x<520&&g<133||r-b>-28||g-b>3||r>146));
  // Two strata of submerged wood, in front of the rocky bottom.
  stroke([[-36,1092,28],[157,1106,18],[303,1121,18],[460,1138,21],[732,1169,20],[946,1187,19],[988,1188,18]],3);
  stroke([[-8,1062,6],[60,1074,6],[101,1079,5],[171,1097,7]],3);
  stroke([[13,1081,7],[77,1077,5],[135,1088,6],[273,1093,7],[370,1099,7],[442,1104,8],[455,1113,6],[436,1131,7]],3);
  stroke([[39,882,2],[169,888,5],[246,891,6],[317,892,10],[391,894,14],[494,904,16],[604,930,6]],3);
  stroke([[223,1019,2],[303,995,7],[354,976,3],[443,976,4],[633,1001,3],[824,1052,3]],3);
  // A guard band identifies mixed silhouette pixels. The compute pass can
  // restore the hidden surface without borrowing foliage or glint colours.
  function surround(x1,y1,x2,y2,channel,n){
    const width=x2-x1+1,height=y2-y1+1;
    const occupied=new Uint8Array(width*height);
    for(let y=y1;y<=y2;y++){
      let last=-999;
      for(let x=x1;x<=x2;x++){
        if(masks[(y*W+x)*4+channel]===255)last=x;
        if(x-last<=n)occupied[(y-y1)*width+x-x1]=1;
      }
      last=10000;
      for(let x=x2;x>=x1;x--){
        if(masks[(y*W+x)*4+channel]===255)last=x;
        if(last-x<=n)occupied[(y-y1)*width+x-x1]=1;
      }
    }
    for(let x=x1;x<=x2;x++){
      let last=-999;
      for(let y=y1;y<=y2;y++){
        if(occupied[(y-y1)*width+x-x1])last=y;
        if(y-last<=n)masks[(y*W+x)*4+channel]||=32;
      }
      last=10000;
      for(let y=y2;y>=y1;y--){
        if(occupied[(y-y1)*width+x-x1])last=y;
        if(last-y<=n)masks[(y*W+x)*4+channel]||=32;
      }
    }
  }
  surround(550,0,959,170,0,5);
  surround(235,536,959,781,1,8);
  surround(233,713,692,944,2,11);
  surround(0,855,959,1208,3,5);
  for(let i=4*W*863;i<4*W*942;i+=4){
    if(masks[i+2]===255&&masks[i+3]===255)masks[i+3]=32;
  }
  return masks;
}
export function buildScene(colours,labels){
  const vertices=[],indices=[],ranges={};
  let start=0;
  function finish(name){ranges[name]={start,count:indices.length-start};start=indices.length}
  function grid(nx,ny,getVertex){
    const base=vertices.length/6;
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      vertices.push(...getVertex(i/nx,j/ny));
      if(i&&j){
        const a=base+(nx+1)*j+i,b=a-(nx+1);
        indices.push(b-1,a-1,b,b,a-1,a);
      }
    }
  }
  // Back wall of the cirque. The projected height field has three ridges,
  // a closer sunlit grove and a gently receding shoreline.
  // Use a curved bowl, extending the photographed sector past both shoulders.
  // The shore meets the plane at the measured distances even at a grazing yaw.
  grid(444,165,(u,v)=>{
    const a=(u-.5)*4.68;
    const e=-.092+v*.67+.91*v*v*v;
    const x=W*.5+F*a,y=HORIZON-F*e;
    const grove=Math.exp(-((x-222)**2/3700+(y-258)**2/15900));
    const ridge=128+20*Math.sin(x*.005+y*.0037)+7*Math.sin(x*.022+y*.013)+5*Math.sin(x*.048-y*.008)-44*grove;
    const shoreX=clamp(x,-9,W+9);
    const lip=waterAt(shoreX,521.7-16.85*clamp(shoreX/W,0,1)+1.75*Math.sin(a*12.));
    const shoreD=Math.hypot(lip[0],lip[2]);
    const t=clamp((e+.02)/.153,0,1);
    const d=shoreD+(ridge-shoreD)*t*t*(3-2*t);
    return [Math.sin(a)*d,EYE+d*Math.tan(e),Math.cos(a)*d,x,y,0];
  });
  finish('mountain');
  grid(192,156,(u,v)=>{
    // Denser tessellation close to the eye, smooth world-space wave motion.
    const x=2*u-1;
    const z=v*1.7-.7;
    return [x*(12+130*x*x),0,4+z*(12+98*z*z*z*z),u,v,1];
  });
  finish('water');
  const boughDepth=(x,y)=>5.42+.00027*(Math.min(1570,x)-690)+.044*Math.sin(x*.008+y*.011);
  grid(223,76,(u,v)=>{
    const x=544+u*418,y=-1+v*162;
    const z=boughDepth(x,y);
    return [...projectAtZ(x,y,z),x,y,2];
  });
  finish('branch');
  // Continue the overhanging boughs outside the portrait, preserving the
  // projective joins down to their taper. Each strip carries its radial normal.
  function limb(points,side){
    const base=vertices.length/6;
    let dist=0;
    for(let j=0;j<points.length;j++){
      const [x,y,r]=points[j],next=points[Math.min(j+1,points.length-1)],prev=points[Math.max(0,j-1)];
      const dx=next[0]-prev[0],dy=next[1]-prev[1],len=Math.hypot(dx,dy)||1;
      if(j)dist+=Math.hypot(x-prev[0],y-prev[1]);
      const z=boughDepth(x,y);
      for(let k=0;k<4;k++){
        const a=[-1.08,-.74,.27,1.08][k];
        const u=x-a*r*dy/len,v=y+a*r*dx/len;
        const p=projectAtZ(side?Math.max(960.02,u):u,side?v:Math.min(-.02,v),z);
        vertices.push(...p,a,dist,4);
        const n=base+j*4+k;
        if(j&&k)indices.push(n-5,n-1,n-4,n-4,n-1,n);
      }
    }
  }
  const east=[
    [[960,67.5,3.6],[974,61,3.5],[991,57.5,3.1],[1013,56.2,3.25],[1036,50,4.8],[1061,47,4],[1085,39,3.8],[1118,24,5.4],[1148,20,6],[1175,16,5.8],[1212,7,6.7],[1233,-1,6.7],[1267,-20,8.2],[1290,-34,7.7],[1342,-53,10.5],[1414,-78,12.2],[1540,-138,19.3],[1729,-242,32.],[1924,-331,36.],[2183,-477,45.],[2442,-526,48.],[2643,-620,53.],[2911,-746,64.],[3172,-962,73.],[3456,-1210,79.],[4062,-1716,91.],[4737,-2541,108.],[5600,-4200,120.],[6100,-6300,132.]],
    [[1036,50,3.7],[1032,43,2.3],[1019,34,1.9],[1006,31,1.4],[996,24,1.2],[978,5,.75],[975,-7,.46]],
    [[1032,44,1.7],[1035,29,1.6],[1031,24,1.2],[1028,12,.68]],
    [[1006,30,1.1],[991,15,.82],[993,8,.43]],
    [[1118,24,4.6],[1103,14,3],[1086,5,2.7],[1079,-9,2.4],[1069,-16,1.2],[1056,-20,.73]],
    [[1146,21,4.7],[1149,30,3],[1146,55,2.6],[1138,69,2.3],[1137,79,1.9],[1131,88,1.55],[1124,95,1.35],[1107,100,.88],[1096,105,.56]],
    [[1136,78,1.9],[1129,74,1.4],[1121,61,1.12],[1113,57,.67],[1105,52,.41]],
    [[1143,61,2.4],[1152,58,1.49],[1165,43,1.38],[1175,38,.93],[1181,25,.53]],
    [[1126,94,1.18],[1126,99,.92],[1120,109,.6],[1119,115,.4]],
    [[1212,7,4.25],[1228,23,3.85],[1244,34,2.65],[1261,42,2.24],[1271,51,1.8],[1287,55,1.25],[1297,61,.83]],
    [[1245,35,1.9],[1263,28,1.45],[1274,28,1.28],[1285,19,.8],[1291,10,.28]],
    [[1227,23,2.3],[1223,37,1.9],[1217,46,1.55],[1219,57,1.05],[1215,67,.54]],
    [[1267,-20,5.4],[1304,-8,4.8],[1327,0,3.7],[1336,12,2.6],[1348,25,2.2],[1355,32,2.2],[1374,41,1.55],[1386,53,1.14],[1397,58,.68]],
    [[1337,13,1.7],[1333,30,1.3],[1336,42,1.17],[1333,48,.84]],
    [[1354,30,1.9],[1361,25,1.64],[1370,9,1.24],[1378,4,1.08],[1381,-6,.58]]
  ];
  for(const points of east)limb(points,true);
  const above=[
    [[812,0,3.45],[831,-10,3.1],[851,-15,3.6],[873,-25,4.8],[898,-34,4.6],[929,-40,5.4],[942,-49,5.9],[964,-59,6.5],[996,-74,7.4],[1027,-81,8.3],[1087,-115,11.25],[1147,-151,13.5],[1203,-195,15.55],[1324,-336,28.5],[1499,-489,34.],[1735,-738,39.],[1891,-933,47.],[2015,-1253,51.],[2198,-1874,69.],[2293,-2446,71.]],
    [[873,-24,3.4],[847,-31,2.3],[816,-32,2.22],[791,-38,1.67],[761,-58,1.25],[748,-62,.77],[727,-77,.76]],
    [[791,-38,1.5],[785,-61,1.21],[781,-73,.75]],
    [[929,-40,4.1],[915,-53,3.1],[903,-66,2.3],[891,-90,2.1],[876,-104,1.7],[858,-135,1.13],[855,-147,.76]],
    [[904,-65,2.3],[879,-71,1.73],[868,-68,.95],[855,-72,.65]],
    [[891,-90,2],[890,-110,1.17],[884,-124,.62]],
    [[876,-103,1.27],[866,-104,1.1],[851,-110,.61]],
    [[996,-74,4.76],[994,-105,3.8],[978,-126,3.48],[956,-138,3.2],[928,-160,2.65],[897,-179,2.5],[871,-193,2.2],[831,-221,1.65],[823,-232,1.2],[804,-248,.58]],
    [[957,-138,2.2],[925,-138,2.1],[904,-144,1.55],[887,-145,1.37],[872,-157,.74]],
    [[928,-160,2.5],[932,-188,1.8],[939,-211,1.52],[933,-226,1.2],[936,-241,.59]],
    [[932,-187,1.75],[922,-197,1.31],[914,-218,.68]],
    [[1087,-115,7.3],[1051,-156,5.15],[1034,-182,4.8],[1003,-195,4.57],[980,-212,3.93],[971,-238,3.31],[944,-258,2.98],[916,-286,2.65],[890,-293,1.73],[851,-310,1.23],[832,-324,.72]],
    [[1034,-182,3.7],[1031,-204,3.2],[1025,-243,2.56],[1032,-260,1.92],[1025,-285,1.37],[1026,-306,.76]],
    [[1003,-195,2.6],[999,-212,1.65],[1000,-230,1.14],[995,-237,.64]],
    [[944,-258,2.12],[911,-255,1.86],[893,-246,1.4],[876,-245,.88]],
    [[578,0,1.18],[574,-12,.81],[561,-23,.42]],
    [[694,0,1.9],[695,-16,1.43],[688,-31,1.06],[689,-43,.58]],
    [[726,0,1.2],[729,-12,.86],[727,-22,.57]]
  ];
  for(const points of above)limb(points,false);
  finish('limbs');
  // Slightly curved surfaces follow the crown and the log. They are detached
  // from the optical reflection on the water and supported by the root plate.
  function treeDepth(x,y){
    const crown=clamp((720-y)/67,0,1);
    const stem=clamp(1-((x-464)/101)**2-((y-631)/72)**2,0,1);
    const shrub=clamp(1-((x-574)/93)**2-((y-704)/52)**2,0,1);
    const plate=clamp((487-x)/153,0,1);
    const z=ROOT-.15*Math.sqrt(stem)-.124*Math.sqrt(shrub)-plate*.025
      +crown*(.05*Math.sin(x*.045+y*.009)+.023*Math.sin(x*.071-y*.043))+.06*Math.cos(x*.024)*plate;
    const barrel=plate*clamp((y-701)/14,0,1)*Math.sqrt(clamp(1-((y-726-.037*(x-346))/17)**2,0,1));
    return Math.min(z-.069*barrel,waterAt(x,y)[2]-.009);
  }
  grid(305,108,(u,v)=>{
    const x=243+u*725,y=537+v*229;
    return [...projectAtZ(x,y,treeDepth(x,y)),x,y,3];
  });
  finish('tree');
  // Screen-space points in the measured colour image become small 3D leaf
  // clusters supported by a branch skeleton. Viewed closely they resolve the
  // subpixel highlights that the wider image combines into one canopy.
  let seed=0x67147a;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function foliage(x,y,z,angle,r,w,sx,sy,tag){
    const i=vertices.length/6;
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const leaf=(u,v,depth,light)=>{
      const p=projectAtZ(x+r*dx*u-w*dy*v,y+r*dy*u+w*dx*v,z+depth);
      vertices.push(...p,sx,sy,tag+light);
    };
    leaf(-1,0,.0016,.29);
    leaf(-.23,-1,.0006,.76);
    leaf(1,0,-.0016,.92);
    leaf(-.23,1,.0011,.32);
    leaf(.04,0,-.0023,.51);
    indices.push(i,i+1,i+4,i+1,i+2,i+4,i+2,i+3,i+4,i+3,i,i+4);
  }
  function branch(points){
    const base=vertices.length/6;
    const seedX=rnd()*200,seedY=rnd()*101;
    for(let j=0;j<points.length;j++){
      const [x,y,r]=points[j],next=points[Math.min(points.length-1,j+1)],prev=points[Math.max(j-1,0)];
      const angle=Math.atan2(next[1]-prev[1],next[0]-prev[0]);
      for(let k=0;k<3;k++){
        const a=k-1;
        vertices.push(...projectAtZ(x-r*a*Math.sin(angle),y+r*a*Math.cos(angle),
          treeDepth(x,y)-.021+Math.abs(a)*.001),seedX+j*2,seedY,6+(k===0?.47:k===1?.12:.82));
        const n=base+3*j+k;
        if(k&&j)indices.push(n-4,n-1,n-3,n-3,n-1,n);
      }
    }
  }
  const stems=[
    [[489,723,1.9],[485,711,1.8],[480,696,1.6],[474,685,1.4],[461,676,1.1],[447,662,.92],[433,654,.71],[420,641,.54],[414,632,.21]],
    [[486,715,1.53],[482,698,1.25],[486,685,1.12],[491,673,.93],[490,664,.78],[500,651,.56],[513,648,.39],[519,643,.22]],
    [[482,700,1.35],[472,680,1.17],[469,666,1.06],[461,652,.95],[459,638,.73],[453,626,.61],[461,611,.39],[462,601,.14]],
    [[471,677,1.01],[480,661,.82],[479,645,.66],[487,630,.57],[489,611,.46],[499,600,.32],[503,586,.14]],
    [[459,676,.89],[442,668,.69],[430,669,.44],[418,665,.27]],
    [[443,660,.82],[423,646,.67],[408,647,.5],[398,642,.38],[383,648,.17]],
    [[448,663,.79],[441,645,.65],[442,638,.51],[436,628,.49],[432,609,.31],[423,600,.2]],
    [[480,663,.92],[508,662,.75],[527,651,.55],[547,653,.4],[565,650,.36],[581,658,.14]],
    [[493,722,1.27],[511,716,.99],[519,713,.73],[535,711,.5],[548,697,.38],[557,694,.23]],
    [[561,747,1.6],[547,739,1.41],[539,728,1.13],[527,720,.94],[519,704,.78],[502,695,.55],[500,682,.31],[497,675,.18]],
    [[560,744,1.4],[572,730,1.13],[582,723,.95],[597,710,.72],[612,705,.53],[621,695,.39],[634,692,.18]],
    [[564,747,1.19],[583,741,1.03],[600,734,.91],[626,729,.75],[634,718,.5],[648,708,.22]],
    [[568,735,1.06],[565,721,.91],[558,703,.71],[572,689,.66],[579,671,.48],[591,660,.18]]
  ];
  for(const path of stems){
    branch(path);
    for(let j=2;j<path.length;j++){
      const [x,y,r]=path[j],a=rnd()*2-1;
      const l=6+8*rnd();
      branch([[x,y,r*.47],[x+l*a*.6,y-l*.26,r*.28],[x+l*a,y-l*.68,.1]]);
    }
  }
  if(colours&&labels){
    for(let y=557;y<753;y++)for(let x=251;x<657;x++){
      const i=(y*W+x)*4;
      if(labels[i+1]<255)continue;
      const r=colours[i],g=colours[i+1],b=colours[i+2];
      const tuft=x<478&&y>=698;
      if(tuft){
        if(g-b<16||g<77)continue;
        const len=.63+rnd()*1.39;
        const u=x+rnd(),v=y+rnd();
        foliage(u,v,treeDepth(u,v)-.002-.026*rnd(),-Math.PI*.55+.86*(rnd()-.5),len,.1+.31*rnd(),x+.5,y+.5,7);
      }else{
        if(r-b<14&&g-b<17)continue;
        if(g<63||rnd()>.54)continue;
        const u=x+.7+(rnd()-.5)*4.1,v=y+.4+(rnd()-.5)*4.7;
        const d=treeDepth(u,v)-.008-rnd()*.075;
        const a=Math.atan2(v-(x>538?729:663),u-(x>538?551:473))+2.46*(rnd()-.5);
        const len=.39+rnd()*1.42;
        foliage(u,v,d,a,len,len*(.29+.32*rnd()),x+.5,y+.5,5);
      }
    }
    for(let j=0;j<96;j++){
      const x=267+114*rnd();
      let y=727;
      while(y<744&&labels[(y*W+Math.round(x))*4+1]===255)y++;
      const len=1.5+5.83*rnd();
      branch([[x,y-4,.27+rnd()*.36],[x+rnd()-.54,y,.21],[x+2.2*rnd()-.81,y+len,.06]]);
    }
  }
  finish('leaves');
  return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices),ranges};
}
