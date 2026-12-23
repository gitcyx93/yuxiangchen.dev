import { Matrix4 } from 'three';
import { LOOK } from '../assets/core/look.js';
import { HOUSE_SNOW_KIND, snowCapAttributes, snowVertexRadiusSq } from './house-snow-abi.js';
import { HOUSE_VERTEX_FLOATS, houseVertexPaint, packHousePaint } from './house-paint-abi.js';

export const FRAME_BYTES = 128, INSTANCE_BYTES = 80, VERTEX_BYTES = HOUSE_VERTEX_FLOATS*4, INDIRECT_BYTES = 20, BATCH_BYTES = 16;
const UINT_MAX = 0xffffffff;
const atlasIds=new WeakMap();let nextAtlasId=0;
const identity=o=>{if(!o)return 0;let id=atlasIds.get(o);if(!id){id=++nextAtlasId;atlasIds.set(o,id);}return id;};
const attrKey=a=>a?[identity(a),identity(a.array),a.version??a.data?.version??0,a.count,a.itemSize,+a.normalized].join(':'):'-';
// Both producers assign batch ids in first-source order. Includes resource
// identity and upload generation; an instance-only change leaves it intact.
export function houseAtlasKey(rows) {
  const seen=new Set(), keys=[];
  for(const {proto} of rows)if(!seen.has(proto)){
    seen.add(proto);keys.push([identity(proto),...['position','normal','aSnowLift','aSnowSlide','color','aPart','aTile'].map(k=>attrKey(proto.getAttribute(k))),attrKey(proto.index)].join(','));
  }
  return keys.join(';');
}

export function packFrame(out, viewProjection, eye, lightDir, lightColour, {height,time=0,night,snow,distance=0,snowLies=0,snowSlide=0},targetHeight=height) {
  out.set(viewProjection.elements,0);
  out[16]=eye.x;out[17]=eye.y;out[18]=eye.z;out[19]=targetHeight;
  out[20]=lightDir.x;out[21]=lightDir.y;out[22]=lightDir.z;out[23]=snowSlide;
  out[24]=lightColour.r;out[25]=lightColour.g;out[26]=lightColour.b;out[27]=distance;
  out[28]=time;out[29]=night;out[30]=snow;out[31]=snowLies;
  return out;
}

export function packDrawRanges(ranges,stride) {
  const out=new Uint32Array(stride*ranges.length/4), f=new Float32Array(out.buffer);
  for(let i=0;i<ranges.length;i++){
    const at=i*stride/4;out[at]=ranges[i].visibleBase;f[at+1]=ranges[i].snowDrop??0;out[at+2]=ranges[i].hasTile?1:0;
  }
  return out;
}

// 一张图的房屋原型共用一个顶点缓冲和一个索引缓冲。装不下的原型连同它的实例留给 Three 画，
// 不能让一栋太细的房子使整层报错、全图的房子都退回慢路径。
export function fitHouseRows(rows,{maxBufferSize=Infinity,maxStorageBufferBindingSize=Infinity}={}) {
  const taken=new Map();let vertices=0,indices=0,instances=0;
  return rows.filter(({mesh,proto})=>{
    if(!taken.has(proto)){
      const v=proto.getAttribute('position').count,i=proto.index?.count??v;
      const fits=(vertices+v)*VERTEX_BYTES<=maxBufferSize&&(indices+i)*4<=maxBufferSize;
      if(fits){vertices+=v;indices+=i;}
      taken.set(proto,fits);
    }
    if(!taken.get(proto)||(instances+mesh.count)*INSTANCE_BYTES>Math.min(maxBufferSize,maxStorageBufferBindingSize))return false;
    instances+=mesh.count;return true;
  });
}

// First producer is the existing house loader. A worker producer can hand off
// exactly these typed arrays and draw ranges without extending the render bridge.
export function packHouseBatches(rows) {
  const slots=new Map(rows.map(({mesh},i)=>[mesh,i]));
  const groups = new Map();
  for (const {mesh,proto} of rows) {
    if (!groups.has(proto)) groups.set(proto,{proto,meshes:[],count:0});
    const group=groups.get(proto);group.meshes.push(mesh);group.count+=mesh.count;
  }
  let vertices=0, indices=0, instances=0;
  for (const g of groups.values()) {
    const p=g.proto.getAttribute('position');
    Object.assign(g,{firstIndex:indices,indexCount:g.proto.index?.count??p.count,baseVertex:vertices,visibleBase:instances});
    vertices+=p.count;indices+=g.indexCount;instances+=g.count;
  }
  if (vertices>0x7fffffff || indices>UINT_MAX || instances>UINT_MAX) throw new RangeError('原生地图缓冲索引超限');
  const vertex=new Float32Array(vertices*HOUSE_VERTEX_FLOATS), index=new Uint32Array(indices), instance=new Float32Array(instances*20);
  const bits=new Uint32Array(vertex.buffer);
  const indirect=new Uint32Array(groups.size*5), ranges=[];
  const matrix=new Matrix4();let prototypeID=0;
  for (const g of groups.values()) {
    const p=g.proto.getAttribute('position'), n=g.proto.getAttribute('normal');
    const cap=snowCapAttributes(g.proto), {colour:paint,part,tile}=houseVertexPaint(g.proto);
    let r=0;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i), at=(g.baseVertex+i)*HOUSE_VERTEX_FLOATS;
      vertex[at]=x;vertex[at+1]=y;vertex[at+2]=z;
      bits[at+6]=packHousePaint(paint?.getX(i),paint?.getY(i),paint?.getZ(i),part?.getX(i));
      if(tile){vertex[at+7]=tile.getX(i);vertex[at+8]=tile.getY(i);vertex[at+9]=tile.getZ(i);}
      if(cap){
        const lift=vertex[at+3]=cap.lift.getX(i), dx=vertex[at+4]=cap.slide.getX(i), dz=vertex[at+5]=cap.slide.getZ(i);
        r=Math.max(r,snowVertexRadiusSq(x,y,z,lift,dx,dz,cap.drop));
      }else{
        vertex[at+3]=n.getX(i);vertex[at+4]=n.getY(i);vertex[at+5]=n.getZ(i);
        r=Math.max(r,x*x+y*y+z*z);
      }
    }
    r=Math.sqrt(r);
    const src=g.proto.index;
    for(let i=0;i<g.indexCount;i++)index[g.firstIndex+i]=src?src.getX(i):i;
    let id=g.visibleBase;
    for(const mesh of g.meshes) {
      mesh.updateWorldMatrix(true,false);
      const boards=mesh.geometry.getAttribute('aBoards'), city=mesh.geometry.getAttribute('aCityLimit'), c=mesh.instanceColor, colour=mesh.material.color;
      const kind=mesh.userData.roofSnowCap?HOUSE_SNOW_KIND:mesh.userData.fixedFadeSource?.userData.nativeHouseKind??mesh.material.userData.nativeHouseKind??0;
      const wall=kind===1&&part&&!c?LOOK.houseShade.wallDefault:null;
      for(let i=0;i<mesh.count;i++,id++) {
        mesh.getMatrixAt(i,matrix);matrix.premultiply(mesh.matrixWorld);
        const e=matrix.elements, at=id*20;
        // JS matrix is column-major; ABI rows are chosen for three dot products.
        instance.set([e[0],e[4],e[8],e[12], e[1],e[5],e[9],e[13], e[2],e[6],e[10],e[14]],at);
        instance[at+12]=wall?.[0]??(c?c.getX(i):1)*(colour?.r??1);
        instance[at+13]=wall?.[1]??(c?c.getY(i):1)*(colour?.g??1);
        instance[at+14]=wall?.[2]??(c?c.getZ(i):1)*(colour?.b??1);
        instance[at+15]=city?.getX(i)??1e8;
        instance[at+16]=r*Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
        instance[at+17]=boards?.getX(i)??0; // fixed fade is already 1; this slot carries RGB24 boards
        instance[at+18]=slots.get(mesh)*4+kind;
        instance[at+19]=prototypeID;
      }
    }
    indirect.set([g.indexCount,0,g.firstIndex,g.baseVertex,0],prototypeID*5);
    ranges.push({firstIndex:g.firstIndex,indexCount:g.indexCount,baseVertex:g.baseVertex,visibleBase:g.visibleBase,count:g.count,snowDrop:cap?.drop??0,hasTile:!!tile});
    prototypeID++;
  }
  return {vertex,index,instance,indirect,ranges,instances};
}
