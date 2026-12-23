import { BackSide,DoubleSide,FrontSide,Material,Object3D,RGBADepthPacking } from 'three';
import { plainSunCaster } from './sun-layer.js';
import { NATIVE_MAP_REQUESTED } from './registry.js';

// The native colour opt-in remains the outer gate. Keep the old explicit
// disabled value and an off control for same-camera Three shadow comparisons.
export function nativeHouseSunRequested(nativeMap,search){
  const value=new URLSearchParams(search).get('nativemaphousesun');
  return nativeMap&&(value===null||value==='1');
}
export const NATIVE_HOUSE_PARTIAL_SUN=nativeHouseSunRequested(NATIVE_MAP_REQUESTED,globalThis.location?.search);

// Same slot order as packHouseBatches. Never use the colour mask as the
// shadow mask: a colour-owned tile can be non-casting or use a different
// shadow silhouette. Shadow membership is checked against the real PCF list.
export function partialHouseSunFlags(snapshot,active,list,stockShadowNodes){
  // In Three r186, aMidSwap/aCityLimit are colour shader inputs, not PCF
  // inputs on these stock MeshStandardMaterial sources. Check the actual
  // resolved overrides; a custom shadow transform/mask still stays stock.
  const permitsColourMask=mesh=>{
    if(!stockShadowNodes||mesh.onBeforeRender!==Object3D.prototype.onBeforeRender||mesh.onAfterRender!==Object3D.prototype.onAfterRender||
        mesh.material.onBeforeRender!==Material.prototype.onBeforeRender)return false;
    const nodes=stockShadowNodes(mesh.material);
    return nodes?.colorNode===null&&nodes.depthNode===null&&nodes.positionNode===null;
  };
  const seen=new Map(),overlap={list:list.length,owners:0,houses:0};
  const owners=active.owned.members;
  for(const it of list){
    const object=it.object,owned=owners.has(object),house=object?.userData?.layer==='houses';
    // Only colour owners are looked up below. Keep non-owned houses too so
    // the overlap diagnostic still counts each distinct house exactly once.
    if(!owned&&!house)continue;
    if(seen.has(object)){seen.set(object,null);continue;}
    seen.set(object,it);
    if(owned)overlap.owners++;
    if(house)overlap.houses++;
  }
  const flags=snapshot.sunFlags,members=new Set();flags.fill(0);
  const reasons={};const reject=key=>{reasons[key]=(reasons[key]??0)+1;};
  for(let i=0;i<snapshot.inputs.length;i++){
    const mesh=snapshot.inputs[i].mesh;
    if(mesh.userData.roofSnowCap){reject('snow-cap');continue;}
    if(!owners.has(mesh)){reject('colour-fallback');continue;}
    const item=seen.get(mesh);
    if(item===undefined){reject('stock-list');continue;}
    if(!item||item.geometry!==mesh.geometry||item.material!==mesh.material){reject('changed-stock-item');continue;}
    if(!mesh.castShadow){reject('non-casting');continue;}
    const depth=mesh.customDepthMaterial;
    const legacyFadeDepth=!!(depth?.isMeshDepthMaterial&&depth.depthPacking===RGBADepthPacking&&depth.userData.fade&&depth.userData.fade===mesh.material.userData.fade);
    const colourMask=mesh.userData.midSide||mesh.geometry.hasAttribute('aCityLimit');
    const stockDepth=!!((colourMask||legacyFadeDepth)&&permitsColourMask(mesh));
    if(colourMask&&!stockDepth){reject('mid-or-city-mask');continue;}
    // fade.js attaches this exact paired depth material for WebGL. The
    // verified stock WebGPU dispatcher reads its resolved nodes instead.
    if(mesh.parent!==active.scene||mesh.matrixWorld.determinant()<=0||!mesh.isInstancedMesh||item.group!=null||!plainSunCaster(mesh,{house:true,legacyHouseDepth:legacyFadeDepth&&stockDepth})||mesh.geometry.indirect||
      mesh.geometry.drawRange.start!==0||mesh.geometry.drawRange.count!==Infinity){reject('custom-depth');continue;}
    const mat=mesh.material,side=mat.shadowSide??(mat.side===FrontSide?BackSide:mat.side===BackSide?FrontSide:DoubleSide);
    flags[i]=side===DoubleSide?1:side===BackSide?2:3;
    members.add(mesh);
  }
  return {members,reasons,overlap};
}
