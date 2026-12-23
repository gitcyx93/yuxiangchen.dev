import * as THREE from 'three';
import { assetMaterial, LOOK } from '../core/look.js';
import { Soft, place, V } from './soft.js';
import { mixc, tone, Pieces } from './pieces.js';
import { LEVEL, TAU, H, S, VIL, W } from './sights-water.js';

function body(ctx, parts) {
  const m = new THREE.Mesh(parts.geometry(),assetMaterial(ctx,{albedo:true,side:THREE.DoubleSide,snowHold:0}));
  m.castShadow = m.receiveShadow = true;
  return m;
}

// Keep the tub's .45 radius in its own frame: the existing offshore animation uses that radius.
export const TUBS = [[-5,3.5,12.7],[11,-4,8.7]];
export function tub(ctx, x, z, size, anims, phase=0) {
  const root = new THREE.Group(), boat = new THREE.Group(), paddle = new THREE.Group();
  root.position.set(x*ctx.unit,(LEVEL-.05*size)*ctx.unit,z*ctx.unit); root.scale.setScalar(size*ctx.unit);
  root.add(boat); boat.position.y=.05; boat.add(paddle);
  if(anims) {
    boat.userData.anim=paddle.userData.anim=true;
    anims.push({o:boat,kind:'bob',ph:phase*2},{o:paddle,kind:'paddle',ph:phase});
  }
  const p = new Soft(), planks = new Pieces(), c = LOOK.albedo;
  const ring = (a,r,y)=>V(r*Math.cos(a),y,r*.82*Math.sin(a));
  for(let i=0;i<28;i++) {
    const a=i*TAU/28, b=(i+.975)*TAU/28, wood=tone(S.woodAged,1+.27*Math.sin(i*4));
    const section=[[.32,-.037],[.45,.224],[.409,.224],[.31,.041]];
    for(let j=1;j<4;j++) {
      const l=ring(a,...section[j-1]), r=ring(b,...section[j-1]), u=ring(a,...section[j]), v=ring(b,...section[j]);
      const col=j===2?VIL.rope:wood;
      planks.tri(l,u,v,col); planks.tri(l,v,r,col);
    }
  }
  for(const [r,y] of [[.351,.046],[.428,.177],[.45,.222]]) {
    p.tube(Array.from({length:41},(_,i)=>ring(TAU*i/40,r,y)),Array(41).fill(.011),()=>y>.2?VIL.rope:H.woodDeep);
  }
  p.ball(place(0,.03,0),.35,.022,.29,H.woodOld);
  planks.box(place(0,.15,-.096),.735,.028,.12,VIL.bamboo);
  // Skipper: indigo sleeves wrapped around the handle, straw hat and a tied apron.
  p.tube([V(0,.06,.078),V(0,.32,.078),V(0,.49,.078)],[.14,.096,.1],t=>t<.5?S.vermilion:c.indigo,14);
  p.ball(place(0,.565,.081),.082,.094,.08,c.skin);
  planks.box(place(0,.326,.181,0,-.13),.148,.18,.015,H.plaster);
  for(const s of [-1,1]) {
    const hand=V(.174+s*.045,.389-s*.048,.276);
    p.tube([V(s*.079,.456,.083),V(s*.128,.39,.16),hand],[.047,.044,.029],()=>c.happi);
    p.ball(place(hand.x,hand.y,hand.z),.033,.032,.033,c.skin);
  }
  p.tube([V(0,.608,.085),V(-.009,.632,.085),V(-.018,.73,.085)],[.19,.186,.005],t=>t===0?S.woodAged:VIL.rope,28);
  for(let i=0;i<16;i++) p.tube([ring(i*TAU/16,.18,.634).add(V(0,0,.085)),V(-.018,.73,.085)],[.003,.002],()=>VIL.bamboo,3);
  const oar=new Soft(); paddle.position.set(.174,.389,.276);
  oar.tube([V(-.089,.104,0),V(.297,-.325,.123),V(.341,-.384,.136)],[.016,.016,.022],()=>S.woodAged);
  oar.ball(place(.305,-.342,.123,0,-.15,.75),.048,.094,.012,VIL.rope);
  paddle.add(body(ctx,oar)); boat.add(body(ctx,p),body(ctx,planks));
  return root;
}

// Local +z is the direction of travel used by the lake animation.
export function swanFlock(ctx, flock) {
  const p = new Soft(), white = VIL.snow;
  p.ball(place(0,.08,0),.42,.28,.69,white);
  for(const s of [-1,1]) p.ball(place(s*.28,.21,-.12,0,.23),.19,.21,.57,H.plaster);
  p.tube([V(0,.15,.37),V(0,.52,.52),V(0,.94,.42),V(0,1.12,.54)],[.19,.12,.08,.1],()=>white,9);
  p.ball(place(0,1.11,.61),.14,.14,.18,white);
  p.tube([V(0,1.09,.72),V(0,1.04,.87),V(0,1,.97)],[.074,.064,.034],t=>t>.6?VIL.wire:S.gold);
  const bird = body(ctx,p);
  for(let i=0;i<6;i++) {
    const b = bird.clone(), a = i*TAU/6+.37, r = [.23,.56,.72,.35,.61,.47][i];
    b.scale.setScalar(.22); b.userData = { anim:true, a, r, sp:.097 };
    b.position.set(Math.cos(a)*r*1.45,.1,Math.sin(a)*r*.85); b.rotation.y = -a; flock.add(b);
  }
  flock.scale.setScalar(12); flock.position.y = LEVEL-1.2;
  return flock;
}

// Red face, trailing white crest and a down-curved black bill with a red tip.
export function ibis({ctx,group,far,oval,tube},x,z,scale,turn,open) {
  const rose = mixc(W.blush,S.vermilion,.45);
  if(far) {
    oval(x,LEVEL+1.8*scale,z,2.5*scale,1.5*scale,1.55*scale,W.petal,-turn);
    oval(x+1.2*scale*Math.cos(turn),LEVEL+2.5*scale,z+1.2*scale*Math.sin(turn),scale,.95*scale,scale,rose);
    tube([[x,LEVEL,z],[x,LEVEL+1.7*scale,z]],[.18,.14],S.vermilion);
    return;
  }
  const p = new Soft(), white = W.petal, pink = mixc(W.petal,W.blush,.58);
  for (const s of [-1,1]) {
    const foot = V(s*.22,.02,s*.31);
    p.tube([foot,V(s*.22,.74,s*.31),V(s*.22-.15,1.52,s*.32)],[.055,.078,.1],()=>rose);
    for(const a of [-.6,0,.6]) p.tube([foot,foot.clone().add(V(.42,.04,a*.48))],[.048,.012],()=>rose);
  }
  p.ball(place(0,1.78,0,0,0,.15),1.23,.67,.62,white);
  p.tube([V(.46,1.95,0),V(.85,2.12,0),V(.94,2.55,0),V(1.24,2.8,0)],[.55,.46,.28,.31],()=>white,10);
  p.ball(place(1.32,2.81,0),.46,.42,.4,white);
  for(const s of [-1,1]) {
    p.ball(place(1.49,2.79,s*.2),.32,.32,.24,S.vermilion);
    p.ball(place(1.49,2.88,s*.423),.085,.089,.04,VIL.wire);
    for(let j=0;j<4;j++) p.ball(place(.99-j*.08,3.05-j*.085,s*.17,0,0,.18+j*.12),.47,.075,.093,white);
    const rise = open?.86:.08, span = open?1.32:.18;
    p.ball(place(-.17,1.98+rise*.32,s*(.4+span*.25),0,-s*rise*.58,.2),1.12,.42,.31+span*.28,pink);
    for(let j=0;j<9;j++) {
      const t = j/8, m = place(.45-1.49*t,1.89+rise*(.5+t*.62),s*(.56+span*(.47+t*.45)),s*(.19+span*.44),-s*rise,.36-rise*.66);
      p.ball(m,.8,.145,.165,mixc(white,rose,.22+.55*t));
    }
  }
  p.tube([V(1.61,2.77,0),V(2.07,2.68,0),V(2.54,2.44,0),V(2.96,2.02,0),V(3.06,1.79,0)],[.16,.137,.105,.069,.024],t=>t>.81?S.vermilion:VIL.wire,10);
  const bird = body(ctx,p); bird.position.set(x,LEVEL-.04,z); bird.rotation.y=-turn; bird.scale.setScalar(scale); group.add(bird);
}
