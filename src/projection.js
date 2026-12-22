import moduleBytes from './probes.wasm'
const instance=WebAssembly.instantiate(moduleBytes)
export async function mapReceivers(support,packed,meta){
 const {memory,__heap_base,closest}=(await instance).instance.exports
 const origin=Number(__heap_base.value),n=packed.length/6,count=support.length/3
 if(!Number.isInteger(n)||!Number.isInteger(count)||count<=0||n<=0)throw Error('lighting field missing')
 const base=origin+32,keys=base+support.byteLength,output=keys+packed.byteLength
 // A binary tree over K vertices has strictly fewer than 2*K nodes.
 const scratch=output+n*4,capacity=scratch+count*(16+2*40)
 if(memory.buffer.byteLength<capacity)memory.grow(Math.ceil((capacity-memory.buffer.byteLength)/65536))
 const b=memory.buffer
 new Float32Array(b,origin,6).set([...meta[0],...meta[1]])
 new Float32Array(b,base,support.length).set(support)
 new Uint16Array(b,keys,packed.length).set(packed)
 const boxes=closest(base,count,keys,n,origin,output,scratch)
 if(!boxes||boxes>=2*count)throw Error('invalid field size')
 // Each request must own its receiver map before yielding to another worker
 // continuation. A later closest() overwrites this heap or grows/detaches it.
 return new Uint32Array(b,output,n).slice()
}
