// Nursery row, clipped garden edge, and a planted woodland rising behind them. Only placement here.
// The rear plot is a cropped hill from the shared satoyama plan, feathered back to the stage floor.
import * as THREE from 'three';
import { defineAsset,buildAsset } from '../core/registry.js';
import { makeContext } from '../core/context.js';
import { heightAt as land } from './satoyama-plan.js';

defineAsset({name:'trees-test',label:'里山树圃与坡林',params:{},budget:{triangles:560000},build(_,ctx){
  const group=new THREE.Group(),u=ctx.unit, hx=-2,hz=-15,R=21;
  const hill=(x,z)=>.53*Math.max(0,land(-25+x*.7,33-z*.85)-3)*(1-THREE.MathUtils.smoothstep(Math.hypot((x-hx)*.86,z-hz),3,R-2));
  const ground=(x,z)=>ctx.heightAt(x*u,z*u)/u+hill(x,z);
  let serial=0;
  // Reuse the soil asset as a moss-and-earth backing only on this cutaway, until the terrain is integrated.
  const C=ctx.look.albedo, floorLook={...ctx.look,albedo:{...C,soilWorn:C.moss,soilPacked:C.grassRoot}};
  function put(name,x,z,params={},rigid=false) {
    const local=makeContext({...ctx,unit:1,seed:ctx.seed*37+serial++,heightAt:(lx,lz)=>ground(x+lx,z+lz),keepOff:()=>1,
      look:name==='yard-soil'?floorLook:ctx.look});
    const obj=buildAsset(name,params,local).object;obj.position.set(x,rigid?ground(x,z):0,z);group.add(obj);return obj;
  }
  put('yard-soil',hx,hz,{radius:R}); put('oak-copse',hx,hz,{trees:18,radius:15.2});
  put('ginkgo',-14,2);put('ume',-5,3);put('kuri',3,3);put('shidare-yanagi',13,2);
  put('tsubaki',-8,10);put('satsuki',-4.7,10);put('ikegaki',2,10,{length:7});
  put('torii',-17,5,{width:2.3},true);put('stone-lantern',-11,5,{},true);put('shed',7,-2,{},true);
  group.scale.setScalar(u);return group;
}});
