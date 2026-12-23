// What says "a Japanese village" besides its houses (village-layout.js lays the plan, settle.js hands it here):
//   · utility poles 電柱 along every lane and village road, one at about every second plot boundary (30–40 m),
//     concrete, one short crossarm; two wires sag from pole to pole (assets/parts/village-bits.js; no transformer and no
//     service drops since B3: niigata-art-lab DESIGN.md, 「电线一两条，不要变压器」);
//   · a front garden 前庭 in a corner of some hamlet yards: a stone lantern, stepping stones, a rock or two, a clipped
//     pine, its snow ropes 雪吊り in winter (frontGardens below);
//   · a concrete irrigation channel 用水路 along one side of the lanes, a small slab bridge at each plot's way in;
//   · a U字溝 under concrete lids along the other edge of each lane, a grating in it now and then; 止まれ painted on the
//     lane where it meets its road and the sign beside it; red and white snow poles along the village roads;
//   · the loose things of a road, laid only in the squares round the camera (roadBits below): stones along a lane's
//     broken edge and in a farm track's ruts, weeds at the lane's foot, the 消雪パイプ's iron nozzles, manhole covers,
//     kerb stones at a lane's mouth;
//   · a convex mirror カーブミラー where a lane meets its road, a guardrail where a village road runs beside the paddies;
//   · a jizo with its little roofed shrine at some lane mouths, a small graveyard at the end of some lanes, vinyl
//     greenhouses on the farmland at a hamlet's edge, a bus stop on its road, a vending machine at a town house.
// The poles, lanterns, rocks and pines have a plain form (outline and colour only) farther off, P.lod.
// Close forms only: built square by square round where the camera looks and only while it is as near as the close-up
// houses are (near-site.js NEAR.swap), faded in with them, nothing at all from afar. Instanced, a few draws a square.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { renderer,scene,controls,SURF } from './scene.js';
import { heightAtXZ } from './relief.js';
import { setFade } from './fade.js';
import { stageTileObjectFade } from './tile-object-fade.js';
import { NEAR } from './near-site.js';
import { ruralWeight } from './near-scenes.js'; // (village ground: not in a town's middle)
import { nameLayer } from './far-layers.js';
import { smooth } from './scale-law.js';
import { spotPropBlocked, spotSpanBlocked } from './spot-clearance.js';
import { rngFor } from './random.js';
import { luAt, LU } from './lu100.js';
import { inField, PARCELS } from './fields.js';
import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { NEAR_MATERIALS, NEAR_TUFTS } from './near-models.js';
import { seasonWeights } from './season-blend.js';
import { pilotScale } from './mountain.js';
import { LOOK } from './assets/core/look.js';
import { utilityPole, stoneLantern, steppingStone, gardenRock, gardenPine, snowRopes, snowed } from './assets/parts/village-bits.js';
import { loadPartPack } from './own-parts.js';
import { resourceFailure } from './resource-loader.js';

// 電柱 from the art lab (12-20, the owner: 「零件当然直接给地图用啊」): its own part pack, copied as it is into
// assets/own-parts/street/utility-pole (source.json: commit, generator, seed, SHA-256), stands where the poles stood,
// in place of village-bits.js's rewrite of the same design. The pack's mesh and colours, the map's light. Its two
// variants (@1 has a number plate) by each pole's own lot; the wires hang from its sockets. It has no plain form for the
// middle distance, so the pole is the same mesh out to where the poles go (P.lod is for the rewrite's two forms).
// ?ownparts=0: the rewrite, as before. The squares are not built until the pack is in (a few kB, asked at start-up),
// so a pole never changes form on screen; if it cannot be had, the rewrite stands and the failure is reported.
const askParts = new URLSearchParams(globalThis.location?.search || '').get('ownparts');
export const OWN_POLE = { on: askParts != null ? askParts !== '0' : true, dir: 'assets/own-parts/street/utility-pole', part: 'street/utility-pole', pack: null };
if (OWN_POLE.on && globalThis.document) loadPartPack(OWN_POLE.dir).then(p => { OWN_POLE.pack = p; },
  e => { OWN_POLE.on = false; resourceFailure(OWN_POLE.dir, e); });
const ownPole = v => OWN_POLE.pack?.parts.get(`${OWN_POLE.part}@${v}`);
const ownPoleVariants = () => OWN_POLE.pack ? [...OWN_POLE.pack.parts.keys()].filter(id => id.startsWith(OWN_POLE.part + '@')).length : 0;
// the wires' ends on a pole, in its own frame (metres): the pack's sockets; the rewrite's two insulators otherwise
const poleSockets = v => { const s = ownPole(v)?.sockets; return s ? Object.keys(s).sort().map(k => s[k]) : [[-.6, 9.54, 0], [.6, 9.54, 0]]; };

const M = .0072; // one metre, in map units, at the close-up houses' size (piece-houses.js h.metre: about .006 … .0077 in the villages)
export const VILLAGE_PROPS = Object.freeze({
  cell: .8, reach: 1.5, edge: .4,
  // the small things (signs, mirrors, machines, stones, weeds…) go sooner than the houses (NEAR.swap): the camera nearer
  // than the first, all there; further than the second, none (poles, wires, channels and gutters stay with the houses)
  small: [2, 2.8],
  // 電柱 every 30–40 m along a village street (DESIGN-PARTS.md 「六」: was every .2, 28 m), 10 m tall, one or two wires
  pole: { every: .25, span: .4, height: 10 * M },
  // the full forms nearer than the first camera distance, only their outline and colour (the plain forms of
  // village-bits.js) beyond the second, changing places pixel by pixel between (fade.js FADE_INVERSE). At 1.3 a 10 m pole
  // is some 60 px tall and 2 px wide; its crossarm's insulators and step bolts are under a pixel
  lod: [.9, 1.3],
  // a front garden 前庭 in the corner of a hamlet's yard: a lantern (one a plot at most), stepping stones, a rock or two,
  // a clipped pine roped against the snow in winter. How often, by the house (估: japan-look/README.md 「4」 sees one
  // in front of most Showa-era houses, ~67 % of its sample; a farmhouse has one more often than a newer home)
  garden: { farm: .7, home: .45, town: .25 },
  channel: { half: .0035, wall: .0011, high: .0022 },
});
const P = VILLAGE_PROPS;
const ground = (x, z) => SURF + heightAtXZ(x, z);

// ---------- the pieces, each one merged geometry in vertex colours, its foot at y = 0, facing +z ----------
const col = hex => new THREE.Color(hex);
function piece(parts) {
  const geos = parts.map(([g, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => {
    const n = (g.index ? g.toNonIndexed() : g.clone()); n.deleteAttribute('uv');
    if (rx || ry || rz) n.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    n.translate(x, y, z); const c = col(hex), a = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
    n.setAttribute('color', new THREE.BufferAttribute(a, 3)); return n;
  });
  const g = mergeGeometries(geos); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
const box = (w, h, d, r = Math.min(w, h, d) * .18) => new RoundedBoxGeometry(w, h, d, 1, r).translate(0, h / 2, 0);
const slabBox = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0); // (a flat thing seen from above: no rounding)
const cyl = (rt, rb, h, n = 8) => new THREE.CylinderGeometry(rt, rb, h, n).translate(0, h / 2, 0);
const CONCRETE = 0xa9a79f, STEEL = 0x6a6c6c, PORCELAIN = 0xe8e6df, DARK = 0x3c4042;
const PIECES = {
  // 電柱 (village-bits.js): its full form and its outline
  pole: () => metres(utilityPole(LOOK, true)),
  poleMid: () => metres(utilityPole(LOOK, false)),
  // the front garden's things (village-bits.js); a ':snow' form of each for winter (snowed)
  lantern: () => metres(stoneLantern(LOOK, rngFor('garden-lantern'), true)),
  lanternMid: () => metres(stoneLantern(LOOK, rngFor('garden-lantern'), false)),
  stepstone: () => metres(steppingStone(LOOK, rngFor('garden-step'))),
  rock: () => metres(gardenRock(LOOK, rngFor('garden-rock'), true)),
  rockMid: () => metres(gardenRock(LOOK, rngFor('garden-rock'), false)),
  pine: () => metres(gardenPine(LOOK, rngFor('garden-pine'), true).geo),
  pineMid: () => metres(gardenPine(LOOK, rngFor('garden-pine'), false).geo),
  ropes: () => { const f = gardenPine(LOOK, rngFor('garden-pine'), true); return metres(snowRopes(LOOK, f.height, f.reach, true)); },
  ropesMid: () => { const f = gardenPine(LOOK, rngFor('garden-pine'), true); return metres(snowRopes(LOOK, f.height, f.reach, false)); },
  // カーブミラー: orange post, a round mirror tilted toward the road
  mirror: () => piece([[cyl(.05 * M, .05 * M, 3 * M, 6), 0xb87850], [cyl(.42 * M, .42 * M, .1 * M, 14), 0xb87850, 0, 3.05 * M, .06 * M, Math.PI / 2 - .12],
    [cyl(.36 * M, .36 * M, .05 * M, 14), 0xc9d7df, 0, 3.05 * M, .12 * M, Math.PI / 2 - .12]]),
  // 地蔵 in its little roofed shrine on a stone step, a red bib
  jizo: () => piece([[box(1.4 * M, .3 * M, 1.1 * M), 0x9d998f], [box(.05 * M, 1.3 * M, .05 * M, .01 * M), 0x6b4a32, -.55 * M, .3 * M, -.4 * M], [box(.05 * M, 1.3 * M, .05 * M, .01 * M), 0x6b4a32, .55 * M, .3 * M, -.4 * M],
    [box(.05 * M, 1.3 * M, .05 * M, .01 * M), 0x6b4a32, -.55 * M, .3 * M, .4 * M], [box(.05 * M, 1.3 * M, .05 * M, .01 * M), 0x6b4a32, .55 * M, .3 * M, .4 * M],
    [box(1.6 * M, .12 * M, 1.3 * M, .03 * M), 0x55595c, 0, 1.6 * M, 0, .0, 0, 0], [box(1.2 * M, .25 * M, .9 * M, .05 * M), 0x55595c, 0, 1.72 * M],
    [cyl(.17 * M, .2 * M, .55 * M, 7), 0xb7b2a6, 0, .3 * M], [new THREE.IcosahedronGeometry(.15 * M, 1).translate(0, .15 * M, 0), 0xb7b2a6, 0, .85 * M], [cyl(.21 * M, .23 * M, .16 * M, 7), 0xa04a40, 0, .62 * M]]),
  // a grave: a stone on a two-step base
  grave: () => piece([[box(.9 * M, .25 * M, .9 * M), 0x8f8e88], [box(.6 * M, .2 * M, .6 * M), 0x9a9993, 0, .25 * M], [box(.32 * M, 1.1 * M, .32 * M, .03 * M), 0x7b7d7c, 0, .45 * M]]),
  // ビニールハウス: white hoops and film over a long bed, unit length along z (scaled), 5.4 m wide
  greenhouse: () => { const arch = new THREE.CylinderGeometry(2.7 * M, 2.7 * M, 1, 12, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(0, .6 * M, 0);
    arch.scale(1, .95, 1); return piece([[arch, 0xe9efe9], [box(5.6 * M, .25 * M, 1, .02 * M), 0xb9b4a6, 0, 0]]); },
  // バス停: a round sign on a pole, a bench
  busstop: () => piece([[cyl(.05 * M, .05 * M, 2.4 * M, 6), 0xd9d9d4], [cyl(.32 * M, .32 * M, .06 * M, 14), 0xa04a40, 0, 2.5 * M, 0, Math.PI / 2], [cyl(.26 * M, .26 * M, .07 * M, 14), 0xf4f2ea, 0, 2.5 * M, 0, Math.PI / 2],
    [box(.5 * M, .5 * M, .35 * M), 0x8a8f94, 0, 0, -.1 * M], [box(1.6 * M, .08 * M, .4 * M, .02 * M), 0x8b6a45, 1.2 * M, .42 * M, -.2 * M], [box(1.5 * M, .42 * M, .3 * M, .02 * M), 0x6a6d70, 1.2 * M, 0, -.2 * M]]),
  // 自動販売機
  // (an off-white cabinet with a dull red band at the top: a red box reads as a red dot from above and outweighs a house)
  vending: () => piece([[box(1 * M, 1.8 * M, .75 * M, .05 * M), 0xc9c6bc], [box(1.02 * M, .22 * M, .77 * M, .02 * M), 0x9a5148, 0, 1.56 * M], [box(.8 * M, .6 * M, .02 * M, .01 * M), 0xdcdedb, 0, 1.0 * M, .38 * M], [box(.8 * M, .15 * M, .02 * M, .01 * M), 0x3a3d3e, 0, .3 * M, .38 * M]]),
  // a concrete channel, unit length along z: two low walls, dark water between
  channel: () => { const C = P.channel; return piece([[new THREE.BoxGeometry(2 * C.half - 2 * C.wall, .0008, 1).translate(0, .0004, 0), 0x4f6266],
    [new THREE.BoxGeometry(C.wall, C.high, 1).translate(-C.half + C.wall / 2, C.high / 2 - .001, 0), 0xb4b1a8], [new THREE.BoxGeometry(C.wall, C.high, 1).translate(C.half - C.wall / 2, C.high / 2 - .001, 0), 0xb4b1a8]]); },
  // the slab over it at a way in
  slab: () => piece([[box(2 * P.channel.half + .003, .0012, .011, .0004), 0xc3bfb3, 0, P.channel.high - .001]]),
  // 側溝の蓋: four concrete lids over the gutter at a lane's edge, each a shade of its own, a hand slot at either end
  // of each; unit = 2 m along z. And the same with a steel grating in place of one lid
  lids: () => piece([...[0, 1, 2, 3].flatMap(i => [[slabBox(.46 * M, .0012, .485 * M), [0x9f9c92, 0x96938a, 0xa8a59b, 0x9a978d][i], 0, 0, (i - 1.5) * .5 * M],
    [slabBox(.1 * M, .0003, .03 * M), 0x3a3d3c, 0, .00115, (i - 1.5) * .5 * M + .235 * M]]), ...[-1, 1].map(s => [slabBox(.06 * M, .0011, 2 * M), 0x8f8c83, s * .27 * M, 0, 0])]),
  grate: () => piece([...[0, 1, 3].map(i => [slabBox(.46 * M, .0012, .485 * M), [0x9a978d, 0xa3a096, 0, 0x96938a][i], 0, 0, (i - 1.5) * .5 * M]), [slabBox(.46 * M, .0009, .485 * M), 0x2c2f2f, 0, 0, .25 * M],
    ...[-3, -2, -1, 0, 1, 2, 3].map(k => [slabBox(.02 * M, .0012, .47 * M), 0x7a7d7c, k * .06 * M, 0, .25 * M]), ...[-1, 1].map(s => [slabBox(.06 * M, .0011, 2 * M), 0x8f8c83, s * .27 * M, 0, 0])]),
  // スノーポール: a red and white pole that still marks the road's edge under a metre of snow, a yellow cap
  snowpole: () => piece([...[0, 1, 2, 3, 4, 5].map(k => [cyl(.045 * M, .045 * M, .4 * M, 6), k % 2 ? 0xdcdad2 : 0xa04a40, 0, k * .4 * M]), [cyl(.065 * M, .065 * M, .08 * M, 6), 0xb89a50, 0, 2.4 * M]]),
  // 止まれ: the red triangle on its pole, white rim, a white bar where the word is; facing +z
  stop: () => { const tri = (r, d) => new THREE.CylinderGeometry(r, r, d, 3).rotateX(Math.PI / 2).rotateZ(Math.PI);
    return piece([[cyl(.035 * M, .035 * M, 2.5 * M, 6), 0xc8cac6], [tri(.5 * M, .03 * M), 0xf1efe8, 0, 2.2 * M, .04 * M], [tri(.43 * M, .03 * M), 0xa04a40, 0, 2.2 * M, .05 * M],
      [box(.36 * M, .09 * M, .012 * M, .002 * M), 0xf1efe8, 0, 2.2 * M, .07 * M]]); },
  // 止まれ painted on the lane, read coming toward +z (the characters stand along the way: 止 first)
  stopmark: () => new THREE.PlaneGeometry(1.0 * M, 3.6 * M).rotateX(-Math.PI / 2).rotateY(Math.PI),
  // a loose stone (its tone is the instance's), a 消雪パイプ nozzle, a manhole cover, a kerb stone .6 m long along z
  pebble: () => { const g = new THREE.IcosahedronGeometry(.5, 0), p = g.attributes.position, key = new Map(), r = rngFor('village-pebble');
    for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 100)).join(','); if (!key.has(k)) key.set(k, .8 + .4 * r()); const f = key.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f + .3, p.getZ(i) * f); }
    return piece([[g, 0xffffff]]); },
  nozzle: () => piece([[cyl(.085 * M, .1 * M, .0009, 8), 0x6a4a36], [cyl(.035 * M, .035 * M, .001, 6), 0x2c2622]]),
  manhole: () => piece([[cyl(.34 * M, .36 * M, .0008, 14), 0x5c5853], [cyl(.28 * M, .28 * M, .00095, 14), 0x47443f], [slabBox(.3 * M, .001, .03 * M), 0x5c5853], [slabBox(.03 * M, .001, .3 * M), 0x5c5853]]),
  kerb: () => piece([[box(.15 * M, .16 * M, .58 * M, .02 * M), 0xb5b2a8]]),
  // guardrail: a white corrugated rail on posts, one .045 length (a span of the road walked below)
  rail: () => piece([[box(.06 * M, .38 * M, .045, .01 * M), 0xeeeeea, .04 * M, .55 * M], ...[-.0225 + .0075, 0, .0225 - .0075].map(z => [cyl(.07 * M, .07 * M, .95 * M, 6), 0xd9d9d4, 0, 0, z])]),
};
const LARGE = new Set(['pole', 'channel', 'slab', 'lids', 'grate', 'rail', 'greenhouse', 'pine', 'lantern', 'rock', 'stepstone', 'ropes']);
// a part made in metres, as these pieces are (M a metre)
function metres(g) { g.scale(M, M, M); g.computeBoundingSphere(); return g; }
// which pieces have a plain form for the middle distance (the rest have none: under a pixel there, or flat)
const MID = { pole: 'poleMid', lantern: 'lanternMid', rock: 'rockMid', pine: 'pineMid', ropes: 'ropesMid' };
// which take snow on what faces up in winter (village-bits.js snowed)
const SNOWS = new Set(['lantern', 'lanternMid', 'rock', 'rockMid', 'stepstone', 'pine', 'pineMid']);
const GEOMETRY = {}; const geometryOf = (k, snow = false) => snow && SNOWS.has(k) ? GEOMETRY[k + ':snow'] ||= snowed(geometryOf(k), LOOK) : GEOMETRY[k] ||= PIECES[k]?.() ?? ownGeometry(k);
// 'pole@k': the art lab's pole, variant k, in map units (its own geometry is shared, in metres)
function ownGeometry(form) { const [kind, v] = form.split('@'), part = kind === 'pole' && ownPole(v);
  if (!part) throw Error('no piece ' + form); const g = part.geometry.clone(); g.scale(M, M, M); g.computeBoundingSphere(); return g; }
// only in a season: the snow ropes in winter
const SEASONAL = { ropes: 'winter' };
let winterNow = false;
const MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0 });
// the road's paint: the word worn by the tyres that cross it (after app/pilots/piecewise/road.js)
let paintMaterial = null;
function roadPaint() {
  if (paintMaterial) return paintMaterial;
  const r = rngFor('village-road-paint'), cv = document.createElement('canvas'); cv.width = 256; cv.height = 1024; const ctx = cv.getContext('2d'), W = 256, H = 1024;
  ctx.fillStyle = '#e4e2d8'; ctx.font = '900 232px "Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP","Noto Sans JP","PingFang SC",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ['れ', 'ま', '止'].forEach((ch, i) => { ctx.save(); ctx.translate(128, 172 + i * 340); ctx.scale(1, 1.36); ctx.fillText(ch, 0, 0); ctx.restore(); });
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < W * H / 9; i++) { const x = r() < .55 ? W / 2 + (r() < .5 ? -1 : 1) * W * .3 + (r() * 2 - 1) * W * .13 : r() * W; ctx.globalAlpha = .35 + .5 * r(); ctx.fillRect(x, r() * H, .6 + 1.6 * r(), .8 + 4 * r()); }
  for (let i = 0; i < 60; i++) { ctx.globalAlpha = .7; ctx.beginPath(); const x = r() * W, y = r() * H; for (let k = 0; k < 7; k++) ctx.ellipse(x + (r() * 2 - 1) * 9, y + (r() * 2 - 1) * 16, 1.5 + 4.5 * r(), 1.5 + 7.5 * r(), r() * 3, 0, 7); ctx.fill(); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return paintMaterial = new THREE.MeshStandardMaterial({ map, alphaTest: .3, roughness: .8, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
}
const WIRE = new THREE.LineBasicMaterial({ color: 0x2a2d2f, transparent: true, opacity: 1, depthWrite: false });

// ---------- the loose things of a road: laid only when a square is shown ----------
// Every lane, village road and farm track is noted by the square its piece lies in; what lies on it (stones, weeds,
// nozzles, covers) is scattered when that square comes into view and dropped with it, so the whole map never holds them.
const segs = new Map(), PEBBLE = [0x9a958a, 0x8b867c, 0xa9a294, 0x7d7870, 0xb0a48e, 0x8e8474].map(h => new THREE.Color(h));
const note = (x, z, seg) => { const k = cellKey(x, z); (segs.get(k) || segs.set(k, []).get(k)).push(seg); };
// (near-ground.js hands on fields.js's farm tracks as they are laid)
export function noteTrack(quad, kind, heightAt) { if (kind === 'track') note((quad[0][0] + quad[2][0]) / 2, (quad[0][1] + quad[2][1]) / 2, { t: 'track', quad, heightAt }); }
const LANE_LIFT = .0035; // (roads.js addLanes: a lane's sheet lies this far over the highest ground under it)
function roadBits(key, list) {
  const r = rngFor('road-bits', key), out = { pebble: [], nozzle: [], manhole: [], tuft: [] };
  const stone = (x, y, z, k = 1) => { const s = (.07 + .15 * r() * r()) * M * k; out.pebble.push({ x, y, z, turn: r() * 6.3, s: [s * (.8 + .5 * r()), s * (.5 + .3 * r()), s], c: PEBBLE[Math.floor(r() * PEBBLE.length)], tone: .85 + .3 * r() }); };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (const g of list) {
    if (g.t === 'track') { // stones in the ruts and along the track's sides, few on the grass down its middle
      const q = g.quad, la = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), lb = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]), along = la >= lb, n = Math.round(la * lb / (M * M) * 1.6);
      for (let k = 0; k < n; k++) { const u = r(), w = r(), v = w < .5 ? .08 + .28 * r() : .64 + .28 * r(), [x, z] = along ? mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v) : mix(mix(q[0], q[1], v), mix(q[3], q[2], v), u); stone(x, g.heightAt(x, z) + .0001, z); }
      continue;
    }
    const dx = g.bx - g.ax, dz = g.bz - g.az, l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l, nx = -tz, nz = tx, lm = l / M, h = g.half;
    const top = (x, z) => g.t === 'lane' ? SURF + Math.max(heightAtXZ(x, z), heightAtXZ(x + nx * h, z + nz * h), heightAtXZ(x - nx * h, z - nz * h)) + LANE_LIFT : g.ya + (g.yb - g.ya) * Math.max(0, Math.min(1, ((x - g.ax) * tx + (z - g.az) * tz) / l));
    if (g.t === 'lane') for (const side of [-1, 1]) {
      // grit and stones where the sheet of asphalt breaks off, weeds at its foot
      for (let k = 0, n = Math.round(lm * 11); k < n; k++) { const u = r() * l, a = .9 + .45 * r() * r() + .08 * r(), cx = g.ax + tx * u, cz = g.az + tz * u, x = cx + nx * side * h * a, z = cz + nz * side * h * a, t = top(cx, cz);
        stone(x, a <= 1 ? t - .0009 * a * a + .0001 : Math.max(ground(x, z) + .0003, t - .0009 - (t - .0009 - ground(x, z) - .0004) * Math.min(1, (a - 1) / .32)), z, a < 1 ? .6 : 1); }
      for (let k = 0, n = Math.round(lm * 9); k < n; k++) { const u = r() * l, a = 1.08 + .34 * r(), x = g.ax + tx * u + nx * side * h * a, z = g.az + tz * u + nz * side * h * a;
        out.tuft.push({ x, z, y: ground(x, z) - .0003, s: .7 + .6 * r(), tall: .8 + .8 * r() * r(), turn: r() * 6.283, lot: r(), tone: .85 + .25 * r(), warm: .97 + .1 * r() }); }
    }
    if (g.t === 'road' && !Number.isFinite(g.ya + g.yb)) continue;
    // the pipe's nozzles down the middle, one every metre and a half; a manhole cover now and then
    const every = 1.5 * M; for (let s0 = Math.ceil(g.s / every) * every; s0 < g.s + l; s0 += every) { const u = s0 - g.s, x = g.ax + tx * u, z = g.az + tz * u; out.nozzle.push({ x, y: top(x, z) + .0001, z, turn: 0, s: g.t === 'lane' ? [.8, .6, .8] : [.7, .4, .7] }); }
    if (r() < lm / 45) { const u = r() * l, o = (r() < .5 ? -1 : 1) * h * (.3 + .25 * r()), cx = g.ax + tx * u, cz = g.az + tz * u; out.manhole.push({ x: cx + nx * o, y: top(cx, cz) - (g.t === 'lane' ? .0009 * (o / h) * (o / h) : .0004) + .0001, z: cz + nz * o, turn: r() * 6.3, s: [1, 1, 1] }); }
  }
  return out;
}

// ---------- where they stand ----------
const items = new Map(), wires = new Map(); // cell → props / wire bundles keyed by the two pole cells
const counts = {};
const cellKey = (x, z) => Math.floor(x / P.cell) + ',' + Math.floor(z / P.cell);
// The poles and the front gardens stand in every village of the map (B3, 12-09: 「铺满全图」); the rest of the street
// furniture only in the close-up scenes, as before (near-scenes.js: the shader's NEAR_SCENE, the squares' ruralWeight)
const EVERYWHERE = new Set(['pole', 'lantern', 'rock', 'stepstone', 'pine', 'ropes']), everywhere = new Set();
function put(kind, x, z, turn = 0, s = [1, 1, 1], y = ground(x, z)) {
  if (!EVERYWHERE.has(kind)) return false; // retired street-only props are not laid on the map
  if (spotPropBlocked(x,z,(kind==='pole'?.013:.030)*Math.max(s[0],s[2]),kind)) return false;
  const k = cellKey(x, z), it = { kind, x, y, z, turn, s }; if (EVERYWHERE.has(kind)) everywhere.add(k); (items.get(k) || items.set(k, []).get(k)).push(it); counts[kind] = (counts[kind] || 0) + 1;
  return it;
}
// The wires from pole a to pole b: one sagging line from each socket of a to the same socket of b. Kept as the two poles
// and drawn when the square is built (wireLines), so they hang from the pole that is shown, the art lab's or the rewrite.
// Whether a span may be hung is asked here, between the rewrite's two insulators, the same for either pole.
function wire(a, b, sag, ends, n = 8) {
  const ca = Math.cos(a.turn), sa = Math.sin(a.turn), cb = Math.cos(b.turn), sb = Math.sin(b.turn);
  const hung = [-.6, .6].map(o => !spotSpanBlocked(a.x + o * M * ca, a.z - o * M * sa, b.x + o * M * cb, b.z - o * M * sb, '电线'));
  if (!hung.some(Boolean)) return;
  const k=cellKey((a.x+b.x)/2,(a.z+b.z)/2), code=ends.join('|');
  const bundles=wires.get(k)||wires.set(k,new Map()).get(k); everywhere.add(k);
  const {spans}=bundles.get(code)||bundles.set(code,{ends,spans:[]}).get(code);
  spans.push({ a, b, sag, n, hung }); counts.wire = (counts.wire || 0) + hung.filter(Boolean).length;
}
function wireLines(spans) {
  const list = [], end = (p, o) => { const c = Math.cos(p.turn), s = Math.sin(p.turn); return [p.x + (o[0] * c + o[2] * s) * M, p.y + o[1] * M, p.z + (o[2] * c - o[0] * s) * M]; };
  for (const { a, b, sag, n, hung } of spans) { const sa = poleSockets(a.v), sb = poleSockets(b.v);
    for (let w = 0; w < Math.min(sa.length, sb.length); w++) { if (hung[w] === false) continue; const A = end(a, sa[w]), B = end(b, sb[w]), p = t => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - sag * 4 * t * (1 - t), A[2] + (B[2] - A[2]) * t];
      for (let i = 0; i < n; i++) list.push(...p(i / n), ...p((i + 1) / n)); } }
  return list;
}
// a street's line, as points with arc length (lanes from the plan, roads from the plan's roads)
function line(points) { let s = 0; return points.map((p, i) => { if (i) s += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z); return { x: p.x, z: p.z, s }; }); }
function along(L, x, z) { // nearest point on the line: its arc length, the point, the tangent
  let best = null;
  for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2));
    const px = a.x + ex * t, pz = a.z + ez * t, d = Math.hypot(x - px, z - pz); if (!best || d < best.d) { const l = Math.sqrt(l2); best = { d, s: a.s + l * t, x: px, z: pz, tx: ex / l, tz: ez / l }; } }
  return best;
}
const plotHas = (p, x, z, pad) => { const [a, b, c, d] = p.poly; const inside = q => [[a, b], [b, c], [c, d], [d, a]].every(([u, v]) => (v[0] - u[0]) * (q[1] - u[1]) - (v[1] - u[1]) * (q[0] - u[0]) <= pad);
  return inside([x, z]) || [[x + pad, z], [x - pad, z], [x, z + pad], [x, z - pad]].some(inside); };
// Which plots could hold a point: a grid of their outlines (asked thousands of times against thousands of plots, the plain
// scan was seconds of start-up). The test above lets a point through up to pad / (edge length) past an edge, plus the
// pad itself, so each plot is filed under its outline widened by that for the largest pad asked (PAD_MAX); a plot with a
// vanishing edge, or a larger pad, falls back to the plain scan. Same answers as the scan, only fewer plots asked.
const PLOT_CELL = .05, PAD_MAX = .006, plotGrids = new WeakMap();
function plotGrid(plots) {
  let g = plotGrids.get(plots); if (g && g.n === plots.length) return g;
  g = { n: plots.length, cells: new Map(), always: [] };
  for (const p of plots) {
    const q = p.poly; let edge = Infinity, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < 4; i++) { const u = q[i], v = q[(i + 1) % 4]; edge = Math.min(edge, Math.hypot(v[0] - u[0], v[1] - u[1])); x0 = Math.min(x0, u[0]); x1 = Math.max(x1, u[0]); z0 = Math.min(z0, u[1]); z1 = Math.max(z1, u[1]); }
    if (!(edge > 1e-4)) { g.always.push(p); continue; }
    // At a rotated rectangular corner the two perpendicular edge allowances add along a map axis.
    const m = Math.SQRT2 * PAD_MAX / edge + PAD_MAX + 1e-6;
    for (let j = Math.floor((z0 - m) / PLOT_CELL); j <= Math.floor((z1 + m) / PLOT_CELL); j++)
      for (let i = Math.floor((x0 - m) / PLOT_CELL); i <= Math.floor((x1 + m) / PLOT_CELL); i++) { const k = i + ',' + j; (g.cells.get(k) || g.cells.set(k, []).get(k)).push(p); }
  }
  plotGrids.set(plots, g); return g;
}
const plotFree = (plots, x, z, pad = 0) => {
  if (pad > PAD_MAX) return !plots.some(p => plotHas(p, x, z, pad));
  const g = plotGrid(plots), near = g.cells.get(Math.floor(x / PLOT_CELL) + ',' + Math.floor(z / PLOT_CELL)) || [];
  return !near.some(p => plotHas(p, x, z, pad)) && !g.always.some(p => plotHas(p, x, z, pad)); };

export function buildVillageProps(plan) {
  if (!plan.plots.length) return 0;
  const byStreet = new Map(); plan.plots.forEach(p => { if (p.street) (byStreet.get(p.street) || byStreet.set(p.street, []).get(p.street)).push(p); });
  const lines = new Map(); plan.lanes.forEach(l => lines.set(l.id, { L: line(l.points), half: l.half, lane: l }));
  (plan.roads || []).forEach(r => lines.set('road:' + r.id, { L: line(r.points), half: r.halfWidth, road: r }));
  for (const l of plan.lanes) { if (l.approach) continue; const L = lines.get(l.id).L; for (let i = 1; i < L.length; i++) note((L[i - 1].x + L[i].x) / 2, (L[i - 1].z + L[i].z) / 2, { t: 'lane', ax: L[i - 1].x, az: L[i - 1].z, bx: L[i].x, bz: L[i].z, s: L[i - 1].s, half: l.half }); }
  for (const road of plan.roads || []) { const L = lines.get('road:' + road.id).L, R = road.points; for (let i = 1; i < L.length; i++) note((L[i - 1].x + L[i].x) / 2, (L[i - 1].z + L[i].z) / 2,
    { t: 'road', ax: L[i - 1].x, az: L[i - 1].z, bx: L[i].x, bz: L[i].z, s: L[i - 1].s, half: R[i].halfWidth ?? road.halfWidth, ya: R[i - 1].y, yb: R[i].y }); }
  const poles = new Map(); // street → [{ x, z, top }]
  for (const [street, plots] of byStreet) {
    const st = lines.get(street); if (!st || st.L.length < 2) continue;
    const r = rngFor('village-poles', street);
    // the poles stand on the side with more plots, at the plot boundaries by the street's edge, about every second plot
    const sideOf = p => { const q = along(st.L, p.frontage[0][0], p.frontage[0][1]); return Math.sign((p.frontage[0][0] - q.x) * -q.tz + (p.frontage[0][1] - q.z) * q.tx) || 1; };
    const sides = plots.map(sideOf), side = sides.filter(v => v > 0).length >= sides.length / 2 ? 1 : -1;
    const corners = plots.filter((p, i) => sides[i] === side).flatMap(p => p.frontage).map(([x, z]) => ({ x, z, q: along(st.L, x, z) })).sort((a, b) => a.q.s - b.q.s);
    const list = []; let last = -1;
    for (const c of corners) {
      if (last >= 0 && c.q.s - last < P.pole.every * (.85 + .3 * r())) continue;
      // (on the street's very edge: the plots run up to it)
      const off = st.half - .0012, x = c.q.x - c.q.tz * side * off, z = c.q.z + c.q.tx * side * off;
      if (!plotFree(plan.plots, x, z)) continue;
      const turn = Math.atan2(c.q.tx, c.q.tz); // (no transformer: DESIGN.md 裁决 12-03 「电线一两条，不要变压器」)
      const it = put('pole', x, z, turn); if (!it) continue;
      it.v = rngFor('village-pole-variant', x.toFixed(5), z.toFixed(5))() < .5 ? 0 : 1; // (the art lab's pole: which variant; its own lot, so the rest is laid as before)
      last = c.q.s;
      list.push({ x, z, y: ground(x, z), turn, s: c.q.s, v: it.v });
    }
    poles.set(street, list);
    // the wires from pole to pole: two, sagging about 1.5 % of the span (DESIGN-PARTS.md 「六」: one or two, 1–2 %),
    // from the crossarm's two insulators; no service drops (not a sky full of wires)
    for (let i = 1; i < list.length; i++) { const a = list[i - 1], b = list[i]; if (b.s - a.s > P.pole.span) continue;
      wire(a, b, Math.hypot(b.x - a.x, b.z - a.z) * .015, [cellKey(a.x,a.z),cellKey(b.x,b.z)], 10);
    }
  }
  // the channel along one side of each lane, and a slab at each plot's way in over it; a mirror at the lane's mouth;
  // a jizo now and then at the other corner; a graveyard and greenhouses at some lanes' far ends
  for (const lane of plan.lanes) {
    const st = lines.get(lane.id), L = st.L, r = rngFor('village-lane-props', lane.id); if (L.length < 3) continue;
    const plots = byStreet.get(lane.id) || [], polesHere = poles.get(lane.id) || [];
    const poleSide = polesHere.length ? Math.sign((polesHere[0].x - along(L, polesHere[0].x, polesHere[0].z).x) * -along(L, polesHere[0].x, polesHere[0].z).tz + (polesHere[0].z - along(L, polesHere[0].x, polesHere[0].z).z) * along(L, polesHere[0].x, polesHere[0].z).tx) || 1 : 1;
    if (lane.approach) continue; // (a sight's approach: none of a lane's furniture)
    const side = -poleSide, off = st.half + P.channel.half + .0015, total = L.at(-1).s;
    for (let s = .03; s < total - .02; s += .02) {
      const q = along(L, ...pointAt(L, s)), x = q.x - q.tz * side * off, z = q.z + q.tx * side * off;
      if (inField(x, z)) continue;
      put('channel', x, z, Math.atan2(q.tx, q.tz), [1, 1, .0205]);
    }
    for (const p of plots) { const [a, b] = p.frontage, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, q = along(L, mx, mz);
      if (Math.sign((mx - q.x) * -q.tz + (mz - q.z) * q.tx) !== side || q.s < .03 || q.s > total - .02) continue;
      const x = q.x - q.tz * side * off, z = q.z + q.tx * side * off; put('slab', x, z, Math.atan2(q.tx, q.tz)); }
    // the gutter under its lids along the poles' edge of the lane (the channel runs along the other), just inside the edge
    const lidOff = st.half - .32 * M, lift = .0027;
    for (let s = .034; s < total - .02; s += 2 * M) { const q = along(L, ...pointAt(L, s)), x = q.x - q.tz * poleSide * lidOff, z = q.z + q.tx * poleSide * lidOff;
      put(r() < .12 ? 'grate' : 'lids', x, z, Math.atan2(q.tx, q.tz), [1, 1, 1], ground(q.x, q.z) + lift); }
    // 止まれ where the lane comes out on its road: the word on the asphalt, the sign on the side the mirror is not
    if (lane.from && total > .14) for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) { const q = along(L, ...pointAt(L, .027 + k * .6 * M)), x = q.x - q.tz * sd * (st.half + .1 * M), z = q.z + q.tx * sd * (st.half + .1 * M);
      if (plotFree(plan.plots, x, z)) put('kerb', x, z, Math.atan2(q.tx, q.tz)); } // 縁石 round the mouth
    if (lane.from && total > .14) { const q = along(L, ...pointAt(L, .062)), turn = Math.atan2(-q.tx, -q.tz);
      put('stopmark', q.x + q.tz * poleSide * .18 * M, q.z - q.tx * poleSide * .18 * M, turn, [1, 1, 1], ground(q.x, q.z) + .0037); // (clear of the lids)
      const sx = L[0].x + q.tx * .036 + q.tz * poleSide * (st.half + .004), sz = L[0].z + q.tz * .036 - q.tx * poleSide * (st.half + .004);
      if (lane.from.startsWith('road:') && plotFree(plan.plots, sx, sz)) put('stop', sx, sz, Math.atan2(q.tx, q.tz)); } // (the sign only where it gives way to a road)
    if (lane.from && !lane.approach) { const a = L[0], b = L[Math.min(L.length - 1, 3)], tx = (b.x - a.x) / (Math.hypot(b.x - a.x, b.z - a.z) || 1), tz = (b.z - a.z) / (Math.hypot(b.x - a.x, b.z - a.z) || 1);
      const ms = poleSide, mx = a.x + tx * .022 - tz * ms * (st.half + .006), mz = a.z + tz * .022 + tx * ms * (st.half + .006);
      // (a mirror where a corner is blind, not at every mouth: half of those onto a road, a quarter of the rest)
      if (rngFor('village-mirror', lane.id)() < (lane.from.startsWith('road:') ? .5 : .25) && plotFree(plan.plots, mx, mz)) put('mirror', mx, mz, Math.atan2(-tx, -tz) + ms * .6);
      const jx = a.x + tx * .03 + tz * ms * (st.half + .012), jz = a.z + tz * .03 - tx * ms * (st.half + .012);
      if (lane.depth === 0 && r() < .45 && plotFree(plan.plots, jx, jz, .006)) put('jizo', jx, jz, Math.atan2(-tz * -ms, tx * -ms)); }
    if (!lane.joined && lane.depth === 0) {
      const e = L.at(-1), d = L.at(-2), tx = (e.x - d.x) / (Math.hypot(e.x - d.x, e.z - d.z) || 1), tz = (e.z - d.z) / (Math.hypot(e.x - d.x, e.z - d.z) || 1);
      if (r() < .4) graveyard(plan, e.x + tx * .035, e.z + tz * .035, Math.atan2(tx, tz), r);
      if (r() < .6) for (const sd of [1, -1]) { const gx = e.x + tx * .06 + tz * sd * .05, gz = e.z + tz * .06 - tx * sd * .05; greenhouses(plan, gx, gz, Math.atan2(tx, tz), r); }
    }
  }
  // the village roads: a guardrail only where it guards something — the edge of an embankment standing over the ground
  // beside it, the outside of a sharp bend (a bridge has its own parapet, road-geometry.js); a bus stop
  for (const road of plan.roads || []) {
    const st = lines.get('road:' + road.id), L = st.L, plots = byStreet.get('road:' + road.id) || [], R = road.points; if (L.length < 2) continue;
    const r = rngFor('village-road-props', road.id); let lastRail = -1;
    for (let i = 1; i < R.length - 1; i++) {
      const a = R[i - 1], p = R[i], b = R[i + 1], q = L[i], tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz) || 1;
      // how sharply it turns over about .05 either way (one over the bend's radius; ix, iz toward its inside)
      let j0 = i, j1 = i; while (j0 > 0 && L[i].s - L[j0].s < .05) j0--; while (j1 < R.length - 1 && L[j1].s - L[i].s < .05) j1++;
      const A = R[j0], B = R[j1], l1 = Math.hypot(p.x - A.x, p.z - A.z) || 1, l2 = Math.hypot(B.x - p.x, B.z - p.z) || 1, ix = (B.x - p.x) / l2 - (p.x - A.x) / l1, iz = (B.z - p.z) / l2 - (p.z - A.z) / l1;
      const bend = Math.hypot(ix, iz) / ((l1 + l2) / 2);
      for (const sd of [1, -1]) {
        const x = p.x - tz / tl * sd * (st.half + .005), z = p.z + tx / tl * sd * (st.half + .005), drop = Number.isFinite(p.y) ? p.y - ground(x - tz / tl * sd * .02, z + tx / tl * sd * .02) : 0;
        const why = p.bridge ? null : drop > .045 ? 'bank' : bend > 11 && l1 > .03 && l2 > .03 && (-tz * sd * ix + tx * sd * iz) < 0 ? 'bend' : null, hazard = !!why; // (the bend's outside)
        if (!hazard || !plotFree(plan.plots, x, z, .006) || q.s - lastRail < .04 && lastRail >= 0 && q.s - lastRail > .001) continue;
        put('rail', x, z, Math.atan2(tx, tz) + (sd > 0 ? Math.PI : 0)); lastRail = q.s;
      }
    }
    // snow poles along it through the village, one side then the other
    for (let s = .06, k = 0; s < L.at(-1).s - .05; s += .13, k++) { const q = along(L, ...pointAt(L, s)), sd = k % 2 ? 1 : -1, x = q.x - q.tz * sd * (st.half + .0035), z = q.z + q.tx * sd * (st.half + .0035);
      if (!byStreet.has('road:' + road.id) || inField(x, z) || !plotFree(plan.plots, x, z, .002)) continue;
      if (plan.houses.some(h => Math.abs(h.x - x) < .18 && Math.abs(h.z - z) < .18)) put('snowpole', x, z, r() * 6.3, [1, .92 + .16 * r(), 1]); }
    if (plots.length >= 6 && r() < .7) { const p = plots[Math.floor(plots.length / 2)], [a, b] = p.frontage, q = along(L, a[0], a[1]), sd = Math.sign((a[0] - q.x) * -q.tz + (a[1] - q.z) * q.tx) || 1;
      put('busstop', q.x - q.tz * sd * (st.half + .006), q.z + q.tx * sd * (st.half + .006), Math.atan2(-q.tz * -sd, q.tx * -sd) + Math.PI); }
  }
  // channels between the paddies too: along one long side of each block of paddies at a village's edge, at the foot of
  // its farm track (fields.js PARCELS: the block's corners; its track runs round it)
  const near = new Set(plan.houses.map(h => Math.floor(h.x / .4) + ',' + Math.floor(h.z / .4)));
  for (const p of PARCELS) {
    if (!near.has(Math.floor(p.x / .4) + ',' + Math.floor(p.z / .4))) continue;
    const [a, b] = p.turn ? [p.q[0], p.q[1]] : [p.q[0], p.q[3]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .05) continue;
    const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, cx = p.x - a[0], cz = p.z - a[1], inward = Math.sign(-tz * cx + tx * cz) || 1;
    for (let s0 = .015; s0 < l - .015; s0 += .02) { const x = a[0] + tx * s0 + -tz * inward * .004, z = a[1] + tz * s0 + tx * inward * .004; put('channel', x, z, Math.atan2(tx, tz), [.8, 1, .0205], p.top ? p.top(x, z) - .0009 : ground(x, z) + .0045); } // (b5: sunk .0009 into the track's top, fields.js PARCELS top)
  }
  // a vending machine or two to a village: at the street front of a town house, a shop's on a through road first,
  // none within .5 (some 70 m) of another; its back against the house front, facing the street
  const vend = [], vendKey = p => rngFor('vending', p.poly[0][0].toFixed(4))();
  for (const p of plan.plots.filter(p => p.fabric === 'town').sort((a, b) => (b.street?.startsWith('road:') - a.street?.startsWith('road:')) || vendKey(a) - vendKey(b))) {
    const h = (p.houses || []).find(h => h.role === 'main'); if (vendKey(p) > .5 || !h || !HOUSE_FOOTPRINTS[h.type]) continue;
    const f = HOUSE_FOOTPRINTS[h.type], k = h.s || 1, fx = Math.sin(h.a), fz = Math.cos(h.a), side = vendKey(p) < .25 ? 1 : -1, w = f.halfWidth * k - .006;
    // (its back to the front wall, just out from under the eave, to one side of the door)
    const x = h.x + fx * (f.halfDepth * k + .0003) + fz * side * w, z = h.z + fz * (f.halfDepth * k + .0003) - fx * side * w;
    if (vend.some(v => Math.hypot(v[0] - x, v[1] - z) < .5)) continue;
    // (only where it does stand at the street: its front within a couple of metres of the street's edge, clear of the
    // neighbours' houses, never in a field)
    const st = lines.get(p.street), q = st && along(st.L, x, z); if (!q || q.d - st.half > .02 || inField(x, z)) continue;
    if (plan.houses.some(o => o !== h && Math.hypot(o.x - x, o.z - z) < .12 && (() => { const g = HOUSE_FOOTPRINTS[o.type], s = o.s || 1, ux = x - o.x, uz = z - o.z;
      return !!g && Math.abs(ux * Math.cos(o.a) - uz * Math.sin(o.a)) < g.halfWidth * s + .004 && Math.abs(ux * Math.sin(o.a) + uz * Math.cos(o.a)) < g.halfDepth * s + .004; })())) continue;
    vend.push([x, z]); put('vending', x, z, h.a); }
  frontGardens(plan);
  console.info('village props:', JSON.stringify(counts));
  return Object.values(counts).reduce((a, b) => a + b, 0);
}
// A front garden 前庭 in one front corner of a hamlet's yard, beside the yard tree the plot already has there
// (house-models.js: the plot of each house type, in its own frame, map units at scale 1, 1 m = .01), so the big gravel
// yard in front of the door stays empty (DESIGN.md 「二」: 大块空院). One lantern at most (DESIGN.md 裁决 12-03 第 2
// 条), a clipped pine, a rock or two, stepping stones from the street side toward the door. On the plot's top.
const PLOT_TOP = .009; // (house-models.js: a plot's top, top + LIFT, above its house's base)
const GARDEN = {
  farm: { pine: [.06, .063], lantern: [.073, .047], rocks: [[.05, .052], [.083, .064]], steps: [[.041, .066], [.023, .043]] },
  home: { pine: [-.063, .063], lantern: [-.04, .059], rocks: [[-.06, .036]], steps: [[-.03, .068], [-.019, .036]] },
  town: { lantern: [.033, .06], rocks: [[.062, .036]], steps: [[.017, .066], [.017, .037]] },
};
function frontGardens(plan) {
  for (const p of plan.plots) {
    const h = (p.houses || []).find(o => o.role === 'main'), g = h && GARDEN[h.type];
    if (!g || p.fabric === 'town' || p.yard === 'back') continue;
    const r = rngFor('front-garden', h.x.toFixed(4), h.z.toFixed(4)); if (r() > (P.garden[h.type] ?? 0)) continue;
    const k = (h.s || 1) * pilotScale(h.x, h.z, 'house'), sc = .01 * k / M, y = SURF + (h.y ?? 0) + PLOT_TOP * k * (h.sy || 1);
    const c = Math.cos(h.a ?? 0), n = Math.sin(h.a ?? 0), at = (u, v) => [h.x + (u * c + v * n) * k, h.z + (v * c - u * n) * k];
    const lay = (kind, [u, v], turn = r() * 6.3, s = 1) => { const [x, z] = at(u + (r() - .5) * .004, v + (r() - .5) * .004); put(kind, x, z, turn, [sc * s, sc * s, sc * s], y); };
    if (g.pine) { const [x, z] = at(...g.pine), turn = r() * 6.3; put('pine', x, z, turn, [sc, sc, sc], y); put('ropes', x, z, turn, [sc, sc, sc], y); } // (ropes: winter only, SEASONAL)
    lay('lantern', g.lantern, (h.a ?? 0) + (r() - .5) * .6);
    for (const q of g.rocks) if (r() < .75) lay('rock', q, r() * 6.3, .8 + .5 * r());
    const [[u0, v0], [u1, v1]] = g.steps, steps = 4 + Math.floor(r() * 3), wob = (r() - .5) * .012;
    for (let i = 0; i < steps; i++) { const t = i / (steps - 1); lay('stepstone', [u0 + (u1 - u0) * t + wob * Math.sin(t * Math.PI), v0 + (v1 - v0) * t]); }
    counts.garden = (counts.garden || 0) + 1;
  }
}
function pointAt(L, s) { for (let i = 1; i < L.length; i++) if (L[i].s >= s) { const a = L[i - 1], b = L[i], t = (s - a.s) / (b.s - a.s || 1); return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t]; } return [L.at(-1).x, L.at(-1).z]; }
const freeGround = (plan, x, z, pad) => !inField(x, z) && plotFree(plan.plots, x, z, pad) && luAt(x, z) !== LU.WATER && luAt(x, z) !== LU.FOREST;
function graveyard(plan, x, z, turn, r) {
  // three short rows of stones on a gravel pad, at the village's edge
  if (![[0, 0], [.02, .02], [-.02, .02], [.02, -.02], [-.02, -.02]].every(([u, v]) => freeGround(plan, x + u, z + v, .004))) return;
  const c = Math.cos(turn), s = Math.sin(turn);
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) { if (r() < .2) continue; const u = i * .0085, v = j * .011; put('grave', x + u * c + v * s, z - u * s + v * c, turn + (r() - .5) * .08, [1, .85 + .3 * r(), 1]); }
  counts.graveyard = (counts.graveyard || 0) + 1;
}
function greenhouses(plan, x, z, turn, r) {
  // one or two on the farmland beside the hamlet, side by side
  const lu = luAt(x, z); if (lu !== LU.FARM && lu !== LU.PADDY) return;
  const n = r() < .5 ? 1 : 2, len = .05 + r() * .03, c = Math.cos(turn), s = Math.sin(turn);
  for (let k = 0; k < n; k++) { const u = k * 6.2 * M, gx = x + u * c, gz = z - u * s;
    if (![[0, 0], [0, len / 2], [0, -len / 2]].every(([a, b]) => freeGround(plan, gx + b * s + a * c, gz + b * c - a * s, .006))) return;
    put('greenhouse', gx, gz, turn, [1, 1, len]); }
}

// ---------- shown square by square round the view, close up ----------
const shown = new Map();
function build(key) {
  const [ci, cj] = key.split(',').map(Number), inScene = ruralWeight((ci + .5) * P.cell, (cj + .5) * P.cell, P.cell * .72) > 0;
  const meshes = [], groups = new Map(), bits = inScene && segs.has(key) ? roadBits(key, segs.get(key)) : null;
  const own = OWN_POLE.on && OWN_POLE.pack, variants = own ? ownPoleVariants() : 0;
  for (const it of items.get(key) || []) if (inScene || EVERYWHERE.has(it.kind)) { const g = own && it.kind === 'pole' && variants ? 'pole@' + (it.v % variants) : it.kind;
    (groups.get(g) || groups.set(g, []).get(g)).push(it); }
  if (bits) for (const kind of ['pebble', 'nozzle', 'manhole']) {
    const list=bits[kind].filter(o=>!spotPropBlocked(o.x,o.z,.008)); if(list.length)groups.set(kind,list);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const [group, list] of groups) { const kind = list[0]?.kind ?? group; for (const form of MID[kind] && group === kind ? [kind, MID[kind]] : [group]) {
    if (SEASONAL[kind] === 'winter' && !winterNow) continue;
    const im = new THREE.InstancedMesh(geometryOf(form, winterNow), kind === 'stopmark' ? roadPaint() : MATERIAL, list.length);
    // (a piece with a plain form: the full one nearer, the plain one farther, never both on one pixel)
    if (MID[kind] && group === kind) { im.userData.lod = form === kind ? 'full' : 'plain'; if (form !== kind) im.userData.fadeInverse = true; } // (the art lab's pole: one form)
    else if (kind === 'stepstone') im.userData.lod = 'full'; // (flat: nothing of it to keep farther off)
    list.forEach((it, i) => im.setMatrixAt(i, m.compose(p.set(it.x, it.y, it.z), q.setFromAxisAngle(up, it.turn), sc.set(...it.s))));
    if (kind === 'pebble') { const c = new THREE.Color(); list.forEach((it, i) => im.setColorAt(i, c.copy(it.c).multiplyScalar(it.tone))); im.instanceColor.needsUpdate = true; }
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = 'village-' + form; im.userData.small = !LARGE.has(kind);
    im.castShadow = !['channel', 'slab', 'lids', 'grate', 'stopmark', 'pebble', 'nozzle', 'manhole', 'stepstone', 'ropesMid'].includes(form); if (kind === 'stopmark') im.renderOrder = 2.08; im.receiveShadow = true; im.userData.shrink = false; im.userData.tier = 'always'; im.userData.nearScene = !EVERYWHERE.has(kind);
    if (group !== kind) { const part = ownPole(group.split('@')[1]); if (part) im.castShadow = part.castShadow; } // (the art lab's part says whether it casts)
    stageTileObjectFade(im,renderer,'village');
    scene.add(im); nameLayer(im, 'houses'); setFade(im, 0); meshes.push(im);
  } }
  if (bits) bits.tuft=bits.tuft.filter(o=>!spotPropBlocked(o.x,o.z,.008));
  if (bits?.tuft.length) { // the weeds, of the close-up ground's own grass (near-models.js: its season, its wind)
    const list = bits.tuft, src = NEAR_TUFTS.verge, g = new THREE.BufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    const delay = new Float32Array(list.length), im = new THREE.InstancedMesh(g, NEAR_MATERIALS.grass, list.length), c = new THREE.Color();
    list.forEach((t, i) => { delay[i] = t.lot * .6; im.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn), sc.set(t.s, t.s * t.tall, t.s))); im.setColorAt(i, c.setRGB(t.tone * t.warm, t.tone, t.tone * (2 - t.warm) * .96)); });
    g.setAttribute('aDelay', new THREE.InstancedBufferAttribute(delay, 1)); im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere();
    im.userData.shrink = false; im.userData.tier = 'always'; im.userData.nearScene = true; im.userData.ownGeometry = true; im.userData.small = true; im.castShadow = false; im.receiveShadow = true; im.name = 'village-weeds';
    scene.add(im); nameLayer(im, 'houses'); setFade(im, 0); meshes.push(im); }
  const lines=[];
  for (const {ends,spans} of wires.get(key)?.values() || []) {
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(wireLines(spans),3)); g.computeBoundingSphere();
    const mesh=new THREE.LineSegments(g,WIRE.clone()); mesh.name='village-wires'; mesh.userData.tier='always'; mesh.visible=false;
    scene.add(mesh); nameLayer(mesh,'houses'); lines.push({ends,mesh});
  }
  const [i, j] = key.split(',').map(Number);
  return { meshes, lines, x: (i + .5) * P.cell, z: (j + .5) * P.cell, k: -1, ks: -1 };
}
function drop(cell) { for (const o of [...cell.meshes, ...cell.lines.map(o=>o.mesh)]) { o.removeFromParent(); if (o.isLineSegments) { o.geometry.dispose(); o.material.dispose(); } else { if (o.userData.ownGeometry) o.geometry.dispose(); o.dispose(); } } }
export function updateVillageProps(dist) {
  if (!items.size && !wires.size && !segs.size) return;
  if (OWN_POLE.on && !OWN_POLE.pack) return; // (the art lab's pole still on its way: no square built with the other pole)
  // the season's things (the snow ropes, snow on the stones) are laid when a square is built: at the turn to or from
  // winter every square is built again, one a frame
  const winter = seasonWeights[3] > .5;
  if (winter !== winterNow) { winterNow = winter; for (const [key, cell] of shown) { drop(cell); shown.delete(key); } }
  const full = 1 - smooth(dist, P.lod[0], P.lod[1]);
  const close = 1 - smooth(dist, NEAR.swap[0], NEAR.swap[1]), small = 1 - smooth(dist, P.small[0], P.small[1]), tx = controls.target.x, tz = controls.target.z;
  if (close > 0) { // one square a frame, the nearest first
    let best = null;
    for (let i = Math.floor((tx - P.reach) / P.cell); i <= Math.floor((tx + P.reach) / P.cell); i++) for (let j = Math.floor((tz - P.reach) / P.cell); j <= Math.floor((tz + P.reach) / P.cell); j++) {
      const key = i + ',' + j; if (shown.has(key) || (!items.has(key) && !wires.has(key) && !segs.has(key))) continue;
      const d = Math.hypot((i + .5) * P.cell - tx, (j + .5) * P.cell - tz); if (d < P.reach + P.cell * .5 && (!best || d < best.d) && (everywhere.has(key) || ruralWeight((i + .5) * P.cell, (j + .5) * P.cell, P.cell * .72))) best = { d, key };
    }
    if (best) shown.set(best.key, build(best.key));
  }
  const ringAt=c=>c ? 1-smooth(Math.hypot(c.x-tx,c.z-tz),P.reach-P.edge,P.reach+P.cell*.5) : 0;
  for (const [key, cell] of shown) {
    const d = Math.hypot(cell.x - tx, cell.z - tz);
    if (d > P.reach + P.cell * 2 || (close <= 0 && d > P.reach + P.cell)) { drop(cell); shown.delete(key); continue; }
    const ring = ringAt(cell), k = close * ring, ks = Math.min(k, small * ring);
    if (k !== cell.k || ks !== cell.ks || full !== cell.full) { cell.k = k; cell.ks = ks; cell.full = full;
      cell.meshes.forEach(m => { const v = m.userData.small ? ks : k; setFade(m, m.userData.lod === 'full' ? v * full : m.userData.lod === 'plain' ? v * (1 - full) : v); }); }
    // A conductor keeps the same lifetime as its two poles, through both shapes. Fade the complete span, not pixels
    // or segments. Its midpoint tile may be nearer than either pole, so it is not the owner of the fade.
    for (const {ends,mesh} of cell.lines) {
      const w=close*Math.min(...ends.map(k=>ringAt(shown.get(k)))); mesh.visible=w>0; mesh.material.opacity=w;
    }
  }
}
export const villagePropsReport = () => ({ counts: { ...counts }, squares: shown.size });
// what is laid within r of (x, z), whether shown or not (for review tools: tools and probes only)
export const villagePropsNear = (x, z, r) => { const out = []; for (const list of items.values()) for (const it of list) if (Math.hypot(it.x - x, it.z - z) < r) out.push({ kind: it.kind, x: +it.x.toFixed(4), z: +it.z.toFixed(4), y: +it.y.toFixed(4) }); return out; };
