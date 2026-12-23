import * as THREE from 'three';
import { tone, mixc } from '../parts/pieces.js';
import { C, V, range, along, strip, deep, pool, ripple } from './valley.js';

// The original Okutadami abutments, crest and service road are in landmark
// units. Keep every tie-in to that drawing; one unit here spans forty metres.
export const RESERVOIR = {
  shore: [[-.75,.2],[-.67,-.28],[-.42,-.6],[-.57,-.96],[-.27,-1.35],
    [-.08,-1.52],[.18,-1.32],[.28,-.98],[.65,-.75],[.5,-.32],[.75,.2]],
  ridge: [[-1.04,.4,.84],[-1.16,-.2,1.02],[-.91,-.6,1.12],[-.89,-1.04,.94],[-.48,-1.48,.8],
    [-.08,-1.67,.74],[.41,-1.48,.84],[.65,-1.12,.99],[1.04,-.73,.86],[1.16,-.22,.93],[1.02,.4,.8]],
  foot: [[-1.25,.72],[-1.55,-.16],[-1.36,-.65],[-1.16,-1.17],[-.62,-1.68],
    [-.08,-1.82],[.58,-1.65],[.93,-1.35],[1.42,-.78],[1.53,-.12],[1.23,.73]]
};

export function okutadami(b, stage) {
  const {r,detail,rock,water,turf,far}=b;
  const curve=(points,y)=>new THREE.CatmullRomCurve3(points.map(([x,z,h])=>V(40*x,40*(y??h),40*z)));
  const shore=curve(RESERVOIR.shore,.64), ridge=curve(RESERVOIR.ridge), foot=curve(RESERVOIR.foot,0);
  const n=far?20:60;
  const top=range(n,(t,i)=>{
    const v=ridge.getPoint(t);
    if(i>0 && i<n) v.y+=1.2*Math.sin(54*t)+.8*Math.sin(32*t);
    return v;
  });
  const lip=range(n,(t,i)=>along(shore.getPoint(t),top[i],i===0||i===n?0:detail.jit(.068)).setY(25.6));
  const toe=range(n,t=>foot.getPoint(t));
  const low=lip.map((p,i)=>along(p,top[i],detail.range(.09,.25)).setY(p.y+detail.range(.4,.83)));
  const high=lip.map((p,i)=>along(p,top[i],.48+.21*Math.sin(31*i/n)+detail.jit(.1)));
  strip(rock,lip,low,i=>tone(C.water.sand,.84+.08*(i%3)));
  strip(rock,low,high,i=>tone(C.spot.stoneShade,detail.range(.73,1.23)));
  strip(turf,high,top,i=>mixc(C.moss,C.leafPale,.5+.34*Math.cos(i*23/n)));
  strip(turf,top,toe,i=>mixc(C.village.shrub,C.leaf,.46+.31*Math.sin(i*33/n)));
  for(const i of [0,n]) {
    const rim=[lip[i],low[i],high[i],top[i],toe[i]];
    const base=rim.map((v,k)=>V(v.x,0,v.z+[9,10,12,10,0][k]));
    const broken=rim.map((v,k)=>along(v,base[k],.45).add(V(0,0,k===4?0:2.6)));
    strip(rock,rim,broken,C.spot.rock);
    strip(turf,broken,base,C.moss);
    // Scree rests on the toe. Keep the inspection ramp clear on the east.
    for(let j=0;j<11;j++) {
      const t=j/11, v=along(base[0],base[3],t);
      const h=1.4+Math.sin(t*Math.PI)*(i===0?5.8:3.4);
      b.stone(v.x+(i===0?-1:1),.08,v.z-1.8+detail.jit(1.25),detail.range(1.8,3.4),h*detail.range(.77,1.15),3.8,detail.range(.63,1));
    }
  }
  const inside=lip.map((v,i)=>along(v,V(0,25.6,-23),i===0||i===n?0:.067));
  strip(water,lip,inside,pool);
  for(const [a,c,d] of THREE.ShapeUtils.triangulateShape(inside.map(v=>new THREE.Vector2(v.x,v.z)),[])) {
    water.tri(inside[a],inside[d],inside[c],deep);
  }
  if(!far) for(let i=1;i<n;i++) {
    const v=low[i], scale=detail.range(.58,1.48);
    if(i%4) b.stone(v.x,v.y-.48,v.z,1.74*scale,1.34*scale,2*scale,detail.range(.74,1.4));
    if(i%5===1) {
      const p=along(inside[i],V(0,25.6,-24),.24);
      ripple(b,p.x,25.68,p.z,detail.range(1.2,3.2),.27,C.water.ice);
    }
    for(let j=0;j<3;j++) b.tuft(along(top[i],high[i],detail()),detail.range(.94,2.2));
  }
  for(const i of [1,2,4,5,6,9,12,13,16,17]) {
    const v=top[i*n/20];
    b.tree(v,r.range(6.5,10),i%3?'sugi':'shii');
  }
  // On the map the existing gravity section, outlet and railings stay intact.
  if(stage) b.beam(V(-30,14,10.2),V(30,14,10.2),28,5,C.concrete);
}
