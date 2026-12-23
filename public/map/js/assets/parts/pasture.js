import { V } from './soft.js';
import { mixc, tone } from './pieces.js';

export const pasture = { x:2, z:0, rx:39, rz:31 };
const smooth = t => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
const rim = a => 1+.055*Math.cos(3*a+.6)+.032*Math.sin(5*a);

// 大片牧草在山腰形成缓坡，走到外缘才顺着真实沟壑落下。牛蹄、白桦、栏杆和泉岸都取这一面。
export function pastureSurface(ground) {
  const {x,z,rx,rz} = pasture;
  return (u,v) => {
    const dx = (u-x)/rx, dz = (v-z)/rz, t = Math.hypot(dx,dz)/rim(Math.atan2(dz,dx));
    const y = ground(u,v);
    const top = 2.35-.09*u-.11*v+.52*Math.cos(v*.21)+.38*Math.sin(u*.25);
    const filled = .5*(top+y+Math.hypot(top-y,1.75));
    // 坡肩从牧道下方就开始收，不等到边缘才垂直掉下去。泉眼单留一处浅窝。
    const spring = 1-smooth((Math.hypot(u-14,v-5)-5.5)/5);
    const shoulder = smooth((t-.28)/.72)*(1-spring);
    return (filled+.15)*(1-shoulder)+(y-.85)*shoulder;
  };
}

export function grassland(U, season, height) {
  const {soft,C} = U, {x,z,rx,rz} = pasture;
  const sun = season==='autumn' ? C.riceGold : season==='spring' ? C.crownSun : C.grassSun;
  const base = mixc(C.riceYoung,sun,.66), shade = season==='winter' ? C.water.ice : mixc(C.grassRoot,C.grassBlade,.4);
  let prev;
  for (let j=0;j<=36;j++) {
    const t=j/36, row=[];
    for (let i=0;i<=96;i++) {
      const a=i*Math.PI/48, d=t*rim(a), u=x+rx*Math.cos(a)*d, v=z+rz*Math.sin(a)*d;
      const p=V(u,height(u,v),v);
      const n=V(height(u-.5,v)-height(u+.5,v),1.65,height(u,v-.5)-height(u,v+.5)).normalize();
      const patch=.09*Math.sin(.38*u+.21*v)+.065*Math.cos(.76*v-.13*u);
      const fade=smooth((t-.49+.08*Math.sin(9*a)+.035*Math.cos(17*a))/.51);
      const color=tone(mixc(base,shade,fade),1.08+patch);
      row.push([p,n,color]);
      if (!prev || !i) continue;
      if (j>1) for(const corner of [prev[i-1],prev[i],row[i]]) soft.put(...corner);
      for(const corner of [prev[i-1],row[i],row[i-1]]) soft.put(...corner);
    }
    prev=row;
  }
}
