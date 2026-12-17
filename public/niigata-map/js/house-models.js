// Reusable illustrated buildings. No scene, DOM or placement state: each type is
// one vertex-coloured body and one roof geometry, ready for the existing tile instances,
// and the list of trees its plot asks the map to plant (HOUSE_PLOTS).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOOK } from './assets/core/look.js';
const DESIGN = LOOK.albedo.house, hexOf = lin => new THREE.Color().setRGB(...lin).getHex();

export const HOUSE_GLASS = 0x667d88; // the window panes' colour (houses.js lights them at night)
// the engawa's and the glass doors' panes: they show the sky, a bright band along the ground floor (DESIGN.md 「玻璃缘侧」); lit at night like the others
export const HOUSE_SKY_GLASS = hexOf(DESIGN.glassSky), HOUSE_GLASS_FRAME = hexOf(DESIGN.glassFrame);
const C = {
  plaster: 0xf5f1e7, white: 0xfaf8f0, timber: 0xd9c4a0, wood: 0x8a5f3e,
  dark: 0x4b3d33, glass: HOUSE_GLASS, frame: 0xe2d8c4, stone: 0xb3ad9c,
  brick: 0xb3775a, green: 0x5f7f6c, steel: 0x869799
};
// Walls and weatherboards have no colour of their own: each house brings its own (houses.js houseLook: white or cream
// plaster, earthen wall, mortar, cedar board, burnt cedar 焼杉). Such faces carry only a shade in their colour, and in
// aPart which of the house's two colours they take: 1 the wall, 2 the boards (0: the face keeps its colour).
export const HOUSE_PARTS = Object.freeze({ wall: 1, boards: 2 });
const PART = { [C.plaster]: 1, [C.white]: 1, [C.timber]: 2 };
function colour(geometry, hex, foot = 1) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const part = PART[hex] || 0, c = part ? new THREE.Color(hex === C.white ? 0xffffff : 0xf6f6f6) : new THREE.Color(hex), p = g.attributes.position, colours = [], parts = [];
  g.computeBoundingBox();
  const low = g.boundingBox.min.y + (g.boundingBox.max.y - g.boundingBox.min.y) * .2;
  for (let i = 0; i < p.count; i++) {
    const k = p.getY(i) <= low ? foot : 1;
    colours.push(c.r * k, c.g * k, c.b * k); parts.push(part);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(parts, 1));
  return g;
}
const box = (w, d, h, x = 0, y = 0, z = 0) =>
  new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y + h / 2, z);
const body = (w, d, h, hex = C.plaster, x = 0, y = 0, z = 0, foot = .8) => // (foot: a wall is darker toward the ground, where rain and snow weather it)
  colour(box(w, d, h, x, y, z), hex, foot);
function panel(w, h, x, y, z, hex, turn = 0) {
  return colour(new THREE.PlaneGeometry(w, h).toNonIndexed().rotateY(turn).translate(x, y + h / 2, z), hex);
}
function opening(parts, x, y, z, w, h, turn = 0, glass = C.glass, frame = C.frame, role = 'facade') {
  const nx = Math.sin(turn), nz = Math.cos(turn);
  const border = panel(w, h, x + nx * .0006, y, z + nz * .0006, frame, turn);
  const pane = panel(w - .0025, h - .0025, x + nx * .0009, y + .00125, z + nz * .0009, glass, turn);
  border.userData.role = pane.userData.role = role;
  parts.push(border, pane);
}
function windows(parts, w, d, y, h, count, back = true) {
  for (let i = 0; i < count; i++) {
    const x = w * ((i + .5) / count - .5), width = w / count * .64;
    opening(parts, x, y, d / 2, width, h);
    if (back) opening(parts, x, y, -d / 2, width * .85, h, Math.PI);
  }
}
// A floor's windows as one band (midview 12-13; the owner of the round before: 「那个楼也没有任何细节」). A town's
// apartments and offices are icons at every distance and some 4–8 px tall from 10 to 30 away: their windows, each a
// pane in a frame a fifth of a pixel wide, averaged into the wall's grey and the block read as a plain box. In one band
// a floor (a ribbon window, a balcony's shaded recess) the floors show as dark lines across the wall from as far as
// a floor is a pixel or two (map-rules §3: 8–16 px a simple shape, but what makes it this kind of building must show).
// The band is the windows' glass, so at night the floors light up along it (houses.js uLights); fewer faces than the
// panes it replaces.
const band = (parts, x, y, z, w, h, turn = 0) => opening(parts, x, y, z, w, h, turn);
function entry(parts, w, z, { x = 0, h = .024, glass = C.dark, step = .009 } = {}) {
  opening(parts, x, .002, z, w, h, 0, glass, C.wood, 'entry');
  parts.push(body(w + .009, step, .0025, C.stone, x, 0, z + step / 2, 1));
}
function face(vertices, hex) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return hex === undefined ? g : colour(g, hex);
}
function pitched(parts, roofs, w, d, y, rise, eave, { hip = false, axis = 'x', wall = C.plaster, x = 0, z = 0 } = {}) {
  const rw = axis === 'z' ? d : w, rd = axis === 'z' ? w : d;
  const W = rw / 2 + eave, D = rd / 2 + eave, R = hip ? Math.max(.004, W - D * .85) : W;
  const vertices = [], tri = (a, b, c) => vertices.push(...a, ...b, ...c);
  const e = [[-W, y, -D], [W, y, -D], [W, y, D], [-W, y, D]], r = [[-R, y + rise, 0], [R, y + rise, 0]];
  tri(e[3], e[2], r[1]); tri(e[3], r[1], r[0]);
  tri(e[1], e[0], r[0]); tri(e[1], r[0], r[1]);
  if (hip) { tri(e[0], e[3], r[0]); tri(e[2], e[1], r[1]); }
  const turn = g => g.rotateY(axis === 'z' ? Math.PI / 2 : 0).translate(x, 0, z);
  const surface = turn(face(vertices)); surface.userData.role = 'pitched-roof';
  // (the slab under the eaves and the ridge are darker than the tiles: the eaves' shadow line, the ridge's dark cap)
  const eaves = turn(box(W * 2, D * 2, .004, 0, y - .004)), top = turn(box(Math.max(.008, R * 2 - .004), .006, .004, 0, y + rise - .001));
  eaves.userData.shade = .6; top.userData.shade = .78;
  roofs.push(surface, eaves, top);
  if (!hip) {
    // The gable ends are plaster/timber, not two dark triangles painted as roof.
    const edgeY = y + rise * eave / D, cap = [];
    for (const sign of [-1, 1]) {
      const X = sign * rw / 2;
      const points = [[X, y, -rd / 2], [X, y, rd / 2], [X, edgeY, rd / 2], [X, y + rise, 0], [X, edgeY, -rd / 2]];
      for (let i = 1; i < points.length - 1; i++) {
        const a = points[0], b = points[i], c = points[i + 1];
        cap.push(...a, ...(sign > 0 ? c : b), ...(sign > 0 ? b : c));
      }
    }
    parts.push(turn(face(cap, wall)));
  }
}
function lean(w, d, front, back, z, x = 0) {
  return new THREE.BoxGeometry(w, .0035, Math.hypot(d, back - front)).toNonIndexed()
    .rotateX(Math.atan2(back - front, d)).translate(x, (front + back) / 2, z);
}
function flatRoof(roofs, w, d, y, h = .006, x = 0, z = 0) {
  roofs.push(box(w, d, .004, x, y, z));
  for (const sign of [-1, 1]) {
    roofs.push(box(w, .003, h, x, y + .004, z + sign * (d - .003) / 2));
    roofs.push(box(.003, d - .006, h, x + sign * (w - .003) / 2, y + .004, z));
  }
}
function combine(geometries, roof = false) {
  const surfaces = []; let start = 0;
  for (const g of geometries) {
    if (g.userData.role) surfaces.push({ role: g.userData.role, start, count: g.attributes.position.count });
    start += g.attributes.position.count;
    for (const key of ['uv', 'normal', ...(roof ? ['aPart'] : [])]) g.deleteAttribute(key);
    // a roof takes its house's roof colour: its own colour is only a shade of it
    if (roof) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(g.userData.shade ?? 1), 3));
  }
  const geometry = mergeGeometries(geometries);
  geometry.userData.surfaces = surfaces;
  geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  for (const g of geometries) g.dispose();
  return geometry;
}
// ---------- the ground a house stands on ----------
// A house is drawn with its plot (敷地): a low step of lawn, gravel or paving a little larger than the house, a hedge
// along the back, a tree, the car by the door. Without it a town was roofs scattered on one flat colour; with it the
// plots of neighbouring houses meet and the ground between the roofs has a surface and an edge that catches the light.
const ASPHALT = 0x8d9296, LINE = 0xf2f0e8, PINE = 0x3f6b4a, LEAF = 0x5f8f55, TORII = 0xd8452f, WATER = 0x6fb6d6;
// (12-09, b2-house: a farm's, a house's and a town house's plot is the design's large pale gravel yard #CFC8BA, not a tan
// earth pad or a lawn; along the street a low concrete-block wall #B9B5AA instead of a dark board fence: DESIGN.md
// 「大块空院」「矮墙」, japan-look/README.md 4)
const GRASS = 0x9cc97a, SOIL = 0x9a7b5c, GRAVEL = hexOf(DESIGN.gravel), HEDGE = 0x4f8a52, PAVING = 0xd8d2c2, LAWN = 0xb4d68a, BLOCK = hexOf(DESIGN.block);
// (a plot's own things, apart from its house, are marked: the middle-distance house keeps them, mid-houses.js)
const yard = (p, ...parts) => { for (const g of parts) g.userData.yard = true; p.push(...parts); };
const car = (p, x, z, hex, turn = false) => { const w = turn ? .017 : .009, d = turn ? .009 : .017; yard(p, body(w, d, .005, hex, x, .0085, z, 1), body(w * .78, d * .55, .004, 0xdfe6ea, x, .0135, z, 1)); };
// ---------- a plot's trees ----------
// A house model carries no tree. A plot says where its yard trees stand, how tall and of which kind (HOUSE_PLOTS), and
// the map's own trees draw them (houses.js hands them to mountain.js yardTree), so a yard tree has the far, middle and
// close form of every other tree, its wind, seasons and light. Kinds: cedar (the windbreak 屋敷林, a shrine's grove),
// pine, broad (zelkova, beech, maple, alder: the tree system picks), cherry (pink in spring only), persimmon.
// (trees are drawn as tall as the houses beside them and taller: at half that they were dots nobody saw)
// Where the map has no trees of its own (?nopilot) the plain cone and ball below stand in (model.trees, houses.js).
const TALL = 1.7, KIND = { [0x3f6b4a]: 'cedar', [0xf2b8c6]: 'cherry', [0xe98a3c]: 'persimmon' }; // (PINE, blossom, fruit)
let plotTrees = [], standIn = [];
const tree = (p, x, z, h = .03, hex = LEAF, kind = KIND[hex] || 'broad') => { h *= TALL; plotTrees.push({ x, z, h: h * 1.25, kind });
  standIn.push(body(.004, .004, h * .45, C.wood, x, 0, z, 1), colour(new THREE.ConeGeometry(h * .36, h * .8, 6).toNonIndexed().translate(x, h * .45 + h * .4, z), hex)); };
const round = (p, x, z, h = .03, hex = LEAF, kind = KIND[hex] || 'broad') => { h *= TALL; plotTrees.push({ x, z, h: h * 1.1, kind });
  standIn.push(body(.004, .004, h * .5, C.wood, x, 0, z, 1), colour(new THREE.IcosahedronGeometry(h * .38, 0).translate(x, h * .72, z), hex === 0xf2b8c6 ? 0x86b866 : hex)); };
// (top: how far the plot stands above the ground; each kind differs a little, so two plots that overlap do not flicker)
// (a house's base sits a little under the drawn ground, so the plot rises LIFT above it before it shows at all)
const LIFT = .0055;
// Under each plot a slightly wider, lower step in a shaded earth colour: the plot's contact shadow, drawn flat like
// everything else, so a house sits on the ground instead of floating on it.
const SHADE = 0x8f8a6e;
const ground = (p, w, d, hex, top = .004, x = 0, z = 0) => yard(p, body(w + .016, d + .016, LIFT + .0012 + .008, SHADE, x, -.008, z, 1), body(w, d, top + LIFT + .008, hex, x, -.008, z, 1));
const hedge = (p, w, d, x, z, h = .009, hex = HEDGE) => yard(p, body(w, d, h + LIFT, hex, x, .003, z, 1));
// a low concrete-block wall along the plot's street side (ブロック塀, about a metre: japan-look/README.md 4), its coping a
// shade lighter, open where the yard meets the lane (spans: [x0, x1] along the front)
const blockWall = (p, z, spans, h = .0075) => { for (const [a, b] of spans) { hedge(p, b - a, .0035, (a + b) / 2, z, h, BLOCK); yard(p, body(b - a + .001, .0045, .001, 0xd6d2c8, (a + b) / 2, .003 + h + LIFT, z, 1)); } };
const rows = (p, w, d, x, z, n = 4) => { for (let i = 0; i < n; i++) yard(p, body(w, d / n * .55, .003 + (i % 2) * .0015, [0x6fa35a, 0x8cc063, 0x5f8f55, 0xcfd86a][i % 4], x, .004 + LIFT, z - d / 2 + d * (i + .5) / n, 1)); };

const models = {}, plots = {};
function type(name, build) {
  const parts = [], roofs = []; plotTrees = []; standIn = []; build(parts, roofs);
  const own = list => list.filter(g => g.userData.yard).map(g => g.clone()), yb = own(parts), yr = own(roofs);
  const plot = yb.length || yr.length ? { body: yb.length ? combine(yb) : null, roof: yr.length ? combine(yr, true) : null } : null;
  models[name] = { body: combine(parts), roof: combine(roofs, true), trees: standIn.length ? combine(standIn) : null, yard: plot };
  plots[name] = Object.freeze(plotTrees.map(Object.freeze));
}

type('farm', (p, r) => {
  ground(p, .176, .136, GRAVEL, .0035, 0, .004); blockWall(p, .0705, [[-.087, -.03], [.045, .087]]); rows(p, .034, .05, -.066, .03); hedge(p, .176, .007, 0, -.062, .012);
  for (const [x, h] of [[-.07, .06], [-.045, .072], [-.018, .064], [.01, .076], [.038, .062]]) tree(p, x, -.056, h, PINE); round(p, .07, -.054, .06); // the windbreak of tall cedars at its back (屋敷林), one zelkova among them
  tree(p, -.08, -.03, .058, PINE); tree(p, -.08, -.004, .05, PINE); round(p, .075, .054, .04, 0xe98a3c);                                  // … round the corner, and a persimmon by the yard
  p.push(body(.116, .077, .034), body(.1166, .0776, .014, C.timber, 0, 0, 0, 1), body(.039, .050, .026, C.plaster, .053, 0, .003)); // (white plaster over a band of deep boards, as the farmhouse is close up: from afar a dark box read as a brown barn)
  for (const x of [-.039, .039]) opening(p, x, .010, .0385, .030, .017);
  for (const x of [-.039, -.013, .013, .039]) opening(p, x, .010, -.0385, .018, .017, Math.PI);
  p.push(body(.105, .014, .004, C.wood, 0, 0, .043, 1));
  entry(p, .020, .0385, { h: .024, step: .010 });
  for (const x of [-.043, .043]) p.push(body(.0035, .0035, .028, C.wood, x, 0, .045, 1));
  pitched(p, r, .116, .077, .034, .039, .012, { hip: true });
  pitched(p, r, .039, .050, .026, .019, .008, { hip: true, x: .053, z: .003 });
  r.push(lean(.109, .020, .025, .030, .047));
});
type('home', (p, r) => {
  ground(p, .146, .13, GRAVEL, .004, 0, .008); blockWall(p, .0715, [[-.072, -.026], [-.006, .034]]); hedge(p, .146, .008, 0, -.053, .012); hedge(p, .008, .09, -.069, -.012, .012);
  ground(p, .03, .04, 0xbdb6a8, .0046, .052, .048); car(p, .052, .048, 0xe9e6dc); round(p, -.05, .05, .036); tree(p, .058, -.036, .042, PINE);
  p.push(body(.075, .060, .032), body(.028, .041, .024, C.timber, .025, 0, -.003));
  opening(p, .020, .013, .030, .024, .013);
  for (const x of [-.020, .020]) opening(p, x, .012, -.030, .020, .013, Math.PI);
  entry(p, .018, .030, { x: -.017, h: .023, step: .014 });
  p.push(body(.003, .003, .023, C.wood, -.033, 0, .044, 1));
  pitched(p, r, .075, .060, .032, .025, .009);
  r.push(lean(.036, .022, .024, .029, .040, -.017));
});
type('town', (p, r) => {
  ground(p, .124, .124, GRAVEL, .0032, 0, .006); ground(p, .024, .036, ASPHALT, .0038, -.048, .044); car(p, -.048, .044, 0x5f7f9c);
  hedge(p, .124, .007, 0, -.054, .012, BLOCK); round(p, .048, .05, .034, 0x86b866);
  p.push(body(.064, .064, .058), body(.0645, .065, .020, C.timber, 0, 0, 0, 1));
  windows(p, .056, .064, .040, .012, 2);
  opening(p, -.015, .006, .0325, .025, .021, 0, C.glass, C.wood);
  entry(p, .018, .0325, { x: .017, h: .025, step: .012 });
  p.push(body(.069, .0025, .003, C.wood, 0, .031, .033, 1));
  pitched(p, r, .064, .064, .058, .023, .007);
  r.push(lean(.076, .018, .028, .033, .040));
});
type('kura', (p, r) => {
  ground(p, .11, .1, GRAVEL, .0028, 0, .004); hedge(p, .11, .006, 0, -.045, .014, C.white); tree(p, .042, .03, .05, PINE); round(p, -.042, .034, .03, 0xf2b8c6);
  p.push(body(.050, .042, .046, C.white, 0, 0, 0, .64), body(.052, .044, .006, C.stone));
  entry(p, .020, .021, { h: .028, step: .008 });
  opening(p, 0, .035, .021, .013, .008, 0, C.dark, C.white);
  pitched(p, r, .050, .042, .046, .026, .007, { axis: 'z', wall: C.white });
});
type('shed', (p, r) => {
  ground(p, .08, .064, SOIL, .0024); rows(p, .026, .04, .054, 0, 3);
  p.push(body(.050, .035, .023, C.timber));
  entry(p, .024, .0175, { h: .019, step: .006 });
  p.push(body(.0025, .0015, .018, C.wood, 0, .002, .0187, 1));
  pitched(p, r, .050, .035, .023, .014, .006, { wall: C.timber });
});
type('block', (p, r) => {
  ground(p, .15, .13, ASPHALT, .003, 0, .012); for (const x of [-.05, -.03, .03, .05]) car(p, x, .062, [0xe9e6dc, 0x5f7f9c, 0xc65a48, 0x3e4a52][Math.round(x * 50 + 3) % 4]);
  ground(p, .15, .02, LAWN, .0042, 0, -.05); for (const x of [-.055, -.02, .02, .055]) round(p, x, -.05, .036, Math.abs(x) < .03 ? 0xf2b8c6 : LEAF);
  p.push(body(.098, .074, .103, C.white));
  for (const x of [-.032, .032]) opening(p, x, .012, .037, .023, .016);
  for (const y of [.037, .061, .085]) { band(p, 0, y, .037, .084, .012); band(p, 0, y, -.037, .084, .012, Math.PI); }
  for (const z of [-.019, .019]) opening(p, .049, .038, z, .017, .047, Math.PI / 2);
  entry(p, .020, .037, { h: .024, step: .012 });
  p.push(body(.035, .023, .014, C.plaster, -.022, .107, -.019));
  flatRoof(r, .108, .084, .103, .007);
  r.push(box(.039, .027, .004, -.022, .121, -.019), lean(.038, .018, .027, .027, .043));
});
type('temple', (p, r) => {
  ground(p, .25, .23, 0xd9d2bd, .003, 0, .02); p.push(body(.02, .09, .001, C.stone, 0, .003 + LIFT, .09, 1));
  for (const x of [-.014, .014]) p.push(body(.004, .004, .034, 0x8a6f52, x, 0, .128, 1)); p.push(body(.044, .008, .005, 0x534b43, 0, .034, .128, 1));
  for (const [x, z, h] of [[-.105, -.08, .1], [-.075, -.09, .11], [.08, -.088, .105], [.108, -.06, .095], [-.108, -.02, .09]]) tree(p, x, z, h, PINE);
  round(p, .108, .02, .078); round(p, -.1, .096, .07); round(p, .062, .116, .046, 0xf2b8c6); // a zelkova, a tall tree in the yard, a cherry by the gate
  p.push(body(.170, .130, .006, C.stone), body(.150, .110, .040, C.wood, 0, .006));
  p.push(body(.164, .018, .004, C.timber, 0, .006, .062, 1));
  for (const x of [-.058, -.029, .029, .058]) p.push(body(.005, .005, .038, C.dark, x, .006, .057, 1));
  opening(p, 0, .012, .055, .042, .028, 0, C.dark, C.timber, 'entry');
  p.push(body(.048, .005, .005, 0xc69a55, 0, .039, .058, 1), body(.058, .015, .003, C.stone, 0, 0, .075, 1));
  pitched(p, r, .150, .110, .046, .069, .027, { hip: true });
  r.push(lean(.070, .030, .042, .053, .069), box(.094, .010, .007, 0, .114));
});
type('school', (p, r) => {
  ground(p, .26, .2, 0xdcc9a0, .003, 0, .07); p.push(colour(new THREE.TorusGeometry(.04, .0018, 3, 20).rotateX(Math.PI / 2).scale(1.5, 1, 1).translate(0, .0036 + LIFT, .1), LINE));
  for (const x of [-.115, -.085, .085, .115]) round(p, x, .16, .04, 0xf2b8c6); hedge(p, .26, .005, 0, .168, .007);
  p.push(body(.220, .060, .060, C.white), body(.030, .025, .080, C.plaster, 0, 0, .026));
  windows(p, .205, .060, .012, .014, 6);
  windows(p, .205, .060, .038, .014, 6);
  entry(p, .021, .0385, { h: .029, step: .012 });
  p.push(colour(new THREE.CylinderGeometry(.006, .006, .001, 12).rotateX(Math.PI / 2).translate(0, .067, .0395), C.white));
  p.push(body(.0013, .001, .0042, C.dark, 0, .066, .0402, 1), body(.0045, .001, .0013, C.dark, .0015, .066, .0402, 1));
  pitched(p, r, .220, .060, .060, .018, .006, { wall: C.white });
  flatRoof(r, .034, .029, .080, .004, 0, .026);
});

// Continuous eaves and a repeated frontage make this a row, not three scattered homes.
type('rowhouse', (p, r) => {
  ground(p, .19, .1, PAVING, .003, 0, .006); for (const x of [-.07, .07]) round(p, x, .05, .026, 0x86b866);
  p.push(body(.158, .072, .060, C.plaster), body(.159, .073, .024, C.timber, 0, 0, 0, 1));
  for (const x of [-.052, 0, .052]) {
    opening(p, x, .041, .036, .037, .013);
    opening(p, x - .013, .006, .0365, .021, .022, 0, C.glass, C.wood);
    entry(p, .016, .0365, { x: x + .014, h: .026, step: .010 });
    opening(p, x, .042, -.036, .030, .012, Math.PI);
  }
  for (const x of [-.078, -.026, .026, .078]) p.push(body(.0025, .003, .057, C.wood, x, 0, .037, 1));
  pitched(p, r, .158, .072, .060, .023, .009);
  r.push(lean(.168, .017, .029, .034, .0425));
});
type('shop', (p, r) => {
  ground(p, .14, .11, PAVING, .0034, 0, .008); car(p, .05, .05, 0xc65a48, true); round(p, -.056, .05, .028);
  p.push(body(.112, .076, .044, C.plaster), body(.113, .077, .009, C.brick, 0, 0, 0, 1));
  for (const x of [-.032, 0]) opening(p, x, .006, .0385, .028, .024);
  entry(p, .020, .0385, { x: .032, h: .026, glass: C.glass, step: .012 });
  p.push(body(.091, .002, .008, C.green, 0, .034, .040, 1));
  p.push(colour(lean(.121, .022, .029, .034, .044), C.brick));
  for (const x of [-.032, 0, .032]) opening(p, x, .012, -.038, .024, .016, Math.PI);
  pitched(p, r, .112, .076, .044, .027, .009);
});
type('corner', (p, r) => {
  ground(p, .13, .12, PAVING, .003, 0, .004); round(p, -.05, .052, .028);
  const shape = new THREE.Shape();
  [[-.049, -.044], [.049, -.044], [.049, .027], [.032, .044], [-.049, .044]].forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  p.push(colour(new THREE.ExtrudeGeometry(shape, { depth: .066, bevelEnabled: false, steps: 1 }).rotateX(-Math.PI / 2), C.plaster, .86));
  for (const x of [-.028, .003]) { opening(p, x, .007, .044, .025, .024); opening(p, x, .046, .044, .024, .013); }
  for (const z of [-.027, .004]) { opening(p, .049, .007, z, .024, .024, Math.PI / 2); opening(p, .049, .046, z, .022, .013, Math.PI / 2); }
  opening(p, .0405, .002, .0355, .019, .028, Math.PI / 4, C.dark, C.wood, 'entry');
  p.push(colour(lean(.095, .018, .031, .035, .050, -.006), C.green));
  p.push(body(.014, .075, .004, C.green, .051, .031, -.008, 1));
  pitched(p, r, .098, .088, .066, .025, .009);
});
type('apartment', (p, r) => {
  ground(p, .19, .15, ASPHALT, .0032, 0, .02); for (const x of [-.07, -.05, -.03, .01, .03, .07]) car(p, x, .08, [0xe9e6dc, 0x5f7f9c, 0x3e4a52][Math.round(x * 50 + 4) % 3]);
  ground(p, .19, .018, LAWN, .0044, 0, -.05); for (const x of [-.07, -.03, .03, .07]) round(p, x, -.05, .04);
  p.push(body(.136, .082, .106, C.plaster), body(.024, .025, .115, C.white, .060, 0, -.031));
  for (const y of [.010, .042, .074]) {
    // the balconies' side: each floor's glass doors one shaded band (the ground floor's stops short of the entry)
    if (y > .010) band(p, 0, y + .004, .041, .128, .021); else band(p, -.0155, y + .004, .041, .097, .021);
    // the corridor's side: a ribbon of windows
    band(p, 0, y + .006, -.041, .128, .017, Math.PI);
    if (y === .010) continue;
    p.push(body(.146, .019, .003, 0x9d968a, 0, y - .003, .049, 1)); // (the balcony's slab, dark: the shadow line under each floor)
    p.push(body(.146, .003, .009, C.frame, 0, y, .057, 1));
    for (const x of [-.073, -.025, .025, .073]) p.push(body(.0025, .018, .012, C.white, x, y - .003, .049, 1));
  }
  entry(p, .022, .041, { x: .047, h: .025, step: .013 });
  flatRoof(r, .146, .092, .106, .007);
  flatRoof(r, .028, .029, .115, .005, .060, -.031);
});
type('office', (p, r) => {
  ground(p, .16, .14, PAVING, .003); for (const x of [-.065, .065]) round(p, x, .062, .036); hedge(p, .09, .008, 0, .064, .006);
  p.push(body(.120, .100, .075, C.white), body(.100, .082, .085, C.plaster, -.006, .075, -.006));
  for (const x of [-.038, .038]) opening(p, x, .012, .050, .030, .023);
  band(p, 0, .043, .050, .104, .021); band(p, 0, .043, -.050, .104, .021, Math.PI);
  for (const y of [.085, .111, .137]) {
    band(p, -.006, y, .035, .090, .016);
    band(p, .044, y, -.006, .074, .016, Math.PI / 2);
    band(p, -.006, y, -.047, .090, .016, Math.PI);
  }
  entry(p, .025, .050, { h: .029, glass: C.glass, step: .012 });
  p.push(body(.032, .028, .018, C.white, .022, .164, -.020));
  flatRoof(r, .132, .110, .075, .005);
  flatRoof(r, .108, .090, .160, .006, -.006, -.006);
  r.push(box(.036, .032, .004, .022, .182, -.020), lean(.065, .020, .033, .034, .053));
});
type('warehouse', (p, r) => {
  ground(p, .21, .19, ASPHALT, .0028, 0, .02); p.push(body(.014, .034, .014, C.white, .06, .003, .088, 1), body(.014, .01, .011, 0x3f7fb5, .06, .003, .111, 1));
  for (const x of [-.07, -.05]) p.push(body(.016, .016, .012, [0xc65a48, 0x3f7fb5][x < -.06 ? 0 : 1], x, .003, .09, 1));
  p.push(body(.164, .122, .043, C.frame, 0, 0, 0, .78));
  for (const x of [-.043, .043]) {
    opening(p, x, .003, .061, .053, .031, 0, C.steel, C.white, 'entry');
    p.push(panel(.047, .0015, x, .016, .0622, C.frame));
  }
  for (const z of [-.039, -.013, .013, .039]) opening(p, .082, .030, z, .018, .008, Math.PI / 2);
  pitched(p, r, .164, .122, .043, .036, .009, { axis: 'z', wall: C.frame });
  r.push(lean(.126, .016, .035, .038, .064));
});
// ---------- the pieces of a neighbourhood ----------
// A Niigata neighbourhood is not only houses: people drive, so there are car parks and stores set back behind
// their own; every quarter has its shrine in a clump of tall trees; older houses keep a garden behind a wall, and
// the coast has villas facing the sea. Small and plain, like the houses, and each fills one plot of the rows.
const lot = (p, w, d, z = 0) => { p.push(body(w, d, .0145, ASPHALT, 0, -.006, z, 1)); for (let x = -w / 2 + .012; x < w / 2 - .005; x += .012) p.push(body(.0012, d * .34, .0006, LINE, x, .0085, z + d * .28, 1)); };
type('parking', (p, r) => {
  lot(p, .088, .088); for (let x = -.036; x < .04; x += .012) p.push(body(.0012, .03, .0006, LINE, x, .002, -.026, 1));
  car(p, -.030, .025, 0xe9e6dc); car(p, -.006, .025, 0x5f7f9c); car(p, .030, .025, 0xc65a48); car(p, .006, -.026, 0x3e4a52); car(p, -.018, -.026, 0xe9e6dc);
  p.push(body(.004, .004, .016, C.steel, .038, 0, -.038, 1), body(.014, .002, .008, 0x3f7fb5, .038, .014, -.038, 1)); // the "P" sign
  r.push(box(.03, .02, .002, .028, .014, -.03)); for (const x of [.015, .041]) p.push(body(.002, .002, .014, C.steel, x, 0, -.022, 1)); // a small roofed bay
});
type('konbini', (p, r) => {
  lot(p, .088, .044, .022); car(p, -.024, .03, 0xe9e6dc); car(p, .014, .03, 0x5f7f9c);
  p.push(body(.076, .036, .024, C.white, 0, 0, -.024));
  p.push(body(.066, .0012, .014, C.glass, 0, .003, -.0055, 1));                       // the glass front
  p.push(body(.078, .0016, .006, 0x2f9b6a, 0, .019, -.0052, 1), body(.078, .0016, .002, 0xf29b38, 0, .017, -.0050, 1)); // its bright band
  p.push(body(.003, .003, .03, C.steel, .038, 0, .04, 1), body(.012, .003, .012, 0x2f9b6a, .038, .028, .04, 1));     // the pole sign
  flatRoof(r, .08, .04, .024, .004, 0, -.024);
});
type('roadside', (p, r) => {
  lot(p, .092, .046, .024); car(p, -.03, .034, 0xc65a48); car(p, -.006, .034, 0xe9e6dc); car(p, .03, .034, 0x3e4a52); car(p, .018, .014, 0x5f7f9c, true);
  p.push(body(.088, .04, .032, 0xeae4d6, 0, 0, -.024));
  p.push(body(.05, .0012, .016, C.glass, 0, .003, -.0035, 1), body(.09, .0016, .009, 0xc94a3c, 0, .023, -.0032, 1));
  p.push(body(.003, .003, .044, C.steel, -.04, 0, .042, 1), body(.016, .003, .014, 0xc94a3c, -.04, .04, .042, 1));
  flatRoof(r, .092, .044, .032, .004, 0, -.024);
});
type('grove', (p, r) => {
  p.push(body(.088, .088, .0015, 0xcfc8b4, 0, 0, 0, 1), body(.012, .05, .001, C.stone, 0, .0015, .016, 1));
  for (const x of [-.011, .011]) p.push(body(.0028, .0028, .026, TORII, x, 0, .036, 1));
  p.push(body(.034, .003, .003, TORII, 0, .026, .036, 1), body(.026, .0024, .002, TORII, 0, .02, .036, 1));
  p.push(body(.03, .024, .014, C.wood, 0, .002, -.02));
  pitched(p, r, .03, .024, .016, .014, .006, { wall: C.wood, z: -.02 });
  for (const [x, z, h] of [[-.032, -.03, .07], [.032, -.028, .075], [.034, .01, .062], [-.012, -.038, .068], [.014, -.04, .064]]) tree(p, x, z, h, PINE); round(p, -.034, .006, .056);
});
type('garden', (p, r) => {
  p.push(body(.05, .04, .026, C.plaster, -.014, 0, -.02), body(.05, .004, .012, C.timber, -.014, 0, .001, 1));
  entry(p, .014, .001, { x: -.014, h: .018, step: .006 });
  pitched(p, r, .05, .04, .026, .02, .008, { hip: true, x: -.014, z: -.02 });
  for (const [w, d, x, z] of [[.09, .003, 0, .043], [.003, .09, .0435, 0], [.003, .05, -.0435, .02]]) { yard(p, body(w, d, .009, C.white, x, 0, z, 1)); yard(r, box(w + .003, d + .003, .002, x, .009, z)); } // the wall and its tiled coping
  yard(p, body(.02, .014, .0008, WATER, .02, .0006, .02, 1), body(.004, .004, .008, C.stone, .034, 0, .03, 1), body(.007, .007, .003, C.stone, .034, .008, .03, 1));
  tree(p, .026, -.02, .04, PINE); tree(p, .006, .03, .026, PINE); tree(p, -.03, .028, .022, 0x86b866);
});
type('villa', (p, r) => {
  p.push(body(.062, .046, .022, C.white, 0, 0, -.012), body(.044, .04, .02, C.white, -.006, .022, -.014));
  p.push(body(.05, .0012, .014, C.glass, 0, .004, .0112, 1), body(.036, .0012, .012, C.glass, -.006, .026, .0062, 1));
  p.push(body(.07, .026, .003, C.timber, 0, 0, .026, 1)); for (const x of [-.033, .033]) p.push(body(.002, .002, .01, C.timber, x, .003, .037, 1)); p.push(body(.068, .0015, .0015, C.timber, 0, .012, .037, 1)); // the deck toward the sea
  r.push(lean(.07, .05, .024, .03, -.012), lean(.05, .044, .044, .05, -.014, -.006));
  tree(p, .036, -.03, .05, PINE); tree(p, -.038, -.026, .042, PINE);
});
// ---------- what a plot without a house is ----------
const nothing = r => r.push(box(.002, .002, .0005, 0, -.002, 0)); // these have no roof; the roof mesh still needs a face
type('pocket', (p, r) => {
  ground(p, .064, .064, GRASS, .0036); p.push(body(.016, .005, .004, C.wood, .012, .003 + LIFT, .018, 1)); ground(p, .026, .026, 0xe4d9b8, .0042, -.006, -.002);
  round(p, -.02, -.02, .034); round(p, .022, -.014, .028, 0x86b866); round(p, -.018, .022, .024, 0xf2b8c6); nothing(r);
});
type('plot', (p, r) => {
  ground(p, .064, .064, SOIL, .003); rows(p, .054, .05, 0, -.004, 6);
  p.push(body(.012, .009, .012, C.timber, .022, .003 + LIFT, .026, 1)); nothing(r);
});
type('yard', (p, r) => {
  ground(p, .064, .064, ASPHALT, .0032); car(p, -.014, .006, 0xe9e6dc); car(p, .002, .006, 0x5f7f9c); car(p, .018, .006, 0xc65a48);
  p.push(body(.003, .003, .02, C.steel, .026, 0, -.026, 1), body(.012, .002, .008, 0x3f7fb5, .026, .02, -.026, 1)); round(p, -.024, -.022, .026); nothing(r);
});
type('trees', (p, r) => {
  ground(p, .06, .06, GRASS, .0034);
  tree(p, -.012, -.01, .044, PINE); round(p, .016, .006, .04); round(p, -.006, .02, .032, 0x86b866); tree(p, .018, -.02, .036, PINE); nothing(r);
});
type('civic', (p, r) => {
  ground(p, .24, .2, PAVING, .003, 0, .03); ground(p, .05, .03, LAWN, .0042, -.075, .1); ground(p, .05, .03, LAWN, .0042, .075, .1);
  for (const x of [-.09, -.06, .06, .09]) round(p, x, .1, .04);
  p.push(body(.180, .106, .045, C.white), body(.056, .025, .060, C.plaster, 0, 0, .055));
  for (const x of [-.071, -.045, .045, .071]) opening(p, x, .014, .053, .021, .022);
  for (const x of [-.066, -.033, 0, .033, .066]) opening(p, x, .014, -.053, .024, .021, Math.PI);
  entry(p, .030, .0675, { h: .035, glass: C.glass, step: .010 });
  for (const x of [-.026, .026]) p.push(body(.004, .004, .052, C.brick, x, 0, .070, 1));
  pitched(p, r, .180, .106, .045, .030, .014, { hip: true });
  pitched(p, r, .056, .025, .060, .026, .009, { axis: 'z', wall: C.plaster, z: .055 });
});

export const HOUSE_MODELS = Object.freeze(models);
// type → [{ x, z (in the model's own space), h (how tall), kind }]
export const HOUSE_PLOTS = Object.freeze(plots);
