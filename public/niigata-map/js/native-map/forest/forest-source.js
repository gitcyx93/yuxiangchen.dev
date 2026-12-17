import {createNativeMapStream} from '../stream-client.js';
import {nativeForestGeometry} from '../quality.js';
import {perfSwitchOn} from '../../perf-switches.js';

const query=new URLSearchParams(globalThis.location?.search||'');
export const NATIVE_FOREST_REQUESTED=perfSwitchOn('nativeMap')&&query.get('nativemapforest')==='1';
const sources=new WeakMap();
function sourceOf(scene){
  let s=sources.get(scene);
  if(!s){s={generation:0,changedAt:0,rows:new Map(),members:new Set(),invalid:false,rejected:{}};sources.set(scene,s);}
  return s;
}
function touch(s){s.generation++;s.changedAt=performance.now();}
export const nativeForestSource=scene=>sources.get(scene);
const mainPasses=new WeakMap();
export function setNativeForestMainPass(scene,job){
  if(job)mainPasses.set(scene,job);else mainPasses.delete(scene);
}
export function forestMainPassCovers(scene,camera,target){
  const job=mainPasses.get(scene),source=sources.get(scene);
  return !!job&&job.camera===camera&&job.target===target&&!!source&&!source.invalid&&job.forest.revision===source.generation;
}
export function rejectNativeForestPlacement(scene,reason){
  if(!NATIVE_FOREST_REQUESTED)return;
  const r=sourceOf(scene).rejected;r[reason]=(r[reason]??0)+1;
}
export function registerNativeForestMember(scene,mesh){
  if(!NATIVE_FOREST_REQUESTED)return;
  const s=sourceOf(scene);
  if(s.members.has(mesh))return;
  s.members.add(mesh);touch(s);
  mesh.addEventListener('removed',()=>{if(s.members.delete(mesh)){s.invalid=true;touch(s);}});
}
export function registerNativeForestTile(scene,geometry){
  if(!NATIVE_FOREST_REQUESTED)return;
  const s=sourceOf(scene), id=geometry.id;
  s.rows.set(id,geometry);touch(s);
  geometry.addEventListener('dispose',()=>{if(s.rows.delete(id)){s.invalid=true;touch(s);}});
}
export function snapshotForestTiles(rows,generation,preset){
  return {generation,geometry:nativeForestGeometry(preset),tiles:rows.map(([id,g])=>{
    const n=g.instanceCount;
    const copy=(name,size)=>{
      const a=g.getAttribute(name);
      if(!a||a.itemSize!==size||!(a.array instanceof Float32Array)||a.count!==n)throw Error('森林瓦片属性不符');
      return a.array.slice();
    };
    return {id,n,position:copy('aPos',3),info:copy('aInfo',4),low:copy('aLow',1)};
  })};
}
export function makeForestWorkerPacker(options){
  let client;
  const pack=(rows,generation)=>{
    client??=createNativeMapStream(options);
    return client.packForest(snapshotForestTiles(rows,generation));
  };
  pack.dispose=()=>{client?.dispose();client=null;};
  return pack;
}
