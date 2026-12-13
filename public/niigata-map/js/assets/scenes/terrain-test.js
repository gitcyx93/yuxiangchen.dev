// Relief proof, not the finished village. The six flooded shelves, one valley paddy block and
// two strips of meadow are rulers for the terrain. All placement below is in survey metres.
import * as THREE from 'three';
import { makeContext } from '../core/context.js';
import { buildAsset, defineAsset } from '../core/registry.js';
import { OUTER, TERRACE_STRIPS, LOWLAND, TRACKS, STREAM, nearLine, laneAt, heightAt, groundCoverAt } from './satoyama-plan.js';

function onField(x,z,strip) {
  const a=strip.front,b=strip.back,n=a.length-1,t=(x-a[0][0])/(a[n][0]-a[0][0])*n;
  if(t<0||t>n)return false;
  const i=Math.min(n-1,Math.floor(t)),f=t-i;
  return z>=a[i][1]+f*(a[i+1][1]-a[i][1]) && z<=b[i][1]+f*(b[i+1][1]-b[i][1]);
}
defineAsset({name:'terrain-test',label:'里山地形 · 梯田与农道', budget:{triangles:5200000},
  build(params,ctx) {
    const group=new THREE.Group(), local=opts=>makeContext({...ctx,unit:1,heightAt,...opts});
    group.add(buildAsset('terrain',{extent:OUTER,tracks:TRACKS,coverAt:groundCoverAt},local()).object);
    TERRACE_STRIPS.forEach((strip,i)=>group.add(buildAsset('paddies',{strip},local({seed:ctx.seed+i+1})).object));
    const [px,pz,angle,plotsX,plotsZ]=LOWLAND[0];
    const paddy=buildAsset('paddies',{plotsX,plotsZ,channel:0},local({heightAt:(x,z)=>heightAt(px+x,pz+z)})).object;
    // The old rectangular generator sinks its floors 8 cm. Clear the continuous skin, even after harvest.
    paddy.position.set(px,.11,pz);paddy.rotation.y=angle;group.add(paddy);
    for(const [cx,cz,radius] of [[-12,4,10],[14,26,8]]) {
      const keepOff=(lx,lz)=>{
        const x=cx+lx,z=cz+lz;
        if(nearLine(x,z,STREAM.points)<2 || TERRACE_STRIPS.some(t=>onField(x,z,t)))return 1;
        const {distance:d,strength}=laneAt(x,z);
        const remove=strength*(1-Math.min(1,Math.max(0,(Math.abs(d-.76)-.17)/.22)));
        return {remove,height:(1-remove)*(d<.6?1-.45*strength:1)};
      };
      const grass=buildAsset('grass',{radius,step:.55,height:.30,flowers:.17},local({heightAt:(x,z)=>heightAt(cx+x,cz+z),keepOff})).object;
      grass.position.set(cx,0,cz);group.add(grass);
    }
    group.scale.setScalar(ctx.unit);return group;
  }});
