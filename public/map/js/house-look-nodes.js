import { GREENS } from './greens.js';
import { farHouse } from './greens-nodes.js';
import { SNOW_PARTIAL, SNOW_LOOK, snowCover, snowDepth, snowTone } from './snow-cover.js';
import { standsAt, instanceOrigin } from './map-material-nodes.js';
// (winter redo) the snow on a house is the snow of the ground it stands on
const tone=()=>snowTone(normalWorld,snow); // (winter redo: the snow's own colour, by how the face is turned)
const liesOn=b=>snowCover(standsAt(b)?.toVarying()??positionWorld);
import { instanceColor, diffuseColor, normalWorld, positionLocal, positionWorld, uniform, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { Vector3, Vector4 } from 'three';
import { LOOK } from './assets/core/look.js';
import { houseLamp, houseStreet, MODEL_NIGHT, ART } from './art.js';
import { mapAttribute as attr, mapFloatAttributeOrZero } from './map-vertex-input.js';
import * as house from './look-wgsl/house.wgsl.js';

const look=LOOK.houseShade;
const v3=v=>uniform(new Vector3(...v)), v4=v=>uniform(new Vector4(...v));
const snow=v3(look.snow), board=v3(look.boardDefault), wall=v3(look.wallDefault);
const [lampLook,lampRule]=houseLamp(look); // (art.js: the model's night lights more panes, brighter)
const wallSnow=v4(look.wallSnow), lamp=v4(lampLook), lampRules=v4(lampRule);
const tileRules=[look.tileAA,look.tileWave,look.tileSeam,look.tilePaint,look.tileEave].map(v4);
const hash=wgslFn(house.houseHash), glow=wgslFn(house.houseGlow), street=wgslFn(house.houseStreet), streetGain=uniform(houseStreet()), streetWall=vec2(MODEL_NIGHT.streetWall.reach,MODEL_NIGHT.streetWall.high);
const paint=wgslFn(house.housePaint), snowColour=wgslFn(house.houseSnowColour), frost=wgslFn(house.houseRoofFrost);
const tileShade=wgslFn(house.houseTile,[hash]), window=wgslFn(house.houseWindow,[hash,glow]);
const depth=wgslFn(house.houseSnowDepth), position=wgslFn(house.houseSnowPosition), frostGain=uniform(look.roofFrost), start=uniform(look.snowStart);
const farWindows=wgslFn(house.houseFarWindows,[hash,glow]);
export const houseLookFns=Object.freeze({paint,snowColour,frost,tileShade,window,depth,position,glow,street,farWindows});
// the far blocks of a town (town-mass.js) at night: lit squares on their walls, the houses' own lamp colour
export function massLook(sh,live){
  if(!sh.mapNodes||!ART.model||!MODEL_NIGHT.on)return;
  const F=MODEL_NIGHT.far,farLamp=v4([...lampLook.slice(0,3),F.gain]),grid=v4([...F.cell,F.pane,F.lit]),low=uniform(F.low);
  sh.mapNodes('light',(U,out,b)=>{const foot=instanceOrigin(b);
    return vec4(out.rgb.add(farWindows(vec3(positionWorld.x,positionWorld.y.sub(foot.y),positionWorld.z),normalWorld,foot.xz.mul(53.7),farLamp,live(U,'uLights'),grid,low)),out.a);});
}
const spacings=new WeakMap();
const vertexPaint=b=>b.geometry.hasAttribute('color')?attr('color','vec3'):vec3(1);

export function roofLook(sh,live,tile){
  if(!sh.mapNodes)return;
  if(!spacings.has(tile))spacings.set(tile,v3([tile.roll,tile.course,tile.seam]));
  const spacing=spacings.get(tile);
  sh.mapNodes?.('colour',(U,b)=>{
    let c=frost(diffuseColor.rgb,tone(),live(U,'uRoofSnow').mul(liesOn(b)),frostGain);
    if(b.geometry.hasAttribute('aTile'))c=c.mul(tileShade(attr('aTile','vec3'),spacing,...tileRules));
    if(GREENS.on)c=farHouse(c); // (summer line 12-11, greens.js town: from afar a house is its town's pale block)
    diffuseColor.rgb.assign(c);
  });
}
export function capLook(sh,live,full){
  if(!sh.mapNodes)return;
  const end=uniform(full);
  // (winter redo) the cap's thickness by where the house stands: thin at the snow's edge, full deep in the snow
  sh.mapNodes?.('position',(U,b)=>{const at=standsAt(b);
    positionLocal.assign(position(positionLocal,attr('aSnowLift','float'),attr('aSnowSlide','vec3'),
    depth(live(U,'uRoofSnow'),at?live(U,'uSnowLies').mul(snowDepth(at)):live(U,'uSnowLies'),start,end),live(U,'uSnowSlide')));});
  sh.mapNodes?.('colour',(U,b)=>{live(U,'uRoofSnow').mul(liesOn(b)).lessThanEqual(start).discard();
    if(SNOW_LOOK.on)diffuseColor.rgb.assign(tone());});
}
export function bodyLook(sh,live){
  sh.mapNodes?.('colour',(U,b)=>{
    const c=paint(vertexPaint(b),mapFloatAttributeOrZero('aPart'),b.object.instanceColor?instanceColor:wall,mapFloatAttributeOrZero('aBoards'),board);
    const lit=snowColour(c,tone(),live(U,'uRoofSnow').mul(liesOn(b)),normalWorld.y,wallSnow);
    diffuseColor.rgb.assign(GREENS.on?farHouse(lit):lit); // (summer line 12-11, greens.js town)
  });
  sh.mapNodes?.('light',(U,out,b)=>vec4(out.rgb.add(window(vertexPaint(b),positionWorld,live(U,'uGlass','color'),live(U,'uSkyGlass','color'),lamp,
    live(U,'uLights'),lampRules)).add(street(diffuseColor.rgb,normalWorld.y,lamp,streetGain,live(U,'uLights'),positionWorld.y.sub(instanceOrigin(b).y),streetWall)),out.a));
}
export function landmarkLook(sh,live,hold,emission){
  if(!sh.mapNodes)return;
  const rules=v4([...look.landmarkSnow.slice(0,3),hold]);
  sh.mapNodes?.('colour',(U,b)=>diffuseColor.rgb.assign(snowColour(diffuseColor.rgb,tone(),live(U,'uRoofSnow').mul(liesOn(b)),normalWorld.y,rules)));
  if(emission){
    const colour=v4(emission);
    sh.mapNodes?.('light',(U,out)=>vec4(out.rgb.add(glow(colour,live(U,'uLights'))),out.a));
  }
}
