import { Color } from 'three';
import { ART, MODEL_NIGHT } from './art.js';
import { DEFAULT_WIDTH } from './road-network.js';
import { VILLAGE } from './village-layout.js';

// (redo-road 3) the expressway's paving is the painted national road's grey (road-paint.js asphalt #7A7B76) half a
// step darker, #6E6F6A, so the two read as one family and the bigger road the heavier; the national road's remaining
// models (its bridges, the WebGL fallback) take the paint's own grey, so a bridge is the road it carries
export const ROAD_NEAR = Object.freeze({ near: [9, 3.6], asphalt: { expressway: 0x6e6f6a, national: 0x7a7b76, local: 0xc4bfae, lane: 0xa3a199 }, dust: 0xb9ae93, moss: 0xa3a37f, concrete: 0xbab7ac, metre: .0085 });
export const ROAD_KIND=Object.freeze({expressway:0,national:1,local:2,lane:3});
const rgb=hex=>new Color(hex).toArray();
export const ROAD_PAINT_RGB=Object.freeze({asphalt:Object.fromEntries(Object.entries(ROAD_NEAR.asphalt).map(([k,v])=>[k,rgb(v)])),
  dust:rgb(ROAD_NEAR.dust),moss:rgb(ROAD_NEAR.moss),concrete:rgb(ROAD_NEAR.concrete)});

export const roadHighlightGain=kind=>kind==='local' ? 0 : kind==='expressway' ? .95 : .6;
// Shared atmosphere is already driven by the art/season controllers. Native
// strips use the diffuse term; the Three path keeps its full shadow/PBR graph.
export function readRouteLight(out,hemi,fog,hazeAmount){
  const s=hemi.color,g=hemi.groundColor,k=hemi.intensity/Math.PI,c=fog.color;
  out.set([s.r*k,s.g*k,s.b*k,fog.near,g.r*k,g.g*k,g.b*k,fog.far,c.r,c.g,c.b,hazeAmount]);
}

// The street lamps' light on the road at night (art.js MODEL_NIGHT.pool.road, look-wgsl/road-lamps.wgsl.js): its
// numbers as six rows of four, the same for the Three road material and the native route pass.
//   lamp: the pool's colour × the night's share × pool.gain, and pool.farGain · rule: step, reach, kerb, junction
//   (pool.near) · look: near.gain and near.base × road.gain, road.line, the ends' fade length · share: pool.range,
//   pool.farPx · half: the roads' half widths by ROAD_KIND (road-network.js DEFAULT_WIDTH, village-layout.js lane) ·
//   ease: road.peak, the level the rings ease toward, and road.blend (one unused)
// ROAD_LAMP_FADE: a road's paint falls to 0 over this length before each of its ends, where it meets another
// (road-geometry.js junctionFade: max(.03, half width × 1.6); .03 for all but the widest expressway).
const ROAD_LAMP_FADE=.03;
const lampsOn=()=>ART.model&&MODEL_NIGHT.on;
let rows=null;
// (one set of rows, its lamp row refreshed in place: it is read every frame)
export function roadLampRows(lights){
  const L=MODEL_NIGHT.pool,N=L.near,R=L.road,strength=lampsOn()?lights*L.gain:0;
  rows??={lamp:[0,0,0,L.farGain],rule:[N.step,N.reach,N.kerb,N.junction],look:[N.gain*R.gain,N.base*R.gain,R.line,ROAD_LAMP_FADE],
    share:[...L.range,...L.farPx],half:[DEFAULT_WIDTH.expressway,DEFAULT_WIDTH.national,DEFAULT_WIDTH.local,VILLAGE.lane.half],ease:[R.peak,...R.blend,0]};
  for(let i=0;i<3;i++)rows.lamp[i]=L.colour[i]*strength;
  return rows;
}
// the native route pass's rows, after readRouteLight's twelve and the village mask and snow (route-gpu.js AIR)
export function readRoadLamps(out,lights,at=24){
  const r=roadLampRows(lights);out.set(r.lamp,at);out.set(r.rule,at+4);out.set(r.look,at+8);out.set(r.share,at+12);out.set(r.half,at+16);out.set(r.ease,at+20);
}
