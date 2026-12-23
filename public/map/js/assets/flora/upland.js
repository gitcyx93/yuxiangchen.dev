import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { mixc, tone } from '../parts/pieces.js';
import { Soft, V, place } from '../parts/soft.js';
import { upland } from '../parts/upland.js';
import { meadow, trail } from '../parts/upland-ground.js';
import { pastureSurface } from '../parts/pasture.js';
import { plantGrove } from './tree-grove.js';

// 同龄次生林：错行种植，主径从入口穿到后排，南边留出摊屋和停车场。
const walk = z => -2 + 4*Math.sin((z-26)*.139);
function beechStand() {
  const r = rng(436), trees = [];
  for(let j=0;j<10;j++) for(let i=0;i<13;i++) {
    const x = (i-6)*10.6 + (j%2 ? 2.4 : -2.4) + r.jit(1.6), z = j*10.8-62+r.jit(1.8);
    if ((x/72)**2+((z+9)/62)**2>1 || Math.abs(x-walk(z))<5) continue;
    if (z>26 && x>-35 && x<33) continue;
    // 西边两排给原有曲径让出树脚。
    const inset = (i===1 && j===6) || (i===2 && j===8) ? 3 : 0;
    trees.push([x+inset,z,28+r.jit(3.2)]);
  }
  return trees;
}
export const beeches = beechStand();
export const birches = [[-21,-7,18],[-17,-14,22],[-10,-15,19],[16,-13,19],[23,-9,22],[26,-3,16]];

// 细长白干上的浅灰皮孔。榉树本身的主枝、末梢、逐叶近景和远叶簇仍由树库生长。
function paleBoles(U, stems, bark, ground, birch) {
  const { C, r } = U, trunk = new Soft(), radius = birch ? .64 : .73;
  trunk.tube([V(0,-.65,0),V(0,.85,0),V(0,3,0),V(0,9,0),V(0,13,0)],
    [radius*1.55,radius*1.18,radius,radius*.86,.22],t=>tone(bark,.76+t*.41),10);
  for(let j=0;j<12;j++) {
    const a=r()*Math.PI*2, y=r.range(2.5,9), d=radius*(1-(y-3)*.023);
    trunk.ball(place(Math.sin(a)*d,y,Math.cos(a)*d,a,0,r.jit(.15)),r.range(.12,.39),r.range(.035,.075),.05,birch?C.woodGrey:C.stonePale);
  }
  U.repeat(trunk,stems.map(([x,z,h])=>place(x,ground(x,z),z,r()*6.28).scale(V(1,h/(birch?21:28),1))));
}

defineAsset({ name:'pale-grove', label:'山毛榉林与白桦林', budget:{triangles:2400000},
  params:{ birch:{label:'树种（0 山毛榉、1 白桦）',min:0,max:1,step:1,value:0} },
  build({birch},ctx) {
    const U = upland(ctx), {C,soft,r} = U, stems = birch ? birches : beeches;
    const ground = birch ? pastureSurface(U.ground) : U.ground;
    const bark = mixc(C.barkPale,C.awningWhite,birch?.93:.72);
    // 高干、窄冠。母株在地面铺开之前先缩回自己的横纵单位，林间空隙在四季一致。
    const k = birch ? 2.5 : 4, width = k*(birch?.59:.455);
    const trees = plantGrove({...ctx,unit:k,look:{...ctx.look,albedo:{...C,barkBrown:bark}}},
      stems.map(([x,z,h])=>({ x:x/width,y:ground(x,z)/k,z:z/width,h:h/k,kind:'keyaki' })), {cell:100});
    trees.scale.set(width,k,width);
    paleBoles(U,stems,bark,ground,birch);
    for (const [x,z,h] of stems) {
      for (let j=0;j<6;j++) {
        const a = j*1.047+r.jit(.3), dx = Math.sin(a), dz = Math.cos(a);
        const root = (d,y) => V(x+d*dx,ground(x+d*dx,z+d*dz)+y,z+d*dz);
        soft.tube([root(0,h*.07),root(.75,.28),root(1.76,-.15)],
          [.32,.28,.06],t=>mixc(bark,C.barkRoot,t));
      }
    }
    if (!birch) {
      trail(U,Array.from({length:19},(_,i)=>{const z=28-i*5;return [walk(z),z];}),3.9,C.soilPacked);
      meadow(U,ctx.season,stems.map(([x,z])=>[x,z,3.1,2.1]));
      for(let i=0;i<64;i++) {
        const z = r.range(-58,23), x = walk(z)+(i%2===0?-4:4)+r.jit(1.5);
        soft.ball(place(x,ground(x,z),z,i),.6,.27,.45,r.pick([C.moss,C.stone,C.barkRoot]));
      }
    }
    const group = U.finish(); group.add(trees);
    return group;
  } });
