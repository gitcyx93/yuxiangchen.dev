// Main-thread bridge: settlement, terrain placement and styles still choose
// which house goes where. This hands just source geometry and scalar placement
// to the worker, before expanding the matrices or assembling a GPU atlas.
import { HOUSES_DRAWN, houseLook, roofTone, ROOF_COLOURS, spot } from '../houses.js';
import { HOUSE_FOOTPRINTS } from '../house-footprints.js';
import { HOUSE_MODELS } from '../house-models.js';
import { pilotScale } from '../mountain.js';
import { SURF } from '../scene.js';
import { HOUSE_INPUT_FLOATS } from './stream-houses.js';
import { copyNativeHousePrototype } from './stream-render-source.js';

function putPlacement(output, at, it, y, yaw, scale, sy, c, delay) {
  output[at]=it.x;output[at+1]=y;output[at+2]=it.z;output[at+3]=yaw;
  output[at+4]=scale;output[at+5]=sy;output[at+6]=scale;
  output[at+7]=c.r;output[at+8]=c.g;output[at+9]=c.b;output[at+10]=1;output[at+11]=delay;
}

export function captureNativeHouseInput(items = HOUSES_DRAWN, { include = it => !it.nearScene } = {}) {
  const groups = new Map(), prototypes = [], batches = [];
  for (const it of items) {
    if (!include(it) || !HOUSE_MODELS[it.type]) continue;
    if (!groups.has(it.type)) groups.set(it.type,[]);
    groups.get(it.type).push(it);
  }
  if (!groups.size) return null;
  for (const [type, list] of groups) {
    const model = HOUSE_MODELS[type], body = new Float32Array(list.length*HOUSE_INPUT_FLOATS), roof = new Float32Array(body.length);
    for(let i=0;i<list.length;i++){
      const it=list[i], at=i*HOUSE_INPUT_FLOATS, scale=(it.s||1)*pilotScale(it.x,it.z,'house');
      const height=SURF+(it.y??0), yaw=it.a??0, sy=scale*(it.sy||1), delay=.6*spot(it,19);
      const wall=houseLook(it).wall, tiles=roofTone(it,Object.hasOwn(ROOF_COLOURS,it.roof)?it.roof:HOUSE_FOOTPRINTS[type].roof);
      putPlacement(body,at,it,height,yaw,scale,sy,wall,delay);
      putPlacement(roof,at,it,height,yaw,scale,sy,tiles,delay);
    }
    for (const [geometry, placements, kind] of [[model.body,body,1],[model.roof,roof,2]]) {
      if (!geometry) continue;
      batches.push({prototype:prototypes.length,placements});prototypes.push(copyNativeHousePrototype(geometry,kind));
    }
  }
  return prototypes.length?{prototypes,batches}:null;
}
