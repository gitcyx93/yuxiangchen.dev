import { forestMaterial, CARD_LOOK } from './forest-nodes.js';
import { NATIVE_FOREST_REQUESTED, registerNativeForestMember } from './native-map/forest/forest-source.js';
import { nameLayer } from './far-layers.js';
import {publishDirtyAttribute,writeDirtyFloats} from './dirty-attribute.js';
// The close form of the map's ordinary trees: the woods, the trees of the plain, the villages' yard trees and windbreaks
// (mountain.js) and, through closeTreeInstances, the trees of the places (sight-near.js). From afar a tree is a picture of
// a downloaded low-poly model, nearer that model itself (tree-lod.js); nearer still (nature-species.js TREE_CLOSE, the
// tree's own distance from the camera and height on screen) it is a card tree of its own kind (card-trees.js), in three
// tiers by how tall it stands on screen:
//   far  20–60 px     a handful of leafy clumps on a bare trunk
//   mid  60–300 px    a leafy clump for every cluster of leaves, on the trunk and first limbs
//   near ≥ 300 px     the whole skeleton and every leaf, needle spray or pine tuft as its own card
// (CARD_TIER_PX: the bands where two tiers share a tree, pixel by pixel, so no tree pops from one form to the next.)
// Per species three builds (card-trees.js CARD_SPECIES), chosen by the number each tree already carries.
// Only what a tier needs is handed to the graphics card: one batch per species, build and tier, refilled from the trees
// near enough whenever the camera moves; the shader then splits a tree in a band between its two tiers.
// Colour, light, shade, seasons and snow are the near material's own (tree-lod.js nearMaterial), so the forms agree:
// autumn by the tree's band and its clumps, bare in winter (a twig at a time), snow on what looks up and the crown
// spread and bowed under it (TREE_LOAD), cherries pink in spring (TREE_CHERRY), persimmons' fruit from autumn into the
// snow. What a card adds: its shape (a leaf, a spray of needles, a tuft, a clump of leaves drawn into it), light seen
// through the leaves toward the sun and a soft rim on the sunlit edge. Near and mid cast into the shadow map, far not.
// Only the tabletop art replaces terrain trees with cards; ordinary POIs also draw their own card trees.
// ?near=off: none of it.
import * as THREE from 'three';
import { NATURE } from './nature-models.js';
import { TREE_CLOSE, TREE_CLOSE_VS, TREE_CLOSE_FS, TREE_SHAPE_GLSL } from './nature-species.js';
import { TREE_FORM_GLSL, TREE_FORM_UNIFORMS, LOD_GLSL, NEAR_TREE_HOOKS } from './tree-lod.js';
import { SEASON_GLSL, WIND_GLSL, windUniforms, seasonUniforms, SNOW_LIES } from './season-blend.js';
import { winterLots } from './forest-depth.js';
import { TREE_LOAD } from './trees.js';

import { ART } from './art.js';
import { renderer, sun } from './scene.js';
import { SHRINK } from './fade.js';
import { markKind } from './show-law.js';
import { cardTemplate, cardVariant, CARD_VARIANTS, CARD_SPECIES } from './card-trees.js';
import { CANOPY_RANGE, canopyIndex, canopyMidFloor, retainNearTrees } from './canopy-lod.js';

const layeredCanopy = () => ART.model && renderer.backend?.isWebGPUBackend && !NATIVE_FOREST_REQUESTED;

// a tree's height on screen (px) where the tiers meet: near above the first band, far below the second
export const CARD_TIER_PX = Object.freeze({ near: [250, 330], far: [55, 75], always: 420 });
// how many trees may stand in the near tier, and in the near and middle tiers together, at once: more, and the band
// moves up to the tallest of them (as TREE_CLOSE.most draws the range in), so a wood under the camera stays affordable
export const CARD_TIER_MOST = Object.freeze({ near: 16, mid: 220 });
const TIER_UNIFORM = { value: new THREE.Vector4(...CARD_TIER_PX.near, ...CARD_TIER_PX.far) };
const FORCE_TIER = { value: -1 }; // (a review can hold every close tree in one tier: setCardTier)
export const setCardTier = t => { FORCE_TIER.value = t == null ? -1 : t; };

const TWIG = 'fract( sin( dot( floor( vLocal * vec3( 46., 13., 46. ) ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 )';
// (a broadleaf's leaf cards fall whole in winter: the limbs carry the bare crown)
const BARE = '( vCard.z > .5 ? .995 : .87 )';
// which share [lo, hi) of a pixel's threshold each tier draws: the shares of one tree add up to one
const TIER_GLSL = `
uniform vec4 uTierPx; uniform float uForceTier;
vec2 tierRange( float px ) {
  float w0 = smoothstep( uTierPx.x, uTierPx.y, px ), w2 = ( 1. - smoothstep( uTierPx.z, uTierPx.w, px ) ) * ( 1. - w0 );
  if ( uForceTier > -.5 ) { w0 = float( uForceTier < .5 ); w2 = float( uForceTier > 1.5 ); }
  float w1 = 1. - w0 - w2;
  return CARD_TIER == 0 ? vec2( 0., w0 ) : CARD_TIER == 1 ? vec2( w0, w0 + w1 ) : vec2( w0 + w1, 1. );
}`;
// the cards' outlines, and the leaves drawn into a clump (a jittered grid of rotated ellipses; between them the clump's
// dark inside, and near its rim holes, so its outline is leafy too)
const CARD_GLSL = `
varying vec4 vCard; varying vec2 vTier;
float cardH1( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
vec2 cardH2( vec2 p ) { return vec2( cardH1( p ), cardH1( p + 17.3 ) ); }
// > 0 inside the card; shade: the leaf drawn here lighter or darker; tip: how far out toward a spray's growing tip
float cardShape( vec4 c, out float shade, out float tip ) {
  vec2 p = c.xy; float t = clamp( p.y + .5, 0., 1. ), sh = c.z; shade = 1.; tip = 0.;
  if ( sh < 1.5 ) return .5 * pow( sin( 3.14159 * pow( t, .72 ) ), 1.25 ) - abs( p.x );                       // leaf
  if ( sh < 2.5 ) { tip = smoothstep( .5, 1., t );                                                               // needle spray
    float env = pow( sin( 3.14159 * ( .06 + .94 * t ) ), .45 ) * ( 1. - .45 * t ), teeth = abs( fract( t * 9. + step( 0., p.x ) * .5 ) * 2. - 1. );
    return .5 * env * ( .3 + .7 * teeth ) - abs( p.x ); }
  if ( sh < 3.5 ) { vec2 q = p - vec2( 0., -.5 ); float r = length( q ), a = atan( q.x, q.y );                  // pine tuft
    tip = smoothstep( .6, .95, r ); float needle = abs( fract( a * 4.5 + .5 ) - .5 ) * r * 3.;
    return min( min( .06 + .05 * ( 1. - r ) - needle, .95 - .1 * abs( a ) - r ), 1.35 - abs( a ) ); }
  if ( sh > 5.5 && sh < 6.5 ) { shade = 1.15 - .3 * length( p - vec2( -.15, .15 ) ); return .5 - length( p ); } // fruit
  // the clumps: 4 leafy, 5 a hanging clump of needle sprays, 7 a clump of needles
  bool spray = sh > 4.5 && sh < 5.5, needles = sh > 6.5;
  float outline = spray ? ( p.y > -.12 ? .5 - length( p * vec2( 1., 1.15 ) ) : min( .48 - abs( p.x ), ( p.y + .5 ) - .14 * abs( fract( ( p.x + .5 ) * 3.5 ) - .5 ) * 2. ) )
                        : .5 - length( p );
  if ( outline < 0. ) return outline;
  vec2 q = p * c.w * ( spray ? vec2( 1.6, .8 ) : vec2( 1. ) ), cell = floor( q ), f = fract( q ); float best = 9.; vec2 rnd = vec2( .5 );
  for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) { vec2 g = cell + vec2( i, j ), h = cardH2( g );
    vec2 o = vec2( i, j ) + .5 + ( h - .5 ) * .7 - f; float a = spray ? ( h.x - .5 ) * .8 : h.x * 6.2832;
    vec2 ro = mat2( cos( a ), -sin( a ), sin( a ), cos( a ) ) * o; float d = length( ro * ( spray || needles ? vec2( 2.2, .8 ) : vec2( 1., 1.55 ) ) );
    if ( d < best ) { best = d; rnd = h; } }
  float inLeaf = 1. - smoothstep( .44, .56, best ), rim = length( p ) * 2.;
  if ( inLeaf < .5 && rim > .84 ) return -1.; // (gaps between leaves open only at the rim: a scalloped edge, no stipple)
  // the leaves drawn quietly inside a clump, crisply only toward its edge: the crown reads as masses first
  shade = 1. + ( mix( .8, 1.08, inLeaf ) * ( .88 + .26 * rnd.y ) - 1. ) * mix( .3, 1., smoothstep( .45, .9, rim ) ); tip = spray ? smoothstep( -.15, -.45, p.y ) * .7 : 0.;
  return outline;
}
// a bare broadleaf's clump in winter: a fan of twigs from below its middle, crossed by finer ones (0 outside them)
float cardTwig( vec4 c ) {
  if ( c.z < 3.5 || c.z > 4.5 || length( c.xy ) > .5 ) return 0.;
  vec2 q = c.xy + vec2( 0., .55 ); float r = length( q ), a = atan( q.x, q.y ) * 1.6 + cardH1( floor( c.xy * 2. ) ) * .5;
  float limbs = 1. - smoothstep( .03, .06, abs( fract( a + .5 ) - .5 ) * r );   // three or four limbs out from below
  // a haze of short twigs, each cell of the clump its own stroke at its own angle
  vec2 g = c.xy * 11., cell = floor( g ), f = fract( g ) - .5, h = cardH2( cell ); float b = h.x * 3.14159;
  float twig = ( 1. - smoothstep( .035, .07, abs( dot( f, vec2( -sin( b ), cos( b ) ) ) ) ) ) * step( length( f ), .45 ) * step( ${CARD_LOOK.twigHaze.toFixed(2)}, h.y );
  return max( limbs * step( r, .95 ), twig );
}
float tierNoise() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ) + vec2( 7., 23. ), vec2( .06711056, .00583715 ) ) ) ); }
`;
const BODY = `
float size = aInfo.x * mix( 1., uShrink * uLowGrow, aLow );
vShown = treeShown( aPos, uViewPos, size, aInfo.z ); vClose = treeClose( aPos, uViewPos, size );
vTier = tierRange( size * uShowFocal / max( distance( aPos, uViewPos ), .01 ) );
size *= uTreeTypify;
float yaw = fract( aInfo.z * 13.7 ) * 6.2832, c = cos( yaw ), s = sin( yaw ), own = fract( aInfo.z * 53.3 ), leafy = step( .5, color.b );
// under its snow a crown spreads and hangs, most at its rim (trees.js TREE_LOAD)
float load = seasonAt( aPos ).w * uSnowLies * leafy;
vec3 local = position; local.xz *= 1. + ${TREE_LOAD.wide.toFixed(3)} * load; local.y -= ${(TREE_LOAD.sag * 2.4).toFixed(3)} * load * length( position.xz );
vec3 stretched = local * treeShape( aInfo.z );
stretched.x += ( own - .5 ) * .2 * stretched.y * stretched.y; // each tree leans its own way
vec3 world = aPos + vec3( c * stretched.x + s * stretched.z, stretched.y, -s * stretched.x + c * stretched.z ) * size;
// the map's wind: the whole tree gives to the gust, its leaves tremble
float flutter = uWind * sin( uWindT * ( 2.1 + 1.7 * own ) + dot( position, vec3( 37., 19., 29. ) ) + own * 40. ) * leafy;
world.xz += uWindDir * size * aSway * ( .055 * windSway( aPos.xz ) + .02 * uWind + .012 * flutter ); world.y += size * aSway * .008 * flutter;
vec3 cardN = normal;
vCard = vec4( aCard.xy, aCard.z, CARD_TIER == 1 ? 5. : 3.5 );
if ( aCard.z > .5 ) {
  // a card: partly facing the eye (in the shadow pass, the sun), partly in its own plane; its tip along its own direction
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), U = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ), F = vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] );
  vec3 dirW = vec3( c * aDir.x + s * aDir.z, aDir.y, -s * aDir.x + c * aDir.z ), nW = normalize( vec3( c * normal.x + s * normal.z, normal.y, -s * normal.x + c * normal.z ) );
  vec2 d = vec2( dot( dirW, R ), dot( dirW, U ) ); float dl = length( d ); d = dl > 1e-3 ? d / dl : vec2( 0., 1. );
  float fl = flutter * .25, cf = cos( fl ), sf = sin( fl ); d = vec2( cf * d.x - sf * d.y, sf * d.x + cf * d.y );
  vec2 side = vec2( d.y, -d.x ); float fore = mix( 1., .55, abs( dot( dirW, F ) ) );
  vec3 bill = R * ( side.x * aCard.x * aSize.y + d.x * aCard.y * aSize.x * fore ) + U * ( side.y * aCard.x * aSize.y + d.y * aCard.y * aSize.x * fore );
  vec3 sw = cross( nW, dirW ); sw = length( sw ) > 1e-3 ? normalize( sw ) : R; vec3 dw = normalize( cross( sw, nW ) ); dw = dot( dw, dirW ) < 0. ? -dw : dw;
  vec3 ownPlane = sw * aCard.x * aSize.y + dw * aCard.y * aSize.x;
  float f = aCard.w * smoothstep( .05, .45, abs( dot( nW, F ) ) ); // a leaf in its own plane seen edge-on turns back toward the eye
  world += mix( bill, ownPlane, f ) * size;
  vec3 sideW = normalize( mix( R * side.x + U * side.y, sw, f ) ), upW = normalize( mix( R * d.x + U * d.y, dw, f ) );
  vec3 n = nW + F * .1; n += aDir.w > 0. ? ( sideW * aCard.x * 2. + upW * aCard.y * 1.7 ) * aDir.w : sideW * sign( aCard.x ) * ( -aDir.w ); // a clump's dome; a leaf folded on its midrib
  n = normalize( n ); cardN = vec3( c * n.x - s * n.z, n.y, s * n.x + c * n.z );
}
vInfo = aInfo; vNrm = aNrm; vWorld = aPos; vYaw = yaw; vMeshNormal = cardN; vData = color; vLocal = position; vCardW = world;
vec4 mvPosition = viewMatrix * vec4( world, 1. );
gl_Position = vClose > 0. && vTier.y - vTier.x > 1e-3 ? projectionMatrix * mvPosition : vec4( 2., 2., 2., 1. );
`;
const HEAD = `
${TREE_SHAPE_GLSL}
attribute vec3 aPos, aNrm, color; attribute vec4 aInfo, aCard, aDir; attribute float aLow, aSway; attribute vec2 aSize;
uniform float uShrink, uLowGrow, uSnowLies; uniform vec3 uViewPos;
varying vec4 vInfo; varying vec3 vNrm, vWorld, vMeshNormal, vData, vLocal, vCardW; varying float vYaw, vShown, vClose;
varying vec4 vCard; varying vec2 vTier;
${TREE_FORM_GLSL}
${TREE_CLOSE_VS}
${TIER_GLSL}
${SEASON_GLSL}
${WIND_GLSL}
`;
const VS = `${HEAD}
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
${BODY}
vec4 worldPosition = vec4( world, 1. );
vec3 shapeNormal = normalize( cardN / treeShape( aInfo.z ) );
vec3 transformedNormal = normalMatrix * vec3( c * shapeNormal.x + s * shapeNormal.z, shapeNormal.y, -s * shapeNormal.x + c * shapeNormal.z );
#include <shadowmap_vertex>
#include <fog_vertex>
}`;
const CARD_DISCARD = `
  { float th = tierNoise(); if ( th < vTier.x || th >= vTier.y ) discard; }
  float cardShade = 1., cardTip = 0.;
  if ( vCard.z > .5 && cardShape( vCard, cardShade, cardTip ) < 0. ) discard;`;
const DEPTH_FS = `#include <packing>
${LOD_GLSL}
${SEASON_GLSL}
${TREE_CLOSE_FS}
${CARD_GLSL}
varying vec4 vInfo; varying vec3 vWorld, vData, vLocal; varying float vShown;
float formNoise() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ) + vec2( 17., 5. ), vec2( .06711056, .00583715 ) ) ) ); }
void main() {
  if ( formNoise() >= vShown || closeNoise() >= vClose || lodNoise() >= nearTree( vWorld, vInfo.x ) ) discard;
  ${CARD_DISCARD}
  vec4 sw = seasonAt( vWorld ); float leaf = step( .9, vData.b ), fruit = step( .5, vData.b ) - leaf;
  if ( leaf * vInfo.y > .5 && ${TWIG} < sw.w * ${BARE} && cardTwig( vCard ) < .5 ) discard;
  if ( fruit > .5 && sw.z + sw.w < .5 ) discard;
  #ifdef SCRUB
  if ( lodNoise() < sw.w * .75 ) discard;
  #endif
  gl_FragColor = packDepthToRGBA( gl_FragCoord.z );
}`;
// the near material's own fragment shader, with what a tree seen this close adds
function closeFragment(near) {
  let fs = near.fragmentShader;
  const swap = (from, to) => { if (!fs.includes(from)) console.warn('near-trees: the near shader has changed:', from); fs = fs.replace(from, to); };
  swap('if ( closeNoise() < vClose ) discard;', 'if ( closeNoise() >= vClose ) discard;' + CARD_DISCARD + `
  { // Trees make way for the camera (after the reference: a crown the camera enters turns see-through, and leaves in a
    // narrow cone round the line of sight are taken away). Here: whatever of a tree stands in a cone between the eye
    // and the point in view, or right before the eye, is thinned out pixel by pixel. Its shadow stays.
    vec3 toFocus = uViewFocus - cameraPosition; float reach = max( length( toFocus ), 1e-4 ); vec3 axis = toFocus / reach, rel = vCardW - cameraPosition;
    float along = dot( rel, axis ), off = length( rel - axis * along ) / max( along, 1e-4 );
    float before = 1. - smoothstep( reach * ${MAKE_WAY.before[0].toFixed(2)}, reach * ${MAKE_WAY.before[1].toFixed(2)}, along );
    float inCone = ( 1. - smoothstep( ${MAKE_WAY.cone[0].toFixed(3)}, ${MAKE_WAY.cone[1].toFixed(3)}, off ) ) * ( 1. - smoothstep( ${MAKE_WAY.radius[0].toFixed(3)}, ${MAKE_WAY.radius[1].toFixed(3)}, off * along ) );
    float atEye = 1. - smoothstep( reach * ${MAKE_WAY.eye[0].toFixed(2)}, reach * ${MAKE_WAY.eye[1].toFixed(2)}, length( rel ) );
    if ( fract( closeNoise() + .37 ) < max( inCone * before, atEye ) * uMakeWay ) discard; }`);
  // a bare crown: a net of twigs, not a haze; the fruit is there from autumn into winter
  swap('alpha *= 1. - kind * sw.w * .55 * leaf;', `float fruit = step( .5, ic.b ) * step( ic.b, .9 );
  float twigged = 0.;
  if ( leaf - fruit > .5 && kind > .5 && ${TWIG} < sw.w * ${BARE} ) { if ( cardTwig( vCard ) < .5 ) discard; twigged = 1.; }
  if ( fruit > .5 && sw.z + sw.w < .5 ) discard;`);
  swap('* ( .66 + .34 * ic.r );', '* ( .5 + .5 * ic.r );'); // the crown's own light and shade, drawn into it
  swap('col = mix( col, vec3( .2, .16, .13 ) * ( .6 + .4 * lit ), 1. - leaf );', `{ vec3 bark = ic.g < .33 ? vec3( .2, .15, .12 ) : ic.g < .66 ? vec3( .34, .31, .27 ) : vec3( .3, .19, .13 );
    col = mix( col, bark * ( .5 + .5 * lit ) * ( .35 + .65 * ic.r ), 1. - leaf ); }
  col = mix( col, vec3( .95, .42, .08 ) * ( .62 + .38 * lit ) * ( .6 + .4 * ic.r ) * cardShade, fruit );
  if ( vCard.z > .5 && fruit < .5 ) {
    // a card crown is richer than the low-poly one it replaces: its shade stays green, not grey-blue
    // and warm: the shade side leans to deep olive, not to the low-poly crowns' blue-grey
    col = mix( col, col * vec3( 1.24, 1.1, .68 ), ( 1. - lit ) * .7 );
    col = mix( vec3( dot( col, vec3( .3, .59, .11 ) ) ), col, 1.3 ) * cardShade;
    #ifdef TREE_CHERRY
    col = mix( col, col * vec3( 1.06, .74, .86 ) + vec3( .05, .0, .02 ), step( fract( vInfo.z * 91.7 ), .45 ) * sw.x * .7 ); // clearly pale pink
    #endif
    col = mix( col, vec3( .4, .35, .34 ) * ( .6 + .4 * lit ), twigged ); // a bare clump's twigs
    // new growth at the tips of the sprays, yellow-green from spring to autumn
    col = mix( col, col * vec3( 1.2, 1.24, .7 ) + vec3( .02, .03, 0. ), cardTip * .4 * ( 1. - sw.w ) * ( 1. - .5 * sw.z ) );
    // light seen through the leaves toward the sun; a soft, warm rim where the crown's edge meets the sunlight
    vec3 Vw = normalize( cameraPosition - vCardW ); float open = ic.r;
    float back = pow( clamp( dot( -Vw, uSunDir ), 0., 1. ), 3. ) * open * uDirect;
    float rim = pow( 1. - clamp( abs( dot( N, Vw ) ), 0., 1. ), 3. ) * clamp( dot( N, uSunDir ) + .35, 0., 1. ) * open * uDirect;
    col += base * vec3( 1.05, 1.1, .55 ) * back * .3 + mix( base, vec3( 1., .94, .7 ) * dot( base, vec3( .3, .59, .11 ) ) * 2.2, .45 ) * rim * lit * .12;
  }`);
  // snow lies on whatever looks up: every tier of a conifer, the twigs and limbs of a bare tree
  swap('float snow = sw.w * smoothstep( .7, .95, N.y ) * ( .35 + .65 * ic.r ) * leaf * ( kind < .5 ? .75 : .18 );',
    'float snow = sw.w * uSnowLies * smoothstep( vCard.z > .5 ? .8 : .66, vCard.z > .5 ? .98 : .93, N.y ) * ( .4 + .6 * ic.r ) * ( 1. - fruit ) * ( kind < .5 ? ( vCard.z > .5 ? .8 : .95 ) : .7 );');
  return 'uniform float uSnowLies, uMakeWay; uniform vec3 uViewFocus;\nvarying vec3 vLocal, vCardW;\n' + CARD_GLSL + fs;
}

// Trees make way (the shader above). cone: the tangent of the half-angle round the line of sight inside which a tree
// is cleared, soft between the two; before: only what stands nearer than these shares of the way to the point in view;
// eye: and everything this near the eye itself (shares of that distance). ?makeway=0 to compare.
// radius (round 3): and no wider across than this (map units, one to two tree heights): from high above a wood the cone
// had grown wide enough to clear a whole hillside under the view
export const MAKE_WAY = { cone: [.14, .32], radius: [.12, .24], before: [.72, .92], eye: [.1, .24], on: { value: new URLSearchParams(globalThis.location?.search || '').get('makeway') === '0' ? 0 : 1 } };
const VIEW_FOCUS = { value: new THREE.Vector3() };
// The map moves this same vector during camera and scene updates. All draws read its current coordinates.
export const bindTreeViewFocus = target => { VIEW_FOCUS.value = target; };
// ---------- drawing: one batch per species, build and tier, refilled as the camera moves ----------
const CLOSE_RANGE = TREE_FORM_UNIFORMS.uCloseRange;
const sources = [], tiers = new Map(), materials = new Map(), eye = new THREE.Vector3(), far = new Float32Array(8192);
function closeMaterial(near, tier) {
  const key = tier; if (!materials.has(near)) materials.set(near, []);
  const list = materials.get(near); if (list[key]) return list[key];
  const uniforms = { ...near.uniforms, ...windUniforms, uSnowLies: SNOW_LIES, uTierPx: TIER_UNIFORM, uForceTier: FORCE_TIER, uViewFocus: VIEW_FOCUS, uMakeWay: MAKE_WAY.on };
  const defines = { ...near.defines, CARD_TIER: tier };
  // (WebGPU: the crowns take the sun's shadow map, forest-nodes.js TREE_SHADOW; the map's own sun shadow node)
  if (near.isNodeMaterial) return list[key] = forestMaterial(uniforms,'close',defines,{ makeWay: MAKE_WAY, load: TREE_LOAD, sunShadow: sun.shadow.shadowNode });
  const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: closeFragment(near), defines, uniforms, lights: true, fog: true, alphaToCoverage: true, side: THREE.DoubleSide });
  m.userData.depth = new THREE.ShaderMaterial({ vertexShader: `${HEAD}\nvoid main() {\n${BODY}\n}`, fragmentShader: DEPTH_FS, defines, uniforms, side: THREE.DoubleSide });
  return list[key] = m;
}
const NAMES = ['aPos', 'aNrm', 'aInfo', 'aLow'], SIZES = { aPos: 3, aNrm: 3, aInfo: 4, aLow: 1 };
function room(g, n) { // instance attributes for n trees
  // r186 WebGPU re-uploads DynamicDrawUsage even at the same version. push()
  // already marks changed floats and publishes them before a visible draw.
  // Growth replaces each attribute, so the first upload includes the copied prefix.
  for (const name of NAMES) {
    const size = SIZES[name];
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
    if (!renderer.backend?.isWebGPUBackend) attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, attr);
  }
  g.userData.room = n; g._maxInstanceCount = undefined; // (three keeps the first count it saw)
}
// the batches of one species: [variant][tier] → mesh, made when its first near batch arrives
const sightTiers=new Map(), sightForms=new Map();
// Variants share meshes. Register each once at creation, including sight batches
// created between the count reset and publication in the same update.
const closeMeshes = [];
// Row identity belongs to a physical batch, not a variant (some share a mesh).
const cardRows = Symbol('cardRows');
let nextCardBase = 0;
function speciesBatches(scene, kind, near, groups=tiers) {
  if (groups.has(kind)) return groups.get(kind);
  const file = NATURE[kind].file, list = [];
  if (NATURE[kind].file === 'tree_default' && !near.material.defines.TREE_CHERRY) { near.material.defines.TREE_CHERRY = ''; near.material.needsUpdate = true; }
  // (the far form is a few clumps: one build of it serves all three)
  // (the far form is a few clumps: one build of it serves all three; the middle one has two for the village's own
  // trees, one for the woods' beech, alder, pine and scrub)
  const midBuilds = ['tree_oak', 'tree_thin', 'tree_pineRoundD', 'tree_pineSmallA'].includes(file) ? 1 : 2;
  for (let v = 0; v < CARD_VARIANTS; v++) list.push(cardTemplate(file, v).map((template, tier) => tier === 2 && v ? list[0][2] : tier === 1 && v >= midBuilds ? list[v % midBuilds][1] : (() => {
    const g = new THREE.InstancedBufferGeometry(), material = closeMaterial(near.material, tier);
    g.index = layeredCanopy() ? canopyIndex(template,tier) : template.index;
    for (const [name, attr] of Object.entries(template.attributes)) g.setAttribute(name, attr);
    room(g, 16); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const mesh = markKind(new THREE.Mesh(g, material), 'tree');
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.customDepthMaterial = material.userData.depth; mesh.frustumCulled = false;
    Object.assign(mesh.userData, { pilotWoods: true, pilotNear: true, pilotClose: true, aloft: false, kind, variant: v, tier, count: 0 });
    mesh.visible = false; scene.add(mesh);
    mesh[cardRows] = [];
    closeMeshes.push(mesh);
    if(NATIVE_FOREST_REQUESTED&&near.userData.source){
      if(groups===tiers)registerNativeForestMember(scene,mesh);
      else nameLayer(mesh,'forest');
    }
    return mesh;
  })()));
  groups.set(kind, list); return list;
}
function push(mesh, src, i) {
  const g = mesh.geometry, n = mesh.userData.count, rows = mesh[cardRows];
  // Only GPU tile rows are immutable. Sight and legacy batches reuse mutable
  // arrays and must invalidate any tile identity previously occupying this row.
  const id = src.base == null ? -1 : src.base + i;
  if (id >= 0 && rows[n] === id) { mesh.userData.count = n + 1; return; }
  if (n >= g.userData.room) { const old = NAMES.map(name => g.attributes[name].array); room(g, g.userData.room * 2); NAMES.forEach((name, k) => g.attributes[name].array.set(old[k])); }
  for (const name of NAMES) { const s = SIZES[name]; writeDirtyFloats(g.attributes[name],n*s,src[name],i*s,s); }
  rows[n] = id; // room growth copies the complete old attribute prefix
  mesh.userData.count = n + 1;
}
// which tiers a tree this tall on screen (px) is drawn in: one, or the two either side of a band
const band = TIER_UNIFORM.value;
const inTier = (px, tier) => FORCE_TIER.value >= 0 ? tier === FORCE_TIER.value
  : tier === 0 ? px > band.x : tier === 1 ? px > band.z && px < band.y : px < band.w;
// Both tier cutoffs read the same sorted prefix of screen heights.
const tallest = (list, count, n) => count <= n ? 0 : list[count - 1 - n];
const frustum = new THREE.Frustum(), viewProj = new THREE.Matrix4(), sphere = new THREE.Sphere();
let pxs = new Float32Array(8192);

// The trees of the places (sight-near.js): marks in a place model's own frame, read through the model's matrix each
// time the batches are filled, so they follow the model as it grows and settles with the zoom.
// Mapped marks use the grove at every size; other marks are near details of a separate asset.
const sights = []; // { root, list: [{ p, h, file, tone }] }
let sightSwap = [2.6, 4.6];
export function sightCardTrees(root, list) {
  for (const t of list) { // a cherry's number is one that turns it pink in spring (nature-species.js TREE_CHERRY_GLSL); the others' not
    let tone = t.tone; for (let i = 0; i < 40 && (tone * 91.7 % 1 < .45) !== (t.file === 'tree_default'); i++) tone = (tone * 7.31 + .13) % 1; t.tone = tone; }
  sights.push({ root, list });
}
export const setSightSwap = swap => { sightSwap = swap; };
// The miniature renderer does not run the legacy near-tree pass. Give it the
// same authoring marks, after the landmark's own scale and lift are applied.
export function visitSightTrees(eye, visit) {
  const reach = (sightSwap[0] + sightSwap[1]) * .5;
  for (const { root, list } of sights) {
    if (!root.parent || !root.visible) continue;
    const distance = root.position.distanceTo(eye);
    if (distance > 31) continue;
    root.updateWorldMatrix(true, false);
    const k = _w.setFromMatrixColumn(root.matrixWorld, 1).length();
    for (const t of list) if (t.mapped || distance <= reach) visit(_w.copy(t.p).applyMatrix4(root.matrixWorld), t.h*k, t.file, t.tone);
  }
}
const _w = new THREE.Vector3(), sightBuf = { aPos: new Float32Array(3), aNrm: new Float32Array([0, .95, 0]), aInfo: new Float32Array(4), aLow: new Float32Array(1) };

{
  NEAR_TREE_HOOKS.added = (scene, near) => {
    const kind = NATURE.findIndex(entry => entry.geometry && near.geometry.attributes.position === entry.geometry.attributes.position);
    if (kind < 0 || !CARD_SPECIES[NATURE[kind].file]) return;
    speciesBatches(scene, kind, near);
    if(NATIVE_FOREST_REQUESTED&&near.userData.source)sightForms.set(kind,near);
    if (!ART.model) return;
    const base = near.userData.selection ? nextCardBase : null;
    if (base !== null) nextCardBase += near.userData.source.instanceCount;
    const source = { near, kind, base };
    sources.push(source);
    return source;
  };
  // after the near trees in view are chosen (tree-lod.js updateNearTrees): of those, the ones near and large enough.
  // A tree that is wholly in its close form leaves the near batch, so it is not handed to the graphics card twice.
  const tall = (near, i, d, A) => { const info = A.aInfo.array[i * 4], low = A.aLow.array[i];
    return info * (1 + (SHRINK.value * near.material.uniforms.uLowGrow.value - 1) * low) * TREE_FORM_UNIFORMS.uShowFocal.value / Math.max(d, .01); };
  // in view (with room for the shadow it throws into view): a tree out of it keeps its low-poly form, shadow and all
  const inView = (view, pos, info, i) => { const s = info[i * 4] * 1.6; sphere.center.set(pos[i * 3], pos[i * 3 + 1] + s * .3, pos[i * 3 + 2]); sphere.radius = s; return view.intersectsSphere(sphere); };
  const fill = (kind, src, i, px, groups=tiers) => {
    const list = groups.get(kind); if (!list) return;
    const v = cardVariant(src.aInfo[i * 4 + 2]);
    for (let t = 0; t < 3; t++) if (inTier(px, t)) push(list[v][t], src, i);
  };
  // Retained runs only move left, after a tree leaves the low-poly batch.
  function shiftRun(ids, src, start, end, removed) {
    if (ids) {
      for (let j = start; j < end; j++) ids[j - removed] = ids[j];
    } else {
      for (const name of NAMES) {
        const n = SIZES[name];
        src[name].copyWithin((start - removed) * n, start * n, end * n);
      }
    }
  }
  // Scratch for this selection only. Keep the original JS precision for strict
  // tier boundaries; far and pxs are rounded, sorted samples, not draw data.
  const visibleCards = [], cardSources = [];
  NEAR_TREE_HOOKS.winterLots = () => layeredCanopy() && winterLots(seasonUniforms.uSeasonWeights.value);
  NEAR_TREE_HOOKS.updated = (camera, selected = sources, view, wholeTrees = false) => {
    const canopy = layeredCanopy();
    const [full, none] = canopy ? CANOPY_RANGE : TREE_CLOSE.swap, [faint, clear] = TREE_CLOSE.pixels;
    let within = 0, seen = 0; eye.copy(camera.position);
    if (!view) {
      viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      view = frustum.setFromProjectionMatrix(viewProj);
    }
    let cursor = 0;
    cardSources.length = 0;
    for (const s of selected) {
      const near = s.near; if (!near.visible) continue;
      const ids = near.userData.selection, A = (ids ? near.userData.source : near.geometry).attributes;
      const pos = A.aPos.array, info = A.aInfo.array;
      if (canopy && ids) {
        retainNearTrees(ids,pos,info,eye,wholeTrees);
        if (!ids.length) { near.visible = false; continue; }
      }
      const start = cursor;
      for (let j = 0, end = ids ? ids.length : near.geometry.instanceCount; j < end; j++) {
        const i = ids ? ids[j] : j, d = Math.hypot(pos[i * 3] - eye.x, pos[i * 3 + 1] - eye.y, pos[i * 3 + 2] - eye.z);
        if (!(d < none)) continue;
        const px = tall(near, i, d, A);
        if (!(px > faint)) continue;
        if (!canopy && within < far.length) far[within++] = d;
        if (!inView(view, pos, info, i)) continue;
        // A slope can contain over 16,000 trees. The first tiles need not
        // be the nearest ones, so include the whole view in the budget.
        if (canopy && seen === pxs.length) {
          const larger = new Float32Array(seen * 2); larger.set(pxs); pxs = larger;
        }
        if (seen < pxs.length) pxs[seen++] = px;
        visibleCards[cursor++] = j; visibleCards[cursor++] = d; visibleCards[cursor++] = px;
      }
      if (cursor !== start) { s.cardEnd = cursor; cardSources.push(s); }
    }
    if (seen > Math.min(CARD_TIER_MOST.near, CARD_TIER_MOST.mid)) pxs.subarray(0, seen).sort();
    // At a grazing angle dozens of crowns can exceed 420 px. Once even the
    // 17th does, keep the 3D branch clusters but raise the single-leaf band.
    const top = Math.max(CARD_TIER_PX.near[0], tallest(pxs, seen, CARD_TIER_MOST.near));
    const nearAt = canopy ? top + 2 * Math.max(0,top - CARD_TIER_PX.always) : Math.min(CARD_TIER_PX.always,top);
    const midAt = Math.max(CARD_TIER_PX.far[0], canopy ? canopyMidFloor(pxs, seen) : tallest(pxs, seen, CARD_TIER_MOST.mid));
    band.set(nearAt, nearAt * CARD_TIER_PX.near[1] / CARD_TIER_PX.near[0], midAt, midAt * CARD_TIER_PX.far[1] / CARD_TIER_PX.far[0]);
    // more than can be drawn so: the range draws in to the nearest of them
    let reach = none; if (within > TREE_CLOSE.most) { const list = far.subarray(0, within).sort(); reach = list[TREE_CLOSE.most]; }
    const whole = full * reach / none; CLOSE_RANGE.value.set(whole, reach);
    for (const mesh of closeMeshes) mesh.userData.count = 0;
    cursor = 0;
    for (const s of cardSources) {
      const near = s.near, ids = near.userData.selection, A = (ids ? near.userData.source : near.geometry).attributes;
      const src = { base: s.base, aPos: A.aPos.array, aNrm: A.aNrm.array, aInfo: A.aInfo.array, aLow: A.aLow.array };
      // Visit only card candidates. Until the first fully replaced tree, the
      // entire low-poly selection (including offscreen casters) stays in place.
      let start = 0, removed = 0;
      for (; cursor < s.cardEnd; cursor += 3) {
        const j = visibleCards[cursor], d = visibleCards[cursor + 1], px = visibleCards[cursor + 2];
        if (!(d < reach)) continue;
        fill(s.kind, src, ids ? ids[j] : j, px);
        if (d < whole && px > clear) {
          if (removed && start < j) shiftRun(ids, src, start, j, removed);
          start = j + 1; removed++;
        }
      }
      if (!removed) continue;
      const end = ids ? ids.length : near.geometry.instanceCount;
      if (start < end) shiftRun(ids, src, start, end, removed);
      const kept = end - removed;
      if (ids) ids.length = kept;
      else near.geometry.instanceCount = kept;
      near.visible = kept > 0;
    }
    // the places' trees
    const focal = TREE_FORM_UNIFORMS.uShowFocal.value;
    for (const { root, list } of sights) {
      if (!root.parent || !root.visible || root.position.distanceTo(eye) > (sightSwap[0] + sightSwap[1]) / 2) continue;
      const k = _w.setFromMatrixColumn(root.matrixWorld, 1).length();
      for (const t of list) {
        const kind = NATURE.findIndex(e => e.file === t.file); if (!tiers.has(kind)) continue;
        _w.copy(t.p).applyMatrix4(root.matrixWorld); const size = t.h * k, d = _w.distanceTo(eye), px = size * focal / Math.max(d, .01);
        if (px < faint) continue;
        _w.toArray(sightBuf.aPos);
        const info = sightBuf.aInfo;
        info[0] = size; info[1] = NATURE[kind].kind; info[2] = t.tone;
        info[3] = t.band ?? .45; // a place may give its maples the red end of the autumn ramp
        let groups=tiers;
        if(sightForms.has(kind)){
          groups=sightTiers;
          if (!groups.has(kind)) speciesBatches(sceneRef, kind, sightForms.get(kind), groups);
        }
        fill(kind, sightBuf, 0, px, groups);
      }
    }
    for (const mesh of closeMeshes) {
      const g = mesh.geometry; g.instanceCount = mesh.userData.count; mesh.visible = mesh.userData.count > 0;
      if (mesh.visible) for (const name of NAMES) publishDirtyAttribute(g.attributes[name]);
    }
  };
}
export const closeTreeStats = () => {
  const all = [...new Set([...tiers.values()].flatMap(list => list.flat()))];
  const by = [0, 1, 2].map(t => all.filter(m => m.userData.tier === t && m.visible));
  return { batches: all.length, active: all.filter(m => m.visible).length,
    trees: by.map(list => list.reduce((n, m) => n + m.geometry.instanceCount, 0)),
    triangles: by.map(list => list.reduce((n, m) => n + m.geometry.instanceCount * m.geometry.index.count / 3, 0)),
    range: CLOSE_RANGE.value.toArray() };
};
// (reviews: the tree of a kind nearest to (x, z) among those near the camera: where it stands, how tall it is drawn)
export function findCloseTree(file, x, z, minSize = 0) {
  let best = null;
  for (const s of sources) {
    if (NATURE[s.kind].file !== file) continue;
    const g = s.near.userData.source || s.near.geometry, A = g.attributes, n = g.instanceCount ?? A.aPos.count;
    for (let i = 0; i < n; i++) { const px = A.aPos.array[i * 3], pz = A.aPos.array[i * 3 + 2], d = Math.hypot(px - x, pz - z), info = A.aInfo.array, low = A.aLow.array[i];
      const size = info[i * 4] * (1 + (SHRINK.value * s.near.material.uniforms.uLowGrow.value - 1) * low);
      if (size >= minSize && (!best || d < best.d)) best = { d, x: px, y: A.aPos.array[i * 3 + 1], z: pz, size, tone: info[i * 4 + 2] }; }
  }
  return best;
}
// (reviews: what the close-form pass made of the trees near (x, z))
export function closeTreeDebug(x, z, r = .05) {
  const out = [];
  for (const s of sources) {
    const ids = s.near.userData.selection, g = ids ? s.near.userData.source : s.near.geometry, A = g.attributes;
    for (let j = 0, n = ids ? ids.length : g.instanceCount; j < n; j++) {
      const i = ids ? ids[j] : j;
      if (Math.hypot(A.aPos.array[i * 3] - x, A.aPos.array[i * 3 + 2] - z) < r) out.push({ kenney: NATURE[s.kind].file, i: j, size: A.aInfo.array[i * 4], low: A.aLow.array[i], visible: s.near.visible });
    } }
  return { out, band: band.toArray(), range: CLOSE_RANGE.value.toArray(), sources: sources.length };
}
