// Four clipped planes over a short ridge. The ribs on a reroofed minka run DOWN
// the falls (parallel on one plane, cut diagonally at a hip), never around the roof.
import * as THREE from 'three';
import { at, mixc, tone } from './pieces.js';

export function hipRoof(J,M,r,{a,b,eave,rise,inset,base,shrine=false}) {
  const C=J.C, P=J.cut;
  // A sheathed thatch roof has a thick cut edge; a shrine has a thin lifted timber cornice.
  const lip=shrine?.19:.35, hipLift=shrine?.31:.025;
  function upper(end,s,u,t,flute=0) {
    const run=end?a-inset*t:b*(1-t), x=end?s*run:u, z=end?u:s*run;
    const lift=hipLift*Math.pow(Math.abs(x)/a,4)*Math.pow(Math.abs(z)/b,2);
    return new THREE.Vector3(x,eave+rise*(shrine?t-.19*Math.sin(t*Math.PI):t+.045*Math.sin(t*Math.PI))+lift+flute,z).applyMatrix4(M);
  }
  const local = v => v.clone().applyMatrix4(M);
  // Keep the winding towards the sky irrespective of which hip plane this is.
  function top(v,w,x,c,reverse) { if(reverse) P.tri(v,x,w,c); else P.tri(v,w,x,c); }
  for(const end of [false,true]) for(const s of [-1,1]) {
    const span=end?b:a, fall=end?b:inset, cols=Math.ceil(2*span/(shrine?.47:.74));
    const maxT=u=>Math.min(1,Math.max(0,(span-Math.abs(u))/fall));
    const rev=end?s===1:s===-1;
    for(let i=0;i<cols;i++) {
      const start=-span+2*span*i/cols, pitch=2*span/cols;
      const c=tone(mixc(base,C.woodGrey,shrine?r.range(0,.06):r.range(0,.12)),r.range(.89,1.1));
      // Real corrugation (6 waves per sheet), not stripes painted on a flat triangle.
      const steps=shrine?2:24, depth=shrine?.006:r.range(.011,.016);
      for(let k=0;k<steps;k++) {
        const u=start+k*pitch/steps, v=start+(k+1)*pitch/steps;
        const flute=j=>depth*Math.cos(j*(shrine?Math.PI:Math.PI/2));
        const levels=[0,.32,.66,1];
        for(let j=0;j<3;j++) {
          const pt=(x,n,l)=>upper(end,s,x,Math.min(l,maxT(x)),flute(n));
          const q=pt(u,k,levels[j]), w=pt(v,k+1,levels[j]), e=pt(v,k+1,levels[j+1]), d=pt(u,k,levels[j+1]);
          const tint=tone(c,j===0?.96:j===1?1.02:1);
          if(maxT(v)>levels[j])top(q,w,e,tint,rev);
          if(maxT(u)>levels[j])top(q,e,d,tint,rev);
        }
      }
      const u=start,v=start+pitch,A=upper(end,s,u,0),B=upper(end,s,v,0);
      const D=A.clone(),E=B.clone(); D.y-=lip; E.y-=lip;
      const straw=tone(shrine?C.wood:C.thatchCut,r.range(.72,1.1));
      top(A,D,E,straw,rev); top(A,E,B,straw,rev);
    }
  }
  // Folded flashings hide cut ends at the four hips. Follow the bell of the roof in segments.
  const localRoof=(x,z,t)=>[x,eave+rise*(shrine?t-.19*Math.sin(t*Math.PI):t+.045*Math.sin(t*Math.PI))+hipLift*(Math.abs(x)/a)**4*(Math.abs(z)/b)**2+.035,z];
  for(const sx of [-1,1])for(const sz of [-1,1])for(let k=0;k<6;k++){
    const pt=t=>localRoof(sx*(a-inset*t),sz*b*(1-t),t);
    J.line(M,pt(k/6),pt((k+1)/6),shrine?.15:.105,shrine?.13:.085,tone(base,1.16));
  }
  J.box(at(M,0,eave+rise+.075,0),2*(a-inset)+.2,.16,shrine?.4:.25,tone(base,.89));
  if(shrine) for(const s of [-1,1]) J.box(at(M,s*(a-inset+.02),eave+rise+.16,0,0,0,s*.12),.22,.29,.44,tone(base,1.08));
  // Shadowed soffit closes the underside for a view up from the street.
  const corners=[[-a,-b],[a,-b],[a,b],[-a,b]].map(([x,z])=>local(new THREE.Vector3(x,eave-lip+.015,z)));
  P.tri(corners[0],corners[1],corners[2],tone(C.wood,.75)); P.tri(corners[0],corners[2],corners[3],tone(C.wood,.8));
}
