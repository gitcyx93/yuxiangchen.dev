import { V, place } from './soft.js';
import { mixc, tone } from './pieces.js';
import { S, VIL, H, W, TAU, LEVEL } from './sights-water.js';

// The boarding face, deck and piles all use the same pier datum.
export function pier({box,far,J,r},x,y,z,w,d,bankY=.24) {
  box(x,y-.24,z,w,.32,d,H.woodOld);
  // Sloping return from the outer edge to the bank; keep the boarding face open.
  const run=z<0?11:4.6, sign=Math.sign(z), start=z+sign*d/2;
  // Ogi has a steep quay. Climb before crossing the lip so it cannot cut the ramp in two.
  const climb=bankY>y ? 4.8 : run, steps=far ? 1 : Math.ceil(climb/.31);
  const slope=Math.atan2(y-bankY,climb)*sign;
  for(let i=0;i<steps;i++) {
    const t=(i+.5)/steps;
    box(x,y-.08-(y-bankY)*t,start+sign*t*climb,2.2,.17,climb/steps/Math.cos(slope)-.01,S.woodAged,0,slope);
  }
  if(climb<run) box(x,bankY-.14,start+sign*(run+climb)/2,2.2,.28,run-climb,S.woodAged);
  if(far) return;
  box(x,bankY/2,start+sign*run,2.44,bankY,.48,VIL.graniteDark);
  for(const s of [-1,1]) {
    box(x+s*.85,(y+bankY)/2-.215,start+sign*climb/2,.21,.22,climb/Math.cos(slope),H.woodDeep,0,slope);
    if(climb<run) {
      for(const d of [0,climb,run]) box(x+s, (d?bankY:y)/2+.55,start+sign*d,.16,(d?bankY:y)+1.1,.16,H.woodOld);
      box(x+s,(y+bankY)/2+1,start+sign*climb/2,.17,.18,climb/Math.cos(slope),VIL.rope,0,slope);
      box(x+s,bankY+1,start+sign*(run+climb)/2,.17,.18,run-climb,VIL.rope);
    }
  }
  const n=Math.ceil(w/.32);
  for(let i=0;i<n;i++) box(x-w/2+(i+.5)*w/n,y-.063,z,w/n-.015,.126,d+.1,tone(S.woodAged,r.range(.8,1.32)));
  for(const s of [-1,1]) for(let i=0;i<=4;i++) {
    const X=x+(i/4-.5)*(w-.52), Z=z+s*(d/2-.16);
    J.part('round',place(X,(y+.47)/2,Z),.34,y+.47,.34,H.woodDeep);
    J.part('round',place(X,y+.46,Z),.36,.07,.36,VIL.bamboo);
  }
}

export function launch(b) {
  const {far,box,wake,tube,oval,r} = b;
  // River launch: the chine tapers to a high, rounded bow. The deck overlaps the gangway at x=6.
  const hull = [[-10,1.7],[-9,2.4],[7,2.4],[9.6,1.68],[10.7,.64],[10.9,0]];
  for (const s of [-1,1]) for(let j=1;j<hull.length;j++) {
    const [x,w]=hull[j-1], [X,W1]=hull[j];
    for(const [y,h,k,c] of [[.54,.55,.87,S.sign],[1.24,.94,1,H.plaster],[1.74,.12,1,S.woodAged]]) {
      const p=(u,v,d)=>V(u,y+d*h/2,-2+s*v*k);
      const a=p(x,w,-1), q=p(x,w,1), e=p(X,W1,-1), f=p(X,W1,1), deck=V(x,y+h/2,-2), end=V(X,y+h/2,-2);
      for(const tri of [[a,q,e],[e,q,f],[q,deck,f],[f,deck,end]]) b.J.cut.tri(...(s<0?tri:tri.reverse()),c);
    }
  }
  box(-10,1.18,-2,.12,1.2,3.4,H.plaster);
  box(-1.76,2.98,-2,13.4,2.44,3.49,H.plaster);
  box(-1.76,4.27,-2,14.36,.26,4.61,H.tileShade);
  box(2.8,5.29,-2,.11,1.92,.11,H.block); box(3.56,5.92,-2,1.44,.65,.08,S.vermilion);
  for(const s of [-1,1]) box(-1.76,3.21,-2+s*1.766,13,.99,.058,S.sign);
  box(6,1.51,3.24,1.82,.23,6,H.woodOld,0,.095);
  if(far) { wake(6.8,-2,5.82,3.79,-1.28,1.32,.22,W.ice); return; }
  for(let j=0;j<18;j++) box(-1.76,4.416,-4.16+j*.254,14.32,.04,.18,tone(H.tile,r.range(.72,1.15)));
  for(const s of [-1,1]) {
    const side=-2+s*1.8;
    for(let j=0;j<9;j++) {
      const x=-7.55+j*1.45;
      box(x,3.31,side,1.25,.65,.064,mixc(S.sign,H.glassSky,r.range(.18,.6)));
      box(x+.67,3.22,side,.103,1.16,.104,H.plaster);
      box(x,3.22,side,.05,1,.081,H.tile);
    }
    for(const [a,d] of [[-9.2,4.95],[7.04,8.1]]) {
      const z=-2+s*2.24;
      box((a+d)/2,2.61,z,d-a,.104,.104,H.plaster);
      for(let i=0;i<=Math.ceil(d-a);i++) box(a+(d-a)*i/Math.ceil(d-a),2.2,z,.065,.86,.065,H.block);
    }
    for(const x of [-7.2,-2,3.2]) {
      const ring=a=>[x+.49*Math.cos(a),2.16+.49*Math.sin(a),-2+s*2.42];
      for(let i=0;i<24;i++) tube([ring(TAU*i/24),ring(TAU*(i+1)/24)],[.123,.123],i%6===0?H.plaster:S.vermilion);
    }
    for(let i=0;i<4;i++) {
      const z=.34+1.93*i, y=1.81-.095*(z-.34);
      box(6+s*.87,y+.5,z,.095,1,.095,H.block);
    }
    box(6+s*.87,2.52,3.24,.12,.12,5.93,VIL.rope,0,.095);
  }
  for(let i=0;i<19;i++) box(6,1.91-i*.03,.42+i*.31,1.76,.092,.296,tone(S.woodAged,r.range(.84,1.26)),0,.095);
  for(const x of [-7,-3,.8,3.5]) oval(x,1.18,.48,.48,1.21,.51,H.tileShade);
  tube([[-9,1.86,.18],[-9,.85,3],[-8,1.58,6.35]],[.085,.085,.085],VIL.rope);
  for(const k of [0,.52,1.42]) wake(6.8,-2,4.69+k,2.78+k,-1.28,1.32,.19-k*.06,W.ice);
  wake(-7,-2,4.1,2.72,1.65,4.51,.12,W.ice);
}

export function redBridge({box,far,oval,line}) {
  const y=x=>2.91+1.61*(1-x*x/64), n=far?8:48;
  for(let i=0;i<n;i++) {
    const x=-8+(i+.5)*16/n, tilt=Math.atan(-3.22*x/64), width=16/n/Math.cos(tilt);
    box(x,y(x),0,width-(far?0:.012),.28,2.9,tone(S.woodAged,.96+.08*Math.cos(i*4)),0,0,tilt);
    for(const s of [-1,1]) {
      box(x,y(x)-.22,s*1.39,width+.024,.38,.27,S.vermilionShade,0,0,tilt);
      box(x,y(x)+1.31,s*1.33,width+.026,.18,.21,S.vermilion,0,0,tilt);
      if(!far) box(x,y(x)+.59,s*1.33,width+.02,.13,.15,S.vermilion,0,0,tilt);
    }
  }
  for(const x of [-8,-4,0,4,8]) for(const s of [-1,1]) {
    box(x,y(x)+.66,s*1.33,.29,1.86,.29,S.vermilion);
    if(!far) {
      oval(x,y(x)+1.69,s*1.33,.37,.38,.37,S.copperShade);
      box(x,y(x)+1.54,s*1.33,.38,.093,.38,S.gold);
    }
  }
  for(const x of [-4.25,4.25]) {
    box(x,y(x)-.51,0,.56,.43,3.47,H.woodDeep);
    for(const s of [-1,1]) {
      box(x,y(x)/2,s*1.06,.45,y(x)-.42,.45,S.vermilionShade);
      if(!far) {
        box(x,.58,s*1.06,.88,.95,.84,VIL.graniteDark);
        line([x,.72,s*1.06],[x,y(x)-.58,-s*1.06],.16,H.woodOld);
      }
    }
  }
}

function heart(b,x,y,z,k,turn,c) {
  const points=[];
  for(let j=0;j<24;j++) {
    const t=TAU*j/24, u=Math.sin(t)**3, v=(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))/16;
    points.push([x+k*(u*Math.cos(turn)-v*Math.sin(turn)),y+k*(u*Math.sin(turn)+v*Math.cos(turn))]);
  }
  for(let j=0;j<24;j++) {
    const a=points[j], d=points[(j+1)%24];
    b.J.cut.tri(V(x,y,z),V(...d,z),V(...a,z),c);
    b.J.cut.tri(V(x,y,z-.08),V(...a,z-.08),V(...d,z-.08),c);
    b.J.cut.tri(V(...a,z),V(...d,z),V(...a,z-.08),S.vermilionShade);
    b.J.cut.tri(V(...d,z),V(...d,z-.08),V(...a,z-.08),S.vermilionShade);
  }
  b.tube([[x,y+.21,z],[x,y+.57,z-.21],[x+.06,y+.36,z-.33]],[.026,.026,.026],S.gold);
}

export function lookout(b) {
  const {box,far,line,r} = b;
  box(0,4.03,2,11.6,.45,7.1,H.woodOld);
  for(const x of [-5.4,-2.7,0,2.7,5.4]) {
    box(x,2.2,4.89,.4,3.8,.44,H.woodDeep);
    box(x,.69,4.89,.88,1,.87,VIL.graniteDark);
    if(!far) line([x,1.36,4.89],[x,3.81,2.43],.26,S.woodAged);
    box(x,5.06,5.26,.26,1.69,.26,H.woodDeep);
  }
  for(const y of [4.81,5.82]) {
    box(0,y,5.26,11.24,.17,.19,S.woodAged);
    for(const s of [-1,1]) box(s*5.42,y,1.92,.18,.17,6.8,S.woodAged);
  }
  if(far) { box(0,5.28,5.41,10,.59,.12,W.blush); return; }
  for(let i=0;i<37;i++) box((i-18)*.31,4.32,2,.294,.14,7.1,tone(S.woodAged,r.range(.84,1.32)));
  for(const x of [-5.42,5.42]) for(const z of [-1.49,.66,2.93]) box(x,5.07,z,.25,1.64,.25,H.woodDeep);
  for(let j=0;j<14;j++) {
    const x=(j-6.5)*.747;
    heart(b,x,5.34,5.54,r.range(.28,.41),r.jit(.33),r.pick([W.blush,S.vermilion,mixc(W.blush,W.petal,.45)]));
  }
  for(let i=0;i<10;i++) box(0,4.17-i*.4,-1.87-i*.53,3.32,.44,.56,S.woodAged);
}
