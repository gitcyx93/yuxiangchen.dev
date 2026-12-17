import { CROWN_HALF_WIDTH, CROWN_LOBES } from './crown.js';

export const FOREST_INSTANCE_BYTES=32, FOREST_VERTEX_BYTES=16, FOREST_TIERS=3;

// Unit-height silhouettes, shared by every tile. Tier 0 gets actual volume;
// tier 1 is two crossed cards; tier 2 rotates a single card toward the camera.
function silhouettes(crownSides,trunkSides){
  const v=[],i=[],ranges=[];
  const range=draw=>{
    const firstIndex=i.length;
    draw(); ranges.push({firstIndex,indexCount:i.length-firstIndex});
  };
  const vertex=(x,y,z,u)=>{const at=v.length/4;v.push(x,y,z,u);return at;};
  range(()=>{
    for(const [x,y,r,h] of CROWN_LOBES){
      const top=vertex(x,y+h,0,1), bottom=vertex(x,y-h,0,-1), rings=[];
      for(const latitude of [-Math.PI/6,Math.PI/6]){
        const ring=[];
        for(let k=0;k<crownSides;k++){
          const a=k*Math.PI/(crownSides/2),q=Math.cos(latitude)*r;
          ring.push(vertex(x+Math.cos(a)*q,y+Math.sin(latitude)*h,Math.sin(a)*q,Math.sin(latitude)));
        }
        rings.push(ring);
      }
      const [a,b]=rings;
      for(let k=0;k<crownSides;k++){
        const j=(k+1)%crownSides;i.push(bottom,a[k],a[j],a[k],b[k],a[j],a[j],b[k],b[j],b[j],b[k],top);
      }
    }
    for(let k=0;k<trunkSides;k++){
      const a=k*Math.PI*2/trunkSides,b=(k+1)*Math.PI*2/trunkSides,r=.027;
      const s=vertex(Math.cos(a)*r,0,Math.sin(a)*r,-2),t=vertex(Math.cos(b)*r,0,Math.sin(b)*r,-2);
      i.push(s,t,vertex(Math.cos(b)*r*.6,.55,Math.sin(b)*r*.6,-2),s,v.length/4-1,vertex(Math.cos(a)*r*.6,.55,Math.sin(a)*r*.6,-2));
    }
  });
  function card(zAxis){
    const b=v.length/4;
    for(const [u,y] of [[-1,0],[1,0],[1,1],[-1,1]])vertex(zAxis?0:u*CROWN_HALF_WIDTH,y,zAxis?u*CROWN_HALF_WIDTH:0,u);
    i.push(b,b+1,b+2,b,b+2,b+3);
  }
  range(()=>{card(false);card(true);});range(()=>card(false));
  return {vertex:Float32Array.from(v),index:Uint32Array.from(i),ranges};
}

export function packForestTiles({tiles,generation,geometry}){
  const {crownSides,trunkSides}=geometry??{};
  if(![crownSides,trunkSides].every(n=>Number.isInteger(n)&&n>=3&&n<=12))throw Error('森林轮廓档位无效');
  if(!Number.isSafeInteger(generation)||generation<0||!Array.isArray(tiles)||!tiles.length)throw Error('森林流代际无效');
  let n=0;
  const ids=new Set();
  for(const {id,n:count,position,info,low} of tiles){
    if(!Number.isSafeInteger(id)||ids.has(id)||!Number.isSafeInteger(count)||count<1||
        !(position instanceof Float32Array)||position.length!==count*3||!(info instanceof Float32Array)||info.length!==count*4||
        !(low instanceof Float32Array)||low.length!==count)throw Error('森林瓦片格式无效');
    ids.add(id);n+=count;
    if(n>1_000_000)throw Error('森林实例超出单层上限');
  }
  const instance=new Float32Array(n*8);
  let out=0;
  for(const {n:count,position,info,low} of tiles)for(let i=0;i<count;i++){
    const p=i*3,f=i*4, x=position[p],y=position[p+1],z=position[p+2],h=info[f];
    const kind=info[f+1],tone=info[f+2],band=info[f+3],short=low[i];
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||!Number.isFinite(h)||h<=0||
        !Number.isFinite(kind)||!Number.isFinite(tone)||!Number.isFinite(band)||!Number.isFinite(short))throw Error('森林实例值无效');
    instance[out++]=x;instance[out++]=y;instance[out++]=z;instance[out++]=h;
    instance[out++]=kind;instance[out++]=tone;instance[out++]=band;instance[out++]=short;
  }
  return {kind:'forest-packed',generation,memberIds:[...ids],n,instance,...silhouettes(crownSides,trunkSides)};
}
