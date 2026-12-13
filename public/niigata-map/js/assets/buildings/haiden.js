// A village worship hall, not a scaled-up wayside hokora. Raised floor, veranda,
// sheltered offertory, shimenawa and paired guardians mark the public approach.
import { defineAsset,buildAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { at,mixc,tone } from '../parts/pieces.js';
import { Joinery,F,gable } from '../parts/joinery.js';
import { minkaParts } from '../parts/minka.js';
import { hipRoof } from '../parts/hip-roof.js';

function guardian(J,M,r,open) {
  const C=J.C,stone=()=>tone(mixc(C.stone,C.moss,r.range(.02,.17)),r.range(.91,1.08));
  for(const [y,w,h,d] of [[.13,.88,.26,1.04],[.38,.67,.3,.85],[.57,.78,.12,.97]])J.cut.box(at(M,0,y,0,r.jit(.022)),w,h,d,stone());
  const m=at(M,0,.64,0), oval=(x,y,z,w,h,d,c=stone(),rx=0,rz=0)=>J.part('oval',at(m,x,y,z,0,rx,rz),w,h,d,c);
  oval(0,.30,-.12,.45,.61,.61); oval(0,.48,.10,.40,.67,.42,stone(),.11);
  for(const s of [-1,1]) {oval(s*.20,.23,-.21,.23,.4,.34);oval(s*.15,.225,.22,.145,.42,.16);oval(s*.15,.07,.28,.18,.135,.25);}
  oval(0,.79,.14,.52,.52,.46); // high head with mane, forward muzzle and flattened nose
  for(const s of [-1,1]) {oval(s*.22,.98,.10,.14,.22,.10,stone(),0,-s*.34);
    oval(s*.118,.85,.33,.13,.066,.055,tone(C.slate,2));oval(s*.127,.9,.317,.17,.071,.082,stone(),0,s*.19);
    for(let k=0;k<4;k++)oval(s*(.21+.024*Math.sin(k)),.61+k*.085,.07+.039*k,.15,.14,.15);
  }
  oval(0,.775,.35,.31,.135,.21);oval(0,.8,.431,.14,.072,.072,tone(C.slate,2));
  if(open)oval(0,.687,.366,.21,.069,.11,C.slate);
  oval(0,open?.643:.702,.342,.25,.085,.19);
  // Tail turns up from the seated haunch and curls back towards its mane.
  oval(0,.41,-.39,.19,.44,.2,stone(),-.30);oval(0,.60,-.36,.22,.22,.21);oval(0,.62,-.27,.17,.14,.16);
}
function porch(J,r) {
  const C=J.C,span=1.49,z=3.37;
  for(const s of [-1,1]) {const x=s*span;
    J.cut.box(at(F,x,.18,z,r.jit(.045)),.44,.36,.47,C.stone);
    J.part('round',at(F,x,1.71,z),.23,2.96,.23,tone(C.wood,1.18));
    for(let k=0;k<3;k++)J.box(at(F,x,3.04+k*.105,z),.31+.16*k,.115,.31+.095*k,tone(C.woodPale,.67+.08*k));
  }
  J.box(at(F,0,3.22,z),span*2+.47,.19,.29,C.wood);
  // Projecting gabled hood (ko-hai) faces the visitor. Use board depths, not a flat painted gable.
  const e=3.4,rise=.86,b=1.95,zc=2.73,half=1.12;
  for(const s of [-1,1]){
    const angle=Math.atan2(rise,b),m=at(F,s*b/2,e+rise/2,zc,s*Math.PI/2,angle);
    J.box(m,half*2,.16,Math.hypot(b,rise)+.08,tone(C.shrineCopper,1.04));
    J.line(F,[s*b,e-.05,zc+half],[0,e+rise-.05,zc+half],.135,.15,tone(C.woodPale,.96));
    for(let j=0;j<5;j++){const t=(j+.5)/5;J.box(at(F,s*b*t,e+rise*(1-t)-.16,zc+half-.14),.064,.12,.37,C.wood);}
  }
  gable(J,at(F,0,0,zc+half-.06),b-.09,e-.055,rise-.03,r);
  J.box(at(F,0,e+rise+.07,zc),.18,.13,half*2+.2,C.shrineCopper);
  // Twisted rice-straw rope with a sag, tapered at both ends. White folded shide hang from it.
  const py=t=>2.97-.23*Math.sin(t*Math.PI);
  for(let i=0;i<28;i++){const t=(i+.5)/28,rad=.078+.077*Math.sin(t*Math.PI);
    J.part('oval',at(F,span*(2*t-1),py(t),z+.17,0,.3,.52),.18,rad,rad*1.1,tone(C.thatchCut,1+(i%2)*.2));}
  for(const t of [.18,.39,.61,.82]) {const m=at(F,span*(2*t-1),py(t),z+.18);
    for(let k=0;k<3;k++)J.box(at(m,-.044*k,-.053-k*.092,.01*k,0,.08,.16),.1,.133,.015,tone(C.paper,1.12-k*.045));}
  const m=at(F,0,.62,2.62);J.box(at(m,0,.27,0),1.25,.54,.56,C.wood);
  for(let j=0;j<8;j++)J.box(at(m,-.54+j*.155,.56,0),.065,.09,.62,tone(C.woodPale,.78));
  J.line(F,[0,3.03,3.05],[.04,1.34,3.06],.049,.049,C.thatchCut,'round');
  J.part('taper',at(F,.04,1.33,3.06),.14,.22,.14,C.straw);
}

defineAsset({name:'shrine-haiden',label:'山社拜殿与狛犬',budget:{triangles:13500},build(_,ctx){
  const J=new Joinery(ctx),r=rng(ctx.seed),C=J.C,K=minkaParts(C),a=2.71,b=1.78,floor=.7,h=2.16;
  K.foundation(J.cut,F,a,b,r,.12);
  const foot=at(F,0,floor,0);K.walls(J,foot,a,b,h,r,(s,i)=>s===1?(i===1?'shoji':'boards'):s===0?'boards':{kind:'wall',window:true},{low:.68,plaster:C.plasterWhite});
  for(let i=0;i<30;i++)J.box(at(F,-3.29+(i+.5)*6.58/30,floor-.072+r.jit(.004),.34),6.58/30-.012,.14,5.28,tone(C.woodPale,r.range(.58,.88)));
  for(const x of [-3.11,0,3.11])for(const z of [-2.18,2.78])J.box(at(F,x,.32,z),.2,.64,.2,C.wood);
  for(const s of [-1,1]) {const x=s*3.17;
    for(const z of [-2.15,.22,2.76])J.box(at(F,x,1.02,z),.12,.75,.12,C.wood);
    for(const y of [.94,1.3]){J.box(at(F,x,y,.28),.095,.095,5.01,C.woodPale);J.box(at(F,s*2.44,y,2.76),1.55,.095,.095,C.woodPale);}
    for(const z of [-b,0,b])for(let k=0;k<3;k++)J.box(at(F,s*(a+.1*k),floor+h+.07+.1*k,z),.37+.21*k,.13,.31+.13*k,tone(C.woodPale,.62+.09*k));
  }
  for(let i=0;i<4;i++)J.cut.box(at(F,0,.085*(i+1),4.16-.34*i,r.jit(.009)),2.31,.17*(i+1),.37,tone(C.stone,r.range(.81,1.03)));
  hipRoof(J,F,r,{a:3.66,b:2.73,eave:3.12,rise:1.82,inset:1.74,base:C.shrineCopper,shrine:true});
  porch(J,r);
  for(const s of [-1,1])guardian(J,at(F,s*1.93,0,4.50,-s*.42),r,s<0);
  const g=J.finish();
  for(const s of [-1,1]){const lamp=buildAsset('stone-lantern',{}, {...ctx,unit:1,seed:Math.floor(r()*1e7)}).object;lamp.position.set(s*2.94,0,4.18);g.add(lamp);}
  g.scale.setScalar(ctx.unit);return g;
}});
