import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { thinPetalLight } from '../core/look.js';
import { plumShoots,plumBlossoms } from '../parts/plum.js';
import { Soft, V } from '../parts/soft.js';
import { growTrunk, growTwigs } from '../parts/trunk.js';
import { LeafCrowns } from '../parts/crown.js';
import { satoyamaLeaves, leafType } from '../parts/satoyama-leaves.js';
import { woodMesh, organBatch, plantAt, burr, chestnut, fallenFan, willowSwitch, tone, mix, tau, up } from '../parts/plant-organs.js';
import { habits } from './satoyama-trees.kinds.js';

const PLUM_BUDGET=100000;
export function foliageColour(C,kind,season,r) {
  const i=season==='spring'?0:season==='summer'?1:2;
  return tone(C.satoyama[kind][i],r.range(.86,1.12));
}
// The dense short shoots on ginkgo run up the leader between the larger ascending boughs.
// Without this layer the upper tree reads as a string of tufts rather than a tapered spire.
function leaderShoots(leaves,r,base,h,colour,n) {
  const phase=r()*tau;
  for(let i=0;i<n;i++) {
    const t=r()**1.25, a=r()*tau, lip=Math.min(1,Math.sqrt(t/.12));
    const radius=h*(.023+.224*(1-t)**.72)*lip*(.87+.09*Math.sin(5*a-8*t+phase)+.04*Math.sin(9*a+13*t));
    const rad=radius*r.range(.68,1), dx=Math.cos(a),dz=Math.sin(a), face=V(dx,r.range(-.55,.92),dz).normalize();
    const p=base.clone().add(V(rad*dx,h*(.32+.72*t)+h*.017*Math.sin(a*4+t*24),rad*dz)),len=r.range(.18,.28);
    leaves.card(p,V(dx,.38+t*.81,dz).normalize(),face,colour,r.range(.77,1.05),leafType.fan,len*.92,len,r()*tau,p.y-base.y,phase);
  }
}
function specimen(kind,params,ctx) {
  const r=rng(ctx.seed),u=ctx.unit, h=habits[kind].height*params.size*r.range(.96,1.04), form=habits[kind];
  const S=new Soft(), group=new THREE.Group(), C=ctx.look.albedo, palette=C.satoyama;
  const ground=(x,z)=>ctx.heightAt(x*u,z*u)/u, base=V(0,ground(0,0),0), bark=mix(C.barkBrown,C.barkPale,kind==='ginkgo'?.43:.14);
  S.root=base.y;
  const runs=kind==='ume'?[]:null, tips=growTrunk(S,r,base,h,1,form,t=>tone(bark,.78+.40*t),runs), shoots=[];
  const buds=growTwigs(S,r,tips,h,form,t=>tone(bark,.90+.40*t),shoots);
  if(runs)plumShoots(S,r,runs,h,t=>tone(bark,1.1+.3*t),shoots);
  group.add(woodMesh(S,ctx));
  const season=ctx.season, c=foliageColour(C,kind,season,r), living=season!=='winter';
  if(living && !(kind==='ume' && season==='spring')) {
    const leaves=new LeafCrowns(satoyamaLeaves());
    const foliage=rng(ctx.seed^0x4352), axial=kind==='ginkgo'?8000:0;
    leaves.addBoughs(foliage,tips,base,h,1,form,c,form.cards-axial,leafType[form.tile]);
    if(axial)leaderShoots(leaves,foliage,base,h,c,axial);
    group.add(leaves.mesh(ctx));
  }
  if(kind==='ginkgo' && !living) {
    // The crown footprint, not a disc with a hard rim: drifts overlap, exposing ground between them.
    const poses=[],banks=Array.from({length:9},(_,j)=>{const a=tau*j/9+r.jit(.2),d=h*r.range(.10,.21);return V(d*Math.cos(a),0,d*Math.sin(a))});
    for(let i=0;i<1400;i++) { const p=banks[i%banks.length], a=r()*tau, d=h*.12*Math.sqrt(r()),x=p.x+d*Math.cos(a),z=p.z+d*Math.sin(a);
      poses.push(plantAt(V(x,ground(x,z)+.011+r()*.025,z),up,r()*tau,r.range(.63,1.22)));
    }
    group.add(organBatch(ctx,fallenFan(palette.litter),poses,'扇叶落毯'));
  }
  if(kind==='ume' && season==='spring') {
    const {template,poses}=plumBlossoms(r,shoots,palette,params.rose>=.5,PLUM_BUDGET-S.triangles);
    const flowers=organBatch(ctx,template,poses,'贴枝梅花',base.y);thinPetalLight(flowers.material);group.add(flowers);
  }
  if(kind==='kuri' && (season==='summer'||season==='autumn')) {
    const hanging=[],fallen=[],nuts=[],ripe=season==='autumn';
    for(const [i,p] of buds.entries()) {if(i%3===2 || r()<.20)continue;
      const size=r.range(.85,1.24), yaw=r()*tau, x=p.x+r.jit(.8), z=p.z+r.jit(.8), nx=x+r.jit(.20),nz=z+r.jit(.20);
      if(!ripe || i%5===0) hanging.push(plantAt(p.clone().add(V(0,-.071*size,0)),up,yaw,size));
      else {fallen.push(plantAt(V(x,ground(x,z)+.069*size,z),up,yaw,size));
        nuts.push(plantAt(V(nx,ground(nx,nz)+.021*size,nz),up,yaw,size)); }
    }
    const husk=burr(palette,ripe); if(hanging.length)group.add(organBatch(ctx,husk,hanging,'枝上栗苞',base.y));
    if(fallen.length){ group.add(organBatch(ctx,husk,fallen,'落地栗苞'));
      group.add(organBatch(ctx,chestnut(palette),nuts,'散栗')); }
  }
  if(kind==='willow') {
    const sets=[[],[],[]];
    for(const [i,p] of buds.entries()) {const yaw=Math.atan2(p.z,p.x), radial=Math.hypot(p.x,p.z)/h;
      for(let j=0;j<3;j++) {const a=yaw+r.jit(1.14), reach=h*r.range(.065,.16);
        const drop=Math.min((p.y-base.y)*.86,h*r.range(.24,.52)*(.78+radial));
        sets[(i+j)%3].push(plantAt(p,up,-a,V(reach,drop,r.range(.78,1.4)))); }
    }
    for(const [i,poses] of sets.entries()) group.add(organBatch(ctx,willowSwitch(C,c,living,r),poses,'柳帘'+(i+1),base.y,true));
  }
  group.scale.setScalar(u);return group;
}
for(const [kind,name,budget] of [['ginkgo','ginkgo',41000],['ume','ume',PLUM_BUDGET],['kuri','kuri',105000],['willow','shidare-yanagi',110000]]) {
  defineAsset({name,label:habits[kind].label,params:{size:{label:'树龄尺度',min:.72,max:1.22,step:.02,value:1},
    ...(kind==='ume'?{rose:{label:'花色（0 白梅，1 红梅）',min:0,max:1,step:1,value:0}}:{})},budget:{triangles:budget},build:(p,ctx)=>specimen(kind,p,ctx)});
}
