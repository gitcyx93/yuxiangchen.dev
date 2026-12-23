import { houseBodyNodes, houseRoofNodes, roofSnowNodes } from './map-material-nodes.js';
import { NATIVE_HOUSE_KIND } from './native-map/materials/house-landmark.js';
// Fifteen code-built building types share two material batches per type and tile.
// Local +z is the street frontage; the layout uses the full eave/porch envelope.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURF, camera, invalidateShadows } from './scene.js';
import { instanceByTile, fadeDelays } from './details.js';
import { ROOF_SNOW, ROOF_SNOW_FULL } from './kit.js';
import { ART } from './art.js';
import { HOUSE_MODELS, HOUSE_GLASS, HOUSE_SKY_GLASS, HOUSE_PLOTS } from './house-models.js';
import { DAY_UNIFORMS } from './daytime.js';
import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { pilotScale, yardTree } from './mountain.js';
import { NIIGATA_REGION, CITY_REGION_UNIFORMS } from './city-regions.js';
import { markKind } from './show-law.js';
import { SNOW_LIES, SNOW_SLIDE } from './season-blend.js';
import { CITY_DISTANCE } from './fade.js';
import { MID_TYPES, MID_TILE, midHouseModel } from './mid-houses.js';
import { MID_SWAP, FINE_REACH, FINE_SPAN } from './mid-swap.js';
import { hasPart, hasPartForm, isPartForm, partStyle, partWindows, partKey, partModel, hasFine } from './part-houses.js';
import { partPaneMaterials, glassRules } from './part-house-panes.js';
import { nameLayer } from './far-layers.js';
import { pickForm, formChoices, formMetal } from './piece-types.js';
export { HOUSE_FOOTPRINTS, HOUSE_TYPES, houseFootprint } from './house-footprints.js';
import { LOOK as ASSET_LOOK } from './assets/core/look.js';
// the design's house colours (js/assets/core/look.js albedo.house, linear) as the sRGB numbers the tables below use
const DESIGN = ASSET_LOOK.albedo.house, hexOf = (lin, k = 1) => new THREE.Color().setRGB(lin[0] * k, lin[1] * k, lin[2] * k).getHex();

// ---------- each house's own colours ----------
// Which roof a house has is the region's (settle.js: silver-grey tile on the plain and the coast, red-brown and blue
// painted metal in the snow country). What each name looks like is here: its usual colour (the far blocks of a city use
// it), and the tones a single roof takes, so a row of grey roofs is silver, dark glazed and weathered ones together:
//   slate: いぶし瓦 silver-grey (most), dark glazed tile, a weathered brown-grey · red: red-brown glazed tile and
//   painted metal, some dark maroon · terracotta: the lighter orange-brown tile · blue: painted metal, navy to
//   blue-green · flat: a concrete roof, never pure white.
// (the reds are dark red-brown: brighter, a red roof out-shouted the grey ones, the walls and the trees beside it)
// Both forms of a house (the plain one and the close-up one) take the same tone, so nothing jumps when they change.
// slate (12-09, b2-house): the design's silver-grey glazed tile #626A76 (DESIGN.md 「三、颜色」), a little blue, so under
// the map's warm light it reads silver and not the brown-grey the old #76787c turned into; its tones keep the old
// spread (silver most, a darker glazed one, a lighter weathered one, a browner replaced batch), each ×.88–1.15.
// flat (midview 12-13): a concrete roof a step under the walls (it was #d3cec1, as light as the concrete walls, and lit
// from above the top of a block read lighter than its sides, so an apartment was one pale box with no top); weathered
// concrete and the grey sheet on it, about .8 of the walls' lightness, which the sun lifts back to about the walls'
export const ROOF_COLOURS = { red: 0x6f3d33, terracotta: 0x87523a, slate: hexOf(DESIGN.tile), blue: 0x4e6a85, flat: 0xb3afa6 };
const ROOF_TONES = {
  slate: [hexOf(DESIGN.tile), hexOf(DESIGN.tile), hexOf(DESIGN.tile, .86), hexOf(DESIGN.tile, 1.22), hexOf(DESIGN.tile, .74), hexOf(DESIGN.tileShade, 1.3), 0x67696c],
  red: [0x6f3d33, 0x6f3d33, 0x66382f, 0x7a4436, 0x5c342d],
  terracotta: [0x87523a, 0x8f5c40, 0x7c4b36],
  blue: [0x4f6c88, 0x45607c, 0x587a8a, 0x3f5672, 0x4f7a76],
  flat: [0xb6b2a8, 0xaba8a0, 0xb4ac9d, 0xa7a9a4],
};
// A farmhouse's old thatch sheathed in painted steel (茅葺トタン覆い): red-brown, blue, green, chocolate
const SHEATHED = [0x7a3a2c, 0x6c3328, 0x3f5b78, 0x4a6a52, 0x5c4436];
// Which roofs are painted steel (laid in seamed sheets close up, piece-types.js) and which tile: blue is nearly always
// steel; red-brown is steel more often than glazed tile in the deep snow; a few grey roofs are bare galvalume; a
// farmhouse's great roof is now and then its sheathed thatch; a kura keeps its tile.
export function roofSystem(it) {
  const snow = (it.sy || 1) > 1, r = spot(it, 21), name = it.roof || HOUSE_FOOTPRINTS[it.type]?.roof;
  if (it.type === 'kura') return 'tile';
  if (it.type === 'farm') return r < (snow ? .5 : .3) ? 'metal' : 'tile';
  if (name === 'blue') return r < .9 ? 'metal' : 'tile';
  if (name === 'red') return r < (snow ? .7 : .35) ? 'metal' : 'tile';
  if (name === 'flat') return 'tile';
  return r < (snow ? .2 : .08) ? 'metal' : 'tile';
}
// Walls: 漆喰 white and cream plaster, 土壁 ochre earth, pale mortar, cedar board, 焼杉 burnt cedar; the big blocks
// toned concrete. Mostly light and warm (the houses stay the brightest things on the ground, show-law.js), with a dark
// timber house now and then, so neighbours differ. Boards (the weatherboards low on a wall, a shed, a deck) run from
// fresh cedar to burnt black-brown.
// (12-09, b2-house: the design's warm white plaster #EDE6D6 and pale mortar #D8C7A6, DESIGN.md; the boarded houses
// went from a light orange cedar, which made a village read as brown boxes, to the deep timber #4B3A2F and its
// weathered grey #5A524A, and are fewer: the design keeps dark wood to small faces)
const WALLS = {
  plaster: [hexOf(DESIGN.plaster), hexOf(DESIGN.plaster, .96), hexOf(DESIGN.plaster, 1.03), 0xe8dfcc], earth: [0xdcc59e, 0xd4ba8c, 0xcdb086], mortar: [hexOf(DESIGN.mortar), hexOf(DESIGN.mortar, 1.06), 0xdbcfb4, 0xd4c7ab],
  // (a boarded house's name now says only which boards it has: its plaster above them is the warm white, piece-types.js lighter)
  cedar: [hexOf(DESIGN.plaster, .97), 0xe9e0cc], burnt: [hexOf(DESIGN.plaster), 0xe6ddca], grey: [hexOf(DESIGN.plaster, .95), 0xe4dccb], concrete: [0xe4dfd2, 0xd8d4c9, 0xe6dbc8, 0xd2d5ce, 0xdccfbe],
};
// (most boards are natural cedar, fresh to weathered; the burnt black-brown ones are the accent, about one house in six,
// counting the burnt-walled houses: with half the boards dark the village read dark and heavy)
// (grey: bare boards left to weather silver, a shed's or an old barn's)
const BOARDS = [0x5e4a3a, hexOf(DESIGN.woodDeep), hexOf(DESIGN.woodOld), 0x45372e, 0x3e322b, 0x6d675f, 0x625c55, 0x78726a], LIGHT_BOARDS = [0, 0, 1, 1, 1, 2, 2, 3], WOOD_BOARDS = [0, 1, 1, 2], DARK_BOARDS = [3, 4, 4], GREY_BOARDS = [5, 6, 7];
// A wall's name is also how the house is built close up (piece-types.js): plaster and earth between the posts,
// cedar, burnt and grey boards to the eaves, mortar a modern house's pale siding.
// (shares 12-09, b2-house, after japan-look/README.md: board + white plaster about 3 in 10, beige mortar or siding 4–5
// in 10; the board-to-the-eaves house stays, one in six or seven)
const WALL_MIX = {
  old: [['plaster', .44], ['earth', .1], ['mortar', .16], ['cedar', .12], ['burnt', .06], ['grey', .12]],
  town: [['plaster', .4], ['earth', .08], ['mortar', .26], ['cedar', .12], ['burnt', .08], ['grey', .06]],
  modern: [['plaster', .34], ['mortar', .4], ['earth', .06], ['cedar', .1], ['burnt', .05], ['grey', .05]],
  store: [['plaster', 1]], big: [['concrete', 1]],
};
const WALL_KIND = { kura: 'store', shed: 'old', garden: 'old', grove: 'old', temple: 'old', home: 'modern', villa: 'modern',
  block: 'big', apartment: 'big', office: 'big', civic: 'big', school: 'big', warehouse: 'big', konbini: 'big', roadside: 'big', parking: 'big' };
// the farmsteads' walls and boards, and how much of the wall the boards cover (near-models.js FARMS, the same three)
const FARM_LOOKS = [[hexOf(DESIGN.plaster), hexOf(DESIGN.woodDeep), .42], [hexOf(DESIGN.mortar), 0x58473b, .72], [0xe8dfcc, hexOf(DESIGN.woodOld), .55]]; // (12-09: A 老屋 white over deep wood, B mortar, C)
// a number in 0..1 that belongs to the place a house stands on
export const spot = (it, n) => { const v = Math.sin(it.x * 127.1 * n + it.z * 311.7 + n * 1.7) * 43758.5453; return v - Math.floor(v); };
const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r * list.length))];
// the frame's timber close up (posts, beams, lattices: piece-built houses), over the usual dark-stained brown:
// most dark, some natural and pale, some 弁柄 red-brown, a few near black
const TIMBERS = [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1.3, 1.22, 1.12], [1.45, 1.36, 1.22], [1.18, .86, .76], [.72, .7, .7]];
const LOOK = { wall: new THREE.Color(), boards: new THREE.Color(), timber: [1, 1, 1], packed: 0, name: '' };
export function houseLook(it) {
  const tone = .95 + .1 * spot(it, 5);
  if (it.type === 'farm') { const [wall, boards, share] = pick(FARM_LOOKS, spot(it, 1)); LOOK.wall.setHex(wall); LOOK.boards.setHex(boards).lerp(LOOK.wall, (1 - share) * .25); LOOK.name = 'farm'; }
  else {
    const mix = WALL_MIX[WALL_KIND[it.type] || 'town']; let r = spot(it, 4), name = mix[0][0];
    for (const [key, share] of mix) { name = key; if ((r -= share) < 0) break; }
    LOOK.wall.setHex(pick(WALLS[name], spot(it, 6))); LOOK.name = name;
    LOOK.boards.setHex(BOARDS[pick(name === 'burnt' ? DARK_BOARDS : name === 'cedar' ? WOOD_BOARDS : name === 'grey' ? GREY_BOARDS : LIGHT_BOARDS, spot(it, 7))]);
  }
  LOOK.wall.multiplyScalar(tone);
  const t = pick(TIMBERS, spot(it, 23)), f = .92 + .16 * spot(it, 2); LOOK.timber = [t[0] * f, t[1] * f, t[2] * f];
  // (the boards go to the graphics card as one number: red, green, blue of the screen's colour, a byte each)
  const c = LOOK.boards.multiplyScalar(tone).getHex(THREE.SRGBColorSpace); LOOK.packed = c;
  return LOOK;
}
// ---------- each house's form ----------
// A village house is one of its type's forms (piece-types.js), with a tile or a steel roof. The middle-distance house
// (mid-houses.js) and the piece-built one close up (piece-houses.js) both ask here, so they are the same house: a form
// that suits its wall, and not the form and roof of a neighbour of its type where another suits.
const formed = new WeakMap(), formGrid = new Map(), FORM_CELL = 1, FORM_NEAR = .16;
export function houseForm(it) {
  let own = formed.get(it); if (own) return own;
  const type = it.type, look = houseLook(it).name, snow = (it.sy || 1) > 1, steel = roofSystem(it) === 'metal';
  let form = pickForm(type, it, spot, look, snow), metal = +(steel || formMetal(type, form));
  const i = Math.floor(it.x / FORM_CELL), j = Math.floor(it.z / FORM_CELL);
  if (type !== 'farm') { const near = [];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const o of formGrid.get(a + ',' + b) || []) if (o.type === type && Math.hypot(o.x - it.x, o.z - it.z) < FORM_NEAR) near.push(o);
    const list = formChoices(type, look, snow), i0 = Math.max(0, list.indexOf(form));
    for (let k = 1; k < list.length && near.some(o => o.form === form && o.metal === metal); k++) { form = list[(i0 + k) % list.length]; metal = +(steel || formMetal(type, form)); } }
  own = { type, x: it.x, z: it.z, form, metal }; formed.set(it, own);
  const key = i + ',' + j; (formGrid.get(key) || formGrid.set(key, []).get(key)).push(own);
  return own;
}
// whether this house, already given its form, stands as the art lab's part (city-details.js: it takes no fittings then)
export const standsAsPart = it => hasPart(it.type) || (formed.has(it) && isPartForm(it.type, formed.get(it).form));
// ---------- the middle-distance house and the icon from afar ----------
// A village house has two plain forms: the icon (house-models.js), which is what a town is made of from afar, and the
// middle-distance house (mid-houses.js), pressed from the house's piece-built form. Both are drawn; which one shows
// follows the zoom level: the middle one nearer than MID_HOUSE.swap[0], the icon beyond swap[1], and between the two
// each house changes at its own point, pixel by pixel (the icon takes the pixels the other leaves). ?midhouse=off
// keeps the icon at every distance.
// swap: from the camera to the house itself (mid-swap.js, midview 12-13), no longer the camera's distance to its target
export const MID_HOUSE = Object.freeze({ swap: MID_SWAP, enabled: new URLSearchParams(globalThis.location?.search || '').get('midhouse') !== 'off' });
const MID_HEAD_V = 'attribute float aMidSwap; uniform float uMidDist; varying float vMidK, vMidSide, vFineK;\n';
// aMidSwap: 1 the near form, -1 the icon, 2 a near form that gives way to a finer one, 3 that finer one (mid-swap.js FINE).
// metre: how long a metre is in the mesh's own units
const midVertex = metre => `
    vMidSide = 0.; vMidK = 1.; vFineK = 0.;
    #ifdef USE_INSTANCING
    vMidSide = aMidSwap;
    if ( aMidSwap != 0. ) {
      vec3 midAt = ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz; vec2 midO = midAt.xz;
      float midLot = .15 + .7 * fract( sin( dot( floor( midO * 997. ), vec2( 27.17, 61.43 ) ) ) * 43758.5453 );
      vMidK = smoothstep( midLot - .1, midLot + .1, 1. - smoothstep( ${MID_HOUSE.swap[0].toFixed(1)}, ${MID_HOUSE.swap[1].toFixed(1)}, distance( cameraPosition, midAt ) ) );
      if ( ( aMidSwap > 0. && vMidK <= 0. ) || ( aMidSwap < 0. && vMidK >= 1. ) ) gl_Position = vec4( 2., 2., 2., 1. );
      if ( aMidSwap > 1.5 ) vFineK = 1. - smoothstep( ${FINE_SPAN[0].toFixed(3)}, ${FINE_SPAN[1].toFixed(3)}, distance( cameraPosition, midAt ) / ( length( instanceMatrix[ 0 ].xyz ) * ${(FINE_REACH * metre).toFixed(5)} ) );
    }
    #endif`;
const MID_HEAD_F = 'varying float vMidK, vMidSide, vFineK;\n';
const MID_FRAGMENT = `void main() {
  if ( vMidSide != 0. ) { float midCover = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 31., vec2( .06711056, .00583715 ) ) ) );
    if ( vMidSide > 0. ? midCover >= vMidK : midCover < vMidK ) discard;
    if ( vMidSide > 1.5 && ( vMidSide > 2.5 ? midCover >= vFineK : midCover < vFineK ) ) discard; }`;
function midSwap(sh, metre = .01) {
  sh.uniforms.uMidDist = CITY_DISTANCE;
  sh.vertexShader = MID_HEAD_V + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>' + midVertex(metre));
  sh.fragmentShader = MID_HEAD_F + sh.fragmentShader.replace('void main() {', MID_FRAGMENT);
}
// (a batch whose form no house shows at this zoom level is not handed to the graphics card, nor casts a shadow)
const midBatches = [];
let lastMidDistance;
// (midview 12-13: the houses change by their own distance from the camera, mid-swap.js, so a batch is handed over while
// any of its houses can show its form: the nearest point of its tile's sphere within swap[1] for the middle form, the
// farthest beyond swap[0] for the icon; the camera's distance to its target until the sphere is known)
const midSphere = new THREE.Sphere();
// (the farthest any house takes its finer level: no house stands at twice its plain size)
const FINE_MAX = Math.min(MID_SWAP[1], FINE_REACH * .01 * FINE_SPAN[1] * 2);
function showMid(mesh, dist) {
  let near = dist, far = dist; const s = mesh.boundingSphere;
  if (s && camera?.position && !s.isEmpty() && s.radius > 0) { midSphere.copy(s).applyMatrix4(mesh.matrixWorld); const d = midSphere.center.distanceTo(camera.position); near = d - midSphere.radius; far = d + midSphere.radius; }
  mesh.visible = (mesh.userData.midSide > 0 ? near < (mesh.userData.fineForm === 'fine' ? FINE_MAX : MID_HOUSE.swap[1]) : far > MID_HOUSE.swap[0]) && (mesh.userData.fade ?? 1) > 0 && !mesh.userData.awaitsWalls;
}
// A progressive job may finish AFTER updateMidHouses and before this frame's colour/shadow pass.
// Initialise after setFade, before scene.add; never expose a mesh with yesterday's (or no) LOD.
// fineForm: 'plain' for a near form that gives way to a finer one, 'fine' for that one
const noteMid = (k, fineForm) => mesh => {
  mesh.userData.midSide = k; if (fineForm) mesh.userData.fineForm = fineForm; showMid(mesh, lastMidDistance ?? CITY_DISTANCE.value); midBatches.push(mesh);
};
// a type whose houses change, near the camera, from the icon to their own middle form
export const hasMidForm = type => MID_HOUSE.enabled && MID_TYPES.includes(type);
export function updateMidHouses(dist) {
  lastMidDistance = dist; updateCoarseShadows();
  for (const m of midBatches) showMid(m, dist);
}
const PLOT_TOP = .009; // a plot's top above its house's base (house-models.js ground())
const TONE = new THREE.Color();
export function roofTone(it, name) { const tones = it.type === 'farm' && roofSystem(it) === 'metal' ? SHEATHED : ROOF_TONES[name] || ROOF_TONES.slate; return TONE.setHex(pick(tones, spot(it, 8))).multiplyScalar(.94 + .12 * spot(it, 9)); }
const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, flatShading: true });
// at night about two windows in three light up, warm (daytime.js uLights): the panes are the models' glass colour
const GLASS = new THREE.Color(HOUSE_GLASS), SKY_GLASS = new THREE.Color(HOUSE_SKY_GLASS);
bodyMat.onBeforeCompile = sh => {
  houseBodyNodes(sh);
  sh.uniforms.uLights = DAY_UNIFORMS.uLights; sh.uniforms.uGlass = { value: GLASS }; sh.uniforms.uSkyGlass = { value: SKY_GLASS };
  sh.uniforms.uRoofSnow = ROOF_SNOW;
  // a wall or a board takes its house's own colour (house-models.js aPart; the instance colour is the wall's)
  sh.vertexShader = 'varying vec3 vGlowPos; attribute float aPart, aBoards;\n' + sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
    #ifdef USE_COLOR
    vec3 houseOwn = vec3( .91, .87, .79 );
    #ifdef USE_INSTANCING_COLOR
    vColor.rgb = color.rgb; houseOwn = instanceColor.rgb;
    #endif
    if ( aPart > 1.5 ) houseOwn = aBoards > .5 ? pow( vec3( floor( aBoards / 65536. ), mod( floor( aBoards / 256. ), 256. ), mod( aBoards, 256. ) ) / 255., vec3( 2.2 ) ) : vec3( .45, .31, .18 );
    if ( aPart > .5 ) vColor.rgb = color.rgb * houseOwn;
    #endif`).replace('#include <project_vertex>', `#include <project_vertex>
    vec4 glowP = vec4( transformed, 1. );
    #ifdef USE_INSTANCING
    glowP = instanceMatrix * glowP;
    #endif
    vGlowPos = ( modelMatrix * glowP ).xyz;`);
  sh.fragmentShader = 'uniform float uLights; uniform vec3 uGlass, uSkyGlass; varying vec3 vGlowPos;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    #ifdef USE_COLOR
    if ( uLights > 0. ) {
      float pane = 1. - smoothstep( .01, .03, min( distance( vColor.rgb, uGlass ), distance( vColor.rgb, uSkyGlass ) ) );
      float lit = step( .34, fract( sin( dot( floor( vGlowPos * 70. ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) );
      totalEmissiveRadiance += vec3( 1., .58, .22 ) * pane * lit * uLights * 1.1;
    }
    #endif`)
    // in winter snow lies on whatever faces the sky: the plots, the hedges' tops, the crowns of the trees
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .93, .95, .97 ), uRoofSnow * smoothstep( .55, .85, inverseTransformDirection( normal, viewMatrix ).y ) );`);
  sh.fragmentShader = 'uniform float uRoofSnow;\n' + sh.fragmentShader;
  midSwap(sh);
};
bodyMat.customProgramCacheKey = () => 'house-body-lights-snow-own-mid';
// one roof material: each roof carries its own colour (instance colour), so a tile's roofs of one type are one draw
// (its own colour is only a shade: the eaves' slab and the ridge are darker than the tiles)
const roofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .8, flatShading: true, side: THREE.DoubleSide });
bodyMat.userData.cityViewRole = roofMat.userData.cityViewRole = 'house'; markKind(bodyMat, 'house'); markKind(roofMat, 'house');
bodyMat.userData.nativeHouseKind = NATIVE_HOUSE_KIND.body;
roofMat.userData.nativeHouseKind = NATIVE_HOUSE_KIND.roof;
roofMat.onBeforeCompile = sh => {
  houseRoofNodes(sh,MID_TILE);
  sh.uniforms.uRoofSnow = ROOF_SNOW;
  sh.fragmentShader = 'uniform float uRoofSnow;\n' + sh.fragmentShader.replace('#include <color_fragment>',
    '#include <color_fragment>\n diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .93, .95, .97 ), uRoofSnow * .5 );'); // frost: the snow itself is the cap below
  // The middle-distance house's roof (mid-houses.js aTile: across the plane, down the slope, 1 tile / 2 steel): the
  // tiles' rolls and courses, a steel roof's seams, drawn as shade; they fade out before they are finer than a pixel.
  sh.vertexShader = 'attribute vec3 aTile; varying vec3 vTile;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vTile = aTile;');
  sh.fragmentShader = 'varying vec3 vTile;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    if ( vTile.z > 2.5 ) { float endU = vTile.x / ${MID_TILE.roll.toFixed(4)};
      diffuseColor.rgb *= mix( 1., ( .5 + .5 * cos( 6.2832 * endU ) ) * .42 + .82, 1. - smoothstep( .3, .7, fwidth( endU ) ) ); // the eave tiles' round ends (b2-house)
    } else if ( vTile.z > .5 ) {
      bool steel = vTile.z > 1.5;
      float tileU = vTile.x / ( steel ? ${MID_TILE.seam.toFixed(4)} : ${MID_TILE.roll.toFixed(4)} ), tileV = vTile.y / ${MID_TILE.course.toFixed(4)};
      float tileFine = 1. - smoothstep( .3, .7, fwidth( tileU ) ), courseFine = 1. - smoothstep( .3, .7, fwidth( tileV ) );
      float roll = steel ? smoothstep( .1, .0, abs( fract( tileU ) - .5 ) ) * -.22 + .04 : cos( 6.2832 * tileU ) * .13;
      float course = steel ? 0. : ( smoothstep( .78, 1., fract( tileV ) ) * -.2 + .04 ) * courseFine;
      diffuseColor.rgb *= 1. + roll * tileFine + course;
      vec3 tileCell = vec3( floor( tileU ), floor( tileV ), vTile.z * 7. );
      float tileOwn = steel ? 1. : .9 + .2 * fract( sin( dot( tileCell, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) + .2 * step( .94, fract( sin( dot( tileCell + 17.3, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) );
      diffuseColor.rgb *= mix( 1., tileOwn, tileFine * courseFine ); // each tile its own shade, ×.9–1.3 (b2-house)
    }`);
  midSwap(sh);
};
roofMat.customProgramCacheKey = () => 'house-roof-tile-mid';
// Snow with a thickness (the middle form of show-law.js rule 1: a simple shape, no detail). A cap lies on every face of
// the roof that looks up: the same faces drawn again, a little inside the eaves so the roof's edge still shows under
// it, raised by SNOW_CAP.thick of the model's own size (larger than life, like the house itself from afar), with sides
// down to the roof so it is a slab and not a sheet. The graphics card raises it with the winter (uRoofSnow), so it
// costs one more draw per roof batch and nothing per house; out of winter it is not there.
// In the thaw the slab slips outward over the eaves and drops as it thins (slide: how far out, of its own half-width;
// drop: how far down, of the house's height), by SNOW_SLIDE.
export const SNOW_CAP = Object.freeze({ thick: .16, inset: .93, up: .35, slide: .4, drop: .5 });
// (roof.userData.snow, a part's flat roof: its own thickness and inset, so the snow stays inside the parapet, part-houses.js)
function snowCap(roof) {
  const g = roof.index ? roof.toNonIndexed() : roof, p = g.attributes.position;
  g.computeBoundingBox(); const box = g.boundingBox, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const thick = roof.userData.snow?.thick ?? SNOW_CAP.thick * (box.max.y || 1), inset = roof.userData.snow?.inset ?? SNOW_CAP.inset;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const at = i => [cx + (p.getX(i) - cx) * inset, p.getY(i), cz + (p.getZ(i) - cz) * inset];
  const key = v => v.map(x => Math.round(x * 1e4)).join(','), edges = new Map(), position = [], lift = [], slide = [];
  const add = (v, raised) => { position.push(...v); lift.push(raised); slide.push((v[0] - cx) * SNOW_CAP.slide, (box.max.y || 1) * SNOW_CAP.drop, (v[2] - cz) * SNOW_CAP.slide); };
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    if (n.subVectors(b, a).cross(c.sub(a)).normalize().y < SNOW_CAP.up) continue;
    const tri = [at(i), at(i + 1), at(i + 2)]; tri.forEach(v => add(v, 1));
    for (let k = 0; k < 3; k++) {
      const from = tri[k], to = tri[(k + 1) % 3], id = [key(from), key(to)].sort().join('|');
      edges.set(id, edges.has(id) ? null : [from, to]); // an edge two faces share is inside the cap
    }
  }
  for (const edge of edges.values()) if (edge) { const [from, to] = edge; add(from, 1); add(to, 1); add(to, 0); add(from, 1); add(to, 0); add(from, 0); }
  const cap = new THREE.BufferGeometry();
  cap.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  cap.setAttribute('aSnowLift', new THREE.Float32BufferAttribute(lift.map(v => v * thick), 1));
  cap.setAttribute('aSnowSlide', new THREE.Float32BufferAttribute(slide, 3));
  cap.computeVertexNormals(); return cap;
}
const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: .95, flatShading: true, side: THREE.DoubleSide });
snowMat.userData.cityViewRole = 'house'; markKind(snowMat, 'house');
snowMat.onBeforeCompile = sh => {
  roofSnowNodes(sh,ROOF_SNOW_FULL);
  sh.uniforms.uRoofSnow = ROOF_SNOW; sh.uniforms.uSnowLies = SNOW_LIES; sh.uniforms.uSnowSlide = SNOW_SLIDE;
  sh.vertexShader = 'uniform float uRoofSnow, uSnowLies, uSnowSlide; attribute float aSnowLift; attribute vec3 aSnowSlide;\n' + sh.vertexShader
    .replace('#include <begin_vertex>', `#include <begin_vertex>
    float snowDepth = smoothstep( .02, ${ROOF_SNOW_FULL.toFixed(2)}, uRoofSnow ) * uSnowLies;
    transformed.y += aSnowLift * snowDepth - aSnowSlide.y * uSnowSlide * uSnowSlide;
    transformed.xz += aSnowSlide.xz * uSnowSlide;`)
    .replace('#include <project_vertex>', `#include <project_vertex>
    if ( snowDepth <= 0. ) gl_Position = vec4( 2., 2., 2., 1. );`);
  midSwap(sh);
};
snowMat.customProgramCacheKey = () => 'house-snow-cap-slide-mid';
const caps = new Map(), capOf = roof => caps.get(roof) || caps.set(roof, snowCap(roof)).get(roof);
const capBuild = build => ({ ...build, roofSnowCap: true });
const ROOF_COL = Object.fromEntries(Object.entries(ROOF_COLOURS).map(([k, hex]) => [k, new THREE.Color(hex)]));
// items: { type, x, y, z, a (turn), roof (colour name), s (scale, default 1), road (which of the plot's sides face a road:
// a bit mask of the house's own sides, 1 front +z, 2 right +x, 4 back, 8 left; default the front; piece-yard.js runs the
// fence along them) }
// every house drawn, for the ground's map of where people have built (ground.js paintSettled)
export const HOUSES_DRAWN = [];
// Where a house stands and how large it is drawn: every form of it, and what is attached to it (city-details.js), takes this pose.
export const houseScale = it => (it.s || 1) * pilotScale(it.x, it.z, 'house');
const POSE = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0), size: new THREE.Vector3() };
export function placeHouse(it, m) {
  const k = houseScale(it);
  return m.compose(POSE.at.set(it.x, SURF + (it.y ?? 0), it.z), POSE.turn.setFromAxisAngle(POSE.up, it.a ?? 0), POSE.size.set(k, k * (it.sy || 1), k)); // sy: a taller block in a city's middle
}
// Close-up forms (near-houses.js): fine = { models, materials, roofKeys, shadows(key, type), placed(type, list), made(mesh) }
// draws a second, finer form of some types in the same batches; extra(items) may add houses. Nothing set, nothing changes.
// pieces = { types: Set, yards(type) → close-up forms of the yard alone, add(type, list, place(it, matrix), roof(it)) }: the
// piece-built houses (piece-houses.js) stand in for the close-up form's house; the close-up form keeps the yard
export const HOUSE_HOOKS = { fine: null, extra: null, pieces: null };
export function drawHouses(items, rnd) {
  if (HOUSE_HOOKS.extra) items = HOUSE_HOOKS.extra(items);
  HOUSES_DRAWN.push(...items);
  const put = placeHouse;
  // (a house that stands for a piece-built scene, city-block.js: its plain form only, which gives way to the scene close
  // up by the same rule as a close-up form, fade.js NEAR_SWAP)
  const byType = new Map(), scened = new Map();
  items.forEach(it => {
    if (!HOUSE_MODELS[it.type]) throw new RangeError('Unknown house type: ' + it.type);
    const into = it.nearScene ? scened : byType; (into.get(it.type) || into.set(it.type, []).get(it.type)).push(it);
  });
  const putRoof = (it, m, i, im) => { put(it, m); im.setColorAt(i, roofTone(it, ROOF_COL[it.roof] ? it.roof : HOUSE_FOOTPRINTS[it.type].roof)); };
  const putBody = (it, m, i, im) => { put(it, m); im.setColorAt(i, houseLook(it).wall); };
  // the close-up form: each house a little lighter or darker, warmer or cooler than its neighbour; a block's walls its own concrete
  const shade = new THREE.Color(), putTint = key => (it, m, i, im) => { put(it, m); const f = .86 + .22 * spot(it, 2), w = (spot(it, 3) - .5) * .1;
    im.setColorAt(i, key === 'boards' ? shade.copy(houseLook(it).boards) : key === 'plaster' && it.type !== 'farm' ? shade.copy(houseLook(it).wall) : shade.setRGB(f * (1 + w), f, f * (1 - w))); };
  const attrs = list => list.some(it => it.cityLimit !== undefined) ? {
    aCityLimit: it => it.cityLimit ?? 1e5, aCityRegion: it => it.cityRegion || 0
  } : {};
  const bodyAttrs = list => ({ ...attrs(list), aBoards: it => houseLook(it).packed });
  const plain = { houseScale: it => houseScale(it) * Math.max(1, it.sy || 1) };
  // a type with a close-up form: each house shows the plain form from afar and the close-up one near the camera (fade.js NEAR_SWAP)
  const fine = HOUSE_HOOKS.fine, far = { ...plain, userData: { nearSwap: 'plain' } }, build = t => fine?.models[t] ? far : plain;
  // (a village house's icon gives way to its middle-distance form nearer the camera: MID_HOUSE)
  const mid = hasMidForm, side = (t, list, a, k) => mid(t) ? { ...a, aMidSwap: () => k } : a;
  const icon = t => mid(t) ? { ...build(t), beforePublish: noteMid(-1) } : build(t), middle = t => ({ ...build(t), beforePublish: noteMid(1) });
  // (a block, a shop or a row house that is the art lab's part close up: drawn by itself, in both its forms; the delays
  // are drawn here all the same, so every other house keeps its own)
  const parted = new Map(); // type → its houses that are parts, their delays, and the rest
  byType.forEach((all, t) => {
    const own = hasPart(t) ? all : hasPartForm(t) ? all.filter(it => isPartForm(t, houseForm(it).form)) : [];
    const list = own.length ? all.filter(it => !standsAsPart(it)) : all;
    if (own.length) parted.set(t, { own, list, delays: fadeDelays(own, 'always', () => rnd() * .6) });
    if (!list.length) return;
    instanceByTile(list, HOUSE_MODELS[t].body, bodyMat, putBody, 'always', true, () => rnd() * .6, false, side(t, list, bodyAttrs(list), -1), icon(t));
  });
  // A plot is its house and its yard trees (house-models.js HOUSE_PLOTS): the trees are the map's own (mountain.js
  // yardTree), each where the plot says, turned and sized with the house. Where the map has no trees the plain ones stand in.
  byType.forEach((list, t) => {
    const template = HOUSE_PLOTS[t]; if (!template?.length) return;
    // On the apartment lots the strip at the back is hidden from the street.
    // A pair beside the entry gives both sides of that street garden trees.
    const plot = t === 'block' && ART.model ? [...template,
      {x:-.068,z:.026,h:.046,kind:'broad'}, {x:.068,z:.014,h:.052,kind:'broad'}] : template;
    const bare = list.filter(it => { const k = houseScale(it), c = Math.cos(it.a ?? 0), n = Math.sin(it.a ?? 0); let planted = true;
      for (const tr of plot) planted = yardTree(it.x + (tr.x * c + tr.z * n) * k, SURF + (it.y ?? 0) + PLOT_TOP * k, it.z + (tr.z * c - tr.x * n) * k, tr.h * k, tr.kind, false, it.a ?? 0) && planted;
      return !planted; });
    if (bare.length) instanceByTile(bare, HOUSE_MODELS[t].trees, bodyMat, putBody, 'always', true, () => rnd() * .6, false, bodyAttrs(bare), plain);
  });
  byType.forEach((all, t) => {
    const delays = fadeDelays(all, 'always', () => rnd() * .6), part = parted.get(t), list = part ? part.list : all; // the cap comes in with its roof
    if (part) drawPartHouses(t, part.own, part.delays, delays, { put, attrs, bodyAttrs, plain });
    if (!list.length) return;
    instanceByTile(list, HOUSE_MODELS[t].roof, roofMat, putRoof, 'always', true, delays, false, side(t, list, attrs(list), -1), icon(t));
    instanceByTile(list, capOf(HOUSE_MODELS[t].roof), snowMat, put, 'always', false, delays, false, side(t, list, attrs(list), -1), capBuild(icon(t)));
    if (!mid(t)) return;
    // the middle-distance form: each house in its own form and roof system (houseForm), one batch per form
    const groups = new Map(); for (const it of list) { const f = houseForm(it), k = f.form * 2 + f.metal; (groups.get(k) || groups.set(k, []).get(k)).push(it); }
    for (const [k, own] of groups) { const model = midHouseModel(t, k >> 1, k & 1);
      instanceByTile(own, model.body, bodyMat, putBody, 'always', true, delays, false, side(t, own, bodyAttrs(own), 1), middle(t));
      instanceByTile(own, model.roof, roofMat, putRoof, 'always', true, delays, false, side(t, own, attrs(own), 1), middle(t));
      instanceByTile(own, capOf(model.roof), snowMat, put, 'always', false, delays, false, side(t, own, attrs(own), 1), capBuild(middle(t))); }
  });
  scened.forEach((list, t) => {
    const delays = fadeDelays(list, 'always', () => rnd() * .6), swap = { ...far, userData: { nearSwap: 'plain' } };
    instanceByTile(list, HOUSE_MODELS[t].body, bodyMat, putBody, 'always', true, delays, false, bodyAttrs(list), swap);
    instanceByTile(list, HOUSE_MODELS[t].roof, roofMat, putRoof, 'always', true, delays, false, attrs(list), swap);
    instanceByTile(list, capOf(HOUSE_MODELS[t].roof), snowMat, put, 'always', false, delays, false, attrs(list), capBuild(swap));
  });
  if (fine) byType.forEach((list, t) => {
    if (!fine.models[t]) return; fine.placed(t, list);
    const near = { ...plain, userData: { nearSwap: 'fine' }, made: fine.made };
    // a type with several close-up forms: each house takes one by where it stands, and its own shade of wall and wood
    const pieced = HOUSE_HOOKS.pieces?.types.has(t);
    if (pieced) HOUSE_HOOKS.pieces.add(t, list, put, it => roofTone(it, ROOF_COL[it.roof] ? it.roof : HOUSE_FOOTPRINTS[it.type].roof));
    const forms = (pieced && HOUSE_HOOKS.pieces.yards(t)) || fine.variants?.[t] || [fine.models[t]], groups = forms.map(() => []); list.forEach(it => groups[Math.floor(spot(it, 1) * forms.length)].push(it));
    forms.forEach((parts, v) => { const own = groups[v]; if (own.length) for (const { key, geometry } of parts)
      instanceByTile(own, geometry, fine.materials[key], fine.roofKeys.has(key) ? putRoof : fine.tintKeys?.has(key) ? putTint(key) : put, 'always', fine.shadows(key, t), () => 0, false, attrs(own), near); });
  });
  drawCityRoofs();
}

// The type's houses that are the art lab's parts (part-houses.js): one batch a part (and a part's choice of windows)
// close up, one a part from afar. A part has its own height, so sy (a taller or a lower one of the same box) is not used.
function drawPartHouses(t, list, delays, roofDelays, { put, attrs, bodyAttrs, plain }) {
  const flatten = new THREE.Matrix4(), stand = (it, m) => (put(it, m), (it.sy || 1) === 1 ? m : m.multiply(flatten.makeScale(1, 1 / it.sy, 1)));
  const swap = MID_HOUSE.enabled, groups = new Map();
  for (const it of list) { const k = partStyle(it); (groups.get(k) || groups.set(k, []).get(k)).push(it); }
  for (const [style, own] of groups) {
    const model = partModel(t, style), finer = swap && hasFine(t, style);
    const wall = (it, m, i, im) => { stand(it, m); im.setColorAt(i, model.wall); };
    const roof = (it, m, i, im) => { stand(it, m); im.setColorAt(i, model.flat ? model.deck : roofTone(it, ROOF_COL[it.roof] ? it.roof : HOUSE_FOOTPRINTS[it.type].roof)); };
    // one form of the part: k its aMidSwap, side the near form or the icon, level which near one (mid-swap.js FINE)
    const formOf = (k, side, level) => {
      const mid = a => swap ? { ...a, aMidSwap: () => k } : a, note = noteMid(side, level);
      const form = after => swap ? { ...plain, beforePublish: im => { note(im); after?.(im); } } : plain;
      // (snow: the roof the cap is laid on; a finer roof has ribs, and a cap cut up between them lay as white stripes)
      const roofs = (geometry, snow = geometry) => {
        instanceByTile(own, geometry, roofMat, roof, 'always', true, roofDelays, false, mid(attrs(own)), form());
        instanceByTile(own, capOf(snow), snowMat, stand, 'always', false, roofDelays, false, mid(attrs(own)), capBuild(form()));
      };
      return { mid, note, form, roofs };
    };
    const icon = formOf(-1, -1);
    instanceByTile(own, model.icon.body, bodyMat, wall, 'always', true, delays, false, icon.mid(bodyAttrs(own)), icon.form());
    icon.roofs(model.icon.roof);
    if (!swap) continue;
    const plainRoof = model.roof, near = (model, k, level) => {
      const { mid, note, form, roofs } = formOf(k, 1, level);
      roofs(model.roof, plainRoof);
      const sets = new Map(); for (const it of own) { const k = partWindows(it); (sets.get(k) || sets.set(k, []).get(k)).push(it); }
      for (const [k, some] of sets) {
        // the windows are laid out at once and shown with the walls they are in, which are built when the view comes near
        const waiting = new Map(), at = im => im.position.x + ',' + im.position.z, shown = new Set();
        const glass = (geometry, material) => geometry && instanceByTile(some, geometry, material, (it, m) => stand(it, m).multiply(model.local), 'always', false, delays, false,
          { ...mid(attrs(some)), aPaneKey: partKey }, { userData: glassRules(), beforePublish: im => { im.receiveShadow = true; im.userData.awaitsWalls = !shown.has(at(im)); note(im); nameLayer(im, 'houses'); (waiting.get(at(im)) || waiting.set(at(im), []).get(at(im))).push(im); } });
        const { panes, inside } = partPaneMaterials(midSwap, level);
        glass(model.windows[k].panes, panes); glass(model.inside, inside);
        instanceByTile(some, model.windows[k].body, bodyMat, wall, 'always', true, delays, false, mid(bodyAttrs(some)),
          form(im => { shown.add(at(im)); for (const g of waiting.get(at(im)) || []) { g.userData.awaitsWalls = false; showMid(g, lastMidDistance ?? CITY_DISTANCE.value); } }));
      }
    };
    near(model, finer ? 2 : 1, finer ? 'plain' : undefined);
    if (finer) near(partModel(t, style, true), 3, 'fine');
  }
}

function coloured(geometry, hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color(hex), values = [];
  g.deleteAttribute('uv');
  for (let i = 0; i < g.attributes.position.count; i++) values.push(c.r, c.g, c.b);
  g.setAttribute('color', new THREE.Float32BufferAttribute(values, 3)); return g;
}
function roofGeometry(pitched) {
  const white = g => g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  if (!pitched) { const flat = new THREE.BoxGeometry(1, .045, 1).translate(0, .9775, 0); white(flat); return flat; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -.5, .72, .5, .5, .72, .5, .5, 1, 0, -.5, .72, .5, .5, 1, 0, -.5, 1, 0,
    .5, .72, -.5, -.5, .72, -.5, -.5, 1, 0, .5, .72, -.5, -.5, 1, 0, .5, 1, 0
  ], 3));
  g.computeVertexNormals(); white(g); return g;
}
function blockGeometry(pitched) {
  const top = pitched ? .72 : .955;
  const parts = [coloured(new THREE.BoxGeometry(.91, top, .91).translate(0, top / 2, 0), 0xe6dfd0)];
  if (pitched) {
    const cap = new THREE.BufferGeometry();
    cap.setAttribute('position', new THREE.Float32BufferAttribute([
      -.455, .72, -.455, -.455, .72, .455, -.455, .975, 0,
      .455, .72, .455, .455, .72, -.455, .455, .975, 0
    ], 3));
    cap.computeVertexNormals(); parts.push(coloured(cap, 0xe6dfd0));
  }
  // Its floors as rows of broad openings, so the city is legible and lit at night. (midview 12-13: one row a block; from
  // 14 the centre of Niigata, where these blocks stand for the houses, read as plain pale boxes, the owner's 「那个楼也
  // 没有任何细节」. A row a floor, as the town's own apartments and offices now have, house-models.js band; a block is
  // stretched to its members' height, so it keeps its rows at these fractions of it: three on a flat block, two under a
  // pitched roof.)
  for (const at of pitched ? [.3, .68] : [.24, .5, .76]) parts.push(coloured(new THREE.BoxGeometry(.914, .06, .914).translate(0, top * at, 0), HOUSE_GLASS));
  const geometry = mergeGeometries(parts);
  parts.forEach(p => p.dispose()); return geometry;
}
const [regionalBodyMat, regionalRoofMat, regionalSnowMat] = [bodyMat, roofMat, snowMat].map(source => {
  const material = source.clone(); material.onBeforeCompile = source.onBeforeCompile;
  material.customProgramCacheKey = source.customProgramCacheKey;
  material.userData.cityRegionalRole = 'coarse'; return material;
}), regionalMaterials = [regionalBodyMat, regionalRoofMat];
const regionalGeometry = [false, true].map(pitched => [blockGeometry(pitched), roofGeometry(pitched)]);
// (midview 12-13) The coarse blocks cast no shadow once they are mostly gone: their colour is dithered away by
// uCityRegionDistrict (fade.js), their shadow was not, so from 12 in the centre of Niigata lay under the long shadows of
// blocks no longer there. A shadow is there or not, so it goes when half the block's pixels have (at the level's end it
// still lay whole under blocks 2 % there); the houses that take over cast their own. For every block mesh made so far and as made.
const COARSE_CAST = .5;
const COARSE = new Set();
let coarseCasting = null;
export function updateCoarseShadows(district = CITY_REGION_UNIFORMS.uCityRegionDistrict.value) {
  const cast = district < COARSE_CAST;
  let changed = cast !== coarseCasting; coarseCasting = cast;
  for (const m of COARSE) if (m.castShadow !== cast) { m.castShadow = cast; changed = true; }
  if (changed && COARSE.size) invalidateShadows();
}
function drawCityRoofs() {
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
  const put = (it, m) => m.compose(p.set(it.x, SURF + it.y, it.z), q.setFromAxisAngle(up, it.a), s.set(it.width, it.height, it.depth));
  const putRoof = (it, m, i, mesh) => { put(it, m); mesh.setColorAt(i, ROOF_COL[it.roof] || ROOF_COL.slate); };
  const build = { houseScale: it => Math.max(it.width, it.height, it.depth) };
  const own = f => (it, m, i, im) => { if (im) COARSE.add(im); return f(it, m, i, im); };
  for (const pitched of [false, true]) {
    const blocks = NIIGATA_REGION.blocks.filter(b => b.pitched === pitched);
    const attributes = { aCityRegion: () => 1, aCityLimit: b => Math.min(...b.members.map(h => h.cityLimit ?? 1e5)) };
    for (let i = 0; i < 2; i++) instanceByTile(blocks, regionalGeometry[+pitched][i], regionalMaterials[i],
      own(i ? putRoof : put), 'always', true, () => 0, false, attributes, build);
    instanceByTile(blocks, capOf(regionalGeometry[+pitched][1]), regionalSnowMat, put, 'always', false, () => 0, false, attributes, capBuild(build));
  }
}
