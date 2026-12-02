// Freestanding props, also usable as joinery inside a building without extra draw calls.
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { Joinery, F } from '../parts/joinery.js';
import { at,tone,mixc } from '../parts/pieces.js';

export function strawBundles(J,M,r,n=5) {
  const C=J.C;
  for(let i=0;i<n;i++) {
    const a=2*Math.PI*i/n, m=at(M,.38*Math.sin(a),0,.38*Math.cos(a),a,-.14+r.jit(.04)), height=r.range(.82,1.03);
    const reed=()=>tone(mixc(C.straw,C.thatchCut,r.range(.1,.75)),r.range(.83,1.1));
    J.part('taper',at(m,0,.36,0),.31,.68,.31,reed());
    for(let j=0;j<16;j++) {
      const b=j*Math.PI/8,dx=Math.cos(b),dz=Math.sin(b),foot=r.range(.13,.20),tip=r.range(.09,.15);
      J.line(m,[dx*foot,r.range(0,.1),dz*foot],[dx*.069,.62,dz*.069],.022,.035,reed());
      J.line(m,[dx*.069,.61,dz*.069],[dx*tip,height+r.jit(.06),dz*tip],.027,.035,reed());
    }
    J.part('round',at(m,0,.62,0),.18,.054,.18,tone(C.thatchOld,1.15));
  }
}

export function implementsRack(J,M,r) {
  const C=J.C;
  for(const x of [-.72,.72]) J.box(at(M,x,.58,0),.07,1.16,.08,tone(C.wood,1.1));
  J.box(at(M,0,.91,0),1.62,.08,.1,C.woodGrey);
  // A hoe, a wide wooden rice rake and a three-tined fork, the working ends uppermost.
  for(let i=0;i<3;i++) {
    const m=at(M,(i-1)*.48,.02,.13,r.jit(.1),-.07,r.jit(.09)),h=1.26+.09*i;
    J.part('round',at(m,0,h/2,0),.052,h,.052,tone(C.woodPale,r.range(.75,1.1)));
    if(!i) {J.box(at(m,0,h,.11,0,.18),.15,.05,.29,C.slate); J.box(at(m,0,h-.08,.245,0,.12),.2,.19,.025,C.slate);}
    else {const wood=i===1, w=wood?.55:.25, teeth=wood?8:3;
      J.box(at(m,0,h,0),w,.06,.065,wood?C.woodPale:C.slate);
      for(let j=0;j<teeth;j++) J.box(at(m,-w*.45+j*w*.9/(teeth-1),h+.09,.012,0,.16),.022,.21,.033,wood?C.bamboo:C.slate);
    }
  }
}

export function tiller(J,M,r) {
  const C=J.C,paint=mixc(C.red,C.woodGrey,.27),ax=.37;
  for(const s of [-1,1]) {
    J.part('round',at(M,s*.32,ax,0,0,0,Math.PI/2),.64,.17,.64,C.dark);
    J.part('round',at(M,s*.413,ax,0,0,0,Math.PI/2),.36,.035,.36,tone(paint,.83));
    for(let k=0;k<12;k++){const a=k*Math.PI/6;J.box(at(M,s*.32,ax+.315*Math.cos(a),.315*Math.sin(a),s*.24,a),.2,.058,.095,tone(C.dark,1.45));}
    J.line(M,[s*.19,.56,-.17],[s*.34,1.04,-.92],.038,.044,C.slate,'round');
    J.line(M,[s*.34,1.04,-.92],[s*.34,1.03,-1.12],.053,.053,C.dark,'round');
  }
  J.box(at(M,0,.4,.15),.43,.24,.79,C.slate);
  J.box(at(M,0,.625,.21),.46,.22,.68,tone(paint,r.range(.95,1.05)));
  J.part('oval',at(M,0,.74,.23),.48,.14,.65,paint);
  for(let j=0;j<5;j++)J.box(at(M,j*.065-.13,.64,.558),.035,.115,.018,C.dark);
  J.part('round',at(M,-.17,.84,-.04),.072,.33,.072,C.slate);
  J.box(at(M,0,.29,-.52,0,.15),.71,.105,.4,tone(paint,.8));
}

export function snowFence(J,M,r) {
  const C=J.C, pitch=.23;
  // A detachable leaning panel: vertical boards, a tied reed blind on one half,
  // a bamboo stretcher on the outside and props braced back to the ground.
  const m=at(M,0,.07,0,0,-.12);
  for(let i=0;i<12;i++) {const h=r.range(1.42,1.54);
    J.box(at(m,(i-5.5)*pitch,h/2,r.jit(.013),0,0,r.jit(.012)),pitch-.018,h,.038,tone(mixc(C.woodGrey,C.woodPale,r.range(.1,.65)),r.range(.78,1.1)));
  }
  for(let j=0;j<36;j++)J.part('round',at(m,-1.28+j*.033,.8,.055,0,0,r.jit(.012)),.032,1.38+r.jit(.04),.034,tone(C.thatchCut,r.range(.84,1.33)));
  for(const y of [.31,1.15])J.part('round',at(m,0,y,.085,0,0,Math.PI/2),.073,2.94,.073,C.bamboo);
  for(const x of [-1.13,0,1.13]) {
    J.line(M,[x,.01,.43],[x,1.44,-.15],.079,.079,C.woodPale,'round');
    for(const y of [.31,1.15])J.box(at(m,x,y,.13,0,0,.32),.04,.12,.025,C.thatchOld);
  }
}

function postbox(J,M,r) {
  const C=J.C,c=tone(C.red,r.range(.83,.97)); M=at(M,0,0,0,r.jit(.09));
  // The neck and flared foot are narrower than the cast collection chamber.
  for(const [y,w,h,base] of [[.065,.58,.13,C.concrete],[.17,.47,.12,c],[.40,.31,.44,c],[.63,.46,.08,c],[.96,.48,.62,c],[1.28,.52,.07,c]])
    J.part('round',at(M,0,y,0),w,h,w,base);
  J.part('oval',at(M,0,1.315,0),.52,.18,.52,c); J.part('round',at(M,0,1.413,0),.07,.055,.07,c);
  J.box(at(M,0,1.14,.235),.23,.063,.025,C.dark); J.box(at(M,0,1.197,.238,0,-.19),.265,.035,.09,tone(c,1.15));
  // Raised postal mark and the little collection-time card, no texture or font.
  for(const y of [.99,1.035])J.box(at(M,0,y,.24),.13,.016,.012,C.paper);
  J.box(at(M,0,.953,.242),.02,.072,.012,C.paper); J.box(at(M,0,.8,.237),.127,.102,.014,C.paper);
}
function dryingPoles(J,M,r) {
  const C=J.C;
  for(const s of [-1,1]) {const x=s*1.42;
    J.cut.box(at(M,x,.09,0,r.jit(.04)),.44,.2,.48,tone(C.concrete,r.range(.83,1.05)));
    J.part('round',at(M,x,.89,0),.073,1.66,.073,C.woodGrey);
    for(const z of [-.28,.28])J.line(M,[x,1.38,0],[x,1.82,z],.055,.055,C.woodGrey,'round');
  }
  for(const z of [-.24,.24])J.part('round',at(M,0,1.79,z,0,0,Math.PI/2),.048,3.56,.048,C.bamboo);
  if(J.ctx.season!=='winter')for(let i=0;i<3;i++){
    const x=(i-1)*.68, c=i===1?C.cloth:C.paper;
    for(const s of [-1,1]) J.box(at(M,x,1.51+s*.016,.24+s*.028,0,-s*.045,r.jit(.016)),.45,.58,.017,tone(c, .95+s*.04));
    for(const d of [-.14,.14])J.box(at(M,x+d,1.805,.24),.024,.067,.047,C.woodPale);
  }
}
for(const [name,label,make,budget] of [
  ['postbox-round','圆筒邮筒',postbox,800],['farm-tools','农具架',implementsRack,550],['rice-bundles','束好的稻草',strawBundles,3500],
  ['snow-screen','防雪板与草帘',snowFence,3400],['drying-poles','晾衣竿',dryingPoles,800],
]) defineAsset({name,label,budget:{triangles:budget},build(_,ctx){const J=new Joinery(ctx); make(J,F,rng(ctx.seed));const g=J.finish();g.scale.setScalar(ctx.unit);return g;}});
