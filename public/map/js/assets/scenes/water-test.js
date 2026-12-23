// The actual confluence, plus one planted block and recognizable silhouettes on its banks.
// The tile is a cut through the shared plan. Assets themselves do not know this layout.
import * as T from 'three';
import { makeContext } from '../core/context.js';
import { defineAsset, buildAsset } from '../core/registry.js';
import { makePond, pondExtent } from '../ground/pond.js';
import { makeStream } from '../ground/stream.js';
import { topographicTile } from '../parts/water-table.js';
import { STREAM, POND, pondD, heightAt, waterAt } from './satoyama-plan.js';

defineAsset({name:'water-test',label:'里山水边样段',params:{},budget:{triangles:950000},build(_,ctx){
  const group=new T.Group(),tile=new T.Group(),local=makeContext({...ctx,unit:1,heightAt});
  group.add(tile);tile.position.set(-21,0,23);tile.add(topographicTile(local,-7,-44,49,-2));
  // Ends are cut at the tile boundaries, not relocated to more convenient elevations.
  const points=[...STREAM.points.slice(5,9),[44.8,-44]];
  tile.add(makePond({...POND,waterAt},local),makeStream({...STREAM,points,waterAt,exclude:(x,z)=>(pondD(x,z)-pondExtent)*POND.rz},local));
  function plant(name,x,z,seed,params={},turn=0,onFloor=false,extra={}){
    const c=Math.cos(turn),s=Math.sin(turn),ground=(u,v)=>heightAt(x+c*u+s*v,z-s*u+c*v);
    const o=buildAsset(name,params,makeContext({...local,seed:ctx.seed+seed,heightAt:onFloor?()=>0:ground,...extra})).object;
    o.position.set(x,onFloor?heightAt(x,z):0,z);o.rotation.y=turn;tile.add(o);
  }
  plant('paddies',2,-22,6,{plotsX:1,plotsZ:1,plotLength:14,plotWidth:9});
  plant('shed',3,-10,22,{},-.12,true);
  plant('tree-round',-2,-12,4,{species:4,height:7.2});plant('tree-round',11,-12,13,{species:2,height:5.6});
  plant('sugi',30,-11,9,{height:9});plant('sugi',33,-9,11,{height:7.5});plant('tree-round',37,-15,8,{species:1,height:5.8});
  for(const [x,z,rad] of [[-1,-10,5],[8,-32,4.4],[36,-12,5]])plant('grass',x,z,22,{radius:rad,height:.27,step:.64,flowers:.3,clump:16},0,false,{keepOff:(u,v)=>{
    const X=x+u,Z=z+v;return pondD(X,Z)<1.13 || waterAt(X,Z)!==null || (X>-2 && X<8 && Z>-13 && Z<-7)?1:0;}});
  group.scale.setScalar(ctx.unit);return group;
}});
