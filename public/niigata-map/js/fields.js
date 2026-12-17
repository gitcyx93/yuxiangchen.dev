import { riceEdges } from './yahiko-rice.js';
import { layeredRiceNodes, FIELD_MIRROR, PLANTED, fieldShade, FIELD_SNOW, TOWN } from './field-detail-nodes.js';
import { QUALITY_BUILD } from './quality.js';
import { WATER_LIGHT } from './water-light.js';
import { fieldNodes } from './map-material-nodes.js';
import { guardNativeGroundSink, registerNativeFields } from './native-map/land-source.js';
import { NATIVE_MAP_REQUESTED } from './native-map/registry.js';
import { surfaceBakeStatus } from './fine-surface.js';
// Rice fields: a patchwork of plots lying on the farmland, a little sunk between low grass ridges, readable from the overview down to the close view.
// Started from Codex's illustrated Sado trial (codex/water-study, sado-study.js), which the user liked: big parcels
// on a slightly warped survey lattice that follows the ground. Changed so they read as Niigata's rice paddies, not
// wheat: each parcel is split into a few long paddies with dark ridges (aze) between them, and the paddies change
// with the season — flooded mirrors in spring, green in summer, gold in autumn, snow in winter.
import { ART, ART_MUTE, FARM_TRACK_ALBEDO } from './art.js';
import { LOOK_COST } from './look-cost.js';
import { makePaddyMirrorBounds } from './field-mirror-visibility.js';
import { shareFieldNodes } from './field-node-cache.js';
import * as THREE from 'three';
import { freezeMapStaticMatrices } from './static-matrices.js';
import { releaseAfterUpload } from './release.js';
import { scene, controls, renderer, P, lonOf, latOf, SURF } from './scene.js';
import { visibleIndex } from './road-geometry.js';
import { D } from './data.js';
import { inPref, nearFixedSite, nearRail, nearRiver, isUnderRidge, spotRadius, spotClear } from './world.js';
import { SPOTS } from './data.js';
import { nearSiteWaterBox } from './site-ground.js';
import { SPOT_GROW_MIN, smooth } from './scale-law.js';
import { FIELD_FORM, FIELD_NEAR, FIELD_NEAR_GLSL } from './field-display.js';
import { luAt, LU } from './lu100.js';
import { heightAtXZ } from './relief.js';
import { shoreBand } from './shore.js';
import { SEASON_KEYS, SEASON_GLSL, seasonUniforms, seasonPalette, seasonWeights, landWeights, mixSeasonColour, SNOW_LIES, WIND_GLSL, windUniforms } from './season-blend.js';
import { rngFor } from './random.js';
import { optionalBake, unpackArray } from './baked-data.js';
import { sampleQuadFootprint } from './placement.js';
import { raisedFieldEligible, fitFieldToForest, PADDY_BASIN, paddyFloor, PADDY_SINK, FIELD_SINK, FIELD_BURY } from './field-policy.js';
import { forestRoadClear } from './forest-road.js';
import { farmsteadSiteIn } from './village-layout.js';
import { WITHIN, paddyRidgeMelt, markKind, RICE_WAVE, RICE_PLANTS } from './show-law.js';
import { GROUND_BLEND } from './ground-blend.js';
import { GREENS, GREEN_SEASONS } from './greens.js';


const groundY = (x, z) => SURF + heightAtXZ(x, z);
// Fields run close to the water, the roads and the places (measured 11-12: of the county's paddies a sixth each was
// lost to the margins kept round water and round places, a tenth to the roads'). Round a place only its model's own
// footprint up close is kept clear, as for the houses (settle.js offSpot): from afar the larger model stands on them.
function fieldPlaceClearance() {
  const circles = SPOTS.map(s => {
    const [x, z] = s.model ? [s.model.position.x, s.model.position.z] : P(...s.lonlat);
    return { x, z, radius: Math.min(spotRadius(s) * .5 * SPOT_GROW_MIN, spotClear(s)) };
  });
  return (x, z, pad) => !nearFixedSite(x, z, pad) && !circles.some(c => {
    const dx = x - c.x, dz = z - c.z, radius = c.radius + pad, reach = radius + 1e-9;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) return false;
    return Math.hypot(dx, dz) < radius;
  });
}

// paddies take one of N tints; a season's palette gives each tint its colour (index N is the ridges)
const N = 6;
// (the last colour of each season is the ridges between the paddies: pale, as on a bird's-eye map)
// which tint a paddy takes: broad patches of the plain ripen alike (a couple of km across, a smooth pattern), with a
// little spread between neighbours — not a coin toss per paddy, which reads as noise
const tintAt = (x, z) => {
  const f = .5 + .3 * (Math.sin(x * 1.3 + z * .7) + Math.sin(z * 1.1 - x * .5 + 1.3)) * .5 + .2 * Math.sin(x * 3.1 - z * 2.3);
  return THREE.MathUtils.clamp(Math.floor(f * N + (rngFor('paddy-tint', x.toFixed(5), z.toFixed(5))() - .5) * 2.2), 0, N - 1);
};
const PALETTE = {
  // water standing in the paddies, a few already planted and showing green rows
  spring: [0xa6def6, 0x96d6f4, 0x88cdef, 0x9ccfd8, 0xa9d39a, 0x96c886, 0x8cbc6a, FARM_TRACK_ALBEDO],
  // from bright yellow-green to a deeper green, still lighter than the woods (the darkest green on the map)
  summer: [0xe2eb68, 0xd4e258, 0xc4d84c, 0xb0cb46, 0x9cbf46, 0x88b246, 0x7fa646, FARM_TRACK_ALBEDO],
  // ripe gold all over, as on the bird's-eye maps (the brown stubble read as dull, user 11-01), from pale gold to a few
  // fields still greenish; the tints run in order (neighbouring paddies take neighbouring tints, see tintAt)
  autumn: [0xf8dc5a, 0xf3cc46, 0xecbd3a, 0xe2ae34, 0xd6b443, 0xbfb34e, 0xc29a3c, FARM_TRACK_ALBEDO],
  winter: [0xf6f8fa, 0xf0f3f6, 0xfafbfc, 0xf2f5f8, 0xeef2f5, 0xf8f9fb, 0xd6dee6, 0xe6eaee]
};
// (地面线 12-10, ?snowlook) under snow the ridges are buried: the same white as the paddies, not a grey line (was #d6dee6)
if (SNOW_LOOK.on) PALETTE.winter[N] = 0xf2f5f8;
const TRACK = N + 1; // (index N: the ridges between paddies; N + 1: the farm tracks between blocks)
const mats = Array.from({ length: N + 2 }, () => new THREE.MeshStandardMaterial({ roughness: .95, flatShading: true, side: THREE.DoubleSide })); // (two-sided: the paddies' low sides face either way)
// The model (art.js): from the middle distance out a paddy is the colour its close form comes to on screen — the clumps,
// their shade and the earth and water between them — so the plain does not change colour as the camera comes down.
// Measured in the Nagaoka pilot in autumn under the model's light: the close paddies come to about #b99e50 where the
// plain form drew #d4aa32, which is this share of the colour kept and this much of the brightness (snow keeps its white).
// The other three seasons use the same two numbers; they have not been measured.
// (light: in grey the plain's rice stood at 173 of 255 where the close paddies stand at 144; .86 brings it most of the way)
// green: under the model's warm lamp (art.js MODEL_LIGHT, MINI) spring and summer rice went to straw yellow; this much of
// the red and blue is kept so it stays a deep leaf green, and it stands a step darker (11-25, not measured).
const MODEL_FIELD = { keep: 1 - .3 * ART_MUTE, light: .86, under: '.4', green: [.76, 1, .84], greenLight: .9 };
const fieldTone = (hex, season) => { if (!ART.model) return hex; const c = new THREE.Color(hex), y = c.r * .2126 + c.g * .7152 + c.b * .0722, l = season === 'winter' ? 1 : MODEL_FIELD.light;
  const g = season === 'spring' || season === 'summer' ? MODEL_FIELD.green.map(v => v * MODEL_FIELD.greenLight) : [1, 1, 1];
  return c.setRGB((y + (c.r - y) * MODEL_FIELD.keep) * l * g[0], (y + (c.g - y) * MODEL_FIELD.keep) * l * g[1], (y + (c.b - y) * MODEL_FIELD.keep) * l * g[2]).getHex(); };
import { bare as bareWinter, SNOW_LOOK, SNOW_BARE, WINTER_LAND } from './snow-cover.js';
const colours = mats.map((m, i) => seasonPalette(m, SEASON_KEYS.map(k => i === TRACK ? PALETTE[k][i] : fieldTone(PALETTE[k][i], k))));
// SKETCH (winter redo): the paddies where no snow lies: cut stubble, wet earth, a little regrowth; pale ridges and tracks
// (地面线 12-10: under the model's lamp the first ones came to mustard, #927f41 on screen; these keep a little of the
// stubble's warmth (the brown stubble read as dull in autumn, user 11-01) but lean grey-brown; by eye, 编)
// (12-10, second pass, by the native map's whole-page picture, which is what the user sees: these came to a warm mustard
// there, #cdb58c, and the ridges to a pale grid that read as snow; now greyer, the ridges only a little lighter)
// (12-11, with the fields back on Three: up close the banks' sunlit walls came to a cream #d8c4a8 over #b09e85 paddies, the
// fields reading as trays; the ridges now take the paddies' own value and the light alone lifts them)
// (winter line 12-11, WINTER_LAND; user 12-10: 「这边也是大块饱和一样的颜色」) the six had one value and one hue (grey
// .31 to .39), so with the tints running in broad patches (tintAt) the plain was one tan sheet. Now they run, in the
// tints' order, from pale stubble through fields with green regrowth after the harvest to dark turned earth, twice the
// spread in value and near neutral (the lamp gives the warmth: the first try, R 28 over B, still came to a tan of
// saturation .27 on the page at 14); the ridges take their middle. By eye, 编.
// A first try lighter and warm came to pale trays up close: every bare paddy lighter than the withered grass round it
// (WINTER_LAND.grass, about #a59f89) and the ridges lighter again (the blocks are sunk already, PADDY_SINK; it was the
// colour). A drained paddy is damp earth and stubble: now the palest is at the ground's value and the rest below it, the
// ridges a step under the ground's grass so the light alone lifts them. (?winterland=0: the six as they were before.)
(WINTER_LAND.on ? [0xa69d86, 0x9d947d, 0x949277, 0x8b8e72, 0x8f8672, 0x7f7868, 0x9a937d, FARM_TRACK_ALBEDO]
  : [0xa49b85, 0x999179, 0xaba48d, 0x908774, 0x999881, 0xa69f88, 0x968f7a, FARM_TRACK_ALBEDO]).forEach((hex, i) => bareWinter(colours[i], hex));
Object.assign(SNOW_BARE, { paddy: 0x999179, ridge: 0x968f7a }); // (地面线 12-10: the native map's paddies and banks, as here)
const trackLinear = new THREE.Color(FARM_TRACK_ALBEDO).toArray().map(v => v.toFixed(6)).join(', ');
// (the close clumps keep the paddies' own colours: near-fields.js)
const flooded = i => i < N && i !== 3 && i !== 4;
// Close up (near-fields.js FIELD_NEAR) the fields are painted finer, by the same materials, nothing more to draw:
//   · a paddy: wet mud along the foot of its ridges, the sky on its water (more at a glancing look, a ripple with the
//     wind), and under the standing plants the dark water of summer or the drained earth of autumn;
//   · a dry field (the land-use map's other farmland): furrows of earth, light on their crests;
//   · a ridge: grass on top and down its banks, earth showing through; a farm track: earth with two wheel ruts, grass
//     down its middle and along its edges.
// It comes in with the camera's distance (FIELD_PAINT) and not at all under snow, so from afar the fields are as before.
// aPaddy: where a point lies on its piece (0 … 1 each way) and the piece's size; .5 added to the last marks a dry field.
export const FIELD_PAINT = Object.freeze({ within: [9, 22], furrow: FIELD_FORM.cropRow });
// RICE_SETTLE: how far the rice settles toward its close-up height
// RICE_NEAR: what a summer paddy close up comes to on screen, clumps, their shade and the dark water between them
// together (measured in the Nagaoka pilot, 2.4 from it: about #5a7343), as an albedo the map's light turns into that
const RICE_NEAR = 'vec3( .16, .25, .085 )', RICE_SETTLE = '.85';
const GRASS = [0x8ccc58, 0x79bb4e, 0x9ab552, 0xeef2f4].map(c => new THREE.Color(c)); // (the close-up grass's own colours, near-models.js GRASS_COLOURS)
// The model (art.js): the fine paint is the fields' own from the middle distance in, everywhere and not only in a
// close-up scene, and before the clumps come the paddy already shows a share (under) of the dark water or earth that
// lies between them — which is what makes a close paddy darker than a flat sheet of its colour.
const PAINT_WHERE = ART.model ? '1.' : 'nearScene( vFieldPosition.xz )';
const PAINT = {
  paddy: `{ float fieldDry = step( .5, vPaddy.w ); vec2 fieldSize = vec2( vPaddy.z, vPaddy.w - .5 * fieldDry ), fieldAt = vPaddy.xy * fieldSize;
    float fieldEdge = min( min( fieldAt.x, fieldSize.x - fieldAt.x ), min( fieldAt.y, fieldSize.y - fieldAt.y ) );
    float paint = uFieldNear.z * ${PAINT_WHERE} * ( 1. - fieldSeason.w ), stood = fieldNearMask( vFieldPosition.xz );
    float grain = fieldNoise( vFieldPosition.xz * 420. ), fine = fieldNoise( vFieldPosition.xz * 1700. );
    if ( fieldDry < .5 ) {
      float crop = fieldSeason.y + fieldSeason.z, wet = fieldSeason.x + fieldSeason.y;
      // in a close-up scene the paddy takes the close-up rice's deeper summer green before the clumps come (near-fields.js)
      diffuseColor.rgb = mix( diffuseColor.rgb, ${RICE_NEAR}, fieldSeason.y * .75 * paint );
      vec3 under = mix( vec3( .21, .34, .13 ), vec3( .50, .40, .24 ), fieldSeason.z / max( crop, .001 ) ) * ( .88 + .24 * grain );
      diffuseColor.rgb = mix( diffuseColor.rgb, under, ${ART.model ? 'max( stood, ' + MODEL_FIELD.under + ' * paint )' : 'stood'} * crop * .92 );
      float glance = 1. - abs( dot( normalize( vViewPosition ), normalize( ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ) ) );
      float ripple = sin( dot( vFieldPosition.xz, uWindDir ) * 1900. - uWindT * 1.6 + 6. * grain );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .86, .93, .99 ), paint * wet * ( .1 + .55 * glance * glance * glance ) * ( .85 + .15 * ripple ) * mix( 1., .15, stood * fieldSeason.y ) );
      vec3 mud = mix( vec3( .41, .33, .23 ), vec3( .30, .24, .17 ), fine );
      diffuseColor.rgb = mix( diffuseColor.rgb, mud, ( 1. - smoothstep( .0008, .0028 + .0014 * grain, fieldEdge ) ) * paint * min( 1., wet + .7 * fieldSeason.z ) * .85 );
      // the floor is not a table: low places keep dark water after the paddy is drained, and in spring humps of mud stand out of the water
      float lowland = fieldNoise( vFieldPosition.xz * 60. + 3. ), hump = smoothstep( .8, .85, lowland + .1 * grain );
      diffuseColor.rgb = mix( diffuseColor.rgb, mud * mix( .75, 1.1, hump ), paint * ( smoothstep( .58, .72, 1. - lowland ) * fieldSeason.z * .5 + hump * fieldSeason.x * .6 ) );
    } else {
      float furrow = .5 + .5 * sin( ( fieldSize.x >= fieldSize.y ? fieldAt.y : fieldAt.x ) * ${(2 * Math.PI / FIELD_FORM.cropRow).toFixed(2)} );
      vec3 soil = mix( vec3( .52, .40, .27 ), vec3( .41, .32, .22 ), grain ) * ( .7 + .4 * furrow ) * ( .93 + .14 * fine );
      diffuseColor.rgb = mix( diffuseColor.rgb, soil, paint * .92 );
    } }`,
  edge: track => `{ float paint = uFieldNear.z * ${PAINT_WHERE} * ( 1. - fieldSeason.w ), up = abs( inverseTransformDirection( normalize( vNormal ), viewMatrix ).y );
    float grain = fieldNoise( vFieldPosition.xz * 520. ), fine = fieldNoise( vFieldPosition.xz * 1900. );
    vec3 turf = seasonMix( uFieldGrass, fieldSeason ) * ( .6 + .2 * grain ) * mix( .9, 1., up ), earth = mix( vec3( .44, .36, .25 ), vec3( .34, .28, .2 ), grain );
    ${track ? `float wide = min( vPaddy.z, vPaddy.w ), across = ( vPaddy.z < vPaddy.w ? vPaddy.x : vPaddy.y ) - .5;
    float rut = ( 1. - smoothstep( .05, .12, abs( abs( across ) - .23 ) ) ), grown = max( 1. - smoothstep( .03, .13, abs( across ) ), smoothstep( .36, .47, abs( across ) ) );
    vec3 way = vec3( ${trackLinear} ) * mix( 1.08, .92, grain ) * ( .95 + .1 * fine ) * ( 1. - .26 * rut );
    vec3 piece = wide > .0001 ? mix( way, turf, clamp( grown * ( .45 + .7 * fine ), 0., 1. ) ) : mix( earth, turf, .7 );`
    : `// a bank of earth with grass on it, not a painted wall: the grass is broken down its sides, and here and there the bank has slumped to bare earth
    float broken = fieldNoise( vFieldPosition.xz * 240. ), slump = smoothstep( .64, .8, fieldNoise( vFieldPosition.xz * 75. + 9. ) );
    vec3 piece = mix( earth, turf, mix( .3 + .6 * broken, .7 + .3 * fine, smoothstep( .45, .85, up ) ) );
    piece = mix( piece, earth * ( .8 + .25 * fine ), slump * .85 );`}
    diffuseColor.rgb = mix( diffuseColor.rgb, piece, paint ); }`
};
// (summer line 12-11, greens.js; ?greens=0) what kind of field a tint is in spring, summer and autumn, shown from the
// middle distance out (map-material-nodes.js fieldNodes); the near view's paddies and plants keep the palette above
const fieldKinds = i => GREENS.on && ART.model && i < N ? GREEN_SEASONS.map(k => GREENS.fields[k][i]) : null;
mats.forEach((m, i) => {
  const palette = { value: colours[i] };
  m.onBeforeCompile = sh => {
    fieldNodes(sh,{paddy:i<N,wave:RICE_WAVE.light,planted:PLANTED[i],shade:fieldShade(i),kinds:fieldKinds(i)});
    Object.assign(sh.uniforms, seasonUniforms, windUniforms, WATER_LIGHT, { uFieldColours: palette, uSnowLies: SNOW_LIES, uFieldNear: FIELD_NEAR, uFieldGrass: { value: GRASS } });
    sh.vertexShader = `varying vec3 vFieldPosition; varying vec4 vPaddy; attribute float aSnowLift; attribute vec4 aPaddy; uniform float uSnowLies;\n${SEASON_GLSL}\n` + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vPaddy = aPaddy;
  transformed.y += aSnowLift * seasonAt( ( modelMatrix * vec4( position, 1. ) ).xyz ).w * uSnowLies;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  vFieldPosition = ( modelMatrix * vec4( transformed, 1. ) ).xyz;`);
    sh.fragmentShader = `varying vec3 vFieldPosition; varying vec4 vPaddy; uniform vec3 uFieldColours[4], uFieldGrass[4];\n${SEASON_GLSL}\n${WIND_GLSL}\n${FIELD_NEAR_GLSL}\n` + sh.fragmentShader
      .replace('#include <color_fragment>', `vec4 fieldSeason = seasonAt( vFieldPosition );
  diffuseColor.rgb = seasonMix( uFieldColours, fieldSeason );
  ${i < N ? `diffuseColor.rgb *= 1. + ${RICE_WAVE.light.toFixed(3)} * windSway( vFieldPosition.xz ) * ( fieldSeason.y + fieldSeason.z );` : ''}
  { float quiet = ( fieldSeason.y + .6 * fieldSeason.x ) * .3;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( .299, .587, .114 ) ) ), quiet ) * ( 1. - .12 * quiet ); }
  ${ART.model ? i < N ? PAINT.paddy : PAINT.edge(i === TRACK) : ''}
  #include <color_fragment>`);
    if (i < N) sh.fragmentShader = `uniform float uSnowLies;\n` + sh.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  // Match paddySnowNormal: a settled snow pillow hides the normals of the soil's coarse triangles.
  float snowShare = clamp( fieldSeason.w * uSnowLies, 0., 1. );
  float pillow = ${FIELD_SNOW.thick} * (${FIELD_SNOW.edge} + (1. - ${FIELD_SNOW.edge}) * sin(vPaddy.x * PI) * sin(vPaddy.y * PI));
  vec3 crust = vec3(vFieldPosition.x, pillow * snowShare, vFieldPosition.z);
  vec3 snowNormal = normalize(cross(dFdx(crust), dFdy(crust)));
  if (snowNormal.y < 0.) snowNormal = -snowNormal;
  normal = normalize(mix(normal, mat3(viewMatrix) * snowNormal, snowShare));`);
    if (flooded(i)) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix( .95, .35, fieldSeason.x );`);
  };
  m.customProgramCacheKey = () => 'field-season-snow-wind-paint-' + (i < N ? flooded(i) ? 'flooded' : 'dry' : i === TRACK ? 'track' : 'ridge');
  if (i >= N) m.flatShading = false;
});
// Keep the seven county-wide draws in the overview. Closer in, draw only nearby 12-unit tiles; both views share
// the same position/normal buffers and full-detail triangles. Only the tiles add small index buffers.
const FIELD_TILE = 12, TILE_DISTANCE = WITHIN.fieldTiles;
// (the near view's culling: a tile's triangles, binned by their middle into cells FIELD_CULL map units a side, each cell one
// piece the frustum test keeps or drops. A whole 12-unit tile, or even a whole plot, is wider than the close view: in the
// village scene nine in ten of the triangles drawn lay off the screen. No triangle is cut; the paint is per pixel.)
// Only in the close view (FIELD_CULL_NEAR, map units from the target): farther out a tile is mostly on the screen, and
// the fine pieces would only cost more selecting and more rewritten index as the view pans; there each piece takes its
// whole tile's sphere, so the pieces of one tile come and go together, as the tiles did.
const FIELD_CULL = 1.5, FIELD_CULL_NEAR = 20;
let cullNear = false;
function cullPieces(p, ranges, pieces) {
  const bins = new Map(), point = new THREE.Vector3(), tile = { sphere: null }, first = pieces.length, whole = new THREE.Box3();
  for (let j = 0; j < ranges.length; j += 2) for (let v = ranges[j]; v < ranges[j + 1]; v += 3) {
    const x = (p[3 * v] + p[3 * v + 3] + p[3 * v + 6]) / 3, z = (p[3 * v + 2] + p[3 * v + 5] + p[3 * v + 8]) / 3;
    const key = (Math.floor(x / FIELD_CULL) + 32768) * 65536 + Math.floor(z / FIELD_CULL) + 32768;
    let bin = bins.get(key); if (!bin) bins.set(key, bin = []); bin.push(v);
  }
  for (const starts of bins.values()) {
    const indices = new Uint32Array(starts.length * 3), box = new THREE.Box3(); let n = 0;
    for (const v of starts) for (let k = 0; k < 3; k++) { indices[n++] = v + k; box.expandByPoint(point.fromArray(p, 3 * (v + k))); }
    // (as the tiles had it: room above for the snow and the plants)
    box.max.y += Math.max(FIELD_SNOW.thick, RICE_PLANTS.tall); whole.union(box);
    const own = box.getBoundingSphere(new THREE.Sphere());
    pieces.push({ indices, get sphere() { return cullNear ? own : tile.sphere; } });
  }
  if (pieces.length > first) tile.sphere = whole.getBoundingSphere(new THREE.Sphere());
}
// The rice itself, up close (show-law.js RICE_PLANTS): each paddy's top drawn again in a few layers one above the
// other, each layer only where a plant stands and narrower toward the tips, so the rows have a height and a shade at
// their feet. How tall follows the season where the paddy lies (seedlings, full, ripe, none); every plant is its own
// and moves on its own in the wind (the shader below).
const plants = new THREE.Group(); plants.name = 'fields-rice'; plants.visible = false; markKind(plants, 'field');
plants.matrixAutoUpdate = plants.matrixWorldAutoUpdate = false;
const plantMats = new Map();
function plantMaterial(i, layer) {
  const id = i + ':' + layer; if (plantMats.has(id)) return plantMats.get(id);
  const m = new THREE.MeshStandardMaterial({ roughness: .95, flatShading: false }), up = (layer + 1) / QUALITY_BUILD.riceLayers, palette = { value: colours[i] };
  m.onBeforeCompile = sh => {
    layeredRiceNodes(sh,up,RICE_PLANTS,FIELD_FORM.reach,{planted:PLANTED[i],shade:fieldShade(i),instances:layer===-1?QUALITY_BUILD.riceLayers:0});
    Object.assign(sh.uniforms, seasonUniforms, windUniforms, { uFieldColours: palette, uFieldNear: FIELD_NEAR });
    sh.vertexShader = `varying vec3 vRicePlace; varying float vRiceUp, vRiceGrown; varying vec4 vRiceSeason; varying vec2 vPlant; attribute float aSnowLift; attribute vec2 aPlant; attribute vec4 aPaddy; varying float vRiceNear, vRiceDeep;\n${SEASON_GLSL}\n${WIND_GLSL}\n${FIELD_NEAR_GLSL}\n` + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vRicePlace = ( modelMatrix * vec4( position, 1. ) ).xyz; vRiceSeason = seasonAt( vRicePlace );
  vRiceGrown = dot( vRiceSeason, vec4( .32, 1., .92, 0. ) ); vRiceUp = normal.y * step( .0005, aSnowLift ); vPlant = aPlant;
  // where the close-up clumps stand (near-fields.js) these layers sink and thin out to nothing; a dry field has none
  vRiceNear = fieldNearMask( vRicePlace.xz );
  // in a close-up scene, as the fine paint comes in, the rice already settles toward the close-up rice's height and green
  vRiceDeep = uFieldNear.z * nearScene( vRicePlace.xz );
  float riceHeight = ${RICE_PLANTS.tall.toFixed(4)} * vRiceGrown * ${up.toFixed(4)} * mix( 1., ${(FIELD_FORM.riceTall / RICE_PLANTS.tall).toFixed(3)}, max( vRiceNear, vRiceDeep * ${RICE_SETTLE} ) );
  transformed.y += riceHeight;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  if ( vRiceGrown < .04 || vRiceNear > .97 || aPaddy.w >= .5 ) gl_Position = vec4( 2., 2., 2., 1. );`);
    sh.fragmentShader = `varying vec3 vRicePlace; varying float vRiceUp, vRiceGrown; varying vec4 vRiceSeason; varying vec2 vPlant; varying float vRiceNear, vRiceDeep; uniform vec3 uFieldColours[4];\n${SEASON_GLSL}\n${WIND_GLSL}\n` + sh.fragmentShader
      .replace('#include <color_fragment>', `if ( vRiceUp < .5 ) discard;
  // Each plant is its own (user 11-12: the same spacing, the same shape and the same move everywhere read as a print).
  // Rows in the paddy's own frame, along its long side (a shift of 100 marks the other way round), but a plant stands
  // anywhere along its stretch of the row and a little off it, one in ten is missing, and each has its own size, its
  // own height and three blades that leave the root their own ways and part toward the tips. Each also moves on its
  // own: the gust that crosses the plain bends it by its own stiffness, and it flutters to its own beat.
  vec2 ricePlace = vPlant.x >= 100. ? vec2( vPlant.y, vPlant.x - 100. ) : vPlant;
  // (a full crop is thick: plants close along the row and touching across it, so the paddy is a deep green pile with
  // furrows of shade between the rows, not dots on a floor; user 11-12)
  vec2 riceRow = ricePlace * vec2( ${RICE_PLANTS.rows.toFixed(1)}, ${(RICE_PLANTS.rows * 1.7).toFixed(1)} ), riceHome = floor( riceRow );
  float riceGust = windSway( vRicePlace.xz ), riceOpen = smoothstep( .2, .9, vRiceGrown ), riceOdd = -1., riceAt = 0.;
  for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) {
    vec2 cell = riceHome + vec2( float( i ), float( j ) );
    vec3 own = fract( sin( vec3( dot( cell, vec2( 12.9898, 78.233 ) ), dot( cell, vec2( 39.346, 11.135 ) ), dot( cell, vec2( 73.156, 52.235 ) ) ) ) * 43758.5453 );
    float other = fract( own.x * 7.13 + own.y * 3.71 ), tip = ${up.toFixed(4)} / ( .55 + .45 * own.z );
    if ( other < .04 || tip > 1. ) continue;
    float sway = riceGust * ( .5 + own.y ) + uWind * .35 * sin( uWindT * ( 2.2 + 2.6 * own.x ) + 6.283 * own.z );
    vec2 root = cell + .5 + ( own.xy - .5 ) * vec2( .28, .9 ) + vec2( .86, .5 ) * sway * ${(RICE_PLANTS.lean * .6).toFixed(3)} * tip * tip;
    float blade = mix( .10, .36, riceOpen ) * ( .75 + .5 * other ) * ( 1. - .55 * tip ) * ( 1. - vRiceNear );
    // ripe, the ears hang: the tips go further out, each its own way
    float reach = tip * ( .2 + .25 * own.z ) * riceOpen + .35 * tip * tip * tip * vRiceSeason.z;
    for ( int k = 0; k < 4; k ++ ) {
      float turn = 6.283 * ( own.x + float( k ) / 4. ) + 2. * own.y;
      if ( length( riceRow - root - vec2( cos( turn ), sin( turn ) ) * reach ) < blade ) { riceOdd = own.x; riceAt = tip; }
    }
  }
  // under a grown crop the floor is not seen: the lowest layer is the shade between the plants
  if ( riceOdd < 0. ) { if ( ${layer === 0 ? 'riceOpen > .55 && vRiceNear < .5' : 'false'} ) { riceOdd = .5; riceAt = -.45; } else discard; }
  // the paddy's own colour of the season, so the plants and the field under them are one field; ripe, the ears at the
  // top are a brighter gold than the leaves under them
  // no two plants one green: lighter and darker, toward yellow or toward a deeper green
  vec3 riceOwn = seasonMix( uFieldColours, vRiceSeason ) * ( .84 + .3 * riceOdd ) * mix( vec3( 1.05, 1., .86 ), vec3( .86, 1.02, .9 ), fract( riceOdd * 5.3 ) );
  riceOwn = mix( riceOwn, ${RICE_NEAR} * ( .84 + .3 * riceOdd ), vRiceSeason.y * .75 * vRiceDeep );
  riceOwn = mix( riceOwn, vec3( .47, .70, .33 ), vRiceSeason.x ); // (in spring that colour is the water's: the seedlings are green)
  diffuseColor.rgb = mix( riceOwn, riceOwn * vec3( 1.16, 1.04, .7 ), vRiceSeason.z * smoothstep( .45, .85, riceAt ) );
  diffuseColor.rgb *= mix( .66, 1.06, riceAt ); // shade at the feet, light on the tips
  #include <color_fragment>`);
  };
  m.customProgramCacheKey = () => 'field-rice-thick-near-' + layer;
  plantMats.set(id, m); return m;
}
// Snow with a thickness on the paddies (the same rule as the roofs, houses.js SNOW_CAP): in winter each paddy swells
// into a low pillow, thick in its middle and `edge` of that along its sides, so the ridges between them lie in
// grooves. Raised by the graphics card with the winter where the paddy lies; no more draws, nothing per paddy.
export { FIELD_SNOW }; // (field-detail-nodes.js: the WebGPU shader shades the pillow by it)
const pillow0 = (i, j) => FIELD_SNOW.thick * (FIELD_SNOW.edge + (1 - FIELD_SNOW.edge) * Math.sin(Math.PI * i / 4) * Math.sin(Math.PI * j / 4));
// (地面线 12-10, ?snowlook) one sheet of snow over a block, the ridges buried in it (field-policy.js FIELD_BURY): a paddy's snow lies nearly flat,
// `flat` of the pillow's full thickness, keeping `swell` of its rise (the light keeps as much, field-detail-nodes.js
// FIELD_SHEET.pillow); a ridge's top takes the same sheet less `hump` of its bank's height under it, so over a ridge
// the snow rises a little (bank × (1 − hump)) where before it sank into a groove between two pillows. By eye, 编.
const sheetLift = FIELD_SNOW.thick * FIELD_BURY.flat;
const pillow = SNOW_LOOK.on ? (i, j) => sheetLift + (pillow0(i, j) - sheetLift) * FIELD_BURY.swell : pillow0;
const ridgeLift = SNOW_LOOK.on ? sheetLift - PADDY_BASIN.bank * FIELD_BURY.hump : 0;
const overview = new THREE.Group(), tiles = new THREE.Group();
overview.name = 'fields-overview'; tiles.name = 'fields-tiles'; tiles.visible = false;
markKind(overview, 'field'); markKind(tiles, 'field');
for (const g of [overview, tiles]) g.matrixAutoUpdate = g.matrixWorldAutoUpdate = false;
const ridges = SEASON_KEYS.map(k => new THREE.Color(PALETTE[k][N]));
const paddies = SEASON_KEYS.map(k => {
  const c = new THREE.Color(0); for (let i = 0; i < N; i++) c.add(new THREE.Color(PALETTE[k][i]));
  return c.multiplyScalar(.97 / N);
});
let ridgeK = -1;
// from afar the pale ridges between the paddies melt into the paddies' own colour: the plain reads as broad fields
// of one colour instead of a busy white grid; the ridges come back as you come closer (main.js calls this each frame)
const rowPaint = ART.model;
let updateEdges;
export function layMapFields(){
  const edges = rowPaint ? riceEdges(TOWN, controls) : null;
  buildFields(edges);
  updateEdges = edges?.build(scene);
}
export function updateFields(dist) {
  tiles.visible = dist < TILE_DISTANCE; overview.visible = !tiles.visible; cullNear = dist < FIELD_CULL_NEAR; plants.visible = !rowPaint && dist < RICE_PLANTS.within;
  updateEdges?.(dist);
  const k = paddyRidgeMelt(dist);
  if (Math.abs(k - ridgeK) >= .005) {
    ridgeK = k;
    // Blend each season's ridge before the spatial season mix, so zooming cannot jump to the target colour.
    colours[N].forEach((c, i) => c.copy(ridges[i]).lerp(paddies[i], k));
  }
  mixSeasonColour(mats[N].color, colours[N]); mixSeasonColour(mats[TRACK].color, colours[TRACK]);
  mats.forEach((m, i) => { m.roughness = flooded(i) ? .95 * (1 - landWeights[0]) + .35 * landWeights[0] : .95; });
  FIELD_NEAR.value.set(controls.target.x, controls.target.z, ART.model ? 1 - smooth(dist, ...FIELD_PAINT.within) : 0, 0);
  FIELD_MIRROR.wanted = FIELD_NEAR.value.z > 0 && landWeights[3] < .98;
}

// cells of the plots, so houses and trees can keep off them (details.js)
const taken = new Set(), CELL = .08;
// every plot laid (corners q, middle, which way its paddies run), for things placed along them (settle.js)
export const PARCELS = [];
let filling = false; // (laying the finer pass at the villages' edge: those parcels carry fill: true)
// edge(quad, kind, heightAt): told of every ridge ('ridge') and farm track ('track') as it is laid, for what grows on
// them close up (near-ground.js)
export const FIELD_HOOKS = { edge: null };
// ?fieldtrack=all: a farm track all round every block, as before the fifth round (b5), to compare (lay)
const TRACKS_ALL = new URLSearchParams(location.search).get('fieldtrack') === 'all';
export const inField = (x, z) => taken.has(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
// How the sides of the ridges and of a block's farm tracks lean (second round, 12-09: they stood as near-vertical olive
// walls, .55 of their depth out). ridge: the art lab's bund keeps a walking crest .205 m either side of its middle and
// its clay shoulders run out to .52 m (aze-gap.mjs, 原), .315 m of shoulder over the map's .19 m bank (PADDY_BASIN.bank
// .0028 at TOWN.metre .015): 1.7. track: the block's outer bank down to the ground, a grassy slope of about 24° (ours).
// reach: no side runs out further than 1.9 m (ours; was 1.3 m. b5: a terrace step is up to about .65 m now; a bank down to the meadow leans at about 24° and reads as a grass slope, not a wall, instead of spreading over the
// block below). depth: the deepest side the shader is told of (aPaddy.w of a side).
export const BANK_SLOPE = Object.freeze({ ridge: 1.7, track: 2.2, reach: .028, depth: .05 });

// The plots' layout is baked (tools/bake-fields.cjs -> data/fields-layout.json, user 11-14: measure, then bake what
// costs): finding where a plot fits (farmland under it, clear of the rivers, the roads, the places and the ridges,
// corners drawn in to the bank) was most of the fields' start-up time. The bake keeps each plot laid: its corners, its
// middle (which seeds its paddies), how much the ground rises under it, whether it is dry, and whether it fills a
// village edge. Both passes replay in their original order. Without a compatible file, or with ?bakeFields, the
// search runs as it always did.
export const FIELD_CACHE_VERSION = 2, FIELD_PLOT_SIZE = 13; // x, z, rise, four corners, dry, fill
export const fieldBakeMode = new URLSearchParams(location.search).has('bakeFields');
let bakedPlots = null; const laidPlots = [];
export async function loadFieldCache() {
  if (fieldBakeMode || ['bakeTerrain', 'bakeForest'].some(k => new URLSearchParams(location.search).has(k))) return;
  bakedPlots = await optionalBake('data/fields-layout.json', async d => {
    if (d.version !== FIELD_CACHE_VERSION || !Number.isInteger(d.count) || d.count < 0 || d.count > 2e5) throw Error('Invalid fields cache');
    const a = await unpackArray(d.plots, Float64Array, d.count * FIELD_PLOT_SIZE);
    if (a.some(v => !Number.isFinite(v))) throw Error('Invalid cached plot');
    for (let k = 0; k < a.length; k += FIELD_PLOT_SIZE) {
      if (![0, 1].includes(a[k + 11]) || ![0, 1].includes(a[k + 12])) throw Error('Invalid cached plot flags');
    }
    return a;
  });
}
export const fieldBakeData = () => Float64Array.from(laidPlots);
export function buildFields(edges=null) {
  const hasNativeBake = NATIVE_MAP_REQUESTED && !!bakedPlots && surfaceBakeStatus().ready;
  const offPlace = fieldPlaceClearance();
  const ok = (x, z, pad) => inPref(lonOf(x), latOf(z)) && !shoreBand(x, z) && offPlace(x, z, pad) && !nearRiver(x, z, .035) && forestRoadClear(x, z, .006) && !isUnderRidge(x, z);
  const G = D.landuse, [x0, z0] = P(G.west, G.north), [x1, z1] = P(G.west + G.cellLon * Math.max(...G.rows.map(r => r.length)), G.north - G.cellLat * G.rows.length);
  const batch = renderer.isWebGPURenderer && !renderer.backend?.isWebGLBackend;
  const mirrorBounds = batch && LOOK_COST.mirrorVisible ? makePaddyMirrorBounds() : null;
  const buffers = Array.from({ length: N + 2 }, () => []), chunks = new Map(), lifts = new Map(buffers.map(b => [b, []])), rows = new Map(buffers.map(b => [b, []])), rims = new Map(buffers.map(b => [b, []]));
  const unit = v => Math.round(Math.max(0, Math.min(1, v)) * 65535);
  // (b6, field-policy.js PADDY_SINK) the plain's paddy blocks are sunk; the ground leaves a hole under them (WebGPU's
  // node materials only: the WebGL ground has no hole, so there they stay as they were)
  const sinkOn = FIELD_SINK.on && !!renderer.isWebGPURenderer, sinkBlocks = [];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const at = (q, u, v) => mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v);
  // a quad draped over the ground, lifted a little; subdivided so it follows the relief
  // heightAt(x, z): the surface; wall: how far its sides reach down; paddy: a paddy's floor (it carries the snow and
  // the rice: `paddy` is { along, across, turn }, its size and which way its rows run, for the plants' places)
  // dry: the piece is a dry field (marked in aPaddy). A side leans outward toward its foot (slope: so many times its
  // depth, but no further out than BANK_SLOPE.reach), so a ridge is a low bank with sloping sides, not a wall. A side's
  // aPaddy is (1 if it faces out of the block else 0, how far down it, 0, its whole depth / BANK_SLOPE.depth): the
  // shader puts clay at a ridge's foot toward the water and grass down a block's outer bank by it.
  function patch(q, target, heightAt, ranges, wall = 0, paddy = null, dry = false, slope = BANK_SLOPE.ridge, outside = null, wet = false, flush = false) {
    if (paddy && !dry) edges?.lay(q, at, heightAt, paddy);
    const start = target.length / 3, points = [], snow = [], place = [], snowOut = lifts.get(target), rowOut = rows.get(target), rimOut = rims.get(target);
    // (b6) flush: a sunk block's grass edge, level with the meadow; its top carries 1 for its size (the shader gives it the
    // meadow's grass, map-material-nodes.js fieldNodes)
    const sizeU = flush ? 65535 : unit(Math.min(.499, Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]))), sizeV = unit(Math.min(.499, Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1])) + (dry ? .5 : 0));
    // as many steps each way as the piece is long (a ridge is one step wide), so the county's fields stay light
    const len = (i, j) => Math.hypot(q[j][0] - q[i][0], q[j][1] - q[i][1]), steps = l => Math.max(1, Math.min(4, Math.round(l / .06)));
    const nu = steps(len(0, 1)), nv = steps(len(0, 3)), row = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [x, z] = at(q, i / nu, j / nv); points.push([x, heightAt(x, z), z]); snow.push(paddy ? pillow(4 * i / nu, 4 * j / nv) : target === buffers[N] && !flush ? ridgeLift : 0);
      place.push(paddy ? [paddy.shift[0] + i / nu * paddy.along, paddy.shift[1] + j / nv * paddy.across] : [0, 0]);
    }
    if(mirrorBounds&&paddy&&!dry)mirrorBounds.add(points,snow);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      target.push(...points[a], ...points[c], ...points[b], ...points[b], ...points[c], ...points[d]);
      snowOut.push(snow[a], snow[c], snow[b], snow[b], snow[c], snow[d]);
      for (const k of [a, c, b, b, c, d]) { rowOut.push(...place[k]); rimOut.push(unit((k % row) / nu), unit(Math.floor(k / row) / nv), sizeU, sizeV); }
    }
    const mid = at(q, .5, .5);
    // a side all round (wall: how far down it reaches): a ridge's or a track's bank
    if (wall > 0) {
      const reach = Math.min(wall * slope, BANK_SLOPE.reach), deep = unit(wall / BANK_SLOPE.depth), ends = [];
      // (地面线 12-10, ?snowlook) a buried ridge's side toward its paddies rises from the snow sheet, not from the floor:
      // its foot is lifted with the sheet, so above the snow it leans gently and lies lit like its top; stood on the
      // floor, its steep top showed through the sheet as a dark line along one side. A side down to the meadow stays
      // (the meadow's snow has no thickness).
      const footLift = m => SNOW_LOOK.on && target === buffers[N] && !flush && !m ? sheetLift : 0;
      // (b5) a side facing out of the block (outside(x, z) at its foot) is marked in aPaddy.x: the meadow's grass runs
      // down it to the ground, no clay toe
      const side = (a, b, sa, sb, footA, footB, meadow) => { // one quad of a side: a, b on top, their feet out and down
        target.push(...a, ...b, ...footA, ...b, ...footB, ...footA);
        for (const foot of [0, 0, 1, 0, 1, 1]) rimOut.push(meadow, foot ? 65535 : 0, 0, deep);
        const f = footLift(meadow); snowOut.push(sa, sb, f, sb, f, f); // the foot of the side stays (but see footLift)
        rowOut.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      };
      [[0, 1, nu], [nu, row, nv], [row * nv + nu, -1, nu], [row * nv, -row, nv]].forEach(([first, step, count]) => { // the four edges, in grid order, round the piece
        const [fx, , fz] = points[first], [lx, , lz] = points[first + count * step];
        let ox = lz - fz, oz = fx - lx; const ol = Math.hypot(ox, oz) || 1, out = ((fx + lx) / 2 - mid[0]) * ox + ((fz + lz) / 2 - mid[1]) * oz < 0 ? -1 : 1;
        // (b5) a side down to the meadow leans as a block's outer bank does (BANK_SLOPE.track), whatever the piece
        // (b6) a sunk block's side down to its water is marked .25: the wet clay bank (map-material-nodes.js fieldNodes)
        const meadow = outside?.((fx + lx) / 2 + ox * out * .003 / ol, (fz + lz) / 2 + oz * out * .003 / ol) ? 65535 : wet ? 16384 : 0, far = meadow ? Math.min(wall * BANK_SLOPE.track, BANK_SLOPE.reach) : reach;
        ox *= out * far / ol; oz *= out * far / ol; ends.push([first, first + count * step, ox, oz, meadow]);
        for (let t = 0; t < count; t++) {
          const a = points[first + t * step], b = points[first + (t + 1) * step];
          side(a, b, snow[first + t * step], snow[first + (t + 1) * step], [a[0] + ox, a[1] - wall, a[2] + oz], [b[0] + ox, b[1] - wall, b[2] + oz], meadow);
        }
      });
      // (second round) the corners: where two sides lean out their own ways a wedge between them is filled, so the bank
      // runs round the corner instead of leaving a notch
      ends.forEach(([, last, ox, oz, meadow], k) => { const [, , px, pz, next] = ends[(k + 1) % 4], c = points[last], top = snow[last], m = Math.max(meadow, next);
        target.push(...c, c[0] + px, c[1] - wall, c[2] + pz, c[0] + ox, c[1] - wall, c[2] + oz);
        rimOut.push(m, 0, 0, deep, m, 65535, 0, deep, m, 65535, 0, deep); snowOut.push(top, footLift(m), footLift(m)); rowOut.push(0, 0, 0, 0, 0, 0); });
    }
    ranges.push(start, target.length / 3);
  }
  function subdivide(q, depth) {
    if (depth < 3) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++)
      parcel([at(q, i / 2, j / 2), at(q, (i + 1) / 2, j / 2), at(q, (i + 1) / 2, (j + 1) / 2), at(q, i / 2, (j + 1) / 2)], depth + 1);
  }
  const blocked = q => { for (let j = 0; j <= 6; j++) for (let i = 0; i <= 6; i++) if (!ok(...at(q, i / 6, j / 6), .02)) return true; return false; };
  function pullClear(q) {
    const [cx, cz] = at(q, .5, .5);
    for (const more of [0, .12, .25]) {
      const pulled = q.map(([px, pz]) => {
        let t = more; while (t < .75 && !ok(cx + (px - cx) * (1 - t), cz + (pz - cz) * (1 - t), .02)) t += .07;
        return [cx + (px - cx) * (1 - t), cz + (pz - cz) * (1 - t)];
      });
      if (!blocked(pulled)) return pulled;
    }
    return null;
  }
  function parcel(q, depth = 0) {
    const [x, z] = at(q, .5, .5);
    const random = rngFor('paddy-parcel', x.toFixed(5), z.toFixed(5));
    // farmland where the 100 m land-use map says paddies (or other fields) cover most of the plot
    let farm = 0, other = 0, clear = true, footprint;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const c = luAt(...at(q, (i + .5) / 5, (j + .5) / 5)); if (c === LU.PADDY || c === LU.FARM) farm++; if (c === LU.FARM) other++; }
    const dry = other * 2 > farm; // mostly the land-use map's other farmland: a dry field (drawn as one only close up)
    if (farm < (depth ? 15 : 8)) return;
    if (farm < 18 && depth < 3) clear = false; // a mixed plot: try its quarters
    // a farmstead's ground among the paddies (village-layout.js FARMSTEAD): its quarters are tried, the smallest left out
    { const xs = q.map(p => p[0]), zs = q.map(p => p[1]);
      if (farmsteadSiteIn(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), rngFor, luAt, LU)) { if (depth < 3) { subdivide(q, depth); return; } return; } }
    // Something in the way (a river, a place, a forest road): a whole plot tries its quarters; the smallest draws its
    // corners in until it is clear, so the fields run up to the bank or the road at its own angle instead of stopping a
    // whole square short of it (user 11-12).
    if (clear && blocked(q)) { const pulled = depth < 3 ? null : pullClear(q); if (pulled) q = pulled; else clear = false; }
    if (clear) { footprint = sampleQuadFootprint(heightAtXZ, q); clear = Number.isFinite(footprint.max) && footprint.rise <= .16 && footprint.slope <= .33; }
    if (!clear) {
      subdivide(q, depth);
      return;
    }
    // A forest corner may be outside the actual inset plot. If woodland still
    // crosses the plot, keep only its clear quarters instead of discarding all.
    const fitted = fitFieldToForest(q, (px, pz) => luAt(px, pz) === LU.FOREST, 0); // (no verge: blocks lie side by side, a farm track between them)
    if (!fitted) { subdivide(q, depth); return; }
    const edgeLength = (a, b) => Math.hypot(fitted[b][0] - fitted[a][0], fitted[b][1] - fitted[a][1]);
    const width = Math.min(edgeLength(0, 1), edgeLength(3, 2));
    const depthSize = Math.min(edgeLength(0, 3), edgeLength(1, 2));
    if (!raisedFieldEligible({ width, depth: depthSize, rise: footprint.rise, slope: footprint.slope, farmShare: farm / 25 })) {
      subdivide(q, depth); return;
    }
    q = fitted;
    lay(q, x, z, footprint.rise, dry, random);
  }
  // one plot laid out as paddies, ridges and farm tracks (q: its corners; x, z: its middle as first found)
  function lay(q, x, z, rise, dry, random = rngFor('paddy-parcel', x.toFixed(5), z.toFixed(5))) {
    laidPlots.push(x, z, rise, ...q.flat(), dry ? 1 : 0, filling ? 1 : 0);
    // (b6) a sunk block (a plain's paddies, field-policy.js PADDY_SINK): its floors lie level, `sink` under its lowest
    // ground; its edge strips lie level with the meadow (rim) and their sides, and the ridges', run down to the water
    const sink = sinkOn && !dry && rise <= PADDY_SINK.plain ? PADDY_SINK.depth : 0; if (sink) sinkBlocks.push(q);
    let blockLow = Infinity; // (a sunk block's lowest ground under its paddies, once they are cut)
    const sunkFloor = low => low + PADDY_BASIN.floor - sink, rim = (px, pz) => groundY(px, pz) + PADDY_BASIN.floor;
    const edgeLength = (a, b) => Math.hypot(q[b][0] - q[a][0], q[b][1] - q[a][1]);
    // Assign the whole parcel to one tile, so its paddies and ridges stay together without cutting any triangles.
    const key = Math.floor(x / FIELD_TILE) + ',' + Math.floor(z / FIELD_TILE);
    if (!chunks.has(key)) chunks.set(key, Array.from({ length: N + 2 }, () => []));
    const chunk = chunks.get(key);
    // Basins: the paddies' floors lie low and level, the ridges stand round them (field-policy.js PADDY_BASIN).
    // On a slope each paddy levels its own floor, so a block steps down the hill as terraces. Fifth round (b5, 12-09,
    // user: flat ground a little sunk, not trays): the floors lie on the ground; a ridge stands `bank` over the higher
    // floor beside it and a farm track `track` over it, and each side runs down to the ground itself. They stood by the
    // whole block's rise before (ground + floor + rise + bank), so every block was a tray with a wall round it.
    // The pieces are laid once all the block's floors are known (`laid`), in the order they were cut.
    const floors = [], laid = [], crest = (dry ? PADDY_BASIN.dry : PADDY_BASIN.bank) * (GROUND_BLEND.on ? GROUND_BLEND.field.crest : 1), REACH = .009; // (?blend=1: a lower ridge, GROUND_BLEND.field.crest) // (REACH: a strip's far side from a paddy, the track's .008 and a little)
    const levelAt = (px, pz) => { const g = groundY(px, pz); let top = g + PADDY_BASIN.floor;
      if (sink) { let t = -Infinity; for (const f of floors) if (px >= f.x0 && px <= f.x1 && pz >= f.z0 && pz <= f.z1) t = Math.max(t, sunkFloor(f.low)); return t > -Infinity ? t : sunkFloor(Math.min(g, blockLow)); }
      for (const f of floors) if (px >= f.x0 && px <= f.x1 && pz >= f.z0 && pz <= f.z1) top = Math.max(top, paddyFloor(g, f.low, f.rise));
      return top; };
    const bank = (px, pz) => levelAt(px, pz) + crest, trackTop = (px, pz) => levelAt(px, pz) + PADDY_BASIN.track * (GROUND_BLEND.on ? GROUND_BLEND.field.crest : 1);
    // how far a piece's sides must reach down: to the ground under its highest point, and `foot` under it
    const wallOf = (quad, top) => { let w = 0; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1], [.5, .5]]) { const [px, pz] = at(quad, u, v); w = Math.max(w, top(px, pz) - (sink ? sunkFloor(Math.min(blockLow, groundY(px, pz))) - PADDY_BASIN.floor : groundY(px, pz))); } return w + PADDY_BASIN.foot; };
    // a side whose foot lies outside the block faces the meadow: grass down to the ground (aPaddy.x of a side)
    const outside = (px, pz) => { let s = 0; for (let k = 0; k < 4; k++) { const A = q[k], B = q[(k + 1) % 4], c = (B[0] - A[0]) * (pz - A[1]) - (B[1] - A[1]) * (px - A[0]); if (Math.abs(c) < 1e-12) continue; if (s && Math.sign(c) !== s) return true; s = Math.sign(c); } return false; };
    // Laid out as the plain's consolidated paddies are (user 11-12: after the real fields, not boxes in a grid): blocks
    // lie side by side with a flat farm track between them, and a block is one or two rows of paddies back to back,
    // each row cut into paddies of about one width, their long sides across the block; the ridges between them are
    // thin and low. A row's count follows its length; now and then two rows differ, or a paddy is double.
    const W = (edgeLength(0, 1) + edgeLength(3, 2)) / 2, Dp = (edgeLength(0, 3) + edgeLength(1, 2)) / 2, turn = W >= Dp;
    const long = Math.max(W, Dp), short = Math.min(W, Dp), TRACK_HALF = .008, RIDGE = .0045;
    const rect = (a, b, c, d) => turn ? [at(q, a, c), at(q, b, c), at(q, b, d), at(q, a, d)] : [at(q, c, a), at(q, d, a), at(q, d, b), at(q, c, b)];
    const side = (quad, i, j) => Math.hypot(quad[j][0] - quad[i][0], quad[j][1] - quad[i][1]);
    // (ground-blend, ?blend=1) and no two ridges' sides lean alike: each by its own factor, .5 to 1.5 of the stock lean
    // (GROUND_BLEND.field.lean; what the eye reads as a ridge's width is mostly its sloping sides)
    const ridgeLean = quad => { const h = ((Math.sin(quad[0][0] * 4127.3 + quad[0][1] * 2311.9) * 43758.5453) % 1 + 1) % 1; return 1 + (h * 2 - 1) * GROUND_BLEND.field.lean; };
    const ridgePiece = (quad, top = bank) => laid.push(() => { FIELD_HOOKS.edge?.(quad, 'ridge', top); patch(quad, buffers[N], top, chunk[N], wallOf(quad, top), null, false, (sink ? PADDY_SINK.slope : BANK_SLOPE.ridge) * (GROUND_BLEND.on ? ridgeLean(quad) : 1), outside, !!sink, top === rim); });
    // The block's edge (b5, 12-09: a ring of earth track round every block was the plain's loudest line, and the target's
    // paddies mostly meet the meadow with a grass shoulder): a farm track only where the paddies' water gates open onto it
    // (each row's gated end: the near long side always, the far one when the block has two rows), elsewhere a low grass
    // bank, as the ridges are, down to the meadow. ?fieldtrack=all keeps the track all round (the earlier layout) to compare.
    const gated = side => TRACKS_ALL || side === 0 || (side === 1 && middle !== null);
    // (b6) a sunk block's edge strips, track or grass, lie level with the meadow (rim)
    const track = (a, b, c, d, side, shaped = null) => { const quad = shaped || rect(a, b, c, d);
      if (!gated(side)) { ridgePiece(quad, sink ? rim : bank); return; }
      const top = sink ? rim : trackTop;
      laid.push(() => { FIELD_HOOKS.edge?.(quad, 'track', top); patch(quad, buffers[TRACK], top, chunk[TRACK], wallOf(quad, top), null, false, sink ? PADDY_SINK.slope : BANK_SLOPE.track, outside, !!sink); }); };
    const blockTint = tintAt(x, z);
    const paddy = quad => {
      const along = side(quad, 0, 1), across = side(quad, 0, 3);
      const tint = THREE.MathUtils.clamp(blockTint + (random() < .3 ? (random() < .5 ? -1 : 1) : 0), 0, N - 1); // a block is mostly one crop at one stage
      let low = Infinity, high = -Infinity;
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const g = groundY(...at(quad, i / 4, j / 4)); low = Math.min(low, g); high = Math.max(high, g); }
      // (the fraction of the rows' shift is the paddy's own number: which are reaped early or left to the weeds, the same from afar and close up)
      const shift = [random() * 7 + (across > along ? 100 : 0), random() * 7];
      // (a dry field's beds lie level with the ground: no levelling, b5)
      const rise = dry ? 0 : high - low, xs = quad.map(p => p[0]), zs = quad.map(p => p[1]);
      floors.push({ x0: Math.min(...xs) - REACH, x1: Math.max(...xs) + REACH, z0: Math.min(...zs) - REACH, z1: Math.max(...zs) + REACH, low, rise });
      laid.push(() => patch(quad, buffers[tint], sink ? () => sunkFloor(low) : (px, pz) => paddyFloor(groundY(px, pz), low, rise), chunk[tint], 0, { along, across, shift }, dry));
      random(); // Preserve the seeded layout without the retired gate meshes.
    };
    // which strip a point beside a paddy lies on, by where it is across the block (c, as rect takes it) and along it (l)
    const edgeTop = (px, pz) => {
      const ux = q[1][0] - q[0][0], uz = q[1][1] - q[0][1], vx = q[3][0] - q[0][0], vz = q[3][1] - q[0][1];
      const u = ((px - q[0][0]) * ux + (pz - q[0][1]) * uz) / (ux * ux + uz * uz), v = ((px - q[0][0]) * vx + (pz - q[0][1]) * vz) / (vx * vx + vz * vz);
      const l = turn ? u : v, c = turn ? v : u, onTrack = (c < tsA(l) && gated(0)) || (c > 1 - tsB(l) && gated(1)) || (TRACKS_ALL && (l < tl || l > 1 - tl));
      if (sink) return c < tsA(l) || c > 1 - tsB(l) || l < tl || l > 1 - tl ? rim(px, pz) : bank(px, pz); // (b6: the sunk block's edge is level with the meadow)
      return onTrack ? trackTop(px, pz) : bank(px, pz);
    };
    // Not a print of one rectangle (user 11-18: too tidy): the paddies of a row differ in width by half again, the
    // ridges between them do not run square across (each leans its own way), are thin here and broad there, and the
    // ridge down the middle of a block runs a little askew. The block's own outline and its tracks stay as they were.
    const tl = TRACK_HALF / long, ts = TRACK_HALF / short, rs = RIDGE / short;
    // (ground-blend, ?blend=1: GROUND_BLEND.field.taper) a ridge is not one width from end to end: each is broader at
    // one end and thinner at the other by up to `taper` of its width, which end and how much from the ridge's own place
    // (a hash, not random(): the seeded layout's sequence is not touched). Off, every number below is what it was.
    const TAPER = GROUND_BLEND.on ? GROUND_BLEND.field.taper : 0;
    const taperOf = l => TAPER ? (((Math.sin(l * 9973.1 + x * 311.7 + z * 127.1) * 43758.5453) % 1 + 1) % 1 * 2 - 1) * TAPER : 0;
    const midTaper = taperOf(.5), half = l => TAPER ? rs / 2 * (1 + midTaper * (l - .5) * 2) : rs / 2;
    const Pt = (l, s) => turn ? at(q, l, s) : at(q, s, l);
    // four corners in (along the block, across it): its near edge from a to b at cA, cB, its far edge from a2 to b2 at dA, dB
    const shape = (a, b, cA, cB, a2, b2, dA, dB) => turn ? [Pt(a, cA), Pt(b, cB), Pt(b2, dB), Pt(a2, dA)] : [Pt(a, cA), Pt(a2, dA), Pt(b2, dB), Pt(b, cB)];
    const middle = short > .3 ? .42 + .16 * random() : null, lean = middle === null ? 0 : (random() - .5) * .09, mid = l => middle + lean * (l - .5) * 2;
    // (?blend=1) the block's two long edge strips taper as well: each broader at one end than the other by `taper` of
    // its width; the paddies and the end strips follow their inner edges (tsA, tsB). Off, tsA and tsB are ts.
    const tA = taperOf(.123), tB = taperOf(.877), tsA = l => TAPER ? ts * (1 + tA * (l - .5) * 2) : ts, tsB = l => TAPER ? ts * (1 + tB * (l - .5) * 2) : ts;
    if (TAPER) {
      track(0, 1, 0, ts, 0, shape(0, 1, 0, 0, 0, 1, tsA(0), tsA(1))); track(0, 1, 1 - ts, 1, 1, shape(0, 1, 1 - tsB(0), 1 - tsB(1), 0, 1, 1, 1));
      track(0, tl, ts, 1 - ts, 2, shape(0, tl, tsA(0), tsA(tl), 0, tl, 1 - tsB(0), 1 - tsB(tl))); track(1 - tl, 1, ts, 1 - ts, 3, shape(1 - tl, 1, tsA(1 - tl), tsA(1), 1 - tl, 1, 1 - tsB(1 - tl), 1 - tsB(1)));
    } else {
    track(0, 1, 0, ts, 0); track(0, 1, 1 - ts, 1, 1); track(0, tl, ts, 1 - ts, 2); track(1 - tl, 1, ts, 1 - ts, 3); // (after `middle`: whether the far side is gated)
    }
    const bands = middle === null ? [[tsA, l => 1 - tsB(l)]] : [[tsA, l => mid(l) - half(l)], [l => mid(l) + half(l), l => 1 - tsB(l)]];
    if (middle !== null) { const quad = shape(tl, 1 - tl, mid(tl) - half(tl), mid(1 - tl) - half(1 - tl), tl, 1 - tl, mid(tl) + half(tl), mid(1 - tl) + half(1 - tl)); ridgePiece(quad); }
    let count = Math.max(1, Math.round(long / (.11 + .05 * random())));
    bands.forEach(([lo, hi], row) => {
      if (row && random() < .3) count = Math.max(1, count + (random() < .5 ? -1 : 1));
      const widths = Array.from({ length: count }, () => .7 + .65 * random());
      for (let k = 0; k < widths.length - 1; k++) if (random() < .14) { widths[k] += widths[k + 1]; widths.splice(k + 1, 1); } // a double paddy
      const whole = widths.reduce((sum, v) => sum + v, 0), cuts = [{ lo: tl, hi: tl, w: 0 }]; let from = tl;
      widths.forEach((w, k) => { from += (1 - 2 * tl) * w / whole; const last = k === widths.length - 1, skew = last ? 0 : (random() - .5) * .42 * (1 - 2 * tl) * Math.min(w, widths[k + 1]) / whole;
        cuts.push(last ? { lo: 1 - tl, hi: 1 - tl, w: 0 } : { lo: from - skew, hi: from + skew, w: RIDGE * (.65 + .95 * random() * random()) / long }); });
      for (const c of cuts) { const t = c.w ? taperOf(c.lo) : 0; c.wl = t ? c.w * (1 + t) : c.w; c.wh = t ? c.w * (1 - t) : c.w; }
      for (let k = 0; k < widths.length; k++) { const A = cuts[k], B = cuts[k + 1];
        if (k) { const quad = shape(A.lo - A.wl / 2, A.lo + A.wl / 2, lo(A.lo), lo(A.lo), A.hi - A.wh / 2, A.hi + A.wh / 2, hi(A.hi), hi(A.hi)); ridgePiece(quad); }
        const a = A.lo + A.wl / 2, b = B.lo - B.wl / 2, a2 = A.hi + A.wh / 2, b2 = B.hi - B.wh / 2;
        paddy(shape(a, b, lo(a), lo(b), a2, b2, hi(a2), hi(b2))); }
    });
    for (const f of floors) blockLow = Math.min(blockLow, f.low);
    laid.forEach(put => put());
    for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) { const [px, pz] = at(q, i / 8, j / 8); taken.add(Math.floor(px / CELL) + ',' + Math.floor(pz / CELL)); }
    // (top: the farm track's top at a point on it, for what is set on it: village-props.js's channels)
    PARCELS.push({ q, x, z, turn, fill: filling, top: sink ? rim : trackTop, sunk: !!sink });
  }
  const SX = .55, SZ = .42;
  const node = (i, j) => [x0 + i * SX + .07 * Math.sin(i * 1.9 + j * .8), z0 + j * SZ + .065 * Math.sin(j * 2.3 + i * .7)];
  if (bakedPlots) for (let k = 0; k < bakedPlots.length; k += FIELD_PLOT_SIZE) {
    const b = bakedPlots; filling = b[k + 12] === 1;
    const q = [[b[k + 3], b[k + 4]], [b[k + 5], b[k + 6]], [b[k + 7], b[k + 8]], [b[k + 9], b[k + 10]]];
    const xs = q.map(p => p[0]), zs = q.map(p => p[1]), pad = .035;
    if (nearSiteWaterBox(Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...zs) - pad, Math.max(...zs) + pad) && blocked(q)) {
      // Refit this plot against today's shoreline, as uncached placement does.
      parcel(q);
    } else {
      lay(q, b[k], b[k + 1], b[k + 2], b[k + 11] === 1);
    }
  } else {
    for (let j = 0; j < (z1 - z0) / SZ; j++) for (let i = 0; i < (x1 - x0) / SX; i++) parcel([node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)]);
    // The paddies run up to the back of the villages (user review, round 5: an empty green belt lay between them): the
    // lattice's mixed squares at a village's edge kept only their whole quarters, so the paddy land left between is laid
    // again on a finer lattice, a small block wherever all of it is paddy or field and none of it is laid yet.
    const FX = SX / 5, FZ = SZ / 5; filling = true;
    for (let j = 0; j < (z1 - z0) / FZ; j++) for (let i = 0; i < (x1 - x0) / FX; i++) {
      const fx = x0 + i * FX, fz = z0 + j * FZ, q = [[fx, fz], [fx + FX, fz], [fx + FX, fz + FZ], [fx, fz + FZ]];
      let farm = 0, free = true;
      for (let b = 0; b < 4 && free; b++) for (let a = 0; a < 4; a++) { const [px, pz] = at(q, (a + .5) / 4, (b + .5) / 4), c = luAt(px, pz);
        if (c === LU.PADDY || c === LU.FARM) farm++; if (taken.has(Math.floor(px / CELL) + ',' + Math.floor(pz / CELL))) { free = false; break; } }
      // (only at the villages' edge: built land within a few plots; the open plain keeps its gaps for the farmsteads)
      const [cx, cz] = at(q, .5, .5);
      if (free && farm >= 15 && [[.12, 0], [-.12, 0], [0, .12], [0, -.12], [.08, .08], [-.08, .08], [.08, -.08], [-.08, -.08]].some(([u, v]) => luAt(cx + u, cz + v) === LU.BUILT)) parcel(q, 3);
    }
  }
  filling = false;
  bakedPlots = null;
  if (sinkOn) sinkLookup(sinkBlocks);
  if (NATIVE_MAP_REQUESTED) guardNativeGroundSink(scene,sinkBlocks);
  function addMesh(group, geometry, material) {
    const mesh = new THREE.Mesh(geometry, material); mesh.name = 'fields'; mesh.receiveShadow = true;
    // Field vertices are already in map coordinates; seasons and zoom change only the shared materials.
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; group.add(mesh);
    return mesh;
  }
  const riceSlicesInstanced=new URLSearchParams(location.search).get('riceSlices')!=='off';
  const queued = [];
  buffers.forEach((pos, i) => {
    if (!pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    g.setAttribute('aSnowLift', new THREE.Float32BufferAttribute(lifts.get(pos), 1));
    g.setAttribute('aPlant', new THREE.Float32BufferAttribute(rows.get(pos), 2));
    g.setAttribute('aPaddy', new THREE.BufferAttribute(new Uint16Array(rims.get(pos)), 4, true));
    addMesh(overview, g, mats[i]); queued.push(g);
    const pieces = [];
    for (const chunk of chunks.values()) {
      const ranges = chunk[i]; if (!ranges.length) continue;
      if (batch) { cullPieces(g.attributes.position.array, ranges, pieces); continue; }
      let count = 0; for (let j = 0; j < ranges.length; j += 2) count += ranges[j + 1] - ranges[j];
      const indices = new Uint32Array(count), box = new THREE.Box3(), point = new THREE.Vector3(); let n = 0;
      for (let j = 0; j < ranges.length; j += 2) for (let v = ranges[j]; v < ranges[j + 1]; v++) {
        indices[n++] = v; box.expandByPoint(point.fromBufferAttribute(g.attributes.position, v));
      }
      // Keep the old sphere, including its snow and plant displacement margin.
      box.max.y += Math.max(FIELD_SNOW.thick, RICE_PLANTS.tall);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      if (batch) { pieces.push({ indices, sphere }); continue; }
      const part = new THREE.BufferGeometry();
      part.setAttribute('position', g.attributes.position); part.setAttribute('normal', g.attributes.normal);
      part.setAttribute('aSnowLift', g.attributes.aSnowLift); part.setAttribute('aPlant', g.attributes.aPlant); part.setAttribute('aPaddy', g.attributes.aPaddy);
      part.setIndex(new THREE.BufferAttribute(indices, 1));
      // The attributes cover the whole county, so automatic bounds would defeat culling. Bound only this tile's
      // referenced vertices, with room above for the snow (FIELD_SNOW), the only displacement these materials have.
      part.boundingBox = box; part.boundingSphere = sphere;
      addMesh(tiles, part, mats[i]); queued.push(part);
      if (!edges && i < N) for (let layer = 0; layer < QUALITY_BUILD.riceLayers; layer++) addMesh(plants, part, plantMaterial(i, layer));
    }
    if (pieces.length) addFieldTileBatch(g,i,pieces,addMesh,riceSlicesInstanced,!!edges);
  });
  if (batch) shareFieldNodes(renderer, overview.children, tiles.children);
  queued.forEach(releaseAfterUpload);
  scene.add(overview, tiles, plants);
  for (const root of [overview, tiles, plants]) freezeMapStaticMatrices(root, true);
  if(mirrorBounds)FIELD_MIRROR.bounds=mirrorBounds.finish();
  // Use the plots we actually laid: site water can refit or remove baked plots.
  // The fields stay on this path by default (user 12-11): the native layer draws each block as one flat floor in one colour a
  // season, without the paddies' own tints, the crop paint, the rice rows or the ridges and tracks, and from afar one field
  // could not be told from the next. ?nativefields=1 hands them to the native layer again, as before (its code is kept).
  if (batch && NATIVE_MAP_REQUESTED && new URLSearchParams(globalThis.location?.search).get('nativefields') === '1') registerNativeFields(scene, [overview, tiles], SURF, hasNativeBake ? fieldBakeData() : null, sinkOn);
}

// (b6) where the ground leaves a hole for the sunk blocks (map-surface-nodes.js): each block's outline drawn in by
// `inset` (its corners anticlockwise), and a grid of cells listing the blocks over each. All in one float texture, 1024
// texels a row (the ground's shader has room for one more texture only): the cells (first entry, count), then two texels
// a block (its corners), then the list (a block's number a texel)
function sinkLookup(blocks) {
  const { inset, cell } = PADDY_SINK, W = 1024, corners = new Float32Array(blocks.length * 8), shrunk = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  blocks.forEach((q, b) => {
    const area = q.reduce((s, p, k) => { const n = q[(k + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0), c = area < 0 ? [...q].reverse() : q;
    // each side moved in by `inset`, the corners where the moved sides meet
    const lines = c.map((p, k) => { const n = c[(k + 1) % 4], l = Math.hypot(n[0] - p[0], n[1] - p[1]) || 1, nx = -(n[1] - p[1]) / l, nz = (n[0] - p[0]) / l;
      return [p[0] + nx * inset, p[1] + nz * inset, (n[0] - p[0]) / l, (n[1] - p[1]) / l]; });
    const s = lines.map((L, k) => { const M = lines[(k + 3) % 4], den = M[2] * L[3] - M[3] * L[2];
      if (Math.abs(den) < 1e-9) return [L[0], L[1]];
      const t = ((L[0] - M[0]) * L[3] - (L[1] - M[1]) * L[2]) / den; return [M[0] + M[2] * t, M[1] + M[3] * t]; });
    corners.set([...s[0], ...s[1], ...s[2], ...s[3]], b * 8); shrunk.push(s);
    for (const [px, pz] of s) { x0 = Math.min(x0, px); z0 = Math.min(z0, pz); x1 = Math.max(x1, px); z1 = Math.max(z1, pz); }
  });
  if (!blocks.length) return;
  const cols = Math.ceil((x1 - x0) / cell) + 1, rows = Math.ceil((z1 - z0) / cell) + 1, lists = new Map();
  shrunk.forEach((s, b) => {
    const xs = s.map(p => p[0]), zs = s.map(p => p[1]);
    for (let j = Math.floor((Math.min(...zs) - z0) / cell); j <= Math.floor((Math.max(...zs) - z0) / cell); j++)
      for (let i = Math.floor((Math.min(...xs) - x0) / cell); i <= Math.floor((Math.max(...xs) - x0) / cell); i++) { const k = j * cols + i; (lists.get(k) || lists.set(k, []).get(k)).push(b); }
  });
  let total = 0; for (const l of lists.values()) total += l.length;
  const offCorners = cols * rows, offList = offCorners + blocks.length * 2, height = Math.ceil((offList + total) / W);
  const data = new Float32Array(W * height * 4); data.set(corners, offCorners * 4); let at = offList;
  for (const [k, l] of lists) { data[k * 4] = at; data[k * 4 + 1] = l.length; for (const b of l) data[4 * at++] = b; }
  const tex = new THREE.DataTexture(data, W, height, THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  Object.assign(FIELD_SINK, { table: tex, grid: [x0, z0, 1 / cell, cols], offsets: [rows, offCorners, offList, 0], blocks: blocks.length });
}

function addFieldTileBatch(source,tint,pieces,addMesh,riceSlicesInstanced=false,rowPaint=false) {
  const g = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(source.attributes)) g.setAttribute(name, attr);
  // The ground and all eight heights have the same displaced tile sphere and
  // triangles. Share one active index as well as the county-wide attributes.
  const select = visibleIndex(g, pieces.reduce((sum, p) => sum + p.indices.length, 0), pieces, undefined, renderer, true);
  // (the revision tells the selection when the pieces' spheres change over between the close and the far view)
  const cull = frustum => !scene.overrideMaterial?.isShadowPassMaterial && select(frustum, +cullNear);
  addMesh(tiles, g, mats[tint]).intersectsFrustum = cull;
  if(rowPaint||tint>=N)return;
  if(riceSlicesInstanced){
    // Same geometry/index and tile selection. The old bottom-to-top layer
    // order is the instance order; the shader reads (instanceIndex+1)/N.
    const slices=new THREE.InstancedBufferGeometry();
    for(const [name,attr] of Object.entries(g.attributes))slices.setAttribute(name,attr);
    slices.setIndex(g.index);slices.instanceCount=QUALITY_BUILD.riceLayers;
    addMesh(plants,slices,plantMaterial(tint,-1)).intersectsFrustum=frustum=>{
      if(!cull(frustum))return false;
      if(slices.index!==g.index)slices.setIndex(g.index);
      slices.setDrawRange(g.drawRange.start,g.drawRange.count);
      return true;
    };
  }else for(let layer=0;layer<QUALITY_BUILD.riceLayers;layer++){
    addMesh(plants,g,plantMaterial(tint,layer)).intersectsFrustum=cull;
  }
}
