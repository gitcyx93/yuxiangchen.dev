// A grid swept across a polyline, using the bisector at a corner so the two banks have no gaps.
// For a scene: makeStream({...STREAM,waterAt},ctx). Coordinates and callbacks in params are
// metres; ctx.heightAt stays in scene units. waterAt samples the centreline of a pre-cut bed;
// level sets a fixed elevation. Pass carved:true explicitly for a pre-cut bed with a fixed level.
// exclude(x,z) is signed metres: <0 reserves that part of a confluence for another water sheet.
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { bedAndSurface, WaterInstances, gravel, sat } from '../parts/water-bed.js';
import { putReeds } from '../parts/water-plants.js';

export function makeStream({points,width,depth,level,waterAt,carved=typeof waterAt==='function',exclude},ctx){
  const r=rng(ctx.seed),u=ctx.unit,h=(x,z)=>ctx.heightAt(x*u,z*u)/u,phase=r()*6.28;
  points=points.filter(([x,z],i)=>!i || x!==points[i-1][0] || z!==points[i-1][1]);
  if(points.length<2)throw new RangeError('溪流至少需要两个不同的点');
  const steps=[],stations=[0];
  for(let i=1;i<points.length;i++){
    const x=points[i][0]-points[i-1][0],z=points[i][1]-points[i-1][1],d=Math.hypot(x,z);
    steps.push([x/d,z/d]);stations.push(stations.at(-1)+d);
  }
  const joins=points.map((_,i)=>{const [ax,az]=steps[Math.max(0,i-1)],[bx,bz]=steps[Math.min(steps.length-1,i)],den=Math.max(.47,1+ax*bx+az*bz);return [-(az+bz)/den,(ax+bx)/den];});
  const length=stations.at(-1),fitted=carved;
  const rows=[0];for(let i=1;i<stations.length;i++){const a=stations[i-1],len=stations[i]-a,n=Math.ceil(len/.46);for(let j=1;j<=n;j++)rows.push(a+j*len/n);}
  const sample=(s,t)=>{
    const row=s*(rows.length-1),k=Math.min(rows.length-2,Math.floor(row)),chain=rows[k]+(rows[k+1]-rows[k])*(row-k);
    let i=0;while(i<steps.length-1 && stations[i+1]<chain)i++;
    const w=sat((chain-stations[i])/(stations[i+1]-stations[i])),[dx,dz]=steps[i],cx=points[i][0]+dx*(chain-stations[i]),cz=points[i][1]+dz*(chain-stations[i]);
    const half=width*.5*(fitted?1:1+.12*Math.sin(chain*.63+phase)+.06*Math.sin(chain*1.2)),radius=fitted?half+1.5:half+1.25,off=(t*2-1)*radius;
    const x=cx+off*(joins[i][0]*(1-w)+joins[i+1][0]*w),z=cz+off*(joins[i][1]*(1-w)+joins[i+1][1]*w);
    const y=level??waterAt?.(cx,cz)??(depth+.12+h(cx,cz)+.016*(length-chain)),q=Math.abs(off);
    const bed=fitted?h(x,z)+.036:q<half?y-depth*(1-Math.pow(q/half,2.25)):
      y+.14*Math.sin(Math.PI*sat((q-half)/.65))-(y-h(x,z))*(sat((q-half-.62)/.63));
    return {x,z,y,h:bed,s:chain,t:off,dx,dz,cut:exclude?.(x,z),wetLimit:fitted?100:half-q};
  };
  const group=bedAndSurface(ctx,r,rows.length-1,Math.max(20,Math.ceil((width+3)/.22)),sample,'stream',0),batch=new WaterInstances(ctx);
  for(let i=0;i<length*width*10;i++){const p=sample(r(),r.range(.10,.90));gravel(batch,ctx,r,p,r.range(.034,.175)*(1+.44*Math.sin(p.s*1.7+phase)));}
  for(let i=0;i<length*.53;i++){const s=r(),edge=r.pick([.22,.78]);for(let k=0;k<7;k++)putReeds(batch,ctx,r,sample(sat(s+r.jit(.85/length)),edge+r.jit(.069)));}
  batch.addTo(group);group.scale.setScalar(u);return group;
}
const course=[[-7.5,7.5],[-5.3,4.6],[-2.6,3.1],[-1.3,.6],[1.4,-.9],[3.8,-4.4],[7.1,-5.8]];
defineAsset({name:'stream',label:'山间溪流',params:{width:{label:'溪宽（米）',min:1.2,max:5.2,step:.2,value:2.6},depth:{label:'水深（米）',min:.2,max:1.3,step:.05,value:.57}},budget:{triangles:900000},build:(p,ctx)=>makeStream({...p,points:course},ctx)});
