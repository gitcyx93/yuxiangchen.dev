import { HOUSE_VERTEX_FLOATS as STRIDE } from './house-paint-abi.js';

// Opaque upright walls are single-sided. Keep the original range and append
// two stable subsequences: without bottom faces / without top faces. Never
// assume all vertices on a roof, snow cap or arbitrary mesh are one-sided.
export function houseFaceAtlas(vertex,index,ranges,limit){
  if(index.byteLength*3>limit||ranges.reduce((n,r)=>n+r.indexCount,0)>index.length)return {index,spans:null};
  const packed=new Uint32Array(index.length*3);packed.set(index);
  let cursor=index.length;
  const spans=ranges.map(({firstIndex:first,indexCount:n,baseVertex:base,snowDrop})=>{
    if(snowDrop)return null;
    const start=cursor;
    let middle;
    for(const side of [1,-1]){
      if(side<0)middle=cursor;
      for(let j=first;j<first+n;j+=3){
        const a=(base+index[j])*STRIDE,b=(base+index[j+1])*STRIDE,c=(base+index[j+2])*STRIDE;
        if(vertex[a+1]===vertex[b+1]&&vertex[a+1]===vertex[c+1]){
          const y=(vertex[b+2]-vertex[a+2])*(vertex[c]-vertex[a])-(vertex[b]-vertex[a])*(vertex[c+2]-vertex[a+2]);
          if(y*side<0)continue;
        }
        packed[cursor++]=index[j];packed[cursor++]=index[j+1];packed[cursor++]=index[j+2];
      }
    }
    if(cursor===start+2*n){cursor=start;return null;}
    return {start,middle,end:cursor};
  });
  return {index:packed.subarray(0,cursor),spans};
}

// A Y flip, lean or mirrored placement can reverse the winding. In those
// cases the hardware still clips the real faces. Do not trim the index list.
export function houseFaceLimits(spans,instance,ranges,bodies){
  const limits=[];
  if(spans)for(let i=0;i<ranges.length;i++){
    if(!spans[i]||!bodies[i])continue;
    const {visibleBase,count,indexCount,firstIndex}=ranges[i];
    let top=-Infinity;
    for(let j=visibleBase*20;j<(visibleBase+count)*20;j+=20){
      if(instance[j+4]||instance[j+6]||instance[j+5]<=0||
          instance[j]*instance[j+10]<=instance[j+2]*instance[j+8]){top=Infinity;break;}
      top=Math.max(top,instance[j+7]+instance[j+16]);
    }
    if(!Number.isFinite(top))continue;
    const {start,middle,end}=spans[i];
    limits.push({i,top:top+.02,full:Uint32Array.of(indexCount,0,firstIndex),
      colour:Uint32Array.of(middle-start,0,start),sun:Uint32Array.of(end-middle,0,middle)});
  }
  return limits;
}

// The classifier owns word 1 (the current GPU instance count). Only change
// the two index words, and only on a transition, not on every pan.
export function houseFaceSelector(limits,queue,args,sun=false){
  const selected=new Uint8Array(limits.length);
  return (frame,faces)=>{
    const above=frame&&(sun?frame[3]===0&&frame[7]===0&&frame[11]===0&&frame[8]*frame[1]-frame[0]*frame[9]>1e-9:
      frame[19]>0&&frame[7]<0&&frame[8]*frame[1]-frame[0]*frame[9]>1e-9);
    for(let j=0;j<limits.length;j++){
      const row=limits[j],use=!!above&&(sun?!!faces[row.i]:frame[17]>row.top);
      if(selected[j]===+use)continue;
      const data=use?(sun?row.sun:row.colour):row.full;
      queue.writeBuffer(args,row.i*20,data,0,1);
      queue.writeBuffer(args,row.i*20+8,data,2,1);
      selected[j]=+use;
    }
  };
}
