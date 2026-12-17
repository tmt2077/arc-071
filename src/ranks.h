// Compact replay of the original mesh particle transforms. Storage is aligned
// to 32 bits on disk. Track IDs survive compaction, including burst particles.
typedef struct {float start,life,space,speed;unsigned count,index,data,first;} RankLayer;
typedef struct {unsigned short lo,hi,frames,keys;unsigned first;short camera;unsigned char r,g;} RankItem;
typedef struct {short x,y,z,vx,vy,vz;unsigned char sx,sy,sz,e;} RankPoint;
typedef struct {ArcV x,y,z,p;float serial,level,red,phase;} RankInstance;
typedef struct {
 ArcV base[4],axis[4],eye,front,horiz,vert;
 float angleX,angleY;
} RankView;
static inline int checkRankFile(const unsigned char* file,unsigned bytes){
 if(bytes<368 || sizeof(RankLayer)!=32||sizeof(RankItem)!=16||sizeof(RankPoint)!=16)return 0;
 const unsigned* tag=(const unsigned*)file;
 if(tag[0]!=0x314b4e52u||tag[1]!=5||tag[3]!=bytes||tag[2]>6600u)return 0;
 const RankLayer* layers=(const RankLayer*)(file+16);
 unsigned total=0;
 for(unsigned j=0;j<5;j++){
  const RankLayer* s=layers+j;
  if(s->first!=total||s->count<1||s->count>4000||s->index<368||s->index>=bytes||s->data>=bytes||(s->index&3u)||s->data!=s->index+s->count*16u)return 0;
  const RankItem* tracks=(const RankItem*)(file+s->index);
  unsigned keys=0;
  for(unsigned i=0;i<s->count;i++){
   const RankItem* x=tracks+i;
   if(x->first!=keys||x->keys<1||x->hi<x->lo||x->keys>1500||x->hi>1500)return 0;
   keys+=x->keys;
  }
  if(keys>(bytes-s->data)/18)return 0;
  total+=s->count;
 }
 if(layers[4].count!=250u||tag[2]!=total||total+11u*layers[4].count>9600u)return 0;
 return (int)(total+11u*layers[4].count);
}
static inline ArcV rankRot(ArcV x,ArcV y,ArcV z,ArcV v){
 return ra(ra(rm(x,v.x),rm(y,v.y)),rm(z,v.z));
}
static inline ArcV rpos(const RankPoint* k){return rv((float)k->x,(float)k->y,(float)k->z);}
static inline ArcV rvel(const RankPoint* k){return rv((float)k->vx,(float)k->vy,(float)k->vz);}
static inline ArcV rsize(const RankPoint* k){return rv((float)k->sx,(float)k->sy,(float)k->sz);}
static inline int rankFrame(const unsigned char* file,const RankView* v,float tick,RankInstance* out,int* counters,ArcSpace* body){
 const RankLayer* src=(const RankLayer*)(file+16);
 int cursor=0;
 const float* registers=(const float*)(file+176);
 for(int j=0;j<6;j++)counters[j]=0;
 for(int slot=0;slot<16;slot++){
  const int point=slot>=4,idx=point?slot-4:0;
  const int j=point?4:slot;
  const RankLayer* s=src+j;
  const float* place=registers+idx*4;
  const float elapsed=tick-s->start-(point?place[3]:0.f),t=elapsed*120.f;
  if(elapsed<0.f||elapsed>=s->life)continue;
  const ArcV x=rn(v->axis[point?1:j]);
  ArcV y=rflank(x);
  if(rdot(y,y)<.9f)y=rv(0.f,1.f,0.f);
  if(j==3)y=rm(y,-1.f);
  const ArcV z=rn(rcross(x,y));
  ArcV org=v->base[point?1:j];
  if(point){
   // Distinct environmental and formation registers. Spacing is preserved
   // in the caster frame, vertically rebased onto the snow court.
   org=rz(rstep(rstep(org,x,place[0]),y,place[1]),place[2]-3500.f);
   const ArcV delta=rd(org,v->eye);
   const float depth=rdot(delta,v->front);
   // Source-local samples and sword tips fit inside this swept sphere.
   if(depth< -1730.f)continue;
   const float sx=rdot(delta,v->horiz),sy=rdot(delta,v->vert);
   if(v->angleX>0.f&&(rhi(sx,-sx)>(depth+1730.f)*v->angleX+1730.f||rhi(sy,-sy)>(depth+1730.f)*v->angleY+1730.f))continue;
  }
  const RankItem* info=(const RankItem*)(file+s->index);
  const RankPoint* values=(const RankPoint*)(file+s->data);
  const RankItem* tail=info+s->count-1;
  const unsigned short* frames=(const unsigned short*)(values+tail->first+tail->keys);
  float cutoff=1.f-rcut(elapsed,s->life-.071f,s->life);
  for(unsigned a=0;a<s->count;a++){
   const RankItem* c=info+a;
   if(t<(float)c->lo||t>=(float)c->hi+1.f)continue;
   const unsigned short* knots=frames+c->first;
   int l=0,h=(int)c->keys-1;
   while(h>l+1){
    int mid=(l+h)>>1;
    if((float)knots[mid]<=t)l=mid;else h=mid;
   }
   const RankPoint* ka=values+c->first+l;
   const RankPoint* kb=values+c->first+h;
   float gap=(float)knots[h]-(float)knots[l];
   float f=rcap((t-(float)knots[l])/rhi(1.f,gap)),f2=f*f,f3=f*f2;
   ArcV size=rm(rlerp(rsize(ka),rsize(kb),f),cutoff/255.f);
   if(size.x<.006f)continue;
   ArcV p=rm(rlerp(rpos(ka),rpos(kb),f2*(3.f-2.f*f)),s->space);
   ArcV va=rvel(ka),vb=rvel(kb);
   p=rstep(p,ra(rm(va,f-2.f*f2+f3),rm(vb,f3-f2)),gap*(s->speed/120.f));
   p=ra(org,rankRot(x,y,z,p));
   ArcV delta=rd(p,v->eye);
   float dist=rlen(delta),cam=(float)c->camera/32.f;
   if(dist<142.f+cam)continue;
   delta=rm(delta,1.f-cam/dist);p=ra(v->eye,delta);
   float nearFade=rcut(dist-cam,142.f,288.f);
   if(nearFade<.008f)continue;
   size=rm(size,nearFade);
   const float depth=rdot(delta,v->front),radius=size.x*155.f+22.f;
   if(depth< -radius)continue;
   if(v->angleX>0.f){
    float lx=rdot(delta,v->horiz),ly=rdot(delta,v->vert);
    if(rhi(lx,-lx)>(depth+radius)*v->angleX+radius||rhi(ly,-ly)>(depth+radius)*v->angleY+radius)continue;
   }
   ArcV along=rn(rlerp(va,vb,f));
   if(rdot(along,along)<.9f)along=vX;
   ArcV across=rflank(along);
   if(rdot(across,across)<.9f)across=rv(0.f,1.f,0.f);
   RankInstance* o=out+cursor++;
   o->x=rm(rankRot(x,y,z,along),size.x);
   o->y=rm(rankRot(x,y,z,across),size.y);
   o->z=rm(rankRot(x,y,z,rcross(along,across)),size.z);
   if(blocksSword(body,p,o->x,rhi(size.y,size.z))){++body->ranked;--cursor;continue;}
   o->p=p;o->serial=(float)(s->first+a+idx*s->count);
   o->level=(float)j;
   float extra=((1.f-f)*(float)ka->e+f*(float)kb->e)/255.f;
   o->red=j==2?1.f-extra:0.f;
   o->phase=j==2?1.f:(float)c->g/255.f;
   ++counters[j+(idx>=6)];
  }
 }
 return cursor;
}
