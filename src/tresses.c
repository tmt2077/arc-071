// The complete strands stay on the GPU. Simulate their authored guide curves in world space.
#include "fabric.c"
typedef struct {V local;float rest,group,damp,gravity,range,hold,bend;} Knot;
typedef struct {V x,velocity,goal,axis,previous,last;} Guide;
typedef struct {float id;V left,right;float r;} Body;
typedef struct {V offset;float length;} Texel;
float sweep(const Knot *src,const Body *body,const Mat *pose,const Mat *head,const Mat *inverse,Guide *particles,Texel *out,int count,int shapes,float dt,float breeze,float flutter,float floorY,int reset){
 if(count<1||count>256||shapes<0||shapes>20)return -1;
 Capsule caps[20];
 for(int j=0;j<shapes;j++){
  const Mat *m=pose+(int)body[j].id;
  V a=transform(m,body[j].left),b=transform(m,body[j].right);
  Capsule *c=caps+j;float r=body[j].r+.95f;
  c->a=a;c->d=sub(b,a);c->l2=1/hi(1.e-7f,mag2(c->d));c->r=r;c->dr=0;
  c->lo=(V){lo(a.x,b.x)-r,lo(a.y,b.y)-r,lo(a.z,b.z)-r};
  c->hi=(V){hi(a.x,b.x)+r,hi(a.y,b.y)+r,hi(a.z,b.z)+r};
 }
 const float elapsed=lo(.048f,hi(.001f,dt));
 const int steps=(int)hi(1,lo(6,__builtin_ceilf(elapsed*114.f-.015f)));
 const float h=elapsed/steps,h2=h*h;
 float peak=0;
 for(int s=0;s<count;s++){
  const Knot *k=src+s*16;
  Guide *p=particles+s*16;
  const int tail=k->group<2.5f;
  const float gravity=k->gravity*100.f;
  V gust=(V){(breeze*14+flutter*(s%5-2)*2.2f)*(tail?1:.54f),-gravity,(flutter*12+(s%7-3)*.6f)};
  const float damping=1/(1+(tail?10.1f:13.3f)*h+k->damp*27*h);
  float reach[16],freedom[16];
  for(int i=0;i<16;i++){
   const float t=i/15.f;
   V goal=transform(head,k[i].local);
   if(reset||mag2(sub(goal,p[i].goal))>230400){
    p[i].x=goal;p[i].goal=goal;p[i].velocity=(V){0,0,0};
   }
   p[i].last=p[i].goal;p[i].goal=goal;
   float loose=unit((t-.29f*k->range)/(1-.29f*k->range));
   freedom[i]=loose*loose*(2-loose);
   reach[i]=(tail?43.f:(k->group<3.5f?6.4f:11.5f))*freedom[i];
  }
  for(int b=0;b<steps;b++){
   for(int i=0;i<16;i++){
    Guide *q=p+i;
    q->axis=lerp(q->last,q->goal,(b+1.f)/steps);
    q->previous=q->x;
    if(i<2||freedom[i]<=0){q->x=q->axis;continue;}
    float drag=1-(tail?.56f:.396f)*freedom[i];
    V carry=sm(sub(q->goal,q->last),drag/steps);
    float recoil=(tail?69:131)+156*(1-freedom[i])+92*k->hold;
    V pull=add(sm(sub(q->axis,q->x),recoil),sm(gust,freedom[i]*(tail?.71f:.48f)));
    q->x=add(q->x,add(add(sm(q->velocity,h*damping),carry),sm(pull,h2)));
   }
   for(int it=0;it<3;it++){
    for(int a=2;a<16;a++){
     int i=it==1?17-a:a;
     Guide *q=p+i,*r=q-1;
     V delta=sub(q->x,r->x);
     float d=__builtin_sqrtf(hi(1.e-7f,mag2(delta)));
     V fix=sm(delta,1.f-k[i].rest/d);
     float pull=i==2?1.f:.61f;
     q->x=sub(q->x,sm(fix,pull));
     r->x=add(r->x,sm(fix,1-pull));
     V rest=sub(q->axis,r->axis);
     V turn=sub(sub(q->x,r->x),rest);
     float tilt=(.087f-.061f*freedom[i])*k[i].bend;
     q->x=sub(q->x,sm(turn,tilt));
    }
    for(int i=2;i<16;i++){
     Guide *q=p+i;
     V x=q->x;
     if(it==2)for(int j=0;j<shapes;j++){
      // Authored soft-body contacts keep any start offsets. The three
      // moving rigid contacts resolve full depth, including existing overlap.
      Capsule *ob=caps+j;
      if(j<17)x=repel(x,q->axis,ob);
      else x=repel(x,add(ob->a,(V){90,97,107}),ob);
     }
     x.y=hi(x.y,lo(floorY+.86f,q->axis.y));
     q->x=add(q->axis,capped(sub(x,q->axis),reach[i]));
    }
   }
   for(int i=2;i<16;i++){
    Guide *q=p+i;float drag=1-(tail?.56f:.396f)*freedom[i];
    V carry=sm(sub(q->goal,q->last),drag/steps);
    q->velocity=capped(sm(sub(sub(q->x,q->previous),carry),1/h),tail?640:400);
   }
  }
  for(int i=0;i<16;i++){
   Texel *o=out+32*s+i;
   V offset=rot(inverse,sub(p[i].x,p[i].goal));
   peak=hi(peak,mag2(offset));o->offset=offset;o->length=0;
   int left=i>0?i-1:0,right=i<15?i+1:15;
   V actual=norm(rot(inverse,sub(p[right].x,p[left].x)));
   V straight=norm(sub(k[right].local,k[left].local));
   o[16].offset=sub(actual,straight);o[16].length=0;
  }
 }
 return __builtin_sqrtf(peak);
}
