import {FrontSide,Matrix4,Mesh,Object3D,Material,REVISION} from 'three';
import {IndirectStorageBufferAttribute} from 'three/webgpu';
import {hasMorphAttributes} from './batch-attributes.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const sources=new WeakMap(),hooks=Object3D.prototype;
export function registerRigidDetail(root,{kind='details',authored=()=>true}={}){
  root.traverse(o=>{
    const g=o.geometry,m=o.material;
    if(!o.isMesh||!authored(o)||o.isInstancedMesh||!g?.attributes.position||(!g.index&&kind==='details')||!m?.isMeshStandardMaterial||m.isNodeMaterial||!m.flatShading||
       m.onBeforeCompile!==Material.prototype.onBeforeCompile||m.map||m.transparent||m.alphaMap||m.alphaTest||m.wireframe||
       Object.keys(g.attributes).sort().join(',')!=='normal,position,uv'||hasMorphAttributes(g.morphAttributes))return;
    o.updateMatrix();if(!(o.matrix.determinant()>0))return;
    sources.set(o,{root,parent:o.parent,kind,g,index:g.index,count:g.index?.count??g.attributes.position.count,local:o.matrix.clone(),
      attrs:['position','normal','uv'].map(k=>[g.attributes[k],g.attributes[k].version]),version:g.index?.version});
  });
}
export const rigidDetailBatchSupported=(renderer,search=globalThis.location?.search)=>REVISION==='186'&&renderer.backend?.isWebGPUBackend===true&&
  !renderer.highPrecision&&new URLSearchParams(search).get('detaildrawbatch')!=='0';
export const rigidTrafficBatchSupported=(renderer,search=globalThis.location?.search)=>REVISION==='186'&&renderer.backend?.isWebGPUBackend===true&&
  !renderer.highPrecision&&new URLSearchParams(search).get('trafficmoverbatch')!=='0';
function row(item,scene,s,shadow,readNodes){
  const o=item.object,m=item.material,g=item.geometry;
  if(s.root.parent!==scene||s.parent!==o.parent||o.material!==m||s.g!==g||o.geometry!==g||g.index!==s.index||s.version!==g.index?.version||
     !o.matrix.equals(s.local)||!o.visible||o.occlusionTest||o.isBatchedMesh||o.children.length||item.group!=null||
     g.indirect||g.drawRange.start!==0||g.drawRange.count!==Infinity||hasMorphAttributes(g.morphAttributes)||
     !m.flatShading||m.side!==FrontSide||m.shadowSide!==null||!m.allowOverride||m.transparent||m.opacity!==1||m.alphaMap||m.alphaTest||m.alphaHash||
     m.vertexColors||m.map||m.normalMap||m.displacementMap||m.wireframe||m.polygonOffset||m.stencilWrite||m.clippingPlanes?.length||
     !m.depthTest||!m.depthWrite||!m.colorWrite||m.onBeforeRender!==Material.prototype.onBeforeRender||
     Object.keys(m.defines??{}).some(k=>k!=='STANDARD')||o.onBeforeRender!==hooks.onBeforeRender||o.onAfterRender!==hooks.onAfterRender||
     o.onBeforeShadow!==hooks.onBeforeShadow||o.onAfterShadow!==hooks.onAfterShadow||o.customDepthMaterial||o.customDistanceMaterial)return;
  if(!['position','normal','uv'].every((k,j)=>g.attributes[k]===s.attrs[j][0]&&g.attributes[k].version===s.attrs[j][1]))return;
  if(shadow){const n=readNodes(m);if(!o.castShadow||!n||n.colorNode||n.depthNode||n.positionNode)return;}
  return {item,s};
}
function build(members,kind){
  const inputs=members.map(({s})=>{
    const g=s.g.clone().applyMatrix4(s.local);
    if(!g.index)g.setIndex(Array.from({length:s.count},(_,i)=>i));
    return g;
  }),g=mergeGeometries(inputs),offsets=new Map();
  for(const source of inputs)source.dispose();
  if(!g)return null;
  const commands=new Uint32Array(members.length*5);let offset=0;
  members.forEach(({item,s},i)=>{commands.set([s.count,1,offset,0,0],i*5);offset+=s.count;offsets.set(item.object,i*20);});
  g.setIndirect(new IndirectStorageBufferAttribute(commands,5),[]);
  const mesh=new Mesh(g,members[0].item.material);mesh.name=kind==='traffic'?'Residual traffic mover batch':'Residual detail batch';mesh.userData.layer=kind;
  mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
  return {g,mesh,offsets};
}
// 上限只防失控，不省显存（主人 12-23：显存无所谓）。
export function makeRigidDetailBatches({kind='details',shadow=false,budget=32*1024*1024}={}){
  const caches=new WeakMap(),expectedWorld=new Matrix4();let bytes=0;
  return (list,scene,owned,readNodes)=>{
    const groups=new Map(),seen=new Set(),duplicates=new Set();
    for(const item of list){
      const o=item.object,s=sources.get(o);
      if(!s||s.kind!==kind||owned?.has(o))continue;
      if(seen.has(o))duplicates.add(o);else seen.add(o);
      const r=row(item,scene,s,shadow,readNodes);if(!r)continue;
      const key=[item.material.id,item.groupOrder,item.renderOrder,o.layers.mask,o.receiveShadow,o.castShadow].join('/');
      let byKey=groups.get(o.parent);if(!byKey)groups.set(o.parent,byKey=new Map());
      let members=byKey.get(key);if(!members)byKey.set(key,members=[]);members.push(r);
    }
    const replace=new Map();
    for(const [parent,byKey] of groups)for(const [key,members] of byKey){
      const first=members[0].item,world=parent.matrixWorld;
      if(members.length<2||!(world.determinant()>0)||members.some(({item,s})=>duplicates.has(item.object)||
         item.clippingContext!==first.clippingContext||!expectedWorld.multiplyMatrices(world,s.local).equals(item.object.matrixWorld)))continue;
      let pages=caches.get(parent);if(!pages)caches.set(parent,pages=new Map());
      let saved=pages.get(key);
      if(!saved){
        const cost=members.reduce((n,{s})=>n+32*s.attrs[0][0].count+4*s.count+20,0);
        if(bytes+cost>budget)continue;
        saved=build(members,kind);if(!saved)continue;pages.set(key,saved);bytes+=cost;
      }
      const keep=members.filter(({item})=>saved.offsets.has(item.object));if(keep.length<2)continue;
      const anchor=keep[0].item,{mesh,g}=saved;
      mesh.matrixWorld.copy(world);mesh.castShadow=anchor.object.castShadow;mesh.receiveShadow=anchor.object.receiveShadow;mesh.layers.mask=anchor.object.layers.mask;
      g.indirectOffset=keep.map(({item})=>saved.offsets.get(item.object));
      replace.set(anchor,{...anchor,id:mesh.id,geometry:g,object:mesh});
      for(const {item} of keep.slice(1))replace.set(item,null);
    }
    return replace.size?list.flatMap(item=>replace.has(item)?replace.get(item)??[]:item):list;
  };
}
