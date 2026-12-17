// The middle-distance house: the piece-built house (piece-types.js, piece-build.js) pressed into one light shape.
// It is made from the very spec the pieces are laid from, so the two are one house at two levels of detail: the same
// body and bays, the same roof (gable, hip, hip-and-gable; pitch, eaves, verge), the same pent roofs, verandas and
// porches, the same wall system and the house's own colours. What the pieces build, this one draws on flat faces:
// a bay's boards, plaster, lattice or glass are a coloured rectangle each, the frame is a strip at each bay line, and
// the tiles' rolls and a steel roof's seams are stripes the roof's shader draws (aTile; houses.js roofMat).
// A house is two geometries, as house-models.js makes them: a body (vertex colours; aPart 1 the house's wall colour,
// 2 its boards) and a roof (its colour only a shade of the house's roof colour). The plot's ground, hedge and car
// are the plain form's own (house-models.js `yard`), since the yard is not a piece-built thing from this far.
// Units: the spec's u (+z the street, the plot's top at G); the geometry is scaled to the models' units (.01).
// No scene or DOM state.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, wallFrame, slopeFrame, TILE } from './piece-kit.js';
import { G, PAL } from './piece-build.js';
import { formSpecs, PIECE_TYPES, formCount } from './piece-types.js';
import { HOUSE_MODELS, HOUSE_GLASS, HOUSE_SKY_GLASS, HOUSE_GLASS_FRAME, HOUSE_PARTS } from './house-models.js';

const U = .01, UP = new THREE.Vector3(0, 1, 0);
// how proud of the wall each layer stands (u): the bay's filling, an opening in it, the frame over both
const LAYER = { fill: .04, open: .08, frame: .12, shade: .15 };
export const MID_TILE = Object.freeze({ roll: TILE.ew * 1.35, course: TILE.el * 1.35, seam: .5 }); // (the rolls as the middle tier of the pieces draws them)
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const blend = (a, b, t) => { const x = new THREE.Color(a).lerp(new THREE.Color(b), t); return [x.r, x.g, x.b]; };
const ratio = (a, ref) => { const x = new THREE.Color(a), y = new THREE.Color(ref); return [x.r / y.r, x.g / y.g, x.b / y.b]; };
const COL = {
  wall: [1, 1, 1], boards: ratio(new THREE.Color(PAL.cedar).lerp(new THREE.Color(PAL.cedarGrey), .5), PAL.cedar).map(v => v * .94), // (the boards weathered, as the pieces lay them)
  timber: lin(PAL.timber), timberDark: lin(PAL.timberDark), stone: lin(PAL.stone), concrete: lin(PAL.concrete), dark: lin(PAL.dark),
  shade: lin(PAL.eaveShade), paper: lin(PAL.paper), glass: lin(HOUSE_GLASS), lattice: blend(PAL.timberDark, PAL.paper, .45), koshi: blend(PAL.timberDark, PAL.paper, .18),
  mushiko: blend(PAL.dark, PAL.plaster, .45), door: lin(PAL.cedar), panelDoor: lin(PAL.door), alu: lin(PAL.aluDark), namako: blend('#7b8086', PAL.kuraWhite, .3),
  skyGlass: lin(HOUSE_SKY_GLASS), glassFrame: lin(HOUSE_GLASS_FRAME), reveal: blend(PAL.eaveShade, PAL.plaster, .35), // (a window's head in the wall's thickness: its shadow)
  shutter: lin('#9c9e9c'), porch: lin('#71878e'), deck: blend(PAL.pale, PAL.cedar, .35), pale: lin(PAL.pale)
};
const PART = { wall: HOUSE_PARTS.wall, boards: HOUSE_PARTS.boards };

// ---------- collecting faces ----------
class Faces {
  constructor() { this.p = []; this.c = []; this.part = []; this.tile = []; }
  // a triangle fan of points (THREE.Vector3, in u), turned so it faces `out`
  poly(points, out, colour, part = 0, tile = null) {
    const n = new THREE.Vector3().subVectors(points[1], points[0]).cross(new THREE.Vector3().subVectors(points[2], points[0]));
    const list = n.dot(out) < 0 ? [...points].reverse() : points, tl = tile && (n.dot(out) < 0 ? [...tile].reverse() : tile);
    for (let i = 1; i < list.length - 1; i++) for (const k of [0, i, i + 1]) {
      const q = list[k]; this.p.push(q.x * U, q.y * U, q.z * U); this.c.push(...colour); this.part.push(part);
      this.tile.push(...(tl ? tl[k] : [0, 0, 0]));
    }
  }
  // a rectangle on a frame's xy plane (frame: THREE.Matrix4), z proud of it
  rect(f, x0, x1, y0, y1, z, colour, part = 0) {
    if (x1 - x0 < .02 || y1 - y0 < .02) return;
    const out = new THREE.Vector3().setFromMatrixColumn(f, 2);
    this.poly([V(x0, y0, z), V(x1, y0, z), V(x1, y1, z), V(x0, y1, z)].map(q => q.applyMatrix4(f)), out, colour, part);
  }
  // a box in a frame: centre, size; `skip` the faces not worth drawing ('b' bottom, 't' top)
  box(f, [cx, cy, cz], [w, h, d], colour, part = 0, skip = 'b') {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const q = (x, y, z) => V(x, y, z).applyMatrix4(f), dir = (x, y, z) => V(x, y, z).transformDirection(f);
    this.poly([q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1)], dir(0, 0, 1), colour, part);
    this.poly([q(x0, y0, z0), q(x1, y0, z0), q(x1, y1, z0), q(x0, y1, z0)], dir(0, 0, -1), colour, part);
    this.poly([q(x1, y0, z0), q(x1, y0, z1), q(x1, y1, z1), q(x1, y1, z0)], dir(1, 0, 0), colour, part);
    this.poly([q(x0, y0, z0), q(x0, y0, z1), q(x0, y1, z1), q(x0, y1, z0)], dir(-1, 0, 0), colour, part);
    if (!skip.includes('t')) this.poly([q(x0, y1, z0), q(x1, y1, z0), q(x1, y1, z1), q(x0, y1, z1)], dir(0, 1, 0), colour, part);
    if (!skip.includes('b')) this.poly([q(x0, y0, z0), q(x1, y0, z0), q(x1, y0, z1), q(x0, y0, z1)], dir(0, -1, 0), colour, part);
  }
  // a bar from a to b (world u), w wide and h high: a ridge, a hip, a beam
  bar(a, b, w, h, colour, part = 0) {
    const x = new THREE.Vector3().subVectors(b, a), len = x.length(); if (len < .05) return; x.normalize();
    const y = UP.clone().addScaledVector(x, -UP.dot(x)).normalize(), z = new THREE.Vector3().crossVectors(x, y);
    this.box(new THREE.Matrix4().makeBasis(x, y, z).setPosition(a), [len / 2, h / 2, 0], [len, h, w], colour, part, '');
  }
  geometry(roof) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (roof) g.setAttribute('aTile', new THREE.Float32BufferAttribute(this.tile, 3)); else g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.computeVertexNormals(); return g;
  }
}

// ---------- one roof plane ----------
// frame: slopeFrame (x along the eave, z down the slope, origin on the ridge); range(z) → [xa, xb]; breaks: the
// distances down the slope where the plane's outline turns (a hip-and-gable's long plane turns at the gable's foot).
// verges: which ends are a gable's verge (-1 the plane's start, 1 its end), down to z1.
const ROOF = { lift: .06, thick: .26, under: .5, edge: .58 }; // (thick .2 → .26, b2-house: a model's eave reads thick)
function plane(R, f, range, L, { z0 = 0, breaks = [], verges = [], metal = false, edge = true } = {}) {
  const zs = [z0, ...breaks.filter(z => z > z0 + .01 && z < L - .01), L], kind = metal ? 2 : 1, n = new THREE.Vector3().setFromMatrixColumn(f, 1);
  const at = (x, z, y = ROOF.lift) => V(x, y, z).applyMatrix4(f), tl = (x, z) => [x, z, kind];
  for (let i = 0; i < zs.length - 1; i++) {
    const za = zs[i], zb = zs[i + 1], [a0, b0] = range(za), [a1, b1] = range(zb);
    const pts = [[a0, za], [b0, za], [b1, zb], [a1, zb]].filter((q, k, all) => k === 0 || Math.hypot(q[0] - all[k - 1][0], q[1] - all[k - 1][1]) > 1e-3);
    if (pts.length < 3) continue;
    R.poly(pts.map(([x, z]) => at(x, z)), n, [1, 1, 1], 0, pts.map(([x, z]) => tl(x, z)));
    R.poly(pts.map(([x, z]) => at(x, z, ROOF.lift - ROOF.thick)), n.clone().negate(), [ROOF.under, ROOF.under, ROOF.under]); // the soffit
  }
  if (!edge) return;
  const [ea, eb] = range(L), down = new THREE.Vector3().setFromMatrixColumn(f, 2), e = [ROOF.edge, ROOF.edge, ROOF.edge];
  // the eave's edge; on a tiled roof it carries the row of the eave tiles' round ends (aTile.z 3: the roof's shader, houses.js)
  const ends = metal ? null : [[ea, 0, 3], [eb, 0, 3], [eb, 0, 3], [ea, 0, 3]];
  R.poly([at(ea, L), at(eb, L), at(eb, L, ROOF.lift - ROOF.thick), at(ea, L, ROOF.lift - ROOF.thick)], down, metal ? e : [.78, .78, .78], 0, ends);
  for (const v of verges) { const z1 = v.z1 ?? L, x = zz => range(zz)[v.side < 0 ? 0 : 1], side = new THREE.Vector3().setFromMatrixColumn(f, 0).multiplyScalar(v.side);
    R.poly([at(x(z0), z0), at(x(z1), z1), at(x(z1), z1, ROOF.lift - ROOF.thick), at(x(z0), z0, ROOF.lift - ROOF.thick)], side, e); }
}

// ---------- glass ----------
// A glazed opening as a model has it (12-09, b2-house): the wall is thick, so the opening sits in it with a shadow
// under its head; the frame shows round it; the panes are split by thin bars. sky: the glass shows the sky (the
// engawa's and the glass doors', DESIGN.md 「玻璃缘侧」: a bright band), else the darker window glass.
function glazed(B, f, o, z, { sky = false, leaves = 2, frame = COL.glassFrame } = {}) {
  const w = o.x1 - o.x0, h = o.y1 - o.y0, t = Math.min(.07, w * .06), n = Math.max(1, leaves);
  B.rect(f, o.x0 - t, o.x1 + t, o.y0 - t, o.y1 + t, z, frame);
  for (let i = 0; i < n; i++) { const a = o.x0 + i * w / n + (i ? t * .4 : 0), b = o.x0 + (i + 1) * w / n - (i < n - 1 ? t * .4 : 0);
    B.rect(f, a, b, o.y0, o.y1, z + .015, sky ? COL.skyGlass : COL.glass); }
  B.rect(f, o.x0, o.x1, o.y1 - Math.min(.16, h * .14), o.y1, z + .03, COL.reveal); // the head's shadow in the wall's depth
}
// ---------- one bay ----------
// f: the wall's frame at the storey's floor; the bay from xa to xb, h high; yk its head (piece-build.js fillBay)
function bay(B, f, xa, xb, type, h, yk) {
  const xc = (xa + xb) / 2, w = xb - xa, top = yk - .045, F = LAYER.fill, O = LAYER.open;
  const boards = (y0, y1) => B.rect(f, xa, xb, y0, y1, F, COL.boards, PART.boards);
  const open = (o, colour) => B.rect(f, o.x0, o.x1, o.y0, o.y1, O, colour);
  const lintel = () => B.rect(f, xa, xb, yk - .05, yk + .05, O, COL.timber);
  switch (type) {
    case 'board': case 'upright': boards(0, h); break;
    case 'half': boards(0, Math.min(.95, h * .45)); break;
    case 'low': boards(0, Math.min(.55, h * .3)); break;
    case 'plaster': case 'plain': case 'siding': break;
    case 'window': { const d = Math.min(.56, w / 2 - .2), y0 = Math.min(.98, top - .7); boards(0, y0 - .06); lintel(); open({ x0: xc - d, x1: xc + d, y0, y1: Math.min(1.62, top - .08) }, COL.lattice); break; } // (boards to the sill, plaster above: the design's light wall over deep wood, b2-house)
    case 'sash': case 'sashBoard': { const d = Math.min(.62, w / 2 - .22), o = { x0: xc - d, x1: xc + d, y0: Math.min(.9, h * .4), y1: Math.min(h - .35, 1.9) };
      if (type === 'sashBoard') boards(0, h); else boards(0, Math.min(.6, o.y0 - .2));
      glazed(B, f, o, O); break; }
    case 'high': { const d = Math.min(.4, w / 2 - .25); boards(0, h); open({ x0: xc - d, x1: xc + d, y0: h - .95, y1: h - .45 }, COL.lattice); break; }
    case 'door': case 'doorPlain': lintel(); B.rect(f, xa, xb, 0, .8, O, COL.door, PART.boards); B.rect(f, xa, xb, .8, top, O, COL.paper); break;
    case 'genkan': lintel(); B.rect(f, xa, xb, 0, .7, O, COL.door, PART.boards); B.rect(f, xa, xb, .7, top, O, COL.koshi); break;
    case 'shoji': lintel(); glazed(B, f, { x0: xa + .06, x1: xb - .06, y0: .06, y1: top - .04 }, O, { sky: true, leaves: 2 }); break; // (today's engawa: aluminium glass doors, not paper: japan-look/README.md 1)
    case 'koshi': lintel(); B.rect(f, xa, xb, 0, .4, O, COL.door, PART.boards); B.rect(f, xa, xb, .4, top, O, COL.koshi); break;
    case 'mushiko': B.rect(f, xa + .2, xb - .2, h * .3, h * .78, O, COL.mushiko); break;
    case 'open': lintel(); B.rect(f, xa, xb, 0, top, O, COL.dark); break;
    case 'sidingSash': case 'sidingTall': { const tall = type === 'sidingTall', d = Math.min(tall ? .45 : .68, w / 2 - .25);
      glazed(B, f, { x0: xc - d, x1: xc + d, y0: tall ? .25 : Math.min(.85, h * .35), y1: Math.min(h - .4, 1.95) }, O, { frame: COL.alu, leaves: tall ? 1 : 2 }); break; }
    case 'sidingDoor': { const dh = Math.min(2.05, h - .3); open({ x0: xc - .48, x1: xc + .24, y0: 0, y1: dh }, COL.panelDoor); open({ x0: xc + .26, x1: xc + .48, y0: dh * .2, y1: dh * .92 }, COL.glass); break; }
    case 'sheet': for (let x = xa + .12; x < xb - .06; x += .24) B.rect(f, x, x + .06, 0, h, F, COL.wall.map(v => v * .86), PART.wall); break; // (the cladding's ribs: shade lines)
    case 'shutter': { const dh = Math.min(2.25, h - .2), sw = w - .3; B.rect(f, xc - sw / 2, xc + sw / 2, 0, dh, O, COL.shutter);
      for (let y = .18; y < dh - .05; y += .18) B.rect(f, xc - sw / 2, xc + sw / 2, y, y + .03, O + .01, COL.shutter.map(v => v * .8));
      B.rect(f, xc - sw / 2 - .05, xc + sw / 2 + .05, dh, dh + .24, LAYER.frame, COL.alu); break; }
    case 'shop': { const tp = Math.min(2.25, h - .3); B.rect(f, xa, xb, 0, .36, O, COL.alu); B.rect(f, xa + .03, xb - .03, .36, tp, O, COL.glass); break; }
    default: throw new Error('unknown bay ' + type);
  }
}

// ---------- one body (piece-build.js buildHouse, the same numbers) ----------
function body(B, R, spec) {
  const S = { h0: .32, eave: .9, over: .7, roof: 'gable', style: 'minka', storeys: 1, ground: G, gableFrac: .42, x: 0, z: 0, rot: 0, ...spec };
  const kura = S.style === 'kura', siding = S.style === 'siding', modern = S.style === 'modern' || siding, poured = modern || S.raised, metal = !!S.metal;
  const base = new THREE.Matrix4().makeRotationY(S.rot).setPosition(S.x, 0, S.z), fr = m => m.premultiply(base);
  const { W, D, eave: e } = S, hw = W / 2, hd = D / 2, g = S.ground;
  const ys = g + S.h0 + (kura || poured ? 0 : .14);
  const run = D / 2 + e, p = Math.atan2(S.rise, run), tp = Math.tan(p), yPlate = S.top + e * tp;
  const wallTop = yPlate - (kura ? .04 : .24), H = wallTop - ys;
  const sides = [
    { key: 'S', o: V(-hw, 0, hd), n: V(0, 0, 1), len: W, bays: S.nx, long: true },
    { key: 'E', o: V(hw, 0, hd), n: V(1, 0, 0), len: D, bays: S.nz, long: false },
    { key: 'N', o: V(hw, 0, -hd), n: V(0, 0, -1), len: W, bays: S.nx, long: true },
    { key: 'W', o: V(-hw, 0, -hd), n: V(-1, 0, 0), len: D, bays: S.nz, long: false },
  ];
  const storeys = S.storeys === 2 ? [{ y: ys, h: S.h1 - .12, types: S.sides }, { y: ys + S.h1, h: H - S.h1, types: S.upper || S.sides }] : [{ y: ys, h: H, types: S.sides }];
  const wallPart = PART.wall, top = yPlate + .02; // (the wall's face runs up under the roof)
  for (const s of sides) {
    if (S.sides[s.key] === 'none') continue;
    const gF = fr(wallFrame(s.o.clone().setY(g), s.n)), f0 = fr(wallFrame(s.o.clone().setY(ys), s.n)), F = LAYER.frame;
    B.rect(gF, -.1, s.len + .1, 0, ys - g, .06, kura ? COL.stone : poured ? COL.concrete : COL.stone);
    B.rect(f0, 0, s.len, 0, top - ys, 0, COL.wall, wallPart);
    if (S.raised && s.key === (S.garage || 'S')) { const w = Math.min(2.6, s.len * .45); B.rect(gF, s.len * .35 - w / 2, s.len * .35 + w / 2, S.h0 * .05, S.h0 * .8, .1, COL.shutter); }
    if (kura) { // the tiled skirt or the boards' casing, the door or the barred window
      const kind = S.sides[s.key][0], xc = s.len / 2;
      if (S.sheath && kind !== 'door') B.rect(f0, -.1, s.len + .1, 0, H * S.sheath, LAYER.fill, COL.boards, PART.boards);
      else for (const [a, b] of kind === 'door' ? [[-.08, xc - 1.36], [xc + 1.36, s.len + .08]] : [[-.08, s.len + .08]]) B.rect(f0, a, b, 0, S.skirt ?? 1.16, LAYER.fill, COL.namako);
      if (kind === 'door') { B.rect(f0, xc - .48, xc + .48, 0, 2, LAYER.open, COL.timber); for (const k of [-1, 1]) B.rect(f0, xc + k * 1 - .28, xc + k * 1 + .28, .02, 2.02, LAYER.open, COL.wall, wallPart); }
      else if (kind === 'window') B.rect(f0, xc - .25, xc + .25, H - 1.45, H - .85, LAYER.open, COL.dark);
      B.rect(f0, -.12, s.len + .12, H - .44, H - .04, LAYER.shade, COL.wall, wallPart); // 鉢巻
      continue;
    }
    storeys.forEach((st, k) => {
      const f = fr(wallFrame(s.o.clone().setY(st.y), s.n)), types = st.types[s.key], ken = s.len / s.bays, yk = Math.min(1.85, st.h - .42);
      for (let i = 0; i < s.bays; i++) {
        if (siding) { bay(B, f, i * ken - (i ? 0 : .06), (i + 1) * ken + (i === s.bays - 1 ? .06 : 0), types[i % types.length], st.h, yk); continue; }
        bay(B, f, i * ken + .065, (i + 1) * ken - .065, types[i % types.length], st.h, yk);
        B.rect(f, i * ken - .05, i * ken + .05, 0, st.h, F, COL.timber);                         // 柱 (.14 → .1 wide, b2-house: from a little way off a frame of .14 read as a drawn grid)
      }
      if (!siding) B.rect(f, s.len - .05, s.len + .05, 0, st.h, F, COL.timber);
      if (k === 0 && storeys.length > 1) B.rect(f, -.05, s.len + .05, st.h, st.h + .12, F, siding ? COL.wall : COL.timber, siding ? wallPart : 0); // 胴差
    });
    if (!siding) { if (!poured) B.rect(f0, -.07, s.len + .07, -.14, 0, F, COL.timber);            // 土台
      B.rect(f0, -.1, s.len + .1, H, H + .22, F, COL.timber); }                                   // 桁 / 梁
    B.rect(f0, -.05, s.len + .05, H - .42, H, LAYER.shade, COL.shade);                            // the eave's shadow on the wall
  }
  // ---- the roof (piece-build.js layRoofOver) ----
  const cp = Math.cos(p), sp = Math.sin(p), L = run / cp, ridgeY = S.top + S.rise + .08 / cp, Le = W + 2 * e, eaveY = ridgeY - L * sp;
  const ridge = [.8, .8, .8], hipC = [.86, .86, .86], world = (x, y, z) => V(x, y, z).applyMatrix4(base);
  if (S.roof === 'gable') {
    const Wr = W + 2 * S.over;
    for (const d of [1, -1]) plane(R, fr(slopeFrame(V(-d * Wr / 2, ridgeY, 0), V(0, 0, d), p)), () => [0, Wr], L, { metal, verges: [{ side: -1 }, { side: 1 }] });
    R.bar(world(-Wr / 2 + .04, ridgeY + .02, 0), world(Wr / 2 - .04, ridgeY + .02, 0), metal ? .46 : .5, metal ? .12 : kura ? .34 : .28, ridge);
    for (const s of sides) if (!s.long) { // the gable ends
      const yb = wallTop + (kura ? .04 : .2), Hg = yPlate - yb + hd * tp - .01, f = fr(wallFrame(s.o.clone().setY(yb), s.n)), out = new THREE.Vector3().setFromMatrixColumn(f, 2);
      const boards = S.gable === 'boards' && !kura;
      B.poly([V(-.1, 0, .01), V(D + .1, 0, .01), V(D / 2, Hg + .03, .01)].map(q => q.applyMatrix4(f)), out, boards ? COL.boards : COL.wall, boards ? PART.boards : wallPart);
      if (kura) B.rect(f, D / 2 - .2, D / 2 + .2, Hg * .36 - .22, Hg * .36 + .22, LAYER.open, COL.dark);
      else if (boards) B.rect(f, D / 2 - .25, D / 2 + .25, Hg * .45 - .17, Hg * .45 + .17, LAYER.open, COL.dark);
      else if (!siding) { const half = hd * (1 - .62 / Hg) - .2; if (half > .4) B.rect(f, D / 2 - half, D / 2 + half, .57, .67, LAYER.open, COL.timber); // 貫
        B.rect(f, D / 2 - .065, D / 2 + .065, 0, Hg - .2, LAYER.open, COL.timber); }                                                                  // 束
    }
  } else if (S.roof === 'hip') {
    const Lr = Math.max(.4, W - D);
    for (const d of [1, -1]) plane(R, fr(slopeFrame(V(-d * Le / 2, ridgeY, 0), V(0, 0, d), p)), z => [Le / 2 - Lr / 2 - z * cp, Le / 2 + Lr / 2 + z * cp], L, { metal });
    for (const s of [1, -1]) plane(R, fr(slopeFrame(V(s * Lr / 2, ridgeY, 0), V(s, 0, 0), p)), z => [-z * cp, z * cp], L, { metal });
    R.bar(world(-Lr / 2 - .15, ridgeY + .02, 0), world(Lr / 2 + .15, ridgeY + .02, 0), .42, metal ? .12 : .22, ridge);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) R.bar(world(sx * Le / 2, eaveY + .06, sz * run), world(sx * Lr / 2, ridgeY + .04, 0), .3, .12, hipC);
  } else { // 入母屋
    const zb = L * S.gableFrac, Wg = Le - 2 * (L - zb) * cp, yb = ridgeY - zb * sp, half = z => z < zb ? Wg / 2 : Wg / 2 + (z - zb) * cp;
    for (const d of [1, -1]) plane(R, fr(slopeFrame(V(-d * Le / 2, ridgeY, 0), V(0, 0, d), p)), z => [Le / 2 - half(z), Le / 2 + half(z)], L, { metal, breaks: [zb], verges: [{ side: -1, z1: zb }, { side: 1, z1: zb }] });
    for (const s of [1, -1]) plane(R, fr(slopeFrame(V(s * Wg / 2, yb, 0), V(s, 0, 0), p)), z => [-(zb + z) * cp, (zb + z) * cp], L - zb, { metal });
    R.bar(world(-Wg / 2 + .04, ridgeY + .02, 0), world(Wg / 2 - .04, ridgeY + .02, 0), .5, metal ? .12 : .28, ridge);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) R.bar(world(sx * Le / 2, eaveY + .06, sz * run), world(sx * (Wg / 2 - .05), yb + .06, sz * zb * cp), .3, .12, hipC);
    for (const sx of [-1, 1]) { const f = fr(wallFrame(V(sx * (Wg / 2 - .25), yb - .05, sx * zb * cp), V(sx, 0, 0))), w = 2 * zb * cp, Hg = ridgeY - yb - .05, out = new THREE.Vector3().setFromMatrixColumn(f, 2);
      B.poly([V(-.05, 0, 0), V(w + .05, 0, 0), V(w / 2, Hg, 0)].map(q => q.applyMatrix4(f)), out, COL.wall, wallPart);
      B.rect(f, w / 2 - .35, w / 2 + .35, Hg * .35, Hg * .75, LAYER.open, COL.dark); B.rect(f, -.1, w + .1, -.02, .08, LAYER.open, COL.timberDark); }
  }
  for (const ex of S.extras || []) extra(B, R, fr, sides, ex, { ...S, ys, H, kura, metal, ridgeY });
}

// ---------- pent roofs, verandas, canopies, porches, the step, the smoke louvre (piece-build.js extra) ----------
function extra(B, R, fr, sides, e, S) {
  if (e.type === 'louvre') {
    const lf = fr(new THREE.Matrix4().setPosition(e.x || 0, S.ridgeY - .05, 0));
    B.box(lf, [0, .3, 0], [1.6, .6, .9], COL.timber);
    for (const d of [1, -1]) plane(R, lf.clone().multiply(slopeFrame(V(-d * 1.1, .85, 0), V(0, 0, d), .45)), () => [0, 2.2], .85, { edge: false });
    return;
  }
  const s = sides.find(q => q.key === e.side), f = fr(wallFrame(s.o.clone().setY(S.ys), s.n)), ken = s.len / s.bays;
  const xa = e.from * ken - (e.pad ?? .2), xb = e.to * ken + (e.pad ?? .2), len = xb - xa, y0 = -S.ys + S.ground;
  if (e.type === 'pent' || e.type === 'engawa' || e.type === 'canopy') {
    const depth = e.depth, pitch = e.pitch, Ll = depth / Math.cos(pitch);
    const origin = s.o.clone().setY(S.ys + e.y).addScaledVector(V(0, 1, 0).cross(s.n), xa).addScaledVector(s.n, S.kura ? .1 : .07);
    plane(R, fr(slopeFrame(origin, s.n, pitch)), () => [0, len], Ll, { z0: .02, metal: e.metal ?? S.metal, verges: [{ side: -1 }, { side: 1 }] });
    if (e.type === 'canopy' || (e.type === 'pent' && !e.posts)) return;
    const zp = depth - .25, yb = e.y - zp * Math.tan(pitch) - .17, posts = Math.max(1, Math.round(len / 1.9));
    for (let i = 0; i <= posts; i++) B.box(f, [xa + .2 + i * (len - .4) / posts, (yb + y0) / 2, zp], [.12, yb - y0, .12], COL.timber);
    B.box(f, [xa + len / 2, yb + .06, zp], [len + .1, .12, .12], COL.timber, 0, '');
    if (e.type === 'engawa') { B.box(f, [xa + len / 2, (y0 - .02) / 2, zp / 2], [len - .1, -y0 + .02, zp], COL.deck, 0, 'b');
      // the veranda closed in glass along its posts (ガラス戸の縁側): a bright band under the pent
      for (let i = 0; i < posts; i++) { const a = xa + .2 + i * (len - .4) / posts + .07, b = xa + .2 + (i + 1) * (len - .4) / posts - .07;
        glazed(B, f, { x0: a, x1: b, y0: .04, y1: yb - .08 }, zp + .02, { sky: true, leaves: 2 }); } }
  } else if (e.type === 'porch') {
    const top = e.h ?? 2.3, d = e.depth ?? 1.3, hh = top - y0;
    B.box(f, [xa + len / 2, y0 + hh / 2, d / 2], [len, hh, d], COL.porch);
    for (const x of [xa, xb]) B.rect(f, x - .04, x + .04, y0, top, d + .01, COL.alu);
    R.box(f, [xa + len / 2, top + .04, d / 2 + .05], [len + .2, .1, d + .2], [.8, .8, .8], 0, 'b');
  } else if (e.type === 'step') B.box(f, [(xa + xb) / 2 + (e.dx || 0), y0 + .08, .55], [len * .8, .18, .7], COL.stone, 0, 'b');
}

// ---------- the model of a form ----------
const cache = new Map();
export const MID_TYPES = Object.freeze(PIECE_TYPES.filter(t => HOUSE_MODELS[t]));
// { body, roof }: the house of this type, form and roof system (0 tile, 1 steel) with its plain yard
export function midHouseModel(type, form, metal = 0) {
  const key = type + ':' + form + ':' + (metal ? 1 : 0);
  if (cache.has(key)) return cache.get(key);
  const B = new Faces(), R = new Faces();
  for (const spec of formSpecs(type, form, 0, metal)) body(B, R, spec);
  const yard = HOUSE_MODELS[type].yard, own = [B.geometry(false), R.geometry(true)];
  const join = (mine, theirs, roof) => { if (!theirs) return mine; const t = theirs.clone();
    if (roof) t.setAttribute('aTile', new THREE.Float32BufferAttribute(new Float32Array(t.attributes.position.count * 3), 3));
    const g = mergeGeometries([mine, t]); mine.dispose(); t.dispose(); return g; };
  const model = { body: join(own[0], yard?.body, false), roof: join(own[1], yard?.roof, true), triangles: (own[0].attributes.position.count + own[1].attributes.position.count) / 3 };
  for (const g of [model.body, model.roof]) { g.computeBoundingBox(); g.computeBoundingSphere(); }
  cache.set(key, model); return model;
}
export const midHouseForms = type => formCount(type);
