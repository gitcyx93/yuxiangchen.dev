// Piece-built houses, part 2: the rules that lay the pieces (ported from the study, app/pilots/piecewise/house.js).
// A building is a spec: its body (width, depth, bays, storeys), its roof (gable 切妻, hip 寄棟, hip-and-gable 入母屋,
// pitch, eaves), what fills each bay, and extras (a pent roof 庇, a veranda 縁側, a door canopy). The rules lay stones,
// sills, posts, boards, plaster, openings, rafters, sheathing, tiles, ridges and hips. Same rules for every type.
// Units: u (about a metre of the drawn house), in the house's own frame: +z the street, y = 0 the house's base, the
// plot's top at G. Colours carry a role (piece-kit.js ROLE): each house brings its own wall, boards and roof colour.
// No scene or DOM state.
import * as THREE from 'three';
import { rng, vary, mix, wallFrame, slopeFrame, V, TILE, STONES, ROLE, PieceRecorder } from './piece-kit.js';
import { LOOK } from './assets/core/look.js';
const DESIGN = LOOK.albedo.house, hexOf = lin => '#' + new THREE.Color().setRGB(...lin).getHexString();

export const G = .9; // the plot's top (near-models.js G)
const MID_MODULE = 1.35; // the middle form's tile and board module, over the true one
export const PAL = {
  cedar: '#8f6c4c', cedarGrey: '#77706a', timber: '#4f3b2b', timberDark: '#3b2d21', pale: '#b99668', eaveShade: '#2b241e',
  plaster: '#e6dcc8', kuraWhite: '#ebe7dc', paper: '#efe6cf', tile: '#5d6268', tileLight: '#70767c', tileDark: '#474b51',
  stone: '#9a9488', stoneMoss: '#6f7558', dark: '#17120f', glass: '#4f6266', sash: '#6f6a62', concrete: '#a8a294', noren: '#2f4a7a',
  alu: '#b4b7b8', aluDark: '#6d6f70', door: '#4a3a2e',
  skyGlass: hexOf(DESIGN.glassSky), glassFrame: hexOf(DESIGN.glassFrame) // the engawa's glass doors: sky in a brown aluminium frame (DESIGN.md, b2-house)
};
// what a role's colour is measured against: a house's own colour divided by this multiplies the piece's recorded tone
export const ROLE_REF = { [ROLE.wall]: PAL.plaster, [ROLE.boards]: PAL.cedar, [ROLE.roof]: PAL.tile, [ROLE.timber]: PAL.timber };
const W_ = { role: ROLE.wall }, B_ = { role: ROLE.boards }, R_ = { role: ROLE.roof }, T_ = { role: ROLE.timber };
const near = o => ({ ...o, tier: 'near' }), mid = o => ({ ...o, tier: 'mid' });

// ---- rule: stone foundation along one wall ----
export function layStones(P, frame, len, h, r, { corner = true } = {}) {
  const stone = (x, w, y0, hh, big) => {
    const col = r() < 0.18 ? mix(PAL.stone, PAL.stoneMoss, r.range(.3, .8)) : vary(r() < .3 ? '#9a9080' : PAL.stone, r, 0.11, 0.08, 0.02);
    P.put(r.pick(STONES), frame, [x, y0 + hh / 2 - 0.02, r.jit(0.018) + 0.03], [(w + 0.035) / 1.04, (hh + 0.06) / 1.04, (big ? 0.5 : r.range(.3, .4)) / 1.04], col,
      [r() < .5 ? 0 : Math.PI, r.jit(0.1), r() < .5 ? 0 : Math.PI], near());
  };
  P.put('cut', frame, [len / 2, h / 2 - 0.03, 0.03], [len + 0.2, h + 0.06, 0.36], vary(PAL.stone, r, 0.05), null, mid());
  if (corner) stone(0, 0.5, -0.06, h + 0.07, true);
  let x = 0.27;
  while (x < len - 0.27) {
    let w = r.range(0.3, 0.55); if (len - 0.27 - (x + w) < 0.26) w = len - 0.27 - x;
    if (r() < 0.22 && h > 0.3) { const s = r.range(.45, .6); stone(x + w / 2, w, -0.06, h * s + 0.06, false); stone(x + w / 2 + r.jit(.03), w * r.range(.8, 1), h * s, h * (1 - s) + 0.01, false); }
    else stone(x + w / 2, w, -0.06, h + 0.07 + r.jit(0.012), false);
    x += w;
  }
}
// a poured base (modern homes): long slabs of mortar
function layBase(P, frame, len, h, r) {
  let x = -0.08; while (x < len + 0.08) { let w = Math.min(r.range(1.4, 2.4), len + 0.08 - x); if (len + 0.08 - x - w < 0.6) w = len + 0.08 - x;
    P.put('cut', frame, [x + w / 2, h / 2 - 0.04, 0.02], [w - 0.01, h + 0.08, 0.26], vary(PAL.concrete, r, 0.04, 0.03)); x += w; }
}

// ---- rule: horizontal clapboards (下見板) over a rectangle, cut around openings ----
function layBoards(P, frame, rect, openings, r, { z = 0.012, battens = true, row = 0.135, siding = false } = {}) {
  const role = siding ? W_ : B_, tone = w => siding ? vary(PAL.plaster, r, 0.012, 0.02) : vary(mix(PAL.cedar, PAL.cedarGrey, w), r, 0.075, 0.05);
  const H = rect.y1 - rect.y0, rows = Math.max(1, Math.round(H / row)), e = H / rows, tilt = -Math.atan2(0.02, e);
  let n = 0, run = null;
  const start = P.boardBands ? P.kinds.wallBoard.role.length : 0;
  const flush = () => { if (!run) return; const h = run.rows * e;
    for (const [a, b] of run.spans) P.put('board', frame, [(a + b) / 2, run.y + h / 2 + 0.012, z + 0.016], [b - a, h + 0.02, 0.03], siding ? vary(PAL.plaster, r, 0.01) : vary(mix(PAL.cedar, PAL.cedarGrey, .3), r, 0.04), null, { ...mid(role), aux: e * MID_MODULE });
    run = null; };
  for (let j = 0; j < rows; j++) {
    const ya = rect.y0 + j * e, yb = ya + e;
    let spans = [[rect.x0, rect.x1]];
    for (const o of openings) if (o.y0 < yb - 0.02 && o.y1 > ya + 0.02) {
      const next = [];
      for (const [a, b] of spans) { if (o.x1 + 0.05 <= a || o.x0 - 0.05 >= b) { next.push([a, b]); continue; } if (o.x0 - 0.05 > a) next.push([a, o.x0 - 0.05]); if (o.x1 + 0.05 < b) next.push([o.x1 + 0.05, b]); }
      spans = next.filter(s => s[1] - s[0] > 0.04);
    }
    const sig = spans.map(s => s.join(':')).join(',');
    if (run && run.sig === sig) run.rows++; else { flush(); run = { sig, spans, y: ya, rows: 1 }; }
    for (let [a, b] of spans) while (a < b - 1e-3) {
      let L = b - a; if (L > 2.3) L = r.range(1.2, 2.0);
      const weather = Math.max(0, 1 - j / rows) * 0.4 + r() * 0.25;
      P.put('board', frame, [a + L / 2, ya + e / 2 + 0.012 + r.jit(0.002), z + 0.011], [L - r.range(0.003, 0.008), (e + 0.026) * r.range(.97, 1.02), 0.02],
        tone(weather), [tilt + r.jit(0.01), 0, r.jit(0.0035)], { ...near(role), wallSkin:j>0 && j+1<rows && a>rect.x0+.05 && a+L<rect.x1-.05 && !openings.some(o=>o.x1+.15>a && o.x0-.15<a+L && o.y1+.15>ya && o.y0-.15<yb) });
      a += L; n++;
    }
  }
  flush();
  if (P.boardBands) {
    const size=P.kinds.wallBoard.role.length-start;
    if(size) P.boardBands.push({start,size});
  }
  if (battens) { // 押縁: thin vertical battens wherever a full-height strip is free
    const W = rect.x1 - rect.x0, k = Math.max(1, Math.round(W / 0.9));
    for (let i = 1; i <= k; i++) {
      const x = rect.x0 + (i - .5) * W / k;
      if (openings.some(o => x > o.x0 - 0.1 && x < o.x1 + 0.1)) continue;
      P.put('board', frame, [x + r.jit(0.01), rect.y0 + H / 2, z + 0.04], [0.036, H - 0.01, 0.022], vary(PAL.timber, r, 0.06), [0, 0, r.jit(0.003)], near(T_));
    }
  }
  return n;
}
// upright boards (縦板張り, a shed, a gable, the kura's lean-to)
function layUpright(P, frame, rect, r, { z = 0.012 } = {}) {
  const W = rect.x1 - rect.x0, n = Math.max(1, Math.round(W / 0.2)), bw = W / n;
  for (let i = 0; i < n; i++) P.put('board', frame, [rect.x0 + (i + .5) * bw, (rect.y0 + rect.y1) / 2, z + 0.01 + (i % 2) * 0.008], [bw - 0.006, rect.y1 - rect.y0, 0.02],
    vary(mix(PAL.cedar, PAL.cedarGrey, r() * .4), r, 0.08, 0.05), [0, 0, r.jit(0.003)], near(B_));
  P.put('board', frame, [(rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2, z + 0.016], [W, rect.y1 - rect.y0, 0.03], vary(mix(PAL.cedar, PAL.cedarGrey, .2), r, 0.04), null, mid(B_));
  P.put('board', frame, [(rect.x0 + rect.x1) / 2, rect.y1 - 0.04, z + 0.04], [W, 0.06, 0.03], vary(PAL.timber, r, 0.05), null, T_);
}

// ---- rule: pantiles over one roof plane ----
// frame: x along the eave, z DOWN the slope, origin on the ridge. range(z) → [xa, xb]: the plane's width at that
// distance down the slope (a gable's is the same all the way; a hip's widens toward the eave). Tiles at the edge of a
// hip are cut to it (the hip's own ridge then covers the cut).
function rowsOf(L, z0) {
  const front = L + 0.07, rows = Math.max(2, Math.round((front - z0 - TILE.l) / TILE.el) + 1), el = (front - z0 - TILE.l) / (rows - 1);
  return { front, rows, el, th: Math.atan2(0.027, el) };
}
function layTiles(P, frame, range, L, r, { z0 = 0, eave = true, cx = null } = {}) {
  const R = rowsOf(L, z0), [ea, eb] = range(L), constant = range(z0)[0] === ea && range(z0)[1] === eb;
  const centre = cx ?? (ea + eb) / 2;
  let cols = Math.max(1, Math.round((eb - ea) / TILE.ew)), ew = constant ? (eb - ea) / cols : TILE.ew;
  const sx = ew / TILE.ew; let n = 0;
  const tracked = P.roofCourses && P.separateRoofTiles;
  const start = tracked ? P.kinds.roofTile.role.length : 0, courses = tracked ? [] : null;
  for (let k = 0; k < R.rows; k++) {
    const zc = R.front - k * R.el - TILE.l / 2, [xa, xb] = constant ? [ea, eb] : range(Math.max(0, zc - TILE.l * .2));
    const half = Math.ceil((eb - ea) / ew / 2) + 1, count = Math.max(1, Math.round((xb - xa) / (TILE.ew * MID_MODULE))); // (the middle form's tiles a little larger: at 100-300 pixels a house, true-size rolls read as a texture)
    P.put('tileStrip', frame, [(xa + xb) / 2, 0.016 + Math.sin(R.th) * TILE.l / 2, zc], [(xb - xa) / TILE.w, 1, 1], vary(PAL.tile, r, 0.03, 0.03, 0.01), [-R.th, 0, 0], { ...mid(R_), aux: count });
    const course = (P.tileCourse || tracked) && !(k === 0 && eave) ? [] : null;
    for (let i = -half; i < half; i++) {
      let x0 = constant ? ea + (i + half) * ew : centre + i * ew, x1 = x0 + ew;
      if (constant && x0 >= eb - 1e-4) break;
      if (x1 <= xa + ew * .2 || x0 >= xb - ew * .2) continue;
      const cut = x0 < xa - 1e-4 || x1 > xb + 1e-4; x0 = Math.max(x0, xa); x1 = Math.min(x1, xb);
      const q = r(), base = q < 0.03 ? PAL.tileLight : q < 0.07 ? PAL.tileDark : q < 0.082 ? '#6c6560' : q < 0.092 ? '#545a63' : PAL.tile; // (last two: replaced tiles, a browner and a bluer batch)
      const pos = [(x0 + x1) / 2 + (cut ? 0 : r.jit(0.004)), 0.016 + Math.sin(R.th) * TILE.l / 2 + r() * 0.003, zc + r.jit(0.004)];
      const col = vary(base, r, 0.055, 0.06, 0.02), rot = [-R.th + r.jit(0.011), r.jit(0.012), r.jit(0.006)];
      P.put(k === 0 && eave ? 'tileEave' : 'tile', frame, pos,
        [(x1 - x0) / TILE.ew, 1, 1], col, rot, { ...near(R_), exposedEdge: k===0 || k===R.rows-1 || cut || x0-xa < ew || xb-x1 < ew });
      if (course) course.push({ x0, x1, col, exposedEdge: k===0 || k===R.rows-1 || cut || x0-xa < ew || xb-x1 < ew });
      n++;
    }
    if (course?.length) {
      const row = { tiles: course, zc, y: .016 + Math.sin(R.th) * TILE.l / 2, pitch: -R.th };
      P.tileCourse?.(frame, row);
      if (tracked) {
        const inner = course.filter(t => !t.exposedEdge);
        if (inner.length) courses.push({...row, tiles: inner});
      }
    }
  }
  if (tracked) {
    const size = P.kinds.roofTile.role.length - start;
    if (size) P.roofCourses.push({ frame, courses, start, size });
  }
  return { ...R, n, sx };
}
// ---- rule: painted steel roofing (瓦棒葺き) over one roof plane: long sheets down the slope with a raised seam
// between each, and a snow guard (雪止め) above the eave. The middle form: one panel per band of the plane, its seams
// the shader's stripes (aux: the seam's spacing), turned so the stripes run down the slope ----
const SEAM = 0.5;
function laySeams(P, frame, range, L, r, { z0 = 0, guard = true } = {}) {
  const R = rowsOf(L, z0), [ea, eb] = range(L), constant = range(z0)[0] === ea && range(z0)[1] === eb;
  const cols = Math.max(1, Math.round((eb - ea) / SEAM)), sw = (eb - ea) / cols, col = vary(PAL.tile, r, 0.03, 0.03, 0.006), front = L + 0.06;
  for (let i = 0; i < cols; i++) {
    const x = ea + (i + .5) * sw, zt = Math.max(z0, zTop(range, x - sw * .3, L), zTop(range, x + sw * .3, L)), len = front - zt; if (len < .15) continue;
    P.put('seam', frame, [x, 0.022, zt + len / 2], [sw - 0.008, 0.016, len], vary(col, r, 0.025, 0.02, 0.004), [r.jit(0.002), 0, 0], near(R_));
    if (i) P.put('flashing', frame, [ea + i * sw, 0.045, zt + len / 2], [0.05, 0.045, len], vary(col, r, 0.02), null, near(R_)); // the seam (瓦棒)
  }
  const bands = constant ? 1 : 4, bl = (front - z0) / bands;
  for (let k = 0; k < bands; k++) { const zc = z0 + (k + .5) * bl, [xa, xb] = constant ? [ea, eb] : range(Math.min(L, zc + bl * .25));
    if (xb - xa < .1) continue;
    P.put('seam', frame, [(xa + xb) / 2, 0.03, zc], [0.03, xb - xa, bl + 0.01], col, [0, 0, Math.PI / 2], { ...mid(R_), aux: sw }); }
  if (guard && L > 1.2) { const zg = L - 0.55, [xa, xb] = range(zg); // 雪止め: a bar on brackets
    if (xb - xa > .6) { P.put('flashing', frame, [(xa + xb) / 2, 0.11, zg], [xb - xa - 0.3, 0.05, 0.035], vary(PAL.aluDark, r, 0.04), null, near());
      for (let x = xa + .3; x < xb - .25; x += .9) P.put('flashing', frame, [x, 0.07, zg + .02], [0.035, 0.1, 0.12], vary(PAL.aluDark, r, 0.04), null, near()); } }
  return { ...R, n: cols, sx: 1 };
}
// the smallest distance down the slope at which x lies on the plane
function zTop(range, x, L) { let lo = 0, hi = L; const inside = z => { const [a, b] = range(z); return x >= a && x <= b; }; if (inside(0)) return 0; if (!inside(L)) return L;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (inside(m)) hi = m; else lo = m; } return hi; }

// ---- rule: a whole roof plane = rafters + sheathing + fascia + tiles + barge boards + verge tiles + snow ----
// barges: [{ side: -1 | 1, z0, z1 }]: verge edges of a gable (left: the plane's x-start, right: its end)
export function layRoof(P, frame, range, L, r, { rafters = true, barges = [], soffit = null, z0 = 0, eave = true, snow = true, metal = false } = {}) {
  const [ea, eb] = range(L), middle = P.middle;
  if (middle) {
    // Piecewise roof edges use the same range as the detailed tiers. The slices also retain hips and clipped eaves.
    middle.roof(frame, range, z0, L, PAL.tile, metal ? 'seam' : 'tileRoof', [.25, .5, .75].map(k => z0 + (L - z0) * k)); middle.hidden++;
  }
  if (rafters) { const n = Math.max(2, Math.round((eb - ea) / 0.34)); // 垂木 (seen from below: near only)
    for (let i = 0; i < n; i++) { const x = ea + 0.07 + i * (eb - ea - 0.14) / (n - 1), zt = zTop(range, x, L); if (L - zt < .1) continue;
      P.put('timber', frame, [x, -0.056, (zt + L) / 2 - 0.015], [0.052, 0.072, L - zt - 0.05], vary(PAL.timber, r, 0.06), null, near(T_)); } }
  const bw = 0.19; // 野地板, seen from below at the eave (only the outer rows: the rest is hidden by the walls)
  for (let j = 0; j < 6; j++) {
    const zc = L - (j + .5) * bw; if (zc < bw / 2 + z0) break; const [xa, xb] = range(zc); let a = xa + 0.02;
    while (a < xb - 0.02) { let l = Math.min(r.range(1.6, 3.4), xb - 0.02 - a); if (xb - 0.02 - a - l < 0.5) l = xb - 0.02 - a;
      P.put('board', frame, [a + l / 2, -0.011, zc], [l - 0.004, 0.02, bw - 0.004], soffit ? vary(soffit, r, 0.02) : vary(PAL.pale, r, 0.07), null, near()); a += l; }
  }
  P.put('board', frame, [(ea + eb) / 2, -0.03, L + 0.012], [eb - ea, 0.06, 0.025], soffit ? vary(soffit, r, 0.02) : vary(PAL.timber, r, 0.05), null, soffit ? {} : T_); // 鼻隠し
  const t = metal ? laySeams(P, frame, range, L, r, { z0, guard: eave }) : layTiles(P, frame, range, L, r, { z0, eave });
  if (middle) middle.hidden--;
  for (const b of barges) { // 破風板 + 袖瓦
    const x = (b.side < 0 ? range(b.z1)[0] - 0.012 : range(b.z1)[1] + 0.012), zz0 = b.z0, zz1 = b.z1, len = zz1 - zz0;
    for (let h = 0; h < 2; h++) P.put('board', frame, [x, -0.105, zz0 + len * (h + .5) / 2 + 0.03], [0.04, 0.2, len / 2 + 0.05 - h * 0.002], soffit ? vary(soffit, r, 0.02) : vary(PAL.timberDark, r, 0.05), null, soffit ? {} : T_);
    if (metal) { P.put('flashing', frame, [x + (b.side < 0 ? -0.01 : 0.01), 0.03, (zz0 + zz1) / 2 + 0.04], [0.07, 0.09, zz1 - zz0 + 0.08], vary(PAL.tile, r, 0.03), null, R_); continue; } // (a steel roof's verge: a folded flashing)
    for (let k = 0; k < t.rows; k++) { const zc = t.front - k * t.el - TILE.l / 2; if (zc < zz0 - .05 || zc > zz1 + .2) continue;
      P.put('tileBox', frame, [x + (b.side < 0 ? -0.012 : 0.012), Math.sin(t.th) * TILE.l / 2, zc], [0.06, 0.1, TILE.l], vary(PAL.tile, r, 0.07), [-t.th + r.jit(0.01), 0, 0], near(R_)); }
    P.put('tileBox', frame, [x + (b.side < 0 ? -0.012 : 0.012), 0.03, (zz0 + zz1) / 2 + 0.05], [0.06, 0.1, zz1 - zz0 + 0.1], vary(PAL.tile, r, 0.05), null, mid(R_));
  }
  if (snow) for (let k = 0; k < t.rows; k++) { // in winter a cap of snow over each course, short of the verge and the hips
    const zc = t.front - k * t.el - TILE.l / 2 - 0.02, [xa, xb] = range(Math.max(0, zc - t.el / 2)), w = xb - xa - 0.25 - r() * 0.15;
    if (w < 0.3 || zc < z0 + 0.1) continue;
    P.put('snow', frame, [(xa + xb) / 2 + r.jit(0.05), 0.075, zc - 0.03], [w, 0.34 * (k ? r.range(.85, 1.05) : .7), t.el + 0.1], vary('#f4f7fb', r, 0.01, 0.01, 0), [-t.th * .6, 0, 0], near());
  }
  if (snow) { const [xa, xb] = range(L * .55); P.put('snow', frame, [(xa + xb) / 2, 0.1, (z0 + L) / 2], [Math.max(.3, xb - xa - .3), 0.3, L - z0 - .1], '#f4f7fb', null, mid()); }
  P.put('proxy', frame, [(ea + eb) / 2, 0.02, L / 2], [eb - ea, 0.12, L], '#000'); // what casts the roof's shadow
  return t;
}

// ---- rule: ridge = plaster bed + stacked のし瓦 + half-round caps + 鬼瓦 ends. frame: x along the ridge, y up ----
export function layRidge(P, frame, len, r, { courses = 3, ends = true, scale = 1, metal = false } = {}) {
  if (metal) { // a steel roof's ridge: a folded cap
    P.put('flashing', frame, [len / 2, 0.035, 0], [len, 0.1, 0.46 * scale], vary(PAL.tileDark, r, 0.03), null, R_);
    P.put('snow', frame, [len / 2, 0.11, 0], [len - 0.3, 0.26, 0.38], vary('#f4f7fb', r, 0.01, 0.01, 0));
    return 0.09;
  }
  P.put('plaster', frame, [len / 2, 0.0, 0], [len - 0.02, 0.14 * scale, 0.34 * scale], vary(PAL.kuraWhite, r, 0.02));
  let y = 0.075 * scale;
  for (let c = 0; c < courses; c++) {
    const w = (0.5 - c * 0.085) * scale, n = Math.max(1, Math.round(len / 0.3)), l = len / n;
    for (let i = 0; i < n + (c % 2); i++) {
      const xa = Math.max(0, (i - (c % 2) * .5) * l), xb = Math.min(len, (i + 1 - (c % 2) * .5) * l);
      P.put('tileBox', frame, [(xa + xb) / 2, y + 0.019, r.jit(0.004)], [xb - xa - 0.004, 0.038 * scale, w + r.jit(0.008)], vary(PAL.tile, r, 0.07), [r.jit(0.012), r.jit(0.006), 0], near(R_));
    }
    P.put('tileBox', frame, [len / 2, y + 0.019, 0], [len, 0.038 * scale, w], vary(PAL.tile, r, 0.04), null, mid(R_));
    y += 0.04 * scale;
  }
  const n = Math.max(1, Math.round(len / 0.27)), l = len / n;
  for (let i = 0; i < n; i++) P.put('cap', frame, [(i + .5) * l, y - 0.004, 0], [l + 0.035, 0.19 * scale, 0.2 * scale], vary(PAL.tile, r, 0.07), [0, r.jit(0.01), 0.035 + r.jit(0.01)], near(R_));
  P.put('cap', frame, [len / 2, y - 0.004, 0], [len, 0.19 * scale, 0.2 * scale], vary(PAL.tile, r, 0.04), null, mid(R_));
  P.put('snow', frame, [len / 2, y + 0.06, 0], [len - 0.3, 0.3, 0.42], vary('#f4f7fb', r, 0.01, 0.01, 0));
  if (ends) for (const s of [-1, 1]) { // 鬼瓦, abstracted: plate, crest, shoulders, boss
    const x = s < 0 ? -0.05 : len + 0.05, c = () => vary(PAL.tileDark, r, 0.05), k = scale;
    P.put('tileBox', frame, [x, y - 0.05 * k, 0], [0.09, 0.4 * k, 0.5 * k], c(), null, R_);
    P.put('tileBox', frame, [x, y + 0.2 * k, 0], [0.08, 0.2 * k, 0.26 * k], c(), null, R_);
    for (const q of [-1, 1]) P.put('tileBox', frame, [x, y - 0.17 * k, q * 0.3 * k], [0.075, 0.2 * k, 0.2 * k], c(), [q * 0.5, 0, 0], near(R_));
    P.put('cap', frame, [x + s * 0.03, y - 0.02, 0], [0.16 * k, 0.14 * k, 0.16 * k], c(), [0, 0, -s * Math.PI / 2], near(R_));
  }
  return y;
}
// ---- rule: a hip ridge (降り棟) from a (the eave's corner) up to b: two courses of のし瓦 and caps ----
function layHip(P, a, b, r, { courses = 2, metal = false } = {}) {
  const x = b.clone().sub(a), len = x.length(); x.normalize();
  const up = V(0, 1, 0), y = up.clone().addScaledVector(x, -up.dot(x)).normalize(), z = new THREE.Vector3().crossVectors(x, y);
  const f = new THREE.Matrix4().makeBasis(x, y, z).setPosition(a.clone().addScaledVector(y, 0.06));
  if (metal) { P.put('flashing', f, [len / 2, 0.0, 0], [len, 0.09, 0.32], vary(PAL.tileDark, r, 0.03), null, R_); return; }
  let yy = 0;
  for (let c = 0; c < courses; c++) {
    const n = Math.max(1, Math.round(len / 0.3)), l = len / n, w = 0.36 - c * 0.07;
    for (let i = 0; i < n; i++) P.put('tileBox', f, [(i + .5) * l, yy + 0.02, r.jit(0.004)], [l - 0.004, 0.04, w], vary(PAL.tile, r, 0.07), [r.jit(0.01), r.jit(0.006), 0], near(R_));
    P.put('tileBox', f, [len / 2, yy + 0.02, 0], [len, 0.04, w], vary(PAL.tile, r, 0.04), null, mid(R_));
    yy += 0.042;
  }
  const n = Math.max(1, Math.round(len / 0.27)), l = len / n;
  for (let i = 0; i < n; i++) P.put('cap', f, [(i + .5) * l, yy, 0], [l + 0.03, 0.15, 0.17], vary(PAL.tile, r, 0.07), [0, r.jit(0.01), 0.03], near(R_));
  P.put('cap', f, [len / 2, yy, 0], [len, 0.15, 0.17], vary(PAL.tile, r, 0.04), null, mid(R_));
  P.put('tileBox', f, [0.02, yy - 0.02, 0], [0.08, 0.22, 0.26], vary(PAL.tileDark, r, 0.05), null, R_); // the corner's end tile
  P.put('snow', f, [len / 2, yy + 0.06, 0], [len - 0.4, 0.24, 0.3], vary('#f4f7fb', r, 0.01, 0.01, 0));
}

// ---- openings (facing +z of f; x, y in the bay's frame) ----
function latticeWindow(P, f, o, r) { // 格子窓 with paper behind
  const w = o.x1 - o.x0, h = o.y1 - o.y0, xc = (o.x0 + o.x1) / 2, yc = (o.y0 + o.y1) / 2, c = () => vary(PAL.timberDark, r, 0.06);
  P.put('dark', f, [xc, yc, -0.05], [w + 0.1, h + 0.1, 0.02], PAL.dark);
  P.put('paper', f, [xc, yc, -0.01], [w, h, 0.012], vary(PAL.paper, r, 0.02));
  for (const s of [-1, 1]) P.put('timber', f, [xc + s * (w / 2 + 0.025), yc, 0.035], [0.055, h + 0.1, 0.12], c(), null, T_);
  P.put('timber', f, [xc, o.y1 + 0.03, 0.04], [w + 0.2, 0.055, 0.13], c(), null, T_);
  P.put('timber', f, [xc, o.y0 - 0.03, 0.055], [w + 0.24, 0.055, 0.17], c(), null, T_);
  const n = Math.floor(w / 0.085);
  for (let i = 0; i < n; i++) P.put('lath', f, [o.x0 + (i + .5) * w / n, yc, 0.07], [0.028, h, 0.03], c(), [0, 0, r.jit(0.003)], near(T_));
  for (const t of [0.3, 0.7]) P.put('lath', f, [xc, o.y0 + h * t, 0.05], [w, 0.026, 0.02], c(), null, near(T_));
  P.put('board', f, [xc, yc, 0.06], [w, h, 0.012], mix(PAL.timberDark, PAL.paper, .45), null, mid()); // (from a little way off the bars are one panel)
}
function sashWindow(P, f, o, r, { bars = 2, frame = PAL.sash } = {}) { // a glazed window in a plain wall
  const w = o.x1 - o.x0, h = o.y1 - o.y0, xc = (o.x0 + o.x1) / 2, yc = (o.y0 + o.y1) / 2, c = () => vary(frame, r, 0.04);
  P.put('dark', f, [xc, yc, -0.04], [w + 0.04, h + 0.04, 0.02], PAL.dark);
  for (let i = 0; i < 2; i++) P.put('glass', f, [xc + (i - .5) * w / 2, yc, i ? -0.008 : 0.006], [w / 2 + 0.02, h, 0.012], vary(PAL.glass, r, 0.04));
  for (const s of [-1, 1]) P.put('timber', f, [xc + s * (w / 2 + 0.03), yc, 0.03], [0.06, h + 0.12, 0.08], c());
  for (const s of [-1, 1]) P.put('timber', f, [xc, yc + s * (h / 2 + 0.03), 0.03], [w + 0.12, 0.06, 0.08], c());
  for (let i = 0; i < 2; i++) for (let j = 1; j < bars; j++) P.put('lath', f, [xc + (i - .5) * w / 2, o.y0 + j * h / bars, 0.012], [w / 2, 0.025, 0.02], c(), null, near());
  P.put('lath', f, [xc, yc, 0.015], [0.04, h, 0.03], c(), null, near());
  P.put('timber', f, [xc, o.y0 - 0.08, 0.08], [w + 0.26, 0.05, 0.16], c()); // sill
}
function slidingDoor(P, f, xa, xb, y1, r, { canopy = true } = {}) { // 大戸: wooden leaves, paper above
  const w = xb - xa, lw = w / 2 + 0.025, lh = y1 - 0.06, c = () => vary(PAL.timber, r, 0.06);
  P.put('dark', f, [(xa + xb) / 2, y1 / 2, -0.07], [w, y1, 0.02], PAL.dark);
  P.put('timber', f, [(xa + xb) / 2, 0.022, 0.03], [w, 0.045, 0.16], c(), null, T_);
  const leaf = (xc, z) => {
    for (const s of [-1, 1]) P.put('timber', f, [xc + s * (lw / 2 - 0.03), 0.05 + lh / 2, z], [0.06, lh, 0.036], c(), null, T_);
    for (const y of [0.085, 0.78, lh + 0.015]) P.put('timber', f, [xc, y, z], [lw - 0.12, 0.07, 0.032], c(), null, T_);
    const n = 5, bw = (lw - 0.12) / n;
    for (let i = 0; i < n; i++) P.put('board', f, [xc - (lw - 0.12) / 2 + (i + .5) * bw, 0.43, z - 0.006], [bw - 0.004, 0.63, 0.014], vary(PAL.cedar, r, 0.08), null, B_);
    const uh = lh - 0.83;
    P.put('paper', f, [xc, 0.815 + uh / 2, z - 0.012], [lw - 0.12, uh, 0.006], vary(PAL.paper, r, 0.02));
    for (let i = 0; i < 8; i++) P.put('lath', f, [xc - (lw - 0.12) / 2 + (i + .5) * (lw - 0.12) / 8, 0.815 + uh / 2, z], [0.02, uh, 0.02], c(), null, near(T_));
  };
  leaf(xa + lw / 2, 0.036); leaf(xb - lw / 2 - 0.5, -0.008);
  if (!canopy) return;
  const yk = y1 + 0.045, x0 = xa - 0.28, x1 = xb + 0.28; // 庇: a board canopy on brackets
  for (const x of [xa - 0.02, xb + 0.02]) {
    P.put('timber', f, [x, yk + 0.2, 0.37], [0.06, 0.07, 0.62], c(), null, T_);
    P.put('timber', f, [x, yk + 0.02, 0.26], [0.05, 0.05, 0.5], c(), [-0.72, 0, 0], near(T_));
  }
  P.put('timber', f, [(x0 + x1) / 2, yk + 0.215, 0.66], [x1 - x0, 0.06, 0.06], c(), null, T_);
  const nb = Math.round((x1 - x0) / 0.17), bw = (x1 - x0) / nb;
  for (let i = 0; i < nb; i++) P.put('board', f, [x0 + (i + .5) * bw, yk + 0.36 + (i % 2) * 0.012, 0.4], [bw + (i % 2 ? 0.03 : -0.006), 0.018, 0.86], vary(mix(PAL.cedar, PAL.cedarGrey, .5), r, 0.08), [0.3, 0, 0], B_);
  P.put('snow', f, [(x0 + x1) / 2, yk + 0.47, 0.42], [x1 - x0 - 0.2, 0.22, 0.8], '#f4f7fb', [0.3, 0, 0]);
}
function genkan(P, f, xa, xb, y1, r) { // 格子戸: a glazed lattice door pair
  const w = xb - xa, lw = w / 2 + 0.02, lh = y1 - 0.06, c = () => vary(PAL.timberDark, r, 0.05);
  P.put('dark', f, [(xa + xb) / 2, y1 / 2, -0.07], [w, y1, 0.02], PAL.dark);
  P.put('timber', f, [(xa + xb) / 2, 0.022, 0.03], [w, 0.045, 0.16], c(), null, T_);
  const leaf = (xc, z) => {
    for (const s of [-1, 1]) P.put('timber', f, [xc + s * (lw / 2 - 0.03), 0.05 + lh / 2, z], [0.06, lh, 0.04], c(), null, T_);
    for (const y of [0.09, 0.7, lh + 0.02]) P.put('timber', f, [xc, y, z], [lw - 0.1, 0.06, 0.036], c(), null, T_);
    P.put('glass', f, [xc, 0.4 + lh / 2, z - 0.012], [lw - 0.1, lh - 0.7, 0.01], vary(PAL.paper, r, 0.03));
    P.put('board', f, [xc, 0.4, z - 0.006], [lw - 0.1, 0.56, 0.014], vary(PAL.cedar, r, 0.06), null, B_);
    for (let i = 1; i < 6; i++) P.put('lath', f, [xc - (lw - 0.1) / 2 + i * (lw - 0.1) / 6, 0.4 + lh / 2, z + 0.004], [0.022, lh - 0.7, 0.022], c(), null, near(T_));
  };
  leaf(xa + lw / 2, 0.03); leaf(xb - lw / 2, -0.01);
}
// ガラス戸 (12-09, b2-house): where the old house had paper screens on its veranda side, today's has aluminium glass
// doors (japan-look/README.md 1: every engawa seen was glazed, none paper): two or four leaves, a thin brown frame,
// one cross bar, panes that show the sky. Laid where a form asks for 'shoji'.
function glassDoors(P, f, xa, xb, y1, r) {
  const w = xb - xa, n = w > 1.5 ? 4 : 2, lw = w / n + 0.012, lh = y1 - 0.05, c = () => vary(PAL.glassFrame, r, 0.03);
  P.put('dark', f, [(xa + xb) / 2, y1 / 2, -0.07], [w, y1, 0.02], PAL.dark, null, near());
  P.put('flashing', f, [(xa + xb) / 2, 0.02, 0.02], [w, 0.04, 0.12], vary(PAL.glassFrame, r, 0.03), null, near());
  for (let i = 0; i < n; i++) { const xc = xa + (i + .5) * w / n, z = i % 2 ? -0.01 : 0.024;
    for (const s of [-1, 1]) P.put('flashing', f, [xc + s * (lw / 2 - 0.02), 0.04 + lh / 2, z], [0.04, lh, 0.035], c(), null, near());
    for (const [y, h] of [[0.07, 0.07], [lh * .42, 0.03], [lh + 0.02, 0.04]]) P.put('flashing', f, [xc, y, z], [lw - 0.06, h, 0.032], c(), null, near());
    P.put('glass', f, [xc, 0.07 + lh / 2, z - 0.008], [lw - 0.06, lh - 0.1, 0.008], vary(PAL.skyGlass, r, 0.025), null, near()); }
  // (the middle distance: the frame as one panel, the panes in front of it: the same band, a few boxes)
  P.put('flashing', f, [(xa + xb) / 2, 0.02 + lh / 2, 0.0], [w, lh + 0.04, 0.02], vary(PAL.glassFrame, r, 0.02), null, mid());
  P.put('glass', f, [(xa + xb) / 2, 0.07 + lh / 2, 0.012], [w - 0.12, lh - 0.1, 0.01], vary(PAL.skyGlass, r, 0.02), null, mid());
}
function shoji(P, f, xa, xb, y1, r) { // 障子 behind an open veranda
  const w = xb - xa, lw = w / 2 + 0.015, lh = y1 - 0.05, c = () => vary(PAL.pale, r, 0.05);
  P.put('dark', f, [(xa + xb) / 2, y1 / 2, -0.07], [w, y1, 0.02], PAL.dark);
  P.put('timber', f, [(xa + xb) / 2, 0.02, 0.02], [w, 0.04, 0.13], vary(PAL.timber, r, 0.05), null, T_);
  const leaf = (xc, z) => {
    for (const s of [-1, 1]) P.put('lath', f, [xc + s * (lw / 2 - 0.018), 0.04 + lh / 2, z], [0.036, lh, 0.03], c());
    for (const [y, h] of [[0.075, 0.07], [0.42, 0.04], [lh + 0.02, 0.045]]) P.put('lath', f, [xc, y, z], [lw - 0.07, h, 0.028], c());
    P.put('board', f, [xc, 0.25, z - 0.006], [lw - 0.072, 0.3, 0.012], vary(PAL.pale, r, 0.06));
    const ph = lh - 0.44, pw = lw - 0.072;
    P.put('paper', f, [xc, 0.44 + ph / 2, z - 0.01], [pw, ph, 0.005], vary(PAL.paper, r, 0.015));
    for (let i = 1; i < 4; i++) P.put('lath', f, [xc - pw / 2 + i * pw / 4, 0.44 + ph / 2, z], [0.012, ph, 0.014], c(), null, near());
    for (let i = 1; i < 6; i++) P.put('lath', f, [xc, 0.44 + i * ph / 6, z + 0.001], [pw, 0.012, 0.012], c(), null, near());
  };
  leaf(xa + lw / 2, 0.024); leaf(xb - lw / 2, -0.01);
}
function koshi(P, f, xa, xb, y0, y1, r) { // 出格子: the town house's lattice front, standing a little proud
  const w = xb - xa, xc = (xa + xb) / 2, c = () => vary(PAL.timberDark, r, 0.05);
  P.put('dark', f, [xc, (y0 + y1) / 2, -0.05], [w, y1 - y0, 0.02], PAL.dark);
  P.put('paper', f, [xc, (y0 + y1) / 2 + 0.1, -0.03], [w - 0.1, y1 - y0 - 0.5, 0.01], vary(PAL.paper, r, 0.02));
  P.put('timber', f, [xc, y0 + 0.05, 0.14], [w, 0.1, 0.3], c(), null, T_); P.put('timber', f, [xc, y1 - 0.03, 0.14], [w, 0.07, 0.3], c(), null, T_);
  P.put('board', f, [xc, y0 + 0.22, 0.24], [w - 0.04, 0.3, 0.03], vary(PAL.cedar, r, 0.06), null, B_);
  const n = Math.round(w / 0.07);
  for (let i = 0; i < n; i++) P.put('lath', f, [xa + (i + .5) * w / n, (y0 + y1) / 2 + 0.2, 0.24], [0.034, y1 - y0 - 0.48, 0.04], c(), null, near(T_));
  P.put('board', f, [xc, (y0 + y1) / 2 + 0.2, 0.24], [w - 0.04, y1 - y0 - 0.48, 0.03], mix(PAL.timberDark, PAL.paper, .15), null, mid());
}
function mushiko(P, f, xa, xb, y0, y1, r) { // 虫籠窓: the low upper storey's plastered slits
  const w = xb - xa, xc = (xa + xb) / 2, yc = (y0 + y1) / 2, h = y1 - y0;
  P.put('dark', f, [xc, yc, 0.01], [w, h, 0.02], PAL.dark);
  const n = Math.max(3, Math.round(w / 0.16));
  for (let i = 0; i <= n; i++) P.put('plaster', f, [xa + i * w / n, yc, 0.05], [0.07, h, 0.06], vary(PAL.plaster, r, 0.02), null, W_);
  for (const s of [-1, 1]) P.put('plaster', f, [xc, yc + s * (h / 2 + 0.03), 0.06], [w + 0.14, 0.07, 0.08], vary(PAL.plaster, r, 0.02), null, W_);
}

const SIDING = { battens: false, row: 0.2, siding: true };
// ---- one bay between two posts (f: wall frame, origin at the storey's floor; S: { h (bay height), yk (head) }) ----
function fillBay(P, f, xa, xb, type, S, r) {
  const { h, yk } = S, xc = (xa + xb) / 2, w = xb - xa, tc = () => vary(PAL.timber, r, 0.06);
  const plaster = (y0, y1) => y1 - y0 > 0.02 && P.put('plaster', f, [xc, (y0 + y1) / 2, 0], [w + 0.01, y1 - y0, 0.05], vary(PAL.plaster, r, 0.025, 0.03), [0, 0, r.jit(0.002)], W_);
  const head = () => { P.put('timber', f, [xc, yk, 0.02], [w, 0.09, 0.1], tc(), null, T_); plaster(yk + 0.045, h); }; // 鴨居/長押 line
  const top = yk - 0.045;
  switch (type) {
    case 'board': layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: h }, [], r); break;
    case 'upright': layUpright(P, f, { x0: xa, x1: xb, y0: 0, y1: h }, r); break;
    case 'half': case 'plaster': case 'low': {
      const hy = type === 'half' ? Math.min(0.95, h * .45) : type === 'low' ? Math.min(0.55, h * .3) : 0;
      if (hy) layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: hy }, [], r);
      P.put('timber', f, [xc, hy + 0.035, 0.015], [w, 0.07, 0.09], tc(), null, T_);
      plaster(hy + 0.07, h); break; }
    case 'window': { head(); const o = { x0: xc - Math.min(0.56, w / 2 - .2), x1: xc + Math.min(0.56, w / 2 - .2), y0: Math.min(0.98, top - .7), y1: Math.min(1.62, top - .08) };
      // (b2-house: boards to the sill and plaster above, the design's light wall over deep wood; it was boards to the head)
      layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: o.y0 - .06 }, [], r, { battens: false }); P.put('timber', f, [xc, o.y0 - .03, 0.015], [w, 0.06, 0.08], tc(), null, T_);
      plaster(o.y0, top); latticeWindow(P, f, o, r); break; }
    case 'sash': case 'sashBoard': { // a glazed window in plaster (or boards) over a low board band
      const o = { x0: xc - Math.min(0.62, w / 2 - .22), x1: xc + Math.min(0.62, w / 2 - .22), y0: Math.min(0.9, h * .4), y1: Math.min(h - .35, 1.9) };
      if (type === 'sashBoard') layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: h }, [o], r);
      else { const hy = Math.min(0.6, o.y0 - .2); layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: hy }, [], r, { battens: false });
        P.put('timber', f, [xc, hy + 0.03, 0.015], [w, 0.06, 0.08], tc(), null, T_);
        plaster(hy + .06, o.y0 - .04); plaster(o.y1 + .04, h);
        for (const [a, b] of [[xa, o.x0 - .03], [o.x1 + .03, xb]]) if (b - a > .03) P.put('plaster', f, [(a + b) / 2, (o.y0 + o.y1) / 2, 0], [b - a + .01, o.y1 - o.y0 + .1, 0.05], vary(PAL.plaster, r, 0.025), null, W_); }
      sashWindow(P, f, o, r); break; }
    case 'high': { // boards to the eaves, a small window above the drift
      const o = { x0: xc - Math.min(0.4, w / 2 - .25), x1: xc + Math.min(0.4, w / 2 - .25), y0: h - 0.95, y1: h - 0.45 };
      layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: h }, [o], r); latticeWindow(P, f, o, r); break; }
    case 'door': head(); slidingDoor(P, f, xa, xb, top, r); break;
    case 'doorPlain': head(); slidingDoor(P, f, xa, xb, top, r, { canopy: false }); break;
    case 'genkan': head(); genkan(P, f, xa, xb, top, r); break;
    case 'shoji': head(); glassDoors(P, f, xa, xb, top, r); break; // (the paper screens are glass doors now: glassDoors)
    case 'koshi': head(); koshi(P, f, xa, xb, 0, top, r); break;
    case 'mushiko': { const o0 = h * .3, o1 = h * .78; plaster(0, o0); plaster(o1, h); mushiko(P, f, xa + .2, xb - .2, o0, o1, r);
      for (const [a, b] of [[xa, xa + .2], [xb - .2, xb]]) P.put('plaster', f, [(a + b) / 2, (o0 + o1) / 2, 0], [b - a + .01, o1 - o0, 0.05], vary(PAL.plaster, r, 0.025), null, W_); break; }
    case 'open': head(); P.put('dark', f, [xc, top / 2, -0.4], [w, top, 0.02], PAL.dark); break;
    // a post-war house's pale siding (サイディング) with no frame showing, aluminium windows and a panel door
    case 'siding': layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: h }, [], r, SIDING); break;
    case 'sidingSash': case 'sidingTall': { const o = { x0: xc - Math.min(type === 'sidingTall' ? .45 : .68, w / 2 - .25), x1: xc + Math.min(type === 'sidingTall' ? .45 : .68, w / 2 - .25), y0: type === 'sidingTall' ? .25 : Math.min(.85, h * .35), y1: Math.min(h - .4, 1.95) };
      layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: h }, [o], r, SIDING); sashWindow(P, f, o, r, { bars: 1, frame: PAL.alu }); break; }
    case 'sidingDoor': { const dh = Math.min(2.05, h - .3), o = { x0: xc - .48, x1: xc + .48, y0: 0, y1: dh };
      layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: h }, [o], r, SIDING);
      P.put('dark', f, [xc, dh / 2, -0.04], [.96, dh, .02], PAL.dark);
      P.put('board', f, [xc - .1, dh / 2, 0.01], [.72, dh - .06, .04], vary(PAL.door, r, .05));
      P.put('glass', f, [xc + .36, dh * .55, 0.0], [.2, dh * .75, .01], vary(PAL.glass, r, .03));
      for (const s of [-1, 1]) P.put('flashing', f, [xc + s * .5, dh / 2, .02], [.05, dh, .07], PAL.alu);
      P.put('flashing', f, [xc, dh + .025, .02], [1.05, .05, .07], PAL.alu); break; }
    // (12-09, b2-house) a garage's or a barn's steel cladding (波板) in the house's own wall colour, and its roller shutter
    case 'sheet': { const n = Math.max(2, Math.round(w / 0.12)), bw = w / n;
      for (let i = 0; i < n; i++) P.put('flashing', f, [xa + (i + .5) * bw, h / 2, 0.012 + (i % 2) * 0.012], [bw - 0.004, h, 0.016], vary(PAL.plaster, r, 0.015, 0.02), null, near(W_));
      P.put('flashing', f, [xc, h / 2, 0.018], [w, h, 0.03], vary(PAL.plaster, r, 0.01), null, mid(W_)); break; }
    case 'shutter': { const dh = Math.min(2.25, h - .2), sw = w - .3;
      P.put('dark', f, [xc, dh / 2, -0.04], [sw, dh, .02], PAL.dark);
      const rows = Math.round(dh / 0.09);
      for (let j = 0; j < rows; j++) P.put('flashing', f, [xc, (j + .5) * dh / rows, 0.02 + (j % 2) * 0.006], [sw - .04, dh / rows - 0.008, 0.02], vary('#a9aca9', r, 0.02), null, near());
      P.put('flashing', f, [xc, dh / 2, 0.025], [sw - .04, dh, 0.03], vary('#a9aca9', r, 0.01), null, mid());
      P.put('flashing', f, [xc, dh + .12, 0.06], [sw + .1, .24, .14], vary(PAL.alu, r, .02));                 // the roll's box
      for (const s of [-1, 1]) P.put('flashing', f, [xc + s * (sw / 2 + .03), dh / 2, 0.04], [.06, dh, .07], vary(PAL.alu, r, .02)); // its guides
      for (const [a, b] of [[xa, xc - sw / 2 - .06], [xc + sw / 2 + .06, xb]]) if (b - a > .02) P.put('flashing', f, [(a + b) / 2, h / 2, 0.018], [b - a, h, 0.03], vary(PAL.plaster, r, 0.01), null, W_);
      P.put('flashing', f, [xc, (dh + .24 + h) / 2, 0.018], [w, h - dh - .24, 0.03], vary(PAL.plaster, r, 0.01), null, W_); break; }
    case 'shop': { // a glazed shop front under a board fascia
      const tp = Math.min(2.25, h - .3); P.put('dark', f, [xc, tp / 2, -0.05], [w, tp, .02], PAL.dark);
      P.put('glass', f, [xc, tp / 2 + .2, -0.01], [w - .06, tp - .4, .01], vary(PAL.glass, r, .03));
      P.put('flashing', f, [xc, .18, .02], [w, .36, .06], vary(PAL.aluDark, r, .03));
      for (const x of [xa + .03, xc, xb - .03]) P.put('flashing', f, [x, tp / 2, .03], [.05, tp, .06], PAL.alu);
      P.put('flashing', f, [xc, tp, .03], [w, .06, .06], PAL.alu);
      layBoards(P, f, { x0: xa, x1: xb, y0: tp + .03, y1: h }, [], r, SIDING); break; }
    default: throw new Error('unknown bay ' + type);
  }
}

// ---- kura wall dressing (thick white plaster, なまこ壁 skirt, the earthen door or a barred window) ----
function kuraWall(P, f, len, S, r, side) {
  const { h, skirt = 1.16, sheath = 0 } = S, white = () => vary(PAL.kuraWhite, r, 0.015, 0.02);
  P.put('plaster', f, [len / 2, h / 2, 0], [len, h, 0.16], white(), null, W_);
  if (sheath && side !== 'door') { // 鞘板: a snow-country kura's wall cased in boards to well above the drifts
    const hs = h * sheath; layUpright(P, f, { x0: -0.1, x1: len + 0.1, y0: 0, y1: hs }, r, { z: 0.08 });
    P.put('timber', f, [len / 2, hs * .5, 0.15], [len + 0.2, 0.08, 0.05], vary(PAL.timber, r, 0.05), null, near(T_));
  } else {
  const x0 = -0.08, x1 = len + 0.08, rows = Math.max(2, Math.round(skirt / 0.3)), cols = Math.round((x1 - x0) / 0.3), cw = (x1 - x0) / cols, ch = skirt / rows;
  const gap = x => side === 'door' && Math.abs(x - len / 2) < 1.36;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (!gap(x0 + (i + .5) * cw))
    P.put('tileBox', f, [x0 + (i + .5) * cw, (j + .5) * ch, 0.086], [cw - 0.036, ch - 0.036, 0.016], vary('#7b8086', r, 0.06), [r.jit(0.01), r.jit(0.01), r.jit(0.004)], near());
  for (const [a, b] of side === 'door' ? [[x0, len / 2 - 1.36], [len / 2 + 1.36, x1]] : [[x0, x1]]) P.put('tileBox', f, [(a + b) / 2, skirt / 2, 0.086], [b - a, skirt, 0.02], mix('#7b8086', PAL.kuraWhite, .3), null, mid());
  for (let i = 0; i <= cols; i++) if (!gap(x0 + i * cw)) P.put('plaster', f, [x0 + i * cw, skirt / 2, 0.092], [0.04, skirt, 0.04], white(), null, near(W_));
  for (let j = 0; j <= rows; j++) for (const [a, b] of side === 'door' ? [[x0, len / 2 - 1.3], [len / 2 + 1.3, x1]] : [[x0, x1]]) P.put('plaster', f, [(a + b) / 2, j * ch, 0.094], [b - a, 0.04, 0.046], white(), null, near(W_));
  P.put('plaster', f, [len / 2, skirt + 0.04, 0.1], [x1 - x0 + 0.06, 0.07, 0.08], white(), null, W_);
  }
  for (const [hh, d, y] of [[0.2, 0.23, h - 0.34], [0.2, 0.31, h - 0.14]]) P.put('plaster', f, [len / 2, y, 0.02], [len + d, hh, d], white(), null, W_); // 鉢巻 cornice steps
  const xc = len / 2;
  if (side === 'door') {
    P.put('dark', f, [xc, 1.0, 0.085], [0.95, 2.0, 0.02], PAL.dark);
    for (let k = 0; k < 2; k++) { const g = 0.07 + k * 0.07, z = 0.13 - k * 0.025; // 掛子塗り stepped jamb
      for (const s of [-1, 1]) P.put('plaster', f, [xc + s * (0.475 + g - 0.035), 1.02, z], [0.07, 2.04 + g * 2 - 0.07, 0.1], white(), null, W_);
      P.put('plaster', f, [xc, 2.0 + g - 0.035, z], [0.95 + g * 2, 0.07, 0.1], white(), null, W_); }
    for (const s of [-1, 1]) { // the thick earthen doors, swung open against the wall
      P.put('plaster', f, [xc + s * 1.0, 1.02, 0.15], [0.56, 2.0, 0.13], white(), null, W_); P.put('plaster', f, [xc + s * 1.0, 1.02, 0.2], [0.42, 1.86, 0.06], white(), null, near(W_));
      for (const y of [1.5, 0.5]) P.put('lath', f, [xc + s * 0.72, y, 0.19], [0.03, 0.12, 0.05], PAL.dark, null, near());
    }
    for (let i = 0; i < 6; i++) P.put('board', f, [xc - 0.4 + i * 0.16, 1.0, 0.1], [0.15, 1.96, 0.02], vary(PAL.timber, r, 0.07), null, T_);
    for (const y of [0.45, 1.55]) P.put('timber', f, [xc, y, 0.115], [0.94, 0.07, 0.025], vary(PAL.timberDark, r, 0.05), null, near(T_));
  } else if (side === 'window') {
    const y = h - 1.15;
    P.put('dark', f, [xc, y, 0.085], [0.5, 0.6, 0.02], PAL.dark);
    for (const s of [-1, 1]) { P.put('plaster', f, [xc + s * 0.29, y, 0.12], [0.08, 0.76, 0.1], white(), null, W_); P.put('plaster', f, [xc + s * 0.6, y, 0.14], [0.3, 0.66, 0.1], white(), null, W_); }
    for (const s of [-1, 1]) P.put('plaster', f, [xc, y + s * 0.34, 0.12], [0.66, 0.08, 0.1], white(), null, W_);
    for (let i = 0; i < 4; i++) P.put('lath', f, [xc - 0.18 + i * 0.12, y, 0.1], [0.022, 0.6, 0.022], PAL.dark, null, near());
  }
}

// ---- the building ----
// spec: { seed, W, D, nx, nz, top, rise, eave, over, roof: 'gable'|'hip'|'irimoya', style: 'minka'|'kura'|'modern',
//   storeys (1|2), h1 (the ground storey's height, two storeys), sides: { S, E, N, W: [bay types] }, upper: {…},
//   extras: [...], x, z, rot (the body's place in the house frame), ground (its floor, default G) }
export function buildHouse(P, spec) {
  const r = rng(spec.seed), S = { h0: .32, eave: .9, over: .7, roof: 'gable', style: 'minka', storeys: 1, ground: G, gableFrac: .42, x: 0, z: 0, rot: 0, ...spec };
  const kura = S.style === 'kura', siding = S.style === 'siding', modern = S.style === 'modern' || siding, poured = modern || S.raised;
  const base = new THREE.Matrix4().makeRotationY(S.rot).setPosition(S.x, 0, S.z), fr = m => m.premultiply(base);
  const { W, D, eave: e } = S, hw = W / 2, hd = D / 2, g = S.ground;
  const ys = g + S.h0 + (kura || poured ? 0 : 0.14);
  // the roof's pitch from the plain form's eave and ridge; the wall plate sits where the roof passes over the wall
  const run = D / 2 + e, p = Math.atan2(S.rise, run), tp = Math.tan(p), yPlate = S.top + e * tp;
  const wallTop = yPlate - (kura ? 0.04 : 0.24), H = wallTop - ys;
  const sides = [
    { key: 'S', o: V(-hw, 0, hd), n: V(0, 0, 1), len: W, bays: S.nx, long: true },
    { key: 'E', o: V(hw, 0, hd), n: V(1, 0, 0), len: D, bays: S.nz, long: false },
    { key: 'N', o: V(hw, 0, -hd), n: V(0, 0, -1), len: W, bays: S.nx, long: true },
    { key: 'W', o: V(-hw, 0, -hd), n: V(-1, 0, 0), len: D, bays: S.nz, long: false },
  ];
  const tc = () => vary(PAL.timber, r, 0.06);
  const storeys = S.storeys === 2 ? [{ y: ys, h: S.h1 - 0.12, types: S.sides }, { y: ys + S.h1, h: H - S.h1, types: S.upper || S.sides }] : [{ y: ys, h: H, types: S.sides }];
  for (const s of sides) {
    const gF = fr(wallFrame(s.o.clone().setY(g), s.n));
    if (kura) {
      let x = -0.12; while (x < s.len + 0.12) { let w = Math.min(r.range(.5, .9), s.len + 0.12 - x); if (s.len + 0.12 - x - w < 0.3) w = s.len + 0.12 - x;
        P.put('cut', gF, [x + w / 2, S.h0 / 2 - 0.05, 0.03], [w - 0.008, S.h0 + 0.1, 0.34], vary(PAL.stone, r, 0.07)); x += w; }
      const fk = fr(wallFrame(s.o.clone().setY(ys).addScaledVector(V(0, 1, 0).cross(s.n), s.long ? -0.08 : 0.08), s.n));
      kuraWall(P, fk, s.long ? s.len + 0.16 : s.len - 0.16, { h: H, skirt: S.skirt, sheath: S.sheath }, r, S.sides[s.key][0]);
      continue;
    }
    if (S.sides[s.key] === 'none') continue; // (a wing's side against the main house)
    if (poured) layBase(P, gF, s.len, S.h0, r); else { layStones(P, gF, s.len, S.h0, r);
      P.put('timber', gF, [s.len / 2, S.h0 + 0.07, 0], [s.len + (s.long ? 0.15 : -0.15), 0.14, 0.15], tc(), null, T_); } // 土台
    if (S.raised && s.key === (S.garage || 'S')) { // 高床: the raised concrete storey's shutter (a store or a garage under the house)
      P.put('dark', gF, [s.len * .35, S.h0 * .42, 0.15], [Math.min(2.6, s.len * .45), S.h0 * .78, .02], PAL.dark);
      P.put('flashing', gF, [s.len * .35, S.h0 * .42, 0.17], [Math.min(2.6, s.len * .45) - .1, S.h0 * .74, .03], vary('#9c9e9c', r, .03)); }
    storeys.forEach((st, k) => {
      const f = fr(wallFrame(s.o.clone().setY(st.y), s.n)), types = st.types[s.key], ken = s.len / s.bays, yk = Math.min(1.85, st.h - 0.42);
      for (let i = 0; i < s.bays; i++) {
        const sz = i === 0 ? 0.15 : 0.13;
        if (siding) { fillBay(P, f, i * ken - (i ? 0 : .06), (i + 1) * ken + (i === s.bays - 1 ? .06 : 0), types[i % types.length], { h: st.h, yk }, r); continue; }
        P.put('timber', f, [i * ken, st.h / 2, 0], [sz, st.h, sz], tc(), null, T_);                                                          // 柱
        fillBay(P, f, i * ken + 0.065, (i + 1) * ken - 0.065, types[i % types.length], { h: st.h, yk }, r);
      }
      if (siding) { P.put('board', f, [-.05, st.h / 2, .035], [.12, st.h + .02, .05], vary(PAL.plaster, r, .01), null, W_); // corner trim, the storey's band
        if (k === 0 && storeys.length > 1) P.put('board', f, [s.len / 2, st.h + 0.06, 0.03], [s.len + 0.12, 0.12, 0.05], vary(PAL.plaster, r, .01), null, W_); return; }
      if (k === 0 && storeys.length > 1) P.put('timber', f, [s.len / 2, st.h + 0.06, 0.01], [s.len + 0.1, 0.12, 0.17], tc(), null, T_);       // 胴差
    });
    if (siding) continue;
    if (s.long) P.put('timber', fr(wallFrame(s.o.clone().setY(ys), s.n)), [s.len / 2, H + 0.12, 0], [s.len + 0.3, 0.24, 0.15], tc(), null, T_); // 桁
    else P.put('timber', fr(wallFrame(s.o.clone().setY(ys), s.n)), [s.len / 2, H + 0.1, 0], [s.len + 0.44, 0.2, 0.16], tc(), null, T_);         // 梁
  }
  P.put('dark', base, [0, ys + H / 2, 0], [W - 0.16, H, D - 0.16], PAL.dark);
  // the eave's shadow on the wall, a crisp dark band under the roof: from a little way off it is what separates a
  // roof from its wall at a glance (the map's shadow texel is too coarse to draw it)
  for (const s of sides) if (S.sides[s.key] !== 'none') P.put('dark', fr(wallFrame(s.o.clone().setY(ys), s.n)), [s.len / 2, H - (kura ? .2 : .1), kura ? .13 : .045], [s.len + (kura ? .3 : .1), kura ? .32 : .5, .02], PAL.eaveShade);
  P.put('proxy', base, [0, ys + H / 2, 0], [W - 0.1, H, D - 0.1], '#000');

  const roof = layRoofOver(P, fr, base, { ...S, yPlate, wallTop, pitch: p }, r, sides);
  // gables of a gable roof: plaster (or boards) triangle, struts and tie beams, the hanging fish 懸魚
  if (S.roof === 'gable') for (const s of sides) if (!s.long) {
    const yb = wallTop + (kura ? 0.04 : 0.2), Hg = yPlate - yb + hd * tp - 0.01, f = fr(wallFrame(s.o.clone().setY(yb), s.n));
    const boards = S.gable === 'boards';
    P.put('prism', f, [D / 2, -0.01, kura ? 0 : -0.01], [D + (kura ? 0.16 : 0.2), Hg + 0.03, kura ? 0.16 : 0.06], vary(kura ? PAL.kuraWhite : PAL.plaster, r, 0.02), null, W_);
    if (boards) { const n = Math.round(D / 0.2); for (let i = 0; i < n; i++) { const x = (i + .5) * D / n, h = Hg * (1 - Math.abs(x - D / 2) / (D / 2)) - 0.05; if (h > 0.1) P.put('board', f, [x, h / 2, 0.03 + (i % 2) * 0.008], [D / n - 0.006, h, 0.02], vary(mix(PAL.cedar, PAL.cedarGrey, r() * .4), r, 0.07), null, B_); } }
    if (kura) { P.put('dark', f, [D / 2, Hg * 0.36, 0.085], [0.4, 0.45, 0.02], PAL.dark); for (const k of [-1, 1]) P.put('plaster', f, [D / 2 + k * 0.24, Hg * 0.36, 0.1], [0.08, 0.6, 0.08], vary(PAL.kuraWhite, r, 0.02), null, W_);
      for (const k of [-1, 1]) P.put('plaster', f, [D / 2, Hg * 0.36 + k * 0.27, 0.1], [0.56, 0.08, 0.08], vary(PAL.kuraWhite, r, 0.02), null, W_); continue; }
    if (siding) continue;
    if (!boards) {
      for (let k = -3; k <= 3; k++) { const x = k * D / 6, h = Hg * (1 - Math.abs(x) / hd) - 0.16; if (h > 0.25) P.put('timber', f, [D / 2 + x, h / 2, 0.03], [k ? 0.1 : 0.13, h, 0.1], tc(), null, T_); } // 束
      for (const y of [0.62, 1.22]) { const half = hd * (1 - y / Hg) - 0.2; if (half > 0.4) P.put('timber', f, [D / 2, y, 0.02], [half * 2, 0.1, 0.085], tc(), null, T_); }     // 貫
    } else P.put('dark', f, [D / 2, Hg * .45, 0.05], [0.5, 0.35, 0.03], PAL.dark); // a vent
    P.put('board', f, [D / 2, Hg - 0.42, S.over + 0.045], [0.26, 0.42, 0.035], vary(PAL.timberDark, r, 0.05), null, T_);                                          // 懸魚
    P.put('board', f, [D / 2, Hg - 0.66, S.over + 0.05], [0.14, 0.16, 0.03], vary(PAL.timberDark, r, 0.05), [0, 0, Math.PI / 4], near(T_));
  }
  for (const ex of S.extras || []) extra(P, fr, sides, ex, { ...S, ys, H, kura, siding, ridgeY: roof.ridgeY }, r);
  return { ridgeY: roof.ridgeY, ys, H, yPlate };
}

// the roof over the body: gable, hip or hip-and-gable
function layRoofOver(P, fr, base, S, r, sides) {
  const { W, D, eave: e, over, rise, top, pitch: p } = S, kura = S.style === 'kura', metal = !!S.metal;
  const cp = Math.cos(p), sp = Math.sin(p), run = D / 2 + e, L = run / cp;
  const ridgeY = top + rise + 0.08 / cp, Le = W + 2 * e, soffit = kura ? PAL.kuraWhite : null, rafters = !kura;
  const eaveY = ridgeY - L * sp;
  if (S.roof === 'gable') {
    const Wr = W + 2 * over;
    for (const d of [1, -1]) layRoof(P, fr(slopeFrame(V(-d * Wr / 2, ridgeY, 0), V(0, 0, d), p)), () => [0, Wr], L, r,
      { rafters, soffit, metal, barges: [{ side: -1, z0: 0, z1: L }, { side: 1, z0: 0, z1: L }] });
    layRidge(P, fr(new THREE.Matrix4().setPosition(-Wr / 2 + 0.04, ridgeY + 0.03, 0)), Wr - 0.08, r, { courses: kura ? 4 : 3, metal });
    if (!kura) for (const z of [0, -D / 2 * .52, D / 2 * .52])                                                         // 棟木 + 母屋 ends carry the gable overhang
      P.put('timber', base, [0, S.yPlate + (D / 2 - Math.abs(z)) * Math.tan(p) - 0.085, z], [Wr - 0.12, 0.15, 0.13], vary(PAL.timber, r, 0.06), null, T_);
    return { ridgeY };
  }
  const corner = (sx, sz) => V(sx * Le / 2, eaveY + 0.03, sz * run);
  if (S.roof === 'hip') {
    const Lr = Math.max(0.4, W - D);
    for (const d of [1, -1]) layRoof(P, fr(slopeFrame(V(-d * Le / 2, ridgeY, 0), V(0, 0, d), p)), z => [Le / 2 - Lr / 2 - z * cp, Le / 2 + Lr / 2 + z * cp], L, r, { rafters, metal });
    for (const s of [1, -1]) layRoof(P, fr(slopeFrame(V(s * Lr / 2, ridgeY, 0), V(s, 0, 0), p)), z => [-z * cp, z * cp], L, r, { rafters, metal });
    layRidge(P, fr(new THREE.Matrix4().setPosition(-Lr / 2 - 0.15, ridgeY + 0.03, 0)), Lr + 0.3, r, { courses: 2, scale: .85, metal });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) layHip(P, corner(sx, sz).applyMatrix4(base), V(sx * Lr / 2, ridgeY + 0.03, 0).applyMatrix4(base), r, { metal });
    return { ridgeY };
  }
  // 入母屋: a hip below, a gable above. The gable's foot lies zb down the slope; above it the long planes keep the
  // gable's width Wg, below it they widen to the eaves along the hips, and the ends are hips up to the gable's foot.
  const zb = L * S.gableFrac, Wg = Le - 2 * (L - zb) * cp, yb = ridgeY - zb * sp, half = z => z < zb ? Wg / 2 : Wg / 2 + (z - zb) * cp;
  for (const d of [1, -1]) layRoof(P, fr(slopeFrame(V(-d * Le / 2, ridgeY, 0), V(0, 0, d), p)), z => [Le / 2 - half(z), Le / 2 + half(z)], L, r,
    { rafters, metal, barges: [{ side: -1, z0: 0, z1: zb }, { side: 1, z0: 0, z1: zb }] });
  for (const s of [1, -1]) layRoof(P, fr(slopeFrame(V(s * Wg / 2, yb, 0), V(s, 0, 0), p)), z => [-(zb + z) * cp, (zb + z) * cp], L - zb, r, { rafters, metal });
  layRidge(P, fr(new THREE.Matrix4().setPosition(-Wg / 2 + 0.04, ridgeY + 0.03, 0)), Wg - 0.08, r, { courses: 3, metal });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) layHip(P, corner(sx, sz).applyMatrix4(base), V(sx * (Wg / 2 - 0.05), yb + 0.05, sz * zb * cp).applyMatrix4(base), r, { metal });
  for (const sx of [-1, 1]) { // the gable wall above the hips: plaster with its timbers, a smoke vent, the barge's fish
    const f = fr(wallFrame(V(sx * (Wg / 2 - 0.25), yb - 0.05, sx * zb * cp), V(sx, 0, 0))), w = 2 * zb * cp, Hg = ridgeY - yb - 0.05;
    P.put('prism', f, [w / 2, 0, -0.02], [w + 0.1, Hg, 0.08], vary(PAL.plaster, r, 0.02), null, W_);
    for (let k = -2; k <= 2; k++) { const x = k * w / 6, h = Hg * (1 - Math.abs(x) / (w / 2)) - 0.12; if (h > 0.2) P.put('timber', f, [w / 2 + x, h / 2, 0.03], [0.1, h, 0.09], vary(PAL.timber, r, 0.06), null, T_); }
    P.put('timber', f, [w / 2, Hg * .3, 0.03], [w * .7, 0.1, 0.08], vary(PAL.timber, r, 0.06), null, T_);
    P.put('dark', f, [w / 2, Hg * .55, 0.05], [0.7, 0.4, 0.02], PAL.dark);
    for (let i = 0; i < 6; i++) P.put('lath', f, [w / 2 - 0.3 + i * 0.12, Hg * .55, 0.07], [0.03, 0.4, 0.03], vary(PAL.timberDark, r, 0.05), null, near(T_));
    P.put('board', f, [w / 2, Hg - 0.4, 0.3], [0.26, 0.42, 0.035], vary(PAL.timberDark, r, 0.05), null, T_);
    P.put('board', f, [w / 2, 0.02, 0.06], [w + 0.2, 0.08, 0.1], vary(PAL.timberDark, r, 0.05), null, T_); // the gable's sill over the hips
  }
  return { ridgeY };
}

// ---- extras: a pent roof (庇) along part of a side, a veranda (縁側) under one, a canopy over a door, a louvre ----
function extra(P, fr, sides, e, S, r) {
  const tc = () => vary(PAL.timber, r, 0.06);
  if (e.type === 'louvre') { // 煙出し on the ridge
    const lf = fr(new THREE.Matrix4().setPosition(e.x || 0, S.ridgeY - .05, 0));
    P.put('timber', lf, [0, 0.3, 0], [1.6, 0.6, 0.9], tc(), null, T_);
    for (let i = 0; i < 7; i++) for (const sz of [-1, 1]) P.put('lath', lf, [-0.6 + i * 0.2, 0.35, sz * 0.46], [0.05, 0.36, 0.04], vary(PAL.timberDark, r, 0.05), null, near(T_));
    for (const d of [1, -1]) layRoof(P, lf.clone().multiply(slopeFrame(V(-d * 1.1, .85, 0), V(0, 0, d), 0.45)), () => [0, 2.2], 0.85, r, { rafters: false, barges: [] });
    layRidge(P, lf.clone().multiply(new THREE.Matrix4().setPosition(-1.05, .88, 0)), 2.1, r, { courses: 1, scale: .6, ends: false });
    return;
  }
  const s = sides.find(q => q.key === e.side), f = fr(wallFrame(s.o.clone().setY(S.ys), s.n)), ken = s.len / s.bays;
  const xa = e.from * ken - (e.pad ?? 0.2), xb = e.to * ken + (e.pad ?? 0.2), len = xb - xa;
  if (e.type === 'pent' || e.type === 'engawa' || e.type === 'canopy') {
    const depth = e.depth, pitch = e.pitch, yA = e.y, Ll = depth / Math.cos(pitch);
    const origin = s.o.clone().setY(S.ys + yA).addScaledVector(V(0, 1, 0).cross(s.n), xa).addScaledVector(s.n, S.kura ? 0.1 : 0.07);
    const lf = fr(slopeFrame(origin, s.n, pitch));
    const metal = e.metal ?? !!S.metal;
    layRoof(P, lf, () => [0, len], Ll, r, { z0: 0.06, metal });
    const n = Math.max(1, Math.round(len / 0.3)); // のし瓦 where the pent meets the wall (a steel one: its flashing)
    if (metal) P.put('flashing', lf, [len / 2, 0.06, 0.06], [len, 0.08, 0.16], vary(PAL.tileDark, r, 0.03), null, R_);
    else { P.put('plaster', lf, [len / 2, 0.05, 0.035], [len, 0.11, 0.08], vary(PAL.kuraWhite, r, 0.02));
      for (let i = 0; i < n; i++) P.put('tileBox', lf, [(i + .5) * len / n, 0.115, 0.08], [len / n - 0.004, 0.036, 0.17], vary(PAL.tile, r, 0.07), [0.12 + r.jit(0.01), r.jit(0.006), 0], R_); }
    if (e.type === 'canopy' || (e.type === 'pent' && !e.posts)) { // on brackets
      const k = Math.max(2, Math.round(len / 1.8)); for (let i = 0; i < k; i++) { const x = xa + 0.12 + i * (len - 0.24) / (k - 1);
        P.put('timber', f, [x, yA - 0.26, depth * .4], [0.08, 0.09, depth * .7], tc(), null, T_); P.put('timber', f, [x, yA - 0.5, depth * .3], [0.07, 0.07, depth * .7], tc(), [-0.85, 0, 0], near(T_)); }
      return;
    }
    const zp = depth - 0.25, yb = yA - zp * Math.tan(pitch) - 0.17;
    const posts = Math.max(1, Math.round(len / 1.9));
    for (let i = 0; i <= posts; i++) {
      const x = xa + 0.2 + i * (len - 0.4) / posts;
      P.put('timber', f, [x, (yb - 0.06) / 2 - 0.03, zp], [0.1, yb + 0.06, 0.1], tc(), null, T_);
      P.put(r.pick(STONES), f, [x, -S.ys + S.ground + 0.04, zp], [0.3, 0.16, 0.3], vary(PAL.stone, r, 0.07), [0, r() * 6, 0]);                     // 束石
      P.put('timber', f, [x, yb - 0.02, zp / 2], [0.07, 0.09, zp], tc(), null, near(T_));                                                           // tie back to the wall
    }
    P.put('timber', f, [xa + len / 2, yb + 0.06, zp], [len + 0.1, 0.12, 0.1], tc(), null, T_);                                                       // 軒桁
    P.put('proxy', f, [xa + len / 2, yb, zp / 2], [len, 0.1, zp], '#000');
    if (e.type !== 'engawa') return;
    // the veranda closed in glass doors between its posts (b2-house): the bright band along the ground floor
    for (let i = 0; i < posts; i++) { const a = xa + 0.2 + i * (len - 0.4) / posts + 0.06, b = xa + 0.2 + (i + 1) * (len - 0.4) / posts - 0.06;
      glassDoors(P, f.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, zp + 0.02)), a, b, yb - 0.06, r); }
    const fy = -0.06, rows = 8, bw = (zp - 0.16) / rows;
    for (const x of [xa + 0.2, xa + len - 0.2]) P.put('timber', f, [x, (fy - S.ys + S.ground) / 2, zp], [0.09, S.ys - S.ground - 0.14, 0.09], tc(), null, T_); // 束
    P.put('timber', f, [xa + len / 2, fy, zp - 0.04], [len - 0.1, 0.11, 0.07], tc(), null, T_);                                                      // 縁框
    for (let j = 0; j < rows; j++) { let a = xa + 0.06; while (a < xb - 0.06) { let l = Math.min(r.range(1.4, 2.6), xb - 0.06 - a); if (xb - 0.06 - a - l < 0.5) l = xb - 0.06 - a;
      P.put('board', f, [a + l / 2, fy + 0.042 + r.jit(0.0015), 0.08 + (j + .5) * bw], [l - 0.004, 0.028, bw - 0.004], vary(mix(PAL.pale, PAL.cedar, .35), r, 0.07)); a += l; } }
    P.put('dark', f, [xa + len / 2, (fy - S.ys + S.ground) / 2, zp / 2], [len - 0.3, S.ys - S.ground - 0.1, zp - 0.2], '#3a3028');
    P.put('stone', f, [xa + len * 0.45, -S.ys + S.ground + 0.1, zp + 0.42], [1.25, 0.3, 0.6], vary(PAL.stone, r, 0.06), [0, 0.05, 0]); // 沓脱石
  } else if (e.type === 'porch') { // 風除室: a glazed box over the door against the drifts, aluminium framed, a flat steel lid
    const y0 = -S.ys + S.ground, top = e.h ?? 2.3, d = e.depth ?? 1.3, hh = top - y0, xc = xa + len / 2, a = () => vary(PAL.alu, r, .02), pane = () => vary('#71878e', r, .03); // (the porch's glass a little paler: it shows the sky)
    P.put('cut', f, [xc, y0 + .06, d / 2], [len + .1, .14, d + .1], vary(PAL.concrete, r, .04));
    P.put('glass', f, [xc, y0 + .14 + (hh - .3) / 2, d], [len - .06, hh - .3, .02], pane());
    for (const sx of [xa, xb]) P.put('glass', f, [sx, y0 + .14 + (hh - .3) / 2, d / 2], [.02, hh - .3, d - .06], pane());
    P.put('flashing', f, [xc, y0 + .2, d + .01], [len, .14, .04], vary(PAL.aluDark, r, .03)); // kick plate
    for (const x of [xa, xa + len * .5, xb]) P.put('flashing', f, [x, y0 + hh / 2, d], [.06, hh, .06], a());
    for (const sx of [xa, xb]) P.put('flashing', f, [sx, y0 + hh / 2, d * .5], [.05, hh, .05], a());
    P.put('flashing', f, [xc, y0 + hh * .55, d + .01], [len, .04, .04], a(), null, near());
    P.put('flashing', f, [xc, top + .04, d / 2 + .05], [len + .2, .1, d + .2], vary(PAL.tileDark, r, .03), null, R_);
    P.put('snow', f, [xc, top + .2, d / 2 + .05], [len, .26, d], '#f4f7fb');
    P.put('proxy', f, [xc, y0 + hh / 2, d / 2], [len, hh, d], '#000');
  } else if (e.type === 'step') { // a door's stone step and a few stepping stones toward the lane
    const x = (xa + xb) / 2 + (e.dx || 0), y0 = -S.ys + S.ground;
    P.put('cut', f, [x, y0 + 0.08, 0.55], [len * .8, 0.18, 0.7], vary(PAL.stone, r, 0.05));
    for (let i = 0; i < (e.n ?? 3); i++) P.put(r.pick(STONES), f, [x + r.jit(0.18), y0 + 0.02, 1.25 + i * 0.55], [0.55, 0.12, 0.45], vary(PAL.stone, r, 0.08), [0, r() * 6, 0]);
  }
}

export function recordHouse(specs, { separateRoofTiles = false, separateWallBoards = false } = {}) {
  const P = new PieceRecorder(), info = [];
  P.separateRoofTiles = separateRoofTiles;
  if (separateRoofTiles) P.roofCourses = [];
  if (separateWallBoards) P.boardBands=[];
  for (const s of [specs].flat()) info.push(buildHouse(P, s));
  const template=P.finish(); if (P.roofCourses) template.roofCourses=P.roofCourses;
  if(P.boardBands) template.boardBands=P.boardBands;
  return { template, info };
}
