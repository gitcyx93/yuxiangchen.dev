import { clearGraphicsOverrides, resetGraphicsStorage } from './graphics-options.js';

// URL is the source of truth: experimental switches opt in with =1;
// the native map, paddy mirror culling and forest depth pass opt out with =0.
// Build-time switches remain fixed for the lifetime of the page; live switches
// can change only through the setters below, and are reflected in the URL.
const entry=(id,param,label,live=false,defaultOn=false)=>Object.freeze({id,param,label,live,defaultOn});
export const PERF_SWITCHES=Object.freeze([
  entry('nativeMap','nativemap','原生地图',false,true),
  entry('nativeTraffic','nativemaptraffic','原生交通'),
  entry('mirrorVisible','fieldmirrorfast','看不到水田时跳过倒影',false,true),
  entry('mirrorHalf','fieldmirrorhalf','水田倒影半分辨率',true),
  entry('skyQuarter','skycoverfast','天光遮蔽四分之一边长',true),
  entry('forestCells','woodcellsfast','森林按格缓存'),
  entry('forestDepth','forestdepth','低模树深度预写',true,true),
  entry('mirrorSteps','fieldmirrorsteps','远处倒影减少采样步数'),
]);
export const QUALITY_OPTIONS=Object.freeze({auto:'自动',low:'低',medium:'中',high:'高',ultra:'极高'});
export const validQualityMode=mode=>Object.hasOwn(QUALITY_OPTIONS,mode);
const PRESET_KEY='nm-quality-preset', MODE_KEY='nm-scene-profile', AUTO_KEY='nm-quality-auto-v2';
export const readPerfPreset=query=>{
  const mode=query.get('preset');return validQualityMode(mode)?mode:null;
};
export function readPerfSwitches(search) {
  const query=new URLSearchParams(search??'');
  return Object.fromEntries(PERF_SWITCHES.map(({id,param,defaultOn})=>[id,defaultOn?query.get(param)!=='0':query.get(param)==='1']));
}
const state=readPerfSwitches(globalThis.location?.search);
export const perfSwitchOn=id=>state[id]===true;
export const LOOK_COST=Object.freeze(Object.defineProperties({},Object.fromEntries(
  PERF_SWITCHES.slice(2).map(({id})=>[id,{enumerable:true,get:()=>state[id]}]))));
const byId=new Map(PERF_SWITCHES.map(def=>[def.id,def]));

export function applyPerfSwitch(id,on,{location=globalThis.location,history=globalThis.history}={}) {
  const def=byId.get(id);
  if(!def||state[id]===!!on)return false;
  const url=new URL(location.href);
  if(!!on===def.defaultOn)url.searchParams.delete(def.param);else url.searchParams.set(def.param,on?'1':'0');
  if(def.live){
    history.replaceState(history.state,'',url.href);
    state[id]=!!on;
  }else location.replace(url.href);
  return true;
}

export function loadPerfQuality() {
  let preference,remembered;
  try { preference=globalThis.localStorage?.getItem(PRESET_KEY); } catch { /* using URL/default */ }
  try { remembered=globalThis.localStorage?.getItem(AUTO_KEY); } catch { /* no persistence */ }
  if(!remembered)try { remembered=globalThis.sessionStorage?.getItem(AUTO_KEY); } catch { /* no persistence */ }
  return {preference,remembered};
}
export function rememberAutoTier(tier) {
  try { globalThis.localStorage?.setItem(AUTO_KEY,tier); } catch { /* no persistence */ }
  try { globalThis.sessionStorage?.setItem(AUTO_KEY,tier); } catch { /* no persistence */ }
}
export function applyPerfQuality(mode,{location=globalThis.location}={}) {
  if(!validQualityMode(mode))return;
  const url=new URL(location.href);
  url.searchParams.delete('quality');clearGraphicsOverrides(url);resetGraphicsStorage();
  try {
    localStorage.setItem(PRESET_KEY,mode);localStorage.setItem(MODE_KEY,'full');url.searchParams.delete('preset');
  } catch { url.searchParams.set('preset',mode); }
  if(url.href===location.href)location.reload();else location.replace(url.href);
}
