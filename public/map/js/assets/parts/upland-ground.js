import * as THREE from 'three';
import { V, Soft, place } from './soft.js';
import { mixc, tone } from './pieces.js';

// 小路随中心线收窄；两侧埋入土里，不在草上悬一条薄片。
export function trail({ hard, r, C, ground }, points, width, color = C.gGravel) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x,z,y=.13]) => V(x,y,z)));
  const n = Math.ceil(curve.getLength());
  let prev;
  for (let i=0;i<=n;i++) {
    const p = curve.getPointAt(i/n), t = curve.getTangentAt(i/n);
    const w = width * (.44 + .07*Math.sin(10*i/n) + r.jit(.035));
    const row = [-1.5,-1,0,1,1.5].map(k => {
      const x = p.x+k*t.z*w, z = p.z-k*t.x*w;
      return V(x, ground(x,z)+p.y-(k?.055:0)-(Math.abs(k)>1?1.25:0), z);
    });
    if (prev) for (let j=0;j<4;j++) {
      const c = tone(color, (j===0 || j===3 ? .7 : 1)*r.range(.96,1.04));
      hard.tri(prev[j],row[j],prev[j+1],c);
      hard.tri(row[j],row[j+1],prev[j+1],c);
    }
    prev = row;
  }
}

// 同一条草坡剖面也用于定位草丛、滑梯支腿和花株。
export function bank(U, season, x, z, rx, rz, rise) {
  const { soft, C } = U;
  const color = season==='autumn' ? C.gGrass : season==='winter' ? C.grassRoot : mixc(C.grassBlade,C.grassSun,.25);
  const height = (u,v) => rise*Math.max(0,1-((u-x)/rx)**2-((v-z)/rz)**2)**2;
  const n = 32;
  let prev;
  for (let j=0;j<=10;j++) {
    const row = [];
    for (let i=0;i<=n;i++) {
      const a = i*2*Math.PI/n, t = j/10*(1+.055*Math.cos(a*3)+.028*Math.sin(a*5));
      const u = x+rx*t*Math.cos(a), v = z+rz*t*Math.sin(a);
      const p = V(u,height(u,v)-(j===10?1.3:0),v);
      const normal = V(height(u-.1,v)-height(u+.1,v),.2,height(u,v-.1)-height(u,v+.1)).normalize();
      row.push([p,normal,tone(color,1.05-.28*t)]);
      if (i && prev) {
        if (j>1) for (const vertex of [prev[i-1],prev[i],row[i]]) soft.put(...vertex);
        for (const vertex of [prev[i-1],row[i],row[i-1]]) soft.put(...vertex);
      }
    }
    prev = row;
  }
  return height;
}

// 只种在指定的斑块里；越靠近踩过的土，草越矮。冬季只留少量枯梗。
export function meadow(U, season, patches, height = U.ground) {
  const {r,C} = U, tuft = new Soft(), poses = [], dry = season==='winter'||season==='autumn';
  for (let i=0;i<13;i++) tuft.blade(V(r.jit(.21),0,r.jit(.21)),i*2.4,r.range(.38,.87),r.range(.055,.12),{
    lean:r.range(.25,1),segs:2,root:dry?C.soilWorn:C.grassRoot,tip:dry?C.plume:r.pick([C.grassSun,C.grassBlade,C.leafPale]),
  });
  for (const [cx,cz,rx,rz] of patches) {
    const count = rx*rz*(season==='winter'?.9:5);
    for (let i=0;i<count;i++) {
      const a = i*2.4, d = Math.sqrt(r()), x = cx+Math.cos(a)*rx*d, z = cz+Math.sin(a)*rz*d;
      const s = (1.35-.68*d)*r.range(.65,1.42);
      poses.push(place(x,height(x,z)-.08,z,r()*6.28).scale(V(s,s,s)));
    }
  }
  U.repeat(tuft,poses,{side:THREE.DoubleSide,sway:true});
}
