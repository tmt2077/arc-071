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
export function insideRanges(table,frustum,rows){
 const {upper,planes,boxes,replicas,counts,offsets,n,scalar,indexLength}=table
 table.active=false;upper.fill(0)
 let remaining=n
 // Each draw starts with instance zero. Sending the shortest prefix containing all
 // visible instances is conservative even when two copies share a subset of blocks.
 for(let h=rows.length-1;h>=0&&remaining;h--){
  inObjectSpace(planes,frustum.planes,rows[h].matrixWorld.elements)
  block:for(let k=0,j=0;k<n;k++,j+=6){
   if(upper[k])continue
   const x=boxes[j],y=boxes[j+1],z=boxes[j+2],dx=boxes[j+3],dy=boxes[j+4],dz=boxes[j+5]
   for(let i=0;i<42;i+=7){
    if(planes[i]*x+planes[i+1]*y+planes[i+2]*z+planes[i+3]+planes[i+4]*dx+planes[i+5]*dy+planes[i+6]*dz<0)continue block
   }
   upper[k]=h+1;remaining--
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
