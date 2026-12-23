// Shared UI/URL contract. Values not listed here cannot reach the renderer.
const option=(id,label,values,live=false)=>Object.freeze({id,label,values:Object.freeze(values),live});
const ratio=values=>values.map(n=>[n,`${Math.round(100*n)}%`]);
export const GRAPHICS_OPTIONS=Object.freeze([
  option('renderScale','渲染分辨率',ratio([.5,.6,.67,.7,.75,.8,.85,.9,1]),true),
  option('dprCap','像素倍率上限（DPR）',[[0,'默认'],[1,'1×'],[1.25,'1.25×'],[1.5,'1.5×'],[2,'2×'],[3,'3×']],true),
  option('dynamicRes','动态分辨率',[[0,'关闭'],[30,'保 30 帧'],[60,'保 60 帧']],true),
  option('shadowSize','阴影质量',[[0,'关闭'],[1024,'低'],[2048,'中'],[4096,'高'],[8192,'极高']]),
  option('shadowDistance','阴影距离',ratio([.5,.75,1]),true),
  option('waterQuality','水面质量',[[0,'低'],[1,'中'],[2,'高']],true),
  option('trafficDensity','交通动画密度',[[.35,'低'],[.65,'中'],[1,'高']],true),
  option('mirrorScale','水田反射',[[0,'关闭'],[.5,'半分辨率'],[1,'全分辨率']],true),
  option('occlusion','环境光遮蔽',[[0,'关闭'],[.5,'半分辨率'],[1,'全分辨率']],true),
  option('vegetationDensity','山林密度',ratio([.5,.75,1])),
  option('vegetationLod','植被 LOD 距离',ratio([.6,.8,1])),
  option('viewDistance','视距',ratio([.5,.75,1])),
  option('dof','景深',[[0,'关闭'],[1,'开启']],true),
  option('bloom','泛光',[[0,'关闭'],[1,'开启']],true),
  option('aaSamples','抗锯齿',[[0,'关闭'],['fxaa','FXAA'],[4,'4× MSAA']]),
  option('fpsCap','帧率上限',[[0,'不限'],[30,'30 帧/秒'],[60,'60 帧/秒']],true),
]);
const defs=new Map(GRAPHICS_OPTIONS.map(def=>[def.id,def]));
const param=id=>`gfx-${id}`;
export function graphicsOverrides(search) {
  const q=new URLSearchParams(search),out={};
  for(const {id,values} of GRAPHICS_OPTIONS){
    const raw=q.get(param(id)),match=values.find(([value])=>String(value)===raw);
    if(match)out[id]=match[0];
  }
  return out;
}
const STORAGE_KEY='nm-graphics-options-v1';
const fromStorage=storage=>{
  try {
    const input=JSON.parse((storage??globalThis.localStorage)?.getItem(STORAGE_KEY)??'{}')??{};
    return Object.fromEntries(GRAPHICS_OPTIONS.flatMap(({id,values})=>values.some(([v])=>v===input[id])?[[id,input[id]]]:[]));
  }catch{return {};}
};
const overrides={...fromStorage(),...graphicsOverrides(globalThis.location?.search)};
export function resetGraphicsStorage(storage){
  try{(storage??globalThis.localStorage)?.setItem(STORAGE_KEY,'{}');}catch{/* blocked storage */}
}
export function graphicsPixelRatio(device,base,cap,scale){
  return (cap>0?Math.min(device,cap):base)*scale;
}
export const graphicsOverride=id=>overrides[id];
export const graphicsBuildOverrides=()=>({...overrides});
export function clearGraphicsOverrides(url){for(const {id} of GRAPHICS_OPTIONS)url.searchParams.delete(param(id));}
export function applyGraphicsOption(id,raw,{location=globalThis.location,history=globalThis.history,storage,current}={}) {
  const def=defs.get(id),match=def?.values.find(([value])=>String(value)===String(raw));
  if(!match||overrides[id]===match[0])return false;
  const url=new URL(location.href);url.searchParams.set(param(id),String(match[0]));
  try { (storage??globalThis.localStorage)?.setItem(STORAGE_KEY,JSON.stringify({...fromStorage(storage),[id]:match[0]})); }catch{/* URL still keeps the choice */}
  const live=def.live||(id==='aaSamples'&&current!==undefined&&current!==4&&match[0]!==4);
  if(live){history.replaceState(history.state,'',url.href);overrides[id]=match[0];}
  else location.replace(url.href);
  return true;
}

// Use a phase deadline rather than requiring a full interval from the previous
// display callback: 60 FPS on a 144 Hz display otherwise becomes 48 FPS.
export function makeFrameCap(){
  let cap=0,deadline=-Infinity;
  return {
    due(now,fps){if(fps!==cap){cap=fps;deadline=-Infinity;}return !cap||now>=deadline-.25;},
    rendered(now){if(cap){const step=1000/cap;deadline=now-deadline>=step?now+step:deadline+step;}},
  };
}

export function keepForestTree(x,z,density){
  if(density>=1)return true;
  let h=Math.imul(Math.round(x*1e4),0x9e3779b1)^Math.imul(Math.round(z*1e4),0x85ebca77);
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)/4294967296<density;
}
