import { Color } from 'three';
import { ART, FARM_TRACK_ALBEDO, TREE_LOOK } from '../art.js';
import { GRASS_CARPET } from '../grass-carpet.js';
import { PALETTES } from '../palettes.js';
import { CROWN_HALF_WIDTH,CROWN_LOBES } from '../native-map/forest/crown.js';
import { PADDY_BASIN } from '../field-policy.js';
const rgb=hex=>new Color(hex).toArray();

// vec4-aligned rows, for both Three uniform arrays and direct WebGPU uploads.
const rows=values=>Object.freeze(values.map(v=>Object.freeze([...v,...Array.from({length:4-v.length},()=>0)])));
export const PADDY_WATER=Object.freeze({sigma:[.595,.374,.306],depth:.08,shoulder:.0042,clear:.12,under:.5,summer:[.6,.4],bare:[.12,.5],wettest:.75,
  far:{bare:1,planted:.8,summer:.08}});
const W=PADDY_WATER;
export const BANK_LOOK=rows([
  ...[0x84945c,0x8b9f60,0x899e5d,0x83945a,0xb6a15f,0x6e5c46,0x806c4c,FARM_TRACK_ALBEDO].map(rgb),
  [.44,.36,.25],[.34,.28,.20],[.015,.6,.05,PADDY_BASIN.bank],
  GRASS_CARPET.albedo.spring,GRASS_CARPET.albedo.summer,GRASS_CARPET.albedo.autumn,
  [.30,.22,.14],[.52,.40,.27],[.24,.18,.12],[.41,.32,.22],[.70*.015],
  W.sigma,[W.depth,W.clear,W.wettest,W.shoulder],[.145,.138,.091],[.35,.326,.215],[.26,.208,.125],[.2475,.232,.153],
  [W.bare[0],W.bare[1],.005,.015],
  ...['spring','summer','autumn','winter'].map(t=>rgb(PALETTES.model.look[t].pad[1])),
  [.67,.79,.86],[.86,.88,.84],[.63,.67,.71],[.34,.37,.41],[.46,.53,.62],
  [W.far.bare,W.far.planted,W.far.summer],
]);
export const TERRAIN_LOOK=rows([
  [.62,.78,.86],[1.06,1.08,.97],[.60,.56,.50],[-.10,.14,.82,.03],[.35],[.78,.96,.66],
  ...['top','forest','mtn'].flatMap(key=>['spring','summer','autumn','winter'].map(tag=>{
    const colour=PALETTES.model.look[tag][key];return rgb(Array.isArray(colour)?colour[0]:colour);
  })),
]);
const G=GRASS_CARPET;
export const GRASS_LOOK=rows([G.albedo.spring,G.albedo.summer,G.albedo.autumn,G.deep,G.dry,[G.metre,...G.patch]]);
export const LAND_LOOK=Object.freeze([...BANK_LOOK,...TERRAIN_LOOK,...GRASS_LOOK]);
export const lookBytes=table=>Float32Array.from(table.flat());
export const WOOD_COLOURS={
  conifer:{value:[0x4a6e50,0x3d6448,0x435f45,0x34514c].map(h=>new Color(h))},
  broad:{value:[0x93b468,0x6c9450,0xc0954a,0x5c5257].map(h=>new Color(h))},
  fall:{value:[0x8f9a52,0xc5a04a,0xc77a3c,0xa8503a].map(h=>new Color(h))},
};
export const CROWN_LIGHT=Object.freeze({inside:[.44,1.06,.7,1.02],optics:[.34,.14],growth:[1.2,1.24,.7],growthLift:[.02,.03,0],
  transmit:[1.05,1.1,.55],rimTint:[1,.94,.7],snow:[.58,.67,.71]});
const T=TREE_LOOK,O=T.other,Q=CROWN_LIGHT;
const liveWood=[...WOOD_COLOURS.conifer.value,...WOOD_COLOURS.broad.value,...WOOD_COLOURS.fall.value];
const forestFixed=[T.hue[0],T.hue[1],T.foliage.spring,T.foliage.summer,[O.sat,T.sat,O.gain,T.gain],
  [T.conifer,...T.wrap,+ART.model],O.shade,T.shade,O.sun,T.sun,T.warm,T.bark[1],
  Q.inside,Q.optics,Q.growth,Q.growthLift,Q.transmit,Q.rimTint,Q.snow,...CROWN_LOBES,[CROWN_HALF_WIDTH]];
export const FOREST_LIVE_ROWS=14;
export const FOREST_QUALITY_ROW=FOREST_LIVE_ROWS+forestFixed.length;
export const FOREST_LOOK_ROWS=FOREST_QUALITY_ROW+1;
const neutralForestDay=Object.freeze([1,1,1]);
export function writeForestLiveLook(out,season,day=neutralForestDay,direct=1){
  out.set(season,0);if(day.isColor)day.toArray(out,4);else out.set(day,4);out[7]=direct;
  for(let i=0;i<12;i++){
    const key=i<4?'conifer':i<8?'broad':'fall';
    (WOOD_COLOURS[key].value[i%4]??liveWood[i]).toArray(out,(i+2)*4);
  }
  return out;
}
export function writeForestLook(out,season,day,direct,tierMask=7){
  writeForestLiveLook(out,season,day,direct);
  out[FOREST_QUALITY_ROW*4]=tierMask;
  for(let i=0;i<forestFixed.length;i++)out.set(forestFixed[i],(i+FOREST_LIVE_ROWS)*4);
  return out;
}
