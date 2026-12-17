import { CITY_VIEW_REGION } from '../city-view.js';
import { NATIVE_MAP_REQUESTED } from './registry.js';
import { registerNativeLandAdapters } from './land-state.js';

const scenes = new WeakMap(), wetMasks = new WeakMap();
const WATER_BLOCK = 16, BANK_RED = 176; // 128 + 12*4: keep a wide band outside water too.
export const nativeLandSource = scene => scenes.get(scene);
function source(scene) {
  let s = scenes.get(scene);
  if (!s) {
    scenes.set(scene,s={fields:null,fieldGeneration:0,ground:new Map(),groundGeneration:0,groundRejected:{},fieldRejected:{},sinkBoxes:[]});
    registerNativeLandAdapters(scene,s);
  }
  return s;
}

export function registerNativeFields(scene, roots, surface, plots, sink=false) {
  if (!NATIVE_MAP_REQUESTED) return;
  const s=source(scene);
  if (!plots?.length || !Number.isFinite(surface) || !roots.length) {
    s.fieldRejected['missing-baked-source']=1;return;
  }
  const members=new Set();
  for(const root of roots)root.traverse(mesh=>{if(mesh.isMesh)members.add(mesh);});
  if(!members.size){s.fieldRejected['no-stock-members']=1;return;}
  s.fieldRejected={};s.fields={roots:new Set(roots),members,surface,plots,sink};s.fieldGeneration++;
}

// Inland water is currently painted by the stock terrain material, not separate
// geometry. Do not replace any tile touching those rasters (or the coast slab).
export function groundOutsideWater(box, grid) {
  if (![grid?.x, grid?.y, grid?.z, grid?.w].every(Number.isFinite) || grid.z === 0 || grid.w === 0) return false;
  const x0 = Math.min(grid.x, grid.x + grid.z), x1 = Math.max(grid.x, grid.x + grid.z);
  const z0 = Math.min(grid.y, grid.y + grid.w), z1 = Math.max(grid.y, grid.y + grid.w);
  const pad = .1;
  return box.max.x < x0-pad || box.min.x > x1+pad || box.max.z < z0-pad || box.min.z > z1+pad;
}

// A conservative occupancy grid, computed once during the experimental boot.
// R is the exact signed distance raster channel, not a lossy colour sampler.
function waterMask(water) {
  const { px, cols, rows } = water;
  if (!px || !Number.isSafeInteger(cols) || !Number.isSafeInteger(rows) || cols < 1 || rows < 1 || px.length !== cols*rows*4) return null;
  let mask = wetMasks.get(px);
  if (mask) return mask;
  const width=Math.ceil(cols/WATER_BLOCK), height=Math.ceil(rows/WATER_BLOCK), bits=new Uint8Array(width*height);
  for(let z=0;z<height;z++)for(let x=0;x<width;x++) {
    const top=z*WATER_BLOCK, left=x*WATER_BLOCK, bottom=Math.min(rows,top+WATER_BLOCK), right=Math.min(cols,left+WATER_BLOCK);
    scan: for(let y=top;y<bottom;y++)for(let k=left;k<right;k++)if(px[(y*cols+k)*4]<=BANK_RED) {
      bits[z*width+x]=1;break scan;
    }
  }
  mask={width,height,bits};wetMasks.set(px,mask);return mask;
}
export function groundDryTile(box, water) {
  const grid=water?.grid;
  if(groundOutsideWater(box,grid))return true;
  if(![grid?.x,grid?.y,grid?.z,grid?.w].every(Number.isFinite)||grid.z===0||grid.w===0)return false;
  const mask=waterMask(water);if(!mask)return false;
  const {width,height,bits}=mask, u=(x)=>(x-grid.x)/grid.z*water.cols, v=(z)=>(z-grid.y)/grid.w*water.rows;
  const range=(a,b,n)=>[Math.max(0,Math.min(n-1,Math.floor((Math.min(a,b)-1)/WATER_BLOCK))),
    Math.max(0,Math.min(n-1,Math.floor((Math.max(a,b)+1)/WATER_BLOCK)))];
  const [x0,x1]=range(u(box.min.x),u(box.max.x),width), [z0,z1]=range(v(box.min.z),v(box.max.z),height);
  for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)if(bits[z*width+x])return false;
  return true;
}

export function groundAvoidCity(box) {
  const {x,z,radiusX,radiusZ,feather}=CITY_VIEW_REGION, px=radiusX+feather, pz=radiusZ+feather;
  return box.max.x<x-px||box.min.x>x+px||box.max.z<z-pz||box.min.z>z+pz;
}
// Beyond the border the stock material prints the land as paper (map-surface-nodes.js paperK). The native shader has
// no such mask, so it takes only tiles that lie wholly inside, with room for the border's soft edge.
const BORDER_ROOM = .8, BORDER_STEPS = 4;
export function groundInsideBorder(box, inside) {
  if (!inside) return true;
  const x0=box.min.x-BORDER_ROOM, z0=box.min.z-BORDER_ROOM, dx=(box.max.x-box.min.x+2*BORDER_ROOM)/BORDER_STEPS, dz=(box.max.z-box.min.z+2*BORDER_ROOM)/BORDER_STEPS;
  for(let i=0;i<=BORDER_STEPS;i++)for(let k=0;k<=BORDER_STEPS;k++)if(!inside(x0+i*dx,z0+k*dz))return false;
  return true;
}
export function groundRejectReason(mesh,water,inside) {
  const b=mesh.geometry.boundingBox,index=mesh.geometry.index?.array;
  if(!b)return 'missing-bounds';
  if(!groundInsideBorder(b,inside))return 'beyond-border';
  if(!groundAvoidCity(b))return 'city-blend';
  if(!groundDryTile(b,water))return 'water-bank-or-unavailable-raster';
  if(!(index instanceof Uint16Array)&&!(index instanceof Uint32Array))return 'unsupported-index';
  return null;
}
const touchesSink=(b,boxes)=>boxes.some(q=>b[0]<=q[2]&&b[3]>=q[0]&&b[2]<=q[3]&&b[5]>=q[1]);
export function sinkFieldBounds(blocks){
  return blocks.map(q=>[Math.min(...q.map(p=>p[0])), Math.min(...q.map(p=>p[1])),
    Math.max(...q.map(p=>p[0])), Math.max(...q.map(p=>p[1]))]);
}
export function guardNativeGroundSink(scene,blocks){
  if(!NATIVE_MAP_REQUESTED)return;
  const s=source(scene);s.sinkBoxes=sinkFieldBounds(blocks);
  let count=0,changed=false;
  for(const row of s.ground.values()){
    const sunk=touchesSink(row.bounds,s.sinkBoxes);changed||=row.sunk!==sunk;row.sunk=sunk;if(sunk)count++;
  }
  if(count)s.groundRejected['paddy-cutout']=count;else delete s.groundRejected['paddy-cutout'];
  if(changed)s.groundGeneration++;
}
export function registerNativeGround(scene, mesh, full, water, inside) {
  if(!NATIVE_MAP_REQUESTED)return;
  const s=source(scene), reason=groundRejectReason(mesh,water,inside);
  if(reason){s.groundRejected[reason]=(s.groundRejected[reason]??0)+1;return;}
  const geometry=mesh.geometry,index=geometry.index.array;
  const box = geometry.boundingBox;
  const bounds=[...box.min.toArray(), ...box.max.toArray()],row={mesh,full,index,bounds,sunk:touchesSink(bounds,s.sinkBoxes)};
  s.ground.set(mesh,row);
  if(row.sunk)s.groundRejected['paddy-cutout']=(s.groundRejected['paddy-cutout']??0)+1;
  s.groundGeneration++;
  function remove() {
    mesh.removeEventListener('removed', remove); geometry.removeEventListener('dispose', remove);
    if(s.ground.delete(mesh)&&row.sunk&&--s.groundRejected['paddy-cutout']===0)delete s.groundRejected['paddy-cutout'];
    s.groundGeneration++;
  }
  mesh.addEventListener('removed', remove); geometry.addEventListener('dispose', remove);
}