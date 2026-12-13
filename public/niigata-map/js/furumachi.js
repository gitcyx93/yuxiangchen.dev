// 古町 close-up scene, part 1: where everything stands. A pure layout (no scene, DOM or three.js), so the city
// (city.js), the close-up pieces (city-block.js) and the tests read one plan.
//
// The scene: 古町通 (the arcaded shopping street of Niigata's old town) a short way either side of 古町十字路, its
// crossing with 柾谷小路, west-north-west to 西堀通 and the temples along it, stopping short of 西大畑 (旧齋藤家別邸 and
// its streets are another scene: their own branch). From the middle distance out the map draws it as before, with its
// ordinary city houses (houses.js); only here the houses are the ones this plan lays, typified (a row of shops is one
// rowhouse, piece-pieces: FURUMACHI_SCENE.groups), so that close up the piece-built street stands where they stood, as
// tall, with the same roof colour. The change itself is the map's: fade.js NEAR_SWAP, by each house's own distance.
//
// Where the streets come from:
//   柾谷小路 and the curve into 西堀通 (south of the crossing): the map's own road (data/transport.json roadFeatures
//     n-dda883a5158f, n-c9e7e34e32f6, GSI vector tiles), its centre line as roads.js smooths it (ROADS below)
//   古町通: not in the data. Laid through the bus stop 古町 (data/network.json node 10720, which stands at 古町十字路),
//     parallel to the data's 西堀通 (the national road's straight leg south of the curve)
//   西堀通 north of 柾谷小路, the back lanes: not in the data, laid here
// Sizes: the houses of the map are drawn larger than life (about ten times, scale-law.js); this street is drawn at
// METRE map units a metre, so that its block fits between 古町通 and the map's 西堀通 as wide as the map draws it.
// Shop names are invented.

// the map's projection (scene.js P: kept in step by tests/furumachi.test.mjs)
const C0 = [138.75, 37.62], K = 40, KX = K * Math.cos(37.6 * Math.PI / 180);
const P = (lon, lat) => [(lon - C0[0]) * KX, -(lat - C0[1]) * K];

import { SWITCH_ON } from './near-scenes.js';
const query = new URLSearchParams(globalThis.location?.search || '');
// ?furumachi=off (or ?near=off, ?pieces=off): the map as it was here
// (11-18: Furumachi is now a scene the picture changes over to, scene-switch.js; what was built into the map here is
// kept and comes back with ?scenes=inplace)
export const FURUMACHI_ON = !SWITCH_ON && !['furumachi', 'near', 'pieces'].some(k => query.get(k) === 'off');
export const METRE = .0035;                                // map units per metre of this scene (about the city's own houses)
const CROSS = P(139.04285, 37.92225);                      // bus stop 古町 (data/network.json node 10720), on 柾谷小路
const NISHI = P(139.04123, 37.92258);                      // 西堀通 meets 柾谷小路 (the data's corner)
const WEST_A = P(139.03838, 37.91834);                     // 西堀通 south of it
const BANDAI = P(139.05016, 37.92101);                     // 柾谷小路 toward 万代橋
const unit = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [dx / l, dz / l]; };
const AX = unit(WEST_A, NISHI), MASAYA = unit(NISHI, CROSS);
// 古町通 itself is not in the data. It is laid parallel to the data's 西堀通 and crosses 柾谷小路 SHIFT map units east of
// the bus stop: the map's 西堀通 lies .05 west of the stop, and at this scene's size the block between the two streets
// (a row of shops, their yards, 西堀通's footway) needs about .09 (in life the two are 140 m apart, the houses ten times
// smaller than drawn).
const SHIFT = .04;
const ORIGIN = [CROSS[0] + MASAYA[0] * SHIFT, CROSS[1] + MASAYA[1] * SHIFT];
// local frame: x along 古町通 (NNE), z across toward the river (ESE), y up, the origin where 古町通 crosses 柾谷小路
export const TURN = Math.atan2(-AX[1], AX[0]);
const CA = Math.cos(TURN), SA = Math.sin(TURN);
export const toMap = (x, z) => [ORIGIN[0] + (x * CA + z * SA) * METRE, ORIGIN[1] + (-x * SA + z * CA) * METRE];
export const toLocal = (mx, mz) => { const dx = (mx - ORIGIN[0]) / METRE, dz = (mz - ORIGIN[1]) / METRE; return [dx * CA - dz * SA, dx * SA + dz * CA]; };

// The map's roads here (data/transport.json n-c9e7e34e32f6 and n-dda883a5158f; national, drawn .021 each side of the
// centre line), as this scene draws them close up: the carriageway exactly where the map's road lies (four lanes at
// this size), a footway beyond it, the corner at 西堀通 kept sharp (near-scenes.js ownRoads → road-network.js).
export const MAP_ROAD_HALF = .021;
export const ROADS = [
  { name: '柾谷小路', source: 'data', half: MAP_ROAD_HALF / METRE, walk: 3.5, points: [NISHI, CROSS, BANDAI].map(p => toLocal(...p)) },
  { name: '西堀通', source: 'data', half: MAP_ROAD_HALF / METRE, walk: 3.5, points: [WEST_A, NISHI].map(p => toLocal(...p)) }
];
const segDist = (x, z, a, b) => { const ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez))); return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t); };
// metres from (x, z) to the carriageway's edge (below 0 on it)
export function roadGap(x, z) { let d = Infinity; for (const r of ROADS) for (let i = 1; i < r.points.length; i++) d = Math.min(d, segDist(x, z, r.points[i - 1], r.points[i]) - r.half); return d; }
// …and to the far edge of its footway
export const kerbGap = (x, z) => roadGap(x, z) - ROADS[0].walk;

// the street's own sections (metres)
export const STREET = Object.freeze({
  RW: 2.4,            // 古町通: half the carriageway (a lane and its gutters: the street is mostly for walking)
  G: 1.8,             // the arcade over the footway in front of each shop: wall to wall about 8.5 m
  BL: 2.4 + 1.8,      // the building line
  lane: 1.5,          // a back lane's half width
  ground: .005        // the scene's ground above the map's SURF: the map road's own deck (road-network.js DEFAULT_LIFT)
});

// ---------- the scene's extent ----------
const CENTRE_LOCAL = [-6, 5], RADIUS_M = 42;
export const FURUMACHI_SCENE = Object.freeze({
  id: 'furumachi', name: '古町', center: toMap(...CENTRE_LOCAL), radius: RADIUS_M * METRE,
  lonlat: [139.04285, 37.92225],          // its anchor: the bus stop 古町 (古町通 crosses 柾谷小路 SHIFT east of it)
  turn: TURN, metre: METRE, ground: STREET.ground, urban: true, ownRoads: true,
  edge: 6 * METRE,                        // its outer ring where the ground ramps back down to the map's
  // whose scene lies next door (saito-villa.js SAITO_SCENE, cut at its edge line toward this one)
  neighbours: Object.freeze([{ id: 'saito', center: P(139.04027, 37.92592), edge: { point: [9.2285, -12.1818], normal: [.4706, .8823] } }])
});
export function inFurumachi(x, z, pad = 0) { const c = FURUMACHI_SCENE.center; return Math.hypot(x - c[0], z - c[1]) < FURUMACHI_SCENE.radius + pad; }
const inside = (x, z, pad = 0) => Math.hypot(x - CENTRE_LOCAL[0], z - CENTRE_LOCAL[1]) < RADIUS_M - pad;

// ---------- the plan ----------
function rng(seed) { let s = seed >>> 0; const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r(); r.pick = a => a[Math.floor(r() * a.length)]; return r; }
const NAMES = ['越路屋酒店', '菓子司 雪椿', '柳都書房', '川端茶舗', '鈴木時計店', '呉服 小松屋', '喫茶 白鳥', 'そば処 越乃', '金物 丸山', 'ことぶき薬局',
  '佐々木表具店', '鮨 汐見', '浜田屋本店', '古書 萬葉堂', 'メガネのオオタ', '靴のミヤケ', '化粧品 ひばり', '写真館 二葉', 'ふとん はやし', '楽器 ハーモニー',
  '漆器 松栄堂', '茶房 けやき', '洋品 マルト', '小林刃物店', '玩具 こまどり', '花 みどり屋'];
const SLEEVES = ['たばこ', '理容', 'クリーニング', '質', '甘味処', '歯科', '整骨院', '鍼灸'];
const WOOD = { mincho: true, bg: '#3a2c20', fg: '#e9dcb8' };
const SIGN_LOOKS = [WOOD, WOOD, { bg: '#eef0e6', fg: '#2f6b4a', border: '#2f6b4a' }, { bg: '#f0ead8', fg: '#2d2a26', border: '#8a2f26' }, { bg: '#5a3b2a', fg: '#f0deb0' },
  { bg: '#efe8d4', fg: '#3c4a3a', mincho: true, border: '#3c4a3a' }, { bg: '#f2ede0', fg: '#2b4a7a' }, { bg: '#2f4a3a', fg: '#f3ead0' }];
const WALLS = ['#b9b2a3', '#a8a294', '#cdb7a4', '#d6c8ac', '#b9ad94', '#8ea0a8', '#c6c1b4', '#9aa39f'];
const METAL = ['#6d4536', '#3f5c74', '#44584a', '#7b7f80', '#5a3d38', '#2f4658'];
// a roof colour name of the map (houses.js ROOF_COLOURS) for each kind of roof here: both forms take that name's tone
const ROOF_NAME = { tile: 'slate', metal: 'blue', red: 'red', flat: 'flat' };

// The plan: lots (one building each, in its own lot frame: x along the frontage, z out to the street, see
// city-pieces.js) and groups (the houses the map draws from the middle distance: a group of lots is one of them).
// Local metres; ry the lot's turn in the local frame (0: faces +z).
let PLAN = null;
export function furumachiPlan() {
  if (PLAN) return PLAN;
  const r = rng(20261118), lots = [], groups = [], { RW, G, BL, lane } = STREET;
  let names = 0, sleeves = 0;
  const name = () => NAMES[names++ % NAMES.length];
  const lot = (fn, x, z, ry, W, D, o, H) => { const l = { id: lots.length, fn, x, z, ry, W, D, H, o, seed: 9000 + lots.length * 37 }; lots.push(l); return l; };
  const cornersOf = (x, z, ry, W, D) => { const c = Math.cos(ry), s = Math.sin(ry); return [[0, 0], [W / 2, 0], [W, 0], [W, -D / 2], [W, -D], [W / 2, -D], [0, -D], [0, -D / 2]].map(([u, v]) => [x + u * c + v * s, z - u * s + v * c]); };
  // a lot is laid only clear of the roads' footways and inside the scene
  const fits = (x, z, ry, W, D, pad = 1) => cornersOf(x, z, ry, W, D).every(([a, b]) => kerbGap(a, b) > .3 && inside(a, b, pad));
  const box = l => { const p = cornersOf(l.x, l.z, l.ry, l.W, l.D); return { x0: Math.min(...p.map(q => q[0])), x1: Math.max(...p.map(q => q[0])), z0: Math.min(...p.map(q => q[1])), z1: Math.max(...p.map(q => q[1])) }; };
  // a group: these lots, drawn from afar as one house of `type` (house-footprints.js), facing the way the lots face
  const group = (type, list, roof) => {
    if (!list.length) return null;
    const b = list.map(box).reduce((a, q) => ({ x0: Math.min(a.x0, q.x0), x1: Math.max(a.x1, q.x1), z0: Math.min(a.z0, q.z0), z1: Math.max(a.z1, q.z1) }));
    const ry = list[0].ry, across = Math.abs(Math.sin(ry)) > .5, W = across ? b.z1 - b.z0 : b.x1 - b.x0, D = across ? b.x1 - b.x0 : b.z1 - b.z0;
    const g = { id: groups.length, type, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, ry, W, D, H: Math.max(...list.map(l => l.H)), roof, lots: list.map(l => l.id) };
    for (const l of list) l.group = g.id; groups.push(g); return g;
  };
  // where a building of 古町通 goes: side +1 the WNW side (faces +z; x0 its frontage's start), -1 the ESE side (faces -z;
  // x0 its frontage's end, the lot frame running the other way)
  const at = (side, x0) => side > 0 ? [x0, -BL, 0] : [x0, BL, Math.PI];
  const shopSpec = (W, D, roof) => {
    const look = r.pick(SIGN_LOOKS), kind = r(), upper = kind < .3 ? 'lattice' : kind < .5 ? 'board' : kind < .78 ? 'siding' : 'mortar', h1 = r.range(2.8, 3.1), h2 = r.range(2.4, 2.7);
    const front = upper === 'lattice' ? 'lattice' : r() < .62 ? 'glass' : 'shutter';
    const o = { W, D, upper, shop: front, roof: roof === 'tile' ? 'tile' : 'metal', roofCol: roof === 'tile' ? undefined : r.pick(METAL), wall: r.pick(WALLS), h1, h2, wins: W > 6.3 ? 3 : 2,
      noren: front === 'lattice' ? r.pick(['#2c4064', '#6b2f33', '#3d5540', '#2f2a26']) : null, ladder: r() < .4, rail: r() < .5, shutterCol: r.pick(['#9fb0a8', '#b9b39f', '#8f9a90', '#a6a49a']),
      arcade: { h: 2.9, roof: 'flat', col: '#d8dccf', frame: '#7d8a8c', pave: .3, paveCol: r.pick(['#a39d90', '#9a968c', '#aaa69a']), G },
      props: [r() < .5 ? 'pots' : null, r() < .25 ? 'bike' : null, r() < .2 ? 'crate' : null, r() < .15 ? 'bench' : null].filter(Boolean) };
    if (r() < .78) o.sign = { text: name(), w: Math.min(W - .8, r.range(3, 3.8)), ...look }; else o.sleeve = { text: SLEEVES[sleeves++ % SLEEVES.length], bg: r.pick(['#b23a2c', '#f2ede0', '#efe8d4']), fg: r.pick(['#f6efe0', '#2b4a7a', '#3a4a2c']), h: 1.5 };
    if (o.sign && r() < .4) o.sleeve = { text: SLEEVES[sleeves++ % SLEEVES.length], bg: '#f2ede0', fg: '#2b4a7a', h: 1.3, x: W - .3 };
    return o;
  };
  const TOWERS = [
    { name: '古町第一ビル', col: '#9a6c50', skin: 'ftile', floors: [3.4, 3, 3, 3, 3], tenants: [{ text: '麻雀東風', bg: '#2f5d3d', fg: '#f3ead0' }, { text: '進学塾', bg: '#f1ede0', fg: '#2b4a7a' }, { text: '歯科', bg: '#e9f0f0', fg: '#2f6b6a' }, { text: 'スナック紫苑', bg: '#4a2f5a', fg: '#f0d8a8' }],
      film: [{ text: '歯科' }, { text: '進学塾' }, { text: 'テナント募集', fg: '#a3392e' }], awning: { col: '#6b4a2c', text: '喫茶 ポプラ', fg: '#f3ead0' } },
    { name: 'ふるまちビル', col: '#b7a590', skin: 'mortar', trim: '#d8decf', frame: '#6f5a48', floors: [3.4, 3, 3, 3], tenants: [{ text: '英会話', bg: '#f1ede0', fg: '#2b4a7a' }, { text: '居酒屋 灯', bg: '#6b2f33', fg: '#f3ead0' }, { text: '司法書士', bg: '#e9f0f0', fg: '#2d2a26' }],
      film: [{ text: '英会話' }, { text: '事務所' }], awning: { col: '#4e6b55', text: '婦人服・学生服' } },
    { name: '柳都会館', col: '#d6cfbf', skin: 'mortar', trim: '#efe9da', frame: '#8d8f8b', floors: [3.4, 3, 3], pediment: true, parapet: .9,
      sign: { text: '柳都会館', w: 4.6, h: .7, y: 3.9, bg: '#efe8d4', fg: '#6b2f33', mincho: true, border: '#6b2f33' } },
    { name: '白山ビル', col: '#a9b8a4', skin: 'mortar', trim: '#d8decf', frame: '#6f5a48', floors: [3.4, 3, 3, 3, 3, 3], tenants: [{ text: 'カラオケ', bg: '#a3392e', fg: '#f6efe0' }, { text: '整体', bg: '#f1ede0', fg: '#2f6b4a' }, { text: 'バー 港', bg: '#2b3a5a', fg: '#e9d9a0' }] }
  ];
  let towers = 0;
  const towerSpec = (W, D) => { const t = TOWERS[towers++ % TOWERS.length];
    return { W, D, bays: Math.max(2, Math.round(W / 2.6)), band: t.skin === 'ftile', win: { w: 1.8, h: 1.45, sill: .85 }, sideBays: 3, roofKit: true, pipes: true,
      canopy: { h: 2.9, roof: 'flat', col: '#d8dccf', frame: '#7d8a8c', pave: .4, paveCol: '#aaa59a', G }, ...t }; };
  // a row of 古町通 from the crossing outward (dir -1 south, +1 north): a corner building first, then shops, grouped in
  // twos and threes into the map's rowhouses
  const row = (side, dir, roofs, depth) => {
    const made = [], step = .5; let x = dir * 3; // (from the crossing's middle; the first lot is where one first fits)
    while (Math.abs(x) < 45) {
      const corner = !made.length, W = corner ? 10 : r.range(5.6, 7), D = corner ? 9.5 : depth;
      const x0 = dir > 0 ? (side > 0 ? x : x + W) : (side > 0 ? x - W : x), [lx, lz, ry] = at(side, x0);
      if (!fits(lx, lz, ry, W, D)) { if (made.length && !fits(lx, lz, ry, 4, D)) break; x += dir * step; continue; }
      if (corner) made.push({ l: lot('box', lx, lz, ry, W, D, towerSpec(W, D), 0), tower: true });
      else made.push({ l: lot('shophouse', lx, lz, ry, W, D, shopSpec(W, D, roofs), 0) });
      x += dir * W;
    }
    for (const m of made) m.l.H = m.tower ? m.l.o.floors.reduce((a, b) => a + b, 0) + .9 : m.l.o.h1 + m.l.o.h2 + 1.4;
    const tower = made.filter(m => m.tower).map(m => m.l), shops = made.filter(m => !m.tower).map(m => m.l);
    if (tower.length) group(tower[0].o.floors.length > 4 ? 'office' : tower[0].o.floors.length > 3 ? 'apartment' : 'corner', tower, 'flat');
    for (let i = 0; i < shops.length;) { const n = shops.length - i === 4 ? 2 : Math.min(3, shops.length - i); group('rowhouse', shops.slice(i, i + n), roofs === 'tile' ? 'slate' : 'blue'); i += n; }
    return made;
  };
  row(1, -1, 'tile', 9); row(1, 1, 'tile', 8.5); row(-1, -1, 'metal', 9); row(-1, 1, 'metal', 9);

  // ---- behind the ESE shops: a back lane; houses along it south of 柾谷小路, a pay car park and a small shrine north ----
  const laneZ = BL + 9 + 1 + lane;
  const homes = [];
  for (let x = -42; x < 0;) { const W = r.range(6.5, 8), D = 8, lx = x + W, lz = laneZ + lane + .6;
    if (fits(lx, lz, Math.PI, W, D)) { homes.push(lot('dwelling', lx, lz, Math.PI, W, D, { W, D, roof: r() < .6 ? 'metal' : 'tile', roofCol: r.pick(METAL), wall: r.pick(WALLS) }, 7.2)); x += W + r.range(.6, 1.4); } else x += .5; }
  // (the house nearest 柾谷小路 gives its plot to a small shrine)
  let shrine = null; const last = homes.pop();
  if (last) { shrine = last; Object.assign(shrine, { fn: 'shrine', W: Math.min(8, last.W), D: 7, H: 4.5, o: { name: '古町稲荷' } }); }
  for (let i = 0; i < homes.length;) { const n = Math.min(2, homes.length - i); group('rowhouse', homes.slice(i, i + n), 'blue'); i += n; }
  let park = null;
  for (let x = 0; x < 40 && !park; x += .5) { const z = laneZ + lane + .4;
    if (fits(x + 10, z, Math.PI, 10, 7)) park = lot('parking', x + 10, z, Math.PI, 10, 7, { name: 'コインパーキング', cars: 3 }, .3); }
  if (park) group('parking', [park], 'flat'); if (shrine) group('grove', [shrine], 'red');
  // ---- behind the WNW shops north of 柾谷小路: a back lane, then a temple of 寺町 facing it ----
  const backZ = -BL - 8.5 - 1 - 2 * lane;
  let temple = null;
  for (let x = 0; x < 30 && !temple; x += .5) if (fits(x, backZ - .4, 0, 13, 10, 0)) temple = lot('temple', x, backZ - .4, 0, 13, 10, { name: '浄念寺' }, 10.5);
  if (temple) group('temple', [temple], 'slate');

  // ---- the rest of the blocks: houses and small buildings packed close, as an old town's middle is (no bare ground) ----
  const taken = () => lots.map(box);
  const clear = (b, held) => held.every(q => b.x1 < q.x0 - .5 || b.x0 > q.x1 + .5 || b.z1 < q.z0 - .5 || b.z0 > q.z1 + .5);
  const offStreets = b => b.z0 > BL + .5 || b.z1 < -BL - .5;
  const lanes = b => [[plan_lane(laneZ), true], [plan_lane(backZ + lane), b.x0 > 0]].every(([[a, c], on]) => !on || b.z1 < a - .3 || b.z0 > c + .3);
  function plan_lane(z) { return [z - lane, z + lane]; }
  const fill = [];
  for (let z = CENTRE_LOCAL[1] - RADIUS_M; z < CENTRE_LOCAL[1] + RADIUS_M; z += 1) for (let x = CENTRE_LOCAL[0] - RADIUS_M; x < CENTRE_LOCAL[0] + RADIUS_M; x += 1) {
    const big = r() < .25, W = big ? r.range(8, 10) : r.range(5.5, 7), D = big ? r.range(8, 10) : r.range(6, 7.5), ry = z > 0 ? Math.PI : 0, lx = ry ? x + W : x, lz = ry ? z : z + D;
    if (!fits(lx, lz, ry, W, D)) continue;
    const b = { x0: x, x1: x + W, z0: z, z1: z + D };
    if (!offStreets(b) || !lanes(b) || !clear(b, taken())) continue;
    if (big) { const floors = r() < .5 ? [3.2, 3, 3] : [3.2, 3, 3, 3];
      fill.push({ l: lot('box', lx, lz, ry, W, D, { W, D, floors, skin: r() < .3 ? 'ftile' : 'mortar', col: r.pick(['#b7a590', '#a9b8a4', '#c9c1ae', '#9a6c50', '#d6cfbf']), bays: Math.max(2, Math.round(W / 2.8)), sideBays: 2,
        win: { w: 1.5, h: 1.3, sill: .85 }, frame: '#8d8f8b', ground: r() < .5 ? 'shutter' : 'shop', roofKit: r() < .5, entrance: 1.4 }, floors.reduce((a, c) => a + c, 0) + .8), type: floors.length > 3 ? 'apartment' : 'corner', roof: 'flat' }); }
    else fill.push({ l: lot('dwelling', lx, lz, ry, W, D, { W, D, roof: r() < .55 ? 'metal' : 'tile', roofCol: r.pick(METAL), wall: r.pick(WALLS) }, 7.2), type: 'shop', roof: 'blue' });
    x += W;
  }
  for (const f of fill) group(f.type, [f.l], f.l.o.roof === 'tile' ? 'slate' : f.roof);
  PLAN = { lots, groups, extent: { centre: CENTRE_LOCAL, radius: RADIUS_M }, laneZ, backZ: backZ + lane, park: park && box(park) };
  return PLAN;
}

// The middle distance's houses for this scene (city.js puts them in the place of the city's own here): one per group,
// sized to it. y: the ground's height (relief.js), map units.
export function furumachiHouses(footprints, y = 0) {
  return furumachiPlan().groups.map(g => {
    const f = footprints[g.type], s = g.W * METRE / (2 * f.halfWidth), sy = Math.max(.35, g.H * METRE / (f.height * s)), [x, z] = toMap(g.x, g.z);
    return { type: g.type, x, y: y + STREET.ground, z, a: TURN + g.ry, s, sy, roof: g.roof, r: Math.hypot(f.halfWidth, f.halfDepth) * s, district: 'furumachi', nearScene: 'furumachi', group: g.id };
  });
}
export { ROOF_NAME };
