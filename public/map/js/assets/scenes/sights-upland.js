// 三座公园的园路、植床与游乐设施。地面外缘都压回实际地形，正面为 +z。
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { upland } from '../parts/upland.js';
import { trail, bank, meadow } from '../parts/upland-ground.js';
import { Soft, V, place } from '../parts/soft.js';
import { tone, mixc } from '../parts/pieces.js';

function seat({C,box}, x, z) {
  for (const s of [-1,1]) box(x+s*1.16,.28,z,.22,.84,.8,C.iron);
  for (let i=-1;i<=1;i++) box(x,.77,z+i*.33,3.25,.15,.3,C.woodPale);
}

function shrubs({C,soft,r},season,points) {
  for (const [x,z,y=0] of points) for (let j=0;j<9;j++) {
    const a = j*2.4, d = Math.sqrt(j)*.78, h = r.range(.7,1.5);
    const u = x+Math.sin(a)*d, v = z+Math.cos(a)*d;
    soft.ball(place(u,y+h*.4,v,a),1.28,h*.71,1,tone(C.satoyama.camellia,r.range(.78,1.28)),(x,y)=>.8+.3*y);
    if (season==='spring' || season==='winter') for(let i=0;i<5;i++) {
      const angle = i*1.25+a;
      soft.ball(place(u+.68*Math.cos(angle),y+h*.94,v+.64*Math.sin(angle)),.16,.12,.16,C.satoyama.cinnabar);
    }
  }
}

defineAsset({name:'cherry-walk',label:'村松公园 · 樱荫环路与纪念碑',budget:{triangles:90000},build(_,ctx) {
  const U = upland(ctx), {C,r,box,soft} = U;
  // 树下绕行，正面留出看碑的轴线。石台一层层退进。
  trail(U,[[1,19],[1,13],[0,8],[0,3]],3.4);
  trail(U,[[0,8],[-7,7],[-11,2],[-10,-4],[-5,-7],[4,-7],[10,-4],[11,3],[7,8],[0,8]],2.7);
  soft.ball(place(0,-.13,0),6,.45,5,C.gGravel);
  for (let j=0;j<3;j++) {
    const d = 6-j;
    box(0,.32+j*.36,0,d,.42,d-.7,j%2?C.stone:C.stoneCool);
    for(let i=0;i<5;i++) box((i-2)*d/5,.32+j*.36,(d-.7)/2,d/5-.04,.34,.13,tone(C.stonePale,r.range(.7,1)));
  }
  box(0,2.08,0,3.1,1.8,2.6,C.stone);
  box(0,3,0,3.45,.34,2.95,C.stonePale);
  box(0,5,0,1.9,4,1.45,C.stoneCool);
  box(0,5.13,.74,1.17,2.44,.1,C.bronze);
  for (const x of [-.54,.54]) box(x,5.13,.8,.04,2.4,.05,C.gold);
  box(0,7,0,2.24,.28,1.8,C.stonePale);
  soft.ball(place(0,7.18,0),1.04,.45,.8,C.stoneCool);
  seat(U,-7,-3); seat(U,7,-3);
  shrubs(U,ctx.season,[[-6,1],[6,1],[0,-4],[-14,5],[15,-4]]);
  meadow(U,ctx.season,[[-15,-5,4,6],[6,-11,7,2],[15,6,3,5],[-9,12,6,3],[10,14,5,4]]);
  return U.finish();
}});

export const hill = [11,-5,10,14,7.6];
export const slide = [[10,9,-5],[13,8.4,-2],[15,7,2],[14,5,6],[10,3.4,9],[9,1.85,13],[11,.72,17],[13,.58,18]];
defineAsset({name:'camellia-hill',label:'加茂山 · 雪椿坡与长滑梯',budget:{triangles:85000},build(_,ctx) {
  const U = upland(ctx), {C,box,soft} = U;
  const height = bank(U,ctx.season,...hill);
  trail(U,[[-5,18],[-5,13],[-5,4],[-5,-4]],3.2,C.gGravel);
  trail(U,[[-5,7],[1,9],[6,15],[10,18],[14,18]],1.8);
  for(let i=0;i<9;i++) box(-5,.04+i*.016,10-1.46*i,2.9,.22,1.28,C.stonePale);
  // 滑槽横断面绕曲线切向转，内侧滚筒、外侧扶手与下方支架共用这些截面。
  const curve = new THREE.CatmullRomCurve3(slide.map(p=>V(...p)));
  const points = curve.getSpacedPoints(76), sides = [[],[]];
  for (let i=0;i<points.length;i++) {
    const p = points[i], t = curve.getTangentAt(i/76), n = V(t.z,0,-t.x).normalize();
    const l = p.clone().addScaledVector(n,-.89), h = p.clone().addScaledVector(n,.89);
    soft.tube([l,h],[.203,.203],()=>i%3===0?C.spot.cabinOrange:C.jacketYellow,7);
    for(const [j,q] of [l,h].entries()) {
      sides[j].push(q.clone().add(V(0,.56,0)));
      if(i%4===0) soft.tube([q,q.clone().add(V(0,.57,0))],[.087,.087],()=>C.iron);
      if(i%8===0) soft.tube([V(q.x,height(q.x,q.z)-.55,q.z),q],[.16,.13],()=>C.iron);
    }
  }
  for(const path of sides) {
    soft.tube(path,path.map(()=>.16),()=>C.awningRed);
    soft.tube(path.map(p=>p.clone().add(V(0,-.56,0))),path.map(()=>.24),()=>C.totanBlue);
  }
  box(9,8.83,-6.2,4,.41,4,C.woodPale);
  for (const x of [7.3,10.7]) for(const z of [-7.9,-4.5])box(x,7,z,.26,6,.26,C.wood);
  for (const z of [-7.9,-7.1,-6.3]) box(9,9.96,z,3.8,.14,.14,C.totanRed);
  for (let i=0;i<24;i++) {
    const x = 7-(i+.5)*.28, y = (23-i)*.375;
    box(x,y/2-.23,-6.3,.31,y+.74,2.15,C.stone);
  }
  const shrubsAt = [[-12,-3],[-13,8],[-1,10],[3,3],[17,7],[5,-1],[13,-12]];
  shrubs(U,ctx.season,shrubsAt.map(([x,z])=>[x,z,height(x,z)]));
  meadow(U,ctx.season,[[-12,3,4,6],[0,-11,2,6],[12,-4,7,8],[15,7,3,4]],height);
  return U.finish();
}});

// 跳跳云从沙坑边缘平滑鼓起，三处峰顶之间留两个低鞍。
export const clouds = [[-12,-6,7,3.9],[-1,-8,9,5.5],[10,-6,6.7,3.15]];
function cushion({soft,C},x,z,r,h) {
  const n = 36;
  let prev;
  for(let j=0;j<=10;j++) {
    const row = [], t = j/10;
    for(let i=0;i<=n;i++) {
      const a = i*2*Math.PI/n, u = Math.cos(a), v = Math.sin(a);
      const p = V(x+r*t*u,.23+h*(1-t*t)**1.5-(j===10?.62:0),z+r*t*v*.82);
      const slope = 3*h/r*t*Math.sqrt(1-t*t);
      row.push([p,V(slope*u,1,slope*v/.82).normalize(),tone(C.awningWhite,i%6===0?.91:1)]);
      if(!i||!prev)continue;
      if(j>1)for(const vertex of [prev[i-1],prev[i],row[i]]) soft.put(...vertex);
      for(const vertex of [prev[i-1],row[i],row[i-1]]) soft.put(...vertex);
    }
    prev = row;
  }
}

function flowers(U, season, height) {
  if(season==='winter')return;
  const {C,r} = U, fall = season==='autumn', spring = season==='spring';
  const colors = fall ? [C.vetchPink,C.spot.paper[2],C.persimmon] : spring ? [C.satoyama.cinnabar,C.sunflowerRay,C.tokiPink] : [C.satoyama.azaleaRose,C.bractIvory,C.persimmon];
  colors.forEach((color,j)=>{
    const flower = new Soft(), poses = [];
    flower.blade(V(0,0,0),0,1.25,.21,{lean:.08,root:C.grassRoot,tip:C.stem,segs:2});
    for(let i=0;i<4;i++) flower.blade(V(0,0,0),i*1.57,.86,.26,{lean:.94,root:C.grassRoot,tip:C.leafPale,segs:2});
    // 郁金香收口、夏花成簇、秋英摊开。用同一个花心扇面的一圈折瓣而非连续色条。
    for(let i=0;i<12;i++) {
      const p = k => V(.36*Math.sin(k*.524),1.1+(k%2?.06:.16)*(spring?2:.75),.36*Math.cos(k*.524));
      const a=p(i), b=p(i+1), n=V(0,1,0);
      flower.put(V(0,spring?.77:1.08,0),n,fall?C.gold:tone(color,.6));
      flower.put(a,n,color); flower.put(b,n,color);
    }
    for (let i=0;i<425;i++) {
      const x = r.jit(18-j*1.5), z = 5+j*4.65 + 2.6*Math.cos(.21*x+j*.3) + r.jit(1.68);
      const s = r.range(.68,1.26);
      poses.push(place(x,height(x,z)-.1,z,r()*6).scale(V(s,s,s)));
    }
    U.repeat(flower,poses,{side:THREE.DoubleSide,sway:true});
  });
}

defineAsset({name:'flower-hillside',label:'越后丘陵 · 波浪花田与跳跳云',budget:{triangles:120000},build(_,ctx){
  const U = upland(ctx), {C,soft} = U;
  const height = bank(U,ctx.season,0,10,24,10,2.15);
  for(const p of clouds) {
    const [x,z,r] = p;
    soft.ball(place(x,-.45,z),r+1.2,.83,r*.82+1,C.water.sand);
    cushion(U,...p);
  }
  trail(U,[[-22,8],[-22,-1],[-15,.6],[-6,1.3],[3,.65],[13,1.1],[20,-2],[21,-10]],2.65);
  trail(U,[[-22,7],[-19,14],[-12,18],[2,20],[15,18],[21,11],[20,-2]],2.65);
  flowers(U,ctx.season,height);
  seat(U,17,-4); seat(U,-18,-14);
  meadow(U,ctx.season,[[-12,9,6,4],[6,10,9,6],[18,6,2,4],[-8,-15,6,2]],height);
  return U.finish();
}});
