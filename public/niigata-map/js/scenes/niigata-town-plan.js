// 古町 – 寺町 – 西大畑 as one scene at true size (1 unit = 1 m), part 1: where everything stands. A pure plan (no
// DOM, nothing drawn), read by the scene (niigata-town.js) and the tests.
//
// Frame: origin where 古町通 crosses 柾谷小路 (古町十字路), +x along 古町通 toward the north-north-east, +z across it
// toward the river, y up from the low town's ground. The dune and the sea lie toward -z.
//
// As surveyed (data/scenes/niigata-town.json, made by tools/town-osm.cjs from OpenStreetMap, ODbL):
//   every street's line and class, 古町通's arcades, the outline (as its smallest rectangle) and place of every building,
//   the temples' and shrines' grounds, parks, car parks, woods, どっぺり坂, 白壁通, the villa's place
// Made up here:
//   streets' widths (by class), which way a building faces (its nearest street), what kind of building it is and how
//   tall (by its outline's size where the survey says nothing), every wall, roof, colour and sign (shop names are
//   invented), the temples' layout inside their grounds, the ground's height (the dune's shape: the villa's own survey
//   near it, a smooth ridge elsewhere), trees outside the villa's garden, all street furniture
// The villa's garden and the houses next to it are saito-villa.js and nishiohata.js as they are, set on their true
// place and direction (their own frame: a metre a unit already); the survey's buildings there give way to them.
import './niigata-town-depth.js';
import { rng } from '../piece-kit.js';
import { G } from '../piece-build.js';
import { groundAt as villaGround, surfaceAt as villaSurface, TREES as VILLA_TREES, SHAPED as VILLA_PINES, deep, shallow, GARDEN_DEPTH } from '../saito-villa.js';
import { TREES as DISTRICT_TREES, SHAPED as DISTRICT_PINES } from '../nishiohata.js';
import { formCount, placeOf, formSpecs } from '../piece-types.js';

export const TOWN_FRAME = Object.freeze({
  id: 'niigata-town', name: '古町・寺町・西大畑', anchor: Object.freeze([139.044737, 37.9219448]), axis: Object.freeze([.28533, .95843]),
  heading: Math.atan2(.95843, .28533), // three.js rotation.y that turns +x onto 古町通's direction in a frame of x east, z south
  // (apron: the scene's own ground goes on to the far side of the town laid beyond the edge, scene-switch.js)
  bounds: Object.freeze({ x0: -330, x1: 470, z0: -830, z1: 260, apron: 240 })
});
const VILLA_AT = [309.4, -501.4];      // the villa's point (139.04027, 37.92592) in this frame
const STREET_Y = 4;                    // 白壁通 above the low town (m): the dune's foot
// carriageway half width, footway width beyond it, the ground's surface (m)
export const ROAD = Object.freeze({
  t: { half: 7.5, walk: 4, surf: 'asphalt' }, s: { half: 5, walk: 2.5, surf: 'asphalt' }, c: { half: 6.5, walk: 3.5, surf: 'asphalt' },
  u: { half: 2.7, walk: 0, surf: 'asphalt' }, p: { half: 3.4, walk: 3, surf: 'pave' }, v: { half: 1.7, walk: 0, surf: 'lane' },
  f: { half: 1.1, walk: 0, surf: 'walk' }, x: { half: 1.6, walk: 0, surf: 'walk' }
});
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const inPoly = (v, x, z) => { let c = false; for (let i = 0, j = v.length - 1; i < v.length; j = i++) if ((v[i][1] > z) !== (v[j][1] > z) && x < (v[j][0] - v[i][0]) * (z - v[i][1]) / (v[j][1] - v[i][1]) + v[i][0]) c = !c; return c; };
// the smallest rectangle round an outline, one side along one of its edges
function rectOf(g) {
  let best = null;
  for (let i = 0; i < g.length; i++) { const a = g[i], b = g[(i + 1) % g.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1) continue;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const p of g) { const u = p[0] * ux + p[1] * uz, v = -p[0] * uz + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0); if (!best || A < best.A) { const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2; best = { A, cx: cu * ux - cv * uz, cz: cu * uz + cv * ux, w: u1 - u0, d: v1 - v0, a: Math.atan2(uz, ux) }; } }
  return best;
}

const NAMES = ['越路屋酒店', '菓子司 雪椿', '柳都書房', '川端茶舗', '鈴木時計店', '呉服 小松屋', '喫茶 白鳥', 'そば処 越乃', '金物 丸山', 'ことぶき薬局', '佐々木表具店', '鮨 汐見', '浜田屋本店', '古書 萬葉堂',
  'メガネのオオタ', '靴のミヤケ', '化粧品 ひばり', '写真館 二葉', 'ふとん はやし', '楽器 ハーモニー', '漆器 松栄堂', '茶房 けやき', '洋品 マルト', '小林刃物店', '玩具 こまどり', '花 みどり屋', '文具 青柳堂',
  '味噌 山本屋', '陶器 かわせみ', '洋食 キッチン灯', '印章 北斗堂', '帽子 つばめや', '乾物 丸久', '手芸 いとや', '甘味 雪うさぎ', '釣具 浜風', 'レコード 月光堂', '笹だんご 田村屋', '仏具 蓮華堂', '傘 しぐれ屋'];
const SLEEVES = ['たばこ', '理容', 'クリーニング', '質', '甘味処', '歯科', '整骨院', '鍼灸', '美容室', '学習塾', '居酒屋', 'スナック'];
const WOOD = { mincho: true, bg: '#3a2c20', fg: '#e9dcb8' };
const SIGN_LOOKS = [WOOD, WOOD, { bg: '#eef0e6', fg: '#2f6b4a', border: '#2f6b4a' }, { bg: '#f0ead8', fg: '#2d2a26', border: '#8a2f26' }, { bg: '#5a3b2a', fg: '#f0deb0' },
  { bg: '#efe8d4', fg: '#3c4a3a', mincho: true, border: '#3c4a3a' }, { bg: '#f2ede0', fg: '#2b4a7a' }, { bg: '#2f4a3a', fg: '#f3ead0' }];
const WALLS = ['#b9b2a3', '#a8a294', '#cdb7a4', '#d6c8ac', '#b9ad94', '#8ea0a8', '#c6c1b4', '#9aa39f', '#c9c3b2', '#bfb39c'];
const METAL = ['#6d4536', '#3f5c74', '#44584a', '#7b7f80', '#5a3d38', '#2f4658', '#55595c', '#3c4e46'];
const TOWER_COLS = [['#9a6c50', 'ftile'], ['#b7a590', 'mortar'], ['#d6cfbf', 'mortar'], ['#a9b8a4', 'mortar'], ['#c9c1ae', 'mortar'], ['#8f8377', 'ftile'], ['#bdb7ab', 'mortar'], ['#a39a8a', 'ftile'],
  ['#e4e0d4', 'ftile'], ['#6f5446', 'ftile'], ['#8d9aa4', 'mortar'], ['#c7ab8c', 'ftile'], ['#77787a', 'mortar'], ['#d9c9a8', 'mortar'], ['#5f6f78', 'ftile'], ['#b08a78', 'mortar']];
// a house's own colours (the piece-built houses take them over their recorded tones; the plain forms are painted with them)
const WALL_TINTS = ['#e6dcc8', '#f0ece0', '#d9cdb0', '#c9c5ba', '#bfc8c0', '#c4ccd4', '#d8c0a8', '#b5aa98', '#a89f90', '#ded2bc', '#cfd3cc', '#e2d3b4'];
const BOARD_TINTS = ['#8f6c4c', '#77706a', '#5d4532', '#3a322c', '#a5825c', '#6b5a4a', '#8a8378', '#54606a', '#7a4f38'];
const ROOF_TILE = ['#5d6268', '#474b51', '#70767c', '#6a5a52', '#8a4a3a', '#3d4046', '#555f66'];
const ROOF_STEEL = ['#6d4536', '#3f5c74', '#44584a', '#7b7f80', '#5a3d38', '#2f4658', '#55595c', '#3c4e46', '#8a3b30', '#2f6a5a', '#35557a', '#7a5a3a', '#9aa0a2', '#33363a'];
const TIMBER_TINTS = ['#4f3b2b', '#3b2d21', '#6a5038', '#2e2a28'];
const MODERN_WALLS = ['#e9e7e0', '#2f3134', '#3a4756', '#8d8f8b', '#c9c1ae', '#5a4a3e', '#d9d2c0', '#6f7b74', '#b9bcc0', '#4a3f3a'];
const SIDING_WALLS = ['#d6c8ac', '#c6c1b4', '#bcc6c8', '#cdb7a4', '#e3ddcf', '#b3bfae', '#c9b48e', '#a8b0b8', '#dbcfc0', '#b9ad94'];
const BUILDING_NAMES = ['第一白山ビル', '越後第二ビル', 'ハイツ西堀', 'コーポ柳', '萬代商事', '寺町ビル', 'メゾン白壁', '北越ビル', '信濃川ハイツ', 'みなとビル', '砂丘荘', 'コーポ松風', '日和山ビル', '雪国会館'];
const blend = (a, b, t) => { const h = q => [1, 3, 5].map(i => parseInt(q.slice(i, i + 2), 16)), x = h(a), y = h(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
// the map's house forms that stand here (piece-types.js: 9 houses, 7 town houses, 4 storehouses, 3 sheds): each one's body and roof
const FORMS = ['home', 'town', 'kura', 'shed'].flatMap(type => Array.from({ length: formCount(type) }, (_, form) => { const b = placeOf(type, form).body, s = formSpecs(type, form, 0, 0)[0];
  return { type, form, bw: b.x1 - b.x0, bd: b.z1 - b.z0, roof: s.roof === 'hip' || s.roof === 'irimoya' ? 'hip' : 'gable', ridgeX: !s.rot, h: s.top, rise: s.rise, steel: !!s.metal, plain: s.style === 'siding' || s.style === 'modern' }; }));
const TENANTS = [['麻雀東風', '#2f5d3d', '#f3ead0'], ['進学塾', '#f1ede0', '#2b4a7a'], ['歯科', '#e9f0f0', '#2f6b6a'], ['スナック紫苑', '#4a2f5a', '#f0d8a8'], ['英会話', '#f1ede0', '#2b4a7a'], ['居酒屋 灯', '#6b2f33', '#f3ead0'],
  ['司法書士', '#e9f0f0', '#2d2a26'], ['カラオケ', '#a3392e', '#f6efe0'], ['整体', '#f1ede0', '#2f6b4a'], ['バー 港', '#2b3a5a', '#e9d9a0'], ['囲碁サロン', '#efe8d4', '#3c4a3a'], ['行政書士', '#e9f0f0', '#2d2a26']];

let cache = null, cacheOf = null;
export function townPlan(data) {
  if (cache && cacheOf === data) return cache;
  const B = TOWN_FRAME.bounds;
  // ---------- streets ----------
  const roads = data.roads.map((r, id) => { const kind = r.kind === 'u' && /^古町/.test(r.name || '') ? 'p' : r.kind; return { id, kind, name: r.name || '', arcade: !!r.arcade || kind === 'p', pts: r.pts, ...ROAD[kind] }; });
  const CELL = 30, grid = new Map(), key = (i, j) => i * 4096 + j;
  roads.forEach(r => { for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], seg = { r, a, b };
    for (let ci = Math.floor(Math.min(a[0], b[0]) / CELL); ci <= Math.floor(Math.max(a[0], b[0]) / CELL); ci++) for (let cj = Math.floor(Math.min(a[1], b[1]) / CELL); cj <= Math.floor(Math.max(a[1], b[1]) / CELL); cj++) {
      const k = key(ci, cj); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(seg); } } });
  // the nearest street to (x, z) within `reach` cells: gap to its carriageway's edge (< 0 on it), the point on its line
  function nearRoad(x, z, reach = 1, ok = null) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL); let best = null;
    for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) { const list = grid.get(key(i, j)); if (!list) continue;
      for (const s of list) { if (ok && !ok(s.r)) continue; const ex = s.b[0] - s.a[0], ez = s.b[1] - s.a[1], l2 = ex * ex + ez * ez || 1e-9, t = Math.max(0, Math.min(1, ((x - s.a[0]) * ex + (z - s.a[1]) * ez) / l2));
        const px = s.a[0] + ex * t, pz = s.a[1] + ez * t, d = Math.hypot(x - px, z - pz), gap = d - s.r.half;
        if (!best || gap < best.gap) best = { gap, d, road: s.r, px, pz, tx: ex / Math.sqrt(l2), tz: ez / Math.sqrt(l2) }; } }
    return best;
  }
  // ---------- the villa's frame (saito-villa.js: +x along 白壁通 to the east-north-east, +z toward 古町) ----------
  const wall = roads.find(r => r.name === '白壁通'), wa = wall.pts.reduce((a, p) => p[0] < a[0] ? p : a), wb = wall.pts.reduce((a, p) => p[0] > a[0] ? p : a);
  const wl = Math.hypot(wb[0] - wa[0], wb[1] - wa[1]), ux = [(wb[0] - wa[0]) / wl, (wb[1] - wa[1]) / wl], uz = [-ux[1], ux[0]], turn = Math.atan2(-ux[1], ux[0]);
  // (the villa module's street runs 16 u in front of its point: slid along its own z so that it lies on the survey's line)
  const off = (wa[0] - VILLA_AT[0]) * uz[0] + (wa[1] - VILLA_AT[1]) * uz[1], origin = [VILLA_AT[0] + uz[0] * (off - 16), VILLA_AT[1] + uz[1] * (off - 16)];
  const toVilla = (x, z) => { const dx = x - origin[0], dz = z - origin[1]; return [dx * ux[0] + dz * ux[1], dx * uz[0] + dz * uz[1]]; };
  const fromVilla = (x, z) => [origin[0] + x * ux[0] + z * uz[0], origin[1] + x * ux[1] + z * uz[1]];
  const DISTRICT = { x0: -94, x1: 68, z0: deep(-66), z1: 21.5 }; // the villa module's own ground, in its frame
  const outside = (xl, zl) => Math.hypot(Math.max(DISTRICT.x0 - xl, 0, xl - DISTRICT.x1), Math.max(DISTRICT.z0 - zl, 0, zl - DISTRICT.z1));
  const inDistrict = (x, z, pad = 0) => { const [xl, zl] = toVilla(x, z); return xl > DISTRICT.x0 - pad && xl < DISTRICT.x1 + pad && zl > DISTRICT.z0 - pad && zl < 12.6 + pad; };
  // ---------- the ground's height ----------
  // the low town level; from the temples' quarter it climbs gently to the dune's foot at 白壁通; behind the street the
  // dune (新潟砂丘) rises in two steps to its top, and falls away toward the sea
  function height(x, z) {
    const [xl, zl] = toVilla(x, z);
    const wave = .5 * Math.sin(xl * .031 + zl * .017) * smooth(-40, -120, zl);
    const out = zl >= 16 ? STREET_Y * (1 - smooth(21, 190, zl))
      : Math.max(.3, STREET_Y + .18 + 5.6 * smooth(-24.5, -44, shallow(zl)) + 7 * smooth(-55, -100, zl) + wave - 15 * smooth(-250, -430, zl));
    const w = 1 - smooth(0, 12, outside(xl, zl));
    return w <= 0 ? out : out + (STREET_Y - .72 + villaGround(xl, zl) - out) * w;
  }
  // ---------- what the ground is made of ----------
  const areas = data.areas.map(a => { const xs = a.pts.map(p => p[0]), zs = a.pts.map(p => p[1]); return { ...a, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] }; });
  const areaAt = (x, z, kinds) => areas.find(a => kinds.includes(a.kind) && x >= a.box[0] && x <= a.box[1] && z >= a.box[2] && z <= a.box[3] && inPoly(a.pts, x, z));
  const AREA_SURF = { parking: 'tarmac', park: 'grass', garden: 'grass', pitch: 'earth', wood: 'needles', worship: 'gravel', graves: 'gravel', water: 'water' };
  function surface(x, z, bare = false) { // bare: the land without its streets (the scene lays those as surfaces of their own)
    const [xl, zl] = toVilla(x, z);
    if (outside(xl, zl) <= 0) return villaSurface(xl, zl);
    const n = bare ? null : nearRoad(x, z);
    if (n && n.gap < 0) return n.road.surf;
    if (n && n.gap < n.road.walk) return n.road.kind === 'p' ? 'pave' : 'walk';
    const a = areaAt(x, z, Object.keys(AREA_SURF)); if (a) return AREA_SURF[a.kind];
    if (zl < -110) return 'needles';              // the dune's top and its seaward side: the old sand-break pine wood's floor
    return zl > 60 ? 'lot' : 'yard';              // the town's middle: paved and gravelled plots; the dune's foot: gardens' earth
  }

  // ---------- buildings ----------
  const lots = [], worship = areas.filter(a => a.kind === 'worship');
  const CORE = new Set(['柾谷小路', '西堀通り', '白壁通']), core = r => r.kind === 'p' || CORE.has(r.name), drivable = r => r.kind !== 'f' && r.kind !== 'x' && r.kind !== 'v';
  const ROUTE = [[300, 0], [300, -85], [369, -417]]; // the walk from 古町通 over 西堀通 to 白壁通's east end (a straight guess)
  const routeGap = (x, z) => { let d = 1e9; for (let i = 1; i < ROUTE.length; i++) { const a = ROUTE[i - 1], b = ROUTE[i], ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez))); d = Math.min(d, Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t)); } return d; };
  let names = 0, sleeves = 0, towers = 0;
  const place = (cx, cz, w, d, a, facing) => { // a rectangle and the way it faces → a lot frame (x along the frontage, z out to the street)
    const u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]]; let out = null, W = 0, D = 0, best = -2;
    for (const [o, ww, dd] of [[u, d, w], [[-u[0], -u[1]], d, w], [v, w, d], [[-v[0], -v[1]], w, d]]) { const k = o[0] * facing[0] + o[1] * facing[1]; if (k > best) { best = k; out = o; W = ww; D = dd; } }
    return { out, W, D, ry: Math.atan2(out[0], out[1]) };
  };
  const corner = (cx, cz, out, ry, W, D) => [cx + out[0] * D / 2 - Math.cos(ry) * W / 2, cz + out[1] * D / 2 + Math.sin(ry) * W / 2];
  const shopSpec = (r, W, D) => {
    const look = r.pick(SIGN_LOOKS), kind = r(), upper = kind < .3 ? 'lattice' : kind < .5 ? 'board' : kind < .78 ? 'siding' : 'mortar', tile = r() < .5;
    const front = upper === 'lattice' ? 'lattice' : r() < .62 ? 'glass' : 'shutter';
    const o = { W, D, upper, shop: front, roof: tile ? 'tile' : 'metal', roofCol: tile ? undefined : r.pick(METAL), wall: r.pick(WALLS), h1: r.range(2.8, 3.1), h2: r.range(2.4, 2.7), wins: W > 6.3 ? 3 : 2,
      noren: front === 'lattice' ? r.pick(['#2c4064', '#6b2f33', '#3d5540', '#2f2a26']) : null, ladder: r() < .4, rail: r() < .5, shutterCol: r.pick(['#9fb0a8', '#b9b39f', '#8f9a90', '#a6a49a']),
      arcade: { h: 2.9, roof: 'flat', col: '#d8dccf', frame: '#7d8a8c', pave: .3, paveCol: r.pick(['#a39d90', '#9a968c', '#aaa69a']), G: ROAD.p.walk },
      props: [r() < .5 ? 'pots' : null, r() < .25 ? 'bike' : null, r() < .2 ? 'crate' : null, r() < .15 ? 'bench' : null].filter(Boolean) };
    if (r() < .78) o.sign = { text: NAMES[names++ % NAMES.length], w: Math.min(W - .8, r.range(3, 3.8)), ...look }; else o.sleeve = { text: SLEEVES[sleeves++ % SLEEVES.length], bg: r.pick(['#b23a2c', '#f2ede0', '#efe8d4']), fg: r.pick(['#f6efe0', '#2b4a7a', '#3a4a2c']), h: 1.5 };
    if (o.sign && r() < .4) o.sleeve = { text: SLEEVES[sleeves++ % SLEEVES.length], bg: '#f2ede0', fg: '#2b4a7a', h: 1.3, x: W - .3 };
    return o;
  };
  const boxSpec = (r, W, D, n, arcade) => {
    const [col, skin] = TOWER_COLS[towers++ % TOWER_COLS.length], floors = [arcade ? 3.4 : 3.2, ...Array.from({ length: n - 1 }, () => 3)], t0 = Math.floor(r() * TENANTS.length);
    const o = { W, D, floors, col, skin, band: skin === 'ftile', trim: '#d8decf', frame: r.pick(['#6f5a48', '#8d8f8b', '#5d6466']), bays: Math.max(2, Math.round(W / 2.7)), sideBays: Math.max(2, Math.min(5, Math.round(D / 3.4))),
      win: { w: 1.7, h: 1.4, sill: .85 }, roofKit: r() < .7, pipes: r() < .5, ground: arcade ? undefined : r() < .5 ? 'shutter' : 'shop', entrance: 1.4 };
    if (arcade) { o.canopy = { h: 2.9, roof: 'flat', col: '#d8dccf', frame: '#7d8a8c', pave: .4, paveCol: '#aaa59a', G: ROAD.p.walk };
      o.tenants = Array.from({ length: Math.min(4, n - 1) }, (_, i) => { const t = TENANTS[(t0 + i) % TENANTS.length]; return { text: t[0], bg: t[1], fg: t[2] }; }); }
    return o;
  };
  data.buildings.forEach((b, i) => {
    const [cx, cz, w0, d0, a, kind, levels, fill] = b;
    if (inDistrict(cx, cz, 1) || worship.some(q => inPoly(q.pts, cx, cz))) return;
    const r = rng(7000 + i * 13), k = Math.max(.82, Math.min(1, Math.sqrt(fill + .08))), w = w0 * k, d = d0 * k; // (an L-shaped outline's rectangle is larger than the house)
    const arc = nearRoad(cx, cz, 1, q => q.kind === 'p'), onArcade = arc && arc.gap < Math.max(w, d) / 2 + 8;
    const n = onArcade ? arc : nearRoad(cx, cz, 2, drivable) || nearRoad(cx, cz, 2);
    const facing = n && n.d > .01 ? [(n.px - cx) / n.d, (n.pz - cz) / n.d] : [0, 1];
    let { out, W, D, ry } = place(cx, cz, w, d, a, facing); W = Math.max(2.4, W - .25);
    const A = W * D, big = kind === 'flats' || kind === 'office' || kind === 'school' || kind === 'shop' || kind === 'church' || A > 230 || levels >= 3;
    const floors = Math.min(10, levels || (kind === 'school' ? 3 + Math.floor(r() * 2) : A > 1200 ? 4 + Math.floor(r() * 6) : A > 500 ? 3 + Math.floor(r() * 5) : A > 230 ? 3 + Math.floor(r() * 3) : 2 + Math.floor(r() * 2)));
    let fn, o;
    // (古町's plots are narrow and deep: a narrow front on the arcade is a shop with its house above, whatever its depth)
    const shop = onArcade && W <= 10 && levels < 3 && kind !== 'flats' && kind !== 'office' && (W < 6 || r() < .72);
    if (shop) { fn = 'shophouse'; D = Math.min(D, 13); o = shopSpec(r, W, D); }
    else if (big || onArcade) { fn = 'box'; W = Math.min(W, 38); D = Math.min(D, 38); o = boxSpec(r, W, D, Math.max(onArcade ? 3 : 2, floors), onArcade); }
    else if (W < 4.4 || D < 4.4) { fn = 'shed'; o = { W, D }; }
    else { fn = 'dwelling'; W = Math.min(W, 11); D = Math.min(D, 10.5); o = { W, D, roof: r() < .5 ? 'metal' : 'tile', roofCol: r.pick(METAL), wall: r.pick(WALLS) }; }
    const tall = fn === 'box' ? o.floors.reduce((s, f) => s + f, 0) + .9 : fn === 'shed' ? 2.6 : fn === 'shophouse' ? o.h1 + o.h2 + 1.4 : 7.2;
    const [x, z] = corner(cx, cz, out, ry, W, D);
    lots.push({ id: lots.length, fn, use: kind || '', out, x, z, ry, W, D, H: tall, cx, cz, o, seed: 9000 + i * 37, y: height(cx, cz) });
  });
  // Blocks the survey has no outlines for (much of 古町's middle is not drawn in yet): houses and small buildings as
  // close as the surveyed blocks next to them, each facing its nearest street. Made up, marked `guess`.
  { const fr = rng(31337), CELLF = 6, occ = new Set(), ok = (i, j) => i * 8192 + j, surveyed = lots.length;
    const mark = (cx, cz, rad) => { for (let i = Math.floor((cx - rad) / CELLF); i <= Math.floor((cx + rad) / CELLF); i++) for (let j = Math.floor((cz - rad) / CELLF); j <= Math.floor((cz + rad) / CELLF); j++) occ.add(ok(i, j)); };
    for (const l of lots) mark(l.cx, l.cz, Math.max(l.W, l.D) / 2 + 1);
    for (const a of areas) if (a.kind !== 'wood') for (let x = a.box[0]; x <= a.box[1]; x += CELLF / 2) for (let z = a.box[2]; z <= a.box[3]; z += CELLF / 2) if (inPoly(a.pts, x, z)) occ.add(ok(Math.floor(x / CELLF), Math.floor(z / CELLF)));
    for (let x = B.x0 + 6; x < B.x1 - 6; x += 1.5) for (let z = B.z0 + 6; z < B.z1 - 6; z += 1.5) {
      const [, zl] = toVilla(x, z); if (zl < 30 || inDistrict(x, z, 8)) continue;                    // (the low town only: the dune's side is surveyed)
      const n = nearRoad(x, z, 1, drivable); if (!n || n.gap > 26) continue;
      const big = fr() < .16, W = big ? fr.range(10, 15) : fr.range(5.6, 8.5), D = big ? fr.range(10, 14) : fr.range(7, 10.5), need = n.road.walk + D / 2 + (n.road.kind === 'p' ? 0 : .8);
      const row2 = need + D + 1.2;                                                                     // its front on the street's edge, or a second row behind (a house on a back plot)
      if (!((n.gap >= need && n.gap <= need + 1.6) || (n.gap >= row2 && n.gap <= row2 + 1.6 && !big))) continue;
      const o2 = nearRoad(x, z, 1, q => q !== n.road && q.name !== n.road.name && drivable(q)); if (o2 && o2.gap < o2.road.walk + Math.max(W, D) / 2 + .5) continue;
      const rad = Math.max(W, D) / 2 + .6; let free = true;
      for (let i = Math.floor((x - rad) / CELLF); i <= Math.floor((x + rad) / CELLF) && free; i++) for (let j = Math.floor((z - rad) / CELLF); j <= Math.floor((z + rad) / CELLF); j++) if (occ.has(ok(i, j))) { free = false; break; }
      if (!free || lots.slice(surveyed).some(l => Math.hypot(l.cx - x, l.cz - z) < (Math.max(l.W, l.D) + Math.max(W, D)) / 2 + .4)) continue;
      const out = [(n.px - x) / n.d, (n.pz - z) / n.d], ry = Math.atan2(out[0], out[1]), [lx, lz] = corner(x, z, out, ry, W, D), onArc = n.road.kind === 'p';
      const floors = big ? 3 + Math.floor(fr() * 4) : 2;
      const fn = onArc && !big ? 'shophouse' : big ? 'box' : 'dwelling', DD = fn === 'shophouse' ? Math.min(D, 13) : D;
      const o = fn === 'shophouse' ? shopSpec(fr, W, DD) : big ? boxSpec(fr, W, D, floors, onArc) : { W, D, roof: fr() < .5 ? 'metal' : 'tile', roofCol: fr.pick(METAL), wall: fr.pick(WALLS) };
      lots.push({ id: lots.length, fn, use: '', guess: true, out, x: lx, z: lz, ry, W, D: DD, H: big ? floors * 3 + 1.1 : 7.2, cx: x, cz: z, o, seed: 20000 + lots.length * 29, y: height(x, z) });
    } }
  // the temples' and shrines' grounds: one lot each, facing its nearest street
  worship.forEach((q, i) => { const g = rectOf(q.pts); if (!g || g.w * g.d < 150) return;
    const n = nearRoad(g.cx, g.cz, 3, drivable) || nearRoad(g.cx, g.cz, 3), facing = n ? [(n.px - g.cx) / n.d, (n.pz - g.cz) / n.d] : [0, 1], k = .94;
    const { out, W, D, ry } = place(g.cx, g.cz, g.w * k, g.d * k, g.a, facing), [x, z] = corner(g.cx, g.cz, out, ry, W, D);
    lots.push({ id: lots.length, fn: q.religion === 'shinto' ? 'shrineGrounds' : 'templeGrounds', x, z, ry, W, D, H: 9, cx: g.cx, cz: g.cz, o: { W, D }, seed: 5000 + i * 91, y: height(g.cx, g.cz) }); });
  // car parks: their lines, machines and a few cars (the ground itself is the scene's)
  areas.filter(a => a.kind === 'parking').forEach((q, i) => { const g = rectOf(q.pts); if (!g || g.w * g.d < 70 || inDistrict(g.cx, g.cz, 2)) return;
    const n = nearRoad(g.cx, g.cz, 2), facing = n ? [(n.px - g.cx) / n.d, (n.pz - g.cz) / n.d] : [0, 1];
    let { out, W, D, ry } = place(g.cx, g.cz, g.w * .9, g.d * .9, g.a, facing); W = Math.min(W, 32); D = Math.min(D, 22); const [x, z] = corner(g.cx, g.cz, out, ry, W, D);
    lots.push({ id: lots.length, fn: 'carpark', x, z, ry, W, D, H: .3, cx: g.cx, cz: g.cz, o: { W, D, name: i % 3 ? 'コインパーキング' : '月極駐車場' }, seed: 3000 + i * 53, y: height(g.cx, g.cz) }); });

  // ---------- what each building looks like (made up): its kind, form, roof and colours, never its neighbour's ----------
  // A back street's plot takes one of the map's 23 piece-built forms (piece-types.js) in colours of its own, or a house
  // of the last decades (a flat-roofed box, a single-pitch roof, a sided two-storey house), or a small block of flats
  // with its outside stair; a larger building its tiles or mortar, windows, balconies, stair, signs. `mass` is the same
  // building's plain form: its body, its roof's shape and the same colours.
  const DCELL = 24, dressed = new Map(), dkey = (x, z) => Math.floor(x / DCELL) * 4096 + Math.floor(z / DCELL);
  const around = l => { const out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = dressed.get(dkey(l.cx + i * DCELL, l.cz + j * DCELL)); if (q) for (const o of q) if (Math.hypot(o.cx - l.cx, o.cz - l.cz) < 27) out.push(o.look); } return out; };
  const fresh = (r, list, used) => { const free = list.filter(v => !used.includes(v)); return r.pick(free.length ? free : list); };
  let named = 0;
  function dress(l, r, zl) {
    const nb = around(l), sigs = nb.map(q => q.sig), walls = nb.map(q => q.wall), roofs = nb.map(q => q.roof), look = l.look = { sig: l.fn, wall: '', roof: '' };
    if (l.fn === 'dwelling' || l.fn === 'shed') {
      const big = Math.max(l.W, l.D) >= 9.5 && Math.min(l.W, l.D) >= 5.6, k = r();
      let kind = l.fn === 'shed' ? 'house' : big && k < .5 ? 'apart' : k < .09 ? 'cube' : k < .18 ? 'mono' : k < .29 ? 'siding' : 'house';
      if (kind !== 'house' && sigs.includes(kind)) kind = 'house';
      if (kind === 'house') {
        const pool = FORMS.filter(f => l.fn === 'shed' ? f.type === 'shed' || f.type === 'kura' : f.type === 'home' || f.type === 'town')
          .map(f => ({ f, e: Math.abs(f.bw - l.W) + Math.abs(f.bd - l.D) + r() * 4 - (f.type === 'town' ? (zl > 150 ? 2 : -1.5) : 0) + (sigs.includes(f.type + f.form) ? 50 : 0) })).sort((a, b) => a.e - b.e);
        const f = pool[0].f, steel = f.steel || r() < .42, kura = f.type === 'kura';
        look.sig = f.type + f.form; look.wall = kura ? fresh(r, ['#ebe7dc', '#e2ddd0', '#d9d4c8', '#f0ede4'], walls) : fresh(r, WALL_TINTS, walls); look.roof = fresh(r, steel ? ROOF_STEEL : ROOF_TILE, roofs);
        const boards = r.pick(BOARD_TINTS), timber = r.pick(TIMBER_TINTS);
        l.house = { type: f.type, form: f.form, tone: Math.floor(r() * 4), metal: steel ? 1 : 0, n: Math.floor(r() * 1000), bw: f.bw, bd: f.bd, tint: { wall: look.wall, boards, roof: look.roof, timber } };
        l.H = f.h + f.rise + .6;
        l.mass = { form: f.roof, ridgeX: f.ridgeX, W: f.bw, D: f.bd, h: f.h, rise: f.rise, wall: look.wall, base: f.plain || kura ? null : boards, stuff: f.plain ? 'sheet' : 'plaster', roof: look.roof, steel };
      } else {
        l.house = null; look.sig = kind; look.roof = fresh(r, ROOF_STEEL, roofs);
        if (kind === 'siding') { look.wall = fresh(r, SIDING_WALLS, walls); const tile = r() < .4; if (tile) look.roof = fresh(r, ROOF_TILE, roofs);
          l.fn = 'dwelling'; l.o = { W: Math.min(l.W, 11), D: Math.min(l.D, 10.5), roof: tile ? 'tile' : 'metal', roofCol: look.roof, wall: look.wall }; l.H = 7.2;
          l.mass = { form: 'gable', ridgeX: true, W: l.o.W, D: l.o.D, h: 5.3, rise: l.o.D / 2 * Math.tan(.42), wall: look.wall, stuff: 'sheet', roof: look.roof, steel: !tile, front: true };
        } else if (kind === 'cube') { look.wall = fresh(r, MODERN_WALLS, walls); const floors = r() < .22 ? 3 : 2, h = floors * 2.75 + r.range(.1, .5);
          l.fn = 'cube'; l.o = { W: l.W, D: l.D, h, floors, wall: look.wall, stuff: r() < .55 ? 'sheet' : 'concrete', accent: r() < .5 ? r.pick(['#8a6a4a', '#b08a5e', '#3a3c3e', '#e9e7e0']) : null, carport: l.W > 6.4 && r() < .6, balcony: r() < .6, carCol: r.pick(['#d9d8d2', '#2f3236', '#8a1f1c', '#3d5a7a', '#c9cdd0']) }; l.H = h + .4;
          l.mass = { form: 'flat', W: l.W, D: l.D, h, floors, wall: look.wall, stuff: l.o.stuff, roof: '#77787a', house: true, front: true };
        } else if (kind === 'mono') { look.wall = fresh(r, MODERN_WALLS, walls); const h = r.range(4.9, 5.6), rise = r.range(1.1, 2);
          l.fn = 'mono'; l.o = { W: l.W, D: l.D, h, rise, wall: look.wall, stuff: r() < .7 ? 'sheet' : 'concrete', roofCol: look.roof, highFront: r() < .55, carport: l.W > 6.4 && r() < .5, deck: r() < .5, carCol: r.pick(['#d9d8d2', '#2f3236', '#5a6a4a', '#3d5a7a', '#e6e5df']) }; l.H = h + rise + .3;
          l.mass = { form: 'mono', highFront: l.o.highFront, W: l.W, D: l.D, h, rise, wall: look.wall, stuff: l.o.stuff, roof: look.roof, steel: true, front: true };
        } else { look.wall = fresh(r, SIDING_WALLS, walls); const floors = r() < .25 ? 3 : 2, flat = r() < .45, D = Math.min(l.D, 7.5);
          l.fn = 'apart'; l.o = { W: l.W, D, floors, wall: look.wall, roofCol: look.roof, roof: flat ? 'flat' : 'gable', units: Math.max(2, Math.round(l.W / 3.2)), stairEnd: r() < .5 ? 0 : 1, door: r.pick(['#6a5a4a', '#3d5a7a', '#7a3a30', '#4a5a4a', '#d9d2c0']), name: r.pick(['コーポ柳', 'ハイツ白山', 'メゾン西堀', '松風荘', 'コーポ砂丘', 'ハイツ寺町', '第二雪椿荘', 'グリーンハイツ', 'コーポ日和', 'しらかべ荘']) }; l.H = floors * 2.7 + 1.4;
          l.mass = { form: flat ? 'flat' : 'gable', ridgeX: true, W: l.W, D, h: floors * 2.7 + .2, rise: 1.0, floors, wall: look.wall, stuff: 'sheet', roof: flat ? '#8a8b88' : look.roof, steel: true, gallery: true, house: true };
        }
      }
    } else if (l.fn === 'box') {
      const o = l.o, n = o.floors.length, use = l.use === 'flats' || l.use === 'office' ? l.use : r() < .45 ? 'flats' : r() < .6 ? 'office' : 'mixed', free = TOWER_COLS.filter(c => !walls.includes(c[0])), [col, skin] = r.pick(free.length ? free : TOWER_COLS);
      o.col = col; o.skin = skin; o.band = use === 'office' ? r() < .7 : skin === 'ftile' && r() < .4; look.wall = col; look.roof = 'flat';
      o.win = use === 'flats' ? r.pick([{ w: 1.7, h: 1.4, sill: .85 }, { w: 1.5, h: 1.9, sill: .25 }]) : r.pick([{ w: 1.7, h: 1.4, sill: .85 }, { w: 1.1, h: 1.6, sill: .8 }, { w: 2.2, h: 1.25, sill: 1 }, { w: 1.3, h: 1.3, sill: 1 }]);
      o.parapet = r.range(.4, 1.15); o.pediment = !o.canopy && n <= 3 && r() < .2; o.frame = r.pick(['#6f5a48', '#8d8f8b', '#5d6466', '#c4c7c2', '#3a3c3e']);
      if (!o.canopy) { if (r() < .32) o.awning = { col: r.pick(['#7a2f2a', '#2f5d3d', '#2b4a7a', '#c9a23a', '#5a3b2a']) }; if (r() < .45) o.sign = { text: BUILDING_NAMES[named++ % BUILDING_NAMES.length], w: Math.min(o.W - 1, 4.2), h: .7, bg: r.pick(['#f1ede0', '#3b3d3f', '#2f4a3a', '#e9f0f0']), fg: r.pick(['#2d2a26', '#2b4a7a', '#8a2f26']) }; if (o.sign && (o.sign.bg === '#3b3d3f' || o.sign.bg === '#2f4a3a')) o.sign.fg = '#f3ead0'; }
      o.extra = { balcony: use === 'flats' ? (r() < .85 ? 'front' : 'none') : r() < .2 ? 'front' : 'none', rail: r.pick(['solid', 'bars', 'solid']), stair: n <= 5 && !o.canopy && o.W > 8 && r() < .4 ? (r() < .5 ? -1 : 1) : 0, fin: !o.canopy && r() < .3 ? { text: r.pick(SLEEVES), bg: r.pick(['#b23a2c', '#f2ede0', '#2b4a7a', '#2f5d3d']), fg: '#f6efe0' } : null,
        penthouse: n >= 4 && r() < .4, tank: !o.roofKit && r() < .4, garage: !o.canopy && o.W > 8 && r() < .2, laundry: use === 'flats' };
      if (o.extra.fin && o.extra.fin.bg === '#f2ede0') o.extra.fin.fg = '#2b4a7a'; if (o.extra.garage) o.ground = 'shutter';
      if (o.extra.stair) { o.W -= 1.25; o.shift = o.extra.stair < 0 ? 1.25 : 0; o.bays = Math.max(2, Math.round(o.W / 2.7)); if (o.sign) o.sign.w = Math.min(o.sign.w, o.W - 1); } // (the stair stands in the plot's own width)
      l.mass = { form: 'flat', W: l.W, D: l.D, h: l.H - .9, floors: n, wall: col, stuff: skin === 'ftile' ? 'ftile' : 'concrete', roof: r.pick(['#77787a', '#8a8b88', '#6a7a70', '#8f8377']), balcony: o.extra.balcony === 'front', penthouse: o.extra.penthouse || !!o.roofKit, band: o.band };
    } else if (l.fn === 'shophouse') { const o = l.o, wood = o.upper === 'lattice' || o.upper === 'board'; look.wall = o.wall; look.roof = o.roof === 'tile' ? '#5d6268' : o.roofCol;
      l.mass = { form: 'gable', ridgeX: true, W: l.W, D: l.D, h: o.h1 + o.h2, rise: 1.25, wall: wood ? blend('#5d4a3a', o.wall, .25) : o.wall, stuff: wood ? 'board' : 'plaster', roof: look.roof, steel: o.roof !== 'tile', front: true, shop: true };
    }
    const k = dkey(l.cx, l.cz); if (!dressed.has(k)) dressed.set(k, []); dressed.get(k).push(l);
  }
  { const dr = rng(515151); for (const l of lots) dress(l, dr, toVilla(l.cx, l.cz)[1]); }

  // ---------- trees: { x, z, h, file } (card-trees.js species) ----------
  const trees = [], tr = rng(4242), builtAt = (x, z, pad) => lots.some(l => l.fn !== 'carpark' && Math.hypot(l.cx - x, l.cz - z) < Math.max(l.W, l.D) * .6 + pad);
  for (const t of [...VILLA_TREES, ...DISTRICT_TREES]) { const [x, z] = fromVilla(t.x, t.z); trees.push({ x, z, h: t.h, file: t.file, garden: true }); }
  for (const t of [...VILLA_PINES, ...DISTRICT_PINES]) { const [x, z] = fromVilla(t.x, t.z); trees.push({ x, z, h: 5.2 * t.s, file: 'tree_pineRoundD', garden: true }); } // the clipped garden pines (庭の松)
  // the dune's pines: the wood on its top and seaward side, thinning among the houses
  for (let x = B.x0 + 4; x < B.x1; x += 8) for (let z = B.z0 + 4; z < B.z1; z += 8) {
    const px = x + tr.jit(3), pz = z + tr.jit(3), [, zl] = toVilla(px, pz), wood = areaAt(px, pz, ['wood']);
    if (!(wood || zl < -100) || inDistrict(px, pz, 6) || tr() > (wood ? .85 : .16 + .5 * smooth(-150, -260, zl))) continue;
    const n = nearRoad(px, pz); if ((n && n.gap < 1.5) || builtAt(px, pz, 2.5)) continue;
    trees.push({ x: px, z: pz, h: tr.range(11, 19), file: 'tree_pineRoundD' });
  }
  // the avenues' trees on their footways (柾谷小路: zelkovas; 西堀通: willows, drawn as the slender tree)
  for (const r of roads) if (r.kind === 't' || r.kind === 'c') { let run = tr.range(0, 14);
    for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
      for (; run < l; run += 14) for (const s of [-1, 1]) { const x = a[0] + tx * run - tz * s * (r.half + 1.1), z = a[1] + tz * run + tx * s * (r.half + 1.1);
        if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) continue; const o = nearRoad(x, z, 1, q => q !== r && drivable(q)); if (o && o.gap < 2) continue;
        trees.push({ x, z, h: r.kind === 't' ? tr.range(8, 11) : tr.range(6, 8.5), file: r.kind === 't' ? 'tree_detailed' : 'tree_thin', street: true }); }
      run -= l; } }
  // parks and gardens: trees round their edges
  for (const a of areas) if (a.kind === 'park' || a.kind === 'garden') for (let i = 0; i < a.pts.length; i++) { const p = a.pts[i], q = a.pts[(i + 1) % a.pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let t = 3; t < l; t += tr.range(7, 11)) { const cxm = (a.box[0] + a.box[1]) / 2, czm = (a.box[2] + a.box[3]) / 2, x = p[0] + (q[0] - p[0]) * t / l, z = p[1] + (q[1] - p[1]) * t / l, k = 2.5 / Math.max(3, Math.hypot(cxm - x, czm - z));
      const px = x + (cxm - x) * k, pz = z + (czm - z) * k; if (!inDistrict(px, pz, 4) && !builtAt(px, pz, 1.5)) trees.push({ x: px, z: pz, h: tr.range(7, 12), file: tr.pick(['tree_default', 'tree_detailed', 'tree_default', 'tree_small']) }); } }
  for (const t of trees) t.y = height(t.x, t.z);

  // Beyond the scene's edge the town goes on: rows of plain buildings between a grid of streets, made up, on the landward
  // sides only (toward the sea the dune's wood and the shore)
  const ring = [], rr = rng(909), RING = 260, beyond = [];
  // (the streets go on too: each surveyed street that reaches the edge runs straight on, and a grid of back streets between the rows)
  for (const r of roads) if (r.kind !== 'f' && r.kind !== 'x' && r.kind !== 'v') for (const [e, q] of [[r.pts[0], r.pts[1]], [r.pts[r.pts.length - 1], r.pts[r.pts.length - 2]]]) {
    if (!(e[0] < B.x0 + 4 || e[0] > B.x1 - 4 || e[1] < B.z0 + 4 || e[1] > B.z1 - 4) || toVilla(e[0], e[1])[1] < -90) continue;
    const l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, tx = (e[0] - q[0]) / l, tz = (e[1] - q[1]) / l; beyond.push({ kind: r.kind, name: r.name, half: r.half, walk: r.walk, surf: r.surf, run: true, pts: [e, [e[0] + tx * (RING + 20), e[1] + tz * (RING + 20)]] }); }
  { const out = (x, z) => (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) && toVilla(x, z)[1] >= -90, runs = (fix, along, a0, a1) => { let cur = null;
      for (let a = a0; a <= a1; a += 6) { const p = along ? [fix, a] : [a, fix]; if (out(p[0], p[1])) (cur ||= (beyond.push({ kind: 'u', name: '', ...ROAD.u, pts: [] }), beyond[beyond.length - 1])).pts.push(p); else cur = null; } };
    for (let x = B.x0 - RING + ((6.5 + RING) % 78); x < B.x1 + RING; x += 78) runs(x, true, B.z0 - RING, B.z1 + RING);
    for (let z = B.z0 - RING + ((13 + RING) % 70); z < B.z1 + RING; z += 70) runs(z, false, B.x0 - RING, B.x1 + RING);
    for (let i = beyond.length - 1; i >= 0; i--) if (beyond[i].pts.length < 2) beyond.splice(i, 1); }
  const onRun = (x, z, pad) => beyond.some(q => { if (!q.run) return false; const [a, b] = q.pts, ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez))); return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t) < q.half + q.walk + pad; });
  for (let x = B.x0 - RING; x < B.x1 + RING; x += 13) for (let z = B.z0 - RING; z < B.z1 + RING; z += 14) {
    if (x > B.x0 - 2 && x < B.x1 - 11 && z > B.z0 - 2 && z < B.z1 - 12) continue;
    const [, zl] = toVilla(x, z); if (zl < -90) continue;
    const gx = ((x - B.x0) % 78 + 78) % 78, gz = ((z - B.z0) % 70 + 70) % 70; if (gx < 9 || gz < 9 || rr() < .08) continue; // (the streets between)
    const big = rr() < .1, W = big ? rr.range(10, 12.5) : rr.range(6, 10), D = big ? rr.range(10, 13) : rr.range(7, 11), floors = big ? 3 + Math.floor(rr() * 5) : 2, cx = x + 6.5 + rr.jit(.8), cz = z + 7 + rr.jit(.8), ry = Math.floor(rr() * 4) * Math.PI / 2;
    if (onRun(cx, cz, Math.max(W, D) / 2 + .5)) continue;
    const out = [Math.sin(ry), Math.cos(ry)], [lx, lz] = corner(cx, cz, out, ry, W, D);
    const l = { id: ring.length, fn: big ? 'box' : 'dwelling', use: '', x: lx, z: lz, ry, W, D, H: big ? floors * 3 + 1 : 7.2, cx, cz, o: big ? boxSpec(rr, W, D, floors, false) : { W, D }, seed: 60000 + ring.length * 17, y: Math.max(0, height(cx, cz)) };
    dress(l, rr, zl); ring.push(l);
  }
  // which of the study's trees each one is (app/pilots/piecewise/trees.js)
  const KIND = { tree_pineRoundD: 'pine', tree_detailed: 'keyaki', tree_default: 'cherry', tree_small: 'kaki', tree_plateau: 'maple', tree_thin: 'willow' };
  for (const t of trees) t.kind = KIND[t.file] || 'keyaki';
  cache = { gardenDepth: GARDEN_DEPTH, frame: TOWN_FRAME, ring, beyond, roads, nearRoad, height, surface, areas, lots, trees, villa: { origin, turn, toVilla, fromVilla, y: STREET_Y - .72, district: DISTRICT }, core, route: ROUTE, inDistrict };
  cacheOf = data; return cache;
}
export { G };
