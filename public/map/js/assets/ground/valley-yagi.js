import { rng } from '../core/context.js';
import { mixc, tone } from '../parts/pieces.js';
import { C, V, along, range, strip, pool } from './valley.js';

// The Yagi anchor is at the end of a bend. The two local axes of setOnRiver
// bisect the upstream reach (water100), not the long axis of the rock face.
// u runs along that reach; d climbs inland towards the wooded ridge, in metres.
const point = (u,d,y) => V((u+d)*Math.SQRT1_2,y,(u-d)*Math.SQRT1_2);
// u, water's edge, talus height, brow setback from river axis, brow height,
// saddle setback, height there, end of backslope. Both shoulders run to grade.
const sections = [
  [-34,13,0,16,0,20,0,23],
  [-28,11,2.2,17,6,21,5.3,27],
  [-22,8,3.6,15,11,23,9,34],
  [-17,5,2.1,11,14,20,14,41],
  [-12,4,1.3,9,19,22,17,48],
  [-7,4,1.1,8.6,23,22,19,54],
  [-2,3.4,1.4,7,25,20,21,59],
  [2,1.5,2.1,6,24,18,22,61],
  [6,.5,4.5,7,19,18,20,58],
  [10,1.8,6.8,10,17,19,18,53],
  [15,3,6,11,11.5,21,14,47],
  [20,6,3,14,9,24,10,42],
  [25,11,1,17,4.5,26,5.2,36],
  [31,17,0,21,0,25,0,29]
];

// Shared surface stations. A joint only modulates the exposed rock between
// foot and brow; the forest floor above remains continuous across the joints.
function section(t) {
  const k=t*(sections.length-1), i=Math.min(Math.floor(k),sections.length-2);
  return sections[i].map((v,j)=>v+(sections[i+1][j]-v)*(k-i));
}
function summit([u,, ,d,h,spine,rise,back],t) {
  const shoulder=t<.4, f=shoulder?t/.4:(t-.4)/.6;
  const depth=shoulder?d+(spine-d)*f:spine+(back-spine)*f;
  const y=shoulder?h+(rise-h)*f:rise*(1-f*f*(2-f));
  const swell=Math.sin(3.14159*f)*Math.min(1,y*.25);
  return point(u,depth,y+swell*(1.3*Math.sin(u*.32+t*6)+.91*Math.sin(u*.68-t*5)));
}

export function yagi(b,stage) {
  const {rock,turf,far,tree,tuft,stone,detail:r}=b;
  const lines=range(far?26:104,section);
  const lip=lines.map(([u,d])=>point(u,d,0));
  if(stage) strip(b.water,lip,lines.map(([u,d])=>point(u,d-10,.14)),pool);
  const toe=lines.map(([u,d,h])=>point(u,d+Math.min(1.8,h*.74),h));
  const brow=lines.map(s=>summit(s,0));
  strip(rock,toe,lip,i=>mixc(C.water.shingle,C.water.wet,.37+.14*Math.sin(i)));
  // Rubble fans give way to grass on the dry shoulder past the bend.
  for(let i=1;i<lines.length;i++) if(lines[i][0]>7) {
    const left=along(lip[i-1],toe[i-1],.48+.28*Math.cos(lines[i-1][0]*.6));
    const right=along(lip[i],toe[i],.48+.28*Math.cos(lines[i][0]*.6));
    strip(turf,[toe[i-1],toe[i]],[left,right].map(v=>v.add(point(0,-.1,.03))),C.moss);
  }

  // Broken grey lava beds. Irregular shallow flutes run up the main nose;
  // the scar narrows and gives way to talus and grass toward either flank.
  const grey=mixc(C.spot.rock,C.slate,.49);
  const layers=far?[.24,.58,.88,1]:[.09,.18,.26,.37,.39,.46,.55,.64,.69,.72,.81,.88,.94,1];
  let prev=toe;
  for(const t of layers) {
    const colors=[];
    const line=lines.map(([u,,h,,top],i)=>{
      const joint=Math.sin(u*1.35+.68*Math.sin(u*.8))+.48*Math.sin(u*3.62+t*.9);
      const fold=Math.sin(Math.PI*t), seam=.046*Math.sin(u*.45)+.024*Math.cos(u*.97);
      const v=along(toe[i],brow[i],t+fold*seam);
      const prominence=Math.min(1,(top-h)*.12);
      const rib=fold*prominence*(.57*joint+1.02*Math.cos(.49*u+t)+.24*Math.sin(u*2.8-3*t));
      const ledge=t===.39 || t===.72;
      const shade=1+.18*joint+.1*Math.sin(u*.76)+r.jit(.065)-(ledge ? .19 : 0);
      const moss=Math.max(0,1-prominence)+(t>.8 ? .24 : 0);
      colors.push(mixc(tone(grey,shade),C.moss,Math.min(.94,moss)));
      return v.add(point(0,fold*(ledge ? .25 : 0)-rib,0));
    });
    strip(rock,line,prev,i=>colors[i]); prev=line;
  }
  const rows=far?5:20;
  prev=brow;
  for(let j=1;j<=rows;j++) {
    const line=lines.map(s=>summit(s,j/rows));
    strip(turf,line,prev,i=>mixc(C.village.shrub,C.crownSun,.29+.14*Math.sin(lines[i][0]*.43+j/rows*5)+r.jit(.06)));
    prev=line;
  }

  if(!far) for(let i=2;i<lines.length-2;i++) {
    const [u,,h]=lines[i];
    if(u>24||u< -29) continue;
    const v=along(lip[i],toe[i],r.range(.17,.73));
    const k=r.range(.36,.92)*(u< -12?1.86:1);
    stone(v.x,v.y-.28,v.z,k,k*r.range(.5,1.13),k*.92,r.range(.72,1.13));
    if(i%2===0) tuft(summit(lines[i],r.range(.012,.073)),r.range(1,1.63));
    if(h>2.6) tuft(toe[i],r.range(.88,1.54));
  }

  // The front edge gets individual branches and leaves. Behind it, the map's
  // own instanced woodland fills the saddle and frays out over the low flanks.
  for(const [u,t,h,kind] of [[-25,.3,7,'sugi'],[-18,.18,8,'keyaki'],[-13,.14,6,'shii'],[-8,.1,7.5,'keyaki'],
    [-1,.17,6.7,'shii'],[6,.09,6.2,'keyaki'],[13,.12,8.3,'shii'],[18,.22,6.5,'sugi']]) {
    tree(summit(profileAt(u),t),h,kind);
  }
  if(stage) b.wood={stems:yagiWood(false),heightAt:ridgeHeight};
}

function profileAt(u) {
  if(u<=sections[0][0] || u>=sections.at(-1)[0]) return null;
  const i=sections.findIndex(s=>s[0]>=u), a=sections[i-1];
  return section((i-1+(u-a[0])/(sections[i][0]-a[0]))/(sections.length-1));
}
function ridgeHeight(x,z) {
  const u=(x+z)*Math.SQRT1_2, d=(x-z)*Math.SQRT1_2, s=profileAt(u);
  if(!s || d>=s[7]) return 0;
  const t=d<s[5] ? .4*(d-s[3])/(s[5]-s[3]) : .4+.6*(d-s[5])/(s[7]-s[5]);
  return Math.max(0,summit(s,t).y-.34);
}

// Continue the native beech wood past the model's skirt, over the level ground
// next to the river. The stage only has the ridge, so omit its surrounding wood.
export function yagiWood(surround=true) {
  const r=rng(891), stems=[];
  for(let row=0;row<15;row++) for(let col=0;col<23;col++) {
    const u=(col-11)*5.1+r.jit(2.36), d=row*4.65+4+r.jit(2.14);
    const s=profileAt(u), inside=s && d<s[7];
    if(!surround && !inside) continue;
    if(Math.hypot(u,d)>71 || d<(s?s[3]+1.3:u<0?16:3)) continue;
    const p=point(u,d,0), tone=r(), kind=r()<.08?0:r()<.75?1:2;
    const h=r.range(7.4,12.8)*(s && d<s[3]+6 ? .7 : 1);
    stems.push({x:p.x,z:p.z,y:ridgeHeight(p.x,p.z),h,tone,kind});
  }
  return stems;
}
