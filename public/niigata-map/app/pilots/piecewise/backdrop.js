// The setting around the diorama: the yard's ground runs on into the Echigo plain — the lane, a
// ditch, paddies to the horizon, a few farmsteads in their own sugi groves (屋敷林) — then a
// hazy treeline and two layers of hills. Everything here is a handful of big meshes; the
// paddies and the lane are painted by a shader from world position, the haze is scene fog.
import * as THREE from 'three';
import { rng } from './pieces.js';
import { LAYOUT, HALF } from './yard.js';

const GROUND_FS = /* glsl */`
varying vec3 vBw;
uniform vec3 uSkyA, uSkyB;
float bh(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float bn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }
float bf(vec2 p){ return bn(p) * .55 + bn(p * 2.1 + 7.3) * .3 + bn(p * 4.7 + 1.9) * .15; }
// what the plain is made of at p: paddy (rice / water), bund, lane, grass
vec3 plainColor(vec2 p, out float wet){
  wet = 0.;
  vec3 grass = mix(vec3(.27, .35, .12), vec3(.37, .41, .16), bf(p * .08)) * (.88 + .2 * bn(p * 1.7));
  float laneZ = ${((LAYOUT.road.z0 + LAYOUT.road.z1) / 2).toFixed(2)}, laneW = ${((LAYOUT.road.z1 - LAYOUT.road.z0) / 2).toFixed(2)};
  float dl = abs(p.y - laneZ);
  // paddies: 30 m x 60 m cells south of the lane, 30 m x 45 m elsewhere, offset per row
  vec2 cs = p.y > laneZ ? vec2(30., 60.) : vec2(30., 45.);
  vec2 q = p - vec2(0., laneZ + 2.4); float row = floor(q.y / cs.y); q.x += row * 11.;
  vec2 cell = floor(q / cs), f = q - cell * cs; float cid = bh(cell + row * 3.1);
  float edge = min(min(f.x, cs.x - f.x), min(f.y, cs.y - f.y));
  float bund = 1. - smoothstep(.35, .7, edge);
  float dens = cid < .45 ? .1 + .5 * cid : .55 + .45 * cid;     // how far the rice has grown: some paddies still a sheet of water, others closed green
  float rows = .5 + .5 * sin(f.x * 6.2832 / .3);                 // rows of hills 30 cm apart
  vec3 rice = mix(vec3(.24, .38, .10), vec3(.36, .47, .14), bf(p * .05 + cid * 9.)) * (.85 + .3 * rows * (1. - dens));
  vec3 water = mix(vec3(.16, .17, .14), vec3(.22, .24, .2), bn(p * .05));          // muddy water; the sky comes from the reflection
  float cover = smoothstep(.2, .9, dens + (rows - .5) * .45 * (1. - dens) + (bf(p * .3) - .5) * .3);
  vec3 paddy = mix(water, rice, cover);
  wet = (1. - cover) * (1. - bund);
  vec3 c = mix(paddy, grass * 1.05, bund);
  // the yard's own neighbourhood: grass round the plate, the sugi grove behind it
  float near = 1. - smoothstep(4., 10., max(abs(p.x), abs(p.y)) - ${HALF}.);
  c = mix(c, grass, near * (1. - step(laneZ - laneW - 1.2, p.y) * step(p.y, laneZ + laneW + 1.2)));
  if (p.x < -${HALF}. && p.y > ${(LAYOUT.paddy.z - LAYOUT.paddy.hd).toFixed(2)} && p.y < ${(LAYOUT.paddy.z + LAYOUT.paddy.hd).toFixed(2)} && p.x > -${HALF + 34}.) { c = mix(water, rice, smoothstep(.3, .8, .55 + (rows - .5) * .5)); wet = .6; }
  // the lane: gravel with two wheel ruts and a grass crown; a ditch on its south side
  float lane = 1. - smoothstep(laneW - .1, laneW + .3, dl);
  float crown = 1. - smoothstep(.15, .45, dl + (bn(p * 1.3) - .5) * .25);
  vec3 grav = mix(vec3(.55, .51, .44), vec3(.46, .43, .38), bn(p * 3.)) * (.9 + .2 * bh(floor(p * 9.)));
  c = mix(c, mix(grav, grass, crown * .7), lane);
  float ditch = 1. - smoothstep(.25, .5, abs(p.y - (laneZ + laneW + .7)));
  c = mix(c, vec3(.16, .19, .14), ditch * .8); wet = max(wet, ditch * .7);
  return c;
}`;

function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  m.userData.uniforms = { uSkyA: { value: new THREE.Color() }, uSkyB: { value: new THREE.Color() } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBw = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GROUND_FS + '\nfloat gWet;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = plainColor(vBw.xz, gWet);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .1, gWet);')
      // only the water reflects the sky; dry ground keeps the plate's lighting so the seam does not show
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_ENVMAP\niblIrradiance *= 0.;\nradiance *= gWet * .5;\n#endif');
  };
  return m;
}

// coordinates that follow the plate's own grid along its edge, coarser further out
function axis(N, far) {
  const a = [], step = 2 * HALF / N;
  for (let i = 0; i <= N; i++) a.push(-HALF + i * step);
  let d = step, x = HALF;
  while (x < far) { d = Math.min(d * 1.18, 14); x += d; a.push(Math.min(x, far)); a.unshift(-Math.min(x, far)); }
  return a;
}

export function buildBackdrop(field, seed) {
  const r = rng(seed), group = new THREE.Group(); group.name = 'backdrop';
  // ---- the plain ----
  const xs = axis(220, 230), zs = xs, nx = xs.length, nz = zs.length;
  const pos = [], idx = [];
  const lane = (LAYOUT.road.z0 + LAYOUT.road.z1) / 2;
  const landH = (x, z) => {
    const dl = Math.abs(z - lane) - (LAYOUT.road.z1 - LAYOUT.road.z0) / 2;
    return dl < 0 ? -0.05 : -0.1;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], z = zs[j], cx = Math.max(-HALF, Math.min(HALF, x)), cz = Math.max(-HALF, Math.min(HALF, z));
    const d = Math.hypot(x - cx, z - cz), t = Math.min(1, d / 6), s = t * t * (3 - 2 * t);
    pos.push(x, field.height(cx, cz) * (1 - s) + landH(x, z) * s - (d > 0 ? 0.004 : 0), z);
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const inside = Math.abs(xs[i] + xs[i + 1]) / 2 < HALF && Math.abs(zs[j] + zs[j + 1]) / 2 < HALF;
    if (inside) continue;
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const gm = groundMaterial(), plain = new THREE.Mesh(g, gm); plain.receiveShadow = true; plain.name = 'plain';
  group.add(plain);

  // ---- hills: two rings, a near low treeline and the far ranges ----
  const ring = (r0, r1, hFn, colA, colB, n = 360) => {
    const p = [], c = [], id = [], A = new THREE.Color(colA), B = new THREE.Color(colB);
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, h = hFn(a), ca = Math.cos(a), sa = Math.sin(a);
      const prof = [[r0, -1.5, 0], [r0 + (r1 - r0) * 0.3, h * 0.42, 0.3], [r0 + (r1 - r0) * 0.6, h * 0.86, 0.75], [r0 + (r1 - r0) * 0.85, h, 1], [r1 + 30, h * 0.92, 1]];
      for (const [rr, y, k] of prof) { p.push(ca * rr, y, sa * rr); const col = A.clone().lerp(B, k); c.push(col.r, col.g, col.b); }
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k, b = a + 5; id.push(a, a + 1, b, b, a + 1, b + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); geo.setIndex(id); geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  };
  const ph = [r() * 6, r() * 6, r() * 6, r() * 6];
  const soft = (a, f, s) => 0.5 + 0.5 * (Math.sin(a * f + s) * 0.55 + Math.sin(a * f * 2.17 + s * 1.7) * 0.3 + Math.sin(a * f * 4.9 + s * 0.3) * 0.15);
  // far: the Echigo ranges to the east are higher, Yahiko-like hills to the west
  const far = ring(200, 255, a => { const east = Math.pow(Math.max(0, Math.cos(a - 0.2)), 2), west = Math.pow(Math.max(0, Math.cos(a - Math.PI - 0.35)), 6);
    return 8 + 30 * east * (0.45 + 0.55 * soft(a, 4, ph[0])) + 34 * west * (0.4 + 0.6 * soft(a, 7, ph[1])) + 5 * soft(a, 11, ph[2]); }, '#56705a', '#6f8287', 540);
  far.name = 'hills';
  // near: a low, lumpy treeline of distant woods and village groves
  const near = ring(160, 176, a => 1.6 + 2.6 * soft(a, 9, ph[3]) * soft(a, 4, ph[0]) + 2.4 * soft(a, 53, ph[2]) * soft(a, 131, ph[1]) + 1.2 * soft(a, 211, ph[3]), '#3a5032', '#46593e', 2600);
  near.name = 'treeline';
  group.add(far, near);
  return { group, groundUniforms: gm.userData.uniforms, groundMaterial: gm };
}

// A handful of farmsteads on the plain: each a grove (trees.js draws its crowns with the same
// leaf cards as the yard, only bigger) round a dark tiled roof and a white kura.
export const FARMSTEADS = [[-75, -48, 26], [62, -70, 30], [95, 42, 22], [-58, 78, 20], [20, 112, 24], [-122, 10, 22], [135, -12, 26], [-25, -108, 28], [-150, -70, 24], [160, 80, 20]];
export function farmsteadRoofs(seed, list = FARMSTEADS) {
  const r = rng(seed), p = [], c = [];
  const quad = (a, b, cc, d, col) => { p.push(...a, ...b, ...cc, ...a, ...cc, ...d); for (let i = 0; i < 6; i++) c.push(col.r, col.g, col.b); };
  const tri = (a, b, cc, col) => { p.push(...a, ...b, ...cc); for (let i = 0; i < 3; i++) c.push(col.r, col.g, col.b); };
  const house = (x, z, rot, W, D, H, R, roofCol, wallCol) => {
    const cs = Math.cos(rot), sn = Math.sin(rot), T = (u, y, v) => [x + u * cs - v * sn, y, z + u * sn + v * cs];
    const w = W / 2, d = D / 2, o = 0.8;
    for (const [a, b] of [[[-w, -d], [w, -d]], [[w, -d], [w, d]], [[w, d], [-w, d]], [[-w, d], [-w, -d]]]) quad(T(a[0], 0, a[1]), T(b[0], 0, b[1]), T(b[0], H, b[1]), T(a[0], H, a[1]), wallCol);
    for (const s of [-1, 1]) { tri(T(s * w, H, -d), T(s * w, H, d), T(s * w, H + R, 0), wallCol); tri(T(s * w, H, d), T(s * w, H, -d), T(s * w, H + R, 0), wallCol); }
    for (const s of [-1, 1]) { quad(T(-w - o, H - 0.4, s * (d + o)), T(w + o, H - 0.4, s * (d + o)), T(w + o, H + R, 0), T(-w - o, H + R, 0), roofCol);
      quad(T(w + o, H - 0.4, s * (d + o)), T(-w - o, H - 0.4, s * (d + o)), T(-w - o, H + R, 0), T(w + o, H + R, 0), roofCol); }
  };
  for (const [x, z] of list) { const rot = r() * 0.5 - 0.25;
    house(x + r.jit(3), z + r.jit(3), rot, 12, 8, 3.2, 3.2, new THREE.Color('#3d4148'), new THREE.Color('#9a8a74'));
    house(x + 9 + r.jit(2), z + 4, rot + Math.PI / 2, 5, 4, 4.5, 1.8, new THREE.Color('#40444a'), new THREE.Color('#e4e0d6')); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })); m.name = 'farmsteads';
  return m;
}
