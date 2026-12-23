import { buildAsset, defineAsset } from '../core/registry.js';
import { hoshi, yamakoshi, riceStock } from '../ground/valley-fields.js';
import { okutadami } from '../ground/valley-reservoir.js';
import { yagi } from '../ground/valley-yagi.js';
import { mixc, tone } from '../parts/pieces.js';
import { relief, C, V, range, along, strip, column, channel, pool, deep, foam, ripple } from '../ground/valley.js';

// Takasu: both towers and their backstays sit on a shelf cut in the bank.
// The river itself belongs to the map; the stage has its own section of water.
function arakawa(b, stage) {
  const {rock,turf,r,far,tree,stone,tuft,beam} = b;
  if(stage) channel(b,[[0,.25,-13,7],[0,.25,0,7],[0,.25,13,7]]);
  for (const side of [-1,1]) {
    const foot=range(14,(t,i)=>V(side*(6.3+1.1*Math.sin(7*t+side)+r.jit(.52)),0,26*t-13));
    const shelf=foot.map((v,i)=>V(side*(12.2+.75*Math.cos(i)),Math.min(1,i/4,(14-i)/4)*(6.4+.28*Math.abs(7-i)),v.z));
    const crest=shelf.map(v=>V(side*(18.7+.9*Math.cos(v.z)-.024*v.z*v.z),v.y,v.z));
    strip(rock,foot,shelf,i=>tone(C.spot.rock,.58+.14*(i%4)));
    strip(turf,shelf,crest,C.crownSun);
    const skirt=crest.map(v=>V(side*(23.6-.046*v.z*v.z+1.17*Math.sin(.6*v.z)),0,v.z));
    strip(turf,crest,skirt,i=>mixc(C.leaf,C.moss,.36+.32*Math.cos(i)));
    for (let i=1;i<14;i++) {
      const p=along(crest[i],skirt[i],.78);
      stone(p.x,p.y-.65,p.z,1.52,b.detail.range(.8,2.24),1.48,.8);
      if(i<4||i>10) {
        const q=along(shelf[i],crest[i],.4);
        stone(q.x,q.y-.4,q.z,1.7,b.detail.range(.7,1.35),1.24);
      }
    }
    for(let i=1;i<14;i++) {
      const a=along(foot[i],shelf[i],.3);
      stone(a.x,a.y-.65,a.z,2.35,r.range(1.1,2.15),1.72);
      for(let j=0;j<3;j++) tuft(along(shelf[i],crest[i],r()),r.range(.65,1.6));
    }
    for(const i of [3,4,10,11]) tree(along(shelf[i],crest[i],i%2?.64:.32),i===4?8:5+i%3,i%2?'sugi':'keyaki');
    for (const z of [-1.48,1.48]) {
      const x=side*13.5;
      beam(V(x,4.35,z),V(x,7.6,z),1.7,1.54,C.concrete);
      beam(V(x,7.5,z),V(x,15.7,z),.64,.62,C.spot.vermilion);
      beam(V(x,15.35,z),V(side*18.4,7.1,z),.21,.22,C.spot.vermilionShade);
      beam(V(side*18.4,5.4,z),V(side*18.4,7.35,z),1.55,1.1,C.spot.stone);
    }
    beam(V(side*13.5,15,-1.86),V(side*13.5,15,1.86),.55,.56,C.spot.vermilion);
    beam(V(side*13.5,7.02,0),V(side*19,6.6,0),.52,2.5,C.spot.stonePale);
  }
  const deck=x=>6.58+.54*(x/13.5)**2, cable=x=>9.08+6.27*(x/13.5)**2;
  const stations=range(far?8:16,t=>27*t-13.5);
  for (let i=1;i<stations.length;i++) {
    const a=stations[i-1], x=stations[i];
    beam(V(a,deck(a),0),V(x,deck(x),0),.46,2.8,C.spot.woodAged);
    for(const z of [-1.43,1.43]) {
      beam(V(a,cable(a),z),V(x,cable(x),z),.23,.22,C.spot.vermilion);
      beam(V(x,deck(x)-.2,z),V(x,cable(x),z),.105,.105,C.spot.mortarHoop);
      for(const h of far?[1.38]:[0,.81,1.38]) beam(V(a,deck(a)+h,z),V(x,deck(x)+h,z),h?.14:.32,.15,C.spot.vermilion);
    }
  }
  if(!far) for(let i=-37;i<=37;i++) {
    const x=i*.36;
    beam(V(x,deck(x)+.23,-1.32),V(x,deck(x)+.23,1.32),.335,.11,tone(C.spot.woodAged,r.range(.86,1.28)));
  }
}

function naena(b) {
  const {r,water,far,tree,stone,tuft}=b;
  const stations=[[0,1.1,-7,6],[0,1.1,-2,11],[-.72,1.1,3,12],[.4,1.1,7,9],[2,1.1,10,5],[3,.71,12,4],[1,0,18,3]];
  channel(b,stations,deep);
  for(let i=-9;i<=9;i++) {
    const x=i*2.62, edge=Math.abs(i)/9, height=29-18*edge**2+r.jit(2.25), z=-10+8*edge**2+r.jit(.85);
    const h=Math.abs(i)<=1?26:height;
    const basalt=mixc(C.slate,C.spot.rock,.28);
    column(b,x,z,h,2.43,4.7,tone(basalt,.86+.48*r()),-.76);
    if(i%3===0 && Math.abs(i)>1) tree(V(x-.8,h,z-1),r.range(4.2,7.4),i<0?'keyaki':'sugi');
    if(Math.abs(i)>1) {
      column(b,x+.48,z+3.32,h*r.range(.46,.89),2.1,2.5,tone(C.slate,1.7+r()),-.38);
      for(let j=0;j<4;j++) tuft(V(x+r.jit(.9)-.8,h,z+r.jit(1.2)),r.range(1,2));
    }
  }
  // Split the curtain at the lip. Each stream has a short throw, runs clear of
  // the basalt, and widens into a tongue of foam at the bottom of the plunge.
  const steps=[[26.18,-13,.72],[26.18,-6.2,.78],[25,-4.6,.86],[21,-3.74,.9],[8,-2.45,1.05],[2,-1,1.36],[1.24,1,1.66]];
  const threads=far?4:15;
  for(let i=0;i<threads;i++) {
    const u=(i+.5)/threads-.5, w=6.5/threads, shift=r.jit(.36);
    const path=steps.map(([y,z,k],j)=>V(6.6*u*k,y+(j>1&&j<6?r.jit(.72):0),z+(j>1?shift:0)));
    const side=s=>path.map((p,j)=>p.clone().add(V(s*w*.65*steps[j][2]+.23*Math.sin(i+j*2)*j/6,0,0)));
    strip(water,side(-1),side(1),j=>mixc(C.water.ice,foam,.52+.38*Math.sin(i*5+j)+.08*Math.cos(i*.8)));
    if(!far) for(let k=0;k<3;k++) {
      const a=along(path[2],path[5],r.range(.1,.86)).add(V(r.jit(w),0,.32));
      water.tri(a,a.clone().add(V(.16,-.45,0)),a.clone().add(V(r.jit(.41),-r.range(.7,2.8),.45)),C.village.snow);
    }
  }
  if(!far) for(let i=0;i<40;i++) {
    const x=r.jit(6), z=r.range(-.1,4.4)-.07*x*x;
    ripple(b,x,1.18+r()*.12,z,r.range(.35,1.7),.37,i%3?foam:C.water.ice);
    if(i%2) {
      const a=V(x*.69,1.15,z*.46), v=V(x*.88,r.range(1.6,3.5),z*.85);
      water.tri(a,v,a.clone().add(V(.32,0,.1)),foam);
    }
  }
  for(const s of [-1,1]) for(let j=0;j<9;j++) {
    const x=s*(13+r.jit(1.4)-.14*j*j), z=-2+j*1.72;
    stone(x,.4,z,2.5,1.6+2*r(),2.12,r.range(.58,1.1));
    if(j<5) {
      const p=V(x+s*(3.5-.46*j),.5,z-1.2);
      stone(p.x,p.y,p.z,3.1,4.9-j*.68,3.5,.81);
    }
  }
}

function uramakihata(b) {
  const stations=[[-4,7,-18,3],[-3,7,-12,4],[-.5,6.6,-9,3],[.2,4.1,-7,4],[-1,4,-3,5],[-3,3.9,0,4],[-3,1.8,2,4],[-1,1.65,6,6],[2,1.45,10,5],[2.4,.3,13,4],[.4,0,18,4]];
  channel(b,stations);
  const {r,rock,tree,tuft,stone}=b;
  for(const side of [-1,1]) {
    const bank=stations.map(([x,y,z,w])=>V(x+w*side,y,z));
    const ledge=bank.map(({x,y,z})=>V(x+side*5,y+3,z));
    strip(rock,bank,ledge,C.mineRockDark);
    strip(rock,ledge,ledge.map(v=>V(v.x,0,v.z)),C.mineRockDark);
    bank.forEach((v,i)=>{
      const h=v.y+3+Math.sin(Math.PI*i/10)*(side<0?23:13)+r.jit(2.3);
      const x=v.x+side*(6+r.jit(1.2));
      column(b,x,v.z,h,5.6,4.25,tone(C.spot.rock,r.range(.53,1.08)),side*1.8);
      if(i===2||i===4||i===7||i===8) tree(V(x+side*1.8,h,v.z),i%2?5:6.9,i===4?'keyaki':'sugi');
      if(i>0 && i<9) column(b,v.x+side*2,v.z+.62,h*(.3+.34*r()),2.54,2.58,C.mineRock,side*1.5);
      if(i%2) for(let j=0;j<5;j++) tuft(V(x+side*1.8+r.jit(2),h,v.z+r.jit(2)),1.5);
      if((i+side+1)%3===0) stone(v.x-side*1.35,Math.max(0,v.y-.3),v.z,2.1,2.3,2.8);
      stone(x+side*3.55,.5,v.z,2.52,Math.min(4,h*.42),3.41,.84);
    });
  }
  for(const [x,y,z] of [[1,4,-5],[-4,1.7,6],[2,1.48,9]]) {
    stone(x,y-.75,z,1.56,1.85,1.34,.76); ripple(b,x,y+.12,z+1,2,.48);
  }
}

// A saddle line between two knolls. The cloud follows the same height function
// as the pass, banking up on the far side and thinning into separate fingers.
function shiori(b) {
  const {r,far,turf,water,tree,tuft}=b;
  const peak=(x,z,a,c)=>Math.exp(-(((x-a)/10)**2+((z-c)/9)**2));
  const radius=(x,z)=>Math.hypot(x/26,z/19)+.054*Math.sin(.4*x+.22*z)+.034*Math.cos(.55*z-.15*x);
  const height=(x,z)=>Math.max(0,Math.min(1,(1-radius(x,z))*3.8))*
    (2.1+17*peak(x,z,-13,-4)+14*peak(x,z,12,0)+7*peak(x,z,1,-5)+.7*Math.sin(x*.47+z*.49));
  const rings=far?10:29;
  let prev;
  for(let j=0;j<=rings;j++) {
    const line=range(far?32:84,t=>{
      const a=t*Math.PI*2, x=26*Math.sin(a),z=19*Math.cos(a);
      let edge=1;
      for(let k=0;k<4;k++) edge/=radius(x*edge,z*edge);
      const u=x*edge*j/rings, v=z*edge*j/rings;
      return V(u,j===rings?0:height(u,v)*(1+b.detail.jit(.026)),v);
    });
    if(prev) strip(turf,prev,line,i=>tone(mixc(C.village.shrub,C.crownSun,line[i].y/29),b.detail.range(.91,1.09)));
    prev=line;
  }
  for(const [x,z] of [[-15,-6],[-13,-4],[-11,5],[-10,3],[14,-4],[16,-3],[17,2],[13,7],[12,8]]) {
    tree(V(x,height(x,z)-.35,z),r.range(3.4,6),x<0?'sugi':'keyaki');
    for(let i=0;i<7;i++) { const u=x+r.jit(2), v=z+r.jit(2); tuft(V(u,height(u,v)-.15,v),1.6); }
  }
  // One cloud bank backed up against the saddle. Its top levels off in the
  // bowl and breaks into wisps as it runs out of depth on the near slope.
  const steps=far?17:68;
  prev=null;
  for(let j=0;j<=steps;j++) {
    const t=j/steps, center=2*Math.sin(t*6)-1, w=12-8*t+1.6*Math.sin(10*t);
    const colors=[];
    const line=range(far?12:56,s=>{
      const u=2*s-1, tip=15.8-6*u*u+1.7*Math.sin(13*u)+.76*Math.cos(28*u);
      const z=-17+(tip+17)*t, x=center+u*w*(1+.13*Math.sin(22*t+7*u));
      const billow=.46*Math.sin(x*1.56+z*.36)+.35*Math.sin(x*.77-z*.84)+.21*Math.cos(17*u+z*1.3);
      const envelope=Math.pow(Math.sin(Math.PI*s),.48)*Math.min(1,Math.sqrt(9*t),Math.sqrt((1-t)*7));
      const base=height(x,z), shelf=10+3.6*Math.exp(-((z+4)**2)/32);
      const depth=Math.max(0,shelf-base)*Math.max(0,1-t*1.84)+4.6-2.2*t+billow;
      colors.push(mixc(C.water.ice,C.village.snow,Math.min(.92,.14+envelope*.64+billow*.13)));
      return V(x,Math.max(0,base+depth*envelope-.25),z);
    });
    if(prev) strip(water,prev,line,k=>colors[k]);
    prev=line;
  }
}

export const valleys = {
  arakawa_gorge: ['鹰巢吊桥', arakawa, [-26,26,-15,15]],
  naena_falls: ['苗名瀑布', naena, [-28,28,-17,19]],
  uramakihata_gorge: ['里卷机溪谷', uramakihata, [-23,23,-24,24]],
  yagigahana: ['八木鼻', yagi, [-20,50,-49,14]],
  shiori_pass: ['枝折峠云瀑', shiori, [-29,29,-22,22]],
  yamakoshi: ['山古志梯田与锦鲤池', yamakoshi, [-30,30,-31,27]],
  hoshi: ['星峠梯田', hoshi, [-30,130,-110,30]],
  okutadami: ['奥只见库岸', okutadami, [-65,65,-75,31]],
};

export function valleyModel(id,ctx,far=false,stage=false,fields,verge) {
  const b=relief(ctx,far);
  b.hills=[];
  valleys[id][1](b,stage,fields);
  for(const root of verge||[]) b.tuft(V(...root),b.detail.range(.72,1.43));
  const model=b.finish();
  if(b.hills.length) model.add(riceStock(ctx,b.hills));
  if(b.wood) model.add(buildAsset('wood-crowns',{stems:b.wood.stems},{...ctx,unit:1,heightAt:b.wood.heightAt}).object);
  if(b.shed) {
    const shed=buildAsset('shed',{length:8,width:4.4,height:2.7},{...ctx,unit:1}).object;
    shed.position.copy(b.shed); shed.rotation.y=Math.PI; model.add(shed);
  }
  return model;
}
for(const [id,[label]] of Object.entries(valleys)) defineAsset({
  name:'valley-'+id, label, inputs:['map','fields','verge'], budget:{triangles:200000},
  build({map,fields,verge},ctx) { return valleyModel(id,ctx,false,!map,fields,verge); }
});
