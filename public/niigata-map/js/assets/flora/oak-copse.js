// Coppice on the hill: alternate ascending sawtooth oak and broader konara stools.
// Three different prototypes are instanced over the patch. Each prototype shares its actual bough
// sockets, colour and placement across the detailed and distant renderings (including winter forks).
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { clusteredSprays } from '../parts/oak-sprays.js';
import { Soft,V } from '../parts/soft.js';
import { growTrunk } from '../parts/trunk.js';
import { LeafCrowns } from '../parts/crown.js';
import { woodlandLod } from '../parts/woodland-lod.js';
import { satoyamaLeaves,leafType } from '../parts/satoyama-leaves.js';
import { woodMesh,tone,tau } from '../parts/plant-organs.js';
import { habits } from './satoyama-trees.kinds.js';
import { foliageColour } from './satoyama-trees.js';

function prototype(ctx,r,kind,places,group) {
  const f=habits[kind],h=f.height, C=ctx.look.albedo;
  const s=new Soft(),proxy=new Soft(),leaves=new LeafCrowns(satoyamaLeaves());
  const base=V(0,0,0), bark=t=>tone(C.barkBrown,.94+.32*t), tips=growTrunk(s,r,base,h,1,f,bark);
  function batch(mesh,name,role) {
    const m=new THREE.InstancedMesh(mesh.geometry,mesh.material,places.length); m.name=name;
    // The contact-field baker slices the uninstanced template; never stamp a phantom tree at the origin.
    m.material.userData.contactCaster=false;
    places.forEach(({matrix,tint},i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,new THREE.Color(tint,tint,tint));});
    m.castShadow=m.receiveShadow=true; m.customDepthMaterial=mesh.customDepthMaterial;
    if(role)woodlandLod(m,places,h,role); group.add(m);
  }
  batch(woodMesh(s,ctx),'近林枝干','wood');
  // Keep the actual root/shoulder/terminal relationships but remove the twigs, rings and root flares.
  const leader=tips[0].position;
  proxy.tube([base,base.clone().lerp(leader,.56),leader],[h*f.girth*1.18,h*f.girth*.63,.023],bark,5);
  for(const tip of tips.slice(1)){
    const joint=base.clone().lerp(leader,.40), sh=tip.shoulder;
    proxy.tube([joint,sh,tip.position],[h*.014,h*.011,.018],bark,4);
  }
  batch(woodMesh(proxy,ctx),'远林枝干','far');
  if(ctx.season==='winter')return;
  const c=foliageColour(C,kind,ctx.season,r);
  leaves.addBoughs(r,tips,base,h,1,f,c,f.cards,leafType[f.tile]);
  function foliage(mesh,name,role,cut){
    // Keep the filtered last mip when sprays are a few pixels tall. Both colour and sun use its holes.
    mesh.material.alphaTest=mesh.customDepthMaterial.alphaTest=cut;batch(mesh,name,role);
  }
  foliage(clusteredSprays(leaves).mesh(ctx),'远林叶簇','clusters',.21);
  foliage(leaves.mesh(ctx),'近林叶梢','cards',.29);
}

defineAsset({name:'oak-copse',label:'山坡杂木林',params:{trees:{label:'株数',min:3,max:56,step:1,value:24},radius:{label:'林地半径（米）',min:6,max:32,step:.5,value:16}},inputs:['stems'],budget:{triangles:590000},build({trees,radius,stems},ctx){
  const r=rng(ctx.seed), n=stems?Math.min(stems.length,Math.round(trees)):Math.round(trees),u=ctx.unit, samples=[[],[],[]], group=new THREE.Group(), spin=r()*tau;
  for(let i=0;i<n;i++){
    const a=i*2.39996+spin+r.jit(.20),d=radius*Math.sqrt((i+r())/n),x=stems?.[i].x ?? d*Math.cos(a),z=stems?.[i].z ?? d*Math.sin(a)*.76;
    const scale=stems ? stems[i].h / habits[i%3===1?'kunugi':'konara'].height : r.range(.79,1.18), matrix=new THREE.Matrix4().makeRotationY(r()*tau).scale(V(scale,scale,scale)).setPosition(x,ctx.heightAt(x*u,z*u)/u,z);
    samples[i%3].push({matrix,scale,tint:r.range(.85,1.12)});
  }
  samples.forEach((p,i)=>{if(p.length)prototype(ctx,rng(Math.floor(r()*2147483647)),i===1?'kunugi':'konara',p,group);});group.scale.setScalar(u);return group;
}});
