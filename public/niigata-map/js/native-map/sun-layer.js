import { BackSide,DoubleSide,FrontSide,Object3D } from 'three';
import { NATIVE_MAP_REQUESTED } from './registry.js';

export const NATIVE_SUN_CASTERS_REQUESTED=NATIVE_MAP_REQUESTED&&new URLSearchParams(globalThis.location?.search||'').get('nativemapsun')==='1';
export const NATIVE_PREFIX_DEPTH_REQUESTED=NATIVE_SUN_CASTERS_REQUESTED&&new URLSearchParams(globalThis.location?.search||'').get('nativemapsundepth')==='1';
const info=Object3D.prototype;
export function plainSunCaster(m,{house=false,legacyHouseDepth=false}={}){
  const mat=m.material;
  return m.castShadow&&m.visible&&m.layers.mask===1&&m.onBeforeShadow===info.onBeforeShadow&&m.onAfterShadow===info.onAfterShadow&&
    (!m.customDepthMaterial||house&&legacyHouseDepth)&&!m.customDistanceMaterial&&mat?.allowOverride&&(house?
      [FrontSide,BackSide,DoubleSide].includes(mat.side)&&(mat.shadowSide===null||[FrontSide,BackSide,DoubleSide].includes(mat.shadowSide)):
      mat.side===FrontSide&&mat.shadowSide===null)&&
    !mat.castShadowNode&&!mat.castShadowPositionNode&&!mat.castShadowDepthNode&&!mat.maskShadowNode&&!mat.maskNode&&!mat.depthNode&&!mat.positionNode&&
    !mat.displacementMap&&!mat.alphaMap&&!mat.alphaTest&&!mat.alphaHash&&!mat.transparent&&!mat.transmission&&!mat.polygonOffset&&
    !mat.clippingPlanes?.length&&(!house||mat.isMeshStandardMaterial&&!mat.isNodeMaterial&&!mat.map&&!mat.colorNode);
}

// Build lazily for the actual nested attachment tuple. The owning native
// colour asset owns these resources as well (including async retirement).
export function makeSunLayerStages(){
  const states=new WeakMap(),keyOf=t=>`${t.color}/${t.depth}/${t.samples}`;
  const lookup=(src,format)=>states.get(src)?.get(keyOf(format));
  return {
    stage(layers,format,frame){
      for(const layer of layers){
        const source=layer.sun;if(!source)continue;
        const key=keyOf(format);
        if(!states.has(source))states.set(source,new Map());
        const cache=states.get(source);if(cache.has(key))continue;
        const state={};cache.set(key,state);
        Promise.resolve().then(()=>source.prepare(format,frame)).then(ready=>{state.ready=ready;},e=>{state.error=String(e?.message??e);});
      }
    },
    select(layers,format,list){
      const ready=layers.filter(layer=>lookup(layer.sun,format)?.ready);
      const members=new Set(),jobs=[];
      if(!ready.length)return {members,jobs};
      const items=new Map();
      for(const {object,geometry,material} of list){
        // A duplicate (groups/multipass), or a list with another material or
        // geometry, isn't the exact opaque source this prototype packed.
        items.set(object,!items.has(object)&&object.material===material&&object.geometry===geometry&&plainSunCaster(object));
      }
      for(const layer of ready){
        const state=lookup(layer.sun,format);
        const selected=layer.sun.select(layer.members,items);
        if(!selected.size)continue;
        for(const member of selected)members.add(member);
        jobs.push(state.ready);
      }
      return {members,jobs};
    },
    error(layers,format){return layers.map(layer=>lookup(layer.sun,format)?.error).find(Boolean);},
  };
}
