// Two different crowns: cedar grows a mantle of hanging sprays around one leader;
// garden pine carries low, discontinuous clouds on elbows that turn back up towards the light.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { V } from '../parts/soft.js';
import { Evergreen, TAU, mix, tint, ray } from '../parts/evergreen.js';

function rootFlare(tree,r,foot,girth,n,col) {
  const turn=r()*TAU;
  for(let j=0;j<n;j++) {
    const a=turn+j*TAU/n+r.jit(.27), l=girth*r.range(2.6,4.0);
    tree.tube([foot.clone().add(ray(a,girth*.47,girth*1.4)),foot.clone().add(ray(a,girth*.96,girth*.41)),
      foot.clone().add(ray(a+.14,l*.67,girth*.07)),foot.clone().add(ray(a+r.jit(.28),l,-.18*girth))],
      [girth*.58,girth*.51,girth*.25,girth*.045],7,()=>col);
  }
}

defineAsset({ name:'sugi', label:'日本杉', params:{
  height:{label:'高（米）', min:6,max:18,step:.5,value:12}, wide:{label:'冠幅倍率',min:.72,max:1.3,step:.02,value:1}
}, budget:{triangles:14500}, build(params,ctx) {
  return growSugi(params,ctx).finish(ctx,'sugi',.014/params.height,.44);
}});

// The map can collect terminal shoots and stems without first making a renderable tree.
export function growSugi({height:h,wide},ctx,tr=new Evergreen()) {
  const r=rng(ctx.seed), C=ctx.look.albedo;
  const foot=V(0,ctx.heightAt(0,0)/ctx.unit,0), col=mix(C.sugiNeedle,C.sugiLight,r()), bark=C.sugiBark;
  tr.root=foot.y;
  const g=h*r.range(.017,.023), lean=ray(r()*TAU,r.range(.004,.014)*h,0);
  const leader=t=>foot.clone().addScaledVector(lean,t*t).add(V(0,t*h,0));
  const levels=[-.006,.018,.07,.22,.44,.66,.83,.97,1];
  tr.tube(levels.map(leader),[1.52,1.22,1,.91,.76,.53,.34,.10,.017].map(k=>k*g),12,i=>tint(bark,.81+.32*Math.max(0,levels[i])));
  rootFlare(tr,r,foot,g,5,bark);
  const bare=r.range(.20,.27), tiers=15, phase=r()*TAU, radius=h*wide*r.range(.137,.169);
  for(let row=0;row<tiers;row++) {
    const f=row/(tiers-1), level=bare+(.977-bare)*f, arms=Math.round(7-3*f), turn=phase+row*2.40+r.jit(.35);
    for(let j=0;j<arms;j++) {
      const t=level+r.jit(.012), a=turn+(j+r.jit(.16))*TAU/arms;
      const reach=radius*(.05+Math.pow(1-f,.83))*(row===0?.81:1)*r.range(.81,1.12);
      const at=leader(t), curve=r.jit(.20), droop=r.range(.09,.27)*(1-f);
      const stem=s=>at.clone().add(ray(a+curve*s,reach*s,reach*(.11*Math.sin(Math.PI*s)-droop*s*s)));
      tr.tube([at,stem(.4),stem(.77),stem(1)], [.21,.15,.082,.019].map(k=>g*k*(1-.65*f)),5,()=>bark);
      // Paired laterals form a gently sagging skirt, not a stack of complete discs. Each spray points
      // along its own terminal twig. Extend the outer, downward fringe beyond the woody stem.
      const pairs=Math.ceil(4+(1-f)*4), size=h*(.029+.017*(1-f)) * wide**.48;
      for(let k=0;k<pairs;k++) for(const sign of [-1,1]) {
        const s=(k+r.range(.12,.82))/pairs, root=stem(s), side=a+sign*r.range(.64,1.03)+curve*s;
        const len=reach*(.19+.27*Math.sin(Math.PI*s))*(1-.53*s)*r.range(.84,1.13);
        for(let n=0;n<4;n++) {
          const b=n/3, p=root.clone().add(ray(side,len*b,len*(.18*b-.49*b*b)));
          const az=side+r.jit(.55), fall=.18+.85*b-.55*f+r.jit(.32);
          const normal=ray(az,.69,.27+.82*(1-b)+r.jit(.12)).normalize();
          const l=size*(.67+.33*Math.sqrt(1-f))*r.range(.81,1.24);
          tr.spray(p,ray(az,r.range(.62,1.0),-fall),l,l*r.range(.48,.68),r.jit(.97),normal,col,.66+.30*s+.12*b);
        }
      }
    }
  }
  // Short ascending shoots fill the leader *between* the skirts, especially on the young upper
  // crown. Their spiral staggers the levels: sky shows at the fringe, not in slots through the trunk.
  for(let k=0;k<156;k++) {
    const f=(k+r())/156, t=bare+(.988-bare)*f, a=phase+k*2.40+r.jit(.29), root=leader(t);
    const reach=radius*(1-f)**.76*r.range(.27,.68), len=h*(.033+.019*f);
    for(let j=0;j<8;j++) {
      const s=(j+r())/8, p=root.clone().add(ray(a,reach*s,h*.023*s));
      const b=a+r.jit(.76), n=ray(b,.78,.58+r.jit(.16)).normalize();
      tr.spray(p,ray(b,.56+.41*s,.36+.57*f+r.jit(.4)),len*r.range(.82,1.18),len*r.range(.38,.61),r.jit(.9),n,col,.64+.26*s);
    }
  }
  // The last flush grows up, finishing the pointed top without a naked spike.
  for(let j=0;j<32;j++) { const a=r()*TAU,t=r.range(.947,.996), dir=ray(a,r.range(.11,.66),1);
    tr.spray(leader(t),dir,h*.027,h*.012,r.jit(.6),ray(a,.4,1).normalize(),col,1); }
  return tr;
}

// Each pad has a slightly flattened underside and a round shoulder. Several unequal pads join on
// one bough; their own light normals blend with that of the whole cloud, not the card's plane.
function pinePad(tree,r,at,axis,rx,ry,rz,density,col) {
  const fwd=ray(axis,1,0), side=ray(axis+Math.PI/2,1,0);
  for(let i=0;i<density;i++) {
    const y=r.range(-1,1), t=r()*TAU, rr=Math.sqrt(1-y*y), x=rr*Math.cos(t), z=rr*Math.sin(t), shell=.47+.53*Math.cbrt(r());
    const base=at.clone().addScaledVector(fwd,x*rx*shell).addScaledVector(side,z*rz*shell);
    base.y+=y*ry*(y<0?.62:1)*shell;
    const normal=fwd.clone().multiplyScalar(x*.85).addScaledVector(side,z*.91); normal.y=y+.29; normal.normalize();
    const shoot=ray(t+axis+r.jit(.66),r.range(.18,.70),r.range(.65,1.2));
    const len=rx*r.range(.26,.43), width=len*r.range(.89,1.35);
    tree.spray(base,shoot,len,width,r.jit(.96),normal,col,.73+.21*y+.09*shell);
  }
}

// Two habits of the black pine. 0: the garden-trained pine (the shapes below as first written). 1: a tall pine of a
// castle's grounds or a shore's wood (海岸林・城の黒松, 10–20 m): a long, gently wandering bole bare to about three fifths,
// then short limbs carrying flat, broken clouds, the crown broad and flat-topped (b5-scenetrees, for the trees that
// app/pilots/piecewise/trees.js drew as a pine grown tall; proportions [est], after that study's rule "a tall pine
// carries its crown higher on a barer trunk" and photos of Tsuruga castle's honmaru and Niigata's dune wood).
const PINE = {
  garden: { girth:[.046,.061], control:[[-.003,-.01,0],[.025,.10,.01],[.185,.30,.026],[.197,.41,.037],[.126,.55,.001],
    [.204,.68,-.029],[.162,.77,-.057],[.193,.86,-.042],[.162,.91,-.014]],
    arms:[[.29,3.04,.43,-.045,.155],[.42,.02,.49,-.047,.164],[.52,1.86,.33,.04,.132],[.63,3.50,.35,.055,.139],[.74,-.62,.29,.04,.124],[.81,1.29,.21,.045,.103]],
    top:[.194,.069,.15], crest:[.109,.118,.047,.114] },
  tall: { girth:[.016,.021], control:[[-.003,-.01,0],[.012,.10,.004],[.035,.26,.012],[.058,.42,.004],[.072,.56,-.012],
    [.064,.68,.008],[.082,.80,.016],[.074,.90,.004],[.066,.96,0]],
    arms:[[.58,.35,.30,.02,.15],[.65,2.45,.28,.03,.145],[.71,4.30,.26,.04,.14],[.78,1.30,.24,.04,.13],[.84,3.40,.20,.04,.12],[.90,5.30,.16,.04,.11]],
    top:[.17,.06,.14], crest:[.08,.11,.04,.1] },
};
defineAsset({ name:'matsu', label:'黑松（庭院造型／高大）', params:{
  height:{label:'高（米）',min:2.5,max:20,step:.25,value:4.75},
  red:{label:'树种（0 黑松，1 赤松）',min:0,max:1,step:1,value:0},
  wide:{label:'枝展倍率',min:.75,max:1.35,step:.05,value:1},
  tall:{label:'树形（0 庭院造型，1 城内・海岸的高松）',min:0,max:1,step:1,value:0}
},budget:{triangles:12000},build({height:h,wide,red,tall},ctx) {
  const r=rng(ctx.seed), tr=new Evergreen(), C=ctx.look.albedo, foot=V(0,ctx.heightAt(0,0)/ctx.unit,0); tr.root=foot.y;
  const F=tall>=.5?PINE.tall:PINE.garden;
  const col=mix(C.pineNeedle,C.pineLight,r()), base=C.pineChar, upper=red>=.5?C.pineRusset:tint(base,1.24);
  const turn=r()*TAU, g=h*r.range(...F.girth);
  const local=(forward,up,side)=>foot.clone().add(ray(turn,forward*h,up*h)).add(ray(turn+Math.PI/2,side*h,0));
  const spine=new THREE.CatmullRomCurve3(F.control.map(([x,y,z],i)=>local(x*wide+(i?r.jit(.016):0),y,z)));
  const barkAt=t=>mix(base,upper,Math.min(1,Math.max(0,(t-.12)*1.53)));
  const points=spine.getPoints(28);
  tr.tube(points,points.map((_,i)=>g*((1-i/29)**.69+.05+(i<3?.41*(1-i/3):0))),14,i=>barkAt(i/28));
  rootFlare(tr,r,foot,g,6,base);
  // Lower limbs are long and held level, with the first reaching back across the lean. Shorter limbs
  // above turn into the open windows, not into a radial ring of identical pom-poms.
  for(const [s,az,reach,dy,pad] of F.arms) {
    const at=spine.getPoint(s), a=turn+az+r.jit(.22), len=h*reach*wide*r.range(.91,1.10), lift=h*dy;
    const point=(a,t,y)=>at.clone().add(ray(a,len*t,y));
    const elbow=point(a+.14,.51,-h*.029), fork=point(a-.06,.82,lift), end=point(a,.96,lift+h*.055);
    const rad=g*(.72-.33*s), c=barkAt(s);
    const limb=new THREE.CatmullRomCurve3([at,point(a,.22,-h*.006),elbow,fork,end]).getPoints(12);
    tr.tube(limb,limb.map((_,i)=>rad*(1-.89*i/12)),9,()=>c);
    for(const sign of [-1,0,1]) {
      const origin=sign<0?elbow:fork, b=a+sign*r.range(.76,1.21);
      const tip=sign===0?end:origin.clone().add(ray(b,len*(sign<0?.44:.32),h*r.range(.050,.09)));
      if(sign) tr.tube([origin,origin.clone().lerp(tip,.58).add(V(0,-h*.024,0)),tip],[rad*.44,rad*.28,rad*.07],7,()=>c);
      const rx=h*pad*(sign?r.range(.63,.86):1)*wide**.5;
      pinePad(tr,r,tip,b,rx,rx*r.range(.28,.41),rx*r.range(.73,.96),sign?193:279,col);
    }
  }
  const top=spine.getPoint(1), [tx,ty,tz]=F.top, [cx,crx,cry,crz]=F.crest;
  pinePad(tr,r,top,turn,h*tx,h*ty,h*tz,389,col);
  pinePad(tr,r,spine.getPoint(.94).add(ray(turn+1.7,h*cx,0)),turn+1,h*crx,h*cry,h*crz,178,col);
  return tr.finish(ctx,'matsu',.025/h,.49);
}});
