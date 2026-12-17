import { layerShown } from '../far-layers.js';
import { NATIVE_MAP_REQUESTED } from './registry.js';
import { registerNativeMapLayer } from './layers.js';
import { packRouteAtlas } from './route-pack.js';
import { buildNativeRoutes } from './route-gpu.js';

export function makeNativeRouteAdapter(scene,{revision=()=>0,candidates,ordinary=()=>true,readAir,build=buildNativeRoutes,shown=()=>layerShown('routes')}){
  let live,serial=0,rejected={};
  function guard({camera}){
    if(!shown()||!camera?.isPerspectiveCamera||camera.layers.mask!==1||scene.overrideMaterial)return 'incompatible-view';
    return ordinary()??null;
  }
  return {get revision(){return revision();},rejected:()=>({...rejected}),
    rejectReason(scope){
      const why=guard(scope);if(why)return why;
      if(live?.revision===revision()){
        if(live.packet.sources.some(src=>!src.valid()))return 'route-source-changed';
        live.job.update(scope.camera);
      }
      return null;
    },
    async prepare(scope){
      const version=revision(),epoch=serial;if(guard(scope))return null;
      const result=candidates();rejected={...result.rejected};
      const packet=packRouteAtlas(result.rows);if(packet.rejected)rejected.budget=packet.rejected;
      if(!packet.sources.length)return null;
      const job=await build(scope,packet,readAir,result.village,result.settled);
      if(serial!==epoch||revision()!==version||guard(scope)||packet.sources.some(src=>!src.valid())){job.dispose();return null;}
      live={revision:version,packet,job};
      const members=new Set(packet.sources.map(row=>row.mesh));
      return {bundles:job.bundles??[job.bundle],members,stats:job.stats,dispose(){if(live?.job===job)live=null;job.dispose();}};
    },
    dispose(){serial++;live=null;},
  };
}

export function registerNativeRoutes(scene,name,adapter){
  if(NATIVE_MAP_REQUESTED)return registerNativeMapLayer(scene,name,makeNativeRouteAdapter(scene,adapter));
}
