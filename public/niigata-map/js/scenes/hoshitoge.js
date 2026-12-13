// The Hoshitoge rice terraces (星峠の棚田) as a scene the picture changes over to (scene-switch.js): a hillside of
// stepped paddies, a farmhouse on a levelled yard, an irrigation pond in the gully, a farm track, trees on the ridge.
// The buildings and vegetation come from the asset library; ?farm=pieces and ?flora=old independently restore
// the original construction. Ground, water, bund flowers, stones and the yard's small things remain this scene's.
// Built in metres, y up. It is the model art's first close view made after the Tiny Glade replica study
// (docs/art-baseline): what is taken from there is method, not content —
//   · grass stands blade by blade but is lit by the ground's normal, so a bank reads as one soft surface;
//   · colour varies by a broad tint over the land times a small per-plant tint, not by changing species;
//   · every plant bends by its height squared under one travelling wind; small moving things are many and small;
//   · materials are dark and quiet, and the warmth is the light's (art.js MODEL_LIGHT, MINI).
// The layout is made up: it has the place's character (contour-following paddies of unequal width, earth banks), not
// its survey. Lights, sky, fog, shadows and the tone curve are the map's own (scene-switch.js).
import * as THREE from 'three';
import { SceneResources, breather } from './scene-resources.js';
import { PIECE_KINDS, KIND_NAMES, bakeHouse } from '../piece-kit.js';
import { pieceMaterial, pieceDepthMaterial } from '../piece-material.js';
import { pieceTemplate } from '../piece-types.js';
import { groundTemplate } from '../piece-ground.js';
import { indexTownPiece } from './town-geometry.js';
import { buildTreeSet, TREE_U } from '../../app/pilots/piecewise/trees.js';
import { buildAsset, makeContext } from '../assets/index.js';
import { buildFlora, paddyPigment } from './hoshitoge-flora.js';

export const HOSHITOGE_SCENE = Object.freeze({ id: 'hoshi', name: '星峠梯田', lonlat: [138.52952, 37.12424], radius: 130, enter: 1.4, exit: 1.75 });
const R = 168, STEP = 1.8, SIZE = 460, SEG = 470;
const YARD = { x: 34, z: -4, r: 15 }, POND = { x: -40, z: 36, r: 10.5 };
const TRACK = [[-150, 128], [-96, 96], [-58, 74], [-16, 62], [14, 40], [22, 14], [34, 4], [52, -22], [44, -58], [10, -84], [-18, -122], [-10, -170]];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u) * (1 - v) + (hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u) * v; }
const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1 + 9.2, y * 2.1 + 3.7) * .3 + vnoise(x * 4.3 + 1.7, y * 4.3 + 8.1) * .15;
function rng(seed) { let s = seed >>> 0; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; r.range = (a, b) => a + (b - a) * r(); return r; }
function trackDistance(x, z) { let d = Infinity;
  for (let i = 0; i < TRACK.length - 1; i++) { const [ax, az] = TRACK[i], [bx, bz] = TRACK[i + 1], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); }
  return d; }

// the hillside before it is stepped: it rises to the north (−z), with a gully down the west side and broad swells
function slope(x, z) {
  const swell = (fbm(x * .011 + 3.1, z * .011 + 7.7) - .5) * 17 + (fbm(x * .034 + 1.3, z * .034 + 5.1) - .5) * 3.2;
  const gully = -5.5 * Math.exp(-(((x + 44 + z * .18) / 26) ** 2));
  return Math.max(.4, (92 - z) * .118 + swell + gully + 6);
}
const yardHeight = Math.round(slope(YARD.x, YARD.z) / STEP) * STEP + .12, pondLevel = Math.floor(slope(POND.x, POND.z) / STEP) * STEP;
// What the ground is at a point: its height and what grows there.
// kind: 0 paddy floor · 1 the bund's crest · 2 the bank below it · 3 meadow · 4 track · 5 yard · 6 pond bed
export function siteAt(x, z) {
  const b = slope(x, z), t = b / STEP, level = Math.floor(t), f = t - level, r = Math.hypot(x, z);
  let h = STEP * (level + sstep(.86, .99, f)) + .2 * sstep(.68, .75, f) * (1 - sstep(.84, .9, f)), kind = f < .7 ? 0 : f < .86 ? 1 : 2;
  const wild = sstep(R - 14, R + 6, r + (fbm(x * .03, z * .03) - .5) * 30); // beyond the terraces: rough meadow and wood
  if (wild > 0) { h = THREE.MathUtils.lerp(h, b, wild); if (wild > .5) kind = 3; }
  const dy = Math.hypot(x - YARD.x, z - YARD.z) + (vnoise(x * .2, z * .2) - .5) * 3, yard = 1 - sstep(YARD.r - 3.5, YARD.r + 1.5, dy);
  if (yard > 0) { h = THREE.MathUtils.lerp(h, yardHeight, yard); kind = yard > .5 ? 5 : kind === 0 ? 2 : kind; }
  const dt = trackDistance(x, z), track = 1 - sstep(1.5, 4.2, dt);
  if (track > 0 && yard < .6) { h = THREE.MathUtils.lerp(h, b + .05, track); kind = dt < 1.55 ? 4 : kind === 0 ? 2 : kind; }
  const dp = Math.hypot(x - POND.x, (z - POND.z) * 1.25) + (vnoise(x * .16 + 4, z * .16) - .5) * 4.5, pond = 1 - sstep(POND.r - 3, POND.r + 2.5, dp);
  if (pond > 0) { h = THREE.MathUtils.lerp(h, pondLevel - 1.25 * sstep(.3, 1, pond), pond); kind = pond > .45 ? 6 : kind === 0 ? 2 : kind; }
  const edge = 1 - sstep(R + 20, SIZE / 2 - 8, r); // out to the map's own ground at 0
  return { h: h * edge, kind, level, f, wild, r, road:dt };
}
export const heightAt = (x, z) => siteAt(x, z).h;

// colours per season [spring, summer, autumn, winter]
const C = list => list.map(h => new THREE.Color(h));
const LOOK = {
  floor: C(['#4f4a38', '#465a28', '#7d6c3a', '#e6eaee']), crest: C(['#8aa04c', '#a6b454', '#978f48', '#eef1f4']), bank: C(['#6f8540', '#4a6a2e', '#7c7038', '#e2e6ea']),
  bankEarth: C(['#6e5a40', '#665238', '#6a553a', '#cfd2d2']), meadow: C(['#7c9446', '#6d8c3a', '#8a8040', '#ecf0f3']), track: C(['#a08460', '#c59a66', '#9c8058', '#d6d4ce']),
  yard: C(['#9a8a66', '#b89c6a', '#94825c', '#e4e6e6']), bed: C(['#3d4032', '#383c2c', '#413c2e', '#58606a']),
  rice: C(['#8fb04a', '#74a83a', '#d2a63a', '#ffffff']), riceTip: C(['#b6cf62', '#c4dc58', '#ecc85a', '#ffffff']),
  grass: C(['#86a548', '#6f9a3a', '#9a9044', '#f0f3f5']), grassTip: C(['#b3c96a', '#cdd66a', '#c4b060', '#ffffff']),
  bloom: C(['#f1d34a', '#7c5fc4', '#cf3a2e', '#ffffff']), bloom2: C(['#ffffff', '#f2eef8', '#e6564a', '#ffffff']),
  water: C(['#4f6a68', '#34493e', '#3d4a42', '#7f8f98'])
};

async function buildGround(rest, libraryFlora) {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, n = p.count, kinds = new Uint8Array(n), cols = SEASONS.map(() => new Float32Array(n * 3)), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    if (i % (SEG + 1) === 0) await rest();
    const x = p.getX(i), z = p.getZ(i), s = siteAt(x, z); p.setY(i, s.h); kinds[i] = s.kind;
    const broad = .86 + .28 * fbm(x * .02 + 11, z * .02 + 5), fine = .94 + .12 * vnoise(x * .7, z * .7), earth = s.kind === 2 ? sstep(.5, .85, vnoise(x * .35 + 2, z * .35 + 9)) * .7 : 0;
    const key = ['floor', 'crest', 'bank', 'meadow', 'track', 'yard', 'bed'][s.kind];
    for (let k = 0; k < 4; k++) { c.copy(LOOK[key][k]);
      // Distant hills of rice resolve into pigment, not bare mud. Leave the flooded spring and snow alone.
      if (libraryFlora && !s.kind && (k === 1 || k === 2)) {
        // The unlit spacing and dark roots occupy more area than the sunlit tips at this scale.
        const stand = .72 + .24 * fbm(x * .065 + s.level, z * .065) + .10 * hash2(s.level, 37);
        c.lerp(LOOK.rice[k], k === 1 ? .16 : .08).multiplyScalar(stand);
      }
      if (earth) c.lerp(LOOK.bankEarth[k], earth); c.multiplyScalar(k === 3 ? .97 + .06 * vnoise(x * .3, z * .3) : broad * fine); c.toArray(cols[k], i * 3); }
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(cols[1].slice(), 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })); mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'hoshitoge ground';
  // the paddies' water: every grid cell whose four corners are paddy floor, as one level sheet per cell just above it
  const idx = g.index.array, wpos = [], row = SEG + 1;
  for (let i = 0; i < idx.length; i += 3) {
    if (i % (6 * SEG) === 0) await rest();
    const a = idx[i], b = idx[i + 1], d = idx[i + 2];
    if (kinds[a] || kinds[b] || kinds[d]) continue;
    const y = Math.max(p.getY(a), p.getY(b), p.getY(d)) + .05;
    for (const v of [a, b, d]) wpos.push(p.getX(v), y, p.getZ(v)); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3)); wg.computeVertexNormals();
  const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: LOOK.water[1], roughness: .32, metalness: 0, transparent: true, opacity: .8, depthWrite: false })); water.receiveShadow = true; water.name = 'paddy water';
  // The terrace profile can step several metres inside a grid cell. What a foot touches is
  // the rendered triangle, so interpolate the same three vertex heights used by PlaneGeometry.
  function meshHeightAt(x, z) {
    const ix = clamp(Math.floor((x / SIZE + .5) * SEG), 0, SEG - 1);
    const iz = clamp(Math.floor((z / SIZE + .5) * SEG), 0, SEG - 1);
    const a = iz * row + ix, b = a + row, d = a + 1, c = b + 1;
    const u = clamp((x - p.getX(a)) / (p.getX(d) - p.getX(a)));
    const v = clamp((z - p.getZ(a)) / (p.getZ(b) - p.getZ(a)));
    if (u + v <= 1) return (1 - u - v) * p.getY(a) + u * p.getY(d) + v * p.getY(b);
    return (u + v - 1) * p.getY(c) + (1 - v) * p.getY(d) + (1 - u) * p.getY(b);
  }
  return { mesh, water, cols, row, meshHeightAt, cropMark:libraryFlora ? paddyPigment(mesh, kinds) : null };
}

// one wind for everything that grows (replica study: bend ∝ height², one travelling wave)
const WIND = { uTime: { value: 0 } };
export function sway(material, amount) {
  material.onBeforeCompile = shader => { shader.uniforms.uWindTime = WIND.uTime;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { float ph = instanceMatrix[3].x * .19 + instanceMatrix[3].z * .14, wave = sin( uWindTime * 1.25 - ph ) + .45 * sin( uWindTime * 2.9 - ph * 2.3 );
        float bend = position.y * position.y * ${amount.toFixed(3)} * ( .35 + .65 * wave ); transformed.x += bend; transformed.z += bend * .55; }
      #endif`); };
  material.customProgramCacheKey = () => 'hoshi-sway-' + amount; return material;
}
// a tuft of blades: thin triangles fanning from one root, normals straight up (the ground lights them), dark at the root
export function tuftGeometry(blades, lean, width) {
  const pos = [], nor = [], col = [], r = rng(blades * 97 + 5);
  for (let b = 0; b < blades; b++) { const a = b / blades * Math.PI * 2 + r() * .8, l = lean * (.4 + r()), ca = Math.cos(a), sa = Math.sin(a), h = .7 + .3 * r();
    const w = width * (.7 + .6 * r()), px = -sa * w, pz = ca * w;
    pos.push(ca * .05 - px, 0, sa * .05 - pz, ca * .05 + px, 0, sa * .05 + pz, ca * l, h, sa * l);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0); col.push(.6, .6, .6, .6, .6, .6, 1, 1, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
// a flower standing over the grass: a stem with two blade leaves, three petals that fall and three that stand (an iris;
// in red it reads as a spider lily, in yellow as rape). One unit tall, a unit across; aStem 1 on what stays green.
function flowerGeometry() {
  const pos = [], nor = [], stem = [], tri = (a, b, c, st, n = [0, 1, 0]) => { pos.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) { nor.push(...n); stem.push(st); } };
  for (let k = 0; k < 3; k++) { const a = k * 2.094, b = a + 2.094, w = .09; tri([Math.cos(a) * w, 0, Math.sin(a) * w], [Math.cos(b) * w, 0, Math.sin(b) * w], [0, .74, 0], 1); }
  for (const [a, l, h] of [[.6, .5, .55], [3.5, .42, .62]]) { const ca = Math.cos(a), sa = Math.sin(a); tri([-sa * .1, 0, ca * .1], [sa * .1, 0, -ca * .1], [ca * l, h, sa * l], 1); }
  for (let k = 0; k < 6; k++) { const fall = k % 2 === 0, a = k * 1.047 + .3, ca = Math.cos(a), sa = Math.sin(a), l = fall ? 1 : .36, y = fall ? .6 : 1, w = fall ? .34 : .2, m = fall ? .62 : .5;
    const root = [0, .72, 0], mid = [ca * l * m, .72 + (y - .72) * (fall ? -.1 : .7) + (fall ? .1 : 0), sa * l * m], L = [mid[0] - sa * w, mid[1], mid[2] + ca * w], Rr = [mid[0] + sa * w, mid[1], mid[2] - ca * w], tip = [ca * l, y, sa * l];
    const n = fall ? [ca * .3, .95, sa * .3] : [ca * .7, .7, sa * .7]; tri(root, L, Rr, 0, n); tri(L, tip, Rr, .3, n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aStem', new THREE.Float32BufferAttribute(stem, 1));
  return g;
}
function scatter(name, geometry, material, spots) {
  const m = new THREE.InstancedMesh(geometry, material, spots.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((o, i) => { q.setFromAxisAngle(up, o.a || 0); s.set(o.w ?? o.s, o.s, o.w ?? o.s); M.compose(v.set(o.x, o.y, o.z), q, s); m.setMatrixAt(i, M); });
  m.name = name; m.receiveShadow = true; m.frustumCulled = false; m.userData.spots = spots; return m;
}
function tint(mesh, pick) { const c = new THREE.Color(); mesh.userData.spots.forEach((o, i) => { pick(o, c); mesh.setColorAt(i, c); }); mesh.instanceColor.needsUpdate = true; }

async function buildPlants(r, rest, libraryFlora) {
  const rice = [], grass = [], blooms = [], pads = [];
  for (let x = -R - 12; x < R + 12; x += .62) {
    await rest();
    for (let z = -R - 12; z < R + 12; z += .62) {
      const jx = x + (hash2(x * 31 + 7, z * 17) - .5) * .5, jz = z + (hash2(x * 13, z * 29 + 3) - .5) * .5, s = siteAt(jx, jz);
      if (s.r > R + 10) continue;
      const u = hash2(jx * 91 + 1, jz * 53 + 2), tone = .8 + .4 * fbm(jx * .025 + 2, jz * .025 + 8);
      if (s.kind === 0) { if (!libraryFlora && s.f < .67 && u > .05) rice.push({ x: jx, y: s.h + .03, z: jz, s: .52 + .16 * u, w: .62, a: u * 6.28, tone: tone * (.92 + .16 * hash2(jx * 7, jz * 9)) }); continue; }
      if (s.kind === 4 || s.kind === 6 || (s.kind === 5 && u > .12)) continue;
      const thick = s.kind === 1 ? .95 : s.kind === 2 ? .8 : .62;
      if (!libraryFlora && u < thick) grass.push({ x: jx, y: s.h - .02, z: jz, s: (s.kind === 1 ? .34 : .46) * (.6 + .9 * hash2(jx * 5 + 3, jz * 3)) * (s.kind === 3 ? 1.25 : 1), w: .5, a: u * 40, tone: tone * (.86 + .28 * hash2(jx * 3, jz * 11 + 1)) });
      // flowers gather on the bunds and banks, in drifts (a noise picks where), thicker toward the yard and the track
      const drift = fbm(jx * .09 + 20, jz * .09 + 4), nearHome = 1 - sstep(8, 46, Math.min(Math.hypot(jx - YARD.x, jz - YARD.z) - YARD.r, trackDistance(jx, jz) * 2.2));
      if ((s.kind === 1 || s.kind === 2) && drift + nearHome * .2 > .5 && hash2(jx * 77, jz * 41) < .66) { const two = hash2(jx * 19, jz * 23) < .3; blooms.push({ x: jx, y: s.h + .08, z: jz, s: (two ? .38 : .58) + .3 * u, w: .15 + .08 * u, a: u * 9, two }); }
    }
  }
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * (POND.r - 3.2), x = POND.x + Math.cos(a) * d, z = POND.z + Math.sin(a) * d / 1.25; if (siteAt(x, z).kind === 6) pads.push({ x, y: pondLevel - .19, z, s: .28 + .3 * r(), a: r() * 6.28 }); }
  const oldTuft = (name, lean, width, roughness, amount, spots) => libraryFlora ? null : scatter(name, tuftGeometry(5, lean, width),
    sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, side: THREE.DoubleSide }), amount), spots);
  const riceMesh = oldTuft('rice', .36, .085, .9, .16, rice), grassMesh = oldTuft('grass', .55, .075, 1, .3, grass);
  // (flower spikes standing over the grass, in drifts along the bunds: irises in summer, spider lilies in autumn)
  const bloomMat = sway(new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide }), .5), swayCompile = bloomMat.onBeforeCompile;
  bloomMat.onBeforeCompile = sh => { swayCompile(sh); // (the stem and leaves keep their green: only the petals take the flower's colour)
    sh.vertexShader = 'attribute float aStem; varying float vStem;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vStem = aStem;');
    sh.fragmentShader = 'varying float vStem;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix( diffuseColor.rgb * ( .78 + .22 * ( 1. - vStem ) ), vec3( .13, .2, .07 ), step( .5, vStem ) );'); };
  bloomMat.customProgramCacheKey = () => 'hoshi-flower';
  const bloomMesh = scatter('flowers', flowerGeometry(), bloomMat, blooms); bloomMesh.castShadow = false;
  const pad = new THREE.CircleGeometry(1, 9, .3, Math.PI * 2 - .6); pad.rotateX(-Math.PI / 2);
  const padMesh = scatter('lily pads', pad, new THREE.MeshStandardMaterial({ color: '#4f7a3c', roughness: .7 }), pads);
  return { riceMesh, grassMesh, bloomMesh, padMesh };
}

// The trees are the map's own close trees (app/pilots/piecewise/trees.js, as the town scene uses them): a skeleton of
// limbs with every leaf, needle spray or tuft its own card when near, a clump per cluster of leaves from the middle
// distance, a handful of clumps from afar; the shader picks the tier by the tree's height on screen. Nothing is made
// lighter here. Only the wood on the ridge, which the camera cannot reach, leaves out its leaf-by-leaf tier (noNear).
const BROAD = ['keyaki', 'keyaki', 'maple', 'kaki', 'cherry', 'keyaki', 'maple'], CELL = 46;
function treeLayout(r) {
  const cells = new Map();
  const place = (x, z, kind, h, noNear = false) => { const s = siteAt(x, z); if (s.kind === 0 || s.kind >= 4 || Math.hypot(x - YARD.x, z - YARD.z) < YARD.r - 4) return;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = i + ',' + j; if (!cells.has(key)) cells.set(key, { i, j, list: [] });
    cells.get(key).list.push({ x, y: s.h - .12, z, h, kind: kind === 'sugi' ? 'sugi' : BROAD[(r() * BROAD.length) | 0], noNear }); };
  // the wood round the terraces, thickest on the ridge; a line of sugi behind the house; a few trees on the banks
  for (let i = 0; i < 480; i++) { const a = r() * 6.28, d = R - 16 + r() * 56, x = Math.cos(a) * d, z = Math.sin(a) * d; if (siteAt(x, z).wild > .35 && fbm(x * .03 + 40, z * .03) > .34) place(x, z, z < -70 && r() < .5 ? 'sugi' : r() < .14 ? 'sugi' : 'broad', 11 + r() * 8, d > HOSHITOGE_SCENE.radius + 14); } // (fewer and taller than a real wood: each is a whole tree)
  for (let i = 0; i < 9; i++) place(YARD.x + 13 + r() * 6, YARD.z - 12 + i * 3.1 + r(), 'sugi', 12 + r() * 6);
  for (let i = 0; i < 46; i++) { const x = (r() - .5) * 2 * R * .85, z = (r() - .5) * 2 * R * .85, s = siteAt(x, z); if (s.kind === 2 && s.f > .86) place(x, z, 'broad', 4.5 + r() * 3.5); }
  for (const [dx, dz, h] of [[-11, 9, 7], [-8, -11, 5.5], [3, 13.5, 4.6], [-13, -2, 8]]) place(YARD.x + dx, YARD.z + dz, 'broad', h);
  for (let i = 0; i < 7; i++) { const a = i * .9 + .4; place(POND.x + Math.cos(a) * (POND.r + 3.5 + r() * 3), POND.z + Math.sin(a) * (POND.r + 2.5 + r() * 3) / 1.25, 'broad', 5.5 + r() * 4); }
  return cells;
}
async function buildTrees(cells, rest) {
  // the leaves that turn with the year (the town scene's rule: young green in spring, the autumn's colours, bare in winter)
  const leafU = { uAutumn: { value: 0 }, uSpring: { value: 0 } };
  const yearly = src => { const m = src.clone(); m.onBeforeCompile = (sh, rd) => { src.onBeforeCompile(sh, rd); Object.assign(sh.uniforms, leafU);
      sh.fragmentShader = 'uniform float uAutumn, uSpring;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `{ float lfL = dot(diffuseColor.rgb, vec3(.3, .59, .11));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.2, .82) + vec3(.03, .05, 0.), uSpring * .8);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(lfL * 2.5, lfL * 1.35, lfL * .3), vec3(lfL * 2.4, lfL * .62, lfL * .28), smoothstep(.2, .5, lfL)), uAutumn * .92); }
#include <roughnessmap_fragment>`); };
    m.customProgramCacheKey = () => 'hoshi-yearly-leaves'; return m; };
  const group = new THREE.Group(), leaves = [], materials = []; group.name = 'trees'; let count = 0;
  for (const { i, j, list } of cells.values()) {
    await rest();
    const cx = (i + .5) * CELL, cz = (j + .5) * CELL, sphere = new THREE.Sphere(new THREE.Vector3(cx, heightAt(cx, cz) + 8, cz), CELL * .72 + 22);
    const set = buildTreeSet(list, 4100 + i * 71 + j * 13, { sphere }), dm = yearly(set.material); materials.push(set.material, set.depth, dm); count += list.length;
    for (const m of set.group.children) if (m.userData.deciduous) { m.material = dm; leaves.push(m); }
    group.add(set.group);
  }
  group.userData.trees = count;
  return { group, materials, setSeason(k) { leafU.uSpring.value = k === 0 ? 1 : 0; leafU.uAutumn.value = k === 2 ? 1 : 0; for (const m of leaves) m.visible = k !== 3; } };
}

// The buildings are the map's own piece-built houses (piece-types.js: every roof tile, board, post and stone its own
// piece), baked and drawn as the town scene does it. A farmhouse of the snow country — the old thatch sheathed in steel
// under a steep hip — a board-cased kura and an implement shed, each with the ground at its foot (piece-ground.js).
async function buildPieces(houses, rest) {
  const U = { uNearEye: { value: new THREE.Vector3() }, uNearRange: { value: new THREE.Vector2(1e6, 2e6) }, uPieceTime: { value: 10 }, uPieceFade: { value: 1 }, uPieceOn: { value: 1 },
    uRoofSnow: { value: 0 }, uSnowLies: { value: 0 }, uLights: { value: 0 }, uNearLight: { value: 1 } };
  const MAT = { snowFull: .7, foot: { reach: 1.3, dark: .3 } }, KEY = 'hoshi', gate = 'nearStep(1. - smoothstep(uNearRange.x, uNearRange.y, pwD), aHouse.xz) * nearSceneKeep(aHouse.xz)';
  // the pieces' material without the map's rule of where close-up forms may show: here all of it is one close view
  const always = source => { const m = source.clone(), compile = source.onBeforeCompile, key = source.customProgramCacheKey();
    m.onBeforeCompile = (sh, rd) => { compile(sh, rd); Object.assign(sh.uniforms, U);
      if (!sh.vertexShader.includes(gate)) console.warn('hoshitoge: piece-material.js changed, pieces may not show');
      sh.vertexShader = sh.vertexShader.replace(gate, '1.'); };
    m.customProgramCacheKey = () => key + ':always'; m.userData = { ...source.userData }; return m; };
  const parts = [], _r = new THREE.Matrix4(), _s = new THREE.Matrix4().makeScale(100, 100, 100);
  for (const h of houses) { // (templates are in u, a hundredth of a unit: scaled to metres; the plot's top is .9 under the house's frame)
    await rest();
    const M = new THREE.Matrix4().makeTranslation(h.x, h.y - .9, h.z).multiply(_r.makeRotationY(h.ry)).multiply(_s), foot = [h.x, h.y, h.z];
    parts.push(bakeHouse(pieceTemplate(h.type, h.form, h.tone || 0, h.metal ? 1 : 0), M, {}, foot, 1, 3));
    const ground = groundTemplate(h.type, h.form, { road: 0, n: h.n || 0, rect: { x0: -h.w, x1: h.w, z0: -h.d, z1: h.d } }); if (ground) parts.push(bakeHouse(ground, M, {}, foot, 1, 3));
  }
  const group = new THREE.Group(); group.name = 'houses'; let pieces = 0;
  for (const kind of KIND_NAMES) {
    const got = parts.flatMap(p => p[kind] || []).filter(q => q?.n), n = got.reduce((a, q) => a + q.n, 0); if (!n) continue;
    const join = (key, size) => { const a = new Float32Array(n * size); let o = 0; for (const q of got) { a.set(q[key], o); o += q[key].length; } return a; }, pm = join('pm', 4);
    for (let i = 0; i < n; i++) pm[i * 4 + 3] = 0; // (one tier)
    const g = indexTownPiece(PIECE_KINDS[kind].make()), proxy = !!PIECE_KINDS[kind].proxy;
    g.setAttribute('aPw', new THREE.InstancedBufferAttribute(join('pw', 4), 4)); g.setAttribute('aPm', new THREE.InstancedBufferAttribute(pm, 4));
    g.setAttribute('aHouse', new THREE.InstancedBufferAttribute(join('house', 4), 4)); g.setAttribute('aShow', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    const im = new THREE.InstancedMesh(g, always(pieceMaterial(kind, U, MAT, KEY)), n);
    im.instanceMatrix = new THREE.InstancedBufferAttribute(join('m', 16), 16); im.instanceColor = new THREE.InstancedBufferAttribute(join('c', 3), 3);
    im.castShadow = proxy; im.receiveShadow = !proxy; if (proxy) im.customDepthMaterial = always(pieceDepthMaterial(kind, U, MAT, KEY));
    im.frustumCulled = false; im.name = 'houses:' + kind; im.userData.kind = 'house'; im.matrixAutoUpdate = false; group.add(im); pieces += n;
  }
  group.userData.pieces = pieces;
  return { group, U };
}

// The farmyard's own things (the buildings are buildPieces above): a drying rack (稲架), a stack of firewood, a light truck.
// Laid as small boxes, each its own piece.
function buildFarm(r) {
  const g = new THREE.Group(); g.name = 'farm'; g.position.set(YARD.x, yardHeight, YARD.z); g.rotation.y = -.42;
  const mats = { board: '#5b4636', boardDark: '#46362a', plaster: '#d9cfba', paper: '#e9dfc6', roof: '#4a4d52', roofRed: '#6b4034', stone: '#8a857a', timber: '#6a5038', pale: '#b39468', truck: '#e6e4dc', dark: '#22201e', straw: '#c9a84a' };
  const M = Object.fromEntries(Object.entries(mats).map(([k, v]) => [k, new THREE.MeshStandardMaterial({ color: v, roughness: k === 'roof' || k === 'roofRed' ? .7 : .95 })]));
  const box = (m, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0, to = g) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M[m]); b.position.set(x, y, z); b.rotation.set(rx, ry, rz); b.castShadow = b.receiveShadow = true; to.add(b); return b; };
  const main = new THREE.Group(); g.add(main);
  // firewood under the eaves, a drying rack (稲架) that carries sheaves in autumn, a light truck
  for (let i = 0; i < 26; i++) box(i % 3 ? 'pale' : 'timber', .13 + r() * .06, .13 + r() * .05, .46, -5.2 + (i % 9) * .17, .1 + ((i / 9) | 0) * .17, -4.25, 0, 0, 0, main);
  const rack = new THREE.Group(); rack.position.set(4.5, 0, 9.2); rack.rotation.y = .25; g.add(rack);
  for (const x of [-3, 0, 3]) for (const s of [-1, 1]) box('timber', .08, 2.3, .08, x, 1.05, s * .28, 0, s * .25, 0, rack);
  for (const y of [1.0, 1.9]) box('timber', 6.4, .07, .07, 0, y, 0, 0, 0, 0, rack);
  const sheaves = []; for (let i = 0; i < 22; i++) for (const y of [1.0, 1.9]) { const b = box('straw', .26, .62, .34, -3 + i * .285, y - .26, 0, 0, 0, 0, rack); b.rotation.x = (r() - .5) * .25; sheaves.push(b); }
  const truck = new THREE.Group(); truck.position.set(-3.5, 0, 6.8); truck.rotation.y = 1.1; g.add(truck);
  box('truck', 1.4, .55, 1.9, 0, .62, -.3, 0, 0, 0, truck); box('truck', 1.36, .75, 1.05, 0, .98, 1.1, 0, 0, 0, truck); box('dark', 1.38, .32, .06, 0, 1.12, 1.64, 0, 0, 0, truck);
  for (const x of [-.66, .66]) for (const z of [-.7, 1.05]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, .16, 10), M.dark); w.rotation.z = Math.PI / 2; w.position.set(x, .27, z); w.castShadow = true; truck.add(w); }
  return { group: g, sheaves, chimney: new THREE.Vector3(2.4, 7.6, -.4) };
}

// Stones: a dry wall under the yard's edge, the pond's rim, a few on the banks. A fence along the track by the pond.
function buildStones(r) {
  const spots = [], add = (x, z, s, lift = 0) => { const h = siteAt(x, z).h; spots.push({ x, y: h + lift - s * .28, z, s, w: s * (1.1 + r() * .6), a: r() * 6.28 }); };
  for (let a = 0; a < 6.28; a += .11) { const d = YARD.r + .6 + r() * .9; if (Math.sin(a + .4) > -.2) add(YARD.x + Math.cos(a) * d, YARD.z + Math.sin(a) * d, .42 + r() * .3, .1); }
  for (let a = 0; a < 6.28; a += .2) if (r() < .75) add(POND.x + Math.cos(a) * (POND.r - .6 + r()), POND.z + Math.sin(a) * (POND.r - .6 + r()) / 1.25, .3 + r() * .55);
  for (let i = 0; i < 160; i++) { const x = (r() - .5) * 2 * R * .9, z = (r() - .5) * 2 * R * .9, s = siteAt(x, z); if (s.kind === 2 && s.f > .84 && vnoise(x * .06 + 7, z * .06) > .56) add(x, z, .3 + r() * .5); }
  // (rounded, as a river stone is: lumpy by a soft noise, shaded smooth)
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, nor = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = .82 + .36 * vnoise(v.x * 1.7 + 3, v.y * 1.7 + v.z * 1.3); nor.set([v.x, v.y, v.z], i * 3); p.setXYZ(i, v.x * k, v.y * k * .68, v.z * k); }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const stones = scatter('stones', g, new THREE.MeshStandardMaterial({ color: '#8a8c88', roughness: 1 }), spots); stones.castShadow = true;
  const posts = [], rails = [], fenceMat = new THREE.MeshStandardMaterial({ color: '#5e4a38', roughness: 1 });
  for (let i = 1; i < 5; i++) { const [ax, az] = TRACK[i], [bx, bz] = TRACK[i + 1], len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
    for (let d = 0; d < len; d += 2.4) { const x = ax + (bx - ax) * d / len + nx * 2.3, z = az + (bz - az) * d / len + nz * 2.3, h = siteAt(x, z).h; posts.push({ x, y: h, z, s: 1, w: 1, a: r() * .3 });
      if (d + 2.4 < len) { const x2 = ax + (bx - ax) * (d + 2.4) / len + nx * 2.3, z2 = az + (bz - az) * (d + 2.4) / len + nz * 2.3, h2 = siteAt(x2, z2).h; rails.push([x, h, z, x2, h2, z2]); } } }
  const post = new THREE.BoxGeometry(.12, 1.05, .12); post.translate(0, .45, 0); const postMesh = scatter('fence posts', post, fenceMat, posts); postMesh.castShadow = true;
  const railMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .07, .05), fenceMat, rails.length * 2), M = new THREE.Matrix4(), q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  rails.forEach(([x, y, z, x2, y2, z2], i) => { for (let k = 0; k < 2; k++) { a.set(x, y + .45 + k * .36, z); b.set(x2, y2 + .45 + k * .36, z2); const d = b.clone().sub(a); q.setFromUnitVectors(X, d.clone().normalize());
    M.compose(a.clone().add(b).multiplyScalar(.5), q, new THREE.Vector3(d.length(), 1, 1)); railMesh.setMatrixAt(i * 2 + k, M); } });
  railMesh.castShadow = true; railMesh.frustumCulled = false; railMesh.name = 'fence rails';
  return [stones, postMesh, railMesh];
}

// What moves by itself. The paths and rates are made up (as the study's own creature motion is): ducks keep to slow
// loops on the pond, butterflies wander over the flowers by day, smoke rises from the chimney and thins.
function buildLife(r, farm) {
  const g = new THREE.Group(); g.name = 'life';
  const white = new THREE.MeshStandardMaterial({ color: '#f1efe8', roughness: .9 }), bill = new THREE.MeshStandardMaterial({ color: '#e0a23a', roughness: .8 });
  const ducks = [0, 1, 2, 3].map(i => { const d = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), white), head = new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 6), white), b = new THREE.Mesh(new THREE.BoxGeometry(.06, .035, .1), bill);
    body.scale.set(.8, .62, 1.3); head.position.set(0, .2, .2); b.position.set(0, .19, .31); d.add(body, head, b); body.castShadow = true; g.add(d);
    return { d, c: [POND.x + (r() - .5) * 5, POND.z + (r() - .5) * 3], rad: 1.6 + r() * 2.4, speed: (.1 + r() * .08) * (i % 2 ? -1 : 1), phase: r() * 6.28 }; });
  const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.05, .11, 0, -.07, .09, 0, .06, 0, 0, -.05, .09, 0, .06, 0, 0, .05], 3)); wing.computeVertexNormals();
  const wingMat = new THREE.MeshStandardMaterial({ color: '#f4f0e2', roughness: .9, side: THREE.DoubleSide });
  const flies = Array.from({ length: 14 }, (_, i) => { const f = new THREE.Group(), l = new THREE.Mesh(wing, wingMat), rr = new THREE.Mesh(wing, wingMat); rr.scale.x = -1; f.add(l, rr); g.add(f);
    const a = r() * 6.28, d = 8 + r() * 60; return { f, l, rr, c: [YARD.x - 20 + Math.cos(a) * d * .7, YARD.z + 26 + Math.sin(a) * d * .6], rad: 2 + r() * 4, speed: .25 + r() * .2, phase: r() * 6.28, beat: 9 + r() * 4 }; });
  const puff = new THREE.IcosahedronGeometry(1, 1), smoke = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(puff, new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 1, transparent: true, opacity: 0, depthWrite: false })); farm.group.add(m); return { m, phase: i / 7 }; });
  function update(t, env) {
    const day = 1 - (env?.night ?? 0), winter = env?.season === 'winter';
    for (const k of ducks) { const a = k.phase + t * k.speed, x = k.c[0] + Math.cos(a) * k.rad, z = k.c[1] + Math.sin(a) * k.rad * .7; k.d.visible = !winter;
      k.d.position.set(x, pondLevel - .12 + Math.sin(t * 2.2 + k.phase) * .012, z); k.d.rotation.y = -a + (k.speed > 0 ? 0 : Math.PI); }
    for (const k of flies) { const a = k.phase + t * k.speed, x = k.c[0] + Math.cos(a) * k.rad + Math.sin(a * 2.7) * .8, z = k.c[1] + Math.sin(a * 1.3) * k.rad;
      k.f.visible = day > .5 && !winter; if (!k.f.visible) continue;
      k.f.position.set(x, siteAt(x, z).h + .7 + Math.sin(t * 1.9 + k.phase) * .25, z); k.f.rotation.y = -a; const flap = Math.sin(t * k.beat + k.phase) * 1.0; k.l.rotation.z = flap; k.rr.rotation.z = -flap; }
    for (const k of smoke) { const u = (t * .09 + k.phase) % 1, s = .22 + u * .9; k.m.position.set(farm.chimney.x + u * 1.6 + Math.sin(u * 9 + k.phase * 20) * .12, farm.chimney.y + u * 5.2, farm.chimney.z + u * .5); k.m.scale.setScalar(s); k.m.material.opacity = .42 * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 1.2; }
  }
  return { group: g, update };
}

// where the buildings stand: in the yard's own frame (turned as the yard is), the farmhouse's veranda to the south
const FARM_TURN = -.42, inYard = (x, z, ry) => { const c = Math.cos(FARM_TURN), s = Math.sin(FARM_TURN); return { x: YARD.x + x * c + z * s, y: yardHeight, z: YARD.z - x * s + z * c, ry: FARM_TURN + ry }; };
const FARM_HOUSES = () => [
  { type: 'farm', form: 1, metal: true, w: 7.2, d: 5.4, ...inYard(0, 0, 0) },
  { type: 'kura', form: 3, w: 3.2, d: 3.4, n: 1, ...inYard(-11.2, -5.4, .5) },
  { type: 'shed', form: 1, w: 3.4, d: 2.6, n: 2, ...inYard(9.6, -7.6, -1.2) },
];

// The same yard with the asset library's farm buildings (js/assets/buildings/farmhouses.js, props/village.js): the
// thatched farmhouse, kura and shed first made in the art reference (docs/art-baseline/tiny-glade-replica/viewer,
// ?japan), standing where the piece-built ones stood. This is the trial of that look on the map (user 11-25);
// ?farm=pieces brings the piece-built houses back, to compare.
// (measured: with the map's sun a lit surface is about half as bright for the same albedo as under the reference's)
const LIBRARY_GAIN = 2;
const LIBRARY_FLORA = new URLSearchParams(globalThis.location?.search || '').get('flora') !== 'old';
const LIBRARY_FARM = new URLSearchParams(globalThis.location?.search || '').get('farm') !== 'pieces';
function buildLibraryFarm(meshHeightAt, initialSeason) {
  const group = new THREE.Group(), snow = { value: 0 }; group.name = 'houses (asset library)';
  // the map's light is weaker than the sun the library's colours were measured under: LIBRARY_GAIN makes up for it
  const wind = { strength: { value: .65 }, direction: { value: new THREE.Vector2(.8, .6) }, time: { value: 0 } }, gain = { value: LIBRARY_GAIN };
  const put = (name, x, z, ry, params, seed) => {
    const at = inYard(x, z, ry), groundY = meshHeightAt(at.x, at.z);
    const building = name === 'minka-thatch' || name === 'kura' || name === 'shed';
    const baseY = building ? Math.max(at.y, groundY) : groundY;
    const c = Math.cos(at.ry), s = Math.sin(at.ry);
    const localGround = (dx, dz) => meshHeightAt(at.x + c * dx + s * dz, at.z - s * dx + c * dz) - baseY;
    const build = season => buildAsset(name, building ? { footing: .9, ...params } : params,
      makeContext({ seed, snow, wind, gain, season, heightAt: localGround })).object;
    const object = build(initialSeason);
    object.position.set(at.x, baseY, at.z);
    object.rotation.y = at.ry;
    group.add(object);
    return { object, build };
  };
  put('minka-thatch', 0, 0, Math.PI, { length: 14.4, width: 6.6 }, 11); // (the veranda to the south, as the yard is laid out)
  put('kura', -11.2, -5.4, .5 + Math.PI, { length: 5.6, width: 4.4 }, 31);
  put('shed', 9.6, -7.6, -1.2 + Math.PI, { length: 6.2, width: 3.6 }, 13);
  put('stone-lantern', -6.2, 6.4, 0, {}, 5); put('hokora', -12.5, 3.2, 1.9, {}, 7);
  // the yard's plants and the paddies' birds: hydrangeas by the veranda, pampas grass and spider lilies at the yard's
  // edge, ducks in the yard, egrets and toki out in the paddies below
  const plants = [
    put('ajisai', -5.5, 5.6, 0, { size: 1.2 }, 21), put('ajisai', -3.9, 6.1, 0, { size: .9, pink: .7 }, 22),
    put('ajisai', 6.4, 5.8, 0, { size: 1.1 }, 23), put('susuki', -13, 8, 0, { count: 4, spread: 1.8 }, 24),
    put('susuki', 12.5, 7, 0, { count: 3, spread: 1.4 }, 25), put('higanbana', 2, 12.6, 0, { count: 30, spread: 2.6 }, 26),
  ];
  for (const [x, z, ry, s] of [[1.5, 8.4, .7, 31], [2.3, 8.9, 1.9, 32], [1.1, 9.3, 3.1, 33]]) put('duck', x, z, ry, {}, s);
  for (const [x, z, ry, s] of [[-6, 22, 2.2, 41], [-3.5, 24, .4, 42], [11, 26, 4, 43], [-19, 15, 1, 44]]) put('egret', x, z, ry, {}, s);
  for (const [x, z, ry, s] of [[4, 21, 1.2, 51], [5.4, 22.3, 3.4, 52], [-12, 27, .2, 53]]) put('toki', x, z, ry, {}, s);
  function setSeason(season) {
    // These plants are single meshes. Keep the mounted meshes, layers and patched materials;
    // only the seasonal leaves, stems and flower heads change.
    for (const { object, build } of plants) {
      const next = build(season), old = object.geometry;
      object.geometry = next.geometry;
      old.dispose();
      next.material.dispose();
    }
  }
  return { group, U: null, snow, wind, setSeason };
}

export default {
  id: HOSHITOGE_SCENE.id, anchor: HOSHITOGE_SCENE.lonlat, heading: 0,
  bounds: { radius: HOSHITOGE_SCENE.radius, near: 13, apron: 70 },
  async build({ signal, season, renderer } = {}) {
    const resources = new SceneResources(signal);
    try {
      return await buildScene(resources, SEASONS.includes(season) ? season : 'summer', renderer);
    } catch (error) {
      resources.dispose();
      throw error;
    }
  }
};

async function buildScene(resources, initialSeason, renderer) {
  const rest = breather(() => resources.check());
  resources.check();
  const r = rng(20261125), group = new THREE.Group(); group.name = 'hoshitoge';
  const materials = [];
  resources.own(group, { materials });
  const ground = await buildGround(rest, LIBRARY_FLORA);
  const pondWater = new THREE.Mesh(new THREE.CircleGeometry(POND.r + 4, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f4640', roughness: .22, transparent: true, opacity: .9, depthWrite: false }));
  pondWater.name = 'farm pond';
  pondWater.scale.z = 1 / 1.25; pondWater.position.set(POND.x, pondLevel - .22, POND.z); pondWater.receiveShadow = true;
  group.add(ground.mesh, ground.water, pondWater);
  const plants = await buildPlants(r, rest, LIBRARY_FLORA);
  if (plants.riceMesh) group.add(plants.riceMesh, plants.grassMesh);
  group.add(plants.bloomMesh, plants.padMesh);
  const cells = treeLayout(r), trees = LIBRARY_FLORA ? null : await buildTrees(cells, rest);
  const flora = LIBRARY_FLORA && await buildFlora({ cells, siteAt, ground:ground.meshHeightAt, houses:FARM_HOUSES(), yard:YARD,
    hash:hash2, season:initialSeason, gain:{ value:LIBRARY_GAIN }, rest, resources });
  if (flora) group.add(flora.root);
  else { group.add(trees.group); materials.push(...trees.materials); }
  const farm = buildFarm(r);
  const houses = LIBRARY_FARM ? buildLibraryFarm(ground.meshHeightAt, initialSeason) : await buildPieces(FARM_HOUSES(), rest);
  const stones = buildStones(r), life = buildLife(r, farm);
  group.add(houses.group, farm.group, ...stones, life.group);
  // (the ground is always drawn: it tells the trees' shader where the eye is and how many pixels a metre takes)
  const eye = new THREE.Vector3(); let focal = 1000, season = initialSeason; ground.mesh.frustumCulled = false;
  ground.mesh.onBeforeRender = (renderer, scene, camera) => { if (camera.isOrthographicCamera) return;
    group.worldToLocal(eye.copy(camera.position)); focal = renderer.domElement.clientHeight / 2 * camera.projectionMatrix.elements[5]; };
  function setSeason(k) {
    ground.mesh.geometry.attributes.color.array.set(ground.cols[k]); ground.mesh.geometry.attributes.color.needsUpdate = true;
    // the paddies: flooded mirrors in spring, deep green in summer, gold in autumn (the rack carries the sheaves), snow in winter
    ground.water.visible = k < 2; ground.water.material.color.copy(LOOK.water[k]); ground.water.material.opacity = k === 0 ? .86 : .45; ground.water.material.roughness = k === 0 ? .3 : .75; // (summer: the rice shades the water, no glare)
    pondWater.material.color.copy(LOOK.water[k]);
    if (ground.cropMark) ground.cropMark.value = [0,1,1,0][k];
    if (plants.riceMesh) {
      const M = new THREE.Matrix4(), rice = plants.riceMesh, hs = [.34, 1, 1.05, 0][k];
      rice.visible = k !== 3; rice.userData.spots.forEach((o, i) => { M.makeRotationY(o.a); M.scale(new THREE.Vector3(o.w, o.s * hs * 1.55, o.w)); M.setPosition(o.x, o.y, o.z); rice.setMatrixAt(i, M); }); rice.instanceMatrix.needsUpdate = true;
      tint(rice, (o, c) => c.copy(LOOK.rice[k]).lerp(LOOK.riceTip[k], clamp((o.tone - .8) * 2.2)).multiplyScalar(.9 + .1 * o.tone));
      tint(plants.grassMesh, (o, c) => c.copy(LOOK.grass[k]).lerp(LOOK.grassTip[k], clamp((o.tone - .78) * 2)).multiplyScalar(.82 + .2 * o.tone));
    }
    plants.bloomMesh.visible = k !== 3; tint(plants.bloomMesh, (o, c) => c.copy(o.two ? LOOK.bloom2[k] : LOOK.bloom[k]));
    plants.padMesh.visible = k === 1 || k === 2;
    trees?.setSeason(k);
    for (const b of farm.sheaves) b.visible = k === 2;
  }
  setSeason(SEASONS.indexOf(season));
  return { group, heightAt, staticTransforms: false,
    prepareDraw: flora ? camera => flora.prepareDraw(camera, renderer?.domElement.height ?? 800) : undefined,
    update(t, env) {
      if (resources.closed) return;
      let replaced;
      WIND.uTime.value = t || 0;
      if (flora) { flora.wind.time.value = t || 0; // snowLies is retention (normally 1 even in summer), not the winter coverage.
        flora.snow.value = (env?.snowLies ?? 1) * (env?.roofSnow ?? 0); }
      if (env?.season && env.season !== season && SEASONS.includes(env.season)) {
        season = env.season; setSeason(SEASONS.indexOf(season)); houses.setSeason?.(season);
        if (flora) replaced = flora.setSeason(season);
      }
      TREE_U.uTime.value = t || 0; TREE_U.uEye.value.copy(eye); TREE_U.uFocalPx.value = focal; if (env?.sunDir) TREE_U.uSunW.value.copy(env.sunDir);
      if (houses.U) { houses.U.uPieceTime.value = 10 + (t || 0); houses.U.uRoofSnow.value = env?.roofSnow ?? 0; houses.U.uSnowLies.value = env?.snowLies ?? 0; houses.U.uLights.value = env?.night ?? 0; }
      else { houses.snow.value = env?.roofSnow ?? 0; houses.wind.time.value = t || 0; }
      life.update(t || 0, env);
      return replaced;
    },
    dispose() { resources.dispose(); } };
}
