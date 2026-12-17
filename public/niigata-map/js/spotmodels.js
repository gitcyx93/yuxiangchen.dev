// Every flag stands on a little model of the place itself — terraces for Hoshitoge, a castle for Takada —
// sized for emphasis, not to scale. Each model's parts are merged by material so 30 models stay cheap to draw;
// only the moving bits (steam, boats, swans, gondolas, a dolphin) stay separate.
import { GROUND_BLEND } from './ground-blend.js';
import * as THREE from 'three';
import { registerStaticSiteGround } from './native-static-surface.js';
import { NATIVE_PLACES_REQUESTED,registerNativePlaces } from './native-map/places.js';
import { registerPlaceShadowRoots } from './native-map/place-shadow-batch.js';
import { NATIVE_MAP_REQUESTED } from './native-map/registry.js';
import { batchPlaceColours, placeColourBatchRequested, registerResidualPlaceColour, residualPlaceColourSupported } from './three-place-color-batch.js';
import { renderer } from './map-renderer.js';
import { TREE, natureTreeMaterial } from './trees.js';
import { PLACE_ROOM, spotVisibleUntil, crowdedOut, spreadRanks, PLACE_FOOTPRINT_OF_RING, PLACE_HOLES, CROWDING } from './show-law.js';
import { CITY_VIEW_UNIFORMS } from './city-view.js';
import { seasonPalette, seasonWeights, SEASON_KEYS, WIND } from './season-blend.js';
import { SNOW_PARTIAL, WINTER_LAND, WINTER_READ, snowCoverAt } from './snow-cover.js';
import { extraModels } from './spotmodels-extra.js';
import { sightModels } from './sight-models.js';
import { createSightNear, sightNearWeight, sightFormFades, SIGHT_NEAR } from './sight-near.js';
import { fineSight, fineSightWeight, fineYard, fineFollowsSeason, SIGHT_FINE, hasFineSight, layFine, setFineLamps, easeForm, fineSize, fineWater, fineBridges, fineFar, SIGHT_FINE_ON } from './sight-fine.js';
import { ART, MODEL_NIGHT } from './art.js';
import { DAY_STATE, DAY_UNIFORMS } from './daytime.js';
import { buildScenicLandscape } from './landscape-models.js';
import { buildArrivalSite, SKI_LAND } from './arrival-models.js';
import { placeViewState } from './place-view.js';
import { areaLandmarkScale } from './areas/visibility.js';
import { SHRINE } from './yahiko.js';
import { siteDetailFade, arrivalContains, TERRAIN_SITES } from './terrain-sites.js';
import { scenicPlan } from './scenic-terrain.js';
import { FAR_VIEW } from './far-view.js';
import { farModelGrow, farModelPlace, farSignatureGrow, farSignatureShare, farSignatureAt, farSignatureRise, FAR_DETAIL } from './far-detail.js';
import { sightCardTrees } from './near-trees.js';
import { smooth, fineSightMetre, fineFarLift } from './scale-law.js';
import { spotGrow, sightGrow, SPOT_GROW_MIN, SPOT_GROW_MAX, SPOT_POWER, siteEmphasis, overviewWeight } from './scale-law.js';
import { setSpotPropFootprints, SPOT_PROP_MARGIN } from './spot-clearance.js';
import { addSiteContext } from './site-context.js';
import { CELL, W100, WATER100_GLSL, runningWaterAt, across, waterNear } from './water-map.js';
import { takeGround, restoreGround, groundOnMap, realWaterShare, writeSiteWater, layPatches, partSD, partBounds, SITE_GROUND, SITE_GROUND_ENABLED } from './site-ground.js';
import { eventOn } from './place-form.js';
import { pilotScale } from './mountain.js';
import { kitParts, KIT, KIT_LANDMARK, ROOF_SNOW } from './kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildAsset, makeContext } from './assets/index.js';
import { spotTone, keyHex } from './spot-look.js';
import { scene, camera, P, K, KX, C0, SURF, rnd, tmat, lonOf, latOf, markMovingCaster, spotShadowChanged } from './scene.js';
import { SPOT_MOVED } from './scene.js';
import { SPOTS, anchorOf } from './data.js';
import { S } from './state.js';
import { heightAt, heightAtXZ } from './relief.js';
import { setFade, riseFromGround } from './fade.js';
import { FADE, toward, stagedEntry, stageStep, riseHeight, riseVeil } from './motion-law.js';
import { CITY_ENABLED, citySpotGrow, fittedScale } from './city-layout.js';
import { CITY_VIEW, cityProportionWeight } from './city-view.js';
import { CITY_LANDMARK, cityLandmarkOrigin } from './city-landmark.js';
import { topMat, riverMat, modelRiverMat, coveMat, poolMat, mtnMat, treeMats, padMats, sakuraMat, TIER_SCALE, spotRadius, onLand, inPref, nearRiver, railDistance } from './world.js';
import { getRoadPaths, getLanePaths } from './roads.js';
import { onTransport, hubStationDistance } from './transport.js';

export const swans = new THREE.Group();
const anims = []; // {o, kind, ...}

// ---------- materials ----------
const mats = {}, plainPlaceMaterials = new WeakSet(), plainPlaceMeshes = new WeakSet();
// (the colour drawn is the design's for what the builder's colour means, spot-look.js; the builder's own is kept as its key)
const M = (c, o = {}) => {
  const key = c + JSON.stringify(o);
  if (!mats[key]) {
    const material = mats[key] = Object.assign(new THREE.MeshStandardMaterial({ color: spotTone(c), roughness: .8, flatShading: true, ...o }), { userData: { toyHex: typeof c === 'number' ? c : undefined } });
    if (!Object.keys(o).length) plainPlaceMaterials.add(material);
  }
  return mats[key];
};
const batchPlace = root => {
  if (placeColourBatchRequested(renderer.backend?.isWebGPUBackend, NATIVE_PLACES_REQUESTED, globalThis.location?.search)) {
    batchPlaceColours(root, mesh => plainPlaceMeshes.has(mesh));
  }
};
const WOOD = 0x8a5a3b, DARK = 0x5b3e2b, TILE = 0x46525e, WHITE = 0xf6f1e7, RED = 0xe0383b, ROCK = 0x9a8a78, CONC = 0xd8d4cb, SAND = 0xf0dcae;
// ski runs and snow-country roofs follow the season: white in winter
// (snow line r2) a ski hill's runs and its wood's sheet lie a few metres over the ground: from 45 out the depth buffer
// cannot tell them from it and the ground drew over them, so they are pulled toward the camera by a few depth steps
// (SKI_DEPTH) instead of being raised, which would float them at the close views
const SKI_DEPTH = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 };
const pisteMat = tmat(0x9fd07a, { flatShading: true, ...SKI_DEPTH }), snowRoof = tmat(spotTone(TILE), { flatShading: true });
const PISTE = { spring: 0xd9f0c4, summer: 0xc4e6a4, autumn: 0xeedfae, winter: 0xffffff }, ROOF = { winter: 0xf4f7fa };
seasonPalette(pisteMat, SEASON_KEYS.map(k => PISTE[k]));
// (winter line) the firs that stand between a ski hill's runs carry snow in winter: a shawl over each tier, white in
// winter and the fir's own green in the other seasons (arrival-models.js skiHill)
const firMat = tmat(0x2f5340, { flatShading: true, ...SKI_DEPTH }), firSnowMat = tmat(0x2f5340, { flatShading: true });
// out of winter the firs take a green nearer the broadleaf woods round them, so the strip is not a dark block on a
// summer hill (it was 0x2f5340 all year)
const FIR_GREEN = 0x47703f;
seasonPalette(firMat, SEASON_KEYS.map(k => k === 'winter' ? 0x2f5340 : FIR_GREEN));
seasonPalette(firSnowMat, SEASON_KEYS.map(k => k === 'winter' ? 0xf1f5f8 : FIR_GREEN));
// (winter line, sixth round, snow-cover.js WINTER_READ) a ski run's two edges: in winter a dark line each side (the netting
// and the wood's shade), so the run reads as a white band on a white hill; in the other seasons the run's own colour
const pisteEdgeMat = WINTER_READ ? tmat(0x9fd07a, { flatShading: true }) : null;
if (pisteEdgeMat) seasonPalette(pisteEdgeMat, SEASON_KEYS.map(k => k === 'winter' ? 0x4a5f6e : PISTE[k]));
seasonPalette(snowRoof, SEASON_KEYS.map(k => ROOF[k] || spotTone(TILE)));
const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthWrite: false });
const glow = c => new THREE.MeshBasicMaterial({ color: c });

// the close-up form of every model (sight-near.js): relief on what the builders make, a far and a near form of what they mark
// (ground-blend, ?blend=1) the lawn's colour: the land's own, as the blended ground wears it (GROUND_BLEND.lawnTone).
// A colour that reads the land's each time it is read, so it follows the season as the land's does. Off: the land's.
// (winter line 12-11, WINTER_LAND; the white disc under 悠久山 on snowless ground) `coverAt`: a lawn that knows how much
// snow lies where it is laid (0..1, snow-cover.js snowCoverAt). The land's colour is one for the whole map — white all
// winter — while the ground's shader turns it to the bare land's wherever no snow lies; a laid lawn took the white. With
// coverAt its winter share is the bare land's there, by the palette's own rule (paletteAt: mix(bare, winter, cover)).
const lawnColour = (coverAt = null) => { const c = new THREE.Color(), land = topMat.color, B = GROUND_BLEND, palette = seasonPalette(topMat);
  const t = coverAt ? { get r() { return at('r'); }, get g() { return at('g'); }, get b() { return at('b'); } } : land;
  // (with the ground's blend the bare land round it is the winter ground, WINTER_LAND.grass, not the palette's)
  const bareOf = k => GROUND_BLEND.on ? WINTER_LAND.grass['rgb'.indexOf(k)] * B.gain : palette.bare[k];
  const at = k => palette.bare ? land[k] + seasonWeights[3] * (1 - coverAt()) * (bareOf(k) - palette[3][k]) : land[k];
  if (!GROUND_BLEND.on && !coverAt) return land;
  const L = () => .2126 * t.r + .7152 * t.g + .0722 * t.b;
  // (only as far as the land has a colour: the snow season's pale land is left as it is, or the lawn would be a tan stain on the snow)
  const own = () => { if (!GROUND_BLEND.on) return 0; const hi = Math.max(t.r, t.g, t.b), lo = Math.min(t.r, t.g, t.b); return Math.min(1, Math.max(0, (hi - lo) / Math.max(hi, 1e-4) * 4 - .4)); };
  const ch = (k, i) => ({ get: () => { const w = own(); return t[k] + ((L() + (t[k] - L()) * B.sat) * B.gain * B.lawnTone[i] - t[k]) * w; }, set() {}, enumerable: true });
  return Object.defineProperties(c, { r: ch('r', 0), g: ch('g', 1), b: ch('b', 2) }); };
const LAWN_COLOUR = lawnColour();
const NEARKIT = createSightNear({ lawnColour: LAWN_COLOUR });

// ---------- building blocks (y = 0 is the ground; sizes in map units) ----------
function add(g, geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; }
const box = (g, w, h, d, mat, x = 0, y = 0, z = 0) => add(g, new THREE.BoxGeometry(w, h, d), mat, x, y + h / 2, z);
const cyl = (g, rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 10) => add(g, new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y + h / 2, z);
const cone = (g, r, h, mat, x = 0, y = 0, z = 0, seg = 6) => add(g, new THREE.ConeGeometry(r, h, seg), mat, x, y + h / 2, z);
const ball = (g, r, mat, x = 0, y = 0, z = 0, seg = 10) => add(g, new THREE.SphereGeometry(r, seg, Math.max(6, seg * .7 | 0)), mat, x, y, z);
const disc = (g, r, mat, x = 0, y = .05, z = 0, sx = 1, sz = 1) => { const m = add(g, new THREE.CircleGeometry(r, 32), mat, x, y, z); m.rotation.x = -Math.PI / 2; m.scale.set(sx, sz, 1); return m; };
function prism(pts, depth) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); g.userData.profile = pts; return g; } // (profile: sight-near.js reads a pitched one as a roof)
// a house with a pitched roof; ry turns it
function house(g, { w = .5, d = .4, h = .32, wall = WHITE, roof = TILE, rh = .22, x = 0, z = 0, ry = 0, y = 0 } = {}) {
  const hs = new THREE.Group(); hs.position.set(x, y, z); hs.rotation.y = ry; g.add(hs);
  box(hs, w, h, d, typeof wall === 'number' ? M(wall) : wall);
  const e = Math.min(.06, w * .14), r = new THREE.Mesh(prism([[-w / 2 - e, 0], [w / 2 + e, 0], [0, rh]], d + e * 2), typeof roof === 'number' ? M(roof) : roof); r.position.y = h; hs.add(r);
  // (b3-spots 12-09) what makes it a built thing and not a block, seen from afar: the eave's thickness and its dark
  // shadow line (the roof's own cut edge, a board under it), the ridge's cap, a post at each corner and a stone footing.
  // Each is a few boxes, merged by material with the rest (bake); sizes are shares of the house, [est].
  const t = Math.max(.012, rh * .11), roofM = r.material, deep = M(0x5b3e2b);
  box(hs, w + e * 1.6, t * .8, d + e * 1.6, deep, 0, h - t * .8, 0);                                   // the eave's soffit, in shadow
  box(hs, t * 1.4, t * 1.1, d + e * 2.1, roofM, 0, h + rh - t * .35, 0);                              // the ridge cap
  const post = Math.max(.012, Math.min(w, d) * .055);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(hs, post, h - t * .8, post, deep, sx * (w / 2 - post * .3), 0, sz * (d / 2 - post * .3));
  if (h > .12) box(hs, w + .02, Math.max(.036, h * .1), d + .02, M(0x8d877b), 0, 0, 0);              // the footing (tall enough to stand, site-ground.js)
  return hs;
}
// stacked hipped roofs, like a castle keep or pagoda
function hipRoof(g, w, d, h, mat, y) { const r = add(g, new THREE.ConeGeometry(.72, h, 4), mat, 0, y + h / 2, 0); r.rotation.y = Math.PI / 4; r.scale.set(w, 1, d); return r; }
function tree(g, x, z, s = 1, mat = treeMats[(rnd() * 2) | 0]) { const leaf=natureTreeMaterial(mat),m=new THREE.Mesh(TREE.cedar,NEARKIT.far(leaf));NEARKIT.conifer(g,.2*s,.72*s,0,x,0,z,leaf,[m]);m.position.set(x,0,z);m.scale.setScalar(s);m.castShadow=m.receiveShadow=true;g.add(m);return m; }
// A place rebuilt from the asset library (sight-fine.js): its far form on its lawn and by its water, as sight-models.js
// lays a sight's. The lawn is the places' own (sight-near.js: the land's colour up close).
// a far block's colour by season (linear rgb each), on the map's own season blend
export const fineSeasonal = (material, c) => { seasonPalette(material, SEASON_KEYS.map(k => new THREE.Color().setRGB(...c[k]))); return material; };
const fineApi = () => ({ add, box, cyl, prism, ball, gravel: M(0xcbc3ad), water: riverMat, seasonal: fineSeasonal,
  crown: NEARKIT.far(sakuraMat), bark: NEARKIT.far(M(WOOD)), pine: NEARKIT.far(natureTreeMaterial(treeMats[1])),
  lawn: (g, w, d, x, z) => { disc(g, 1, NEARKIT.far(M(0x9cc97a)), x, .012, z, w / 2, d / 2); NEARKIT.lawn(g, w / 2, d / 2, x, z); } });
const fineSpot = (g, id) => {
  const u = fineSightMetre() / (g.scale.x * SPOT_GROW_MIN);
  if (ART.model && id === 'takada') {
    // The outer grove follows the model, not the map's distant icon. Leave the
    // keep, moat (8.5..20) and both bridge approaches open. The inner eleven
    // are the fine, individually grown trees of the original park.
    const promenade = [[-28,-4],[-28,-14],[-21,-16],[-14,-14],[-7,-16],[0,-15],
      [16,-16],[27,-14],[28,-5],[15,-4],[8,-4],[-20,-3],[-16,-9],
      [-28,21.5],[-21,22],[-13,21.5],[-6,22],[1,21.5],[22,21.5],[29,22]];
    sightCardTrees(g,promenade.map(([x,z],i)=>({p:new THREE.Vector3(x*u,0,z*u),
      h:(7.3+(i*17%7)*.38)*u, file:'tree_default',tone:(i+.4)/promenade.length,mapped:true})));
  }
  return layFine(id, g, fineApi(), u);
};
function roundTree(g, x, z, s = 1, mat = treeMats[0], trunk = WOOD) { const leaf=natureTreeMaterial(mat),m=new THREE.Mesh(TREE.broad,NEARKIT.far(leaf));NEARKIT.tree(g,x,z,s*1.3,0,leaf,[m]);m.position.set(x,0,z);m.scale.setScalar(s);m.castShadow=m.receiveShadow=true;g.add(m);return m; }
function person(g, x, z, c = 0x2b8fd6, y = 0) { const p = new THREE.Group(); p.position.set(x, y, z); g.add(p); cyl(p, .05, .07, .16, M(c), 0, 0, 0, 6); ball(p, .05, M(0xf2d0b4), 0, .21, 0, 6); return p; }
function steam(g, x, y, z, n = 3) {
  for (let i = 0; i < n; i++) { const m = add(g, new THREE.SphereGeometry(.12, 7, 5), steamMat.clone(), x, y, z); m.userData.anim = true; anims.push({ o: m, kind: 'steam', y, ph: i / n }); }
}
function crab(g, x, y, z, s = 1) {
  const c = new THREE.Group(); c.position.set(x, y, z); c.scale.setScalar(s); g.add(c); const red = M(0xd8402f);
  ball(c, .25, red, 0, .12, 0).scale.set(1.3, .45, 1);
  [-1, 1].forEach(sd => {
    for (let i = 0; i < 3; i++) { const l = add(c, new THREE.CylinderGeometry(.025, .02, .34, 5), red, sd * .3, .06, (i - 1) * .14); l.rotation.z = sd * 1.1; }
    ball(c, .08, red, sd * .2, .2, .28, 7); cone(c, .05, .12, red, sd * .22, .26, .36, 5).rotation.x = Math.PI / 2;
    ball(c, .035, M(0x222222), sd * .08, .26, .2, 5);
  });
}
function stall(g, x, z, c1, c2) { box(g, .42, .22, .32, M(WOOD), x, 0, z); [c1, c2, c1].forEach((c, i) => { const a = box(g, .14, .03, .4, M(c), x - .14 + i * .14, .38, z + .05); a.rotation.x = -.35; }); cyl(g, .015, .015, .38, M(DARK), x - .19, 0, z + .2, 4); cyl(g, .015, .015, .38, M(DARK), x + .19, 0, z + .2, 4); }
// ---------- the models ----------
// The far landmarks, made to be told apart without their names (art review 12-12: from the opening view Naeba was a
// heap of grey boxes and Nagaoka a dark rack). Each is the one thing the place is known by, drawn large and plain.
// What stands there is the asset library's (redesign 12-12: they were boxes laid here in colours written here, and could
// not be seen on the stage): buildings/resort.js ski-hotel and station-hall, props/ropeway.js gondola, props/harbor.js
// firework-sign. Here is only where each stands. Sizes: model units per metre, so the library's metres come out at the
// size these models already had (one model unit 45 m for the resorts; the rack and its paper firework, a smaller thing
// on a town's model, 15 m).
const LANDMARK_METRE = Object.freeze({ resort: 1 / 45, nagaoka: 1 / 15 });
// a piece from the library, in a model: x, z, turn in model units. Its tops take the map's snow (kit.js ROOF_SNOW) unless
// `bare`: a resort's hotel caps and station roof are the colour the place is known by from afar, and under the snow they
// were one more white block on a white hill (12-12, winter at zoom 5); the old models had no snow either.
const NO_SNOW = { value: 0 };
function libraryPiece(g, name, params, metre, { x = 0, z = 0, ry = 0, seed = 1, bare = false } = {}) {
  const o = buildAsset(name, params, makeContext({ seed, unit: metre, snow: bare ? NO_SNOW : ROOF_SNOW, wind: WIND })).object;
  o.position.set(x, 0, z); o.rotation.y = ry; g.add(o); return o;
}
// Naeba: the long hotel at the foot of the hill with its one tower, and the gondola climbing away from it (toward −x,
// the side the real mountain is on: terrain-sites.js uphill). No hill of its own: the slope it once had was a flat board
// over the real mountain, and the runs are the land's (arrival-models.js).
function naebaResort(g) {
  const m = LANDMARK_METRE.resort;
  libraryPiece(g, 'ski-hotel', { height: 65 }, m, { seed: 3, bare: true });
  libraryPiece(g, 'gondola', { length: 86, rise: 54, start: 13.5, cabins: 3, colour: 0 }, m, { x: .42, z: .68, seed: 4 });
  return 1.65;
}
// GALA Yuzawa: the ski hill you step onto from the Shinkansen. Not the slab it was (a 2.2-wide platform and hall, larger
// from afar than the town beside it): a station hall of no great size under its blue barrel roof, the train at its
// side, and the gondola setting off up the hill from its roof. The runs themselves are the land's (arrival-models.js).
function galaStation(g) {
  const m = LANDMARK_METRE.resort;
  libraryPiece(g, 'station-hall', { length: 40.5, train: 1 }, m, { seed: 5, bare: true });
  libraryPiece(g, 'gondola', { length: 39.3, rise: 33.75, start: 22.5, masts: 2, cabins: 2, colour: 1, cabin: 6.3 }, m, { x: -.3, z: -.1, ry: -.231, seed: 6 });
  return 1.3;
}
// Nagaoka: the fireworks over the Shinano. By day the launch rack and over it a firework made of paper on a pole, a
// festival decoration (the library's firework-sign, proposal 0, chosen 12-12); at night three real bursts on their
// trails, and the paper one is taken down. The two are never up together.
// Nagaoka's sign, in numbers: the rack's place; the three bursts [x, y, z, size, turn, first colour] (the largest .6: at
// 1 the three covered half the town at zoom 5).
const NAGAOKA = { rack: [-.5, -.45], bursts: [[0, 1.5, -.3, .6, 0, 0], [-.5, 1.05, -.4, .4, 1.3, 1], [.42, .92, -.35, .34, 2.1, 3]] };
function nagaokaFireworks(g) {
  const C = [0xffd23f, 0xff5a5f, 0x8b5cf6, 0x38bdf8, 0xff9f1c], [RACK_X, RACK_Z] = NAGAOKA.rack;
  // (No bridge: the model does not stand on the river, and from the county view the long white bridge lay across the
  // railway, art review 12-12.)
  const sign = libraryPiece(g, 'firework-sign', { kind: 0, tubes: 5, height: 18, radius: 6.75 }, LANDMARK_METRE.nagaoka, { x: RACK_X, z: RACK_Z, seed: 7 });
  { const day = new THREE.Group(); day.userData.anim = true; sign.add(day); anims.push({ o: day, kind: 'day' });
    for (const paper of sign.children.filter(o => o.name === 'paper')) day.add(paper); }
  // The bursts: thick rays with a ball at each tip, on a pale trail from the rack. Fireworks are for the night: they
  // show once the lights are on, by the threshold the bursts over the river use (seasons.js), and by day the rack stands alone.
  const sky = new THREE.Group(); sky.userData.anim = true; sky.visible = false; g.add(sky); anims.push({ o: sky, kind: 'night' });
  const burst = (x, y, z, size, turn, lead, alive) => {
    const b = new THREE.Group(); b.position.set(x, y, z); sky.add(b);
    if (alive) { b.userData.anim = true; anims.push({ o: b, kind: 'burst', of: 'nagaoka' }); }
    for (let i = 0; i < 14; i++) {
      const dir = new THREE.Vector3(Math.cos(i * 2.4 + turn) * Math.sin(i * .7 + 1), Math.cos(i * .7 + 1) * .85, Math.sin(i * 2.4 + turn) * Math.sin(i * .7 + 1)).normalize(), c = C[(i + lead) % 5];
      const r = add(b, new THREE.CylinderGeometry(.055 * size, .03 * size, .5 * size, 5), glow(c)); r.position.copy(dir).multiplyScalar(.36 * size); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      ball(b, .12 * size, glow(c), dir.x * .68 * size, dir.y * .68 * size, dir.z * .68 * size, 6);
    }
    ball(b, .15 * size, glow(0xfff6d8), 0, 0, 0, 8);
    const from = new THREE.Vector3(RACK_X + x * .2, .12, RACK_Z), to = new THREE.Vector3(x, y - .2 * size, z), mid = from.clone().add(to).multiplyScalar(.5);
    const trail = add(sky, new THREE.CylinderGeometry(.012, .022, from.distanceTo(to), 5), glow(0xffe9b0), mid.x, mid.y, mid.z); trail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  };
  for (const [x, y, z, size, turn, lead] of NAGAOKA.bursts) burst(x, y, z, size, turn, lead, size === NAGAOKA.bursts[0][3]);
  return 1.9;
}
const BUILD = {
  yahiko(g) { // Yahiko shrine, kept low so it sits at the foot of the mountain instead of towering over it: a broad
    if (hasFineSight('yahiko')) return fineSpot(g, 'yahiko'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    // worship hall with a green copper roof and the main hall behind it, and in front a vermilion torii about as tall
    // as the hall, on a stone approach between two lanterns, cedars either side (models-v2, 11-05)
    const STONE = 0xb9b2a6, CEDAR = 0x2f5d3a;
    box(g, 1.25, .05, 1.25, M(0xd9d2c3), 0, 0, -.05);                                             // the gravel court
    box(g, .2, .02, .6, M(STONE), 0, .05, .35);                                                    // the stone approach
    // (b3-spots 12-09) both halls face the approach under copper roofs whose ridge runs across it (平入, [est]); the
    // main hall a 三間社流造 (ja.wikipedia 彌彦神社), its front slope run out long over the steps; the worship hall on a
    // stone base, a porch roof (向拝) over its steps on two posts; the offering hall (幣殿) joining the two
    box(g, .7, .05, .44, M(0x9a9488), 0, .05, -.64);                                                // the main hall's stone base
    box(g, .5, .17, .34, M(0x9a6a45), 0, .1, -.68);                                                 // the main hall
    { const f = add(g, prism([[-.25, 0], [.36, 0], [-.04, .2]], .64), M(0x5f9c8a), 0, .25, -.66); f.rotation.y = -Math.PI / 2; } // its roof, the front slope run long
    box(g, .6, .02, .58, M(0x5b3e2b), 0, .23, -.6); box(g, .68, .03, .04, M(0x5f9c8a), 0, .44, -.7); // eave, ridge
    box(g, .3, .15, .2, M(0x9a6a45), 0, .1, -.42); box(g, .34, .03, .24, M(0x5f9c8a), 0, .25, -.42);   // the offering hall
    box(g, 1.08, .05, .58, M(0x9a9488), 0, .05, -.2);                                               // the worship hall's stone base
    house(g, { w: .52, d: 1, h: .22, wall: 0x9a6a45, roof: 0x5f9c8a, z: -.22, y: .1, rh: .28, ry: Math.PI / 2 }); // the worship hall
    box(g, .54, .15, .04, M(0xf2ede4), 0, .12, .05);                                                // its open white front
    for (let i = 0; i < 6; i++) box(g, .022, .21, .022, M(0x5b3e2b), -.4 + i * .16, .1, .06);         // the posts along its front
    { const p = add(g, prism([[-.13, 0], [.13, 0], [0, .08]], .36), M(0x5f9c8a), 0, .27, .16); p.rotation.y = Math.PI / 2; }  // the porch roof
    for (const x of [-.15, .15]) box(g, .026, .22, .026, M(0x5b3e2b), x, .05, .26);                  // on its two posts
    for (let i = 0; i < 3; i++) box(g, .32, .016 * (3 - i), .05, M(0x9a9488), 0, .05, .2 + i * .05);  // the steps up to it
    const t = new THREE.Group(); t.position.set(0, .05, .5); g.add(t);                             // the torii
    [-.25, .25].forEach(x => cyl(t, .035, .04, .58, M(RED), x, 0, 0, 8));
    box(t, .74, .06, .09, M(RED), 0, .56, 0); box(t, .6, .04, .06, M(RED), 0, .44, 0); box(t, .82, .03, .11, M(0x2b2b2b), 0, .62, 0);
    [-.2, .2].forEach(x => { cyl(g, .03, .04, .12, M(STONE), x, .05, .2, 6); box(g, .08, .05, .08, M(STONE), x, .17, .2); });
    [[-.62, -.5], [.62, -.45], [-.55, .1], [.6, .15]].forEach(([x, z], i) => { const proxy=cone(g, .13, .55 + (i % 2) * .1, NEARKIT.far(M(CEDAR)), x, .05, z, 7); NEARKIT.conifer(g, .15, .55 + (i % 2) * .1, CEDAR, x, .05, z, null,[proxy]); });
    NEARKIT.add(t, K => { // the torii up close: black feet, wedges, the tablet, the cap's lifted ends
      for (const x of [-.25, .25]) { K.cyl(.044, .05, .07, x, 0, 0, 0x2b2b2b, 8); K.box(.024, .055, .1, x, .425, 0, 0xa82f24); }
      for (const sx of [-1, 1]) K.box(.1, .03, .11, sx * .45, .632, 0, 0x2b2b2b, 0, 0, sx * .26);
      K.box(.085, .11, .024, 0, .455, .04, 0x3b3632); K.box(.06, .085, .028, 0, .4675, .04, 0xc69a55);
    });
    NEARKIT.add(g, K => { for (const x of [-.2, .2]) { K.box(.1, .02, .1, x, .05, .2, 0x8d877b); K.cyl(.005, .075, .05, x, .22, .2, 0x8d877b, 4); } });
    return .75;
  },
  gala(g) {
    if (SIGHT_FINE_ON) return galaStation(g);
    box(g, 2.2, .05, .45, M(0xc4bfb5), 0, 0, .75);                                                    // platform
    const tr = add(g, new THREE.CapsuleGeometry(.09, 1.7, 4, 10), M(0xf4f1e6, { roughness: .4 }), 0, .15, .62); tr.rotation.z = Math.PI / 2; // the train
    box(g, 1.8, .03, .19, M(0x4f9fd8), 0, .21, .62); box(g, 1.8, .015, .191, M(0xb06a3a), 0, .18, .62);
    box(g, 1.9, .5, .55, M(0xf4f6f7), 0, 0, .05); box(g, 1.91, .14, .56, M(0x5f7d96, { roughness: .3 }), 0, .26, .05); // the hall
    add(g, new THREE.CylinderGeometry(.4, .4, 1.95, 16, 1, false, 0, Math.PI), M(0x3f8ccf), 0, .5, .05).rotation.z = Math.PI / 2; // its barrel roof
    return 1.4;
  },
  naeba(g) {
    if (SIGHT_FINE_ON) return naebaResort(g);
    [[-.35, -.1, 1.35, .55], [.3, -.15, 1.05, .45], [-.95, .1, .85, .4], [.05, .45, .6, .7]].forEach(([x, z, h, w]) => {
      box(g, w, h, .34, M(0xf6f3ec), x, 0, z); for (let k = 1; k < h / .12; k++) box(g, w + .01, .02, .35, M(0x8fa3b4), x, k * .12, z);
      box(g, w + .02, .04, .36, M(0x5f6b78), x, h, z);
    });
    return 1.6;
  },
  murakami(g) { // Murakami, the salmon town: dark machiya with black lattice fronts and rows of salted salmon under the
    // eaves, and on the Miomote river beside them the old weir that steers the salmon into the traps (11-06)
    [-.7, -.05, .6].forEach((x, i) => {
      house(g, { w: .58, d: .5, h: .42, wall: 0x5b3e2b, roof: 0x3d4650, x, z: -.25, ry: (i - 1) * .04 });
      for (let k = 0; k < 6; k++) box(g, .012, .3, .01, M(0x2b2b2b), x - .2 + k * .08, .06, .01);           // the lattice
      box(g, .5, .02, .08, M(DARK), x, .36, .05);                                                            // the pole under the eaves
      for (let k = 0; k < 5; k++) { const f = add(g, new THREE.CapsuleGeometry(.022, .14, 3, 6), M(0xe2694b), x - .2 + k * .1, .26, .06); f.rotation.z = (k % 2 - .5) * .1; } // salmon
    });
    add(g, new THREE.PlaneGeometry(2.4, .55), modelRiverMat, 0, .03, .75).rotation.x = -Math.PI / 2;     // the river
    for (let i = 0; i < 14; i++) cyl(g, .015, .015, .16, M(0x8a6a48), -1.05 + i * .16, 0, .7 + (i % 2) * .03, 4); // the weir's stakes
    box(g, 2.2, .02, .03, M(0x8a6a48), 0, .13, .72);
    if (SIGHT_FINE_ON) { // what the town is known by, large enough to read from afar: salted salmon hung in a row to dry (12-12)
      // (it is the place's own piece, grown on its own from afar about its foot: far-detail.js signature)
      const pole = M(0x6b4c34), flesh = M(0xf08a6a), back = M(0x7d8a93), rope = M(0xd9c79a), rack = g.userData.signPiece = part(g, 'sign', 0, .28);
      for (const x of [-.78, .78]) box(rack, .05, 1.0, .05, pole, x, 0, 0); box(rack, 1.7, .05, .05, pole, 0, 1.0, 0);
      for (let k = 0; k < 6; k++) { const x = -.62 + k * .248, f = new THREE.Group(); f.position.set(x, .62, 0); f.rotation.z = (k % 2 - .5) * .08; rack.add(f);
        box(f, .012, .12, .012, rope, 0, .26, 0);
        const body = add(f, new THREE.CapsuleGeometry(.07, .36, 3, 8), flesh, 0, 0, 0); body.scale.z = .55;
        add(f, new THREE.ConeGeometry(.075, .13, 3), back, 0, -.3, 0).scale.z = .3; }
      return 1.15;
    }
    return 1;
  },
  tsukioka(g) { // the famous emerald-green hot spring, with a ryokan and steam
    if (hasFineSight('tsukioka')) return fineSpot(g, 'tsukioka'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    cyl(g, .62, .66, .08, M(0x9a948a), 0, 0, .25, 18); disc(g, .55, M(0x2fd6a8, { roughness: .15, emissive: 0x0a6b55, flatShading: false }), 0, .09, .25);
    house(g, { w: 1.2, d: .5, h: .55, wall: 0xf0e6d2, roof: 0x4a3f3a, z: -.55, rh: .25 }); box(g, 1.2, .03, .52, M(DARK), 0, .27, -.55);
    steam(g, -.1, .2, .25); steam(g, .2, .2, .2, 2);
    // a second inn across the lane, and paper lanterns along the way to the spring (11-06)
    house(g, { w: .6, d: .45, h: .48, wall: 0xe9dcc4, roof: 0x4a3f3a, x: .85, z: .2, rh: .24, ry: -.4 });
    for (let i = 0; i < 4; i++) { cyl(g, .012, .012, .3, M(DARK), -.9 + i * .1, 0, .65 - i * .22, 4); const l = ball(g, .045, M(0xfff1c4, { emissive: 0xffc96a, emissiveIntensity: .6 }), -.9 + i * .1, .32, .65 - i * .22, 6); l.scale.y = 1.4; }
    return 1.1;
  },
  tera(g) { // Teradomari's fish street: a row of seafood shops under striped awnings with their catch laid out on ice,
    if (hasFineSight('tera')) return fineSpot(g, 'tera'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    // shoppers in front, a giant crab sign on the market roof and fishing boats tied up behind (11-06)
    house(g, { w: 1.9, d: .5, h: .42, wall: 0xf3ead8, roof: 0x5a6672, z: -.3, rh: .18 }); crab(g, 0, .6, -.3, .7);
    const AWN = [[RED, WHITE], [0x2b8fd6, WHITE], [RED, WHITE], [0x2fa84f, WHITE]];
    AWN.forEach(([a, b], i) => {
      const x = -.72 + i * .48; stall(g, x, .2, a, b);
      box(g, .36, .04, .2, M(0xdff3f8, { roughness: .2 }), x, .22, .3);                                    // ice
      for (let k = 0; k < 4; k++) { const f = add(g, new THREE.CapsuleGeometry(.02, .09, 3, 6), M([0x9aa6b2, 0xe2694b, 0xd8402f, 0x9aa6b2][k]), x - .12 + k * .08, .27, .3); f.rotation.x = Math.PI / 2; }
    });
    for (let i = 0; i < 5; i++) person(g, -.8 + i * .4 + (rnd() - .5) * .1, .62 + (i % 2) * .1, [0xff5a5f, 0x2b8fd6, 0xffd23f, 0x3c9a5a, 0x8b5cf6][i]);
    [[-.6, -.95], [.4, -.95]].forEach(([x, z], i) => { box(g, .2, .1, .5, M(0xf6f6f3), x, 0, z); box(g, .15, .12, .16, M(i ? RED : 0x2b8fd6), x, .1, z - .08); });
    return 1.15;
  },
  nagaoka(g) { // The launch site uses the map's continuous Shinano, not a second rectangular river.
    if (SIGHT_FINE_ON) return nagaokaFireworks(g);
    // Keep the fireworks landmark; remove the water box that cut across land and the railway.
    // From afar the same rack in a simple form: five short steel mortars on its gravel bed, in the close form's own
    // colours and on its footprint. (They were five bare cylinders of 0x444444 spread 1.2 wide, the darkest thing in a
    // middle view and taller than the viaduct they stood across: a row of piers with no bridge, art review 12-11.)
    // The rack stands on the river's side of the Shinkansen line, which runs through the model's middle here.
    { const steel = NEARKIT.far(M(0x8792a0)), RACK_X = -.5;
      box(g, .66, .02, .2, NEARKIT.far(M(0xcfc8b6)), RACK_X, 0, -.45);
      for (let i = 0; i < 5; i++) cyl(g, .032, .036, .1, steel, RACK_X - .225 + i * .1125, .02, -.45, 8); }
    // Up close the launch tubes are what they are: a rack of banded steel mortars in a timber frame on a bed of
    // gravel, sandbags at its feet. (As five bare dark cylinders they read as the piers of a missing bridge.)
    NEARKIT.add(g, K => {
      K = K.at(0, 0, 0, 0, .72); const steel = new THREE.Color(0x8792a0), timber = 0x8a6a48;
      K.box(.86, .012, .26, 0, 0, 0, 0xcfc8b6); for (const z of [-.07, .07]) for (const y of [.028, .085]) K.box(.8, .016, .016, 0, y, z, timber);
      for (let i = 0; i <= 5; i++) for (const z of [-.07, .07]) K.box(.018, .105, .018, -.39 + i * .156, 0, z, timber);
      for (let i = 0; i < 5; i++) { const x = -.312 + i * .156, lean = (i - 2) * .06;
        K.cyl(.03, .034, .13, x, .012, 0, steel.clone().multiplyScalar(.92 + K.rnd() * .14), 10, 0, -lean);
        for (const y of [.045, .1]) K.cyl(.037, .037, .01, x + lean * (y - .077), y, 0, 0x5d6670, 10, 0, -lean);
        K.cyl(.025, .025, .004, x + lean * .07, .142, 0, 0x2a2e33, 10, 0, -lean); }
      for (const [x, z, a] of [[-.42, .11, .3], [-.25, .12, -.2], [.1, .115, .1], [.36, .11, -.3], [.43, -.1, .4], [-.1, -.12, 0]]) K.blob(.036, x, .016, z, 0xc9b78f, .45, a, 1.5);
    }, -.5, 0, -.45);
    const b = new THREE.Group(); b.position.set(0, 2.1, -.2); b.userData.anim = true; g.add(b); anims.push({ o: b, kind: 'burst', of: 'nagaoka' });
    const C = [0xffd23f, 0xff5a5f, 0x8b5cf6, 0x38bdf8, 0xff9f1c];
    for (let i = 0; i < 16; i++) {
      const dir = new THREE.Vector3(Math.cos(i * 2.4) * Math.sin(i * .7 + 1), Math.cos(i * .7 + 1) * .8, Math.sin(i * 2.4) * Math.sin(i * .7 + 1)).normalize();
      const r = add(b, new THREE.CylinderGeometry(.015, .015, .45, 4), glow(C[i % 5])); r.position.copy(dir).multiplyScalar(.3); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      ball(b, .05, glow(C[i % 5]), dir.x * .55, dir.y * .55, dir.z * .55, 5);
    }
    ball(b, .08, glow(0xffffff), 0, 0, 0, 6);
    return 2.7;
  },
  // Echigo-Yuzawa Station (user 11-14, where the guest trip begins): the Shinkansen on its viaduct under a long platform
  // roof, an E7 at each side of it; the station hall at the foot of the viaduct with its glass front and the plaza where
  // the guests are met; the Joetsu Line's little train at ground level; behind, the snowy ski slope and the hot-spring
  // inns with their steam.
  yuzawa(g) {
    if (hasFineSight('yuzawa')) return fineSpot(g, 'yuzawa'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    const viaduct = M(CONC), roof = M(0x8f9ca8, { roughness: .5 }), glass = M(0x9fd2ea, { roughness: .15, metalness: .2 });
    for (let x = -.8; x <= .81; x += .4) box(g, .07, .3, .4, viaduct, x, 0, .3);                 // the piers
    box(g, 1.85, .07, .5, viaduct, 0, .3, .3);                                                   // the deck
    const shell = add(g, new THREE.CylinderGeometry(.55, .55, 1.15, 16, 1, true, Math.PI / 2 - .62, 1.24), roof, 0, .08, .3);
    shell.rotation.z = Math.PI / 2; shell.material.side = THREE.DoubleSide;                      // a shallow arched canopy, the trains' noses out
    [.14, .46].forEach((z, i) => {                                                                // an E7 each side
      const t = add(g, new THREE.CapsuleGeometry(.075, 1.05, 4, 8), M(0xf4f1e6, { roughness: .4 }), i ? .12 : -.1, .45, z); t.rotation.z = Math.PI / 2;
      box(g, 1.05, .035, .155, M(0x4f9fd8), i ? .12 : -.1, .48, z); box(g, 1.05, .012, .156, M(0xb06a3a), i ? .12 : -.1, .455, z);
    });
    box(g, .9, .26, .32, M(0xeef0f0), .1, 0, -.12); box(g, .6, .16, .02, glass, .1, .05, -.285);  // the hall and its glass front
    box(g, .94, .03, .36, M(0x5d6a76), .1, .26, -.12);
    box(g, .22, .06, .02, M(0x2d6fb5), .1, .2, -.29);                                             // the station's blue sign
    box(g, 1.2, .012, .32, M(0xc9c4ba), .1, 0, -.48);                                             // the plaza
    const bus = box(g, .26, .09, .09, M(0x2fa36b), -.25, .012, -.5); box(g, .26, .025, .092, M(0xffffff), -.25, .06, -.5); void bus;
    box(g, .11, .055, .06, M(0x2c2c2c), .42, .012, -.52); person(g, .2, -.44, 0xff9f1c, .012); person(g, .27, -.42, 0x3b82f6, .012);
    box(g, 1.9, .01, .05, M(0x6b6158), 0, 0, .72);                                                // the Joetsu Line at ground level
    const ltd = add(g, new THREE.CapsuleGeometry(.05, .34, 3, 6), M(0xf2f2ec), .45, .07, .72); ltd.rotation.z = Math.PI / 2;
    box(g, .34, .02, .102, M(0x2f8f4e), .45, .07, .72);                                           // its green band
    const slope = add(g, new THREE.ConeGeometry(.9, .75, 5), M(0xf4f6f8, { flatShading: true }), -.55, 0, -1.15); slope.position.y = .37;
    box(g, .02, .5, .02, M(0x5b3e2b), -.35, .1, -.95).rotation.z = .55;                          // a ski lift's line
    house(g, { w: .4, d: .32, h: .3, roof: snowRoof, x: .55, z: -.95, rh: .26 }); house(g, { w: .44, d: .34, h: .36, wall: 0xe9dcc4, roof: snowRoof, x: .95, z: -.75, rh: .26, ry: .2 });
    steam(g, .75, .45, -.95, 2);
    return 1;
  },
  takada(g) { // the three-tier castle keep with its moat ringed by cherry trees — one of Japan's big three night-time cherry blossom spots
    if (hasFineSight('takada')) return fineSpot(g, 'takada'); // (art review 12-11: rebuilt from the asset library; ?sightfine=off: the old one)
    add(g, new THREE.RingGeometry(1, 1.25, 36), riverMat, 0, .05, 0).rotation.x = -Math.PI / 2;
    // (b3-spots 12-09) Takada had no stone walls, only earthworks (土塁): the turret stands on a grassed bank, not on
    // stone. The three-storey turret (三重櫓, rebuilt 1993): white plaster, grey tile, each roof's eave a thick white
    // band (塗籠), a row of dark windows on each storey, a small gable (千鳥破風) on the first two roofs' fronts. [est]
    box(g, .86, .14, .76, M(0x86b866), 0, 0, 0); box(g, .7, .04, .6, M(0x9a9488), 0, .14, 0);
    let y = .18; [[.66, .58, .3], [.48, .42, .26], [.34, .3, .22]].forEach(([w, d, h], i) => {
      box(g, w, h, d, M(0xf4f6f7), 0, y, 0); // (white plaster under the role of a plain wall: the close-up form leaves it white, sight-near.js)
      for (const sz of [-1, 1]) for (let k = 0, n = 5 - i; k < n; k++) box(g, w * .09, h * .2, .012, M(0x2f3336), (k - (n - 1) / 2) * w / n, y + h * .45, sz * (d / 2 + .004));
      for (const sx of [-1, 1]) for (let k = 0, n = 4 - i; k < n; k++) box(g, .012, h * .2, d * .1, M(0x2f3336), sx * (w / 2 + .004), y + h * .45, (k - (n - 1) / 2) * d / n);
      y += h; box(g, w * 1.12, .03, d * 1.12, M(0xf4f6f7), 0, y, 0); hipRoof(g, w * 1.3, d * 1.3, .16, M(0x3d4650), y + .02);
      if (i < 2) for (const sz of [-1, 1]) { const gb = add(g, prism([[-w * .2, 0], [w * .2, 0], [0, .1]], .06), M(0x3d4650), 0, y + .05, sz * d * .52); box(g, w * .3, .07, .012, M(0xf4f6f7), 0, y + .03, sz * d * .55); void gb; }
      y += .12; });
    box(g, .05, .02, .16, M(0x3d4650), 0, y - .03, 0);
    // The outer water rim is 1.25; keep the whole cherry canopy on the bank and leave the bridge approach open.
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + .2; if (Math.sin(a) > .92 && Math.abs(Math.cos(a)) < .32) continue;
      roundTree(g, Math.cos(a) * 1.83, Math.sin(a) * 1.83, .95, sakuraMat); }
    // the red Gokuraku bridge over the moat, and paper lanterns round it for the night-time cherry blossom (11-06)
    box(g, .22, .04, .5, M(0xd8402f), 0, .1, 1.12); [-.12, .12].forEach(x => box(g, .02, .06, .5, M(0xd8402f), x, .14, 1.12));
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + .45; const l = ball(g, .045, M(0xfff1c4, { emissive: 0xffc96a, emissiveIntensity: .6 }), Math.cos(a) * 1.75, .32, Math.sin(a) * 1.75, 6); l.scale.y = 1.3; }
    return 1.35;
  },
  itoi(g) { // a pebble beach where kids hunt for green jade
    box(g, 2.6, .07, 1.2, M(SAND), 0, 0, 0);
    for (let i = 0; i < 4; i++) { const w = add(g, new THREE.TorusGeometry(.4 + i * .12, .025, 4, 18, Math.PI * .7), M(0xffffff)); w.rotation.x = -Math.PI / 2; w.rotation.z = Math.PI * .65; w.position.set(-.3 + i * .35, .09, .75); }
    for (let i = 0; i < 18; i++) add(g, new THREE.DodecahedronGeometry(.05 + rnd() * .04, 0), M(i % 3 ? 0xb9b2a6 : 0x2fa36b, { roughness: i % 3 ? .9 : .3 }), (rnd() - .5) * 2.2, .1, (rnd() - .5) * .9);
    person(g, .2, -.2, 0xff9f1c, .07); person(g, -.35, .05, 0xff5a5f, .07);
    return .65;
  },
  kinzan(g) { // Doyu-no-Warito, the mountain split in two by mining, with a mine mouth and a cart of gold
    if (hasFineSight('kinzan')) return fineSpot(g, 'kinzan'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    // the split mountain is faceted like the relief around it: a ridge cut down the middle by a deep V, bare rock on the
    // steep faces and the cleft, the season's green on the gentler slopes and the shoulders
    const warito = part(g, 'warito'), portal = part(g, 'portal', 0, .7), cart = part(g, 'cart', 0, 1.3);
    const NX = 26, NZ = 10, W = 1.3, D = .6, ys = [];
    const height = (x, z) => { const u = Math.abs(x), cut = THREE.MathUtils.smoothstep(u, .08, .3), fall = Math.max(0, 1 - ((u - .3) / (W - .3)) ** 1.6);
      return 1.5 * cut * (u < .3 ? 1 : fall) * Math.pow(Math.max(0, 1 - (z / D) ** 2), .55); };
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = -W + 2 * W * i / NX, z = -D + 2 * D * j / NZ, h = height(x, z); ys.push([x, h > .05 ? h * (.92 + rnd() * .16) : 0, z]); }
    const rockPos = [], greenPos = [], V = (i, j) => ys[j * (NX + 1) + i];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) [[V(i, j), V(i, j + 1), V(i + 1, j)], [V(i + 1, j), V(i, j + 1), V(i + 1, j + 1)]].forEach(t => {
      if (t.every(p => p[1] === 0)) return;
      const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...t[1]).sub(new THREE.Vector3(...t[0])), new THREE.Vector3(...t[2]).sub(new THREE.Vector3(...t[0]))).normalize();
      (n.y < .62 || t.some(p => Math.abs(p[0]) < .32) ? rockPos : greenPos).push(...t.flat());
    });
    [[rockPos, M(0xb7814f)], [greenPos, mtnMat[0]]].forEach(([p, mat]) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.computeVertexNormals(); warito.add(new THREE.Mesh(geo, mat)); });
    box(portal, .9, .5, .4, M(0x8d7a64), 0, 0, 0); add(portal, new THREE.CircleGeometry(.17, 12, 0, Math.PI), M(0x1d1f24), 0, .02, .21);
    box(cart, .05, .02, 1, M(0x555555), -.07, 0, -.05); box(cart, .05, .02, 1, M(0x555555), .07, 0, -.05);
    box(cart, .26, .16, .32, M(0x6b4a32), 0, .05, .05); for (let i = 0; i < 4; i++) ball(cart, .06, M(0xffd23f, { metalness: .6, roughness: .3, emissive: 0x6b4a00 }), -.06 + (i % 2) * .12, .24, i >> 1 ? .11 : -.01, 6);
    return 1.7;
  },
  ogi(g) { // tub boats in the cove, each with a boatwoman in a straw hat working a long oar (after GPT's model)
    const cove = part(g, 'cove'), boats = part(g, 'boats'), k = .76;
    const water = coveMat, wood = M(0xb58a55), rim = M(0x665b43), pale = M(0xe3ccb0), dark = M(0x343c35);
    disc(cove, 1.65 * k, water, 0, .02, 0, 1, .85);
    // a little boarding pier: planks and mooring posts
    for (let i = 0; i < 14; i++) box(cove, .11 * k, .08 * k, .64 * k, i % 2 ? wood : pale, (-.95 + i * .115) * k, .07 * k, -.95 * k);
    for (const x of [-.94, .52]) for (const z of [-1.18, -.71]) cyl(cove, .035 * k, .035 * k, .34 * k, rim, x * k, 0, z * k, 8);
    // (from afar one tub and its boatwoman must read: the nearer tub is drawn large, 12-12)
    (SIGHT_FINE_ON ? [[-.3, .25, 2], [.8, -.5, 1.1]] : [[-.48, .2, 1], [.65, -.15, .82]]).forEach(([x, z, s], i) => {
      const t = new THREE.Group(); t.position.set(x * k, .05, z * k); t.scale.setScalar(s * k); boats.add(t);
      // the tub: a turned wooden hull, staves, two hoops and a seat board
      const profile = [[0, .015], [.35, .015], [.45, .22], [.45, .29], [.41, .3], [.4, .25], [.32, .06], [0, .06]].map(p => new THREE.Vector2(...p));
      add(t, new THREE.LatheGeometry(profile, 24), wood).scale.z = .82;
      for (let j = 0; j < 20; j++) { const a = j / 20 * Math.PI * 2; add(t, new THREE.BoxGeometry(.012, .18, .018), pale, Math.cos(a) * .423, .18, Math.sin(a) * .347).rotation.y = -a; }
      for (const [y, r] of [[.075, .375], [.255, .443]]) { const b = add(t, new THREE.TorusGeometry(r, .012, 6, 48), rim, 0, y, 0); b.rotation.x = Math.PI / 2; b.scale.y = .82; }
      add(t, new THREE.BoxGeometry(.65, .045, .105), pale, 0, .18, -.08);
      // the boatwoman: red skirt, navy top, apron, straw hat
      for (const lx of [-.065, .065]) cyl(t, .025, .025, .25, dark, lx, .07, .15, 6);
      add(t, new THREE.CylinderGeometry(.1, .15, .2, 12), M(0xdf5144), 0, .35, .15);
      add(t, new THREE.CylinderGeometry(.085, .1, .23, 12), M(0x315e91), 0, .54, .15);
      add(t, new THREE.BoxGeometry(.16, .2, .015), pale, 0, .48, .245);
      ball(t, .07, M(0xe1b28b), 0, .72, .15, 8);
      add(t, new THREE.ConeGeometry(.17, .12, 24), pale, 0, .81, .15).rotation.z = .12;
      // the oar swings on its own (animateSpots 'paddle'); the tub bobs
      const oar = new THREE.Group(); oar.position.set(.27, .52, .29); oar.userData.anim = true; t.add(oar); anims.push({ o: oar, kind: 'paddle', ph: i });
      add(oar, new THREE.CylinderGeometry(.018, .018, .81, 6), wood, .05, -.265, .11).quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(.1, -.77, .22).normalize());
      add(oar, new THREE.BoxGeometry(.1, .26, .035), pale, .1, -.65, .22).rotation.x = -.3;
      for (let j = 0; j < 3; j++) { const w = add(cove, new THREE.TorusGeometry(.56 + j * .14, .009, 4, 40, Math.PI * .8), pale, x * k, .04, z * k); w.rotation.set(-Math.PI / 2, 0, i + .4); w.scale.set(s * k, s * k * .75, 1); }
      bake(t); t.userData.anim = true; anims.push({ o: t, kind: 'bob', ph: i * 2 }); // merged while still, then set bobbing
      if (SIGHT_FINE_ON && !i) g.userData.signPiece = t; // (the near one is the place's own piece, grown on its own from afar: far-detail.js signature)
    });
    return .85;
  },
  marinepia(g) { // the aquarium's glass dome with a dolphin leaping out of the pool
    box(g, 1.3, .3, .8, M(0xf4f6f7), -.2, 0, -.35);
    const d = add(g, new THREE.SphereGeometry(.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0xbfe3f2, { roughness: .2, metalness: .1 }), -.2, .3, -.35);
    disc(g, .7, poolMat, .35, .06, .55, 1, .6); cyl(g, .72, .74, .05, M(CONC), .35, 0, .55, 20).scale.z = .6;
    const dol = new THREE.Group(); dol.userData.anim = true; dol.position.set(.35, 0, .55); g.add(dol); anims.push({ o: dol, kind: 'leap' });
    const body = add(dol, new THREE.CapsuleGeometry(.08, .3, 4, 8), M(0x8aa1b3)); body.rotation.z = Math.PI / 2; cone(dol, .05, .1, M(0x8aa1b3), 0, .06, 0, 4);
    return 1.1;
  },
  piabandai(g) { // the market hall with a giant seafood bowl on the roof
    house(g, { w: 1.6, d: .7, h: .4, wall: 0xf3efe6, roof: 0x5a6672, rh: .14 });
    const bowl = new THREE.Group(); bowl.position.y = .58; g.add(bowl);
    const b = add(bowl, new THREE.SphereGeometry(.4, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M(0xb32e2e, { side: THREE.DoubleSide }), 0, .38, 0);
    disc(bowl, .38, M(0xffffff), 0, .37, 0);
    [[0xff8a5b, -.14, -.1], [0xff8a5b, .05, -.15], [0xf7c6c0, .16, .05], [0xffd23f, -.08, .14], [0xff6f61, .12, .17]].forEach(([c, x, z]) => box(bowl, .14, .04, .09, M(c), x, .37, z).rotation.y = rnd() * 3);
    return 1.25;
  },
  hyoko(g) { // a small lake where swans spend the winter
    disc(g, 1, riverMat, 0, .08, 0, 1.45, .9); add(g, new THREE.RingGeometry(1, 1.12, 36), M(SAND), 0, .07, 0).rotation.x = -Math.PI / 2; g.children[g.children.length - 1].scale.set(1.45, .9, 1);
    g.add(swans);
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Group(), w = M(0xffffff, { roughness: .5, flatShading: false });
      ball(s, .17, w, 0, 0, 0).scale.set(1, .7, 1.5); add(s, new THREE.CylinderGeometry(.03, .045, .3, 6), w, 0, .18, .17).rotation.x = -.25;
      ball(s, .06, w, 0, .33, .22, 6); cone(s, .025, .1, M(0xff9f1c), 0, .3, .29, 5).rotation.x = Math.PI / 2;
      s.userData = { anim: true, a: i / 6 * Math.PI * 2 + rnd(), r: .3 + rnd() * .45, sp: .1 + rnd() * .12 }; swans.add(s);
    }
    roundTree(g, 1.55, .3, .9, treeMats[1]); roundTree(g, -1.5, -.35, .9, treeMats[1]);
    return .7;
  },
  iwamuro(g) { // a free foot bath under a little roof, and an old wooden inn
    if (hasFineSight('iwamuro')) return fineSpot(g, 'iwamuro'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    disc(g, .3, M(0x9fd8c8, { roughness: .2 }), 0, .08, .4); cyl(g, .34, .36, .07, M(0x9a948a), 0, 0, .4, 16);
    [[-.32, .1], [.32, .1], [-.32, .7], [.32, .7]].forEach(([x, z]) => cyl(g, .025, .025, .4, M(DARK), x, 0, z, 5));
    const r = new THREE.Mesh(prism([[-.45, 0], [.45, 0], [0, .2]], .8), M(0x5b4a3e)); r.position.set(0, .4, .4); g.add(r);
    house(g, { w: 1.1, d: .5, h: .5, wall: 0xe9dcc4, roof: 0x3d4650, z: -.5, rh: .25 }); steam(g, 0, .2, .4, 2);
    return 1;
  },
  sasagawa(g) { // a ragged line of sea rocks, with a sightseeing boat
    for (let i = 0; i < 9; i++) {
      const r = add(g, new THREE.DodecahedronGeometry(.2 + rnd() * .2, 0), M(0x8d8178), (rnd() - .5) * .6, .15, (i - 4) * .3); r.scale.y = 1.6 + rnd() * 2;
      if (i % 3 === 0) cone(g, .14, .28, mtnMat[0], r.position.x, .1 + r.scale.y * .3, r.position.z, 5);
    }
    const arch = add(g, new THREE.TorusGeometry(.3, .11, 6, 10, Math.PI), M(0x8d8178), -.55, 0, .5); arch.rotation.y = .4;
    // the sightseeing boat: white hull with a pointed bow, a blue-roofed cabin with windows (a pair of boxes until 11-06)
    { const sh = new THREE.Shape(); sh.moveTo(-.11, -.3); sh.lineTo(.11, -.3); sh.lineTo(.11, .12); sh.quadraticCurveTo(.11, .24, 0, .32); sh.quadraticCurveTo(-.11, .24, -.11, .12); sh.lineTo(-.11, -.3);
      const hg = new THREE.ExtrudeGeometry(sh, { depth: .1, bevelEnabled: false }); hg.rotateX(-Math.PI / 2); add(g, hg, M(0xffffff), -.9, 0, -.4);
      box(g, .18, .1, .26, M(0xf6f6f3), -.9, .1, -.45); box(g, .185, .04, .265, M(0x2a3442), -.9, .14, -.45); box(g, .2, .02, .28, M(0x2b8fd6), -.9, .2, -.45); }
    return 1.1;
  },
  okutadami(g) { // illustrated gravity dam and impounded valley, not surveyed geography
    // Reference: official Tours/StockPhotos.html, 奥只見ダム02. Straight crest,
    // battered downstream face, central outlet and wooded interlocking shores.
    // All coordinates stay inside the existing 1.9-unit landmark clearance.
    const waterY = .64;
    const surface = (points, y, mat) => {
      const shape = new THREE.Shape();
      points.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2);
      return add(g, geo, mat, 0, y, 0);
    };
    // Open shore runs around the upstream end; the straight missing edge is the dam.
    const shore = [[-.75,.2],[-.67,-.28],[-.42,-.6],[-.57,-.96],[-.27,-1.35],
      [-.08,-1.52],[.18,-1.32],[.28,-.98],[.65,-.75],[.5,-.32],[.75,.2]];
    const ridge = [[-1.04,.4,.84],[-1.16,-.2,1.02],[-.91,-.6,1.12],[-.89,-1.04,.94],[-.48,-1.48,.8],
      [-.08,-1.67,.74],[.41,-1.48,.84],[.65,-1.12,.99],[1.04,-.73,.86],[1.16,-.22,.93],[1.02,.4,.8]];
    const foot = [[-1.25,.72],[-1.55,-.16],[-1.36,-.65],[-1.16,-1.17],[-.62,-1.68],
      [-.08,-1.82],[.58,-1.65],[.93,-1.35],[1.42,-.78],[1.53,-.12],[1.23,.73]];
    const strip = (inner, outer, mat) => {
      const vertices = [];
      const triangle = (a, b, c) => {
        // Consistent upward winding, also on the asymmetric folded banks.
        const normalY = (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
        const normalZ = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
        if (normalY === 0 && normalZ === 0) return;
        if (normalY < 0 || (normalY === 0 && normalZ < 0)) [b,c] = [c,b];
        vertices.push(...a,...b,...c);
      };
      for (let i=0; i<inner.length-1; i++) {
        triangle(inner[i], outer[i], inner[i+1]);
        triangle(inner[i+1], outer[i], outer[i+1]);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
      geo.computeVertexNormals(); add(g,geo,mat);
    };
    const lip = shore.map(([x,z]) => [x,waterY-.012,z]);
    const tops = ridge.map(([x,z,y]) => [x,y,z]);
    strip(lip,tops,mtnMat[0]);
    strip(tops,foot.map(([x,z]) => [x,0,z]),mtnMat[2]);
    // Close the two abutment ends to ground, without a circular raised plinth.
    strip([lip[0],tops[0], [foot[0][0],0,foot[0][1]]],
      [[-.75,0,.2],[-1.04,0,.4],[foot[0][0],0,foot[0][1]]],mtnMat[1]);
    strip([lip[10],tops[10],[foot[10][0],0,foot[10][1]]],
      [[.75,0,.2],[1.02,0,.4],[foot[10][0],0,foot[10][1]]],mtnMat[1]);
    surface(shore,waterY,modelRiverMat);
    // Solid trapezoidal gravity section: upright upstream, broad downstream toe.
    const dam = add(g,prism([[.2,0],[.56,0],[.29,.7],[.2,.7]],1.5),M(CONC));
    dam.rotation.y = -Math.PI/2;
    box(g,1.62,.055,.16,M(CONC),0,.7,.245);
    [-.5,-.25,0,.25,.5].forEach(x => {
      const seam = box(g,.012,.65,.012,M(ROCK),x,.025,.43);
      seam.rotation.x = -.368;
    });
    // Low parapets and a tiny gate house give the crest human scale.
    [.18,.31].forEach(z => box(g,1.58,.045,.022,M(ROCK),0,.755,z));
    box(g,.23,.12,.16,M(CONC),-.08,.755,.245);
    box(g,.25,.025,.18,M(TILE),-.08,.875,.245);
    // Dry spillway channel (not a permanent waterfall) empties into a tailwater pool.
    strip([[-.14,.69,.305],[-.14,.035,.58]],[[.06,.69,.305],[.06,.035,.58]],M(TILE));
    [-.17,.09].forEach(x => strip([[x-.025,.7,.3],[x-.025,.035,.6]],
      [[x+.025,.7,.3],[x+.025,.035,.6]],M(CONC)));
    const tail = [[-.18,.54],[.1,.54],[.16,.86],[.33,1.12],[.24,1.43],
      [.08,1.57],[-.1,1.43],[.04,1.1],[-.14,.86]];
    surface(tail,.026,modelRiverMat);
    const tailRim = [...tail,tail[0]];
    strip(tailRim.map(([x,z]) => [x,.018,z]),
      tailRim.map(([x,z],i) => [x+(i===0 || i>5 ? -.09 : .09),.005,z]),M(ROCK));
    return 1.12;
  },
  tsumari(g) { // Kinare's square courtyard pool, and a rainbow artwork in the fields
    [[0, -.55, 1.2, .1], [0, .55, 1.2, .1], [-.55, 0, .1, 1.2], [.55, 0, .1, 1.2]].forEach(([x, z, w, d]) => box(g, w, .32, d, M(0xe2ded6), x, 0, z));
    disc(g, .48, poolMat, 0, .05, 0);
    const C = [0xff5a5f, 0xff9f1c, 0xffd23f, 0x2fa84f, 0x2b8fd6, 0x8b5cf6];
    C.forEach((c, i) => { const a = add(g, new THREE.TorusGeometry(.32 - i * .04, .025, 5, 14, Math.PI), M(c, { roughness: .4 }), .95, 0, .85); a.rotation.y = .6; });
    // a big polka-dot flower in the paddies, like Kusama's "Tsumari in Bloom" (11-06)
    const fl = new THREE.Group(); fl.position.set(-.95, 0, .8); g.add(fl);
    cyl(fl, .04, .05, .55, M(0x2fa84f), 0, 0, 0, 6);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, p = ball(fl, .17, M(i % 2 ? 0xd8402f : 0xff6f9a, { roughness: .4 }), Math.cos(a) * .2, .65, Math.sin(a) * .2, 10); p.scale.set(1, .45, 1); }
    ball(fl, .12, M(0xffd23f), 0, .7, 0, 10);
    for (let i = 0; i < 10; i++) { const a = i * 2.4; ball(fl, .03, M(0xffffff), Math.cos(a) * .27, .73, Math.sin(a) * .27, 5); }
    [-1, 1].forEach(sd => { const lf = ball(fl, .12, M(0x2fa84f), sd * .14, .3, 0, 8); lf.scale.set(1.4, .3, .6); });
    return .85;
  },
  bijin(g) { // a grove of tall, straight beech trees with pale trunks
    for (let i = 0; i < 11; i++) {
      const x = (rnd() - .5) * 1.8, z = (rnd() - .5) * 1.4, h = .9 + rnd() * .5;
      cyl(g, .035, .045, h, M(0xd9d4c8), x, 0, z, 5); ball(g, .2, treeMats[1], x, h + .05, z, 7).scale.set(1, 1.7, 1);
    }
    return 1.6;
  },
  umigatari(g) { // the aquarium by the sea, with penguins lined up on the rocks
    if (hasFineSight('umigatari')) return fineSpot(g, 'umigatari'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    box(g, 1.2, .55, .6, M(0xf6f7f8), 0, 0, -.4); box(g, 1.1, .4, .02, M(0x9cc9e8, { roughness: .1, metalness: .2 }), 0, .08, -.09);
    // the sea terrace: a long pool whose far edge meets the sea, so the water seems to run on into the Sea of Japan (11-06)
    box(g, 1.6, .06, .55, M(CONC), 0, 0, .55); box(g, 1.56, .02, .5, poolMat, 0, .06, .55);
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Group(); p.position.set(-.6 + i * .24, .05, .05 + (i % 2) * .08); g.add(p);
      ball(p, .07, M(0x222831), 0, .1, 0, 7).scale.set(1, 1.5, 1); ball(p, .05, M(0xffffff), 0, .09, .03, 6).scale.set(1, 1.5, .6); cone(p, .015, .04, M(0xff9f1c), 0, .2, .06, 4).rotation.x = Math.PI / 2;
    }
    return .95;
  },
  akakura(g) { // a hot-spring village under Mt. Myoko, with an outdoor bath
    if (hasFineSight('akakura')) return fineSpot(g, 'akakura'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    house(g, { w: .55, d: .45, h: .38, wall: 0xe9dcc4, roof: snowRoof, x: -.45, z: -.35, rh: .3 });
    house(g, { w: .5, d: .4, h: .32, roof: snowRoof, x: .45, z: -.45, rh: .3, ry: -.2 });
    house(g, { w: .45, d: .38, h: .3, wall: 0xf0e6d2, roof: snowRoof, x: .1, z: .55, rh: .26, ry: .3 });
    disc(g, .3, M(0x9fd8c8, { roughness: .2 }), -.5, .07, .45); cyl(g, .33, .35, .06, M(0x9a948a), -.5, 0, .45, 14); steam(g, -.5, .15, .45);
    return .9;
  },
  nou(g) { // the crab street: stalls boiling red snow crabs, with a giant one on the roof
    if (hasFineSight('nou')) return fineSpot(g, 'nou'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
    [[-.5, 0xd8402f, WHITE], [0, 0xff9f1c, WHITE], [.5, 0xd8402f, WHITE]].forEach(([x, a, b]) => stall(g, x, .3, a, b));
    house(g, { w: 1.5, d: .45, h: .42, wall: 0xf5f1ea, roof: 0x2b6cb0, z: -.25, rh: .15 }); crab(g, 0, .6, -.25, .75);
    for (let i = 0; i < 3; i++) crab(g, -.5 + i * .5, .22, .32, .35);
    return 1.15;
  },
  toki(g) { // a crested ibis with pink wings under the aviary dome (one part: the aviary)
    const av = part(g, 'aviary');
    add(av, new THREE.SphereGeometry(.85, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fb2c1, wireframe: true }), 0, 0, 0);
    disc(av, .82, padMats[1], 0, .04, 0); cyl(av, .025, .03, .35, M(WOOD), 0, 0, 0, 5);
    const b = new THREE.Group(); b.position.set(0, .45, 0); av.add(b);
    ball(b, .15, M(0xf7e6e0, { flatShading: false }), 0, 0, 0).scale.set(1, .8, 1.5);
    [-1, 1].forEach(sd => { const w = ball(b, .12, M(0xf3a29a, { flatShading: false }), sd * .1, .03, -.04); w.scale.set(.4, .7, 1.4); });
    ball(b, .07, M(0xf7e6e0, { flatShading: false }), 0, .12, .2, 8); ball(b, .045, M(0xe0383b), 0, .12, .25, 6);
    const k = cone(b, .025, .22, M(0x2b2b2b), 0, .03, .35, 5); k.rotation.x = Math.PI / 2 + .5;
    return 1;
  },
  shukunegi(g) { // tightly packed shipwrights' houses and the pointed "triangle house" (two parts)
    const vil = part(g, 'houses'), tri = part(g, 'triangle');
    [[-.55, -.4], [0, -.5], [.5, -.35], [-.6, .2], [.55, .25], [-.15, .55]].forEach(([x, z], i) => house(vil, { w: .4, d: .34, h: .3, wall: 0x5b3e2b, roof: 0x3d4650, x, z, rh: .2, ry: (rnd() - .5) * .3 }));
    const t = new THREE.Mesh(prism([[-.3, -.22], [.3, -.22], [0, .4]], .34), M(0x6b4a32)); t.rotation.x = -Math.PI / 2; t.position.set(0, .17, 0); tri.add(t);
    const tr = new THREE.Mesh(prism([[-.36, 0], [.36, 0], [0, .2]], .7), M(0x3d4650)); tr.position.set(0, .34, .05); tr.rotation.y = Math.PI / 2; tri.add(tr);
    return .75;
  }
};

// merge every non-moving part of a model by material: a model drawn in a handful of calls instead of dozens
const isAnimated = o => { for (let p = o; p; p = p.parent) if (p.userData.anim) return true; return false; };
// a named part of a model (userData.part) is merged on its own, so it can still be moved as one piece
function part(g, name, x = 0, z = 0) { const p = new THREE.Group(); p.position.set(x, 0, z); p.userData.part = name; g.add(p); return p; }
const inPart = (o, g) => { for (let p = o.parent; p && p !== g; p = p.parent) if (p.userData.part) return true; return false; };
// GALA uses Astra's Blender model, sized to the code model's footprint. The choice and LOD live in kit.js.
// Yahiko and Sado Kinzan use their recognisable code models; Kiyotsu and Naeba returned to code on 11-05.
function kitLandmark(g, { asset, lod }) {
  const old = new THREE.Box3().setFromObject(g), size = old.getSize(new THREE.Vector3());
  // Find animations while the old parent chains still lead to g; clear() detaches those children.
  anims.splice(0, anims.length, ...anims.filter(a => { let o = a.o; while (o && o !== g) o = o.parent; return o !== g; }));
  g.clear();
  const parts = kitParts(asset, lod), box3 = new THREE.Box3();
  parts.forEach(({ geo }) => { geo.computeBoundingBox(); box3.union(geo.boundingBox); });
  const ks = box3.getSize(new THREE.Vector3()), k = Math.max(size.x, size.z) / Math.max(ks.x, ks.z);
  parts.forEach(({ geo, mat }) => { const m = new THREE.Mesh(geo, mat); m.scale.setScalar(k); g.add(m); });
  return ks.y * k;
}

function bake(g) {
  g.updateMatrixWorld(true);
  g.children.filter(c => c.userData.part).forEach(bake);
  const inv = g.matrixWorld.clone().invert(), byMat = new Map(), done = [];
  g.traverse(o => {
    if (!o.isMesh || isAnimated(o) || o.material.wireframe || inPart(o, g)) return;
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    Object.keys(geo.attributes).forEach(k => { if (k !== 'position' && k !== 'normal' && k !== 'aHome' && !(k === 'color' && o.material.vertexColors)) geo.deleteAttribute(k); }); // aHome: areas/kit.js; colour: Astra's models
    geo.clearGroups(); geo.applyMatrix4(inv.clone().multiply(o.matrixWorld));
    if (!byMat.has(o.material)) byMat.set(o.material, []); byMat.get(o.material).push(geo); done.push(o);
  });
  done.forEach(o => { o.parent.remove(o); o.geometry.dispose(); });
  byMat.forEach((geos, mat) => {
    const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = m.receiveShadow = true; g.add(m);
    if (plainPlaceMaterials.has(mat)) plainPlaceMeshes.add(m);
  });
  g.traverse(o => { if (o.isMesh && !o.material.wireframe && o.material !== steamMat && !o.material.transparent) { o.castShadow = o.receiveShadow = true; if (isAnimated(o)) markMovingCaster(o); } });
}

Object.assign(BUILD, extraModels({ THREE, M, add, box, cyl, ball, disc, house, prism, person, bake, anims, riverMat, treeMats, mtnMat, near: NEARKIT, fine: fineSpot }));
const SIGHT_BUILD = sightModels({ THREE, M, add, box, cyl, ball, disc, house, prism, person, steam, riverMat, poolMat, treeMats, sakuraMat, near: NEARKIT, fineSeasonal });

// a thin ring that pulses gently under whichever place is selected (it should frame the model, not outshine it)
const pick = new THREE.Mesh(new THREE.RingGeometry(.95, 1.04, 48), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false }));
pick.rotation.x = -Math.PI / 2; pick.visible = false;

// shared with the area packs (js/areas/*.js), which build in the same style
export { M, add, box, cyl, cone, ball, disc, prism, house, bake, part };

// Places by the water are built with one side meant for it (the boats, the waves, the pool): which side, in the model's own
// x/z. When built, the model turns that side to the real water nearby and then steps back onto the land until most of it
// stands on dry ground (models-v2 11-06: Teradomari, Nou, the aquariums stood 20-40% in the sea, facing the wrong way).
const WATER_SIDE = { tera: [0, -1], nou: [0, -1], itoi: [0, 1], umigatari: [0, 1], marinepia: [0, 1], sasagawa: [-1, 0], piabandai: [0, -1] };
const WET_OK = { sasagawa: .45, itoi: .3 };
const wet = (x, z) => !onLand(x / KX + 138.75, 37.62 - z / K) || nearRiver(x, z, 0);
function wetShare(g) {
  g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g); let n = 0, w = 0;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { n++; if (wet(b.min.x + (b.max.x - b.min.x) * i / 8, b.min.z + (b.max.z - b.min.z) * j / 8)) w++; }
  return w / n;
}
function faceWater(s, g) {
  const [ax, az] = WATER_SIDE[s.id]; let wx = 0, wz = 0;
  for (const r of [1, 1.8]) for (let a = 0; a < 16; a++) { const dx = Math.sin(a * Math.PI / 8), dz = Math.cos(a * Math.PI / 8); if (wet(g.position.x + dx * r, g.position.z + dz * r)) { wx += dx; wz += dz; } }
  if (!wx && !wz) return;
  const l = Math.hypot(wx, wz); wx /= l; wz /= l;
  g.rotation.y = Math.atan2(wx, wz) - Math.atan2(ax, az);                    // its water side toward the water
  // measured at a middle zoom's size (models shrink as you come closer), and some places are meant to stand partly in
  // the water (Sasagawa's rocks, the jade beach's surf)
  const k = g.scale.x, limit = WET_OK[s.id] ?? .12; g.scale.setScalar(k * .6);
  for (let step = 0; step < 14 && wetShare(g) > limit; step++) { g.position.x -= wx * .06; g.position.z -= wz * .06; } // back onto the land
  g.scale.setScalar(k);
  s.top.set(g.position.x, s.top.y, g.position.z);
}

// ---------- the close-up form (sight-near.js) ----------
// The model's two forms after it is merged: what is drawn only close (relief, crowns, the lawn patch) and only from afar.
const seedOf = id => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7);
function nearForms(s, root, lawns = []) {
  const meshes = [], far = [];
  root.traverse(o => { const form = o.isMesh && o.material.userData?.sightForm; if (form === 'near') meshes.push(o); else if (form === 'far') far.push(o); });
  if (!meshes.length && !far.length && !lawns.length) return null;
  meshes.forEach(m => { if (m.material.userData.sightSoft) m.castShadow = false; setFade(m, 0); });
  far.forEach(m => { m.userData.fadeInverse = true; }); // (fade.js: it shows the pixels the close-up form leaves)
  return { meshes, far, lawns, w: 0, apron: null };
}
// Its lawn is laid on the ground where the model stands when seen close, the first time the camera comes near.
function layApron(s, scale, y) {
  const n = s.near, place = new THREE.Matrix4().compose(new THREE.Vector3(s.model.position.x, y, s.model.position.z), s.model.quaternion, new THREE.Vector3(scale, scale, scale));
  if (n.apron) { spotShadowChanged(n.apron); s.model.remove(n.apron); n.apron.geometry.dispose(); n.meshes.splice(n.meshes.indexOf(n.apron), 1); }
  n.apron = NEARKIT.apron(n.lawns, place, (x, z) => SURF + heightAtXZ(x, z), seedOf(s.id)); n.apronScale = scale;
  if (n.apron) { s.model.add(n.apron); n.meshes.push(n.apron); }
}
// A sight rebuilt from the asset library (sight-fine.js): its close form is built the first time the camera comes
// near, off the frame (a hundred thousand pieces take a moment), and joins the model's close-up meshes; until then the
// far form stays. Returns how much of the close form is shown at this distance.
// (how large it is drawn against a middling place: its close form changes nearer or farther by it, sight-fine.js
// SIGHT_FINE.size; an arrival site's landmark at the middling distance)
function fineClose(s, distance, dt) {
  const f = s.fine, size = f.size ??= s.near?.half && !f.holder ? fineSize(s.near.half * s.k0) : 1;
  // a place with trees is built again for the season (the trees are grown for one: bare, in leaf, in flower)
  if (f.built && f.season !== S.season && fineFollowsSeason(f.id) && !f.pending) f.stale = true;
  // Grow a neighbouring grove while still outside the first visible band.
  // The extra margin is preparation only: it never changes the form weights.
  const prepare = SIGHT_FINE.build * size + (ART.model ? 6 : 0);
  if ((!f.built || f.stale) && !f.pending && distance < prepare) { f.pending = true;
    if (s.fineBridges === undefined) bridgeFineWater(s);
    const season = S.season;
    setTimeout(() => { try { const group = fineSight(f.id, f.unit, { snow: ROOF_SNOW, wind: WIND, season }); 
      if (f.group) { const old = new Set(); f.group.traverse(o => { if (o.isMesh) { old.add(o); o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } });
        s.near.meshes = s.near.meshes.filter(m => !old.has(m)); (f.holder || s.model).remove(f.group); }
      (f.holder || s.model).add(group); f.group = group; f.season = season;
      group.traverse(o => { if (o.isMesh && !o.userData.fineLamp) { setFade(o, 0); s.near.meshes.push(o); } });
      s.near.w = -1; f.built = true; f.stale = false; spotShadowChanged(s.model); } catch (e) { console.error('fine sight ' + f.id, e); } f.pending = false; }, 0); }
  const w = f.w = easeForm(f.w, f.built ? fineSightWeight(distance, size) : 0, dt); // (eased: never a cut, sight-fine.js SIGHT_FINE.ease)
  if (f.group) for (const o of f.group.children) if (o.userData.fineLamp) o.visible = w > .5; // (the lit panes go with the close form)
  return w;
}
function updateNearForm(s, w, drawn, changed, scale, y) {
  const n = s.near;
  if (w > 0 && n.lawns.length && (!n.apron || Math.abs(n.apronScale / scale - 1) > .03)) { layApron(s, scale, y); changed = true; }
  const [close, away] = sightFormFades(w), probe = n.meshes[0] || n.far[0];
  // (something else may have set the whole model's fade since: walk-pilot.js)
  if (!changed && n.w === w && probe.userData.fade === drawn * (probe === n.meshes[0] ? close : away)) return;
  n.w = w;
  n.meshes.forEach(m => setFade(m, drawn * close)); n.far.forEach(m => setFade(m, drawn * away));
  fadedShadowChanged(s.model, w * drawn, n, changed);
}

// (winter line, eighth round 12-11: the ski hills' firs, reaching up the slope from Naeba, GALA and Ishiuchi, had
// buried Kiyotsu Gorge — its cliffs and water gone under one fir wood.) Where a ski hill's firs may not stand, map
// units: within `sight` of any other place on the map, inside a carved scenic patch (the gorge, the terraces) or
// another arrival site's courts and roads (+ `site`), or within `water` of drawn water.
const FIR_CLEAR = { sight: .55, scenic: .12, site: .12, water: .07 };
const firClear = own => { const others = SPOTS.filter(o => o !== own && o.lonlat).map(o => ({ o, at: P(...o.lonlat), plan: scenicPlan(o.id), site: !!TERRAIN_SITES[o.id] }));
  return (x, z) => {
    if (waterNear(x, z, FIR_CLEAR.water) || arrivalContains(own, x, z, .05, P)) return false;
    for (const { o, at, plan, site } of others) {
      if (Math.hypot(x - at[0], z - at[1]) < FIR_CLEAR.sight) return false;
      if (plan) { const [w, e, n, s] = plan.worldBounds, m = FIR_CLEAR.scenic; if (x > w - m && x < e + m && z > n - m && z < s + m) return false; }
      if (site && arrivalContains(o, x, z, FIR_CLEAR.site, P)) return false;
    }
    return true; }; };
function buildTerrainSpot(s) {
  const [x,z]=P(...s.lonlat), pk=pilotScale(x,z,'landmark');
  const k=TIER_SCALE[s.tier]*(s.scale||1)*pk;
  // (its court and approach paving go to the land like every model's, site-ground.js: it stands at the site's middle)
  const buildLandmark=(id,g)=>{g.scale.setScalar(k);BUILD[id](g);s.groundParts=takeGround(g,{skip:isAnimated,isWater:isWaterMat});NEARKIT.dress(g,{scale:k*SPOT_GROW_MIN,seed:seedOf(id)});};
  const api={buildLandmark,landmarkLift: SITE_GROUND_ENABLED ? .004 : .04,THREE,M,add,box,cyl,ball,house,part,steam,anims,P,SURF,heightAtXZ,mtnMat,treeMats,padMats,modelRiverMat,snowRoof,pisteMat,pisteEdgeMat,firMat,firSnowMat,firClear:firClear(s)};
  const site=buildScenicLandscape(s,api)||buildArrivalSite(s,api);
  if(!site) return false;
  const g=new THREE.Group();
  g.name=(site.viewKind?'place-site-':'terrain-site-')+s.id;g.userData.terrainSite=true;g.position.set(x,SURF,z);scene.add(g);g.updateMatrixWorld(true);
  for(const [name,layer] of [['landscape',site.landscape],['identity',site.identity],['context',site.context]]) {
    layer.userData.part=name;g.attach(layer);
  }
  bake(g);
  if(site.land)scene.add(site.land); // (a ski hill's runs and wood: the land's, so they stay when the place gives way; arrival-models.js SKI_LAND)
  if(residualPlaceColourSupported(renderer))registerResidualPlaceColour(g,mesh=>plainPlaceMeshes.has(mesh)&&!isAnimated(mesh));
  s.near=nearForms(s,g);
  // (art3 sights 12-13) a landmark rebuilt from the asset library (sight-fine.js): its close form goes into the landmark's
  // own group (the place's scale is the landmark's there, not the site's), and it stays where the site put it
  if(s.near)g.traverse(o=>{if(o.userData.fineSight&&!s.fine)s.fine={...o.userData.fineSight,built:false,pending:false,holder:o};});
  s.model=g;s.site=site;s.k0=k;s.pk=pk;s.ground=SURF+heightAt(...s.lonlat);s.area=null;
  s.nativeFocus=site.focus.clone();s.top=site.focus.clone();
  s.h0=Math.max(.3,site.bounds.max.y-s.ground);s.footR=0;
  s.r0=s.radius=Math.max(.25,Math.min(1.2,site.bounds.getSize(new THREE.Vector3()).length()/3));
  s.contextParts=[];
  site.context.traverse(o=>{if(o.userData.detailStage)s.contextParts.push(o);});
  if(!s.contextParts.length&&!site.viewLayers?.length)s.contextParts.push(site.context);
  s.staged=stagedEntry(s.id);
  if(s.staged)s.contextParts.forEach(c=>riseFromGround(c,(x,z)=>SURF+heightAtXZ(x,z)));
  s.contextParts.forEach(c=>setFade(c,0));
  for(const layer of site.viewLayers||[])setFade(layer.object,layer.stage==='overview'?1:0);
  return true;
}

export function buildSpotModels() {
  SPOTS.forEach(s => {
    // (a destination's place of a lower tier does not stand from afar, and is not shown there: far-view.js FAR_VIEW.stand)
    if (STAND_ON && s.signature && !STAND.tiers.includes(s.tier)) s.lesserUntil = STAND.lesserUntil;
    if(s.terrainSite && buildTerrainSpot(s)) return;
    s.cityModel = CITY_ENABLED && ['marinepia','piabandai'].includes(s.id);
    const [x, z] = P(...s.lonlat); s.pk = pilotScale(x, z, 'landmark');
    const k = TIER_SCALE[s.tier] * (s.scale || 1) * (s.cityModel ? .7 : 1) * s.pk, g = new THREE.Group();
    s.ground = SURF + heightAt(...s.lonlat); // the relief leaves level ground around every place, so this is normally SURF
    g.position.set(x, s.ground + .04, z); g.scale.setScalar(k);
    let h = (BUILD[s.id] || SIGHT_BUILD[s.id] || SIGHT_BUILD[s.type] || (g2 => { cone(g2, .3, .8, M(s.color), 0, 0, 0, 8); return .8; }))(g);
    const landmark = KIT_LANDMARK[s.id];
    if (landmark && KIT[landmark.asset]) h = kitLandmark(g, landmark);
    // what lies flat on the ground leaves the model for the land (site-ground.js), before the context joins it
    s.groundParts = landmark || s.cityModel || KEEP_GROUND.has(s.id) ? [] : takeGround(g, { skip: isAnimated, isWater: isWaterMat });
    if (anchorOf(s)) s.groundParts = overRealWater(s, anchorOf(s), k);
    s.groundParts.forEach(p => { if (p.kind === 'river' && MOATS.has(s.id)) p.kind = 'water'; });
    addSiteContext(s.id, g, { THREE, M, add, box, cyl, ball, house, part, snowRoof });
    { const river = s.groundParts.find(p => p.kind === 'river'); if (river) setOnRiver(s, g, river, k * SPOT_GROW_MIN); }
    scene.add(g);
    g.userData.baseY = (new THREE.Box3().setFromObject(g).min.y - g.position.y) / k; // (before the close-up form: its footings go below the ground)
    const dressed = landmark && KIT[landmark.asset] || s.cityModel || anchorOf(s) ? null : NEARKIT.dress(g, { scale: k * SPOT_GROW_MIN, seed: seedOf(s.id) });
    bake(g);
    if(!s.cityModel&&residualPlaceColourSupported(renderer))registerResidualPlaceColour(g,mesh=>plainPlaceMeshes.has(mesh)&&!isAnimated(mesh));
    // (a place standing on its real spot, data/spots.json `anchor`, is not dressed; one rebuilt from the asset library still
    // changes to its close form: art3 sights 12-13, Sado Kinzan)
    s.near = dressed ? nearForms(s, g, dressed.lawns) : g.userData.fineSight && !s.cityModel && anchorOf(s) ? nearForms(s, g) : null;
    if (g.userData.fineSight && s.near) s.fine = { ...g.userData.fineSight, built: false, pending: false }; // (its close form is the asset library's: fineClose)
    s.model = g; s.k0 = k; s.r0 = s.radius = spotRadius(s) * .85; s.h0 = (h + .25) * k;
    { const sz = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()); s.footR = Math.max(sz.x, sz.z) / 2 * .62; if (s.near) s.near.half = Math.max(sz.x, sz.z) / 2 / k; } // its reach at a middle zoom (GROW ≈ .6): trees and houses keep off it
    s.contextParts = g.children.filter(c => c.userData.part === 'site-context');
    s.staged = stagedEntry(s.id); s.entry = { standing: true, progress: 1 };
    s.contextParts.forEach(c => { c.userData.nativeScale=k*.45;c.scale.setScalar(.45);setFade(c, 0); });
    s.top = new THREE.Vector3(g.position.x, s.ground + s.h0, g.position.z); // the label sits on top of the model
    // a place with a close-up: its model is that close-up's landmark — it stands on its real spot, turned the way it
    // really faces, and zooming in only brings it down in place toward its real size (data/areas.json `anchor`)
    s.area = anchorOf(s);
    if (s.area) { const [ax, az] = P(...s.area.anchor.lonlat); s.ground = SURF + heightAt(...s.area.anchor.lonlat); g.position.set(ax, s.ground + .04, az); g.rotation.y = s.area.anchor.ry || 0; s.top.set(ax, s.top.y, az); }
    else if (WATER_SIDE[s.id]) faceWater(s, g);
  });
  makeRoom();
  clearOfLines();
  clearFineSights();
  layGround();
  // First capture the stock footprints, water fit and near/far references.
  // Terrain sites and city symbols keep their finer-grained live bounds.
  for (const s of SPOTS) if (s.model && !s.site && !s.cityModel) batchPlace(s.model);
  if(NATIVE_MAP_REQUESTED)registerPlaceShadowRoots(SPOTS);
  if(NATIVE_PLACES_REQUESTED){
    const plain=new Set(Object.values(mats));
    registerNativePlaces(scene,SPOTS,m=>plain.has(m)&&m.onBeforeCompile===THREE.Material.prototype.onBeforeCompile);
  }
  // Reserve the close-sized model and its own ground/water, not the oversized symbol seen from afar.
  const modelBounds = new THREE.Box3();
  setSpotPropFootprints(SPOTS.flatMap(s => {
    if (!s.model || modelBounds.setFromObject(s.model).isEmpty()) return [];
    if (s.site?.land) modelBounds.expandByObject(s.site.land); // (its ski runs and wood keep the forest off too)
    const m = s.model, k = s.terrainSite ? 1 : SPOT_GROW_MIN;
    let x0=m.position.x+(modelBounds.min.x-m.position.x)*k, x1=m.position.x+(modelBounds.max.x-m.position.x)*k;
    let z0=m.position.z+(modelBounds.min.z-m.position.z)*k, z1=m.position.z+(modelBounds.max.z-m.position.z)*k;
    for (const p of groundOnMap(s.groundParts || [],m.position.x,m.position.z,m.rotation.y,(s.k0 || 1)*k)) {
      const [a,b,c,d]=partBounds(p); x0=Math.min(x0,a); x1=Math.max(x1,b); z0=Math.min(z0,c); z1=Math.max(z1,d);
    }
    const pad=SPOT_PROP_MARGIN;
    return [{ id:s.id, x0:x0-pad, z0:z0-pad, x1:x1+pad, z1:z1+pad }];
  }));
  scene.add(pick);
}
// ---------- the ground the models handed over (site-ground.js) ----------
// Saito Villa's garden is its own raised scene (saito-villa.js) and Okutadami's lake lies high in its own modelled
// valley; the places with a close-up (areas/) and the Niigata city symbols keep theirs until those are done the same way.
const KEEP_GROUND = new Set(['saito_villa', 'okutadami']);
const WATER_HEX = new Set([0x36aa99, 0xbfe3f2]);
const isWaterMat = m => [riverMat, modelRiverMat, coveMat, poolMat].some(w => w.color === m.color) || WATER_HEX.has(keyHex(m));
// A laid patch takes the land's light and stops at the water's edge pixel by pixel, the edge the ground itself draws
// (water-map.js), so a lawn or a court never covers a pond, a moat or a river.
const patchMat = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, alphaHash: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uWater100: { value: W100.tex }, uWater100Flow: { value: W100.flow }, uWater100Along: { value: W100.along }, uWater100Grid: { value: W100.grid } });
    sh.vertexShader = 'varying vec2 vSiteGround;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vSiteGround = ( modelMatrix * vec4( transformed, 1. ) ).xz;');
    sh.fragmentShader = 'varying vec2 vSiteGround;\n' + WATER100_GLSL + sh.fragmentShader.replace('#include <alphahash_fragment>',
      'diffuseColor.a *= smoothstep( 0., .35, water100( vSiteGround ).x );\n#include <alphahash_fragment>');
  };
  m.customProgramCacheKey = () => 'site-ground-patch';
  return m;
};
const siteGround = new THREE.Group(); siteGround.name = 'site-ground';
// a castle's moat is a straight strip of water too, but it is its own water, not a river's
const MOATS = new Set(['shibata_castle', 'takada']);
// A place with a close-up (areas/) stands on its real spot, turned its real way: of its flat parts only the water that
// lies over the map's own sea or river leaves it (Ogi's cove is Ogi's harbour); the rest stays with its model for now.
function overRealWater(s, area, k) {
  const [ax, az] = P(...area.anchor.lonlat), taken = s.groundParts;
  const real = groundOnMap(taken, ax, az, area.anchor.ry || 0, k * SPOT_GROW_MIN).map(p => p.kind === 'water' && realWaterShare(p, wet) >= SITE_GROUND.realShare);
  restoreGround(taken.filter((p, i) => !real[i]));
  return [];
}
// A place's own pond is not crossed by a railway or a road (user 11-26: with the floating disc gone, Shimizu-en's
// pond had the railway and a road through it). Such a place steps aside, as makeRoom moves places, by the least that
// clears its water: up to LINE_STEP_MAX map units, staying on land.
const LINE_STEP_MAX = .3;
let roadGrid = null;
function nearRoad(x, z) {
  if (!roadGrid) { roadGrid = new Map();
    for (const r of [...getRoadPaths(), ...getLanePaths()]) for (let i = 1; i < r.points.length; i++) { const a = r.points[i - 1], b = r.points[i], key = Math.round((a.x + b.x) * 5) + ',' + Math.round((a.z + b.z) * 5);
      (roadGrid.get(key) || roadGrid.set(key, []).get(key)).push(a.x, a.z, b.x, b.z, r.halfWidth || .02); } }
  const i = Math.round(x * 10), j = Math.round(z * 10);
  for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const list = roadGrid.get((i + u) + ',' + (j + v)); if (list) for (let k = 0; k < list.length; k += 5) {
    const ax = list[k], az = list[k + 1], dx = list[k + 2] - ax, dz = list[k + 3] - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
    if (Math.hypot(ax + dx * t - x, az + dz * t - z) < list[k + 4] + .006) return true; } }
  return false;
}
// whether, standing at (x, z), its own water is crossed by a railway or a main road, or runs into the map's own water
// (which it would then stand for, site-ground.js): own is the list of its parts that are its own water where it stood
function linesThrough(s, x, z, own) {
  const water = groundOnMap(own, x, z, s.model.rotation.y, s.k0 * SPOT_GROW_MIN);
  for (const p of water) {
    if (realWaterShare(p, wet) >= SITE_GROUND.realShare) return true;
    const [x0, x1, z0, z1] = partBounds(p), steps = 28;
    const gap = Math.max(.015, Math.hypot(x1 - x0, z1 - z0) / (2 * steps));
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) {
      const px = x0 + (x1 - x0) * i / steps, pz = z0 + (z1 - z0) * j / steps;
      if (partSD(p, px, pz) < .01 && (railDistance(px, pz) < gap || onTransport(px, pz) || nearRoad(px, pz))) return true;
    }
  }
  return false;
}
function clearOfLines() {
  for (const s of SPOTS) {
    if (s.site || s.area || s.onRiver || s.keepRiverAnchor || !s.groundParts?.some(p => p.kind === 'water')) continue;
    const at = s.model.position, ry = s.model.rotation.y, kNear = s.k0 * SPOT_GROW_MIN;
    const own = s.groundParts.filter(p => p.kind === 'water' && realWaterShare(groundOnMap([p], at.x, at.z, ry, kNear)[0], wet) < SITE_GROUND.realShare);
    if (!own.length || !linesThrough(s, at.x, at.z, own)) continue;
    let best = null;
    for (let d = .02; d <= LINE_STEP_MAX && !best; d += .02) for (let a = 0; a < 16 && !best; a++) {
      const x = at.x + Math.cos(a / 16 * 6.2832) * d, z = at.z + Math.sin(a / 16 * 6.2832) * d;
      if (onLand(lonOf(x), latOf(z)) && !linesThrough(s, x, z, own)) best = [x, z, d];
    }
    if (!best) { s.linesThrough = true; continue; }
    const [x, z, d] = best; s.ground = SURF + heightAtXZ(x, z); at.set(x, s.ground + .04, z); s.top.set(x, s.top.y, z); s.moved = true; s.steppedAside = d;
  }
}
// A sight rebuilt from the asset library stands at the houses' size (sight-fine.js), so what the toy model hid under
// its bulk now shows: Settaya's point is 100 m from Miyauchi station and its storehouses stood in the station house.
// Such a sight steps aside, as above, by the least that takes its yard off the stations and their platforms, the
// railways, the roads, and the water: up to FINE_STEP_MAX map units.
const FINE_STEP_MAX = .6;
function fineYardBlocked(s, x, z, roads = true, part = fineYard(s.fine.id, s.fine.unit)) {
  const k = s.k0 * SPOT_GROW_MIN, [w, d, cx, cz] = part.map(v => v * k), c = Math.cos(s.model.rotation.y), n = Math.sin(s.model.rotation.y), steps = 10;
  for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) {
    const lx = cx + w * (i / steps - .5), lz = cz + d * (j / steps - .5), px = x + lx * c + lz * n, pz = z - lx * n + lz * c;
    if (railDistance(px, pz) < .03 || hubStationDistance(px, pz) < STATION_CLEAR || wet(px, pz) || (roads && (nearRoad(px, pz) || onTransport(px, pz)))) return true; // (onTransport: sixteenth-unit cells of road beds and rails, too coarse to be a wall)
  }
  return false;
}
// Where it goes is weighed, in map units of stepping: every place within FINE_STEP_MAX whose yard is off the
// tracks (and so the stations on them) and the water is a candidate; one with a road through its yard counts ROAD_COST farther (a lane through
// a yard is drawn on the yard; the toy models stood on them too), one across a railway from the sight's own point
// ACROSS_COST farther, so it keeps to its own side while there is any room there (Settaya is south-west of Miyauchi
// station: the nearest free ground was across the Shinkansen to the east). The least is taken.
const STATION_CLEAR = .1; // (a station house and its platform reach about this far from the station's point [est, from the view])
const RAIL_CROSSED = .008, ROAD_COST = .12, ACROSS_COST = 1;
// (a place with a moat: a road through the moat would run over the water. It moves as far as it must to keep the moat off the roads; a lane across its lawn costs what it costs any place)
const ROAD_COST_WATER = .5;
function crossesRail(x0, z0, x1, z1) {
  const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .004));
  for (let i = 0; i <= n; i++) if (railDistance(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n) < RAIL_CROSSED) return true;
  return false;
}
// where a rebuilt place finds room: [x, z, distance moved, across a railway, cost], or null when it stays or has nowhere
function fineStep(s) {
  const at = s.model.position; if (!fineYardBlocked(s, at.x, at.z)) return null;
  let best = null;
  for (let d = 0; d <= FINE_STEP_MAX; d += .02) for (let a = 0; a < (d ? 24 : 1); a++) {
    if (best && d >= best[4]) break;
    const x = at.x + Math.cos(a / 24 * 6.2832) * d, z = at.z + Math.sin(a / 24 * 6.2832) * d;
    if (!onLand(lonOf(x), latOf(z)) || fineYardBlocked(s, x, z, false)) continue;
    const across = crossesRail(at.x, at.z, x, z), cost = d + (across ? ACROSS_COST : 0) + (fineYardBlocked(s, x, z) ? ROAD_COST : 0)
      + (fineWater(s.fine.id, s.fine.unit).some(part => fineYardBlocked(s, x, z, true, part)) ? ROAD_COST_WATER : 0); // (a road over the moat itself)
    if (!best || cost < best[4]) best = [x, z, d, across, cost];
  }
  return best || false;
}
// The roads over a place's moat get their bridges (sight-fine.js fineBridges): asked once, when its close form is first
// wanted, by when the village lanes are laid too.
function bridgeFineWater(s) {
  const f = s.fine, m = f.unit * s.k0 * SPOT_GROW_MIN, at = s.model.position, c = Math.cos(s.model.rotation.y), n = Math.sin(s.model.rotation.y);
  roadGrid = null; // (made before the lanes were)
  const items = fineBridges(f.id, (u, v) => nearRoad(at.x + (u * c + v * n) * m, at.z + (-u * n + v * c) * m));
  s.fineBridges = items.length;
  if (items.length) { const far = new THREE.Group(); fineFar(f.id, far, fineApi(), f.unit, items); far.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); s.model.add(far); }
}
function clearFineSights() {
  for (const s of SPOTS) {
    if (!s.fine || s.fine.holder || s.area) continue; // (a landmark in an arrival site stands where the site has it; one on its real spot, data `anchor`, stays there)
    if (ART.model && s.id==='yahiko_park') {
      // The transport data and the illustrated shrine overlap at true scale. The visitor pin
      // stays geographic; the small garden sits in the gap between platform and pull-off.
      const [sx,sz]=P(...SHRINE), x=sx+.23, z=sz+.649;
      s.ground=SURF+heightAtXZ(x,z); s.model.rotation.y=0;
      s.model.position.set(x,s.ground+.004,z); s.top.set(x,s.top.y,z); s.moved=true;
      // In the reduced model the pond is a glass disc. Give its footprint to the water
      // renderer, not the code which otherwise interprets low glass as grey pavement.
      for(const part of s.groundParts || []) if(part.kind==='paving')part.kind='water';
      continue;
    }
    const best = fineStep(s), at = s.model.position; if (best === null) continue;
    if (!best) { s.linesThrough = true; continue; }
    const [x, z, d, across] = best; if (!d) continue;
    s.ground = SURF + heightAtXZ(x, z); at.set(x, s.ground + .04, z); s.top.set(x, s.top.y, z); s.moved = true; s.steppedAside = d; s.steppedAcrossRail = across;
  }
}
// A model that frames a river (a gorge's walls, a weir) is set on the map's own river nearest its place, turned to run
// along it, the strip's middle on the river's middle; the river stands for the strip. The model is re-centred on the
// strip, so it grows about the river from afar and its banks stay either side of the water. Within RIVER_REACH map
// units; if there is no river so near it keeps its strip (and says so in siteGroundReport).
const RIVER_REACH = 1;
function setOnRiver(s, g, river, kNear) {
  const [x0, z0] = [g.position.x, g.position.z], at0 = groundOnMap([river], x0, z0, 0, kNear)[0];
  let hit = null;
  // Uramakihata is on the Isazawa. The nearest wet line in the 100 m map is the Saguri, 2 km north.
  // Keep its visitor anchor and draw its own stream if the Isazawa is absent there (data/sights.json).
  const reach = s.id === 'uramakihata_gorge' ? 0 : RIVER_REACH;
  for (let r = 0; r <= reach && !hit; r += CELL * .5) for (let a = 0; a < 48 && !hit; a++) {
    const x = at0.cx + Math.cos(a / 48 * 6.2832) * r, z = at0.cz + Math.sin(a / 48 * 6.2832) * r;
    if (!runningWaterAt(x, z)) continue;
    const crossing = across(x, z);
    if (crossing && Math.hypot(crossing.dx, crossing.dz) > .5) hit = crossing;
  }
  // no river near: it is the place's own stream (a park's), kept as a long pond with rounded ends
  if (!hit) { river.kind = 'water'; river.shape = 'ellipse'; s.ownStream = true; s.keepRiverAnchor = reach === 0; return; }
  // the strip's long side along the river (of the two ways round, the one nearer the model's own turn)
  const long = river.a >= river.b ? river.rot : river.rot + Math.PI / 2, along = Math.atan2(-hit.dx, -hit.dz);
  let ry = along - long; ry = Math.atan2(Math.sin(ry), Math.cos(ry)); if (Math.abs(ry) > Math.PI / 2) ry -= Math.sign(ry) * Math.PI;
  s.groundParts.splice(s.groundParts.indexOf(river), 1);
  for (const c of g.children) { c.position.x -= river.cx; c.position.z -= river.cz; }
  for (const p of s.groundParts) { p.cx -= river.cx; p.cz -= river.cz; p.points?.forEach(q => { q[0] -= river.cx; q[1] -= river.cz; }); }
  g.position.set(hit.x, 0, hit.z); g.rotation.y = ry;
  s.ground = SURF + heightAtXZ(hit.x, hit.z); g.position.y = s.ground + .04;
  s.onRiver = { moved: Math.hypot(hit.x - at0.cx, hit.z - at0.cz), width: hit.width };
}
export const siteGroundReport = [];
function layGround() {
  const ground = (x, z) => SURF + heightAtXZ(x, z), lawnMat = patchMat(), paveMat = patchMat();
  lawnMat.color = LAWN_COLOUR; // (the land's own colour: it follows the season)
  const placed = SPOTS.filter(s => s.groundParts?.length).map(s => {
    s.groundK = s.k0 * SPOT_GROW_MIN; // its size seen closest, where its ground then stays
    const m = s.model, parts = groundOnMap(s.groundParts, m.position.x, m.position.z, m.rotation.y, s.groundK);
    // (measured against the map's water before any place writes its own)
    parts.forEach(p => { if (p.kind === 'water') p.realShare = realWaterShare(p, wet); });
    return { s, parts };
  });
  for (const { s, parts } of placed) {
    const seed = seedOf(s.id), water = parts.filter(p => p.kind === 'water');
    const own = water.filter(p => p.realShare < SITE_GROUND.realShare);
    writeSiteWater(own, seed % 97);
    // (its lawn is laid here at every distance: the close-up no longer lays one of its own, sight-near.js apron)
    const lawns = parts.filter(p => p.kind === 'lawn');
    if (s.near) { s.near.lawns = []; if (!s.near.meshes.length && !s.near.far.length) s.near = null; }
    // (winter line 12-11) in a winter with little snow each place's lawn has its own colour: the snow's or the bare land's, as lies under it
    let ownLawn = lawnMat;
    if (lawns.length && WINTER_LAND.on && SNOW_PARTIAL) { let cover = null; const at = s.model.position;
      ownLawn = patchMat(); ownLawn.color = lawnColour(() => cover ??= snowCoverAt(at.x, ground(at.x, at.z), at.z)); }
    for (const [list, mat] of [[lawns, ownLawn], [parts.filter(p => p.kind === 'paving'), paveMat]]) {
      const geo = layPatches(list, ground, { seed });
      if (!geo) continue;
      const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
      const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.name = 'site-' + list[0].kind + '-' + s.id; siteGround.add(mesh);
    }
    siteGroundReport.push({ id: s.id, onRiver: s.onRiver && +s.onRiver.moved.toFixed(3), aside: s.steppedAside, blocked: s.linesThrough, parts: parts.map(p => p.kind + (p.kind === 'water' ? (p.realShare < SITE_GROUND.realShare ? '' : '=map') + (p.realShare * 100 | 0) + '%' : '') + ' ' + p.shape + ' ' + (p.a / CELL).toFixed(1) + 'x' + (p.b / CELL).toFixed(1) + '#' + p.colour.toString(16)) });
  }
  for (const s of SPOTS) if (s.onRiver) siteGroundReport.push({ id: s.id, onRiver: +s.onRiver.moved.toFixed(3), riverWidth: +(s.onRiver.width / CELL).toFixed(1) });
  if (siteGround.children.length) {scene.add(siteGround);registerStaticSiteGround(scene,siteGround);}
}
const m = s => s.model.position;
// Move the lesser of two places that stand in each other's way (show-law.js PLACE_ROOM).
// do two rebuilt places' yards (sight-fine.js, as drawn: the place's lift too) meet, with FINE_APART between? Two of
// them are kept apart by that, not by the circles round their longest sides: a long narrow place drawn larger (Teradomari's
// street, 1.4 times) otherwise sent the aquarium north of it a kilometre and a half south, past it (12-13).
const FINE_APART = .06;
function fineYardsMeet(a, b, ax = a.model.position.x, az = a.model.position.z) {
  const box = (s, px, pz) => { const k = s.k0 * SPOT_GROW_MIN, [w, d, cx, cz] = fineYard(s.fine.id, s.fine.unit).map(v => v * k), c = Math.cos(s.model.rotation.y), n = Math.sin(s.model.rotation.y);
    return { hw: w / 2 + FINE_APART / 2, hd: d / 2 + FINE_APART / 2, c, n, x: px + cx * c + cz * n, z: pz - cx * n + cz * c }; };
  const A = box(a, ax, az), B = box(b, b.model.position.x, b.model.position.z), dx = B.x - A.x, dz = B.z - A.z;
  // the two boxes' axes: they meet unless one of the four separates them
  for (const [ux, uz] of [[A.c, -A.n], [A.n, A.c], [B.c, -B.n], [B.n, B.c]]) {
    const r = o => o.hw * Math.abs(o.c * ux - o.n * uz) + o.hd * Math.abs(o.n * ux + o.c * uz);
    if (Math.abs(dx * ux + dz * uz) > r(A) + r(B)) return false;
  }
  return true;
}
function fineApartStep(s, o) {
  const at = s.model.position;
  for (let d = .02; d <= 2; d += .02) for (let i = 0; i < 24; i++) {
    const a = i / 24 * 6.2832, x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d;
    if (!fineYardsMeet(s, o, x, z) && onLand(x / KX + C0[0], C0[1] - z / K) && !nearRiver(x, z, .05)) return [x, z];
  }
  return null;
}
function makeRoom() {
  const weight = s => (s.signature ? 0 : 10) + ({ S: 0, A: 1, B: 2 }[s.tier] ?? 2) + (s.generic ? 3 : 0);
  const fixed = s => s.signature || s.site || s.area || s.cityModel || WATER_SIDE[s.id] || s.onRiver || s.keepRiverAnchor;
  const order = SPOTS.slice().sort((a, b) => weight(a) - weight(b)), placed = [];
  for (const s of order) {
    if (!fixed(s)) for (let pass = 0; pass < 3; pass++) {
      const at = s.model.position, q = placed.map(o => ({ o, d: Math.hypot(at.x - o.model.position.x, at.z - o.model.position.z), need: PLACE_ROOM * (s.r0 + o.r0) }))
        .filter(n => n.d < n.need && !(s.fine && n.o.fine && !fineYardsMeet(s, n.o))).sort((a, b) => (a.d - a.need) - (b.d - b.need))[0];
      if (!q) break;
      let dx = at.x - q.o.model.position.x, dz = at.z - q.o.model.position.z;
      if (q.d < 1e-4) { const a = [...s.id].reduce((n, c) => n + c.charCodeAt(0), 0); dx = Math.cos(a); dz = Math.sin(a); } else { dx /= q.d; dz /= q.d; }
      // two rebuilt places: the least step, any way round, that takes this one's yard off the other's, on dry land this
      // side of the river (not the circles' distance in five ways: that put the aquarium south of Teradomari, 12-13)
      if (s.fine && q.o.fine) {
        const way = fineApartStep(s, q.o);
        if (!way) break;
        const [x, z] = way; s.ground = SURF + heightAtXZ(x, z); at.set(x, s.ground + .04, z); s.top.set(x, s.ground + s.h0, z); s.moved = true; continue;
      }
      // straight away first, then to either side: the first way that stays on dry land this side of the river
      const way = [0, .7, -.7, 1.4, -1.4].map(turn => { const c = Math.cos(turn), n = Math.sin(turn); return [dx * c - dz * n, dx * n + dz * c]; })
        .map(([ux, uz]) => [q.o.model.position.x + ux * q.need, q.o.model.position.z + uz * q.need])
        .find(([x, z]) => onLand(x / KX + C0[0], C0[1] - z / K) && !nearRiver(x, z, .05));
      if (!way) break;
      const [x, z] = way; s.ground = SURF + heightAtXZ(x, z); at.set(x, s.ground + .04, z); s.top.set(x, s.ground + s.h0, z); s.moved = true;
    }
    placed.push(s);
  }
}

const tmp = new THREE.Vector3();
// Far away the models are drawn bigger, like icons on a game map, so the overview shows a castle, terraces, a ski run
// instead of specks; they ease back to their own size as you zoom in. The rule for every size change on this map:
// zooming in may make a thing grow more slowly than real, but never makes it smaller on screen (js/scale-law.js).
// Sizes follow the zoom level, so a model keeps its size while the map is dragged or tilted; what appears around it
// still waits until the camera is also near.
export const GROW = spotGrow, GROW_MAX = SPOT_GROW_MAX;
let grown = 1;
const siteBox=new THREE.Box3();
const spotPosition = new THREE.Vector3(), spotScale = new THREE.Vector3(), spotRotation = new THREE.Quaternion();
const spotMoved = (a, b) => a.distanceToSquared(b) > 1e-18;
const spotScaled = (obj, k) => {
  if (!Number.isFinite(k)) return false;
  const prev = obj.userData._shadowScale;
  if (prev === undefined || Math.abs(k - prev) > Math.max(1e-4, Math.abs(prev) * 0.005)) {
    obj.userData._shadowScale = k;
    return prev !== undefined;
  }
  return false;
};
const spotMovedY = (obj, y) => {
  if (!Number.isFinite(y)) return false;
  const prev = obj.userData._shadowY;
  if (prev === undefined || Math.abs(y - prev) > 1e-4) {
    obj.userData._shadowY = y;
    return prev !== undefined;
  }
  return false;
};
// What of a faded thing casts (fade.js setFade): a part casts whole past .6 of its fade, else not at all, unless its
// shadow is thinned with the fade (a depth material of its own). Its shadow changes only where it stands.
const shadowBox = new THREE.Box3();
// (`kept`: where this fade was last told, one for each fade that is set on it)
function fadedShadowChanged(obj, v, kept = obj.userData, changed = false) {
  let casting = 0, thin = false;
  if (obj.visible) obj.traverse(o => { if (o.isMesh && o.castShadow) { casting++; thin ||= !!o.customDepthMaterial; } });
  const prev = kept._shadowFade, was = kept._shadowCasting;
  kept._shadowCasting = casting;
  if (prev === undefined && !changed) { kept._shadowFade = v; return false; }
  if (!changed && casting === was && !(thin && Math.abs(v - prev) > 0.02)) return false;
  kept._shadowFade = v;
  spotShadowChanged(obj, { box: shadowBox.setFromObject(obj).clone() });
  return true;
}
function spotFade(obj, v) {
  setFade(obj, v);
  fadedShadowChanged(obj, v);
}
const siteAt=new THREE.Vector3(), siteScale=new THREE.Vector3();
function updateTerrainSpot(s,dt,dist) {
  const distance=camera.position.distanceTo(s.nativeFocus);
  const view=s.site.viewKind?placeViewState(camera,s.nativeFocus,{kind:s.site.viewKind,span:s.site.span}):null;
  for(const f of s.site.features) {
    if(f.legacy) {
      const grow=THREE.MathUtils.clamp(GROW(dist),SPOT_GROW_MIN,s.overviewScaleMax??GROW_MAX);
      // Keep the visit and its gate rooted. Outside the approach the shrine
      // resumes the map's normal emblem scale and stands above the canopy.
      const shrine=ART.model && s.id==='yahiko';
      const overview=shrine?smooth(dist,16,24):1;
      const w=shrine && stands(s) ? (s.standW=overview*smooth(distance,18,30)) : standWeight(s,distance);
      const sign=grow*(s.pk!==1?THREE.MathUtils.lerp(1,1/s.pk,overviewWeight(dist)):1)*(w?farModelGrow(distance,s.id):1);
      const k=s.k0*THREE.MathUtils.lerp(SPOT_GROW_MIN,sign,overview);
      if (spotScaled(f.visual, k)) spotShadowChanged(f.visual, SPOT_MOVED);
      f.visual.scale.setScalar(k);
      // (from afar the place's landmark stands on its plate, far-view.js FAR_VIEW.stand: its court and the cedars round it
      // stay on the land)
      if(stands(s)){const base=f.visual.userData.standBase??=f.visual.position.y;f.visual.position.y=base;f.visual.updateMatrixWorld(true);
        const foot=f.visual.getWorldPosition(siteAt).y;standOn(s,f.visual,w,s._fv??1);f.visual.position.y=base+standLift(s,f.visual,w,foot);
        if(spotMovedY(f.visual,f.visual.position.y))spotShadowChanged(f.visual,SPOT_MOVED);}
      continue;
    }
    const near=f.nearScale??1, far=f.farScale??near*3.15;
    const sign=FAR_DETAIL.signature.places[s.id], own=sign&&f.anchor.userData.part===sign.piece; // (the place's own piece, far-detail.js signature)
    const k = near*siteEmphasis(dist,far/near)*(own?farSignatureGrow(dist,s.id):1);
    if(own){ // (it stands where the table says at this zoom level, on the ground there, and turns to face south)
      const t=farSignatureShare(dist,s.id),[east,south]=farSignatureAt(dist,s.id),rise=farSignatureRise(dist,s.id);let yaw=0;for(let o=f.anchor;o&&o!==s.model;o=o.parent)yaw+=o.rotation.y;
      const at=f.anchor.getWorldPosition(siteAt),c=Math.cos(yaw),sn=Math.sin(yaw),key=east+','+south+','+rise;
      // (on the highest ground under its plan as grown, so no part of it is in the hill: its footing takes up the rest;
      // coming up out of its niche, `rise` of the way from the niche's floor to that)
      let ground=-Infinity;if(east||south){const [half,back,front]=(f.visual.userData.foot||[0,0,0]).map(v=>v*k);
        for(const dx of [-half,0,half])for(const dz of [-back,0,front])ground=Math.max(ground,heightAtXZ(at.x+east+dx,at.z+south+dz));}
      f.visual.position.set(east*c-south*sn,east||south?(SURF+ground+.008-at.y)*rise:0,east*sn+south*c);
      if(f.visual.userData.signAt!==key){f.visual.userData.signAt=key;spotShadowChanged(f.visual);}
      f.visual.rotation.y=sign.face?-yaw*t:0;}
    if (spotScaled(f.visual, k)) spotShadowChanged(f.visual, SPOT_MOVED);
    f.visual.scale.setScalar(k);
  }
  // (a place cut into the land stands by its one piece, far-view.js FAR_VIEW.stand.pieces: lifted clear of the land
  // where it stands now. Kiyotsu's piece is set in place each frame above, the others keep the height they were built at)
  const piece=stands(s)&&!!STAND.pieces[s.id]&&s.site.pieceStand!==null&&(s.site.pieceStand??=s.site.features.find(f=>!f.legacy&&f.anchor?.userData.part===STAND.pieces[s.id])||null);
  if(piece){const v=piece.visual,own=FAR_DETAIL.signature.places[s.id]?.piece===STAND.pieces[s.id],base=own?v.position.y:(v.userData.standBase??=v.position.y);
    v.position.y=base;v.updateMatrixWorld(true);const foot=v.getWorldPosition(siteAt).y,w=standWeight(s,distance);standOn(s,v,w,s._fv??1);const top=foot+standLift(s,v,w,foot);
    v.position.y=base+Math.max(0,top-foot)/(v.parent.getWorldScale(siteScale).y||1);if(spotMovedY(v,v.position.y))spotShadowChanged(v,SPOT_MOVED);}
  // (a place that is the land itself, FAR_VIEW.stand.lies: its oval and tag are laid under it, and it is drawn over the
  // oval as it is, not lifted or grown, as the sketch's cut-out of it was)
  if(stands(s)&&lies(s))standOn(s,s.model,standWeight(s,distance),s._fv??1);
  s.model.updateMatrixWorld(true);
  siteBox.setFromObject(s.site.identity);
  s.top.copy(s.nativeFocus);s.top.y=Math.max(s.top.y,siteBox.isEmpty()?s.top.y:siteBox.max.y)+.12;
  const within=spotVisibleUntil(s), previous=s._fv??1;
  const visibleDistance=view?distance:dist;
  const to=S.current?.id===s.id||(visibleDistance<within&&!s.crowded)?1:s.crowded||visibleDistance>within*1.08?0:previous;
  const v=toward(previous,to,dt,FADE);
  const changed=v!==previous;
  if(changed){s._fv=v;spotFade(s.model,v);}
  if(s.near)updateNearForm(s,s.fine?fineClose(s,distance,dt):(s.near.eased=easeForm(s.near.eased,sightNearWeight(distance),dt)),v,changed); // (a landmark rebuilt from the asset library: its close form, sight-fine.js)
  for(const c of s.contextParts) {
    const stage=c.userData.detailStage;
    const weight=v*(view?(view[stage]??view.detail):siteDetailFade(Math.max(distance,dist),stage));
    // (it rises once and stands, instead of filling in with the zoom; motion-law.js STAGE_ENTRY)
    const fade=s.staged?stageStep(c.userData.entry||={},weight,dt):weight;
    if(changed||c.userData.fade!==fade)spotFade(c,fade);
  }
  for(const {object,stage} of s.site.viewLayers||[]) {
    const fade=v*(view?.[stage]??1);
    if(changed||object.userData.fade!==fade)spotFade(object,fade);
  }
  if(s.site.land)s.site.land.visible=dist<SKI_LAND.until;
  s.site.distance=distance;
  if(view)s.site.view=view;
}
// Which places are shown from where the camera stands (show-law.js): in their fixed spread-out order, each one that
// has room on screen.
const seen = new THREE.Vector3();
// The landmarks stood up from afar (far-view.js FAR_VIEW.stand; owner 12-12: 「在远景的时候，把这个地标立起来」, and
// 「做个一模一样的」 sketch C, by the code that drew it). A destination's best-known place of the S and A tiers stands
// grown on a warm white oval drawn flat on the screen, its name on a tag under it. 0 on the ground, 1 standing, by the
// distance from the camera to the model like the growth it stands at (far-detail.js FAR_GEAR.models): one weight for
// the growth, the oval and the tag.
const STAND = FAR_VIEW.stand, STAND_ON = FAR_VIEW.on && FAR_DETAIL.on && STAND.on;
const lies = s => STAND.lies.includes(s.id);
// (stands: has a plate and a tag; a place that `lies` has them but is not lifted or grown)
export const stands = s => STAND_ON && !!s.signature && STAND.tiers.includes(s.tier);
const standWeight = (s, away) => s.standW = stands(s) ? smooth(away, ...FAR_DETAIL.models.range) : 0;
// the growth from afar goes to the standing places only (with the stand off, to every place as before)
const standGrow = (s, away) => !STAND_ON || stands(s) && !lies(s) ? farModelGrow(away, s.id) : 1;
// The oval is drawn on the screen after the land and what is on it and before the standing models (renderOrder; the
// native map's land and houses go first of all, native-map/index.js beginMap): it covers the ground as the sketch's
// did, and the model is drawn whole over it. Not depth-tested, so no hill cuts it.
export const PLATE_ORDER = 8, STANDING_ORDER = 8.5;
const standAt = new THREE.Vector3(), standV = new THREE.Vector3(), standM = new THREE.Matrix4();
// The model's outline, once, in its own units: its farthest points in 66 directions (what stands on the ground: not
// the smoke, sparks or moving things, not the close-up form). Seen from afar its box on the screen is theirs.
const STAND_DIRS = (() => { const d = [[0, 1, 0], [0, -1, 0]];
  for (const e of [-60, -30, 0, 30]) for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, c = Math.cos(e * Math.PI / 180);
    d.push([Math.cos(a) * c, Math.sin(e * Math.PI / 180), Math.sin(a) * c]); }
  return d; })();
function outlineOf(s, root) {
  root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), best = STAND_DIRS.map(() => [-Infinity, 0, 0, 0]);
  const skip = new Set([...anims.map(a => a.o), ...(s.contextParts || []), ...(s.near?.meshes || [])]);
  const take = (x, y, z) => STAND_DIRS.forEach((d, i) => { const k = d[0] * x + d[1] * y + d[2] * z; if (k > best[i][0]) best[i] = [k, x, y, z]; });
  const visit = o => { if (skip.has(o) || o.userData.detailStage) return;
    if (o.isMesh && !o.isSprite && o.geometry?.attributes.position) {
      standM.multiplyMatrices(inv, o.matrixWorld); const pos = o.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 4000));
      const at = i => standV.fromBufferAttribute(pos, i).applyMatrix4(standM);
      if (o.isInstancedMesh) { const im = new THREE.Matrix4(); if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox;
        for (let j = 0; j < o.count; j++) { o.getMatrixAt(j, im); for (let c = 0; c < 8; c++) { standV.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(im).applyMatrix4(standM); take(standV.x, standV.y, standV.z); } } }
      else for (let i = 0; i < pos.count; i += step) { at(i); take(standV.x, standV.y, standV.z); }
    }
    for (const c of o.children) visit(c); };
  visit(root);
  const pts = best.filter(b => b[0] > -Infinity); root.traverse(o => { if (o.isMesh) o.renderOrder = STANDING_ORDER; });
  return { pts: Float32Array.from(pts.flatMap(b => [b[1], b[2], b[3]])), half: pts.length ? Math.max(...pts.map(b => Math.hypot(b[1], b[3]))) : .3 };
}
// How far to lift `root` (its foot at world height `foot`) so no bump of the land under it cuts into it: w of the way.
const liftAt = new Float32Array(9);
function standLift(s, root, w, foot) {
  if (!(w > .001)) return 0;
  const o = root.userData.standOutline ||= outlineOf(s, root), r = o.half * root.getWorldScale(standAt).x * .8; // (round its middle)
  root.getWorldPosition(standAt); let top = -Infinity;
  for (let i = 0; i < 9; i++) { const a = i * Math.PI / 4; top = Math.max(top, heightAtXZ(standAt.x + (i < 8 ? Math.cos(a) * r : 0), standAt.z + (i < 8 ? Math.sin(a) * r : 0))); }
  return Math.max(0, SURF + top - foot) * w;
}
// Mark `root` as what stands for `s` this frame (w how far it has stood up, drawn how much of it is there); its oval
// and tag are laid once everything has moved (layPlates).
function standOn(s, root, w, drawn) { s.standRoot = root; s.standDrawn = drawn; s.standW = w; }
let plateGeometry;
// The oval as the sketch drew it (compose-page.js), in the middle of a canvas as large as the largest oval with its
// shadow (so its texture keeps one size), redrawn when the oval's size on the screen changes by a pixel. One material
// and texture per standing place, all of one kind (one pipeline).
const PLATE_PAD = STAND.plate.blur + STAND.plate.drop + 3, PLATE_W = 2 * (STAND.plate.most + PLATE_PAD), PLATE_H = 2 * (STAND.plate.most * STAND.plate.flat + PLATE_PAD);
function paintPlate(D, rx, gold, ratio) {
  const P = STAND.plate, ry = rx * P.flat, c = D.material.map.image, w = PLATE_W, h = PLATE_H;
  const x = c.getContext('2d'); x.setTransform(ratio, 0, 0, ratio, 0, 0); x.clearRect(0, 0, w, h);
  x.save(); x.shadowColor = P.shadow; x.shadowBlur = P.blur * ratio; x.shadowOffsetY = P.drop * ratio;
  x.fillStyle = P.fill; x.beginPath(); x.ellipse(w / 2, h / 2, rx, ry, 0, 0, Math.PI * 2); x.fill(); x.restore();
  x.save(); x.strokeStyle = gold ? P.gold : P.line; x.lineWidth = gold ? P.goldWidth : P.lineWidth;
  x.beginPath(); x.ellipse(w / 2, h / 2, rx - P.inset[0], ry - P.inset[1], 0, 0, Math.PI * 2); x.stroke(); x.restore();
  D.material.map.needsUpdate = true;
}
const plateNdc = new THREE.Vector3();
// Lay every standing place's oval and tag where its model is on the screen now.
function layPlates() {
  const H = renderer.domElement.clientHeight || innerHeight, W = renderer.domElement.clientWidth || innerWidth, ratio = renderer.getPixelRatio?.() || 1;
  const tan = Math.tan(camera.fov * Math.PI / 360), P = STAND.plate, T = STAND.tag;
  camera.updateMatrixWorld();
  for (const s of SPOTS) {
    const root = s.standRoot, w = root ? s.standW : 0, drawn = root ? s.standDrawn : 0, D = s.plate; s.standRoot = null;
    if (!(w > .001 && drawn > .01 && root?.visible !== false)) { if (D) D.visible = false; s.onPlate = false; continue; }
    // its box on the screen, now
    const o = root.userData.standOutline ||= outlineOf(s, root); root.updateMatrixWorld(true);
    let x0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < o.pts.length; i += 3) { standV.set(o.pts[i], o.pts[i + 1], o.pts[i + 2]).applyMatrix4(root.matrixWorld).project(camera);
      const x = (standV.x * .5 + .5) * W, y = (-standV.y * .5 + .5) * H; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    root.getWorldPosition(standAt); const depth = -standV.copy(standAt).applyMatrix4(camera.matrixWorldInverse).z;
    if (!(depth > 0) || !isFinite(x0)) { if (D) D.visible = false; s.onPlate = false; continue; }
    const rx = THREE.MathUtils.clamp((x1 - x0) * P.width, P.least, P.most), ry = rx * P.flat, cx = (x0 + x1) / 2, cy = y1 - ry * P.foot;
    let plate = D;
    if (!plate) {
      plateGeometry ||= new THREE.PlaneGeometry(1, 1);
      const ratio0 = ratio, cv = document.createElement('canvas'); cv.width = Math.ceil(PLATE_W * ratio0); cv.height = Math.ceil(PLATE_H * ratio0);
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
      // (not transparent, so it is drawn in the opaque list by its order; its own blending lays it over the land)
      const m = new THREE.MeshBasicMaterial({ map, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
      plate = s.plate = new THREE.Mesh(plateGeometry, m); plate.name = 'stand-plate:' + s.id; plate.renderOrder = PLATE_ORDER;
      plate.frustumCulled = false; plate.castShadow = plate.receiveShadow = false; scene.add(plate);
    }
    const want = Math.round(rx);
    if (plate.userData.rx !== want) { plate.userData.rx = want; paintPlate(plate, want, s.tier === 'S', plate.material.map.image.width / PLATE_W); }
    // coming in, it fades and draws in under the model
    const size = (.72 + .28 * w) * Math.min(1, drawn * 1.5), k = rx / want * size, per = 2 * depth * tan / H, pw = PLATE_W, ph = PLATE_H;
    const at = (px, py) => plateNdc.set((px / W * 2 - 1) * depth * tan * camera.aspect, (1 - py / H * 2) * depth * tan, -depth).applyMatrix4(camera.matrixWorld);
    plate.position.copy(at(cx, cy)); plate.quaternion.copy(camera.quaternion); plate.scale.set(pw * per * k, ph * per * k, 1);
    plate.material.opacity = Math.min(1, w * 1.25) * Math.min(1, drawn); plate.visible = true; plate.updateMatrixWorld();
    // its tag (labels.js, anchored by its top 4 px under this point): its middle `below` px under the oval's lower edge
    s.onPlate = w > .5 && drawn > .5;
    const tall = T.size[s.tier === 'S' ? 'S' : 'A'] * T.tall;
    (s.plateFoot ||= new THREE.Vector3()).copy(at(cx, cy + ry * size + T.below - tall / 2 - 4));
  }
}
// The room a place asks for on screen: its symbol's ring from afar; seen close, no more than the model itself is wide
// (two models that stand apart on the ground do not crowd each other out of a close view).
const roomOf = s => s.near?.w && s.near.half ? THREE.MathUtils.lerp(s.radius, Math.min(s.radius, s.near.half * s.model.scale.x * 1.15), s.near.w) : s.radius;
function placeSelection() {
  if (SPOTS[0].rank === undefined) spreadRanks(SPOTS.map(s => s.model.position), SPOTS.flatMap((s, i) => s.signature ? [i] : [])).forEach((r, i) => { SPOTS[i].rank = r; });
  const focal = CITY_VIEW.pixelScale, halfHeight = focal * Math.tan(camera.fov * Math.PI / 360), halfWidth = halfHeight * camera.aspect;
  const things = SPOTS.map(s => {
    seen.copy(s.model.position).project(camera);
    const depth = seen.z < 1 ? camera.position.distanceTo(s.model.position) : 0;
    // (a standing place, far-view.js FAR_VIEW.stand, comes first by its tier, then the map's order, and keeps `gap` px
    // from those kept before it, as sketch C chose: counted from where it is on the screen now, without the hysteresis
    // the flags have, and only among those on the screen)
    const w = s.standW || 0, radius = depth ? roomOf(s) * focal / depth : 0, up = w > .001;
    return { rank: STAND_ON ? (stands(s) ? { S: 0, A: 1 }[s.tier] * 100 : 1000) + s.rank : s.rank, pinned: S.current?.id === s.id, crowded: up ? false : s.crowded,
      away: !depth || Math.abs(seen.x) > (up ? 1 : 1.2) || Math.abs(seen.y) > (up ? 1 : 1.2),
      x: seen.x * halfWidth, y: seen.y * halfHeight, radius: radius + (Math.max(radius, STAND.gap / 2 / CROWDING.hide) - radius) * w };
  });
  const out = crowdedOut(things);
  SPOTS.forEach((s, i) => { s.crowded = out.has(i) && !(ART.model && s.id==='yahiko_park'); });
}
// The one piece a place is known by grows on its own from afar (far-detail.js signature): a model marks it as
// userData.signPiece, standing on its own foot (its origin), at the scale it was built at.
function growSignature(s, dist) {
  const piece = s.model.userData.signPiece; if (!piece) return;
  const k = farSignatureGrow(dist, s.id), off = FAR_DETAIL.signature.places[s.id]?.offshore, parent = s.model.scale.x || 1;
  const key = off ? k + ',' + parent + ',' + (s.standW || 0).toFixed(3) : k; if (piece.userData.signK === key) return;
  piece.userData.signBase ??= piece.scale.x; piece.userData.signK = key; piece.scale.setScalar(piece.userData.signBase * k);
  // (and goes out onto open water as it grows, if the table says so: its near edge `gap` past the shore, whatever its size)
  // (not while the place stands on its plate, far-view.js FAR_VIEW.stand: there the plate sets it out from the shore)
  if (off) { const home = piece.userData.signHome ??= piece.position.clone(), t = farSignatureShare(dist, s.id) * (1 - (s.standW || 0));
    const out = t * ((off.shore + off.gap) / parent + off.half * piece.scale.x) / Math.hypot(...off.toward);
    piece.position.x = home.x + off.toward[0] * out; piece.position.z = home.z + off.toward[1] * out; }
  spotShadowChanged(piece, SPOT_MOVED);
}
export function animateSpots(dt, t, dist) {
  const big = THREE.MathUtils.clamp(GROW(dist), 1, GROW_MAX);
  placeSelection();
  setFineLamps(DAY_STATE.night, MODEL_NIGHT.lamp.gain); // (the rebuilt places' lit windows, sight-fine.js)
  SPOTS.forEach(s => {
    if(s.site){updateTerrainSpot(s,dt,dist);return;}
    // one law for every model: a place with a close-up comes all the way down to its real size (area.unit);
    // one without keeps shrinking a little up close — never smaller on screen either way
    const siteDistance=s.contextParts.length||s.area?camera.position.distanceTo(s.model.position):dist;
    // (the far view's gear goes by the distance from the camera to the model, far-detail.js FAR_GEAR; a place by the
    // county's edge measured from where it stands at home, not where it is moved to)
    const away=s.homeXZ?Math.hypot(camera.position.x-s.homeXZ[0],camera.position.y-s.model.position.y,camera.position.z-s.homeXZ[1]):camera.position.distanceTo(s.model.position);
    const g = s.area ? areaLandmarkScale(dist,s.area,s.k0,s.pk||1)/s.k0
      : s.cityModel ? citySpotGrow(dist) : !s.signature ? sightGrow(dist) : THREE.MathUtils.clamp(GROW(dist), SPOT_GROW_MIN, s.overviewScaleMax ?? GROW_MAX),
      // (pk: smaller inside the mountain pilot up close and in the middle distance; full size again in the overview, where
      // every place should read at a glance)
      k = s.k0 * g * (s.pk && s.pk !== 1 ? THREE.MathUtils.lerp(1, 1 / s.pk, overviewWeight(dist)) : 1) * (s.fine ? fineFarLift(dist) : 1)
        * standGrow(s, away); // (12-11: larger again from afar, far-detail.js; the rebuilt places with the rest. 12-12: the standing places only)
    { const edge = farModelPlace(away, s.id); // (a place by the county's edge steps inside it from afar, far-detail.js edge)
      if (edge) { s.homeXZ ||= [s.model.position.x, s.model.position.z]; const [ex, ez] = P(edge[0], edge[1]), x = s.homeXZ[0] + (ex - s.homeXZ[0]) * edge[2], z = s.homeXZ[1] + (ez - s.homeXZ[1]) * edge[2];
        if (x !== s.model.position.x || z !== s.model.position.z) { s.model.position.x = x; s.model.position.z = z; s.top.x = x; s.top.z = z; spotShadowChanged(s.model, SPOT_MOVED); } } }
    const origin = cityLandmarkOrigin(s.model);
    const local = cityProportionWeight(origin.x, origin.z);
    const actual = ART.model && s.id==='yahiko_park' ? s.k0*SPOT_GROW_MIN : fittedScale(k, s.model.userData.cityScaleMax) * (1 + (CITY_VIEW.landmarkScale - 1) * local), relative = actual / s.k0;
    spotScale.copy(s.model.scale);
    const previousY = s.model.position.y;
    s.model.scale.setScalar(actual);
    growSignature(s, dist);
    s.model.userData.groundRatio = s.groundK ? s.groundK / actual : 1; // (what moves on its ground keeps to it: the swans)
    const close = local * CITY_VIEW.near;
    const resting = Math.max(.004, -(s.model.userData.baseY || 0) * actual + .004);
    // seen close it comes down onto the ground (from afar it stands a little above it, clear of what the ground does)
    const nearW = s.fine ? fineClose(s, camera.position.distanceTo(s.model.position), dt) : s.near ? (s.near.eased = easeForm(s.near.eased, sightNearWeight(camera.position.distanceTo(s.model.position)), dt)) : 0;
    // (its ground is the land's now, site-ground.js: it stands on it at every distance)
    const lift = SITE_GROUND_ENABLED ? resting : .04 + (resting - .04) * Math.max(close, nearW);
    s.model.position.y = s.ground + lift; s.model.updateMatrixWorld(true);
    // (from afar it stands on its plate, far-view.js FAR_VIEW.stand: lifted by as much as the plate's face is above its foot)
    const sw = standWeight(s, away), stand = standLift(s, s.model, sw, s.ground + lift); if (sw > .001) standOn(s, s.model, sw, s._drawn ?? 1);
    s.model.position.y = s.ground + lift + stand;
    s.top.y = s.ground + close * lift + Math.max(.3 - .24 * close, s.h0 * relative) + stand;
    s.radius = s.r0 * relative; // the selection ring follows the model as it is drawn now, not the icon-sized maximum
    // the model shows wherever there is room for it (crowdedOut), and within its own limit if data/spots.json gives one,
    // fading in place
    const within = CITY_LANDMARK.active && s.id === 'piabandai' ? Infinity : spotVisibleUntil(s);
    const to = (S.current?.id === s.id || (dist < within && !s.crowded)) ? 1 : s.crowded || dist > within * 1.08 ? 0 : s.staged ? +s.entry.standing : (s._fv ?? 1);
    // (the model rises out of the ground and sinks into it, once, on the clock; motion-law.js STAGE_ENTRY)
    const v = s.staged ? stageStep(s.entry, to, dt)
      : toward(s._fv ?? 1, to, dt, FADE);
    if (s.staged) s.model.scale.y = actual * riseHeight(v);
    const drawn = (s.staged ? riseVeil(v) : v) * (s.model.userData.groupFade ?? 1); // (a Niigata city symbol also fades while its group changes arrangement)
    // Prime the final fade material on the first frame, even at full opacity.
    // Otherwise crossing a visibility limit during a wheel gesture replaces
    // every material of a landmark at once, invalidating all staged programs.
    const visibilityChanged = drawn !== (s._drawn ?? 1) || (ART.model && s._drawn === undefined);
    s._fv = v; if (visibilityChanged) { s._drawn = drawn; spotFade(s.model, drawn); }
    if (spotScaled(s.model, s.model.scale.x + s.model.scale.y) || spotMovedY(s.model, s.model.position.y)) spotShadowChanged(s.model, SPOT_MOVED);
    if (s.near) updateNearForm(s, nearW, drawn, visibilityChanged, actual, s.ground + Math.max(SIGHT_NEAR.rest, -(s.model.userData.baseY || 0) * actual + SIGHT_NEAR.rest));
    const contextWeight = siteDetailFade(Math.max(siteDistance, dist));
    s.contextParts.forEach(c => {
      const around = s.staged ? stageStep(c.userData.entry ||= {}, s.entry.standing ? contextWeight : 0, dt) : 1;
      const contextFade = drawn * (s.staged ? riseVeil(around) : contextWeight);
      c.scale.setScalar(c.userData.nativeScale/actual); c.scale.y *= riseHeight(around);
      if (visibilityChanged||c.userData.fade !== contextFade) spotFade(c, contextFade);
      else if (contextFade > 0.01 && spotScaled(c, c.scale.x + c.scale.y)) spotShadowChanged(c, SPOT_MOVED);
    });
  });
  layPlates();
  grown = big;
  // the ground each shown model stands over now: the houses under it are not drawn (fade.js)
  const holes = CITY_VIEW_UNIFORMS.uPlaceHoles.value; holes.fill(0);
  SPOTS.slice(0, PLACE_HOLES).forEach((s, i) => {
    if (s.site || !((s._fv ?? 1) > 0)) return;
    holes[i * 3] = s.model.position.x; holes[i * 3 + 1] = s.model.position.z; holes[i * 3 + 2] = s.radius * PLACE_FOOTPRINT_OF_RING * (s._fv ?? 1);
  });
  anims.forEach(a => {
    const o = a.o;
    if (!a._shadowMarked) {
      a._shadowMarked = true;
      o.traverse(m => { if (m.isMesh && m.castShadow) markMovingCaster(m); });
    }
    if (a.kind === 'extra') { a.update(t); }
    else if (a.kind === 'steam') { const u = (t * .35 + a.ph) % 1, R = WINTER_READ, k = R ? Math.min(1, ROOF_SNOW.value * 1.35) : 0, [up, wide, thick] = R ? R.steam.map(v => 1 + (v - 1) * k) : [1, 1, 1]; // (sixth round: thicker and taller in winter)
      o.position.y = a.y + u * .9 * up; o.scale.setScalar((.6 + u * 1.4) * wide); o.material.opacity = Math.min(.9, .5 * thick) * (1 - u); }
    else if (a.kind === 'paddle') { o.rotation.x = Math.sin(t * 1.3 + a.ph) * .2; o.rotation.z = Math.cos(t * 1.3 + a.ph) * .12; }
    else if (a.kind === 'bob') { o.position.y = .05 + Math.sin(t * 1.6 + a.ph) * .03; o.rotation.y = Math.sin(t * .4 + a.ph) * .6; o.rotation.z = Math.sin(t * 1.3 + a.ph) * .06; }
    else if (a.kind === 'cable') { const g = (t * .05 + a.ph) % 2, u = g < 1 ? g : 2 - g; o.position.copy(a.a).lerp(a.b, u); o.position.y -= .1; }
    else if (a.kind === 'night') { o.visible = DAY_UNIFORMS.uLights.value > .5; }
    else if (a.kind === 'day') { o.visible = !(DAY_UNIFORMS.uLights.value > .5); }
    else if (a.kind === 'burst') { if (eventOn(a.place ??= SPOTS.find(s => s.id === a.of), S.season)) { const s = .85 + .15 * Math.sin(t * 3); o.scale.setScalar(s); o.rotation.y = t * .3; } } // the sign stays all year; it is alive only while the event is on
    else if (a.kind === 'leap') { const u = (t * .45) % 1.6; const k = Math.min(u, 1); o.position.set(.35 - .5 + k, .06 + Math.max(0, Math.sin(k * Math.PI)) * .6, .55); o.rotation.z = -Math.cos(k * Math.PI) * 1.1; o.visible = u < 1; }
  });
  const onLake = swans.parent?.userData.groundRatio ?? 1;
  swans.children.forEach(s => { const u = s.userData; u.a += dt * u.sp; s.position.set(Math.cos(u.a) * u.r * 1.45 * onLake, .1 + Math.sin(t * 2 + u.a * 3) * .015, Math.sin(u.a) * u.r * .85 * onLake); s.rotation.y = -u.a; });
  // the selected place gets a pulsing ring
  const sel = S.current || SPOTS.find(s => s.el && s.el.classList.contains('on'));
  pick.visible = false; // the selection ring is off for now (user 10-31); the card and the label show what is picked
  if (sel) { const k = sel.radius * (1 + .03 * Math.sin(t * 3)); pick.scale.set(k, k, k); pick.position.set(sel.model.position.x, sel.ground + .08, sel.model.position.z); pick.material.opacity = .5 + .15 * Math.sin(t * 3); }
}

