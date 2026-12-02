// A stand of moso bamboo. Bare lower internodes, one leeward bend high up, then a crown of
// branchlets carrying terminal fans. Neither the leaf dimensions nor the powder ring scale with crown width.
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { Evergreen, TAU, mix, tint, ray } from '../parts/evergreen.js';
import { FAN_WIDTH, FAN_LENGTH, FAN_TILES } from '../parts/bamboo-leaves.js';

function fan(tree,r,at,az,slope,light,leaf) {
  const k=r.range(.95,1.055), dir=ray(az,1,slope);
  const mass=ray(az,.52+r.jit(.12),.86+.36*slope).normalize();
  const uv=tree.foliage.uv, start=uv.length, tile=(start/8)%FAN_TILES;
  tree.spray(at,dir,FAN_LENGTH*k,FAN_WIDTH*k,r.jit(1.03),mass,leaf,light);
  for(let i=start;i<uv.length;i+=2) uv[i]=(tile+uv[i])/FAN_TILES;
}

function leafOut(tr,r,axis,girth,h,nodes,start,leeward,stem,leaf) {
  // Eight real node sockets, with progressively more bifurcating shoots per node. Lower boughs
  // show the apices of individual sprays. Upper boughs interleave across the inter-culm windows.
  const sockets=nodes.filter(t=>t>=start), turn=r()*TAU;
  for(let j=0;j<8;j++) {
    const f=j/7, t=sockets[Math.round((sockets.length-1)*f**.88)], base=axis(t), a=turn+j*2.4+r.jit(.24);
    const tier=j<2?0:j<5?1:2;
    for(let arm=0;arm<2;arm++) {
      const sign=arm?-1:1, b=a+sign*r.range(.46,.87), len=h*r.range(.14,.215)*(arm?.82:1)*(.83+.28*Math.sin(f*Math.PI)-.27*f*f);
      // Upper branches share the arch's fall, but reach sideways too (not one brush at the very tip).
      const limb=s=>base.clone().add(ray(b+sign*.18*s,len*s,len*(.60*s-(.50+.27*f)*s*s)))
        .add(ray(leeward,len*.21*s*s*f,0));
      tr.tube([base,limb(.34),limb(.72),limb(1)],[.205,.144,.079,.020].map(v=>v*girth(t)),5,()=>stem);
      const laterals=4+tier-arm, bunches=[3,6,8][tier];
      for(let k=0;k<laterals;k++) {
        const s=(k+r.range(.28,.80))/laterals, at=limb(s), side=k%2?1:-1, c=b+side*r.range(.58,1.11);
        const reach=len*(.22+.28*Math.sin(Math.PI*s))*r.range(.86,1.16)+.13;
        const end=at.clone().add(ray(c,reach,reach*(.18-.39*s-.22*f+r.jit(.16))));
        tr.tube([at,end],[.0052*(1-.32*f),.0011],3,()=>stem);
        for(let n=0;n<bunches;n++) {
          const u=(n+.72)/bunches, origin=at.clone().lerp(end,u), spread=n===bunches-1?0:(n%2?1:-1)*r.range(.36,.94);
          fan(tr,r,origin,c+spread+r.jit(.27),r.range(-.18,.34)-.46*u-.23*f,.78+.13*s+.08*u,leaf);
        }
      }
    }
  }
  for(let i=0;i<4;i++) fan(tr,r,axis(.979+.006*i),leeward+r.jit(.74),r.range(-.72,-.31),.96,leaf);
}

defineAsset({ name:'bamboo-grove', label:'孟宗竹丛', params:{
  count:{label:'竹竿数',min:4,max:22,step:1,value:15}, height:{label:'成竹高度（米）',min:4,max:11,step:.5,value:7.5},
  spread:{label:'根盘半径（米）',min:.8,max:4,step:.1,value:2.1}
},budget:{triangles:82000},build({count,height,spread},ctx) {
  const r=rng(ctx.seed), tr=new Evergreen(), C=ctx.look.albedo, phase=r()*TAU, leeward=2.76+r.jit(.27), u=ctx.unit;
  const num=Math.round(count), ageOffset=Math.floor(r()*5);
  for(let i=0;i<num;i++) {
    const yaw=phase+i*2.39996+r.jit(.21), rad=spread*Math.sqrt((i+.48+r.jit(.30))/num);
    const foot=ray(yaw,rad,0); foot.y=ctx.heightAt(foot.x*u,foot.z*u)/u; tr.root=foot.y;
    const h=height*(i%7===3?r.range(.66,.81):r.range(.88,1.065)), radius=h*r.range(.0079,.0117);
    // Interleave ages, rather than relying on a small stand happening to draw any yellow culms.
    const age=((i*3+ageOffset)%5+r.range(.06,.9))/5, stem=mix(C.culmJade,C.culmStraw,age**2.4);
    const bloom=mix(stem,C.culmBloom,.20+.71*(1-age)**.70), ridge=tint(stem,.73), leaf=mix(C.groveLeaf,C.groveLight,r());
    const heading=leeward+r.jit(.29), hinge=r.range(.55,.65), angle=r.range(2.05,2.37), lean=r.range(.025,.066);
    const L=h/(hinge+(1-hinge)/angle); // the arch reaches the specified height when its tangent goes horizontal
    const axis=t=>{
      const arc=Math.max(0,(t-hinge)/(1-hinge))*angle, R=L*(1-hinge)/angle;
      const p=foot.clone().add(ray(yaw,h*lean*t,L*Math.min(hinge,t)+R*Math.sin(arc)));
      return p.add(ray(heading,R*(1-Math.cos(arc)),0));
    };
    const rings=[axis(-.004)], radii=[radius*1.07], tones=[tint(stem,.78)], nodes=[];
    const girth=t=>radius*(.025+.975*Math.max(0,1-t**1.48)**.76);
    for(let t=.021;t<.986;) {
      nodes.push(t); const rr=girth(t), lip=rr/L;
      // Clean green internode → pale powder BELOW the lip → darker swollen rim → green again.
      for(const [dy,scale,col] of [[-.55,1,stem],[-.31,1.015,bloom],[-.095,1.035,bloom],[.06,1.155,ridge],[.24,.992,stem]]) {
        rings.push(axis(t+dy*lip)); radii.push(rr*scale); tones.push(col);
      }
      t+=r.range(.047,.059)*(.62+.49*Math.sin(Math.PI*t));
    }
    rings.push(axis(1)); radii.push(radius*.023); tones.push(stem); tr.tube(rings,radii,8,k=>tones[k]);
    leafOut(tr,r,axis,girth,h,nodes,r.range(.46,.51)*h/L,heading,stem,leaf);
  }
  return tr.finish(ctx,'bamboo',.084/height,.20);
}});
