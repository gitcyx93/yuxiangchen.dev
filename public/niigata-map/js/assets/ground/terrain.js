// One continuous sampled skin, including the banks: what stands at (x,z) and what receives its
// shadow use the same height. Optional scene inputs in metres: tracks = array of [x,z] polylines,
// coverAt(x,z) = {wood, bank, bed} weights. No dependency on any particular valley or survey.
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { surveyLanes, sampleLane } from '../parts/farm-lanes.js';
import { seasonColor, terrainMaterial, meadowPigments } from '../core/look.js';

const clamp = x => Math.min(1, Math.max(0,x));
const lerp = (a,b,t) => a+(b-a)*t;
const STEP=.45, MAX=95, N=Math.ceil(2*MAX/STEP);

defineAsset({name:'terrain',label:'里山地面',params:{extent:{label:'方形半宽（米）',min:8,max:MAX,step:1,value:MAX}},
  inputs:['tracks','coverAt','turf'],budget:{triangles:2*N*N+8*N},
  build({extent, tracks, coverAt, turf},ctx) {
    // A sample lane when inspected alone. A scene can pass [] for completely untracked ground.
    const segments=surveyLanes(tracks ?? [[[-extent*.85,-extent*.38],[-extent*.36,-extent*.21],[0,0],[extent*.4,extent*.14],[extent*.78,extent*.41]]]);
    const u=ctx.unit,r=rng(ctx.seed), n=Math.ceil(2*extent/STEP),stride=n+1, vertices=stride*stride;
    const g=new THREE.BufferGeometry(),pos=new Float32Array(3*(vertices+8*stride)),norm=new Float32Array(pos.length),col=new Float32Array(pos.length);
    const road=new Float32Array(pos.length),idx=new Uint32Array(6*n*n+24*n);
    // Slightly irregular sampling, with shared rows and columns and exact outer boundaries.
    const step=2*extent/n,axis=()=>Array.from({length:stride},(_,i)=>-extent+(i+(i>0&&i<n?r.jit(.08):0))*step);
    const xs=axis(),zs=axis(), C=ctx.look.albedo, grass=turf?meadowPigments(ctx).mean:new THREE.Color(seasonColor(ctx.look.colors.grass,ctx.season)).toArray();
    let low=Infinity,ix=0;
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++) {
      const k=j*stride+i,x=xs[i],z=zs[j],y=ctx.heightAt(x*u,z*u)/u;
      pos[3*k]=x;pos[3*k+1]=y;pos[3*k+2]=z;low=Math.min(y,low);const lane=sampleLane(x,z,segments);road[3*k]=lane.distance;road[3*k+1]=lane.strength;
      if(i<n&&j<n){const a=k,b=k+1,c=k+stride,d=c+1;
        idx.set((i+j)%2?[a,c,b,b,c,d]:[a,c,d,a,d,b],ix);ix+=6;}
    }
    const h=k=>pos[k*3+1];
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++) {
      const k=j*stride+i,x=xs[i],z=zs[j],y=h(k);
      const l=i?1:0,r=i<n?1:0,s=j?1:0,t=j<n?1:0;
      const dx=(h(k+r)-h(k-l))/(xs[i+r]-xs[i-l]), dz=(h(k+t*stride)-h(k-s*stride))/(zs[j+t]-zs[j-s]);
      const slope=Math.hypot(dx,dz),inv=1/Math.hypot(1,slope);norm.set([-dx*inv,inv,-dz*inv],3*k);
      const cover=coverAt?.(x,z),wood=cover?.wood??0,bed=cover?.bed??0,bank=cover?.bank??0;
      const patches=.5+.26*Math.sin(.47*x+Math.sin(z*.28))+.24*Math.sin(z*.73+x*.23);
      const bare=clamp((slope-.29)/.78)*(.72+.28*patches)*(1-.65*bank);
      if(turf)road[3*k+2]=(1-bare)*(1-bed)*(1-.8*wood);
      const summit=clamp((y-low-6)/9),shade=1-.16*summit-.21*wood;
      for(let c=0;c<3;c++) {
        const turf=lerp(grass[c],C.moss[c],.34*wood+.13*bank);
        const soil=lerp(C.earth[c],C.soilWorn[c],patches);
        col[3*k+c]=lerp(lerp(turf,soil,bare),lerp(C.paddyMud[c],C.stone[c],.36*patches),bed)*shade;
      }
    }
    // Close the cutaway to the floor with separate vertices: don't round the meadow normals over
    // the vertical cut. Walk counter-clockwise as seen from below; each side has one outward normal.
    let used=vertices;
    const edges=[[i=>i,0,-1],[i=>i*stride+n,1,0],[i=>n*stride+n-i,0,1],[i=>(n-i)*stride,-1,0]];
    for(const [vertex,nx,nz] of edges){const start=used;
      for(let i=0;i<=n;i++){const k=vertex(i),x=pos[3*k],z=pos[3*k+2],y=h(k);
        for(const top of [true,false]){pos.set([x,top?y:Math.min(0,y),z],3*used);norm.set([nx,0,nz],3*used);road[3*used]=-1;
          for(let c=0;c<3;c++)col[3*used+c]=C.soilWorn[c]*(top?.93:.72);used++;}
        if(i&& (y>0||h(vertex(i-1))>0)){const a=start+2*i-2;idx.set([a,a+2,a+1,a+1,a+2,a+3],ix);ix+=6;}
      }
    }
    g.setIndex(new THREE.BufferAttribute(idx.subarray(0,ix),1));
    for(const [name,array,size] of [['position',pos,3],['normal',norm,3],['color',col,3],['aRoad',road,3]])g.setAttribute(name,new THREE.BufferAttribute(array,size));
    const mesh=new THREE.Mesh(g,terrainMaterial(ctx));mesh.scale.setScalar(u);mesh.castShadow=mesh.receiveShadow=true;
    // It receives contacts. Its own 190 m bounding box is not a building footprint.
    mesh.material.userData.contactCaster=false;return mesh;
  }});
