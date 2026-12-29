// Environment only. A stereo, continuously filtered stream and distant spray.
export function riverAudio(){
  let ctx,gain,filter,bowl,spray,bubbles,pan,air;
  function enable(){
    if(!window.AudioContext)return;
    if(ctx){ctx.resume().catch(()=>{});return}
    ctx=new AudioContext();
    gain=ctx.createGain(); gain.gain.value=0;
    filter=ctx.createBiquadFilter();filter.type='lowpass';filter.Q.value=.33;
    pan=ctx.createStereoPanner();
    pan.connect(filter).connect(gain).connect(ctx.destination);
    const source=ctx.createBufferSource();
    const b=ctx.createBuffer(2,Math.round(ctx.sampleRate*7.132),ctx.sampleRate);
    for(let i=0;i<2;i++){
      const x=b.getChannelData(i);
      for(let j=0;j<x.length;j++)x[j]=Math.random()*2-1;
    }
    function band(hz,q,volume,rate){
      const f=ctx.createBiquadFilter(),g=ctx.createGain();
      f.type='bandpass';f.frequency.value=hz;f.Q.value=q;
      g.gain.value=volume;source.connect(f).connect(g).connect(pan);
      const wave=ctx.createOscillator(),breath=ctx.createGain();
      wave.frequency.value=rate;breath.gain.value=volume*.13;
      wave.connect(breath).connect(g.gain);wave.start();return g;
    }
    source.buffer=b;source.loop=true;
    bowl=band(246,.57,.097,.207);spray=band(1710,.73,.024,.347);
    bubbles=band(3880,2.6,.011,.582);air=band(88,1.23,.078,.123);
    source.start();
  }
  function update(active,cam){
    if(!ctx)return;
    const t=ctx.currentTime,wet=cam[1]<0;
    const tune=(p,x)=>p.setTargetAtTime(x,t,.115);
    tune(gain.gain,active?.77:0);
    if(!active)return;
    const dx=-1.65-cam[0],dz=-16.-cam[2];
    const d=Math.max(1,Math.hypot(dx,dz,cam[1]-.61)),near=1/(1+.056*d*d);
    tune(filter.frequency,wet?442:12900);
    tune(spray.gain,.018+near*.109);
    tune(bowl.gain,wet?.23:.092+.19*near);
    tune(bubbles.gain,.004+.009/(1+Math.abs(cam[1])*1.45));
    tune(air.gain,wet?.237:.061);
    tune(pan.pan,.54*(dx*Math.cos(cam[3])+dz*Math.sin(cam[3]))/d);
  }
  return {enable,update};
}
