// 雪场建筑。尺寸按地图原有的剪影估算，不是测绘平面。
import { defineAsset } from '../core/registry.js';
import { Pieces, at, IDENTITY, tone } from '../parts/pieces.js';
import { V } from '../parts/soft.js';
import { upland } from '../parts/upland.js';

const half = Math.PI / 2;
// [中轴、前后位置、檐高、面宽、进深]。塔楼前凸，矮翼与它背后的客房廊相通。
export const wings = [[-9, -5.4, 31, 22.5, 14.4], [12.6, -9, 43, 15.3, 14.4],
  [28.6, -4.5, 25, 16.7, 14.4], [.9, 9.9, 65, 13.5, 16.2]];

// 一种窗做一组实例。正面的格子同时决定夜间的亮窗，背面和山墙不贴灯面。
function rooms(type) {
  const out = [];
  if (type === 'tower') {
    for (const [x,z,h,w,d] of wings) {
      for (let y = 6; y < h - 1; y += 3.6) {
        for (const a of [0, Math.PI, half, -half]) {
          const n = Math.floor((a === 0 || a === Math.PI ? w : d) / 3);
          for (let i = 0; i < n; i++) {
            const t = (i - (n-1)/2) * 3, b = (a === 0 || a === Math.PI ? d : w) / 2;
            out.push([x + t*Math.cos(a) + b*Math.sin(a), y, z + b*Math.cos(a) - t*Math.sin(a), a]);
          }
        }
      }
    }
  } else if (type === 'lodge') {
    for (const y of [2.7,6.4,10]) for (const s of [-1,1]) {
      for (const x of [6,9.5,13,16.5]) for (const z of [-7,7]) out.push([x*s,y,z,z>0?0:Math.PI]);
      for (const z of [-4,0,4]) out.push([19*s,y,z,s*half]);
      if (y>3) out.push([s*1.8,y,9,0]);
    }
  } else {
    for (const x of [2,5,8,11,14,17]) for (const y of [3.7,7.6]) out.push([x,y,8,0]);
  }
  return out;
}
export const resortLamps = type => () => rooms(type).filter((p,i) => p[3] === 0 && i%5 !== 1)
  .map(([x,y,z]) => [x,y,z+.11,2,1.5,-Math.PI]);

function windows(U, type) {
  const { C } = U, P = new Pieces(), frame = type === 'lodge' ? C.innWood : C.mullion;
  const reveal = U.r.range(.12,.19);
  P.box(at(IDENTITY,0,0,.1-reveal/2),2.25,1.84,reveal,C.curtain);
  for (const s of [-1,1]) {
    P.box(at(IDENTITY,s*1.1,0,.14),.14,1.95,.25,frame);
    P.box(at(IDENTITY,0,s*.88,.17),2.4,.16,.36,s===1?frame:C.concreteOld);
  }
  P.box(at(IDENTITY,U.r.range(-.5,.15),0,.17),.09,1.7,.12,frame);
  P.box(at(IDENTITY,0,.44,.17),2.1,.08,.12,frame);
  U.repeat(P, rooms(type).map(p => at(IDENTITY,...p)));
}

// 雪国的红铁皮屋面：深色封檐、立缝、脊盖；山墙收入檐口之内。
function roof({ C, hard, r }, x, y, z, length, span, rise, turn = 0) {
  const f = at(IDENTITY,x,y,z,turn), a = span/2, d = Math.hypot(a,rise), pitch = Math.atan2(rise,a);
  for (const s of [-1,1]) {
    const face = (u,v) => V(s*(length/2-.85),v,u).applyMatrix4(f);
    hard.tri(face(a*s,-.2),face(-a*s,-.2),face(0,rise),C.panelWarm);
    const m = at(f,0,rise/2,s*a/2,0,s*pitch);
    hard.box(m,length,.33,d,C.wood);
    const n = Math.ceil(length/.88), w = length/n;
    for (let i=0;i<n;i++) {
      const t = (i+.5)*w-length/2;
      hard.box(at(m,t,.22,0),w,.14,d+.08,tone(C.totanRed,r.range(.85,1.15)));
      hard.box(at(m,t-w/2,.31,0),.065,.11,d+.08,tone(C.totanRed,.74));
    }
  }
  hard.box(at(f,0,rise+.28,0),length+.18,.42,.58,C.totanRed);
}

function entry({ C, box }, x, z, w, top) {
  const side = w/2-.4;
  for(let i=0;i<5;i++) box(x,.09*i-.4,z+2,w,1+.18*i,6-.8*i,C.stone);
  box(x,2.25,z+.12,4,3.2,.32,C.glass);
  for(const dx of [-2,0,2]) box(x+dx,2.35,z+.36,.18,3,.18,C.woodPale);
  for(const s of [-1,1]) {
    box(x+s*side,top/2,z+2.75,.42,top,.42,C.innWood);
    box(x+s*side,.83,z+2.75,.7,.8,.7,C.stoneCool);
  }
  box(x,top,z+1.85,w+.7,.36,4.3,C.wood);
}

defineAsset({ name:'snow-lodge', label:'妙高 · 赤屋顶山地旅馆', budget:{triangles:18000}, build(_,ctx){
  const U = upland(ctx), {C,box} = U;
  box(0,-1,0,38.4,4.6,14.5,C.stone);
  box(0,6.5,0,38,11,14,C.plaster);
  box(0,7,6,8.4,14,6,C.panelWarm);
  for (const y of [1.1,4.55,8.15,11.8]) box(0,y,0,38.4,.32,14.45,C.innWood);
  for (const s of [-1,1]) {
    box(11.5*s,.03,8,15,1.6,2.4,C.stoneCool);
    box(11.5*s,4.45,8,15.5,.32,3,C.totanBrown,0,.17);
    for (let i=0;i<5;i++) box((4.35+i*3.55)*s,2.5,8.8,.28,3.9,.28,C.innWood);
    box(s*4,7.1,9,.36,13.5,.36,C.innWood);
  }
  windows(U,'lodge');
  roof(U,0,12,0,40,16.5,6.1);
  roof(U,0,14,5.6,9.5,10.2,4.6,half);
  box(0,13.75,9.1,4.2,2,.3,C.innWood);
  for(let i=-3;i<=3;i++)box(.54*i,13.75,9.3,.32,1.55,.1,C.curtain);
  for(const x of [-13,-7,7,13]) {
    box(x,14,4.2,3,2.5,3.5,C.panelWarm);
    box(x,14.42,6,1.95,1.26,.14,C.curtain);
    box(x,14.42,6.1,.14,1.26,.14,C.wood);
    roof(U,x,15.25,4.4,4.8,3.8,1.42,half);
  }
  for(const x of [-16,15]) {
    box(x,16,-1.3,1.55,7,1.65,C.brick);
    box(x,19.5,-1.3,1.95,.4,2.05,C.iron);
  }
  entry(U,0,9,6,4.45);
  roof(U,0,4.45,11,5,7,2.1,half);
  return U.finish();
} });

defineAsset({ name:'naeba-wings', label:'苗场 · 酒店塔楼与客房翼', budget:{triangles:85000}, build(_,ctx){
  const U = upland(ctx), {C,box} = U;
  for(const [x,z,h,w,d] of wings) {
    box(x,-1.4,z,w+.6,4.8,d+.6,C.stoneCool);
    box(x,2.3,z,w,3,d,C.curtain);
    box(x,h/2+1.8,z,w,h-3.6,d,C.panelWarm);
    for(let y=4;y<h-1;y+=3.6) box(x,y,z,w+.48,.32,d+.48,C.concreteOld);
    for(const side of [-1,1]) {
      for(const end of [-1,1]) box(x+side*(w/2-.28),h/2,z+end*d/2,.57,h,.43,C.plaster);
      for(let dx=-w/2;dx<=w/2;dx+=3)box(x+dx,2.4,z+side*d/2,.36,3.5,.65,C.concrete);
    }
    box(x,h+.65,z,w+.9,1.3,d+.9,C.totanRed);
    box(x,h+1.42,z,w+1.3,.25,d+1.3,C.ironRed);
    box(x,h+1.56,z,w-.85,.14,d-.85,C.totanRed);
    box(x-w*.22,h+2.3,z-1,4.2,1.5,4.4,C.panel);
    for(let j=0;j<3;j++)box(x-w*.22,h+1.95+j*.35,z+1.22,3.8,.18,.18,C.iron);
  }
  windows(U,'tower');
  // 东翼首层的车寄正对停车区，塔楼前另有步行门廊。
  entry(U,27,2.7,8.4,4);
  box(27,4.3,4.55,9.3,.35,4.55,C.totanRed);
  box(27,-1.55,5,9,3.38,6,C.stone);
  entry(U,.9,18,10,4);
  box(.9,4.3,19.85,10.8,.35,4.55,C.totanRed);
  return U.finish();
} });

defineAsset({ name:'lift-terminal', label:'石打丸山 · 山脚索道站', budget:{triangles:9000}, build(_,ctx){
  const U = upland(ctx), {C,box} = U;
  // 左边留通透的折返廊，右边是候车厅。坡道从停车场一侧接站台。
  box(0,-.45,0,39,5.4,19,C.stone);
  box(0,2.48,0,40,.58,20,C.concrete);
  box(10,6,0,19,7.9,16,C.panelWarm);
  box(10,5.7,8,19.3,.46,.7,C.wood);
  windows(U,'station');
  for(const x of [-18,-10,-2]) for(const z of [-8,8]) {
    box(x,7.35,z,.55,9.6,.55,C.iron);
    box(x,3.35,z,.96,1.7,.96,C.spot.cabinOrange);
    box(x,10.6,z-Math.sign(z)*1.4,.39,4,.46,C.iron,0,-Math.sign(z)*.8);
  }
  for(const x of [-16,-5]) box(x,11.3,0,.58,.8,17,C.iron);
  for(const z of [-5,5]) box(-10,10.84,z,19,.42,.65,C.spot.cabinOrange);
  for(const z of [-8,8])box(-10,12.16,z,20,.82,.58,C.iron);
  box(-10,12.83,0,22,.52,21,C.spot.sign,0,0,-.045);
  box(-10,12.46,10.5,22,.49,.38,C.spot.cabinOrange,0,0,-.045);
  box(10,10.4,0,21,.6,20,C.tile);
  for(let i=0;i<25;i++)box(i*.84,10.75,0,.09,.19,20,C.steel);
  box(10,5.9,9,21,.35,4,C.totanBlue);
  box(5,4.1,8.36,4.4,2.8,.36,C.glass);
  // 下车侧栅门与等候线。
  for(let i=0;i<6;i++) {
    box(-16+i*2.3,3.43,8.1,.39,1.45,.54,C.steel);
    box(-16+i*2.3,4.11,8.1,.54,.35,.59,C.awningBlue);
  }
  // 停车场在站厅右前，避开站前溪沟。坡面起点 (6,9)，终点 (16,19)。
  const ramp = at(IDENTITY,11,2.29,14,Math.PI/4,.061);
  U.hard.box(at(ramp,0,-.26,0),5.5,.52,14.4,C.concreteOld);
  for (const s of [-1,1]) {
    U.hard.box(at(ramp,s*2.53,1.14,0),.18,.2,14.3,C.iron);
    for(let i=-3;i<=3;i++) U.hard.box(at(ramp,s*2.53,.55,i*2.3),.17,1.2,.17,C.iron);
    U.hard.box(at(ramp,s*2.47,-3.1,0),.36,5.8,14.3,C.stone);
  }
  return U.finish();
} });
