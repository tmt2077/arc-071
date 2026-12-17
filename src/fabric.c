// Kinematic goals are evaluated in world space, using every source skin weight.
// A fixed-step constraint solve produces local-space deltas for depth and color.
typedef struct {float x,y,z;} V;
typedef struct {float m[16];} Mat;
typedef struct {V p;float inv,reach,n;float w[12];} Vertex;
typedef struct {float a,b,rest,stiffness;} Link;
typedef struct {float a,b,c;} Face;
typedef struct {float id;V a,b;float r0,r1;} Shape;
typedef struct {float a,b,c;V weights;float d,mix;} Bind;
typedef struct {V goal,old,x,prev,velocity,axis,normal,skinned;} Point;
typedef struct {V a,d;float l2,r,dr;V lo,hi;} Capsule;
typedef struct {V position,normal;} Delta;
typedef struct {float n,links,faces,shapes,binds,gravity,damping,orientation,hz,tether;} Header;
static inline float lo(float a,float b){return a<b?a:b;}
static inline float hi(float a,float b){return a>b?a:b;}
static inline float unit(float a){return lo(1,hi(a,0));}
static inline V add(V a,V b){return (V){a.x+b.x,a.y+b.y,a.z+b.z};}
static inline V sub(V a,V b){return (V){a.x-b.x,a.y-b.y,a.z-b.z};}
static inline V sm(V a,float w){return (V){a.x*w,a.y*w,a.z*w};}
static inline V lerp(V a,V b,float w){return add(a,sm(sub(b,a),w));}
static inline V mix3(V a,V b,V c,V w){return add(add(sm(a,w.x),sm(b,w.y)),sm(c,w.z));}
static inline float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static inline float mag2(V a){return dot(a,a);}
static inline V cross(V a,V b){return (V){a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
static inline V norm(V a){return sm(a,1/__builtin_sqrtf(hi(1e-9f,mag2(a))));}
static inline V capped(V a,float r){
 float l=mag2(a);
 return l>r*r?sm(a,r/__builtin_sqrtf(l)):a;
}
static inline V rot(const Mat *m,V a){
 const float *p=m->m;
 return (V){a.x*p[0]+a.y*p[4]+a.z*p[8],a.x*p[1]+a.y*p[5]+a.z*p[9],a.x*p[2]+a.y*p[6]+a.z*p[10]};
}
static inline V transform(const Mat *m,V a){
 return add(rot(m,a),(V){m->m[12],m->m[13],m->m[14]});
}
static inline V repel(V x,V goal,Capsule *c){
 if(x.x<c->lo.x||x.y<c->lo.y||x.z<c->lo.z||x.x>c->hi.x||x.y>c->hi.y||x.z>c->hi.z)return x;
 float t=unit(dot(sub(x,c->a),c->d)*c->l2);
 V middle=add(c->a,sm(c->d,t)),r=sub(x,middle);
 float radius=c->r+t*c->dr,l=mag2(r);
 if(l>=radius*radius||l<1e-7f)return x;
 // Do not increase a pre-existing intersection in the authored pose.
 float a=unit(dot(sub(goal,c->a),c->d)*c->l2);
 V base=sub(sub(goal,c->a),sm(c->d,a));
 float limit=lo(radius,__builtin_sqrtf(mag2(base)));
 if(limit*limit<=l)return x;
 return add(middle,sm(r,limit/__builtin_sqrtf(l)));
}
float advance(const Mat *skin,const Mat *pose,const Mat *inv,const Header *h,Point *p,Delta *out,float dt,float wind,float floor,float scale,int reset){
 const int n=(int)h->n,links=(int)h->links,faces=(int)h->faces,shapes=(int)h->shapes,binds=(int)h->binds;
 const Vertex *verts=(const Vertex*)(h+1);
 const Link *edges=(const Link*)(verts+n);
 const Face *tris=(const Face*)(edges+links);
 const Shape *bounds=(const Shape*)(tris+faces);
 const Bind *mapping=(const Bind*)(bounds+shapes);
 Capsule caps[20];
 if(shapes>20||dt<=0)return 0;
 for(int j=0;j<shapes;j++){
  const Shape *s=bounds+j;
  const Mat *m=pose+(int)s->id;
  Capsule *c=caps+j;
  V a=transform(m,s->a),b=transform(m,s->b);
  c->a=a;c->d=sub(b,a);c->r=s->r0*scale+.8f;c->dr=(s->r1-s->r0)*scale;
  c->l2=1/hi(mag2(c->d),1e-6f);
  float r=hi(c->r,c->r+c->dr);
  c->lo=(V){lo(a.x,b.x)-r,lo(a.y,b.y)-r,lo(a.z,b.z)-r};
  c->hi=(V){hi(a.x,b.x)+r,hi(a.y,b.y)+r,hi(a.z,b.z)+r};
 }
 for(int i=0;i<n;i++){
  const Vertex *v=verts+i;
  V g={0,0,0};
  for(int j=0;j<(int)v->n;j++)g=add(g,sm(transform(skin+(int)v->w[2*j],v->p),v->w[2*j+1]));
  Point *q=p+i;
  if(reset||mag2(sub(g,q->goal))>490000){
   q->goal=q->x=g;q->velocity=(V){0,0,0};
  }
  q->old=q->goal;q->goal=g;
  q->normal=q->skinned=(V){0,0,0};
 }
 float elapsed=lo(dt,.04167f);
 int steps=(int)hi(1,lo(5,__builtin_ceilf(elapsed*lo(h->hz,180.f)-.001f)));
 float step=elapsed/steps,damper=1/(1+(5+18*h->damping)*step);
 V accel={wind*78.f,-980*h->gravity,wind*32.f};
 float spring=unit((185.f+49.f*h->gravity)*step*step);
 for(int substep=0;substep<steps;substep++){
  for(int i=0;i<n;i++){
   Point *q=p+i;
   q->axis=lerp(q->old,q->goal,(substep+1.f)/steps);
   q->prev=q->x;
   if(verts[i].inv<=0||verts[i].reach<=0){q->x=q->axis;continue;}
   V follow=sm(sub(q->goal,q->old),.56f/steps);
   V stepX=add(add(sm(q->velocity,step*damper),follow),sm(accel,step*step));
   q->x=lerp(add(q->x,stepX),q->axis,spring);
  }
  for(int iteration=0;iteration<3;iteration++){
   for(int j=0;j<links;j++){
    const Link *e=edges+j;
    int i=(int)e->a,k=(int)e->b;
    float a=verts[i].inv,b=verts[k].inv;
    V delta=sub(p[k].x,p[i].x);
    float d=__builtin_sqrtf(hi(1e-8f,mag2(delta)));
    float d0=e->rest*scale;
    V corr=sm(delta,(1-d0/d)*e->stiffness/hi(1e-6f,a+b));
    p[i].x=add(p[i].x,sm(corr,a));p[k].x=sub(p[k].x,sm(corr,b));
   }
   for(int i=0;i<n;i++){
    Point *q=p+i;
    if(verts[i].inv<=0||verts[i].reach<=0){q->x=q->axis;continue;}
    V x=q->x;
    if(iteration==2)for(int j=0;j<shapes;j++)x=repel(x,q->axis,caps+j);
    x.y=hi(x.y,lo(floor+1.4f,q->axis.y));
    float maxReach=scale*verts[i].reach;
    q->x=add(q->axis,capped(sub(x,q->axis),maxReach));
   }
  }
  for(int i=0;i<n;i++){
   Point *q=p+i;
   V follow=sm(sub(q->goal,q->old),.56f/steps);
   q->velocity=capped(sm(sub(sub(q->x,q->prev),follow),1/step),910.f);
  }
 }
 for(int j=0;j<faces;j++){
  Point *a=p+(int)tris[j].a,*b=p+(int)tris[j].b,*c=p+(int)tris[j].c;
  V nn=cross(sub(b->x,a->x),sub(c->x,a->x));
  V ss=cross(sub(b->goal,a->goal),sub(c->goal,a->goal));
  a->normal=add(a->normal,nn);b->normal=add(b->normal,nn);c->normal=add(c->normal,nn);
  a->skinned=add(a->skinned,ss);b->skinned=add(b->skinned,ss);c->skinned=add(c->skinned,ss);
 }
 for(int i=0;i<n;i++){
  Point *q=p+i;
  q->normal=sm(norm(q->normal),-h->orientation);
  q->skinned=sm(norm(q->skinned),-h->orientation);
  q->x=sub(q->x,q->goal);
 }
 float peak=0;
 for(int j=0;j<binds;j++){
  const Bind *m=mapping+j;
  const Point *a=p+(int)m->a,*b=p+(int)m->b,*c=p+(int)m->c;
  V move=mix3(a->x,b->x,c->x,m->weights);
  V normal=norm(mix3(a->normal,b->normal,c->normal,m->weights));
  V before=norm(mix3(a->skinned,b->skinned,c->skinned,m->weights));
  V shift=capped(sub(normal,before),1.32f);
  move=sub(move,sm(shift,m->d*scale));
  out[j].position=sm(rot(inv,move),m->mix);
  out[j].normal=sm(rot(inv,shift),scale*m->mix*.75f);
  peak=hi(peak,mag2(out[j].position));
 }
 for(int i=0;i<n;i++)p[i].x=add(p[i].x,p[i].goal);
 return __builtin_sqrtf(peak);
}

#include "lining.h"
static void clothFrame(const Mat *inv,const Point *p,FP *body,int n){
 for(int i=0;i<n;++i){
  V a=transform(inv,p[i].x);
  body[i]=fp(a.x,a.y,a.z);
 }
}
static inline V fvec(FP a){return (V){a.x,a.y,a.z};}
static void newFold(const Mat *inv,const Header *h,const Point *points,FP *body,FP *diff,Delta *out){
 int n=(int)h->n;
 const Vertex *verts=(const Vertex*)(h+1);
 const Link *edges=(const Link*)(verts+n);
 const Face *tris=(const Face*)(edges+(int)h->links);
 const Shape *bounds=(const Shape*)(tris+(int)h->faces);
 const Bind *mapping=(const Bind*)(bounds+(int)h->shapes);
 // The layer solve must share the motion constraint with the Verlet solve.
 // Corrections are measured from this step's skinned goal, not a second
 // unconstrained motion relative to the already displaced cloth. Reserve
 // only the two thickness margins and a little room for the lift at the knee.
 for(int i=0;i<n;i++){
  if(verts[i].inv<=0.f||verts[i].reach<=0.f){diff[i]=fp(0.f,0.f,0.f);continue;}
  V old=rot(inv,sub(points[i].x,points[i].goal));
  V delta=add(old,fvec(diff[i]));
  float pad=13.f*unit(verts[i].reach*.08f);
  V correction=sub(capped(delta,verts[i].reach+pad),old);
  diff[i]=fp(correction.x,correction.y,correction.z);
 }
 V nn[FoldCount];
 for(int i=0;i<n;i++){nn[i]=(V){0,0,0};body[i]=fsum(body[i],diff[i]);}
 for(int j=0;j<(int)h->faces;j++){
  int a=(int)tris[j].a,b=(int)tris[j].b,c=(int)tris[j].c;
  V delta=fvec(fcross(fsub(body[b],body[a]),fsub(body[c],body[a])));
  nn[a]=add(nn[a],delta);nn[b]=add(nn[b],delta);nn[c]=add(nn[c],delta);
 }
 for(int i=0;i<n;i++)nn[i]=sm(norm(nn[i]),h->orientation);
 for(int j=0;j<(int)h->binds;j++){
  const Bind *m=mapping+j;
  int a=(int)m->a,b=(int)m->b,c=(int)m->c;
  V off=mix3(fvec(diff[a]),fvec(diff[b]),fvec(diff[c]),m->weights);
  V before=rot(inv,norm(mix3(points[a].normal,points[b].normal,points[c].normal,m->weights)));
  V shift=capped(sub(norm(mix3(nn[a],nn[b],nn[c],m->weights)),before),1.19f);
  out[j].position=add(out[j].position,sm(sub(off,sm(shift,m->d)),m->mix));
  out[j].normal=add(out[j].normal,sm(shift,.75f*m->mix));
 }
}
void couple(const Mat *inv,const float *guide,const Header *h1,const Point *p1,Delta *o1,const Header *h2,const Point *p2,Delta *o2,const Point *p3,const Point *p4){
 FP a[FoldCount],b[FoldFront],c[FoldRight],d[FoldLeft],da[FoldCount],db[FoldFront];
 clothFrame(inv,p1,a,FoldCount);clothFrame(inv,p2,b,FoldFront);
 clothFrame(inv,p3,c,FoldRight);clothFrame(inv,p4,d,FoldLeft);
 drapeLayers(guide,a,b,c,d,da,db);
 newFold(inv,h1,p1,a,da,o1);newFold(inv,h2,p2,b,db,o2);
}
