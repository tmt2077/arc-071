const TAU=Math.PI*2;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const home=[0,3.7,10,0,.0087,54];
const route=[
  [0,...home],
  [2.9,.53,3.12,7.7,-.027,-.004,55],
  [6.2,-.046,1.58,4.92,.043,.056,59],
  [9.4,.64,1.13,2.05,.018,.069,59],
  [11.94,.59,.51,-.64,-.08,.14,60],
  [15.7,-.48,.49,-4.25,-.089,.167,59],
  [18.4,-.88,.97,-7.46,-.118,.159,56],
  [21.7,-1.28,1.16,-10.97,-.064,.231,57],
  [25.12,-1.65,2.05,-12.29,-.015,.428,61],
  [28.21,-1.82,1.27,-12.24,.34,.04,61],
  [31.6,-1.33,.42,-10.46,.094,-.14,60],
  [33.8,-.86,-.53,-9.13,-.08,-.109,64],
  [37.22,-.72,-2.05,-6.43,-.094,.28,67],
  [40.8,-.48,-1.26,-3.87,.041,.767,68],
  [44.42,.21,-.65,-.24,.089,.297,63],
  [46.72,.54,.46,1.88,.014,.116,61],
  [50.44,.63,1.75,4.46,-.09,.076,59],
  [53.84,.43,2.85,6.24,-.064,.073,56],
  [56.31,.36,3.48,8.56,-.033,.042,55],
  [59,...home]
];
export const duration=route.at(-1)[0];
export function path(t){
  let j=1;while(j<route.length-1&&t>route[j][0])j++;
  const a=route[j-1],b=route[j],u=clamp((t-a[0])/(b[0]-a[0]),0,1),v=u*u;
  const l=route[j-2]||a,r=route[j+1]||b;
  return home.map((_,k)=>{
    const i=k+1;
    const m=j===1?0:(b[i]-l[i])*(b[0]-a[0])/(b[0]-l[0]);
    const n=j===route.length-1?0:(r[i]-a[i])*(b[0]-a[0])/(r[0]-a[0]);
    return (1+v*(2*u-3))*a[i]+(v*(3-2*u))*b[i]+u*(1-u)*(1-u)*m+v*(u-1)*n;
  });
}
export function valid(nav,x,y,z){
  if(x< -4.5||x>4.78||z< -15.61||z>13.51||y< -4.32||y>6.71)return false;
  const cell=(Math.floor((x+5.6)*10)*120+Math.floor((y+5)*10))*320+Math.floor((z+17)*10);
  return !nav||!!(nav[cell>>>3]&(1<<(cell&7)));
}
export function navigation(onUser){
  const held=new Set(),stick=[0,0],v=[0,0,0];
  let cam=[...home],goal=cam.slice(3),tour=-1,nav;
  function stop(){held.clear();v.fill(0);stick.fill(0)}
  function reset(){stop();tour=-1;cam=[...home];goal=cam.slice(3)}
  function user(){
    if(tour>=0){tour=-1;goal=cam.slice(3);onUser()}
  }
  function play(on){
    if(on){reset();tour=0}else user();
  }
  function rotate(dx,dy){
    if(!dx&&!dy)return;
    user();goal[0]+=dx*goal[2]/54;goal[1]=clamp(goal[1]-dy*goal[2]/54,-1.505,1.505);
  }
  function zoom(delta){
    user();goal[2]=clamp(goal[2]+delta,33,82);
  }
  function key(code,down=true){
    if(down){user();held.add(code)}else held.delete(code);
  }
  function move(dx,dy,dz){
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dy,dz)/.044));
    for(let i=0;i<n;i++){
      const x=cam[0]+dx/n,y=cam[1]+dy/n,z=cam[2]+dz/n;
      if(valid(nav,x,y,z)){cam[0]=x;cam[1]=y;cam[2]=z;continue}
      if(valid(nav,x,cam[1],cam[2]))cam[0]=x;else v[0]=0;
      if(valid(nav,cam[0],cam[1],z))cam[2]=z;else v[2]=0;
      if(valid(nav,cam[0],y,cam[2]))cam[1]=y;else v[1]=0;
    }
  }
  const has=(...k)=>+k.some(key=>held.has(key));
  function step(dt){
    if(tour>=0){
      tour=(tour+dt)%duration;cam=path(tour);return cam;
    }
    for(let i=0;i<3;i++){
      const diff=goal[i]-cam[i+3];
      if(Math.abs(diff)<.00001)cam[i+3]=goal[i];
      else cam[i+3]+=diff*(1-Math.exp(-dt*23));
    }
    if(Math.abs(cam[3])>TAU*3){goal[0]-=TAU*Math.sign(cam[3]);cam[3]-=TAU*Math.sign(cam[3])}
    const f=has('KeyW','ArrowUp')-has('KeyS','ArrowDown')-stick[1];
    const s=has('KeyD','ArrowRight')-has('KeyA','ArrowLeft')+stick[0];
    const h=has('Space','KeyE')-has('KeyQ','ShiftLeft','ShiftRight');
    const speed=(cam[1]<0?2.17:2.92)*(has('ControlLeft','ControlRight')?1.65:1)/Math.max(1,Math.hypot(f,s,h));
    const a=cam[3],b=cam[4],p=f*Math.cos(b);
    const dest=[p*Math.sin(a)+s*Math.cos(a),f*Math.sin(b)+.73*h,s*Math.sin(a)-p*Math.cos(a)];
    for(let i=0;i<3;i++){
      v[i]+=(dest[i]*speed-v[i])*(1-Math.exp(-dt*11));
      if(Math.abs(v[i])<.0007)v[i]=0;
    }
    if(v.some(x=>x))move(v[0]*dt,v[1]*dt,v[2]*dt);
    return cam;
  }
  return {stop,key,play,rotate,zoom,reset,step,stick,user,set mask(data){nav=data},get camera(){return cam},get touring(){return tour>=0}};
}
