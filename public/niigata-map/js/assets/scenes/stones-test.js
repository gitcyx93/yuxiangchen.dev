// Three survey windows in the SAME plan; no invented terrace or slope heights. Translating and
// turning the finished cut is just so the asset stage's fixed camera faces the exposed masonry.
import * as THREE from 'three';
import { makeContext, rng } from '../core/context.js';
import { buildAsset, defineAsset } from '../core/registry.js';
import { fieldStones, riverStones, stoneWall, steppingStones, stoneStairs } from '../ground/stones.js';
import { stoneStudyGround } from '../ground/stone-study-ground.js';
import { heightAt,waterAt,nearLine,TERRACES,STREAM,STEPS,SHRINE,POND } from './satoyama-plan.js';

const [,zBank]=TERRACES[1],toe=zBank-.98, shortFlight=[[15,zBank-4.8],[15,zBank+.45]];
const streamPoints=[[-6,28-(6/18)*14],STREAM.points[4],[6.25,13.5]]; // a clipped length of the third bend
const pondWalk=[[POND.x-12.9,POND.z-6.5],[POND.x-11.45,POND.z-2],[POND.x-11.6,POND.z+.9],[POND.x-12.5,POND.z+4]];
const plots=[[-8,12,23.5,36.7],[-60,-12,-30,13],[7,-34,19,-19]];
const smearLevel=(x,z)=>{let best=Infinity,level=null;for(let i=1;i<STREAM.points.length;i++){
  const [a,b]=STREAM.points[i-1],[c,d]=STREAM.points[i],dx=c-a,dz=d-b,t=THREE.MathUtils.clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz),0,1);
  const px=a+t*dx,pz=b+t*dz,dist=Math.hypot(x-px,z-pz);if(dist<best){best=dist;level=waterAt(px,pz);}}
  return best<=STREAM.width*.78?level:null;};

defineAsset({name:'stones-test',label:'里山石作实景切片',params:{site:{label:'地段（梯田河原／参道／池畔）',min:0,max:2,step:1,value:0}},budget:{triangles:520000},build({site},ctx){
  site=Math.round(site);const bounds=plots[site],[x0,z0,x1,z1]=bounds,r=rng(ctx.seed),world=new THREE.Group();
  const next=(h=heightAt)=>makeContext({...ctx,unit:1,seed:Math.floor(r()*2147483647),heightAt:h});
  const add=(builder,p)=>world.add(builder(next(),p));
  function prop(name,x,z,turn,params={}) {const h=heightAt(x,z),cs=Math.cos(turn),sn=Math.sin(turn);
    const {object}=buildAsset(name,params,next((a,b)=>heightAt(x+a*cs+b*sn,z-a*sn+b*cs)-h));object.position.set(x,h,z);object.rotation.y=turn;world.add(object);}
  let base=Infinity;for(let x=x0;x<=x1;x+=.5)for(let z=z0;z<=z1;z+=.5)base=Math.min(base,heightAt(x,z));base-=.32;
  const line=site===0?shortFlight:site===1?STEPS.points:pondWalk;
  add(stoneStudyGround,{bounds,base,wetAt:site===0?smearLevel:site===2?waterAt:undefined,pathDistance:(x,z)=>nearLine(x,z,line)});
  if(site===0){
    add(riverStones,{points:streamPoints,width:STREAM.width,spacing:.25});
    for(const [start,end] of [[9.5,14.07],[15.93,20.3]])add(stoneWall,{points:[[start,toe],[end,toe]],height:TERRACES[1][4]-TERRACES[0][4]-.05,batter:.48,depth:.84});
    add(stoneStairs,{points:shortFlight,width:1.62,rise:TERRACES[1][4]-TERRACES[0][4]});
    add(steppingStones,{points:[[15,zBank+.58],[13.5,zBank+.76],[11.8,zBank+1.2]],spacing:.72,width:.70});
    add(fieldStones,{center:[.5,23.7],size:.95,spread:1.8,count:11});
    prop('stone-jizo',11.4,zBank+1.47,Math.PI*.86);prop('stone-lantern',15.95,zBank+.63,Math.PI);
    prop('tree-round',9.25,32.2,0,{species:2,height:3.65,spread:0});
    prop('paddies',18.55,33.05,0,{plotsX:1,plotsZ:1,plotLength:8,plotWidth:5,channel:0,cut:0});
    prop('tree-round',-3.5,19.75,0,{species:4,height:4.05,spread:0});
    prop('ajisai',3.4,20.6,0,{size:1.05});
    for(const [x,z] of [[-4.2,24.65],[2.4,19.15],[6.8,16.15]])prop('susuki',x,z,0,{count:3,spread:.80,height:1.2});
    prop('edge-plants',11.8,toe-.5,0,{length:3.8,breadth:.65,habitat:2});
    prop('edge-plants',.5,21.2,0,{length:3.3,breadth:.65,heading:-36,habitat:1});
  }else if(site===1){
    add(stoneStairs,STEPS);const [x,z]=STEPS.to;
    add(steppingStones,{points:[[x,z+.55],[-44,8],[-46.7,8.15]],width:.79});
    add(stoneWall,{points:[[-45,10.9],[-50.4,10.9],[-51.5,9.9],[-51.5,6.5]],height:.76,depth:.60});
    add(fieldStones,{center:[-58.0,-4],size:.86,spread:1.20,count:6});
    prop('torii',x,z,0,{width:2.40,height:2.85});prop('hokora',SHRINE.x,SHRINE.z,Math.PI*.50);
    prop('stone-jizo',-54.6,-6.3,Math.PI*.64);prop('tree-round',-50.8,9.9,0,{species:3,height:4.1,spread:0});
  }else{
    add(steppingStones,{points:pondWalk,width:.84,spacing:.86,waterAt});
    add(fieldStones,{center:[9.4,-24.8],size:.75,spread:1.15,count:7}); // keep the west-bank outcrop off the walking line
    prop('tree-round',8.8,-29.2,0,{species:2,height:3.30,spread:0});prop('edge-plants',11.25,-25.2,0,{length:3.1,breadth:.5,heading:85,habitat:0});
  }
  world.position.set(-(x0+x1)/2,-base,-(z0+z1)/2);const turn=new THREE.Group();turn.rotation.y=site===2?0:Math.PI;turn.add(world);
  const root=new THREE.Group();root.add(turn);root.scale.setScalar(ctx.unit);return root;
}});
