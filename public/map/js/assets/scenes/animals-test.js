// A small inspection yard, not the 130 m production scene. All child coordinates in
// metres, all visible things ordinary assets. The pond can be omitted at integration.
import * as THREE from 'three';
import { makeContext } from '../core/context.js';
import { defineAsset, buildAsset } from '../core/registry.js';

import { branchSeat } from '../parts/perch.js';
export { branchSeat };
defineAsset({name:'animals-test',label:'里山动物小院',params:{wildlife:{label:'显示动物',min:0,max:1,step:1,value:1}},budget:{triangles:280000},
  build({wildlife},ctx) {
    const u=ctx.unit,ground=(x,z)=>ctx.heightAt(x*u,z*u)/u,g=new THREE.Group();
    function put(id,p,x,z,y=0,yaw=0,salt=0,extra={}) {
      const local=makeContext({...ctx,unit:1,seed:ctx.seed*31+salt,heightAt:()=>0,...extra});
      const child=buildAsset(id,p,local).object;child.position.set(x,ground(x,z)+y,z);child.rotation.y=yaw;g.add(child);return child;
    }
    put('yard-soil',{radius:7},-1,-1,0,0,1,{keepOff:(x,z)=>1-THREE.MathUtils.smoothstep(Math.hypot(x/5,z/3.2),.65,1)});
    put('house-tiled',{length:8.5,width:3.6},-2,-4.9,0,Math.PI,2);
    put('paddies',{plotsX:1,plotsZ:1,plotLength:8,plotWidth:5,channel:0,cut:0},-3.4,5.1,.10,0,3);
    put('edge-plants',{length:7.6,breadth:.7,habitat:0},-3.4,1.3,.01,0,4);
    const tree=put('tree-round',{species:1,height:4.5},4.7,-3.9,0,0,5);
    const pond=put('koi',{basin:1},3.25,1.1,0,0,6);
    if(wildlife){
      put('chickens',{count:4},-2,-.53,.01,0,7);put('shiba',{},.55,-1.2,.01,.35,8);
      put('calico-cat',{},-1.88,-2.38,.441,-.47,9);
      put('field-life',{length:7.65,birds:24,fliers:18},-3.4,2.30,.28,0,10);
      const [x,y,z]=branchSeat(tree);put('crow',{},tree.position.x+x,tree.position.z+z,tree.position.y+y-ground(tree.position.x+x,tree.position.z+z),-.37,11);
      put('duck',{},3.6,2.08,.34,-.9,12);put('egret',{},1.15,1.58,.07,-.56,13);put('toki',{},-7.55,2.70,.25,.52,14);
    }else pond.children.filter(c=>c.name==='koi').forEach(c=>{c.visible=false;});
    g.scale.setScalar(u);return g;
  }});
