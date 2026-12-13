// Two batches per specimen, irrespective of how many branches it grows. Real (not camera-facing)
// cards have a twig direction and room between them; the mesh is the same from the eye and the sun.
import * as THREE from 'three';
import { evergreenMaterials } from '../core/look.js';
import { mirrorCaster } from '../core/mirror-window.js';
import { sprayMask } from './evergreen-mask.js';
import { V } from './soft.js';

export const TAU = Math.PI * 2;
export const mix = (a,b,t) => a.map((v,i) => v+(b[i]-v)*t);
export const tint = (a,f) => a.map(v => v*f);
export const ray = (a,r,y) => V(Math.cos(a)*r,y,Math.sin(a)*r);
class Batch {
  pos = []; norm = []; col = []; uv = []; reach = []; indices = [];
  put(p,n,c,root) {
    this.pos.push(p.x,p.y,p.z); this.norm.push(n.x,n.y,n.z); this.col.push(...c); this.reach.push(Math.max(0,p.y-root));
  }
  quad(a,b,c,d) { this.indices.push(a,b,c,b,d,c); }
  mesh(ctx,opts) {
    const g = new THREE.BufferGeometry();
    for(const [name,arr,dim] of [['position',this.pos,3],['normal',this.norm,3],['color',this.col,3],['aSway',this.reach,1],['uv',this.uv,2]]) {
      if(arr.length) g.setAttribute(name,new THREE.Float32BufferAttribute(arr,dim));
    }
    g.setIndex(this.indices); const { surface,depth } = evergreenMaterials(ctx,opts), mesh = new THREE.Mesh(g,surface);
    const top = this.reach.reduce((max,h)=>Math.max(max,h),0);
    mirrorCaster(surface, Math.abs(opts.bend)*top*top, ctx.wind);
    mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; return mesh;
  }
}
export class Evergreen {
  wood = new Batch(); foliage = new Batch(); root = 0;
  // Parallel-transport the ring around elbows; do not switch its seam when the tangent passes vertical.
  tube(points, radii, sides, colour) {
    const b = this.wood; let axis;
    for(let i=0;i<points.length;i++) {
      const p=points[i], d=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize();
      if(!axis) axis = Math.abs(d.x)<.85 ? V(1,0,0) : V(0,0,1);
      axis.addScaledVector(d,-axis.dot(d)).normalize(); const across=d.clone().cross(axis), start=b.reach.length, c=colour(i);
      for(let j=0;j<sides;j++) {
        const a=TAU*j/sides, n=axis.clone().multiplyScalar(Math.cos(a)).addScaledVector(across,Math.sin(a));
        b.put(p.clone().addScaledVector(n,radii[i]),n,c,this.root);
        const k=(j+1)%sides;
        if(i) b.quad(start-sides+j,start-sides+k,start+j,start+k);
      }
    }
  }
  spray(at,dir,len,width,roll,normal,colour,shade) {
    const d=dir.clone().normalize(), side=V(-d.z,0,d.x);
    if(side.lengthSq()<1e-8) side.set(1,0,0);
    side.normalize().applyAxisAngle(d,roll).multiplyScalar(.5*width);
    const b=this.foliage, start=b.reach.length;
    for (const t of [0,1]) {
      const c=tint(colour,shade*(t?1.03:.80)), p=at.clone().addScaledVector(d,t*len);
      for (const s of [-1,1]) { b.put(p.clone().addScaledVector(side,s),normal,c,this.root); b.uv.push((s+1)/2,t); }
    }
    b.quad(start,start+1,start+2,start+3);
  }
  finish(ctx,kind,bend,hold) {
    const group=new THREE.Group();
    const stems=this.wood.mesh(ctx,{ bark:kind==='bamboo'?false:kind, bend, snowHold:.21 }); stems.name=kind==='bamboo'?'竹竿与枝':'干与枝';
    const foliage=this.foliage.mesh(ctx,{ mask:sprayMask(kind), bend, snowHold:hold }); foliage.name=kind==='bamboo'?'竹叶':'针叶';
    group.add(stems,foliage); group.scale.setScalar(ctx.unit); return group;
  }
}
