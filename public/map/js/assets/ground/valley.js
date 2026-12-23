// Cross sections in metres, z downstream. The same sections drive both levels of relief.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { assetMaterial, LOOK } from '../core/look.js';
import { buildAsset } from '../core/registry.js';
import { plantGrove } from '../flora/tree-grove.js';
import { Pieces, mixc, tone } from '../parts/pieces.js';

export const C = LOOK.albedo, V = (x,y,z) => new THREE.Vector3(x,y,z);
export const along = (a,b,t) => a.clone().lerp(b,t);
export const range = (steps, fn) => Array.from({ length: steps+1 }, (_,i) => fn(i/steps,i));
const up = V(0,1,0);

// A line can bend and change both width and slope. Use two such lines for the
// water's edges, the wet rock above it, the broken crest, and finally the skirt.
export function strip(p, a, b, color) {
  for (let i=1; i<a.length; i++) {
    const c = typeof color === 'function' ? color(i) : color;
    p.tri(a[i-1],b[i-1],a[i],c);
    p.tri(a[i],b[i-1],b[i],c);
  }
}

export function relief(ctx, far) {
  const rock = new Pieces(), turf = new Pieces(), water = new Pieces(), leaf = new Pieces();
  const r = rng(ctx.seed), detail = rng(ctx.seed+97), stems = [], stones = [], grasses = [];
  function beam(a,b,w,d,col) {
    const axis = b.clone().sub(a);
    rock.box(new THREE.Matrix4().compose(along(a,b,.5),new THREE.Quaternion().setFromUnitVectors(up,axis.normalize()),V(1,1,1)),w,a.distanceTo(b),d,col);
  }
  function stone(x,y,z,rx,ry,rz,shade=1) {
    if (!far) stones.push({ x,y,z,rx,ry,rz,shade });
  }
  function tuft(at,size=1) {
    if (!far && ctx.season !== 'winter') grasses.push({ at,size });
  }
  function tree(v,h,kind='keyaki') {
    const { x,y,z } = v;
    if (!far) stems.push({ x,y:y-.34,z,h,kind });
    else {
      const width = h*(kind==='sugi' ? .21 : .43);
      const rim = range(5,t=>V(x+width*Math.sin(6.283*t), y+.52*h,z+width*Math.cos(6.283*t)));
      for(let i=1;i<rim.length;i++) {
        leaf.tri(rim[i-1],rim[i],V(x,y+h,z),C.crown);
        leaf.tri(rim[i],rim[i-1],V(x,y-.2,z),C.village.shrub);
      }
    }
  }
  function finish() {
    const group = new THREE.Group();
    for (const [name,p,hold] of [['岩层',rock,.72],['草坡',turf,1],['溪水',water,0],['林缘',leaf,.65]]) {
      if (!p.pos.length) continue;
      // The snow shader covers flat faces; winter also drains the colour of
      // the steeper grass banks where the snow does not settle.
      if(p===turf && !far && ctx.season==='winter') {
        for(let i=0;i<p.col.length;i++) p.col[i]=.43*p.col[i]+.57*C.village.snowShade[i%3];
      }
      const mat = assetMaterial(ctx,{ albedo:true, side:THREE.DoubleSide, roughness:p===water ? .32 : .93, snowHold:hold });
      const mesh = new THREE.Mesh(p.geometry(),mat);
      mesh.name = name; mesh.receiveShadow = mesh.castShadow = true; group.add(mesh);
    }
    const local = { ...ctx, unit:1 };
    if (stems.length) group.add(plantGrove({ ...local,gain:{value:ctx.gain.value*.62} },stems,{ variants:2 }));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    if (stones.length) {
      const geo = new THREE.DodecahedronGeometry(1,1), pos = geo.attributes.position, colors = [];
      for(let i=0;i<pos.count;i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos,i), k = 1+.09*Math.sin(6*v.x+4*v.y-3*v.z);
        pos.setXYZ(i,v.x*k,Math.max(-.6,v.y*k),v.z*k);
        colors.push(...tone(C.spot.rock,.69+.3*v.y));
      }
      geo.computeVertexNormals(); geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      const mesh = new THREE.InstancedMesh(geo,assetMaterial(ctx,{albedo:true}),stones.length);
      mesh.name = '滩石'; mesh.castShadow = mesh.receiveShadow = true;
      stones.forEach(({x,y,z,rx,ry,rz,shade},i)=>{
        mesh.setMatrixAt(i,m.compose(V(x,y,z),q.setFromEuler(new THREE.Euler(r.jit(.2),r.jit(.7),r.jit(.2))),V(rx,ry,rz)));
        mesh.setColorAt(i,new THREE.Color(shade,shade,shade));
      });
      group.add(mesh);
    }
    if (grasses.length) {
      const stock = buildAsset('grass',{ plantingStock:true, clump:24 },local).object;
      const mesh = new THREE.InstancedMesh(stock.geometry,stock.material,grasses.length);
      mesh.name = '坡脚草'; mesh.castShadow = mesh.receiveShadow = true;
      grasses.forEach(({at,size},i)=>mesh.setMatrixAt(i,m.compose(at,q.setFromAxisAngle(up,r()*6.28),V(size,size,size))));
      group.add(mesh);
    }
    group.scale.setScalar(ctx.unit);
    return group;
  }
  return { rock,turf,water,far,r,detail,stone,tree,tuft,beam,finish,season:ctx.season };
}

// Unequal prismatic joints. The broken bevel catches the light; recessed beds
// interrupt the long faces rather than drawing dark lines over a smooth wall.
export function column(b, x,z, h,rx,rz, color,lean=0) {
  const {rock,turf,r,far} = b, n=far?5:8, offset=r.jit(.4);
  const ring = (f,w) => range(n,t=>{
    const a=t*Math.PI*2+offset, k=w*(1+.08*Math.cos(3*a));
    const joint = .03*Math.sin(3*a+offset)+.035*Math.cos(a+offset);
    return V(x+rx*k*Math.sin(a)+lean*f,h*f*(1+joint*(1-f)),z+rz*k*Math.cos(a)-.12*rz*f);
  });
  let line = ring(0,1.14);
  const cut = r.range(.22,.68);
  const layers = far ? [[1,.84,1]] : [[.1,1.06,.66],[cut,1,.94],[cut+.008,.97,.73],[cut+.025,1,.86],[.91,.91,1],[1,.71,1.09]];
  for(const [f,w,k] of layers) {
    const next=ring(f,w);
    strip(rock,next,line,tone(color,k)); line=next;
  }
  for(let i=1;i<=n;i++) turf.tri(line[i-1],line[i],V(x+lean,h,z),mixc(C.moss,C.crownSun,b.detail()*.38));
}

export const deep = mixc(C.water.body,C.spot.glassBand,.39), pool = mixc(C.water.body,C.water.ice,.26);
export const foam = mixc(C.water.ice,C.village.snow,.56);
export function ripple(b, x,y,z, rx,rz, c=foam) {
  if(b.far) return;
  const path = range(6,t=>V(x+rx*(2*t-1),y,z+rz*Math.sin(t*3.14)));
  strip(b.water,path,path.map((v,i)=>v.clone().add(V(0,0,.15*Math.sin(i*.524)))),c);
}

// Water and banks share stations. A station is [centre x, level, z, half width].
export function channel(b, stations, color=pool) {
  const edge = f=>stations.map(([x,y,z,w])=>V(x+w*f,y,z));
  const center = edge(0);
  for(const side of [-1,1]) {
    const lip=edge(side), shallows=edge(side*.78);
    strip(b.water,center,shallows,i=>stations[i-1][1]-stations[i][1]>.85?mixc(color,foam,.26):color);
    strip(b.water,shallows,lip,mixc(color,C.water.sand,.2));
    strip(b.rock,lip,lip.map(v=>V(v.x,0,v.z)),C.water.wet);
    if(b.far) continue;
    for(let i=1;i<lip.length;i++) {
      const p=lip[i];
      if(lip[i-1].y-p.y>.85) {
        // Break each step into a few tongues running between exposed stones.
        for(let j=0;j<12;j++) {
          const t=b.detail()*.85, width=b.detail.range(.06,.32);
          const a=along(center[i-1],lip[i-1],t), c=along(center[i],p,t);
          const path=[along(a,c,b.detail()*.32),along(a,c,.7),c.clone(),c.clone().add(V(b.detail.jit(.32),0,b.detail.range(.2,1.3)))];
          path.forEach(v=>v.y+=.12);
          strip(b.water,path,path.map((v,k)=>v.clone().add(V(width*(1+.28*k),0,0))),j%3?C.water.ice:foam);
          if(j%4===0) b.stone(a.x,a.y-.45,a.z,.75,1.1,.81);
          ripple(b,c.x,c.y+.1,c.z+.34,.39,.27);
        }
      }
      for(let j=0;j<4;j++) {
        const v=along(lip[i-1],p,b.detail()), k=b.detail.range(.23,1.05);
        b.stone(v.x+side*b.detail.jit(.45),v.y-.06,v.z,k,k*.78,k*1.23,b.detail.range(.66,1.35));
      }
      if(i%2) ripple(b,p.x-side*1.25,p.y+.09,p.z,.65,.36);
    }
  }
}
