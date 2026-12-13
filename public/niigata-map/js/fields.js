// Rice fields: a patchwork of low raised plots over the farmland, readable from the overview down to the close view.
// Started from Codex's illustrated Sado trial (codex/water-study, sado-study.js), which the user liked: big parcels
// on a slightly warped survey lattice that follows the ground. Changed so they read as Niigata's rice paddies, not
// wheat: each parcel is split into a few long paddies with dark ridges (aze) between them, and the paddies change
// with the season — flooded mirrors in spring, green in summer, gold in autumn, snow in winter.
import { ART, ART_MUTE } from './art.js';
import * as THREE from 'three';
import { cozyReserved } from './cozy-pilot-policy.js';
import { releaseAfterUpload } from './release.js';
import { scene, controls, P, lonOf, latOf, SURF } from './scene.js';
import { D } from './data.js';
import { inPref, nearFixedSite, nearRail, nearRiver, isUnderRidge, spotRadius, spotClear } from './world.js';
import { SPOTS } from './data.js';
import { nearSiteWaterBox } from './site-ground.js';
import { SPOT_GROW_MIN, smooth } from './scale-law.js';
import { NEAR_ENABLED, NEAR } from './near-site.js';
import { createNearFields, FIELD_NEAR, FIELD_NEAR_GLSL, NEAR_FIELDS } from './near-fields.js';
import { luAt, LU } from './lu100.js';
import { heightAtXZ } from './relief.js';
import { shoreBand } from './shore.js';
import { SEASON_KEYS, SEASON_GLSL, seasonUniforms, seasonPalette, seasonWeights, landWeights, mixSeasonColour, SNOW_LIES, WIND_GLSL, windUniforms } from './season-blend.js';
import { rngFor } from './random.js';
import { optionalBake, unpackArray } from './baked-data.js';
import { sampleQuadFootprint } from './placement.js';
import { raisedFieldEligible, fitFieldToForest, PADDY_BASIN, paddyFloor } from './field-policy.js';
import { forestRoadClear } from './forest-road.js';
import { farmsteadSiteIn } from './village-layout.js';
import { WITHIN, paddyRidgeMelt, markKind, RICE_WAVE, RICE_PLANTS } from './show-law.js';


const groundY = (x, z) => SURF + heightAtXZ(x, z);
// Fields run close to the water, the roads and the places (measured 11-12: of the county's paddies a sixth each was
// lost to the margins kept round water and round places, a tenth to the roads'). Round a place only its model's own
// footprint up close is kept clear, as for the houses (settle.js offSpot): from afar the larger model stands on them.
function fieldPlaceClearance() {
  const circles = SPOTS.map(s => {
    const [x, z] = s.model ? [s.model.position.x, s.model.position.z] : P(...s.lonlat);
    return { x, z, radius: Math.min(spotRadius(s) * .5 * SPOT_GROW_MIN, spotClear(s)) };
  });
  return (x, z, pad) => !cozyReserved(x, z, pad) && !nearFixedSite(x, z, pad) && !circles.some(c => {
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
  spring: [0xa6def6, 0x96d6f4, 0x88cdef, 0x9ccfd8, 0xa9d39a, 0x96c886, 0x8cbc6a, 0xd9cfb2],
  // from bright yellow-green to a deeper green, still lighter than the woods (the darkest green on the map)
  summer: [0xe2eb68, 0xd4e258, 0xc4d84c, 0xb0cb46, 0x9cbf46, 0x88b246, 0x7fa646, 0xd8cdaa],
  // ripe gold all over, as on the bird's-eye maps (the brown stubble read as dull, user 11-01), from pale gold to a few
  // fields still greenish; the tints run in order (neighbouring paddies take neighbouring tints, see tintAt)
  autumn: [0xf8dc5a, 0xf3cc46, 0xecbd3a, 0xe2ae34, 0xd6b443, 0xbfb34e, 0xc29a3c, 0xdccb9e],
  winter: [0xf6f8fa, 0xf0f3f6, 0xfafbfc, 0xf2f5f8, 0xeef2f5, 0xf8f9fb, 0xd6dee6, 0xe6eaee]
};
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
const MODEL_FIELD = { keep: 1 - .3 * ART_MUTE, light: .86, under: '.4', green: [.8, 1, .86], greenLight: .9 };
const fieldTone = (hex, season) => { if (!ART.model) return hex; const c = new THREE.Color(hex), y = c.r * .2126 + c.g * .7152 + c.b * .0722, l = season === 'winter' ? 1 : MODEL_FIELD.light;
  const g = season === 'spring' || season === 'summer' ? MODEL_FIELD.green.map(v => v * MODEL_FIELD.greenLight) : [1, 1, 1];
  return c.setRGB((y + (c.r - y) * MODEL_FIELD.keep) * l * g[0], (y + (c.g - y) * MODEL_FIELD.keep) * l * g[1], (y + (c.b - y) * MODEL_FIELD.keep) * l * g[2]).getHex(); };
const colours = mats.map((m, i) => seasonPalette(m, SEASON_KEYS.map(k => fieldTone(PALETTE[k][i], k))));
// (the close clumps keep the paddies' own colours: near-fields.js)
if (ART.model) colours.near = Array.from({ length: N }, (_, i) => SEASON_KEYS.map(k => new THREE.Color(PALETTE[k][i])));
const flooded = i => i < N && i !== 3 && i !== 4;
// Close up (near-fields.js FIELD_NEAR) the fields are painted finer, by the same materials, nothing more to draw:
//   · a paddy: wet mud along the foot of its ridges, the sky on its water (more at a glancing look, a ripple with the
//     wind), and under the standing plants the dark water of summer or the drained earth of autumn;
//   · a dry field (the land-use map's other farmland): furrows of earth, light on their crests;
//   · a ridge: grass on top and down its banks, earth showing through; a farm track: earth with two wheel ruts, grass
//     down its middle and along its edges.
// It comes in with the camera's distance (FIELD_PAINT) and not at all under snow, so from afar the fields are as before.
// aPaddy: where a point lies on its piece (0 … 1 each way) and the piece's size; .5 added to the last marks a dry field.
export const FIELD_PAINT = Object.freeze({ within: [3.5, 8], furrow: NEAR_FIELDS.crop.row });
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
      float furrow = .5 + .5 * sin( ( fieldSize.x >= fieldSize.y ? fieldAt.y : fieldAt.x ) * ${(2 * Math.PI / NEAR_FIELDS.crop.row).toFixed(2)} );
      vec3 soil = mix( vec3( .52, .40, .27 ), vec3( .41, .32, .22 ), grain ) * ( .7 + .4 * furrow ) * ( .93 + .14 * fine );
      diffuseColor.rgb = mix( diffuseColor.rgb, soil, paint * .92 );
    } }`,
  edge: track => `{ float paint = uFieldNear.z * ${PAINT_WHERE} * ( 1. - fieldSeason.w ), up = abs( inverseTransformDirection( normalize( vNormal ), viewMatrix ).y );
    float grain = fieldNoise( vFieldPosition.xz * 520. ), fine = fieldNoise( vFieldPosition.xz * 1900. );
    vec3 turf = seasonMix( uFieldGrass, fieldSeason ) * ( .6 + .2 * grain ) * mix( .9, 1., up ), earth = mix( vec3( .44, .36, .25 ), vec3( .34, .28, .2 ), grain );
    ${track ? `float wide = min( vPaddy.z, vPaddy.w ), across = ( vPaddy.z < vPaddy.w ? vPaddy.x : vPaddy.y ) - .5;
    float rut = ( 1. - smoothstep( .05, .12, abs( abs( across ) - .23 ) ) ), grown = max( 1. - smoothstep( .03, .13, abs( across ) ), smoothstep( .36, .47, abs( across ) ) );
    vec3 way = mix( vec3( .68, .60, .46 ), vec3( .58, .51, .39 ), grain ) * ( .95 + .1 * fine ) * ( 1. - .26 * rut );
    vec3 piece = wide > .0001 ? mix( way, turf, clamp( grown * ( .45 + .7 * fine ), 0., 1. ) ) : mix( earth, turf, .7 );`
    : `// a bank of earth with grass on it, not a painted wall: the grass is broken down its sides, and here and there the bank has slumped to bare earth
    float broken = fieldNoise( vFieldPosition.xz * 240. ), slump = smoothstep( .64, .8, fieldNoise( vFieldPosition.xz * 75. + 9. ) );
    vec3 piece = mix( earth, turf, mix( .3 + .6 * broken, .7 + .3 * fine, smoothstep( .45, .85, up ) ) );
    piece = mix( piece, earth * ( .8 + .25 * fine ), slump * .85 );`}
    diffuseColor.rgb = mix( diffuseColor.rgb, piece, paint ); }`
};
mats.forEach((m, i) => {
  const palette = { value: colours[i] };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, seasonUniforms, windUniforms, { uFieldColours: palette, uSnowLies: SNOW_LIES, uFieldNear: FIELD_NEAR, uFieldGrass: { value: GRASS } });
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
  ${NEAR_ENABLED ? i < N ? PAINT.paddy : PAINT.edge(i === TRACK) : ''}
  #include <color_fragment>`);
    if (flooded(i)) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix( .95, .35, fieldSeason.x );`);
  };
  m.customProgramCacheKey = () => 'field-season-snow-wind-paint-' + (i < N ? flooded(i) ? 'flooded' : 'dry' : i === TRACK ? 'track' : 'ridge');
  if (i >= N) m.flatShading = false;
});
// Keep the seven county-wide draws in the overview. Closer in, draw only nearby 12-unit tiles; both views share
// the same position/normal buffers and full-detail triangles. Only the tiles add small index buffers.
const FIELD_TILE = 12, TILE_DISTANCE = WITHIN.fieldTiles;
// The rice itself, up close (show-law.js RICE_PLANTS): each paddy's top drawn again in a few layers one above the
// other, each layer only where a plant stands and narrower toward the tips, so the rows have a height and a shade at
// their feet. How tall follows the season where the paddy lies (seedlings, full, ripe, none); every plant is its own
// and moves on its own in the wind (the shader below).
const plants = new THREE.Group(); plants.name = 'fields-rice'; plants.visible = false; markKind(plants, 'field');
plants.matrixAutoUpdate = plants.matrixWorldAutoUpdate = false;
const plantMats = new Map();
function plantMaterial(i, layer) {
  const id = i + ':' + layer; if (plantMats.has(id)) return plantMats.get(id);
  const m = new THREE.MeshStandardMaterial({ roughness: .95, flatShading: false }), up = (layer + 1) / RICE_PLANTS.layers, palette = { value: colours[i] };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, seasonUniforms, windUniforms, { uFieldColours: palette, uFieldNear: FIELD_NEAR });
    sh.vertexShader = `varying vec3 vRicePlace; varying float vRiceUp, vRiceGrown; varying vec4 vRiceSeason; varying vec2 vPlant; attribute float aSnowLift; attribute vec2 aPlant; attribute vec4 aPaddy; varying float vRiceNear, vRiceDeep;\n${SEASON_GLSL}\n${WIND_GLSL}\n${FIELD_NEAR_GLSL}\n` + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vRicePlace = ( modelMatrix * vec4( position, 1. ) ).xyz; vRiceSeason = seasonAt( vRicePlace );
  vRiceGrown = dot( vRiceSeason, vec4( .32, 1., .92, 0. ) ); vRiceUp = normal.y * step( .0005, aSnowLift ); vPlant = aPlant;
  // where the close-up clumps stand (near-fields.js) these layers sink and thin out to nothing; a dry field has none
  vRiceNear = fieldNearMask( vRicePlace.xz );
  // in a close-up scene, as the fine paint comes in, the rice already settles toward the close-up rice's height and green
  vRiceDeep = uFieldNear.z * nearScene( vRicePlace.xz );
  float riceHeight = ${RICE_PLANTS.tall.toFixed(4)} * vRiceGrown * ${up.toFixed(4)} * mix( 1., ${(NEAR_FIELDS.rice.tall / RICE_PLANTS.tall).toFixed(3)}, max( vRiceNear, vRiceDeep * ${RICE_SETTLE} ) );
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
export const FIELD_SNOW = Object.freeze({ thick: .016, edge: .3 });
const pillow = (i, j) => FIELD_SNOW.thick * (FIELD_SNOW.edge + (1 - FIELD_SNOW.edge) * Math.sin(Math.PI * i / 4) * Math.sin(Math.PI * j / 4));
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
export function updateFields(dist) {
  tiles.visible = dist < TILE_DISTANCE; overview.visible = !tiles.visible; plants.visible = dist < RICE_PLANTS.within;
  const k = paddyRidgeMelt(dist);
  if (Math.abs(k - ridgeK) >= .005) {
    ridgeK = k;
    // Blend each season's ridge before the spatial season mix, so zooming cannot jump to the target colour.
    colours[N].forEach((c, i) => c.copy(ridges[i]).lerp(paddies[i], k));
  }
  mixSeasonColour(mats[N].color, colours[N]); mixSeasonColour(mats[TRACK].color, colours[TRACK]);
  mats.forEach((m, i) => { m.roughness = flooded(i) ? .95 * (1 - landWeights[0]) + .35 * landWeights[0] : .95; });
  if (near) {
    const close = 1 - smooth(dist, NEAR.swap[0], NEAR.swap[1]);
    FIELD_NEAR.value.set(controls.target.x, controls.target.z, 1 - smooth(dist, FIELD_PAINT.within[0], FIELD_PAINT.within[1]), close);
    near.update(close, controls.target.x, controls.target.z);
  }
}
let near = null;
export const nearFieldsReport = () => near?.report() || null;

// cells of the plots, so houses and trees can keep off them (details.js)
const taken = new Set(), CELL = .08;
// every plot laid (corners q, middle, which way its paddies run), for things placed along them (settle.js)
export const PARCELS = [];
let filling = false; // (laying the finer pass at the villages' edge: those parcels carry fill: true)
// edge(quad, kind, heightAt): told of every ridge ('ridge') and farm track ('track') as it is laid, for what grows on
// them close up (near-ground.js)
export const FIELD_HOOKS = { edge: null };
export const inField = (x, z) => taken.has(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));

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
export function buildFields() {
  const offPlace = fieldPlaceClearance();
  const ok = (x, z, pad) => inPref(lonOf(x), latOf(z)) && !shoreBand(x, z) && offPlace(x, z, pad) && !nearRiver(x, z, .035) && forestRoadClear(x, z, .006) && !isUnderRidge(x, z);
  const G = D.landuse, [x0, z0] = P(G.west, G.north), [x1, z1] = P(G.west + G.cellLon * Math.max(...G.rows.map(r => r.length)), G.north - G.cellLat * G.rows.length);
  const buffers = Array.from({ length: N + 2 }, () => []), chunks = new Map(), lifts = new Map(buffers.map(b => [b, []])), rows = new Map(buffers.map(b => [b, []])), rims = new Map(buffers.map(b => [b, []]));
  if (NEAR_ENABLED) near = createNearFields({ tints: colours.near || colours.slice(0, N), floorAt: (px, pz, low, rise) => paddyFloor(groundY(px, pz), low, rise) });
  const unit = v => Math.round(Math.max(0, Math.min(1, v)) * 65535);
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const at = (q, u, v) => mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v);
  // a quad draped over the ground, lifted a little; subdivided so it follows the relief
  // heightAt(x, z): the surface; wall: how far its sides reach down; paddy: a paddy's floor (it carries the snow and
  // the rice: `paddy` is { along, across, turn }, its size and which way its rows run, for the plants' places)
  // dry: the piece is a dry field (marked in aPaddy). A side leans outward toward its foot (SLOPE of its depth), so a
  // ridge is a low bank with sloping sides, not a wall.
  const SLOPE = .55;
  function patch(q, target, heightAt, ranges, wall = 0, paddy = null, dry = false) {
    const start = target.length / 3, points = [], snow = [], place = [], snowOut = lifts.get(target), rowOut = rows.get(target), rimOut = rims.get(target);
    const sizeU = unit(Math.min(.499, Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]))), sizeV = unit(Math.min(.499, Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1])) + (dry ? .5 : 0));
    // as many steps each way as the piece is long (a ridge is one step wide), so the county's fields stay light
    const len = (i, j) => Math.hypot(q[j][0] - q[i][0], q[j][1] - q[i][1]), steps = l => Math.max(1, Math.min(4, Math.round(l / .06)));
    const nu = steps(len(0, 1)), nv = steps(len(0, 3)), row = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [x, z] = at(q, i / nu, j / nv); points.push([x, heightAt(x, z), z]); snow.push(paddy ? pillow(4 * i / nu, 4 * j / nv) : 0);
      place.push(paddy ? [paddy.shift[0] + i / nu * paddy.along, paddy.shift[1] + j / nv * paddy.across] : [0, 0]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      target.push(...points[a], ...points[c], ...points[b], ...points[b], ...points[c], ...points[d]);
      snowOut.push(snow[a], snow[c], snow[b], snow[b], snow[c], snow[d]);
      for (const k of [a, c, b, b, c, d]) { rowOut.push(...place[k]); rimOut.push(unit((k % row) / nu), unit(Math.floor(k / row) / nv), sizeU, sizeV); }
    }
    const mid = at(q, .5, .5);
    // a side all round (wall: how far down it reaches): a ridge's or a track's bank
    if (wall > 0) [[0, 1, nu], [nu, row, nv], [row * nv + nu, -1, nu], [row * nv, -row, nv]].forEach(([first, step, count]) => { // the four edges, in grid order
      for (let t = 0; t < count; t++) {
        const [ax, ay, az] = points[first + t * step], [bx, by, bz] = points[first + (t + 1) * step];
        let ox = bz - az, oz = ax - bx; const ol = Math.hypot(ox, oz) || 1, out = ((ax + bx) / 2 - mid[0]) * ox + ((az + bz) / 2 - mid[1]) * oz < 0 ? -1 : 1;
        ox *= out * wall * SLOPE / ol; oz *= out * wall * SLOPE / ol;
        target.push(ax, ay, az, bx, by, bz, ax + ox, ay - wall, az + oz, bx, by, bz, bx + ox, by - wall, bz + oz, ax + ox, ay - wall, az + oz);
        for (let k = 0; k < 24; k++) rimOut.push(0);
        const sa = snow[first + t * step], sb = snow[first + (t + 1) * step]; snowOut.push(sa, sb, 0, sb, 0, 0); // the foot of the side stays
        rowOut.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      }
    });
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
    const edgeLength = (a, b) => Math.hypot(q[b][0] - q[a][0], q[b][1] - q[a][1]);
    // Assign the whole parcel to one tile, so its paddies and ridges stay together without cutting any triangles.
    const key = Math.floor(x / FIELD_TILE) + ',' + Math.floor(z / FIELD_TILE);
    if (!chunks.has(key)) chunks.set(key, Array.from({ length: N + 2 }, () => []));
    const chunk = chunks.get(key);
    // Basins: the paddies' floors lie low and level, the ridges stand round them (field-policy.js PADDY_BASIN).
    // On a slope each paddy levels its own floor, so a block steps down the hill as terraces; the ridges and the
    // track follow the ground, as high over it as the highest floor beside them can be, so on the plain they are low
    // lines and on a slope they are the terraces' banks.
    const evened = Math.min(rise, PADDY_BASIN.level) + .0006, over = PADDY_BASIN.floor + evened;
    const bank = (px, pz) => groundY(px, pz) + over + PADDY_BASIN.bank, bankWall = over + PADDY_BASIN.bank + .002;
    // Laid out as the plain's consolidated paddies are (user 11-12: after the real fields, not boxes in a grid): blocks
    // lie side by side with a flat farm track between them, and a block is one or two rows of paddies back to back,
    // each row cut into paddies of about one width, their long sides across the block; the ridges between them are
    // thin and low. A row's count follows its length; now and then two rows differ, or a paddy is double.
    const W = (edgeLength(0, 1) + edgeLength(3, 2)) / 2, Dp = (edgeLength(0, 3) + edgeLength(1, 2)) / 2, turn = W >= Dp;
    const long = Math.max(W, Dp), short = Math.min(W, Dp), TRACK_HALF = .008, RIDGE = .0045;
    const rect = (a, b, c, d) => turn ? [at(q, a, c), at(q, b, c), at(q, b, d), at(q, a, d)] : [at(q, c, a), at(q, d, a), at(q, d, b), at(q, c, b)];
    const side = (quad, i, j) => Math.hypot(quad[j][0] - quad[i][0], quad[j][1] - quad[i][1]);
    const ridge = (a, b, c, d) => { const quad = rect(a, b, c, d); FIELD_HOOKS.edge?.(quad, 'ridge', bank); patch(quad, buffers[N], bank, chunk[N], bankWall); };
    const trackTop = (px, pz) => groundY(px, pz) + over + .0008;
    const track = (a, b, c, d) => { const quad = rect(a, b, c, d); FIELD_HOOKS.edge?.(quad, 'track', trackTop); patch(quad, buffers[TRACK], trackTop, chunk[TRACK], over + .002); };
    const blockTint = tintAt(x, z);
    // end: the paddy's end on the farm track (c or d of the block), where its water gate sits
    // edge: [from, to, where] of the paddy's end on the farm track, where its water gate sits; out: which way that end faces
    const paddy = (quad, edge, out, rl) => {
      const along = side(quad, 0, 1), across = side(quad, 0, 3), [a, b, end] = edge;
      const tint = THREE.MathUtils.clamp(blockTint + (random() < .3 ? (random() < .5 ? -1 : 1) : 0), 0, N - 1); // a block is mostly one crop at one stage
      let low = Infinity, high = -Infinity;
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const g = groundY(...at(quad, i / 4, j / 4)); low = Math.min(low, g); high = Math.max(high, g); }
      patch(quad, buffers[tint], (px, pz) => paddyFloor(groundY(px, pz), low, high - low), chunk[tint], 0, { along, across, shift: [random() * 7 + (across > along ? 100 : 0), random() * 7] }, dry);
      if (near) {
        const g = a + (b - a) * (random() < .5 ? .22 : .78), e = end + out * rs * .5, [gx, gz] = turn ? at(q, g, e) : at(q, e, g);
        const [hx, hz] = turn ? at(q, g + .01, e) : at(q, e, g + .01); // (which way that end runs, for the gate's turn)
        near.add({ quad, low, rise: high - low, tint, dry, gate: dry || b - a < 4 * rl ? null : [gx, gz, bank(gx, gz) - .001, Math.atan2(hz - gz, hx - gx)] });
      }
    };
    // Not a print of one rectangle (user 11-18: too tidy): the paddies of a row differ in width by half again, the
    // ridges between them do not run square across (each leans its own way), are thin here and broad there, and the
    // ridge down the middle of a block runs a little askew. The block's own outline and its tracks stay as they were.
    const tl = TRACK_HALF / long, ts = TRACK_HALF / short, rs = RIDGE / short;
    const Pt = (l, s) => turn ? at(q, l, s) : at(q, s, l);
    // four corners in (along the block, across it): its near edge from a to b at cA, cB, its far edge from a2 to b2 at dA, dB
    const shape = (a, b, cA, cB, a2, b2, dA, dB) => turn ? [Pt(a, cA), Pt(b, cB), Pt(b2, dB), Pt(a2, dA)] : [Pt(a, cA), Pt(a2, dA), Pt(b2, dB), Pt(b, cB)];
    track(0, 1, 0, ts); track(0, 1, 1 - ts, 1); track(0, tl, ts, 1 - ts); track(1 - tl, 1, ts, 1 - ts);
    const middle = short > .3 ? .42 + .16 * random() : null, lean = middle === null ? 0 : (random() - .5) * .09, mid = l => middle + lean * (l - .5) * 2;
    const flat = v => () => v, bands = middle === null ? [[flat(ts), flat(1 - ts)]] : [[flat(ts), l => mid(l) - rs / 2], [l => mid(l) + rs / 2, flat(1 - ts)]];
    if (middle !== null) { const quad = shape(tl, 1 - tl, mid(tl) - rs / 2, mid(1 - tl) - rs / 2, tl, 1 - tl, mid(tl) + rs / 2, mid(1 - tl) + rs / 2); FIELD_HOOKS.edge?.(quad, 'ridge', bank); patch(quad, buffers[N], bank, chunk[N], bankWall); }
    let count = Math.max(1, Math.round(long / (.11 + .05 * random())));
    bands.forEach(([lo, hi], row) => {
      if (row && random() < .3) count = Math.max(1, count + (random() < .5 ? -1 : 1));
      const widths = Array.from({ length: count }, () => .7 + .65 * random());
      for (let k = 0; k < widths.length - 1; k++) if (random() < .14) { widths[k] += widths[k + 1]; widths.splice(k + 1, 1); } // a double paddy
      const whole = widths.reduce((sum, v) => sum + v, 0), cuts = [{ lo: tl, hi: tl, w: 0 }]; let from = tl;
      widths.forEach((w, k) => { from += (1 - 2 * tl) * w / whole; const last = k === widths.length - 1, skew = last ? 0 : (random() - .5) * .42 * (1 - 2 * tl) * Math.min(w, widths[k + 1]) / whole;
        cuts.push(last ? { lo: 1 - tl, hi: 1 - tl, w: 0 } : { lo: from - skew, hi: from + skew, w: RIDGE * (.65 + .95 * random() * random()) / long }); });
      for (let k = 0; k < widths.length; k++) { const A = cuts[k], B = cuts[k + 1];
        if (k) { const quad = shape(A.lo - A.w / 2, A.lo + A.w / 2, lo(A.lo), lo(A.lo), A.hi - A.w / 2, A.hi + A.w / 2, hi(A.hi), hi(A.hi)); FIELD_HOOKS.edge?.(quad, 'ridge', bank); patch(quad, buffers[N], bank, chunk[N], bankWall); }
        const a = A.lo + A.w / 2, b = B.lo - B.w / 2, a2 = A.hi + A.w / 2, b2 = B.hi - B.w / 2;
        paddy(shape(a, b, lo(a), lo(b), a2, b2, hi(a2), hi(b2)), row ? [a2, b2, hi((a2 + b2) / 2)] : [a, b, lo((a + b) / 2)], row ? 1 : -1, RIDGE / long); }
    });
    for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) { const [px, pz] = at(q, i / 8, j / 8); taken.add(Math.floor(px / CELL) + ',' + Math.floor(pz / CELL)); }
    PARCELS.push({ q, x, z, turn, fill: filling });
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
  function addMesh(group, geometry, material) {
    const mesh = new THREE.Mesh(geometry, material); mesh.name = 'fields'; mesh.receiveShadow = true;
    // Field vertices are already in map coordinates; seasons and zoom change only the shared materials.
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; group.add(mesh);
  }
  const queued = [];
  buffers.forEach((pos, i) => {
    if (!pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    g.setAttribute('aSnowLift', new THREE.Float32BufferAttribute(lifts.get(pos), 1));
    g.setAttribute('aPlant', new THREE.Float32BufferAttribute(rows.get(pos), 2));
    g.setAttribute('aPaddy', new THREE.BufferAttribute(new Uint16Array(rims.get(pos)), 4, true));
    addMesh(overview, g, mats[i]); queued.push(g);
    for (const chunk of chunks.values()) {
      const ranges = chunk[i]; if (!ranges.length) continue;
      let count = 0; for (let j = 0; j < ranges.length; j += 2) count += ranges[j + 1] - ranges[j];
      const indices = new Uint32Array(count), box = new THREE.Box3(), point = new THREE.Vector3(); let n = 0;
      for (let j = 0; j < ranges.length; j += 2) for (let v = ranges[j]; v < ranges[j + 1]; v++) {
        indices[n++] = v; box.expandByPoint(point.fromBufferAttribute(g.attributes.position, v));
      }
      const part = new THREE.BufferGeometry();
      part.setAttribute('position', g.attributes.position); part.setAttribute('normal', g.attributes.normal);
      part.setAttribute('aSnowLift', g.attributes.aSnowLift); part.setAttribute('aPlant', g.attributes.aPlant); part.setAttribute('aPaddy', g.attributes.aPaddy);
      part.setIndex(new THREE.BufferAttribute(indices, 1));
      // The attributes cover the whole county, so automatic bounds would defeat culling. Bound only this tile's
      // referenced vertices, with room above for the snow (FIELD_SNOW), the only displacement these materials have.
      box.max.y += Math.max(FIELD_SNOW.thick, RICE_PLANTS.tall); part.boundingBox = box; part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      addMesh(tiles, part, mats[i]); queued.push(part);
      if (i < N) for (let layer = 0; layer < RICE_PLANTS.layers; layer++) addMesh(plants, part, plantMaterial(i, layer));
    }
  });
  queued.forEach(releaseAfterUpload);
  scene.add(overview, tiles, plants);
}
