// 岸、浅滩和水面共用一条轮廓。水色从泉心向滩地过渡，不用透明片叠在地图的地表上。
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { LOOK, assetMaterial } from '../core/look.js';
import { Joinery } from './joinery.js';
import { Soft, V, place } from './soft.js';
import { mixc, tone } from './pieces.js';
import { WaterInstances } from './water-bed.js';
import { putReeds, putLily } from './water-plants.js';

export const { house: H, village: VIL, spot: S, water: W } = LOOK.albedo;
export const LEVEL = .38, TAU = Math.PI * 2;
const up = V(0, 1, 0), foam = mixc(W.ice, H.plaster, .34);
const linear = hex => new THREE.Color(hex).toArray();
const shingle = LOOK.colors.riverStone.map(linear);

// A low relief made of rings. Each row is [fraction of rim, height, pigment].
export function relief(group, ctx, n, rim, rows, name) {
  const pos = [], col = [], index = [];
  for (const [j, [k, y, c]] of rows.entries()) for (let i = 0; i < n; i++) {
    const a = TAU * i / n, [x, z] = rim(a, k);
    pos.push(x, typeof y === 'function' ? y(a) : y, z);
    col.push(...(typeof c === 'function' ? c(a, x, z) : c));
    if (j) {
      const p = (j - 1) * n + i, q = (j - 1) * n + (i + 1) % n;
      index.push(p, q, p + n, q, q + n, p + n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index); g.computeVertexNormals();
  // A horizontal mirror of the sky doesn't need the gain used to read timber under eaves.
  const water = name === '浅水', m = new THREE.Mesh(g, assetMaterial(ctx, { albedo: !water, snowHold: water ? 0 : .6, roughness: water ? .66 : .9 }));
  m.name = name; group.add(m);
}

export function waterfront(ctx, far) {
  const group = new THREE.Group(), r = rng(ctx.seed), J = new Joinery(ctx, .46), soft = new Soft(), plants = new WaterInstances(ctx);
  const grass = linear(LOOK.colors.grass[ctx.season]), moss = linear(LOOK.colors.moss[ctx.season]);
  let reedScale = 1;
  // The map bakes distant meshes by material before it can read instance transforms.
  const boards = far ? J.cut : J;
  const box = (x,y,z,w,h,d,c,ry=0,rx=0,rz=0) => boards.box(place(x,y,z,ry,rx,rz), w,h,d,c);
  const oval = (x,y,z,w,h,d,c,ry=0,rx=0,rz=0) => {
    const m = place(x,y,z,ry,rx,rz);
    if(far) soft.ball(m,w/2,h/2,d/2,c); else J.part('oval',m,w,h,d,c);
  };
  const line = (a,b,w,c,d=w) => J.line(new THREE.Matrix4(),a,b,w,d,c);
  const tube = (pts,rad,c,sides=6) => soft.tube(pts.map(p=>V(...p)),rad,()=>c,sides);
  function pool(rx, rz, { x=0, z=0, eye=[x,z], hue=W.body, bank=grass, bend=1, clear=false } = {}) {
    const phase = r() * TAU;
    const rim = (a,k=1) => {
      const t = 1 + bend * (.078*Math.sin(3*a+phase)+.048*Math.cos(5*a)+.028*Math.sin(9*a+.4));
      const shore = k + Math.sin(a*7+phase)*.044*Math.max(0,1-Math.abs(k-.89)*5);
      return [eye[0]+shore*(x-eye[0]+rx*t*Math.cos(a)), eye[1]+shore*(z-eye[1]+rz*t*Math.sin(a))];
    };
    const deep = mixc(hue, S.sign, clear ? .21 : .62), shallow = mixc(hue, W.ice, clear ? .19 : .25);
    if(clear) reedScale=1.8;
    const shoreColour = a=>mixc(bank,moss,.34+.31*Math.sin(5*a+phase));
    const rows = [[.001,LEVEL,tone(deep,clear ? .86 : .45)], [.26,LEVEL,tone(deep,clear ? .95 : .7)], [.59,LEVEL,hue],
      [.78,LEVEL,a=>mixc(hue,shallow,.36+.27*Math.sin(5*a))], [.93,LEVEL,shallow],
      [1,LEVEL,mixc(shallow,clear?S.copper:W.sand,.39)], [1.025,a=>.5+.1*Math.cos(5*a),shoreColour], [1.115,0,a=>tone(shoreColour(a),.78)]];
    relief(group,ctx,far?24:80,rim,far?[rows[0],rows[3],rows[5],rows[7]]:rows,'浅水');
    return rim;
  }
  function knoll(x,z,rx,rz,h,cap=moss) {
    const phase = r()*TAU;
    const rim = (a,k) => {
      const t = k*(1+.09*Math.sin(5*a+phase)+.05*Math.cos(7*a));
      return [x+rx*t*Math.cos(a), z+rz*t*Math.sin(a)];
    };
    const rows = [[.001,h,cap],[.63,h,cap],[.73,h*.93,tone(cap,.8)],[.77,h*.86,S.rock],
      [.9,h*.32,S.stoneShade],[1,.35,S.rock],[1.09,0,W.wet]];
    relief(group,ctx,far?10:40,rim,far?[rows[0],rows[1],rows[4],rows[6]]:rows,'礁岸');
  }
  // Short, broken glints lie flat on the surface, with tapered tips at both ends.
  function wake(x,z,rx,rz,start,end,width=.1,c=foam) {
    const n = 16;
    for (let i=0;i<n;i++) for (const [j,side] of [[i,0],[i+1,0],[i,1],[i+1,0],[i+1,1],[i,1]]) {
      const t = j/n, a = start+(end-start)*t, w = width*Math.sin(t*Math.PI)*side;
      soft.put(V(x+(rx+w)*Math.cos(a),LEVEL+.038,z+(rz+w)*Math.sin(a)),up,c);
    }
  }
  function stones(x,z,n,spread,size,y=LEVEL,wet=false) {
    for (let i=0;i<n;i++) {
      const w = size*r.range(.18,1), c = tone(r.pick(shingle),r.range(.7,1.1)*(wet?.56:1));
      oval(x+r.jit(spread),y,z+r.jit(spread*.68),w,w*r.range(.4,.9),w*r.range(.64,1.24),c,r()*TAU,r.jit(.25));
    }
  }
  function reeds(x,z,n,span=1.2) {
    for(let i=0;i<n;i++) {
      const X=x+r.jit(span), Z=z+r.jit(span*.6);
      putReeds(plants,ctx,r,{x:X,z:Z,y:LEVEL,h:.31});
      // Fan out broader sedges underneath the reed heads. Leave the bent, dry stalks in winter.
      if(ctx.season==='winter') continue;
      const straw = ctx.season==='autumn'?W.reedDry:W.reed;
      for(let j=0;j<6;j++) soft.blade(V(X,.26,Z),j*2.4+i,.89+.36*Math.cos(i+j),.14,
        {root:tone(straw,.48),tip:tone(straw,1.51),lean:.51,arch:1.24,segs:3});
    }
  }
  function lilies(x,z,n,span=1.3) {
    if(ctx.season==='winter') return;
    for(let i=0;i<n;i++) putLily(plants,ctx,r,{x:x+r.jit(span),z:z+r.jit(span*.6),y:LEVEL,h:.1},ctx.season==='summer'&&i%6===0);
  }
  function finish() {
    if(soft.triangles) group.add(new THREE.Mesh(soft.geometry(),assetMaterial(ctx,{albedo:true,side:THREE.DoubleSide,snowHold:0})));
    group.add(J.finish()); plants.addTo(group);
    if(reedScale>1) {
      // Scale each clump about its own foot, keeping the shore survey in metres.
      const matrix=new THREE.Matrix4(), scale=V(reedScale,reedScale,reedScale);
      for(const plant of group.children) if(plant.isInstancedMesh) {
        for(let i=0;i<plant.count;i++) { plant.getMatrixAt(i,matrix); plant.setMatrixAt(i,matrix.scale(scale)); }
      }
    }
    group.scale.setScalar(ctx.unit);
    return group;
  }
  return {ctx,far,group,r,J,soft,grass,moss,box,oval,line,tube,pool,knoll,wake,stones,reeds,lilies,finish};
}
