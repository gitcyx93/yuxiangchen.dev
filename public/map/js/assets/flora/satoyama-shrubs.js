import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { assetMaterial } from '../core/look.js';
import { Soft,V } from '../parts/soft.js';
import { growTrunk } from '../parts/trunk.js';
import { LeafCrowns } from '../parts/crown.js';
import { satoyamaLeaves, leafType } from '../parts/satoyama-leaves.js';
import { corolla, organBatch, plantAt, woodMesh, tone, tau } from '../parts/plant-organs.js';

const stem={leader:.73,girth:.032,bend:.047,limbs:[4,5],join:[.19,.60],levels:2,tilt:49,fork:40,lift:9,length:.26,shorten:.60,thin:.58};
// A continuous hedge along x, not a row of touching topiary balls. Sections conform to the local ground.
function shrub(kind,{size,length},ctx) {
  const hedge=kind==='ikegaki', low=kind==='satsuki', camellia=!low&&!hedge, u=ctx.unit, r=rng(ctx.seed), C=ctx.look.albedo, P=C.satoyama;
  const ground=(x,z)=>ctx.heightAt(x*u,z*u)/u, group=new THREE.Group(), core=new Soft(), wood=new Soft(), leaf=new LeafCrowns(satoyamaLeaves());
  const c=tone(camellia?P.camellia:low?P.azalea:P.hedge,ctx.season==='spring'?1.14:ctx.season==='winter'?.86:1);
  const flower=camellia?['winter','spring'].includes(ctx.season):low&&ctx.season==='summer';
  const blooms=[],phase=r()*tau;
  function shell(sample,cols,rows,cards,leafSize) {
    const faces=[], cumulative=[];let area=0;
    const g=Array.from({length:rows+1},(_,j)=>Array.from({length:cols},(_,i)=>sample(i/cols*tau,j/rows)));
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
      const k=(i+1)%cols;
      for(const f of [[g[j][i],g[j+1][i],g[j+1][k]],[g[j][i],g[j+1][k],g[j][k]]]) {
        const [a,b,d]=f.map(v=>v.p), cross=b.clone().sub(a).cross(d.clone().sub(a)), s=cross.length()*.5;
        if(s<.00001)continue;
        if(cross.dot(f[0].n)<0)f.reverse();
        for(const v of f){const p=v.p.clone().addScaledVector(v.n,-leafSize*.66);core.put(p,v.n,tone(c,.64+.12*v.n.y));}
        area+=s; faces.push(f);cumulative.push(area);
      }
    }
    for(let i=0;i<cards;i++) {
      const key=r()*area; let l=0,h=faces.length-1;while(l<h){const m=(l+h)>>1;if(cumulative[m]<key)l=m+1;else h=m;}
      const [a,b,d]=faces[l], w=Math.sqrt(r()), v=r(), p=a.p.clone().multiplyScalar(1-w).addScaledVector(b.p,w*(1-v)).addScaledVector(d.p,w*v);
      const n=a.n.clone().multiplyScalar(1-w).addScaledVector(b.n,w*(1-v)).addScaledVector(d.n,w*v).normalize();
      p.addScaledVector(n,leafSize*r.range(-.26,.45)); const face=n.clone().add(V(r.jit(.43),r.jit(.32),r.jit(.43))).normalize();
      const len=leafSize*r.range(.72,1.15), shade=r.range(.82,1.14)*(.87+.13*n.y);
      leaf.card(p,n,face,c,shade,low?leafType.small:leafType.wax,len*.87,len,r()*tau,p.y-ground(p.x,p.z),phase);
      // Azalea flowers follow flecks on the clipped surface; camellia sits singly in the leaf axils.
      if(flower && n.y>-.45 && r()<(low?.13:.012)*(.85+.38*Math.sin(p.x*8+p.z*5))) {
        blooms.push(plantAt(p.clone().addScaledVector(n,len*.50),face,r()*tau,(low?.037:.063)*size*r.range(.8,1.18)));
      }
    }
  }
  function dome(centre,rx,ry,rz,curves,seed,cards,len) {
    shell((a,t)=>{const y=2*t-1,h=Math.sqrt(Math.max(0,1-y*y)), lobe=1+curves*h*(.65*Math.sin(3*a+seed)+.35*Math.sin(5*a+2*y));
      const p=V(rx*h*Math.cos(a)*lobe,ry*y,rz*h*Math.sin(a)*lobe).add(centre);
      const n=V(h*Math.cos(a)/rx,y/ry,h*Math.sin(a)/rz).normalize();return {p,n};},22,12,cards,len);
  }
  if(hedge) {
    const half=length/2, w=.46*size, yRad=.64*size, yMid=yRad+.13*size;
    const pow=(v,p)=>Math.sign(v)*Math.abs(v)**p;
    shell((a,t)=>{ const x=(2*t-1)*half, cap=Math.min(1,Math.sqrt(Math.max(0,1-(1-Math.min(1,(half-Math.abs(x))/(.42*size)))**2)));
      const y=pow(Math.cos(a),.35), z=pow(Math.sin(a),.35), jitter=.021*Math.sin(x*3.2+a*3+phase);
      const p=V(x,ground(x,z*w)+yMid+y*yRad*cap+jitter,z*w*cap*(1.0-.11*y)+jitter);
      const n=V(Math.sign(x)*(1-cap),pow(Math.cos(a),1.7),pow(Math.sin(a),1.7)).normalize();return {p,n};
    },26,Math.ceil(length*5),Math.ceil(length*610),.082*size);
    // Exposed feet, one skeleton repeated at planting intervals below the sheared surface.
    growTrunk(wood,r,V(0,0,0),size*.96,.65,stem,t=>tone(C.barkBrown,.8+.3*t));
    const m=woodMesh(wood,ctx), count=Math.max(2,Math.round(length/.78)), batch=new THREE.InstancedMesh(m.geometry,m.material,count);
    batch.material.userData.contactCaster=false;batch.customDepthMaterial=m.customDepthMaterial;batch.castShadow=batch.receiveShadow=true;
    for(let i=0;i<count;i++){const x=length*((i+.5)/count-.5);batch.setMatrixAt(i,new THREE.Matrix4().makeRotationY(i*2.4).setPosition(x,ground(x,0),0));}group.add(batch);
  } else {
    const base=V(0,ground(0,0),0), h=size*(low?.76:2.12);wood.root=base.y;
    const tips=growTrunk(wood,r,base,h,1,stem,t=>tone(C.barkBrown,.8+.35*t));group.add(woodMesh(wood,ctx));
    if(low) dome(base.clone().add(V(0,.45*size,0)),1.14*size,.50*size,.88*size,.042,phase,2900,.068*size);
    else {
      const heads=[tips[0],...tips.filter(t=>t.level===2).filter((t,i)=>i%2===0)];
      for(const [i,tip] of heads.entries()) {const p=tip.position.clone().lerp(base,.10);p.y+=.10*size;
        dome(p,(i?.60:.51)*size,(i?.55:.70)*size,.60*size,.13,phase+i,700,.12*size);}
    }
  }
  const fill=new THREE.Mesh(core.geometry(),assetMaterial(ctx,{albedo:true,side:THREE.DoubleSide}));fill.castShadow=fill.receiveShadow=true;
  group.add(fill,leaf.mesh(ctx)); if(blooms.length)group.add(organBatch(ctx,corolla(low?'杜鹃':'椿',P,low?P.azaleaRose:P.cinnabar),blooms,low?'漏斗杜鹃花':'红椿花',ground(0,0)));
  group.scale.setScalar(u);return group;
}
for(const [name,label,budget] of [['tsubaki','山茶（椿）',30000],['satsuki','皋月杜鹃',55000],['ikegaki','修剪生垣',39000]]) defineAsset({name,label,params:{
  size:{label:'大小',min:.7,max:1.35,step:.05,value:1},...(name==='ikegaki'?{length:{label:'长（米）',min:2,max:12,step:.5,value:6}}:{})},
  budget:{triangles:budget},build:(p,ctx)=>shrub(name,p,ctx)});
