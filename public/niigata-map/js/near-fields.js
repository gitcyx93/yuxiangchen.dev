import { cutLimit } from './season-life.js'; // (summer line 12-11: the harvest by district)
import { cropNodes, fieldFloorNodes, fieldRackNodes, TOWN } from './field-detail-nodes.js';
import { ART } from './art.js';
import { WATER_LIGHT } from './water-light.js';
// The fields close up (near-site.js): round where the camera looks, every paddy carries its own plants as small clumps
// of blades standing in rows (rice in the paddies, low leafy rows on the dry fields' furrows), and a small water gate
// (minakuchi: two concrete cheeks and a board) sits in the ridge of each paddy. From afar nothing is built: the rice
// stays the layered form of fields.js, which thins out exactly where these clumps grow (the same mask, FIELD_NEAR), so
// one takes over from the other in place. Laid square by square round the view and taken away behind it, as the grass
// is (near-ground.js). No fields.js import: fields.js hands over what it laid (add) and drives it (update).
import * as THREE from 'three';
import { scene } from './scene.js';
import { setFade } from './fade.js';
import { SEASON_GLSL, seasonUniforms, WIND_GLSL, windUniforms } from './season-blend.js';
import { rngFor } from './random.js';
import { nameLayer } from './far-layers.js';
import { markKind } from './show-law.js';
import { PADDY_BASIN } from './field-policy.js';
import { sceneWeight } from './near-scenes.js';
import { FIELD_FORM, FIELD_NEAR, FIELD_NEAR_GLSL } from './field-display.js';
export { FIELD_NEAR, FIELD_NEAR_GLSL } from './field-display.js';

const dense = new URLSearchParams(globalThis.location?.search || '').get('rice') === 'dense'; // (?rice=dense: twice the plants, a choice)
export const NEAR_FIELDS = Object.freeze({
  cell: .6, reach: FIELD_FORM.reach,     // laid in squares; the clumps stand full within the first distance of where the camera looks, none beyond the second
  // rows this far apart, a hill every so far along one. Planted as a transplanter plants: `pass` rows at a time, each pass a little off
  // the last and wandering on its own; `head` rows across both ends where the machine turned; a hill missing here and there, more in patches.
  // (the town's plant and spacing, field-detail-nodes.js TOWN: along was .003, tall .0064 and wide .0062, a clump of four blades)
  rice: { row: dense ? .0036 : TOWN.row, along: dense ? .0024 : TOWN.along, tall: TOWN.tall, wide: TOWN.bend, pass: 5, head: 4, miss: .03 },
  tuft: { tall: .0064, wide: .0046 }, // (the spider lilies' clumps keep the size they had)
  // The ridges' grass (second round, 12-09: it stood up to .5 m along every paddy's foot and hid the wet mud). The art lab's
  // bank weeds (verge.mjs, 原): on the walking crest only, a clump every 1/17 m kept where hash < .5 + .45·patch, each
  // .035 + .063·r + .036·patch m tall (× .72–1.2 per blade), blades .008–.017 m wide leaning .47 of their height. Here:
  // step, a clump every .0024 map units along each paddy's side (two paddies share a ridge: some 12 a metre-wide ridge's
  // length of .16 m, of the town's 17); crest, how far onto the ridge (half its .0045); wide, a clump .12 m across
  // (ours, after the blades' lean); grown, the season's mean height factor the shader multiplies in (cropNodes bund:
  // (.8 … 1.1) × (.55 + .8·own), about .95); slope, the bank's shoulder (fields.js BANK_SLOPE.ridge).
  verge: { step: .0024, crest: .0035, wide: .0018, grown: .95, slope: 1.7 },
  cut: TOWN.cut - TOWN.fallow, fallow: TOWN.fallow,           // of the paddies: reaped before the rest in autumn (stubble stands in them); left to the weeds
  crop: TOWN.crop,                 // the dry fields' rows stand on their furrows (fields.js FIELD_PAINT.furrow is `row`; field-detail-nodes.js TOWN.crop)
  margin: .0028                    // kept bare along a paddy's sides: the wet mud at the foot of the ridge
});

// one clump: a few blades from one root, each a narrow leaf bending outward; x, z in footprints, y 0 … 1 of its height
// (uv.y), dark at the root and light at the tip, normals up and a little outward so a paddy takes the light as one pile
function clump(blades, seed) {
  const r = rngFor('near-rice-clump', seed), pos = [], nor = [], col = [], uv = [], seg = 2;
  for (let b = 0; b < blades; b++) {
    const a = (b + .7 * r()) / blades * 6.283, dx = Math.cos(a), dz = Math.sin(a), sp = .1 * r(), lean = b ? .3 + .34 * r() : .08, h = b ? .74 + .22 * r() : 1, w = .085 + .04 * r();
    const ring = i => { const u = i / seg, out = sp + lean * u * u; return [dx * out, h * u, dz * out, w * (1 - Math.pow(u, 1.5)), .4 + .7 * Math.pow(u, .8)]; };
    const put = (q, side) => { pos.push(q[0] - dz * q[3] * side, q[1], q[2] + dx * q[3] * side); nor.push(dx * .34, .94, dz * .34); col.push(q[4], q[4], q[4]); uv.push(0, q[1]); };
    for (let i = 0; i < seg; i++) { const q0 = ring(i), q1 = ring(i + 1); put(q0, -1); put(q0, 1); put(q1, 1); if (i < seg - 1) { put(q0, -1); put(q1, 1); put(q1, -1); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
// one vegetable on a dry field (second round, 12-09: the old one was the grass clump of five narrow pointed blades, which
// read as spikes): a low rosette of `leaves` broad leaves (widest past their middle, rounded toward the tip) that rise
// from the root and arch out, the inner ones more upright, so a row reads as a soft green mound; x, z in footprints, y
// 0 … 1 of its height (uv.y), a little darker at the root than at the leaf (the shader's foot/tip shading does the rest)
function vegetable(leaves, seed) {
  const r = rngFor('near-crop', seed), pos = [], nor = [], col = [], uv = [], idx = [], seg = 3;
  for (let b = 0; b < leaves; b++) {
    const a = (b * 2.399 + .4 * r()), dx = Math.cos(a), dz = Math.sin(a), inner = b / (leaves - 1), out = .75 - .4 * inner + .1 * r(), up = .55 + .45 * inner, w = .34 + .1 * r(), s = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const u = i / seg, reach = out * Math.sin(u * 1.35) / Math.sin(1.35), h = up * Math.sin(u * Math.PI * .62) / Math.sin(Math.PI * .62), half = w * Math.sin(Math.PI * Math.min(1, u * .8 + .12)) * (i === seg ? .35 : 1), shade = .72 + .32 * u;
      for (const side of [-1, 1]) { pos.push(dx * reach - dz * half * side, h, dz * reach + dx * half * side); nor.push(dx * .3, .95, dz * .3); col.push(shade, shade, shade); uv.push(0, h); }
    }
    for (let i = 0; i < seg; i++) { const k = s + 2 * i; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
// one hill of rice, the town's (paddy-draw.mjs plantProto): seven leaves a golden angle apart, each leaning out by the
// square of its length, widest at .6 of it and running to a point; x, z in reaches of the summer's leaf (.245 m), y
// 0 … 1 of its height. uv: which leaf (a seedling has the first four, field-detail-nodes.js cropNodes) and how far up.
// White: its colours are the season's, root to tip, in the shader. The town's leaf is .051 m wide.
function hill() {
  const pos = [], nor = [], col = [], uv = [], idx = [], W = .051 / .245, fr = x => x - Math.floor(x);
  for (let j = 0; j < 7; j++) {
    const a = j * 2.399 + .29, dx = Math.cos(a), dz = Math.sin(a), H = .88 + .12 * fr(Math.sin(j * 147.39 + 5 * 73.57) * 43758.54), s = pos.length / 3;
    for (const [t, w] of [[0, -W / 2], [0, W / 2], [.6, -W * .6], [.6, W * .6], [1, 0]]) {
      pos.push(dx * t * t - dz * w, H * t * (1 - .16 * t) / .84, dz * t * t + dx * w); nor.push(dx * .34, .94, dz * .34); col.push(1, 1, 1); uv.push((j + .5) / 7, t); }
    idx.push(s, s + 1, s + 2, s + 1, s + 3, s + 2, s + 2, s + 3, s + 4);
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
// the water gate: two concrete cheeks across the ridge and a wooden board between them; x across the ridge, z along it
function gate() {
  const pos = [], col = [], box = (x0, x1, y0, y1, z0, z1, c) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).toNonIndexed(); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); pos.push(...g.attributes.position.array); for (let i = 0; i < g.attributes.position.count; i++) col.push(...c); g.dispose(); };
  const grey = [.72, .71, .67], wood = [.42, .31, .2], wet = [.2, .26, .24];
  box(-.0034, .0034, -.004, .0012, -.0026, -.0015, grey); box(-.0034, .0034, -.004, .0012, .0015, .0026, grey);
  box(-.0005, .0005, -.004, .0004, -.0015, .0015, wood); box(-.0034, -.0005, -.004, -.0019, -.0015, .0015, wet); box(.0005, .0034, -.004, -.0024, -.0015, .0015, wet);
  box(-.0056, .0056, -.0017, -.0007, -.0005, .0005, [.42, .45, .5]); // the pipe through the ridge
  for (const x of [-.0038, .0038]) for (const z of [-.0019, .0019]) box(x - .0003, x + .0003, -.003, .0022, z - .0003, z + .0003, [.3, .22, .13]); // stakes holding the board's frame
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
// merged boxes with colours: [x0, x1, y0, y1, z0, z1, colour, turn about x]
function boxes(list) {
  const pos = [], col = [];
  for (const [x0, x1, y0, y1, z0, z1, c, tilt = 0] of list) { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).toNonIndexed(); if (tilt) { g.translate(0, (y1 - y0) / 2, 0); g.rotateX(tilt); g.translate(0, -(y1 - y0) / 2, 0); }
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); pos.push(...g.attributes.position.array); for (let i = 0; i < g.attributes.position.count; i++) col.push(...c); g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
// 稲架: a drying rack standing on a reaped paddy in autumn: three pairs of crossed legs, three rails, sheaves astride every rail
function rack() {
  const r = rngFor('near-rice-rack', 1), list = [], wood = [.2, .15, .09];
  for (const x of [-.0125, 0, .0125]) for (const s of [-1, 1]) list.push([x - .00028, x + .00028, 0, .0092, s * .0016 - .00028, s * .0016 + .00028, wood, -s * .18]);
  for (const y of [.003, .0056, .0082]) { list.push([-.0142, .0142, y - .0002, y + .0002, -.0002, .0002, [.3, .24, .14]]);
    for (let x = -.0136; x < .0136; x += .00115) { const k = .8 + .4 * r(), w = y > .008 ? .00075 : .0006;
      for (const s of [-1, 1]) list.push([x - .00045, x + .00045, y - .0021 - .0004 * r(), y + .0001, s * w - .0003, s * w + .0003, [.56 * k, .43 * k, .17 * k], s * .2]);
      list.push([x - .0005, x + .0005, y - .0027, y - .0019, -.0008, .0008, [.48 * k, .31 * k, .07 * k]]); } }
  return boxes(list);
}

// tints: for each of the paddies' tints its four seasons' colours (fields.js keeps them; the clumps are the field's own colour)
function plantMaterial(tints) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), R = NEAR_FIELDS.rice, C = NEAR_FIELDS.crop;
  m.onBeforeCompile = sh => {
    cropNodes(sh,NEAR_FIELDS.reach,tints.length);
    Object.assign(sh.uniforms, seasonUniforms, windUniforms, { uFieldNear: FIELD_NEAR, uRiceTints: { value: tints.flat() } });
    sh.vertexShader = `attribute vec3 aRice; varying vec3 vRiceColour; varying float vRiceUp; uniform vec3 uRiceTints[${tints.length * 4}];\n${SEASON_GLSL}\n${WIND_GLSL}\n${FIELD_NEAR_GLSL}\n` + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  // Each clump is its own (aRice: its paddy's tint, its own number, 1 on a dry field): how tall follows the season where
  // it stands (seedlings, full, ripe, none under the snow), ripe ears hang outward, and it bends with the map's wind.
  vec3 riceRoot = ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz; vec4 riceSeason = seasonAt( riceRoot );
  // aRice.z, the paddy's state: 0 rice, 1 a dry field's crop, 2 rice reaped early (stubble in autumn), 3 a paddy left to the weeds;
  // its fraction (0 … .5) is how well this paddy has grown
  float riceState = floor( aRice.z + .01 ), riceVigour = 1. + ( fract( aRice.z + .01 ) - .25 ) * .9, riceSoba = step( 5.5, riceState ), riceDry = max( step( .5, riceState ) * step( riceState, 1.5 ), riceSoba ), riceOwn = aRice.y, riceShow = fieldNearMask( riceRoot.xz );
  float riceCut = step( 1.5, riceState ) * step( riceState, 2.5 ) * riceSeason.z, riceWeed = step( 2.5, riceState ) * step( riceState, 3.5 ), riceBund = step( 3.5, riceState ) * step( riceState, 4.5 ), riceLily = step( 4.5, riceState ) * step( riceState, 5.5 );
  float riceGrown = mix( dot( riceSeason, vec4( .44, 1., .94, 0. ) ), dot( riceSeason, vec4( .55, 1., .8, 0. ) ), riceDry ) * riceVigour;
  riceGrown = mix( mix( riceGrown, .26, riceCut ), dot( riceSeason, vec4( .7, 1.25, 1.2, 0. ) ) * ( .5 + riceOwn ), riceWeed );
  // 4: the grass of the ridges and the paddy's ragged edge (a few dry stalks stand through the snow); 5: spider lilies, in autumn only; 6: buckwheat
  riceGrown = mix( riceGrown, dot( riceSeason, vec4( .8, 1.1, 1., 0. ) ) * ( .55 + .8 * riceOwn ) + riceSeason.w * step( .86, riceOwn ) * 1.3, riceBund );
  riceGrown = mix( riceGrown, smoothstep( .5, .9, riceSeason.z ), riceLily );
  // far from where the camera looks only every other hill stands, wider (the paddy keeps its cover, the picture its speed)
  float riceThin = smoothstep( ${(NEAR_FIELDS.reach[0] * .45).toFixed(3)}, ${(NEAR_FIELDS.reach[0] * .9).toFixed(3)}, distance( riceRoot.xz, uFieldNear.xy ) );
  if ( fract( riceOwn * 17.31 ) < .5 * riceThin ) riceShow = 0.;
  transformed.xz *= 1. + .45 * riceThin;
  float riceOpen = smoothstep( .15, .9, riceGrown );
  vRiceUp = uv.y;
  float riceHang = riceSeason.z * ( 1. - riceDry ) * ( 1. - riceCut ) * ( 1. - riceWeed ) * ( 1. - riceBund ) * ( 1. - riceLily );
  transformed.xz *= mix( mix( .6, 1., riceOpen ), .8, riceCut ) * ( 1. + .6 * uv.y * riceHang );
  transformed.y *= riceGrown * riceShow * ( 1. - .25 * uv.y * riceHang );
  { int t = int( aRice.x + .5 ) * 4;
    vec3 field = uRiceTints[ t ] * riceSeason.x + uRiceTints[ t + 1 ] * riceSeason.y + uRiceTints[ t + 2 ] * riceSeason.z + uRiceTints[ t + 3 ] * riceSeason.w;
    vec3 own = field * ( .84 + .3 * riceOwn ) * mix( vec3( 1.05, 1., .86 ), vec3( .86, 1.02, .9 ), fract( riceOwn * 5.3 ) );
    own = mix( own, own * vec3( .5, .86, .45 ), riceSeason.y * .6 ); // (close up the summer's rice is a deeper green than the map's pale field colour)
    own = mix( own, vec3( .45, .70, .32 ), riceSeason.x ); // (in spring the field's colour is the water's: the seedlings are green)
    own = mix( own, own * vec3( 1.16, 1.04, .7 ), riceSeason.z * smoothstep( .45, .9, uv.y ) ); // ripe: the ears at the top a brighter gold
    vec3 leafy = mix( vec3( .33, .56, .25 ), vec3( .47, .63, .27 ), riceOwn ) * mix( vec3( 1. ), vec3( 1.12, 1., .72 ), riceSeason.z * .6 );
    vRiceColour = mix( own, leafy, riceDry );
    vRiceColour = mix( vRiceColour, mix( vec3( .30, .21, .08 ), vec3( .61, .49, .20 ), uv.y ) * ( .85 + .3 * riceOwn ), riceCut ); // stubble: straw
    vec3 weed = mix( vec3( .07, .27, .03 ), vec3( .21, .42, .05 ), riceOwn ); weed = mix( weed, vec3( .50, .35, .11 ) * ( .8 + .4 * riceOwn ), riceSeason.z * .8 );
    vRiceColour = mix( vRiceColour, mix( vec3( .3, .08, .06 ), vec3( .85, .85, .74 ), smoothstep( .5, .85, uv.y ) ), riceSoba * riceSeason.z ); // buckwheat in flower: red stems, white tops
    vec3 turf = mix( mix( vec3( .08, .25, .03 ), vec3( .25, .42, .07 ), riceOwn ), vec3( .45, .34, .11 ), clamp( riceSeason.z * ( .25 + .65 * fract( riceOwn * 3.7 ) ) + riceSeason.w, 0., 1. ) );
    vRiceColour = mix( mix( vRiceColour, weed, riceWeed ), turf, riceBund );
    vRiceColour = mix( vRiceColour, mix( vec3( .1, .3, .05 ), vec3( .62, .03, .02 ), smoothstep( .5, .75, uv.y ) ) / mix( .62, 1.05, smoothstep( 0., .8, uv.y ) ), riceLily ) * mix( .62, 1.05, smoothstep( 0., .8, uv.y ) ); }`)
      .replace('#include <project_vertex>', `vec4 mvPosition = instanceMatrix * vec4( transformed, 1. );
  { float lift = uv.y * uv.y * ( 1. - .6 * riceDry ) * riceGrown;
    mvPosition.xz += uWindDir * ( windSway( riceRoot.xz ) * ( .5 + riceOwn ) * .3 + uWind * .12 * sin( uWindT * ( 2.2 + 2.6 * riceOwn ) + 6.283 * fract( riceOwn * 7.1 ) ) ) * lift * ${R.tall.toFixed(4)}; }
  mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;
  if ( riceGrown * riceShow < .03 ) gl_Position = vec4( 2., 2., 2., 1. );`);
    sh.fragmentShader = 'varying vec3 vRiceColour; varying float vRiceUp;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vRiceColour;\n#include <color_fragment>')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( vNormal );\n#include <normal_fragment_maps>'); // (both sides of a blade take the light alike)
  };
  m.customProgramCacheKey = () => 'near-field-plants2:' + tints.length + ':' + R.tall + ':' + C.tall;
  return m;
}

// The paddy's floor up close is real ground: mud with humps and hollows, and a level sheet of water over it, as high as the
// season has it (deep in spring, shallow under the summer's crop, only the hollows after the paddy is drained, none under
// snow). Both sink out of sight away from where the camera looks, where fields.js's own painted floor shows as before.
const FLOOR_NEAR = Object.freeze({ lift: .0005, rough: .0006, dip: .0004, level: [.00078, .00099, .00028] });
function floorMaterial(water) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: !water, roughness: water ? .1 : .9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), F = FLOOR_NEAR;
  m.onBeforeCompile = sh => {
    fieldFloorNodes(sh,water,F.level,NEAR_FIELDS.reach);
    Object.assign(sh.uniforms, seasonUniforms, windUniforms, WATER_LIGHT, { uFieldNear: FIELD_NEAR });
    sh.vertexShader = `varying vec3 vFloorAt; varying vec4 vFloorSeason;\n${SEASON_GLSL}\n${FIELD_NEAR_GLSL}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vFloorAt = ( modelMatrix * vec4( position, 1. ) ).xyz; vFloorSeason = seasonAt( vFloorAt );
  transformed.y += ${water ? `dot( vFloorSeason.xyz, vec3( ${F.level.map(v => v.toFixed(5)).join(', ')} ) )` : '0.'} - ( 1. - fieldNearMask( vFloorAt.xz ) * ( 1. - vFloorSeason.w ) ) * .012;`);
    sh.fragmentShader = `varying vec3 vFloorAt; varying vec4 vFloorSeason;\n${FIELD_NEAR_GLSL}\n` + sh.fragmentShader.replace('#include <color_fragment>', water ? `#include <color_fragment>
  { float glance = 1. - abs( dot( normalize( vViewPosition ), normalize( ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ) ) );
    diffuseColor.rgb = mix( mix( vec3( .2, .36, .5 ), vec3( .5, .72, .93 ), .3 + .7 * glance * glance ), vec3( .07, .12, .055 ), vFloorSeason.y * .9 ); } // (under the summer's crop the water is dark)` : `#include <color_fragment>
  { float grain = fieldNoise( vFloorAt.xz * 900. ), fine = fieldNoise( vFloorAt.xz * 2600. ), crack = fieldNoise( vFloorAt.xz * 520. + 7. );
    vec3 wet = vec3( .1, .08, .055 ), dry = vec3( .29, .22, .13 ) * ( 1. - .25 * smoothstep( .47, .5, crack ) * ( 1. - smoothstep( .5, .53, crack ) ) );
    diffuseColor.rgb = mix( wet, mix( wet * 1.3, dry, smoothstep( .15, .6, vColor.r ) ), vFloorSeason.z ) * ( .78 + .3 * grain + .16 * fine ); }`)
      .replace('#include <roughnessmap_fragment>', water ? '#include <roughnessmap_fragment>' : '#include <roughnessmap_fragment>\n  roughnessFactor = mix( .45, .95, vFloorSeason.z * smoothstep( .15, .6, vColor.r ) );');
  };
  m.customProgramCacheKey = () => 'near-field-floor:' + water;
  return m;
}
// stands in autumn only, and only where the close view is laid
function rackMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 });
  m.onBeforeCompile = sh => { fieldRackNodes(sh,NEAR_FIELDS.reach); Object.assign(sh.uniforms, seasonUniforms, { uFieldNear: FIELD_NEAR });
    sh.vertexShader = `${SEASON_GLSL}\n${FIELD_NEAR_GLSL}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec3 root = ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz; transformed *= smoothstep( .45, .8, seasonAt( root ).z ) * step( .03, fieldNearMask( root.xz ) ); }`); };
  m.customProgramCacheKey = () => 'near-field-rack';
  return m;
}

// floorAt(x, z, low, rise, sink): a paddy's floor at a point (fields.js; sink: a sunk plain paddy's depth, b6)
// broad soft patches, 0 … 1 (where hills failed, where the weeds stand thick)
const pHash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function patchy(x, y) { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (pHash(i, j) * (1 - u) + pHash(i + 1, j) * u) * (1 - v) + (pHash(i, j + 1) * (1 - u) + pHash(i + 1, j + 1) * u) * v; }
// a paddy's own state, the same every time it is laid: 0 rice, 2 reaped early, 3 left to the weeds; and how well it has grown (0 … .5)
// (own: the paddy's number from fields.js, which the paddy's own shader reads too, so its stubble is there from afar)
export function paddyState(x, z, own) { const r = rngFor('paddy-state', x.toFixed(5), z.toFixed(5)), first = r(), k = own ?? first; return { state: k < NEAR_FIELDS.fallow ? 3 : k < cutLimit(x, z, NEAR_FIELDS.fallow, NEAR_FIELDS.fallow + NEAR_FIELDS.cut) ? 2 : 0, vigour: .08 + .34 * r() }; }
export function createNearFields({ tints, floorAt }) {
  const G = NEAR_FIELDS, CELL = G.cell, cellKey = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  const laid = new Map(), cells = new Map(); let count = 0;
  const geometry = hill(), leafy = vegetable(7, 2), gateGeometry = gate(), material = plantMaterial(tints), gateMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 });
  const mudMaterial = floorMaterial(false), waterMaterial = floorMaterial(true), rackGeometry = rack(), racksMaterial = rackMaterial(), sheetGeometry = boxes([[-.00008, .00008, -.0004, .0011, -.00205, .00205, [.03, .03, .032]]]);
  // a paddy as it was laid: quad (four corners), low/rise (its floor), tint, dry, gate ([x, z, y, which way its end runs] or null)
  function add(paddy) { if (!paddy.dry) Object.assign(paddy, paddyState((paddy.quad[0][0] + paddy.quad[2][0]) / 2, (paddy.quad[0][1] + paddy.quad[2][1]) / 2, paddy.own)); const k = cellKey((paddy.quad[0][0] + paddy.quad[2][0]) / 2, (paddy.quad[0][1] + paddy.quad[2][1]) / 2); (laid.get(k) || laid.set(k, []).get(k)).push(paddy); count++; }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], at = (q, u, v) => mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v), len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  function finish(cell, mesh, name) { mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.tier = 'always'; mesh.userData.shrink = false; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); markKind(mesh, 'field'); scene.add(mesh); nameLayer(mesh, 'fields'); cell.meshes.push(mesh); }
  function build(i, j) {
    const cell = { x: (i + .5) * CELL, z: (j + .5) * CELL, meshes: [], fades: [], k: -1 }, r = rngFor('near-fields', i, j), plants = { rice: [], crop: [] }, gates = [], mud = { pos: [], col: [], idx: [] }, water = { pos: [], at: [], idx: [] }, racks = [], sheets = [];
    for (const p of laid.get(i + ',' + j) || []) {
      const q = p.quad, along = len(q[0], q[1]), across = len(q[0], q[3]), o = p.dry ? G.crop : G.rice, list = p.dry ? plants.crop : plants.rice;
      // rows run along the paddy's long side (as fields.js's furrows and layered rice do); on a dry field a row stands on each furrow's crest
      const longU = along >= across, L = longU ? along : across, W = longU ? across : along;
      const state = p.dry ? (r() < .3 ? 6 : 1) : (p.state || 0), mark = state + (p.dry ? .25 : p.vigour), weeds = state === 3;
      const hill = (a, cc, tall = 1) => { const [x, z] = longU ? at(q, a / L, cc / W) : at(q, cc / W, a / L), own = r();
        list.push(x, floorAt(x, z, p.low, p.rise, p.sink), z, r() * 6.283, o.wide * (.8 + .4 * r()) * (weeds ? 1.25 : tall > 1 ? .8 : 1), o.tall * (.8 + .36 * own) * tall, p.tint, own, mark); };
      if (weeds) { for (let n = Math.round(L * W / (o.row * o.along) * .62); n > 0; n--) { const a = G.margin + r() * (L - 2 * G.margin), c = G.margin + r() * (W - 2 * G.margin); if (patchy(a * 31 + p.quad[0][0] * 900, c * 31) > .22) hill(a, c, .55 + 1.2 * r() * r()); } }
      else if (p.dry) { for (let c = o.row * .25; c < W - G.margin; c += o.row) for (let a = G.margin + o.along * r(); a < L - G.margin; a += o.along * (.8 + .4 * r())) if (r() >= .03) hill(a, c); }
      else {
        const head = Math.min(o.head, Math.floor(L / o.row / 6)) * o.row, a0 = G.margin + head, a1 = L - G.margin - head, ox = q[0][0] * 700, oz = q[0][1] * 700;
        const gone = (a, c) => r() < o.miss || (patchy(a * 190 + ox, c * 190 + oz) > .78 && r() < .7);
        let jog = 0, phase = 0, row = 0;
        for (let c = G.margin + o.row * (.3 + .4 * r()); c < W - G.margin; c += o.row, row++) {
          if (row % o.pass === 0) { jog = (r() - .5) * o.row * .4; phase = r() * 6.283; if (row) c += o.row * .28 * r(); } // a new pass: not quite where the last one ended
          const own = r() * 6.283;
          for (let a = a0 + o.along * r(); a < a1; a += o.along * (.86 + .28 * r())) { const cc = c + jog + o.row * (.22 * Math.sin(a / L * 5 + phase) + .09 * Math.sin(a / o.along * .23 + own) + .1 * (r() - .5));
            if (cc > G.margin && cc < W - G.margin && !gone(a, cc)) hill(a, cc); if (r() < .004) hill(a + o.along * .5, cc + o.row * .4, 1.45); } // (a stalk of barnyard grass standing over the rice)
        }
        if (head > 0) for (const end of [0, 1]) for (let k = 0; k < Math.round(head / o.row); k++) { const a = end ? L - G.margin - (k + .5) * o.row : G.margin + (k + .5) * o.row, own = r() * 6.283;
          for (let c = G.margin + o.along * r(); c < W - G.margin; c += o.along * (.86 + .28 * r())) { const aa = a + o.row * (.1 * Math.sin(c / o.along * .2 + own) + .1 * (r() - .5)); if (!gone(aa, c)) hill(aa, c); } }
      }
      if (p.gate) gates.push(p.gate);
      const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cz = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, R = G.rice;
      // the ridges' grass and the ragged edge: tufts all round, some on the ridge, some at its foot in the mud, tall where the weeds have it
      for (let e = 0; e < 4; e++) { const A = q[e], B = q[(e + 1) % 4], l = len(A, B); if (l < .004) continue;
        let nx = (B[1] - A[1]) / l, nz = -(B[0] - A[0]) / l; if (((A[0] + B[0]) / 2 - cx) * nx + ((A[1] + B[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
        // (off: out from the paddy's side; the crest starts there and the bank's shoulder runs down into the paddy, fields.js BANK_SLOPE)
        // (b5: the crest is the ridge's or the farm track's own top beside the paddy, p.edge from fields.js, no longer
        // always a ridge's bank over the floor: on a track side the tufts stood a little over it)
        const edgeAt = (t, off) => { const x = A[0] + (B[0] - A[0]) * t / l + nx * off, z = A[1] + (B[1] - A[1]) * t / l + nz * off, floor = floorAt(x, z, p.low, p.rise, p.sink);
          const bank = Math.max(1e-5, p.edge ? p.edge(x, z) - floor : PADDY_BASIN.bank); return [x, floor + bank * Math.max(0, Math.min(1, 1 + off / (bank * G.verge.slope))), z]; };
        // (second round: the town's short weeds on the walking crest only, sparse, so the clay shoulders and the wet mud
        // below them show; verge.mjs)
        for (let t = r() * .002; t < l; t += G.verge.step * (.6 + .8 * r())) { const off = G.verge.crest * (.15 + .85 * r()), [x, y, z] = edgeAt(t, off), rank = patchy(x * 420, z * 420), own = r();
          if (r() > .5 + .45 * rank) continue;
          plants.rice.push(x, y, z, r() * 6.283, G.verge.wide * (.6 + .5 * r()), TOWN.metre * (.035 + .063 * r() + .036 * rank) * (.72 + .48 * r()) / G.verge.grown, p.tint, own, 4.25); }
        if (r() < .12) for (let n = 8 + Math.floor(r() * 10), t0 = r() * l; n > 0; n--) { const [x, y, z] = edgeAt(Math.max(0, Math.min(l, t0 + (r() - .5) * .012)), .0008 + .002 * r()); plants.rice.push(x, y, z, r() * 6.283, G.tuft.wide * .34, G.tuft.tall * (.62 + .25 * r()), p.tint, r(), 5.25); }
        if (!p.dry && e === 0 && r() < .2) for (let t = .003; t < l - .003; t += .0042) { const [x, y, z] = edgeAt(t, -.0003); sheets.push([x, y + .0006, z, Math.atan2(B[0] - A[0], B[1] - A[1]), (r() - .5) * .16]); } // あぜ波: black sheets set along one ridge's foot
      }
      if (!p.dry && p.rise <= PADDY_BASIN.level) { // (a levelled floor: on a slope the paddy's own painted floor stays)
        const F = FLOOR_NEAR, nu = Math.max(3, Math.min(48, Math.round(along / .0032))), nv = Math.max(3, Math.min(48, Math.round(across / .0032))), v0 = mud.pos.length / 3, w0 = water.pos.length / 3, corner = q[Math.floor(r() * 4)];
        for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) { const [x, z] = at(q, a / nu, b / nv), h = patchy(x * 110 + 5, z * 110) * .65 + patchy(x * 260, z * 260 + 3) * .35, dip = Math.exp(-Math.hypot(x - corner[0], z - corner[1]) / .03);
          const up = Math.max(.00008, F.lift + (h - .5) * F.rough * 1.5 - F.dip * dip); mud.pos.push(x, floorAt(x, z, p.low, p.rise, p.sink) + up, z); const k = Math.max(0, Math.min(1, (up - F.level[2]) / .0007)); mud.col.push(k, k, k); }
        for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) { const i0 = v0 + b * (nu + 1) + a; mud.idx.push(i0, i0 + nu + 1, i0 + 1, i0 + 1, i0 + nu + 1, i0 + nu + 2); }
        const base = floorAt(cx, cz, p.low, p.rise, p.sink); for (const c of q) water.pos.push(c[0], base, c[1]); water.at.push(0, 0, along, across, 1, 0, along, across, 1, 1, along, across, 0, 1, along, across); water.idx.push(w0, w0 + 3, w0 + 1, w0 + 1, w0 + 3, w0 + 2);
        if (state === 2 && r() < .45 && Math.min(along, across) > .03) racks.push([cx + (r() - .5) * .01, base + F.lift, cz + (r() - .5) * .01, longU ? Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]) : Math.atan2(q[3][1] - q[0][1], q[3][0] - q[0][0])]);
      }
    }
    const m = new THREE.Matrix4(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), s = new THREE.Vector3();
    for (const kind of ['rice', 'crop']) {
      const list = plants[kind], n = list.length / 9; if (!n) continue;
      const src = kind === 'rice' ? geometry : leafy, g = new THREE.BufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index);
      const im = new THREE.InstancedMesh(g, material, n), own = new Float32Array(n * 3);
      for (let e = 0; e < n; e++) { const o = e * 9; im.setMatrixAt(e, m.compose(pos.set(list[o], list[o + 1], list[o + 2]), quat.setFromAxisAngle(up, list[o + 3]), s.set(list[o + 4], list[o + 5], list[o + 4]))); own.set([list[o + 6], list[o + 7], list[o + 8]], e * 3); }
      g.setAttribute('aRice', new THREE.InstancedBufferAttribute(own, 3)); finish(cell, im, 'near-field-' + kind);
    }
    if (gates.length) {
      const g = new THREE.BufferGeometry(); for (const k in gateGeometry.attributes) g.setAttribute(k, gateGeometry.attributes[k]);
      const im = new THREE.InstancedMesh(g, gateMaterial, gates.length);
      gates.forEach(([x, z, y, a], e) => im.setMatrixAt(e, m.compose(pos.set(x, y, z), quat.setFromAxisAngle(up, Math.PI / 2 - a), s.set(1, 1, 1))));
      im.userData.nearScene = true; finish(cell, im, 'near-field-gates'); cell.fades.push(im); setFade(im, 0);
    }
    if (sheets.length) { const g = new THREE.BufferGeometry(); for (const k in sheetGeometry.attributes) g.setAttribute(k, sheetGeometry.attributes[k]);
      const im = new THREE.InstancedMesh(g, gateMaterial, sheets.length), e3 = new THREE.Euler();
      sheets.forEach(([x, y, z, a, tilt], e) => im.setMatrixAt(e, m.compose(pos.set(x, y, z), quat.setFromEuler(e3.set(0, a, tilt, 'YXZ')), s.set(1, 1, 1))));
      im.userData.nearScene = true; finish(cell, im, 'near-field-sheets'); cell.fades.push(im); setFade(im, 0); }
    if (racks.length) { const g = new THREE.BufferGeometry(); for (const k in rackGeometry.attributes) g.setAttribute(k, rackGeometry.attributes[k]);
      const im = new THREE.InstancedMesh(g, racksMaterial, racks.length);
      racks.forEach(([x, y, z, a], e) => im.setMatrixAt(e, m.compose(pos.set(x, y, z), quat.setFromAxisAngle(up, -a), s.set(1, 1, 1))));
      finish(cell, im, 'near-field-racks'); im.castShadow = true; }
    for (const [name, part, material] of [['near-field-mud', mud, mudMaterial], ['near-field-water', water, waterMaterial]]) { if (!part.idx.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3)); if (part.col) g.setAttribute('color', new THREE.Float32BufferAttribute(part.col, 3)); if (part.at) g.setAttribute('aPaddy', new THREE.Float32BufferAttribute(part.at, 4)); g.setIndex(part.idx); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, material); mesh.name = name; mesh.receiveShadow = true; mesh.userData.tier = 'always'; mesh.userData.shrink = false; g.computeBoundingSphere(); markKind(mesh, 'field'); scene.add(mesh); nameLayer(mesh, 'fields'); cell.meshes.push(mesh); }
    return cell;
  }
  function clear(cell) { for (const mesh of cell.meshes) { mesh.removeFromParent(); mesh.geometry.dispose(); if (cell.fades.includes(mesh)) { [mesh.material].flat().forEach(x => x !== gateMaterial && x.dispose()); mesh.customDepthMaterial?.dispose(); } mesh.dispose?.(); } cell.meshes.length = 0; }
  // close: 0 … 1, how far the close view is in; (tx, tz): where the camera looks. One square a frame, the nearest first.
  function update(close, tx, tz) {
    const far = G.reach[1] + CELL * .72; // (a square's corner is .71 of its side from its middle: every clump within reach has its square)
    if (close > 0) {
      let best = null;
      for (let i = Math.floor((tx - far) / CELL); i <= Math.floor((tx + far) / CELL); i++) for (let j = Math.floor((tz - far) / CELL); j <= Math.floor((tz + far) / CELL); j++) {
        const key = i + ',' + j; if (cells.has(key) || !laid.has(key) || !(ART.model || sceneWeight((i + .5) * CELL, (j + .5) * CELL, CELL * .72))) continue; // (the model: everywhere; else only in a close-up scene, near-scenes.js)
        const d = Math.hypot((i + .5) * CELL - tx, (j + .5) * CELL - tz); if (d < far && (!best || d < best.d)) best = { i, j, d, key };
      }
      if (best) cells.set(best.key, build(best.i, best.j));
    }
    for (const [key, cell] of cells) {
      const d = Math.hypot(cell.x - tx, cell.z - tz);
      if (d > far + CELL || (close <= 0 && d > far)) { clear(cell); cells.delete(key); continue; }
      const k = close * (1 - THREE.MathUtils.smoothstep(d, G.reach[0], G.reach[1] + CELL * .5));
      if (cell.fades.length && k !== cell.k) { cell.k = k; for (const f of cell.fades) setFade(f, k); }
    }
  }
  const report = () => { const meshes = [...cells.values()].flatMap(c => c.meshes), n = {}; meshes.forEach(mesh => { n[mesh.name] = (n[mesh.name] || 0) + (mesh.count ?? 1); });
    return { paddies: count, squares: cells.size, instances: n, triangles: meshes.reduce((sum, mesh) => sum + (mesh.count ?? 1) * (mesh.geometry.index || mesh.geometry.attributes.position).count / 3, 0) }; };
  return { add, update, report };
}
