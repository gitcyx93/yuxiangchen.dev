import * as THREE from 'three';
import { defineAsset, buildAsset } from '../core/registry.js';
import { mixc, tone } from '../parts/pieces.js';
import { waterfront, LEVEL, W, H, VIL, S, TAU, relief } from '../parts/sights-water.js';
import { ibis, swanFlock, tub, TUBS } from '../parts/water-actors.js';
import { pier, launch, redBridge, lookout } from '../parts/water-works.js';

function visitor(b,x,y,z,turn,outfit=2,pose=0) {
  const p = buildAsset('person',{outfit,pose},{...b.ctx,unit:1,seed:Math.floor(b.r()*1000)}).object;
  p.position.set(x,y,z); p.rotation.y=turn; b.group.add(p);
}

// On the map the actual beach supplies both sand and surf. The stage needs its own section.
function itoi(b,map) {
  const {ctx,group,r,far,oval,stones,grass} = b;
  const crest = x=>map ? .002*x*x+.18*Math.sin(x*.52) : 1.12*Math.sin(x*.23)+.5*Math.sin(x*.47);
  const jade = mixc(S.copper,W.pad,.21);
  // The beach crowns at the dry shingle, then runs back into the terrain, not a vertical lip.
  const beach = (x,z) => {
    if(map) return LEVEL+.055*Math.max(0,crest(x)-z);
    const d=z-crest(x), k=Math.hypot(x/26,d/12), roll=Math.max(0,(k-.64)/.36);
    const h=LEVEL+Math.min(.78,Math.max(0,-d*.17));
    return h-(h+(far?0:.85))*roll*roll;
  };
  const rim = (a,k) => {
    const x=26*k*Math.cos(a), z=12*k*Math.sin(a);
    return [x,z+crest(x)];
  };
  const grade = (a,x,z) => {
    const d=z-crest(x);
    if(d>2) return mixc(mixc(W.ice,W.body,.36),S.sign,Math.min(1,(d-2)/7));
    if(d>0) return mixc(W.wet,W.ice,d*.32);
    return mixc(W.wet,W.shingle,Math.min(1,-d/5));
  };
  if(!map) {
    const rows = Array.from({length:36},(_,j)=>{
      const k=(j+.01)/36;
      return [k,a=>beach(...rim(a,k)),grade];
    });
    rows.push([1,-.85,grade]); relief(group,ctx,104,rim,rows,'浅水');
  }
  for(const [x,z,w] of [[-21,-3,3.6],[21,-4,3.1],[-8,-1,2.3],[6,-.3,2.5],[1,-4,2.1],[-13,-6.3,2.7],[15,1.3,2.3]]) {
    oval(x,beach(x,z),z,w,Math.min(1.45,w*.62),w*.73,Math.abs(x)>10?H.lane:jade,x);
  }
  if(far) return;
  for(let i=0;i<840;i++) {
    const x=r.jit(22.4), d=r.range(-5.7,1.6)*(1-.00099*x*x), z=crest(x)+d;
    const w=r.range(.17,.85)*(1+.24*Math.sin(x*.6)), wet=d>-.9;
    const c=i%22===0?tone(jade,r.range(.52,1.65)):tone(r.pick([W.shingle,S.stone,VIL.graniteDark,S.stonePale,H.tile]),r.range(.65,1.2)*(wet?.51:1));
    oval(x,beach(x,z),z,w,w*r.range(.37,.67),w*r.range(.54,.94),tone(c,.71),r()*TAU,r.jit(.31));
  }
  for(let i=0;i<170;i++) {
    const x=r.jit(21), d=1.96+.43*Math.sin(x*.41)+r.jit(.41);
    oval(x,beach(x,d+crest(x))+.025,d+crest(x),r.range(.19,.82),.055,r.range(.09,.28),tone(W.petal,r.range(.78,1.2)),-.24*Math.cos(x*.33));
  }
  for(const x of [-17,-13,12,17]) {
    stones(x,-5,13,1.9,1.6,beach(x,-5));
    for(let i=0;i<19;i++) {
      const gx=x+r.jit(2), gz=-6+r.jit(.8);
      oval(gx,beach(gx,gz),gz,.53,r.range(.39,1.2),.5,grass);
    }
  }
  visitor(b,-5,beach(-5,-3),-3,.35,2,1); visitor(b,-3.7,beach(-3.7,-2.9),-2.9,2.5,3,1);
}

function hyoko(b, map) {
  const {pool,ctx,group,far,reeds,lilies,stones,knoll,wake} = b;
  const edge = pool(25,15,{bend:1.34,clear:true,hue:[S.sign[0]*.64,S.copperShade[1],S.copper[2]]});
  knoll(-13,-9,6,3,.89); knoll(17,6,4.7,2,.83);
  if(far) return;
  for(const [a,n] of [[.16,12],[.47,24],[1.75,13],[2.21,9],[2.51,19],[3.3,20],[3.85,13],[4.16,19],[4.94,16],[5.66,19]]) {
    const [x,z]=edge(a,.93); reeds(x,z,n,2.14); stones(x,z,9,1.87,1.18);
    lilies(...edge(a,.76),25,2);
  }
  for(const a of [.35,.51,2.36,2.58,3.96,4.21]) {
    const [x,z]=edge(a,.88);
    b.oval(x,.42,z,4.4,.52,1.4,b.moss,Math.PI/2-a);
    for(let i=0;i<5;i++) {
      const [u,v]=edge(a+.026*(i-2),.86);
      if(i%2===0) reeds(u,v,1,.43); wake(u,v,.91,.65,1.2,2.51,.13,W.ice);
    }
  }
  // Low, broken streaks of sky pick out the open channels between the two reed beds.
  for(const [x,z] of [[-11,1],[-6,-5],[10,4],[14,-4],[-2,7]]) {
    for(let j=0;j<4;j++) {
      const w=b.r.range(.48,2.6);
      b.oval(x+b.r.jit(2.3),LEVEL+.035,z+b.r.jit(.77),w,.031,b.r.range(.065,.13),tone(W.ice,b.r.range(.46,.81)),-.29);
    }
  }
  if(!map && ['autumn','winter'].includes(ctx.season)) group.add(swanFlock(ctx,new THREE.Group()));
}

function toki(b) {
  const {pool,far,knoll,box,tube,stones,reeds,wake} = b;
  pool(23,15.8,{z:2}); knoll(-11,-6,8,5,1.2); knoll(14,2,6.4,4.2,.81);
  // A high, open flight pen. The low front stays clear of the birds and their bills.
  const foot = (a,h) => [25.5*Math.cos(a),h,18*Math.sin(a)];
  for(let i=0;i<=8;i++) {
    const a = -.14-(Math.PI-.28)*i/8, [x,,z]=foot(a,0), h=9-5*Math.sin(a);
    box(x,.75,z,1.36,1.5,1.36,H.block); box(x,h/2,z,.51,h,.51,H.tileLit);
    if(i) {
      const prev = a+(Math.PI-.28)/8;
      for(const k of far?[1]:[.13,.55,1]) tube([foot(a,k*h),foot(prev,k*(9-5*Math.sin(prev)))],[.19,.19],H.block,4);
      if(!far) for(let j=1;j<8;j++) {
        const t=j/8, p=foot(a,0), q=foot(prev,0), base=p.map((v,i)=>v*(1-t)+q[i]*t);
        tube([base,[base[0],h*(1-t)+(9-5*Math.sin(prev))*t,base[2]]],[.054,.054],H.glassSky,3);
      }
    }
  }
  // A bowed front truss and radial stays keep the mesh clear of the pink flight feathers.
  const arch=Array.from({length:17},(_,i)=>[25.25*(1-i/8),9.7+7*Math.sin(Math.PI*i/16),-2.5]);
  tube(arch,arch.map(()=>.28),H.block,5);
  if(!far) for(let i=1;i<16;i++) {
    const a=-.14-(Math.PI-.28)*i/16;
    tube([arch[i],foot(a,9-5*Math.sin(a))],[.088,.088],H.glassSky,4);
  }
  ibis(b,-6.7,4.5,3.55,.39,true); ibis(b,7.5,-2.1,2.42,2.45,false);
  if(far) return;
  for(const [x,z] of [[-19,7],[-17,-3],[-7,-10],[4,-10],[16,-6],[15,8],[-9,13]]) { reeds(x,z,17,2); stones(x,z,18,2.2,1.8); }
  wake(-6.7,4.5,3.5,1.72,.1,2.9,.16); wake(7.5,-2.1,2.5,1.4,.42,2.1,.15);
}

function spring(b) {
  const {pool,far,r,oval,tube,wake,stones,lilies,reeds,box} = b;
  const edge=pool(19,12.5,{eye:[3.8,1.7],hue:mixc(W.body,S.copperShade,.42),bend:1.22});
  box(-11,.51,9.3,9,.62,2.55,H.woodOld);
  if(far) return;
  for(let i=0;i<31;i++) box(-15.35+i*.29,.86,9.3,.277,.12,2.7,tone(S.woodAged,r.range(.71,1.17)));
  for(const x of [-15,-12,-9,-7]) for(const z of [8.15,10.45]) box(x,.52,z,.21,1.04,.21,H.woodDeep);
  for(const [a,n,s] of [[.1,37,2.8],[.79,14,1.9],[1.14,9,1.3],[2.84,26,1.4],[3.4,17,2.7],[4.19,26,2.8],[4.84,10,1.9],[5.63,19,1.7]]) {
    const [x,z]=edge(a,.96); stones(x,z,n,2.2,s,LEVEL,true); reeds(x,z,10); lilies(...edge(a,.73),32,1.75);
  }
  for(let i=0;i<27;i++) {
    const x=3.8+r.jit(.94), z=1.7+r.jit(.75), d=r.range(.05,.24);
    oval(x,LEVEL+.03,z,d,d*.46,d,W.ice);
  }
  for(const [radius,start,end] of [[1,.3,4],[1.33,4.4,6.7],[1.96,-1.3,1.47],[2.48,1.25,3.69],[3.54,3.5,5.2]]) wake(3.8,1.7,radius,radius*.9,start,end,.115,W.ice);
  for(let i=0;i<19;i++) {
    const x=-4+r.jit(1.64), z=6.2+r.jit(.78);
    tube([[x,.39,z],[x+.36,.42,z+.65],[x+.45,.45,z+1.13]],[.046,.095,.012],W.pad);
  }
}

function cove(b,map) {
  const {ctx,group,pool,far,knoll,stones,wake} = b;
  if(!map) pool(31,22,{hue:mixc(W.body,S.copper,.35),bank:W.shingle});
  knoll(-21,-9,7,5.4,2.7); knoll(23,-7,5,3,1.9);
  pier(b,-4,2.85,-7.7,22,4.4,map?6.18:.24);
  b.oval(-26,LEVEL,-7,3.7,1.7,3.6,VIL.rock);
  b.oval(27.9,LEVEL,2,4.2,2.8,3.3,VIL.rock);
  b.oval(-22,LEVEL,13,3.7,2.5,3.3,VIL.rock);
  if(far) return;
  for(const [x,z,s] of TUBS) {
    if(!map) group.add(tub({...ctx,unit:1},x,z,s));
    for(const [k,a,d] of [[.54,-.87,1.53],[.6,.52,1.95],[.69,1.14,2.2],[.56,2.54,4.72]]) wake(x,z,k*s,.86*k*s,a,d,.24,W.ice);
  }
  for(const [x,z] of [[-22,12],[-25,-7],[22,-9],[26,2],[-15,-13]]) stones(x,z,29,2.65,3.7,LEVEL,true);
  visitor(b,-10,2.85,-7.7,-1.1);
}

function cruise(b,map) {
  const {pool,far,stones,reeds} = b;
  if(!map) pool(22,11.7,{hue:mixc(W.body,S.sign,.29),bank:W.shingle,bend:.63});
  pier(b,0,1.34,7.82,17,3.26); launch(b);
  if(far) return;
  if(!map) for(const [x,z] of [[-15,-6],[15,-6],[18,3],[-17,4]]) { stones(x,z,29,2.39,2.16); reeds(x,z,11); }
  visitor(b,3.33,1.34,7.15,.34); visitor(b,7.62,1.8,-1.44,-1,1);
}

function islands(b,map) {
  const {pool,knoll,far,stones,group,ctx,wake} = b;
  if(!map) pool(23.2,12,{hue:mixc(S.copper,W.body,.66),bank:W.shingle});
  knoll(-12,0,8.24,6.5,3.14); knoll(11.7,-.5,6.8,5.2,3.1);
  redBridge(b);
  if(far) return;
  for(const [x,z] of [[-13,5.86],[-7,4.82],[-18,-2],[10,4.2],[16,2.8],[6.55,-3]]) stones(x,z,24,1.83,2.24,LEVEL,true);
  for(const [x,z,w] of [[-12,0,8.6],[11.7,-.5,7.4]]) wake(x,z,w,w*.81,.57,2.73,.21,W.ice);
  group.add(tub({...ctx,unit:1},.21,6.4,3.72)); wake(.21,6.4,2.06,1.64,.22,2.53);
  visitor(b,-2.4,4.54,.17,-.27);
}

function cape(b,map) {
  const {knoll,pool,far,stones,grass,oval,r} = b;
  if(!map) pool(11.5,5.5,{z:3.5,bank:W.shingle});
  knoll(0,-2.74,10.8,6.2,3.84);
  lookout(b);
  if(far) return;
  for(const [x,z] of [[-7,3.46],[-10,1.47],[7,2.72],[10,.6],[-4,4.33]]) stones(x,z,16,1.5,2.2);
  for(const x of [-6,6]) for(let j=0;j<21;j++) oval(x+r.jit(1.23),3.89,-2+r.jit(1.39),1,r.range(.71,2),1,grass);
  visitor(b,-.6,4.39,3.26,-1.26); visitor(b,.52,4.39,3.06,-1.72);
}

const WATER_SCENES = {
  ogi:['小木盆舟',cove], aga_cruise:['阿贺野川游船',cruise], yajima_kyojima:['矢岛·经岛',islands], kamomegahana:['鸥鼻展望台',cape],
  itoi:['翡翠海岸',itoi], hyoko:['瓢湖',hyoko], toki:['朱鹮森林公园',toki], ryugakubo:['龙之洼',spring],
};
for (const [id,[label,lay]] of Object.entries(WATER_SCENES)) {
  defineAsset({ name:'water-'+id, label, inputs:['map','far'], budget:{triangles:120000}, build({map,far},ctx) {
    const b=waterfront(ctx,far); lay(b,map); return b.finish();
  }});
}
