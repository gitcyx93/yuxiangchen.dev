import { freezeStaticMatrices } from './static-matrices.js';
import { assetURL } from './asset-url.js';
import { fetchResource, resourceFailure, withDeadline } from './resource-loader.js';
import { TERRAIN_INSET, sampleElevation, sampleSurface, sampleGroundHeight, boundaryVertices, stitchBoundary, surfaceBorderWeights, blendSurfaceBorder, inheritSurfaceContext, linearizeBoundary, auditBoundary } from './terrain-surface.js';
// The land's relief. Mountains are part of the ground itself: one height above the land's top face for every point
// (heightAt), shared by everything that stands on the ground — trees, houses, close-ups, place models, labels — so
// nothing is buried in a slope or floats over a valley. The shape comes from data/relief.json: overlapping rounded
// summits that join into ridges and saddles (after GPT's Sado relief); stylised, not survey data.
// Where it applies (grids in relief.json, Sado for now) a faceted, low-poly surface is drawn with the ground's own
// material, so paddies, woods and towns run up the slopes, which then turn to the season's mountain colour
// (ground.js); each facet catches the light on its own, so the mountains read as solid. The flat top of the land slab stays underneath. The surface sinks to
// nothing toward the shore. Built landmarks use local level ground; landscape
// sites retain the slope, with only small arrival courts and paths shaped into it.
import * as THREE from 'three';
import { scene, renderer, camera, sun, P, lonOf, latOf, SURF } from './scene.js';
import { LITE } from './quality.js';
import { ART } from './art.js';
import { staticSurfaceRegistration } from './native-static-surface.js';
import { NATIVE_MAP_REQUESTED } from './native-map/registry.js';
import { registerNativeGround } from './native-map/land-source.js';
import { W100 } from './water-map.js';
import { D, SPOTS, anchorOf } from './data.js';
import { inPref, onLand, spotRadius, topMat } from './world.js';
import { OUTSIDE_PEAKS, peakHeight } from './terrain-peaks.js';
import { arrivalPads } from './terrain-sites.js';
import { isScenicSite, prepareScenicTerrain, scenicHeightAt, rectangleDistance, scenicSmooth } from './scenic-terrain.js';

import { buildCachedSurface, fineResidual, bakingTerrain } from './fine-surface.js';
const grids = [];
let gridSpecs = [];
export const terrainBakeData = () => grids;

// The mainland's relief comes from real elevations (tools/build_relief_dem.py -> data/relief-dem.png, metres per grey
// level in data/relief-dem.json), so the hills and ranges are where they really are; Sado keeps its drawn summits.
// Beyond Niigata the land is a plain white model of the terrain (user 11-06): coarse real elevations over the whole
// region (tools/build_relief_beyond.py -> data/relief-beyond.png, about 2 km), drawn as one surface round the mainland grid.
const DEM = { meta: null, e: null }, BEYOND = { meta: null, e: null };
// the named mountains beyond Niigata (terrain-peaks.js) are sculpted into the height field itself, not a second mesh that
// cuts through the ground (PR #9); a peak's foot may cross the border, which changes the paint, not the height
let outsidePeaks = [];
const outsideHeight = (lon, lat, base) => { const [x, z] = P(lon, lat); return peakHeight(x, z, base, outsidePeaks); };
async function loadGrey(o, name) {
  const [metaResponse, imageResponse] = await Promise.all([fetch(assetURL(`data/${name}.json`)), fetch(assetURL(`data/${name}.png`))]);
  if (!metaResponse.ok || !imageResponse.ok) throw new Error(`Unable to load ${name}`);
  o.meta = await metaResponse.json();
  const img = await createImageBitmap(await imageResponse.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, img.width, img.height).data;
  o.w = img.width; o.h = img.height; o.e = new Float32Array(img.width * img.height);
  for (let i = 0; i < o.e.length; i++) o.e[i] = px[i * 4] * o.meta.metresPerLevel;
  img.close();
}
export const loadDem = () => Promise.all([loadGrey(DEM, 'relief-dem'), loadGrey(BEYOND, 'relief-beyond')]);
// The finer elevations (about 250 m a cell, not smoothed: data/relief-detail.png, 16-bit metres split over red (high byte)
// and green (low byte), tools/build_relief_detail.py). They do not change the mountains' shape, which stays the
// smoothed 1 km one: they light it (detailTexture below), so the slopes show their real ridges and gullies, the way a
// sculpted game mountain catches the light, without the shape turning into spikes (plants, user 11-06: mountains after Zelda).
const HI = { meta: null, e: null };
export async function loadDetail() {
  const metadata = 'data/relief-detail.json', raster = 'data/relief-detail.png';
  HI.e = null;
  const [meta, bytes] = await Promise.all([
    fetchResource(metadata, { optional: true }),
    fetchResource(raster, { type: 'buffer', optional: true })
  ]);
  if (!meta || !bytes) return; // The required terrain still provides the shape and lighting.
  if (![meta.west, meta.east, meta.south, meta.north, meta.step].every(Number.isFinite) || meta.step <= 0 ||
      !Number.isInteger(meta.width) || !Number.isInteger(meta.height) || meta.width <= 0 || meta.height <= 0) {
    resourceFailure(metadata, 'Invalid relief detail metadata'); return;
  }
  let img;
  try {
    img = await withDeadline(async signal => {
      const bitmap = await createImageBitmap(new Blob([bytes]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      if (signal.aborted) { bitmap.close(); throw signal.reason; }
      return bitmap;
    });
    if (img.width !== meta.width || img.height !== meta.height) throw new Error('Unexpected relief detail raster dimensions');
    HI.meta = meta;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.width, img.height).data;
    HI.w = img.width; HI.h = img.height; HI.e = new Float32Array(img.width * img.height);
    for (let i = 0; i < HI.e.length; i++) HI.e[i] = px[i * 4] * 256 + px[i * 4 + 1];
  } catch (error) { HI.e = null; resourceFailure(raster, error); }
  finally { img?.close(); }
}
// The finer ground's height in metres at a place (bilinear between the cells), or null without the data or off it: what
// a ski hill's runs read the slope from (ski-runs.js).
export function detailHeightAt(lon, lat) {
  if (!HI.e) return null;
  const m = HI.meta, fx = (lon - m.west) / m.step - .5, fy = (m.north - lat) / m.step - .5, i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0 || j < 0 || i + 1 >= HI.w || j + 1 >= HI.h) return null;
  const u = fx - i, v = fy - j, e = HI.e, w = HI.w, at = (a, b) => e[b * w + a];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
// A texture over the mainland, from the finer ground: the small ridges and gullies (the slope of the ground minus the
// slope of the same ground smoothed over about a kilometre, which the drawn shape already has), to bend the light by,
// and how steep the ground really is there, for bare rock. Heights as demShape makes them.
// rg: the small slope (x, z), 0.5 = none, ±1 = ±grid.w (returned as `scale`); b: steepness (0 for most of the mountain
// ground .. 1 the steepest fiftieth). Returns null without the finer data.
let detailMade;
export function detailTexture() {
  if (detailMade !== undefined) return detailMade;
  if (!HI.e) return (detailMade = null);
  const m = HI.meta, W = HI.w, H = HI.h, mh = e => e > 25 ? D.relief.demScale * Math.pow((e - 25) / 1000, .75) : 0;
  const hm = new Float32Array(W * H); for (let i = 0; i < hm.length; i++) hm[i] = mh(HI.e[i]);
  const blur = (a, r) => { // box blur, twice each way
    let src = a, tmp = new Float32Array(W * H), out = new Float32Array(W * H);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < H; j++) { let acc = 0; for (let i = -r; i <= r; i++) acc += src[j * W + Math.min(W - 1, Math.max(0, i))];
        for (let i = 0; i < W; i++) { tmp[j * W + i] = acc / (2 * r + 1); acc += src[j * W + Math.min(W - 1, i + r + 1)] - src[j * W + Math.max(0, i - r)]; } }
      for (let i = 0; i < W; i++) { let acc = 0; for (let j = -r; j <= r; j++) acc += tmp[Math.min(H - 1, Math.max(0, j)) * W + i];
        for (let j = 0; j < H; j++) { out[j * W + i] = acc / (2 * r + 1); acc += tmp[Math.min(H - 1, j + r + 1) * W + i] - tmp[Math.max(0, j - r) * W + i]; } }
      src = out.slice();
    }
    return src;
  };
  const fine = blur(hm, 1), sm = blur(hm, 3); // (fine: takes the 250 m cells' steps off; sm: what the drawn shape already has)
  const KX = P(m.west + 1, 0)[0] - P(m.west, 0)[0], KZ = P(0, m.north - 1)[1] - P(0, m.north)[1]; // map units per degree
  const dx = m.step * KX, dz = m.step * KZ; // row j+1 is south, +z
  const g = (a, i, j) => a[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  const sx = new Float32Array(W * H), sz = new Float32Array(W * H), st = new Float32Array(W * H), mags = [], steeps = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    const fx = (g(fine, i + 1, j) - g(fine, i - 1, j)) / (2 * dx), fz = (g(fine, i, j + 1) - g(fine, i, j - 1)) / (2 * dz);
    const bx = (g(sm, i + 1, j) - g(sm, i - 1, j)) / (2 * dx), bz = (g(sm, i, j + 1) - g(sm, i, j - 1)) / (2 * dz);
    sx[k] = fx - bx; sz[k] = fz - bz; st[k] = Math.hypot(fx, fz);
    if (hm[k] > .15 && (i * 7 + j) % 5 === 0) { mags.push(Math.hypot(sx[k], sz[k])); steeps.push(st[k]); }
  }
  const pct = (a, p) => { a.sort((u, v) => u - v); return a[Math.floor(a.length * p)] || 1; };
  const gmax = pct(mags, .98), s50 = pct(steeps, .85), s90 = pct(steeps, .98);
  const data = new Uint8Array(W * H * 4), enc = v => Math.round(Math.min(1, Math.max(0, .5 + .5 * v / gmax)) * 255);
  for (let k = 0; k < W * H; k++) {
    data[k * 4] = enc(sx[k]); data[k * 4 + 1] = enc(sz[k]); data[k * 4 + 2] = Math.round(THREE.MathUtils.smoothstep(st[k], s50, s90) * 255); data[k * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; // row 0 = north at v = 0
  const [x0, z0] = P(m.west, m.north), [x1, z1] = P(m.east, m.south);
  return (detailMade = { tex, data, W, H, grid: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0), scale: gmax });
}
// The land's large form, for lighting the far view (far-detail.js FAR_DETAIL.relief): the slopes of the height field
// smoothed over about `metres`, as (dh/dx, dh/dz) in r and g around .5, `scale` the slope at 0 and 1. None without the
// finer elevation. Made once, from what is already loaded: about a megabyte in memory, nothing on disk.
// wider: the same smoothed again over about this many metres, its slopes in b and a (`wideScale`): winter's large
// light and shade (FAR_DETAIL.winter), on the ranges rather than the ridges.
let farReliefMade;
export function farReliefTexture(metres, wider = 0) {
  if (farReliefMade !== undefined) return farReliefMade;
  if (!HI.e) return (farReliefMade = null);
  const m = HI.meta, W = HI.w, H = HI.h, hm = new Float32Array(W * H);
  for (let i = 0; i < hm.length; i++) hm[i] = metresToHeight(HI.e[i]);
  const KX = P(m.west + 1, 0)[0] - P(m.west, 0)[0], KZ = P(0, m.north - 1)[1] - P(0, m.north)[1], dx = m.step * KX, dz = m.step * KZ;
  const cell = dz * 2800 /* a map unit is about 2.8 km, scene.js */, r = Math.max(1, Math.round(metres / cell / 2));
  const tmp = new Float32Array(W * H);
  const smoothed = (src, r) => { for (let pass = 0; pass < 2; pass++) { const out = new Float32Array(W * H);
    for (let j = 0; j < H; j++) { let acc = 0; for (let i = -r; i <= r; i++) acc += src[j * W + Math.min(W - 1, Math.max(0, i))];
      for (let i = 0; i < W; i++) { tmp[j * W + i] = acc / (2 * r + 1); acc += src[j * W + Math.min(W - 1, i + r + 1)] - src[j * W + Math.max(0, i - r)]; } }
    for (let i = 0; i < W; i++) { let acc = 0; for (let j = -r; j <= r; j++) acc += tmp[Math.min(H - 1, Math.max(0, j)) * W + i];
      for (let j = 0; j < H; j++) { out[j * W + i] = acc / (2 * r + 1); acc += tmp[Math.min(H - 1, j + r + 1) * W + i] - tmp[Math.max(0, j - r) * W + i]; } }
    src = out; } return src; };
  const slopes = src => { const g = (i, j) => src[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
    const sx = new Float32Array(W * H), sz = new Float32Array(W * H); let scale = 1e-6;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i;
      sx[k] = (g(i + 1, j) - g(i - 1, j)) / (2 * dx); sz[k] = (g(i, j + 1) - g(i, j - 1)) / (2 * dz); scale = Math.max(scale, Math.abs(sx[k]), Math.abs(sz[k])); }
    return { sx, sz, scale }; };
  const near = smoothed(hm, r), { sx, sz, scale } = slopes(near);
  const wide = wider > metres ? slopes(smoothed(near, Math.max(1, Math.round(Math.sqrt(Math.max(0, wider * wider - metres * metres)) / cell / 2)))) : null;
  const data = new Uint8Array(W * H * 4), enc = (v, s) => Math.round((.5 + .5 * v / s) * 255);
  for (let k = 0; k < W * H; k++) { data[k * 4] = enc(sx[k], scale); data[k * 4 + 1] = enc(sz[k], scale);
    data[k * 4 + 2] = wide ? enc(wide.sx[k], wide.scale) : 128; data[k * 4 + 3] = wide ? enc(wide.sz[k], wide.scale) : 128; }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const [x0, z0] = P(m.west, m.north), [x1, z1] = P(m.east, m.south);
  return (farReliefMade = { tex, W, H, radius: r, cellMetres: cell, grid: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0), scale, wideScale: wide ? wide.scale : 1 });
}
// elevation in metres at a point, bilinear
function elevation(lon, lat, o = DEM) {
  const m = o.meta;
  return sampleElevation(o.e, o.w, o.h, (lon - m.west) / m.step, (m.north - lat) / m.step);
}
// metres to map height, the same curve as the mainland's (demShape)
const metresToHeight = e => (e = Math.max(0, e - 25)) > 0 ? D.relief.demScale * Math.pow(e / 1000, .75) : 0;
// metres to map height: the plains stay flat, hills rise quickly, the high ranges are tall but not spikes
const inSado = (lon, lat) => lon > 138.17 && lon < 138.62 && lat > 37.77 && lat < 38.38;
function demShape(lon, lat) {
  if (inSado(lon, lat)) return 0;
  return Math.max(metresToHeight(elevation(lon, lat)), peaksAt(lon, lat));
}
// the landmark mountains drawn by hand (relief.json peaks): summits summed into a ridge running north-north-east along
// the coast, cut by rounded valleys down its flanks so the slopes alternate lit and shaded
function peaksAt(lon, lat) {
  let h = 0;
  for (const [x, z, rx, rz, a] of D.relief.peaks || []) h += a * Math.exp(-(((lon - x) / rx) ** 2 + ((lat - z) / rz) ** 2) * 1.7);
  if (h < .01) return 0;
  const along = lat * .95 + lon * .3, across = lon * .95 - lat * .3;
  const spurs = Math.sin(along * 900 + Math.sin(across * 500) * 1.5) ** 2;
  return Math.max(0, h * (.8 + .2 * spurs) - .02);
}
// is a point inside a finer grid (the mainland grid leaves it to that one)?
export const inFine = (lon, lat) => (gridSpecs.length ? gridSpecs : D.relief.grids).some(b => b.fine && lon > b.west && lon < b.east && lat > b.south && lat < b.north);

// the raw shape: summits added up into a ridge, then cut by valleys running down its flanks (spurs between them),
// so the slopes alternate between lit and shaded faces and read as mountains rather than a soft dome
function shape(lon, lat, smooth) {
  let h = 0;
  for (const [x, z, rx, rz, a] of D.relief.summits) h += a * Math.exp(-(((lon - x) / rx) ** 2 + ((lat - z) / rz) ** 2) * 1.7);
  let folds = .89;
  if (!smooth) {
    const along = lon * .6 + lat * .8, across = lat * .6 - lon * .8; // Sado's ranges run south-west to north-east
    const spurs = Math.sin(along * 160 + Math.sin(across * 90) * 1.5) ** 2; // rounded valleys and spurs, no knife-edge creases
    folds = (.78 + .22 * spurs) * (1 + .055 * Math.sin(lon * 110 + lat * 80));
  }
  return Math.max(0, h * folds - .035) * D.relief.scale;
}
// the shape's height with no levelling or shore fade, anywhere on the map (shore.js asks whether hills rise behind a shore)
export const rawHeight = (lon, lat) => inSado(lon, lat) ? shape(lon, lat, true) : demShape(lon, lat);
// level ground around each place's model (the model's own spot, and where its close-up's landmark stands)
// (tight: on the real-elevation mainland only the model's footprint is levelled, and not down to the plain: it becomes a
// terrace at the height of the lower ground round about, so a place in the mountains — Naeba, GALA, Kiyotsu — stands on
// a shelf in the slope instead of at the bottom of a pit, and a mountain beside a shrine stays. models-v2, 11-05)
const terraceLevel = new Map();
function levelOf(s, sx, sz, r) {
  const key = s.id + ',' + sx.toFixed(3); if (terraceLevel.has(key)) return terraceLevel.get(key);
  const hs = [];
  for (const f of [0, .4, .8]) for (let i = 0; i < (f ? 8 : 1); i++) {
    const a = i * Math.PI / 4, x = sx + Math.cos(a) * r * f, z = sz + Math.sin(a) * r * f;
    hs.push(demShape(lonOf(x), latOf(z)));
  }
  hs.sort((p, q) => p - q); const low = hs.slice(0, Math.ceil(hs.length * .4)), lv = low.reduce((p, q) => p + q, 0) / low.length;
  terraceLevel.set(key, lv); return lv;
}
// returns [how much of the natural shape is kept (0..1), the level the rest is brought to]
function clearing(sites, x, z, tight, edge = 1) { // edge: how wide the ramp from level ground back to the slope (1 = the usual)
  let k = 1, lw = 0, lsum = 0; // where two places' terraces overlap, their levels are blended, not one cut into the other
  const w = (tight ? .7 : 1.1) * edge;
  for (const { s, sx, sz, tightRadius, looseRadius } of sites) {
    const r = tight ? tightRadius : looseRadius, dx = x - sx, dz = z - sz, reach = r + w + 1e-9;
    // A padded box only rejects distant sites; keep the exact circular ramp and summation order below.
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const kk = THREE.MathUtils.smoothstep(Math.hypot(dx, dz), r, r + w); if (kk < 1) { k = Math.min(k, kk); if (tight) { const wt = 1 - kk; lw += wt; lsum += wt * levelOf(s, sx, sz, r); } }
  }
  return [k, lw ? lsum / lw : 0];
}

export function buildRelief() {
  outsidePeaks = OUTSIDE_PEAKS.map(([, lon, lat, m, r], i) => {
    const [x, z] = P(lon, lat), d = DEM.meta;
    const inDEM = lon >= d.west && lon <= d.west + (DEM.w - 1) * d.step && lat <= d.north && lat >= d.north - (DEM.h - 1) * d.step;
    return { x, z, r, phase: i * 1.7, lift: Math.max(0, metresToHeight(m) - metresToHeight(elevation(lon, lat, inDEM ? DEM : BEYOND))) };
  });
  const naturalHeight = (x, z) => outsideHeight(lonOf(x), latOf(z), demShape(lonOf(x), latOf(z)));
  const foothillHeight = (x, z) => metresToHeight(elevation(lonOf(x), latOf(z), HI.e ? HI : DEM));
  // Plans use the same natural-height reference with a bake or a fallback.
  // Fine residuals shape the surrounding terrain, before these fixed pads and
  // landforms are applied. Models therefore share their plan with the bake.
  const scenic = prepareScenicTerrain(SPOTS, P, naturalHeight);
  const registerTile = !LITE ? staticSurfaceRegistration(renderer, scene, camera, topMat, sun) : null;
  // The dry ground stays on this path by default (as the fields do, user 12-11): the native tiles are painted flat, without
  // the land use or the colour under the woods, and stood out as green squares in the autumn hills. ?nativeground=1 hands
  // them to the native layer again (its code, its shadow and its light are kept).
  const query = new URLSearchParams(globalThis.location?.search);
  const nativeGround = NATIVE_MAP_REQUESTED && renderer.backend?.isWebGPUBackend && !LITE && query.get('nativeground') === '1';
  const nativeTile = nativeGround
    ? (mesh, full, shadow) => { registerTile?.(mesh, full, shadow); registerNativeGround(scene, mesh, full, W100, (x, z) => inPref(lonOf(x), latOf(z))); }
    : registerTile;
  // Only native ground ownership needs individual tiles. The model's cached ground can share 2×2 pages.
  const batch=!!registerTile&&!nativeGround&&(!NATIVE_MAP_REQUESTED||ART.model)&&query.get('terrainBatch')!=='off'&&
    !query.has('gpuPath')&&!query.has('nativeCuts')&&!query.has('staticTrace');
  const cached = buildCachedSurface({ scene, material: topMat, project: P, surface: SURF, registerTile: nativeTile, batch });
  if (cached) { gridSpecs = cached; grids.push(...cached); return; }
  const coarseMain = { ...D.relief.grids.find(g => g.dem && !g.fine) };
  // Small arrival courts are levelled where they stand. Their surrounding
  // mountain remains continuous; no landscape receives a circular platform.
  const courts = SPOTS.flatMap(s => arrivalPads(s, P)).map(p => {
    const a = p.rotation || 0, ca = Math.cos(a), sa = Math.sin(a);
    const hs = [[0, 0], [-p.rx, -p.rz], [p.rx, -p.rz], [p.rx, p.rz], [-p.rx, p.rz]].map(([u, v]) => {
      const x = p.sx + ca * u + sa * v, z = p.sz - sa * u + ca * v;
      return scenicHeightAt(x, z, naturalHeight(x, z));
    });
    return { ...p, x: p.sx, z: p.sz, ca, sa, feather: Math.max(.08, Math.min(.2, p.feather ?? .14)),
      level: p.elevationMode === 'foothill' ? foothillHeight(p.sx, p.sz) : hs.reduce((a, b) => a + b, 0) / hs.length,
      approachLevel: p.approachLength ? foothillHeight(p.sx + sa * p.approachLength, p.sz + ca * p.approachLength) : 0 };
  });
  const courtHeight = (x, z, base) => {
    let h = base, core = null;
    for (const p of courts) {
      const reach = Math.max(Math.hypot(p.rx, p.rz) + Math.max(p.feather, p.uphillFeather || 0), (p.approachLength || 0) + .2);
      if (Math.abs(x - p.x) > reach || Math.abs(z - p.z) > reach) continue;
      const dx = x - p.x, dz = z - p.z, u = p.ca * dx - p.sa * dz, v = p.sa * dx + p.ca * dz;
      const feather = v < 0 ? p.uphillFeather || p.feather : p.feather;
      if (p.approachLength && v > p.rz) {
        const weight = (1 - scenicSmooth(p.rx + .02, p.rx + .20, Math.abs(u))) *
          (1 - scenicSmooth(p.approachLength, p.approachLength + .2, v));
        const grade = p.level + (p.approachLevel - p.level) * scenicSmooth(p.rz, p.approachLength, v);
        h += (Math.min(h, grade) - h) * weight;
      }
      const d = rectangleDistance(p, x, z);
      if (d <= 0) core = p;
      if (d < feather) h += (p.level - h) * (1 - scenicSmooth(0, feather, d));
    }
    // A neighbouring court's feather cannot tilt a building's level footprint.
    return core ? core.level : h;
  };
  // Rebuild from the loaded data each time; keep spot/anchor order and full Number precision.
  const clearings = SPOTS.flatMap(s => {
    if (s.terrainSite || isScenicSite(s.id)) return [];
    const radius = spotRadius(s), tightRadius = Math.min(radius * .8, s.clear ?? Infinity), looseRadius = radius + .5;
    const at = [P(...s.lonlat)], area = anchorOf(s); if (area) at.push(P(...area.anchor.lonlat));
    return at.map(([sx, sz]) => ({ s, sx, sz, tightRadius, looseRadius }));
  });
  // a fine patch is snapped to the mainland grid's lines, its edge sharing the mainland's vertices
  const arrivalGrids = SPOTS.filter(s => (s.terrainSite && !isScenicSite(s.id))).flatMap(s => {
    const pads = arrivalPads(s,P); if (!pads.length) return [];
    const w = Math.min(...pads.map(p => p.sx - Math.abs(Math.cos(p.rotation)) * p.rx - Math.abs(Math.sin(p.rotation)) * p.rz - .24));
    const e = Math.max(...pads.map(p => p.sx + Math.abs(Math.cos(p.rotation)) * p.rx + Math.abs(Math.sin(p.rotation)) * p.rz + .24));
    const n = Math.min(...pads.map(p => p.sz - Math.abs(Math.sin(p.rotation)) * p.rx - Math.abs(Math.cos(p.rotation)) * p.rz - .24));
    const south = Math.max(...pads.map(p => p.sz + Math.abs(Math.sin(p.rotation)) * p.rx + Math.abs(Math.cos(p.rotation)) * p.rz + .24));
    return [{ name: 'Arrival-' + s.id, dem: true, fine: true, west: lonOf(w), east: lonOf(e),
      south: latOf(south), north: latOf(n), sub: 6 }];
  });
  gridSpecs = [...D.relief.grids.map(g => {
    const refine = bakingTerrain && !g.fine ? (g.dem ? 6 : 4) : 1;
    return { ...g, refine, ...(!g.fine ? { nx: g.nx * refine, ny: g.ny * refine } : {}) };
  }), ...scenic.map(p => {
    const [w, e, n, s] = p.worldBounds;
    return { name: 'Scenic-' + p.id, dem: true, fine: true, west: lonOf(w), east: lonOf(e),
      south: latOf(s), north: latOf(n), sub: p.sub };
  }), ...arrivalGrids.filter(g => !D.relief.grids.some(p => p.fine &&
    g.west >= p.west && g.east <= p.east && g.south >= p.south && g.north <= p.north))];
  const main = gridSpecs.find(g => g.dem && !g.fine);
  const snap = g => {
    const sx = (main.east - main.west) / main.nx, sz = (main.north - main.south) / main.ny;
    const i0 = Math.floor((g.west - main.west) / sx + 1e-8), i1 = Math.ceil((g.east - main.west) / sx - 1e-8), j0 = Math.floor((g.south - main.south) / sz + 1e-8), j1 = Math.ceil((g.north - main.south) / sz - 1e-8);
    Object.assign(g, { west: main.west + i0 * sx, east: main.west + i1 * sx, south: main.south + j0 * sz, north: main.south + j1 * sz, nx: (i1 - i0) * g.sub, ny: (j1 - j0) * g.sub });
    return g;
  };
  // Site sub counts were defined against the original kilometre grid. Keep
  // that sampling density when the parent becomes six times finer, rounded up
  // to whole parent cells so every patch seam remains aligned.
  const patches = gridSpecs.filter(g => g.fine).map(g => snap({ ...g,
    sub: Math.max(1, Math.ceil(g.sub / main.refine)) })), merged = [];
  // Nearby attractions can share a patch (notably the gorge and GALA). A cell
  // belongs to exactly one fine mesh even when their requested bounds overlap.
  for (const patch of patches) {
    let p = { ...patch }, changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < merged.length; i++) {
        const q = merged[i];
        if (p.west >= q.east - 1e-9 || p.east <= q.west + 1e-9 || p.south >= q.north - 1e-9 || p.north <= q.south + 1e-9) continue;
        p = { ...p, name: q.name + '+' + p.name, west: Math.min(p.west, q.west), east: Math.max(p.east, q.east),
          south: Math.min(p.south, q.south), north: Math.max(p.north, q.north), sub: Math.max(p.sub, q.sub),
          blendParent: p.blendParent && q.blendParent };
        merged.splice(i, 1); changed = true; break;
      }
    }
    merged.push(snap(p));
  }
  gridSpecs = [...gridSpecs.filter(g => !g.fine), ...merged];
  gridSpecs.forEach(({ name, west, east, south, north, nx, ny, dem, fine, sub, blendParent, refine = 1 }) => {
    const raw = dem ? (lon, lat) => outsideHeight(lon, lat, demShape(lon, lat)) : shape;
    const height = (lon, lat, smooth) => { const h = raw(lon, lat, smooth); return Math.max(0, h + fineResidual(lon, lat, h)); };
    const n = (nx + 1) * (ny + 1), h = new Float32Array(n), land = new Uint8Array(n), drawn = new Uint8Array(n), shore = new Float32Array(n).fill(99);
    const lonOf = i => west + (east - west) * i / nx, latOf = j => south + (north - south) * j / ny;
    // land: not sea (what the shore fade measures from). drawn: land this grid draws — the mainland grid leaves the fine
    // patches to their own grid, which is not the same as their being sea
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i, lon = lonOf(i), lat = latOf(j);
      // the mainland's relief runs on over the border into the white model beyond it (user 11-06), fading only at the real coast
      land[k] = (dem ? onLand(lon, lat) : inPref(lon, lat)) && !(dem && inSado(lon, lat)) ? 1 : 0;
      drawn[k] = land[k] && !(dem && !fine && inFine(lon, lat)) ? 1 : 0;
    }
    // how far to the nearest water (in grid steps, then in degrees, so a fine grid and the mainland's agree on every point
    // they share): the relief fades out over the last stretch, so it never overhangs a cliff
    const queue = [];
    for (let k = 0; k < n; k++) if (!land[k]) { shore[k] = 0; queue.push(k); }
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q], i = k % (nx + 1), j = (k / (nx + 1)) | 0;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => {
        const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii > nx || jj > ny) return;
        const kk = jj * (nx + 1) + ii; if (shore[kk] > shore[k] + 1) { shore[kk] = shore[k] + 1; queue.push(kk); }
      });
    }
    const pos = new Float32Array(n * 3), tint = new Float32Array(n); // tint: the height without valleys, for the slope colours
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i, lon = lonOf(i), lat = latOf(j), [x, z] = P(lon, lat);
      const toSea = shore[k] * (north - south) / ny; // degrees of latitude
      const [kc, lv] = land[k] ? clearing(clearings, x, z, dem) : [0, 0];
      const keep = land[k] ? (dem ? THREE.MathUtils.smoothstep(toSea, .005, .015) : THREE.MathUtils.smoothstep(shore[k] / refine, 1, 6)) : 0;
      const baseHeight = height(lon, lat);
      h[k] = (baseHeight * kc + lv * (1 - kc)) * keep; tint[k] = ((dem ? baseHeight : height(lon, lat, true)) * kc + lv * (1 - kc)) * keep;
      // the hand-shaped landmark mountains (Yahiko stands right on the sea) fall to the shore over a much shorter stretch,
      // steep like the real coast, instead of losing their seaward half to the fade (art-v2, 11-05)
      if (dem && land[k]) { const pk = peaksAt(lon, lat) * clearing(clearings, x, z, dem, .25)[0] * THREE.MathUtils.smoothstep(toSea, .0005, .005); if (pk > h[k]) h[k] = tint[k] = pk; }
      // Apply the fixed landforms and small courts only after all mountains
      // have contributed; a peak must not lift a building pad back up.
      if (dem && land[k]) h[k] = tint[k] = courtHeight(x, z, scenicHeightAt(x, z, h[k]));
      // the last land row meets the slab instead of ending in an open wall (PR #9)
      if (shore[k] <= 1) h[k] = tint[k] = 0;
      // (no random unevenness: with smooth shading it only made speckles — art-v2, 11-05)
      pos.set([x, SURF - TERRAIN_INSET + h[k], z], k * 3);
    }
    // The outer rim lies on the unchanged coarse outside lattice, even when
    // the mainland is baked at six times its original resolution.
    const grid = { name, west, east, south, north, nx, ny, h, tint, fine: !!fine,
      blendParent: !!blendParent, edgeStep: dem && !fine ? refine * 2 : 0 };
    if (grid.edgeStep) {
      linearizeBoundary(grid, ['h', 'tint'], grid.edgeStep);
      for (const k of boundaryVertices(grid)) pos[k * 3 + 1] = SURF - TERRAIN_INSET + h[k];
    }
    const parent = fine ? grids.find(g => g.west === main.west && g.nx === main.nx) : null;
    let rim;
    if (fine) {
      if (!parent) throw new Error('Fine terrain requires its parent grid first');
      if (blendParent) {
        // Requested bounds leave .24 beyond every court. A .20 rim therefore
        // rejoins the coarse triangles without changing any court's level core.
        rim = surfaceBorderWeights(grid, P);
        blendSurfaceBorder(grid, parent, rim);
      }
      // Match the rendered parent triangles along the entire fine-grid perimeter.
      stitchBoundary(grid, parent);
      for (let k = 0; k < n; k++) pos[k * 3 + 1] = SURF - TERRAIN_INSET + h[k];
    }
    // ridge or valley (art-v2, 11-05): how far each point stands above (+) or below (−) the ground a couple of km around it,
    // so the shader can light the ridges and sink the valleys into shade, the way the bird's-eye maps paint mountains
    const cav = new Float32Array(n), R = fine ? 2 * sub * main.refine : 2 * refine;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i; if (tint[k] <= 0) continue; // (before the jitter, which would only add speckles)
      if (rim) continue; // Filled from the complete parent neighbourhood below.
      let sum = 0, cnt = 0;
      for (const [a, b] of [[R, 0], [-R, 0], [0, R], [0, -R], [R, R], [-R, -R], [R, -R], [-R, R]]) {
        const ii = Math.min(nx, Math.max(0, i + a)), jj = Math.min(ny, Math.max(0, j + b)); sum += tint[jj * (nx + 1) + ii]; cnt++;
      }
      cav[k] = tint[k] - sum / cnt;
    }
    // Queries and drawn geometry must share a coverage mask; there is no
    // interpolated mountain surface where no actual triangle was submitted.
    const coverage = new Uint8Array(nx * ny), idx = [];
    grid.coverage = coverage; grid.cav = cav;
    if (rim) inheritSurfaceContext(grid, parent);
    if (dem && !fine) linearizeBoundary(grid, ['cav'], refine * 2);
    if (fine) stitchBoundary(grid, parent, ['cav']);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      if (drawn[a] && drawn[b] && drawn[c] && drawn[d] && h[a] + h[b] + h[c] + h[d] > 0) {
        idx.push(a, b, c, b, d, c); coverage[j * nx + i] = 3;
      } // wound to face up (c, d are the row to the north)
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aRelief', new THREE.BufferAttribute(tint, 1)); geo.setAttribute('aRidge', new THREE.BufferAttribute(cav, 1)); geo.setIndex(idx);
    // smooth shading: the light runs evenly over the 1 km cells, so close up the mountains read round, not as a heap of
    // flat facets (art-v2, 11-05: with the taller relief and the side light the facets looked rough)
    geo.computeVertexNormals(); grid.normal = geo.attributes.normal.array;
    if (dem && !fine) linearizeBoundary(grid, ['normal'], refine * 2);
    if (rim) blendSurfaceBorder(grid, parent, rim, ['normal']);
    if (fine) stitchBoundary(grid, parent, ['normal']);
    grid.parent = parent; grids[fine ? 'unshift' : 'push'](grid);
    const m = new THREE.Mesh(geo, topMat); m.name = 'terrain:' + name;
    m.receiveShadow = m.castShadow = true; scene.add(m); freezeStaticMatrices(m); // the ranges throw shadows into their valleys (art-v2)
  });
  buildBeyond(bakingTerrain ? coarseMain : main, grids.find(g => g.west === main.west && g.nx === main.nx));
}

// The white model beyond (user 11-06): one coarse surface over the rest of the region, on a lattice of twice the
// mainland grid's step lined up with it, so the two meet point for point at the mainland grid's edge (heights taken
// from that grid there). The ground's material paints it plain beyond the border (ground.js), with contour lines.
function buildBeyond(main, mg) {
  const sx = 2 * (main.east - main.west) / main.nx, sz = 2 * (main.north - main.south) / main.ny, [w, e, s, n] = BEYOND.meta ? [BEYOND.meta.west, BEYOND.meta.east, BEYOND.meta.south, BEYOND.meta.north] : [0, 0, 0, 0];
  const i0 = Math.ceil((w - main.west) / sx), i1 = Math.floor((e - main.west) / sx), j0 = Math.ceil((s - main.south) / sz), j1 = Math.floor((n - main.south) / sz);
  const west = main.west + i0 * sx, south = main.south + j0 * sz, nx = i1 - i0, ny = j1 - j0;
  const east = west + nx * sx, north = south + ny * sz, N = (nx + 1) * (ny + 1);
  const lonOf = i => west + i * sx, latOf = j => south + j * sz;
  // which lattice point of the mainland grid this is (or -1 outside it)
  const mi = i => (i + i0) * 2, mj = j => (j + j0) * 2, inMain = (i, j) => mi(i) >= 0 && mi(i) <= main.nx && mj(j) >= 0 && mj(j) <= main.ny;
  const land = new Uint8Array(N), shore = new Float32Array(N).fill(99), h = new Float32Array(N);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) land[j * (nx + 1) + i] = onLand(lonOf(i), latOf(j)) ? 1 : 0;
  const queue = [];
  for (let k = 0; k < N; k++) if (!land[k]) { shore[k] = 0; queue.push(k); }
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q], i = k % (nx + 1), j = (k / (nx + 1)) | 0;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => {
      const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii > nx || jj > ny) return;
      const kk = jj * (nx + 1) + ii; if (shore[kk] > shore[k] + 1) { shore[kk] = shore[k] + 1; queue.push(kk); }
    });
  }
  const pos = new Float32Array(N * 3);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i, lon = lonOf(i), lat = latOf(j), [x, z] = P(lon, lat);
    // (the first row inland stays at the land's top, so the surface never overhangs the coast)
    h[k] = inMain(i, j) ? sampleSurface(mg, lon, lat) : land[k] ? outsideHeight(lon, lat, metresToHeight(elevation(lon, lat, BEYOND))) * THREE.MathUtils.smoothstep(shore[k], 1, 2.5) : 0;
    pos.set([x, SURF - TERRAIN_INSET + h[k], z], k * 3);
  }
  const cav = new Float32Array(N);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i; if (h[k] <= 0) continue;
    let sum = 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) sum += h[Math.min(ny, Math.max(0, j + b)) * (nx + 1) + Math.min(nx, Math.max(0, i + a))];
    cav[k] = h[k] - sum / 8;
  }
  const idx = [], coverage = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (inMain(i, j) && inMain(i + 1, j + 1)) continue; // the mainland grid draws this square
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    if (h[a] + h[b] + h[c] + h[d] > 0) { idx.push(a, b, c, b, d, c); coverage[j * nx + i] = 3; }
  }
  const tint = h.slice(), grid = { name: 'Beyond', west, east, south, north, nx, ny, h, tint, cav, coverage };
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aRelief', new THREE.BufferAttribute(tint, 1)); geo.setAttribute('aRidge', new THREE.BufferAttribute(cav, 1)); geo.setIndex(idx);
  geo.computeVertexNormals(); grid.normal = geo.attributes.normal.array;
  // The outside boundary also shares shading attributes, not just elevations.
  stitchBoundary(grid, mg, ['h', 'tint', 'cav', 'normal'], main);
  for (const k of boundaryVertices(grid, main)) pos[k * 3 + 1] = SURF - TERRAIN_INSET + h[k];
  grid.parent = mg; grid.seamBounds = main; grids.push(grid);
  const m = new THREE.Mesh(geo, topMat); m.name = 'terrain:Beyond'; m.receiveShadow = m.castShadow = true; scene.add(m); freezeStaticMatrices(m);
}

// height of the ground above the land's top face at a point (0 where there is no relief)
export const heightAt = (lon, lat) => sampleGroundHeight(grids, lon, lat);
export const heightAtXZ = (x, z) => heightAt(lonOf(x), latOf(z));

// Read-only numerical terrain audit for agents; never creates an extra UI panel.
export function surfaceDiagnostics() {
  const seams = grids.filter(g => g.parent).map(g => ({
    name: g.name, parent: g.parent.name, ...auditBoundary(g, g.parent, g.seamBounds || g)
  }));
  return { ok: seams.every(s => s.ok), seams,
    grids: grids.map(g => ({ name: g.name, vertices: g.h.length, renderedTriangles: g.renderedTriangles,
      cells: g.coverage.length, drawnCells: g.coverage.reduce((n, mask) => n + !!mask, 0) })) };
}
