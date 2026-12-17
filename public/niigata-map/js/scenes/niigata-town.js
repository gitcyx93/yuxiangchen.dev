import { townLeafNodes } from '../town-material-nodes.js';
import { NativeTownDepthQueries } from './town-webgpu-occlusion.js';
// 古町 – 寺町 – 西大畑 as one scene at true size (1 unit = 1 m), part 2: the scene itself. The plan
// (niigata-town-plan.js) is laid piece by piece with the map's own rules (city-pieces.js: shophouses, arcades, tenant
// buildings, back-lane houses, car parks; saito-villa.js and nishiohata.js: the villa, its garden and its neighbours;
// piece-build.js: the temples' halls) and drawn with the piece-built houses' materials (piece-material.js).
//
// The interface (js/scene-switch.js):
//   NIIGATA_TOWN = { id, anchor: [lon, lat], heading, bounds, build(options) → Promise<{ group, update(t, env), dispose(), blocks }> }
//   group    what is always there, in the scene's own frame (metres; niigata-town-plan.js): the ground, the streets and
//            their furniture, the villa and its garden, every building in its plain form, the town beyond the edge
//   blocks   what comes and goes with the view (scene-switch.js "Blocks"): { wanted(view) → keys, load(key) → { group,
//            setFade(k), dispose() }, onFade(key, k), fade, keep, atOnce }. A block is a square of the town in full:
//            every building piece by piece (shophouses, arcades, tenant buildings; the back streets' houses are the map's
//            own piece-built houses with their yards and the ground at their feet), its trees leaf by leaf, or a patch of
//            grass blade by blade. While a block shows, the plain form of its square does not (onFade).
//   also     env (the scene's own uniforms: uRoofSnow, uSnowLies, uLights), setSeason([spring, summer, autumn, winter]),
//            views (named camera places), heightAt(x, z), info (counts)
//   lifetime options.signal cancels loading/building; dispose() also releases pending blocks and is safe to repeat.
// Grass is the technique study's own (app/pilots/piecewise/grass.js), used as it is. The trees are the asset library's
// (scene-trees.js, flora/tree-grove.js: willows on 西堀通, keyaki on 柾谷小路, the gardens' pines, cherries, persimmons).
import * as THREE from 'three';
import { SceneResources as TownResources, breather } from './scene-resources.js';
export { TownResources };
import { PIECE_KINDS, KIND_NAMES, PieceRecorder, bakeHouse, rng, vary, mix, ROLE } from '../piece-kit.js';
import { buildHouse, layRoof, layRidge, PAL, ROLE_REF } from '../piece-build.js';
import { pieceMaterial, pieceDepthMaterial } from '../piece-material.js';
import { CityRecorder, Signs, NO_SIGNS, LOT_RULES, sub, sash, sheets, metalRoof, pole, wire, signal, postBox, busStop, vending, car, bike } from '../city-pieces.js';
import { buildVilla, POND, pondD, SHRUBS, groundAt as villaGround } from '../saito-villa.js';
import { buildNishiohata } from '../nishiohata.js';
import { pieceTemplate } from '../piece-types.js';
import { yardTemplate } from '../piece-yard.js';
import { groundTemplate } from '../piece-ground.js';
import { makeGrass, buildFlowers } from '../../app/pilots/piecewise/grass.js';
import { TREE_U } from '../../app/pilots/piecewise/trees.js';
import { toStems, freeTrees } from './scene-trees.js';
import { buildAsset, makeContext } from '../assets/index.js';
import { WIND } from '../season-blend.js';
import { ALONE_GAIN, MAP_GAIN } from './standalone-look.js';
import { TOWN_FRAME, townPlan, ROAD } from './niigata-town-plan.js';
import { clusterTownPieces, indexTownPiece, intersectsTownBounds } from './town-geometry.js';
import { TownDepthQueries, townOccluderMatrix, townOccluderOffsets } from './town-occlusion.js';
import { groupGrassCells, packedGrassCells, grassBudget } from './town-grass.js';
import { boundTownTree, splitTreeDrawTiers, treeBatchMayUseNear, treeCardBatches, treeDrawTier } from './town-trees.js';
import { TownTreePool } from './town-tree-pool.js';
import { keepTownPieceInMiddle, lotFull, lotRuns, perspectiveDepth, townSliceRuns } from './town-lot-lod.js';
import { MiddleShell, TownCityRecorder, boardFrontSurface, boardMaterial, middleMaterial, middleMesh, roofCourseSurface, traditionalRoof } from './town-mid-mesh.js';
import { brickSurfaceOn, brickSurfaces } from './town-brick-surface.js';
import { bakeTownBrickRelief } from './town-brick-bake.js';
import { townBuildingDetail } from './town-building-detail.js';

const PI = Math.PI, CHUNK = 120;
const BLOCK = 80, NEAR = 150;   // a block's side (m); blocks whose middle is this near the point in view are laid in full
const TILE = 40, GRASS = 78;    // a patch of grass (the study's own size), and how near the point in view it is laid
// Blade grass is laid only while the camera is within GRASS_SEEN metres of the point in view. Measured 11-18: from 340 m
// nine patches were 14 million triangles, a blade under a pixel wide, and the largest single cost of a frame.
const GRASS_SEEN = 170, GRASS_DENSE = 34;
const townParams = new URLSearchParams(globalThis.location?.search || '');
const GRASS_BATCH = townParams.get('grassbatch') !== 'off', GRASS_THIN = townParams.get('grassthin') === 'on'; // off unless explicitly reviewing the visual tradeoff
const TREE_CULL = townParams.get('townculltrees') !== 'off';
const TREE_CARD_BATCHES = TREE_CULL && townParams.get('treecardbatches') === 'on';
const POOL_TREE_TIERS = TREE_CULL && townParams.get('treetiers') === 'pool';
const CPU_TREE_TIERS = TREE_CULL && (townParams.get('treetiers') === 'cpu' || POOL_TREE_TIERS);
const SOLID_TREE_TIERS = CPU_TREE_TIERS && townParams.get('treedither') === 'blendonly';
const SORT_TREE_DRAWS = CPU_TREE_TIERS && townParams.get('treeorder') === 'front';
const GRASS_CLUSTERS = townParams.get('grassclusters') === 'on';
// Keep both switches independent for A/B and for GPU precision regressions.
const GRASS_REJECT_HASH = townParams.get('grasshash') !== 'off';
const GRASS_SKIP_EMPTY = townParams.get('grassvertex') !== 'off';
const CLUSTER = townParams.get('townclusters') === 'on';
const OCCLUDE = townParams.get('townocclude') === 'on';
const OCCLUDER_BOUNDS = townParams.get('townoccbounds') === 'on';
const PIECES_FULL = 120, PIECES_NONE = 320; // metres from the camera to the point in view
const DATA_URL = new URL('../../data/scenes/niigata-town.json', import.meta.url);

// ---------- rules of this scene (lot frame: x along the frontage, y up, z out to the street, the front line at z = 0) ----------
// a recorder that lays into another one through a frame (piece-build.js buildHouse takes none)
class Framed { constructor(P, M) { this.P = P; this.M = M; } put(stuff, frame, ...rest) { this.P.put(stuff, frame ? this.M.clone().multiply(frame) : this.M, ...rest); } }
// a building in its plain form: its body, its roof's own shape (gable, hip, single pitch, flat) and its own colours,
// a few windows (plan: lot.mass, the same building's as its full form)
function mass(P, L0, l) {
  const r = rng(l.seed), m = l.mass, W = m.W, D = m.D, F = sub(L0, (l.W - W) / 2, 0, -(l.D - D) / 2), C = sub(F, W / 2, 0, -D / 2), wall = vary(m.wall, r, .04), stuff = m.stuff || 'plaster', glass = vary('#3d4a52', r, .06), R = { role: ROLE.roof };
  if (m.form === 'flat') {
    const H = m.h, fh = (H - .3) / m.floors, nb = Math.max(2, Math.round(W / 3)), ns = Math.max(2, Math.round(D / 3.4)), band = vary(mix(m.wall, '#d8d4c8', .5), r, .04);
    P.put(stuff, F, [W / 2, H / 2, -D / 2], [W, H, D], wall); P.put('proxy', F, [W / 2, H / 2, -D / 2], [W, H, D], '#000');
    P.put('concrete', F, [W / 2, H + .25, -D / 2], [W + .16, .5, D + .16], m.house ? vary(mix(m.wall, '#55585a', .25), r, .03) : vary('#b9b6ac', r, .04)); P.put('concrete', F, [W / 2, H + .52, -D / 2], [W - .5, .06, D - .5], vary(m.roof, r, .04), null, R);
    for (let f = 0; f < m.floors; f++) { const y = f * fh + fh * .58;
      if (f === 0 && !m.house) { P.put('win', F, [W / 2, fh * .45, .03], [W - 1.2, fh * .62, .06], '#33414a'); P.put('metal', F, [W / 2, fh * .86, .12], [W - .4, .28, .3], vary('#8a8f8c', r, .05)); }
      else if (m.band && f) { P.put('win', F, [W / 2, y, .03], [W - .8, fh * .44, .06], glass); P.put('win', F, [W / 2, y, -D - .03], [W - 1.6, fh * .4, .06], glass); }
      else for (let b = 0; b < nb; b++) { const x = (b + .5) * W / nb; if (m.house && (b + f) % 2) continue; P.put('win', F, [x, y, .03], [W / nb * .62, fh * .46, .06], glass); P.put('win', F, [x, y, -D - .03], [W / nb * .62, fh * .46, .06], glass); }
      if (f || m.house) for (let b = 0; b < ns; b++) { const z = -(b + .5) * D / ns; if ((b + f) % 3 === 0) continue; P.put('win', F, [-.03, y, z], [.06, fh * .42, D / ns * .5], glass); P.put('win', F, [W + .03, y, z], [.06, fh * .42, D / ns * .5], glass); }
      if (f && !m.house) P.put('concrete', F, [W / 2, f * fh + .08, -D / 2], [W + .12, .16, D + .12], band);
      if (f && m.balcony) P.put('concrete', F, [W / 2, f * fh + .55, .5], [W - .5, 1.1, 1], vary(mix(m.wall, '#e4e0d6', .4), r, .03));
      if (f && m.gallery) { P.put('concrete', F, [W / 2, f * fh + .05, .55], [W, .12, 1.1], '#a9a69c'); P.put('steel', F, [W / 2, f * fh + 1.1, 1.08], [W, .06, .06], '#8a8f8f'); } }
    if (m.gallery) P.put('steel', F, [W - .5, H * .25, .6], [1, H * .5, 1.2], '#7d8281', [.5, 0, 0]);
    if (m.penthouse) P.put('concrete', F, [W * .68, H + 1.6, -D * .6], [Math.min(4, W * .4), 2.6, Math.min(4.5, D * .4)], vary(mix(m.wall, '#8b8983', .4), r, .03)); else if (W > 8 && !m.house) P.put('metal', F, [W * .3, H + 1.2, -D * .4], [1.6, 1.2, 1.6], '#b8bcbc');
    return;
  }
  const h = m.h, rise = m.rise, roof = vary(m.roof, r, .06), cover = m.steel ? 'rsheet' : 'tileBox';
  P.put(stuff, F, [W / 2, h / 2, -D / 2], [W, h, D], wall); P.put('proxy', F, [W / 2, (h + rise * .6) / 2, -D / 2], [W, h + rise * .6, D], '#000');
  if (m.base) P.put('board', F, [W / 2, Math.min(h, 2.4) * .5, -D / 2], [W + .06, Math.min(h, 2.4), D + .06], vary(m.base, r, .05));
  if (m.form === 'hip') { const lx = W >= D, T = sub(C, 0, h, 0, lx ? 0 : PI / 2), len = Math.max(W, D), span = Math.min(W, D), n = 6;
    for (let k = 0; k < n; k++) { const inset = k / n * (span / 2 + .3); P.put(cover, T, [0, (k + .5) * rise / n, 0], [len + .8 - 2 * inset, rise / n + .03, span + .8 - 2 * inset], k % 2 ? roof : roof.clone().multiplyScalar(.95), null, R); }
    P.put(cover, T, [0, rise + .06, 0], [Math.max(.5, len - span + .4), .14, .4], vary(m.roof, r, .04), null, R);
  } else if (m.form === 'mono') { const p = Math.atan2(rise, D), T = sub(C, 0, h + rise / 2, 0, 0, m.highFront ? -p : p), t = rise * Math.cos(p);
    P.put(cover, T, [0, .05, 0], [W + .5, .1, D / Math.cos(p) + .5], roof, null, R); P.put(stuff, T, [0, -t / 2, 0], [W - .02, t, D / Math.cos(p) - .04], wall);
  } else { const T = m.ridgeX ? sub(C, 0, h, 0) : sub(C, 0, h, 0, PI / 2), span = m.ridgeX ? D : W, len = m.ridgeX ? W : D, p = Math.atan2(rise, span / 2), Ls = (span / 2 + .5) / Math.cos(p);
    for (const s of [-1, 1]) { P.put(cover, sub(T, 0, rise / 2, s * span / 4, 0, s * p), [0, .05, 0], [len + .7, .1, Ls], roof, null, R); P.put('prism', T, [s * (len / 2 - .05), 0, 0], [span, rise, .1], wall, [0, PI / 2, 0]); }
    P.put(cover, T, [0, rise + .1, 0], [len + .7, .14, .5], vary(m.roof, r, .04), null, R); }
  if (m.shop) { P.put('win', F, [W / 2, 1.3, .03], [W - .8, 2, .06], '#33414a'); P.put('win', F, [W / 2, 4.2, .03], [W - 1.4, 1, .06], glass); }
  else if (h > 4) for (const x of W > 6 ? [W * .28, W * .72] : [W / 2]) { P.put('win', F, [x, h * .72, .03], [1.5, 1.1, .06], glass); P.put('win', F, [x, 1.5, .03], [1.5, 1.2, .06], glass); }
  else { P.put('dark', F, [W * .3, 1, .03], [Math.min(1.8, W - .6), 2, .06], '#2c2a27'); if (W > 5) P.put('win', F, [W * .72, 1.4, .03], [1.4, 1, .06], glass); }
}
// ---------- houses of the last decades and small flats (made up; lot frame as the rules of city-pieces.js) ----------
const BASE = .13;
// four walls of sheets or panels round a body, their openings cut: a door or a sash window in each
function walls(P, L, W, D, hs, col, r, ops, { kind = 'sheet', pw = .4, frame } = {}) {
  const H = Math.max(...hs), faces = [[L, W], [sub(L, W, 0, 0, PI / 2), D], [sub(L, W, 0, -D, PI), W], [sub(L, 0, 0, -D, -PI / 2), D]];
  P.put('dark', L, [W / 2, Math.min(...hs) / 2, -D / 2], [W - .2, Math.min(...hs) - .05, D - .2], '#2a2622'); P.put('proxy', L, [W / 2, H / 2, -D / 2], [W, H, D], '#000');
  faces.forEach(([f, len], i) => { const open = (ops[i] || []).filter(q => q.x0 > .12 && q.x1 < len - .12 && q.y1 < hs[i] - .1);
    sheets(P, f, 0, len, 0, hs[i], col, r, { open, pw, kind });
    for (const q of open) { const xc = (q.x0 + q.x1) / 2, w = q.x1 - q.x0, hh = q.y1 - q.y0;
      if (q.door) { P.put('dark', f, [xc, q.y0 + hh / 2, -.06], [w, hh, .04], '#1c1b1a'); P.put('metal', f, [xc, q.y0 + hh / 2 - .02, -.02], [w - .08, hh - .06, .05], vary(q.door, r, .04)); P.put('metal', f, [xc + w * .32, q.y0 + 1, .02], [.04, .22, .05], '#c9cbc6'); }
      else sash(P, f, xc, q.y0 + .02, w - .1, hh - .05, r, { z: .01, rail: q.rail, frame: frame || '#c4c7c2' }); } });
  return faces;
}
const carport = (P, L, x0, x1, r, col) => { const w = x1 - x0, xc = (x0 + x1) / 2; P.put('concrete', L, [xc, -.05, -2.3], [w, .12, 5.4], vary('#a9a69c', r, .04));
  for (const z of [-.3, -4.4]) P.put('steel', L, [x1 - .15, 1.15, z], [.08, 2.3, .08], '#8d9294'); P.put('metal', L, [xc, 2.34, -2.35], [w + .1, .07, 5.2], vary('#b9bcc0', r, .03), [0, 0, .04]);
  if (r() < .8) car(P, sub(L, xc, 0, -2.4, r() < .5 ? 0 : PI), r, { col }); else bike(P, sub(L, xc, 0, -1.5, PI / 2), r); };
const outdoorUnit = (P, f, x, r) => { P.put('concrete', f, [x, .05, .32], [.8, .1, .34], '#8f8c84'); P.put('metal', f, [x, .42, .32], [.76, .56, .28], vary('#d3d3cb', r, .03)); P.put('dark', f, [x - .1, .42, .465], [.4, .4, .01], '#3a3d3e'); };
// a flat-roofed box of a house (箱の家): metal siding or bare concrete, windows where the rooms want them, a balcony, a carport
function cube(P, S, L0, o, seed) {
  const r = rng(seed), { D, h } = o, W = o.carport ? o.W - 2.9 : o.W, L = sub(L0, 0, BASE, 0), fh = h / o.floors, trim = '#2c2e30', acc = o.accent || mix(o.wall, '#888', .3);
  P.put('concrete', L0, [o.W / 2, .05, -D / 2], [o.W + .06, .22, D + .06], vary('#86837b', r, .04));
  const front = [{ x0: .45, x1: 1.38, y0: 0, y1: 2.08, door: acc }, { x0: W * .5, x1: W * .5 + Math.min(1.7, W * .32), y0: .7, y1: 2 }], side = [], back = [];
  for (let f = 1; f < o.floors; f++) { front.push(o.balcony && f === 1 ? { x0: W * .46, x1: W * .46 + 1.6, y0: f * fh + .12, y1: f * fh + 2.1 } : { x0: W * .52, x1: W * .52 + 1.4, y0: f * fh + .95, y1: f * fh + 1.95 }, { x0: .5, x1: .98, y0: f * fh + .5, y1: f * fh + 2.05 }); }
  for (let f = 0; f < o.floors; f++) { side.push({ x0: D * .3, x1: D * .3 + .7, y0: f * fh + 1.1, y1: f * fh + 1.8 }, { x0: D * .68, x1: D * .68 + 1.2, y0: f * fh + .95, y1: f * fh + 1.95 }); back.push({ x0: W * .2, x1: W * .2 + 1.6, y0: f * fh + .2, y1: f * fh + 2.05, rail: f > 0 }, { x0: W * .65, x1: W * .65 + .9, y0: f * fh + 1, y1: f * fh + 1.9 }); }
  const faces = walls(P, L, W, D, Array(4).fill(h + .32), o.wall, r, [front, side, back, side.slice(0, o.floors)], { kind: o.stuff, pw: o.stuff === 'sheet' ? .36 : 1.2, frame: '#3a3c3e' });
  P.put('concrete', L, [W / 2, h + .04, -D / 2], [W - .08, .1, D - .08], '#77787a', null, { role: ROLE.roof }); P.put('snow', L, [W / 2, h + .24, -D / 2], [W - .3, .3, D - .3], '#f4f7fb');
  for (const [f, len] of faces) P.put('metal', f, [len / 2, h + .34, -.05], [len + .06, .05, .18], trim);
  P.put('metal', L, [.92, 2.28, .5], [1.5, .07, 1.05], trim); P.put('concrete', L, [.92, -.04, .5], [1.4, .1, 1], '#9a978f');
  if (o.balcony && o.floors > 1) { const x = W * .46 + .8; P.put('concrete', L, [x, fh + .02, .55], [2.4, .1, 1.1], '#8f8c84'); P.put(o.accent ? 'board' : o.stuff, L, [x, fh + .6, 1.08], [2.4, 1.06, .05], vary(acc, r, .04)); for (const s of [-1, 1]) P.put(o.accent ? 'board' : o.stuff, L, [x + s * 1.18, fh + .6, .55], [.05, 1.06, 1.1], vary(acc, r, .04)); }
  outdoorUnit(P, faces[1][0], D * .5, r); if (o.carport) carport(P, L, W + .15, o.W, r, o.carCol);
}
// a single-pitch roof (片流れ) over a sided box, its high wall with a strip of windows under the eave
function mono(P, S, L0, o, seed) {
  const r = rng(seed), { D, h, rise } = o, W = o.carport ? o.W - 2.9 : o.W, L = sub(L0, 0, BASE, 0), hf = o.highFront ? h + rise : h, hb = o.highFront ? h : h + rise, p = Math.atan2(rise, D), fh = 2.6, door = vary(r.pick(['#6a5038', '#3a3c3e', '#7a3a30', '#3d5a7a']), r, .04);
  P.put('concrete', L0, [o.W / 2, .05, -D / 2], [o.W + .06, .22, D + .06], vary('#86837b', r, .04));
  const front = [{ x0: W - 1.5, x1: W - .58, y0: 0, y1: 2.08, door }, { x0: .6, x1: .6 + Math.min(2.4, W * .4), y0: .25, y1: 2.05 }, { x0: .7, x1: 2.3, y0: fh + .9, y1: fh + 1.9, rail: true }];
  if (o.highFront && rise > 1.3) front.push({ x0: .5, x1: W - .5, y0: h + .25, y1: h + rise - .35 });
  const back = [{ x0: W * .2, x1: W * .2 + 1.5, y0: 1, y1: 2 }, { x0: W * .62, x1: W * .62 + 1.5, y0: fh + .9, y1: fh + 1.9 }], side = [{ x0: D * .25, x1: D * .25 + 1.2, y0: 1, y1: 2 }, { x0: D * .6, x1: D * .6 + .7, y0: fh + 1, y1: fh + 1.8 }];
  if (!o.highFront && rise > 1.3) back.push({ x0: .5, x1: W - .5, y0: h + .25, y1: h + rise - .35 });
  const faces = walls(P, L, W, D, [hf, h, hb, h], o.wall, r, [front, side, back, side], { kind: o.stuff, pw: o.stuff === 'sheet' ? .36 : 1.2, frame: '#3a3c3e' });
  P.put(o.stuff, sub(L, W / 2, h + rise / 2, -D / 2, 0, o.highFront ? -p : p), [0, -rise * Math.cos(p) / 2, 0], [W - .01, rise * Math.cos(p), D / Math.cos(p) - .03], vary(o.wall, r, .03)); // (the walls' tops under the slope)
  const go = .35, ov = .45, Ls = (D + 2 * ov) / Math.cos(p), top = h + rise + .12 + ov * Math.tan(p);
  metalRoof(P, o.highFront ? sub(L, W + go, top, ov, PI, p) : sub(L, -go, top, -D - ov, 0, p), W + 2 * go, Ls, r, o.roofCol);
  P.put('metal', L, [W - 1.04, 2.3, .5], [1.5, .07, 1.05], '#3a3c3e');
  if (o.deck) { P.put('board', L, [1.8, .12, .7], [Math.min(3, W * .5), .08, 1.4], vary('#8a6a4a', r, .06)); for (const x of [.5, 3.1]) if (x < W * .55) P.put('board', L, [x, .5, 1.38], [.08, .9, .08], '#6a5038'); }
  outdoorUnit(P, faces[3][0], D * .5, r); if (o.carport) carport(P, L, W + .15, o.W, r, o.carCol);
}
// a two-storey block of small flats (アパート): doors along an outside gallery, a steel stair at one end, balconies behind
function apart(P, S, L0, o, seed) {
  const r = rng(seed), G = 1.25, Wb = o.W - 1.25, D = o.D - G, fh = 2.7, n = o.floors, H = n * fh, x0 = o.stairEnd ? 0 : 1.25, L = sub(L0, x0, BASE, -G), u = Math.max(2, Math.round(Wb / 3.2)), uw = Wb / u, steel = vary(r.pick(['#8d9294', '#7a4a3a', '#5a6a5a', '#d9d9d2']), r, .04);
  P.put('concrete', L0, [o.W / 2, .05, -o.D / 2], [o.W + .06, .22, o.D + .06], vary('#8f8c84', r, .04));
  const front = [], back = [], side = [];
  for (let f = 0; f < n; f++) { for (let k = 0; k < u; k++) { front.push({ x0: k * uw + .3, x1: k * uw + 1.15, y0: f * fh, y1: f * fh + 2, door: o.door }, { x0: k * uw + uw * .58, x1: k * uw + uw * .58 + .8, y0: f * fh + 1.15, y1: f * fh + 1.9, rail: true });
      back.push({ x0: k * uw + uw * .5 - .85, x1: k * uw + uw * .5 + .85, y0: f * fh + .15, y1: f * fh + 2.05 }); } side.push({ x0: D * .5 - .4, x1: D * .5 + .4, y0: f * fh + 1.1, y1: f * fh + 1.85 }); }
  const faces = walls(P, L, Wb, D, Array(4).fill(H), o.wall, r, [front, side, back, side], { pw: .42 });
  // the gallery and its rail on each upper floor, posts down to the ground; the stair along the end wall
  for (let f = 1; f < n; f++) { P.put('concrete', L, [Wb / 2, f * fh - .06, G / 2], [Wb, .12, G], '#a9a69c'); P.put('steel', L, [Wb / 2, f * fh + 1.1, G - .05], [Wb, .05, .05], steel); P.put('sheet', L, [Wb / 2, f * fh + .55, G - .05], [Wb, .8, .02], vary(mix(o.wall, '#fff', .3), r, .03)); }
  for (let k = 0; k <= u; k++) P.put('steel', L, [Math.min(Wb - .04, Math.max(.04, k * uw)), H / 2, G - .05], [.07, H, .07], steel);
  { const sx = o.stairEnd ? Wb + .62 : -.62, run = Math.min(D + G - 1.2, 4.6), steps = Math.round(fh / .19);
    for (let f = 1; f < n; f++) { for (let i = 0; i < steps; i++) P.put('steel', L, [sx, (f - 1) * fh + (i + 1) * fh / steps - .02, G - 1.1 - run + (i + .5) * run / steps], [1.05, .04, run / steps + .02], steel);
      const a = Math.atan2(fh, run), len = Math.hypot(fh, run); for (const s of [-1, 1]) { P.put('steel', sub(L, sx + s * .52, (f - .5) * fh, G - 1.1 - run / 2, 0, -a), [0, -.1, 0], [.05, .22, len], steel); P.put('steel', sub(L, sx + s * .52, (f - .5) * fh + .95, G - 1.1 - run / 2, 0, -a), [0, 0, 0], [.04, .04, len], steel); }
      P.put('concrete', L, [sx, f * fh - .06, G - .55], [1.25, .12, 1.1], '#a9a69c'); P.put('steel', L, [sx, f * fh + 1.1, G - .05], [1.25, .05, .05], steel); }
    for (const z of [G - .05, G - 1.1 - run]) P.put('steel', L, [sx + (o.stairEnd ? .56 : -.56), H / 2, z], [.07, H, .07], steel);
    if (r() < .7) bike(P, sub(L, sx, 0, G - 2.6, 0), r); }
  // behind: a balcony to each upper flat, a pole for the washing
  for (let f = 1; f < n; f++) for (let k = 0; k < u; k++) { const B = faces[2][0], xc = k * uw + uw * .5; P.put('concrete', B, [xc, f * fh - .02, .5], [uw - .3, .1, 1], '#a9a69c');
    for (let i = 0; i < 7; i++) P.put('steel', B, [xc - (uw - .4) / 2 + i * (uw - .4) / 6, f * fh + .5, .97], [.025, 1, .025], steel); P.put('steel', B, [xc, f * fh + 1.02, .97], [uw - .3, .04, .05], steel);
    P.put('steel', B, [xc, f * fh + 1.75, .8], [uw - .5, .025, .025], '#b9bcc0'); if (r() < .5) for (let i = 0; i < 3; i++) P.put('cloth', B, [xc - .7 + i * .6 + r.jit(.1), f * fh + 1.42, .8], [.45, .62, .02], vary(r.pick(['#e9e7e0', '#9ab0c4', '#d9c0b0', '#c9d0b8']), r, .06)); }
  for (let k = 0; k < u; k++) if (r() < .6) outdoorUnit(P, faces[2][0], k * uw + uw * .86, r);
  const go = .3;
  if (o.roof === 'flat') { P.put('concrete', L, [Wb / 2, H + .08, -D / 2 + G / 2], [Wb + .3, .16, D + G + .3], vary('#8a8b88', r, .03), null, { role: ROLE.roof }); P.put('metal', L, [Wb / 2, H + .18, G + .13], [Wb + .34, .06, .08], '#6f7375'); P.put('snow', L, [Wb / 2, H + .3, -D / 2 + G / 2], [Wb, .3, D + G], '#f4f7fb'); }
  else { const span = D + G + .5, p = .24, rise = span / 2 * Math.tan(p), Ls = (span / 2 + .2) / Math.cos(p), zc = -D / 2 + G / 2;
    for (const F of [sub(L, -go, H + rise + .08, zc, 0, p), sub(L, Wb + go, H + rise + .08, zc, PI, p)]) metalRoof(P, F, Wb + 2 * go, Ls, r, o.roofCol);
    for (const x of [.04, Wb - .04]) P.put('prism', L, [x, H, zc], [span - .4, rise, .07], vary(o.wall, r, .04), [0, PI / 2, 0]);
    P.put('rsheet', L, [Wb / 2, H + rise + .12, zc], [Wb + 2 * go, .07, .3], vary(o.roofCol, r, .04), null, { role: ROLE.roof }); }
  S.add(faces[0][0], [Wb - .9, fh - .5, .03], 1.4, .34, o.name, { bg: '#e9e4d6', fg: '#3a3c3e', age: .5 });
}
// what a larger building has besides its walls: balconies with their washing, an outside stair, a sign standing out
// from the corner, a top floor set back, a water tank (plan: lot.o.extra)
function boxMore(P, S, L0, o, seed) {
  const r = rng(seed + 5), x = o.extra; if (!x) return; const { W, D, floors } = o, L = sub(L0, 0, BASE, 0), H = floors.reduce((a, b) => a + b, 0), n = floors.length, part = vary(mix(o.col, '#e4e0d6', .45), r, .03);
  if (x.balcony === 'front') { let y = floors[0]; const nb = o.bays, bw = W / nb;
    for (let k = 1; k < n; k++) { P.put('concrete', L, [W / 2, y + .02, .5], [W - .1, .1, 1], '#9a978f');
      for (let b = 0; b <= nb; b++) P.put('concrete', L, [Math.min(W - .1, Math.max(.1, b * bw)), y + fhalf(floors[k]), .5], [.08, floors[k] - .1, 1], part);
      for (let b = 0; b < nb; b++) { const xc = (b + .5) * bw;
        if (x.rail === 'bars') { for (let i = 0; i < 8; i++) P.put('steel', L, [xc - bw / 2 + .15 + i * (bw - .3) / 7, y + .55, .97], [.025, 1, .025], '#8a8f8f'); P.put('steel', L, [xc, y + 1.06, .97], [bw - .12, .045, .05], '#8a8f8f'); }
        else P.put('concrete', L, [xc, y + .55, .97], [bw - .1, 1.05, .07], part);
        if (x.laundry && r() < .45) { P.put('steel', L, [xc, y + 1.8, .75], [bw - .5, .025, .025], '#b9bcc0'); for (let i = 0; i < 3; i++) if (r() < .7) P.put('cloth', L, [xc - .6 + i * .55 + r.jit(.08), y + 1.48, .75], [.42, .6, .02], vary(r.pick(['#e9e7e0', '#9ab0c4', '#d9c0b0', '#c9d0b8', '#b8a0a8']), r, .06)); }
        if (r() < .3) P.put('metal', L, [xc + bw * .28, y + .38, .3], [.7, .52, .26], vary('#d3d3cb', r, .03)); }
      y += floors[k]; } }
  if (x.stair) { const sx = x.stair < 0 ? -.62 : W + .62, col = vary(r.pick(['#7a4a3a', '#8d9294', '#5a6a5a', '#c9c5b4']), r, .04), run = Math.min(D - 1.5, 4.4); let y = 0;
    for (let k = 0; k < n; k++) { const fh = floors[k], steps = Math.round(fh / .19), dir = k % 2 ? -1 : 1, z0 = dir > 0 ? -1 - run : -1, a = Math.atan2(fh, run), len = Math.hypot(fh, run);
      for (let i = 0; i < steps; i++) P.put('steel', L, [sx, y + (i + 1) * fh / steps - .02, z0 + dir * (i + .5) * run / steps], [1.05, .04, run / steps + .02], col);
      for (const s of [-1, 1]) { P.put('steel', sub(L, sx + s * .52, y + fh / 2, -1 - run / 2, 0, -dir * a), [0, -.1, 0], [.05, .22, len], col); P.put('steel', sub(L, sx + s * .52, y + fh / 2 + .95, -1 - run / 2, 0, -dir * a), [0, 0, 0], [.04, .04, len], col); }
      y += fh; P.put('steel', L, [sx, y - .03, dir > 0 ? -.5 : -1.5 - run], [1.15, .05, 1], col); }
    for (const z of [0, -2 - run]) for (const s of [-1, 1]) P.put('steel', L, [sx + s * .55, H / 2, z], [.07, H, .07], col); }
  if (x.fin) { const hh = Math.min(3.6, (n - 1) * 1.6), yc = floors[0] + .5 + hh / 2, fx = W - .3; P.put('metal', L, [fx, yc, .55], [.14, hh + .1, .74], '#3d4142'); P.put('steel', L, [fx, yc + hh * .3, .1], [.05, .05, .3], '#3d4142');
    S.add(sub(L, fx, 0, .55, PI / 2), [0, yc, .072], .62, hh, x.fin.text, { vert: true, both: true, thick: .144, age: .4, bg: x.fin.bg, fg: x.fin.fg }); }
  const top = H + .1;
  if (x.penthouse) { const pw = Math.min(W * .45, 6), pd = Math.min(D * .45, 6), T = sub(L, W * .12, top, -D * .3); P.put('concrete', T, [pw / 2, 1.3, -pd / 2], [pw, 2.6, pd], vary(mix(o.col, '#8b8983', .35), r, .02)); P.put('concrete', T, [pw / 2, 2.66, -pd / 2], [pw + .3, .12, pd + .3], '#8a8b88');
    for (let i = 0; i < Math.max(1, Math.round(pw / 2.2)); i++) P.put('win', T, [(i + .5) * pw / Math.max(1, Math.round(pw / 2.2)), 1.4, .02], [1.2, 1.1, .05], '#3d4a52'); }
  if (x.tank) { const T = sub(L, W - 2.2, top, -D + 2.2); for (const sx of [-.55, .55]) for (const sz of [-.55, .55]) P.put('steel', T, [sx, .6, sz], [.07, 1.2, .07], '#7a6a5c'); P.put('mround', T, [0, 2, 0], [1.5, 1.6, 1.5], vary('#c9c5b4', r, .03)); P.put('mround', T, [0, 2.84, 0], [1.56, .08, 1.56], '#a9a698'); }
}
const fhalf = fh => fh / 2 - .05;
const box = (P, S, L0, o, seed) => { const F = o.shift ? sub(L0, o.shift, 0, 0) : L0; LOT_RULES.box(P, S, F, o, seed); boxMore(P, S, F, o, seed); };
const stoneLantern = (P, F, r) => { P.put('cut', F, [0, .45, 0], [.36, .9, .36], vary('#8f8a80', r, .05)); P.put('cut', F, [0, 1.05, 0], [.52, .3, .52], vary('#9a958b', r, .05)); P.put('cut', F, [0, 1.3, 0], [.66, .14, .66], vary('#86817a', r, .05)); };
const plasterWall = (P, F, len, h, r) => { // from the frame's origin along +x
  P.put('cut', F, [len / 2, .25, 0], [len, .5, .45], vary('#8f8a80', r, .05)); P.put('plaster', F, [len / 2, .5 + (h - .5) / 2, 0], [len, h - .5, .32], vary(PAL.kuraWhite, r, .02));
  P.put('tileBox', F, [len / 2, h + .05, 0], [len, .1, .62], vary(PAL.tile, r, .05), null, { role: ROLE.roof }); P.put('tileBox', F, [len / 2, h + .16, 0], [len, .12, .2], vary(PAL.tileDark, r, .04), null, { role: ROLE.roof });
};
// a temple's grounds (寺町): the wall and the gate (山門) on the street, the main hall (本堂) under a hip-and-gable roof
// behind its court, the priest's house, a bell tower in the larger ones, the graveyard along the back
function templeGrounds(P, S, L0, o, seed) {
  const r = rng(seed), { W, D } = o, wallH = 1.9, gate = [W / 2 - 1.5, W / 2 + 1.5];
  plasterWall(P, sub(L0, 0, 0, -.2), gate[0], wallH, r); plasterWall(P, sub(L0, gate[1], 0, -.2), W - gate[1], wallH, r);
  plasterWall(P, sub(L0, .2, 0, -.2, PI / 2), D - .4, wallH - .2, r); plasterWall(P, sub(L0, W - .2, 0, -.2, PI / 2), D - .4, wallH - .2, r);
  for (const x of gate) for (const z of [-.2, -1.6]) P.put('timber', L0, [x, 1.7, z], [.34, 3.4, .34], vary('#5a4030', r, .05));
  P.put('timber', L0, [W / 2, 3.2, -.2], [3.6, .3, .36], vary('#5a4030', r, .05)); P.put('timber', L0, [W / 2, 3.2, -1.6], [3.6, .3, .36], vary('#5a4030', r, .05));
  { const F1 = sub(L0, gate[0] - .7, 4.2, -.9, 0, .5), F2 = sub(L0, gate[1] + .7, 4.2, -.9, PI, .5);
    for (const F of [F1, F2]) layRoof(P, F, () => [0, 4.4], 1.9, r, { barges: [{ side: -1, z0: 0, z1: 1.9 }, { side: 1, z0: 0, z1: 1.9 }] });
    layRidge(P, sub(L0, gate[0] - .7, 4.23, -.9), 4.4, r, { courses: 3 }); }
  for (let z = -2.6; z > -D * .34; z -= .9) for (const k of [-.5, .5]) P.put('cut', L0, [W / 2 + k * .95 + r.jit(.04), .04, z], [.9, .1, .82], vary('#a49e92', r, .06), [0, r.jit(.03), 0]); // the paved way (参道)
  const hw = Math.max(9, Math.min(16, W * .44)), hd = Math.max(7, Math.min(11, D * .3)), hz = -Math.min(D - hd / 2 - 3, D * .34 + hd / 2 + 1.5), nx = hw > 12 ? 7 : 5;
  buildHouse(new Framed(P, L0), { seed, W: hw, D: hd, nx, nz: 3, x: W / 2, z: hz, ground: 0, top: 4.5, rise: 3.3, eave: 1.6, over: 1.1, roof: 'irimoya', h0: .8, style: 'minka',
    sides: { S: Array.from({ length: nx }, (_, i) => i === 0 || i === nx - 1 ? 'half' : 'shoji'), E: ['half', 'window', 'half'], N: Array(nx).fill('half'), W: ['half', 'window', 'half'] },
    extras: [{ type: 'step', side: 'S', from: (nx - 3) / 2, to: (nx + 3) / 2, n: 3 }] });
  for (const s of [-1, 1]) stoneLantern(P, sub(L0, W / 2 + s * 2.6, 0, hz + hd / 2 + 3.2), r);
  if (W / 2 - hw / 2 - 3 > 5.5) LOT_RULES.dwelling(P, NO_SIGNS, sub(L0, 1.6, 0, hz + hd / 2 + 1, 0), { W: Math.min(9, W / 2 - hw / 2 - 3), D: 7.5, roof: 'tile', wall: '#d6cfbf' }, seed + 1); // 庫裏
  if (W > 30) { const T = sub(L0, W - 6, 0, -5.5); // 鐘楼
    P.put('cut', T, [0, .4, 0], [4, .8, 4], vary('#8f8a80', r, .04)); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.put('timber', T, [a * 1.3, 2.4, b * 1.3], [.28, 3.2, .28], vary('#5a4030', r, .05));
    P.put('steel', T, [0, 2.9, 0], [.8, 1.1, .8], '#3f4a44'); for (const [F] of [[sub(T, -2.1, 4.9, 0, 0, .55)], [sub(T, 2.1, 4.9, 0, PI, .55)]]) layRoof(P, F, () => [0, 4.2], 2.5, r, { barges: [{ side: -1, z0: 0, z1: 2.5 }, { side: 1, z0: 0, z1: 2.5 }] });
    layRidge(P, sub(T, -2.1, 4.93, 0), 4.2, r, { courses: 3 }); }
  // the graveyard: family stones in rows along the back and down the far side, wooden 卒塔婆 behind some
  const back = hz - hd / 2 - 2.2; let n = 0;
  for (let z = -D + 1.4; z < back && n < 150; z += 1.9) for (let x = 1.6; x < W - 1.4 && n < 150; x += 1.45) { if (r() < .12) continue; n++;
    const T = sub(L0, x + r.jit(.08), 0, z + r.jit(.08), r.jit(.04)), h = r.range(.75, 1.1), c = vary(r.pick(['#8c8a86', '#77767a', '#9a968e', '#6c6d70']), r, .05);
    P.put('cut', T, [0, .12, 0], [.82, .24, .82], vary('#8f8a80', r, .05)); P.put('cut', T, [0, .38, 0], [.56, .28, .56], c); P.put('cut', T, [0, .52 + h / 2, 0], [.32, h, .32], c);
    if (r() < .3) P.put('board', T, [.1, 1.1, -.36], [.09, 2.2, .02], vary('#b9a27c', r, .08)); }
  for (const [x, z] of [[3, -3.4], [W - 3.4, -D * .3]]) { P.put('trunk', L0, [x, 1.7, z], [.3, 3.4, .3], '#5a4636', [0, 0, .12]);
    for (let k = 0; k < 7; k++) P.put('leaf', L0, [x + .3 + r.jit(1.4), 3 + k * .4 + r.jit(.2), z + r.jit(1.2)], [1.8 + r(), .6 + r() * .3, 1.5 + r()], vary(r.pick(['#3a5532', '#2f4a2a', '#45603a']), r, .07)); }
}
function shrineGrounds(P, S, L0, o, seed) {
  const W = Math.min(o.W, 10), D = Math.min(o.D, 9);
  LOT_RULES.shrine(P, S, sub(L0, (o.W - W) / 2, 0, 0), { W, D, name: '稲荷神社' }, seed);
}
const carpark = (P, S, L0, o, seed) => LOT_RULES.parking(P, S, L0, { W: o.W, D: o.D, name: o.name, cars: Math.max(1, Math.round(o.W / 5)) }, seed);
const RULES = { ...LOT_RULES, box, cube, mono, apart, templeGrounds, shrineGrounds, carpark };
export function recordTownLot(l, P = new CityRecorder(), S = NO_SIGNS) {
  RULES[l.fn](P, S, new THREE.Matrix4(), l.o, l.seed);
  if (l.mass) P.put('concrete', null, [l.W / 2, -1.2, -l.D / 2], [l.W + .3, 2.4, l.D + .3], '#9d9a92');
  return P;
}

// a tree of pieces, where the map's card trees are not at hand: a trunk and lumps of foliage (pines in flat tiers)
function pieceTree(P, t, r) {
  const { x, y, z, h } = t, pine = t.file.startsWith('tree_pine'), lean = r() * 6.28, bend = pine ? r.range(.03, .09) : .02;
  const col = pine ? ['#34502f', '#2c4629', '#3f5a36'] : t.file === 'tree_default' ? ['#4f6f3a', '#5a7842', '#476636'] : t.file === 'tree_thin' ? ['#6a8650', '#748f58', '#5f7c49'] : ['#44653a', '#4e6e40', '#3d5c34'];
  const tw = Math.max(.2, h * (pine ? .022 : .03)), th = h * (pine ? .72 : .45), T = sub(new THREE.Matrix4(), x, y, z, lean, bend);
  P.put('trunk', T, [0, th / 2, 0], [tw, th, tw], vary(pine ? '#4a3a30' : '#5c5046', r, .06));
  const n = pine ? 11 + Math.floor(r() * 5) : 12 + Math.floor(r() * 5), cr = h * (pine ? .3 : t.file === 'tree_thin' ? .16 : .24);
  for (let k = 0; k < n; k++) { const f = k / (n - 1), yy = pine ? h * (.62 + .36 * f) : h * (.5 + .45 * f), rad = pine ? cr * (1.05 - .6 * f) : cr * (.55 + .6 * Math.sin(f * PI)), a = r() * 6.28, d = k === n - 1 ? 0 : r.range(.2, 1.15) * rad;
    P.put('leaf', T, [Math.cos(a) * d, yy, Math.sin(a) * d], pine ? [rad * .8, h * .035 + r() * .35, rad * .7] : [rad * .85, rad * (t.file === 'tree_thin' ? 1.0 : .7), rad * .8], vary(r.pick(col), r, .07, .06), [0, r() * 6.28, r.jit(.12)]); }
  if (pine) for (let k = 0; k < 2; k++) { const a = r() * 6.28; P.put('trunk', sub(T, 0, h * (.66 + k * .12), 0, a, 1.1), [0, cr * .45, 0], [tw * .45, cr * .9, tw * .45], '#5a4636'); }
}

// ---------- the scene ----------
export const NIIGATA_TOWN = Object.freeze({ ...TOWN_FRAME, build });
const X = v => v.x ?? v[0], Z = v => v.z ?? v[2];

async function build(options = {}) {
  const resources = new TownResources(options.signal);
  try {
  resources.check();
  const t0 = performance.now(), data = options.data || await (await fetch(DATA_URL, { signal: options.signal })).json();
  resources.check();
  const plan = townPlan(data), B = plan.frame.bounds, rest = breather(() => resources.check()); let pieces = 0;
  const group = new THREE.Group(); group.name = 'niigata-town';
  const treePool = POOL_TREE_TIERS ? new TownTreePool() : null;
  if (treePool) group.add(treePool.group);
  let brickBake = null;
  resources.own(group, { onDispose() { pieces = 0; brickBake?.dispose(); } });
  const own = { uRoofSnow: { value: 0 }, uSnowLies: { value: 0 }, uLights: { value: 0 }, uNearLight: { value: 1 } }, env = { ...own, ...options.uniforms };
  const U = { uNearEye: { value: new THREE.Vector3() }, uNearRange: { value: new THREE.Vector2(1e6, 2e6) }, uPieceTime: { value: 10 }, uPieceFade: { value: 1 }, uPieceOn: { value: 1 }, ...env };
  const query = new URLSearchParams(globalThis.location?.search || '');
  const {cpuSelected, thinFacades, surfaceFacades, bakeFacades, bevel, surfaceTileRim} = townBuildingDetail(query,options);
  // Town batches already choose visible lot/face spans on the CPU. Cache the baked spans and
  // let the selected variant bypass the map's shader dither; never use this for map fades.
  const KEY = 'town:' + (U.uPlaceHoles?.value.length || 0), MAT = {
    snowFull: .7, foot: { reach: 1.3, dark: .3 }, cpuSelected
  };
  // the piece-built houses' material of a kind, without the map's rule of where close-up forms may show: all of this is one
  const always = (source, clone = true) => { const m = clone ? source.clone() : source, compile = source.onBeforeCompile, key = source.customProgramCacheKey();
    // The cached colour template survives reopening; the live clone must use this scene's uniforms.
    m.onBeforeCompile = (sh, rd) => { compile(sh, rd); Object.assign(sh.uniforms, U);
      sh.townPiece=true;
      if (!MAT.cpuSelected) {
        const gate = 'nearStep(1. - smoothstep(uNearRange.x, uNearRange.y, pwD), aHouse.xz) * nearSceneKeep(aHouse.xz)';
        if (!sh.vertexShader.includes(gate)) console.warn('niigata-town: piece-material.js changed, pieces may not show');
        sh.vertexShader = sh.vertexShader.replace(gate, '1.');
      }
    };
    m.customProgramCacheKey = () => key + ':always'; m.userData = { ...source.userData }; return resources.shared(m); };
  // Middle shells, roofs and boards stay opt-in until their own visual checks pass.
  const useMiddle = options.middle ?? (query.get('townlod') === 'on');
  if (bakeFacades) {
    // Diagnostic only: fixed-pose linear wall mean ratio (Furumachi street, day, DPR 1).
    // Keep independent from the neutral bake until the correction holds at other views/lights.
    const radiance = query.get('townbrickcal') === 'on' ? new THREE.Vector3(1.094,1.062,1.036) : undefined;
    brickBake=bakeTownBrickRelief(options.renderer,radiance,bevel);
  }
  const thinRoofs = options.thinRoofs ?? (query.get('townroof') === 'on');
  const thinBoards = options.thinBoards ?? (query.get('townboards') === 'on');
  const midMat = useMiddle || thinRoofs ? resources.shared(middleMaterial(U)) : null;
  const boardMat = thinBoards ? resources.shared(boardMaterial(U, MAT)) : null;
  const villaGrain = query.get('villashader') === 'grain';
  const mats = new Map(), material = (kind, noGrain) => {
    const id = noGrain ? kind + ':no-grain' : kind;
    if (!mats.has(id)) mats.set(id, [always(pieceMaterial(kind, U, noGrain ? { ...MAT, noGrain } : MAT, KEY)), PIECE_KINDS[kind].proxy ? always(pieceDepthMaterial(kind, U, MAT, KEY), false) : null]);
    return mats.get(id);
  };
  const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _s = new THREE.Matrix4(), _p = new THREE.Vector3(), I4 = new THREE.Matrix4();
  // Cluster first, then select only the drawn lot/wall members within each spatial batch.
  const pieceGeometries = new Map();
  const pieceGeometry = kind => {
    if (!pieceGeometries.has(kind)) pieceGeometries.set(kind, indexTownPiece(PIECE_KINDS[kind].make()));
    return pieceGeometries.get(kind).clone();
  };
  const addPieceBatch = (out, name, kind, got, membership, selections, facade) => {
      if (!got.length) return;
      const rows = [], tileLots = new Set(), surface = facade && kind === 'facadeTile' && surfaceFacades;
      const roof = facade && kind === 'roofTile' && thinRoofs, board = facade && kind === 'wallBoard' && thinBoards;
      let n = 0;
      for (const part of got) {
        const src = membership?.get(part), o = src?.owner;
        const lot = !o?.middle || PIECE_KINDS[kind].proxy || o.roofOnly && kind !== 'tile' && kind !== 'roofTile' ? -1 : o.lot;
        if (facade && !surface && kind === 'facadeTile' && o) tileLots.add(o.lot);
        if (surface || roof || board) {
          rows.push(...townSliceRuns((roof ? o?.roofBands : board ? o?.boardBands : o?.bands) || [],src?.offset ?? 0,part.n,n));
        } else if (lot < 0 || o.roofOnly) rows.push({lot,start:n,size:part.n});
        else { // Keep the original panes, emissive lamps and snow caps.
          let start = 0, prev = null;
          for (let j = 0; j < part.n; j++) {
            const owner = keepTownPieceInMiddle(part.pm, j) ? -1 : lot;
            if (prev !== owner) { if (j > start) rows.push({lot:prev,start:n+start,size:j-start}); prev=owner; start=j; }
          }
          rows.push({lot:prev,start:n+start,size:part.n-start});
        }
        n += part.n;
      }
      const g=pieceGeometry(kind);
      const join = (key, size) => { const a = new Float32Array(n * size); let o = 0; for (const q of got) { a.set(q[key], o); o += q[key].length; } return a; }, pm = join('pm', 4);
      for (let i = 0; i < n; i++) pm[i * 4 + 3] = 0; // (one tier)
      g.setAttribute('aPw', new THREE.InstancedBufferAttribute(join('pw', 4), 4)); g.setAttribute('aPm', new THREE.InstancedBufferAttribute(pm, 4));
      g.setAttribute('aHouse', new THREE.InstancedBufferAttribute(join('house', 4), 4)); g.setAttribute('aShow', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
      // Every instance in this batch has a zero grain amplitude. Mottle,
      // weathering, lighting and all geometry remain on the original path.
      const noGrain = villaGrain && name === 'town:villa' && !PIECE_KINDS[kind].proxy &&
        got.every(part => part.pw.every((v, i) => i % 4 !== 1 || v === 0));
      const [mat, depth] = material(kind, noGrain), im = new THREE.InstancedMesh(g, mat, n);
      im.instanceMatrix = new THREE.InstancedBufferAttribute(join('m', 16), 16); im.instanceColor = new THREE.InstancedBufferAttribute(join('c', 3), 3);
      im.castShadow = !!PIECE_KINDS[kind].proxy; im.receiveShadow = !PIECE_KINDS[kind].proxy; if (depth) im.customDepthMaterial = depth;
      // All instances bound the batch even when some temporarily draw as a different LOD.
      im.computeBoundingBox(); im.intersectsFrustum = intersectsTownBounds;
      im.name = name + ':' + kind; im.userData.kind = 'house'; im.userData.pieces = n; im.matrixAutoUpdate = false;
      const occluders = () => { if (OCCLUDE && kind === 'box') im.userData.occluders = townOccluderOffsets(im.instanceMatrix.array,pm,im.count); };
      occluders(); out.add(im); pieces += n;
      if (membership && rows.some(row => row.lot >= 0)) {
        const fields = [im.instanceMatrix, im.instanceColor, g.attributes.aPw, g.attributes.aPm, g.attributes.aHouse];
        for (const a of fields) a.setUsage(THREE.DynamicDrawUsage);
        const select = lotRuns(rows,fields);
        const commands = roof ? facade.roofSelect : board ? facade.boardSelect : surface ? facade.tileSelect : selections;
        commands.push(active => { const count = select(active); if (count !== null) { im.count=count; im.visible=count>0; occluders(); } });
      }
      if (tileLots.size) {
        // Keep the original front and bevels, placement, grout, color, weather/light shader and shadow proxy.
        // Only subpixel sides behind the front bevel are omitted. One draw per tile batch, never a second pass.
        const flat = pieceGeometry('facadeFace');
        for (const a of ['aPw','aPm','aHouse','aShow']) flat.setAttribute(a,g.attributes[a]);
        facade.geometries.push(g,flat);
        facade.select.push(() => {
          const px = im.geometry === flat ? .55 : .45;
          const useFlat = lodFocal > 0 && [...tileLots].every(i => perspectiveDepth(facade.lots[i],lodEye,lodTarget) >= .016 * lodFocal / px);
          im.geometry = useFlat ? flat : g;
        });
      }
  };
  const meshesOf = (parts, name, owners = null, selections = [], facade = null) => {
    const out = new THREE.Group(); out.name = name;
    const byLot = !name.startsWith('town:fixed:') && name !== 'town:villa';
    for (const kind of KIND_NAMES) {
      const membership = owners && new Map(), got = [];
      for (let i=0;i<parts.length;i++) for (const part of parts[i][kind] || []) if (part?.n) {
        got.push(part); if (membership) membership.set(part,{owner:owners[i],offset:0});
      }
      const onSlice = membership && ((slice,part,first) => {
        const src=membership.get(part); membership.set(slice,{owner:src.owner,offset:src.offset+first});
      });
      const groups = CLUSTER && !PIECE_KINDS[kind].proxy ? clusterTownPieces(got,{byLot,onSlice}) : [got];
      for (const batch of groups) addPieceBatch(out,name,kind,batch,membership,selections,facade);
    }
    return out;
  };
  const bake = (P, matrix, foot, tint = {}, groups = 1) => bakeHouse(P.finish(1), matrix, tint, foot, 1, groups);
  const lotMatrix = l => new THREE.Matrix4().makeTranslation(l.x, l.y, l.z).multiply(_r.makeRotationY(l.ry));
  const signMaterial = map => { const m = new THREE.MeshStandardMaterial({ map, roughness: .6, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    m.onBeforeCompile = sh => { sh.uniforms.uLights = env.uLights; sh.fragmentShader = 'uniform float uLights;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= .55 * uLights;'); };
    m.customProgramCacheKey = () => 'town-signs'; return m; };
  const signMesh = S => { if (!S.count) return null; const mesh = new THREE.Mesh(S.geometry(), signMaterial(Object.assign(new THREE.CanvasTexture(S.cv), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }))); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'town:signs'; return mesh; };
  const newSigns = (seed, size) => typeof document === 'undefined' || options.signs === false ? NO_SIGNS : new Signs(rng(seed), size);
  // (a sign's two triangles share their corners: each corner is moved once, then the atlas takes them as they are)
  const endSigns = (S, matrix, foot) => { if (!S.cur) return; for (const v of new Set(S.cur)) v.applyMatrix4(matrix); S.end(I4, [...foot, 1]); };

  // ---- the town in its plain form: every building massed, its trees as lumps; square by square, always there ----
  const blocksOf = new Map(), blockAt = (x, z) => { const i = Math.floor(x / BLOCK), j = Math.floor(z / BLOCK), key = i + ',' + j;
    if (!blocksOf.has(key)) blocksOf.set(key, { key, i, j, cx: (i + .5) * BLOCK, cz: (j + .5) * BLOCK, lots: [], trees: [] }); return blocksOf.get(key); };
  for (const l of plan.lots) blockAt(l.cx, l.cz).lots.push(l);
  for (const t of plan.trees) blockAt(t.x, t.z).trees.push(t);
  const plain = l => { const P = new CityRecorder(); if (l.fn === 'templeGrounds' || l.fn === 'shrineGrounds' || l.fn === 'carpark') { if (l.fn !== 'carpark') plasterWall(P, sub(I4, 0, 0, -.2), l.W, 1.9, rng(l.seed)); }
    else { mass(P, I4, l); P.put('concrete', null, [l.W / 2, -1.2, -l.D / 2], [l.mass.W + .2, 2.4, l.mass.D + .2], '#9d9a92'); } return bake(P, lotMatrix(l), [l.cx, l.y, l.cz]); };
  for (const b of blocksOf.values()) { const y = plan.height(b.cx, b.cz); b.sphere = new THREE.Sphere(new THREE.Vector3(b.cx, y + 12, b.cz), BLOCK * .72 + 45);
    const parts = b.lots.map(plain); if (b.trees.length) { const P = new CityRecorder(), tr = rng(77 + b.i * 13 + b.j); for (const t of b.trees) pieceTree(P, t, tr); parts.push(bake(P, I4, [b.cx, y, b.cz])); }
    b.far = meshesOf(parts, 'town:plain:' + b.key); group.add(b.far); await rest(); }
  // ---- what is always in full: the villa with its garden and neighbours, the streets' furniture, the town beyond ----
  const fixed = new Map(), fixedAt = (x, z) => { const i = Math.floor(x / CHUNK), j = Math.floor(z / CHUNK), k = i + ',' + j; if (!fixed.has(k)) fixed.set(k, { i, j, parts: [], P: null }); return fixed.get(k); };
  let selectVilla = null;
  { const V = plan.villa, P = new PieceRecorder();
    P.separateRoofTiles = thinRoofs; if (thinRoofs) P.roofCourses = [];
    buildVilla(P, { pines: false }); buildNishiohata(P, { dopperi: false, pines: false });
    const matrix = new THREE.Matrix4().makeTranslation(V.origin[0], V.y, V.origin[1]).multiply(_r.makeRotationY(V.turn)), ref = (hex, to) => { const a = new THREE.Color(hex), b = new THREE.Color(to); return [a.r / b.r, a.g / b.g, a.b / b.b]; };
    const detailed = bake(P,matrix,[V.origin[0],V.y+.9,V.origin[1]],{[ROLE.boards]:ref('#5d4532',PAL.cedar),[ROLE.timber]:ref('#3d2c20',PAL.timber)},3);
    if (!P.roofCourses?.length) group.add(meshesOf([detailed],'town:villa'));
    else {
      const roofBands=P.roofCourses.map((data,id)=>({id,data})), controls={roofSelect:[]};
      const house=meshesOf([detailed],'town:villa',[{roofBands}],[],controls);
      group.add(house);
      const roof=roofBands.map(({id,data})=>({...roofCourseSurface(data,matrix),lot:id}));
      const bounds=new THREE.Sphere(new THREE.Vector3(V.origin[0],V.y+8,V.origin[1]),150);
      const strips=middleMesh(roof,bounds,midMat,p=>middleMaterial(U,p));
      if(strips) {
        const shaded=[], solid=[]; solid[-1]=true;
        strips.mesh.name='town:villa:roof-surface'; group.add(strips.mesh);
        // The custom uniform texture is owned by the scene, just like a block's strip texture.
        resources.own(strips.mesh,{textures:strips.palette?[strips.palette]:[]});
        selectVilla=()=>{
          for(const plane of roof) { const i=plane.lot; shaded[i]=brickSurfaceOn(plane,lodEye,lodTarget,lodFocal,shaded[i],.048); solid[i]=!shaded[i]; }
          for(const select of controls.roofSelect) select(solid);
          strips.select(shaded);
        };
        strips.mesh.visible=false;
      }
    }
  }
  for (const l of plan.ring) { const c = fixedAt(l.cx, l.cz), P = new CityRecorder(); mass(P, I4, l); c.parts.push(bake(P, lotMatrix(l), [l.cx, l.y, l.cz])); }
  const S0 = newSigns(99, 2048);
  const Q = { put(stuff, frame, pos, size, color, rot, opt) { _p.set(pos[0], pos[1], pos[2]); if (frame) _p.applyMatrix4(frame); const c = fixedAt(_p.x, _p.z); (c.P ||= new CityRecorder()).put(stuff, frame, pos, size, color, rot, opt); } };
  const TOP = .13; // (the streets' surfaces lie up to 11 cm over the ground sheet: what stands on a street stands on that)
  const at = (x, z, ry = 0, dy = 0) => new THREE.Matrix4().makeTranslation(x, plan.height(x, z) + dy + TOP, z).multiply(_r.makeRotationY(ry));
  const inB = (x, z, pad = 0) => x > B.x0 + pad && x < B.x1 - pad && z > B.z0 + pad && z < B.z1 - pad, sr = rng(20261119);
  const walkRoad = (road, step, fn, t0 = 0) => { let run = t0; for (let i = 1; i < road.pts.length; i++) { const a = road.pts[i - 1], b = road.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
    for (; run < l; run += step) fn(a[0] + tx * run, a[1] + tz * run, tx, tz); run -= l; } };
  const crossing = (x, z, road) => { const o = plan.nearRoad(x, z, 1, q => q !== road && q.kind !== 'f' && q.kind !== 'v' && q.kind !== 'x' && q.name !== road.name); return o && o.gap < 1; };
  const poles = [];
  for (const road of plan.roads) {
    await rest();
    const yaw = (tx, tz) => Math.atan2(tx, tz);
    if (road.kind === 't' || road.kind === 'c' || road.kind === 's') {
      walkRoad(road, 1.2, (x, z, tx, tz) => { if (!inB(x, z) || crossing(x, z, road)) return; for (const s of [-1, 1]) { const kx = x - tz * s * (road.half + .08), kz = z + tx * s * (road.half + .08); Q.put('curb', at(kx, kz, yaw(tx, tz)), [0, .07, 0], [.16, .2, 1.19], vary('#9a978f', sr, .07)); } });
      walkRoad(road, 9, (x, z, tx, tz) => { if (!inB(x, z) || crossing(x, z, road)) return; for (const off of road.kind === 's' ? [0] : [-road.half / 2, road.half / 2]) Q.put('paint', at(x - tz * off, z + tx * off, yaw(tx, tz)), [0, .012, 0], [.13, .012, 4], vary('#e4e1d6', sr, .06)); });
      if (road.kind !== 's') walkRoad(road, 2, (x, z, tx, tz) => { if (inB(x, z) && !crossing(x, z, road)) Q.put('paint', at(x, z, yaw(tx, tz)), [0, .012, 0], [.14, .012, 1.96], vary('#d9c66a', sr, .05)); });
      walkRoad(road, 32, (x, z, tx, tz) => { if (!inB(x, z, 4)) return; for (const s of [-1, 1]) { const F = at(x - tz * s * (road.half + 1.4), z + tx * s * (road.half + 1.4), Math.atan2(tz * s, -tx * s));
        Q.put('mround', F, [0, 4.5, 0], [.18, 9, .18], '#5d6466'); Q.put('mround', F, [0, 8.9, .9], [.09, .09, 1.8], '#5d6466'); Q.put('metal', F, [0, 8.85, 1.8], [.4, .14, .8], '#d0d0c8'); Q.put('lamp', F, [0, 8.77, 1.8], [.28, .03, .6], '#fff3d0'); } }, 11);
      // the snow-melting pipe's nozzles down the middle and the rust its water leaves, patches, cracks, manholes (the study's road)
      walkRoad(road, 1.5, (x, z, tx, tz) => { if (!inB(x, z)) return; Q.put('mround', at(x, z), [0, .018, 0], [.1, .02, .1], vary('#6a5442', sr, .1));
        if (sr() < .3) Q.put('paint', at(x + sr.jit(.5), z + sr.jit(.5), yaw(tx, tz) + sr.jit(.3)), [0, .011, 0], [sr.range(.5, 1.3), .01, sr.range(1, 2.6)], vary('#8a6a52', sr, .1).lerp(new THREE.Color('#64666a'), sr.range(.6, .85)));
        if (sr() < .05) Q.put('asphalt', at(x - tz * sr.jit(road.half - 1.5), z + tx * sr.jit(road.half - 1.5), yaw(tx, tz)), [0, .008, 0], [sr.range(1, 2.4), .012, sr.range(1.2, 4)], vary('#4f5154', sr, .08));
        if (sr() < .02) { const F = at(x - tz * sr.jit(road.half - 1), z + tx * sr.jit(road.half - 1)); Q.put('mround', F, [0, .012, 0], [.66, .02, .66], vary('#4b4743', sr, .06)); Q.put('mround', F, [0, .02, 0], [.5, .015, .5], vary('#5c554c', sr, .06)); } });
    } else if (road.kind === 'p') {
      walkRoad(road, 1.25, (x, z) => { if (!inB(x, z)) return; Q.put('mround', at(x, z), [0, .02, 0], [.11, .02, .11], vary('#5f4a3a', sr, .1)); if (sr() < .4) Q.put('paint', at(x + sr.jit(.3), z + sr.jit(.3), sr() * 3), [0, .011, 0], [1, .01, sr.range(.6, 1.4)], vary('#8a6a52', sr, .1).lerp(new THREE.Color('#9a968c'), sr.range(.45, .75))); });
      walkRoad(road, 38, (x, z, tx, tz) => { if (!inB(x, z, 6)) return; if (sr() < .6) bike(Q, at(x - tz * 3.3, z + tx * 3.3, sr() * 6.28, .1), sr); if (sr() < .35) vending(Q, S0, at(x + tz * 3.6, z - tx * 3.6, Math.atan2(-tz, tx), .1), sr, sr() < .5 ? {} : { col: '#d9d2c2', trim: '#8a3a30', text: 'あったか〜い' }); }, 14);
    } else if (road.kind === 'u' && road.name !== '白壁通') {
      walkRoad(road, 31, (x, z, tx, tz) => { if (!inB(x, z, 3) || plan.inDistrict(x, z, 3)) return; const s = road.id % 2 ? 1 : -1, px = x - tz * s * (road.half - .25), pz = z + tx * s * (road.half - .25); const n = plan.nearRoad(px, pz, 1, q => q !== road && (q.kind === 't' || q.kind === 'c' || q.kind === 'p')); if (n && n.gap < n.road.walk + 1) return;
        poles.push({ road: road.id, tops: pole(Q, sr, at(px, pz, yaw(tx, tz)), { light: poles.length % 2 === 0, tr: poles.length % 5 === 1 }) }); }, 9 + road.id % 7 * 3);
      // a back street: the snow-melting nozzles, the side ditch's concrete covers along one edge, patches and cracks
      walkRoad(road, 2.5, (x, z, tx, tz) => { if (!inB(x, z) || plan.inDistrict(x, z, 2)) return; Q.put('mround', at(x, z), [0, .018, 0], [.09, .02, .09], vary('#6a5442', sr, .1));
        if (sr() < .12) Q.put('asphalt', at(x - tz * sr.jit(1.2), z + tx * sr.jit(1.2), yaw(tx, tz)), [0, .008, 0], [sr.range(.8, 1.8), .012, sr.range(1, 3)], vary('#55575a', sr, .08)); });
      walkRoad(road, .62, (x, z, tx, tz) => { if (!inB(x, z) || plan.inDistrict(x, z, 2) || crossing(x, z, road)) return; const s = road.id % 2 ? -1 : 1; Q.put('cut', at(x - tz * s * (road.half - .3), z + tx * s * (road.half - .3), yaw(tx, tz)), [0, .006, 0], [.44, .03, .6], vary(sr() < .12 ? '#7f8588' : '#a7a397', sr, .05, .04), [0, sr.jit(.012), 0]); });
    } else if (road.kind === 'x' && road.name === 'どっぺり坂') { // the flight of steps up the dune, a rail down its middle
      const a = road.pts[0], b = road.pts[road.pts.length - 1], [lo, hi] = plan.height(...a) < plan.height(...b) ? [a, b] : [b, a], y0 = plan.height(...lo), y1 = plan.height(...hi), L = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]), tx = (hi[0] - lo[0]) / L, tz = (hi[1] - lo[1]) / L, n = Math.round((y1 - y0) / .17), ry = Math.atan2(tx, tz);
      for (let i = 0; i < n; i++) { const t = (i + .5) / n, F = new THREE.Matrix4().makeTranslation(lo[0] + tx * L * t, y0 + (y1 - y0) * (i + 1) / n, lo[1] + tz * L * t).multiply(_r.makeRotationY(ry));
        Q.put('cut', F, [0, -.4, 0], [4.2, .8, L / n + .04], vary('#b3ada0', sr, .04, .03)); Q.put('cut', F, [0, .005, -L / n * .4], [4.1, .02, .08], '#8d877c'); if (i % 4 === 0) Q.put('steel', F, [0, .45, 0], [.06, .9, .06], '#7a7d7f'); if (i % 4 === 0 && i + 4 < n) Q.put('steel', sub(F, 0, .9, 0, 0, -Math.atan2(y1 - y0, L)), [0, 0, L / n * 2], [.07, .07, L / n * 4.3], '#8b8e90'); }
    }
  }
  for (let i = 1; i < poles.length; i++) if (poles[i].road === poles[i - 1].road) poles[i - 1].tops.forEach((p, k) => wire(Q, p, poles[i].tops[k], .5, k === 3 ? .02 : .011));
  // 古町十字路 and 西堀's crossing with 柾谷小路: zebras, signals; a bus stop and a post box by the first
  { const masaya = plan.roads.filter(q => q.name === '柾谷小路');
    for (const [name, x0, z0] of [['古町', 0, 0], ['西堀', ...(() => { const w = plan.roads.find(q => q.name === '西堀通り' && q.pts.some(p => Math.abs(p[0]) < 60)); const p = w.pts.reduce((a, q) => Math.abs(q[0]) < Math.abs(a[0]) ? q : a); return [p[0], p[1]]; })()]]) {
      const n = plan.nearRoad(x0, z0, 1, q => masaya.includes(q)); if (!n) continue; const u = [n.tx, n.tz], v = [-n.tz, n.tx], hw = ROAD.t.half, side = name === '古町' ? ROAD.p.half + ROAD.p.walk : ROAD.c.half + 1, yawU = Math.atan2(u[0], u[1]);
      for (const sg of [-1, 1]) for (let t = -hw + .5; t < hw - .3; t += .9) Q.put('paint', at(n.px + u[0] * sg * (side + 1.6) + v[0] * t, n.pz + u[1] * sg * (side + 1.6) + v[1] * t, yawU), [0, .013, 0], [.45, .012, 3], vary('#e4e1d6', sr, .06));
      for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) signal(Q, sr, at(n.px + u[0] * s2 * (side + 3.6) + v[0] * s1 * (hw + .9), n.pz + u[1] * s2 * (side + 3.6) + v[1] * s1 * (hw + .9), 0, .15), Math.atan2(-s1 * v[0], -s1 * v[1]), Math.atan2(-s2 * u[0], -s2 * u[1]) + PI, 2);
      if (name === '古町') { busStop(Q, S0, at(n.px + u[0] * 22 + v[0] * (hw + 1.6), n.pz + u[1] * 22 + v[1] * (hw + 1.6), Math.atan2(-v[0], -v[1]), .15), sr, '古町'); postBox(Q, at(n.px - u[0] * 16 - v[0] * (hw + 1.4), n.pz - u[1] * 16 - v[1] * (hw + 1.4), Math.atan2(v[0], v[1]), .15), sr);
        car(Q, at(n.px + u[0] * 30 + v[0] * 3.6, n.pz + u[1] * 30 + v[1] * 3.6, yawU, .02), sr, { col: '#c9cdd0' }); car(Q, at(n.px - u[0] * 44 - v[0] * 3.4, n.pz - u[1] * 44 - v[1] * 3.4, yawU + PI, .02), sr, { type: 'truck', col: '#e6e5df' }); } } }
  if (S0 !== NO_SIGNS) { S0.end(I4, [0, 0, 0, 1]); const m = signMesh(S0); if (m) group.add(m); }
  for (const c of fixed.values()) { const x = (c.i + .5) * CHUNK, z = (c.j + .5) * CHUNK, y = Math.max(0, plan.height(Math.max(B.x0, Math.min(B.x1, x)), Math.max(B.z0, Math.min(B.z1, z))));
    if (c.P) c.parts.push(bake(c.P, I4, [x, y, z])); group.add(meshesOf(c.parts, `town:fixed:${c.i},${c.j}`)); }
  fixed.clear();

  // ---- the ground: one sheet over the town, its height and surface from the plan, each surface in the season's colour ----
  const SURF = { // spring, summer, autumn, winter (the streets are kept clear of snow by their snow-melting pipes)
    asphalt: ['#64666a', '#606266', '#626367', '#54575b'], lane: ['#7d7c79', '#787774', '#797875', '#a9adb0'], tarmac: ['#595a5d', '#555659', '#57585a', '#b9bdc1'],
    pave: ['#b8a892', '#b5a48f', '#b3a18b', '#9c9890'], pave2: ['#a38a76', '#a08672', '#9f8470', '#8f8a84'], line: ['#dedbd0', '#dedbd0', '#dbd8cd', '#cfd2d2'], walk: ['#aeaaa1', '#aaa69d', '#aaa59b', '#c9ccce'], lot: ['#989287', '#938e83', '#928b80', '#e6eaed'], yard: ['#958d6f', '#878a62', '#8f845e', '#eaeef1'],
    earth: ['#b3a482', '#ad9f7d', '#ae9c78', '#e9edf0'], grass: ['#8fae5c', '#7b9850', '#a39a62', '#eef1f4'], needles: ['#a39a70', '#9a9468', '#a2946a', '#e8ecef'], gravel: ['#bab4a7', '#aea89b', '#b1aa9c', '#eceff2'], water: ['#4a6a70', '#44656a', '#4a6468', '#74868c'],
    lawn: ['#8fae5c', '#7b9850', '#a39a62', '#eef1f4'], moss: ['#6b8a45', '#557a3c', '#68763f', '#e4e9ed'], dune: ['#b7b98a', '#b0b483', '#bbb183', '#eef1f4'], bed: ['#4d4a3c', '#4b4a3a', '#4d4a3c', '#55554c'] };
  const NAMES = Object.keys(SURF), COL = NAMES.map(n => SURF[n].map(h => new THREE.Color(h))), sheets = [];
  const sheet = (x0, x1, z0, z1, step, keepCell, toWorld, name) => {
    const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1, pos = new Float32Array(nx * nz * 3), id = new Uint8Array(nx * nz), tone = new Float32Array(nx * nz), idx = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, [x, z] = toWorld(x0 + i * step, z0 + j * step); pos[k * 3] = x; pos[k * 3 + 1] = plan.height(x, z); pos[k * 3 + 2] = z; id[k] = Math.max(0, NAMES.indexOf(plan.surface(x, z, true)));
      tone[k] = .93 + .07 * Math.sin(x * 1.7 + z * .9) * Math.sin(z * 1.3 - x * .4) + .04 * Math.sin(x * 5.1 + z * 4.3); }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { if (!keepCell(x0 + (i + .5) * step, z0 + (j + .5) * step)) continue; const a = j * nx + i; idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3)); g.setIndex(idx); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 })); mesh.receiveShadow = true; mesh.name = name; mesh.userData.kind = 'ground'; group.add(mesh); sheets.push({ mesh, id, tone }); return mesh;
  };
  const V = plan.villa, D = V.district, inRect = (xl, zl) => xl > D.x0 && xl < D.x1 && zl > D.z0 && zl < D.z1;
  const main = sheet(B.x0, B.x1, B.z0, B.z1, 1.5, (x, z) => !inRect(...V.toVilla(x, z)), (x, z) => [x, z], 'town:ground');
  main.geometry.computeBoundingBox();
  const groundCutout = new THREE.Box3();
  for (const x of [D.x0, D.x1]) for (const z of [D.z0, D.z1]) {
    const [u, v] = V.fromVilla(x, z); groundCutout.expandByPoint(_p.set(u, 0, v));
  }
  const opaqueGround = { core: main.geometry.boundingBox, cutout: groundCutout.expandByScalar(2) };
  sheet(D.x0 - 1.5, D.x1 + 1.5, D.z0 - 1.5, D.z1 + 1.5, .6, () => true, V.fromVilla, 'town:garden').position.y = -.02;
  sheet(B.x0 - 260, B.x1 + 260, B.z0 - 260, B.z1 + 260, 5, (x, z) => !inB(x, z), (x, z) => [x, z], 'town:ground-beyond'); // the land under the town beyond the edge
  // ---- the streets: each a surface of its own over the ground (which carries none), draped on it; where two cross
  // the wider lies over the narrower. One mesh a class, each drawn a little nearer than the last (polygon offset), so
  // no street is lost in the ground's colour or flickers against it at any distance.
  { const LAYERS = ['walk', 'f', 'x', 'v', 'u', 'p', 's', 'c', 't', 'line'], geo = LAYERS.map(() => ({ pos: [], id: [], tone: [], idx: [] })), lift = k => .03 + .01 * LAYERS.indexOf(k);
    const vertex = (G, x, z, y, id) => { G.pos.push(x, plan.height(x, z) + y, z); G.id.push(id); G.tone.push(.95 + .05 * Math.sin(x * .9 + z * .6) * Math.sin(z * .7 - x * .3) + .03 * Math.sin(x * 4.1 + z * 3.3)); return G.pos.length / 3 - 1; };
    const clear = (x, z) => !inRect(...V.toVilla(x, z));
    const strip = (layer, pts, half, surf, offset = 0) => { const G = geo[LAYERS.indexOf(layer)], id = NAMES.indexOf(surf), y = lift(layer), line = [];
      pts.forEach((a, i) => { if (i) { const b = pts[i - 1], n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 2.5); for (let k = 1; k < n; k++) line.push([b[0] + (a[0] - b[0]) * k / n, b[1] + (a[1] - b[1]) * k / n]); } line.push(a); });
      const na = Math.max(1, Math.ceil(half * 2 / 2.5)), rows = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
        return Array.from({ length: na + 1 }, (_, k) => { const o = offset + (k / na * 2 - 1) * half; return vertex(G, p[0] + nx * o, p[1] + nz * o, y, id); }); });
      for (let i = 0; i < line.length - 1; i++) { if (!clear((line[i][0] + line[i + 1][0]) / 2, (line[i][1] + line[i + 1][1]) / 2)) continue; for (let k = 0; k < na; k++) G.idx.push(rows[i][k], rows[i][k + 1], rows[i + 1][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]); }
      if (offset) return; // a round patch at each end and each corner, so the streets join without a notch
      pts.forEach((p, i) => { if (!clear(p[0], p[1])) return; if (i && i < pts.length - 1) { const a = pts[i - 1], b = pts[i + 1], t = Math.abs(Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]))); if (t < .25) return; }
        const c = vertex(G, p[0], p[1], y, id), rim = Array.from({ length: 14 }, (_, k) => vertex(G, p[0] + Math.cos(k / 14 * 6.2832) * half, p[1] + Math.sin(k / 14 * 6.2832) * half, y, id)); for (let k = 0; k < 14; k++) G.idx.push(c, rim[(k + 1) % 14], rim[k]); }); };
    for (const r of [...plan.roads, ...plan.beyond]) { if (r.pts.length < 2) continue;
      if (r.walk > 0) strip('walk', r.pts, r.half + r.walk, r.kind === 'p' ? 'pave' : 'walk');
      strip(r.kind, r.pts, r.half, r.surf);
      if (r.kind === 'u' && r.name !== '白壁通') for (const s of [-1, 1]) strip('line', r.pts, .06, 'line', s * (r.half - .32));   // 路側帯
      if (r.kind === 'p') strip('line', r.pts, 1.25, 'pave2'); }                                                                   // 古町通's middle band of darker paving
    geo.forEach((G, i) => { if (!G.idx.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(G.pos.length), 3)); g.setIndex(G.idx); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -3 * (i + 1) }));
      mesh.receiveShadow = true; mesh.name = 'town:street:' + LAYERS[i]; mesh.userData.kind = 'ground'; mesh.frustumCulled = false; group.add(mesh); sheets.push({ mesh, id: Uint8Array.from(G.id), tone: Float32Array.from(G.tone) }); }); }
  // (the ground is always drawn: it tells the trees' shader where the eye is and how many pixels a metre takes)
  const eye = new THREE.Vector3(), forward = new THREE.Vector3(), local = new THREE.Matrix4();
  let focal = 1000; main.frustumCulled = false;
  main.onBeforeRender = (renderer, scene, camera) => {
    if (camera.isOrthographicCamera) return;
    group.worldToLocal(eye.copy(camera.position)); focal = renderer.domElement.clientHeight / 2 * camera.projectionMatrix.elements[5];
    if (SORT_TREE_DRAWS) camera.getWorldDirection(forward).transformDirection(local.copy(group.matrixWorld).invert());
  };

  // ---- the garden's pond and its clipped azaleas (saito-scene.js draws them so in the map), the sea, the land beyond ----
  const _c = new THREE.Color(), AZ = ['#c9467e', '#4f7a3e', '#7a6436', '#e3e9ec'].map(h => new THREE.Color(h)), azalea = new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true });
  { const pos = [], N = 64, R = 8, yw = V.y + POND.water, edge = a => { let lo = .3, hi = 1.6; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (pondD(POND.x + Math.cos(a) * POND.rx * m, POND.z + Math.sin(a) * POND.rz * m) < 1) lo = m; else hi = m; } return lo + .03; };
    const pt = (a, f) => { const e = edge(a) * f, [x, z] = V.fromVilla(POND.x + Math.cos(a) * POND.rx * e, POND.z + Math.sin(a) * POND.rz * e); return [x, yw, z]; };
    for (let i = 0; i < N; i++) for (let k = 0; k < R; k++) { const a0 = i / N * 6.283, a1 = (i + 1) / N * 6.283, f0 = k / R, f1 = (k + 1) / R; for (const [a, f] of [[a0, f0], [a1, f1], [a1, f0], [a0, f0], [a0, f1], [a1, f1]]) pos.push(...pt(a, f)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const water = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#2f4c44', roughness: .3, envMapIntensity: .3 })); water.receiveShadow = true; water.name = 'town:pond'; group.add(water);
    const base = new THREE.IcosahedronGeometry(1, 2), ap = [], p = new THREE.Vector3(), ar = rng(7);
    for (const { x, z, s } of SHRUBS) for (let k = 0; k < 3; k++) { const ox = x + ar.jit(s * .4), oz = z + ar.jit(s * .4), rr = s * ar.range(.55, .85), y = V.y + villaGround(ox, oz), ca = Math.cos(V.turn), sa = Math.sin(V.turn), [wx, wz] = V.fromVilla(ox, oz);
      for (let i = 0; i < (base.index ? base.index.count : base.attributes.position.count); i++) { p.fromBufferAttribute(base.attributes.position, base.index ? base.index.getX(i) : i); const lx = p.x * rr, lz = p.z * rr * .9; ap.push(wx + lx * ca + lz * sa, y + Math.max(-.1, p.y) * rr * .62, wz - lx * sa + lz * ca); } }
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.Float32BufferAttribute(ap, 3)); ag.computeVertexNormals(); const am = new THREE.Mesh(ag, azalea); am.castShadow = am.receiveShadow = true; am.name = 'town:azaleas'; group.add(am);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: '#5f7f8c', roughness: .35 })); sea.position.set(0, -.6, 0); sea.name = 'town:sea'; group.add(sea);
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: '#8f8c84', roughness: 1 })); // the town's ground going on beyond the edge, landward
    const [sx, sz] = V.fromVilla(0, 4500 - 420); skirt.position.set(sx, -.05, sz); skirt.rotation.y = V.turn; skirt.name = 'town:beyond'; skirt.receiveShadow = true; group.add(skirt); }

  // ---- blocks: a square of the town in full ----
  // The library's trees (b5-scenetrees): one planting a block for the season the weights lean to; the season's turn plants
  // the shown blocks again. The new meshes take their block's render layer at once (scene-switch.js re-lays the scene's
  // layer and world space once a second).
  const treeGain = { value: options.renderer ? MAP_GAIN : ALONE_GAIN }, treeSnow = env.uRoofSnow, treeWind = { ...WIND, time: { value: 0 } };
  const SEASON_NAMES = ['spring', 'summer', 'autumn', 'winter'], seasonNow = () => SEASON_NAMES[season.indexOf(Math.max(...season))];
  const regrow = (set, name) => {
    if (set.season === name) return; set.season = name;
    const next = buildAsset('tree-grove', { stems: set.stems, variants: 3 }, makeContext({ seed: set.seed, season: name, gain: treeGain, snow: treeSnow, wind: treeWind })).object;
    for (const o of set.group.children.slice()) freeTrees(o);
    next.traverse(o => { o.layers.mask = set.group.layers.mask; }); set.group.add(next);
    if (set.group.parent) next.updateWorldMatrix(true, true);
  };
  const season = [0, 1, 0, 0], leafU = { uAutumn: { value: 0 }, uSpring: { value: 0 } }, shown = new Set(), grassShown = new Set();
  let casterRevision = 0;
  // the study's leaf material for the trees that change with the year: young green in spring, the autumn's colours
  const yearly = src => { const m = src.clone(); m.onBeforeCompile = (sh, rd) => { src.onBeforeCompile(sh, rd); townLeafNodes(sh); Object.assign(sh.uniforms, leafU);
      sh.fragmentShader = 'uniform float uAutumn, uSpring;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `{ float lfL = dot(diffuseColor.rgb, vec3(.3, .59, .11));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.2, .82) + vec3(.03, .05, 0.), uSpring * .8);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(lfL * 2.5, lfL * 1.35, lfL * .3), vec3(lfL * 2.4, lfL * .62, lfL * .28), smoothstep(.2, .5, lfL)), uAutumn * .92); }
#include <roughnessmap_fragment>`); };
    m.customProgramCacheKey = () => 'town-yearly-leaves'; return m; };
  const applyTreeVisibility = set => {
    if (set.grove) return;
    const { uEye: { value: eye }, uFocalPx: { value: focal }, uTierPx: { value: cut }, uTierMode: { value: mode } } = TREE_U;
    const near = CPU_TREE_TIERS || !TREE_CULL || treeBatchMayUseNear(set.trees, eye, focal, cut.x, mode);
    for (const m of set.group.children) {
      const tier = m.userData.townTreeTier;
      const state = tier ? treeDrawTier(tier, eye, focal, cut, mode) : null;
      m.visible = (!m.userData.deciduous || season[3] < .5) && (state ? state !== 'hidden' : (!m.userData.nearOnly || near));
      if (treePool && tier && m.geometry.isInstancedBufferGeometry) { m.visible = false; continue; }
      if (SORT_TREE_DRAWS && tier && m.visible) {
        // Buildings and terrain keep their existing order. Opaque tree batches
        // then run front-to-back rather than changing order by material ID.
        const d = (tier.x - eye.x) * forward.x + (tier.y + tier.height * .5 - eye.y) * forward.y + (tier.z - eye.z) * forward.z;
        m.renderOrder = 1 + Math.max(0, d);
      }
      const mats = set.stable?.get(m);
      if (mats && m.visible) {
        const solid = state === 'solid';
        m.material = solid ? mats.solid : mats.blend;
        m.customDepthMaterial = solid ? mats.solidDepth : mats.depth;
      }
    }
  };
  async function loadBlock(b) {
    resources.check();
    const out = new THREE.Group(), rest = breather(() => resources.check()), parts = [], sets = [], materials = [], textures = [], owners = [], mids = [], selections = [], entry = { sets, out };
    out.visible = false;
    const setVisible = visible => {
      if (visible === out.visible) return;
      out.visible = visible; casterRevision++;
    };
    const record = (part, owner = null) => { parts.push(part); owners.push(owner); };
    const facade = thinFacades || thinRoofs || surfaceFacades || thinBoards ? {geometries:[],select:[],tileSelect:[],roofSelect:[],boardSelect:[],lots:b.lots} : null;
    const brickBands=[], roofPlanes=[], boardPlanes=[]; let walls=0;
    const recordRoof = (planes,matrix,lot,tint) => (planes || []).map(data => {
      const id=roofPlanes.length;
      roofPlanes.push({...roofCourseSurface(data,matrix),id,lot,tint});
      return {id,data};
    });
    const recordBoards=(bands,parts,lot,tier)=>(bands || []).map(data=>{
      const id=boardPlanes.length;
      boardPlanes.push({...boardFrontSurface(parts.wallBoard[tier],data),id,lot});
      return {id,data};
    });
    const dispose = resources.own(out, { materials, textures, geometries: facade?.geometries, onDispose(g) { setVisible(false); shown.delete(entry); g.traverse(o => { if (o.userData.pieces) pieces -= o.userData.pieces; }); } });
    try {
    const S = newSigns(500 + b.i * 31 + b.j, 2048); out.name = 'town:block:' + b.key;
    for (let i = 0; i < b.lots.length; i++) {
      const l = b.lots[i], foot = [l.cx, l.y, l.cz], middle = useMiddle && l.mass;
      if (l.house) { // the map's piece-built house, its yard and the ground at its foot (templates in u, a hundredth of a unit each)
        const h = l.house, hw = Math.max(l.W, h.bw + 1.4) / 2, hd = Math.max(l.D, h.bd + 1.4) / 2, site = { road: 1, n: h.n, rect: { x0: -hw, x1: hw, z0: -hd, z1: hd } };
        const M = new THREE.Matrix4().makeTranslation(l.cx, l.y - .9, l.cz).multiply(_r.makeRotationY(l.ry)).multiply(_s.makeScale(100, 100, 100));
        const tint = {}; for (const [k, role] of [['wall', ROLE.wall], ['boards', ROLE.boards], ['roof', ROLE.roof], ['timber', ROLE.timber]]) { const a = new THREE.Color(h.tint[k]), b = new THREE.Color(ROLE_REF[role]); tint[role] = [a.r / b.r, a.g / b.g, a.b / b.b]; }
        const shell = middle && !thinRoofs ? traditionalRoof(h) : null, reducedRoof = !!shell?.indices.length;
        const t=pieceTemplate(h.type,h.form,h.tone,h.metal,thinRoofs,thinBoards), metres=M.clone().scale(new THREE.Vector3(.01,.01,.01));
        const roofBands=recordRoof(t.roofCourses,metres,i,tint[ROLE.roof]), detailed=bakeHouse(t,M,tint,foot,1,3);
        record(detailed,{lot:i,middle:reducedRoof,roofOnly:true,roofBands,boardBands:recordBoards(t.boardBands,detailed,i,1)});
        for (const extra of [yardTemplate(h.type,h.form,site),groundTemplate(h.type,h.form,site)]) if (extra) record(bakeHouse(extra,M,{},foot,1,3));
        if (reducedRoof) mids.push({shell,matrix:metres,lot:i,tint:tint[ROLE.roof]});
      } else { const shell = middle ? new MiddleShell() : null, P = shell ? new TownCityRecorder(shell) : new CityRecorder(), M = lotMatrix(l);
        P.separateFacadeTiles = thinFacades || surfaceFacades; P.separateRoofTiles = thinRoofs;
        P.surfaceTileRim = surfaceTileRim;
        if (thinRoofs) P.roofCourses=[];
        if (thinBoards) P.boardBands=[];
        const bands = [], faceIds = new Map();
        if (surfaceFacades) P.tileBand = data => {
          if(!faceIds.has(data.f)) faceIds.set(data.f,walls++);
          const band={id:brickBands.length, wall:faceIds.get(data.f), lot:i, matrix:M, data};
          bands.push(band); brickBands.push(band);
        };
        recordTownLot(l, P, S);
        if (shell?.indices.length) mids.push({shell,matrix:M,lot:i});
        const detailed=bake(P,M,foot);
        record(detailed,{lot:i,middle:!!shell?.indices.length,bands,roofBands:recordRoof(P.roofCourses,M,i),boardBands:recordBoards(P.boardBands,detailed,i,0)}); if (S !== NO_SIGNS) endSigns(S, M, foot); }
      await rest();
    }
    const built = meshesOf(parts, 'town:full:' + b.key, useMiddle || facade ? owners : null, selections, facade); out.add(...built.children.slice());
    const mid = midMat && middleMesh(mids, b.sphere, midMat, palette => middleMaterial(U, palette));
    if (mid) { if (mid.palette) textures.push(mid.palette); mid.mesh.name = 'town:middle:' + b.key; out.add(mid.mesh); }
    const brick = brickSurfaces(brickBands,b.sphere,U.uRoofSnow,brickBake);
    if (brick) { textures.push(brick.texture); brick.mesh.name='town:brick-surface:'+b.key; out.add(brick.mesh); }
    const roofs=thinRoofs && middleMesh(roofPlanes.map(p=>({...p,lot:p.id})),b.sphere,midMat,p=>middleMaterial(U,p));
    if (roofs) { if (roofs.palette) textures.push(roofs.palette); roofs.mesh.name='town:roof-surface:'+b.key; out.add(roofs.mesh); }
    const boards=thinBoards && middleMesh(boardPlanes.map(p=>({...p,lot:p.id})),b.sphere,boardMat);
    if(boards) { boards.mesh.name='town:board-surface:'+b.key; out.add(boards.mesh); }
    const wallMode=[], eligible=[], brickGeom=[], brickShade=[], roofGeom=[], roofShade=[], boardGeom=[], boardShade=[], full=[], reduced=[], enabled=new Set(mids.map(m=>m.lot));
    full[-1]=brickGeom[-1]=roofGeom[-1]=boardGeom[-1]=true;
    entry.select = () => {
      if (facade) for (const select of facade.select) select();
      if (!mid && !brick && !roofs && !boards) return;
      for (let i=0; i<b.lots.length; i++) { full[i]=!enabled.has(i) || lotFull(b.lots[i],lodEye,lodTarget,lodFocal,full[i]); reduced[i]=!full[i]; }
      for (const select of selections) select(full);
      mid?.select(reduced);
      if (brick) {
        eligible.fill(true); for(let i=eligible.length;i<walls;i++) eligible[i]=true;
        for (const frame of brick.frames) {
          const {wall}=brickBands[frame.id];
          if (!brickSurfaceOn(frame,lodEye,lodTarget,lodFocal,wallMode[wall])) eligible[wall]=false;
        }
        for (let i=0;i<walls;i++) wallMode[i]=eligible[i];
        for (const {id,lot,wall} of brickBands) {brickShade[id]=full[lot] && wallMode[wall]; brickGeom[id]=full[lot] && !wallMode[wall];}
        for (const select of facade.tileSelect) select(brickGeom);
        brick.select(brickShade);
      }
      if (roofs) {
        for(const plane of roofPlanes) { const {id,lot}=plane;
          roofShade[id]=full[lot] && brickSurfaceOn(plane,lodEye,lodTarget,lodFocal,roofShade[id],.048);
          roofGeom[id]=full[lot] && !roofShade[id];
        }
        for(const select of facade.roofSelect) select(roofGeom);
        roofs.select(roofShade);
      }
      if(boards) {
        for(const plane of boardPlanes) {
          const {id,lot}=plane, active=b.lots[lot].house || full[lot];
          boardShade[id]=active && brickSurfaceOn(plane,lodEye,lodTarget,lodFocal,boardShade[id],.035);
          boardGeom[id]=active && !boardShade[id];
        }
        for(const select of facade.boardSelect) select(boardGeom);
        boards.select(boardShade);
      }
    };
    entry.select();
    const sm = S !== NO_SIGNS && signMesh(S); if (sm) out.add(sm);
    if (b.trees.length) { await rest(4); // the asset library's trees at the plan's places, grown for the season showing
      const set = { grove: true, stems: toStems(b.trees), seed: 900 + b.i * 71 + b.j * 13, group: new THREE.Group(), season: null };
      set.group.name = 'town:trees:' + b.key; regrow(set, seasonNow()); out.add(set.group); sets.push(set); }
    return { group: out, setFade(k) { setVisible(k >= .5); },
      dispose, update() {}, entry, ready() { resources.check(); shown.add(entry); for (const set of sets) if (set.grove) regrow(set, seasonNow()); } };
    } catch (error) { dispose(); throw error; }
  }
  // where grass grows and how: [how thick, how tall, how lush] by the ground's surface; nothing on paving or under a building
  const GROW = { lawn: [.97, .2, .82], moss: [.5, .1, .9], grass: [.95, .45, .75], dune: [.85, .8, .5], needles: [.42, .6, .4], yard: [.62, .5, .6], earth: [.28, .4, .4], gravel: [.1, .3, .5] };
  const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); }, patch = (x, z) => .5 + .5 * Math.sin(x * .9 + Math.sin(z * .7) * 1.7) * Math.sin(z * 1.1 - x * .35);
  const streetTrees = plan.trees.filter(t => t.street);
  function growAt(x, z, lots) {
    const s = plan.surface(x, z); let g = GROW[s];
    if (!g) { if ((s === 'walk' || s === 'pave') && streetTrees.some(t => Math.abs(t.x - x) < 1.1 && Math.abs(t.z - z) < 1.1 && Math.hypot(t.x - x, t.z - z) < 1.05)) g = [.85, .45, .7];             // round a street tree's foot
      else if (s === 'lot') { const n = plan.nearRoad(x, z, 1, q => q.kind === 'u' || q.kind === 'v'); if (n && n.gap > 0 && n.gap < .9 && patch(x * 2.3, z * 2.3) > .45) g = [.6, .55, .5]; else if (patch(x * .6, z * .6) > .86) g = [.5, .6, .45]; } // a street's verge, a vacant corner
      if (!g) return null; }
    else if (s === 'yard' || s === 'needles' || s === 'gravel' || s === 'earth') { const p = patch(x, z); if (p < .3) return null; g = [g[0] * Math.min(1, p * 1.5), g[1], g[2]]; }
    for (const l of lots) { const dx = x - l.cx, dz = z - l.cz, c = Math.cos(l.ry), sn = Math.sin(l.ry), u = dx * c - dz * sn, v = dx * sn + dz * c, hw = (l.house ? Math.max(l.W, l.house.bw) : l.W) / 2 + .2, hd = (l.house ? Math.max(l.D, l.house.bd) : l.D) / 2 + .2; if (Math.abs(u) < hw && Math.abs(v) < hd) return null; }
    return g;
  }
  const tileLots = (cx, cz) => plan.lots.filter(l => l.fn !== 'templeGrounds' && l.fn !== 'shrineGrounds' && Math.abs(l.cx - cx) < TILE / 2 + 22 && Math.abs(l.cz - cz) < TILE / 2 + 22), grows = new Map();
  const tileGrows = (i, j) => { const k = i + ',' + j; if (!grows.has(k)) { const cx = (i + .5) * TILE, cz = (j + .5) * TILE, lots = tileLots(cx, cz); let n = 0; for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) if (growAt(cx + (a - 5.5) * TILE / 12, cz + (b - 5.5) * TILE / 12, lots)) n++; grows.set(k, n >= 3); } return grows.get(k); };
  async function loadGrass(i, j, dense = 1) {
    resources.check();
    const out = new THREE.Group(), textures = []; let entry;
    const dispose = resources.own(out, { textures, onDispose() { grassShown.delete(entry); } });
    try {
    const cx = (i + .5) * TILE, cz = (j + .5) * TILE, y0 = plan.height(cx, cz), N = 192, data = new Float32Array(N * N * 4), lots = tileLots(cx, cz), rest = breather(() => resources.check());
    for (let b = 0; b < N; b++) { for (let a = 0; a < N; a++) { const x = cx + ((a + .5) / N - .5) * TILE, z = cz + ((b + .5) / N - .5) * TILE, g = growAt(x, z, lots), k = (b * N + a) * 4;
      data[k] = g ? g[1] : 0; data[k + 1] = g ? g[0] : 0; data[k + 2] = g ? g[2] + (hash(Math.floor(x / 3), Math.floor(z / 3)) - .5) * .25 : 0; data[k + 3] = plan.height(x, z) - y0 + .5; } if (b % 2 === 1) await rest(5); }
    const mask = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType); textures.push(mask); mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.wrapS = mask.wrapT = THREE.ClampToEdgeWrapping; mask.needsUpdate = true;
    const field = { mask, sample(x, z) { const g = growAt(cx + x, cz + z, lots); return { dens: g ? g[0] : 0, tall: g ? g[1] : 0, h: plan.height(cx + x, cz + z) - y0 }; } };
    const grid = dense ? 560 : 320, bladeIndices = GRASS_BATCH ? await packedGrassCells(data, N, grid, rest, GRASS_THIN, GRASS_REJECT_HASH) : null;
    const sides = 4, clusters = GRASS_CLUSTERS && bladeIndices?.length && !GRASS_THIN ? groupGrassCells(bladeIndices, grid, sides) : null;
    const grass = makeGrass(field, { grid, bladeIndices: clusters ? clusters[0].ids : bladeIndices, thinning: GRASS_THIN, skipEmpty: GRASS_SKIP_EMPTY }); out.add(grass.mesh);
    if (bladeIndices && GRASS_THIN) {
      const localToView = new THREE.Matrix4(), drawing = new THREE.Vector2();
      let lo = 0, hi = 0;
      for (let i = 3; i < data.length; i += 4) { lo = Math.min(lo, data[i] - .5); hi = Math.max(hi, data[i] - .5); }
      grass.mesh.onBeforeRender = (renderer, scene, camera) => {
        if (!camera.isPerspectiveCamera) return;
        const m = localToView.multiplyMatrices(camera.matrixWorldInverse, out.matrixWorld).elements;
        // Closest depth of the entire patch, padded for blade height and wind. Use
        // the whole blade width (.15 m), not half-width or eye-to-patch distance.
        const depth = -m[14] - (Math.abs(m[2]) + Math.abs(m[10])) * (TILE / 2 + 3) - Math.max(m[6] * (lo - 1), m[6] * (hi + 3));
        const scale = Math.hypot(m[2], m[6], m[10]);
        const pixels = .15 * scale * renderer.getDrawingBufferSize(drawing).y / 2 * camera.projectionMatrix.elements[5] / Math.max(.01 * scale, depth);
        const rate = grassBudget(pixels);
        grass.mesh.geometry.instanceCount = Math.ceil(bladeIndices.length * rate);
        grass.uniforms.uGrassBudget.value = rate;
        grass.uniforms.uGrassWidth.value = Math.max(1, Math.min(1 / Math.sqrt(rate), .95 / pixels));
      };
    }
    const flowers = await buildFlowers(field, 300 + i * 17 + j * 5, 1400, rest); out.add(flowers); out.name = `town:grass:${i},${j}`;
    out.position.set(cx, y0, cz); grass.uniforms.uOrigin.value.set(cx, cz); grass.mesh.frustumCulled = true; grass.mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), TILE * .72 + 8);
    if (OCCLUDE || clusters) {
      let lo = 0, hi = 0;
      for (let i = 3; i < data.length; i += 4) { lo = Math.min(lo, data[i] - .5); hi = Math.max(hi, data[i] - .5); }
      // Expand for wind and the tallest permitted tuft. The stored mask spans
      // the whole old tile, so height bounds also cover its bilinear samples.
      const bound = (mesh, x, z, side) => {
        mesh.boundingBox = new THREE.Box3(new THREE.Vector3(x - 3, lo - 1, z - 3), new THREE.Vector3(x + side + 3, hi + 3, z + side + 3));
        mesh.intersectsFrustum = intersectsTownBounds;
      };
      if (!clusters) bound(grass.mesh, -TILE / 2, -TILE / 2, TILE);
      else for (let i = 0; i < clusters.length; i++) {
        const { x, z, ids } = clusters[i], side = TILE / sides;
        const mesh = i ? grass.mesh.clone() : grass.mesh;
        if (i) {
          mesh.geometry = grass.mesh.geometry.clone();
          mesh.geometry.setAttribute('aGrassId', new THREE.InstancedBufferAttribute(ids, 1));
          mesh.geometry.instanceCount = ids.length; out.add(mesh);
        }
        bound(mesh, x * side - TILE / 2, z * side - TILE / 2, side);
      }
    }
    flowers.frustumCulled = true; flowers.geometry.boundingSphere = grass.mesh.geometry.boundingSphere; out.visible = season[3] < .5;
    entry = { grass, out };
    return { group: out, setFade(k) { out.visible = k >= .5 && season[3] < .5; }, ready() { resources.check(); grassShown.add(entry); }, dispose };
    } catch (error) { dispose(); throw error; }
  }
  const lodEye = [0,1e6,0], lodTarget = [0,0,0]; let lodFocal = 0;
  const blocks = { fade: .5, keep: 6, atOnce: 1,
    wanted(view) { if (resources.closed) return []; const tx = X(view.target), tz = Z(view.target), out = [];
      if (useMiddle || thinFacades || thinRoofs || surfaceFacades || thinBoards) {
        const ex = X(view.eye), ey = view.eye.y ?? view.eye[1], ez = Z(view.eye), ty = view.target.y ?? view.target[1], fp = view.focalPx ?? focal;
        if (lodEye[0] !== ex || lodEye[1] !== ey || lodEye[2] !== ez || lodTarget[0] !== tx || lodTarget[1] !== ty || lodTarget[2] !== tz || lodFocal !== fp) {
          lodEye[0] = ex; lodEye[1] = ey; lodEye[2] = ez; lodTarget[0] = tx; lodTarget[1] = ty; lodTarget[2] = tz; lodFocal = fp;
          selectVilla?.();
          for (const e of shown) e.select();
        }
      }
      // (a block is laid piece by piece only as near as its pieces can be seen: within NEAR of the point in view while the camera
      // is within PIECES_FULL of it, a smaller circle from farther off, none from PIECES_NONE, where a roof tile is under two pixels.
      // Measured 11-18: laid in full whatever the distance, eleven blocks were 60 to 70 million triangles with their shadows)
      const near = NEAR * Math.max(0, Math.min(1, (PIECES_NONE - view.distance) / (PIECES_NONE - PIECES_FULL)));
      for (const b of blocksOf.values()) { const d = Math.hypot(b.cx - tx, b.cz - tz); if (d < near && (b.lots.length || b.trees.length) && (d < BLOCK || view.sees(b.cx - BLOCK * .7, b.cz - BLOCK * .7, b.cx + BLOCK * .7, b.cz + BLOCK * .7))) out.push([d, b.key]); } // (and only where the camera looks, the block under the point in view always)
      if (view.distance < GRASS_SEEN) for (let i = Math.floor((tx - GRASS) / TILE); i <= Math.floor((tx + GRASS) / TILE); i++) for (let j = Math.floor((tz - GRASS) / TILE); j <= Math.floor((tz + GRASS) / TILE); j++) {
        const d = Math.hypot((i + .5) * TILE - tx, (j + .5) * TILE - tz); if (d < GRASS && tileGrows(i, j)) out.push([d + 15, `g:${i},${j},${d < GRASS_DENSE ? 1 : 0}`]); } // (the patches round the nearest one a third as thick: the study's 313,600 blades to a patch only under the point in view)
      return out.sort((a, b) => a[0] - b[0]).map(q => q[1]); },
    async load(key) { resources.check(); const made = key.startsWith('g:') ? await loadGrass(...key.slice(2).split(',').map(Number)) : await loadBlock(blocksOf.get(key));
      try { made.ready(); return made; } catch (error) { made.dispose(); throw error; } },
    onFade(key, k) { const b = blocksOf.get(key), visible = k < .5; if (b && b.far.visible !== visible) { b.far.visible = visible; casterRevision++; } } };

  const setSeason = w => { if (resources.closed) return; for (let i = 0; i < 4; i++) season[i] = w[i];
    for (const s of sheets) { const c = s.mesh.geometry.attributes.color;
      for (let k = 0; k < s.id.length; k++) { const q = COL[s.id[k]], t = s.tone[k]; c.array[k * 3] = (q[0].r * w[0] + q[1].r * w[1] + q[2].r * w[2] + q[3].r * w[3]) * t; c.array[k * 3 + 1] = (q[0].g * w[0] + q[1].g * w[1] + q[2].g * w[2] + q[3].g * w[3]) * t; c.array[k * 3 + 2] = (q[0].b * w[0] + q[1].b * w[1] + q[2].b * w[2] + q[3].b * w[3]) * t * .98; }
      c.needsUpdate = true; }
    azalea.color.copy(AZ[0]).multiplyScalar(w[0]).add(_c.copy(AZ[1]).multiplyScalar(w[1])).add(_c.copy(AZ[2]).multiplyScalar(w[2])).add(_c.copy(AZ[3]).multiplyScalar(w[3]));
    leafU.uAutumn.value = w[2]; leafU.uSpring.value = w[0]; for (const e of shown) for (const s of e.sets) { if (s.grove) regrow(s, seasonNow()); else applyTreeVisibility(s); } for (const e of grassShown) e.out.visible = w[3] < .5; };
  setSeason([0, 1, 0, 0]);
  group.updateMatrixWorld(true);

  const villa = V.fromVilla(0, 0), gate = V.fromVilla(22, 16), stair = plan.roads.find(q => q.name === 'どっぺり坂')?.pts || [[160, -760]];
  const views = { // { p: camera, t: what it looks at }
    all: { p: [520, 520, 420], t: [170, 0, -300] }, cross: { p: [-38, 26, 44], t: [4, 3, -2] }, arcade: { p: [-46, 1.7, -4.6], t: [0, 2.2, -4.6] }, street: { p: [52, 30, 2], t: [150, 2, 0] }, entry: { p: [-150, 46, 120], t: [-10, 2, 0] },
    temples: { p: [130, 60, -20], t: [180, 3, -110] }, wall: { p: [gate[0] + 42, V.y + 9, gate[1] + 26], t: [gate[0], V.y + 3, gate[1] - 8] }, garden: { p: [villa[0] - 30, V.y + 30, villa[1] + 44], t: [villa[0] - 4, V.y + 2, villa[1] - 12] },
    lawn: (() => { const a = V.fromVilla(24, -9), b = V.fromVilla(2, -17); return { p: [a[0], V.y + 2.6, a[1]], t: [b[0], V.y + 1.1, b[1]] }; })(),
    stair: { p: [stair[0][0] - 34, 62, (stair[0][1] + stair[stair.length - 1][1]) / 2 + 10], t: [stair[0][0], 13, (stair[0][1] + stair[stair.length - 1][1]) / 2] }, dune: { p: [villa[0] + 150, 70, villa[1] - 60], t: [villa[0], 10, villa[1] - 60] } };
  const info = { ms: Math.round(performance.now() - t0), get pieces() { return pieces; }, lots: plan.lots.length, beyond: plan.ring.length, trees: plan.trees.length, blocks: blocksOf.size, get full() { return shown.size; }, get grass() { return grassShown.size; }, cross: [0, 0], villa };
  const eyePos = new THREE.Vector3(), dir = new THREE.Vector3(), drawing = new THREE.Vector2(), clip = new THREE.Frustum(), clipMatrix = new THREE.Matrix4();
  let depthQueries = null;
  function occlude(camera, renderer, blocks, origin) {
    if (Math.abs(camera.getWorldDirection(dir).y) > .45) { depthQueries?.reset(); return null; }
    depthQueries ||= renderer.isWebGPURenderer ? new NativeTownDepthQueries(renderer) : new TownDepthQueries(renderer);
    const { x: width, y: height } = renderer.getDrawingBufferSize(drawing);
    if (depthQueries.begin(camera, group.matrixWorld, casterRevision, width, height)) {
      group.worldToLocal(eyePos.copy(camera.position));
      clip.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const possible = [], candidates = [];
      const scan = mesh => {
        if (!mesh.boundingBox || !(mesh.userData.pieces || mesh.parent?.name === 'trees' || mesh.name === 'grass') || !mesh.intersectsFrustum(clip)) return;
        const triangles = (mesh.geometry.index?.count || mesh.geometry.attributes.position.count) / 3 * (mesh.count ?? mesh.geometry.instanceCount ?? 1);
        if (triangles >= 3000) candidates.push({ mesh, triangles });
        const data = mesh.instanceMatrix?.array;
        for (const i of mesh.userData.occluders || []) {
          const d = (data[i + 12] - eyePos.x) ** 2 + (data[i + 14] - eyePos.z) ** 2;
          if (d < 80 ** 2) possible.push({ d, mesh, data, i });
        }
      };
      group.traverseVisible(scan);
      for (const { block } of blocks) block.group.traverseVisible(scan);
      possible.sort((a, b) => a.d - b.d); candidates.sort((a, b) => b.triangles - a.triangles);
      const blockers = possible.slice(0, 48).flatMap(({ mesh, data, i }) => {
        const matrix = OCCLUDER_BOUNDS
          ? townOccluderMatrix(data,i,mesh.geometry.getAttribute('aPw').getX(i/16))
          : new THREE.Matrix4().fromArray(data,i);
        return matrix ? [matrix.premultiply(mesh.matrixWorld)] : [];
      });
      depthQueries.run(camera, blockers, candidates.slice(0, 64).map(x => x.mesh), OCCLUDER_BOUNDS);
    }
    if (!depthQueries.hidden.size) return null;
    // Keep casters in the light pass. Only skip opaque main-camera submissions.
    if (renderer.isWebGPURenderer) {
      const previous=renderer.getRenderObjectFunction(), draw=previous || renderer.renderObject;
      renderer.setRenderObjectFunction(function(object,world,view,...args) {
        if(view!==camera || world!==origin || !depthQueries.hidden.has(object)) draw.call(renderer,object,world,view,...args);
      });
      return () => renderer.setRenderObjectFunction(previous);
    }
    const render = renderer.renderBufferDirect, hidden = depthQueries.hidden;
    renderer.renderBufferDirect = function (view, scene, g, m, object) {
      if (view !== camera || scene !== origin || !hidden.has(object)) return render.apply(this, arguments);
    };
    return () => { renderer.renderBufferDirect = render; };
  }
  const eyeClip = new THREE.Frustum(), shadowClip = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
  function prepareTreeDraw(camera, shadowCamera) {
    const active = [];
    const frustum = (f, c) => f.setFromProjectionMatrix(viewProjection.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    frustum(eyeClip, camera); if (shadowCamera) frustum(shadowClip, shadowCamera);
    const { uEye: { value: eye }, uFocalPx: { value: focal }, uTierPx: { value: cut }, uTierMode: { value: mode } } = TREE_U;
    for (const { sets, out } of shown) {
      if (!out.parent || !out.visible) continue;
      for (const set of sets) for (const mesh of set.group.children) {
        const root = mesh.userData.townTreeTier;
        if (!root || !mesh.geometry.isInstancedBufferGeometry || (mesh.userData.deciduous && season[3] >= .5)) continue;
        const state = treeDrawTier(root, eye, focal, cut, mode);
        if (state === 'hidden' || (shadowCamera && !mesh.intersectsFrustum(eyeClip) && !(mesh.castShadow && mesh.intersectsFrustum(shadowClip)))) continue;
        const solid = state === 'solid' && SOLID_TREE_TIERS, mats = set.stable?.get(mesh);
        if (mats) { mesh.material = solid ? mats.solid : mats.blend; mesh.customDepthMaterial = solid ? mats.solidDepth : mats.depth; }
        active.push({ mesh, solid });
      }
    }
    treePool.update(active);
  }
  return { group, env, views, info, blocks, setSeason, heightAt: plan.height, opaqueGround, occlude: OCCLUDE ? occlude : null,
    prepareDraw: treePool ? prepareTreeDraw : null,
    shadowStamp(frustum) {
      // Wood and cards sway in their depth shaders, even without a leaf atlas
      // or a close tier. Don't cache if any can reach this light's picture.
      for (const { sets, out } of shown) if (out.visible && out.parent) {
        for (const set of sets) for (const mesh of set.group.children) {
          if (treePool && mesh.geometry.isInstancedBufferGeometry) return null;
          if (mesh.visible && mesh.castShadow && (!mesh.frustumCulled || !mesh.intersectsFrustum || mesh.intersectsFrustum(frustum))) return null;
        }
      }
      return casterRevision;
    },
    update(t, e) { if (resources.closed) return; U.uPieceTime.value = 10 + (t || 0); treeWind.time.value = t || 0; TREE_U.uTime.value = t || 0; TREE_U.uEye.value.copy(eye); TREE_U.uFocalPx.value = focal; if (e?.sunDir) TREE_U.uSunW.value.copy(e.sunDir);
      if (TREE_CULL) for (const e of shown) for (const s of e.sets) applyTreeVisibility(s);
      for (const g of grassShown) g.grass.uniforms.uTime.value = t || 0; },
    dispose() { depthQueries?.dispose(); treePool?.dispose(); resources.dispose(); } };
  } catch (error) { resources.dispose(); throw error; }
}
