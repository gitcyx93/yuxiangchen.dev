// Traffic colour and sun share the same dense pose buffer. The only rows a
// draw can read are the live prefixes in indirect[]; zero-count and unused
// tails can retain their last uploaded bytes until they become live again.
export function makeActivePoseUpload(state,starts,indirect,rowFloats){
  const uploaded=state.slice();
  const ranges=new Uint32Array(4); // bound queue-call overhead to two writes
  const gap=rowFloats*2;
  return (queue,buffer)=>{
    let used=0;
    for(let page=0;page<starts.length;page++){
      const count=indirect[page*4+1];
      if(count===0)continue;
      const first=starts[page]*rowFloats,end=first+count*rowFloats;
      let lo=first;
      while(lo<end&&Object.is(state[lo],uploaded[lo]))lo++;
      if(lo===end)continue;
      let hi=end;
      while(hi>lo+1&&Object.is(state[hi-1],uploaded[hi-1]))hi--;
      if(used&&(used===ranges.length||lo-ranges[used-1]<=gap))ranges[used-1]=hi;
      else {ranges[used++]=lo;ranges[used++]=hi;}
    }
    for(let i=0;i<used;i+=2){
      const lo=ranges[i],hi=ranges[i+1];
      // writeBuffer's typed-array data offset and size are in elements.
      // Keep the mirror authoritative only after the queue accepted the write.
      queue.writeBuffer(buffer,lo*state.BYTES_PER_ELEMENT,state,lo,hi-lo);
      for(let j=lo;j<hi;j++)uploaded[j]=state[j];
    }
  };
}
