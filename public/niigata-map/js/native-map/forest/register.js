import {layerShown} from '../../far-layers.js';
import {registerNativeMapLayer} from '../layers.js';
import {NATIVE_MAP_REQUESTED} from '../registry.js';
import {makeNativeForestAdapter} from './forest-layer.js';
import {NATIVE_FOREST_REQUESTED,registerNativeForestTile as addTile} from './forest-source.js';

const mounted=new WeakSet();
export function registerNativeForestTile(scene,geometry){
  if(!NATIVE_MAP_REQUESTED)return;
  if(NATIVE_FOREST_REQUESTED)addTile(scene,geometry);
  if(mounted.has(scene))return;
  registerNativeMapLayer(scene,'forest',makeNativeForestAdapter(scene,{visible:()=>layerShown('forest'),requested:NATIVE_FOREST_REQUESTED}));
  mounted.add(scene);
}
