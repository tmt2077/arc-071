// Project the dense vertex stream into the same object-space light field
// as the always-resident receiver. Kd-tree leaves are stored as flat spans.
// Nothing here changes an index, a position, a normal or a UV.
typedef unsigned U;
typedef unsigned short S;
typedef struct { float c[3]; U id; } P;
typedef struct { float lo[3],hi[3]; U start,end,left,right; } Cell;
static P *points;
static Cell *tree;
static U cursor;
static float best;
static U pick;
static inline float low(float a,float b){return a<b?a:b;}
static inline float high(float a,float b){return a>b?a:b;}
static U split(U l,U r){
 U here=cursor++;
 Cell *a=tree+here;
 for(U j=0;j<3;j++)a->lo[j]=a->hi[j]=points[l].c[j];
 for(U i=l+1;i<r;i++)for(U j=0;j<3;j++){
  float x=points[i].c[j];a->lo[j]=low(a->lo[j],x);a->hi[j]=high(a->hi[j],x);
 }
 a->start=l;a->end=r;a->left=0;
 if(r-l<=14)return here;
 U axis=0;
 for(U j=1;j<3;j++)if(a->hi[j]-a->lo[j]>a->hi[axis]-a->lo[axis])axis=j;
 float h=.5f*(a->hi[axis]+a->lo[axis]);
 U m=l;
 for(U i=l;i<r;i++){
  if(points[i].c[axis]<h){P t=points[i];points[i]=points[m];points[m++]=t;}
 }
 if(m==l||m==r)m=(l+r)>>1;
 a->left=split(l,m);a->right=split(m,r);return here;
}
static inline float box(const Cell *q,float x,float y,float z){
 float a=high(0,high(q->lo[0]-x,x-q->hi[0]));
 float b=high(0,high(q->lo[1]-y,y-q->hi[1]));
 float c=high(0,high(q->lo[2]-z,z-q->hi[2]));
 return a*a+b*b+c*c;
}
static inline void test(P p,float x,float y,float z){
 float a=x-p.c[0],b=y-p.c[1],c=z-p.c[2];
 float d=a*a+b*b+c*c;
 if(d<best||(d==best&&p.id<pick)){best=d;pick=p.id;}
}
static void descend(U root,float x,float y,float z){
 Cell q=tree[root];
 if(!q.left){
  for(U i=q.start;i<q.end;i++)test(points[i],x,y,z);
  return;
 }
 float a=box(tree+q.left,x,y,z),b=box(tree+q.right,x,y,z);
 U left=a<=b?q.left:q.right,right=a<=b?q.right:q.left;
 if(low(a,b)<=best)descend(left,x,y,z);
 if(high(a,b)<=best)descend(right,x,y,z);
}
U closest(float *base,U count,const S *keys,U n,const float *span,U *out,void *work){
 if(!count)return 0;
 points=(P*)work;tree=(Cell*)(points+count);
 for(U i=0;i<count;i++){for(U j=0;j<3;j++)points[i].c[j]=base[3*i+j];points[i].id=i;}
 cursor=0;split(0,count);
 const float sx=span[3]/65535.f,sy=span[4]/65535.f,sz=span[5]/65535.f;
 P prior=points[0];
 for(U i=0;i<n;i++){
  const S *v=keys+6*i;
  if(i&&v[0]==v[-6]&&v[1]==v[-5]&&v[2]==v[-4]){out[i]=out[i-1];continue;}
  float x=span[0]+sx*v[0],y=span[1]+sy*v[1],z=span[2]+sz*v[2];
  best=1.e30f;pick=0;test(prior,x,y,z);
  descend(0,x,y,z);out[i]=pick;
  prior.id=pick;
  for(U j=0;j<3;j++)prior.c[j]=base[3*pick+j];
 }
 return cursor;
}
