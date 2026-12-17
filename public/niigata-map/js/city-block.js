import { signNodes } from './near-nature-nodes.js';
// 古町 close-up scene, part 2: in the map. The plan (furumachi.js) is laid piece by piece (city-pieces.js) and drawn
// with the piece-built houses' materials (piece-material.js), one instanced draw per kind of piece for the whole scene.
// Each building changes form with the map house that stands for it from afar (furumachi.js groups; houses.js draws
// those with the plain form's half of fade.js NEAR_SWAP): both are measured at that house's foot, so the street comes
// in pixel by pixel as the camera comes within NEAR.swap of each house, and the two never overlap. The street's own
// pieces (ground, kerbs, poles, signals) change by squares, each by its own distance.
// Built once, the first time the camera comes near; never rebuilt. ?furumachi=off: the map as it was.
// What the switching mechanism (exp/tg7-blend) needs is FURUMACHI_SCENE (furumachi.js): id, centre, radius.
import * as THREE from 'three';
import { scene, camera, SURF } from './scene.js';
import { NEAR_ENABLED, addNearSpot } from './near-site.js';
import { heightAtXZ } from './relief.js';
import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { roofTone } from './houses.js';
import { DAY_UNIFORMS } from './daytime.js';
import { NEAR_SWAP } from './fade.js';
import { PIECES_ENABLED, PIECE_UNIFORMS, PIECE_MATERIAL_OPTIONS } from './piece-houses.js';
import { PIECE_KINDS, KIND_NAMES, bakeHouse, rng, vary, ROLE } from './piece-kit.js';
import { ROLE_REF } from './piece-build.js';
import { pieceMaterial, pieceDepthMaterial } from './piece-material.js';
import { FURUMACHI_ON as FURUMACHI_QUERY, FURUMACHI_SCENE, furumachiPlan, furumachiHouses, toMap, toLocal, METRE, TURN, STREET, ROADS, roadGap, kerbGap } from './furumachi.js';
import { CityRecorder, SquareRecorder, Signs, LOT_RULES, sub, lot, paintRect, vending, car, pole, wire, signal, snowArrow, postBox, busStop, guardPipe, bike } from './city-pieces.js';

export const FURUMACHI_ON = NEAR_ENABLED && PIECES_ENABLED && FURUMACHI_QUERY;
export { FURUMACHI_SCENE };
const BUILD_WITHIN = 7; // the camera this near the scene's middle (map units): lay it

let built = null;
const groundY = () => SURF + heightAtXZ(...FURUMACHI_SCENE.center) + STREET.ground;
// the houses of the middle distance (city.js asks), and the places where the camera may come down close (near-site.js)
export function furumachiMapHouses() { if (!FURUMACHI_ON) return []; return furumachiHouses(HOUSE_FOOTPRINTS, heightAtXZ(...FURUMACHI_SCENE.center)); }
let spotted = false;
function spots() { spotted = true; for (const it of furumachiMapHouses()) addNearSpot(it.x, it.z); }

// ---------- the street's own pieces, in the street's frame (x along 古町通, z across, y up from the scene's ground) ----------
// The roads are this scene's own (the map's give way to them close up: roads.js, near-scenes.js ownRoads): 柾谷小路 and
// 西堀通 four lanes on the map road's own centre line and width, footways beyond; 古町通 a single lane between arcades;
// back lanes behind the shops. Footway, road and the shops' floors meet on one ground, the map road's deck.
function layStreet(P, S) {
  const r = rng(20261119), { RW, lane, ground } = STREET, plan = furumachiPlan(), R = plan.extent.radius, [cx, cz] = plan.extent.centre;
  const deckDrop = -ground / METRE; // (the scene's ground stands on the map road's deck; at its edge it ramps down to the map's)
  const ramp = (x, z) => deckDrop * Math.min(1, Math.max(0, (Math.hypot(x - cx, z - cz) - (R - 5)) / 5));
  const hw = ROADS[0].half, walk = ROADS[0].walk;
  const zone = (x, z) => {
    const g = roadGap(x, z);
    if (g < 0) return 'road';                                                   // 柾谷小路, 西堀通
    if (g < walk) return 'walk';                                                // their footways
    if (Math.abs(z) < RW) return 'asphalt';                                     // 古町通
    if (Math.abs(z - plan.laneZ) < lane || (x > 0 && Math.abs(z - plan.backZ) < lane)) return 'lane';
    return 'lot';
  };
  // the ground: slabs a metre and a half square, each its own tone, in the city ground's light colours (the map's road
  // asphalt, roads.js ROAD_NEAR, so the road runs on out of the scene in one tone); over the last metres to the edge they
  // tilt down to the map's ground
  const cell = 1.5;
  for (let x = cx - R; x < cx + R; x += cell) for (let z = cz - R; z < cz + R; z += cell) {
    const mx = x + cell / 2, mz = z + cell / 2, rd = Math.hypot(mx - cx, mz - cz); if (rd > R) continue;
    const k = zone(mx, mz), y = ramp(mx, mz), edge = rd > R - 5, tilt = edge ? Math.atan2(-deckDrop, 5) : 0, yaw = Math.atan2(mx - cx, mz - cz), long = edge ? cell / Math.cos(tilt) + .3 : cell + .01;
    const slab = (stuff, dy, h, col) => P.put(stuff, null, [mx, y + dy, mz], [cell + .01, h, long], col, [tilt, edge ? yaw : 0, 0]);
    if (k === 'road') slab('asphalt', -.05, .1, vary(r() < .1 ? '#86847e' : '#94928b', r, .04, .02));
    else if (k === 'asphalt' || k === 'lane') slab('asphalt', -.05, .1, vary(r() < .12 ? '#7d7b76' : '#8c8a84', r, .05, .02));
    else if (k === 'walk' && !edge) { const t = 3; for (let i = 0; i < t; i++) for (let j = 0; j < t; j++) P.put('paver', null, [x + (i + .5) * cell / t, y + .05, z + (j + .5) * cell / t], [cell / t - .01, .2, cell / t - .01], vary(r() < .18 ? '#c9bba2' : '#bdb9b0', r, .06, .03)); }
    else slab('concrete', -.03, .1, vary(r() < .3 ? '#c3bdb0' : '#cdc8bb', r, .04, .02));
  }
  // the roads' lines: lane dashes, the centre line, edge lines, kerbs along the footways
  const inScene = (x, z, m = 4) => Math.hypot(x - cx, z - cz) < R - m;
  for (const road of ROADS) for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, yaw = Math.atan2(tx, tz);
    const at = (t, off) => [a[0] + tx * t - tz * off, a[1] + tz * t + tx * off];
    for (let t = .3; t < L; t += .6) for (const s of [-1, 1]) { const [x, z] = at(t, s * (hw + .08)); if (!inScene(x, z) || zone(x, z) === 'road' && roadGap(x, z) < -.5) continue;
      if (roadGap(x, z) > -.3 && roadGap(x, z) < .4) P.put('curb', null, [x, .07, z], [.16, .2, .59], vary('#9a978f', r, .07), [0, yaw, 0]); }
    for (let t = 0; t < L; t += 4) { for (const off of [-3, 3]) { const [x, z] = at(t, off); if (inScene(x, z) && roadGap(x, z) < -1 && Math.abs(z) > RW + 4) P.put('paint', null, [x, .005, z], [.12, .01, 2.2], vary('#e4e1d6', r, .06), [0, yaw, 0]); } }
    for (let t = 0; t < L; t += .7) { for (const off of [-.12, .12, -hw + .35, hw - .35]) { const [x, z] = at(t, off); if (inScene(x, z) && roadGap(x, z) < -.2 && Math.abs(z) > RW + 4 && !(Math.abs(off) < 1 && roadGap(x, z) < -5 && Math.abs(z) < 1)) P.put('paint', null, [x, .005, z], [Math.abs(off) < 1 ? .1 : .14, .01, .66], Math.abs(off) < 1 ? vary('#e2b23c', r, .06) : vary('#eeebe0', r, .04), [0, yaw, 0]); } }
  }
  // 古町通: kerbs and gutters, 消雪パイプ down the middle, rust where its water runs, a manhole now and then
  const open = x => kerbGap(x, -RW) > 0 && kerbGap(x, RW) > 0 && inScene(x, 0, 5);
  for (let x = cx - R; x < cx + R; x += .6) if (open(x)) for (const s of [-1, 1]) {
    P.put('curb', null, [x + .3, .06, s * (RW + .05)], [.59, .16, .16], vary('#9a978f', r, .07));
    P.put('paver', null, [x + .3, .002, s * (RW - .3)], [.59, .02, .44], vary('#8f8d86', r, .06));
  }
  for (let x = cx - R; x < cx + R; x += 1.25) if (open(x)) { P.put('mround', null, [x, .02, 0], [.11, .02, .11], vary('#5f4a3a', r, .1)); if (r() < .5) P.put('paint', null, [x + .6, .012, r.range(-.3, .3)], [1.0, .01, r.range(.6, 1.4)], vary('#8a6a52', r, .1).lerp(new THREE.Color('#8c8a84'), r.range(.45, .75))); }
  for (const x of [-34, -24, 18, 27]) if (open(x)) { P.put('mround', null, [x, .02, 1.2], [.66, .02, .66], vary('#4b4743', r, .06)); P.put('mround', null, [x, .03, 1.2], [.5, .015, .5], vary('#5c554c', r, .06)); }
  // the crossing of 古町通 and 柾谷小路: zebras on either side of 古町通, stop lines, signals at the four corners
  const [ma, mb] = [ROADS[0].points[0], ROADS[0].points[2]], ml = Math.hypot(mb[0] - ma[0], mb[1] - ma[1]), u = [(mb[0] - ma[0]) / ml, (mb[1] - ma[1]) / ml], n = [u[1], -u[0]];
  const along = (s, t) => [u[0] * s + n[0] * t, u[1] * s + n[1] * t], yawU = Math.atan2(u[0], u[1]);
  for (const sgn of [-1, 1]) for (let t = -hw + .5; t < hw - .4; t += .9) { // (古町通's two footways carried across 柾谷小路)
    const [x, z] = along(sgn * 3.8, t); P.put('paint', null, [x, .006, z], [.45, .01, 3.0], vary('#e4e1d6', r, .06), [0, yawU, 0]); }
  for (const sgn of [-1, 1]) { const [x, z] = along(sgn * 6, -sgn * hw / 2); P.put('paint', null, [x, .006, z], [hw - .4, .01, .4], vary('#e4e1d6', r, .06), [0, yawU + Math.PI / 2, 0]); } // 停止線
  for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
    const [x, z] = along(0, s1 * (hw + .9)), px = x + s2 * (RW + 1.0), arm = Math.atan2(-s1 * n[0], -s1 * n[1]), face = Math.atan2(-s2 * u[0], -s2 * u[1]);
    signal(P, r, sub(lot(px, z), 0, .15, 0), arm, face + Math.PI, 2);
  }
  // tall street lamps on 柾谷小路's footways, a bus stop, a post box, a guard pipe
  for (const t of [-22, -10, 12, 26]) for (const s of [-1, 1]) { const [x, z] = along(t, s * (hw + 1.2)); if (!inScene(x, z) || Math.abs(x) < RW + 3) continue; const B = sub(lot(x, z), 0, .15, 0, Math.atan2(-s * n[0], -s * n[1]));
    P.put('mround', B, [0, 4.5, 0], [.18, 9, .18], '#5d6466'); P.put('mround', B, [0, 8.9, .9], [.09, .09, 1.8], '#5d6466'); P.put('metal', B, [0, 8.85, 1.8], [.4, .14, .8], '#d0d0c8'); P.put('lamp', B, [0, 8.77, 1.8], [.28, .03, .6], '#fff3d0'); }
  { const [x, z] = along(20, hw + 1.6); if (inScene(x, z)) busStop(P, S, sub(lot(x, z), 0, .15, 0, Math.atan2(-n[0], -n[1])), r, '古町'); }
  { const [x, z] = along(-16, -hw - 1.4); if (inScene(x, z)) postBox(P, sub(lot(x, z), 0, .15, 0, Math.atan2(n[0], n[1])), r); }
  for (const s of [-1, 1]) { const a = along(8, s * (hw + .4)), b = along(18, s * (hw + .4)); if (inScene(...a) && inScene(...b)) guardPipe(P, r, ...a, ...b, .15); }
  // the street gates of 古町通 at the crossing: a steel frame over the street and its name
  for (const sgn of [-1, 1]) { let x = sgn * 6; while (kerbGap(x, 0) < .5 && Math.abs(x) < 30) x += sgn * .5; x += sgn * 1.2; const B = lot(x, 0, 0);
    for (const s of [-1, 1]) P.put('steel', B, [0, 2.8, s * (RW + .2)], [.22, 5.6, .22], '#5d6a6c');
    P.put('steel', B, [0, 5.5, 0], [.3, .25, 2 * RW + .7], '#5d6a6c'); P.put('metal', B, [0, 4.95, 0], [.16, .85, 3.4], '#efe9da');
    for (const s of [-1, 1]) S.add(sub(B, s * .09, 4.95, 0, s * Math.PI / 2), [0, 0, 0], 3.2, .7, '古町通', { bg: '#efe9da', fg: '#6b2f33', age: .2, size: .74 }); }
  // the back lanes: poles and their wires, snow poles
  const poles = []; for (let x = -40; x < 0; x += 12) { const z = plan.laneZ - lane - .3; if (!inScene(x, z, 6) || kerbGap(x, z) < 1) continue; poles.push(pole(P, r, sub(lot(x, z), 0, 0, 0, Math.PI / 2), { light: poles.length % 2 === 0, tr: poles.length === 1 })); }
  for (let i = 1; i < poles.length; i++) poles[i - 1].forEach((p, k) => wire(P, p, poles[i][k], .5, k === 3 ? .02 : .011));
  for (const x of [-30, -12]) if (inScene(x, plan.laneZ)) snowArrow(P, lot(x, plan.laneZ + lane + .2), 1);
  // things on 古町通
  vending(P, S, sub(lot(-36, 3.5), 0, .13, 0, -Math.PI / 2), r, { trim: '#3d6a8c' }); vending(P, S, sub(lot(-36, 2.5), 0, .13, 0, -Math.PI / 2), r, { col: '#d9d2c2', trim: '#8a3a30', text: 'あったか〜い' });
  car(P, sub(lot(-28, -.9), 0, .02, 0, Math.PI / 2), r, { type: 'truck', col: '#e6e5df' }); // a delivery in the morning
  for (let k = 0; k < 6; k++) bike(P, sub(lot(-31 + k * .55, -3.4), 0, .13, 0, .1 + r.jit(.15)), r);
}

// ---------- drawing ----------
// The piece-built houses' material of a kind, without the places' holes (show-law.js PLACE_HOLES): a place's model drawn
// larger than life hides the ordinary houses round it, but this scene is laid to stand beside its neighbours' scenes
// (旧齋藤家別邸's model, drawn large, would otherwise take most of the street away). Same program, own uniforms.
const NO_HOLES = { value: new Float32Array(PIECE_UNIFORMS.uPlaceHoles.value.length) };
function ownMaterial(source) {
  const m = source.clone(), compile = source.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { compile(sh, r); sh.uniforms.uPlaceHoles = NO_HOLES; };
  m.customProgramCacheKey = source.customProgramCacheKey; m.userData = { ...source.userData }; return m;
}
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _s = new THREE.Matrix4();
function signMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: .6, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  m.onBeforeCompile = sh => {
    signNodes(sh);
    Object.assign(sh.uniforms, { uNearEye: NEAR_SWAP.uNearEye, uNearRange: NEAR_SWAP.uNearRange, uLights: DAY_UNIFORMS.uLights });
    sh.vertexShader = 'attribute vec4 aHouse; uniform vec3 uNearEye; uniform vec2 uNearRange; varying float vSignVis;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vSignVis = smoothstep(.3, .7, 1. - smoothstep(uNearRange.x, uNearRange.y, distance(aHouse.xyz, uNearEye)));');
    sh.fragmentShader = 'uniform float uLights; varying float vSignVis;\n' + sh.fragmentShader.replace('void main() {', `void main() {
  float signCov = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (signCov >= vSignVis) discard;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= .55 * uLights;');
  };
  m.customProgramCacheKey = () => 'furumachi-signs'; m.userData.kind = 'house';
  return m;
}
function build() {
  const plan = furumachiPlan(), y = groundY(), houses = furumachiMapHouses(), byGroup = new Map(houses.map(h => [h.group, h])), S = new Signs(rng(99));
  const parts = [], tones = {};
  // each building in its lot frame, placed by its lot, its roof in its map house's colour
  for (const l of plan.lots) {
    const P = new CityRecorder(), h = byGroup.get(l.group), [x, z] = toMap(l.x, l.z);
    LOT_RULES[l.fn](P, S, new THREE.Matrix4(), { W: l.W, D: l.D, ...l.o }, l.seed);
    const tone = roofTone(h, h.roof), ref = new THREE.Color(ROLE_REF[ROLE.roof]), tint = { [ROLE.roof]: [tone.r / ref.r, tone.g / ref.g, tone.b / ref.b] }; tones[l.group] = tone.getHexString();
    const matrix = _m.makeTranslation(x, y, z).multiply(_r.makeRotationY(TURN + l.ry)), foot = [h.x, y, h.z, METRE];
    parts.push(bakeHouse(P.finish(METRE), matrix, tint, foot, METRE, 1));
    S.end(matrix.clone().multiply(_s.makeScale(METRE, METRE, METRE)), foot);
  }
  // the street, square by square
  const Q = new SquareRecorder(12); layStreet(Q, S);
  const [ox, oz] = toMap(0, 0), street = _m.makeTranslation(ox, y, oz).multiply(_r.makeRotationY(TURN)).clone();
  for (const sq of Q.squares.values()) { const [fx, fz] = toMap(sq.x, sq.z); parts.push(bakeHouse(sq.P.finish(METRE), street, {}, [fx, y, fz, METRE], METRE, 1)); }
  S.end(street.clone().multiply(_s.makeScale(METRE, METRE, METRE)), [ox, y, oz, METRE]);
  // one instanced mesh per kind
  const meshes = [], c = FURUMACHI_SCENE.center;
  let pieces = 0;
  for (const kind of KIND_NAMES) {
    const got = parts.map(b => b[kind]?.[0]).filter(g => g?.n); if (!got.length) continue;
    const n = got.reduce((a, g) => a + g.n, 0), base = PIECE_KINDS[kind].make(), g = new THREE.BufferGeometry();
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    const join = key => { const a = new Float32Array(got.reduce((s, q) => s + q[key].length, 0)); let o = 0; for (const q of got) { a.set(q[key], o); o += q[key].length; } return a; };
    g.setAttribute('aPw', new THREE.InstancedBufferAttribute(join('pw'), 4)); g.setAttribute('aPm', new THREE.InstancedBufferAttribute(join('pm'), 4));
    g.setAttribute('aHouse', new THREE.InstancedBufferAttribute(join('house'), 4)); g.setAttribute('aShow', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    const im = new THREE.InstancedMesh(g, ownMaterial(pieceMaterial(kind, PIECE_UNIFORMS, PIECE_MATERIAL_OPTIONS)), n);
    im.instanceMatrix.array.set(join('m')); im.instanceColor = new THREE.InstancedBufferAttribute(join('c'), 3);
    im.castShadow = !!PIECE_KINDS[kind].proxy; im.receiveShadow = !PIECE_KINDS[kind].proxy;
    if (im.castShadow) im.customDepthMaterial = ownMaterial(pieceDepthMaterial(kind, PIECE_UNIFORMS, PIECE_MATERIAL_OPTIONS));
    im.boundingSphere = new THREE.Sphere(new THREE.Vector3(c[0], y + .03, c[1]), FURUMACHI_SCENE.radius + .02); im.frustumCulled = true;
    im.name = 'furumachi:' + kind; im.userData.kind = 'house'; im.userData.pieces = true; im.matrixAutoUpdate = false;
    scene.add(im); meshes.push(im); pieces += n;
  }
  const signs = new THREE.Mesh(S.geometry(), signMaterial(Object.assign(new THREE.CanvasTexture(S.cv), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 })));
  signs.name = 'furumachi:signs'; signs.receiveShadow = true; signs.frustumCulled = false; signs.userData.kind = 'house'; scene.add(signs); meshes.push(signs);
  return { meshes, pieces, signs: S.count, lots: plan.lots.length, squares: Q.squares.size, tones };
}
export function updateFurumachi() {
  if (!FURUMACHI_ON || built) return;
  if (!spotted) spots();
  const c = FURUMACHI_SCENE.center; if (Math.hypot(camera.position.x - c[0], camera.position.z - c[1]) > BUILD_WITHIN) return;
  const t0 = performance.now(); built = build(); built.ms = Math.round(performance.now() - t0);
  console.info('furumachi: built', JSON.stringify({ ...built, meshes: built.meshes.length }));
}
export const furumachiReport = () => built ? { pieces: built.pieces, signs: built.signs, lots: built.lots, squares: built.squares, ms: built.ms, tones: built.tones } : { built: false, on: FURUMACHI_ON };
export { toLocal };
