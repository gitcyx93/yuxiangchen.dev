// Plum blooms on last year's slender extensions and short side spurs, not just the terminal buds.
import { Soft,V } from './soft.js';
import { tone,plantAt,tau } from './plant-organs.js';

export function plumShoots(S,r,runs,h,bark,segments) {
  for(const run of runs) for(let i=1;i<run.length;i++) {
    const a=run[i-1],b=run[i], root=a.clone().lerp(b,r.range(.30,.86));
    const radial=Math.atan2(root.z,root.x),yaw=radial+(i%2?1:-1)*r.range(.42,1.65);
    const d=V(Math.cos(yaw),r.range(.35,1.9),Math.sin(yaw)).normalize(),len=h*r.range(.094,.186);
    const mid=root.clone().addScaledVector(d,len*.57), top=mid.clone().addScaledVector(d,len*.40);top.y+=len*.13;
    const side=root.clone().lerp(mid,.72),spur=side.clone().add(V(Math.cos(yaw+1.25)*len*.38,len*.32,Math.sin(yaw+1.25)*len*.38));
    S.tube([root,mid,top],[.011,.007,.002],bark,4);S.tube([side,spur],[.006,.002],bark,3);
    segments.push([root,mid],[mid,top],[side,spur]);
  }
}

// Five rounded lobes with a slight cup and a small, separate pollen disk. No oversized solid centre.
function flower(petal,pollen) {
  const S=new Soft(), ny=V(0,1,0);
  for(let j=0;j<5;j++){
    const a=j*tau/5, point=(r,w,y)=>V(Math.cos(a)*r-Math.sin(a)*w,y,Math.sin(a)*r+Math.cos(a)*w);
    const foot=point(.075,0,.02), rim=[[.37,-.30,.10],[.70,-.405,.17],[.96,-.27,.25],[1.03,0,.26],[.96,.27,.24],[.70,.405,.18],[.37,.30,.10]].map(t=>point(...t));
    for(let i=1;i<rim.length;i++) for(const v of [foot,rim[i],rim[i-1]])S.put(v,ny,v===foot?tone(petal,.88):petal);
    for(const v of [point(0,0,.16),point(.17,.12,.14),point(.17,-.12,.14)]) S.put(v,ny,pollen);
  }return S;
}
export function plumBlossoms(r,segments,palette,red,maxTris) {
  const template=flower(red?palette.plumRose:palette.plumWhite,palette.pollen), poses=[];
  const total=segments.reduce((s,[a,b])=>s+a.distanceTo(b),0);
  // Use arc-length spacing rather than overpopulating the shortest spurs. Respect the existing tree budget.
  const step=Math.max(.043,total/(Math.floor(maxTris/template.triangles)-1));let next=r()*step;
  for(const [a,b] of segments) {
    const len=a.distanceTo(b), stem=b.clone().sub(a).normalize(),side=V(stem.z,0,-stem.x).normalize(),other=stem.clone().cross(side);
    let angle=r()*tau;
    for(;next<len;next+=step,angle+=2.40){
      const dir=side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(other,Math.sin(angle));dir.y+=.28;dir.normalize();
      const p=a.clone().lerp(b,next/len).addScaledVector(dir,.018);
      poses.push(plantAt(p,dir,r()*tau,r.range(.037,.055)));
    }
    next-=len;
  }
  return {template,poses};
}
