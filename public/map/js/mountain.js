import { paintStands } from './yahiko-stands.js';
import { plant, updateGrove, groveStats } from './yahiko-grove.js';
import { freezeStaticMatrices } from './static-matrices.js';
import { rockSnowNodes } from './map-surface-nodes.js';
import { forestMaterial, prepareNearWood, invalidateNearWood } from './forest-nodes.js';
import { syncForestPrepass } from './forest-prepass.js';
import { perfSwitchOn } from './perf-switches.js';
import { spotPropBlocked } from './spot-clearance.js';
import { ART, MODEL_TINT } from './art.js';
// County-wide woodland, including Sado: shared CC0 trees, gradual glade edges,
// understory and rocks. Production reads offline positions and atlas PNGs.
//   · woods: CC0 low-poly trees nearby, the same geometry baked into octahedral atlases farther away;
//     dark conifers and round broadleaves, laid out by painter's rules, not survey: thick in
//     the gullies, thin on the ridges, clearings, ragged edges, thinning out toward the tops
//   · farther off the woods are fewer, larger trees, and where a tree would be too small to see the ground under the
//     woods takes their average colour (show-law.js; the form is chosen per tree, tree-lod.js treeShown)
//   · rocks: a few faceted boulders and crags on the steep high ground, snow on their tops in winter
// The former PILOT remains only as the old detail-map footprint. Background
// toy woods step aside across the county; generation is retained for rebaking.
import * as THREE from 'three';
import { scene, camera, P, lonOf, latOf, SURF } from './scene.js';
import { SHRINK } from './fade.js';
import { LOWLAND_TREE_GROW } from './scale-law.js';
import { heightAtXZ, detailTexture } from './relief.js';
import { luAt, luShare, LU } from './lu100.js';
import { inPref, nearRiver, nearFixedSite, spotClear, clearOfRailUntil } from './world.js';
import { isPlaceSite } from './place-layout.js';
import { SPOTS } from './data.js';
import { SEASON_GLSL, seasonUniforms } from './season-blend.js';
import { rngFor } from './random.js';
import { renderer, sun, invalidateShadows } from './scene.js';
import { DAY_UNIFORMS } from './daytime.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeImpostor, IMPOSTOR_VS, IMPOSTOR_FS } from './impostor.js';
import { NATURE, ROCKS } from './nature-models.js';
import { onNatureGround, natureTree, NATURE_ROCKS } from './nature-sights.js';
import { noteCrown, markOpenGround } from './open-ground.js';
import { forestRoadGap, forestRoadClear } from './forest-road.js';
import { siteGroundAt } from './site-ground.js';
import { FOREST_BOUNDS, forestBakeMode, cachedForest, cachedAtlases, releaseForestLayout } from './forest-cache.js';
import { LITE, QUALITY_BUILD } from './quality.js';
import { keepForestTree } from './graphics-options.js';
import { optionalBake, unpackArray } from './baked-data.js';
import { surfaceCacheKey } from './fine-surface.js';
import { speciesAt, TREE_ATLAS, TREE_TILE, TREE_LOD, TREE_SHAPE_GLSL, TREE_CHERRY_GLSL } from './nature-species.js';
import { LOD_GLSL, TREE_FORM_GLSL, TREE_FORM_UNIFORMS, nearMaterial, addNearTrees, updateNearTrees, nearTreeStats,
  forestPrefix, publishForestPrefix, addGPUNearSource, selectGPUNearTrees, publishGPUNearTrees, NEAR_TREE_HOOKS } from './tree-lod.js';
import { CARD_SPECIES, CARD_VARIANTS, cardTemplate } from './card-trees.js';
import { TREE_TYPIFY_MAX, TREES_FULL_WITHIN } from './scale-law.js';
import { markKind, PIXELS } from './show-law.js';
import { enqueueSceneBuild } from './scene-builds.js';
import { nameLayer } from './far-layers.js';
import { forestMainPassCovers, rejectNativeForestPlacement, registerNativeForestMember } from './native-map/forest/forest-source.js';
import { NATIVE_OWNERSHIP_CPU,newForestShadowMemo,refreshForestShadow } from './native-map/ownership-cpu.js';
import { NATIVE_PREFIX_DEPTH_REQUESTED } from './native-map/sun-layer.js';
import { registerNativeForestTile } from './native-map/forest/register.js';
import { CLEAR, cleared } from './details.js'; // (used only while planting, after both modules have loaded)
import { VILLAGE_PLAN } from './settle.js'; // (read only, after the settlements are laid: plantVillageGroves)
import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { TREE_BLEND, blendForest } from './ground-blend-trees.js';

// (11-07, user: from Niigata city northward, all of it: woods, plain trees, houses and places together)
export const PILOT = [138.95, 140.0, 37.8, 38.6]; // west, east, south, north
// PILOT remains the original DEM-detail footprint; vegetation now spans the county.
export const inPilot = (lon, lat) => lon > FOREST_BOUNDS[0] && lon < FOREST_BOUNDS[1] && lat > FOREST_BOUNDS[2] && lat < FOREST_BOUNDS[3];
const Q = new URLSearchParams(location.search);
// tree height in map units (1 unit ≈ 2.8 km): a symbol, about ten times true size; ?tree= to try others
// Inside the pilot, the houses and the places are drawn smaller than elsewhere, so a house, a tree and a place keep
// believable proportions seen from above, where there is little in front to hide them (user 11-07). A place a few times
// a house, a tree a little taller than a house, as on the illustrated bird's-eye maps. ?house= / ?landmark= to compare.
export const PILOT_SCALE = { house: +(Q.get('house') || .7), landmark: +(Q.get('landmark') || .6), pine: +(Q.get('pine') || .5), row: +(Q.get('row') || .4) };
export const pilotScale = (x, z, kind) => {
  if (Q.has('nopilot')) return 1;
  const lon=lonOf(x),lat=latOf(z);
  // County-wide vegetation is not permission to rescale every house/landmark.
  const inside = kind === 'house' || kind === 'landmark'
    ? lon>PILOT[0]&&lon<PILOT[1]&&lat>PILOT[2]&&lat<PILOT[3] : inPilot(lon,lat);
  return inside ? PILOT_SCALE[kind] : 1;
};
// trees the settlements ask for (yard and street trees, settle.js): inside the pilot they are drawn as its own trees,
// in step with the houses, instead of the kit's big ones
const villageTrees = [];
export function pilotTree(x, z, conifer = false) { if (Q.has('nopilot') || !inPilot(lonOf(x), latOf(z))) return false; villageTrees.push([x, z, conifer]); return true; }
// The trees a house's plot asks for (house-models.js HOUSE_PLOTS, houses.js): as tall as the plot says and no smaller
// up close (a yard tree is part of its house's picture, and the houses keep their size), of the kind it names. They are
// not in the baked layout (forest-cache.js): the houses are placed at every start, so their trees are planted then too,
// in batches of their own beside the baked ones. One on a road or railway is left out. false: the map has no trees here.
// (each a NATURE file: its close form is the card tree of card-trees.js CARD_SPECIES. A yard's cedars are its windbreak,
// pruned high: tree_pineTallA_detailed; the broad yard trees are mostly maple and zelkova, now and then beech or alder)
const yardTrees = [], YARD_KINDS = { cedar: ['tree_pineTallA_detailed'], pine: ['tree_pineRoundD'], cherry: ['tree_default'], persimmon: ['tree_small'],
  broad: ['tree_plateau', 'tree_detailed', 'tree_plateau', 'tree_thin', 'tree_detailed', 'tree_oak'] };
// A village's yard trees by its plan (settle.js sets yardContext: the village house a tree belongs to, and how far a
// point is from a lane): the windbreak cedars 屋敷林 stand only at a farm compound's north and west, out of town; the
// rest of a yard has its persimmon, plum, garden pine or maple; no yard tree is more than a little taller than its
// house (review, round 5: cedars twice a house's height read as a plantation); none stands on a lane or its channel.
let yardContext = null, lastYardContext = null;
export const setYardContext = fn => { yardContext = fn; if (fn) lastYardContext = fn; };
const YARD_SOFT = ['persimmon', 'pine', 'broad', 'cherry', 'persimmon', 'broad'];
function villageYardTree(x, z, size, kind, grove = false) {
  const c = (yardContext || (grove ? lastYardContext : null))?.(x, z); if (!c) return grove ? null : { size, kind };
  if (c.lane < .007) return null; // (on a lane or its channel: left out)
  const { house, fabric } = c, dx = x - house.x, dz = z - house.z, north = dz < -.015, west = dx < -.015;
  const r = rngFor('yard-kind', x.toFixed(4), z.toFixed(4))();
  if (!grove && kind === 'cedar' && !(house.type === 'farm' && fabric !== 'town' && fabric !== 'city' && (north || west))) kind = YARD_SOFT[Math.floor(r * YARD_SOFT.length)];
  // a windbreak's cedars may stand up to about twice the eaves (a farm's eaves are about .6 of its height); a yard tree
  // that stands for the yard, a third more than its house
  // (a windbreak's cedars 屋敷林 are 12–18 m whatever the house: niigata-art-lab scene-desc/DESIGN.md 「四」; settle.js
  // gives the house's metre. Without it, as before: a quarter over the house)
  const cap = grove === 'windbreak' && kind === 'cedar' && house.metre ? 18 * house.metre
    : house.height * (grove === 'windbreak' && kind === 'cedar' ? 1.25 : grove ? 1.3 : kind === 'cedar' ? 1.45 : 1.05);
  return { size: Math.min(size, cap * (.85 + .15 * r)), kind };
}
export function yardTree(x, y, z, size, kind = 'broad', grove = false, turn = 0) {
  if (Q.has('nopilot') || Q.has('bakeTerrain') || forestBakeMode || !inPilot(lonOf(x), latOf(z))) return false;
  const v = villageYardTree(x, z, size, kind, grove); if (!v) return true; size = v.size; kind = v.kind;
  if ((!ART.model && forestRoadGap(x, z, size * .12, .05) < 0) || clearOfRailUntil(x, z, .01) < TREES_FULL_WITHIN) return true; // (the Shinkansen widens with the zoom: a tree it reaches while every tree still stands is left out)
  const rnd = rngFor('yard-tree', x.toFixed(5), z.toFixed(5)), files = YARD_KINDS[kind] || YARD_KINDS.broad, file = files[Math.floor(rnd() * files.length)];
  // (a cherry is one of the trees that turn pink in spring, nature-species.js TREE_CHERRY_GLSL; no other tree of its build is)
  let tone = rnd(); for (let i = 0; i < 40 && (tone * 91.7 % 1 < .45) !== (kind === 'cherry'); i++) tone = rnd();
  yardTrees.push({ x, y: y - size * .02, z, size: size * (.92 + .16 * rnd()), kind: kind === 'cedar' || kind === 'pine' ? 0 : 1, tone, band: Math.min(1, Math.max(0, .2 + (rnd() - .5) * .5)),
    nrm: new THREE.Vector3(0, .95, 0), low: 0, yard: true, turn, windbreak: grove==='windbreak', cherry: kind === 'cherry', species: NATURE.findIndex(entry => entry.file === file) });
  return true;
}
// The tree masses a hamlet has besides each plot's own few (review, round 7: the village was bare), by rule from the
// village plan (settle.js VILLAGE_PLAN, read only):
//   · 屋敷林: a farm compound out of town, and every scattered farmstead, has a windbreak of pruned cedars, a tight row
//     along its plot's north and west edges (5–12 of them, the row's ends a little ragged), a broadleaf or two among them
//   · about a third of the hamlet's houses have one substantial yard tree in a back corner: zelkova, persimmon or pine
//   · none on a lane or its channel (yardTree), none in a town street's plot (its yard is behind the house: 'back')
const PLOT_TOP = .009; // (houses.js: a plot's top above its house's base)
function plantVillageGroves() {
  const plots = VILLAGE_PLAN?.plots; if (!plots?.length || !lastYardContext) return 0;
  let n = 0;
  const plant = (x, z, y, size, kind, grove) => { const before = yardTrees.length; yardTree(x, y, z, size, kind, grove); n += yardTrees.length - before; };
  for (const plot of plots) {
    const main = plot.houses?.find(h => h.role === 'main'), poly = plot.poly; if (!main || !poly || plot.yard === 'back' || plot.fabric === 'town') continue;
    const f = HOUSE_FOOTPRINTS[main.type]; if (!f) continue;
    const k = (main.s || 1) * pilotScale(main.x, main.z, 'house'), height = f.height * k, y = SURF + (main.y ?? heightAtXZ(main.x, main.z)) + PLOT_TOP * k;
    const rnd = rngFor('village-grove', main.x.toFixed(4), main.z.toFixed(4));
    const cx = poly.reduce((a, p) => a + p[0], 0) / 4, cz = poly.reduce((a, p) => a + p[1], 0) / 4;
    if (main.type === 'farm' && (plot.fabric === 'farmstead' || rnd() < .75)) {
      // the plot's edges that face north (−z) or west (−x), a row of cedars just inside each
      let count = 0; const want = 5 + Math.floor(rnd() * 8);
      for (let e = 0; e < 4 && count < want; e++) {
        const a = poly[e], b = poly[(e + 1) % 4], mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2 - cz, l = Math.hypot(mx, mz) || 1;
        if (!(mz / l < -.55 || mx / l < -.55)) continue;
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]), step = height * .2, m = Math.max(2, Math.floor(L / step));
        for (let i = 0; i < m && count < want; i++) {
          const t = (i + .5 + (rnd() - .5) * .4) / m, inset = height * (.09 + rnd() * .06);
          const x = a[0] + (b[0] - a[0]) * t - mx / l * inset, z = a[1] + (b[1] - a[1]) * t - mz / l * inset;
          if (Math.hypot(x - main.x, z - main.z) < Math.hypot(main.hw || .03, main.hd || .03) * .9) continue; // (not on the house)
          const broad = rnd() < .14, end = i === 0 || i === m - 1;
          plant(x, z, y, height * (broad ? 1.0 : (end ? 1.35 : 1.6) + rnd() * .5), broad ? (rnd() < .5 ? 'broad' : 'persimmon') : 'cedar', 'windbreak'); count++;
        }
      }
    } else if (plot.fabric === 'hamlet' && rnd() < .34) {
      // one big yard tree in a back corner
      const c = rnd() < .5 ? poly[2] : poly[3], t = .72 + rnd() * .1, x = cx + (c[0] - cx) * t, z = cz + (c[1] - cz) * t;
      if (Math.hypot(x - main.x, z - main.z) > Math.hypot(main.hw || .03, main.hd || .03) * .8) plant(x, z, y, height * (1.1 + rnd() * .2), ['broad', 'persimmon', 'pine', 'broad'][Math.floor(rnd() * 4)], 'yard');
    }
  }
  return n;
}
function plantYardTrees() {
  if (!yardTrees.length) return; const tiles = new Map();
  for (const t of yardTrees) pushForestTree(tiles, Math.floor(t.x / TREE_TILE) + ',' + Math.floor(t.z / TREE_TILE), t);
  trees += yardTrees.length; yardTrees.length = 0; plantForest(tiles);
}
export const TREES = { size: +(Q.get('tree') || .11), thick: +(Q.get('thick') || 1), cards: Q.get('trees') === 'cards' };
const [PX0, PZ0] = P(FOREST_BOUNDS[0], FOREST_BOUNDS[3]), [PX1, PZ1] = P(FOREST_BOUNDS[1], FOREST_BOUNDS[2]);


const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - s) + hash(i + 1, j) * s) * (1 - t) + (hash(i, j + 1) * (1 - s) + hash(i + 1, j + 1) * s) * t; };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- the woods as the ground sees them: cover, share of conifers, autumn band (for the far view, ground.js) ----------
const WG = LITE ? 0.1 : 0.05; // map units per texel (lite: half the forest bake's, tools/bake-lite-woods.mjs)
const WW = Math.ceil((PX1 - PX0) / WG), WH = Math.ceil((PZ1 - PZ0) / WG);
const woodsData = new Uint8Array(WW * WH * 4);
export const woodsTex = new THREE.DataTexture(woodsData, WW, WH, THREE.RGBAFormat);
woodsTex.colorSpace = THREE.NoColorSpace; woodsTex.magFilter = woodsTex.minFilter = THREE.LinearFilter; woodsTex.generateMipmaps = false;
// The near understorey uses blue for small crown relief. The regional colour
// pass needs the original autumn band instead; never overwrite that survey.
const surveyWoods = ART.model && !LITE ? new THREE.DataTexture(new Uint8Array(woodsData.length), WW, WH, THREE.RGBAFormat) : null;
if (surveyWoods) surveyWoods.minFilter = surveyWoods.magFilter = THREE.LinearFilter;
export async function loadLiteWoods() {
  await optionalBake('data/woods-lite.json', async d => {
    if (d.width !== WW || d.height !== WH) throw Error('Unexpected overview forest dimensions');
    woodsData.set(await unpackArray(d.rgba, Uint8Array, woodsData.length)); woodsTex.needsUpdate = true;
  });
}
export const woodsGrid = new THREE.Vector4(PX0, PZ0, WW * WG, WH * WG);

// the trees' colours through the year (lit side; the shade side is the same leaning cool and dark)
// broadleaf autumn runs by height: green-gold at the foot, gold, orange, red near the tops
import { WOOD_COLOURS } from './look-wgsl/tables.js';
export { WOOD_COLOURS };
export const WOOD_GLSL = `
uniform vec3 uConifer[4], uBroad[4], uFall[4];
vec3 fallAt( float b ) { b = clamp( b, 0., 1. ) * 3.; return b < 1. ? mix( uFall[0], uFall[1], b ) : b < 2. ? mix( uFall[1], uFall[2], b - 1. ) : mix( uFall[2], uFall[3], b - 2. ); }
// a tree's colour: kind 0 conifer .. 1 broadleaf, band: where it sits on the autumn ramp
vec3 woodColour( float kind, float band, vec4 w ) {
  vec3 con = uConifer[0] * w.x + uConifer[1] * w.y + uConifer[2] * w.z + uConifer[3] * w.w;
  vec3 br = uBroad[0] * w.x + uBroad[1] * w.y + fallAt( band ) * w.z + uBroad[3] * w.w;
  return mix( con, br, kind );
}`;
export const woodUniforms = () => ({ uConifer: WOOD_COLOURS.conifer, uBroad: WOOD_COLOURS.broad, uFall: WOOD_COLOURS.fall,
  uWoods: { value: woodsTex }, uSurveyWoods: { value: surveyWoods }, uWoodsGrid: { value: woodsGrid } });

// ---------- the trees: one quad each, facing the camera ----------
const TREE_VS = `
attribute vec3 aPos, aNrm; attribute vec4 aInfo; // size, kind (0 conifer, 1 broad), tone, autumn band
varying vec2 vUv; varying vec4 vInfo; varying vec3 vNrm, vWorld, vRight, vUp, vToCam; varying float vShown;
${TREE_FORM_GLSL}
#include <fog_pars_vertex>
void main() {
  vec3 right = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] );
  vec3 camUp = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  // upright, but leaning back toward the screen's up as the camera looks down, so a tree seen from above doesn't flatten
  vec3 up = normalize( mix( vec3( 0., 1., 0. ), camUp, .55 ) );
  // a tree too small on screen is not drawn, and the ground keeps its colour (tree-lod.js treeShown)
  vShown = treeShown( aPos, cameraPosition, aInfo.x, aInfo.z );
  float size = aInfo.x * uTreeTypify, wide = aInfo.y < .5 ? .5 : .62;
  vec3 world = aPos + right * position.x * size * wide + up * position.y * size;
  vUv = position.xy; vInfo = aInfo; vNrm = aNrm; vWorld = aPos; vRight = right; vUp = up; vToCam = normalize( cameraPosition - aPos );
  vec4 mvPosition = viewMatrix * vec4( world, 1. );
  gl_Position = vShown > 0. ? projectionMatrix * mvPosition : vec4( 2., 2., 2., 1. );
  #include <fog_vertex>
}`;
const TREE_FS = `
${SEASON_GLSL}
${WOOD_GLSL}
uniform vec3 uSunDir, uDayLight; uniform float uDirect; // daytime.js: the light's direction and strength, the day's tint
varying vec2 vUv; varying vec4 vInfo; varying vec3 vNrm, vWorld, vRight, vUp, vToCam; varying float vShown;
#include <fog_pars_fragment>
void main() {
  if ( fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ) + vec2( 17., 5. ), vec2( .06711056, .00583715 ) ) ) ) >= vShown ) discard;
  vec4 sw = seasonAt( vWorld );
  float kind = vInfo.y, tone = vInfo.z;
  vec2 q = vUv; // x -1..1 across, y 0..1 up
  float inside, snowy = 0.; vec3 n; float trunk = 0.;
  if ( kind < .5 ) {
    // conifer: three stacked tiers, each widest at its foot, a little lopsided
    float y = q.y, tier = fract( y * 2.6 + .15 ), env = 1. - y;
    float w = env * ( .55 + .45 * ( 1. - tier ) ) * ( 1. + .08 * sin( tone * 40. ) );
    inside = w - abs( q.x - .05 * ( tone - .5 ) * y );
    n = normalize( vec3( q.x / max( w, .05 ) * .85, .35 + .45 * tier, .55 ) );
    snowy = smoothstep( .45, .8, tier ) * smoothstep( .05, .25, w - abs( q.x ) + .1 );
    trunk = step( abs( q.x ), .09 ) * step( y, .1 );
  } else {
    // broadleaf: a lumpy round crown of a few balls on a short trunk
    vec2 p = vec2( q.x * .62, q.y );
    float j = tone * 6.28;
    vec3 b[4]; b[0] = vec3( 0., .5, .32 ); b[1] = vec3( -.2 + .03 * sin( j ), .42, .22 ); b[2] = vec3( .2, .44 + .03 * cos( j ), .23 ); b[3] = vec3( .04 * cos( j ), .7, .2 );
    inside = -1.; vec3 best = vec3( 0. );
    for ( int i = 0; i < 4; i++ ) { vec2 o = p - b[i].xy; float e = b[i].z - length( o );
      if ( e > inside ) { inside = e; best = vec3( o / b[i].z, 0. ); } }
    inside *= 3.;
    n = normalize( vec3( best.xy, sqrt( max( 0., 1. - dot( best.xy, best.xy ) ) ) + .2 ) );
    trunk = step( abs( p.x ), .035 ) * step( p.y, .2 );
    inside = max( inside, trunk * .1 );
    snowy = smoothstep( .3, .8, n.y ) * .5;
  }
  float aa = fwidth( inside ) * .8;
  float alpha = smoothstep( -aa, aa, inside );
  // bare winter broadleaves: a see-through haze of twigs
  alpha *= 1. - kind * sw.w * .7 * ( 1. - trunk );
  if ( alpha < .02 ) discard;
  // light: the crown's own roundness bent toward the slope it stands on, so a wood on a shaded slope is in shade
  vec3 N = normalize( vRight * n.x + vUp * n.y + vToCam * n.z );
  float sunk = length( vNrm );
  N = normalize( N * .3 + vNrm / sunk );
  // (flat ground faces the sun at about .6: slopes turned away from it fall into shade, as whole hillsides)
  float ndl = dot( N, uSunDir ), lit = smoothstep( .3, .75, ndl ) * uDirect;
  vec3 base = woodColour( kind, vInfo.w, sw ) * ( .95 + .1 * tone ) * sunk;
  base = mix( vec3( dot( base, vec3( .3, .59, .11 ) ) ), base, .72 ) * .82; // quiet, as in the paintings
  // shade leans cool blue-green, the sun side warm; the foot of each crown a little darker
  vec3 col = mix( base * vec3( .5, .56, .7 ), base * vec3( 1.1, 1.05, .94 ), lit ) * ( .84 + .16 * smoothstep( 0., .45, q.y ) );
  col = mix( col, base * .35, trunk );
  // snow sits on the tiers in winter: ivory in the sun, blue-grey in shade
  float snow = sw.w * snowy * ( 1. - trunk ) * ( kind < .5 ? .9 : .6 );
  col = mix( col, mix( vec3( .55, .62, .78 ), vec3( 1., .98, .93 ), lit ), snow );
  gl_FragColor = vec4( col * uDayLight, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export const SUN_DIR = DAY_UNIFORMS.uLightDir.value; // the light's direction, moved by daytime.js
const dayUniforms = () => ({ uSunDir: DAY_UNIFORMS.uLightDir, uDirect: DAY_UNIFORMS.uDirect, uDayLight: DAY_UNIFORMS.uDayLight, uWoodsDay: DAY_UNIFORMS.uWoodsDay }); // (uWoodsDay: WebGPU's forest-nodes.js)
let treeMat, trees = 0, lowTrees = 0, scrub = 0, groves = 0;

// the ground's slope under a tree: the drawn shape plus the finer folds (relief.js detailTexture), as the ground is lit
let DET;
function detailAt(x, z) {
  if (DET === undefined) DET = detailTexture();
  if (!DET) return [0, 0, 0];
  const { data, W, H, grid, scale } = DET, i = Math.floor((x - grid.x) / grid.z * W), j = Math.floor((z - grid.y) / grid.w * H);
  if (i < 0 || j < 0 || i >= W || j >= H) return [0, 0, 0];
  const k = (j * W + i) * 4; return [(data[k] / 255 * 2 - 1) * scale, (data[k + 1] / 255 * 2 - 1) * scale, data[k + 2] / 255];
}
function terrainNormal(x, z) {
  const e = .04, hx = heightAtXZ(x + e, z) - heightAtXZ(x - e, z), hz = heightAtXZ(x, z + e) - heightAtXZ(x, z - e), [dx, dz] = detailAt(x, z);
  return new THREE.Vector3(-hx / (2 * e) - dx * .8, 1, -hz / (2 * e) - dz * .8).normalize();
}

// ---------- procedural fallback models (downloaded CC0 geometry is preferred) ----------
// Each model is about 1 tall. Vertex colours carry data, not colour: r = how open to the sky (dark low and inside the
// crown), g = which clump of leaves (so one tree can hold a few shades of the season's colour), b = 1 leaves, 0 trunk.
const tnoise = (x, y, z) => Math.sin(x * 12.9 + y * 7.1) * Math.sin(y * 9.7 + z * 11.3) * Math.sin(z * 8.3 + x * 5.9);
function paint(g, fn) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const p = g.attributes.position, c = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const [r, gg, b] = fn(v); c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
// normals bent toward pointing out from a centre (or an axis): the crown lit as one soft mass, as stylized trees are
function roundNormals(g, centre, k, axis = false) {
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(centre); if (axis) v.y = Math.max(v.y * .4, 0) + .25; v.normalize();
    m.fromBufferAttribute(n, i).lerp(v, k).normalize(); n.setXYZ(i, m.x, m.y, m.z);
  }
  return g;
}
function lumpy(g, amp, seed) {
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + amp * tnoise(v.x * 3 + seed, v.y * 3, v.z * 3 - seed); p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
  g.computeVertexNormals(); return g;
}
function broadModel() {
  const parts = [], C = new THREE.Vector3(0, .62, 0);
  const trunk = new THREE.CylinderGeometry(.03, .05, .45, 6); trunk.translate(0, .225, 0);
  parts.push(paint(trunk, () => [.4, .5, 0]));
  const balls = [[0, .62, 0, .3, .5], [0, .86, .02, .2, .2]];
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + .4 * Math.sin(i * 3.1), d = .2 + .04 * Math.sin(i * 1.7);
    balls.push([Math.cos(a) * d, .55 + .12 * Math.sin(i * 2.3), Math.sin(a) * d, .2 + .04 * Math.cos(i * 1.3), i / 6]); }
  balls.forEach(([x, y, z, r, id], k) => {
    let g = lumpy(new THREE.IcosahedronGeometry(r, 2), .12, k * 1.7); g.translate(x, y, z);
    g = paint(g, v => { const out = v.distanceTo(C) / .42, up = (v.y - .35) / .6;
      return [Math.min(1, .3 + .25 * out + .5 * up), id, 1]; });
    parts.push(roundNormals(g, C, .6));
  });
  return mergeGeometries(parts);
}
function coniferModel() {
  const parts = [], trunk = new THREE.CylinderGeometry(.025, .04, .25, 6); trunk.translate(0, .125, 0);
  parts.push(paint(trunk, () => [.4, .5, 0]));
  for (let i = 0; i < 5; i++) {
    const y0 = .12 + i * .165, h = .34 - i * .03, r = .3 * (1 - i * .17);
    let g = new THREE.ConeGeometry(r, h, 9, 2, true); g.translate(0, y0 + h / 2, 0);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let j = 0; j < p.count; j++) { v.fromBufferAttribute(p, j); if (v.y < y0 + .01) { const k = 1 + .22 * tnoise(v.x * 9 + i, i, v.z * 9); p.setXYZ(j, v.x * k, v.y - .03 * Math.abs(tnoise(v.x * 7, i, v.z * 7)), v.z * k); } }
    g.computeVertexNormals();
    g = paint(g, v => [Math.min(1, .3 + .7 * Math.min(1, (v.y - y0) / h) * .6 + .25 * i / 4), (i * .37) % 1, 1]);
    parts.push(roundNormals(g, new THREE.Vector3(0, y0, 0), .45, true));
  }
  return mergeGeometries(parts);
}
// above the woods: low dwarf-pine scrub (haimatsu) and alpine bushes, a low lumpy mound about a third as tall as wide
function scrubModel() {
  const parts = [], C = new THREE.Vector3(0, .1, 0);
  [[0, .12, 0, .3, .2], [-.28, .08, .1, .22, .5], [.26, .09, -.08, .24, .8], [.05, .07, -.3, .2, .35], [-.05, .08, .3, .2, .65]].forEach(([x, y, z, r, id], k) => {
    let g = lumpy(new THREE.IcosahedronGeometry(r, 2), .15, k * 2.3 + 9); g.scale(1, .55, 1); g.translate(x, y, z);
    g = paint(g, v => [Math.min(1, .35 + .6 * Math.max(0, v.y) / .25), id, 1]);
    parts.push(roundNormals(g, C, .55));
  });
  return mergeGeometries(parts);
}
const IMP_VS = `
attribute vec3 aPos, aNrm; attribute vec4 aInfo; // size, kind (0 conifer, 1 broad), tone, autumn band
attribute float aLow; // 1 for the trees of the plain and the villages: they keep in step with the houses (SHRINK)
uniform float uCentreY, uRadius, uShrink, uLowGrow, uNearEnabled; uniform vec3 uViewPos;
varying vec4 vInfo; varying vec3 vNrm, vWorld; varying float vYaw, vShown;
${IMPOSTOR_VS}
${TREE_SHAPE_GLSL}
${TREE_FORM_GLSL}
#ifndef DEPTH
#include <fog_pars_vertex>
#endif
void main() {
  float d = distance( uViewPos, aPos ); // (the real camera, also while the shadow is drawn from the sun)
  float size = aInfo.x * mix( 1., uShrink * uLowGrow, aLow ), yaw = fract( aInfo.z * 13.7 ) * 6.2832, c = cos( yaw ), s = sin( yaw );
  vShown = treeShown( aPos, uViewPos, size, aInfo.z ); size *= uTreeTypify;
  vec3 centre = aPos + vec3( 0., uCentreY * size, 0. ), rel = cameraPosition - centre;
  float D = max( 2. * uRadius * size, 1e-5 );
  vec3 shape = treeShape(aInfo.z);
  vec3 camLocal = vec3( c * rel.x - s * rel.z, rel.y, s * rel.x + c * rel.z ) / D / shape;
  vec3 corner = impostorCorner( camLocal, position.xy ) * shape;
  vec3 world = centre + vec3( c * corner.x + s * corner.z, corner.y, -s * corner.x + c * corner.z ) * D;
  #ifndef DEPTH
  world += normalize( rel ) * uRadius * size * .7 * ( 1. - uNearEnabled * ( 1. - smoothstep( ${TREE_LOD.start.toFixed(1)}, ${TREE_LOD.end.toFixed(1)}, d / treeDetailScale(aInfo.x) ) ) ); // drawn a little toward the camera, so a slope behind doesn't cut its foot
  #endif
  vInfo = aInfo; vNrm = aNrm; vWorld = aPos; vYaw = yaw;
  vec4 mvPosition = viewMatrix * vec4( world, 1. );
  gl_Position = vShown > 0. ? projectionMatrix * mvPosition : vec4( 2., 2., 2., 1. );
  #ifndef DEPTH
  #include <fog_vertex>
  #endif
}`;
// the shadow: the same tree seen from the sun, its cut-out only
const IMP_DEPTH_FS = `
#include <packing>
${IMPOSTOR_FS}
${LOD_GLSL}
${SEASON_GLSL}
varying vec3 vWorld; varying vec4 vInfo; varying float vShown;
float formNoise() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ) + vec2( 17., 5. ), vec2( .06711056, .00583715 ) ) ) ); }
void main() {
  if ( formNoise() >= vShown ) discard;
  vec4 ic; vec3 n; impostorSample( ic, n );
  float alpha = ic.a * ( 1. - vInfo.y * seasonAt( vWorld ).w * .55 * step( .5, ic.b ) );
  #ifdef SCRUB
  alpha *= 1. - seasonAt( vWorld ).w * .75;
  #endif
  float noise = lodNoise();
  if ( alpha < .5 || noise < nearTree( vWorld, vInfo.x ) ) discard;
  gl_FragColor = packDepthToRGBA( gl_FragCoord.z );
}`;
const modelForestTint = channel => ART.mini ? ` * vec3( ${MODEL_TINT[channel].map(v => v.toFixed(3)).join(', ')} )` : '';
const IMP_FS = `
${SEASON_GLSL}
${WOOD_GLSL}
${IMPOSTOR_FS}
${LOD_GLSL}
uniform vec3 uSunDir, uDayLight; uniform float uDirect; // daytime.js: the light's direction and strength, the day's tint
varying vec4 vInfo; varying vec3 vNrm, vWorld; varying float vYaw, vShown;
#include <fog_pars_fragment>
void main() {
  if ( fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ) + vec2( 17., 5. ), vec2( .06711056, .00583715 ) ) ) ) >= vShown ) discard;
  if ( lodNoise() < nearTree( vWorld, vInfo.x ) ) discard;
  vec4 ic; vec3 n; impostorSample( ic, n );
  float alpha = smoothstep( .25, .6, ic.a ), leaf = step( .5, ic.b );
  vec4 sw = seasonAt( vWorld );
  float kind = vInfo.y, tone = vInfo.z;
  alpha *= 1. - kind * sw.w * .55 * leaf; // bare winter broadleaves: a see-through haze of twigs
  #ifdef SCRUB
  alpha *= 1. - sw.w * .75; // the scrub is under the snow in winter
  #endif
  if ( alpha < .02 ) discard;
  float c = cos( vYaw ), s = sin( vYaw );
  n = normalize(n / treeShape(tone));
  vec3 N = normalize( vec3( c * n.x + s * n.z, n.y, -s * n.x + c * n.z ) );
  // the crown's own form, and the slope it stands on, so a wood on a shaded slope is in shade
  float sunk = length( vNrm );
  N = normalize( N * .75 + vNrm / sunk * .6 );
  float ndl = dot( N, uSunDir ), lit = smoothstep( .1, .7, ndl ) * uDirect;
  vec3 base = woodColour( kind, vInfo.w + ( ic.g - .5 ) * .45, sw ) * ( .9 + .2 * fract( tone * 7. ) ) * sunk;
  // autumn doesn't come to every tree at once: some stay green or half-turned, and inside a crown a clump or two lags
  // behind (the greens looked real and the turned colours toyish: a turned wood is never one even colour)
  #ifdef SCRUB
  // dwarf pine stays dark green all year; the alpine bushes among it (rowan, birch) turn red and gold in autumn
  base = uConifer[0] * sw.x + uConifer[1] * sw.y + uConifer[2] * sw.z + uConifer[3] * sw.w;
  base = mix( base, fallAt( .75 + .25 * fract( tone * 5. ) ), sw.z * step( .55, fract( tone * 2.3 + ic.g * .4 ) ) ) * ( .9 + .2 * fract( tone * 7. ) ) * sunk;
  #endif
  float lag = max( step( fract( tone * 3.7 ), .28 - .2 * vInfo.w ) * .85, smoothstep( .72, .95, ic.g ) * .55 );
  vec3 green = mix( uBroad[1], uBroad[0], .3 ) * vec3( .95, .92, .8 );
  base = mix( base, green * ( .9 + .2 * fract( tone * 5. ) ) * sunk, sw.z * kind * lag );
  base = mix(base, vec3(.13, .17, .055) * sunk, step(1.5, tone) * .48);
${TREE_CHERRY_GLSL}
  float lum = dot( base, vec3( .3, .59, .11 ) );
  base = mix( vec3( lum ), base, .7 ) * .86;
  base *= kind < .5 ? 1.3 : 1.; // the conifers' dark green still shows its light and shade
  // Match the landscape light in the miniature view, without changing the classic palette or the snow caps.
  vec3 shade = mix( base, vec3( lum * .86 ), .45 ) * vec3( .46, .52, .66 )${modelForestTint('shade')};
  vec3 sunlit = base * vec3( 1.12, 1.06, .92 )${modelForestTint('lit')} * ( kind < .5 ? 1.25 : 1. ) + vec3( .03, .02, 0. ) * kind;
  vec3 col = mix( shade, sunlit, lit ) * ( .66 + .34 * ic.r );
  col = mix( col, vec3( .2, .16, .13 ) * ( .6 + .4 * lit ), 1. - leaf );
  // snow only on the tops of the crowns and tiers, so a snowy wood stays dark green and grey under white caps
  float snow = sw.w * smoothstep( .7, .95, N.y ) * ( .35 + .65 * ic.r ) * leaf * ( kind < .5 ? .75 : .18 ); // (bare broadleaves hold little snow: grey-violet twigs, not white puffs)
  col = mix( col, mix( vec3( .55, .62, .78 ), vec3( 1., .98, .93 ), lit ), snow );
  gl_FragColor = vec4( col * uDayLight, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
// the trees of the plain and the villages, at the region view, against a house (about .11 tall then, kit.js): a little
// taller than the houses, as round the farmsteads; they come down with the houses as you close in (SHRINK)
export const LOW_GROW = { value: +(Q.get('lowgrow') || LOWLAND_TREE_GROW * PILOT_SCALE.house) };
let impostorMats, treeCardPosition;
const impostorMeshes = [];
// Missing downloads fall back per species, not by changing the placement RNG.
const treeModels = NATURE.map(entry => () => entry.geometry || (entry.scrub ? scrubModel() : entry.kind ? broadModel() : coniferModel()));
let nearMats;
function bakeTrees() {
  const baked = [];
  try {
    for (const model of treeModels) {
      const geometry = model();
      // 48px per view is ample after the near mesh fades; keep all 144 angles.
      try { baked.push(bakeImpostor(renderer, geometry, TREE_ATLAS)); }
      finally { if (!NATURE.some(entry => entry.geometry === geometry)) geometry.dispose(); }
    }
    return baked;
  } catch (error) { baked.forEach(b => b.target.dispose()); throw error; }
}
function treeImpostors() {
  if (impostorMats) return impostorMats;
  let baked;
  // (the model draws its far trees from the card trees' far tier, trees.js installNatureTrees: their pictures are baked
  // here from that shape, not read from the offline atlases of the downloaded models)
  try { baked = (ART.model ? null : cachedAtlases()) || bakeTrees(); }
  catch (error) { console.warn('Mountain atlas unavailable; using tree cards', error); return null; }
  impostorMats = baked.map((b, i) => {
    // (the model: the round-crowned cherries are pink in spring in every form, as the close card trees are)
    let m = new THREE.ShaderMaterial({ defines: { ...(NATURE[i].scrub ? { SCRUB: '' } : {}), ...(ART.model && NATURE[i].file === 'tree_default' ? { TREE_CHERRY: '' } : {}) },
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uSunDir: { value: SUN_DIR },
        uSprites: { value: b.sprites }, uCentreY: { value: b.centre.y }, uRadius: { value: b.radius } }]),
      vertexShader: IMP_VS, fragmentShader: IMP_FS, fog: true, alphaToCoverage: true
    });
    const shared = { uNearEnabled: { value: NATURE[i].geometry && !Q.has('atlasOnly') ? 1 : 0 }, uImpColour: { value: b.colour }, uImpNormal: { value: b.normal }, uShrink: SHRINK, uLowGrow: LOW_GROW, uViewPos: { value: camera.position }, ...TREE_FORM_UNIFORMS };
    Object.assign(m.uniforms, seasonUniforms, woodUniforms(), dayUniforms(), shared);
    if (renderer.isWebGPURenderer) {
      const native = forestMaterial(m.uniforms,'atlas',m.defines);
      m.dispose(); m=native;
      m.userData.bake=b;
      return m;
    }
    m.userData.bake = b;
    m.userData.depth = new THREE.ShaderMaterial({ defines: { ...m.defines, DEPTH: '' }, vertexShader: IMP_VS, fragmentShader: IMP_DEPTH_FS,
      uniforms: { ...shared, ...seasonUniforms, uSprites: m.uniforms.uSprites, uCentreY: m.uniforms.uCentreY, uRadius: m.uniforms.uRadius } });
    return m;
  });
  nearMats = impostorMats.map(m => nearMaterial(m, IMP_FS, IMPOSTOR_FS, SEASON_GLSL));
  // Detach the old target's WebGL disposal listeners before Three replaces its context state.
  // Disposing these handles after restoration asks the new context to delete objects from the lost one.
  renderer.domElement.addEventListener('webglcontextlost', () => {
    impostorMats.forEach(m => m.userData.bake.target?.dispose());
  });
  // Render-target images exist only on the GPU. Recreate them from retained geometries after a lost context.
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (impostorMats.every(m => m.userData.bake.offline)) return; // retained PNG bitmaps re-upload automatically
    let restored;
    try { restored = bakeTrees(); }
    catch (error) {
      console.warn('Mountain atlas restore failed; using tree cards', error);
      impostorMats.forEach(m => { m.uniforms.uNearEnabled.value = 0; });
      impostorMeshes.forEach(entry => setTreeForm(entry, treeMat, treeCardPosition));
      return;
    }
    restored.forEach((b, i) => {
      const m = impostorMats[i], previous = m.userData.bake;
      m.uniforms.uImpColour.value = b.colour; m.uniforms.uImpNormal.value = b.normal;
      m.uniforms.uSprites.value = b.sprites; m.uniforms.uCentreY.value = b.centre.y; m.uniforms.uRadius.value = b.radius;
      m.userData.bake = b; previous.target?.dispose();
      impostorMeshes.forEach(entry => {
        if (entry.kind === i) setTreeForm(entry, m, entry.corners);
      });
    });
  });
  return impostorMats;
}

function setTreeForm({ mesh, pool }, material, position) {
  mesh.material = material;
  if (pool) {
    pool.shape.setAttribute('position', position);
    // Keep the pool's owned attribute (and GPU allocation) even on restoration.
    const dst = mesh.geometry.attributes.position;
    if (dst) { dst.array.set(position.array); dst.needsUpdate = true; }
  } else mesh.geometry.setAttribute('position', position);
}

function gpuForestDraws() {
  const far = new Map(), near = new Set(), view = new THREE.Frustum(), shadowView = new THREE.Frustum();
  const projection = new THREE.Matrix4(), visibleTiles = [];
  const memo=NATIVE_OWNERSHIP_CPU&&NATIVE_PREFIX_DEPTH_REQUESTED?newForestShadowMemo(projection):null;
  let hasShadowView = false, nearChanged = false, nearRevision=0;
  function publishShadow(){for(const species of near)publishGPUNearTrees(species,shadowView,true);}
  const before = scene.onBeforeRender, after = scene.onAfterRender;
  function register(mesh) { scene.add(mesh); freezeStaticMatrices(mesh); nameLayer(mesh, 'forest'); }
  function showShadow(on) {
    for (const { shadow } of near) shadow.mesh.visible = on && shadow.mesh.geometry.instanceCount > 0;
  }
  function showMain(on) {
    for (const { pool } of far.values()) pool.mesh.visible = on && pool.mesh.geometry.instanceCount > 0;
    for (const { main } of near) main.mesh.visible = on && main.mesh.geometry.instanceCount > 0;
  }
  scene.onBeforeRender = function (r, s, cam, target) {
    if (r !== renderer) return before.call(this, r, s, cam, target);
    if(!NATIVE_OWNERSHIP_CPU||cam===sun.shadow.camera)projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    if (cam === sun.shadow.camera) {
      // ShadowNode calls this recursively, with an already positioned sun camera.
      // Select using the original tile spheres, not the main camera's batch membership.
      if(!memo||!memo.matrix.equals(projection)||memo.system!==cam.coordinateSystem||memo.reversed!==cam.reversedDepth)
        shadowView.setFromProjectionMatrix(projection,cam.coordinateSystem,cam.reversedDepth);
      hasShadowView = true;
      if(memo){refreshForestShadow(memo,projection,nearRevision,cam.coordinateSystem,cam.reversedDepth,publishShadow);nearChanged=false;}
      else publishShadow();
      showMain(false); showShadow(true);
      before.call(this, r, s, cam, target);
      return;
    }
    if (cam === camera && hasShadowView && nearChanged) {
      // Make real membership changes visible to the existing bounded caster audit.
      if(memo)refreshForestShadow(memo,memo.matrix,nearRevision,memo.system,memo.reversed,publishShadow);
      else publishShadow();
      nearChanged = false;
    }
    showShadow(true);
    before.call(this, r, s, cam, target);
    if(forestMainPassCovers(scene,cam,target)){showShadow(false);showMain(false);return;}
    if(NATIVE_OWNERSHIP_CPU)projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    const clip = view.setFromProjectionMatrix(projection, cam.coordinateSystem, cam.reversedDepth);
    for (const { pool, sources } of far.values()) {
      if (!pool.mesh.layers.test(cam.layers)) continue;
      visibleTiles.length = 0;
      for (const tile of sources) if (clip.intersectsSphere(tile.geometry.boundingSphere)) visibleTiles.push(tile);
      publishForestPrefix(pool, visibleTiles);
    }
    const jobs=[];
    const prepass = r.backend?.isWebGPUBackend && cam === camera && !scene.overrideMaterial && perfSwitchOn('forestDepth');
    for (const species of near) if (species.main.mesh.layers.test(cam.layers)) {
      publishGPUNearTrees(species, clip, false);
      if (r.backend?.isWebGPUBackend) prepareNearWood(species.main, jobs, r.backend.device);
      syncForestPrepass(species.main, prepass);
    }
    // One ordered compute pass, only when the main prefix actually changes.
    if (jobs.length) {
      try { r.compute(jobs); }
      catch (error) {
        for (const species of near) invalidateNearWood(species.main);
        throw error;
      }
    }
    showShadow(false); showMain(true);
  };
  scene.onAfterRender = function (r, s, cam, target) {
    if (r === renderer && cam === sun.shadow.camera) { showShadow(false); showMain(true); }
    after.call(this, r, s, cam, target);
  };
  const preparedCards = new Map();
  return {
    *prepare(kind) {
      if (kind < 0 || !NEAR_TREE_HOOKS.added) return;
      const position = NATURE[kind].geometry?.attributes.position;
      if (!position) return;
      // Match the close-form hook's species lookup (aliases can share a position attribute).
      const file = NATURE.find(entry => entry.geometry?.attributes.position === position)?.file;
      if (!CARD_SPECIES[file] || preparedCards.get(file) === CARD_VARIANTS) return;
      // First near registration used to generate all variants synchronously. Fill the
      // same cache one variant at a time without registering anything in the scene.
      yield;
      while ((preparedCards.get(file) ?? 0) < CARD_VARIANTS) {
        const variant = preparedCards.get(file) ?? 0;
        cardTemplate(file, variant);
        preparedCards.set(file, variant + 1);
        yield;
      }
    },
    add(geometry, shape, material, kind) {
      let species = far.get(material);
      if (!species) {
        const ownShape = new THREE.BufferGeometry();
        ownShape.index = shape.index; ownShape.setAttribute('position', shape.attributes.position);
        const pool = forestPrefix(ownShape, material);
        species = { pool, sources: [] }; far.set(material, species);
        register(pool.mesh);registerNativeForestMember(scene,pool.mesh);
        if (kind >= 0) impostorMeshes.push({ mesh: pool.mesh, pool, kind, corners: shape.attributes.position });
      }
      species.sources.push({ geometry });
      if (kind >= 0 && NATURE[kind].geometry) {
        const first = scene.children.length;
        const species=addGPUNearSource(scene, geometry, NATURE[kind].geometry, nearMats[kind], register);
        near.add(species);nearRevision++;registerNativeForestMember(scene,species.main.mesh);
        for (let i = first; i < scene.children.length; i++) nameLayer(scene.children[i], 'forest');
      }
      registerNativeForestTile(scene,geometry);
      invalidateShadows();
    },
    update() { if(selectGPUNearTrees(camera)){nearChanged=true;nearRevision++;} },
  };
}
let gpuForest = null;
let bakeTiles = null, bakeRocks = null, usingLayoutCache = false;
export const forestBakeData = () => ({ tiles: bakeTiles, rocks: bakeRocks, woods: woodsData, width: WW, height: WH, trees, lowTrees, scrub });
// (each planted crown counted into the open-ground survey, open-ground.js: kept outside trackForestTree..plantTrees,
// which tests/mountain-loading.test.mjs runs on its own)
const CROWN_GRID = { w: WW, h: WH, step: WG, x0: PX0, z0: PZ0 };
function noteForestCrown(x, z, size) { if (surveyWoods) noteCrown(x, z, size, CROWN_GRID); }
function trackForestTree(list, item, packed = null) {
  const b = list.forestBounds ||= { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity, size: 0 };
  const x=packed?packed[item]:item.x,y=packed?packed[item+1]:item.y,z=packed?packed[item+2]:item.z,size=packed?packed[item+3]:item.size;
  if(x<b.x0)b.x0=x;if(x>b.x1)b.x1=x;if(y<b.y0)b.y0=y;if(y>b.y1)b.y1=y;
  if(z<b.z0)b.z0=z;if(z>b.z1)b.z1=z;if(size>b.size)b.size=size;
}
function pushForestTree(tiles, key, item, packed = null) {
  const x=packed?packed[item]:item.x, z=packed?packed[item+2]:item.z;
  const size=packed?packed[item+3]:item.size;
  if (spotPropBlocked(x,z,size*.62,item.yard?'院树':'山林树')) {
    rejectNativeForestPlacement(scene,'spot-clearance');return;
  }
  noteForestCrown(x, z, size);
  if (!tiles.has(key)) tiles.set(key, []);
  const list = tiles.get(key); list.push(item); trackForestTree(list, item, packed);
}
function plantTrees() {
  const saved = cachedForest();
  if (saved && saved.width === WW && saved.height === WH && saved.surfaceKey && saved.surfaceKey === surfaceCacheKey() && saved.settings?.size === TREES.size && saved.settings?.thick === TREES.thick) {
    const tiles = new Map();
    // (?blend=1, ground-blend-trees.js) the woods thinning out past the land-use line, over the same baked layout
    const blend = TREE_BLEND.on ? blendForest(saved.trees, { T: TREES.size, step: TREES.size * .42 / Math.sqrt(TREES.thick), SURF,
      normal: terrainNormal, cleared: (x, z) => CLEAR.length > 0 && cleared(x, z) }) : null;
    const a = blend ? blend.trees : saved.trees;
    for (let i = 0; i < a.length; i += 11) {
      if (CLEAR.length && cleared(a[i], a[i + 2])) {
        rejectNativeForestPlacement(scene,'runtime-clearance');continue;
      } // ground kept free at run time too (a guest trip's places, trip-models.js)
      if (onNatureGround(a[i], a[i + 2])) { // (ground given its own shape after the bake)
        const height = heightAtXZ(a[i], a[i + 2]);
        if (!natureTree(a[i], a[i + 2], height, hash(i, 5))) { rejectNativeForestPlacement(scene,'runtime-clearance');continue; }
        a[i + 1] = SURF + height - a[i + 3] * .06;
      }
      const key=Math.floor(a[i]/TREE_TILE)+','+Math.floor(a[i+2]/TREE_TILE);
      pushForestTree(tiles,key,i,a);
    }
    woodsData.set(saved.woods);if(blend)blend.cover(woodsData,{W:WW,H:WH,WG,X0:PX0,Z0:PZ0});woodsTex.needsUpdate=true;trees=saved.count+(blend?blend.stats.after-blend.stats.before:0);lowTrees=saved.lowTrees;scrub=saved.scrub;usingLayoutCache=true;
    plantForest(tiles,a);return;
  }
  const T = TREES.size, step = T * .42 / Math.sqrt(TREES.thick), cover = new Float32Array(WW * WH * 3), cnt = new Float32Array(WW * WH);
  const sites = SPOTS.filter(s => (s.site || isPlaceSite(s)) && inPilot(...s.lonlat)).map(s => {
    if(s.site)return s.site.bounds;
    const [x,z]=s.model?[s.model.position.x,s.model.position.z]:P(...s.lonlat),r=spotClear(s);
    return {min:{x:x-r,z:z-r},max:{x:x+r,z:z+r}};
  });
  const reserved = (x, z) => sites.some(b => x > b.min.x - T && x < b.max.x + T && z > b.min.z - T && z < b.max.z + T)
    && nearFixedSite(x, z, T * .55);
  const alpS = new Float32Array(WW * WH), alpN = new Float32Array(WW * WH); // how alpine each cell is, as the trees judge it
  const TILE = TREE_TILE, tiles = new Map();
  for (let z = PZ0; z < PZ1; z += step) for (let x = PX0; x < PX1; x += step) {
    const rnd = rngFor('pilot-tree', x.toFixed(5), z.toFixed(5));
    const tx = x + (rnd() - .5) * step * 1.3, tz = z + (rnd() - .5) * step * 1.3, lon = lonOf(tx), lat = latOf(tz);
    if (!inPilot(lon, lat) || !inPref(lon, lat) || reserved(tx, tz)) continue;
    let lu = luAt(tx, tz);
    const roadGap = forestRoadGap(tx, tz); if (roadGap < 0) continue;
    // A 100m road land-use cell need not become a 100m bare swath. Fill its
    // forest-facing shoulders, but never the actual drawn road/rail footprint.
    if ([LU.ROAD, LU.OTHER, LU.WASTE].includes(lu) && luShare(tx, tz, .065, LU.FOREST, 3) > .45) lu = LU.FOREST;
    if (lu !== LU.FOREST && lu !== LU.WASTE && lu !== LU.OTHER) continue;
    const h = heightAtXZ(tx, tz);
    if (lu !== LU.FOREST && h < 3) continue; // (open ground counts only up high, where it is alpine)
    // above the woods: patches of low scrub and open alpine meadow between them, no bare glowing ground
    const alp = sstep(3, 3.9, h + (noise(tx * 3, tz * 3) - .5) * .6);
    { const i = Math.floor((tx - PX0) / WG), j = Math.floor((tz - PZ0) / WG); if (i >= 0 && j >= 0 && i < WW && j < WH) { alpS[j * WW + i] += alp; alpN[j * WW + i]++; } }
    if (alp > 0 && rnd() < alp) {
      if (detailAt(tx, tz)[2] > .55 || noise(tx * 6 + 11, tz * 6) * .75 + rnd() * .25 < .5) continue;
      const size = T * (.45 + rnd() * .35), nrm = terrainNormal(tx, tz);
      const it = { x: tx, y: SURF + h - size * .05, z: tz, size, kind: 0, atlas: 2, tone: rnd() + 4, band: .9, nrm, low: 0 };
      const key = Math.floor(tx / TILE) + ',' + Math.floor(tz / TILE); pushForestTree(tiles,key,it);
      const i = Math.floor((tx - PX0) / WG), j = Math.floor((tz - PZ0) / WG);
      if (i >= 0 && j >= 0 && i < WW && j < WH) { const k = j * WW + i; cnt[k] += .6; cover[k * 3 + 1] += .6 * .9; }
      trees++; scrub++; continue;
    }
    if (lu !== LU.FOREST) continue;
    // how full the wood is here, by the painter's rules
    const r = .14, around = (heightAtXZ(tx + r, tz) + heightAtXZ(tx - r, tz) + heightAtXZ(tx, tz + r) + heightAtXZ(tx, tz - r)) / 4;
    const hollow = around - h; // > 0 in a gully, < 0 on a ridge or a spur
    let d = .4 + .6 * sstep(-.1, .05, hollow);                   // thick in the gullies, thin on the ridges
    d *= 1 - .85 * sstep(3.3, 4.3, h + (noise(tx * 3, tz * 3) - .5) * .6); // thinning out toward the tops (about 1,200–1,500 m)
    const glade = noise(tx * 1.1 + 40, tz * 1.1) * .65 + noise(tx * 3.7, tz * 3.7 + 9) * .35;
    d *= sstep(.22, .42, glade);                                   // clearings, a few km and a few hundred metres across
    if (h < .25) d *= .55;                                          // the low woods among the fields: groves, not a carpet
    // trees go in clumps, not dotted about: a fine noise decides, with a little chance on top
    const growth = noise(tx * 9 + 3, tz * 9) * .75 + rnd() * .25;
    const under = growth > d;
    if (under && !(growth < d + .17 && rnd() < .32 || glade < .28 && rnd() < .035)) continue;
    // which tree: cedar plantations in patches low down, conifers along the high ridges, beech and oak between
    const plant = noise(tx * 4 + 70, tz * 4) > .7 && h < 2.2 && rnd() < .8, highRidge = h > 2.6 && hollow < -.02 && rnd() < .5;
    const kind = plant || highRidge || rnd() < .07 ? 0 : 1;
    // the autumn ramp: by height, with patches and a little per tree
    const band = Math.min(1, Math.max(0, (h - .6) / 3.6 + (noise(tx * 1.3 + 5, tz * 1.3) - .5) * .35 + (noise(tx * 6, tz * 6 + 30) - .5) * .25 + (rnd() - .5) * .2));
    const size = T * (.75 + rnd() * .5) * (kind ? 1 : 1.15) * (1 - .3 * sstep(3, 4.3, h))
      * (under ? .2 + .25 * rnd() : .5 + .5 * sstep(.23, .46, glade)); // smaller up high
    // (the normal's length carries how sunk the spot is: trees down in a gully darker, as the paintings' valleys)
    const nrm = terrainNormal(tx, tz).multiplyScalar(.72 + .28 * sstep(.06, -.06, hollow));
    const it = { x: tx, y: SURF + h - size * .06, z: tz, size, kind, tone: rnd() + (under ? 2 : 0), band, nrm, low: 1 - sstep(.2, .7, h) };
    const key = Math.floor(tx / TILE) + ',' + Math.floor(tz / TILE);
    pushForestTree(tiles,key,it);
    const i = Math.floor((tx - PX0) / WG), j = Math.floor((tz - PZ0) / WG);
    if (i >= 0 && j >= 0 && i < WW && j < WH) { const k = j * WW + i, weight = under ? .16 : 1; cnt[k] += weight; cover[k * 3] += kind * weight; cover[k * 3 + 1] += band * weight; }
    trees++;
  }
  // the plain's trees (no woods there in the land-use map): belts along the rivers, broken into stretches, and the
  // farmsteads' groves (yashikirin) round the villages, which on the Niigata plain stand out of the paddies
  const low = (tx, tz, kindP, rnd) => {
    if (reserved(tx, tz) || forestRoadGap(tx, tz) < 0) return;
    const y = heightAtXZ(tx, tz), size = T * (.8 + rnd() * .4), kind = rnd() < kindP ? 0 : 1;
    const it = { x: tx, y: SURF + y - size * .06, z: tz, size, kind, tone: rnd(), band: Math.min(1, Math.max(0, .15 + (rnd() - .5) * .5)), nrm: terrainNormal(tx, tz).multiplyScalar(.95), low: 1 };
    const key = Math.floor(tx / TILE) + ',' + Math.floor(tz / TILE); pushForestTree(tiles,key,it); trees++; lowTrees++;
  };
  const ls = T * .5;
  for (let z = PZ0; z < PZ1; z += ls) for (let x = PX0; x < PX1; x += ls) {
    const rnd = rngFor('pilot-low', x.toFixed(5), z.toFixed(5));
    const tx = x + rnd() * ls, tz = z + rnd() * ls, lon = lonOf(tx), lat = latOf(tz);
    if (!inPilot(lon, lat) || !inPref(lon, lat)) continue;
    const lu = luAt(tx, tz); if (lu !== LU.PADDY && lu !== LU.FARM && lu !== LU.WASTE) continue;
    if (heightAtXZ(tx, tz) > .25 || forestRoadGap(tx, tz) < 0 || nearRiver(tx, tz, .05)) continue;
    if (nearRiver(tx, tz, .2)) { // river belts
      if (Math.sin(tx * 3.3 + Math.sin(tz * 2.1) * 2) + Math.sin(tz * 2.6 - tx * .9) < -.2 || rnd() < .3) continue;
      low(tx, tz, .1, rnd); continue;
    }
    const built = luShare(tx, tz, .07, LU.BUILT, 4); // at a village's edge
    if (built > .04 && built < .6 && noise(tx * 14, tz * 14 + 5) > .35 && rnd() < .8) low(tx, tz, .45, rnd);
  }
  // the alpine share smoothed over the neighbouring cells, so cells without a sample don't show through as spots
  { const S = new Float32Array(WW * WH), N = new Float32Array(WW * WH);
    for (let pass = 0; pass < 2; pass++) {
      S.fill(0); N.fill(0);
      for (let j = 0; j < WH; j++) for (let i = 0; i < WW; i++) { const k = j * WW + i; if (!alpN[k]) continue;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= WW || jj >= WH) continue; S[jj * WW + ii] += alpS[k]; N[jj * WW + ii] += alpN[k]; } }
      alpS.set(S); alpN.set(N);
    } }
  villageTrees.forEach(([x, z, conifer]) => low(x, z, conifer ? 1 : 0, rngFor('pilot-yard', x.toFixed(5), z.toFixed(5))));
  // the ground's view of the woods: how covered each cell is, conifer share, autumn band
  const full = (WG / step) ** 2 * .8;
  for (let k = 0; k < WW * WH; k++) {
    const n = cnt[k]; woodsData[k * 4] = Math.round(Math.min(1, n / full) * 255);
    woodsData[k * 4 + 1] = n ? Math.round(cover[k * 3] / n * 255) : 255; woodsData[k * 4 + 2] = n ? Math.round(cover[k * 3 + 1] / n * 255) : 128; woodsData[k * 4 + 3] = alpN[k] ? Math.round(alpS[k] / alpN[k] * 255) : 0;
  }
  woodsTex.needsUpdate = true;
  if (forestBakeMode) bakeTiles = tiles;
  plantForest(tiles);
}
// Black pines grow from the same plan as the old windbreaks. They have broader
// crowns than sugi, but keep their cool evergreen colour even in autumn.
export function plantPineBelt(pines) {
  const stems = pines.map(t => ({x:t.x,z:t.z, y:SURF+t.y, size:t.s*t.h*.57, kind:0,
    tone:t.a/(2*Math.PI), band:.24, nrm:{y:1}, belt:true, yard:true}));
  plant(new Map([['coastal', stems]]), null, siteGroundAt, forestRoadClear, nearRiver, true);
}
function plantForest(tiles, packed = null) {
  if (ART.model && !forestBakeMode) return plant(tiles, packed, siteGroundAt, forestRoadClear, nearRiver);
  return drawForestTiles(tiles, packed);
}
function drawForestTiles(tiles, packed = null) {
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  treeCardPosition = quad.attributes.position;
  treeMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uSunDir: { value: SUN_DIR } }]),
    vertexShader: TREE_VS, fragmentShader: TREE_FS, fog: true, alphaToCoverage: true, transparent: false
  });
  Object.assign(treeMat.uniforms, seasonUniforms, woodUniforms(), dayUniforms(), TREE_FORM_UNIFORMS);
  if (renderer.isWebGPURenderer) {
    const native = forestMaterial(treeMat.uniforms,'card'); treeMat.dispose(); treeMat=native;
  }
  const mats = TREES.cards ? null : treeImpostors(), corner = new THREE.BufferGeometry();
  const pools = renderer.isWebGPURenderer ? (gpuForest ||= gpuForestDraws()) : null;
  corner.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); corner.setIndex([0, 1, 2, 0, 2, 3]);
  const batchOf = (list, mat, shape) => ({ list, mat, shape, box: new THREE.Box3(), size: 0 });
  const growth = Math.max(1, LOW_GROW.value);
  const envelope = mats ? Math.max(...mats.map(m => 3 * m.userData.bake.radius + Math.abs(m.userData.bake.centre.y))) : 3;
  // Pick once, independently of autumn tone / yaw. Larger render tiles offset
  // extra silhouette families; the CPU still culls near trees individually.
  tiles.forEach(input => {
    // Both draw paths take this list. Thinning here preserves ground cover,
    // cached layout and stable IDs; the native forest must not thin it again.
    const density=QUALITY_BUILD.vegetationDensity;
    const list=density===1?input:input.filter(t=>keepForestTree(packed?packed[t]:t.x,packed?packed[t+2]:t.z,density));
    if (!list.length) return;
    if (!list.forestBounds) list.forEach(t => trackForestTree(list,t,packed));
    const b = list.forestBounds;
    const bounds = new THREE.Box3(new THREE.Vector3(b.x0,b.y0,b.z0),new THREE.Vector3(b.x1,b.y1,b.z1))
      .expandByScalar(b.size*TREE_TYPIFY_MAX*growth*envelope+.2).getBoundingSphere(new THREE.Sphere());
    // (the cards draw the tile's own list: it keeps off the places' ground here, before it is queued)
    if (!mats) { let w = 0; for (const t of list) {
      if (!siteGroundAt(packed ? packed[t] : t.x, packed ? packed[t + 2] : t.z, .01)) list[w++] = t;
      else rejectNativeForestPlacement(scene,'site-ground');
    } list.length = w; if (!w) return; }
    const groups = mats ? mats.map(mat => batchOf([], mat, corner)) : [batchOf(list, treeMat, quad)], probe={};
    let cursor = 0;
    enqueueSceneBuild(bounds, () => {
      const end = Math.min(list.length, cursor + 256);
      for (; cursor < end; cursor++) {
        const t = list[cursor];
        // the places' ponds, courts and lawns joined the land after the woods were baked (site-ground.js): keep off them
        if (mats && siteGroundAt(packed ? packed[t] : t.x, packed ? packed[t + 2] : t.z, .01)) {
          rejectNativeForestPlacement(scene,'site-ground');continue;
        }
        if(packed){probe.x=packed[t];probe.z=packed[t+2];probe.kind=packed[t+4];probe.tone=packed[t+5];}
        const batch = groups[mats ? (!packed && t.species >= 0 ? t.species : speciesAt(packed ? probe : t)) : 0];
        if (mats) batch.list.push(t);
        const x=packed?packed[t]:t.x,y=packed?packed[t+1]:t.y,z=packed?packed[t+2]:t.z,size=packed?packed[t+3]:t.size;
        const { min, max } = batch.box;
        min.x=Math.min(min.x,x);min.y=Math.min(min.y,y);min.z=Math.min(min.z,z);
        max.x=Math.max(max.x,x);max.y=Math.max(max.y,y+size*1.3*TREE_TYPIFY_MAX);max.z=Math.max(max.z,z);
        batch.size=Math.max(batch.size,size);
      }
      if (cursor < list.length) return false;
      groups.forEach(batch => { if (batch.list.length) enqueueBatch(batch); });
      return true;
    }, { minPixels: PIXELS.mark[0], objectRadius: b.size * growth / 2 });
  });
  function enqueueBatch({ list, mat, shape, box, size }) {
    box.min.x-=.2;box.min.z-=.2;box.max.x+=.2;box.max.y+=.2;box.max.z+=.2;
    const bake = mat.userData.bake;
    const margin = size * TREE_TYPIFY_MAX * growth * (3 * (bake?.radius ?? 1) + Math.abs(bake?.centre?.y ?? 0));
    const bounds = box.clone().expandByScalar(margin).getBoundingSphere(new THREE.Sphere());
    const work = buildBatch();
    enqueueSceneBuild(bounds, () => work.next().done || (pools ? { done: false, shadowImpact: 'none' } : false),
      { minPixels: PIXELS.mark[0], objectRadius: size * growth / 2 });
    function* buildBatch() {
      const g = new THREE.InstancedBufferGeometry(); g.index = shape.index; g.setAttribute('position', shape.attributes.position);
      const pos=new Float32Array(list.length*3),nrm=new Float32Array(list.length*3),info=new Float32Array(list.length*4),low=new Float32Array(list.length);
      for(let i=0;i<list.length;i++){
        if (i && i % 256 === 0) yield;
        const t=list[i],x=packed?packed[t]:t.x,z=packed?packed[t+2]:t.z,size=packed?packed[t+3]:t.size,tone=packed?packed[t+5]:t.tone;
        // The bake grounds already-quantized XY, so startup just copies XYZ;
        // no per-tree height searches, objects or temporary flatMap arrays.
        const y=packed?packed[t+1]:t.y;
        pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=z;
        nrm[i*3]=packed?packed[t+7]:t.nrm.x;
        // Existing pool/LOD uploads already carry aNrm; below -1 is reserved for a live yard tree (WebGPU only).
        nrm[i*3+1]=packed?packed[t+8]:t.nrm.y-(pools && t.yard ? 2 : 0);nrm[i*3+2]=packed?packed[t+9]:t.nrm.z;
        info[i*4]=size;info[i*4+1]=packed?packed[t+4]:t.kind;info[i*4+2]=tone;info[i*4+3]=packed?packed[t+6]:t.band;low[i]=packed?packed[t+10]:t.low||0;
      }
      if (pools) yield* pools.prepare(mats ? mats.indexOf(mat) : -1);
      g.setAttribute('aPos',new THREE.InstancedBufferAttribute(pos,3));g.setAttribute('aNrm',new THREE.InstancedBufferAttribute(nrm,3));
      g.setAttribute('aInfo',new THREE.InstancedBufferAttribute(info,4));g.setAttribute('aLow',new THREE.InstancedBufferAttribute(low,1));g.instanceCount=list.length;
      g.boundingBox = box;
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      if (pools) { pools.add(g, shape, mat, mats ? mats.indexOf(mat) : -1); return true; }
      const m = markKind(new THREE.Mesh(g, mat), 'tree'); m.userData.aloft = false; m.userData.pilotWoods = true;
      if (mat.userData.depth) { m.castShadow = true; m.customDepthMaterial = mat.userData.depth; }
      scene.add(m); freezeStaticMatrices(m); nameLayer(m, 'forest');
      if (mats) {
        const kind = mats.indexOf(mat);
        impostorMeshes.push({ mesh: m, kind, corners: shape.attributes.position });
        if (NATURE[kind].geometry) {
          const first = scene.children.length;
          addNearTrees(scene, m, NATURE[kind].geometry, nearMats[kind]);
          for (let i = first; i < scene.children.length; i++) nameLayer(scene.children[i], 'forest');
        }
      }
    }
  }
}

// ---------- rocks: crags and boulders where the real ground is steep and high ----------
let rocks = 0;
function placeRocks() {
  const det = detailTexture(); if (!det) return;
  const { data, W, H, grid } = det, steepAt = (x, z) => {
    const u = (x - grid.x) / grid.z * W, v = (z - grid.y) / grid.w * H, i = Math.floor(u), j = Math.floor(v);
    return i < 0 || j < 0 || i >= W || j >= H ? 0 : data[(j * W + i) * 4 + 2] / 255;
  };
  const saved = usingLayoutCache ? cachedForest() : null;
  const items = [], step = .09;
  if (saved) { const a=saved.rocks;for(let i=0;i<a.length;i+=6)items.push({x:a[i],y:a[i+1],z:a[i+2],s:a[i+3],a:a[i+4],t:a[i+5]}); }
  if (!saved) for (let z = PZ0; z < PZ1; z += step) for (let x = PX0; x < PX1; x += step) {
    const rnd = rngFor('pilot-rock', x.toFixed(5), z.toFixed(5));
    const tx = x + rnd() * step, tz = z + rnd() * step, lon = lonOf(tx), lat = latOf(tz);
    if (!inPilot(lon, lat) || !inPref(lon, lat)) continue;
    const h = heightAtXZ(tx, tz); if (h < 2.2) continue;
    const r = .12, around = (heightAtXZ(tx + r, tz) + heightAtXZ(tx - r, tz) + heightAtXZ(tx, tz + r) + heightAtXZ(tx, tz - r)) / 4;
    const crest = Math.max(0, h - around); // on a ridge or a peak
    const want = sstep(.5, .95, steepAt(tx, tz)) * sstep(2.8, 4.2, h) * .45 + sstep(.05, .15, crest) * sstep(3.8, 4.8, h) * .3;
    if (rnd() > want) continue;
    const s = .07 + rnd() * .09 + crest * .3;
    if (nearFixedSite(tx, tz, s) || forestRoadGap(tx, tz, s) < 0) continue;
    items.push({ x: tx, y: SURF + h - s * .45, z: tz, s, a: rnd() * 6.28, t: .3 + rnd() * .6 });
  }
  if (saved && ART.model) {
    for (const it of items) if (onNatureGround(it.x, it.z)) it.y = SURF + heightAtXZ(it.x, it.z) - it.s * .45;
    for (const [x, z, s, a, t] of NATURE_ROCKS) items.push({ x, y: SURF + heightAtXZ(x, z) - s * .42, z, s, a, t });
  }
  if (forestBakeMode) bakeRocks = items;
  if (!items.length) return;
  const geo = new THREE.IcosahedronGeometry(1, 0), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const k = .75 + hash(i * 7, 3) * .5; pos.setXYZ(i, pos.getX(i) * k * 1.1, Math.max(-.4, pos.getY(i)) * k * .8, pos.getZ(i) * k * .9); }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 1, flatShading: true });
  mat.onBeforeCompile = sh => {
    rockSnowNodes(sh);
    Object.assign(sh.uniforms, seasonUniforms);
    sh.vertexShader = 'varying vec3 vRockW, vRockN;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      vRockW = ( modelMatrix * instanceMatrix * vec4( transformed, 1. ) ).xyz; vRockN = normalize( mat3( modelMatrix * instanceMatrix ) * objectNormal );`);
    sh.fragmentShader = 'varying vec3 vRockW, vRockN;\n' + SEASON_GLSL + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { vec4 sw = seasonAt( vRockW ); float up = smoothstep( .35, .7, vRockN.y );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .97, .97, .95 ), up * ( sw.w + sw.x * .5 ) ); }`);
  };
  mat.customProgramCacheKey = () => 'pilot-rocks';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), batches = new Map();
  items.forEach((it, i) => {
    const variant = i % ROCKS.length, key = `${Math.floor(it.x / 3)},${Math.floor(it.z / 3)},${variant}`;
    if (!batches.has(key)) batches.set(key, { variant, list: [] });
    batches.get(key).list.push(it);
  });
  for (const { variant, list } of batches.values()) {
    const im = new THREE.InstancedMesh(ROCKS[variant].geometry || geo, mat, list.length);
    list.forEach((it, i) => { m.compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromAxisAngle(up, it.a), new THREE.Vector3(it.s, it.s * (1 + it.t), it.s)); im.setMatrixAt(i, m); });
    im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); freezeStaticMatrices(im);
  }
  if (ROCKS.every(e => e.geometry)) geo.dispose();
  rocks = items.length;
}

export function buildMountainPilot() {
  if (Q.has('nopilot') || Q.has('bakeTerrain')) return;
  plantTrees(); groves = plantVillageGroves(); plantYardTrees(); placeRocks();
  if (ART.model && !forestBakeMode) {
    if (surveyWoods) { surveyWoods.image.data.set(woodsData);
      markOpenGround({...CROWN_GRID, bytes:surveyWoods.image.data, wooded:(x,z)=>{ const k=luAt(x,z); return k===LU.FOREST||k===LU.WASTE; }, heightAt:heightAtXZ});
      surveyWoods.needsUpdate=true; }
    paintStands({bytes:woodsData,w:WW,h:WH,step:WG,x0:PX0,z0:PZ0,wooded:(x,z)=>luAt(x,z)===LU.FOREST});
    woodsTex.needsUpdate=true;
  }
  if (!forestBakeMode) releaseForestLayout();
  console.log('mountain pilot: village groves', groves, 'trees', trees, '(plain', lowTrees + ', scrub', scrub + ')', 'rocks', rocks);
}
export const updateMountainPilot = () => ART.model ? updateGrove() : gpuForest ? gpuForest.update() : updateNearTrees(camera);
export const pilotStats = () => ({ trees, rocks, grove: ART.model ? groveStats : undefined, cachedLayout: usingLayoutCache, cachedAtlas: !!cachedAtlases(), near: nearTreeStats(), atlas: { ...TREE_ATLAS, count: NATURE.length },
  models: NATURE.map(e => ({ file: e.file, triangles: e.geometry ? e.geometry.attributes.position.count / 3 : null })) });
export const pilotImpostors = () => impostorMats; // (dev: the baked atlases)
