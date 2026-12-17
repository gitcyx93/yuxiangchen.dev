// All broadleaves use the same bark, branch sockets and card material. The kind chooses
// the branching habit, the sweep around each bough, and what grows on it this season.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial, boughDepth } from '../core/look.js';
import { Soft, V, place } from '../parts/soft.js';
import { growTrunk, growTwigs } from '../parts/trunk.js';
import { LeafCrowns, FULL_CROWN } from '../parts/crown.js';
import { treeForms, broadleafSpecies } from './trees.kinds.js';

const tone = (c, k) => c.map(v => v*k), mixc = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
const BUDGET = 80000;
export function crownFor(leaves, r, C, tips, base, h, wide, season, form, cards) {
  if (season === 'winter' && !form.evergreen) return;
  if (form.palette) {
    const pair = C.broadleaf[form.palette][season], colour = mixc(...pair,r());
    const ripening = form.fruit && season === 'autumn'; // thinning foliage reveals this year's crop
    // Keep individual leaves small on a mature specimen: surface to cover grows with height squared.
    const full = FULL_CROWN * Math.max(1,(h/(form.fullAt ?? form.height))**2);
    leaves.addBoughs(r,tips,base,h,wide,form,colour,Math.min(cards,Math.floor(full*(ripening ? .61 : 1))),
      (season === 'spring' && form.bloom) || form.tile,ripening ? pair : null);
  } else {
    const baseColour = mixc(C.crown,C.crownSun,r());
    const col = season === 'autumn' ? mixc(baseColour,C.crownAutumn,.5+.5*r()) : season === 'spring' ? mixc(baseColour,C.crownSun,.45) : baseColour;
    const centre = tips.reduce((p,t)=>p.add(t.position),V(0,0,0)).divideScalar(tips.length);
    leaves.add(r,tips,centre,h*form.crown*wide,base.y,col,Math.min(FULL_CROWN,cards));
  }
}
export function woodFor(wood,r,base,h,wide,form,colour) {
  wood.root=base.y;
  const bark=t=>tone(colour,.8+.5*t), tips=growTrunk(wood,r,base,h,wide,form,bark);
  const buds=form.shape ? growTwigs(wood,r,tips,h,form,bark) : [];
  return {tips,buds};
}
export function roundTree(wood, leaves, r, C, x, y, z, h, wide, season='summer', form=treeForms.broad, barkColor=C.barkBrown, cards=FULL_CROWN) {
  const base=V(x,y,z), {tips}=woodFor(wood,r,base,h,wide,form,barkColor);
  if (leaves) crownFor(leaves,r,C,tips,base,h,wide,season,form,cards);
  return tips;
}

// Hang one squat ripe fruit just below a real twig, with a pedicel and four sepals.
// The unpicked winter fruit are a subset of the autumn positions (same seed).
export function fruitFor(fruit,r,tree,C,winter) {
  fruit.root=tree.base.y;
  for (const [i,bud] of tree.buds.entries()) {
    const keep=r(), size=r.range(.060,.086), stem=r.range(.043,.078), a=r()*Math.PI*2, shade=r.range(.81,1.07);
    if (i%3===1 || keep>.67 || (winter && i%4===0)) continue;
    const cap=bud.clone().add(V(.017*Math.cos(a),-stem,.017*Math.sin(a)));
    fruit.tube([bud,cap],[.008,.005],()=>C.calyx,4);
    fruit.ball(place(cap.x,cap.y-size*.74,cap.z,a),size,size*.80,size,tone(C.persimmon,shade));
    for(let j=0;j<4;j++) {
      const dir=V(Math.cos(a+j*Math.PI/2),-.39,Math.sin(a+j*Math.PI/2)).normalize();
      fruit.leaf(cap,V(0,1,0),dir,size*.76,size*.41,C.calyx);
    }
  }
}

defineAsset({ name: 'tree-round', label: '乡村阔叶树', params: {
    species: { label: '树种（0 圆冠，1 柿，2 鸡爪槭，3 染井吉野樱，4 榉，5 常绿栎）', min: 0, max: 5, step: 1, value: 0 },
    upright: { label: '改用高瘦榉（0 否，1 是）', min: 0, max: 1, step: 1, value: 0 },
    barkPale: { label: '树皮灰白度', min: 0, max: 1, step: .1, value: 0 },
    height: { label: '高（米，0 随树种）', min: 0, max: 16, step: .5, value: 0 }, wide: { label: '冠宽', min: .7, max: 1.4, step: .05, value: 1 },
    count: { label: '棵数', min: 1, max: 9, step: 1, value: 1 }, spread: { label: '散开（米）', min: 0, max: 20, step: .5, value: 6 } },
  budget: { triangles: BUDGET },
  build({ height,wide,count,spread,upright,barkPale,species },ctx) {
    const r=rng(ctx.seed), wood=new Soft(), fruit=new Soft(), leaves=new LeafCrowns(), u=ctx.unit, C=ctx.look.albedo;
    const form=upright ? treeForms.upright : treeForms[broadleafSpecies[Math.round(species)]], trees=[];
    const tint=mixc(C.barkBrown,C.barkPale,barkPale), n=Math.round(count);
    for (let i=0;i<n;i++) {
      const a=r()*Math.PI*2, d=n>1 ? Math.sqrt(r())*spread : 0, x=Math.cos(a)*d,z=Math.sin(a)*d;
      const base=V(x,ctx.heightAt(x*u,z*u)/u,z), h=(height || form.height)*r.range(.8,1.15), w=wide*r.range(.9,1.1);
      trees.push({ base,h,w,...woodFor(wood,r,base,h,w,form,tint) });
    }
    if (form.fruit && ['autumn','winter'].includes(ctx.season)) for (const tree of trees) fruitFor(fruit,r,tree,C.broadleaf,ctx.season==='winter');
    const cards=Math.floor((BUDGET-wood.triangles-fruit.triangles)/(2*n));
    for (const t of trees) crownFor(leaves,r,C,t.tips,t.base,t.h,t.w,ctx.season,form,cards);
    function mesh(part,options) {
      const m=new THREE.Mesh(part.geometry(),assetMaterial(ctx,{albedo:true,sway:'bough',roughness:.95,...options}));
      m.customDepthMaterial=boughDepth(ctx);
      m.material.addEventListener('dispose',()=>m.customDepthMaterial.dispose());
      m.castShadow=m.receiveShadow=true; return m;
    }
    const m=mesh(wood,{bark:true}), crown=leaves.mesh(ctx); if(crown) m.add(crown);
    if(fruit.triangles) { const f=mesh(fruit); f.name='柿果'; m.add(f); }
    m.scale.setScalar(u); return m;
  } });
