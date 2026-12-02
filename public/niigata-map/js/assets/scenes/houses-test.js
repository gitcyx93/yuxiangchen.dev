// A compact review street, NOT a second satoyama terrain. Keep the plan's bearings:
// shrine on its own knoll NW of the farm, mill beside the downstream reach to the east.
// The final landscape can place the same unscaled buildings at its measured ground / water levels.
import * as THREE from 'three';
import { defineAsset,buildAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { HAMLET, SHRINE, STREAM } from './satoyama-plan.js';

const local=(x,z)=>[(x-HAMLET.x)*.45,(z-HAMLET.z)*.45];
const [sx,sz]=local(SHRINE.x,SHRINE.z),[mx,mz]=local(...STREAM.points[6]);
const smooth=THREE.MathUtils.smoothstep;
const knoll=(x,z)=>1.8*(1-smooth(Math.hypot(x-sx,z-sz),5.5,9.7));
function bare(x,z) {
  const street=Math.max(Math.abs(z-1.15)-1.43,Math.abs(x)-18.1), shrine=Math.hypot(x-sx,z-sz)-8.1;
  const mill=Math.max(Math.abs(x-mx)-2.9,Math.abs(z-mz)-3);
  const barn=Math.max(Math.abs(x-3.4)-4.6,Math.abs(z-7.6)-3.2);
  return 1-smooth(Math.min(street,shrine,mill,barn),0,1.4);
}
defineAsset({name:'houses-test',label:'里山村街 · 房屋样板',budget:{triangles:345000},build(_,ctx){
  const g=new THREE.Group(),r=rng(ctx.seed),u=ctx.unit;
  // Model-space metres here; the underlying site's ground callback speaks scene units.
  const h=(x,z)=>ctx.heightAt(x*u,z*u)/u+knoll(x,z);
  function put(id,x,z,turn=0,params={},extra={}){
    const y=h(x,z),c=Math.cos(turn),s=Math.sin(turn);
    const ground=(lx,lz)=>h(x+c*lx+s*lz,z-s*lx+c*lz)-y;
    const {object:o}=buildAsset(id,params,{...ctx,unit:1,heightAt:ground,seed:Math.floor(r()*1e9),...extra});o.position.set(x,y,z);o.rotation.y=turn;g.add(o);return o;
  }
  const soil=put('yard-soil',0,0,0,{radius:25},{heightAt:h,keepOff:bare});soil.position.y=0;
  put('gangi-row',-7,-5.5);put('minka-totan',8,-5.3,-.09);put('work-barn',3.4,7.6,Math.PI+.16);
  put('watermill',mx,mz,.32);put('shrine-haiden',sx,sz,2.64);put('torii',sx+3.4,sz-6.2,2.64,{width:2.36,height:2.63});
  put('postbox-round',-.16,.73,.22);put('drying-poles',13.4,-1.03,-.32);put('rice-bundles',.05,4.84);
  put('tree-round',sx-4.5,sz-1.6,0,{species:2,height:5.4,spread:0});put('tree-round',12.1,-10.3,0,{species:1,height:5.6,spread:0});
  put('ajisai',sx+3.5,sz-.5,0,{size:1.15});put('ajisai',-15.8,-2.5,0,{size:1.16});
  put('susuki',mx+4.15,mz+2.6,.1,{count:3});put('susuki',mx+3.4,mz-4.1,0,{count:2});
  // The upstream channel arrives beside a working paddy. Its bed is below the levees;
  // lift the little block just enough for its water not to disappear into the stage disc.
  put('paddies',15.6,10.0,0,{plotsX:1,plotsZ:1,plotLength:10.6,plotWidth:5.8,channel:1,cut:0}).position.y+=.14;
  put('sugi',sx-3.7,sz+2.9,0,{height:8.6});put('sugi',sx-.8,sz+3.9,0,{height:7.6});
  put('matsu',-16.6,-6.1,0,{height:3.7});
  g.scale.setScalar(u);return g;
}});
