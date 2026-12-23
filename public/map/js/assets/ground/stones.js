// Registered stage samples below; scenes pass their actual metre coordinates to the same builders.
// heightAt and waterAt return scene units. Points/width/height and the generated geometry are metres.
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { StoneBatch } from '../parts/stone.js';
const tau=Math.PI*2, clamp=t=>Math.min(1,Math.max(0,t));
const ground=(ctx,x,z)=>ctx.heightAt(x*ctx.unit,z*ctx.unit)/ctx.unit;
const slider=(label,min,max,step,value)=>({label,min,max,step,value});
function pathOf(points,closed=false) {
  const pts=closed?[...points,points[0]]:points, legs=[];let length=0;
  for(let i=1;i<pts.length;i++){const [x,z]=pts[i-1],dx=pts[i][0]-x,dz=pts[i][1]-z,l=Math.hypot(dx,dz);
    if(l>1e-6){legs.push({x,z,dx:dx/l,dz:dz/l,l,start:length});length+=l;}}
  if(!legs.length)throw new RangeError('石列至少需要两个不同的位置');
  return {length,legs,at(t,offset=0){const d=clamp(t/length)*length,k=legs.find(k=>k.start+k.l>=d)??legs.at(-1),s=d-k.start;
    return {x:k.x+s*k.dx-k.dz*offset,z:k.z+s*k.dz+k.dx*offset,yaw:-Math.atan2(k.dz,k.dx)};}};
}

export function fieldStones(ctx,{count=9,spread=2.2,size=.55,moss=.68,center=[0,0]}={}) {
  const r=rng(ctx.seed), B=new StoneBatch(ctx,r), anchors=[];
  for(let i=0;i<count;i++) {
    const primary=i%4===0,a=r()*tau,dist=spread*Math.sqrt(r()),host=anchors.at(-1);
    const s=size*(primary?r.range(1.65,2.45):r.range(.34,1.08));
    const x=primary?center[0]+Math.cos(a)*dist*.78:host.x+Math.cos(a)*(host.s*.48+s*.47+dist*.26);
    const z=primary?center[1]+Math.sin(a)*dist*.78:host.z+Math.sin(a)*(host.s*.44+s*.4+dist*.27);
    if(primary)anchors.push({x,z,s});
    const h=s*r.range(.65,1.04);
    B.add('crag',x,ground(ctx,x,z)+h*.08,z,s,h,s*r.range(.62,.98),r()*tau,{moss:moss*r.range(.72,1.12),tilt:r.jit(.20),roll:r.jit(.23)});
  }return B.finish();
}

export function riverStones(ctx,{points,width=2.6,spacing=.27}={}) {
  const r=rng(ctx.seed),B=new StoneBatch(ctx,r),path=pathOf(points),phase=r()*tau;
  const rows=Math.max(1,Math.ceil(path.length/spacing));
  for(let j=0;j<rows;j++) {
    const s=(j+.5)*path.length/rows, bar=Math.sin(s*.54+phase)+.48*Math.sin(s*1.18+phase);
    const lanes=Math.ceil(width*1.65/spacing);
    for(let k=0;k<lanes;k++) {
      const lateral=((k+.5+r.jit(.36))/lanes-.5)*width*1.65;
      const ridge=Math.exp(-((lateral/width-.46*Math.tanh(bar))**2)/.082);
      if(r()>.18+.77*ridge)continue;
      const {x,z,yaw}=path.at(s+r.jit(.37)*spacing,lateral),wet=clamp(1.24-1.5*Math.abs(lateral)/width);
      const w=spacing*r.range(.30,1.19)*(r()<.10?1.47:1),h=w*r.range(.38,.70);
      B.add('cobble',x,ground(ctx,x,z)+h*.19,z,w,h,w*r.range(.59,.98),yaw+r.jit(1.12),{moss:(1-wet)*r.range(.05,.37),wet,tilt:r.jit(.17)});
    }
  }return B.finish();
}

// Bottom follows the toe of the bank. A positive batter steps left of the directed line into the soil.
// Independent joints in each course, continuous wavy bed joints and small pinning stones, no mortar.
export function stoneWall(ctx,{points,closed=false,height=1.22,depth=.70,batter=.18}={}) {
  const r=rng(ctx.seed),B=new StoneBatch(ctx,r), path=pathOf(points,closed), rows=Math.max(1,Math.round(height/.44));
  const phases=Array.from({length:rows+1},()=>r()*tau);
  const bed=(s,j)=>height*(j/rows)+(j===0||j===rows?0:(.17*Math.sin(s*2.3+phases[j])+.15*Math.sin(s*1.09+phases[j]))*height/rows);
  for(const leg of path.legs){
    // Reserve pockets for large founding/tie stones first. Two broken courses terminate
    // against one face; smaller stones cannot accidentally run straight through it.
    const anchors=[];
    if(rows>=2)for(let t=r.range(.65,1.45);t<leg.l-1.6;){const w=r.range(.92,1.46),j=Math.floor(r()*(rows-1));
      anchors.push({t,w,j});t+=w+r.range(1.12,2.30);}
    for(let j=0;j<rows;j++){
    let t=0;
    while(t<leg.l-.001){const anchor=anchors.find(a=>(a.j===j||a.j+1===j)&&a.t+a.w>t+.001);
      const meets=anchor&&Math.abs(t-anchor.t)<.001, limit=anchor&&!meets?anchor.t:leg.l;
      if(meets&&j!==anchor.j){t+=anchor.w;continue;}
      let w=meets?anchor.w:Math.min(limit-t,r.range(.47,1.20)*(1.13-.18*j/rows));
      if(!meets&&limit-t-w<.29)w=limit-t;
      const s=leg.start+t+w*.5,foot=path.at(s),seat=ground(ctx,foot.x,foot.z),lo=bed(s,j),hi=bed(s,j+(meets?2:1));
      const ends=[-.44,.44].map(k=>ground(ctx,foot.x+leg.dx*w*k,foot.z+leg.dz*w*k));
      const slope=Math.atan2(ends[1]-ends[0],w*.88);
      const p=path.at(s,batter*(hi+lo)*.5),h=hi-lo+.095+(j===0?.09:0);
      B.add('block',p.x,seat+(hi+lo)*.5-(j===0?.035:0),p.z,w*1.055,h,depth*r.range(.94,1.12),p.yaw+r.jit(.08),{moss:r.range(.18,.53)+(j===rows-1?.23:0),tilt:r.jit(.075),roll:slope+r.jit(.13)});
      if(j>0&&w>.55){const pin=path.at(s-w*.44,batter*lo-depth*.37);
        B.add('crag',pin.x,seat+lo+.008,pin.z,w*r.range(.22,.37),r.range(.12,.22),depth*.40,p.yaw+r.jit(.30),{moss:.32,roll:r.jit(.26)});}
      t+=w;
    }
    }
  }return B.finish();
}

// A walking rhythm, not a dotted line. Set waterAt for stones across the shallows:
// the crown stays dry, the body reaches the bed even when the ground is submerged.
export function steppingStones(ctx,{points,spacing=.79,width=.73,waterAt}={}) {
  const r=rng(ctx.seed),B=new StoneBatch(ctx,r),path=pathOf(points),n=Math.max(1,Math.round(path.length/spacing));
  for(let i=0;i<n;i++){const p=path.at((i+.5)*path.length/n+r.jit(.055)*spacing,(i%2?1:-1)*.13*width+r.jit(.06));
    const y=ground(ctx,p.x,p.z),wl=waterAt?.(p.x*ctx.unit,p.z*ctx.unit),surface=wl==null?y:Math.max(y,wl/ctx.unit);
    const h=surface-y+r.range(.21,.32),top=surface+r.range(.09,.15);
    B.add('slab',p.x,top-h*.5,p.z,Math.min(spacing*.86,width*r.range(.74,1.15)),h,width*r.range(.84,1.19),p.yaw+r.jit(.43),{moss:r.range(.23,.56),wet:wl==null?0:.19});
  }return B.finish();
}

export function stoneStairs(ctx,{points,width=1.6,tread=.39,rise=0,landingHalf=width*.52}={}) {
  const r=rng(ctx.seed),B=new StoneBatch(ctx,r),path=pathOf(points),first=points[0],base=ground(ctx,...first);
  const topAt=(s)=>{const p=path.at(s);const groundY=ground(ctx,p.x,p.z);return (rise>0?Math.max(groundY,base+rise*s/path.length):groundY)+.09;};
  const landing=Math.min(landingHalf,...path.legs.map(k=>k.l*.28));
  for(let j=0;j<path.legs.length;j++) {const leg=path.legs[j],start=leg.start+(j>0?landing:0),end=leg.start+leg.l-(j<path.legs.length-1?landing:0);
    const n=Math.max(1,Math.round((end-start)/tread)),run=(end-start)/n;
    for(let i=0;i<n;i++){
      const s=start+(i+.5)*run,p=path.at(s,r.jit(.022)),top=topAt(s+.35*run), floor=ground(ctx,p.x,p.z);
      const h=Math.max(.24,top-floor+.14),w=width*r.range(.96,1.06);
      // A preview or garden staircase built proud of level ground has masonry under the tread.
      if(h>.44)B.add('block',p.x,top-.20-(h-.20)*.5,p.z,run*1.18,h-.20,w*.94,p.yaw,{moss:.59});
      const slabH=Math.min(h,.44);
      B.add('slab',p.x,top-slabH*.5,p.z,run+r.range(.075,.14),slabH,w,p.yaw+r.jit(.027),{moss:r.range(.19,.48),tilt:r.jit(.026),roll:r.jit(.018)});
    }
    if(j<path.legs.length-1){const s=leg.start+leg.l,p=path.at(s),h=Math.max(.31,topAt(s)-ground(ctx,p.x,p.z)+.13);
      B.add('slab',p.x,topAt(s)-h*.5,p.z,2*landing+.18,h,width*1.10,p.yaw,{moss:.39});}
  }return B.finish();
}

defineAsset({name:'stones',label:'山坡苔石',params:{count:slider('数量',1,40,1,9),spread:slider('散开（米）',.5,6,.1,2.2),size:slider('大小（米）',.1,1.8,.05,.60),moss:slider('苔',0,1,.05,.76)},budget:{triangles:20000},build:(p,c)=>fieldStones(c,p)});
const sampleLine=l=>[[-l*.48,l*.22],[-l*.12,l*.02],[l*.12,l*.03],[l*.48,-l*.22]];
defineAsset({name:'river-stones',label:'河原卵石滩',params:{length:slider('河段（米）',2,16,.5,6),width:slider('河床宽（米）',1,5,.1,2.2),spacing:slider('石距（米）',.21,.5,.01,.28)},budget:{triangles:610000},build:({length,...p},c)=>riverStones(c,{...p,points:sampleLine(length)})});
defineAsset({name:'stone-wall',label:'野面砌石垣',params:{length:slider('长度（米）',2,16,.5,6),height:slider('高度（米）',.45,2.4,.05,1.20),depth:slider('厚度（米）',.4,1,.05,.70)},budget:{triangles:47000},build:({length,...p},c)=>stoneWall(c,{...p,points:[[length*.50,-.50],[-length*.18,-.50],[-length*.50,.8]]})});
defineAsset({name:'stepping-stones',label:'跨水与院中踏石',params:{length:slider('步道长（米）',2,12,.5,5.5),width:slider('石宽（米）',.4,1.2,.05,.72)},budget:{triangles:2200},build:({length,...p},c)=>steppingStones(c,{...p,points:sampleLine(length)})});
defineAsset({name:'stone-stairs',label:'参道石阶',params:{length:slider('长度（米）',2,12,.5,5.4),width:slider('梯宽（米）',1,2.5,.1,1.6),rise:slider('上升（米）',0,2.5,.1,1.35)},budget:{triangles:7600},build:({length,...p},c)=>stoneStairs(c,{...p,points:[[0,length/2],[0,-length/2]]})});
