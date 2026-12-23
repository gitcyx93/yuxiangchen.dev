import {Box3,BufferAttribute,BufferGeometry,Frustum,InstancedBufferAttribute,InstancedMesh,Material,Matrix4,Object3D,REVISION} from 'three';
import {IndirectStorageBufferAttribute,StorageInstancedBufferAttribute} from 'three/webgpu';
import {hasMorphAttributes} from './batch-attributes.js';

// Keep one set of matrices per field tile. Consecutive visible cells share a single
// indirect draw; the camera and the sun choose independently, without repacking poses.
// Interleave the four bits of each tile-local coordinate so neighbours stay
// together even when a diagonal edge cuts across many rows of the 16×16 grid.
function spreadCell(i){
  i&=0xf;
  i=(i|(i<<2))&0x33;
  return (i|(i<<1))&0x55;
}
export function orderHasaCells(items,side){
  const cells=new Map();
  for(const item of items){
    const key=spreadCell(Math.floor(item.x/side))|(spreadCell(Math.floor(item.z/side))<<1);
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(item);
  }
  const ranges=[];let first=0;
  for(const key of [...cells.keys()].sort((a,b)=>a-b)){
    const row=cells.get(key);
    ranges.push({first,end:first+row.length,box:new Box3()});
    for(const item of row)items[first++]=item;
  }
  return ranges;
}
const hasaMatrix=new Matrix4(),hasaBox=new Box3(),hasaView=new Frustum();
const hasaLocal=new Matrix4();
export function prepareHasaTile(mesh,ranges,mark,shadowStep=0){
  const g=mesh.geometry,n=ranges.length,vertices=g.attributes.position.count;
  g.computeBoundingBox();
  if(mark)g.setIndex(mark);
  const stride=mark?5:4,block=stride*n*(n+1)/2;
  const commands=new Uint32Array(mark?2*block:block);
  let span=0,smallShadow=false;
  const height=shadowStep||mesh.userData.villageHeight;
  for(let j=0;j<n;j++){
    const cell=ranges[j],{first,end,box}=cell;
    cell.height=0;
    for(let i=first;i<end;i++){
      mesh.getMatrixAt(i,hasaMatrix);
      box.union(hasaBox.copy(g.boundingBox).applyMatrix4(hasaMatrix));
      if(mark)cell.height=Math.max(cell.height,height*hasaMatrix.elements[5]);
    }
    span=Math.max(span,cell.height);
    for(let i=0;i<=j;i++){
      const base=ranges[i].first,count=end-base,at=stride*(j*(j+1)/2+i);
      if(mark){
        commands.set([vertices,count,0,0,base],at);
        commands.set([mark.count-vertices,count,vertices,0,base],block+at);
      }else commands.set([vertices,count,0,base],at);
    }
  }
  const main=[],sun=[];
  g.setIndirect(new IndirectStorageBufferAttribute(commands,stride),main);
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    const shadow=scene.overrideMaterial?.isShadowPassMaterial,offsets=shadow?sun:main;
    g.indirectOffset=offsets;offsets.length=0;
    hasaLocal.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
    hasaMatrix.multiplyMatrices(camera.projectionMatrix,hasaLocal);
    hasaView.setFromProjectionMatrix(hasaMatrix,camera.coordinateSystem,camera.reversedDepth);
    const scale=mark&&.5*camera.projectionMatrix.elements[5]*(shadow?renderer.getRenderTarget().height:innerHeight);
    // Sun texels have one size across a tile. Test the largest clump once,
    // not every plant; slightly different heights must not fragment a row.
    if(shadow&&mark)smallShadow=span*scale<(shadowStep?(smallShadow?2.5:2):(smallShadow?8:6));
    const m=hasaLocal.elements;
    let start=-1,lod=0;
    for(let j=0;j<=n;j++){
      const cell=ranges[j],visible=j<n&&hasaView.intersectsBox(cell.box);
      let form=shadow&&smallShadow?block:0;
      if(visible&&mark&&!shadow&&!shadowStep){
        const {min,max}=cell.box;
        const depth=camera.isOrthographicCamera?1:-m[14]-m[2]*(m[2]<0?min:max).x
          -m[6]*(m[6]<0?min:max).y-m[10]*(m[10]<0?min:max).z;
        cell.small=cell.height*scale<(cell.small?8:6)*depth;
        if(cell.small)form=block;
      }
      if(start>=0&&(!visible||form!==lod)){
        offsets.push(4*(lod+stride*(j*(j-1)/2+start)));start=-1;
      }
      if(visible&&start<0){start=j;lod=form;}
    }
  };
  mesh.onAfterShadow=()=>{g.indirectOffset=main;};
}

const registered=new WeakMap(),hooks=Object3D.prototype,names=['position','normal','color','aDelay'];
export function registerHouseColourTile(mesh,tile,source){
  // Distant yards enter one at a time. Switching to indexed indirect draws
  // on the second yard compiles another pipeline for every material at once.
  if(mesh.userData.tier==='lodfar')return;
  const material=mesh.material;
  registered.set(mesh,{tile,source,material,version:material.version,defines:JSON.stringify(material.defines??{})});
}
export function houseColourBatchSupported(renderer,search=globalThis.location?.search){
  const q=new URLSearchParams(search),backend=renderer.backend;
  return REVISION==='186'&&q.get('housecolourbatch')!=='0'&&q.get('housebatch')!=='on'&&
    !q.has('gpuPath')&&!q.has('nativeCuts')&&!renderer.highPrecision&&backend?.isWebGPUBackend===true&&
    backend.device?.features?.has('indirect-first-instance')===true;
}
const floats=(a,size)=>a?.itemSize===size&&a.array instanceof Float32Array&&!a.normalized&&!a.isInterleavedBufferAttribute;
function candidate(item,scene){
  const {object:o,material:m,geometry:g}=item,pub=registered.get(o),u=o.userData;
  const fade=u.tileObjectFade?u.tileFadeDraw:m.userData.fade?.value;
  if(!pub||!o.isInstancedMesh||o.parent!==scene||!o.visible||u.layer!=='houses'||o.children.length||
     o.geometry!==g||o.material!==m||m!==pub.material||m.version!==pub.version||m.color!==pub.source.color||
     u.tier!=='lodnear'||u.hole||u.rise||u.shrink||u.nearSwap||u.nearScene||u.seasonWeight!==undefined||u.sceneOwn||
     u.fadeInverse||u.roofSnowCap||o.instanceColor||o.occlusionTest||
     item.group!=null||o.onBeforeRender!==hooks.onBeforeRender||o.onAfterRender!==hooks.onAfterRender||m.onBeforeRender!==Material.prototype.onBeforeRender||
     !m.isMeshStandardMaterial||m.isNodeMaterial||m.transparent||m.opacity!==1||m.alphaTest||m.alphaMap||m.alphaHash||m.polygonOffset||
     !m.depthTest||!m.depthWrite||!m.colorWrite||m.stencilWrite||m.wireframe||m.clippingPlanes?.length||m.displacementMap||
     !m.visible||!m.vertexColors||g.indirect||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity||
     hasMorphAttributes(g.morphAttributes)||!Number.isFinite(fade))return;
  const {uv,position:p,normal:n,color:c,aDelay:d}=g.attributes,a=o.instanceMatrix,i=g.index,count=o.count;
  if(Object.keys(g.attributes).length!==names.length+!!uv||!floats(p,3)||!floats(n,3)||!floats(c,3)||!floats(d,1)||!floats(a,16)||
     uv&&(!floats(uv,2)||uv.count!==p.count)||
     n.count!==p.count||c.count!==p.count||!p.count||!d.isInstancedBufferAttribute||d.meshPerAttribute!==1||
     !a.isStorageInstancedBufferAttribute||count<1||count>a.count||count>d.count||
     !(i?.count??p.count)||(i?.count??p.count)%3||i&&(i.itemSize!==1||i.normalized||!(i.array instanceof Uint16Array||i.array instanceof Uint32Array)))return;
  const key=[pub.defines,u.tier,item.groupOrder,item.renderOrder,o.layers.mask,o.receiveShadow,m.side,u.tileObjectFade??'',fade,!!uv].join('/');
  return {item,o,pub,key,p,n,c,d,a,i,count,uv:uv||undefined,fade};
}
function matchesAttribute(saved,a){
  return a===saved[0]&&a?.array===saved[1]&&a?.version===saved[2];
}
function matchesPage(prior,r){
  if(!prior||prior.count!==r.count)return false;
  const saved=prior.attrs;
  return matchesAttribute(saved[0],r.p)&&matchesAttribute(saved[1],r.n)&&matchesAttribute(saved[2],r.c)&&
    matchesAttribute(saved[3],r.d)&&matchesAttribute(saved[4],r.uv)&&matchesAttribute(saved[5],r.a)&&matchesAttribute(saved[6],r.i);
}
function build(rows){
  const vertices=rows.reduce((s,r)=>s+r.p.count,0),indices=rows.reduce((s,r)=>s+(r.i?.count??r.p.count),0);
  const count=rows.reduce((s,r)=>s+r.count,0),g=new BufferGeometry(),entries=new Map();
  const arrays=[new Float32Array(vertices*3),new Float32Array(vertices*3),new Float32Array(vertices*3),new Float32Array(count)];
  const uv=rows[0].uv?new Float32Array(vertices*2):null;
  const index=new Uint32Array(indices),poses=new Float32Array(count*16),commands=new Uint32Array(rows.length*5);
  let vertex=0,first=0,instance=0;
  rows.forEach((r,j)=>{
    arrays[0].set(r.p.array,vertex*3);arrays[1].set(r.n.array,vertex*3);arrays[2].set(r.c.array,vertex*3);
    arrays[3].set(r.d.array.subarray(0,r.count),instance);
    if(uv)uv.set(r.uv.array,vertex*2);
    poses.set(r.a.array.subarray(0,r.count*16),instance*16);
    const n=r.i?.count??r.p.count;
    for(let k=0;k<n;k++)index[first+k]=vertex+(r.i?r.i.array[k]:k);
    commands.set([n,r.count,first,0,instance],j*5);
    entries.set(r.o,{offset:j*20,count:r.count,attrs:[r.p,r.n,r.c,r.d,r.uv,r.a,r.i].map(a=>[a,a?.array,a?.version])});
    vertex+=r.p.count;first+=n;instance+=r.count;
  });
  names.forEach((name,k)=>g.setAttribute(name,k===3?new InstancedBufferAttribute(arrays[k],1):new BufferAttribute(arrays[k],3)));
  if(uv)g.setAttribute('uv',new BufferAttribute(uv,2));
  g.setIndex(new BufferAttribute(index,1));g.setIndirect(new IndirectStorageBufferAttribute(commands,5),[]);
  const o=new InstancedMesh(g,rows[0].item.material,0);o.instanceMatrix=new StorageInstancedBufferAttribute(poses,16);o.count=count;
  o.matrixAutoUpdate=o.matrixWorldAutoUpdate=false;o.receiveShadow=rows[0].o.receiveShadow;
  o.name='House tile colour batch';o.userData.layer='houses';o.userData.tier=rows[0].o.userData.tier;
  return {o,entries};
}

// 上限只防失控，不省显存（主人 12-23：显存无所谓）。
// 不再往上加：一页会把整份原型抄一遍，几万面的精细房子单独画反而省，别进这里。
export function makeHouseColourBatches({budget=64*1024*1024}={}){
  const cache=new WeakMap();let bytes=0;
  return function(list,scene,owned){
    if(list.length<2)return list;
    let groups,seen,duplicates,hasPair=false;
    for(const item of list){
      const o=item.object;
      if(!registered.has(o)||owned?.has(o))continue;
      seen??=new Set();
      if(seen.has(o)){
        duplicates??=new Set();duplicates.add(o);
      }else seen.add(o);
      const r=candidate(item,scene);if(!r)continue;
      groups??=new Map();
      let sources=groups.get(r.pub.tile);if(!sources)groups.set(r.pub.tile,sources=new Map());
      let byKey=sources.get(r.pub.source);if(!byKey)sources.set(r.pub.source,byKey=new Map());
      let rows=byKey.get(r.key);if(!rows)byKey.set(r.key,rows=[]);rows.push(r);
      if(rows.length===2)hasPair=true;
    }
    if(!hasPair)return list;
    const replace=new Map(),usedPages=new Set();
    for(const [tile,sources] of groups)for(const [source,byKey] of sources)for(const rows of byKey.values()){
      if(rows.length<2)continue;
      const first=rows[0],world=first.o.matrixWorld;
      if(!(world.determinant()>0)||rows.some(r=>duplicates?.has(r.o)||!r.o.matrixWorld.equals(world)||r.item.clippingContext!==first.item.clippingContext))continue;
      let saves=cache.get(tile);if(!saves)cache.set(tile,saves=new Map());
      let page=saves.get(source);
      if(!page){
        const cost=rows.reduce((n,r)=>n+r.p.count*(r.uv?44:36)+(r.i?.count??r.p.count)*4+r.count*68+20,0);
        if(bytes+cost>budget)continue;
        page=build(rows);saves.set(source,page);bytes+=cost;
      }
      if(usedPages.has(page))continue; // One mutable offset list per submitted proxy.
      const offsets=[],resident=[];
      for(const r of rows){
        const prior=page.entries.get(r.o);
        if(!matchesPage(prior,r))continue;
        resident.push(r.item);offsets.push(prior.offset);
      }
      if(resident.length<2)continue;
      const o=page.o,anchor=resident[0];
      if(o.receiveShadow!==anchor.object.receiveShadow)continue;
      usedPages.add(page);o.matrixWorld.copy(world);o.material=anchor.material;o.layers.mask=anchor.object.layers.mask;
      o.userData.tileObjectFade=anchor.object.userData.tileObjectFade;
      o.userData.tileFadeDraw=o.userData.tileObjectFade?first.fade:undefined;
      o.geometry.indirectOffset=offsets;
      replace.set(anchor,{...anchor,id:o.id,object:o,geometry:o.geometry});
      for(let i=1;i<resident.length;i++)replace.set(resident[i],null);
    }
    if(!replace.size)return list;
    const result=[];
    for(const item of list){
      const replacement=replace.get(item);
      if(replacement!==null)result.push(replacement??item);
    }
    return result;
  };
}

// Exactly one opaque main list, intercepted after the native pass succeeds
// and before existing static-surface wrappers slice the residual list.
export function leaseHouseColourList(renderer,c,job,batch,transparentBatch=null){
  const stock=renderer._renderObjects;
  let opaqueDone=false;
  function release(){if(renderer._renderObjects===wrap)renderer._renderObjects=stock;}
  function wrap(list,camera,scene,lights,pass=null){
    if(pass===null&&scene===job.scene&&camera===job.camera&&renderer._currentRenderContext===c&&list.length){
      if(list[0].material.transparent){
        release();
        if(transparentBatch)list=transparentBatch(list,scene,{has:o=>job.layerFrame.ready.some(layer=>layer.members.has(o))});
      }else if(!opaqueDone){
        opaqueDone=true;
        if(!transparentBatch)release();
        if(batch)list=batch(list,scene,job.owned?.members);
      }
    }
    return stock.call(this,list,camera,scene,lights,pass);
  }
  renderer._renderObjects=wrap;
  return release;
}
