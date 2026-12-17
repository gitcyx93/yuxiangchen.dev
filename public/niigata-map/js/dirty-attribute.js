// Accumulate the smallest enclosing span while filling the authoritative CPU
// array. This bounds writes to one range per attribute, even with many cars.
const dirty=new WeakMap();
export function writeDirtyFloats(attribute,offset,source,start=0,count=source.length-start){
  const dst=attribute.array;
  let lo=-1,hi=0;
  for(let i=0;i<count;i++){
    const at=offset+i,next=Math.fround(source[start+i]);
    if(Object.is(dst[at],next))continue;
    dst[at]=next;if(lo<0)lo=at;hi=at+1;
  }
  if(lo<0)return false;
  let range=dirty.get(attribute);
  if(range){range.start=Math.min(range.start,lo);range.end=Math.max(range.end,hi);}
  else dirty.set(attribute,{start:lo,end:hi});
  return true;
}
export function publishDirtyAttribute(attribute){
  const pending=dirty.get(attribute);
  if(!pending)return false;
  // Being culled can delay GPU upload across multiple CPU publications. Keep
  // the old unpublished interval too; Three itself clears uploaded ranges.
  let {start,end}=pending;
  for(const range of attribute.updateRanges){start=Math.min(start,range.start);end=Math.max(end,range.start+range.count);}
  attribute.clearUpdateRanges();attribute.addUpdateRange(start,end-start);attribute.needsUpdate=true;
  dirty.delete(attribute);return true;
}
