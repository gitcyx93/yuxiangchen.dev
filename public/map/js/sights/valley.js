import * as THREE from 'three';
import { makeContext, rng } from '../assets/core/context.js';
import { valleyModel, valleys } from '../assets/scenes/sights-valley.js';
import { yagiWood } from '../assets/ground/valley-yagi.js';
import { MAP_GAIN } from '../scenes/standalone-look.js';
import { TERRAIN_INSET } from '../terrain-surface.js';
import { pathNearest, pathPoint, rectangleDistance, scenicPlan } from '../scenic-terrain.js';

// Sample the actual verge once, before the close form is grown. A fresh map
// prepares its own terrain plan and cannot inherit the previous map's heights.
const verges=new WeakMap();
export function hoshiApproach(plan,ground,parent,pathMat) {
  const r=rng(83), roots=[], route=plan.roads[0];
  // End the path at the rail, not up the steep bank behind the lookout.
  const deck=plan.pads.find(p=>p.id==='viewpoint');
  const start=pathNearest(route,deck.x,deck.z).t;
  const vertices=[], indices=[], width=8, n=Math.ceil((1-start)*route.length/.009);
  for(let i=0;i<=n;i++) {
    const t=start+(1-start)*i/n;
    for(let j=0;j<=width;j++) {
      const {x,z}=pathPoint(route,t,(j/width-.5)*route.width);
      vertices.push(x,ground(x,z)+.005,z);
      const k=i*(width+1)+j;
      if(i&&j) indices.push(k-width-2,k-width-1,k-1,k-1,k-width-1,k);
    }
    if(t<.62) for(const side of [-1,1]) {
      const {x,z}=pathPoint(route,t,side*(route.width*.5+r.range(.002,.023)));
      if(plan.pads.some(p=>rectangleDistance(p,x,z)<.003)) continue;
      roots.push([100*x,100*ground(x,z)-.08,100*z]);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setIndex(indices); g.computeVertexNormals();
  parent.add(new THREE.Mesh(g,pathMat));
  verges.set(plan,roots);
}

function fieldsOf(id) {
  if(id!=='hoshi') return;
  const plan=scenicPlan(id);
  return plan?.fields.map(f=>{
    const y=(f.y-TERRAIN_INSET+.010)*100;
    return {x:f.x*100,z:f.z*100,y,points:f.points.map(([x,z])=>[100*x,100*z,y-.52])};
  });
}

export const valleyPlaces = Object.fromEntries(Object.entries(valleys).map(([id,[,,yard]])=>[id,{
  yard, seasonal:true, far:valleyFar,
  items:[['valley-'+id,{
    map:true,
    get fields(){return fieldsOf(id);},
    get verge(){return verges.get(scenicPlan(id));}
  },0,0,0,1]]
}]));

function valleyFar(id,g,unit,seasonal) {
  const model=valleyModel(id,makeContext({unit}),true,false,fieldsOf(id));
  model.traverse(o=>{
    if(!o.isMesh) return;
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});
    mat.userData.sightForm='far';
    mat.color.setScalar(MAP_GAIN);
    if(seasonal && (o.name==='草坡'||o.name==='林缘')) seasonal(mat,{
      spring:[2.1,2,1.8],summer:[2,2,2],autumn:[3,1.55,1.3],winter:[3,2.7,5]
    });
    o.material=mat;
  });
  const height=new THREE.Box3().setFromObject(model).max.y;
  g.add(model);
  return height;
}

// A river cross-section is consumed by takeGround/setOnRiver before baking.
// Keep its close form on that same anchor, like an arrival site's landmark.
export function riverValley(g,id,fine,box,riverMat,registerTrees) {
  const height=fine(g,id), {unit}=g.userData.fineSight;
  const [w,d]=id==='arakawa_gorge'?[13,32]:[49,13];
  const anchor=new THREE.Group();
  g.add(anchor);
  const offset=id==='yagigahana' ? .34 : 0; // original river search centre
  for (const part of g.children) part.position.z+=offset;
  box(g,w*unit,.02,d*unit,riverMat,0,.005,offset);
  g.userData.fineSight.holder=anchor;
  if(id==='yagigahana') registerTrees(g,yagiWood().map(({x,y,z,h,tone,kind})=>({
    p:new THREE.Vector3(x,y,z).multiplyScalar(unit),h:h*unit,tone,mapped:true,
    file:['tree_pineRoundA','tree_oak','tree_detailed'][kind]
  })));
  return height;
}
