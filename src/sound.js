// Procedural wind and surface transients. No sampled score, dialogue or voice banks.
export class AudioBed{
 start(){
  if(this.ctx||!window.AudioContext)return
  let a=this.ctx=new AudioContext()
  const root=this.root=a.createGain();root.gain.value=.37;root.connect(a.destination)
  const noise=this.noise=a.createBuffer(1,a.sampleRate*4,a.sampleRate),x=noise.getChannelData(0)
  for(let i=0;i<x.length;i++)x[i]=Math.random()*2-1
  const b=a.createBufferSource(),f=a.createBiquadFilter(),lfo=a.createOscillator(),g=a.createGain()
  b.buffer=noise;b.loop=true;f.type='lowpass';f.frequency.value=320
  lfo.frequency.value=.088;g.gain.value=145;lfo.connect(g);g.connect(f.frequency);lfo.start()
  b.connect(f);const out=a.createGain();out.gain.value=.18;f.connect(out);out.connect(root);b.start()
  a.resume().catch(()=>{})
 }
 pause(yes){if(this.ctx)this.root.gain.setTargetAtTime(yes||this.mute?0:.37,this.ctx.currentTime,.04)}
 knock(hz,dur,amp,filter){
  const a=this.ctx;if(!a||this.mute)return
  const t=a.currentTime,b=a.createBufferSource(),g=a.createGain(),f=a.createBiquadFilter()
  b.buffer=this.noise;b.playbackRate.value=.8+Math.random()*.42
  f.type=filter;f.frequency.setValueAtTime(hz,t);f.frequency.exponentialRampToValueAtTime(hz*.33,t+dur)
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(amp,t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+dur)
  b.connect(f);f.connect(g);g.connect(this.root);b.start(t,Math.random()*2);b.stop(t+dur)
 }
 foot(fast){this.knock(2350,.22,fast?.22:.14,'bandpass');this.knock(285,.18,.43,'lowpass')}
 strike(n){this.knock(460,.39,Math.min(1.8,.67+n/60),'lowpass');this.knock(3650,.18,.38,'bandpass')}
}
