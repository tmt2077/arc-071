// Post-contact for the two outer panels. Input positions are the current
// pose in character space. This pass never feeds velocity back into the solver.
struct FoldPoint {float x,y,z;};
typedef struct FoldPoint FP;
static inline FP fp(float x,float y,float z){FP p={x,y,z};return p;}
static inline FP fsum(FP a,FP b){return fp(a.x+b.x,a.y+b.y,a.z+b.z);}
static inline FP fsub(FP a,FP b){return fp(a.x-b.x,a.y-b.y,a.z-b.z);}
static inline FP fscale(FP a,float v){return fp(a.x*v,a.y*v,a.z*v);}
static inline float fdot(FP a,FP b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static inline FP fcross(FP a,FP b){return fp(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
static inline float flarger(float a,float b){return a>b?a:b;}
static inline float flower(float a,float b){return a<b?a:b;}
static inline float fclamp(float a){return flarger(0.f,flower(1.f,a));}
static inline float froot(float x){
#ifdef __cplusplus
 return FMath::Sqrt(x);
#else
 return __builtin_sqrtf(x);
#endif
}
static inline FP fnorm(FP a){return fscale(a,1.f/froot(flarger(1.e-8f,fdot(a,a))));}
enum { FoldWide=72,FoldTall=88,FoldCount=333,FoldFront=224,FoldRight=544,FoldLeft=531 };
typedef struct {FP at,x,y,z;} FoldBasis;
static inline FP fproj(FoldBasis b,FP in){
 FP d=fsub(in,b.at);
 return fp(fdot(d,b.x),fdot(d,b.y),fdot(d,b.z));
}
// Max-plus splatting. The rounded footprint encloses neighboring triangles,
// yet the two knees remain independent during a wide step.
static void fstamp(float* grid,FP p,float margin){
 const float step=5.f;
 const float u=p.y/step+36.f,v=p.z/step+55.f;
 const int y0=(int)(u+.5f),z0=(int)(v+.5f);
 if(y0<3||y0>=FoldWide-3||z0<3||z0>=FoldTall-3)return;
 for(int z=z0-3;z<=z0+3;z++){
  float dz=z-v;
  for(int y=y0-3;y<=y0+3;y++){
   float dy=y-u,rad=dz*dz+dy*dy;
   if(rad>11.2f)continue;
   int at=z*FoldWide+y;
   grid[at]=flarger(grid[at],p.x+margin-.87f*rad);
  }
 }
}
static inline float fdepth(const float* grid,FP p){
 float u=p.y*.2f+36.f,v=p.z*.2f+55.f;
 int x=(int)u,y=(int)v;
 if(x<0||x>=FoldWide-1||y<0||y>=FoldTall-1)return -1000.f;
 float a=u-x,b=v-y;
 const float* t=grid+x+FoldWide*y;
 // Smoothly attenuate samples near a boundary. Empty bins contribute no constraint.
 float m=flarger(flarger(t[0],t[1]),flarger(t[FoldWide],t[FoldWide+1]))-6.f;
 return (1-b)*((1-a)*flarger(m,t[0])+a*flarger(m,t[1]))+b*((1-a)*flarger(m,t[FoldWide])+a*flarger(m,t[FoldWide+1]));
}
static inline float fweight(const float* labels,int j){return fclamp(labels[4*j+3]*.08f);}
static void pressPanel(const float* grid, FoldBasis basis, const FP* points,int n, const float* marks,const float* links,int nl,FP* fix){
 FP pos[FoldCount],freePos[FoldCount];
 for(int i=0;i<n;i++)pos[i]=freePos[i]=fproj(basis,points[i]);
 for(int k=0;k<8;k++){
  for(int j=0;j<nl;j++){
   int a=(int)links[j*3],b=(int)links[j*3+1];
   float wa=fweight(marks,a),wb=fweight(marks,b);
   FP e=fsub(pos[b],pos[a]);
   float dist=froot(flarger(1.e-5f,fdot(e,e)));
   float rest=links[j*3+2];
   if(dist<rest*1.014f||wa+wb<.001f)continue;
   FP diff=fscale(e,.83f*(1.f-rest/dist)/(wa+wb));
   pos[a]=fsum(pos[a],fscale(diff,wa));pos[b]=fsub(pos[b],fscale(diff,wb));
  }
  for(int i=0;i<n;i++){
   float w=fweight(marks,i);
   if(w<.0001f)continue;
   FP p=pos[i];
   float depth=fdepth(grid,p),reach=depth-freePos[i].x;
   // A panel pushed back by a knee cannot remain trapped behind it.
   if(reach>0.f){
    float push=flower(reach,flower(96.f,marks[4*i+3]+13.f));
    float lift=flower(push*.155f,9.f);
    p.z=flarger(p.z,freePos[i].z+lift*w);
    depth=fdepth(grid,p);
    float x=flower(flarger(depth,freePos[i].x+push*.89f),freePos[i].x+push+8.f);
    p.x=flarger(p.x,freePos[i].x+(x-freePos[i].x)*w);
   }
   pos[i]=p;
  }
 }
 for(int i=0;i<n;i++){
  FP delta=fsub(pos[i],freePos[i]);
  fix[i]=fsum(fsum(fscale(basis.x,delta.x),fscale(basis.y,delta.y)),fscale(basis.z,delta.z));
 }
}
static void drapeLayers(const float* guide,const FP* p1,const FP* p2,const FP* p3,const FP* p4,FP* shift1,FP* shift2){
 const float* m1=guide+2;
 const float* m2=m1+4*FoldCount;
 const float* links=m2+4*FoldFront;
 int n1=(int)guide[0],n2=(int)guide[1];
 // Reconstruct a moving waist frame from the fixed anchors, valid even
 // when a roll or an airborne skill takes the pelvis off the world vertical.
 FP top=fp(0,0,0),mid=fp(0,0,0),side=fp(0,0,0);
 int highN=0,midN=0;
 for(int i=0;i<FoldCount;i++)if(m1[4*i+3]<=.0001f){top=fsum(top,p1[i]);highN++;}
 top=fscale(top,1.f/(float)highN);
 for(int i=0;i<FoldFront;i++)if(m2[4*i+3]<=.0001f){mid=fsum(mid,p2[i]);midN++;}
 mid=fscale(mid,1.f/(float)midN);
 for(int i=0;i<FoldFront;i++)if(m2[4*i+3]<=.0001f)side=fsum(side,fscale(fsub(p2[i],mid),m2[4*i+1]));
 FoldBasis b;
 b.at=mid;b.z=fnorm(fsub(top,mid));b.x=fnorm(fcross(side,b.z));b.y=fnorm(fcross(b.z,b.x));
 float grid[FoldWide*FoldTall];
 for(int i=0;i<FoldWide*FoldTall;i++)grid[i]=-1000.f;
 for(int j=0;j<FoldRight;j++)fstamp(grid,fproj(b,p3[j]),4.67f);
 for(int j=0;j<FoldLeft;j++)fstamp(grid,fproj(b,p4[j]),4.67f);
 pressPanel(grid,b,p2,FoldFront,m2,links+n1*3,n2,shift2);
 for(int j=0;j<FoldFront;j++)fstamp(grid,fproj(b,fsum(p2[j],shift2[j])),2.47f);
 pressPanel(grid,b,p1,FoldCount,m1,links,n1,shift1);
}
