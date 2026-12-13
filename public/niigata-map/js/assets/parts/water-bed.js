// Cross-section loom: a pond supplies radial rows, a brook supplies rows across its course.
// Both produce real lit earth/gravel below a second, transparent surface. All distances in m.
import * as T from 'three';
import { assetMaterial, waterMaterial } from '../core/look.js';
import { waterMesh } from '../core/water-optics.js';
export const sat=x=>Math.min(1,Math.max(0,x)), mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export const tone=(a,k)=>a.map(v=>v*k);
export const attenuate=(ctx,c,d)=>c.map((v,k)=>v*Math.exp(-ctx.look.albedo.water.absorption[k]*Math.max(0,d)));
const f=(a,n)=>new T.Float32BufferAttribute(a,n);
export function bedAndSurface(ctx, r, nx, ny, sample, kind, level) {
  const group=new T.Group(), C=ctx.look.albedo.water, meadow=new T.Color(ctx.look.colors.grass[ctx.season]).toArray();
  const xyz=[], wet=[], color=[], uv=[], flow=[], depth=[], exposed=[], idx=[], surf=[], retained=[];
  for(let j=0;j<=ny;j++) for(let i=0;i<=nx;i++){
    const p=sample(i/nx,j/ny), {x,z,y,h,s,t,dx,dz}=p, d=Math.min(y-h,p.wetLimit??100);
    xyz.push(x,h,z); wet.push(x,y,z); uv.push(s,t); flow.push(dx,dz); depth.push(Math.min(d,p.cut??100,p.wetLimit??100));retained.push(p.cut??100);
    const bank=sat((-d-.04)/.16), sand=.46+.24*Math.sin(x*1.4+z*.9)+.15*Math.sin(z*2.7-x*.6);
    const pigment=d>0?mix(C.wet,mix(C.silt,C.sand,sand),sat(d/.32)):mix(C.wet,meadow,bank);
    color.push(...attenuate(ctx,tone(pigment,r.range(.93,1.07)),d));exposed.push(sat(-d/.12));
  }
  const face=(a,b,c)=>{const x=b*3,z=c*3,k=a*3;
    if((xyz[x+2]-xyz[k+2])*(xyz[z]-xyz[k])-(xyz[x]-xyz[k])*(xyz[z+2]-xyz[k+2])<0)[b,c]=[c,b];
    if(Math.max(retained[a],retained[b],retained[c])>=0)idx.push(a,b,c);
    if(Math.max(depth[a],depth[b],depth[c])>0)surf.push(a,b,c);
  };
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++) {const a=j*(nx+1)+i,b=a+nx+1;face(a,b,b+1);face(a,b+1,a+1);}
  const bed=new T.BufferGeometry();bed.setAttribute('position',f(xyz,3));bed.setAttribute('color',f(color,3));bed.setAttribute('dryBank',f(exposed,1));bed.setIndex(idx);bed.computeVertexNormals();
  const material=assetMaterial(ctx,{albedo:true}), compile=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.onBeforeCompile=(sh,renderer)=>{compile(sh,renderer);
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float dryBank; varying float shoreSnow;').replace('#include <begin_vertex>','#include <begin_vertex>\nshoreSnow=dryBank;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float shoreSnow;').replace('* uSnowHold;','* uSnowHold * shoreSnow;');};
  material.customProgramCacheKey=()=>key+'-dry-bank';const floor=new T.Mesh(bed,material);floor.receiveShadow=true;floor.name='泥岸与水底';group.add(floor);
  const g=new T.BufferGeometry();g.setAttribute('position',f(wet,3));g.setAttribute('waterUV',f(uv,2));g.setAttribute('flowDir',f(flow,2));g.setAttribute('column',f(depth,1));g.setIndex(surf);
  group.add(waterMesh(g,waterMaterial(ctx,kind),kind==='pond'?(ctx.season==='winter'?'薄冰':'池水'):'活水',level,kind==='pond'));
  return group;
}

// One geometry per repeated motif. Per-plant turn, size and tone are instance data, not merged vertices.
export class WaterInstances {
  constructor(ctx){this.ctx=ctx;this.kinds=new Map();this.obj=new T.Object3D();}
  put(key,make,x,y,z,angle,w,h,l,cl){
    if(!this.kinds.has(key))this.kinds.set(key,{g:make(),matrices:[],cols:[]});const set=this.kinds.get(key),o=this.obj;
    o.rotation.y=angle;o.position.set(x,y,z);o.scale.set(w,h,l);o.updateMatrix();set.matrices.push(...o.matrix.elements);set.cols.push(...cl);
  }
  addTo(group){for(const [name,s] of this.kinds){const gravel=name==='浅滩卵石';
    const mat=assetMaterial(this.ctx,{albedo:true,side:T.DoubleSide,sway:name==='苇丛',snowHold:gravel?0:.35});
    const m=new T.InstancedMesh(s.g,mat,s.cols.length/3);m.name=name;m.instanceMatrix.array.set(s.matrices);m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(s.cols),3);
    m.castShadow=!gravel;m.receiveShadow=true;group.add(m);}}
}
export function gravel(batch,ctx,r,p,size){
  if((p.cut??1)<0)return;const C=ctx.look.albedo.water;
  batch.put('浅滩卵石',()=>{const g=new T.IcosahedronGeometry(1,0),a=g.attributes.position,cols=[];
    for(let i=0;i<a.count;i++){const z=a.getZ(i),t=.88+.12*a.getY(i);a.setX(i,a.getX(i)+.11*z*z);cols.push(t,t,t);}g.setAttribute('color',f(cols,3));g.computeVertexNormals();return g;},
    p.x,p.h+.014,p.z,r()*6.28,size,size*r.range(.31,.63),size*r.range(.68,1.25),attenuate(ctx,tone(mix(C.silt,C.shingle,r()),r.range(.65,1.18)),p.y-p.h-size*.4));
}
