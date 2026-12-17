import {FOREST_LIVE_ROWS,writeForestLiveLook,writeForestLook} from '../../look-wgsl/tables.js';
const summer=Object.freeze([0,1,0,0]);

// In the optimized route the art constants and the LOD mask are baked into
// this asset at build, just as in Three's material. Palette entries, season,
// daylight and direct light are still live, including palette replacement.
export function makeForestLookUpload(values,mask,fixed){
  const current=fixed?values.subarray(0,FOREST_LIVE_ROWS*4):values;
  const uploaded=current.slice();
  return (queue,buffer,clock)=>{
    if(fixed)writeForestLiveLook(values,clock?.season??summer,clock?.foliageDay,clock?.direct);
    else writeForestLook(values,clock?.season??summer,clock?.foliageDay,clock?.direct,mask);
    for(let i=0;i<current.length;i++)if(!Object.is(current[i],uploaded[i])){
      queue.writeBuffer(buffer,0,current);uploaded.set(current);return;
    }
  };
}
