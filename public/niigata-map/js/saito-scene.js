// 旧齋藤家別邸 and 西大畑 close up, in the map (saito-villa.js, nishiohata.js build it). The rule (user 11-18): the scale
// law has the far and the middle distance; a close-up form comes in only at places built for it, and the change from
// the middle distance should not be seen. So from afar and in the middle distance the place is the map's own model
// (sight-models.js saito_villa), and the houses round it the map's; nearer than SAITO_SCENE.swap this scene takes over
// pixel by pixel where the model gives up its pixels (the dither of fade.js; the same window as sight-near.js, so the
// two forms never overlap and never leave a hole). The model is laid out as this scene is, at the same size and in the
// same colours, so the place, its bulk and its roofs stay where they were.
// Drawn: the pieces (one instanced draw per kind, piece-material.js under uniforms of its own), the ground (lawn, moss,
// gravel, the street, the dune: each surface its own material in the season's colour), the pond's water, the clipped
// azaleas (in flower in spring), and the trees as the map's card trees (near-trees.js: seasons, snow, autumn colour).
// While it shows, the map's own houses inside SAITO_SCENE.hole are not drawn (show-law.js PLACE_HOLES: the place's slot).
// Built the first time the camera comes near. ?saito=off leaves the place as the map's model at every distance.
// The switching between forms is being made one mechanism for all places (exp/tg7-blend); this file only asks
// sight-near.js and fade.js what they already do, so it can be moved onto that mechanism as it is.
import * as THREE from 'three';
import { scene, camera } from './scene.js';
import { SPOTS } from './data.js';
import { NEAR_ENABLED, addNearSpot } from './near-site.js';
import { sightNearWeight, sightFormFades, SIGHT_NEAR_ENABLED } from './sight-near.js';
import { setFade } from './fade.js';
import { CITY_VIEW_UNIFORMS } from './city-view.js';
import { onLand } from './world.js';
import { lonOf, latOf } from './scene.js';
import { PIECE_KINDS, KIND_NAMES, PieceRecorder, bakeHouse, ROLE } from './piece-kit.js';
import { PAL } from './piece-build.js';
import { pieceMaterial, pieceDepthMaterial } from './piece-material.js';
import { ROOF_SNOW, ROOF_SNOW_FULL } from './kit.js';
import { SNOW_LIES, seasonPalette, mixSeasonColour, landWeights } from './season-blend.js';
import { DAY_UNIFORMS } from './daytime.js';
import { uNearLight, KIND_LIGHT } from './near-light.js';
import { sightCardTrees } from './near-trees.js';
import { NEAR_TREE_HOOKS } from './tree-lod.js';
import { SAITO_SCENE, SAITO_ON, toMap, groundAt, sceneGround, surfaceAt, pondD, POND, TREES, SHRUBS, buildVilla } from './saito-villa.js';
import { TREES as DISTRICT_TREES, buildNishiohata } from './nishiohata.js';

const ON = SAITO_ON && NEAR_ENABLED && SIGHT_NEAR_ENABLED;
const BUILD_WITHIN = 7;
// the scene's y = 0 stands this far above the map's land (map units): the map's ground is drawn a little above its own
// top close up (its detail and its painted relief), and the pond's water, a little below the scene's y = 0 plus G, must clear it
const LIFT = .003; // camera to the place (map units): built the first time it comes this near
const U = { uNearEye: { value: new THREE.Vector3(0, 1e5, 0) }, uNearRange: { value: new THREE.Vector2(...SAITO_SCENE.swap) }, uPieceTime: { value: 0 }, uPieceFade: { value: 1 },
  uPieceOn: { value: 0 }, uRoofSnow: ROOF_SNOW, uSnowLies: SNOW_LIES, uLights: DAY_UNIFORMS.uLights, uNearLight };
const MAT = { snowFull: ROOF_SNOW_FULL, foot: KIND_LIGHT.house };
// the ground's surfaces, each in the season's colour (spring, summer, autumn, winter): the map's land colours, a little
// deeper for a garden kept watered; in winter all of it under snow, the street kept clear by its snow-melting pipes
const SURFACES = {
  lawn: ['#8fae5c', '#7b9850', '#a39a62', '#eef1f4'], moss: ['#6b8a45', '#557a3c', '#68763f', '#e4e9ed'],
  gravel: ['#bab4a7', '#aea89b', '#b1aa9c', '#eceff2'], yard: ['#a99b81', '#9c8f76', '#9f8f72', '#e9edf0'],
  asphalt: ['#6d6e6d', '#666766', '#696968', '#5b5e60'], dune: ['#b7b98a', '#b0b483', '#bbb183', '#eef1f4'], bed: ['#4d4a3c', '#4b4a3a', '#4d4a3c', '#55554c']
};
const NAMES = Object.keys(SURFACES);
const tintOf = (hex, ref) => { const a = new THREE.Color(hex), b = new THREE.Color(ref); return [a.r / b.r, a.g / b.g, a.b / b.b]; };
let state = null;
const spot = () => SPOTS.find(s => s.id === SAITO_SCENE.spot);

// (the map mixes every palette when the season changes, seasons.js; these are made later, so they mix their own each frame)
const palettes = [];
function material(colours, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .95, ...o });
  palettes.push([m, seasonPalette(m, colours)]); m.userData.kind = 'saito'; return m;
}
// the ground: a grid over the district in local u, its height and surface from saito-villa.js, cut at the street's far
// kerb; toward the rim of the circle it eases down onto the map's own ground
function ground() {
  const { middle: [mx, mz], reach, edgeZ } = SAITO_SCENE.local, step = .5, x0 = mx - reach, x1 = mx + reach, z0 = mz - reach, z1 = edgeZ;
  const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
  // (where the map has water, the sea's lagoon to the north, there is no ground of the scene: it thins out at the shore)
  const land = (x, z) => { const [mx, mz] = toMap(x, z); return onLand(lonOf(mx), latOf(mz)); };
  const groups = NAMES.map(() => []), wet = new Uint8Array(nx * nz), G = Array.from({ length: nx * nz }, (_, i) => { const x = x0 + (i % nx) * step, z = z0 + Math.floor(i / nx) * step, g = sceneGround(x, z);
    if (g.alpha > 0 && !land(x, z)) { g.alpha = 0; wet[i] = 1; } return g; });
  // the open dune comes down to the shore over a few metres instead of standing at it as a cliff (a two-pass chamfer
  // distance from the water, in u)
  const far = new Float32Array(nx * nz).fill(1e9), D1 = step, D2 = step * Math.SQRT2;
  for (let i = 0; i < nx * nz; i++) if (wet[i]) far[i] = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; let d = far[k];
    if (i) d = Math.min(d, far[k - 1] + D1); if (j) { d = Math.min(d, far[k - nx] + D1); if (i) d = Math.min(d, far[k - nx - 1] + D2); if (i < nx - 1) d = Math.min(d, far[k - nx + 1] + D2); } far[k] = d; }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const k = j * nx + i; let d = far[k];
    if (i < nx - 1) d = Math.min(d, far[k + 1] + D1); if (j < nz - 1) { d = Math.min(d, far[k + nx] + D1); if (i < nx - 1) d = Math.min(d, far[k + nx + 1] + D2); if (i) d = Math.min(d, far[k + nx - 1] + D2); } far[k] = d; }
  for (let k = 0; k < nx * nz; k++) if (far[k] < 6 && surfaceAt(x0 + (k % nx) * step, z0 + Math.floor(k / nx) * step) === 'dune') { const t = far[k] / 6; G[k].y *= t * t * (3 - 2 * t); }
  const noise = (x, z) => .93 + .07 * Math.sin(x * 1.7 + z * .9) * Math.sin(z * 1.3 - x * .4) + .04 * Math.sin(x * 5.1 + z * 4.3);
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const xa = x0 + i * step, za = z0 + j * step;
    if (Math.hypot(xa + step / 2 - mx, za + step / 2 - mz) > reach) continue;
    if (G[j * nx + i].alpha + G[j * nx + i + 1].alpha + G[(j + 1) * nx + i].alpha + G[(j + 1) * nx + i + 1].alpha <= 0) continue;
    for (const tri of [[[0, 0], [0, 1], [1, 0]], [[1, 0], [0, 1], [1, 1]]]) {
      const cx = xa + step * (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cz = za + step * (tri[0][1] + tri[1][1] + tri[2][1]) / 3, g = NAMES.indexOf(surfaceAt(cx, cz));
      for (const [di, dj] of tri) groups[g].push(xa + di * step, za + dj * step, (j + dj) * nx + i + di);
    }
  }
  const pos = [], col = [], geo = new THREE.BufferGeometry(); let start = 0;
  groups.forEach((list, g) => { for (let k = 0; k < list.length; k += 3) { const x = list[k], z = list[k + 1], v = G[list[k + 2]], n = noise(x, z); pos.push(x, v.y, z); col.push(n, n, n * .98, v.alpha); }
    geo.addGroup(start, list.length / 3, g); start += list.length / 3; });
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); geo.computeVertexNormals();
  // (alphaHash: the rim thins out pixel by pixel, nothing to sort)
  const mesh = new THREE.Mesh(geo, NAMES.map(n => material(SURFACES[n], { alphaHash: true }))); mesh.receiveShadow = true; mesh.name = 'saito:ground';
  return mesh;
}
// the pond's water: a sheet at its level, darker toward the middle
function water() {
  const pos = [], col = [], N = 64, R = 12;
  const edge = a => { let lo = .3, hi = 1.6; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (pondD(POND.x + Math.cos(a) * POND.rx * m, POND.z + Math.sin(a) * POND.rz * m) < 1) lo = m; else hi = m; } return lo + .03; };
  const pt = (a, f) => { const e = edge(a) * f; return [POND.x + Math.cos(a) * POND.rx * e, POND.water, POND.z + Math.sin(a) * POND.rz * e]; };
  for (let i = 0; i < N; i++) for (let k = 0; k < R; k++) {
    const a0 = i / N * 6.283, a1 = (i + 1) / N * 6.283, f0 = k / R, f1 = (k + 1) / R;
    for (const [a, f] of [[a0, f0], [a1, f1], [a1, f0], [a0, f0], [a0, f1], [a1, f1]]) { pos.push(...pt(a, f)); const t = .78 + .22 * f; col.push(t, t, t); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = material(['#34534c', '#2f4c44', '#3a5149', '#6f8186'], { roughness: .55, envMapIntensity: .12 }); // (the sky's reflection kept faint: a garden pond in shade reads dark)
  const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; mesh.name = 'saito:water'; return mesh;
}
// the clipped azaleas: soft mounds, green, deep pink when they flower (late spring), dull red-green in autumn, white under snow
function azaleas() {
  const base = new THREE.IcosahedronGeometry(1, 2), pos = [], col = [], p = new THREE.Vector3(), r = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (const { x, z, s } of SHRUBS) for (let k = 0; k < 3; k++) {
    const ox = x + (r() - .5) * s * .8, oz = z + (r() - .5) * s * .8, rr = s * (.55 + r() * .3), y = groundAt(ox, oz), t = .85 + r() * .25;
    for (let i = 0; i < base.attributes.position.count; i++) { p.fromBufferAttribute(base.attributes.position, i); pos.push(ox + p.x * rr, y + Math.max(-.1, p.y) * rr * .62, oz + p.z * rr * .9);
      const up = .82 + .18 * Math.max(0, p.y); col.push(t * up, t * up, t * up); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material(['#c9467e', '#4f7a3e', '#7a6436', '#e3e9ec'], { roughness: .9, flatShading: true })); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'saito:azaleas';
  return mesh;
}
// the pieces, placed by the scene's frame, one instanced mesh per kind
function pieces(origin) {
  const P = new PieceRecorder(); buildVilla(P); buildNishiohata(P);
  const template = P.finish(), k = SAITO_SCENE.metre / .01;
  const matrix = new THREE.Matrix4().compose(origin, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), SAITO_SCENE.turn), new THREE.Vector3(k, k, k));
  // (the boards and the timber darker than the map's ordinary houses: the photographs' dark brown of old Niigata houses)
  const tint = { [ROLE.boards]: tintOf('#5d4532', PAL.cedar), [ROLE.timber]: tintOf('#3d2c20', PAL.timber) };
  const baked = bakeHouse(template, matrix, tint, [origin.x, origin.y, origin.z], SAITO_SCENE.metre, 3), meshes = [];
  const [cx, cz] = SAITO_SCENE.center;
  for (const kind of KIND_NAMES) {
    const parts = (baked[kind] || []).filter(g => g?.n); if (!parts.length) continue;
    const n = parts.reduce((s, g) => s + g.n, 0), base = PIECE_KINDS[kind].make(), g = new THREE.BufferGeometry();
    for (const a in base.attributes) g.setAttribute(a, base.attributes[a]);
    const m = new Float32Array(n * 16), c = new Float32Array(n * 3), pw = new Float32Array(n * 4), pm = new Float32Array(n * 4), house = new Float32Array(n * 4);
    let o = 0; for (const p of parts) { m.set(p.m, o * 16); c.set(p.c, o * 3); pw.set(p.pw, o * 4); pm.set(p.pm, o * 4); house.set(p.house, o * 4); o += p.n; }
    for (let i = 0; i < n; i++) pm[i * 4 + 3] = 0; // (every piece in both tiers' pixels: the scene has one tier)
    g.setAttribute('aPw', new THREE.InstancedBufferAttribute(pw, 4)); g.setAttribute('aPm', new THREE.InstancedBufferAttribute(pm, 4));
    g.setAttribute('aHouse', new THREE.InstancedBufferAttribute(house, 4)); g.setAttribute('aShow', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    const im = new THREE.InstancedMesh(g, pieceMaterial(kind, U, MAT, 'saito'), n);
    im.instanceMatrix = new THREE.InstancedBufferAttribute(m, 16); im.instanceColor = new THREE.InstancedBufferAttribute(c, 3);
    im.castShadow = !!PIECE_KINDS[kind].proxy; im.receiveShadow = !PIECE_KINDS[kind].proxy;
    if (im.castShadow) im.customDepthMaterial = pieceDepthMaterial(kind, U, MAT, 'saito');
    im.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, origin.y + .02, cz), SAITO_SCENE.radius + .05); im.frustumCulled = true;
    im.name = 'saito:' + kind; im.userData.kind = 'house'; im.userData.pieces = true; im.matrixAutoUpdate = false; im.updateMatrixWorld(true);
    scene.add(im); meshes.push(im);
  }
  return { meshes, count: template.pieces };
}
function build(s) {
  const t0 = performance.now(), origin = new THREE.Vector3(s.model.position.x, s.ground + LIFT, s.model.position.z); // (the place's model stands on SAITO_SCENE.anchor)
  const root = new THREE.Group(); root.name = 'saito'; root.position.copy(origin); root.rotation.y = SAITO_SCENE.turn; root.scale.setScalar(SAITO_SCENE.metre);
  root.add(ground(), water(), azaleas()); scene.add(root); root.updateMatrixWorld(true);
  root.traverse(o => { o.userData.sceneOwn = true; }); setFade(root, 0);
  // (the place's model is not cleared away under the scene either: it gives up its pixels by itself, sight-near.js)
  s.model.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) { m.defines = { ...m.defines, SCENE_OWN: '' }; m.needsUpdate = true; } });
  // the trees: the map's card trees, each where the list puts it, as tall as it says, on the ground there
  const cards = [...TREES, ...DISTRICT_TREES].filter(t => { const [x, z] = toMap(t.x, t.z); return onLand(lonOf(x), latOf(z)); }).map((t, i) => ({ p: new THREE.Vector3(t.x, sceneGround(t.x, t.z).y, t.z), h: t.h, file: t.file, tone: (i * .618 + .13) % 1,
    band: t.file === 'tree_plateau' ? .82 + .18 * ((i * .37) % 1) : .45 })); // (the maples at the autumn ramp's red end: 紅葉)
  sightCardTrees(root, cards); for (const c of cards) c.tone += 100; // (100 more: not cleared away with the map's own trees; every use of a tree's tone repeats every 1/10)
  const made = pieces(origin);
  return { root, ...made, ms: Math.round(performance.now() - t0), close: -1 };
}
if (ON) addNearSpot(...SAITO_SCENE.anchor); // (the camera may come down to the close-up houses' distance here: near-site.js)

// each frame, after the places have moved (spotmodels.js animateSpots)
export function updateSaitoScene() {
  if (!ON) return;
  const s = spot(); if (!s?.model) return;
  const d = camera.position.distanceTo(s.model.position);
  if (!state && d < BUILD_WITHIN) state = build(s);
  if (!state) return;
  const drawn = s._drawn ?? 1, [close] = sightFormFades(sightNearWeight(d)), v = close * drawn;
  U.uNearEye.value.copy(camera.position); U.uPieceOn.value = drawn;
  for (const [m, colours] of palettes) mixSeasonColour(m.color, colours, landWeights);
  const shown = v > 0; for (const m of state.meshes) m.visible = shown;
  if (v !== state.close) { const was = state.close; setFade(state.root, v); state.close = v; if (was <= 0 && v > 0) NEAR_TREE_HOOKS.updated?.(camera); } // (the card trees are laid when the camera moves: lay them now)
  // while it shows, the map's own houses, trees, grass and street things are not drawn where it stands, on its side of its edge
  const i = SPOTS.indexOf(s), holes = CITY_VIEW_UNIFORMS.uPlaceHoles.value;
  if (v >= 1 && i * 3 + 2 < holes.length) holes[i * 3 + 2] = 0; // (once the scene is all there its clear, cut at its edge, takes the place of the model's hole)
  // … nor the map's trees, grass, stones and street things that stand on the map's ground there (city-view.js uSceneClear)
  const clear = CITY_VIEW_UNIFORMS.uSceneClear.value;
  clear[0] = SAITO_SCENE.hole.center[0]; clear[1] = SAITO_SCENE.hole.center[1]; clear[2] = shown ? SAITO_SCENE.hole.radius : 0; clear[3] = 0;
  const edge = CITY_VIEW_UNIFORMS.uSceneEdge.value, { point, normal } = SAITO_SCENE.edge; edge[0] = normal[0]; edge[1] = normal[1]; edge[2] = point[0] * normal[0] + point[1] * normal[1];
}
export const saitoReport = () => state ? { built: true, ms: state.ms, pieces: state.count, close: state.close, meshes: state.meshes.length } : { built: false, on: ON };
