// Metre-scale stone kit. A fan per *fracture plane* (not per triangle edge) carries its
// edge distance and the normal of the unbroken corner. No bevel loops or baked rock meshes.
import * as THREE from 'three';
import { mirrorCaster } from '../core/mirror-window.js';
import { stoneSurface } from './stone-surface.js';

const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
function fracture(r, kind, lump=.16) {
  const slab = kind === 'slab', block = kind === 'block';
  // Corners of a broken tablet, clipped by different amounts at either end of each side.
  const cut = () => r.range(.07, slab ? .23 : .32);
  const rim = [[-.5+cut(),-.5],[.5-cut(),-.5],[.5,-.5+cut()],[.5,.5-cut()],
    [.5-cut(),.5],[-.5+cut(),.5],[-.5,.5-cut()],[-.5,-.5+cut()]];
  const vertices=[], faces=[], normals=[], smooth=[], distances=[], positions=[], lengths=[];
  const lean=r.jit(.11)*lump/.16, pitch=r.jit(slab ? .036 : .19), roll=r.jit(slab ? .03 : .12);
  const rings=[[-.5,r.range(.66,.83)],[-.25,1],[slab ? .30 : r.range(.03,.23),1],[.5,slab ? .91 : block ? .76 : r.range(.44,.73)]];
  for (let j=0;j<4;j++) for (const [u,v] of rim) {
    const [h,k]=rings[j], x=u*(k+r.jit(.055))+h*lean, z=v*(k+r.jit(.045));
    vertices.push(V(x,h+pitch*x+roll*z+(j===1||j===2?r.jit(.10):0),z));
  }
  const ids=Array.from({length:8},(_,i)=>i);
  faces.push(ids);
  for(let j=0;j<3;j++) for (const i of ids) {const a=j*8+i,b=j*8+(i+1)%8;faces.push([a,a+8,b+8,b]);}
  faces.push(ids.map(i=>31-i));
  const corner=vertices.map(()=>V());
  const planes=faces.map(ids=>{
    const c=V(), n=V(); for(let i=0;i<ids.length;i++) {const a=vertices[ids[i]],b=vertices[ids[(i+1)%ids.length]]; c.add(a);n.add(V().crossVectors(a,b));}
    n.normalize(); ids.forEach(i=>corner[i].add(n)); return {ids,c:c.divideScalar(ids.length),n};
  });
  corner.forEach(n=>n.normalize());
  for(const {ids,c,n} of planes) for(let i=0;i<ids.length;i++) {
    const ia=ids[i],ib=ids[(i+1)%ids.length],a=vertices[ia],b=vertices[ib];
    const edge=V().subVectors(b,a).normalize(), perpendicular=V().subVectors(c,a);
    perpendicular.addScaledVector(edge,-perpendicular.dot(edge));
    const dist=perpendicular.length(); perpendicular.normalize();
    for(const [p,cn,d] of [[c,n,dist],[a,corner[ia],0],[b,corner[ib],0]]) {
      positions.push(...p.toArray()); normals.push(...n.toArray());smooth.push(...cn.toArray()); distances.push(d); lengths.push(...perpendicular.toArray());
    }
  }
  const g=new THREE.BufferGeometry();
  for(const [name,data,dim] of [['position',positions,3],['normal',normals,3],['wornNormal',smooth,3],['edgeGap',distances,1],['gapAxis',lengths,3]])
    g.setAttribute(name,new THREE.Float32BufferAttribute(data,dim));
  return g;
}

// Keep the original plain-geometry part available to single-stone callers: size is a radius.
export function stoneGeometry(r,{size=.4,squash=.62,lump=.16}={}) {
  return fracture(r,'crag',lump).scale(2*size,2*size*squash,2*size);
}

function cobble(r) {
  // Water-worn, not a scaled fractured block. Shift the nose and belly along the long axis.
  const g=new THREE.IcosahedronGeometry(.5,2), p=g.attributes.position, n=g.attributes.normal;
  const skew=r.jit(.20), taper=r.range(.13,.34), axis=V();
  for(let i=0;i<p.count;i++) {axis.fromBufferAttribute(p,i);const {x,y,z}=axis;
    p.setXYZ(i,x+skew*(.25-y*y),y*(1+taper*x),z*(1+taper*x)+.08*x*x);
    axis.set(x*(1+taper*x)-taper*(y*y+z*z)-.16*x*z, y*(1+2*skew*x),z).normalize();n.setXYZ(i,axis.x,axis.y,axis.z);
  }
  g.setAttribute('wornNormal',n);g.setAttribute('gapAxis',n);
  g.setAttribute('edgeGap',new THREE.Float32BufferAttribute(new Float32Array(p.count).fill(2),1));return g;
}

// One instanced mesh per used silhouette (at most four of a family), even along a whole bank.
// Width, height and depth are diameters, y is the centre. Caller supplies its ctx-seeded stream.
export class StoneBatch {
  constructor(ctx,r) {this.ctx=ctx;this.r=r;this.pools=new Map();this.stamp=new THREE.Object3D();}
  add(kind,x,y,z,w,h,d,yaw=0,{moss=.5,wet=0,tilt=0,roll=0}={}) {
    const r=this.r, key=kind+Math.floor(r()*4);
    if(!this.pools.has(key)) this.pools.set(key,{g:kind==='cobble'?cobble(r):fracture(r,kind),items:[]});
    const o=this.stamp;o.position.set(x,y,z);o.rotation.set(tilt,yaw,roll,'YXZ');o.scale.set(w,h,d);o.updateMatrix();
    const C=this.ctx.look.colors, color=new THREE.Color(r.pick(kind==='cobble'?C.riverStone:C.stone)).multiplyScalar(r.range(.84,1.09));
    this.pools.get(key).items.push([o.matrix.clone(),color,moss,wet]);
  }
  finish() {
    const root=new THREE.Group(),mat=stoneSurface(this.ctx); mirrorCaster(mat);
    for(const [key,{g,items}] of this.pools) {const mesh=new THREE.InstancedMesh(g,mat,items.length), weather=[];
      items.forEach(([m,c,moss,wet],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c);weather.push(moss,wet);});
      g.setAttribute('stoneWeather',new THREE.InstancedBufferAttribute(new Float32Array(weather),2));
      mesh.name=key;mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
    }
    root.scale.setScalar(this.ctx.unit);return root;
  }
}
