import {BufferAttribute,BufferGeometry,FrontSide,Mesh,Object3D} from 'three';
import {IndirectStorageBufferAttribute} from 'three/webgpu';

const rows=new WeakMap(),grids=new WeakMap(),hooks=Object3D.prototype;
const pageTiles=32;
export function registerTerrainShadowTile(mesh,full,index){
  if(!index?.count||index.count%3||index.itemSize!==1||index.normalized||
      !(index.array instanceof Uint16Array||index.array instanceof Uint32Array))return;
  let page=grids.get(full);
  if(!page||page.rows.length===pageTiles){page={rows:[],attrs:{...full.attributes}};grids.set(full,page);}
  const r={page,mesh,geometry:mesh.geometry,material:mesh.material,index,indexArray:index.array,version:index.version,
    colourIndex:mesh.geometry.index,before:mesh.onBeforeShadow,after:mesh.onAfterShadow};
  rows.set(mesh,r);page.rows.push(r);
}
function valid(r,item,scene){
  const {object:o,geometry:g,material:m}=item;
  if(o.parent!==scene||!o.castShadow||!o.visible||o.layers.mask!==1||o.isInstancedMesh||o.isBatchedMesh||o.isSkinnedMesh||
     r.geometry!==g||g!==o.geometry||g.index!==r.colourIndex||r.material!==m||m!==o.material||
     r.before!==o.onBeforeShadow||r.after!==o.onAfterShadow||r.index.array!==r.indexArray||r.index.version!==r.version||
     o.onBeforeRender!==hooks.onBeforeRender||o.onAfterRender!==hooks.onAfterRender||o.customDepthMaterial||o.customDistanceMaterial||
     item.group!=null||g.groups.length||g.indirect||g.drawRange.start!==0||g.drawRange.count!==Infinity||Object.keys(g.morphAttributes).length||
     !m.allowOverride||m.side!==FrontSide||m.shadowSide!==null||m.transparent||m.transmission||m.wireframe||m.polygonOffset||
     m.displacementMap||m.alphaMap||m.alphaTest||m.alphaHash||m.clippingPlanes?.length)return false;
  if(Object.keys(g.attributes).length!==Object.keys(r.page.attrs).length)return false;
  for(const k in r.page.attrs)if(g.attributes[k]!==r.page.attrs[k])return false;
  return true;
}
function build(page){
  const size=page.rows.reduce((n,r)=>n+r.indexArray.length,0),index=new Uint32Array(size),cmd=new Uint32Array(page.rows.length*5),offsets=new Map();
  const g=new BufferGeometry();for(const k in page.attrs)g.setAttribute(k,page.attrs[k]);
  let at=0;
  page.rows.forEach((r,i)=>{
    index.set(r.indexArray,at);cmd.set([r.indexArray.length,1,at,0,0],i*5);at+=r.indexArray.length;offsets.set(r,i*20);
  });
  g.setIndex(new BufferAttribute(index,1));g.setIndirect(new IndirectStorageBufferAttribute(cmd,5),[]);
  const mesh=new Mesh(g,page.rows[0].material);mesh.castShadow=true;mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
  mesh.name='Terrain PCF shadow batch';mesh.userData.layer='terrain';return {mesh,offsets};
}
// 上限只防失控，不省显存（主人 12-23：显存无所谓）。
export function makeTerrainShadowBatches({budget=64*1024*1024}={}){
  const cache=new WeakMap();let bytes=0;
  return (list,readNodes,scene)=>{
    const candidates=new Map(),dupes=new Set(),seen=new Set(),nodes=new Map();
    for(const item of list){
      const o=item.object,r=rows.get(o);if(!r)continue;
      if(seen.has(o))dupes.add(o);else seen.add(o);
      if(!valid(r,item,scene))continue;
      const m=item.material;
      // The manufactured terrain's colour/sink mask is evaluated from the
      // same vertex streams and world position by the actual stock override.
      // Do not replace it with a plain depth material or drop its discard.
      if(!nodes.has(m)){const n=readNodes(m);nodes.set(m,!!n&&!n.depthNode&&!n.positionNode);}
      if(!nodes.get(m))continue;
      let group=candidates.get(r.page);if(!group)candidates.set(r.page,group=[]);group.push({r,item});
    }
    const replace=new Map();
    for(const [page,group] of candidates){
      const first=group[0].item,world=first.object.matrixWorld;
      if(group.length<2||!(world.determinant()>0)||group.some(({item})=>dupes.has(item.object)||item.material!==first.material||
          item.clippingContext!==first.clippingContext||item.groupOrder!==first.groupOrder||item.renderOrder!==first.renderOrder||
          !item.object.matrixWorld.equals(world)))continue;
      let saved=cache.get(page);
      if(!saved){
        const cost=page.rows.reduce((n,r)=>n+4*r.indexArray.length+20,0);
        if(bytes+cost>budget)continue;
        saved=build(page);cache.set(page,saved);bytes+=cost;
      }
      const covered=group.filter(({r})=>saved.offsets.has(r));if(covered.length<2)continue;
      const {mesh}=saved,anchor=covered[0].item;
      mesh.matrixWorld.copy(world);mesh.material=anchor.material;mesh.geometry.indirectOffset=covered.map(({r})=>saved.offsets.get(r));
      replace.set(anchor,{...anchor,id:mesh.id,object:mesh,geometry:mesh.geometry});
      for(const {item} of covered.slice(1))replace.set(item,null);
    }
    return replace.size?list.flatMap(item=>replace.has(item)?replace.get(item)??[]:item):list;
  };
}
