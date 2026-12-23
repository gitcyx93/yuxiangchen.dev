// Read-only slices can share one GPU buffer (set an explicit binding size).
// Compare the exact bytes in 32-bit words. One dirty span may bridge only a
// small gap so independent static slices don't inflate streaming traffic.
export function makePackedUpload(parts,maxGap=256){
  let bytes=0;
  const slices=parts.map(([data,alignment])=>{
    if(data.byteLength%4||alignment%4||alignment<4)throw Error('原生上传切片须按字对齐');
    const offset=Math.ceil(bytes/alignment)*alignment,size=data.byteLength;
    bytes=offset+size;
    return {offset,size,words:new Uint32Array(data.buffer,data.byteOffset,size/4)};
  });
  const staged=new Uint32Array(bytes/4),sent=new Uint32Array(bytes/4);
  let initialized=false;
  function flush(queue,buffer,begin,end){
    try{
      queue.writeBuffer(buffer,begin*4,staged,begin,end-begin);
    }catch(error){
      // The next slice may already be staged. Roll back all unsent words
      // so a reverted input cannot leak into a later gap-spanning write.
      staged.set(sent);
      throw error;
    }
    sent.set(staged.subarray(begin,end),begin);
  }
  function upload(queue,buffer){
    let begin=-1,end=0;
    for(const {offset,words} of slices){
      const base=offset/4;
      let low=-1,high=0;
      for(let i=0;i<words.length;i++){
        const at=base+i,v=words[i];
        if(initialized&&sent[at]===v)continue;
        staged[at]=v;
        if(low<0)low=at;
        high=at+1;
      }
      if(low<0)continue;
      if(begin<0||(low-end)*4>maxGap){
        if(begin>=0)flush(queue,buffer,begin,end);
        begin=low;
      }
      end=high;
    }
    if(begin>=0)flush(queue,buffer,begin,end);
    initialized=true;
  }
  return {bytes,slices,upload};
}
