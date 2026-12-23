// 同一张米制布置表供资产近景和地图远形使用。雪场的索道与停车场仍归到访设施。
import { LOOK } from '../assets/core/look.js';
import { wings, resortLamps } from '../assets/buildings/upland.js';
import { beeches, birches } from '../assets/flora/upland.js';
import { herd, rails } from '../assets/props/upland.js';
import { pasture, pastureSurface } from '../assets/parts/pasture.js';
import { hill, slide, clouds } from '../assets/scenes/sights-upland.js';

const C = LOOK.albedo;
const shelf = pastureSurface(() => 0);
const grove = (seed, trees) => ['tree-grove', { stems: trees.map(([x,z,h,kind='sakura']) => ({x,z,h,kind})) },0,0,0,seed];
export const uplandPlaces = {
  muramatsu_park: { yard:[-29,29,-25,25], items:[
    ['cherry-walk',{},0,0,0,331], ['stone-lantern',{},-3.6,3,0,330], ['stone-lantern',{},3.6,3,0,329],
    grove(333,[[-16,-10,9],[-9,-13,8],[-3,-14,10],[4,-13,8],[11,-12,9],[17,-7,8],[18,0,9],
      [15,10,9],[9,14,7],[-7,14,8],[-14,11,9],[-18,3,8],[-19,-4,9]]),
  ] },
  kamoyama_park: { yard:[-25,25,-24,24], items:[
    ['shrine-haiden',{},-5,-8,0,341], ['torii',{width:4.6,height:5.6},-5,12,0,342],
    ['camellia-hill',{},0,0,0,344],
    grove(343,[[-15,-15,15,'sugi'],[-10,-14,12,'sugi'],[-1,-15,14,'sugi'],[4,-15,11,'sugi'],
      [-16,-6,8,'shii'],[-16,4,8,'shii'],[-12,15,7],[1,15,6]]),
  ] },
  echigo_hillside_park: { yard:[-31,31,-23,25], items:[
    ['flower-hillside',{},0,0,0,354],
    grove(355,[[-22,-8,8,'shii'],[-16,-15,8],[15,-15,9],[22,-7,7]]),
  ] },
  bijin: { yard:[-78,78,-74,57], seasonal:true, items:[['pale-grove',{},0,0,0,436]] },
  sasagamine: { yard:[-41,46,-35,35], seasonal:true, items:[
    ['pale-grove',{birch:1},0,0,0,434], ['spring-pasture',{},0,0,0,433],
  ] },
  myoko: { yard: [-22,22,-10,16], items: [['snow-lodge',{},0,0,0,421]] },
  ishiuchi: { yard: [-23,23,-13,23], items: [['lift-terminal',{},0,0,0,422]] },
  naeba: { yard: [-23,39,-18,25], items: [['naeba-wings',{},0,0,0,423]] },
};
// 林道和牧场落在不同的坡面上。按近档的固定比例取高，不能用预加载时尚在变化的模型比例。
export function uplandHeight(s, heightAtXZ, surface, minScale) {
  if (s.id !== 'bijin' && s.id !== 'sasagamine') return;
  const k = s.k0 * minScale, {x,z} = s.model.position, a = s.model.rotation.y;
  const c = k*Math.cos(a), t = k*Math.sin(a);
  return (u,v) => (surface + heightAtXZ(x+c*u+t*v,z-t*u+c*v) - s.ground - .004) / k;
}
export const uplandLamps = {
  'snow-lodge': resortLamps('lodge'), 'lift-terminal': resortLamps('station'), 'naeba-wings': resortLamps('tower'),
};
export const uplandBlocks = {
  'cherry-walk'(B) {
    B.round(5,5,.4,0,0,0,C.gGravel);
    B.box(4,2.7,4,0,0,0,C.stone);
    B.box(2,4.8,1.5,0,2.7,0,C.stoneCool);
    return 7.5;
  },
  'camellia-hill'(B) {
    const [x,z,rx,,h] = hill;
    B.round(3,rx,h,x,0,z,C.gGrass);
    slide.slice(1).forEach(([x,y,z],i)=>{
      const [u,h,v] = slide[i], d = Math.hypot(x-u,z-v);
      const chute = B.box(2,.8,Math.hypot(d,h-y)+.3,(u+x)/2,(h+y)/2-.4,(v+z)/2,C.jacketYellow);
      chute.rotation.set(Math.atan2(h-y,d),Math.atan2(x-u,z-v),0,'YXZ');
    });
    return 10;
  },
  'flower-hillside'(B) {
    for(const [x,z,r,h] of clouds) B.round(.45*r,r,h,x,0,z,C.awningWhite);
    for(let i=0;i<3;i++) for(let j=-2;j<=2;j++) {
      B.round(3.5,4,2,j*8,0,5+i*5+2*Math.cos(j*1.6),[C.vetchPink,C.bractIvory,C.persimmon][i]);
    }
    return 5.5;
  },
  'pale-grove'(B,{birch}) {
    const grove = birch ? birches : beeches;
    let top = 0;
    for (const [x,z,h] of grove) {
      const reach = h + (birch ? shelf(x,z) : 0);
      const crown = B.tree(x,z,reach,'keyaki');
      const spread = birch ? .59 : .51;
      crown.scale.x *= spread; crown.scale.z *= spread;
      crown.scale.y *= 1.13;
      B.taper(.84,1.56,reach*.54,x,0,z,C.plaster);
      top = Math.max(top,reach*1.019);
    }
    return top;
  },
  'spring-pasture'(B) {
    const {x:cx,z:cz,rx,rz} = pasture;
    B.round(rx*.74,rx*1.06,2.4,cx+1.7,0,cz+1.5,C.grassSun).scale.z=rz/rx;
    for (const [x,z,a,k] of herd) {
      B.box(2*k,k,k,x,2.4+.5*k,z,C.fauna.snow).rotation.y=a;
      for (const sign of [-1,1]) B.box(.5*k,.63*k,.55*k,x+sign*.63*k*Math.cos(a),2.4,z-sign*.63*k*Math.sin(a),C.fauna.ink);
      B.box(k,k,.84*k,x+Math.cos(a)*k,2.4+.7*k,z-Math.sin(a)*k,C.fauna.ink);
    }
    for (const [x,z] of rails) B.box(.58,5.8,.58,x,0,z,C.innWood);
    rails.slice(1).forEach(([x,z],i)=>{
      const [u,v] = rails[i];
      B.box(Math.hypot(x-u,z-v),.46,.3,(x+u)/2,4,(z+v)/2,C.woodPale).rotation.y=Math.atan2(v-z,x-u);
    });
    B.round(5.6,5.6,.5,14,2.3,5,C.onsenEmerald);
    return 5.6;
  },
  'snow-lodge'(B) {
    B.box(38,15,14,0,-3,0,C.plaster);
    B.gable(40,8.25,6.4,12,C.totanRed);
    for (const y of [2,5.6,9.2]) B.box(36,1.6,.3,0,y,7.1,C.curtain);
    B.box(8.4,14,6,0,0,6,C.panelWarm);
    B.frustum(5.1,4.75,.7,4.75,4.8,14,C.totanRed,0,5.6);
    B.box(6,4.8,4.5,0,0,11.3,C.innWood);
    for (const x of [-16,15]) B.box(1.65,4,1.65,x,15.6,-1.3,C.brick);
    return 19.7;
  },
  'naeba-wings'(B) {
    for (const [x,z,h,w,d] of wings) {
      B.box(w+.5,4,d+.5,x,-3,z,C.stoneCool);
      B.box(w,h,d,x,0,z,C.panelWarm);
      for(let y=5;y<h-1;y+=3.6) B.box(w+.36,1.8,d+.36,x,y,z,C.curtain);
      B.box(w+1.3,1.6,d+1.3,x,h,z,C.totanRed);
      B.box(4.2,1.5,4.4,x-w*.22,h+1.5,z-1,C.panel);
    }
    B.box(10.8,4.4,5,.9,0,20,C.innWood);
    return 68;
  },
  'lift-terminal'(B) {
    B.box(40,6,20,0,-3,0,C.stone);
    B.box(19,8,16,10,2,0,C.panelWarm);
    B.box(19,4,.6,10,3.4,8.1,C.curtain);
    B.box(21,.9,20,10,10,0,C.tile);
    for (const x of [-18,-2]) for (const z of [-8,8]) B.box(.8,10,.8,x,2.75,z,C.iron);
    B.box(22,1,21,-10,12,0,C.spot.sign);
    B.box(22,.6,.4,-10,12,10.5,C.spot.cabinOrange);
    B.box(5.5,2.3,14.4,11,0,14,C.concreteOld).rotation.y=Math.PI/4;
    return 13;
  },
};
