import { defineAsset } from '../core/registry.js';
import { upland } from '../parts/upland.js';
import { Soft, V, place } from '../parts/soft.js';
import { meadow, trail } from '../parts/upland-ground.js';
import { mixc, tone } from '../parts/pieces.js';
import { pastureSurface, grassland } from '../parts/pasture.js';

// 牧场中的方向、体型和低头姿势。地图上略放大牛只，让腹下的亮缝仍能辨认。
export const herd = [[-15,2,-.47,3.25],[-6,-5,.31,2.85],[6,-8,-2.69,3.1],[5,5,-.16,3.25],[-7,8,2.81,2.58]];
export const rails = [[-24,1],[-23,7],[-19,12],[-14,15],[-8,16.6],[-2,17],[4,17.5],[10,17.1],[16,16]];
function cow(F, down) {
  const p = new Soft(), c = down ? F.ink : F.chestnut;
  const head = down ? .51 : 1.42, nose = down ? .23 : 1.22;
  p.ball(place(0,1.02,0),1,.54,.44,F.snow);
  p.ball(place(-.56,1.12,0),.52,.51,.46,c);
  p.ball(place(.41,1.16,.05),.38,.43,.421,c);
  p.tube([V(.56,1.16,0),V(.83,1.12,0),V(1.17,head,0)],[.36,.34,.22],()=>c,9);
  p.ball(place(1.23,head,0),.32,.32,.24,c);
  p.ball(place(1.44,nose,0),.23,.14,.215,F.salmon);
  for(const s of [-1,1]) {
    p.ball(place(1.35,head+.04,s*.214),.05,.052,.03,F.ink);
    p.ball(place(1.14,head+.18,s*.29,0,-s*.42),.14,.068,.19,c);
    p.ball(place(1.63,nose+.035,s*.09),.032,.031,.034,c);
    for(const e of [-1,1]) {
      const x = e*.64, z = s*.24;
      p.tube([V(x,.95,z),V(x+s*.065,.4,z),V(x+s*.09,.06,z)],[.18,.085,.064],t=>mixc(c,F.snow,t));
      p.ball(place(x+s*.09,.065,z),.119,.09,.1,F.ink);
    }
  }
  p.tube([V(-.85,1.23,0),V(-1.12,.94,.02),V(-1.19,.35,.18)],[.061,.045,.028],()=>c);
  p.ball(place(-1.19,.31,.18),.06,.14,.068,c);
  return p;
}

defineAsset({name:'spring-pasture',label:'笹峰 · 泉边牧场',budget:{triangles:150000},build(_,ctx) {
  const U = upland(ctx), {C,r,box,soft} = U;
  const ground = pastureSurface(U.ground);
  grassland(U,ctx.season,ground);
  for(const pose of [0,1]) {
    const matrices = herd.filter((_,i)=>i%2===pose).map(([x,z,a,k])=>{
      const dx = .64*k*Math.cos(a), dz = -.64*k*Math.sin(a);
      const front = ground(x+dx,z+dz), back = ground(x-dx,z-dz);
      return place(x,(front+back)/2,z,a,0,Math.atan2(front-back,1.28*k)).scale(V(k,k,k));
    });
    U.repeat(cow(C.fauna,pose),matrices);
  }
  for (let i=0;i<rails.length;i++) {
    const [x,z] = rails[i];
    box(x,ground(x,z)+1.32,z,.58,4.15,.58,C.woodPale);
    box(x,ground(x,z)+3.41,z,.65,.19,.65,C.thatchCut);
    if (i===0) continue;
    const [u,v] = rails[i-1], a = Math.atan2(v-z,x-u);
    const rise = ground(x,z)-ground(u,v), d = Math.hypot(x-u,z-v);
    for(const y of [1.15,2.61]) box((x+u)/2,y+ground(u,v)+rise/2,(z+v)/2,Math.hypot(d,rise),.42,.28,C.innWood,a,0,Math.atan2(rise,d));
  }
  trail({...U,ground},[[15.6,13.6],[13,11],[9,10],[3,8],[-4,3],[-14,3]],2.65,C.soilPacked);
  const wet = ctx.season==='winter' ? C.water.ice : C.onsenEmerald;
  const level = ground(14,5);
  soft.ball(place(14,level-.84,5),6.2,1.54,4.9,C.water.wet);
  soft.ball(place(14,level+.55,5),5.67,.33,4.15,wet);
  for(let i=0;i<24;i++) {
    const a = i*Math.PI/12, k = r.range(.74,1.5);
    const x = 14+5.55*Math.cos(a), z = 5+4.24*Math.sin(a), y = ground(x,z);
    soft.ball(place(x,(level+y)/2+.31,z,a),k,k*r.range(.65,1.17)+Math.abs(y-level)/2,.95*k,r.pick([C.stone,C.stonePale,C.moss]));
  }
  soft.tube([V(17,level+2.04,1.9),V(16,level+1.95,2.5),V(15.4,level+.62,3.8)],[.32,.23,.33],()=>tone(wet,1.6));
  soft.ball(place(17.3,level+.86,1.12),1.66,1.9,1.5,C.stoneCool);
  meadow(U,ctx.season,[[-18,-7,7,5],[3,-15,15,3],[-14,13,7,2],[0,16,9,2],[20,-5,6,6],[16,11,6,1.4],[-1,-4,4,3],[-25,2,3,5],[25,9,4,3]],ground);
  // 向林缘过渡的矮灌木带沿坡脚断续分布，给向阴的一面留下几道透光的草沟。
  for(let j=0;j<7;j++) {
    const angle = -.17+j*.35+r.jit(.1);
    for(let i=0;i<9;i++) {
      const a=angle+r.jit(.14), d=r.range(.75,.94), x=2+39*d*Math.cos(a), z=31*d*Math.sin(a);
      const k=r.range(.7,1.9), y=ground(x,z);
      soft.ball(place(x,y+.22,z,a),k,k*.95,k*.84,r.pick([C.satoyama.hedge,C.satoyama.azalea,C.grassBlade,C.moss]),(_,v)=>.85+.3*v);
    }
  }
  return U.finish();
}});
