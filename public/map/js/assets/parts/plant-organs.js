// Reused specimens: model a single corolla, burr, fallen fan, or willow switch in metres;
// keep the repetition in instance matrices instead of baking all those triangles again.
import * as THREE from 'three';
import { Soft, V, place } from './soft.js';
import { assetMaterial, organMaterials, boughDepth } from '../core/look.js';

export const tau=2*Math.PI, up=V(0,1,0), tone=(c,k)=>c.map(v=>v*k);
export const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export function woodMesh(part,ctx) {
  const m=new THREE.Mesh(part.geometry(),assetMaterial(ctx,{albedo:true,bark:true,sway:'bough'}));
  m.customDepthMaterial=boughDepth(ctx); m.material.addEventListener('dispose',()=>m.customDepthMaterial.dispose());
  m.castShadow=m.receiveShadow=true; return m;
}
// Turn a specimen around its own centre, then point its local up axis toward the viewer-facing surface.
export function plantAt(p,dir,spin,scale=1) {
  const q=new THREE.Quaternion().setFromUnitVectors(up,dir).multiply(new THREE.Quaternion().setFromAxisAngle(up,spin));
  return new THREE.Matrix4().compose(p,q,typeof scale==='number'?V(scale,scale,scale):scale);
}
export function organBatch(ctx,part,poses,name,rootY=null,pendant=false) {
  if(!poses.length) return null;
  const {surface,depth}=rootY===null ? {surface:assetMaterial(ctx,{albedo:true,side:THREE.DoubleSide,snowHold:.38})} : organMaterials(ctx,rootY,pendant);
  surface.userData.contactCaster=false;
  const m=new THREE.InstancedMesh(part.geometry(),surface,poses.length);
  poses.forEach((p,i)=>m.setMatrixAt(i,p)); m.name=name; m.castShadow=m.receiveShadow=true;
  if(depth) m.customDepthMaterial=depth; return m;
}
function face(S,a,b,c,col) {
  const n=b.clone().sub(a).cross(c.clone().sub(a)).normalize(); if(n.y<0) {n.negate(); [b,c]=[c,b];}
  for(const p of [a,b,c]) S.put(p,n,col);
}
// Five open round petals on plum, deep overlapping shell on camellia, joined funnel on azalea.
export function corolla(kind,C,pigment) {
  const S=new Soft(), cup=kind==='椿', funnel=kind==='杜鹃', layers=cup?2:1;
  for(let k=0;k<layers;k++) for(let j=0;j<5;j++) {
    const angle=tau*j/5+k*.56, size=k?.72:1, dir=V(Math.cos(angle),0,Math.sin(angle)), right=V(-dir.z,0,dir.x);
    const rings=[[.06,.045,.01],[.45,.31,cup?.24:funnel?.35:.13],[.82,funnel?.53:.48,cup?.60:funnel?.52:.20],[1,.25,cup?.79:funnel?.50:.22]];
    let last;
    for(const [d,w,h] of rings) {
      const row=[-1,0,1].map(i=>dir.clone().multiplyScalar((d-.08*Math.abs(i))*size).addScaledVector(right,i*w*size).addScaledVector(up,(h+.1*i*i)*size+.07*k));
      if(last) for(let s=0;s<2;s++) {
        const col=funnel&&d<.6?C.throat:tone(pigment,.76+.21*d+.08*k);
        face(S,last[s],row[s],row[s+1],col);face(S,last[s],row[s+1],last[s+1],col);
      } last=row;
    }
  }
  S.ball(place(0,cup?.39:.23,0),cup?.25:.16,cup?.20:.11,cup?.25:.16,C.pollen);
  return S;
}
export function burr(C,ripe) {
  const S=new Soft(), c=ripe?C.husk:C.burr;
  // Three valves peel back when the burr dries. Their pale inner lips frame the emptied cavity.
  const sector=tau/3;
  function skin(v,a,y) {
    const spread=ripe?Math.max(0,y+.23):0, tilt=.89*spread, h=Math.sqrt(1-y*y);
    const mid=(v+.5)*sector, yaw=mid+(a-.5)*sector*(1-.20*spread);
    const n=V(h*Math.cos(yaw),y,h*Math.sin(yaw));
    const p=n.clone().multiplyScalar(.061).add(V(.028*tilt*Math.cos(mid),-.017*tilt,.028*tilt*Math.sin(mid)));
    return {n,p};
  }
  for(let v=0;v<3;v++)for(let j=0;j<6;j++)for(let k=0;k<7;k++) {
    const verts=[[j,k],[j+1,k],[j+1,k+1],[j,k+1]].map(([a,b])=>skin(v,a/6,b/7*2-1));
    for(const i of [0,2,1,0,3,2]) S.put(verts[i].p,verts[i].n,c);
    if(ripe && j===0 && k>=3){const [a,b]=[verts[0],verts[3]];for(const q of [a,b,b,a,b,a].map((q,i)=>i===2||i>=4?{...q,p:q.p.clone().multiplyScalar(.83)}:q)) S.put(q.p,q.n,C.litter);}
  }
  for(let i=0;i<225;i++) {
    const y=(i+.5)/225*2-1, a=(i*2.39996)%tau,{p:base,n}=skin(Math.floor(a/sector),a/sector%1,y);
    const s=V(n.z,0,-n.x).normalize(), t=s.clone().cross(n), tip=base.clone().addScaledVector(n,.014+.019*Math.sin(i*3.19)**2).addScaledVector(s,.006);
    const p=[0,1,2].map(j=>base.clone().addScaledVector(s,.0048*Math.cos(tau*j/3)).addScaledVector(t,.0048*Math.sin(tau*j/3)));
    for(let j=0;j<3;j++) for(const q of [p[j],p[(j+1)%3],tip]) S.put(q,n,tone(c,q===tip?1.22:.76));
  } return S;
}
export function chestnut(C) {
  const S=new Soft();
  S.ball(place(0,0,0),.041,.031,.034,C.chestnut);
  for(let i=0;i<S.pos.length;i+=3){const y=S.pos[i+1]/.031,k=1-.30*y;S.pos[i]*=k;S.pos[i+2]*=k;
    S.pos[i+1]=Math.max(-.021,S.pos[i+1])+.016*Math.max(0,y)**4;
    if(y<-.54) for(let j=0;j<3;j++)S.col[i+j]=C.husk[j]*1.22;
  }return S;
}
export function fallenFan(c) {
  const S=new Soft(), root=V(0,.005,0); let prev;
  for(let i=0;i<=12;i++) {const a=(i/12-.5)*1.82, radius=.133*(1-.20*Math.exp(-a*a/.013));
    const rim=V(Math.sin(a)*radius,.009+.012*Math.abs(a),.043+Math.cos(a)*radius);
    if(prev) face(S,root,prev,rim,tone(c,.91+.09*(i%2))); prev=rim;
  }
  S.tube([root,V(.006,0,-.046)],[.003,.0015],()=>c,3); return S;
}
export function willowSwitch(C,c,leafy,r) {
  const S=new Soft(); let prev=V(0,0,0);
  for(let i=1;i<=16;i++) {
    const u=i/16,p=V(.72*Math.sin(2.0*u)+.10*Math.sin(6*u),-.95*u*u-.10*u,.12*Math.sin(4*u));
    // Template is one metre deep; stretched vertically at the socket.
    S.tube([prev,p],[.012-.008*(i-1)/16,.012-.008*u],()=>C.woodPale,4);
    if(leafy) for(const sign of [-1,1]) {
      const yaw=i*.83+sign*1.2, outward=V(Math.cos(yaw),-.78,Math.sin(yaw)).normalize();
      const foot=prev.clone().lerp(p,sign>0?.28:.87), end=foot.clone().addScaledVector(outward,.25);
      end.y=foot.y-.047; // after vertical stretch the bladed leaf still reads as narrow and hanging
      const side=V(-outward.z,0,outward.x).normalize().multiplyScalar(.025), mid=foot.clone().lerp(end,.5); mid.y+=.016;
      const l=mid.clone().add(side), rr=mid.clone().sub(side), col=tone(c,r.range(.80,1.12));
      face(S,foot,l,mid,col); face(S,foot,mid,rr,col);face(S,l,end,mid,col);face(S,mid,end,rr,col);
    } prev=p;
  } return S;
}
