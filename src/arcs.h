// Shared in-game emission logic. Coordinates are centimetres, +X the forward axis.
// Commands only affect draw calls. A delayed trail never owns a damage volume.
typedef struct {float x,y,z;} ArcV;
typedef struct {float kind;ArcV p,q,size;float spin;ArcV tint;float alpha,end,life;} ArcMark;
typedef struct {
 ArcV p[20]; // origin, heading, target, floor, hands, eye, head, grips, focus and pins
 ArcV lut[9];
 float opacity[9];
 float now,clock,motion,foreign,serial,seed;
} ArcRig;
typedef struct {ArcMark* rows;int count,maxRows,clipped;const float* crack;} ArcBus;
static inline float rlo(float a,float b){return a<b?a:b;}
static inline float rhi(float a,float b){return a>b?a:b;}
static inline float rcap(float a){return rlo(1.f,rhi(0.f,a));}
static inline float rcut(float t,float a,float b){float f=rcap((t-a)/(b-a));return f*f*(3.f-2.f*f);}
static inline float rspan(float t,float in0,float in1,float out0,float out1){return rcut(t,in0,in1)*(1.f-rcut(t,out0,out1));}
static inline float rrt(float x){
#ifdef __cplusplus
 return FMath::Sqrt(x);
#else
 return __builtin_sqrtf(x);
#endif
}
static inline float rfrac(float t){int k=(int)t;return t-k+((float)k>t?1.f:0.f);}
static inline float rsin(float t){
 const float r=(rfrac(t*.15915494309f+.5f)-.5f)*6.28318530718f;
 const float x=(r>1.57079633f?3.14159265f-r:r< -1.57079633f?-3.14159265f-r:r);
 const float a=x*x;
 return x*(1.f+a*(-.166666552f+a*(.00833216f+a*(-.00019515f+a*.000002592f))));
}
static inline float rcos(float t){return rsin(t+1.57079632679f);}
static inline float rnoise(int i){
 unsigned a=(unsigned)i*0x9E3779B9u+0xB5297A4Du;
 a^=a>>16;a*=0x68E31DA4u;a^=a>>13;
 return (float)(a&65535u)/65536.f;
}
static inline ArcV rv(float x,float y,float z){ArcV q={x,y,z};return q;}
static inline ArcV ru(float a){return rv(a,a,a);}
static inline ArcV ra(ArcV a,ArcV b){return rv(a.x+b.x,a.y+b.y,a.z+b.z);}
static inline ArcV rd(ArcV a,ArcV b){return rv(a.x-b.x,a.y-b.y,a.z-b.z);}
static inline ArcV rm(ArcV a,float f){return rv(a.x*f,a.y*f,a.z*f);}
static inline ArcV rstep(ArcV p,ArcV d,float f){return ra(p,rm(d,f));}
static inline ArcV rlerp(ArcV a,ArcV b,float f){return rstep(a,rd(b,a),f);}
static inline ArcV rz(ArcV p,float u){p.z+=u;return p;}
static inline ArcV rcross(ArcV a,ArcV b){return rv(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
static inline float rdot(ArcV a,ArcV b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static inline float rlen(ArcV a){return rrt(rdot(a,a));}
static inline ArcV rn(ArcV a){return rm(a,1.f/rhi(1.e-5f,rlen(a)));}
static inline ArcV raxis(float q){return rv(rcos(q),rsin(q),0.f);}
static inline ArcV rot2(ArcV a,ArcV b,float th){return ra(rm(a,rcos(th)),rm(b,rsin(th)));}
static inline ArcV rflank(ArcV facing){return rn(rv(-facing.y,facing.x,0.f));}
static inline ArcV hue(ArcV rgb){return rm(rgb,1.f/rhi(1.f,rhi(rgb.x,rhi(rgb.y,rgb.z))));}
static const ArcV bright={1.f,.962f,.819f},bone={1.f,.696f,.282f},copper={1.f,.235f,.029f};
static const ArcV winter={.33f,.663f,1.f},azure={.571f,.82f,1.f},ruby={1.f,.013f,.009f};
static const ArcV vZ={0.f,0.f,1.f},vX={1.f,0.f,0.f};

// Follow animated bones, including the lean in the last standing and aerial
// casts. Never substitute the movement capsule or the actor origin for the head.
typedef struct {ArcV c[4];int tested,objects,lines,missed,discharged,ranked;} ArcSpace;
static inline void sampleHead(ArcSpace* s,ArcV head,ArcV nub,ArcV neck,ArcV chest){
 s->c[0]=rlerp(head,nub,.541f);
 s->c[1]=rlerp(head,nub,.184f);
 s->c[2]=rlerp(neck,head,.38f);
 s->c[3]=rlerp(neck,chest,.181f);
 s->tested=0;s->objects=0;s->lines=0;s->missed=0;s->discharged=0;s->ranked=0;
}
static inline int intersectsFace(const ArcSpace* s,ArcV a,ArcV b,float pad,float* first,float* last){
 ArcV path=rd(b,a),h=rd(s->c[0],a);
 const float frame=rdot(path,path);
 float size=rhi(60.f+pad,0.f);
 if(rdot(h,h)>2.f*(frame+size*size))return 0;
 float inv=1.f/rhi(.000001f,frame);
 int any=0;
 for(int k=0;k<4;k++){
  float r=(k==0?23.f:k==1?20.8f:k==2?16.2f:18.6f)+pad;
  ArcV dif=rd(s->c[k],a);
  float f=rdot(dif,path)*inv;
  ArcV nearest=rstep(dif,path,-rcap(f));
  if(rdot(nearest,nearest)>=r*r)continue;
  ArcV delta=rstep(dif,path,-f);
  float reach=rrt(rhi(.000001f,r*r-rdot(delta,delta))*inv);
  *first=rlo(*first,rcap(f-reach));
  *last=rhi(*last,rcap(f+reach));
  any=1;
 }
 return any;
}
static inline int blocksSword(ArcSpace* s,ArcV origin,ArcV direction,float unit){
 ArcV p=rstep(origin,direction,-152.f),q=rstep(origin,direction,141.f);
 float a=1.f,b=0.f;
 ++s->tested;
 return intersectsFace(s,p,q,13.f*unit+.5f,&a,&b);
}
static void protectHead(ArcBus* b,ArcSpace* s){
 if(!b->count)return;
 int end=b->count;
 for(int i=0;i<end;i++){
  ArcMark* m=b->rows+i;
  if(m->kind==26.f){
   ArcV axis=rm(m->q,m->size.x);
   if(blocksSword(s,m->p,axis,m->size.x)){
    // Hide only the part of the weapon that has not left the body yet.
    // The tip follows the same world path and all hit testing remains unchanged.
    ArcV base=rstep(m->p,axis,-152.f),point=rstep(m->p,axis,141.f);
    float left=1.f,right=0.f;
    intersectsFace(s,base,point,14.f*m->size.x+1.6f,&left,&right);
    ++s->objects;
    if(right>.96f){m->kind=-1.f;continue;}
    m->size=rm(m->size,1.f-right);
    m->p=rstep(point,m->q,-141.f*m->size.x);
    if(blocksSword(s,m->p,rm(m->q,m->size.x),m->size.x)){++s->missed;m->kind=-1.f;}
   }
  }else if(m->kind>=60.f){
   ++s->tested;
   float left=1.f,right=0.f;
   float visible=rhi(m->size.x,m->size.y);
   int type=(int)m->kind-60;
   float pad=type==41?rlo(13.f,visible*.154f):rlo(16.f,visible*(type==3?.8f:.275f));
   if(!intersectsFace(s,m->p,m->q,pad+1.2f,&left,&right))continue;
   ++s->lines;
   ArcMark old=*m;
   float reach=rlen(rd(old.q,old.p));
   int keep=0;
   for(int side=0;side<2;side++){
    float u=side?right:0.f,v=side?1.f:left;
    if(reach*(v-u)<1.1f)continue;
    ArcMark segment=old;
    segment.p=rlerp(old.p,old.q,u);segment.q=rlerp(old.p,old.q,v);
    if(side){segment.alpha=0.f;segment.size.x=.07f*old.size.x;}
    else{segment.end=0.f;segment.size.y=.07f*old.size.y;}
    float lo=1.f,hi=0.f;
    if(intersectsFace(s,segment.p,segment.q,pad,&lo,&hi)){++s->missed;continue;}
    if(!keep)*m=segment;
    else if(b->count<b->maxRows)b->rows[b->count++]=segment;else ++b->clipped;
    ++keep;
   }
   if(!keep)m->kind=-1.f;
  }
 }
 for(int i=b->count-1;i>=0;i--)if(b->rows[i].kind<0.f){--b->count;b->rows[i]=b->rows[b->count];}
}

static inline void recordMark(ArcBus* b,int kind,ArcV p,ArcV q,ArcV scale,float spin,ArcV tint,float weight,float end,float life){
 if(weight<.002f&&end<.002f)return;
 if(b->count>=b->maxRows){b->clipped++;return;}
 ArcMark* d=b->rows+(b->count++);
 d->kind=(float)kind;d->p=p;d->q=q;d->size=scale;d->spin=spin;d->tint=tint;d->alpha=weight;d->end=end;d->life=life;
}
static inline void flareAt(ArcBus* b,int mat,ArcV p,float sx,float sy,float spin,ArcV color,float intensity,float life){
 recordMark(b,30+mat,p,vZ,rv(sx,sy,1),spin,color,intensity,intensity,life);
}
static inline void stripe(ArcBus* b,int mat,ArcV aa,ArcV bb,float radiusA,float radiusB,ArcV col,float a,float z,float tick){
 recordMark(b,60+mat,aa,bb,rv(radiusA,radiusB,0.f),0.f,col,a,z,tick);
}
static inline void piece(ArcBus* b,int i,ArcV p,ArcV axis,ArcV size,float roll,ArcV color,float amp,float life){
 if(rdot(axis,axis)<.85f||size.x<.00001f||size.y<.00001f||size.z<.00001f)return;
 recordMark(b,i,p,axis,size,roll,color,amp,amp,life);
}
static inline void sparkTip(ArcBus* b,ArcV p,ArcV tint,float r,float alpha,float spin){
 flareAt(b,10,p,29*r,25*r,spin,tint,.94f*alpha,0.f);
 flareAt(b,0,p,75*r,9*r,spin*.036f,tint,.84f*alpha,0.f);
}
static void coronaEdge(ArcBus* b,ArcV p,ArcV aim,float scale,float spin,ArcV tint,float alpha,int rim){
 if(scale<.045f||alpha<.018f)return;
 piece(b,26,p,aim,ru(scale),spin,tint,alpha,0.f);
 ArcV point=rstep(p,aim,139.f*scale),hilt=rstep(p,aim,-82.f*scale);
 stripe(b,3,point,hilt,.73f*scale,1.13f*scale,tint,.91f*alpha,.16f*alpha,0.f);
 stripe(b,11,hilt,point,14.f*scale,6.1f*scale,tint,.39f*alpha,alpha,0.f);
 if(rim)sparkTip(b,point,tint,scale*(rim>1?1.4f:.68f),alpha,spin);
}
// Use source strip meshes, with nonuniform scale along the original longitudinal axis.
// Segment endpoints are protected so branch arcs cannot join through the caster's head.
static void forkLine(ArcBus* b,int k,ArcV from,ArcV to,float bend,float spin,ArcV tint,float alpha,float f){
 ArcV delta=rd(to,from);float d=rlen(delta);
 if(d<2.f)return;
 float base=(k==0?538.f:k==1?595.7f:k==3?816.f:k==4?379.4f:k==6?244.2f:387.1f);
 ArcV s=rv(d/base,bend,bend);
 if(k==0)s=rv(bend,bend,d/base);
 if(k==1)from=rlerp(from,to,.4915f);
 piece(b,k,from,rn(delta),s,spin,tint,alpha,f);
}
static void sparksFan(ArcBus* b,ArcV p,ArcV axis,ArcV color,float age,float scale,float light,int seed,int amount){
 if(light<.002f)return;
 for(int j=0;j<amount;j++){
  int k=17*j+seed;
  float th=6.2831853f*rnoise(k),phase=rnoise(k+1);
  float life=rcap((age-.12f*phase)/(.54f+.45f*rnoise(k+2)));
  if(life<=0.f||life>=1.f)continue;
  float span=scale*(.46f+.89f*rnoise(k+3)),len=span*life*(1.25f-.28f*life);
  ArcV dir=rn(ra(rz(raxis(th),-.27f+1.79f*rnoise(k+4)),rm(axis,.69f)));
  ArcV tip=rz(rstep(p,dir,len),-span*.57f*life*life);
  ArcV prev=rz(rstep(tip,dir,-span*(.029f+.14f*phase)*(1.f-.82f*life)),span*.087f*life);
  float w=light*(1.f-life);
  stripe(b,3,prev,tip,.04f,.4f+1.08f*phase,color,0.f,w,0.f);
  if(j%3==0)flareAt(b,10,tip,7.f,5.f,th,color,.51f*w,0.f);
 }
}
static void shockRing(ArcBus* b,ArcV p,float r,float w,ArcV tint,float weight,float f){
 if(weight<.008f||r<6.f)return;
 // A pressure front separates into uneven veins and fades away from each crest.
 ArcV prev=p;
 float last=0.f;
 for(int i=0;i<=64;i++){
  const float a=6.28318531f*((float)i/64.f);
  const float l=rsin(a*7.f+.38f)+.52f*rcos(a*15.f-1.f)+.21f*rsin(a*21.f+f*1.4f);
  const float env=(.07f+.93f*rcut(l,-.35f,.77f))*(.8f+.2f*rcos(a*6.f+2.3f*f));
  ArcV next=rz(rstep(p,raxis(a),r*(.966f+.036f*l)),w*(.26f*l-.23f));
  if(i>0){
   stripe(b,11,prev,next,9.f*last,8.f*env,tint,.53f*weight*last,.52f*weight*env,0.f);
   stripe(b,3,prev,next,1.1f*last,1.1f*env,tint,.53f*weight*last,.54f*weight*env,0.f);
  }
  prev=next;last=env;
 }
}
static inline ArcV eyeOutside(const ArcRig* rig){
 const ArcV head=rig->p[7],eye=rig->p[6],dir=rn(rd(eye,head));
 return rstep(rstep(eye,dir,2.35f),rig->p[15],4.1f);
}

static void gatherSwords(ArcBus* b,const ArcRig* r,float age,float f){
 float t=r->clock,spin=age*3.47f;
 float amount=rspan(t,5.907f,6.45f,7.8f,8.42f);
 if(amount<.003f)return;
 ArcV p=r->p[11],to=r->p[2],dir=rn(rd(to,p));
 ArcV tint=rlerp(hue(r->lut[4]),ruby,rcut(t,6.28f,6.91f));
 piece(b,20,p,dir,ru(3.9f*amount),-spin,tint,amount*.63f,f);
 sparkTip(b,p,tint,3.4f*amount,amount,0.f);
}

// Leader and branches share the source electrical strip masks. Keep each
// discharge rooted in the animated socket or the actual surface collision.
// A continuous leader follows the authored crack. The path remains in place
// between step and return strokes; only its thin lateral offshoots die early.
static inline float chargeFlash(float t){
 if(t<0.f)return 0.f;
 float a=rspan(t,-.006f,.018f,.031f,.107f);
 float b=rspan(t,.065f,.084f,.099f,.19f);
 float c=rspan(t,.156f,.169f,.191f,.294f);
 return rlo(1.f,.11f+.89f*a+.57f*b+.24f*c);
}
static void leader(ArcBus* b,ArcV from,ArcV to,ArcV color,float age,float energy,float weight,int seed,int flat,int order){
 const ArcV path=rd(to,from);
 const float length=rlen(path);
 if(energy<.028f||length<13.f||weight<.076f||age<-.002f)return;
 ArcV axis=rn(path),x=rflank(axis);
 if(rdot(x,x)<.8f)x=vX;
 ArcV y=rn(rcross(axis,x));
 const float dir=rnoise(seed*107+9)>.5f?1.f:-1.f;
 const float offset=flat?0.f:6.283f*rnoise(seed*141+73);
 const ArcV a=rot2(x,y,offset),d=rot2(y,rm(x,-1.f),offset);
 const int flip=rnoise(seed*137+87)<.5f;
 const int count=order==2?(length>=1400.f?50:37):order==1?16:7;
 const float jitter=.86f+.39f*rnoise(seed*89+71);
 const float tFront=rcap(age/(.009f+length*.000013f));
 const float burn=chargeFlash(age);
 const float alpha=energy*(.84f+.16f*rnoise(seed+74))*(.16f+.84f*burn);
 const int noiseSeed=seed*117+34;
 ArcV prev=from;
 float old=weight,lastA=alpha;
 int twig=0;
 for(int j=1;j<=count;j++){
  float f=((float)j+.44f*(rnoise(noiseSeed+3*j)-.5f))/(float)count;
  f=j==count?1.f:rlo(tFront,f);
  int id=(int)(128.f*f+.5f);
  const float* k=b->crack+4*(flip?(128-id):id);
  const float* k2=b->crack+4*((seed*11+id*3)&127);
  float scale=length*jitter;
  float arc=4.f*f*(1.f-f);
  float tipFade=1.f-rcut(f,.71f,1.06f)*(order==2?.72f:.99f);
  ArcV point=rlerp(from,to,f);
  float dx=scale*dir*(k[0]*(order==2?1.62f:2.14f)+(.046f*(k2[2]-.5f)+.023f*(rnoise(noiseSeed+j*37)-.5f))*arc);
  float dy=scale*(flat?.027f:.157f)*((k2[3]-.47f)+.26f*rsin(8.42f*f+offset))*arc;
  point=rstep(rstep(point,a,dx),d,dy);
  if(j==count)point=to;
  float core=weight*(.78f+.23f*k[1])*(1.f-.64f*f)*(.56f+.44f*burn);
  float intensity=alpha*(.79f+.21f*rnoise(j+noiseSeed))*tipFade;
  ArcV dv=rn(rd(point,prev));
  float extension=rlo(.31f*rlen(rd(point,prev)),.48f*core);
  stripe(b,41,rstep(prev,dv,-extension),rstep(point,dv,extension),old*6.68f,core*6.68f,color,lastA,intensity,0.f);
  if(order&&j<count&&f>.11f&&f<.82f&&twig<(order==2?4:2)&&rnoise(j*751+seed*91)<(order==2?.184f:.149f)){
   ++twig;
   int key=seed*39+121*j;
   const float sp=(rnoise(key+411)>.5f?1.f:-1.f);
   float reach=length*(.14f+.31f*rnoise(key+86))*(1.f-.4f*f);
   ArcV turn=rot2(axis,a,sp*(.32f+.76f*rnoise(key+21)));
   turn=rn(rstep(turn,d,(rnoise(key+92)-.5f)*(flat?.3f:1.06f)));
   ArcV split=rstep(point,turn,reach);
   leader(b,point,split,color,age-f*.029f,energy*(.41f+.32f*rnoise(key+15)),weight*(.28f+.21f*rnoise(key+79)),key,flat,order-1);
  }
  prev=point;old=core;lastA=intensity;
  if(f>=tFront)break;
 }
}
static void currentPath(ArcBus* b,ArcV from,ArcV to,ArcV color,float age,float amount,float thickness,int seed,int flat){
 if(amount<.008f||age<0.f||!b->crack)return;
 float span=.151f+.097f*rnoise(seed+73);
 int seq=(int)(age/span);
 for(int j=0;j<=1;j++){
  if(j>seq)continue;
  float local=age-span*(float)(seq-j);
  float tail=1.f-rcut(local,span*.66f,span*1.22f);
  if(tail<.05f)continue;
  leader(b,from,to,color,local,tail*amount,thickness,seed+(seq-j)*1859,flat,j?1:2);
 }
}
static void airBurst(ArcBus* b,const ArcRig* r,ArcV at,float age){
 if(age<0.f||age>=1.76f)return;
 const float fade=1.f-rcut(age,.03f,.57f);
 const float radius=148.f+1880.f*(1.f-1.f/(1.f+6.1f*age));
 ArcV aim=rn(rd(r->p[2],at)),right=rflank(aim),up=rn(rcross(aim,right));
 ArcV color=rlerp(ruby,hue(r->lut[0]),.47f);
 if(fade>.002f){
  flareAt(b,0,at,318.f,209.f,0.f,color,fade,.01f);
  flareAt(b,10,at,46.f,131.f,0.f,bright,.66f*fade,.01f);
  stripe(b,11,rstep(at,right,-radius),rstep(at,right,radius),23.f,19.f,color,.83f*fade,.68f*fade,0.f);
  for(int i=0;i<7;i++){
   float q=i*.8975979f+.39f;
   float amp=fade*(.79f+.21f*rsin(q*3.8f+age*28.f));
   ArcV end=rstep(at,rot2(right,up,q),radius*(.77f+.56f*rnoise(583+i)));
   end=rstep(end,aim,radius*(1.12f*rnoise(i*19)-.2f));
   currentPath(b,at,end,color,age,amp,4.11f,i*103+358,0);
  }
 }
 const float ash=1.f-rcut(age,.57f,1.61f);
 sparksFan(b,at,aim,color,age*.54f,1356.f,ash,7582,54);
 sparksFan(b,at,aim,bright,age*1.07f,700.f,.75f*ash,92,43);
}

static void thunderhead(ArcBus* b,const ArcRig* r,ArcV p,float f,float age){
 float t=r->clock,n=r->now;
 float focus=rspan(t,6.749f,7.29f,8.16f,8.273f);
 float flight=.119f*rcut(t,8.083f,8.25f);
 ArcV end=r->p[2],axis=rn(rd(end,p));
 ArcV h=rflank(axis),v=rn(rcross(axis,h));
 if(focus<.001f)return;
 ArcV red=hue(r->lut[0]);red=rlerp(ruby,red,.67f);
 ArcV center=rlerp(p,end,flight);
 float lean=(.68f+.32f*rcut(t,7.29f,8.1f))*focus;
 float size=1.88f*lean;
 float pulse=.86f+.14f*rsin(n*29.f);
 ArcV tip=rstep(center,axis,209.f*size),butt=rstep(center,axis,-201.f*size);
 piece(b,13,center,axis,rv(size*1.29f,size*1.29f,size),age*1.61f,red,pulse,f);
 coronaEdge(b,rstep(center,axis,-.21f*size),axis,size*1.86f,age*1.61f,red,lean,2);
 stripe(b,11,butt,tip,131.f*lean,51.f*lean,red,.45f*lean,.96f*lean,f);
 stripe(b,3,butt,tip,2.1f*lean,4.f*lean,bright,.71f,.99f,0.f);
 for(int j=0;j<8;j++){
  float ph=n*(1.75f+.077f*j)+j*.7853982f;
  float a=rsin(n*11.14f+2.91f*j),r0=70.f+61.f*a;
  ArcV x=rstep(butt,rot2(h,v,ph),lean*r0);
  ArcV y=rstep(tip,rot2(h,v,ph+1.84f),11.f*lean);
  forkLine(b,j%2,x,y,1.31f*lean,ph,red,(.608f+.39f*a)*lean,f);
  if(j%2==1){
   ArcV w=rstep(center,rot2(h,v,ph*1.38f),lean*(398.f+169.f*a));
   forkLine(b,3,center,w,.92f*lean,-ph,rlerp(red,bright,.11f),.75f*lean,f);
   ArcV x1=rstep(center,rot2(h,v,ph*1.38f),lean*(1590.f+417.f*a));
   currentPath(b,rlerp(center,butt,.36f),rstep(x1,axis,-232.f),red,age,lean,4.83f,j*95+8,0);
  }
 }
 piece(b,7,butt,axis,ru(1.61f*lean),age*3.f,red,.46f*lean,f);
 sparkTip(b,tip,red,6.3f*lean,pulse,0.f);
}
static void shatter(ArcBus* b,const ArcRig* r,float age,int hot){
 const float t=age;
 if(t<0||t>1.76f)return;
 ArcV floorPt=r->p[3],center=rz(floorPt,47.f);
 ArcV tint=hot?ruby:copper;
 float rise=rcut(t,0.f,.11f),fall=1.f-rcut(t,.088f,.81f),wide=rise*fall;
 float radius=96.f+1356.f*(1.f-1.f/(1.f+t*6.7f));
 ArcV white=rlerp(tint,bright,.68f);
 flareAt(b,0,center,392.f,265.f,0.f,tint,.91f*fall,t);
 flareAt(b,10,rz(center,61.f),267.f,448.f,0.f,white,.89f*fall,t);
 stripe(b,11,center,rz(center,951.f),197.f*fall,31.f*fall,tint,.89f*fall,0.f,0.f);
 for(int j=0;j<13;j++){
  float phi=j*.48332195f+1.61f,d=rnoise(7*j+91);
  ArcV at=rz(floorPt,34.f+24.f*rsin(phi)),dir=raxis(phi);
  float amp=rspan(t-d*.074f,0.f,.089f,.28f,.68f);
  float power=amp*(.86f+.14f*rsin(t*37.f+2.93f*j));
  ArcV target=rz(rstep(at,dir,radius*(.81f+.59f*d)),19.f+75.f*d);
  if(j%3!=0){
   forkLine(b,j%2?2:3,at,target,1.01f,phi,tint,power,t);
   if(j%2==0)currentPath(b,at,target,tint,t,power,4.27f,j*46+5,1);
  }
  else{
   ArcV high=rz(rstep(at,dir,(134.f+261.f*d)*rise),(961.f+1292.f*d)*rise);
   currentPath(b,at,rstep(high,dir,radius*.93f),tint,t,power,6.752f,j*109+54,0);
   forkLine(b,4,at,high,1.13f,phi+t,white,power,t);
   forkLine(b,1,high,at,1.42f,phi-t,tint,amp,t);
  }
  if(j<6){
   float z=t*1093.f*(.62f+.57f*d)-t*t*1190.f;
   float scale=4.f+4.8f*d;
   if(z>1.f)piece(b,14+j,rz(rstep(at,dir,t*(304.f+151.f*d)),z),rn(rz(dir,rcos(phi+7.f*t))),ru(scale),11.f*t+phi,bright,1.f,t);
  }
 }
 shockRing(b,rz(floorPt,32.f),radius,57.f,tint,wide,t);
 for(int j=0;j<5;j++){
  const float sz=rcut(t,0.f,.54f);
  const ArcV pos=rstep(floorPt,raxis(j*1.2566f),radius*.32f);
  piece(b,8,pos,vZ,rv(13.f*sz,13.f*sz,(6.f+8.f*rnoise(251+j))*rise),j*1.46f+t,tint,.36f*rspan(t,.02f,.24f,.5f,1.07f),rcap(t));
 }
 sparksFan(b,center,vZ,tint,t*.77f,1313.f,1.f,875,149);
 sparksFan(b,center,vZ,bright,t*1.34f,548.f,.95f,179,36);
}

static float durationFor(int route,float length){
 if(length>.0001f)return length;
 if(route==30)return 1.76f;
 if(route==21||route==34)return .83f;
 if(route==33||route==20)return .56f;
 if(route==25||route==27||route==35)return .55f;
 if(route==24)return .53f;
 return .36f;
}
static void fieldCue(ArcBus* b,const ArcRig* r,int k,ArcV source,ArcV offset,ArcV angles,float start,float duration,int variant,int ordinal){
 const float n=r->now,clockT=r->clock,age=clockT-start;
 const float t=age/durationFor(k,duration);
 if(t<0.f||t>=1.f)return;
 ArcV face=r->p[1],side=rflank(face);
 ArcV front=r->p[13],shoulder=r->p[7],target=r->p[2],hand=r->p[8],tip=r->p[9];
 const ArcV toward=rn(rd(target,r->p[0]));
 ArcV p=rstep(rstep(rz(source,offset.z),face,offset.x),side,offset.y);
 float gain=rspan(t,-.035f,.105f,.713f,1.f);
 int seed=ordinal*717+11*k;
 if(k==0||k==1){
  // The source pulse surfaces modulate refraction. They have no additive
  // albedo. Refraction is resolved against scene colour in the lens pass.
  ArcV portal=eyeOutside(r),aim=r->p[15];
  ArcV rad=k==1?ruby:hue(r->lut[2]);
  const float nearFire=k==0?rcap(age*3.8f):.43f;
  const float flash=1.f-rcut(age,.12f,.41f);
  const float power=rcap(.24f+r->opacity[2]*1.24f);
  const float weight=gain*power*(.41f+.3f*nearFire+.23f*flash);
  const float radius=.36f+.22f*flash+.06f*rsin(n*22.1f);
  sparkTip(b,portal,rad,radius,.95f*weight,-.135f);
  flareAt(b,10,rstep(portal,aim,1.2f),6.3f,6.3f,n,bright,.76f*weight,t);
  if(k==0&&flash>.01f){
   ArcV fwd=rstep(portal,aim,7.f);
   ArcV x=rflank(aim),y=rn(rcross(aim,x));
   for(int j=0;j<15;j++){
    const float u=rfrac(age*3.71f+rnoise(47+j));
    const float w=(1.f-u)*(1.f-u);
    ArcV d=rot2(x,y,j*2.39996f+u*.42f);
    ArcV last=rstep(fwd,d,2.4f+27.f*w);
    ArcV next=rstep(rstep(fwd,aim,-2.61f),d,1.8f+18.2f*w);
    stripe(b,11,last,next,.33f,.53f,rad,.03f*weight,.69f*weight*flash*rsin(3.14159f*u),0.f);
   }
   flareAt(b,12,rstep(portal,aim,6.f),17.f,14.f,-n*1.43f,rad,.41f*weight*flash,t);
  }
 }else if(k>=2&&k<=4){
  const ArcV color=k==4?ruby:azure;
  if(k==3){
   float f=rspan(t,0.f,.21f,.69f,1.f);
   for(int j=0;j<3;j++){
    float angle=(j*2.094395f)+n*2.3f;
    ArcV pos=rz(rstep(p,raxis(angle),124.f+41.f*rcos(angle+n)),67.f*rsin(angle*.63f+2.f*n));
    flareAt(b,13,pos,86.f,137.f,angle,color,.48f*f,rfrac(.98f*t+.17f*j));
    stripe(b,11,pos,rz(pos,203.f),21.f,2.f,color,.41f*f,0.f,0.f);
   }
  }else{
   float mag=gain*(.75f+.25f*rsin(13.f*n));
   sparkTip(b,p,color,.93f,mag,.17f);
   flareAt(b,12,p,62.f,80.f,2.f*n,color,.73f*mag,rfrac(age*1.46f));
   ArcV dest=rstep(p,face,67.f);
   forkLine(b,6,p,dest,.27f,age*5.f,color,mag*.65f,t);
  }
 }else if(k==5||k==6)return; // velocity-aligned meshes emitted by rankFrame
 else if(k==7||k==8||k==26||k==27){
  ArcV col=k==27?bone:k==7?hue(r->lut[3]):azure;
  if((k==27||k==26)&&duration<.05f){
   // Both events originate at fx_atk04_elec_dg on the root. Its translation
   // is already in world space. Aim the local +Y of each crescent downrange.
   ArcV warm=hue(r->lut[7]),pale=hue(r->lut[8]);
   warm=rlerp(bone,warm,.57f);pale=rlerp(bright,pale,.49f);
   const float charge=rcut(t,0.f,.29f);
   const float radius=129.f+74.f*charge+73.f*t;
   const float theta=.42f+.15f*rcut(t,0.f,.67f);
   ArcV axis=rd(rm(vZ,rcos(theta)),rm(side,rsin(theta)));
   ArcV tangent=rn(rcross(axis,face));
   if(k==26){
    piece(b,24,p,axis,ru(.154f+.058f*t),.67f+t*1.8f,pale,gain*.475f,t);
    piece(b,24,p,axis,rv(.164f,.175f,.104f),3.78f-t*1.8f,azure,gain*.21f,t);
    for(int i=0;i<6;i++){
     float phase=-1.42f+i*.568f;
     ArcV radial=rot2(face,tangent,phase);
     ArcV cusp=rstep(p,radial,142.f+61.f*charge);
     ArcV branch=rn(rstep(radial,axis,rnoise(i*117+seed)-.5f));
     piece(b,25,cusp,branch,ru(1.46f+1.17f*rnoise(31*i+seed)),phase+t*4.f,pale,gain*.57f,t);
     if(i%2==1)forkLine(b,3,cusp,rstep(cusp,branch,144.f),.47f,t*4.f,warm,gain*.57f,t);
    }
   }else{
    // Both lightning meshes are semicircles of different radii. Scale to
    // the same generating circle before placing the two source blade streaks.
    const float gate=gain*(1.f-rcut(t,.62f,1.f));
    piece(b,9,p,axis,ru(radius/451.f),0.f,warm,gate*.54f,t);
    piece(b,10,p,axis,rv(radius/1036.f,radius/1058.f,radius/1710.f),0.f,warm,gate*.28f,t);
    piece(b,11,p,axis,rv(radius/389.f,radius/396.f,radius/581.f),.63f+t*.87f,pale,gate*.43f,t);
    piece(b,11,p,axis,rv(radius/432.f,radius/412.f,radius/694.f),2.18f+t*1.26f,warm,gate*.34f,t);
    const float spin=-.36f+.77f*charge;
    ArcV edge=p;
    float prev=0.f;
    for(int i=0;i<=29;i++){
     float u=i/29.f,phase=(u-.5f)*3.66f+spin;
     float alpha=rcut(u,0.f,.23f)*rcut(1.f-u,0.f,.16f)*gate;
     ArcV tip0=rstep(p,rot2(face,tangent,phase),radius);
     if(i){
      stripe(b,3,edge,tip0,2.04f*prev,2.04f*alpha,pale,prev,.97f*alpha,0.f);
      stripe(b,11,edge,tip0,19.8f*prev,19.8f*alpha,warm,.83f*prev,.83f*alpha,0.f);
     }
     if(i==18)sparkTip(b,tip0,warm,1.64f,alpha,-.39f);
     prev=alpha;edge=tip0;
    }
   }
   sparksFan(b,rstep(p,face,radius*.62f),face,k==27?warm:pale,t,278.f,gain,seed,23);
  }else{
   ArcV delta=rd(tip,hand);
   ArcV a=rstep(tip,rn(delta),-rlo(116.f,.48f*rlen(delta)));
   forkLine(b,k==7?2:1,a,tip,.41f+.083f*rsin(11.f*n),3.8f*n+ordinal,col,gain,t);
   stripe(b,12,a,tip,29.f,43.f,col,.53f*gain,.73f*gain,rfrac(age*2.73f));
   sparkTip(b,tip,col,1.f,.81f*gain,0.f);
  }
 }else if(k==9)thunderhead(b,r,p,t,age);
 else if(k==10){
  float f=rspan(clockT,5.599f,6.66f,8.15f,8.51f);
  ArcV col=rlerp(ruby,hue(r->lut[5]),.72f);
  const float radius=167.f+135.f*rcos(age*1.65f);
  piece(b,23,p,vZ,ru(radius/70.f),age,col,f*.26f,t);
  piece(b,11,p,rn(rd(target,p)),ru(.67f*f),age*1.7f,col,f,t);
  sparkTip(b,p,ruby,5.1f*f,f,.103f);
  for(int j=0;j<9;j++){
   float phi=j*.6981317f+.3f*age;
   ArcV x=rz(rstep(p,raxis(phi),radius+260.f*rnoise(j*137)),(rnoise(j*151)-.5f)*430.f);
   float g=rcap(.54f+.49f*rsin(n*(6.4f+.3f*j)+phi));
   forkLine(b,j%2?3:2,x,p,.71f,phi+.74f*n,col,.84f*g*f,t);
  }
 }else if(k==11){
  for(int j=0;j<4;j++){
   float angle=n*1.72f+1.5708f*j,shift=61.f*rsin(n*3.f+j);
   ArcV pos=rz(rstep(p,raxis(angle),217.f),shift);
   ArcV tangent=rn(rz(raxis(angle+1.5708f),.42f*rsin(angle+n)));
   stripe(b,13,pos,rstep(pos,tangent,-132.f),12.f,37.f,azure,.53f*gain,0.f,rfrac(t*2.f+j*.31f));
   stripe(b,3,pos,rstep(pos,tangent,-43.f),1.18f,.01f,bright,.59f*gain,0.f,0.f);
  }
 }else if((k>=12&&k<=15)||k==36){
  float w=k==13?148.f:k==36?57.f:89.f;
  float f=gain*(.83f+.16f*rsin(n*17.5f));
  flareAt(b,13,p,w,w*1.31f,n*.3f,copper,.84f*f,rfrac(age*.83f));
  sparkTip(b,p,bone,.027f*w,f,.21f);
  if(k==14||k==36)sparksFan(b,p,face,copper,rfrac(age*1.89f),159.f,1.f,seed,21);
 }else if(k==16||k==17||k==19||k==32){
  ArcV col=variant==800014?copper:variant==800015?azure:variant==800016?winter:variant==800017?rv(.36f,1.f,.44f):k==32?copper:bone;
  if(k!=32&&rlen(rd(p,tip))>85.f)tip=p;
  ArcV end=rstep(tip,rn(rd(hand,tip)),rlo(108.f,rlen(rd(tip,hand))*.49f));
  float mag=gain*(k==32?.81f:.61f);
  if(rlen(rd(end,shoulder))>51.f)stripe(b,11,tip,end,7.f,12.f,col,mag,.04f,0.f);
  if(k==17||k==19)forkLine(b,6,end,tip,.33f,n*4.f,col,mag,t);
  sparkTip(b,tip,col,.68f,mag,0.f);
 }else if(k==18||k==20||k==33||k==34){
  float size=k==33?43.f:k==18?61.f:k==20?86.f:157.f;
  if(k==20||k==33||k==34){
   p.z=r->p[0].z+14.f+size*.22f;
   p=rstep(p,face,k==20?29.f:2.f);
  }
  for(int j=0;j<3;j++){
   ArcV dir=raxis(j*2.0944f+seed);
   ArcV at=rz(rstep(p,dir,size*(.12f+t*.98f)),size*(.23f+.36f*rnoise(j+seed))*t);
   float radius=size*(.49f+t*.54f);
   flareAt(b,2,at,radius,radius*.89f,seed+.61f*j,azure,.57f*gain,t*.82f);
  }
  if(k==34)shockRing(b,p,359.f*rcut(t,0,.86f),21.f,copper,gain,t);
 }else if(k==21||k==22||k==23||k==31){
  ArcV col=k==23?copper:k==31?bright:bone;
  sparkTip(b,p,col,k==21?4.f:2.2f,gain,.117f);
  if(k==23)stripe(b,11,p,rstep(p,face,262.f),8.f,1.1f,col,.81f*gain,0.f,0.f);
  else{
   sparksFan(b,p,face,col,t,k==21?389.f:184.f,gain,seed,k==21?49:20);
   if(k==21)shockRing(b,p,421.f*rcut(t,0.f,.86f),23.f,col,gain,t);
  }
 }else if(k==24||k==25||k==35){
  ArcV col=k==35?copper:azure;
  ArcV origin=rstep(p,face,58.f*t);
  ArcV ax=rn(rstep(vZ,side,.51f*rsin(n*.65f+seed)));
  float sl=.24f+.48f*rcut(t,0.f,.61f);
  if(k==24)piece(b,7,front,face,ru(sl*.7f),age,col,.23f*gain,t);
  else{
   float th=angles.y*.01745329252f;
   piece(b,k==35?9:11,origin,ax,ru(sl),th-1.57f,col,(k==35?.79f:.64f)*gain,t);
   stripe(b,13,origin,rstep(origin,toward,273.f*sl),51.f,12.f,col,.62f*gain,0.f,t);
  }
 }else if(k==28){
  // The camera emitter travels under the moving focus. Keep particles outside the eye line.
  float f=rspan(clockT,2.295f,3.01f,9.28f,10.85f);
  float power=rcut(clockT,5.77f,7.41f);
  ArcV col=rlerp(azure,ruby,power);
  for(int j=0;j<43;j++){
   float th=6.2831853f*rnoise(7*j),phase=rfrac(age*(.35f+rnoise(j+22)*.31f)+.3183f*j);
   float radius=418.f+rnoise(j*3)*713.f;
   ArcV coord=rz(rstep(p,raxis(th),radius-.29f*radius*phase),39.f+phase*1476.f);
   float a=f*(.7f+.29f*power)*rsin(phase*3.14159f);
   stripe(b,3,coord,rz(coord,-29.f-78.f*power),.81f,.06f,col,a,0.f,0.f);
  }
 }else if(k==29)gatherSwords(b,r,age,t);
 else if(k==30)airBurst(b,r,p,age);
}

// Authored combat events spawn real projectiles. These meshes follow their
// current segment. Only the vanishing stroke survives after a hit.
static void arcBeam(ArcBus* b,const ArcRig* r,ArcV endpoint,float age,float life,int charged){
 const float f=rcap(age*24.f)*rcap((life-age)*19.f);
 if(f<.004f)return;
 ArcV a=eyeOutside(r),dir=rn(rd(endpoint,a));
 float length=rlen(rd(endpoint,a));
 if(length<41.f||rdot(dir,r->p[15])<.06f)return;
 ArcV h=rflank(dir),y=rn(rcross(dir,h));
 ArcV from=rstep(a,r->p[15],rlo(10.f,length*.06f));
 ArcV end=rstep(endpoint,dir,-rlo(charged?10.f:41.f,length*.18f));
 // The white core and the bronze scatter have different falloffs. Warm
 // streaks travel forward in little groups, never across the source socket.
 ArcV color=rlerp(rv(1.f,.29f,.044f),hue(r->lut[2]),.45f);
 const float n=r->now;
 const float peak=f*(.93f+.065f*rsin(n*38.f));
 const float width=(charged?4.28f:3.86f)*peak;
 const float beam=rlen(rd(end,from)),reach=rcap(beam/409.f);
 stripe(b,11,a,from,.46f*width,width,color,.73f*peak,peak,0.f);
 stripe(b,3,from,end,width*.235f,width*.53f,bright,peak,peak,0.f);
 stripe(b,4,from,end,width,width*2.27f,color,.95f*peak,.99f*peak,-n*4.1f);
 stripe(b,11,from,end,width*2.17f,width*5.01f,color,.48f*peak,.62f*peak,0.f);
 stripe(b,42,from,end,width*2.35f,width*6.83f,color,.49f*peak,.86f*peak,age);
 sparkTip(b,from,color,.52f,.87f*peak,-.15f);
 sparkTip(b,end,color,1.84f,peak,.07f);
 for(int i=0;i<6;++i){
  const int seed=i*619+173;
  const float phase=6.2831853f*rnoise(seed);
  const float drift=4.2f*rnoise(seed+1)+1.3f;
  ArcV prev=from;
  for(int j=1;j<=15;++j){
   const float u=j/15.f;
   const float a0=phase+1.3f*rsin(5.6f*u+n*drift)+u*(7.19f-13.34f*rnoise(seed+2));
   const float rad=reach*width*(.35f+2.04f*u)*(.47f+.38f*rsin(u*18.9f-n*17.2f+phase)+.64f*rnoise(seed+3*j));
   ArcV z=rstep(rlerp(from,end,u),rot2(h,y,a0),rad);
   const float power=f*(.52f+.37f*rsin(phase+u*25.1f-n*19.8f));
   stripe(b,3,prev,z,.34f,.46f,color,.69f*power,power,0.f);
   prev=z;
  }
 }
 const int count=charged?64:39;
 for(int i=0;i<count;++i){
  const int seed=1739+79*i;
  const float phase=rfrac(age*(1.8f+.58f*rnoise(i/5+61))+rnoise(117+i/5)+.14f*rnoise(seed));
  const float v=rspan(phase,.003f,.13f,.86f,1.f);
  if(v<.02f)continue;
  const float endU=.018f+.982f*phase*(.3f+.7f*phase);
  const float tail=rhi(.012f,endU-rlo(.12f,(6.f+36.f*rnoise(seed+2))/rhi(1.f,beam)));
  const ArcV out=rot2(h,y,6.2831853f*rnoise(seed+1)+phase*.41f);
  const float span=reach*(.47f+phase)*(4.6f+50.f*rnoise(seed+3)*rnoise(seed+4));
  ArcV tip=rstep(rlerp(from,end,endU),out,span);
  ArcV back=rstep(rlerp(from,end,tail),out,.82f*span);
  const float energy=peak*v*(.63f+.37f*rnoise(seed+5));
  stripe(b,11,back,tip,.45f,1.2f,color,.03f,energy,0.f);
  if(i%2==0){
   stripe(b,3,back,tip,.18f,.48f,bright,.17f*energy,energy,0.f);
   flareAt(b,10,tip,6.4f,5.7f,n,color,.91f*energy,0.f);
  }
 }
 const float spread=rlo(172.f,beam*.45f);
 sparksFan(b,end,rm(dir,-1),color,rfrac(age*2.f),spread,f,764,29);
 sparksFan(b,end,vZ,bright,rfrac(age*1.81f+.51f),spread*.68f,f,453,17);
}
// Flight streaks never extend behind the actual launch point. History after
// hit is bounded, so restarting a cast clears all traces on both backends.
static void arcFlight(ArcBus* b,const ArcRig* r,int id,ArcV src,ArcV current,ArcV heading,float age,float delay,float life,int hit){
 // The speed curve for this return is negative. Keep the target's
 // upper spine as its birth point and travel away from the raised weapon.
 if(id==80009910){
  float strength=rspan(age,-.002f,.029f,.94f,1.46f);
  if(strength<.001f)return;
  float travel=rlen(rd(current,src));
  if(travel>2.f){
   ArcV origin=rstep(current,heading,-rlo(travel,960.f));
   stripe(b,11,origin,current,15.f,43.f,ruby,.04f*strength,.81f*strength,0.f);
   stripe(b,3,origin,current,.61f,1.13f,bright,.13f*strength,.77f*strength,0.f);
   currentPath(b,origin,current,ruby,age+.045f,strength,2.83f,1875,0);
  }
  sparkTip(b,current,ruby,1.66f*strength,.82f*strength,.34f);
  return;
 }
 int last=id==80009998,rain=id==80009900;
 ArcV color=last?ruby:rain?azure:rv(.67f,.854f,1.f);
 float size=last?2.2f:rain?.78f:1.25f;
 float intensity=rcap((life-age)*13.f);
 if(intensity<.003f)return;
 if(!hit){
  piece(b,26,current,heading,ru(size),r->now*2.3f,bright,1.f,0.f);
  ArcV tip=rstep(current,heading,139.f*size),heel=rstep(current,heading,-82.f*size);
  stripe(b,3,heel,tip,size,1.1f*size,bright,.67f*intensity,intensity,0.f);
  stripe(b,11,heel,tip,16.f*size,6.f*size,color,.62f*intensity,.35f*intensity,0.f);
  sparkTip(b,tip,color,.98f*size,.83f*intensity,.28f);
  if(age<delay){
   stripe(b,13,heel,rstep(heel,heading,-204.f),23.f,41.f,color,.43f*intensity,0.f,rfrac(r->now*.91f));
   return;
  }
 }
 float reach=rlen(rd(current,src));
 if(reach<3.f)return;
 float d=rlo(reach,(last?1890.f:rain?1070.f:1430.f)*size);
 ArcV back=rstep(current,heading,-d);
 if(last){
  // End the long ribbons on the first blocking hit so they never run through
  // an opponent, the camera or a staircase behind it.
  ArcV head=rstep(src,heading,-1388.f);
  float flicker=.58f+.42f*chargeFlash(rfrac(age*7.69f)*.13f);
  stripe(b,11,head,current,175.f,175.f,ruby,.31f*intensity,.65f*intensity,0.f);
  stripe(b,11,head,current,50.f,50.f,rv(1.f,.081f,.054f),.62f*intensity,.88f*intensity,0.f);
  stripe(b,41,head,current,25.f,25.f,ruby,.84f*intensity*flicker,intensity,0.f);
  stripe(b,3,head,current,2.5f,2.5f,bright,.53f*intensity,intensity,0.f);
  currentPath(b,head,current,ruby,age,intensity,7.4f,2867,0);
  currentPath(b,current,head,ruby,age+.023f,.89f*intensity,4.491f,9491,0);
  return;
 }
 float w=rain?11.f:16.f;
 stripe(b,11,current,back,w*1.55f,w*2.41f,color,intensity,0.f,0.f);
 stripe(b,3,current,back,last?4.7f:1.8f,.15f,bright,intensity,.17f*intensity,0.f);
 stripe(b,4,current,back,w*.955f,w*1.16f,color,intensity,0.f,r->now*1.7f);
 if(!rain){
  forkLine(b,last?0:1,back,current,last?1.81f:.96f,age*1.86f,color,intensity,rfrac(age));
  ArcV across=rflank(heading),up=rn(rcross(heading,across));
  for(int i=0;i<5;i++){
   ArcV h=rot2(across,up,i*1.2566f);
   ArcV p1=rstep(back,h,w*(1.31f+.61f*i)),p2=rstep(current,h,w*.55f);
   stripe(b,11,p1,p2,2.3f,.89f,color,.17f*intensity,intensity,0.f);
  }
 }
 if(hit){
  sparkTip(b,current,bright,size*2.55f,intensity,0.f);
  if(!last)sparksFan(b,current,rm(heading,-1),bone,1.f-rcap((life-age)*4.5f),186.f,intensity,id%313,12);
 }
}
static void keyShape(ArcRig* rig,int id,float x,const float* table,int count){
 float phase=rcap(x)*(count-1);
 int i=(int)rlo((float)(count-2),phase);
 const float *left=table+4*i,*right=left+4;
 ArcV l=rv(left[0],left[1],left[2]),a=rv(right[0],right[1],right[2]);
 rig->lut[id]=rlerp(l,a,phase-i);
 rig->opacity[id]=left[3]+(right[3]-left[3])*(phase-i);
}
static void takePost(float* out,const float* header,const float* keys,float t){
 const int count=(int)header[4];
 float f=rcap((t-header[0])*header[5]/(count-1))*(count-1);
 int i=(int)rlo((float)(count-2),f);
 const float *a=keys+i*6,*b=a+6;
 for(int j=0;j<6;j++)out[j]=a[j]+(b[j]-a[j])*(f-i);
}

static void keyStage(ArcRig* rig,const float** luts,const int* lengths,float phase){
 for(int i=0;i<9;i++)keyShape(rig,i,phase,luts[i],lengths[i]);
}
