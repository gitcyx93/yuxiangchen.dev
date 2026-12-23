import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { paddyWaterMaterial } from '../core/look.js';
import { at,tone,mixc } from '../parts/pieces.js';
import { Joinery,F,gable } from '../parts/joinery.js';
import { minkaParts } from '../parts/minka.js';

const axisX=3.26, radius=1.59;
function wheel(ctx,r,level,rpm) {
  const J=new Joinery(ctx),C=J.C,n=24,step=2*Math.PI/n, rim=1.48;
  const wood=()=>tone(mixc(C.wood,C.woodGrey,r.range(.18,.7)),r.range(.82,1.12));
  for(let i=0;i<n;i++) {const a=step*i, ca=Math.cos(a),sa=Math.sin(a);
    for(const x of [-.285,.285]) {
      J.box(at(F,x,rim*ca,rim*sa,0,a),.10,.15,2*rim*Math.tan(step/2)+.018,wood());
      if(i%3===0)J.box(at(F,x,ca*.81,sa*.81,0,a),.095,1.42,.124,wood());
      J.part('round',at(F,x*1.19,rim*ca,rim*sa,0,0,Math.PI/2),.067,.025,.067,C.slate);
    }
    J.box(at(F,0,1.48*ca,1.48*sa,0,a+.22),.72,.22,.044,wood()); // paddles, not a solid drum
  }
  J.part('round',at(F,0,0,0,0,0,Math.PI/2),.47,.86,.47,C.wood);
  J.part('round',at(F,0,0,0,0,0,Math.PI/2),.16,2.04,.16,C.slate);
  const g=J.finish();g.name='水轮';g.position.set(axisX,level+radius-.09,0);
  const phase=r()*step;
  // Scene graph matrix update precedes the shadow and colour passes. An absolute clock
  // avoids double-stepping for the second camera or when the viewer pauses off screen.
  g.updateMatrix=function(){this.rotation.x=phase+ctx.wind.time.value*rpm*(Math.PI/30);THREE.Group.prototype.updateMatrix.call(this);};
  return g;
}
function waterStrip(ctx,sections) {
  const pos=[],idx=[];
  sections.forEach(([x,y,z,w],i)=>{pos.push(x-w/2,y,z,x+w/2,y,z);if(i){const k=i*2;idx.push(k-2,k,k-1,k-1,k,k+1);}});
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  const m=new THREE.Mesh(g,paddyWaterMaterial(ctx));m.receiveShadow=true;return m;
}
// A short stone-lined tailrace for a standalone mill. Omit it where the actual creek provides the water.
function tailrace(J,r,y) {
  const rows=[];
  for(let k=0;k<=20;k++) {const z=-6+k*.59,x=axisX+.56*Math.sin(z*.35),w=1.65+.32*Math.cos(z*.8);rows.push([x,y,z,w]);
    for(const s of [-1,1]) {const m=at(F,x+s*w*.53,y-.12+r.jit(.04),z,r.jit(.28),r.jit(.12),r.jit(.14));
      J.part('oval',m,r.range(.37,.67),r.range(.44,.59),r.range(.65,.9),tone(mixc(J.C.stone,J.C.moss,.16*r()),r.range(.72,1.12)));}
  }return waterStrip(J.ctx,rows);
}
defineAsset({name:'watermill',label:'溪边水车房',params:{rpm:{label:'水轮转速（转／分）',min:0,max:8,step:.5,value:3},waterline:{label:'水面相对屋基（米）',min:-.8,max:.3,step:.05,value:.12},race:{label:'附带石砌尾水沟',min:0,max:1,step:1,value:1}},budget:{triangles:22000},build({rpm,waterline:y,race},ctx){
  const J=new Joinery(ctx),C=J.C,r=rng(ctx.seed),K=minkaParts(C),a=2.45,b=1.99,h=2.57,rise=1.35;
  K.foundation(J.cut,F,a,b,r,.28);K.walls(J,F,a,b,h,r,(s,i)=>s===0?(i===1?'door':{kind:'wall',window:true}):'boards',{ken:1.62,low:1.05});
  for(const s of [-1,1])gable(J,at(F,s*a,0,0,s*Math.PI/2),b,h+.12,rise,r);
  K.rafters(J,F,a+.42,b+.53,h+.13,rise,b,r);K.tiledRoof(J,F,a+.42,b+.53,h+.13,rise,r,{color:C.tileWarm});
  const top=y+2*radius+.06,water=[];
  // Raised wooden headrace, from the upstream bank to the crown of the overshot wheel.
  for(const z of [-4.84,-2.64,-1.05]){
    for(const s of [-1,1])J.box(at(F,axisX+s*.47,(top-.17)/2,z),.115,top-.17,.12,C.wood);
    J.box(at(F,axisX,top-.17,z),1.18,.15,.13,C.woodGrey);
  }
  for(const s of [-1,1])J.box(at(F,axisX+s*.41,top+.10,-2.93,0,.018),.08,.24,4.8,tone(C.wood,.93));
  J.box(at(F,axisX,top-.04,-2.93,0,.018),.83,.09,4.8,C.thatchOld);
  water.push(waterStrip(ctx,[[axisX,top+.068,-5.32,.74],[axisX,top-.015,-.54,.74],[axisX,top-.08,-.44,.70],[axisX,top-.22,-.39,.64]]));
  // Bearing pedestal on the far bank leaves both faces and the underside of the wheel open.
  const axle=y+radius-.09;
  for(const z of [-.52,.52])J.line(F,[axisX+.83,y-.27,z],[axisX+.83,axle+.04,z*.19],.18,.18,C.woodGrey);
  J.box(at(F,axisX+.84,axle-.04,0),.3,.24,.4,C.wood);
  if(race>=.5)water.push(tailrace(J,r,y));
  const mill=J.finish();mill.add(wheel(ctx,r,y,rpm),...water);
  // The wheel face is +z, the door +x; the main light can rake the paddles, not just the gable.
  mill.rotation.y=-Math.PI/2;
  const root=new THREE.Group();root.add(mill);root.scale.setScalar(ctx.unit);return root;
}});
