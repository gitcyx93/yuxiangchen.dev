import { LOOK } from '../assets/core/look.js';
import { createNativeMapStream } from './stream-client.js';
import { HOUSE_SNOW_KIND, snowCapAttributes } from './house-snow-abi.js';
import { houseVertexPaint } from './house-paint-abi.js';

function snapshotAttribute(attribute, count, size) {
  if (!attribute || attribute.count<count || attribute.itemSize!==size) throw new TypeError('原生房屋缓冲布局不符');
  if (attribute.array instanceof Float32Array && !attribute.isInterleavedBufferAttribute && !attribute.normalized) {
    return attribute.array.slice(0,count*size);
  }
  const values=new Float32Array(count*size);
  for(let i=0;i<count;i++) for(let j=0;j<size;j++) {
    values[i*size+j]=attribute.getComponent(i,j);
  }
  return values;
}

export function copyNativeHousePrototype(geometry, kind = 0) {
  const p=geometry.getAttribute('position'), n=geometry.getAttribute('normal');
  if (!p || !n || p.itemSize!==3 || n.itemSize!==3 || p.count!==n.count) throw new TypeError('缺少原生房屋几何属性');
  const source=geometry.getIndex(),cap=snowCapAttributes(geometry),{colour,part,tile}=houseVertexPaint(geometry);
  // Do not detach Three's live fallback buffers. Only the owned snapshots
  // cross the worker boundary; the GPU-ready output needs no second copy.
  return {position:snapshotAttribute(p,p.count,3), normal:snapshotAttribute(n,n.count,3), index:source?Uint32Array.from(source.array):null, kind,
    paint:colour?snapshotAttribute(colour,p.count,3):null, part:part?snapshotAttribute(part,p.count,1):null,
    tile:tile?snapshotAttribute(tile,p.count,3):null, snow:cap?{lift:snapshotAttribute(cap.lift,p.count,1),slide:snapshotAttribute(cap.slide,p.count,3)}:null};
}

export function snapshotNativeHouseBatches(rows, { generation = 0, memberIds = rows.map(({ mesh }) => mesh.id) } = {}) {
  const prototypes=[],batches=[],ids=new Map();
  for(let { mesh,proto } of rows){
    if(!ids.has(proto)) { ids.set(proto,prototypes.length); prototypes.push(copyNativeHousePrototype(proto)); }
    mesh.updateWorldMatrix(true,false);
    const boards=mesh.geometry.getAttribute('aBoards'), c=mesh.material.color;
    const kind=mesh.userData.roofSnowCap?HOUSE_SNOW_KIND:mesh.userData.fixedFadeSource?.userData.nativeHouseKind??mesh.material.userData.nativeHouseKind??0;
    const tint=kind===1&&proto.hasAttribute('aPart')&&!mesh.instanceColor?LOOK.houseShade.wallDefault:[c?.r??1,c?.g??1,c?.b??1];
    batches.push({ prototype:ids.get(proto), matrices:snapshotAttribute(mesh.instanceMatrix,mesh.count,16), world:Float64Array.from(mesh.matrixWorld.elements),
      colour:mesh.instanceColor?snapshotAttribute(mesh.instanceColor,mesh.count,3):null, boards:boards?snapshotAttribute(boards,mesh.count,1):null,
      city:mesh.geometry.getAttribute('aCityLimit')?snapshotAttribute(mesh.geometry.getAttribute('aCityLimit'),mesh.count,1):null,
      sourceSlot:batches.length,tint,kind });
  }
  if (!Array.isArray(memberIds) || memberIds.length!==batches.length) throw new TypeError('房屋源成员与快照不符');
  return {prototypes,batches,generation,memberIds:memberIds.slice()};
}

// Direct drop-in for native-map makeBridge(...,{pack}); instantiate once and
// call pack.dispose() with the render bridge. Native upload owns the typed result.
export function makeNativeHouseWorkerPacker(options) {
  let client;
  const pack=async (rows, receipt) => {
    client??=createNativeMapStream(options);
    const input=snapshotNativeHouseBatches(rows,receipt);
    const {stream}=await client.openHouses(input);
    try {
      const data=await client.read(stream,'all');
      if(data.kind!=='house-packed' || data.generation!==input.generation || !Array.isArray(data.memberIds) || data.memberIds.length!==input.memberIds.length ||
          !data.memberIds.every((id,i)=>id===input.memberIds[i])) throw new Error('房屋后台回执与提交成员不符');
      return data;
    } finally { await client.close(stream).catch(()=>{}); }
  };
  pack.dispose=()=>client?.dispose();
  return pack;
}
