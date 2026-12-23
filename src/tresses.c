// The complete strands stay on the GPU. Simulate their authored guide curves in world space.
#include "fabric.c"
typedef struct {V local;float rest,group,damp,gravity,range,hold,bend;} Knot;
typedef struct {V x,velocity,goal,axis,previous,display;} Guide;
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
 const float h=elapsed/steps;
 // This state is checkpointed with the guide. Its former per-point
 // position history became unused when the integrator stopped deriving
 // velocity from projection corrections in 198.
 V basis[3],lastBasis[3];
 for(int i=0;i<3;i++){
  basis[i]=norm((V){head->m[4*i],head->m[4*i+1],head->m[4*i+2]});
  V *slot=&particles[count*16-3+i].previous;
  lastBasis[i]=reset?basis[i]:*slot;
  *slot=basis[i];
 }
 const float cosine=lo(1,hi(-1,.5f*(dot(basis[0],lastBasis[0])+dot(basis[1],lastBasis[1])+dot(basis[2],lastBasis[2])-1)));
 // Leave ordinary turning in world space. Across a pose cut, carry the
 // existing spring displacement and velocity into the new head frame.
 float inherit=unit((.9510565f-cosine)*1.444591f);
 inherit=inherit*inherit*(3-2*inherit);
 float peak=0;
 for(int s=0;s<count;s++){
  const Knot *k=src+s*16;
  Guide *p=particles+s*16;
  const int tail=k->group<2.5f;
  const float gravity=k->gravity*100.f;
  V gust=(V){(breeze*14+flutter*(s%5-2)*2.2f)*(tail?1:.54f),-gravity,(flutter*12+(s%7-3)*.6f)};
  const float damping=1/(1+(tail?10.1f:13.3f)*h+k->damp*27*h);
  float reach[16],freedom[16];
  V anchor[16],start[16];
  for(int i=0;i<16;i++){
   const float t=i/15.f;
   V goal=transform(head,k[i].local);
   anchor[i]=goal;
   if(!reset){
    const V offset=sub(p[i].x,p[i].goal),velocity=p[i].velocity;
    const V moved=add(add(sm(basis[0],dot(lastBasis[0],offset)),sm(basis[1],dot(lastBasis[1],offset))),sm(basis[2],dot(lastBasis[2],offset)));
    // Cache the old deflection in the current head frame. Regularize
    // extreme contact corrections relative to the moving head, never to
    // a stationary world-space point during fast attacks.
    anchor[i]=add(goal,moved);
    const V v=add(add(sm(basis[0],dot(lastBasis[0],velocity)),sm(basis[1],dot(lastBasis[1],velocity))),sm(basis[2],dot(lastBasis[2],velocity)));
    p[i].goal=lerp(p[i].goal,goal,inherit);
    p[i].x=add(p[i].goal,lerp(offset,moved,inherit));p[i].velocity=lerp(velocity,v,inherit);
   }
   if(reset||mag2(sub(goal,p[i].goal))>230400){
    anchor[i]=goal;p[i].x=goal;p[i].goal=goal;p[i].velocity=(V){0,0,0};
   }
   start[i]=p[i].goal;p[i].goal=goal;
   float loose=unit((t-.29f*k->range)/(1-.29f*k->range));
   freedom[i]=loose*loose*(2-loose);
   reach[i]=(tail?43.f:(k->group<3.5f?6.4f:11.5f))*freedom[i];
  }
  for(int b=0;b<steps;b++){
   V contact[16];
   for(int i=0;i<16;i++){
    Guide *q=p+i;
    q->axis=lerp(start[i],q->goal,(b+1.f)/steps);
    if(i<2||freedom[i]<=0){q->x=q->axis;continue;}
    float drag=1-(tail?.56f:.396f)*freedom[i];
    V carry=sm(sub(q->goal,start[i]),drag/steps);
    float recoil=(tail?69:131)+156*(1-freedom[i])+92*k->hold;
    V pull=add(sm(sub(q->axis,q->x),recoil),sm(gust,freedom[i]*(tail?.71f:.48f)));
    // Integrate forces only. Chain length, bending and collider constraints
    // correct the pose without creating a second impulse in the next step.
    q->velocity=add(sm(q->velocity,damping),sm(pull,h));
    q->x=add(q->x,add(sm(q->velocity,h),carry));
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
     // Keep the capsule and floor projections separate from motion. An
     // overlap in the authored pose must not launch the guide on each step.
     if(b==steps-1){
      const float budget=elapsed*(tail?530.f:345.f)*(.42f+.58f*freedom[i]);
      x=add(anchor[i],capped(sub(x,anchor[i]),budget));
     }
     V withoutContact=add(q->axis,capped(sub(x,q->axis),reach[i]));
     if(it==2)for(int j=0;j<shapes;j++){
      // Authored soft-body contacts keep any start offsets. The three
      // moving rigid contacts resolve full depth, including existing overlap.
      Capsule *ob=caps+j;
      if(j<17)x=repel(x,q->axis,ob);
      else x=repel(x,add(ob->a,(V){90,97,107}),ob);
     }
     // Deep moving overlaps can cross a capsule axis in one tick.
     // Spread the excess separation over time instead of snapping a tip
     // through the entire collider. Always keep the floor and root limits.
     if(b==steps-1&&it==2){
      const float burst=elapsed*(tail?650.f:420.f)*(.42f+.58f*freedom[i]);
      x=add(anchor[i],capped(sub(x,anchor[i]),burst));
     }
     x.y=hi(x.y,lo(floorY+.86f,q->axis.y));
     q->x=add(q->axis,capped(sub(x,q->axis),reach[i]));
     if(it==2)contact[i]=sub(q->x,withoutContact);
    }
   }
   for(int i=2;i<16;i++){
    Guide *q=p+i;
    const V normal=contact[i];
    V velocity=q->velocity;
    const float normal2=mag2(normal);
    if(normal2>1.e-8f)velocity=sub(velocity,sm(normal,lo(0,dot(velocity,normal))/normal2));
    q->velocity=capped(velocity,tail?640:400);
   }
  }
  // Filter sub-frame contact chatter in head space. This has no feedback
  // into dynamics. Bound the lag by the freedom of each guide segment.
  float z=elapsed/.020f;
  float lag=reset?0.f:1.f/(1.f+z+.5f*z*z+.166667f*z*z*z);
  for(int i=0;i<16;i++){
   V raw=rot(inverse,sub(p[i].x,p[i].goal));
   p[i].display=add(raw,capped(sm(sub(p[i].display,raw),lag),.16f*reach[i]));
  }
  for(int i=0;i<16;i++){
   Texel *o=out+32*s+i;
   V offset=p[i].display;
   peak=hi(peak,mag2(offset));o->offset=offset;o->length=0;
   int left=i>0?i-1:0,right=i<15?i+1:15;
   V actual=norm(sub(add(k[right].local,p[right].display),add(k[left].local,p[left].display)));
   V straight=norm(sub(k[right].local,k[left].local));
   o[16].offset=sub(actual,straight);o[16].length=0;
  }
 }
 return __builtin_sqrtf(peak);
}
