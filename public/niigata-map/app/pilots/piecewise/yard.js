// The yard: one painted field (grass height / density / tone / ground height) that the ground,
// the grass blades and every placed thing read, plus the few farmyard things, laid as pieces.
import * as THREE from 'three';
import { rng, vary, mix, wallFrame, V, STONES, pieceMaterial, roundGeometry, coneGeometry, stoneGeometry } from './pieces.js';
import { PAL, layStones } from './house.js';

export const SIZE = 40, HALF = 20;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u) * (1 - v) + (hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u) * v; }
const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1 + 9.2, y * 2.1 + 3.7) * .3 + vnoise(x * 4.3 + 1.7, y * 4.3 + 8.1) * .15;
const sdRect = (x, z, c) => { const dx = Math.abs(x - c.x) - c.hw, dz = Math.abs(z - c.z) - c.hd; return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0); };
function spline(pts, n = 14) { const c = new THREE.CatmullRomCurve3(pts.map(p => V(p[0], 0, p[1])), false, 'centripetal'); return c.getPoints(pts.length * n).map(p => [p.x, p.z]); }
function sdPoly(x, z, pl) { let d = 1e9; for (let i = 0; i < pl.length - 1; i++) { const ax = pl[i][0], az = pl[i][1], bx = pl[i + 1][0] - ax, bz = pl[i + 1][1] - az;
  const t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)); d = Math.min(d, Math.hypot(x - ax - bx * t, z - az - bz * t)); } return d; }

export const LAYOUT = {
  house: { x: -3.5, z: -3 }, kura: { x: 9.6, z: -2.6 },
  road: { z0: 15.4, z1: 18.6 }, fence: { z: 14.3, x0: -8.8, x1: 17, gate: [2.1, 4.1] },
  veg: { x: 9.2, z: 8.6, hw: 3.9, hd: 2.9 }, paddy: { x: -15.6, z: 9.2, hw: 6.0, hd: 5.6 },
  well: { x: 4.9, z: -1.2 }, lantern: { x: -4.6, z: 6.4 }, tree: { x: -14.2, z: -3.2 },
};

export function makeField(footprints, seed) {
  const r = rng(seed), L = LAYOUT;
  const pathMain = spline([[3.1, 16.2], [3.0, 13.5], [1.9, 9.5], [0.1, 6.0], [-0.75, 3.2], [-0.8, 1.2]]);
  const pathKura = spline([[-0.2, 5.2], [3.4, 4.2], [7.2, 3.3], [9.6, 2.4], [9.6, 1.0]]);
  const pathWell = spline([[3.4, 4.2], [4.6, 1.6], [4.9, -0.2]]);
  const steps = [];
  const along = (pl, from, to, gap) => { let acc = 0, next = from; for (let i = 0; i < pl.length - 1; i++) { const d = Math.hypot(pl[i + 1][0] - pl[i][0], pl[i + 1][1] - pl[i][1]);
    while (next <= acc + d && next < to) { const t = (next - acc) / d, a = Math.atan2(pl[i + 1][0] - pl[i][0], pl[i + 1][1] - pl[i][1]);
      steps.push({ x: pl[i][0] + (pl[i + 1][0] - pl[i][0]) * t + r.jit(0.07), z: pl[i][1] + (pl[i + 1][1] - pl[i][1]) * t + r.jit(0.05), a: a + r.jit(0.3), w: r.range(.5, .66), d: r.range(.38, .5) }); next += gap * r.range(.92, 1.08); } acc += d; } };
  along(pathMain, 8.6, 15.6, 0.66); along(pathKura, 0.9, 10.6, 0.68);
  const spots = [{ ...L.well, r: 1.0 }, { ...L.lantern, r: 0.45 }, ...(L.spots || [{ ...L.tree, r: 0.7 }])];

  const sample = (x, z) => {
    let dH = 1e9; for (const f of footprints) dH = Math.min(dH, sdRect(x, z, f));
    const n1 = fbm(x * 0.16 + 3.1, z * 0.16 + 7.7), n2 = fbm(x * 0.55 + 11.3, z * 0.55 + 2.9), n3 = vnoise(x * 2.3, z * 2.3);
    const dP = Math.min(sdPoly(x, z, pathMain), sdPoly(x, z, pathKura) + 0.12, sdPoly(x, z, pathWell) + 0.2) + (n2 - .5) * 0.45;
    const sV = sdRect(x, z, L.veg), sP = sdRect(x, z, L.paddy);
    let dens = 1, tall = 0.62 + 0.55 * n1 + (n2 - .5) * 0.3, path = 1 - sstep(0.22, 0.75, dP), road = 0, bare = 0;
    dens *= sstep(0.28, 0.75, dH + (n3 - .5) * 0.3); tall *= 0.32 + 0.68 * sstep(0.35, 2.4, dH);
    dens *= sstep(0.3, 0.85, dP); tall *= 0.3 + 0.7 * sstep(0.45, 2.0, dP);
    const yardWear = (1 - sstep(1.5, 5.5, Math.hypot(x + 0.8, z - 2.2))) * 0.75;                 // the trodden forecourt by the door
    dens *= 1 - yardWear * sstep(0.3, 0.6, n2 + n3 * 0.25); tall *= 1 - yardWear * 0.55; bare = yardWear;
    if (z > L.road.z0 - 0.5) { const t = sstep(L.road.z0 - 0.5, L.road.z0 + 0.15, z) * (1 - sstep(L.road.z1 - 0.15, L.road.z1 + 0.5, z));
      const mid = 1 - sstep(0.18, 0.5, Math.abs(z - (L.road.z0 + L.road.z1) / 2) + (n2 - .5) * 0.3);    // the grass strip between the wheel ruts
      road = t * (1 - mid * 0.75); dens *= 1 - t * (1 - mid * 0.8); tall *= 1 - t * 0.6; }
    dens *= sstep(0.1, 0.5, sV); tall *= 0.45 + 0.55 * sstep(0.2, 1.6, sV);
    dens *= sstep(-0.35, -0.05, sP) > 0 ? sstep(-0.3, 0.0, sP) : 0; tall *= 0.5 + 0.5 * sstep(0.6, 1.8, sP);
    for (const s of steps) { const d = Math.hypot(x - s.x, z - s.z); if (d < 1) { dens *= sstep(0.24, 0.42, d); tall *= 0.45 + 0.55 * sstep(0.3, 0.9, d); } }
    let litter = 0;
    for (const s of spots) { const d = Math.hypot(x - s.x, z - s.z);
      if (s.cr) { // a tree: grass thins and shortens in the shade of its crown, leaf litter lies there; bare only right at the trunk
        if (d < s.cr * 1.2) litter = Math.max(litter, 1 - sstep(s.cr * 0.3, s.cr * 1.05, d + (n2 - .5) * s.cr * 0.5));
        if (d < s.r + 1.2) { dens *= sstep(s.r * 0.95, s.r * 1.9 + n3 * 0.35, d); tall *= 0.45 + 0.55 * sstep(s.r, s.r + 1.1, d); }
        continue; }
      if (d < s.r + 1.2) { dens *= sstep(s.r * 0.7, s.r, d); tall *= 0.5 + 0.5 * sstep(s.r, s.r + 1.2, d); } }
    dens *= 1 - litter * (0.4 + 0.4 * n3); tall *= 1 - litter * 0.4;
    const dF = (x > L.fence.x0 && x < L.fence.x1 && !(x > L.fence.gate[0] - 0.3 && x < L.fence.gate[1] + 0.3)) ? Math.abs(z - L.fence.z) : 9;
    tall *= 1 + 0.55 * (1 - sstep(0.1, 0.6, dF));                                                    // unmown along the fence
    dens *= 0.82 + 0.18 * sstep(0.2, 0.45, n2);
    let h = (fbm(x * 0.07 + 1.3, z * 0.07 + 4.1) - 0.5) * 0.55 * sstep(1.0, 7, dH) * sstep(0.5, 4, dP) + (n2 - .5) * 0.03;
    h -= road * 0.05 + path * 0.025;
    h = h * sstep(0.2, 2.5, sP) + 0.24 * sstep(1.0, 0.55, sP) * sstep(-0.3, 0.15, sP) - 0.2 * sstep(0.0, -0.4, sP);   // 畦 bund, then the paddy floor
    h *= sstep(0.0, 1.5, sV); h += 0.02 * (1 - sstep(-0.2, 0.3, sV));
    return { h, dens: clamp(dens), tall: clamp(tall, 0, 1.5), tone: n1, path, road, bare, veg: 1 - sstep(-0.1, 0.25, sV), paddy: sstep(0.0, -0.3, sP), fine: n3, litter };
  };
  const height = (x, z) => sample(x, z).h;

  // mask for the blades: R height factor, G density, B tone, A ground height
  const M = 512, md = new Uint8Array(M * M * 4);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const s = sample((i + .5) / M * SIZE - HALF, (j + .5) / M * SIZE - HALF), o = (j * M + i) * 4;
    md[o] = clamp(s.tall / 1.5) * 255; md[o + 1] = s.dens * 255; md[o + 2] = clamp(s.tone) * 255; md[o + 3] = clamp(s.h + 0.5) * 255; }
  const mask = new THREE.DataTexture(md, M, M, THREE.RGBAFormat); mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;

  // ground colour, painted from the same field so bare places read as earth
  const G = 1024, cv = document.createElement('canvas'); cv.width = cv.height = G; const ctx = cv.getContext('2d'), img = ctx.createImageData(G, G);
  const C = h => new THREE.Color(h).convertLinearToSRGB(), soil = C('#7a6046'), trod = C('#a08a68'), gravel = C('#a59c8a'), under = C('#4c5a2c'), underDry = C('#6e6a3a'), vegSoil = C('#4b3a2c'), mud = C('#3f3a30'), litterC = C('#4a4632'), leafB = C('#7a5a36'), leafY = C('#9a8446'), t = new THREE.Color();
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = (i + .5) / G * SIZE - HALF, z = (j + .5) / G * SIZE - HALF, s = sample(x, z), o = (j * G + i) * 4;
    t.copy(soil).lerp(trod, clamp(s.path + s.bare * 0.6)).lerp(gravel, s.road);
    t.lerp(s.tone > 0.5 ? under : underDry, s.dens * 0.92).lerp(vegSoil, s.veg).lerp(mud, s.paddy);
    if (s.litter > 0) { const h = hash2(i * 7 + 3, j * 5 + 1);                         // leaf litter: a darker, browner floor speckled with dry leaves
      t.lerp(litterC, s.litter * 0.55); if (h > 0.72) t.lerp(h > 0.9 ? leafY : leafB, s.litter * (h - 0.6) * 1.6); }
    const n = 0.86 + 0.2 * s.fine + 0.14 * (hash2(i, j) - .5) + (s.road > 0.3 || s.path > 0.3 ? 0.16 * (hash2(i >> 1, j >> 1) - .5) : 0);
    img.data[o] = clamp(t.r * n) * 255; img.data[o + 1] = clamp(t.g * n) * 255; img.data[o + 2] = clamp(t.b * n) * 255; img.data[o + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 8;

  const N = 220, geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N).rotateX(-Math.PI / 2), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) { p.setY(i, height(p.getX(i), p.getZ(i))); uv.setXY(i, p.getX(i) / SIZE + .5, p.getZ(i) / SIZE + .5); }
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 1 })); ground.receiveShadow = true;

  // the cut edge of the diorama block
  const sp = [], sc = [], top = new THREE.Color('#5d4a38'), low = new THREE.Color('#3a2f27');
  const edge = (fx) => { for (let i = 0; i < N; i++) { const a = fx(i / N), b = fx((i + 1) / N), ya = height(a[0], a[1]), yb = height(b[0], b[1]);
    sp.push(a[0], ya, a[1], b[0], yb, b[1], a[0], -2.6, a[1], b[0], yb, b[1], b[0], -2.6, b[1], a[0], -2.6, a[1]);
    for (const c of [top, top, low, top, low, low]) sc.push(c.r, c.g, c.b); } };
  edge(t => [-HALF + t * SIZE, HALF]); edge(t => [HALF, HALF - t * SIZE]); edge(t => [HALF - t * SIZE, -HALF]); edge(t => [-HALF, -HALF + t * SIZE]);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.computeVertexNormals();
  const skirt = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); skirt.receiveShadow = true;

  const water = new THREE.Mesh(new THREE.PlaneGeometry(L.paddy.hw * 2 - 0.5, L.paddy.hd * 2 - 0.5).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#75848b', roughness: 0.06, metalness: 0.72, envMapIntensity: 1.25 }));
  water.position.set(Math.max(L.paddy.x, -HALF + L.paddy.hw - 0.25 + 0.02), -0.075, L.paddy.z); water.receiveShadow = true;
  const cut = Math.max(0, (-HALF + 0.01) - (L.paddy.x - L.paddy.hw + 0.25)); if (cut > 0) { water.scale.x = 1 - cut / (L.paddy.hw * 2 - 0.5); water.position.x = L.paddy.x + cut / 2; }

  const group = new THREE.Group(); group.add(ground, skirt, water);
  return { sample, height, mask, group, steps, pathMain, pathKura, water };
}

// extra piece kinds only the yard needs
export function defineYardKit(P) {
  const stoneMat = pieceMaterial({ roughness: 0.92, mottle: 0.22, scale: 7, weather: 'stone' });
  P.define('sround', roundGeometry(6), stoneMat); P.define('sround8', roundGeometry(12), stoneMat); P.define('scone', coneGeometry(6, 0.16), stoneMat);
  P.define('fruit', stoneGeometry(3, 0.95, 0.03), pieceMaterial({ roughness: 0.6, mottle: 0.1 }), { cast: false });
  const t = [], blade = (a, lean, h) => { const c = Math.cos(a), s = Math.sin(a), w = 0.018; t.push(-s * w, 0, c * w, s * w, 0, -c * w, c * lean, h, s * lean); };
  blade(0.3, 0.09, 0.3); blade(1.6, 0.08, 0.26); blade(2.9, 0.1, 0.32); blade(4.2, 0.07, 0.24); blade(5.3, 0.09, 0.28);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(t, 3));
  rg.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(t.length / 3).fill([0, 1, 0]).flat(), 3));
  P.define('rice', rg, pieceMaterial({ roughness: 0.8, mottle: 0, side: THREE.DoubleSide, noFlip: true }), { cast: false });
}

export function buildYard(P, field, seed) {
  const r = rng(seed), L = LAYOUT, H = field.height, ground = (x, z, y = 0) => new THREE.Matrix4().setPosition(x, H(x, z) + y, z);
  const count = {}, mark = (name, fn) => { const a = P.count(); fn(); count[name] = P.count() - a; };
  const tc = () => vary(PAL.timber, r, 0.07), grey = () => vary(mix(PAL.cedar, PAL.cedarGrey, r.range(.4, .9)), r, 0.08);

  mark('飞石', () => { for (const s of field.steps) P.put(r() < .5 ? 'slab' : 'slab2', ground(s.x, s.z), [0, 0.0, 0], [s.w * 1.05, 0.15, s.d * 1.05], vary(r() < .3 ? '#948c80' : PAL.stone, r, 0.08, 0.05), [r.jit(0.03), s.a + (r() < .5 ? Math.PI : 0), r.jit(0.03)]); });

  mark('板塀与门', () => {
    const F = L.fence, runs = [[F.x0, F.gate[0]], [F.gate[1], F.x1]];
    for (const [a, b] of runs) {
      const n = Math.round((b - a) / 1.82), sp = (b - a) / n;
      for (let i = 0; i <= n; i++) { const x = a + i * sp; P.put('timber', ground(x, F.z), [0, 0.6, -0.05], [0.1, 1.35, 0.1], tc(), [0, 0, r.jit(0.012)]);
        P.put(r.pick(STONES), ground(x, F.z), [0, 0.02, -0.05], [0.24, 0.12, 0.24], vary(PAL.stone, r, 0.07), [0, r() * 6, 0]); }
      for (let i = 0; i < n; i++) { const xm = a + (i + .5) * sp, y0 = (H(a + i * sp, F.z) + H(a + (i + 1) * sp, F.z)) / 2, f = new THREE.Matrix4().setPosition(xm, y0, F.z);
        for (const y of [0.3, 0.95]) P.put('timber', f, [0, y, 0], [sp - 0.02, 0.085, 0.05], tc(), [0, 0, Math.atan2(H(a + (i + 1) * sp, F.z) - H(a + i * sp, F.z), sp)]);
        const nb = Math.round(sp / 0.125), bw = sp / nb;
        for (let k = 0; k < nb; k++) { const h = 1.08 + r.jit(0.03) + (r() < 0.04 ? -0.2 : 0);
          P.put('board', f, [-sp / 2 + (k + .5) * bw, H(xm - sp / 2 + (k + .5) * bw, F.z) - y0 + 0.1 + h / 2, 0.036], [bw - r.range(0.012, 0.024), h, 0.018], grey(), [r.jit(0.01), 0, r.jit(0.012)]); }
        P.put('board', f, [0, 1.26, 0.01], [sp + 0.03, 0.025, 0.16], grey(), [0.12, 0, 0]); }
    }
    const gx = (F.gate[0] + F.gate[1]) / 2, gw = F.gate[1] - F.gate[0], g = ground(gx, F.z);                          // 門: two posts, 冠木, open board leaves
    for (const s of [-1, 1]) { P.put('timber', g, [s * gw / 2, 1.15, 0], [0.17, 2.4, 0.17], tc()); P.put('cut', g, [s * gw / 2, 0.02, 0], [0.34, 0.16, 0.34], vary(PAL.stone, r, 0.06)); }
    P.put('timber', g, [0, 2.12, 0], [gw + 0.9, 0.16, 0.14], tc()); P.put('timber', g, [0, 1.86, 0], [gw, 0.1, 0.07], tc());
    for (let i = 0; i < 12; i++) P.put('board', g, [-gw / 2 - 0.5 + (i + .5) * (gw + 1) / 12, 2.25 + (i % 2) * 0.012, 0], [(gw + 1) / 12 + (i % 2 ? 0.03 : -0.006), 0.018, 0.7], grey(), [0, 0, 0]);
    for (const s of [-1, 1]) { const lw = gw / 2 - 0.12, a = s > 0 ? 1.15 : 0.8, hinge = V(gx + s * (gw / 2 - 0.1), H(gx, F.z), F.z - 0.07);   // leaves swing into the yard
      const d = V(-s * Math.cos(a), 0, -Math.sin(a)), up = V(0, 1, 0), f = new THREE.Matrix4().makeBasis(d, up, d.clone().cross(up)).setPosition(hinge);
      for (let k = 0; k < 6; k++) P.put('board', f, [(k + .5) * lw / 6, 0.84, 0], [lw / 6 - 0.008, 1.42 + r.jit(0.012), 0.022], grey());
      for (const y of [0.38, 1.3]) for (const z of [-0.028, 0.028]) P.put('timber', f, [lw / 2, y, z], [lw, 0.08, 0.034], tc());
      P.put('timber', f, [lw / 2, 0.84, 0.028], [lw * 1.12, 0.07, 0.03], tc(), [0, 0, 0.72]); }
  });

  mark('石灯笼', () => { const g = ground(L.lantern.x, L.lantern.z), s = () => r() < .4 ? mix(PAL.stone, PAL.stoneMoss, r.range(.3, .7)) : vary(PAL.stone, r, 0.07);
    P.put('sround', g, [0, 0.06, 0], [0.62, 0.16, 0.62], s()); P.put('sround', g, [0, 0.19, 0], [0.44, 0.12, 0.44], s());
    P.put('sround8', g, [0, 0.62, 0], [0.19, 0.78, 0.19], s()); P.put('sround', g, [0, 1.05, 0], [0.5, 0.11, 0.5], s());
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.put('cut', g, [x * 0.115, 1.25, z * 0.115], [0.055, 0.3, 0.055], s());
    P.put('paper', g, [0, 1.25, 0], [0.2, 0.26, 0.2], vary(PAL.paper, r, 0.02)); P.put('sround', g, [0, 1.42, 0], [0.4, 0.05, 0.4], s());
    P.put('scone', g, [0, 1.56, 0], [0.74, 0.24, 0.74], s(), [0, 0.5, 0]); P.put('stone1', g, [0, 1.74, 0], [0.13, 0.17, 0.13], s()); });

  mark('井户', () => { const g = ground(L.well.x, L.well.z);
    for (let c = 0; c < 4; c++) for (const s of [-1, 1]) { const y = 0.09 + c * 0.15, even = c % 2 === 0;
      P.put('timber', g, even ? [0, y, s * 0.5] : [s * 0.5, y, 0], even ? [1.32, 0.15, 0.13] : [0.13, 0.15, 1.32], tc()); }   // 井桁, log-cabin corners
    P.put('dark', g, [0, 0.3, 0], [0.9, 0.56, 0.9], PAL.dark);
    for (const s of [-1, 1]) P.put('timber', g, [s * 0.78, 1.15, 0], [0.11, 2.3, 0.11], tc());
    P.put('timber', g, [0, 2.1, 0], [1.9, 0.12, 0.1], tc()); P.put('round', g, [0, 1.85, 0], [0.16, 0.1, 0.16], tc(), [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) P.put('board', g, [-0.9 + (i + .5) * 0.2, 2.34, s * 0.3], [0.19 + (i % 2) * 0.02, 0.018, 0.72], grey(), [s * 0.5, 0, 0]);
    P.put('timber', g, [0, 2.52, 0], [1.9, 0.06, 0.08], tc());
    P.put('round', g, [0.3, 0.72, 0.52], [0.26, 0.24, 0.26], vary(PAL.pale, r, 0.05)); P.put('slab', g, [0.2, 0.0, 1.0], [0.8, 0.14, 0.6], vary(PAL.stone, r, 0.06)); });

  mark('菜畦', () => { const v = L.veg;
    for (const [o, n, len] of [[V(v.x - v.hw, 0, v.z + v.hd), V(0, 0, 1), v.hw * 2], [V(v.x + v.hw, 0, v.z + v.hd), V(1, 0, 0), v.hd * 2], [V(v.x + v.hw, 0, v.z - v.hd), V(0, 0, -1), v.hw * 2], [V(v.x - v.hw, 0, v.z - v.hd), V(-1, 0, 0), v.hd * 2]]) {
      const f = wallFrame(o.setY(H(o.x, o.z) + 0.02), n); let x = 0; while (x < len) { const w = r.range(0.2, 0.36);
        P.put(r.pick(STONES), f, [x + w / 2, 0.03, r.jit(0.03)], [w, r.range(.14, .2), r.range(.18, .26)], r() < .2 ? mix(PAL.stone, PAL.stoneMoss, .6) : vary(PAL.stone, r, 0.09), [0, r.jit(0.3), r() * 6]); x += w * 0.93; } }
    const rows = 5, sp = (v.hd * 2 - 0.8) / (rows - 1), green = (a, b) => vary(mix(a, b, r()), r, 0.08, 0.06);
    for (let j = 0; j < rows; j++) { const z = v.z - v.hd + 0.4 + j * sp, x0 = v.x - v.hw + 0.35, x1 = v.x + v.hw - 0.35; let x = x0;
      while (x < x1 - 0.2) { const l = Math.min(r.range(0.7, 1.2), x1 - x); P.put('soil', ground(x + l / 2, z), [0, -0.02, r.jit(0.02)], [l + 0.12, r.range(.34, .42), r.range(.6, .7)], vary('#5b4634', r, 0.08), [0, r.jit(0.03), 0]); x += l; }
      const top = (x) => H(x, z) + 0.16;
      for (let x = x0 + 0.25; x < x1 - 0.15; x += [0.42, 0.2, 0.55, 0.38, 0.5][j] * r.range(.9, 1.1)) { const f = new THREE.Matrix4().setPosition(x, top(x), z + r.jit(0.03));
        if (j === 0) for (let k = 0; k < 5; k++) P.put('leaf', f, [r.jit(0.1), 0.06 + r() * 0.1, r.jit(0.1)], [r.range(.14, .24), r.range(.1, .16), r.range(.14, .24)], green('#4d7a3a', '#6f9a48'), [r.jit(.5), r() * 6, r.jit(.5)]);     // 大根 leaves
        if (j === 1) for (let k = 0; k < 3; k++) P.put('round', f, [r.jit(0.03), 0.2, r.jit(0.03)], [0.022, r.range(.36, .5), 0.022], green('#5f8f55', '#7fa868'), [r.jit(.14), 0, r.jit(.14)]);                                              // 葱
        if (j === 2) { for (const s of [-1, 1]) P.put('round', f, [0, 0.72, s * 0.17], [0.025, 1.6, 0.025], vary('#b9a36a', r, 0.06), [s * -0.22, 0, r.jit(0.03)]);                                                                         // bean poles
          for (let k = 0; k < 7; k++) P.put('leaf', f, [r.jit(0.12), 0.1 + r() * 1.15, r.jit(0.14)], [r.range(.14, .26), r.range(.12, .2), r.range(.14, .26)], green('#3f6e33', '#5d8c40'), [r.jit(.5), r() * 6, r.jit(.5)]); }
        if (j === 3) { P.put('leaf', f, [0, 0.08, 0], [0.34, 0.2, 0.34], green('#7aa069', '#93b57c'), [0, r() * 6, 0]); for (let k = 0; k < 4; k++) P.put('leaf', f, [Math.cos(k * 1.6) * 0.14, 0.04, Math.sin(k * 1.6) * 0.14], [0.22, 0.07, 0.22], green('#567f45', '#6c9454'), [r.jit(.3), r() * 6, r.jit(.3)]); } // cabbage
        if (j === 4) { P.put('round', f, [0, 0.42, 0], [0.02, 0.9, 0.02], vary('#b9a36a', r, 0.06)); for (let k = 0; k < 6; k++) P.put('leaf', f, [r.jit(0.14), 0.15 + r() * 0.5, r.jit(0.14)], [r.range(.16, .26), r.range(.12, .18), r.range(.16, .26)], green('#3d6b36', '#55863f'), [r.jit(.5), r() * 6, r.jit(.5)]);
          for (let k = 0; k < 3; k++) P.put('fruit', f, [r.jit(0.14), 0.2 + r() * 0.35, r.jit(0.14)], [0.06, 0.1, 0.06], vary(r() < .5 ? '#5a3a6a' : '#b8432f', r, 0.06)); } }   // eggplant / tomato
      if (j === 2) P.put('round', ground((x0 + x1) / 2, z), [0, 1.52, 0], [0.022, x1 - x0, 0.022], vary('#b9a36a', r, 0.06), [0, 0, Math.PI / 2]); }
  });

  mark('水田', () => { const p = L.paddy, x0 = Math.max(p.x - p.hw + 0.7, -HALF + 0.25), x1 = p.x + p.hw - 0.7;
    for (let z = p.z - p.hd + 0.7; z < p.z + p.hd - 0.6; z += 0.3) for (let x = x0; x < x1; x += 0.21)
      P.put('rice', null, [x + r.jit(0.025), -0.1, z + r.jit(0.025)], [r.range(.9, 1.3), r.range(.85, 1.25), r.range(.9, 1.3)], vary(mix('#6f9a3e', '#8fb04a', r()), r, 0.07), [0, r() * 6, 0]);
    for (let i = 0; i < 26; i++) { const a = r() < .5, t = r.range(-1, 1); const x = a ? p.x + p.hw + r.jit(0.15) - 0.45 : p.x + t * p.hw, z = a ? p.z + t * p.hd : p.z + (r() < .5 ? -1 : 1) * (p.hd - 0.45) + r.jit(0.15);
      if (x < -HALF + 0.3) continue; P.put(r.pick(STONES), ground(x, z), [0, -0.03, 0], [r.range(.25, .45), r.range(.16, .26), r.range(.22, .38)], r() < .4 ? mix(PAL.stone, PAL.stoneMoss, .6) : vary(PAL.stone, r, 0.08), [0, r() * 6, 0]); }
    const g = ground(p.x + p.hw - 0.2, p.z - 1.5);                                                                   // 水口: a board sluice in the bund
    for (const s of [-1, 1]) P.put('board', g, [0, 0.0, s * 0.22], [0.9, 0.3, 0.025], grey()); P.put('board', g, [-0.1, 0.02, 0], [0.025, 0.3, 0.44], grey());
  });

  return count;
}

// The first, crude trees (stacked cones, blob crowns), kept for the old / new comparison toggle.
export function buildOldTrees(P, field, seed) {
  const r = rng(seed), L = LAYOUT, H = field.height, ground = (x, z, y = 0) => new THREE.Matrix4().setPosition(x, H(x, z) + y, z);
  const count = {}, mark = (name, fn) => { const a = P.count(); fn(); count[name] = P.count() - a; };
  mark('树木花草', () => {
    const tree = (x, z, s) => { const g = ground(x, z), bark = () => vary('#5a4a3c', r, 0.07);
      P.put('round', g, [0, 1.3 * s, 0], [0.42 * s, 2.7 * s, 0.42 * s], bark(), [0.04, 0, 0.05]); P.put('cone', g, [0, 0.25 * s, 0], [0.8 * s, 0.6 * s, 0.8 * s], bark());
      for (let k = 0; k < 5; k++) { const a = k * 1.3 + r(), t = 0.75 + r() * 0.25; P.put('round', g, [Math.cos(a) * 0.7 * s, (2.6 + k * 0.25) * s, Math.sin(a) * 0.7 * s], [0.16 * s, 1.9 * s, 0.16 * s], bark(), [Math.sin(a) * t, 0, -Math.cos(a) * t]); }
      for (let k = 0; k < 70; k++) { const a = r() * 6.283, e = Math.acos(r.range(-0.35, 1)), rad = 2.5 * s * Math.cbrt(r.range(.35, 1)), y = Math.cos(e) * rad * 0.75, hh = (y / (2.5 * s) + 0.4) / 1.15;
        const sz = r.range(.75, 1.35) * s; P.put('leaf', g, [Math.sin(e) * Math.cos(a) * rad, 4.3 * s + y, Math.sin(e) * Math.sin(a) * rad], [sz, sz * r.range(.6, .8), sz], vary(mix('#3c5f30', '#7b9a48', clamp(hh + r.jit(0.15))), r, 0.06, 0.06), [r.jit(.4), r() * 6, r.jit(.4)]); } };
    tree(L.tree.x, L.tree.z, 1); tree(15.2, 11.6, 0.62);
    const cedar = (x, z, h) => { const g = ground(x, z); P.put('round', g, [0, h * 0.25, 0], [0.34, h * 0.5, 0.34], vary('#5c4636', r, 0.06));
      for (let k = 0; k < 7; k++) { const t = k / 6, w = (2.9 - 2.2 * t) * (h / 9) * r.range(.9, 1.1); P.put('cone', g, [r.jit(0.08), h * (0.24 + 0.68 * t) + 0.7, r.jit(0.08)], [w, h * 0.26, w], vary(mix('#2f4a35', '#4a6a45', t * 0.8 + r.jit(0.1)), r, 0.05, 0.05), [r.jit(0.04), r() * 6, r.jit(0.04)]); } };
    for (const [x, z, h] of [[-17.6, -17.2, 9.5], [-14.2, -18, 11], [-10.6, -17, 9], [-7.2, -18.1, 10.4], [-3.4, -17.3, 8.6], [0.4, -18, 9.8], [-18.2, -13.4, 9], [-18, -9.6, 8], [4.6, -17.6, 7.4]]) cedar(x, z, h);
    const hyd = (x, z, hue) => { const g = ground(x, z); for (let k = 0; k < 9; k++) P.put('leaf', g, [r.jit(0.4), 0.25 + r() * 0.35, r.jit(0.4)], [r.range(.4, .6), r.range(.3, .42), r.range(.4, .6)], vary(mix('#38592f', '#527a3c', r()), r, 0.06), [r.jit(.4), r() * 6, r.jit(.4)]);
      for (let k = 0; k < 8; k++) { const a = r() * 6.283, e = r.range(0.2, 1.25); P.put('fruit', g, [Math.sin(e) * Math.cos(a) * 0.5, 0.42 + Math.cos(e) * 0.36, Math.sin(e) * Math.sin(a) * 0.5], [0.2, 0.16, 0.2], vary(mix(hue, '#c9c4dc', r() * 0.5), r, 0.05, 0.08, 0.03), [0, r() * 6, 0]); } };
    hyd(-9.9, 1.3, '#7f8fc9'); hyd(-10.6, -0.6, '#9a86c4'); hyd(-7.6, 13.4, '#8aa0d2'); hyd(5.6, 13.5, '#b48fbf'); hyd(12.4, 1.6, '#7f8fc9');
  });
  return count;
}
