import {BufferAttribute,BufferGeometry,Mesh,Object3D} from 'three';
import {plainSunCaster} from './sun-layer.js';

const roots=new WeakSet(), cache=new WeakMap(), hooks=Object3D.prototype;
export function registerPlaceShadowRoots(spots){
  for(const {model} of spots)if(model)roots.add(model);
}
const stockHooks=m=>m.onBeforeRender===hooks.onBeforeRender&&m.onAfterRender===hooks.onAfterRender;
function eligible(item,readNodes){
  const {object:m,material,geometry:g}=item;
  if(!m.isMesh||m.isInstancedMesh||m.isSkinnedMesh||m.isBatchedMesh||m.userData.anim||!roots.has(m.parent)||
    m.material!==material||m.geometry!==g||item.group!=null||!stockHooks(m)||!plainSunCaster(m)||material.wireframe||
    g.index||g.indirect||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity||Object.keys(g.morphAttributes).length)return false;
  const p=g.attributes.position,n=g.attributes.normal;
  if(!p||p.itemSize!==3||!(p.array instanceof Float32Array)||p.normalized||!p.count||p.count%3||
     !n||n.itemSize!==3||!(n.array instanceof Float32Array)||n.normalized||n.count!==p.count)return false;
  const nodes=readNodes(material);
  return !!nodes&&!nodes.colorNode&&!nodes.depthNode&&!nodes.positionNode;
}
function build(rows){
  const g=new BufferGeometry();
  for(const name of ['position','normal']){
    const a=new Float32Array(rows.reduce((n,r)=>n+r.geometry.attributes[name].array.length,0));
    let at=0;for(const r of rows){const b=r.geometry.attributes[name].array;a.set(b,at);at+=b.length;}
    g.setAttribute(name,new BufferAttribute(a,3));
  }
  const mesh=new Mesh(g,rows[0].material);mesh.name='Place PCF shadow batch';mesh.castShadow=true;
  mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
  return mesh;
}
const names=['position','normal'];
const snapshot=rows=>rows.map(({object,geometry})=>({object,geometry,attrs:names.map(name=>{
  const a=geometry.attributes[name];return {a,array:a.array,version:a.version};
})}));
function matches(rows,saved){
  return rows.length===saved.length&&rows.every(({object,geometry},i)=>{
    const entry=saved[i];return object===entry.object&&geometry===entry.geometry&&names.every((name,j)=>{
      const now=geometry.attributes[name],old=entry.attrs[j];return now===old.a&&now.array===old.array&&now.version===old.version;
    });
  });
}
// Never cull from a synthetic bound. Only merge members already accepted by
// the real Three PCF list, and only if their exact matrix upload is identical.
export function batchPlaceShadows(list,readNodes,scene){
  const groups=new Map(),seen=new Set(),dupes=new Set();
  for(const item of list){
    const m=item.object;
    if(!roots.has(m.parent)||m.parent.parent!==scene)continue;
    if(seen.has(m))dupes.add(m);else seen.add(m);
    if(!eligible(item,readNodes)||!(m.matrixWorld.determinant()>0))continue;
    let rows=groups.get(m.parent);if(!rows)groups.set(m.parent,rows=[]);rows.push(item);
  }
  const replace=new Map();let batches=0,sources=0;
  for(const [root,rows] of groups){
    const first=rows[0];
    if(rows.length<2||rows.some(r=>dupes.has(r.object)||!r.object.matrixWorld.equals(first.object.matrixWorld)))continue;
    // Lists may be re-sorted as fade material IDs change. Cache by object ID.
    rows.sort((a,b)=>a.object.id-b.object.id);
    let saved=cache.get(root);
    if(saved&&!matches(rows,saved.rows))continue; // Don't churn a GPU buffer as the visible subset changes.
    if(!saved){saved={rows:snapshot(rows),mesh:build(rows)};cache.set(root,saved);}
    const mesh=saved.mesh;
    mesh.matrixWorld.copy(first.object.matrixWorld);mesh.material=first.material;
    replace.set(first,{...first,id:mesh.id,object:mesh,geometry:mesh.geometry});
    for(const r of rows)if(r!==first)replace.set(r,null);
    batches++;sources+=rows.length;
  }
  if(!batches)return {list,batches,sources};
  return {list:list.flatMap(item=>replace.has(item)?replace.get(item)??[]:item),batches,sources};
}
