#include "arcs.h"
static ArcRig rig;
static ArcMark rows[24576];
static ArcBus bus;
static float post[6];
static const float* keys[9];
static int lens[9];
static const float* grading;
void colorTable(int k,const float* ptr,int n){if(k<9){keys[k]=ptr;lens[k]=n;}else grading=ptr;}
ArcV* stage(float now,float tick,float motion,float foreign){
 rig.now=now;rig.clock=tick;rig.motion=motion;rig.foreign=foreign;
 bus.rows=rows;bus.count=0;bus.maxRows=24576;bus.clipped=0;
 return rig.p;
}
float* postGrades(float tick){
 takePost(post,grading,grading+6,tick);
 return post;
}
void command(int k,float x,float y,float z,float ox,float oy,float oz,float tilt,float yaw,float spin,float start,float duration,int variant,int ordinal){
 float phase=(rig.clock-start)/durationFor(k,duration);
 keyStage(&rig,keys,lens,phase);
 fieldCue(&bus,&rig,k,rv(x,y,z),rv(ox,oy,oz),rv(tilt,yaw,spin),start,duration,variant,ordinal);
}
void beam(float x,float y,float z,float age,float life,int charged){
 keyStage(&rig,keys,lens,age/life);
 arcBeam(&bus,&rig,rv(x,y,z),age,life,charged);
}
void flight(int id,float sx,float sy,float sz,float x,float y,float z,float ax,float ay,float az,float age,float delay,float life,int hit){
 arcFlight(&bus,&rig,id,rv(sx,sy,sz),rv(x,y,z),rv(ax,ay,az),age,delay,life,hit);
}
int capacity(){return bus.count;}
int dropped(){return bus.clipped;}
ArcMark* readMarks(){return rows;}
void scatterAt(float x,float y,float z,float age,int hot){
 ArcV prev=rig.p[3];rig.p[3]=rv(x,y,z);
 shatter(&bus,&rig,age,hot);rig.p[3]=prev;
}
#include "ranks.h"
static RankView rankView;
static ArcSpace safe;
static ArcV bones[4];
ArcV* survey(void){return bones;}
int* sampleSpace(void){sampleHead(&safe,bones[0],bones[1],bones[2],bones[3]); return &safe.tested;}
void filterBody(void){protectHead(&bus,&safe);}
static RankInstance display[9600];
static int active[6];
RankView* orderView(void){return &rankView;}
RankInstance* orderRows(void){return display;}
int* orderCount(void){return active;}
int orderCheck(const unsigned char* data,unsigned size){int n=checkRankFile(data,size);bus.crack=n&&size>=2064?(const float*)(data+size-2064):0;return n;}
int orders(const unsigned char* data,float tick){return rankFrame(data,&rankView,tick,display,active,&safe);}

#include "Host35.inl"
// JS adapters; all simulation fields below are shared with the native target.
static const unsigned short* needles51;
int tellBytes(void){return bytes42+bytes35;}
int tellCount(void){return slots35;}
int bindPhase(const unsigned char* at,int n){
 if(!at||n!=tellBytes())return 0;
 bus.ink=(const unsigned short*)at;
 needles51=(const unsigned short*)(at+bytes42);
 return 1;
}
int setCeil(float x,float y,float z,float dx,float dy,float dz,float at){
 return ceiling35(needles51,&rankView,rv(x,y,z),rv(dx,dy,dz),at,display,active,&safe);
}
void setRig(float serial,float seed){rig.serial=serial;rig.seed=seed;}
void later(float x,float y,float z,int row,float start){
 float t=elapsed27(rig.clock)-elapsed27(start);
 if(t<0.f||t>(row==3?6.84f:4.95f))return;
 storm27(&bus,&rig,row,rv(x,y,z),t);
}
void charge(void){emit31(&bus,&rig);coat40(&bus,&rig);}
void gold(void){fan193(&bus,&rig);gold12(&bus,&rig);}
void rain(float sx,float sy,float sz,float x,float y,float z,float ax,float ay,float az,float age,float delay,float life,int hit){
 rain43(&bus,&rig,rv(sx,sy,sz),rv(x,y,z),rv(ax,ay,az),age,delay,life,hit);
}
float wallFrame(float at){return elapsed27(at);}
float* laterGrades(float tick){takePost(post,post27,marks27,elapsed27(tick)-elapsed27(19.450756f));return post;}
float* outerCurve(void){return (float*)front26;}
float* sideData(void){return (float*)rig.lut;}


// The transport uses the actual rig layout. Save/restore the control lanes
// also used by the subsequent combat triggers. JS restores p[11..47].
_Static_assert(sizeof(ArcTrace56)==5*sizeof(float),"ArcTrace56 must occupy five words");
static float beamOldSerial,beamOldSurface,beamOldEcho;
static int beamOldCount;
void beamView(float x,float y,float z){rig.lens=rv(x,y,z);}
float beamLimb(float code,int k){return zeyeLimb(code,k);}
static ArcV eyeEdge[2];
const ArcV* beamEdges(int index){
 if(index<0||index>=bus.count||!isRibbon17(bus.rows+index))return 0;
 for(int end=0;end<=1;end++)
  eyeEdge[end]=edge17(bus.rows,bus.rows+bus.count-1,bus.rows+index,rig.lens,end);
 return eyeEdge;
}
float beamClock(int motion,float t){return motion==4?elapsed27(t):arcPhysical(motion,t);}
float beamPulse(int channel,float t){
 if(channel==0)return rcap(1.32f*at120(fs2,120,6,5,t));
 if(channel==1)return at120(bloomIn,25,1,0,t);
 return at120(bloomOut,47,1,0,t);
}
ArcTrace56* beamState(int history,int count,int surface,int echo){
 if(count<0){
  rig.serial=beamOldSerial;rig.trackCount=beamOldCount;
  rig.surface=beamOldSurface;rig.echo=beamOldEcho;
  return rig.track;
 }
 beamOldSerial=rig.serial;beamOldCount=rig.trackCount;
 beamOldSurface=rig.surface;beamOldEcho=rig.echo;
 rig.serial=(float)(history<0?0:(history>16?16:history));
 rig.trackCount=count>176?176:count;
 rig.surface=(float)(surface!=0);rig.echo=(float)(echo!=0);
 return rig.track;
}

void flyLine63(float x,float y,float z,float dx,float dy,float dz,float t){
 flyLine(&bus,&rig,rv(x,y,z),rv(dx,dy,dz),t);
}

void eyeResidualWeb88(float ax,float ay,float az,float bx,float by,float bz,float cx,float cy,float cz,float dx,float dy,float dz,int touch){
 eyeResidual88(&bus,&rig,rv(ax,ay,az),rv(bx,by,bz),rv(cx,cy,cz),rv(dx,dy,dz),touch);
}
