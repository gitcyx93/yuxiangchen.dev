// Small living groups. Coordinates (including flight height) are metres local to the asset.
// Position a koi group at a water surface, a crow at a branch, a cat at a veranda plank.
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { brood } from '../parts/critter-motion.js';
import { shiba, cat, chicken } from '../parts/yard-animals.js';
import { insect, perchingBird, koi } from '../parts/field-animals.js';
import { gardenPool, WATERLINE } from '../parts/garden-pool.js';

const parameter=(label,min,max,step,value)=>({label,min,max,step,value});
const root=ctx=>{const g=new THREE.Group();g.scale.setScalar(ctx.unit);return g;};
const height=(ctx,x,z)=>ctx.heightAt(x*ctx.unit,z*ctx.unit)/ctx.unit;
for (const [motion, label, make, margin, budget, assetId = motion] of [
  ['cat', '缘侧的三花猫', cat, .12, 1200, 'calico-cat'],
  ['shiba', '院里的柴犬', shiba, .20, 2000],
  ['crow', '柿树上的乌鸦', (C,r)=>perchingBird(C,r,true), .11, 900],
]) {
  defineAsset({name:assetId,label,params:{size:parameter('大小',.75,1.3,.05,1)},budget:{triangles:budget},
    build({size},ctx){const r=rng(ctx.seed),g=root(ctx);g.add(brood(make(ctx.look.albedo.fauna,r),motion,[[0,0,0,0,size]],ctx,r,margin));return g;}});
}

defineAsset({name:'chickens',label:'院里觅食的鸡',params:{count:parameter('只数',1,8,1,4)},budget:{triangles:16500},
  build({count},ctx){const r=rng(ctx.seed),g=root(ctx),sets=[[],[]];count=Math.round(count);
    for(let i=0;i<count;i++){const x=((i%3)-(Math.min(count,3)-1)/2)*1.15+r.jit(.08),z=(Math.floor(i/3)-(Math.ceil(count/3)-1)/2)*1.10+r.jit(.06);
      sets[+(i===0)].push([x,height(ctx,x,z),z,r.range(-.8,.8),r.range(.92,1.07)]);}
    for(const [cock,rows] of sets.entries())if(rows.length)g.add(brood(chicken(ctx.look.albedo.fauna,r,!!cock),'chicken',rows,ctx,r,.67));return g;}});

defineAsset({name:'koi',label:'池里的锦鲤',params:{count:parameter('条数',3,9,1,3),basin:parameter('带示范池（接水面时关）',0,1,1,1)},budget:{triangles:16800},
  build({count,basin},ctx){const r=rng(ctx.seed),g=root(ctx),sets=[[],[],[]];if(basin)g.add(gardenPool(ctx,r));
    for(let i=0;i<Math.round(count);i++) {const paint=i%3;sets[paint].push([(paint-1)*.43+r.jit(.075),(basin?WATERLINE:0)-.135-r.range(0,.025),r.jit(.17),r.jit(.45),r.range(.9,1.12)]);}
    for(const [paint,rows] of sets.entries())g.add(brood(koi(ctx.look.albedo.fauna,r,paint),'koi',rows,ctx,r,1.25));return g;}});

// Sparrows sit along the bank's centre line. Insects use the field side (+Z) in autumn,
// the flower side (-Z) in spring/summer. Even in winter the bank is not wholly deserted.
defineAsset({name:'field-life',label:'田边的雀群与飞虫',params:{length:parameter('田埂长（米）',2,12,.5,4),birds:parameter('麻雀上限',1,40,1,12),fliers:parameter('飞虫上限',0,24,1,12)},budget:{triangles:63000},
  build({length,birds,fliers},ctx){const r=rng(ctx.seed),g=root(ctx),C=ctx.look.albedo.fauna,rows=[];
    const n=Math.max(1,Math.round(birds*(ctx.season==='winter'?.25:1)));
    for(let i=0;i<n;i++) {const x=((i+.5+r.jit(.38))/n-.5)*length,z=r.jit(.18);
      rows.push([x,height(ctx,x,z),z,r.range(-Math.PI,Math.PI),r.range(.93,1.09)]);}
    g.add(brood(perchingBird(C,r,false),'sparrow',rows,ctx,r,.12));
    if(ctx.season!=='winter'&&Math.round(fliers)>0){const dragon=ctx.season==='autumn',flight=[];
      for(let i=0;i<Math.round(fliers);i++){const x=((i+.5+r.jit(.42))/Math.round(fliers)-.5)*length,z=dragon?r.range(.65,1.9):r.range(-1.35,-.58);
        flight.push([x,height(ctx,x,z)+(dragon?r.range(.95,1.47):r.range(.39,.73)),z,r.range(-Math.PI,Math.PI),r.range(.94,1.12)]);}
      g.add(brood(insect(C,r,dragon),dragon?'dragonfly':'butterfly',flight,ctx,r,dragon?.61:.42));}
    return g;}});
