// A section cut for the stone test stand only (the final scene supplies terrain/water).
// Only the exposed soil, a translucent water-level gauge and the sample's sawn sides.
import * as THREE from 'three';
import { assetMaterial } from '../core/look.js';
export function stoneStudyGround(ctx,{bounds,wetAt=()=>null,pathDistance=()=>Infinity,base}) {
  const [x0,z0,x1,z1]=bounds, nx=Math.ceil((x1-x0)/.27),nz=Math.ceil((z1-z0)/.27),u=ctx.unit;
  const P=[],C=[],idx=[],bank=[],pond=[],A=ctx.look.albedo,grass=new THREE.Color(ctx.look.colors.grass[ctx.season]);
  const mud=new THREE.Color(...A.paddyMud),soil=new THREE.Color(...A.soilPacked),shingle=new THREE.Color(ctx.look.colors.riverStone[1]);
  const color=new THREE.Color(), smooth=(a,b,x)=>THREE.MathUtils.smoothstep(x,a,b);
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const z=z0+(z1-z0)*j/nz,clip=Math.max(0,1.15-Math.min(z-z0,z1-z));
    const x=x0+clip+(x1-x0-2*clip)*i/nx,y=ctx.heightAt(x*u,z*u)/u,wl=wetAt(x,z);
    const noise=Math.sin(x*1.3+.9*Math.sin(z*2.1))*.032+.045*Math.sin(z*.9-x*.47);
    color.copy(grass).lerp(soil,.26+noise).multiplyScalar(.78+noise);
    color.lerp(soil,1-smooth(.68,1.18,pathDistance(x,z)+noise));
    if(wl!=null) {const wet=1-smooth(.00,.49,y-wl);color.lerp(shingle,wet*.67).lerp(mud,wet*.60);}
    P.push(x,y,z);C.push(color.r,color.g,color.b);bank.push(wl==null?-2:wl-y);
    const k=j*(nx+1)+i;
    if(i>0&&j>0)idx.push(k-nx-2,k-1,k,k-nx-2,k,k-nx-1);
  }
  // Clip each terrain triangle to the actual water level. Only a survey wash, without reflections.
  for(let k=0;k<idx.length;k+=3){const face=idx.slice(k,k+3),surface=[];
    for(let t=0;t<3;t++) {const a=face[t],b=face[(t+1)%3],da=bank[a],db=bank[b];
      const point=(a,b,f,d)=>[0,1,2].map(n=>P[a*3+n]+f*(P[b*3+n]-P[a*3+n])+(n===1?d+.008:0));
      if(da>=0)surface.push(point(a,a,0,da));if((da>=0)!==(db>=0))surface.push(point(a,b,da/(da-db),0));}
    for(let i=2;i<surface.length;i++)pond.push(...surface[0],...surface[i-1],...surface[i]);
  }
  const rim=[]; for(let i=0;i<=nx;i++)rim.push(i);for(let j=1;j<=nz;j++)rim.push(j*(nx+1)+nx);
  for(let i=nx-1;i>=0;i--)rim.push(nz*(nx+1)+i);for(let j=nz-1;j>0;j--)rim.push(j*(nx+1));
  for(let j=0;j<rim.length;j++){const a=rim[j]*3,b=rim[(j+1)%rim.length]*3,k=P.length/3;
    P.push(...P.slice(a,a+3),...P.slice(b,b+3),P[a],base,P[a+2],P[b],base,P[b+2]);
    for(const f of [.79,.79,.60,.60])C.push(...A.soilWorn.map(v=>v*f));idx.push(k,k+1,k+2,k+1,k+3,k+2);}
  const mesh=(p,c,index,mat)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    if(index)g.setIndex(index);g.computeVertexNormals();const m=new THREE.Mesh(g,mat);m.receiveShadow=true;return m;};
  const root=new THREE.Group();root.add(mesh(P,C,idx,assetMaterial(ctx,{albedo:true})));
  if(pond.length){const c=Array.from({length:pond.length},(_,i)=>ctx.look.albedo.stoneStudyWater[i%3]),mat=assetMaterial(ctx,{roughness:.38,snowHold:0});
    mat.transparent=true;mat.opacity=.40;mat.depthWrite=false;root.add(mesh(pond,c,null,mat));}
  root.scale.setScalar(u);return root;
}
