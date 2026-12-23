// A level irrigation pond (ため池). Pass the plan in metres; ground may already have its basin cut.
// makePond({...POND,waterAt},ctx) uses the cut basin in ctx.heightAt; waterAt samples only
// the centre. level is a fixed water height; with carved:true it dresses an existing basin.
// Otherwise it grows its own banks. Coordinates and heights in params are local metres.
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { bedAndSurface, WaterInstances, gravel, sat } from '../parts/water-bed.js';
import { putReeds, putLily } from '../parts/water-plants.js';
const TAU=2*Math.PI;
export const pondExtent=1.18; // also the confluence seam: running water stops at the lake's patch
export function makePond({x=0,z=0,rx,rz,turn=0,depth,level,waterAt,carved=typeof waterAt==='function',lilies=1},ctx){
  const r=rng(ctx.seed),u=ctx.unit, ct=Math.cos(turn),st=Math.sin(turn),h=(x,z)=>ctx.heightAt(x*u,z*u)/u;
  const fitted=carved,y=level??waterAt?.(x,z)??(h(x,z)+depth+.07),phase=r()*TAU;
  const sample=(s,t)=>{
    const a=s*TAU,rho=t*pondExtent, wobble=fitted?1:1+.046*Math.sin(3*a+phase)+.027*Math.sin(7*a-phase);
    const X=Math.cos(a)*rx*rho*wobble,Z=Math.sin(a)*rz*rho*wobble,px=x+ct*X-st*Z,pz=z+st*X+ct*Z;
    let bed=h(px,pz)+.035;
    if(!fitted){const d=depth*(1-Math.pow(Math.min(1,rho),2.8))+.032*Math.sin(px*1.6+phase)*Math.sin(pz)*sat(3*(1-rho));
      bed=rho<=1?y-d:y+.15*Math.sin(Math.PI*sat((rho-1)/.13))-(y-h(px,pz))*sat((rho-1.095)/.085);}
    return {x:px,z:pz,y,h:bed,s:px-x,t:pz-z,dx:1,dz:0,wetLimit:fitted?100:(1-rho)*Math.min(rx,rz)};
  };
  const group=bedAndSurface(ctx,r,Math.max(72,Math.ceil(Math.max(rx,rz)*TAU/.55)),Math.max(22,Math.ceil(Math.max(rx,rz)/.37)),sample,'pond',y),batch=new WaterInstances(ctx);
  const area=Math.PI*rx*rz;
  for(let i=0;i<Math.min(1450,area*2.6);i++) {const p=sample(r(),r.range(.69,1.12)/pondExtent);gravel(batch,ctx,r,p,r.range(.025,.14));}
  // Patches, not confetti on the whole mirror: preserve a broad lane of open water between them.
  for(let k=0;k<Math.ceil((rx+rz)*.55);k++){
    const a=r();for(let j=0;j<22;j++){const p=sample(a+r.jit(.026),r.range(.88,1.07)/pondExtent);putReeds(batch,ctx,r,p);}
  }
  if(lilies && ctx.season!=='winter'){
    const count=Math.min(1650,Math.round(area*(ctx.season==='summer'?4.3:ctx.season==='spring'?1.85:1.36)*lilies));
    const colonies=Array.from({length:Math.max(4,Math.ceil((rx+rz)/2.8))},()=>[r(),r.range(.46,.86),r.range(.018,.056)]);
    for(let i=0;i<count;i++){const [a,d,spread]=r.pick(colonies),q=r()*TAU,rr=Math.sqrt(r());
      putLily(batch,ctx,r,sample(a+Math.cos(q)*rr*spread,(d+Math.sin(q)*rr*.16)/pondExtent),r()<(ctx.season==='summer'?.19:ctx.season==='spring'?.045:.008));}
  }
  batch.addTo(group);group.scale.setScalar(u);return group;
}
defineAsset({name:'irrigation-pond',label:'蓄水池塘',params:{rx:{label:'长半径（米）',min:3,max:20,step:.5,value:9},rz:{label:'短半径（米）',min:2,max:15,step:.5,value:5.8},turn:{label:'转角（弧度）',min:-3.14,max:3.14,step:.05,value:.24},depth:{label:'水深（米）',min:.4,max:2.4,step:.1,value:1.35},lilies:{label:'睡莲密度',min:0,max:1,step:.1,value:1}},budget:{triangles:380000},build:makePond});
