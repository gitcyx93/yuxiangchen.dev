import {BufferAttribute,BufferGeometry,InstancedMesh,Material,Object3D,PCFShadowMap,REVISION,RGBADepthPacking} from 'three';
import {IndirectStorageBufferAttribute,ShadowBaseNode,StorageInstancedBufferAttribute} from 'three/webgpu';
import {hasMorphAttributes} from './batch-attributes.js';
import {plainSunCaster} from './native-map/sun-layer.js';
import {NATIVE_MAP_REQUESTED} from './native-map/registry.js';

const tiles=new WeakMap(),hooks=Object3D.prototype;
export function registerHousePCFTile(object,tile){tiles.set(object,tile);}

const valid=(a,size)=>a?.itemSize===size&&a.array instanceof Float32Array&&!a.normalized&&!a.isInterleavedBufferAttribute;
function matchesAttribute(saved,a){
  return a===saved[0]&&a?.array===saved[1]&&a?.version===saved[2];
}
function rowOf(item,scene,renderer){
  const {object:o,material:m,geometry:g}=item,tile=tiles.get(o);
  if(!tile||o.parent!==scene||!o.isInstancedMesh||o.userData.roofSnowCap||o.userData.tileObjectFade||
     (o.userData.midSide!==1&&o.userData.tier!=='lodnear')||o.material!==m||o.geometry!==g||item.group!=null||
     o.onBeforeRender!==hooks.onBeforeRender||o.onAfterRender!==hooks.onAfterRender||m.onBeforeRender!==Material.prototype.onBeforeRender||
     !o.count||m.wireframe||g.indirect||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity||hasMorphAttributes(g.morphAttributes))return;
  const d=o.customDepthMaterial,legacy=!!(d?.isMeshDepthMaterial&&d.depthPacking===RGBADepthPacking&&d.userData.fade&&d.userData.fade===m.userData.fade);
  if(!plainSunCaster(o,{house:true,legacyHouseDepth:legacy}))return;
  const nodes=renderer._getShadowNodes(m);
  if(!nodes||nodes.positionNode!==null||nodes.colorNode!==null||nodes.depthNode!==null)return;
  const {position:p,normal:n}=g.attributes,a=o.instanceMatrix,i=g.index;
  if(!valid(p,3)||!valid(n,3)||p.count!==n.count||!p.count||!valid(a,16)||!a.isStorageInstancedBufferAttribute||o.count>a.count||
     !(i?.count??p.count)||(i?.count??p.count)%3||i&&(i.itemSize!==1||i.normalized||!(i.array instanceof Uint16Array||i.array instanceof Uint32Array)))return;
  // Keep source wall/roof sides separate, even if a caller overrides shadowSide.
  return {item,tile,side:`${o.userData.tier}/${m.side}/${m.shadowSide}`,o,p,n,i,a,count:o.count};
}
function build(rows){
  const mesh=new InstancedMesh(new BufferGeometry(),rows[0].item.material,0),g=mesh.geometry;
  const vertices=rows.reduce((s,r)=>s+r.p.count,0),indices=rows.reduce((s,r)=>s+(r.i?.count??r.p.count),0);
  const instances=rows.reduce((s,r)=>s+r.count,0);
  const p=new Float32Array(vertices*3),n=new Float32Array(p.length),index=new Uint32Array(indices),poses=new Float32Array(instances*16);
  const commands=new Uint32Array(rows.length*5),entries=new Map();
  let vertex=0,first=0,instance=0;
  rows.forEach((r,j)=>{
    const count=r.i?.count??r.p.count;
    p.set(r.p.array,vertex*3);n.set(r.n.array,vertex*3);
    for(let k=0;k<count;k++)index[first+k]=vertex+(r.i?r.i.array[k]:k);
    poses.set(r.a.array.subarray(0,r.count*16),instance*16);
    commands.set([count,r.count,first,0,instance],j*5);
    entries.set(r.o,{offset:j*20,count:r.count,attrs:[r.p,r.n,r.i,r.a].map(a=>[a,a?.array,a?.version])});
    vertex+=r.p.count;first+=count;instance+=r.count;
  });
  g.setAttribute('position',new BufferAttribute(p,3));g.setAttribute('normal',new BufferAttribute(n,3));
  g.setIndex(new BufferAttribute(index,1));g.setIndirect(new IndirectStorageBufferAttribute(commands,5),[]);
  mesh.instanceMatrix=new StorageInstancedBufferAttribute(poses,16);mesh.count=instances;
  mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;mesh.castShadow=true;
  mesh.name='House tile PCF batch';mesh.userData.layer='houses';
  mesh.userData.tier=rows[0].o.userData.tier;
  return {mesh,entries};
}

// Read the already-culled list, like the place PCF batch. Preserve the source
// tile model matrix and every local instance matrix (no CPU world-space bake).
// Stock Three issues the original subdraws using firstInstance; this lowers
// Three dispatch/state setup, not the number of GPU draws.
// 上限只防失控，不省显存（主人 12-23：显存无所谓）。
// 不再往上加：一页会把整份原型抄一遍，几万面的精细房子单独画反而省，别进这里。
// 全图中景房屋加总是 18.3 MB；现在原生层接走大半，连走七座城镇只用 5.4 MB，旧上限（每档 8 MB）没撞上。
export function makeHousePCFBatches({budget=64*1024*1024}={}){
  // Keep the yard and mid-house pools separate so the opening overview
  // cannot spend the whole budget before the camera enters the mid band.
  const cache=new WeakMap(),bytes={always:0,lodnear:0};
  return function(list,scene,renderer){
    if(list.length<2)return list;
    let groups,seen,duplicates,hasPair=false;
    for(const item of list){
      const o=item.object;if(!tiles.has(o))continue;
      seen??=new Set();
      if(seen.has(o)){
        duplicates??=new Set();duplicates.add(o);
      }else seen.add(o);
      const r=rowOf(item,scene,renderer);if(!r)continue;
      groups??=new Map();
      let bySide=groups.get(r.tile);if(!bySide)groups.set(r.tile,bySide=new Map());
      let rows=bySide.get(r.side);if(!rows)bySide.set(r.side,rows=[]);rows.push(r);
      if(rows.length===2)hasPair=true;
    }
    if(!hasPair)return list;
    const replace=new Map();
    for(const [tile,bySide] of groups)for(const [side,rows] of bySide){
      if(rows.length<2)continue;
      const first=rows[0],world=first.o.matrixWorld;
      if(!(world.determinant()>0)||rows.some(r=>duplicates?.has(r.o)||!r.o.matrixWorld.equals(world)||
         r.item.clippingContext!==first.item.clippingContext))continue;
      let slots=cache.get(tile);if(!slots)cache.set(tile,slots=new Map());
      let page=slots.get(side);
      if(!page){
        const cost=rows.reduce((s,r)=>s+r.p.count*24+(r.i?.count??r.p.count)*4+r.count*64+20,0);
        const tier=first.o.userData.tier;
        if(bytes[tier]+cost>budget/2)continue;
        page=build(rows);slots.set(side,page);bytes[tier]+=cost;
      }
      const offsets=[],resident=[];
      for(const r of rows){
        const saved=page.entries.get(r.o);
        if(!saved||saved.count!==r.count)continue;
        const attrs=saved.attrs;
        if(!matchesAttribute(attrs[0],r.p)||!matchesAttribute(attrs[1],r.n)||
           !matchesAttribute(attrs[2],r.i)||!matchesAttribute(attrs[3],r.a))continue;
        offsets.push(saved.offset);resident.push(r.item);
      }
      if(resident.length<2)continue; // Newly streamed or revised members stay stock. Never replace the page in flight.
      const mesh=page.mesh,anchor=resident[0];
      mesh.matrixWorld.copy(world);mesh.material=anchor.material;mesh.geometry.indirectOffset=offsets;
      replace.set(anchor,{...anchor,id:mesh.id,object:mesh,geometry:mesh.geometry});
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

export function housePCFBatchSupported(renderer,search=globalThis.location?.search){
  const q=new URLSearchParams(search),value=q.get('housepcfbatch'),backend=renderer.backend;
  return REVISION==='186'&&value!=='0'&&value!=='off'&&q.get('housebatch')!=='on'&&
    !q.has('gpuPath')&&!q.has('nativeCuts')&&!renderer.highPrecision&&backend?.isWebGPUBackend===true&&
    backend.device?.features?.has('indirect-first-instance')===true;
}

export function installHousePCFBatches(renderer,scene,sun){
  // When native is active its attachment-boundary lease runs the Three batch
  // on the residual list. Never install a second wrapper on the same pass.
  if(NATIVE_MAP_REQUESTED||!housePCFBatchSupported(renderer))return;
  const backend=renderer.backend;
  const begin=backend.beginRender,finish=backend.finishRender,batch=makeHousePCFBatches();
  let lease;
  function release(){
    if(lease&&renderer._renderObjects===lease.wrap)renderer._renderObjects=lease.stock;
    lease=null;
  }
  backend.beginRender=function(c){
    if(lease)release();
    begin.call(this,c);
    const shadow=sun.shadow;
    if(!shadow.map||c.camera!==shadow.camera||c.camera.layers.mask!==1||c.renderTarget!==shadow.map||
       !c.depthTexture||c.depthTexture!==shadow.map.depthTexture||!renderer.shadowMap.enabled||renderer.shadowMap.type!==PCFShadowMap||
       renderer._currentRenderBundle||renderer.shadowMap.transmitted||renderer.reversedDepthBuffer||!scene.overrideMaterial?.isShadowPassMaterial)return;
    const ctx={light:sun,shadow},fn=ShadowBaseNode.prototype.getShadowRenderObjectFunction.call(ctx,renderer,shadow);
    if(renderer._currentRenderObjectFunction!==fn||fn.useVelocity||scene.overrideMaterial!==ShadowBaseNode.prototype.getShadowMaterial.call(ctx))return;
    // Lease the outer list at the real attachment boundary, before static
    // surface parity can slice the list into individual fallback dispatches.
    const stock=renderer._renderObjects;
    const wrap=function(list,camera,root,lights,pass=null){
      if(pass===null&&root===scene&&camera===c.camera&&renderer._currentRenderContext===c){
        release(); // One opaque list; restore before invoking other wrappers.
        list=batch(list,scene,this);
      }
      return stock.call(this,list,camera,root,lights,pass);
    };
    lease={c,stock,wrap};renderer._renderObjects=wrap;
  };
  backend.finishRender=function(c){
    if(lease?.c===c)release();
    return finish.call(this,c);
  };
}
