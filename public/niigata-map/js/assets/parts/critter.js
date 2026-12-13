// Handmade clay and cut-paper parts. +X is the muzzle, +Y up. Joint ids are assigned
// while shaping each part, so two pieces at the same height need not share a motion.
import * as THREE from 'three';
import { Soft, V, place } from './soft.js';

export class Critter extends Soft {
  joint = 0; joints = [];
  put(p,n,c) { super.put(p,n,c); this.joints.push(this.joint); }
  oval(x,y,z,rx,ry,rz,c,tilt=0) { this.ball(place(x,y,z,0,0,tilt),rx,ry,rz,c); }
  cord(points,radii,c,sides=7) { this.tube(points.map(p=>V(...p)),radii,typeof c === 'function' ? c : ()=>c,sides); }
  // Elliptical sections (x, centre y, vertical radius, horizontal radius), from tail to nose.
  // Rings share smooth normals, but pigment boundaries can run across a ring without bleeding.
  hull(rows,pigment,sides=14) {
    const point=(i,a)=>{const [x,y,h,w]=rows[i]; return V(x,y+h*Math.cos(a),w*Math.sin(a));};
    const rings=rows.map((row,i)=>Array.from({length:sides},(_,j)=>{
      const a=j*2*Math.PI/sides, tangent=V(0,-row[2]*Math.sin(a),row[3]*Math.cos(a));
      return {p:point(i,a),n:tangent.cross(point(Math.min(rows.length-1,i+1),a).sub(point(Math.max(0,i-1),a))).normalize()};
    }));
    for(let i=1;i<rows.length;i++) for(let j=0;j<sides;j++) {
      const k=(j+1)%sides, a=rings[i-1][j],b=rings[i-1][k],c=rings[i][j],d=rings[i][k];
      const mid=a.p.clone().lerp(d.p,.5), col=typeof pigment==='function'?pigment(mid.x,mid.y,mid.z):pigment;
      for(const v of [a,b,c,b,d,c]) this.put(v.p,v.n,col);
    }
  }
  // A shallow folded fan. The outline itself (not a texture or alpha mask) cuts the silhouette.
  fan(hub,outline,col) {
    const h=V(...hub),pts=outline.map(p=>V(...p));
    for(let j=0;j<pts.length;j++) {const a=pts[j],b=pts[(j+1)%pts.length],n=a.clone().sub(h).cross(b.clone().sub(h)).normalize();
      const c=typeof col==='function'?col(j):col; for(const p of [h,a,b]) this.put(p,n,c);}
  }
  geometry() {const g=super.geometry(); g.deleteAttribute('aSway'); g.setAttribute('aJoint',new THREE.Float32BufferAttribute(this.joints,1)); return g;}
}
