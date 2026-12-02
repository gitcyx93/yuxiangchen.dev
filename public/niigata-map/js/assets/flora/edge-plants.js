// One mesh per verge; geometry in metres. Heading rotates root positions, not the wind.
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { assetMaterial } from '../core/look.js';
import { Soft, V } from '../parts/soft.js';
import { EDGE_KINDS, HABITATS } from './edge-plants.kinds.js';

const TAU = 2 * Math.PI, up = V(0, 1, 0);
const tone = (c,k) => c.map(v => v*k), mix = (c,d,t) => c.map((v,i) => v+(d[i]-v)*t);
const step = (p,a,d,y) => V(p.x+d*Math.cos(a),p.y+y,p.z+d*Math.sin(a));
// One side of each outline: [distance along midrib, distance across]. Negative
// longitudinal coordinates are intentional: the heart's lobes clasp its petiole.
const ROUND = [[0,0],[.13,.72],[.5,1],[.85,.72],[1,0]];
const HEART = [[0,0],[-.14,.5],[.01,.93],[.25,1],[.61,.70],[1,0]];
const TOOTH = [[0,0],[.20,.25],[.13,.58],[.43,.36],[.33,.86],[.66,.52],[.58,1],[.85,.74],[1,0]];
const LANCE = [[0,0],[.22,.87],[.47,1],[.78,.56],[1,0]];
function lamina(s,p,a,len,half,rise,outline,color) {
  const dx=Math.cos(a), dz=Math.sin(a), mid=step(p,a,len*.44,rise*.44+half*.22);
  const edge=(u,v)=>V(p.x+dx*u*len-dz*v*half,p.y+rise*u+half*.16*Math.sin(Math.PI*u),p.z+dz*u*len+dx*v*half);
  for(const side of [1,-1]) {
    const c=tone(color,side===1?.92:1.04), normal=V(-dx*rise/len*.35-dz*side*.12,1,-dz*rise/len*.35+dx*side*.12).normalize();
    let prev=p;
    for(let i=1;i<outline.length;i++) {const [u,v]=outline[i], next=edge(u,v*side);
      s.put(mid,up,color); s.put(side===1?prev:next,normal,c); s.put(side===1?next:prev,normal,c); prev=next;
    }
  }
}
const stem=(s,p,q,c,rad=.004)=>s.tube([p,q],[rad,rad*.63],()=>c,3);
function vetch(s,p,a,h,c,bloom,C) {
  for(let j=0;j<3;j++) {
    const d=a+j*2.1, tip=step(p,d,.135,.045); stem(s,p,tip,c,.0025);
    for(const t of [.40,.78]) for(const sign of [-1,1]) lamina(s,p.clone().lerp(tip,t),d+sign*1.06,.052,.021,.012,ROUND,c);
    lamina(s,tip,d,.05,.023,.014,ROUND,c);
  }
  if(!bloom) return;
  const q=step(p,a+.7,.044,h); stem(s,p,q,c);
  // Pea flowers sit shoulder to shoulder around a domed head, not in a flat daisy cup.
  const pale=mix(bloom,C.bractIvory,.46);
  for(let i=0;i<9;i++) {
    const upper=i>=6, d=a+(upper?(i-6+.42)*TAU/3:i*TAU/6);
    const b=step(q,d,upper?.003:.014,upper?.012:-.006);
    const heel=step(b,d,.006,.006), lip=step(b,d,upper?.009:.020,.017);
    lamina(s,heel,d+.26,.017,.011,upper?.024:.017,ROUND,bloom);
    lamina(s,lip,d+Math.PI,.011,.008,.010,ROUND,pale);
  }
}
function dandelion(s,p,a,h,c,bloom) {
  for(let j=0;j<7;j++) lamina(s,p,a+j*TAU/7,.13+.044*Math.cos(a+j),.026,.024+.015*(j%2),TOOTH,c);
  if(!bloom) return;
  const q=step(p,a,.018,h); stem(s,p,q,c,.006);
  for(let j=0;j<16;j++) {const outer=j%2===0; lamina(s,q,a+j*TAU/16,outer?.044:.030,.009,outer?.005:.021,LANCE,bloom);}
}
function dayflower(s,p,a,h,c,bloom,C) {
  // A creeping runner, nodes with clasping leaves, only the last shoot turns up.
  const knee=step(p,a,.14,.022), q=step(knee,a-.6,.062,h-.025);
  stem(s,p,knee,c,.006); stem(s,knee,q,c);
  for(let j=0;j<5;j++) {const b=j<3?p.clone().lerp(knee,j/3):knee.clone().lerp(q,(j-3)*.55);
    lamina(s,b,a+(j%2?1:-1)*1.04,.105+.025*(j%2),.028,.03,LANCE,c);}
  if(!bloom) return;
  for(const d of [-.76,.76]) lamina(s,q,a+d,.033,.020,.034,ROUND,bloom);
  lamina(s,q,a+Math.PI,.018,.010,.005,ROUND,C.bractIvory);
  stem(s,q,step(q,a+Math.PI,.012,.014),C.dandelionGold);
}
function houttuynia(s,p,a,h,c,bloom,C) {
  const q=step(p,a,.041,h); stem(s,p,q,c,.006);
  for(let j=0;j<4;j++) {const d=a+2.4*j, b=p.clone().lerp(q,.30+.16*j), petiole=step(b,d,.038,.007);
    stem(s,b,petiole,c,.003); lamina(s,petiole,d,.108-.009*j,.055-.003*j,-.013,HEART,c);}
  if(!bloom) return;
  for(let j=0;j<4;j++) lamina(s,q,a+j*TAU/4,.047,.021,.009,ROUND,bloom);
  stem(s,q,step(q,a,.004,.035),C.dandelionGold,.009);
}
function shadeFloor(s,p,a,h,c,C,fern) {
  // Scalloped velvet cushion, highlights on its ridges rather than a flat ground decal.
  for(let j=0;j<3;j++) {
    const d=a+2.1*j,b=step(p,d,.036,.008),cap=step(b,d,.012,.026+.004*j),col=mix(C.mossVelvet,c,.32);
    const ring=(k,t)=>step(b,d+k*TAU/8,(.092+.014*Math.sin(k*3+j))*t,t===1?.002:.018);
    for(let k=0;k<8;k++) {
      const l=ring(k,.58),r=ring(k+1,.58),lo=ring(k,1),ro=ring(k+1,1), highlight=tone(col,1.06+.09*Math.sin(k+d));
      for(const [p0,c0,p1,c1,p2,c2] of [[cap,col,r,highlight,l,highlight],[l,highlight,r,highlight,ro,c],[l,highlight,ro,c,lo,c]]) {
        s.put(p0,up,c0); s.put(p1,up,c1); s.put(p2,up,c2);
      }
    }
  }
  if(!fern) return;
  c=mix(C.fernFrond,c,.24);
  for(let j=0;j<4;j++) {const d=a+j*1.57, mid=step(p,d,.059,h*.68), tip=step(p,d,.19,h*.77); stem(s,p,mid,c); stem(s,mid,tip,c,.003);
    for(let k=0;k<5;k++) {const t=k/5,b=mid.clone().lerp(tip,t);
      for(const sign of [-1,1]) s.leaf(b,up,V(Math.cos(d+sign*.95),0,Math.sin(d+sign*.95)),.057*(1-.78*t),.019*(1-.65*t),c,{faceOut:true});}}
}
const grow={vetch,dandelion,dayflower,houttuynia};

defineAsset({ name:'edge-plants', label:'沿边花草', params:{
  length:{label:'边线长（米）',min:2,max:10,step:.2,value:5}, breadth:{label:'花带宽（米）',min:.3,max:1.6,step:.1,value:1},
  habitat:{label:'地段（田埂／路边／墙脚）',min:0,max:2,step:1,value:1}, heading:{label:'边线方向（度）',min:-180,max:180,step:1,value:0},
}, budget:{triangles:66000}, build({length,breadth,habitat,heading},ctx) {
  const s=new Soft(),r=rng(ctx.seed), C=ctx.look.albedo, pool=HABITATS[Math.round(habitat)],bag=[],phase=r()*TAU;
  const turn=heading*Math.PI/180,dx=Math.cos(turn),dz=Math.sin(turn),cells=Math.ceil(length/.092);
  let id;
  for(let i=0;i<cells;i++) {
    if(i%8===0) {if(!bag.length) bag.push(...pool); [id]=bag.splice(Math.floor(r()*bag.length),1);}
    const core=Math.min(.23,breadth*.50), fringe=breadth-core;
    for(let row=0;row<3;row++) {
      const along=((i+.12+.76*r())/cells-.5)*length;
      const depth=row===2?core+fringe*r()**1.5:core*(row+.08+.84*r())/2;
      if(row===2 && r()>.50+.25*Math.sin(along*3+phase)) continue;
      const x=along*dx-depth*dz,z=along*dz+depth*dx, y=ctx.heightAt(x*ctx.unit,z*ctx.unit)/ctx.unit;
      const kind=EDGE_KINDS[id],[lo,hi]=kind.height,h=lo+(hi-lo)*r(),a=r()*TAU,k=(.98+.18*Math.sin(x*1.6+z*.9+phase))*(.86+.28*r());
      const p=V(x,y-.008,z), winter=ctx.season==='winter', autumn=ctx.season==='autumn'; s.root=y;
      const c=tone(mix(C.leaf, autumn?C.straw:C.leafPale,autumn?.10+.12*(1+Math.sin(a)):.38),k);
      if(id==='shade') shadeFloor(s,p,a,h,c,C,i%3===0&&row===0&&!winter);
      else if(winter) {
        // Fallen leaves still cover the soil; only a few dry blades stand above them.
        const litter=tone(mix(C.straw,C.plume,.32),k*.76);
        for(let j=0;j<6;j++) lamina(s,p,a+j*2.4,.15+.015*Math.sin(a+j),.037,.016+.008*(j%2),LANCE,litter);
        for(let j=0;j<3;j++) s.blade(p,a+j*2.4,h*.9,.016,{root:C.stem,tip:tone(C.plume,k),lean:.46,arch:1.4,segs:3});
      }
      else grow[id](s,p,a,h,c,kind.season===ctx.season&&i%3!==1&&row!==1?tone(C[kind.petal],k):null,C);
    }
  }
  const m=new THREE.Mesh(s.geometry(),assetMaterial(ctx,{albedo:true,sway:true,side:THREE.DoubleSide})); m.castShadow=m.receiveShadow=true; m.scale.setScalar(ctx.unit); return m;
}});
