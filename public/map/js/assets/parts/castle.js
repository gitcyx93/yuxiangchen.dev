// Part: what a Japanese castle is put together from: stone walls (石垣) of rounded stones in a curved batter with
// long-and-short corner stones, plastered walls with barred windows, and roofs of red tile (本瓦葺の赤瓦) that curve
// up at the corners, rib by rib. Not an asset: no params, no budget; it takes the asset's rng and the look's albedo table.
// Rounded things (stones, the roof's deck) go into a Soft (parts/soft.js: smooth normals); boards, ribs, bars and posts
// into Pieces (parts/pieces.js: one box each, flat). In metres, y up.
// What makes it read as a miniature (docs/art-baseline): no flat sheet of stone or tile. Every stone is its own cushion,
// darker where it meets the next; every tile rib is its own row with its own tone; edges are thick, corners lift.
import * as THREE from 'three';
import { tone, mixc } from './pieces.js';

const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// a box laid between two points: `across` its width direction, `up` its height direction (normalised here)
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
export function beam(P, p0, p1, across, wid, hgt, c, lift = 0, up = null) {
  _z.subVectors(p1, p0); const len = _z.length(); if (len < 1e-4) return; _z.divideScalar(len);
  _y.copy(up || UP); _x.crossVectors(_y, _z).normalize(); if (_x.lengthSq() < .5) _x.copy(across).normalize(); _y.crossVectors(_z, _x).normalize();
  _m.makeBasis(_x, _y, _z).setPosition((p0.x + p1.x) / 2 + _y.x * lift, (p0.y + p1.y) / 2 + _y.y * lift, (p0.z + p1.z) / 2 + _y.z * lift);
  P.box(_m, wid, hgt, len, c);
}

// ── stone walls ───────────────────────────────────────────────────────────────────────────────────────────────────
// The batter (扇の勾配): gentle at the foot, standing up toward the top, so the wall is concave like an open fan.
// set(t) is how far the face has stepped back at height t (0 foot … 1 top) as a share of the whole setback.
export const batter = t => 2 * t - t * t;
// One stone, a cushion: a 4 × 4 grid domed toward the face, its corners drawn in, darker toward its edges (so the joints
// read dark without a separate mortar). o: centre; tx, ux, nx: along the course, up the face, out of it.
function cushion(S, o, tx, ux, nx, w, h, d, c, r) {
  const g = [-1, -1 / 3, 1 / 3, 1], q = [], lump = [r.jit(.25), r.jit(.25), r.jit(.25)];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const sx = g[i], sy = g[j], ex = sx * w * (1 - .16 * sy * sy), ey = sy * h * (1 - .16 * sx * sx);
    const dome = 1 - .5 * (sx ** 4 + sy ** 4) + lump[0] * sx * (1 - sx * sx) + lump[1] * sy * (1 - sy * sy) + lump[2] * sx * sy;
    const z = d * dome, dzx = d * (-2 * sx ** 3) / w, dzy = d * (-2 * sy ** 3) / h;
    const p = o.clone().addScaledVector(tx, ex).addScaledVector(ux, ey).addScaledVector(nx, z);
    const n = nx.clone().addScaledVector(tx, -dzx * .8).addScaledVector(ux, -dzy * .8).normalize(), k = .62 + .38 * clamp(dome);
    q.push({ p, n, c: [c[0] * k, c[1] * k, c[2] * k] });
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const a = q[j * 4 + i], b = q[j * 4 + i + 1], e = q[j * 4 + i + 4], f = q[j * 4 + i + 5];
    for (const v of [a, b, f, a, f, e]) S.put(v.p, v.n, v.c); }
}
// A face of stone wall from A to B (on the ground, y = A.y), rising H, stepping back `setback` at the top, the face
// turned to the left of A → B (x right, z down the page: walk a ring of corners counter-clockwise on the page). index: the face's place round the wall, so neighbouring faces
// alternate their corner stones (算木積み: a long stone along one face, a short one along the next, course by course).
// cornerA / cornerB: whether its ends are corners that set back with the batter (false: the face runs on straight).
// size: the stones' scale; C: the albedo table; returns the number of stones laid.
export function stoneFace(S, r, C, A, B, H, setback, { index = 0, size = 1, cornerA = true, cornerB = true, cap = true, rough = 1 } = {}) {
  const t = new THREE.Vector3(B.x - A.x, 0, B.z - A.z), L = t.length(); t.divideScalar(L);
  const out = new THREE.Vector3(-t.z, 0, t.x); // seen from above with x east and z south: to the left of A → B
  const rows = Math.max(2, Math.round(H / (.68 * size))), rh = H / rows; let laid = 0;
  const base = mixc(C.stone, C.stoneWarm, .5);
  for (let k = 0; k < rows; k++) {
    const v0 = k * rh, v1 = v0 + rh, vc = (v0 + v1) / 2, f = batter(vc / H), back = setback * f, slope = setback * (2 - 2 * vc / H) / H;
    const nx = out.clone().addScaledVector(UP, slope).normalize(), ux = UP.clone().addScaledVector(out, -slope).normalize();
    const u0 = cornerA ? back : 0, u1 = L - (cornerB ? back : 0), long = (k + index) % 2 === 0;
    const centre = u => new THREE.Vector3(A.x, A.y + vc, A.z).addScaledVector(t, u).addScaledVector(out, -back);
    // corner stones: big, squarer, paler, long and short by turns
    let a = u0, b = u1;
    const cornerLen = (long ? 1.75 : .95) * size;
    if (cornerA) { const w = cornerLen / 2; cushion(S, centre(u0 + w), t, ux, nx, w - .03, rh / 2 - .03, .1 * size, tone(mixc(base, C.stonePale, .55), .92 + .16 * r()), r); a = u0 + cornerLen; laid++; }
    if (cornerB) { const w = cornerLen / 2; cushion(S, centre(u1 - w), t, ux, nx, w - .03, rh / 2 - .03, .1 * size, tone(mixc(base, C.stonePale, .55), .92 + .16 * r()), r); b = u1 - cornerLen; laid++; }
    // the stones of the course between: fieldstones of uneven length (野面積み), the top course flatter (天端石)
    let u = a + r() * .2 * size;
    while (u < b - .2) {
      const len = Math.min(b - u, (.65 + r() * .95) * size * (k === rows - 1 && cap ? 1.4 : 1)), hh = rh * (.42 + r() * .1 * rough), dv = r.jit(.08) * rh * rough;
      const o = centre(u + len / 2).addScaledVector(ux, dv), c = tone(mixc(base, r() < .5 ? C.stoneWarm : C.stoneCool, r() * .6), .86 + .24 * r()); // (quieter: stone to stone a small step, so the wall reads as one warm face, not a speckle)
      cushion(S, o, t, ux, nx, len / 2 - .04, hh, (.12 + .1 * r() * rough) * size, r() < .1 ? mixc(c, C.moss, .4) : c, r);
      u += len; laid++;
    }
  }
  // the dark behind the joints, so no light comes through between stones
  const back = (v, e) => new THREE.Vector3(A.x, A.y + v, A.z).addScaledVector(t, e).addScaledVector(out, -setback * batter(v / H) - .06);
  const dark = tone(C.stone, .35);
  for (let k = 0; k < 6; k++) { const v0 = H * k / 6, v1 = H * (k + 1) / 6, e0 = cornerA ? setback * batter(v0 / H) : 0, e1 = cornerA ? setback * batter(v1 / H) : 0, f0 = L - (cornerB ? setback * batter(v0 / H) : 0), f1 = L - (cornerB ? setback * batter(v1 / H) : 0);
    const p = [back(v0, e0), back(v0, f0), back(v1, f1), back(v1, e1)], n = out.clone().addScaledVector(UP, .3).normalize();
    for (const i of [0, 1, 2, 0, 2, 3]) S.put(p[i], n, dark); }
  return laid;
}

// ── plastered walls ───────────────────────────────────────────────────────────────────────────────────────────────
// A storey's four walls of white plaster (塗籠) on a rectangle ±a × ±b from y0 to y1, with barred windows (連子窓)
// one bay in so many (ken: the bay, about 1.97 m in castles). win: [from, to] heights of the windows above y0.
export function plasterStorey(P, r, C, a, b, y0, y1, { ken = 1.97, every = 1, win = null, wh = .95, ww = .9 } = {}) {
  const h = y1 - y0, white = C.plasterWhite;
  const wall = (cx, cz, len, ry) => { const M = new THREE.Matrix4().makeRotationY(ry).setPosition(cx, y0 + h / 2, cz); P.box(M, len, h, .3, tone(white, .95 + .06 * r())); };
  wall(0, -b, 2 * a, 0); wall(0, b, 2 * a, 0); wall(-a, 0, 2 * b, Math.PI / 2); wall(a, 0, 2 * b, Math.PI / 2);
  // a plaster band at the foot of the wall, a little proud, so the storey stands on something
  for (const [cx, cz, len, ry] of [[0, -b, 2 * a + .1, 0], [0, b, 2 * a + .1, 0], [-a, 0, 2 * b + .1, Math.PI / 2], [a, 0, 2 * b + .1, Math.PI / 2]])
    P.box(new THREE.Matrix4().makeRotationY(ry).setPosition(cx, y0 + .12, cz), len, .24, .36, tone(white, .9));
  if (!win) return;
  const wy = y0 + (win[0] + win[1]) / 2, wHt = Math.min(wh, win[1] - win[0]);
  const sides = [[0, -1, a, 0], [0, 1, a, Math.PI], [-1, 0, b, -Math.PI / 2], [1, 0, b, Math.PI / 2]];
  for (const [sx, sz, half, ry] of sides) {
    const n = Math.max(1, Math.round(2 * half / ken)), bay = 2 * half / n;
    for (let i = 0; i < n; i++) {
      if (i % every !== Math.floor(every / 2) % every) continue;
      const s = -half + bay * (i + .5), x = sx ? sx * (a + .16) : s, z = sz ? sz * (b + .16) : s;
      const M = new THREE.Matrix4().makeRotationY(ry).setPosition(x, wy, z);
      P.box(M, ww, wHt, .04, C.dark);
      const R = new THREE.Matrix4();
      for (let k = 0; k < 5; k++) { R.copy(M).multiply(new THREE.Matrix4().makeTranslation(-ww / 2 + ww * (k + .5) / 5, 0, .03)); P.box(R, .07, wHt, .06, tone(white, .9)); }
      R.copy(M).multiply(new THREE.Matrix4().makeTranslation(0, -wHt / 2 - .05, .04)); P.box(R, ww + .2, .1, .1, tone(white, .88));
    }
  }
}

// ── red-tile roofs ────────────────────────────────────────────────────────────────────────────────────────────────
// One storey's roof skirt: from the eave, a rectangle ±(a + o) × ±(b + o) at height y, up to the rectangle ±a2 × ±b2
// `rise` higher (the next storey's wall, or a ridge when b2 is 0). It sags between (gentle at the eave, steep at the
// top) and its corners lift (軒反り), the same on both sides of each hip. Laid as a smooth deck (Soft) of the tile's dark
// with rounded-tile ribs (丸瓦) on it every `pitch`, each rib its own row of tiles; hip ridges (隅棟) at the corners;
// under the eave a plastered soffit down to the wall, as on Aizu's keep (軒裏の塗籠).
// Returns surf(side, u, t) for what sits on the roof (gables), and the top height.
export function tileRoof(S, P, r, C, { a, b, o, y, a2, b2, rise, lift = .7, thick = .45, wall = null, pitch = .34, ridge = false, color = null, fascia = null } = {}) {
  const sides = [ // [along outer half, along inner half, depth outer, depth inner, map (u, w) → x, z]
    [a + o, a2, b + o, b2, (u, w) => [u, -w]], [b + o, b2, a + o, a2, (u, w) => [w, u]],
    [a + o, a2, b + o, b2, (u, w) => [-u, w]], [b + o, b2, a + o, a2, (u, w) => [-w, -u]]];
  const height = (t, cu) => y + rise * (.5 * t + .5 * t * t) + lift * cu * cu * (1 - t) ** 1.6;
  const surf = (side, u, t) => { const [A, Ai, D, Di, map] = sides[side], span = (A - Ai) * 1.9, cu = clamp(1 - (A - Math.abs(u)) / Math.max(.01, span));
    const w = D + (Di - D) * t, [x, z] = map(u, w); return new THREE.Vector3(x, height(t, cu), z); };
  const tile = color || C.tileRed, dark = tone(tile, .55); // (red by default, as Aizu's; a town's grey tile by `color`)
  for (let s = 0; s < 4; s++) {
    const [A, Ai] = sides[s], nu = 28, nt = 7, grid = [];
    for (let j = 0; j <= nt; j++) { const tt = j / nt, half = A + (Ai - A) * tt; for (let i = 0; i <= nu; i++) grid.push(surf(s, (i / nu * 2 - 1) * half, tt)); }
    const nrm = (i, j) => { const p = grid[j * (nu + 1) + i], pu = grid[j * (nu + 1) + Math.min(nu, i + 1)], pm = grid[j * (nu + 1) + Math.max(0, i - 1)], pt = grid[Math.min(nt, j + 1) * (nu + 1) + i], pb = grid[Math.max(0, j - 1) * (nu + 1) + i];
      const n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(pt, pb), new THREE.Vector3().subVectors(pu, pm)).normalize(); if (n.y < 0) n.negate(); return n.lengthSq() ? n : UP.clone(); };
    for (let j = 0; j < nt; j++) for (let i = 0; i < nu; i++) {
      const idx = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], v = idx.map(([ii, jj]) => ({ p: grid[jj * (nu + 1) + ii], n: nrm(ii, jj) }));
      const up = new THREE.Vector3().subVectors(v[1].p, v[0].p).cross(new THREE.Vector3().subVectors(v[2].p, v[0].p)).y >= 0;
      for (const k of up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) S.put(v[k].p, v[k].n, dark);
    }
    // the ribs, square to the eave, each cut where it meets the hip; tiles a metre or so long, each its own tone
    const along = new THREE.Vector3(), row = tone(tile, 1);
    for (let u = -A + pitch * .5; u < A; u += pitch) {
      const tEnd = Math.abs(u) <= Ai ? 1 : (A - Math.abs(u)) / Math.max(.01, A - Ai); if (tEnd < .04) continue;
      const k = .85 + .3 * r(), n = Math.max(1, Math.ceil(tEnd * (rise + Math.abs(sides[s][2] - sides[s][3])) / 1.1));
      const p0 = surf(s, u, 0), p1 = surf(s, u + .1, 0); along.subVectors(p1, p0).normalize();
      for (let i = 0; i < n; i++) { const a0 = surf(s, u, tEnd * i / n), a1 = surf(s, u, tEnd * (i + 1) / n), nn = new THREE.Vector3().subVectors(a1, a0).cross(along).normalize(); if (nn.y < 0) nn.negate();
        beam(P, a0, a1, along, .15, .1, tone(row, k * (.9 + .2 * r())), .06, nn); }
      // the round tile's end at the eave (軒丸瓦), a little paler
      const e0 = surf(s, u, 0), e1 = surf(s, u, .02); beam(P, e0.clone().addScaledVector(new THREE.Vector3().subVectors(e0, e1).normalize(), .05), e0, along, .19, .16, tone(tile, 1.15 * k), .04, null);
    }
    // the eave's edge: a thick plastered fascia under the tiles' ends
    const fasciaC = tone(fascia || C.plasterWhite, .92);
    for (let i = 0; i < 24; i++) { const half = A, u0 = -half + 2 * half * i / 24, u1 = -half + 2 * half * (i + 1) / 24, q0 = surf(s, u0, 0), q1 = surf(s, u1, 0);
      q0.y -= thick / 2; q1.y -= thick / 2; beam(P, q0, q1, UP, .14, thick, fasciaC, 0, null); }
    // the soffit: plastered, from the eave's edge back to the wall under it
    if (wall) { const [wa, wb] = wall, wy = y - thick - .15;
      for (let i = 0; i < 10; i++) { const f0 = i / 10, f1 = (i + 1) / 10, e = [surf(s, (f0 * 2 - 1) * A, 0), surf(s, (f1 * 2 - 1) * A, 0)].map(p => (p.y -= thick, p));
        const wallSide = [s % 2 === 0 ? wa : wb, s % 2 === 0 ? wb : wa], [, , , , map] = sides[s], w = [map((f0 * 2 - 1) * wallSide[0], wallSide[1]), map((f1 * 2 - 1) * wallSide[0], wallSide[1])].map(([x, z]) => new THREE.Vector3(x, wy, z));
        const nD = new THREE.Vector3().subVectors(e[1], e[0]).cross(new THREE.Vector3().subVectors(w[0], e[0])).normalize(); if (nD.y > 0) nD.negate();
        const c = tone(C.plasterWhite, .8); for (const p of [e[0], w[0], w[1], e[0], w[1], e[1]]) S.put(p, nD, c); }
    }
  }
  // hip ridges: a heavy ridge of tile on each corner, ending at the eave in a small crest tile
  for (let s = 0; s < 4; s++) { const [A, Ai] = sides[s], N = 6;
    for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, p0 = surf(s, A + (Ai - A) * t0, t0), p1 = surf(s, A + (Ai - A) * t1, t1);
      beam(P, p0, p1, UP, .34, .32, tone(tile, .8 + .15 * r()), .16, null);
      beam(P, p0, p1, UP, .36, .05, tone(C.plasterWhite, .9), .3, null); }
    const e = surf(s, A, 0); P.box(new THREE.Matrix4().makeRotationY(Math.atan2(e.x, e.z)).setPosition(e.x, e.y + .32, e.z), .42, .5, .22, tone(tile, .7));
  }
  const top = y + rise;
  if (ridge) { // the main ridge (大棟): courses of tile, a white band, a round cap
    const p0 = new THREE.Vector3(-a2, top, 0), p1 = new THREE.Vector3(a2, top, 0);
    beam(P, p0, p1, new THREE.Vector3(0, 0, 1), .6, .55, tone(tile, .8), .2, UP);
    beam(P, p0, p1, new THREE.Vector3(0, 0, 1), .62, .08, tone(C.plasterWhite, .95), .42, UP);
    beam(P, p0, p1, new THREE.Vector3(0, 0, 1), .4, .22, tone(tile, 1), .55, UP);
  }
  return { surf, top };
}

// 入母屋 (hip-and-gable), the great roof of a landlord's house, a temple's hall, an inn or a gate: a hipped skirt of tile
// round the eaves (tileRoof) and a gable roof over the middle, its two triangular ends (妻) closed in white plaster or in
// boards with a bargeboard and a hanging ornament (懸魚). Over a body ±a × ±b, the skirt's eave at y reaching o past the
// wall. pitch: the skirt's rise as a share of its run (.5 a house's; a temple's is steeper); upper: the gable roof's
// rise over its half-width (1 a house's); lift: the corners' upturn (.2 a house, about .6 a temple); gableEnd: the
// ends' colour (plaster by default; boards for a temple: C.woodPale); pendant: a gilt or wooden ornament under the apex.
// The shares are [est] after photographs of Japanese roofs; with the defaults it is house-tiled's own roof, as it was.
// Returns { top } (the ridge's height).
export function irimoyaRoof(S, P, r, C, { a, b, y, o = 1.1, pitch = .5, upper = 1, lift = .2, upperLift = .12, thick = .3, upperThick = .22, color = null, gableEnd = null, pendant = null, wall = true, fascia = null } = {}) {
  const skirt = (b + o) * .5, rise1 = skirt * pitch, a2 = a * .8, b2 = b * .5;
  tileRoof(S, P, r, C, { a, b, o, y, a2, b2, rise: rise1, wall: wall ? [a, b] : null, lift, thick, color: color || C.tile, fascia });
  const top = tileRoof(S, P, r, C, { a: a2 - .4, b: b2 - .1, o: .5, y: y + rise1 - .1, a2: a2 - .2, b2: 0, rise: b2 * upper, lift: upperLift, thick: upperThick, ridge: true, color: color || C.tile, fascia });
  const end = gableEnd || C.plasterWhite;
  for (const e of [-1, 1]) { const x = e * (a2 - .4), n = new THREE.Vector3(e, 0, 0), tri = [new THREE.Vector3(x, y + rise1, -b2 + .15), new THREE.Vector3(x, y + rise1, b2 - .15), new THREE.Vector3(x, top.top - .1, 0)];
    for (const q of e > 0 ? [tri[0], tri[2], tri[1]] : tri) S.put(q, n, tone(end, .95));
    if (gableEnd) for (let k = 1; k < 5; k++) { const yy = y + rise1 + (top.top - y - rise1) * k / 5, half = (b2 - .15) * (1 - k / 5); P.box(new THREE.Matrix4().setPosition(x + e * .03, yy, 0), .05, .06, 2 * half, tone(end, .7)); } // (boards: their joints)
    if (pendant) P.box(new THREE.Matrix4().setPosition(x + e * .12, top.top - (top.top - y - rise1) * .3, 0), .08, (top.top - y - rise1) * .3, .5, pendant); }
  return top;
}

// A gable on a roof's slope (千鳥破風): a small gable roof standing out of the skirt at side `side`, centred at u0, its
// triangular face of white plaster turned outward with a dark ornament (懸魚) under its apex.
export function gable(S, P, r, C, surf, side, u0, half, gh, { t0 = .05, ov = .45, color = null } = {}) {
  const tile = color || C.tileRed; // (as tileRoof's)
  const base = surf(side, u0, t0), inward = new THREE.Vector3().subVectors(surf(side, u0, t0 + .3), base).setY(0).normalize(), outward = inward.clone().negate();
  const along = new THREE.Vector3().subVectors(surf(side, u0 + 1, t0), surf(side, u0 - 1, t0)).setY(0).normalize();
  const apex = base.clone().setY(base.y + gh), L = base.clone().addScaledVector(along, -half), R = base.clone().addScaledVector(along, half);
  // the face: a thin triangle of plaster, a dark board along its rake
  const white = tone(C.plasterWhite, .97), f = outward.clone();
  for (const p of [L, R, apex]) S.put(p, f, white);
  // how far the gable's ridge runs back before it meets the skirt
  let tb = t0; for (; tb < 1; tb += .02) if (surf(side, u0, tb).y >= apex.y) break;
  const back = surf(side, u0, Math.min(1, tb)).setY(apex.y), rake = tone(tile, .55);
  for (const e of [-1, 1]) {
    const eaveF = base.clone().addScaledVector(along, e * (half + ov)).addScaledVector(outward, ov).setY(base.y - .15);
    const eaveB = surf(side, u0 + e * (half + ov) * .6, Math.min(1, tb * .7 + t0 * .3)).add(new THREE.Vector3(0, .1, 0));
    const apexF = apex.clone().addScaledVector(outward, ov), q = [apexF, eaveF, eaveB, back];
    const n = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[3], q[0])).normalize(); if (n.y < 0) n.negate();
    for (const k of [0, 1, 2, 0, 2, 3]) S.put(q[k], n, rake);
    for (let i = 0; i < 7; i++) { const s = (i + .5) / 7, top = new THREE.Vector3().lerpVectors(apexF, back, s), foot = new THREE.Vector3().lerpVectors(eaveF, eaveB, s);
      beam(P, top, foot, along, .15, .1, tone(tile, .85 + .3 * r()), .07, n); }
    beam(P, apexF, eaveF, outward, .2, .32, tone(C.plasterWhite, .92), -.02, null); // the bargeboard, plastered (破風板)
  }
  beam(P, apex.clone().addScaledVector(outward, ov + .1), back, along, .34, .3, tone(tile, .8), .18, UP);
  P.box(new THREE.Matrix4().lookAt(new THREE.Vector3(), outward, UP).setPosition(apex.x + outward.x * .05, apex.y - gh * .32, apex.z + outward.z * .05), .55, .7, .08, tone(C.wood, 1.4)); // the hanging ornament
}

// A golden dolphin-fish (鯱) for a ridge's end, standing on its head with its tail up; `face` ±1 turns it along x.
export function shachi(S, C, x, y, z, size, face) {
  const gold = C.gold, pts = [[0, 0], [.18, .35], [.12, .75], [-.12, 1.05], [-.32, 1.15]].map(([u, v]) => new THREE.Vector3(x + face * u * size, y + v * size, z));
  S.tube(pts, [.22, .2, .14, .08, .03].map(k => k * size), t => tone(gold, .85 + .3 * t), 7);
  const tail = new THREE.Matrix4().makeRotationZ(face * .5).setPosition(x - face * .36 * size, y + 1.18 * size, z);
  S.ball(tail, .22 * size, .08 * size, .05 * size, tone(gold, 1.1));
  S.ball(new THREE.Matrix4().setPosition(x + face * .05 * size, y + .05 * size, z), .2 * size, .17 * size, .17 * size, tone(gold, .95));
}
