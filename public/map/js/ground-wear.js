// The close-up verge, yard, field and lamp masks. Their seven canvas passes
// run off the animation thread; publish both maps and their origin together.
import * as THREE from 'three';
import { GRASS_CARPET } from './grass-carpet.js';
import { GROUND_BLEND } from './ground-blend.js';
import { MODEL_NIGHT } from './art.js';
import { paintWear } from './wear-raster.js';

const SIZE=1024, SPAN=2.6, MOVE=.5, REACH=9;
function mask() {
  const t=new THREE.DataTexture(new Uint8Array(SIZE*SIZE*4),SIZE,SIZE,THREE.RGBAFormat);
  t.magFilter=t.minFilter=THREE.LinearFilter;
  t.generateMipmaps=false; t.colorSpace=THREE.NoColorSpace; t.needsUpdate=true;
  return t;
}
export const GROUND_WEAR={tex:mask(),fields:mask(),grid:{value:new THREE.Vector4(0,0,SPAN,SPAN)},on:{value:0}};
let sources,last,worker,busy=false,local=false,lastPaint=-Infinity;
async function load() {
  const [houses, roads, fields] = await Promise.all([import('./houses.js'),import('./roads.js'),import('./fields.js')]);
  const footprints={};
  for(const [type,{halfWidth,halfDepth}] of Object.entries(houses.HOUSE_FOOTPRINTS)) footprints[type]={halfWidth,halfDepth};
  sources={houses:houses.HOUSES_DRAWN,footprints,roads:()=>[...roads.getRoadPaths(),...roads.getLanePaths()],parcels:fields.PARCELS};
}
// Keep entire polylines for the streets crossing this tile: the lamp spacing
// starts at the first vertex, not at the camera-dependent tile boundary.
function select(x,z) {
  const near=(u,v)=>Math.abs(u-x)<SPAN/2+.31 && Math.abs(v-z)<SPAN/2+.31;
  const houses=[],roads=[],parcels=[];
  for(const h of sources.houses) if(near(h.x,h.z)) houses.push({x:h.x,z:h.z,type:h.type,s:h.s,a:h.a});
  for(const {q} of sources.parcels) if(near(q[0][0],q[0][1])) parcels.push({q});
  for(const r of sources.roads()) if(r.points.some(p=>near(p.x,p.z))) {
    roads.push({kind:r.kind,halfWidth:r.halfWidth,points:r.points.map(({x,z,halfWidth,structure})=>({x,z,halfWidth,structure}))});
  }
  return {houses,roads,parcels,footprints:sources.footprints};
}
function raster(request) {
  if(local || typeof Worker==='undefined' || typeof OffscreenCanvas==='undefined')return paintWear(request);
  return new Promise((resolve,reject)=>{
    worker??=new Worker(new URL('./wear-worker.js',import.meta.url),{type:'module',name:'map-verges'});
    worker.onmessage=({data})=>resolve(data);
    worker.onerror=worker.onmessageerror=reject;
    worker.postMessage(request);
  }).catch(()=>{
    worker?.terminate(); worker=null; local=true;
    return paintWear(request);
  });
}
export async function updateGroundWear(controls,camera) {
  if(typeof document==='undefined')return;
  const {x,z}=controls.target;
  const near=()=>camera.position.distanceTo(controls.target)<=REACH;
  GROUND_WEAR.on.value=Number(!!last && near());
  if(busy || !near())return;
  busy=true;
  try {
    if(!sources)await load();
    const count=sources.houses.length+sources.parcels.length;
    const now=performance.now();
    if(last && (now-lastPaint<1500 || Math.hypot(x-last.x,z-last.z)<=MOVE && last.count===count))return;
    lastPaint=now;
    const tile=await raster({x0:x-SPAN/2,z0:z-SPAN/2,size:SIZE,span:SPAN,sources:select(x,z),
      grass:{wear:GRASS_CARPET.wear,metre:GRASS_CARPET.metre},
      blend:{on:GROUND_BLEND.on,road:GROUND_BLEND.road,field:GROUND_BLEND.field},lamps:MODEL_NIGHT.pool.near});
    for(const [texture,pixels] of [[GROUND_WEAR.tex,tile.data],[GROUND_WEAR.fields,tile.data2]]) {
      texture.image.data=pixels;
      texture.needsUpdate=true;
    }
    GROUND_WEAR.grid.value.set(tile.x0,tile.z0,SPAN,SPAN);
    last={x,z,count}; GROUND_WEAR.on.value=Number(near());
  } finally { busy=false; }
}
