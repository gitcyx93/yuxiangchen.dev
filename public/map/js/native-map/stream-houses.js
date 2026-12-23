// Native core ABI: five vec4f per instance, five i/u32 words per
// drawIndexedIndirect. Keep Three/DOM out of the module worker.
import { HOUSE_SNOW_KIND, snowVertexRadiusSq } from './house-snow-abi.js';
import { HOUSE_VERTEX_FLOATS, packHousePaint } from './house-paint-abi.js';

export const HOUSE_INPUT_FLOATS = 13; // x,y,z,yaw,sx,sy,sz,r,g,b,alpha,delay,reserved
export const HOUSE_INSTANCE_FLOATS = 20;
const TILE = 12, PAGE_ROWS = 1024;

function examine(prototypes) {
  if (!Array.isArray(prototypes) || prototypes.length < 1 || prototypes.length > 4096) throw new TypeError('房屋原型数量无效');
  let vertices=0, indices=0;
  return prototypes.map(p => {
    const { position, normal, index, snow, paint, part, tile } = p;
    if (!(position instanceof Float32Array) || !(normal instanceof Float32Array) || position.length !== normal.length || !position.length || position.length%3 ||
        (index != null && !(index instanceof Uint32Array) && !(index instanceof Uint16Array))) throw new TypeError('房屋原型属性无效');
    const count=position.length/3,indexCount=index?.length??count;
    for(const [attr,length] of [[paint,position.length],[part,count],[tile,position.length]])
      if(attr!=null&&(!(attr instanceof Float32Array)||attr.length!==length||!attr.every(Number.isFinite)))throw new TypeError('房屋绘制属性无效');
    if (!indexCount || indexCount%3) throw new TypeError('房屋原型索引无效');
    if(snow&&(!(snow.lift instanceof Float32Array)||snow.lift.length!==count||
      !(snow.slide instanceof Float32Array)||snow.slide.length!==position.length))throw new TypeError('雪盖变形属性无效');
    const snowDrop=snow?.slide[1]??0;
    let radius=0;
    for (let i=0;i<position.length;i+=3) {
      const x=position[i],y=position[i+1],z=position[i+2];
      if (![x,y,z,normal[i],normal[i+1],normal[i+2]].every(Number.isFinite)) throw new TypeError('房屋原型顶点无效');
      if(snow){
        const lift=snow.lift[i/3],dx=snow.slide[i],dz=snow.slide[i+2];
        if(![lift,dx,dz,snowDrop].every(Number.isFinite)||lift<0||snowDrop<=0||snow.slide[i+1]!==snowDrop)throw new TypeError('雪盖顶点变形无效');
        radius=Math.max(radius,snowVertexRadiusSq(x,y,z,lift,dx,dz,snowDrop));
      }else radius=Math.max(radius,x*x+y*y+z*z);
    }
    if (index) for(const v of index) if(v>=count)throw new RangeError('房屋原型索引越界');
    const out={ p, baseVertex:vertices, firstIndex:indices, indexCount, snowDrop, radius:Math.sqrt(radius) };
    vertices+=count; indices+=indexCount;
    // 真正的上限是显卡单个缓冲的大小，提交前 fitHouseRows（abi.js）已按它挑过；这里只防坏数据。
    if (vertices>27e6 || indices>270e6) throw new RangeError('房屋原型缓冲超限');
    return out;
  });
}

function packAtlas(prototypes) {
  const last=prototypes.at(-1), vertex=new Float32Array((last.baseVertex+last.p.position.length/3)*HOUSE_VERTEX_FLOATS), index=new Uint32Array(last.firstIndex+last.indexCount);
  const bits=new Uint32Array(vertex.buffer);
  for (const { p,baseVertex,firstIndex,indexCount } of prototypes) {
    for (let i=0,j=baseVertex*HOUSE_VERTEX_FLOATS;i<p.position.length;i+=3,j+=HOUSE_VERTEX_FLOATS) {
      vertex[j]=p.position[i];vertex[j+1]=p.position[i+1];vertex[j+2]=p.position[i+2];
      vertex[j+3]=p.snow?p.snow.lift[i/3]:p.normal[i];
      vertex[j+4]=p.snow?p.snow.slide[i]:p.normal[i+1];
      vertex[j+5]=p.snow?p.snow.slide[i+2]:p.normal[i+2];
      bits[j+6]=packHousePaint(p.paint?.[i],p.paint?.[i+1],p.paint?.[i+2],p.part?.[i/3]);
      if(p.tile){vertex[j+7]=p.tile[i];vertex[j+8]=p.tile[i+1];vertex[j+9]=p.tile[i+2];}
    }
    if (p.index) index.set(p.index,firstIndex);
    else for(let i=0;i<indexCount;i++)index[firstIndex+i]=i;
  }
  return { vertex,index };
}

export function openHouseTiles({ prototypes: input, batches, generation = 0, memberIds = null }) {
  const prototypes=examine(input), tiles=new Map(), full=[], accepted=[];
  if (!Array.isArray(batches) || batches.length>20000) throw new TypeError('房屋实例批次无效');
  if (!Number.isSafeInteger(generation) || generation<0 || (memberIds!==null && (!Array.isArray(memberIds) || memberIds.length!==batches.length ||
      new Set(memberIds).size!==memberIds.length || !memberIds.every(v=>Number.isSafeInteger(v)&&v>=0 || typeof v==='string'&&v.length>0&&v.length<=64)))) {
    throw new TypeError('房屋流式代际或成员编号无效');
  }
  for (let b=0;b<batches.length;b++) {
    const batch=batches[b];
    const { prototype,placements,matrices,world,colour,boards,tint }=batch, packed=!!placements;
    if (!Number.isInteger(prototype) || !prototypes[prototype]) throw new TypeError('房屋实例原型无效');
    const raw=packed?placements:matrices, stride=packed?HOUSE_INPUT_FLOATS:16;
    if (!(raw instanceof Float32Array) || raw.length%stride) throw new TypeError('房屋实例属性无效');
    const count=raw.length/stride;
    if (!packed && (!(world instanceof Float64Array) || world.length!==16 || !world.every(Number.isFinite) ||
        !Array.isArray(tint) || tint.length!==3 || !tint.every(Number.isFinite) ||
        (colour!=null&&(!(colour instanceof Float32Array)||colour.length!==count*3||!colour.every(Number.isFinite))) ||
        (boards!=null&&(!(boards instanceof Float32Array)||boards.length!==count||!boards.every(v=>Number.isInteger(v)&&v>=0&&v<=0xffffff))))) throw new TypeError('房屋实例变换或颜色无效');
    if (full.length+count>1e6) throw new RangeError('房屋实例数量超限');
    if (count && memberIds) accepted.push(memberIds[b]);
    for (let i=0;i<raw.length;i+=stride) {
      for (let k=0;k<stride;k++) if(!Number.isFinite(raw[i+k]))throw new TypeError('房屋实例坐标无效');
      const tx=packed?raw[i]:worldRow(world,raw,i+12,0), tz=packed?raw[i+2]:worldRow(world,raw,i+12,2);
      const x=Math.floor(tx/TILE),z=Math.floor(tz/TILE),key=`${x},${z}`;
      if(!tiles.has(key))tiles.set(key,{x,z,rows:[]});
      const row={prototype,batch,offset:i}; full.push(row); tiles.get(key).rows.push(row);
    }
  }
  const pages=new Map(),catalog=[];
  for(const [id,{x,z,rows}] of tiles)for(let i=0;i<rows.length;i+=PAGE_ROWS){
    const key=`${id}:${i/PAGE_ROWS}`, page=rows.slice(i,i+PAGE_ROWS);
    catalog.push({key,count:page.length,x:(x+.5)*TILE,z:(z+.5)*TILE});pages.set(key,page);
  }
  return { catalog, read(key) {
    if(key==='atlas')return {layer:'houses',key,...packAtlas(prototypes),ranges:rangeData(prototypes)};
    if(key==='all')return {kind:'house-packed',generation,memberIds:accepted.slice(),layer:'houses',key,...packAtlas(prototypes),...packInstances(prototypes,full)};
    const page=pages.get(key);
    if(!page)throw new RangeError('未知房屋瓦片');
    return {layer:'houses',key,...packInstances(prototypes,page)};
  } };
}

const worldRow=(w,m,i,r)=>w[r]*m[i]+w[r+4]*m[i+1]+w[r+8]*m[i+2]+w[r+12]*m[i+3];

function rangeData(prototypes) {
  return prototypes.map(({firstIndex,indexCount,baseVertex,snowDrop,p})=>({firstIndex,indexCount,baseVertex,snowDrop,hasTile:!!p.tile,kind:p.snow?HOUSE_SNOW_KIND:p.kind??0}));
}
function packInstances(prototypes, rows) {
  const groups=Array.from({length:prototypes.length},()=>[]);
  for(const row of rows)groups[row.prototype].push(row);
  const instance=new Float32Array(rows.length*HOUSE_INSTANCE_FLOATS),indirect=new Uint32Array(prototypes.length*5),ranges=rangeData(prototypes);
  let visibleBase=0;
  for(let id=0;id<groups.length;id++){
    const g=groups[id],r=ranges[id],radius=prototypes[id].radius;
    Object.assign(r,{visibleBase,count:g.length});
    indirect.set([r.indexCount,0,r.firstIndex,r.baseVertex,0],id*5);
    for (const { batch,offset:i } of g) {
      const at=visibleBase*HOUSE_INSTANCE_FLOATS;
      if(batch.placements) {
        const p=batch.placements,yaw=p[i+3],sx=p[i+4],sy=p[i+5],sz=p[i+6],c=Math.cos(yaw),s=Math.sin(yaw);
        instance[at]=c*sx;instance[at+2]=s*sz;instance[at+3]=p[i];
        instance[at+5]=sy;instance[at+7]=p[i+1];instance[at+8]=-s*sx;instance[at+10]=c*sz;instance[at+11]=p[i+2];
        for(let k=0;k<4;k++)instance[at+12+k]=p[i+7+k];
        instance[at+16]=radius*Math.max(Math.abs(sx),Math.abs(sy),Math.abs(sz));
        instance[at+17]=0; // raw placements have no authored board colour
        // Material kind (not a LOD flag); raw placements declare it on their prototype.
        instance[at+18]=r.kind===1||r.kind===2||r.kind===HOUSE_SNOW_KIND?r.kind:0;
      } else {
        const { matrices:m,world:w,colour,delays,tint }=batch,k=i/16;
        let scale=0;
        for(let j=0;j<4;j++){
          const col=i+j*4, x=worldRow(w,m,col,0),y=worldRow(w,m,col,1),z=worldRow(w,m,col,2);
          instance[at+j]=x;instance[at+j+4]=y;instance[at+j+8]=z;
          if(j<3)scale=Math.max(scale,Math.hypot(x,y,z));
        }
        for(let j=0;j<3;j++)instance[at+12+j]=(colour?.[k*3+j]??1)*tint[j];
        instance[at+15]=batch.city?.[k]??1e8;instance[at+16]=radius*scale;instance[at+17]=batch.boards?.[k]??0;
        instance[at+18]=(batch.sourceSlot??0)*4+(batch.kind===1||batch.kind===2||batch.kind===HOUSE_SNOW_KIND?batch.kind:0);
      }
      instance[at+19]=id;
      visibleBase++;
    }
  }
  return {instance,indirect,ranges,instances:rows.length};
}
