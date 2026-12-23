// Only for the live, opaque canopy prefix, after species, LOD, occupancy and
// transition proxies have all been decided. Never sort the county-wide buffer.
// View depth is clip w; the live batches end at 31 map units. Bin at 1/32 of
// a unit so minor view changes and equal depths keep the source order.
const SLICES=1024,starts=new Uint32Array(SLICES);
let bins=new Uint16Array(0),rows=new Uint32Array(0),copy=new Float32Array(0);

export function orderCrownPrefix(data,n,e){
  if(n<2)return;
  if(n>bins.length){
    const capacity=2**Math.ceil(Math.log2(n));
    bins=new Uint16Array(capacity);rows=new Uint32Array(capacity);copy=new Float32Array(4*capacity);
  }
  const root=data[0];let first=SLICES,last=0,sorted=true;
  starts.fill(0);
  for(let i=0;i<n;i++){
    const k=4*i;
    const z=e[3]*root[k]+e[7]*(root[k+1]+.6*root[k+3])+e[11]*root[k+2]+e[15];
    const bin=Math.min(SLICES-1,Math.max(0,(z*32)|0));
    if(bin<last)sorted=false;
    first=Math.min(first,bin);last=Math.max(last,bin);
    bins[i]=bin;starts[bin]++;
  }
  if(sorted)return;
  let count=0;
  for(let i=first;i<=last;i++){
    const size=starts[i];starts[i]=count;count+=size;
  }
  for(let i=0;i<n;i++)rows[starts[bins[i]]++]=i;
  // One permutation for rootH, treeDye, turnGap and openingStage. Keep the
  // backing buffers, update ranges and unused capacity exactly as supplied.
  for(let channel=0;channel<3;channel++){
    const attr=data[channel];
    for(let i=0;i<n;i++){
      const a=4*rows[i],b=4*i;
      copy[b]=attr[a];copy[b+1]=attr[a+1];copy[b+2]=attr[a+2];copy[b+3]=attr[a+3];
    }
    attr.set(copy.subarray(0,n*4));
  }
  const stage=data[3];
  for(let i=0;i<n;i++)copy[i]=stage[rows[i]];
  stage.set(copy.subarray(0,n));
}
