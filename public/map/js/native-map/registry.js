import { DoubleSide, FrontSide } from 'three';
import { snowCapAttributes } from './house-snow-abi.js';

import { perfSwitchOn } from '../perf-switches.js';

// Offline packers and unit fixtures have no page URL and do not opt into
// browser layer registration. URLs without a query still get the new default.
export const NATIVE_MAP_REQUESTED = typeof globalThis.location?.search === 'string' && perfSwitchOn('nativeMap');
const scenes=new WeakMap();
export const nativeHouseSource=scene=>scenes.get(scene);

export function nativeHouseRejection(mesh,proto,scene) {
  const u=mesh.userData,g=mesh.geometry,m=mesh.material;
  if(!mesh.isInstancedMesh||mesh.parent!==scene||!mesh.count||mesh.count!==mesh.instanceMatrix.count)return 'instance-layout';
  if(u.tier!=='always'||u.fade!==1||u.hole||u.rise||u.nearScene||u.seasonWeight!==undefined||mesh.occlusionTest||mesh.morphTargetInfluences)return 'dynamic';
  if(u.nearSwap==='fine')return 'live-near';
  // A city's far blocks give way to its houses by uCityRegionDistrict (fade.js CITY_REGION_COARSE). The native shader has
  // no such rule: taken over, they stood at every distance and hid the houses under them. Three draws them.
  if(u.cityRegionalRole==='coarse')return 'city-coarse';
  const cap=u.roofSnowCap===true;
  const kind=u.fixedFadeSource?.userData.nativeHouseKind??m?.userData?.nativeHouseKind;
  if(Array.isArray(m)||!(m.side===FrontSide||((kind===2||cap)&&m.side===DoubleSide))||!m.colorWrite||!m.depthWrite||!m.depthTest||m.transparent||m.alphaTest||m.alphaHash||
      m.alphaToCoverage||m.polygonOffset||m.wireframe||m.clippingPlanes?.length)return 'material';
  if(g.indirect||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity||
      proto?.getAttribute('position')?.itemSize!==3||proto.getAttribute('normal')?.itemSize!==3||proto.index!==g.index||
      ['position','normal','color','aPart','aTile'].some(key=>proto.getAttribute(key)!==g.getAttribute(key)))return 'geometry';
  if(cap&&(!snowCapAttributes(proto)||proto.getAttribute('aSnowLift')!==g.getAttribute('aSnowLift')||
      proto.getAttribute('aSnowSlide')!==g.getAttribute('aSnowSlide')))return 'snow-cap-layout';
  return null;
}
export const fixedNativeHouse=(mesh,proto,scene)=>nativeHouseRejection(mesh,proto,scene)===null;

export function registerNativeHouse(scene,mesh,proto) {
  if(!NATIVE_MAP_REQUESTED)return false;
  let source=scenes.get(scene);
  if(!source){source={rows:new Map(),generation:0,changedAt:0,rejected:{}};scenes.set(scene,source);}
  if(source.rows.has(mesh))return false;
  const blocked=nativeHouseRejection(mesh,proto,scene);
  if(blocked){const r=source.rejected[blocked]??={sources:0,instances:0};r.sources++;r.instances+=mesh.count??0;return false;}
  const invalidate=()=>{source.generation++;source.changedAt=performance.now();};
  const geometry=mesh.geometry,material=mesh.material;
  const remove=()=>{
    mesh.removeEventListener('removed',remove);geometry.removeEventListener('dispose',remove);material.removeEventListener('dispose',remove);
    source.rows.delete(mesh);invalidate();
  };
  source.rows.set(mesh,{mesh,proto});invalidate();
  mesh.addEventListener('removed',remove);geometry.addEventListener('dispose',remove);material.addEventListener('dispose',remove);
  return true;
}
