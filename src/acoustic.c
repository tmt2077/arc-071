/* Shared stereo mixer. Byte-addressed little-endian bank, linear interpolation,
 * no heap allocation or I/O on the rendering thread. All scheduling is local. */
enum {ArcCueN=39,ArcCapacity=96,ArcPoly=36,ArcScore=27,ArcGale=38};
typedef struct ArcTake {
 const unsigned char* data;
 unsigned frames;
} ArcTake;
typedef struct ArcVoice {
 unsigned frame,key,tag;
 float sub,rate,l,r,ramp;
} ArcVoice;
typedef struct ArcField {
 unsigned noise,count,first[ArcCueN],available[ArcCueN],played[ArcCueN],age[ArcCueN];
 float rate,air[2],low[2],gust,drift,master;
 unsigned scoreFrame,front[2];
 float breeze[2],windGate;
 float scoreSub,music,duck;
 int combat,line;
 ArcVoice voices[ArcPoly];
 ArcTake takes[ArcCapacity];
} ArcField;
static float arcAbs(float x){return x<0.f?-x:x;}
static float arcLimit(float x,float a,float b){return x<a?a:x>b?b:x;}
static float arcSine(float p){
 const float y=4.f*p*(1.f-arcAbs(p));
 return y*(.775f+.225f*arcAbs(y));
}
static float arcRand(ArcField* d){
 unsigned x=d->noise;
 x^=x<<13;x^=x>>17;x^=x<<5;
 d->noise=x;return (float)(x>>8)*(1.f/8388608.f)-1.f;
}
static void arcSetup(ArcField* d,float frequency){
 d->rate=arcLimit(frequency,8000.f,192000.f);
 d->noise=178803u;d->count=0;d->master=0.f;d->combat=d->line=0;
 d->front[0]=d->front[1]=0;d->breeze[0]=d->breeze[1]=0.f;d->windGate=1.f;
 d->scoreFrame=0;d->scoreSub=d->music=d->duck=d->drift=d->gust=0.f;
 for(unsigned k=0;k<2;k++)d->air[k]=d->low[k]=0.f;
 for(unsigned k=0;k<ArcCueN;k++){
  d->first[k]=d->available[k]=d->played[k]=0;
  d->age[k]=10000000u;
 }
}
static unsigned arcWord(const unsigned char* p){
 return (unsigned)p[0]+((unsigned)p[1]<<8)+((unsigned)p[2]<<16)+((unsigned)p[3]<<24);
}
static int arcBind(ArcField* d,const unsigned char* p,unsigned length){
 if(!p||length<8||arcWord(p)!=0x34304341u)return 0;
 unsigned num=arcWord(p+4);
 if(num>ArcCapacity||num<ArcCueN||length<8+num*12)return 0;
 unsigned end=8+num*12,counts[ArcCueN]={0},indices[ArcCueN]={0};
 for(unsigned i=0;i<num;i++){
  const unsigned char* row=p+8+i*12;
  unsigned k=arcWord(row),at=arcWord(row+4),frames=arcWord(row+8);
  if(k>=ArcCueN||at!=end||frames<2||frames>(length-end)/4)return 0;
  if(!counts[k])indices[k]=i;
  if(indices[k]+counts[k]!=i)return 0;
  ++counts[k];end+=frames*4;
 }
 if(end!=length||counts[ArcScore]!=1||counts[ArcGale]!=1)return 0;
 for(unsigned k=0;k<ArcCueN;k++)if(!counts[k])return 0;
 for(unsigned k=0;k<ArcCueN;k++){d->first[k]=indices[k];d->available[k]=counts[k];}
 for(unsigned i=0;i<num;i++){
  const unsigned char* row=p+8+i*12;
  d->takes[i].data=p+arcWord(row+4);d->takes[i].frames=arcWord(row+8);
  if(arcWord(row)==ArcGale)d->front[1]=d->takes[i].frames*47/100;
 }
 return 1;
}
static void arcBattle(ArcField* d,int active){d->combat=active!=0;}
static void arcStop(ArcField* d){
 d->combat=0;
 for(unsigned j=0;j<d->count;j++)d->voices[j].ramp=1.f;
 for(unsigned j=0;j<ArcCueN;j++)d->age[j]=10000000u;
}
static void arcLayer(ArcField* d,unsigned k,float level,float pan){
 unsigned n=d->available[k];
 if(!n)return;
 if(k==26){if(d->line)return;d->line=1;}
 const float elapsed=(float)d->age[k]/d->rate;
 const float cooldown=k==0?.093f:k==1?.068f:k==2?.092f:k==7||k==8?.13f:k==15?.058f:k>=22?.071f:.037f;
 // Keep the voice and the ceramic transient independent. A spray of blades
 // may emit multiple cracks but should never stack a chorus of roars.
 if(k==28||k==29){
  float span=k==28?.71f:.57f;
  if((float)d->age[28]<d->rate*span||(float)d->age[29]<d->rate*.81f)return;
 }
 if((k==32||k==33)&&((float)d->age[32]<d->rate*.083f||(float)d->age[33]<d->rate*.113f))return;
 if(elapsed<cooldown)return;
 d->age[k]=0;
 float gain=arcLimit(level,0.f,1.5f);
 if(k>=22&&k<=26)gain*=.91f*arcLimit(.27f+elapsed*2.24f,.45f,1.f);
 if(k==16||k==15)gain*=arcLimit(.45f+elapsed*1.15f,.52f,1.f);
 if((k>=3&&k<=5)||(k>=21&&k<=25))d->duck=1.f;
 if(k==26)d->duck=.93f;
 if(k==31||k==35)d->duck=1.f;
 if(k==32||k==33)gain*=arcLimit(.28f+elapsed*1.76f,.46f,1.f);
 if(k>=28&&k<=31){
  for(unsigned i=0;i<d->count;i++){
   ArcVoice* v=&d->voices[i];
   if(v->tag>=28&&v->tag<=31)v->ramp=1.f;
  }
 }
 if(k<3)gain*=.78f*.84139514f; /* -1.5 dB snow contacts */
 if(k==0&&d->combat)gain*=.82f;
 float width=arcLimit(pan,-.85f,.85f);
 unsigned slot=d->count;
 if(slot<ArcPoly)++d->count;
 else {
  float best=1.e9f;
  for(unsigned j=0;j<ArcPoly;j++){
   const ArcVoice* old=&d->voices[j];
   const float decay=1.f-(float)old->frame/(float)d->takes[old->key].frames;
   const float power=old->tag==26?200.f:(old->l+old->r)*decay;
   if(power<best){slot=j;best=power;}
  }
 }
 ArcVoice* v=&d->voices[slot];
 const float tune=k<=2?.064f:k==26||(k>=10&&k<=20)||(k>=34&&k<=36)?0.f:.039f;
 v->key=d->first[k]+(d->played[k]++%n);v->tag=k;
 v->frame=0;v->sub=v->ramp=0.f;
 v->rate=(48000.f/d->rate)*(1.f+tune*arcRand(d));
 v->l=gain*arcLimit(1.f-.58f*width,.24f,1.17f);
 v->r=gain*arcLimit(1.f+.58f*width,.24f,1.17f);
}
static void arcEvent(ArcField* d,int code,float power,float pan){
 if(code<0||code==ArcScore||code==ArcGale||code>=ArcCueN)return;
 // An interrupted charge should lose its tension before the next move.
 if((code>=10&&code<=13)||code==6||code==18||code==19){
  for(unsigned j=0;j<d->count;j++){
   ArcVoice* v=&d->voices[j];
   if((v->tag>=10&&v->tag<=13)||v->tag==34||(v->tag==26&&(code==18||code==19)))v->ramp=1.f;
  }
 }
 if(code==11)d->played[15]=0;
 if(code==12){d->played[15]=1;d->played[16]=0;}
 if(code==10||code==13)d->played[36]=0;
 if(code==13){d->played[17]=0;arcLayer(d,26,.86f,0.f);}
 // The sustained energy is tied to the shot. The brittle layer is tied
 // only to an actual damage event. Both clients enter at this boundary.
 if(code==14||code==17)arcLayer(d,36,code==14?.68f:.71f,0.f);
 if(code==15)arcLayer(d,37,.79f,0.f);
 if(code==3||code==21||(code>=22&&code<=25)){
  int heavy=code==21||code==22||code==25;
  arcLayer(d,heavy?33:32,power*(code<=21?.84f:.93f),pan);
  power*=code==21?.76f:code==3?.72f:.82f;
 }
 arcLayer(d,(unsigned)code,power,pan);
}
static float arcRead(const unsigned char* p){
 return (float)((int)(p[0]|((unsigned)p[1]<<8))-((p[1]&128u)?65536:0))*(1.f/32768.f);
}
static void arcPair(const ArcTake* item,unsigned frame,float frac,float left,float right,float* bus){
 const unsigned char* a=item->data+frame*4;
 const unsigned char* b=frame+1<item->frames?a+4:item->data;
 const float l=arcRead(a),r=arcRead(a+2);
 bus[0]+=left*(l+(arcRead(b)-l)*frac);
 bus[1]+=right*(r+(arcRead(b+2)-r)*frac);
}
static float arcPeak(float y){
 float a=arcAbs(y);
 if(a<.69f)return y;
 float x=a-.69f;
 return (y<0.f?-1.f:1.f)*(.69f+.286f*x/(.286f+x));
}
static void arcRender(ArcField* d,float* output,int frames,int on){
 const float inv=1.f/d->rate;
 const float ca=arcLimit(1930.f*inv,.001f,.25f),cb=arcLimit(263.f*inv,.001f,.1f);
 const ArcTake* gale=&d->takes[d->first[ArcGale]];
 const ArcTake* music=&d->takes[d->first[ArcScore]];
 if(on)for(unsigned k=0;k<ArcCueN;k++)if(d->age[k]<10000000u)d->age[k]+=(unsigned)frames;
 for(int i=0;i<frames;i++){
  d->master+=((on?.907f:0.f)-d->master)*arcLimit(451.f*inv,.001f,.13f);
  if(!on&&d->master<.0000001f){d->master=0.f;output[i*2]=output[i*2+1]=0.f;continue;}
  d->gust+=.179f*inv;d->drift+=.483f*inv;
  if(d->gust>1.f)d->gust-=2.f;
  if(d->drift>1.f)d->drift-=2.f;
  const float slow=arcSine(d->gust),fast=arcSine(d->drift);
  const float pressure=(d->combat?.532f:1.f)*(1.f-.524f*d->duck);
  d->windGate+=(pressure-d->windGate)*(pressure<d->windGate?44.f:2.9f)*inv;
  const float airGain=.74989421f*d->windGate; /* -2.5 dB ambience */
  const float wind=(.028f+.011f*slow+.007f*fast)*airGain;
  float dry[2]={0.f,0.f};
  for(unsigned j=0;j<d->count;){
   ArcVoice* v=&d->voices[j];
   const ArcTake* item=&d->takes[v->key];
   arcPair(item,v->frame,v->sub,v->l,v->r,dry);
   v->sub+=v->rate;unsigned advance=(unsigned)v->sub;
   v->sub-=(float)advance;v->frame+=advance;
   if(v->ramp>0.f){const float release=1.f-94.f*inv;v->l*=release;v->r*=release;v->ramp*=release;}
   if(v->frame>=item->frames||(v->ramp>0.f&&v->ramp<.0002f)){
    --d->count;
    if(j!=d->count)d->voices[j]=d->voices[d->count];
   }else ++j;
  }
  if(d->available[ArcScore]&&(d->combat||d->music>.00001f)){
   d->music+=((d->combat?.44f:0.f)-d->music)*(d->combat?22.f:3.05f)*inv;
   float gain=d->music*(1.f-.43f*d->duck);
   arcPair(music,d->scoreFrame,d->scoreSub,gain,gain,dry);
   d->scoreSub+=48000.f*inv;unsigned advance=(unsigned)d->scoreSub;
   d->scoreSub-=(float)advance;d->scoreFrame=(d->scoreFrame+advance)%music->frames;
  }else {d->scoreFrame=0;d->scoreSub=d->music=0.f;}
  if(d->available[ArcGale]){
   // The two playheads never restart on attack or camera transitions.
   const float front=(.047f+.024f*slow+.014f*fast)*airGain;
   const float veil=(.021f-.008f*slow+.009f*fast)*airGain;
   arcPair(gale,d->front[0],d->breeze[0],front*(1.f-.19f*slow),front*(1.f+.19f*slow),dry);
   arcPair(gale,d->front[1],d->breeze[1],veil*(1.f+.28f*fast),veil*(1.f-.28f*fast),dry);
   for(unsigned i0=0;i0<2;i0++){
    d->breeze[i0]+=(i0?40520.f-1011.f*fast:49850.f+1562.f*slow)*inv;
    unsigned count=(unsigned)d->breeze[i0];d->breeze[i0]-=(float)count;
    d->front[i0]+=count;
    if(d->front[i0]>=gale->frames)d->front[i0]-=gale->frames;
   }
  }
  d->duck=arcLimit(d->duck-3.65f*inv,0.f,1.f);
  for(unsigned k=0;k<2;k++){
   d->air[k]+=(arcRand(d)-d->air[k])*ca;
   d->low[k]+=(d->air[k]-d->low[k])*cb;
   output[2*i+k]=arcPeak(d->master*(dry[k]+wind*(d->air[k]+.31f*d->low[k])));
  }
 }
}
#ifdef __wasm__
static ArcField scene;
static float samples[8192];
float* begin(float rate){arcSetup(&scene,rate);return samples;}
int bind(const unsigned char* p,unsigned length){return arcBind(&scene,p,length);}
void battle(int on){arcBattle(&scene,on);}
void cue(int tag,float intensity,float pan){arcEvent(&scene,tag,intensity,pan);}
void render(int n,int open){if(n>0&&n<=4096)arcRender(&scene,samples,n,open);}
void silence(void){arcStop(&scene);}
#endif
