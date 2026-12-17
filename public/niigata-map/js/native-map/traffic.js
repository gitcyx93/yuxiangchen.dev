import { layerShown } from '../far-layers.js';
import { NATIVE_MAP_REQUESTED } from './registry.js';
import { registerNativeMapLayer } from './layers.js';
import { buildTrafficGPU } from './traffic-gpu.js';
import { packTrafficSun } from './traffic-sun.js';
import { NATIVE_SUN_CASTERS_REQUESTED } from './sun-layer.js';
import { collectTraffic,packTraffic,selectTraffic } from './traffic-pack.js';

import { perfSwitchOn } from '../perf-switches.js';

export const NATIVE_TRAFFIC_REQUESTED=NATIVE_MAP_REQUESTED&&perfSwitchOn('nativeTraffic');
export function registerNativeTraffic(scene,{movers=[],special=0}){
  if(!NATIVE_TRAFFIC_REQUESTED)return;
  const {pages,rejected}=collectTraffic(scene,movers);
  if(special)rejected['train-livery-or-large-ferry']=special;
  let runtime={};
  registerNativeMapLayer(scene,'traffic',{
    revision:1,rejectReason:()=>!pages.length?'no-traffic-sources':!layerShown('traffic')?'layer-hidden':null,
    rejected:()=>({...rejected,...runtime}),
    async prepare(scope){
      const data=packTraffic(pages),asset=await buildTrafficGPU(scope,data),members=new Set();
      const packet=NATIVE_SUN_CASTERS_REQUESTED?packTrafficSun(pages,data.vertices):null;
      const sun=packet?.draws.length?{prepare:(target,frame)=>asset.prepareSun(target,frame,packet),select:packet.select}:null;
      return {...asset,sun,members,select(){runtime={};return selectTraffic(scene,pages,data,members,runtime);}};
    },
  });
}
