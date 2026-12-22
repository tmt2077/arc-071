// Conservative submesh culling. The worker builds bounds over consecutive runs
// of complete triangles. The index stream and all shader inputs are unchanged.
const STRIDE=1024*3
export function clusterBounds(pos,ix,lo,size,span=STRIDE){
 const lanes=lo?4:3
 if(ix.length<span*14)return new Float32Array(0)
 const boxes=new Float32Array(6*Math.ceil(ix.length/span))
 for(let start=0,j=0;start<ix.length;start+=span,j+=6){
  let ax=Infinity,ay=Infinity,az=Infinity,bx=-Infinity,by=-Infinity,bz=-Infinity
  const end=Math.min(ix.length,start+span)
  for(let h=start;h<end;h++){
   const k=lanes*ix[h],x=pos[k],y=pos[k+1],z=pos[k+2]
   if(x<ax)ax=x;if(x>bx)bx=x
   if(y<ay)ay=y;if(y>by)by=y
   if(z<az)az=z;if(z>bz)bz=z
  }
  if(!lo){
   boxes[j]=(ax+bx)*.5;boxes[j+1]=(ay+by)*.5;boxes[j+2]=(az+bz)*.5
   boxes[j+3]=(bx-ax)*.5+.14;boxes[j+4]=(by-ay)*.5+.14;boxes[j+5]=(bz-az)*.5+.14
   continue
  }
  boxes[j]=lo[0]+(ax+bx)*size[0]/131070;boxes[j+1]=lo[1]+(ay+by)*size[1]/131070;boxes[j+2]=lo[2]+(az+bz)*size[2]/131070
  boxes[j+3]=(bx-ax)*size[0]/131070+.14;boxes[j+4]=(by-ay)*size[1]/131070+.14;boxes[j+5]=(bz-az)*size[2]/131070+.14
 }
 return boxes
}
export function drawTable(boxes,index,span=STRIDE){
 const n=boxes.length/6
 if(!n)return null
 return {boxes,span,indexLength:index.length,scalar:index.BYTES_PER_ELEMENT,active:false,n,
   offsets:new Int32Array(n),counts:new Int32Array(n),replicas:new Int32Array(n),
   upper:new Int32Array(n),planes:new Float64Array(6*7),size:0,elements:0}
}
function inObjectSpace(target,planes,m){
 for(let i=0,j=0;i<6;i++,j+=7){
  const {normal:{x,y,z},constant}=planes[i]
  const a=m[0]*x+m[1]*y+m[2]*z,b=m[4]*x+m[5]*y+m[6]*z,c=m[8]*x+m[9]*y+m[10]*z
  target[j]=a;target[j+1]=b;target[j+2]=c;target[j+3]=m[12]*x+m[13]*y+m[14]*z+constant
  target[j+4]=Math.abs(a);target[j+5]=Math.abs(b);target[j+6]=Math.abs(c)
 }
}

// Bounds for the six individual support terms. Use the same operation order
// and the same FP64 coefficients as the per-cluster predicate.
function bounds96(boxes){
 const v=new Float64Array(12)
 for(let j=0;j<6;j++)v[j]=v[j+6]=boxes[j]
 for(let j=6;j<boxes.length;j+=6)for(let k=0;k<6;k++){
  const n=boxes[j+k]
  if(n<v[k])v[k]=n
  if(n>v[k+6])v[k+6]=n
 }
 return v
}
function planes96(p,e){
 let n=0
 for(let i=0;i<42;i+=7){
  const a=p[i],b=p[i+1],c=p[i+2],d=p[i+3],u=p[i+4],v=p[i+5],w=p[i+6]
  const x=a<0?6:0,y=b<0?7:1,z=c<0?8:2
  if(a*e[x]+b*e[y]+c*e[z]+d+u*e[3]+v*e[4]+w*e[5]>=0)continue
  if(a*e[6-x]+b*e[8-y]+c*e[10-z]+d+u*e[9]+v*e[10]+w*e[11]<0)return -1
  if(n!==i){p[n]=a;p[n+1]=b;p[n+2]=c;p[n+3]=d;p[n+4]=u;p[n+5]=v;p[n+6]=w}
  n+=7
 }
 return n
}
export function insideRanges(table,frustum,rows,tier99=-1){
 const {upper,planes,boxes,replicas,counts,offsets,n,scalar,indexLength}=table
 table.active=false;upper.fill(0)
 let remaining=n
 // Each draw starts with instance zero. Sending the shortest prefix containing all
 // visible instances is conservative even when two copies share a subset of blocks.
 for(let h=rows.length-1;h>=0&&remaining;h--){
  inObjectSpace(planes,frustum.planes,rows[h].matrixWorld.elements)
  const limit96=n>=32?planes96(planes,table.bounds96??=bounds96(boxes)):42
  if(limit96<0)continue
  const cut99=tier99<0?null:rows[h].hide99?.[tier99]
  const omit99=cut99&&indexLength===cut99.length&&table.span===3072?cut99.blocks:null
  if(!limit96&&!omit99){
   if(remaining===n)upper.fill(h+1)
   else for(let i=0;i<n;i++)if(!upper[i])upper[i]=h+1
   break
  }
  block:for(let k=0,j=0;k<n;k++,j+=6){
   if(upper[k]||(omit99&&((omit99[k>>4]>>(k&15))&1)))continue
   const x=boxes[j],y=boxes[j+1],z=boxes[j+2],dx=boxes[j+3],dy=boxes[j+4],dz=boxes[j+5]
   for(let i=0;i<limit96;i+=7){
    if(planes[i]*x+planes[i+1]*y+planes[i+2]*z+planes[i+3]+planes[i+4]*dx+planes[i+5]*dy+planes[i+6]*dz<0)continue block
   }
   upper[k]=h+1;remaining--
  }
 }
 // A group of adjacent clusters may share one draw. An enlarged prefix can
 // only add hidden triangles; it cannot remove any retained one.
 if(tier99>=0&&n>=4&&rows.some(r=>r.hide99?.[tier99])){
  const ranges99=table.cuts99??=new Int32Array((n+1)*4)
  const fee99=3
  let m99=0
  for(let i=0;i<n;){
   const h=upper[i++]
   while(i<n&&upper[i]===h)i++
   const k=++m99*4
   ranges99[k]=i
   let best=ranges99[k-3]+(h?fee99:0),prev=k-4,height=h
   if(h){
    let tallest=h,waste=0
    for(let p=k-4;p>0;p-=4){
     const u=upper[ranges99[p]-1]
     if(u>tallest){waste+=(u-tallest)*(i-ranges99[p]);tallest=u}
     else waste+=(tallest-u)*(ranges99[p]-ranges99[p-4])
     if(waste>=best)break
     if(!u)continue
     const cost=ranges99[p-3]+fee99+waste
     if(cost<=best){best=cost;prev=p-4;height=tallest}
    }
   }
   ranges99[k+1]=best;ranges99[k+2]=prev;ranges99[k+3]=height
  }
  for(let k=m99*4;k>0;){
   const prev=ranges99[k+2]
   if(k-4!==prev)upper.fill(ranges99[k+3],ranges99[prev],ranges99[k])
   k=prev
  }
 }
 let count=0,elements=0
 for(let i=0;i<n;){
  const k=i,t=upper[i++]
  while(i<n&&upper[i]===t)i++
  if(t===0)continue
  const start=k*table.span,end=Math.min(i*table.span,indexLength)
  offsets[count]=start*scalar;counts[count]=end-start;replicas[count]=t
  elements+=(end-start)*t;count++
 }
 // Prefer one full draw to many tiny ranges when the saved work is insignificant.
 const saved=indexLength*rows.length-elements
 if(count&&saved<11000+count*3500)return 0
 table.active=true;table.size=count;table.elements=elements
 return saved/3
}
