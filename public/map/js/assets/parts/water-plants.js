// 葦: jointed canes with clasping, arching blades and a one-sided nodding panicle.
// 睡莲: leaves float flat, each with a notch to the stalk. Flowers open at water level (not lotus).
import { Soft, V } from './soft.js';
import { mix, tone } from './water-bed.js';
const TAU=Math.PI*2, UP=V(0,1,0);
function reed(ctx,r){
  const S=new Soft(), C=ctx.look.albedo.water, dry=ctx.season==='winter'||ctx.season==='autumn', straw=dry?C.reedDry:C.reed;
  for(let k=0;k<5;k++){
    const a=k*2.4+r.jit(.4),dx=Math.cos(a),dz=Math.sin(a),h=r.range(.78,1.48),point=t=>V(dx*(.07+t*t*.16),h*t,dz*(.07+t*t*.16));
    S.tube([point(0),point(.55),point(1)],[.012,.011,.004],t=>tone(straw,.65+.45*t),4);
    for(let i=0;i<(ctx.season==='winter'?2:5);i++)S.blade(point(.22+i*.12),a+i*2.5,h*r.range(.27,.48),.036,{root:tone(straw,.72),tip:tone(straw,1.3),lean:.87,arch:1.45,segs:4});
    if(dry || ctx.season==='summer' && k%2===0){
      const stalk=point(1),tip=stalk.clone().add(V(dx*.14,.07,dz*.14));S.tube([stalk,tip],[.006,.002],()=>C.silk,3);
      for(let i=0;i<9;i++){
        const t=i/10,b=stalk.clone().lerp(tip,t),w=(1-t*.8)*.12;
        const dir=V(dx*.6+Math.cos(i*2.4),-.34+i*.02,dz*.6+Math.sin(i*2.4)).normalize();
        S.blade(b,Math.atan2(-dir.z,dir.x),w,.027,{root:straw,tip:C.silk,lean:1.49,arch:.58,segs:2});
      }
    }
  }return S.geometry();
}
export function putReeds(batch,ctx,r,p){if((p.cut??1)<0 || p.y-p.h>.41)return;
  const s=r.range(.68,1.28)*(ctx.season==='spring'?.62:1);batch.put('苇丛',()=>reed(ctx,r),p.x,p.h-.03,p.z,r()*TAU,s,s*r.range(.84,1.15),s,tone([1,1,1],r.range(.76,1.13)));}
function leaf(ctx,r){const C=ctx.look.albedo.water,S=new Soft(), span=TAU-.41, point=(a,frac)=>V(Math.cos(a)*frac*(.95-.10*Math.cos(a)),.055*frac*frac+.016*Math.cos(a*3),Math.sin(a)*frac*.89);
  for(let i=0;i<16;i++){
    const a=.205+i*span/16,b=a+span/16,edge=tone(C.pad,r.range(.91,1.16)),vein=tone(C.pad,1.24),centre=V(0,-.01,0);
    for(const [p,c] of [[centre,C.padBack],[point(b,1),edge],[point(a,1),i%2?C.pad:vein]])S.put(p,UP,c);
  }return S.geometry();}
function flower(ctx){const S=new Soft(),C=ctx.look.albedo.water;
  for(let row=0;row<3;row++)for(let i=0;i<8-row;i++){
    const a=i*TAU/(8-row)+row*.46,dir=V(Math.cos(a),.28+.46*row,Math.sin(a)).normalize(),face=V(-dir.y*Math.cos(a),Math.hypot(dir.x,dir.z),-dir.y*Math.sin(a));
    S.leaf(V(0,.02+row*.08,0),face,dir,1-row*.19,.39-row*.037,mix(C.blush,C.petal,.56+row*.21));
  }for(let i=0;i<6;i++)S.blade(V(0,.15,0),i, .36,.11,{root:C.pollen,tip:C.pollen,lean:.27,arch:.41,segs:2});return S.geometry();}
export function putLily(batch,ctx,r,p,bloom){if(p.y-p.h<.12 || (p.cut??1)<0)return;
  const s=r.range(.075,.155),t=r.range(.80,1.13),autumn=ctx.season==='autumn';
  batch.put('睡莲浮叶',()=>leaf(ctx,r),p.x,p.y+.014+r()*.014,p.z,r()*TAU,s,s,s, autumn?tone(ctx.look.albedo.water.autumnPadTint,t):[t,t,t]);
  if(bloom){const b=s*r.range(.52,.87);batch.put('睡莲花',()=>flower(ctx),p.x+s*.58,p.y+.026,p.z+s*.38,r()*TAU,b,b,b,[t,t,t]);}
}
