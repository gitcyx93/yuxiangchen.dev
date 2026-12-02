// The valley as a single tabletop, in survey metres (+z north). No terrain, water, tree or prop
// geometry is authored here. The stage camera list below uses the same metre coordinates.
import * as THREE from 'three';
import { defineAsset, buildAsset } from '../core/registry.js';
import { makeContext, rng } from '../core/context.js';
import { makeStream } from '../ground/stream.js';
import { makePond, pondExtent } from '../ground/pond.js';
import { riverStones, stoneStairs, steppingStones, stoneWall, fieldStones } from '../ground/stones.js';
import { branchSeat } from '../parts/perch.js';
import { HAMLET, SHRINE, STEPS, STREAM, POND, OUTER, LOWLAND, STREET, TRACKS, TERRACE_STRIPS,
  heightAt, waterAt, groundCoverAt, nearLine, laneAt, pondD } from './satoyama-plan.js';

const PI=Math.PI, smooth=THREE.MathUtils.smoothstep;
const lowLots=LOWLAND.map(([x,z,a,n,m])=>[x,z,Math.cos(a),Math.sin(a),(n*22.6+.6)/2,(m*11.6+.6)/2]);
function onRice(x,z) {
  if(lowLots.some(([px,pz,c,s,rx,rz])=>Math.abs((x-px)*c-(z-pz)*s)<rx+.7 && Math.abs((x-px)*s+(z-pz)*c)<rz+.7))return true;
  return TERRACE_STRIPS.some(({front:f,back:b})=>{
    const t=(x-f[0][0])/(f.at(-1)[0]-f[0][0])*(f.length-1);
    if(t<0||t>f.length-1)return false;
    const i=Math.min(f.length-2,Math.floor(t)),a=t-i;
    return z>f[i][1]*(1-a)+f[i+1][1]*a-.3 && z<b[i][1]*(1-a)+b[i+1][1]*a+.3;
  });
}
// A glade's edges follow the shoreline and the wheel beds, not the circular limit of the asset.
function keepOff(x,z) {
  if(pondD(x,z)<1.08 || nearLine(x,z,STREAM.points)<1.85 || onRice(x,z) ||
    (z<13 && x<-29 && nearLine(x,z,STEPS.points)<1.15) || Math.hypot(x-SHRINE.x,z-SHRINE.z)<6.8 ||
    STREET.some(([,px,pz,,w,d])=>Math.abs(x-px)<w+.6 && Math.abs(z-pz)<d+.6) ||
    Math.hypot(x-MILL.x,z-MILL.z)<3.8)return 1;
  const {strength,distance:d}=laneAt(x,z);
  const wheel=strength*(1-smooth(Math.abs(d-.76),.16,.47));
  const grade=(z>12 || x<-32 && z>-16) ? Math.hypot(heightAt(x+.5,z)-heightAt(x-.5,z),heightAt(x,z+.5)-heightAt(x,z-.5)) : 0;
  const remove=Math.max(wheel,smooth(grade,.46,.72));
  return {remove,height:(1-remove)*(d<.62?1-.48*strength:1)};
}
// Midpoint of the reach before the pond. +z of the finished mill is its wheel, 3.26 m from the sill.
const millA=STREAM.points[5],millB=STREAM.points[6],dx=millB[0]-millA[0],dz=millB[1]-millA[1],len=Math.hypot(dx,dz);
const nx=-dz/len,nz=dx/len, wx=(millA[0]+millB[0])/2+.88*nx,wz=(millA[1]+millB[1])/2+.88*nz;
const MILL={x:wx+3.26*nx,z:wz+3.26*nz,yaw:Math.atan2(-nx,-nz),water:waterAt(wx,wz)};

// A whole slope shares three full cedar specimens, including their original shadow materials.
// Keep each stand a separate batch so another camera can cull the entire stand at once.
function cedarStands(ctx,root) {
  const r=rng(ctx.seed), prototypes=[.87,1,1.12].map((wide,i)=>buildAsset('sugi',{height:14,wide},
    makeContext({...ctx,seed:ctx.seed+i+1,heightAt:()=>0})).object);
  for(const [cx,cz,rx,rz,count] of [[-70,52,21,35,98],[-75,17,14,17,33],[-24,82,33,10,47],[55,69,15,18,32]]){
    const slots=[[],[],[]];
    for(let i=0;i<count;i++){
      const rad=Math.sqrt((i+.5)/count),a=2.39996*i+r.jit(.18),x=cx+rx*rad*Math.cos(a),z=cz+rz*rad*Math.sin(a);
      if(nearLine(x,z,STREAM.points)<3 || onRice(x,z))continue;
      const s=r.range(.74,1.26),w=s*r.range(.83,1.16),m=new THREE.Matrix4().makeRotationY(r()*2*PI);
      slots[i%3].push(m.scale(new THREE.Vector3(w,s,w)).setPosition(x,heightAt(x,z)-.05,z));
    }
    slots.forEach((matrices,i)=>{if(!matrices.length)return;
      for(const source of prototypes[i].children){const trees=new THREE.InstancedMesh(source.geometry,source.material,matrices.length);
        matrices.forEach((m,j)=>trees.setMatrixAt(j,m));trees.name='杉林 · '+source.name;
        trees.castShadow=trees.receiveShadow=true;trees.customDepthMaterial=source.customDepthMaterial;root.add(trees);}
    });
  }
}

const cameras={
  view:{label:'全景俯视',pos:[82,91,-142],at:[-6,5,3]},
  near:{label:'农家近景',pos:[-36,10,-47],at:[-20,6,-16]},
  terraces:{label:'梯田',pos:[54,20,8],at:[19,8,46]},
  pond:{label:'池塘溪边',pos:[46,11,-44],at:[19,4,-18]},
  east:{label:'东侧全景',pos:[135,48,-5],at:[-12,6,2]},
  shrine:{label:'山社参道',pos:[-35.7,14.9,12.5],at:[-47.2,10,7.65]},
};

defineAsset({name:'satoyama',label:'里山（场景）',cameras,ownGround:true,budget:{triangles:30000000},build(_,ctx){
  const valley=new THREE.Group(), r=rng(ctx.seed);
  const local=(extras={})=>makeContext({...ctx,unit:1,seed:Math.floor(r()*2147483647),heightAt,...extras});
  // A child samples heights relative to its own footing, even when it is turned or translated.
  function put(id,x,z,turn=0,params={},options={}) {
    const y=options.y??heightAt(x,z),c=Math.cos(turn),s=Math.sin(turn);
    const ground=(a,b)=>(options.floor??heightAt)(x+c*a+s*b,z-s*a+c*b)-y;
    const o=buildAsset(id,params,local({heightAt:ground,...(options.cover?{keepOff:(a,b)=>options.cover(x+c*a+s*b,z-s*a+c*b)}:{})})).object;
    o.rotation.y=turn;o.position.set(x,y,z);valley.add(o);return o;
  }
  const asset=(name,p)=>valley.add(buildAsset(name,p,local()).object);
  const stones=(make,p)=>valley.add(make(local(),p));
  asset('terrain',{extent:OUTER,tracks:TRACKS,coverAt:groundCoverAt,turf:true});
  TERRACE_STRIPS.forEach((strip,i)=>asset('paddies',{strip,cut:i===4?1:0}));
  LOWLAND.forEach(([x,z,a,plotsX,plotsZ],i)=>put('paddies',x,z,a,{plotsX,plotsZ,cut:.22+.13*i,channel:i%2}));
  const harvest=+(ctx.season==='autumn');
  for(const [x,z,a] of [[20.5,-57.9,0],[68-14,-19,PI/2],[-52,-64.8,0]])put('hasa',x,z,a,{length:7.8,sheaves:harvest});

  valley.add(makePond({...POND,waterAt},local()),makeStream({...STREAM,waterAt,exclude:(x,z)=>(pondD(x,z)-pondExtent)*POND.rz},local()));
  // Bar gravel upstream and downstream, not a line of cobbles across the pool's deep centre.
  stones(riverStones,{points:STREAM.points.slice(0,7),width:STREAM.width});
  stones(riverStones,{points:STREAM.points.slice(8,-1),width:STREAM.width});
  stones(steppingStones,{points:[[-.2,15.6],[1.7,17.65],[3.6,19.9]],width:.85,waterAt});
  stones(steppingStones,{points:[[10.9,-31],[12.7,-28.5],[12.4,-26],[11.4,-24.2]],width:.78,waterAt});
  for(const [x,z,size] of [[-62,78,1.65],[-34,49,1.28],[-18,36,1],[9.2,-29.6,.83],[40,-36,.86]])stones(fieldStones,{center:[x,z],size,count:9,spread:1.6});
  put('watermill',MILL.x,MILL.z,MILL.yaw,{race:0,waterline:MILL.water-heightAt(MILL.x,MILL.z)});

  // Stone faces are short repairs on earthen banks. The toe is just south of the planting lens.
  for(const [row,from,to] of [[0,8,21],[1,6,23],[3,14,27],[4,5,18]]){
    const strip=TERRACE_STRIPS[row];
    const points=strip.front.slice(from,to).map(([x,z],i)=>[x,z-(strip.back[from+i][1]-z)*.27/.69]);
    stones(stoneWall,{points,height:1.23,depth:.90,batter:1.12});
  }
  const {x:hx,z:hz}=HAMLET;
  const yard=put('hamlet',hx,hz,0,{paddies:0,racks:harvest,turf:true,keepTree:(x,z)=>nearLine(x+hx,z+hz,STEPS.points)>1.7},{cover:keepOff});
  STREET.forEach(([id,x,z,a])=>put(id,x,z,a));
  put('postbox-round',-32,-51.8,-.15);put('drying-poles',-15.5,-55.5,-.18);put('farm-tools',-1.8,-45.4,2.9);
  stones(stoneStairs,STEPS);
  const shrineTurn=Math.atan2(STEPS.to[0]-SHRINE.x,STEPS.to[1]-SHRINE.z);
  put('shrine-haiden',SHRINE.x-.8,SHRINE.z+.3,shrineTurn);
  put('torii',...STEPS.to,shrineTurn,{width:2.65,height:3}); // guardians and two lamps come with the hall
  put('stone-jizo',STEPS.from[0]-1.5,STEPS.from[1]+.6,2.15);

  for(const [x,z,radius,h] of [[7,-11,10,.33],[40,-14,13,.40],[-7,14,16,.42],[14,14,10,.33],[-52,-36,14,.36],[-20,-51,12,.27],[44,14,16,.34],[-67,13,13,.38]]){
    put('grass',x,z,0,{radius,step:.69,height:h,flowers:.22,turf:true},{cover:(a,b)=>Math.hypot(a-hx,b-hz)<29.8?1:keepOff(a,b)});
  }
  cedarStands(local(),valley);
  for(const [x,z,count,h] of [[-39,27,18,9.4],[-42,31,18,10],[-37,32,14,7.8],[48,-5,16,8.8],[51,-2,12,7.8]])put('bamboo-grove',x,z,0,{height:h,count,spread:2.8});

  // Deciduous woods stop short of the paddy lips and stream; low copses scallop the taller cedar skyline.
  for(const [x,z,trees,radius] of [[-55,27,22,11],[-30,65,32,13],[-11,47,22,9],[-2,82,42,15],[69,34,38,15],[-81,-6,17,7]])put('oak-copse',x,z,0,{trees,radius});
  put('ginkgo',-52.8,14.3,.22);put('shidare-yanagi',35.7,-19.3,1.6);put('shidare-yanagi',-3.8,24,.12,{size:.82});
  put('ume',-9.5,-32.6,.4,{rose:0});put('ume',-30.9,-56.7,-1.3,{rose:1,size:.79});put('kuri',-46.5,-37,1.2);
  put('ikegaki',-44,-63.1,.02,{length:9.3});put('ikegaki',-15.6,-57.2,PI/2,{length:4.2});
  for(const [x,z] of [[-53,10.8],[-54,11.9],[-49.9,-55.8]])put('tsubaki',x,z);
  for(const [x,z] of [[-33.8,-53.8],[-34.9,-54.3],[-35.9,-54.4],[11,-22.7]])put('satsuki',x,z);

  put('chickens',hx+1.2,hz-6.3,.17,{count:5});put('calico-cat',hx+1.5,hz-3.77,-.62,{}, {y:heightAt(hx,hz)+.441});
  put('shiba',hx+6.4,hz-7.6,2.1);
  const persimmon=yard.children.find(o=>o.userData.species===1),[bx,by,bz]=branchSeat(persimmon);
  put('crow',hx+persimmon.position.x+bx,hz+persimmon.position.z+bz,-.7,{}, {y:yard.position.y+by});
  if(ctx.season!=='winter')put('koi',POND.x+4,POND.z-2.5,.6,{basin:0,count:6},{y:waterAt(POND.x,POND.z)});
  // The sparrows perch on the *raised* levee rather than in the soil below it. Sample the
  // finished paddy once per animal at build time, including bends and the waved levee top.
  const fields=valley.children.filter(o=>o.name==='paddies'),ray=new THREE.Raycaster();
  function fieldLife(field,x,z,turn,length){
    field.updateWorldMatrix(true,true);const bank=field.getObjectByName('田埂与田面');
    const floor=(a,b)=>{ray.ray.origin.set(a,40,b);ray.ray.direction.set(0,-1,0);
      return ray.intersectObject(bank,false)[0]?.point.y??heightAt(a,b);};
    put('field-life',x,z,turn,{length,birds:16,fliers:18},{floor});
  }
  const strip=TERRACE_STRIPS[0],p=strip.front[16],q=strip.front[17];
  fieldLife(fields[0],p[0],p[1]+.30,Math.atan2(p[1]-q[1],q[0]-p[0]),4.4);
  fieldLife(fields[TERRACE_STRIPS.length],21,-60.4,PI,9);
  // Seasonal props are last: an extra bundle at harvest must not reseed every tree on the mountain.
  if(harvest)put('rice-bundles',-10.1,-47.2,.2);
  valley.scale.setScalar(ctx.unit);return valley;
}});
