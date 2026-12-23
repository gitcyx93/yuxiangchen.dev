import { Color } from 'three';
import { LOOK } from '../assets/core/look.js';
import { houseLamp, houseStreet } from '../art.js';
import { HOUSE_GLASS, HOUSE_SKY_GLASS } from '../house-models.js';
import { MID_TILE } from '../mid-houses.js';
import { HAZE_DESATURATION } from '../haze-nodes.js';
import { GREENS } from '../greens.js';
import { townHouseTint } from '../greens-nodes.js';
import { snowCoverRows } from '../snow-cover.js'; // (地面线 12-10: snowSpace, snowRule at slots 64…71)

// Array slots are vec4-aligned and match HouseLook in the native shader.
const look=LOOK.houseShade;
const glass=new Color(HOUSE_GLASS).toArray(), skyGlass=new Color(HOUSE_SKY_GLASS).toArray();
export const HOUSE_LOOK_BYTES=20*16; // (地面线 12-10: 16 → 18 rows, the snow's rule; summer line 12-11: 18 → 20, towns from afar)
const tint=[0,0,0,0];
export function createHouseLook() {
  return new Float32Array([
    ...look.snow,look.roofFrost, ...look.boardDefault,look.snowStart, ...glass,look.snowFull, ...skyGlass,HAZE_DESATURATION,
    ...look.wallSnow,...houseLamp(look).flat(),[MID_TILE.roll,MID_TILE.course,MID_TILE.seam,houseStreet()], // (spacing.w: the streets' light on the walls, art.js)
    ...look.tileAA,...look.tileWave,...look.tileSeam,...look.tilePaint,...look.tileEave,
    0,0,0,0, 0,0,0,0, 0,0,0,0,
    0,0,0,0, 0,0,0,0, // (地面线 12-10: snowSpace, snowRule, updateHouseLook)
    0,0,0,0, ...GREENS.town.range,0,0 // (summer line 12-11: farTown — the block's colour and its share this season —, farRange; greens.js town)
  ].flat());
}

function put(out,at,x) {
  x=Math.fround(x);
  if(out[at]===x)return false;
  out[at]=x;
  return true;
}
function putColor(out,at,color) {
  if(!color)return false;
  const r=put(out,at,color.r),g=put(out,at+1,color.g),b=put(out,at+2,color.b);
  return r||g||b;
}

export function updateHouseLook(out,{sky,ground,fog,fogRange}) {
  // The daylight controller has already applied art.js MODEL_LIGHT/season.
  // Lambert's 1/pi is handled once on upload, as with the directional light.
  let changed=putColor(out,52,sky);
  if(putColor(out,56,ground))changed=true;
  if(putColor(out,60,fog))changed=true;
  if(put(out,55,fogRange?.near??0))changed=true;
  if(put(out,59,fogRange?.far??1))changed=true;
  if(put(out,63,fogRange?.amount??0))changed=true;
  const rows=snowCoverRows(); // snowSpace and snowRule, two vec4s at 64…71
  for(let row=0;row<2;row++)for(let i=0;i<4;i++){
    if(put(out,64+4*row+i,rows[row][i]))changed=true;
  }
  // (summer line 12-11, greens.js town) from afar the houses take their town's pale block colour: the season's colour and
  // how much of the season the table speaks for (none in winter until the winter line fills its column)
  townHouseTint(tint);
  for(let i=0;i<4;i++)if(put(out,72+i,tint[i]))changed=true;
  return changed;
}