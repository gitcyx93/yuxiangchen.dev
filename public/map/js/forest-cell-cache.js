// Static world cells behind the three tiers of the woodland shading. Only
// the frame-dependent blend weight, seam width and leaf season stay on GPU.
export const WOOD_MASS = Object.freeze({
  levels: [{ cell: .26, merge: [26, 12], lean: .8, seam: .45, gap: .75 }, { cell: .8, merge: [15, 7], lean: .9, seam: .4, gap: .85 }, { cell: 2.6, merge: [6, 3], lean: .8, seam: .3, gap: .6 }],
  seam: .28, fine: [4, 9], own: .15, tone: .85, edge: .11, inside: .62, calm: [.7, 1.02], slope: 1.1,
  conifer: { shade: [.8, .88, .96], lean: .55, seam: .7 }, bare: .45 });
export const WOOD_ATTRIBUTES=['aWoodCell0','aWoodCell1','aWoodCell2'];
const f=Math.fround,fract=a=>f(a-Math.floor(a));
const hash=(x,z)=>fract(f(f(Math.sin(f(f(x*f(127.1))+f(z*f(311.7))))*f(43758.5453))));
export function woodCellAt(x,z,level,out,offset=0,centres=null){
  const unit=f(WOOD_MASS.levels[level].cell);
  const qx=f(x/unit),qz=f(z/unit),ix=Math.floor(qx),iz=Math.floor(qz),dx=fract(qx),dz=fract(qz);
  const sx=f(level*17.3+3.1),sz=f(level*5.7+11.9);
  let d1=9,d2=9,ox=0,oz=0,bx=0,bz=0;
  for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
    const cx=ix+a,cz=iz+b,X=f(cx+sx),Z=f(cz+sz);
    const key=cx*2**22+cz; // z fits in 22 bits over the entire map
    let centre=centres?.get(key);
    if(!centre){
      centre=[f(f(hash(X,Z)*f(.7))+f(.15)),f(f(hash(f(X+f(17.3)),f(Z+f(17.3)))*f(.7))+f(.15))];
      centres?.set(key,centre);
    }
    const rx=f(f(a+centre[0])-dx),rz=f(f(b+centre[1])-dz);
    const d=f(f(rx*rx)+f(rz*rz));
    if(d<d1){d2=d1;d1=d;ox=-rx;oz=-rz;bx=cx;bz=cz;}else d2=Math.min(d2,d);
  }
  out[offset]=ox;out[offset+1]=oz;out[offset+2]=f(f(Math.sqrt(d2))-f(Math.sqrt(d1)));
  // Encode availability in the sign: no extra attribute, no loss of lot precision.
  // 0 is treated as cached (zero is a valid lot); missing data use positive 1.
  out[offset+3]=-hash(f(f(bx+sx)+.5),f(f(bz+sz)+.5));
}
export function makeWoodCellCache(maxBytes=256*1024*1024){
  let allocated=0;
  const cache=new WeakMap();
  function get(pos){
    if(!pos?.array||pos.itemSize!==3)return null;
    let row=cache.get(pos);
    if(row?.version===pos.version&&row.count===pos.count)return row.data;
    const bytes=pos.count*48;
    if(!row||row.count!==pos.count){
      if(allocated+bytes>maxBytes)return null;
      row={count:pos.count,data:WOOD_ATTRIBUTES.map(()=>new Float32Array(pos.count*4))};
      allocated+=bytes;cache.set(pos,row);
    }
    // A source tile's trees share most of their neighbouring cell centres.
    // Throw the memo away when the tile is packed; only the attributes live.
    const centres=WOOD_ATTRIBUTES.map(()=>new Map());
    for(let i=0;i<pos.count;i++){
      const x=pos.array[i*3],z=pos.array[i*3+2];
      for(let k=0;k<3;k++)woodCellAt(x,z,k,row.data[k],i*4,centres[k]);
    }
    row.version=pos.version;return row.data;
  }
  return {get,bytes:()=>allocated};
}
