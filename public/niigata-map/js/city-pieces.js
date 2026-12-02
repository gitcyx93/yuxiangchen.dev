// City pieces: what a provincial Niigata shopping street is built of, one piece at a time, for the map (ported from
// the technique study app/pilots/citypiece/, which stays as it is). The farmyard's recorder and materials
// (piece-kit.js, piece-material.js) do the drawing; this adds the city's stuffs (painted and bare steel, corrugated
// sheet, concrete, facade tile, shop glass, lamps, road paint) and the rules that lay its buildings:
//   shophouse   二階建ての店舗兼住宅, its arcade over the footway (雁木 / アーケード)
//   boxBuilding 看板建築 / 雑居ビル, tenants' signs one above the other
//   dwelling    a plain two-storey house on a back lane
//   shrine      a small 稲荷: torii, a little hall, lanterns, the grove's trees
//   temple      a temple of 寺町: wall and gate on the street, the hall behind
//   parking     a pay car park: lines, wheel stops, the machine, cars
// and the street's own furniture (kerbs, footways, paint, 消雪パイプ, poles, signals, vending machines, cars).
// Units: metres, in the frame given to each rule (a lot frame: x along the frontage, y up, z out to the street, the
// wall line at z = 0). Signs are quads cut from one canvas atlas (browser only: Signs); elsewhere NO_SIGNS.
// No scene or DOM state outside Signs.
import * as THREE from 'three';
import { rng, vary, mix, PieceRecorder, STUFF, KIND_NAMES } from './piece-kit.js';
import { PAL, layRoof, layRidge } from './piece-build.js';

const PI = Math.PI, BASE = .13;
const round = o => ({ kind: 'box', bevel: .15, rough: .85, mottle: .1, scale: 6, ...o }); // (a box chamfered to an octagon: poles, cans, tanks)
// (roughness avoids the weathering bands of piece-material.js WEATHER where it would be wrong: .6-.67 is tile, .5 steel)
export const CITY_STUFF = Object.freeze({
  metal: { kind: 'box', bevel: .004, rough: .55, mottle: .05, scale: 4 }, steel: { kind: 'box', bevel: .004, rough: .45, mottle: .1, scale: 8 },
  sheet: { kind: 'box', bevel: .002, rough: .58, mottle: .18, scale: 2.5 }, rsheet: { kind: 'box', bevel: .004, rough: .5, mottle: .2, scale: 2 },
  concrete: { kind: 'box', bevel: .012, rough: .9, mottle: .14, scale: 5 }, curb: { kind: 'box', bevel: .016, rough: .92, mottle: .2, scale: 7 },
  paver: { kind: 'box', bevel: .006, rough: .93, mottle: .2, scale: 7 }, asphalt: { kind: 'box', bevel: .003, rough: .96, mottle: .32, scale: 3 },
  ftile: { kind: 'box', bevel: .002, rough: .32, mottle: .12, scale: 9 },
  glass: { kind: 'box', bevel: .002, rough: .1, mottle: .02, scale: 3, glow: 2 }, win: { kind: 'box', bevel: .002, rough: .3, mottle: .05, scale: 3, glow: 2 },
  lamp: { kind: 'box', bevel: .003, rough: .4, mottle: 0, scale: 1, glow: 2 }, shade: { kind: 'box', bevel: .002, rough: .3, mottle: .03, scale: 2 },
  car: { kind: 'box', bevel: .07, rough: .26, mottle: .02, scale: 2 }, cloth: { kind: 'box', bevel: .003, rough: 1, mottle: .1, scale: 6 },
  paint: { kind: 'box', bevel: .002, rough: .8, mottle: .5, scale: 13 }, gravel: { kind: 'box', bevel: .01, rough: 1, mottle: .45, scale: 11 },
  pole: round({ rough: .9, mottle: .16, scale: 5 }), mround: round({ rough: .45 }), round: round({}), ring: round({ rough: .9 }), tyre: round({ rough: .92 }),
  lampDisc: round({ rough: .4, glow: 2 }), trunk: round({ rough: .95, mottle: .3, scale: 8 })
});
const TIER_BOTH = 0;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
// The farmyard's recorder with the city's stuffs. Every piece is drawn whenever the building is (one tier: a city block
// is in view as a whole), so the middle distance's stand-ins the shared rules record (tier 'mid') are left out.
export class CityRecorder extends PieceRecorder {
  put(stuff, frame, pos, size, color, rot, { tier = 'both', role = 0, exposedEdge = false, wallSkin = false } = {}) {
    if (tier === 'mid' || stuff === 'glassT') return; // (shop windows are left open: what is behind them is laid)
    const s = CITY_STUFF[stuff] || STUFF[stuff]; if (!s) throw new Error('unknown stuff ' + stuff);
    _e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ');
    _m.compose(_p.set(pos[0], pos[1], pos[2]), _q.setFromEuler(_e), _s.set(Math.abs(size[0]), Math.abs(size[1]), Math.abs(size[2])));
    if (frame) _m.premultiply(frame);
    const kind = exposedEdge ? s.kind
      : stuff === 'ftile' && this.separateFacadeTiles ? 'facadeTile'
      : stuff === 'tile' && this.separateRoofTiles ? 'roofTile' : wallSkin && this.boardBands ? 'wallBoard' : s.kind;
    const c = color.isColor ? color : _c.set(color), k = this.kinds[kind];
    for (let i = 0; i < 16; i++) k.m.push(_m.elements[i]);
    k.c.push(c.r, c.g, c.b); k.pw.push(s.bevel || 0, s.grain || 0, s.mottle ?? .1, s.scale || 3);
    k.pm.push(s.rough ?? .85, s.glow || 0, s.snow || 0, TIER_BOTH); k.role.push(role); this.count++;
  }
}
// Routes each piece to a recorder by where it lies (the street's pieces, in squares of `cell` metres: each square
// changes form by its own distance from the camera, as a house does)
export class SquareRecorder {
  constructor(cell = 12) { this.cell = cell; this.squares = new Map(); this.count = 0; }
  put(stuff, frame, pos, size, color, rot, opt) {
    _p.set(pos[0], pos[1], pos[2]); if (frame) _p.applyMatrix4(frame);
    const i = Math.floor(_p.x / this.cell), j = Math.floor(_p.z / this.cell), key = i + ',' + j;
    let sq = this.squares.get(key); if (!sq) this.squares.set(key, sq = { i, j, x: (i + .5) * this.cell, z: (j + .5) * this.cell, P: new CityRecorder() });
    sq.P.put(stuff, frame, pos, size, color, rot, opt); this.count++;
  }
}
export { KIND_NAMES };

// ---------- frames ----------
const _t = new THREE.Matrix4(), _ry = new THREE.Matrix4(), _rx = new THREE.Matrix4();
// child frame: translate, then turn about y, then tip about x
export const sub = (L, x, y, z, ry = 0, rx = 0) => L.clone().multiply(_t.makeTranslation(x, y, z)).multiply(_ry.makeRotationY(ry)).multiply(_rx.makeRotationX(rx));
export const lot = (x, z, ry = 0) => sub(new THREE.Matrix4(), x, 0, z, ry);

// ---------- signs ----------
// (the map's --body fonts first: they are loaded for the page, so the signs read the same everywhere)
const GOTHIC = '"Noto Sans SC","PingFang SC","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic",sans-serif', MINCHO = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP","Noto Sans SC","PingFang SC",serif';
// Every sign face is a quad of one canvas atlas. A building's faces are written in its lot frame, then placed with it
// (end): each vertex carries the building's foot, so a sign changes form with its building.
export class Signs {
  constructor(r, size = 4096) { this.size = size; this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = size; this.ctx = this.cv.getContext('2d'); this.x = 2; this.y = 2; this.rowH = 0; this.pos = []; this.uv = []; this.home = []; this.cur = []; this.r = r; this.count = 0; }
  add(frame, c, w, h, text, o = {}) {
    const S = this.size, s = Math.min(160, 900 / Math.max(w, h)), pw = Math.ceil(w * s), ph = Math.ceil(h * s), g = this.ctx, r = this.r;
    if (this.x + pw + 2 > S) { this.x = 2; this.y += this.rowH + 4; this.rowH = 0; }
    if (this.y + ph + 2 > S) return; // (the atlas is full: the rest go without)
    const px = this.x, py = this.y; this.x += pw + 4; this.rowH = Math.max(this.rowH, ph);
    g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip();
    g.fillStyle = o.bg || '#f2ede0'; g.fillRect(px, py, pw, ph);
    if (o.border) { g.strokeStyle = o.border; g.lineWidth = Math.max(2, Math.min(pw, ph) * .05); g.strokeRect(px + g.lineWidth, py + g.lineWidth, pw - 2 * g.lineWidth, ph - 2 * g.lineWidth); }
    g.fillStyle = o.fg || '#26221e'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const fam = o.mincho ? MINCHO : GOTHIC, wt = o.mincho ? '600' : '700';
    if (o.vert) { const ch = [...text], fs = Math.min(pw * .74, ph * .9 / ch.length); g.font = `${wt} ${fs}px ${fam}`; const y0 = py + ph / 2 - fs * ch.length / 2; ch.forEach((k, i) => g.fillText(k, px + pw / 2, y0 + (i + .5) * fs)); }
    else { const lines = text.split('\n'), fs = ph * (o.size || .62) / (lines.length > 1 ? lines.length * .86 : 1); g.font = `${wt} ${fs}px ${fam}`;
      lines.forEach((ln, i) => { const tw = g.measureText(ln).width, k = Math.min(1, pw * .88 / tw); g.save(); g.translate(px + pw / 2, py + ph * (i + .5) / lines.length + fs * .04); g.scale(k, 1); g.fillText(ln, 0, 0); g.restore(); }); }
    const age = o.age ?? .5; g.fillStyle = `rgba(255,250,235,${.1 * age})`; g.fillRect(px, py, pw, ph);
    for (let k = 0; k < 9 * age; k++) { g.fillStyle = `rgba(70,58,44,${.03 + r() * .06})`; const sx = px + r() * pw; g.fillRect(sx, py, 1 + r() * pw * .02, ph * (.3 + r() * .7)); }
    g.restore();
    const u0 = px / S, u1 = (px + pw) / S, v1 = 1 - py / S, v0 = 1 - (py + ph) / S;
    const face = (F, cx, cy, z) => { const q = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => new THREE.Vector3(cx + a, cy + b, z).applyMatrix4(F)), uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      for (const i of [0, 1, 2, 0, 2, 3]) { this.cur.push(q[i]); this.uv.push(...uv[i]); } };
    face(frame, c[0], c[1], c[2]); this.count++;
    if (o.both) face(sub(frame, c[0], c[1], c[2] - (o.thick || .1), PI), 0, 0, 0);
  }
  // place the faces written since the last end: matrix lot → map, foot [x, y, z, metre]
  end(matrix, foot) { for (const v of this.cur) { v.applyMatrix4(matrix); this.pos.push(v.x, v.y, v.z); this.home.push(...foot); } this.cur.length = 0; }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aHouse', new THREE.Float32BufferAttribute(this.home, 4)); g.computeVertexNormals(); return g;
  }
}
export const NO_SIGNS = { add() {}, end() {}, count: 0 };

// ---------- shared laying rules ----------
// a roof plane of width Wr, Ls down the slope (frame as piece-build.js layRoof: x along the eave, y out, z down)
function roofPlane(P, F, Wr, Ls, r, { bargeL = true, bargeR = true, metal = false, col } = {}) {
  if (metal) return metalRoof(P, F, Wr, Ls, r, col);
  return layRoof(P, F, () => [0, Wr], Ls, r, { barges: [bargeL && { side: -1, z0: 0, z1: Ls }, bargeR && { side: 1, z0: 0, z1: Ls }].filter(Boolean), snow: true });
}
// 瓦棒葺き: long painted steel pans with a batten seam every 42 cm
export function metalRoof(P, F, Wr, Ls, r, col, { guard = true, rafters = true } = {}) {
  const n = Math.max(1, Math.round(Wr / .42)), pw = Wr / n, R = { role: 3 };
  const middle = P.middle; if (middle) { middle.roof(F, () => [0, Wr], 0, Ls, col, 'seam'); middle.hidden++; }
  if (rafters) { const k = Math.max(2, Math.round(Wr / .45)); for (let i = 0; i < k; i++) P.put('timber', F, [.06 + i * (Wr - .12) / (k - 1), -.05, Ls / 2], [.05, .07, Ls - .04], vary(PAL.timber, r, .06)); }
  P.put('board', F, [Wr / 2, -.008, Ls / 2], [Wr - .02, .016, Ls - .02], vary(PAL.pale, r, .05));
  for (let i = 0; i < n; i++) { const rust = r() < .12 ? mix(col, '#7a4a2c', r.range(.2, .5)) : col; P.put('rsheet', F, [(i + .5) * pw, .014, Ls / 2], [pw - .006, .014, Ls], vary(rust, r, .06, .07), null, R); }
  for (let i = 0; i <= n; i++) P.put('rsheet', F, [Math.min(Wr - .02, Math.max(.02, i * pw)), .036, Ls / 2 + .005], [.042, .045, Ls + .01], vary(col, r, .05).multiplyScalar(.94), null, R);
  if (middle) middle.hidden--;
  P.put('rsheet', F, [Wr / 2, -.025, Ls + .012], [Wr + .02, .1, .03], vary(col, r, .04).multiplyScalar(.9), null, R);
  if (guard && Ls > 2.4) for (const t of [.72, .9]) P.put('steel', F, [Wr / 2, .1, Ls * t], [Wr - .1, .045, .045], '#737a7c', [.6, 0, 0]); // 雪止めアングル
  P.put('snow', F, [Wr / 2, .1, Ls / 2], [Wr - .3, .3, Ls - .2], '#f4f7fb');
  P.put('proxy', F, [Wr / 2, .02, Ls / 2], [Wr, .12, Ls], '#000');
}
// clapboards over a rectangle, cut round openings
function layBoards(P, frame, rect, openings, r) {
  const H = rect.y1 - rect.y0, rows = Math.max(1, Math.round(H / .135)), e = H / rows, tilt = -Math.atan2(.02, e);
  const middle = P.middle; if (middle) { middle.cladding(frame, rect.x0, rect.x1, rect.y0, rect.y1, .028, PAL.cedar, 'board', openings); middle.hidden++; }
  for (let j = 0; j < rows; j++) {
    const ya = rect.y0 + j * e, yb = ya + e; let spans = [[rect.x0, rect.x1]];
    for (const o of openings) if (o.y0 < yb - .02 && o.y1 > ya + .02) { const next = []; for (const [a, b] of spans) { if (o.x1 + .05 <= a || o.x0 - .05 >= b) { next.push([a, b]); continue; } if (o.x0 - .05 > a) next.push([a, o.x0 - .05]); if (o.x1 + .05 < b) next.push([o.x1 + .05, b]); } spans = next.filter(s => s[1] - s[0] > .04); }
    for (let [a, b] of spans) while (a < b - 1e-3) { let L = b - a; if (L > 2.3) L = r.range(1.2, 2.0);
      P.put('board', frame, [a + L / 2, ya + e / 2 + .012, .011], [L - .005, e + .026, .02], vary(mix(PAL.cedar, PAL.cedarGrey, Math.max(0, 1 - j / rows) * .4 + r() * .25), r, .075, .05), [tilt, 0, 0]); a += L; }
  }
  if (middle) middle.hidden--;
}
// aluminium sash window: dark reveal, sliding panes (a curtain behind some), frame, an optional rail
export function sash(P, f, xc, y0, w, h, r, o = {}) {
  const fc = o.frame || '#c4c7c2', z = o.z || 0, yc = y0 + h / 2, n = o.panes || (w > 1.25 ? 2 : 1), pw = w / n;
  P.put('dark', f, [xc, yc, z - .1], [w + .04, h + .04, .02], '#14161a');
  for (let i = 0; i < n; i++) { const x = xc - w / 2 + (i + .5) * pw, zz = z - .035 - (i % 2) * .022, cur = r() < .55;
    P.put('glass', f, [x, yc, zz], [pw - .03, h - .06, .012], vary(cur ? '#9aa3a1' : '#2b3941', r, .08));
    for (const s of [-1, 1]) P.put('metal', f, [x + s * (pw / 2 - .014), yc, zz + .012], [.03, h - .04, .028], fc);
    for (const s of [-1, 1]) P.put('metal', f, [x, yc + s * (h / 2 - .035), zz + .012], [pw - .03, .03, .028], fc); }
  for (const s of [-1, 1]) { P.put('metal', f, [xc + s * (w / 2 + .02), yc, z], [.045, h + .09, .1], fc); P.put('metal', f, [xc, yc + s * (h / 2 + .02), z + (s < 0 ? .02 : 0)], [w + .085, .045, s < 0 ? .15 : .1], fc); }
  if (o.rail) { for (let k = 0; k < 3; k++) P.put('steel', f, [xc, y0 + .1 + k * .17, z + .11], [w + .1, .024, .024], '#8a9092'); for (const s of [-1, 1]) P.put('steel', f, [xc + s * (w / 2 + .05), y0 + .27, z + .06], [.024, .42, .12], '#8a9092'); }
  if (o.box) P.put('metal', f, [xc + (w / 2 + .36) * o.box, yc, z + .035], [.62, h + .08, .09], vary(o.boxCol || '#8a7a66', r, .05)); // 戸袋
}
// vertical corrugated sheets (トタン), cut round openings
export function sheets(P, f, x0, x1, y0, y1, col, r, { open = [], pw = .32, z = 0, kind = 'sheet' } = {}) {
  const n = Math.max(1, Math.round((x1 - x0) / pw)), w = (x1 - x0) / n;
  const start=P.boardBands ? P.kinds.wallBoard.role.length : 0;
  const middle = P.middle; if (middle) { middle.cladding(f, x0, x1, y0, y1, z + .015, col, kind === 'sheet' ? 'seam' : 'none', open); middle.hidden++; }
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * w, xb = xa + w; let spans = [[y0, y1]];
    for (const o of open) if (o.x0 < xb - .01 && o.x1 > xa + .01) { const nx = []; for (const [a, b] of spans) { if (o.y0 > a + .03) nx.push([a, Math.min(b, o.y0)]); if (o.y1 < b - .03) nx.push([Math.max(a, o.y1), b]); if (o.y1 <= a || o.y0 >= b) nx.push([a, b]); } spans = nx; }
    const c = vary(col, r, .05, .06, .01);
    for (const [a, b] of spans) {
      const wallSkin=i>0 && i+1<n && kind==='sheet' && !open.some(o=>o.x0<xb+.08 && o.x1>xa-.08 && o.y0<b+.05 && o.y1>a-.05);
      P.put(kind,f,[xa+w/2,(a+b)/2,z+.007],[w-.004,b-a,.014],c,null,{wallSkin});
      P.put(kind,f,[xa+.02,(a+b)/2,z+.02],[.034,b-a,.022],c.clone().multiplyScalar(.93),null,{wallSkin});
    }
  }
  if(P.boardBands) { const size=P.kinds.wallBoard.role.length-start; if(size)P.boardBands.push({start,size}); }
  if (middle) middle.hidden--;
}
// facade tiles in running bond
export function tiles(P, f, x0, x1, y0, y1, col, r, { tw = .3, th = .1, z = .012, dv = .07 } = {}) {
  const rows = Math.max(1, Math.round((y1 - y0) / th)), e = (y1 - y0) / rows;
  const middle = P.middle; if (middle) { middle.cladding(f, x0, x1, y0, y1, z + .008, col, 'tiles'); middle.hidden++; }
  // The optional atlas retains the very same colors and stagger as the detailed tile records.
  const columns = Math.ceil((x1-x0)/tw+.5), start = P.tileBand ? P.kinds.facadeTile.role.length : 0;
  const colors = P.tileBand ? new Float32Array(rows * columns * 4) : null;
  for (let j = 0; j < rows; j++) { let a = x0 - (j % 2 ? tw / 2 : 0), column = 0;
    while (a < x1 - .004) {
      const xa = Math.max(a, x0), xb = Math.min(a + tw, x1);
      // A band can share its top/bottom courses with the baked front without
      // replacing the cut tiles at the jambs. The solid backing is never removed.
      const exposedEdge = P.surfaceTileRim !== true && (xa - x0 < tw - .004 || x1 - xb < tw - .004 ||
        (!P.surfaceTileRim && (j === 0 || j === rows - 1)));
      if (xb - xa > .02) {
        const tone = vary(col, r, dv, .05, .008), offset = (j * columns + column)*4;
        if (colors && !exposedEdge) { colors[offset]=tone.r; colors[offset+1]=tone.g; colors[offset+2]=tone.b; colors[offset+3]=1; }
        P.put('ftile', f, [(xa + xb) / 2, y0 + (j + .5) * e, z], [xb - xa - .008, e - .008, .016], tone, null, {exposedEdge});
      }
      a += tw; column++;
    }
  }
  if (colors && P.kinds.facadeTile.role.length > start) P.tileBand({f,x0,x1,y0,y1,z,tw,e,rows,columns,start,size:P.kinds.facadeTile.role.length-start,colors,rim:P.surfaceTileRim || false});
  if (middle) middle.hidden--;
}
// what is left of a wall band once a row of openings (all one height) is cut out
export function wallRows(x0, x1, y0, y1, ops) {
  if (!ops.length) return [{ x0, x1, y0, y1 }];
  const a = ops[0].y0, b = ops[0].y1, out = [], s = [...ops].sort((p, q) => p.x0 - q.x0);
  if (a > y0 + 1e-3) out.push({ x0, x1, y0, y1: a }); if (b < y1 - 1e-3) out.push({ x0, x1, y0: b, y1 });
  let x = x0; for (const o of s) { if (o.x0 > x + 1e-3) out.push({ x0: x, x1: o.x0, y0: a, y1: b }); x = o.x1; }
  if (x < x1 - 1e-3) out.push({ x0: x, x1, y0: a, y1: b });
  return out;
}

// ---------- the arcade ----------
// 雁木 / アーケード over the footway in front of one frontage. roof 'flat': the steel arcade of a shopping street
// (translucent panels on a steel frame, a lamp in each bay); 'tile' / 'metal': the old wooden lean-to.
export function arcade(P, L0, W, o, r) {
  const G = o.G ?? 2.0, yb = o.h ?? 2.5, ya = yb + (o.rise ?? .45), pitch = Math.atan2(ya - yb, G), Ls = (G + .28) / Math.cos(pitch);
  const steel = o.roof === 'flat', tc = () => steel ? vary(o.frame || '#6f7a7c', r, .04) : vary(mix(PAL.timber, PAL.cedar, .55), r, .07), tk = steel ? 'steel' : 'timber';
  const n = Math.max(1, Math.round(W / 1.95)), dx = W / n;
  for (let i = 0; i <= n; i++) {
    const x = Math.min(W - .075, Math.max(.075, i * dx));
    P.put('cut', L0, [x, .17, G - .13], [.24, .16, .24], vary('#8f8a80', r, .08));
    P.put(tk, L0, [x, .25 + (yb - .25) / 2, G - .13], [steel ? .1 : .12, yb - .25, steel ? .1 : .12], tc());
    P.put(tk, L0, [x, yb - .09, G / 2 - .05], [.07, .11, G - .1], tc());
    if (!steel) P.put('timber', L0, [x, yb - .3, G - .36], [.055, .055, .6], tc(), [-.78, 0, 0]);
  }
  P.put(tk, L0, [W / 2, yb + .05, G - .13], [W, .14, .11], tc());
  P.put(tk, L0, [W / 2, ya - .04, .04], [W, .1, .07], tc());
  if (steel) { // panels rise a little toward the street, a fascia with the street's name every other bay
    const k = Math.round(W / .9), pw = W / k;
    for (let i = 0; i < k; i++) P.put('shade', L0, [(i + .5) * pw, yb + .22, G / 2 + .08], [pw - .03, .03, G + .3], vary(o.col || '#d8dccf', r, .03), [-.06, 0, 0]);
    P.put('metal', L0, [W / 2, yb + .2, G + .22], [W, .34, .06], vary('#e4e2d8', r, .02)); P.put('steel', L0, [W / 2, yb + .38, G + .22], [W, .04, .08], tc());
    P.put('proxy', L0, [W / 2, yb + .2, G / 2], [W, .06, G], '#000');
  } else { const F = sub(L0, 0, ya + .1, 0, 0, pitch); roofPlane(P, F, W, Ls, r, { bargeL: false, bargeR: false, metal: o.roof === 'metal', col: o.col || '#6d4536' }); }
  const ps = o.pave ?? .3, nx = Math.max(1, Math.round(W / ps)), nz = Math.max(1, Math.round((G + .2) / ps)), pc = o.paveCol || '#9a968c';
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) P.put('paver', L0, [(i + .5) * W / nx, .06, (j + .5) * (G + .2) / nz], [W / nx - .006, .13 + r.jit(.004), (G + .2) / nz - .006], vary(pc, r, .07, .04));
  P.put('lamp', L0, [W / 2, yb + .12, G * .45], [1.15, .035, .07], '#fff3d6'); P.put('metal', L0, [W / 2, yb + .16, G * .45], [1.25, .04, .12], '#d9d9d2');
  return { yb, ya, G, eave: steel ? yb + .37 : ya + .1 - Math.sin(pitch) * Ls };
}

// ---------- ground-floor fronts ----------
const TONES = ['#b9483a', '#d9b24a', '#3f6f9a', '#e9e2d0', '#5d8a56', '#c9773c', '#7a5a8c', '#efefe8'];
const fc = (c, r) => vary(c, r, .03);
function interior(P, f, x0, x1, h, r, { bright = .5, goods = true } = {}) {
  const w = x1 - x0, xc = (x0 + x1) / 2, dz = 3.4;
  P.put('win', f, [xc, h / 2, -dz], [w, h, .05], '#8a7c66'); P.put('dark', f, [xc, .01, -dz / 2], [w, .02, dz], '#6a6253'); P.put('plaster', f, [xc, h - .01, -dz / 2], [w, .02, dz], '#cfc4a8');
  for (const s of [-1, 1]) P.put('plaster', f, [xc + s * w / 2, h / 2, -dz / 2], [.04, h, dz], '#9a8d74');
  P.put('lamp', f, [xc, h - .05, -1.3], [w * .6, .03, .14], new THREE.Color('#fff4dc').multiplyScalar(bright + .3));
  if (!goods) return;
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const x = xc + s * (w / 2 - .28), y = .35 + k * .55; P.put('board', f, [x, y, -1.6], [.42, .03, 2.6], vary(PAL.pale, r, .05));
    for (let i = 0; i < 9; i++) if (r() < .85) P.put('metal', f, [x + r.jit(.06), y + .14, -.45 - i * .27 + r.jit(.03)], [.26, r.range(.14, .26), .2], vary(r.pick(TONES), r, .08)); }
  P.put('board', f, [xc, .42, -1.9], [Math.min(1.6, w * .4), .84, .7], vary(PAL.cedar, r, .05));
  for (let i = 0; i < 6; i++) P.put('metal', f, [xc + r.jit(.6), .93, -1.9 + r.jit(.25)], [.2, r.range(.12, .22), .2], vary(r.pick(TONES), r, .08));
}
function shopGlass(P, f, x0, x1, h, r, { frame = '#b9bcb6', kick = '#8b8478', panels } = {}) {
  const w = x1 - x0, n = panels || Math.max(2, Math.round(w / .95)), pw = w / n, kh = .34;
  interior(P, f, x0, x1, h, r, { bright: .75 });
  tiles(P, f, x0, x1, 0, kh, kick, r, { tw: .2, th: .085, z: .02 });
  P.put('concrete', f, [(x0 + x1) / 2, kh / 2, -.03], [w, kh, .1], '#77726a');
  for (let i = 0; i < n; i++) { const x = x0 + (i + .5) * pw, z = (i % 2) * .03 - .02;
    for (const s of [-1, 1]) P.put('metal', f, [x + s * (pw / 2 - .02), kh + (h - kh) / 2, z], [.04, h - kh, .035], fc(frame, r));
    for (const y of [kh + .025, kh + (h - kh) * .42, h - .025]) P.put('metal', f, [x, y, z], [pw - .04, y > kh + .1 && y < h - .1 ? .03 : .05, .035], fc(frame, r)); }
  P.put('metal', f, [(x0 + x1) / 2, h + .03, .02], [w + .06, .06, .12], fc(frame, r));
}
function shutter(P, f, x0, x1, h, r, col) {
  const w = x1 - x0, xc = (x0 + x1) / 2, n = Math.round(h / .085), e = (h - .02) / n;
  P.put('dark', f, [xc, h / 2, -.08], [w, h, .02], '#1a1a1a');
  for (let i = 0; i < n; i++) { const rust = r() < .1 + (i < 4 ? .35 : 0) ? mix(col, '#7c5236', r.range(.15, .5)) : col; P.put('sheet', f, [xc, .02 + (i + .5) * e, -.02 + (i % 2) * .006], [w - .06, e - .006, .02], vary(rust, r, .05, .05), [.12, 0, 0]); }
  for (const s of [-1, 1]) P.put('steel', f, [xc + s * (w / 2 - .02), h / 2, 0], [.05, h, .06], '#7d8281');
  P.put('sheet', f, [xc, h + .14, .03], [w + .04, .28, .24], vary(col, r, .04));
  P.put('steel', f, [xc, .035, 0], [w - .06, .07, .035], '#6f7474');
}
function latticeFront(P, f, x0, x1, h, r, { noren = '#2f4466' } = {}) {
  const w = x1 - x0, xc = (x0 + x1) / 2, n = Math.max(2, Math.round(w / .92)), pw = w / n, c = () => vary(PAL.timberDark, r, .06);
  P.put('dark', f, [xc, h / 2, -.12], [w, h, .02], '#17130f');
  for (let i = 0; i < n; i++) { const x = x0 + (i + .5) * pw, z = (i % 2) * .035 - .02;
    P.put('paper', f, [x, .7 + (h - .74) / 2, z - .02], [pw - .08, h - .8, .008], vary(PAL.paper, r, .03));
    for (const s of [-1, 1]) P.put('timber', f, [x + s * (pw / 2 - .025), h / 2, z], [.05, h - .02, .035], c());
    for (const y of [.04, .7, h - .04]) P.put('timber', f, [x, y, z], [pw - .05, .06, .033], c());
    P.put('board', f, [x, .37, z - .008], [pw - .1, .6, .014], vary(PAL.cedar, r, .07));
    const k = Math.floor((pw - .1) / .045); for (let j = 0; j < k; j++) P.put('lath', f, [x - (pw - .1) / 2 + (j + .5) * (pw - .1) / k, .7 + (h - .74) / 2, z + .012], [.018, h - .8, .02], c()); }
  if (noren) { const nw = Math.min(1.9, w * .5), k = 4; P.put('round', f, [xc, h - .02, .13], [nw + .2, .03, .03], vary(PAL.pale, r, .05));
    for (let i = 0; i < k; i++) P.put('cloth', f, [xc - nw / 2 + (i + .5) * nw / k, h - .38, .13], [nw / k - .012, .7, .008], vary(noren, r, .04)); }
}
function latticeWin(P, f, xc, y0, w, h, r) {
  const yc = y0 + h / 2, c = () => vary(PAL.timberDark, r, .06);
  P.put('dark', f, [xc, yc, -.06], [w + .08, h + .08, .02], PAL.dark); P.put('paper', f, [xc, yc, -.02], [w, h, .01], vary(PAL.paper, r, .03));
  for (const s of [-1, 1]) { P.put('timber', f, [xc + s * (w / 2 + .03), yc, .04], [.06, h + .12, .12], c()); P.put('timber', f, [xc, yc + s * (h / 2 + .03), .045 + (s < 0 ? .02 : 0)], [w + .22, .06, s < 0 ? .17 : .13], c()); }
  const n = Math.floor(w / .075); for (let i = 0; i < n; i++) P.put('lath', f, [xc - w / 2 + (i + .5) * w / n, yc, .07], [.026, h, .028], c());
}
function antenna(P, f, x, y) { P.put('steel', f, [x, y + 1.1, 0], [.03, 2.2, .03], '#8c9192'); for (let k = 0; k < 6; k++) P.put('steel', f, [x, y + 2.1, -.5 + k * .2], [.9 - k * .1, .012, .012], '#a2a6a6'); P.put('steel', f, [x, y + 2.1, 0], [.02, .02, 1.1], '#a2a6a6'); }

// ---------- buildings ----------
// 店舗兼住宅 + its arcade. o: { W, D, h1, h2, pitch, upper: 'lattice'|'board'|'siding'|'mortar', shop: 'glass'|'shutter'|'lattice',
//   roof: 'tile'|'metal', roofCol, wall, arcade: {...}, sign, sleeve, props }. Roof pieces carry the roof role (3), so the
// building takes its map house's roof colour (city-block.js).
export function shophouse(P, S, L0, o, seed) {
  const r = rng(seed), W = o.W, D = o.D ?? 9.6, h1 = o.h1 ?? 2.85, h2 = o.h2 ?? 2.3, H = h1 + h2, p = o.pitch ?? .4, L = sub(L0, 0, BASE, 0);
  const wall = o.wall || '#b9b2a3', side = mix(wall, '#6b6a66', .35);
  P.put('concrete', L0, [W / 2, .05, -D / 2], [W + .06, .22, D + .06], vary('#86837b', r, .04));
  P.put('dark', L, [W / 2, H / 2, -D / 2 - .4], [W - .2, H - .02, D - 1], '#2a2622');
  P.put('proxy', L, [W / 2, H / 2, -D / 2], [W, H, D], '#000');
  const back = sub(L, W, 0, -D, PI), left = sub(L, 0, 0, -D, -PI / 2), right = sub(L, W, 0, 0, PI / 2), rise = (D / 2) * Math.tan(p);
  for (const f of [left, right]) sheets(P, f, 0, D, 0, H, side, r, { pw: .36 });
  for (const x of [.04, W - .04]) P.put('prism', L, [x, H, -D / 2], [D, rise, .07], vary(side, r, .04), [0, PI / 2, 0]);
  { const ops = [{ x0: W * .25 - .6, x1: W * .25 + .6, y0: h1 + .8, y1: h1 + 1.8 }, { x0: W * .7 - .6, x1: W * .7 + .6, y0: h1 + .8, y1: h1 + 1.8 }];
    sheets(P, back, 0, W, 0, H, side, r, { open: ops, pw: .36 });
    for (const q of ops) sash(P, back, (q.x0 + q.x1) / 2, q.y0, 1.2, 1.0, r, { z: .01 });
    P.put('metal', back, [W * .82, .38, .32], [.78, .56, .3], vary('#d5d5cd', r, .03)); P.put('dark', back, [W * .82, .38, .475], [.44, .44, .01], '#2b2f31'); } // 室外機
  // upper front
  const nb = o.wins ?? (W > 6.3 ? 3 : 2), ww = Math.min(o.winW ?? 1.45, W / nb - .5), wh = 1.15, wy = h1 + .72, xs = Array.from({ length: nb }, (_, i) => W * (i + .5) / nb), ops = xs.map(x => ({ x0: x - ww / 2 - .05, x1: x + ww / 2 + .05, y0: wy - .05, y1: wy + wh + .05 }));
  if (o.upper === 'lattice') {
    P.put('plaster', L, [W / 2, h1 + h2 / 2, -.03], [W, h2, .06], vary(PAL.plaster, r, .03));
    for (let i = 0; i <= nb; i++) P.put('timber', L, [Math.min(W - .07, Math.max(.07, i * W / nb)), h1 + h2 / 2, .02], [.13, h2, .1], vary(PAL.timber, r, .06));
    for (const y of [h1 + .3, H - .07]) P.put('timber', L, [W / 2, y, .015], [W, .12, .09], vary(PAL.timber, r, .06));
    for (const x of xs) latticeWin(P, L, x, wy, ww, wh, r);
  } else {
    P.put('concrete', L, [W / 2, h1 + h2 / 2, -.05], [W, h2, .08], '#6f6c66');
    if (o.upper === 'board') layBoards(P, L, { x0: .02, x1: W - .02, y0: h1 + .05, y1: H - .02 }, ops, r);
    else if (o.upper === 'siding') sheets(P, L, 0, W, h1 + .05, H, wall, r, { open: ops });
    else for (const q of wallRows(0, W, h1 + .05, H, ops)) P.put('concrete', L, [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, 0], [q.x1 - q.x0, q.y1 - q.y0, .06], vary(wall, r, .025, .03));
    xs.forEach((x, i) => sash(P, L, x, wy, ww, wh, r, { rail: o.rail, frame: o.frame, box: o.upper === 'board' && i === 0 ? -1 : 0 }));
    for (const x of [.05, W - .05]) P.put(o.upper === 'board' ? 'timber' : 'metal', L, [x, h1 + h2 / 2, .02], [.1, h2, .08], o.upper === 'board' ? vary(PAL.timber, r, .05) : vary(mix(wall, '#555', .3), r, .03));
  }
  // lower front
  const oh = 2.2, x0 = .2, x1 = W - .2;
  for (const x of [.08, W - .08]) P.put('timber', L, [x, h1 / 2, 0], [.15, h1, .14], vary(PAL.timber, r, .06));
  P.put('plaster', L, [W / 2, (oh + .1 + h1) / 2, -.03], [W, h1 - oh - .1, .07], vary(o.upper === 'lattice' ? PAL.plaster : mix(wall, '#fff', .15), r, .03));
  P.put('timber', L, [W / 2, oh + .06, 0], [W, .12, .12], vary(PAL.timber, r, .06));
  if (o.shop === 'glass') shopGlass(P, L, x0, x1, oh, r, { frame: o.frame });
  else if (o.shop === 'shutter') shutter(P, L, x0, x1, oh, r, o.shutterCol || '#a9aca6');
  else latticeFront(P, L, x0, x1, oh, r, { noren: o.noren });
  // roof
  const go = .14, ov = .5, Ls = (D / 2 + ov) / Math.cos(p), Yr = H + .1 + rise, Wr = W + 2 * go, metal = o.roof === 'metal', col = o.roofCol || '#5d6268';
  for (const F of [sub(L, -go, Yr, -D / 2, 0, p), sub(L, W + go, Yr, -D / 2, PI, p)]) roofPlane(P, F, Wr, Ls, r, { metal, col });
  const ridge = sub(L, -go, Yr + .03, -D / 2);
  if (metal) P.put('rsheet', ridge, [Wr / 2, .02, 0], [Wr + .02, .07, .3], vary(col, r, .04), null, { role: 3 }); else layRidge(P, ridge, Wr, r, { courses: 2 });
  if (r() < .6) antenna(P, ridge, r.range(.8, Wr - .8), .1);
  if (o.ladder) { const F = sub(L, W * .7, Yr, -D / 2, 0, p); for (const s of [-1, 1]) P.put('steel', F, [s * .2, .12, Ls / 2], [.03, .03, Ls - .3], '#8c9192'); for (let k = 0; k < Ls / .33 - 1; k++) P.put('steel', F, [0, .12, .3 + k * .33], [.4, .025, .025], '#8c9192'); } // 雪下ろしのはしご
  // arcade, signs
  const g = arcade(P, L0, W, o.arcade || {}, r);
  if (o.sign) { const sw = Math.min(W - .6, o.sign.w || 3.2), sh = o.sign.h || .62, y = g.eave + .2 + sh / 2, z = g.G + .2; // (standing on the arcade's front edge)
    P.put('board', L0, [W / 2, y, z - .035], [sw + .1, sh + .1, .05], vary(o.sign.frame || PAL.timberDark, r, .04));
    for (const s of [-1, 1]) P.put('steel', L0, [W / 2 + s * sw * .36, y + .05, z - .4], [.025, .025, .75], '#777c7c', [.5, 0, 0]);
    S.add(L0, [W / 2, y, z], sw, sh, o.sign.text, o.sign); }
  if (o.sleeve) { const h = o.sleeve.h || 1.7, w = .46, x = o.sleeve.x ?? .3, yc = h1 + .5 + h / 2, F = sub(L, x, 0, .42 + g.G * .0, PI / 2);
    P.put('metal', L, [x, yc, .42], [.1, h + .06, w + .06], vary('#4a4d4c', r, .03)); for (const y of [yc - h * .4, yc + h * .4]) P.put('steel', L, [x, y, .1], [.03, .03, .2], '#777c7c');
    S.add(F, [0, yc, .056], w, h, o.sleeve.text, { vert: true, both: true, thick: .112, ...o.sleeve }); }
  for (const q of o.props || []) {
    if (q === 'pots') for (let i = 0; i < 4; i++) { const x = r.range(.4, W - .4), z = r() < .5 ? r.range(.18, .4) : g.G - r.range(.32, .45), s = r.range(.2, .34);
      P.put('round', L0, [x, BASE + s * .45, z], [s, s * .9, s], vary(r.pick(['#9a5b3c', '#7b7770', '#3f4f6a', '#b9b2a0']), r, .06));
      for (let k = 0; k < 3; k++) P.put('leaf', L0, [x + r.jit(.07), BASE + s * .9 + .1 + k * .08, z + r.jit(.07)], [s * r.range(.8, 1.3), s * r.range(.7, 1.2), s * r.range(.8, 1.3)], vary(r.pick(['#4f6b3a', '#5f7d44', '#3f5a36', '#7b8f4a']), r, .1), [r() * 3, r() * 3, 0]); }
    if (q === 'bench') { const x = W * .5; P.put('board', L0, [x, BASE + .42, .38], [1.5, .04, .36], vary(PAL.cedar, r, .06)); for (const s of [-1, 1]) P.put('timber', L0, [x + s * .6, BASE + .2, .38], [.06, .4, .3], vary(PAL.timber, r, .06)); }
    if (q === 'crate') for (let i = 0; i < 3; i++) P.put('metal', L0, [W - .7, BASE + .16 + i * .3, .42], [.52, .29, .36], vary(r.pick(['#c9a53c', '#3f6f9a', '#b9483a']), r, .05), [0, r.jit(.08), 0]);
    if (q === 'bike') bike(P, sub(L0, W * .32, BASE, g.G - .55, PI / 2 + r.jit(.15)), r);
  }
  return { W, D, H: Yr + BASE };
}

export function bike(P, F, r) { // ママチャリ: local z forward
  const c = vary(r.pick(['#3d5f7a', '#8a8f8f', '#6a2f2f', '#d5d3c6']), r, .05), k = '#1c1c1c';
  for (const z of [-.52, .52]) { P.put('ring', F, [0, .33, z], [.04, .64, .64], k); P.put('steel', F, [0, .66, z], [.07, .015, .5], '#9a9e9e'); }
  P.put('metal', F, [0, .56, 0], [.035, .035, .74], c, [.45, 0, 0]); P.put('metal', F, [0, .62, -.22], [.035, .6, .035], c, [.25, 0, 0]); P.put('metal', F, [0, .72, .43], [.03, .72, .03], c, [-.35, 0, 0]);
  P.put('steel', F, [0, 1.05, .33], [.52, .025, .025], '#9a9e9e'); P.put('dark', F, [0, .93, -.3], [.2, .06, .26], '#2a2523'); P.put('steel', F, [0, .83, .62], [.3, .2, .24], '#8f9494');
}

// 看板建築 / 雑居ビル. o: { W, D, floors: [h...], skin: 'ftile'|'mortar', col, trim, bays, win: {w,h,sill}, awning, sideBays,
//   tenants: [...], film, canopy: arcade opts, parapet, pediment, roofKit, sign, name }
export function boxBuilding(P, S, L0, o, seed) {
  const r = rng(seed), { W, D, floors } = o, L = sub(L0, 0, BASE, 0), H = floors.reduce((a, b) => a + b, 0), col = o.col || '#b7a590', trim = o.trim || mix(col, '#fff', .35), tile = o.skin === 'ftile';
  P.put('concrete', L0, [W / 2, .05, -D / 2], [W + .06, .22, D + .06], '#807d76');
  P.put('dark', L, [W / 2, H / 2, -D / 2 - .5], [W - .3, H - .05, D - 1.3], '#26282b'); P.put('proxy', L, [W / 2, H / 2, -D / 2], [W, H, D], '#000');
  const faces = [{ f: L, len: W, bays: o.bays, front: true }, { f: sub(L, W, 0, 0, PI / 2), len: D, bays: o.sideBays ?? 2 }, { f: sub(L, W, 0, -D, PI), len: W, bays: Math.max(1, o.bays - 1), plain: true }, { f: sub(L, 0, 0, -D, -PI / 2), len: D, bays: o.sideBays ?? 2 }];
  const skin = (f, q, plain) => { const w = q.x1 - q.x0, h = q.y1 - q.y0; if (w < .01 || h < .01) return;
    P.put('concrete', f, [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, -.08], [w, h, .16], tile && !plain ? '#6f6a62' : vary(plain ? mix(col, '#8b8983', .5) : col, r, .02, .02));
    if (tile && !plain) tiles(P, f, q.x0, q.x1, q.y0, q.y1, col, r, { tw: .3, th: .1, z: .006 }); };
  for (const F of faces) {
    let y = 0; const wn = o.win || { w: 1.6, h: 1.25, sill: .85 };
    floors.forEach((fh, k) => {
      if (k === 0 && F.front) { y += fh; return; }
      const n = F.plain ? Math.max(0, F.bays - 1) : F.bays, ww = F.front && o.band ? F.len / n - .5 : wn.w, hh = k === 0 ? 0 : wn.h, ops = [];
      if (k > 0) for (let i = 0; i < n; i++) { const xc = F.len * (i + .5) / n; ops.push({ x0: xc - ww / 2, x1: xc + ww / 2, y0: y + wn.sill, y1: y + wn.sill + hh, xc }); }
      for (const q of wallRows(0, F.len, y, y + fh, ops)) skin(F.f, q, F.plain);
      for (const q of ops) { sash(P, F.f, q.xc, q.y0 + .03, ww - .1, hh - .06, r, { z: -.06, frame: o.frame || '#8d8f8b', panes: ww > 2.4 ? 3 : 2 });
        if (F.front && o.film && r() < .5) { const t = o.film[(k + Math.floor(q.xc)) % o.film.length]; S.add(F.f, [q.xc, q.y0 + hh * .5, -.05], Math.min(ww - .5, 1.5), .42, t.text, { bg: t.bg || '#f4f2ea', fg: t.fg || '#2b4a7a', age: .3 }); } }
      if (!tile && !F.plain) P.put('concrete', F.f, [F.len / 2, y + fh - .06, .02], [F.len + .04, .12, .06], vary(trim, r, .02));
      if (F.plain && k > 0 && F.len > 6 && r() < .7) { const x = F.len * r.range(.2, .8); P.put('steel', F.f, [x, y + .5, .2], [.8, .03, .4], '#7e8383'); P.put('metal', F.f, [x, y + .8, .22], [.76, .56, .3], vary('#d3d3cb', r, .03)); }
      y += fh;
    });
    for (const x of [.12, F.len - .12]) if (!F.front || o.pipes) P.put('mround', F.f, [x, H / 2, .07], [.09, H, .09], vary('#a1a39e', r, .04)); // 竪樋
  }
  const gh = floors[0], oh = Math.min(2.5, gh - .5), ent = o.entrance ?? 1.5, x1 = W - .3 - ent;
  for (const q of [{ x0: 0, x1: .3, y0: 0, y1: gh }, { x0: W - .3, x1: W, y0: 0, y1: gh }, { x0: .3, x1: W - .3, y0: oh + .05, y1: gh }, ...(ent ? [{ x0: x1, x1: x1 + .25, y0: 0, y1: oh + .05 }] : [])]) skin(L, q, false);
  if (o.ground === 'shutter') shutter(P, L, .3, x1, oh, r, o.shutterCol || '#b3b5ad'); else shopGlass(P, L, .3, x1, oh, r, { frame: o.frame || '#7f8280', kick: mix(col, '#555', .4) });
  if (ent) { const xc = x1 + .25 + (ent - .25) / 2; P.put('dark', L, [xc, oh / 2, -1.2], [ent - .25, oh, .05], '#34322e'); P.put('dark', L, [xc, .01, -.6], [ent - .25, .02, 1.2], '#6a665c');
    for (let k = 0; k < 6; k++) P.put('concrete', L, [xc, .09 + k * .18, -.5 - k * .24], [ent - .3, .18, .26], '#8a877f');
    if (o.tenants) S.add(L, [xc, oh + .28, .01], ent - .4, .34, o.name || 'ビル', { bg: '#3b3d3f', fg: '#e9e4d6', age: .3 }); }
  if (o.awning) { const a = o.awning, w = x1 - .1, n = Math.round(w / .5); for (let i = 0; i < n; i++) { const c = vary(i % 2 ? '#efe9da' : a.col, r, .03);
      P.put('cloth', L, [.2 + (i + .5) * w / n, oh + .5, .46], [w / n, .02, 1.0], c, [.42, 0, 0]); P.put('cloth', L, [.2 + (i + .5) * w / n, oh + .21, .9], [w / n, .2, .012], c); }
    if (a.text) S.add(L, [.2 + w / 2, oh + .21, .908], Math.min(w - .4, 2.6), .18, a.text, { bg: a.col, fg: a.fg || '#fff', age: .4, size: .8 }); }
  if (o.sign) { const sw = Math.min(W - .8, o.sign.w || 4), sh = o.sign.h || .8, y = o.sign.y ?? gh + .55; P.put('metal', L, [W / 2, y, .04], [sw + .1, sh + .1, .07], vary('#4a4d4c', r, .03)); S.add(L, [W / 2, y, .08], sw, sh, o.sign.text, o.sign); }
  const ph = o.parapet ?? .7, top = H + ph;
  P.put('concrete', L, [W / 2, H + .05, -D / 2], [W - .3, .1, D - .3], PAL.tile, null, { role: 3 }); // (the roof slab: its map house's flat roof colour)
  faces.forEach(F => { skin(F.f, { x0: 0, x1: F.len, y0: H, y1: top }, F.plain); P.put('metal', F.f, [F.len / 2, top + .02, -.08], [F.len + .04, .045, .24], vary('#8d8f8b', r, .03)); });
  if (o.pediment) { P.put('concrete', L, [W / 2, top + .25, -.06], [W * .5, .5, .14], vary(col, r, .02)); P.put('concrete', L, [W / 2, top + .52, -.05], [W * .56, .08, .2], vary(trim, r, .02)); }
  if (o.roofKit) { const R = sub(L, 0, H + .1, -D);
    P.put('concrete', R, [W - 1.6, 1.25, 1.8], [2.4, 2.5, 2.8], vary(mix(col, '#8b8983', .5), r, .02)); P.put('metal', R, [W - 1.6, 1.0, 3.22], [.8, 1.9, .04], '#7c8585');
    for (const sx of [-.55, .55]) for (const sz of [-.55, .55]) P.put('steel', R, [2 + sx, .6, 2 + sz], [.07, 1.2, .07], '#7a6a5c');
    P.put('mround', R, [2, 2.0, 2], [1.5, 1.6, 1.5], vary('#c9c5b4', r, .03)); P.put('mround', R, [2, 2.84, 2], [1.56, .08, 1.56], '#a9a698');
    for (let i = 0; i < 3; i++) P.put('metal', R, [1.2 + i * 1.1, .42, D - 1.4], [.85, .75, .36], vary('#d3d3cb', r, .03)); }
  if (o.tenants) { const x = .2, w = .62, th = .95, n = o.tenants.length, y0 = gh + .6, z = .5, F = sub(L, x, 0, z, PI / 2);
    P.put('metal', L, [x, y0 + n * th / 2, z], [.14, n * th + .12, w + .1], '#3d4142');
    o.tenants.forEach((t, i) => S.add(F, [0, y0 + (n - i - .5) * th, .072], w, th - .05, t.text, { vert: t.text.length > 2, both: true, thick: .144, age: .5, ...t })); }
  if (o.canopy) arcade(P, L0, W, o.canopy, r);
  return { W, D, H: top + BASE };
}

// a plain two-storey house on a back lane: siding, a steel or tile roof, a porch, a kerosene tank
export function dwelling(P, S, L0, o, seed) {
  const r = rng(seed), W = o.W, D = o.D, h = 5.2, L = sub(L0, 0, BASE, 0), wall = o.wall || '#c6c1b4', p = .42, rise = D / 2 * Math.tan(p);
  P.put('concrete', L0, [W / 2, .05, -D / 2], [W + .06, .22, D + .06], vary('#86837b', r, .04));
  P.put('dark', L, [W / 2, h / 2, -D / 2], [W - .2, h - .05, D - .2], '#2a2622'); P.put('proxy', L, [W / 2, h / 2, -D / 2], [W, h, D], '#000');
  const ops = [{ x0: W * .25 - .7, x1: W * .25 + .7, y0: 3.4, y1: 4.5 }, { x0: W * .72 - .7, x1: W * .72 + .7, y0: 3.4, y1: 4.5 }, { x0: W * .62 - .55, x1: W * .62 + .55, y0: .9, y1: 2.0 }];
  const faces = [[L, W, ops], [sub(L, W, 0, -D, PI), W, ops.slice(0, 2)], [sub(L, 0, 0, -D, -PI / 2), D, [ops[0]]], [sub(L, W, 0, 0, PI / 2), D, [ops[1]]]];
  for (const [f, len, op] of faces) { const o2 = op.filter(q => q.x1 < len - .2); sheets(P, f, 0, len, 0, h, wall, r, { open: o2, pw: .4 }); for (const q of o2) sash(P, f, (q.x0 + q.x1) / 2, q.y0, q.x1 - q.x0 - .1, q.y1 - q.y0 - .05, r, { z: .01, rail: q.y0 > 3 && r() < .5 }); }
  for (const x of [.04, W - .04]) P.put('prism', L, [x, h, -D / 2], [D, rise, .07], vary(wall, r, .04), [0, PI / 2, 0]);
  // the door and its little canopy
  P.put('metal', L, [W * .2, 1.05, .03], [.9, 2.0, .05], vary('#7a6a58', r, .05)); P.put('metal', L, [W * .2, 2.25, .45], [1.4, .06, .9], vary('#9fa3a1', r, .03));
  const go = .3, Ls = (D / 2 + .5) / Math.cos(p), Yr = h + .1 + rise, Wr = W + 2 * go, metal = o.roof === 'metal', col = o.roofCol || '#3f5c74';
  for (const F of [sub(L, -go, Yr, -D / 2, 0, p), sub(L, W + go, Yr, -D / 2, PI, p)]) roofPlane(P, F, Wr, Ls, r, { metal, col });
  const ridge = sub(L, -go, Yr + .03, -D / 2);
  if (metal) P.put('rsheet', ridge, [Wr / 2, .02, 0], [Wr + .02, .07, .3], vary(col, r, .04), null, { role: 3 }); else layRidge(P, ridge, Wr, r, { courses: 2 });
  const T = sub(L, W - .9, 0, .6); for (const sx of [-.3, .3]) P.put('steel', T, [sx, .45, 0], [.04, .9, .04], '#8a8f8f'); P.put('metal', T, [0, 1.25, 0], [.8, .75, .55], vary('#c9cbc4', r, .03)); P.put('metal', T, [0, 1.66, 0], [.12, .08, .12], '#b4483b'); // 灯油タンク
  if (r() < .6) bike(P, sub(L0, W * .45, BASE, .8, PI / 2), r);
  return { W, D, H: Yr + BASE };
}

// a small 稲荷 at the back of the shops, facing a street: a red torii or two, stone lanterns, a little hall with a
// copper-green roof, the grove's trees. o: { name }
export function shrine(P, S, L0, o, seed) {
  const r = rng(seed), W = o.W, D = o.D, red = '#b8402e';
  P.put('gravel', L0, [W / 2, .03, -D / 2], [W, .1, D], '#a49c8a');
  for (let k = 0; k < Math.max(2, Math.floor(D / .55)); k++) P.put('cut', L0, [W / 2, .08, -.3 - k * .55], [.9, .08, .45], vary('#9a958b', r, .06)); // 参道の敷石
  const torii = (z, s) => { const T = sub(L0, W / 2, 0, z); for (const x of [-.9 * s, .9 * s]) { P.put('mround', T, [x, 1.3 * s, 0], [.2 * s, 2.6 * s, .2 * s], red); P.put('cut', T, [x, .12, 0], [.32 * s, .24, .32 * s], '#4a4644'); }
    P.put('metal', T, [0, 2.15 * s, 0], [2.2 * s, .14 * s, .16 * s], red); P.put('metal', T, [0, 2.62 * s, 0], [2.7 * s, .16 * s, .26 * s], '#2b2622'); P.put('metal', T, [0, 2.5 * s, 0], [2.5 * s, .1 * s, .2 * s], red);
    S.add(sub(T, 0, 2.38 * s, .09), [0, 0, 0], .32 * s, .4 * s, o.name.replace('古町', ''), { vert: true, bg: '#2b2622', fg: '#e9d9a0', age: .4 }); };
  torii(-.3, 1); torii(-1.4, .92);
  for (const s of [-1, 1]) { const T = sub(L0, W / 2 + s * 1.2, 0, -2.4); P.put('cut', T, [0, .35, 0], [.3, .7, .3], '#8f8a80'); P.put('cut', T, [0, .82, 0], [.42, .26, .42], '#9a958b'); P.put('cut', T, [0, 1.02, 0], [.5, .1, .5], '#86817a'); } // 灯籠
  // the hall
  const hw = 2.2, hd = 2.0, H0 = sub(L0, W / 2 - hw / 2, .5, -D + hd + .4);
  P.put('cut', L0, [W / 2, .25, -D + hd / 2 + .4], [hw + .6, .5, hd + .6], '#8f8a80');
  for (const x of [.1, hw - .1]) for (const z of [-.1, -hd + .1]) P.put('timber', H0, [x, .9, z], [.14, 1.8, .14], vary('#6b4a32', r, .05));
  P.put('board', H0, [hw / 2, .9, -hd + .06], [hw - .1, 1.8, .06], vary(PAL.cedar, r, .05)); P.put('paper', H0, [hw / 2, .95, -.05], [hw - .4, 1.3, .03], vary(PAL.paper, r, .03));
  P.put('board', H0, [hw / 2, .9, -hd / 2], [.06, 1.8, hd - .1], vary(PAL.cedar, r, .05));
  const F1 = sub(H0, -.4, 2.6, -hd / 2, 0, .5), F2 = sub(H0, hw + .4, 2.6, -hd / 2, PI, .5);
  for (const F of [F1, F2]) metalRoof(P, F, hw + .8, hd / 2 + .7, r, '#5f8f7a', { guard: false });
  P.put('rsheet', sub(H0, -.4, 2.63, -hd / 2), [(hw + .8) / 2, .02, 0], [hw + .9, .08, .3], '#55806e', null, { role: 3 });
  P.put('cloth', H0, [hw / 2, 1.95, .1], [hw - .2, .3, .02], '#efe9da'); // 幕
  for (let i = 0; i < 6; i++) { const T = sub(L0, W / 2 + .5 + i * .3, 0, -2.9); P.put('mround', T, [0, .9, 0], [.04, 1.8, .04], '#d9d4c4'); P.put('cloth', T, [.13, 1.2, 0], [.24, 1.1, .01], i % 2 ? '#b8402e' : '#e9dcc0'); } // 奉納幟
  // trees of the grove
  const tree = (x, z, h) => { P.put('trunk', L0, [x, h * .3, z], [.25, h * .6, .25], '#5a4636'); for (let k = 0; k < 12; k++) P.put('leaf', L0, [x + r.jit(1.1), h * (.5 + r() * .5), z + r.jit(1.1)], [.9 + r() * .6, .8 + r() * .4, .9 + r() * .6], vary(r.pick(['#3f5a36', '#4f6b3a', '#355030', '#5a7040']), r, .08), [r() * 3, r() * 3, 0]); };
  tree(.8, -D + .9, 6.5); tree(W - .9, -D + 1.2, 5.5); tree(W - .7, -1.0, 4.2);
  P.put('proxy', L0, [W / 2, 2.5, -D / 2], [W * .6, 5, D * .6], '#000');
  return { W, D, H: 6 };
}

// a temple of 寺町: plastered wall along the street with a tiled coping, a gate, the main hall behind with a deep tiled
// roof, a pine, stone lanterns. o: { name }
export function temple(P, S, L0, o, seed) {
  const r = rng(seed), W = o.W, D = o.D, wallH = 1.9;
  P.put('gravel', L0, [W / 2, .03, -D / 2], [W, .1, D], '#b4ab98');
  // the wall: plaster on a stone base, a coping of tiles, the gate in the middle
  const gate = [W / 2 - 1.4, W / 2 + 1.4];
  for (const [a, b] of [[0, gate[0]], [gate[1], W]]) { P.put('cut', L0, [(a + b) / 2, .25, -.2], [b - a, .5, .45], vary('#8f8a80', r, .05)); P.put('plaster', L0, [(a + b) / 2, .5 + (wallH - .5) / 2, -.2], [b - a, wallH - .5, .32], vary(PAL.kuraWhite, r, .02));
    for (let x = a; x < b - .1; x += .3) P.put('tileBox', L0, [Math.min(x + .15, b - .15), wallH + .05, -.2], [.3, .1, .62], vary(PAL.tile, r, .07), null, { role: 3 });
    P.put('tileBox', L0, [(a + b) / 2, wallH + .16, -.2], [b - a, .12, .2], vary(PAL.tileDark, r, .04), null, { role: 3 }); }
  for (const x of gate) P.put('timber', L0, [x, 1.6, -.2], [.32, 3.2, .32], vary('#5a4030', r, .05));
  P.put('timber', L0, [W / 2, 3.0, -.2], [3.2, .3, .35], vary('#5a4030', r, .05));
  { const F1 = sub(L0, gate[0] - .6, 3.95, -.2, 0, .55), F2 = sub(L0, gate[1] + .6, 3.95, -.2, PI, .55);
    for (const F of [F1, F2]) layRoof(P, F, () => [0, 4.0], 1.5, r, { barges: [{ side: -1, z0: 0, z1: 1.5 }, { side: 1, z0: 0, z1: 1.5 }] });
    layRidge(P, sub(L0, gate[0] - .6, 3.98, -.2), 4.0, r, { courses: 2 }); }
  S.add(sub(L0, W / 2, 3.45, .02), [0, 0, 0], .5, .9, o.name, { vert: true, mincho: true, bg: '#3a2c20', fg: '#e9dcb8', age: .6 });
  // the hall
  const hw = Math.min(10, W - 3), hd = Math.min(7, D - 4), hx = (W - hw) / 2, hz = -D + .8, H0 = sub(L0, hx, .6, hz + hd, 0);
  P.put('cut', L0, [W / 2, .3, hz + hd / 2], [hw + 1.2, .6, hd + 1.2], vary('#8f8a80', r, .04));
  for (let i = 0; i < 5; i++) P.put('cut', L0, [W / 2, .1 + i * .12, hz + hd + .5 + (4 - i) * .3], [2.4, .12, .3], '#8f8a80');
  P.put('dark', H0, [hw / 2, 2, -hd / 2], [hw - .3, 4, hd - .3], '#2a2622'); P.put('proxy', H0, [hw / 2, 2.2, -hd / 2], [hw, 4.4, hd], '#000');
  const n = 5; for (let i = 0; i <= n; i++) { const x = .15 + i * (hw - .3) / n; P.put('timber', H0, [x, 2, 0], [.26, 4, .26], vary('#6b4a32', r, .05)); P.put('timber', H0, [x, 2, -hd], [.26, 4, .26], vary('#6b4a32', r, .05)); }
  for (let i = 0; i < n; i++) { const x = .15 + (i + .5) * (hw - .3) / n, w = (hw - .3) / n - .3;
    P.put(i === 2 ? 'paper' : 'board', H0, [x, 1.4, -.08], [w, 2.6, .05], i === 2 ? vary(PAL.paper, r, .02) : vary('#6b4a32', r, .05));
    P.put('plaster', H0, [x, 3.4, -.06], [w, .9, .05], vary(PAL.kuraWhite, r, .02)); }
  for (const x of [.02, hw - .02]) P.put('plaster', H0, [x, 2, -hd / 2], [.08, 4, hd], vary(PAL.kuraWhite, r, .02));
  P.put('timber', H0, [hw / 2, 4.0, .02], [hw, .26, .3], vary('#5a4030', r, .05));
  const p = .62, ov = 1.6, Ls = (hd / 2 + ov) / Math.cos(p), Yr = 4.2 + (hd / 2) * Math.tan(p), go = 1.4;
  for (const F of [sub(H0, -go, Yr, -hd / 2, 0, p), sub(H0, hw + go, Yr, -hd / 2, PI, p)]) layRoof(P, F, () => [0, hw + 2 * go], Ls, r, { barges: [{ side: -1, z0: 0, z1: Ls }, { side: 1, z0: 0, z1: Ls }] });
  for (const s of [-1, 1]) P.put('prism', H0, [s < 0 ? -go + .3 : hw + go - .3, 4.2, -hd / 2], [hd + 1.2, Yr - 4.2, .1], vary(PAL.kuraWhite, r, .02), [0, PI / 2, 0]);
  layRidge(P, sub(H0, -go, Yr + .03, -hd / 2), hw + 2 * go, r, { courses: 4, scale: 1.3 });
  // a pine and lanterns in the court
  const pine = (x, z) => { P.put('trunk', L0, [x, 1.4, z], [.28, 2.8, .28], '#5a4636', [0, 0, .15]); for (let k = 0; k < 6; k++) P.put('leaf', L0, [x + .3 + r.jit(1.2), 2.6 + k * .35 + r.jit(.2), z + r.jit(1.0)], [1.6 + r(), .6 + r() * .3, 1.4 + r()], vary(r.pick(['#3a5532', '#2f4a2a', '#45603a']), r, .07)); };
  pine(1.5, -2.2); pine(W - 1.6, -2.6);
  for (const s of [-1, 1]) { const T = sub(L0, W / 2 + s * 2.2, 0, hz + hd + 1.6); P.put('cut', T, [0, .45, 0], [.36, .9, .36], '#8f8a80'); P.put('cut', T, [0, 1.05, 0], [.52, .3, .52], '#9a958b'); P.put('cut', T, [0, 1.3, 0], [.62, .14, .62], '#86817a'); }
  return { W, D, H: Yr + 1.5 };
}

// a pay car park: asphalt, white lines, wheel stops, the pay machine, a sign, cars. Its front (z = 0) on the lane.
export function parking(P, S, L0, o, seed) {
  const r = rng(seed), W = o.W, D = o.D, n = Math.floor(W / 2.5);
  P.put('asphalt', L0, [W / 2, .02, -D / 2], [W, .08, D], '#3a3b3e');
  for (let k = 0; k <= n; k++) P.put('paint', L0, [.1 + k * 2.5, .07, -D + 2.8], [.12, .01, 5.0], vary('#e9e6da', r, .08));
  for (let k = 0; k < n; k++) { P.put('curb', L0, [1.35 + k * 2.5, .12, -D + .8], [1.5, .12, .16], vary('#e2d75c', r, .05)); P.put('steel', L0, [1.35 + k * 2.5, .07, -D + 3.2], [.9, .03, .6], '#55595a'); } // 車止め, ロック板
  const M = sub(L0, W - .6, 0, -.6); P.put('metal', M, [0, .8, 0], [.55, 1.6, .45], '#e3e1d8'); P.put('lamp', M, [0, 1.25, .23], [.36, .22, .01], '#cfe0e8');
  const B = sub(L0, .5, 0, -.4); P.put('mround', B, [0, 1.4, 0], [.08, 2.8, .08], '#dcdcd4');
  S.add(B, [0, 2.55, .03], .9, .9, 'P', { bg: '#2b5fa8', fg: '#fff', both: true, thick: .06, age: .3, size: .8 }); S.add(B, [0, 1.9, .03], .9, .4, '24H 100円', { bg: '#f1ede0', fg: '#a3392e', both: true, thick: .06, age: .5, size: .5 });
  const cols = ['#d9d8d2', '#8a9aa3', '#7a3a34', '#3f4a55', '#e6e5df', '#b9a77a'];
  for (let k = 0; k < Math.min(n, o.cars ?? 3); k++) if (r() < .8) car(P, sub(L0, 1.35 + k * 2.5, 0, -D + 2.6, PI + r.jit(.04)), r, { col: r.pick(cols), type: r() < .2 ? 'truck' : 'kei' });
  // a block wall round the back
  for (let x = .2; x < W - .2; x += .4) for (let j = 0; j < 4; j++) P.put('curb', L0, [x + (j % 2) * .2, .1 + j * .2, -D + .06], [.39, .19, .12], vary(j === 3 ? '#8f8c84' : '#a29f96', r, .06));
  return { W, D, H: 1.6 };
}

// ---------- street furniture (frames in the street's own frame) ----------
export function paintRect(P, r, x0, x1, z0, z1, y, col = '#e4e1d6', wear = .08) {
  const alongX = x1 - x0 > z1 - z0, len = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / .7)), e = len / n;
  for (let i = 0; i < n; i++) { if (r() < wear) continue; const a = (alongX ? x0 : z0) + i * e, c = vary(col, r, .1, .05).multiplyScalar(r.range(.72, 1));
    if (alongX) P.put('paint', null, [a + e / 2, y, (z0 + z1) / 2], [e + .004, .01, (z1 - z0)], c); else P.put('paint', null, [(x0 + x1) / 2, y, a + e / 2], [(x1 - x0), .01, e + .004], c); }
}
export function vending(P, S, F, r, { col = '#e3e2da', trim = '#3d6a8c', text = 'つめた〜い' } = {}) {
  P.put('metal', F, [0, .93, 0], [1.02, 1.83, .72], vary(col, r, .02)); P.put('concrete', F, [0, .02, 0], [1.1, .08, .8], '#8a877f');
  P.put('lamp', F, [0, 1.3, .362], [.9, .78, .01], '#e9efe9'); P.put('metal', F, [0, 1.75, .365], [.94, .1, .012], trim);
  const cans = ['#b9483a', '#d9b24a', '#3f6f9a', '#e9e2d0', '#5d8a56', '#c9773c', '#3a3530', '#d98aa0'];
  for (let j = 0; j < 3; j++) { P.put('metal', F, [0, .98 + j * .25, .37], [.9, .02, .03], '#c9cbc4'); for (let i = 0; i < 9; i++) P.put('mround', F, [-.4 + i * .1, 1.06 + j * .25, .375], [.055, .13, .055], vary(r.pick(cans), r, .06)); }
  P.put('dark', F, [-.08, .28, .365], [.62, .16, .012], '#26282a');
  S.add(F, [-.15, .72, .372], .5, .16, text, { bg: trim, fg: '#fff', age: .3, size: .7 });
}
export function car(P, F, r, { type = 'kei', col = '#d9d8d2' } = {}) {
  const c = vary(col, r, .02), W = 1.46, L = 3.38, gl = '#1f2a30';
  for (const x of [-W / 2 + .1, W / 2 - .1]) for (const z of [-L * .32, L * .33]) P.put('tyre', F, [x, .27, z], [.17, .54, .54], '#1b1b1c');
  if (type === 'truck') {
    P.put('car', F, [0, .52, -.2], [W - .12, .22, L - .5], '#3a3b3c'); P.put('car', F, [0, 1.12, L / 2 - .55], [W, 1.3, 1.08], c);
    P.put('pane', F, [0, 1.42, L / 2 - .012], [W - .2, .5, .02], gl);
    P.put('car', F, [0, .68, -.6], [W, .07, 2.02], c); for (const s of [-1, 1]) P.put('car', F, [s * (W / 2 - .02), .85, -.6], [.035, .3, 2.0], c);
  } else {
    P.put('car', F, [0, .62, 0], [W, .72, L], c); P.put('car', F, [0, 1.3, -.22], [W - .08, .72, L * .66], c);
    P.put('pane', F, [0, 1.34, -.22 + L * .33 - .004], [W - .26, .46, .03], gl, [-.08, 0, 0]); P.put('pane', F, [0, 1.36, -.22 - L * .33 + .004], [W - .26, .42, .03], gl);
    for (const s of [-1, 1]) P.put('pane', F, [s * (W / 2 - .036), 1.36, -.22], [.02, .42, L * .56], gl);
  }
  for (const s of [-1, 1]) { P.put('lamp', F, [s * (W / 2 - .2), .72, L / 2 + .002], [.24, .13, .02], '#f4f0de'); P.put('shade', F, [s * (W / 2 - .16), .78, -L / 2 - .002], [.18, .16, .02], '#8a1c16'); }
  P.put('metal', F, [0, .42, L / 2 + .01], [.33, .165, .012], '#e6c63c'); P.put('car', F, [0, .33, 0], [W - .04, .2, L + .04], '#2c2d2f');
}
// a concrete pole with its arm, insulators, transformer and a street lamp; returns where its wires hang
export function pole(P, r, F, o = {}) {
  const h = o.h || 11.2, grey = () => vary('#9d9b94', r, .04);
  P.put('pole', F, [0, h / 2, 0], [.3, h, .3], grey());
  for (let k = 0; k < 3; k++) P.put('cloth', F, [0, 1.05 + k * .2, 0], [.31, .2, .31], k % 2 ? '#2a2927' : '#d9b93c');
  P.put('steel', F, [0, h - .5, 0], [.09, .09, 1.9], '#8a8f8f'); for (const d of [-.8, -.3, .8]) P.put('mround', F, [0, h - .36, d], [.1, .2, .1], '#e6e3da');
  if (o.tr) { P.put('steel', F, [0, h - 3.2, .36], [.5, .06, .7], '#8a8f8f'); P.put('mround', F, [0, h - 2.75, .42], [.52, .85, .52], vary('#a6a8a2', r, .03)); }
  if (o.light) { P.put('mround', F, [0, 6.6, -.75], [.05, .05, 1.5], '#9a9e9e'); P.put('metal', F, [0, 6.75, -1.5], [.2, .09, .5], '#d0d0c8'); P.put('lamp', F, [0, 6.7, -1.5], [.14, .03, .4], '#fff3d0'); }
  P.put('proxy', F, [0, h / 2, 0], [.3, h, .3], '#000');
  const w = (y, d) => new THREE.Vector3(0, y, d).applyMatrix4(F);
  return [-.8, -.3, .8].map(d => w(h - .24, d)).concat([w(h - 2, 0)]);
}
// a wire between two points, sagging, as a chain of thin bars
export function wire(P, a, b, sag, rad = .012) {
  const n = 8; let prev = a.clone();
  for (let i = 1; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t);
    const d = p.clone().sub(prev), len = d.length(), mid = prev.clone().add(p).multiplyScalar(.5), yaw = Math.atan2(d.x, d.z), pitch = -Math.asin(d.y / (len || 1));
    P.put('steel', null, [mid.x, mid.y, mid.z], [rad * 2, rad * 2, len + .02], '#1b1c1e', [pitch, yaw, 0]); prev = p; }
}
// signal heads: 縦型 (the vertical heads of snow country), red on top. F faces the traffic (+z)
export function signal(P, r, B, armYaw, faceYaw, state) {
  P.put('mround', B, [0, 3.3, 0], [.2, 6.6, .2], vary('#8f9a8f', r, .03)); P.put('mround', B, [0, .3, 0], [.28, .6, .28], '#7d877d');
  const A = sub(B, 0, 0, 0, armYaw); P.put('mround', A, [0, 6.15, 1.5], [.11, .11, 3.0], '#8f9a8f');
  const hp = new THREE.Vector3(0, 5.45, 2.7).applyMatrix4(A), H = sub(new THREE.Matrix4().makeTranslation(hp.x, hp.y, hp.z), 0, 0, 0, faceYaw);
  P.put('metal', H, [0, 0, 0], [.4, 1.3, .24], vary('#c4c6bf', r, .02)); P.put('metal', H, [0, 0, -.14], [.5, 1.42, .03], '#b5b7b0');
  const cols = [['#ff4a36', '#3a1410'], ['#ffc23a', '#3a3010'], ['#35f0b4', '#0e3328']];
  for (let k = 0; k < 3; k++) { const y = .42 - k * .42; P.put(state === k ? 'lampDisc' : 'mround', H, [0, y, .115], [.3, .3, .03], cols[k][state === k ? 0 : 1]); P.put('metal', H, [0, y + .17, .22], [.36, .02, .24], '#b5b7b0', [.25, 0, 0]); }
  P.put('mround', A, [0, 6.05, 2.7], [.05, .3, .05], '#8f9a8f');
  const ped = sub(B, 0, 2.75, 0, faceYaw + PI / 2); P.put('metal', ped, [0, 0, .2], [.34, .66, .2], vary('#c4c6bf', r, .02)); P.put('lamp', ped, [0, state === 0 ? -.16 : .16, .31], [.24, .24, .01], state === 0 ? '#35f0b4' : '#ff4a36');
  P.put('metal', B, [0, 1.3, .13], [.18, .26, .1], '#d9c23c'); // 押ボタン箱
}
export function snowArrow(P, B, s) { // 矢羽根
  P.put('mround', B, [0, 2.9, 0], [.09, 5.8, .09], '#e9e8e0'); P.put('mround', B, [0, 5.75, -s * .75], [.07, .07, 1.6], '#e9e8e0');
  for (let k = 0; k < 5; k++) P.put('metal', B, [0, 5.5 - k * .2, -s * 1.45], [.03, .2, .34 - k * .06], k % 2 ? '#e9e8e0' : '#c23b2e');
}
export function postBox(P, F, r) { const c = vary('#b23a2c', r, .03); P.put('mround', F, [0, .4, 0], [.16, .8, .16], c); P.put('metal', F, [0, 1.15, 0], [.5, .72, .46], c); P.put('dark', F, [0, 1.32, .235], [.3, .035, .01], '#1c1412'); }
export function busStop(P, S, F, r, name) { P.put('concrete', F, [0, .14, 0], [.5, .26, .5], '#8a877f'); P.put('mround', F, [0, 1.3, 0], [.05, 2.3, .05], '#d9d9d2'); P.put('mround', F, [0, 2.45, 0], [.5, .5, .04], '#c9773c');
  S.add(F, [0, 2.45, .022], .34, .34, 'バス', { bg: '#f1ede0', fg: '#c9573c', both: true, thick: .044, age: .3 }); P.put('metal', F, [0, 1.55, 0], [.4, .75, .03], '#e3e1d8'); S.add(F, [0, 1.75, .017], .36, .2, name, { bg: '#e3e1d8', fg: '#2d2a26', both: true, thick: .034, age: .3, size: .56 }); }
export function guardPipe(P, r, x0, z0, x1, z1, y) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2)), a = Math.atan2(x1 - x0, z1 - z0), F = sub(lot(x0, z0), 0, y, 0, a), c = () => vary('#e3e2da', r, .04);
  for (let i = 0; i <= n; i++) P.put('mround', F, [0, .42, i * len / n], [.075, .85, .075], c());
  for (const yy of [.42, .78]) P.put('mround', F, [0, yy, len / 2], [.05, .05, len], c());
}
export const LOT_RULES = { shophouse, box: boxBuilding, dwelling, shrine, temple, parking };
