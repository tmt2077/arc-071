#include "arcs.h"
static ArcRig rig;
static ArcMark rows[6144];
static ArcBus bus;
static float post[6];
static const float* keys[9];
static int lens[9];
static const float* grading;
void colorTable(int k,const float* ptr,int n){if(k<9){keys[k]=ptr;lens[k]=n;}else grading=ptr;}
ArcV* stage(float now,float tick,float motion,float foreign){
 rig.now=now;rig.clock=tick;rig.motion=motion;rig.foreign=foreign;
 bus.rows=rows;bus.count=0;bus.maxRows=6144;bus.clipped=0;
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
