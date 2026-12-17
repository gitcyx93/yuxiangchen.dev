// Seasons: palette changes, falling petals / leaves / snow, and summer fireworks over Nagaoka.
import * as THREE from 'three';
import { createDotParticles, createSnowfall } from './particle-nodes.js';
import { rngFor } from './random.js';
const rnd = rngFor('seasons');
import { scene, SURF, haze, hemi, tinted, P, OPEN, mapHaze, KM_PER_UNIT, camera } from './scene.js';
import { DAY_BASE, DAY_UNIFORMS } from './daytime.js';
import { spotById } from './data.js';
import { SEASON_MONTHS, eventOn } from './place-form.js';
import { S, emit } from './state.js';
import { reducedMotion, nowMoving, MELT_RUSH } from './motion-law.js';
import { PARTS } from './season-transition.js';
import { MELT, MELT_RUN } from './water.js';
import { topMat, seaMat, riverMat, treeMats, mtnMat, padMats, sakuraMat, mtns, sideMat } from './world.js';
import { TYPE_UNIFORMS, setWaterPalette, waterSeason } from './water.js';
import { PALETTES } from './palettes.js';
import { ART, MODEL_NIGHT } from './art.js';
import { swans } from './spotmodels.js';
import { groundCols, SNOW_LINE, SEASON_SNOW_LINES } from './ground.js';
import { cedarMat, pineMat, broadMats, EVERGREEN, TREE_SNOW } from './trees.js';
import { ROOF_SNOW, YARD_LEAF } from './kit.js';
import { SEA_WIND } from './water-sea.js';
import { WATER_LIGHT } from './water-light.js';
import { SNOW_AMOUNT, SNOW_PARTIAL, SNOW_SPACE, SNOW_EARLY, SNOW_LOOK, SNOW_BARE, earlyLine, bare } from './snow-cover.js';
import { SEASON_KEYS, seasonTransition, seasonWeights, landWeights, SNOW_SLIDE, BLOOM, seasonUniforms, seasonPalettes, seasonPalette,
  configureSeasonSpace, syncSeasonWeights, mixSeasonColour } from './season-blend.js';
import { SEASON_AIR } from './season-air.js';

export const SEASONS = {
  spring: { em: '🌸', months: SEASON_MONTHS.spring, sc: '#f07aa5' },
  summer: { em: '☀️', months: SEASON_MONTHS.summer, sc: '#2fa84f' },
  autumn: { em: '🍁', months: SEASON_MONTHS.autumn, sc: '#e0702b' },
  winter: { em: '⛄', months: SEASON_MONTHS.winter, sc: '#4f8fc0' }
};
export const seasonOfMonth = m => Object.keys(SEASONS).find(k => SEASONS[k].months.includes(m));
// a spot with a best-months list is "in season" if any of its months fall in the season shown
export const inSeason = s => s.best.length < 12 && s.best.some(m => SEASONS[S.season].months.includes(m));
export const offSeason = s => s.best.length < 12 && !s.best.some(m => SEASONS[S.season].months.includes(m));

const LOOK = {
  // spring in Niigata: fresh new leaves, paddies flooded for planting, snow still on the high peaks;
  // cherry blossom only where the cherry trees are (sakuraMat), not on every tree
  spring: { top: 0xadd288, forest: 0x7fad66, town: 0xe3dcce, sakura: 0xf7b6ca, trees: [0x98c36c, 0x63a25a], stay: 0x63a25a, mtn: [0x8fc084, 0x81b378, 0x8db27c], snow: 1.45, pad: [0xb6e7f8, 0xcbf2fd, 0xa7e0f0, 0xbfedf9], sea: 0x52b3e3, sky: ['#bfe3f7', '#f3f9ec'], fx: null },
  summer: { top: 0x86bc71, forest: 0x619652, town: 0xddd7c9, sakura: 0x4f9a50, trees: [0x44884d, 0x397742], stay: 0x397742, mtn: [0x6da96b, 0x609b60, 0x67945e], pad: [0xa6d16b, 0x9ecc62, 0xaed774, 0xa2ce67], sea: 0x36a5e2, sky: ['#86ccf4', '#e6f6fd'], fx: null },
  // autumn: red, orange and yellow coming down from the mountains (trees.js autumnTurn picks where), a little muted so
  // they sit together; the plain still a late-summer green. mtn[2] is the slopes' colour (ground.js): a forest's, darker
  // and less saturated than a lawn's, in every season (art-v2, 11-05: bright and smooth, the slopes read as clay)
  autumn: { top: 0xa4c37d, forest: 0x91985a, town: 0xdfd9cc, sakura: 0xd0783e, trees: [0xd8823f, 0xe0b64e], red: 0xb8513c, stay: 0x67884a, mtn: [0xd09862, 0xbc8153, 0x9a7a40], pad: [0xf2ca5d, 0xeabe50, 0xf7d473, 0xe4b349], sea: 0x47a6d6, sky: ['#a9d3ec', '#fbefe0'],
    fx: null }, // autumn is in the trees/fields, not confetti over the sea (Codex, water-study)
  winter: { top: 0xf6f9fb, forest: 0x9fb1a8, town: 0xd7dadd, sakura: 0xe6ecf0, trees: [0x8e8378, 0x56866a], stay: 0x8e8378, mtn: [0xe3ecf2, 0xd7e3eb, 0xeff4f7], snow: .6, pad: [0xf6fafd, 0xeef4f8, 0xf9fcff, 0xf2f7fb], sea: 0x3f8fc0, sky: ['#b7cddd', '#eef3f7'],
    fx: { color: 0xffffff, size: .5, fall: 1.5, sway: .6, n: 1400 } }
};

// SKETCH (winter redo, snow-cover.js): the winter land where no snow lies: dry grass, cut paddies, bare woods; and what
// the whole winter takes from it while little snow has come: a higher snow line, a greyer sea and sky.
// (地面线 12-10, checked under the model's lamp ?art=model&time=14: the lamp takes much of the blue, so these are near
// neutral to land on screen as dry grass, grey-brown stubble, packed earth, a grey-brown wood; by eye, 编)
// (12-10, second pass, by the native map's whole-page picture: there the lamp and the grade warm a colour much more,
// top 0xa09a84 came to #c9ac7e, mustard again; these lean cool so they land grey-brown, 编)
const BARE = { top: 0x8e9493, forest: 0x7a7c78, town: 0xa2a29a, sakura: 0x8e8884, tree: 0x8a8682, slope: 0x85827a, pad: [0x9e9b8c, 0x989589, 0xa3a090, 0x9a978a],
  snow: 1.5, sea: 0x4a7d99, sky: ['#a8bac8', '#e4e8ea'] };
// (地面线 12-10) for the native layers. The native terrain (land-shaders.js groundFS) has no bare wood's floor under its
// woods as Three's ground has (map-surface-nodes.js), and its light is less warm: with these same colours its tiles
// came to a cool grey (#888d88) among Three's brown hills (#7b6e62), so it takes its own, browner (编, measured on the
// whole-page picture, ground/real/after/over-0.png)
Object.assign(SNOW_BARE, { top: BARE.top, forest: BARE.forest, town: BARE.town, slope: BARE.slope,
  groundTop: 0x988f7b, groundForest: 0x807366, groundSlope: 0x807366 });
function thinWinter() { if (!SNOW_PARTIAL) return;
  const w = LOOK.winter, mix = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), SNOW_AMOUNT);
  Object.assign(w, { sea: mix(BARE.sea, w.sea).getHex(), sky: w.sky.map((c, i) => '#' + mix(BARE.sky[i], c).getHexString()), snow: earlyLine(a => BARE.snow + (w.snow - BARE.snow) * a, SNOW_EARLY.slope) }); }
{ // inland of the coast (it runs south-west to north-east through Niigata city), 0 … 1 over about 60 km
  const d = [.73, .68], at = P(139.0, 37.93), span = 60 / KM_PER_UNIT;
  SNOW_SPACE.inland = [d[0] / span, d[1] / span, -(at[0] * d[0] + at[1] * d[1]) / span]; SNOW_SPACE.surface = SURF; }
SNOW_LOOK.sun = DAY_UNIFORMS.uLightDir.value; // (the light's direction, read only: daytime.js moves it)
// (named when this file loads, before any material is built: the nodes read them once)
  bare(seasonPalette(topMat), BARE.top); bare(seasonPalette(groundCols.forest), BARE.forest); bare(seasonPalette(groundCols.town), BARE.town);
  bare(seasonPalette(groundCols.slope), BARE.slope); bare(seasonPalette(sakuraMat), BARE.sakura); bare(seasonPalette(YARD_LEAF), BARE.tree);
  padMats.forEach((m, j) => bare(seasonPalette(m), BARE.pad[j])); treeMats.forEach(m => bare(seasonPalette(m), BARE.tree));
  broadMats.forEach(m => bare(seasonPalette(m), BARE.tree));

// falling particles: one soft round dot texture, recoloured per season
const dot = document.createElement('canvas'); dot.width = dot.height = 32;
{
  const g = dot.getContext('2d'), gr = g.createRadialGradient(16, 16, 2, 16, 16, 15);
  gr.addColorStop(0, '#fff'); gr.addColorStop(.6, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
}
const dotTex = new THREE.CanvasTexture(dot);
const particleHaze = mapHaze;
const FX_N = 1400, fxPos = new Float32Array(FX_N * 3);
for (let i = 0; i < FX_N; i++) { fxPos[i * 3] = (rnd() - .5) * 100; fxPos[i * 3 + 1] = rnd() * 40; fxPos[i * 3 + 2] = (rnd() - .5) * 100; }
const fx = createDotParticles({ positions: fxPos, size: .5, map: dotTex, haze: particleHaze });
const fxGeo = fx.geometry, fxMat = fx.material; fx.name = 'season-particles'; scene.add(fx);
let fxCfg = null;
// SKETCH (winter redo): the falling snow as Tiny Glade's (particle-nodes.js createSnowfall): 12,000 flakes round the
// camera, placed from their number and the clock (study-life/rules.json 「雪片提交」 12000, 量). How many fall goes with
// how much snow lies (?snow): none up to .2, all from .7 (编). ?snowlook=0 or ?snowfall=old keeps the old dots above;
// ?snowfall=0 lets none fall (for comparing pictures of the ground).
const SNOWFALL_ASK = new URLSearchParams(globalThis.location?.search || '').get('snowfall'), SNOWFALL_NEW = SNOW_LOOK.on && SNOWFALL_ASK !== 'old' && SNOWFALL_ASK !== '0';
const SNOWFALL_N = 12000, snowfallCount = Math.round(SNOWFALL_N * THREE.MathUtils.smoothstep(SNOW_AMOUNT, .2, .7));
const snowfall = (() => { const r = rngFor('snowfall'), seeds = new Float32Array(SNOWFALL_N * 3), looks = new Float32Array(SNOWFALL_N * 3);
  for (let i = 0; i < SNOWFALL_N; i++) { seeds.set([r(), r(), r()], i * 3); looks[i * 3] = .3 + .9 * r(); }
  const s = createSnowfall({ seeds, looks, haze: particleHaze }); s.mesh.name = 'snowfall'; s.mesh.visible = false; scene.add(s.mesh); return s; })();
const snowAhead = new THREE.Vector3();

const bursts = []; let lastBurst = 0;
// (the model art, art.js MODEL_NIGHT.fireworks: a burst's size follows the camera's distance — in map units whatever
// the zoom it was 12 km of sky and, from the overview, hung over the sea off Niigata; f is its scale)
function burst(dist) {
  const F = ART.model && MODEL_NIGHT.on ? MODEL_NIGHT.fireworks : null, f = F ? F.size * THREE.MathUtils.clamp(dist / F.far, F.least, 1) : 1;
  const n = F ? F.count : 90, pos = new Float32Array(n * 3), vel = [];
  const c = new THREE.Color().setHSL(rnd(), .9, .62), o = spotById('nagaoka').top.clone().add(new THREE.Vector3((rnd() - .5) * 8 * f, (9 + rnd() * 5) * f, (rnd() - .5) * 6 * f));
  for (let i = 0; i < n; i++) { pos.set([o.x, o.y, o.z], i * 3); vel.push(new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize().multiplyScalar((3.5 + rnd() * 1.5) * f)); }
  const p = createDotParticles({ positions: pos, size: .7 * (F ? Math.max(f, .12) * 1.6 : 1), map: dotTex, color: c,
    blending: THREE.AdditiveBlending, haze: particleHaze });
  scene.add(p); bursts.push({ p, vel, life: 0, f });
}

// ---------- colour schemes (palettes.js): swap the colours above, then repaint the current season ----------
const BASE = { look: JSON.parse(JSON.stringify(LOOK)), evergreen: JSON.parse(JSON.stringify(EVERGREEN)), cliff: sideMat.color.getHex(),
  water: Object.fromEntries(Object.entries(TYPE_UNIFORMS).map(([k, u]) => [k, u.value.getHex()])) };
export let palette = 'now';
export function setPalette(id) {
  const p = PALETTES[id] || PALETTES.now; palette = PALETTES[id] ? id : 'now';
  for (const s in LOOK) { const fx = LOOK[s].fx; Object.assign(LOOK[s], BASE.look[s], p.look?.[s] || {}); LOOK[s].fx = fx; }
  thinWinter();
  Object.assign(EVERGREEN, BASE.evergreen, p.evergreen || {});
  sideMat.color.setHex(p.cliff ?? BASE.cliff);
  setWaterPalette({ ...BASE.water, ...(p.water || {}) }); // (water.js keeps them as the base winter works from)
  haze.on = p.haze ?? true;
  if (!ART.mini) try { localStorage.setItem('nm-palette', palette); } catch (e) {} // (the model's scheme comes with the art, art.js: not remembered as the classic map's)
  refreshPalettes();
  if (S.season) setSeason(S.season, { immediate: true, refresh: true });
}
// the scheme picked last time in this browser (main.js calls this once the map is built)
export function initPalette(season = S.season) {
  S.season = season;
  let saved = null; try { saved = localStorage.getItem('nm-palette'); } catch (e) {}
  setPalette(ART.mini ? 'model' : saved === 'model' ? 'birdseye' : saved || 'birdseye');
}

const skyTop = SEASON_KEYS.map(() => new THREE.Color()), skyBottom = SEASON_KEYS.map(() => new THREE.Color());
const fog = SEASON_KEYS.map(() => new THREE.Color()), light = SEASON_KEYS.map(() => new THREE.Color()), bounce = SEASON_KEYS.map(() => new THREE.Color());
const skyColour = new THREE.Color(), WIND = [.46, .32, .65, .95];
let initialized = false;
configureSeasonSpace(P(OPEN[0], OPEN[2]), P(OPEN[1], OPEN[3]), SURF);

// Palette construction is separate from selecting a season: it never emits events,
// renders icons, or temporarily changes the map to discover another season's colours.
function refreshPalettes() {
  SEASON_KEYS.forEach((k, i) => {
    const look = LOOK[k], colour = (m, hex) => seasonPalette(m)[i].setHex(hex);
    colour(topMat, look.top); colour(seaMat, look.sea); colour(riverMat, look.sea).offsetHSL(0, 0, .06);
    treeMats.forEach((m, j) => colour(m, look.trees[j]));
    broadMats.forEach((m, j) => colour(m, j < 2 ? look.trees[j] : j === 2 ? look.stay : look.red ?? look.trees[0]));
    colour(cedarMat, EVERGREEN[k][0]); colour(pineMat, EVERGREEN[k][1]);
    mtnMat.forEach((m, j) => colour(m, look.mtn[j]));
    mtns.forEach(m => m.mats.forEach(x => {
      if (x.userData.ever) colour(x, EVERGREEN[k][0]);
      else if (x.userData.k !== undefined) { const c = colour(x, look.mtn[x.userData.k]); if (x.userData.dark) c.multiplyScalar(.78); }
    }));
    colour(YARD_LEAF, look.stay); colour(sakuraMat, look.sakura);
    padMats.forEach((m, j) => colour(m, look.pad[j]));
    colour(groundCols.forest, look.forest); colour(groundCols.town, look.town);
    colour(groundCols.slope, look.mtn[2]); colour(groundCols.autumn, k === 'autumn' ? 0xffffff : 0);
    skyTop[i].set(look.sky[0]); skyBottom[i].set(look.sky[1]); fog[i].copy(skyBottom[i]).lerp(skyTop[i], .8);
    light[i].setHex(SEASON_AIR.skyLight[i]); bounce[i].setHex(SEASON_AIR.bounce[i]); // (each season its own: season-air.js)
    SEASON_SNOW_LINES.value.setComponent(i, look.snow ?? 99);
  });
}

function applyAppearance() {
  // each thing by its own part of the arrival (motion-law.js SEASON_ARRIVAL): the land's colours with the land, the
  // cherries with the blossom, the water with everything else
  const parts = seasonTransition.parts;
  for (const [m, colours] of seasonPalettes) mixSeasonColour(m.color, colours, m === sakuraMat ? parts.blossom : m === seaMat || m === riverMat ? seasonWeights : landWeights);
  ROOF_SNOW.value = .7 * parts.roofs[3]; TREE_SNOW.value = .9 * landWeights[3];
  MELT.value = seasonTransition.melt;
  // the thaw: roofs shed what is left of their snow; the cherries swell open, a little past full, with the blossom
  SNOW_SLIDE.value = S.season === 'winter' ? 0 : 1 - parts.roofs[3];
  { const k = parts.blossom[0]; BLOOM.value = S.season === 'spring' && seasonTransition.active ? .8 + .2 * k + .16 * Math.sin(Math.PI * k) : 1; }
  SEA_WIND.value = WIND.reduce((v, w, i) => v + w * seasonWeights[i], 0); waterSeason(seasonWeights); // (winter redo: the rivers and lakes run colder; the other three each their own tone)
  swans.visible = seasonWeights[2] + seasonWeights[3] >= .5;
  // the season's sky and sky light; daytime.js tints them by the hour and writes the sky, the haze and the lights
  mixSeasonColour(DAY_BASE.hemiSky, light); mixSeasonColour(DAY_BASE.hemiGround, bounce);
  mixSeasonColour(DAY_BASE.skyTop, skyTop); mixSeasonColour(DAY_BASE.skyBottom, skyBottom); DAY_BASE.version++;
  fxCfg = LOOK.winter.fx; fx.visible = parts.air[3] > 0 && SNOW_AMOUNT > .2 && !SNOWFALL_NEW && SNOWFALL_ASK !== '0'; fxMat.opacity = parts.air[3];
  snowfall.mesh.visible = parts.air[3] > 0 && snowfallCount > 0 && SNOWFALL_NEW; snowfall.u.opacity.value = parts.air[3]; snowfall.mesh.geometry.instanceCount = snowfallCount;
  fxMat.color.setHex(fxCfg.color); fxGeo.instanceCount = fxCfg.n;
}

export function setSeason(k, { immediate = false, refresh = false } = {}) {
  if (!SEASON_KEYS.includes(k) || (initialized && k === S.season && !immediate && !refresh)) return;
  seasonTransition.setTarget(k, { immediate: immediate || !initialized || reducedMotion() });
  initialized = true; S.season = k;
  const index = SEASON_KEYS.indexOf(k);
  for (const [m, colours] of seasonPalettes) if (m.userData.to) m.userData.to.copy(colours[index]);
  // Only the inactive shader reads the single snow line. During a transition the
  // ground mixes each season's snow coverage, never the 'no snow' height of 99.
  SNOW_LINE.value = LOOK[k].snow ?? 99;
  syncSeasonWeights(); applyAppearance();
  emit('season', k); // UI follows the pick immediately; renderers read the weights.
}

// Offscreen thumbnails request a settled appearance without changing the transition,
// its clock, UI or events. Keep the shared uniform objects and restore even on errors.
export function withSeasonAppearance(draw) {
  const weights = seasonTransition.weights.slice(), average = seasonWeights.slice(), land = landWeights.slice(), active = seasonUniforms.uSeasonActive.value;
  const parts = PARTS.map(name => seasonTransition.parts[name].slice());
  const colours = tinted.map(m => [m, m.color.clone()]);
  const roof = ROOF_SNOW.value, tree = TREE_SNOW.value, wind = SEA_WIND.value;
  const visible = swans.visible;
  const index = SEASON_KEYS.indexOf(S.season), winter = S.season === 'winter';
  try {
    seasonTransition.weights.fill(0); for (let i = 0; i < 4; i++) seasonTransition.weights[i * 4 + index] = 1;
    seasonWeights.fill(0); seasonWeights[index] = 1; landWeights.set(seasonWeights); seasonUniforms.uSeasonActive.value = 0;
    PARTS.forEach(name => seasonTransition.parts[name].set(seasonWeights));
    tinted.forEach(m => m.color.copy(m.userData.to));
    ROOF_SNOW.value = winter ? .7 : 0; TREE_SNOW.value = winter ? .9 : 0; SEA_WIND.value = WIND[index];
    swans.visible = index >= 2;
    return draw();
  } finally {
    seasonTransition.weights.set(weights); seasonWeights.set(average); landWeights.set(land); seasonUniforms.uSeasonActive.value = active;
    PARTS.forEach((name, i) => seasonTransition.parts[name].set(parts[i]));
    colours.forEach(([m, colour]) => m.color.copy(colour));
    ROOF_SNOW.value = roof; TREE_SNOW.value = tree; SEA_WIND.value = wind;
    swans.visible = visible;
  }
}

// leaves and snowflakes are drawn smaller as you come close, so up close they stay flakes instead of blobs
export function animateSeason(dt, t, dist = 100) {
  if (seasonTransition.active) {
    if (reducedMotion()) seasonTransition.setTarget(S.season, { immediate: true });
    else { seasonTransition.update(dt); nowMoving('season', seasonTransition.progress); }
    MELT_RUN.value += dt * seasonTransition.melt * MELT_RUSH; // the rivers run ahead of their own clock while the snow melts
    syncSeasonWeights(); applyAppearance();
  }
  if (fxCfg) fxMat.size = fxCfg.size * Math.min(1, Math.max(.12, dist / 60));
  if (snowfall.mesh.visible) { // the cube: about the camera's distance on a side (a power of two), just ahead of the eye
    const u = snowfall.u, box = 2 ** Math.round(Math.log2(Math.max(1, dist * 1.2)));
    camera.getWorldDirection(snowAhead).multiplyScalar(box * .5).add(camera.position);
    u.box.value = box; u.boxMin.value.copy(snowAhead).subScalar(box / 2); u.t.value = t; u.tanHalf.value = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2); u.light.value.copy(WATER_LIGHT.uDayLight.value); }
  if (fxCfg && fx.visible) {
    const p = fxGeo.attributes.particlePosition.array;
    for (let i = 0; i < fxCfg.n; i++) {
      p[i * 3 + 1] -= fxCfg.fall * dt * 4; p[i * 3] += Math.sin(t * 1.3 + i) * fxCfg.sway * dt; p[i * 3 + 2] += Math.cos(t * 1.1 + i * .7) * fxCfg.sway * dt * .6;
      if (p[i * 3 + 1] < SURF) { p[i * 3 + 1] = 30 + rnd() * 12; p[i * 3] = (rnd() - .5) * 100; p[i * 3 + 2] = (rnd() - .5) * 100; }
    }
    fxGeo.attributes.particlePosition.needsUpdate = true;
  }
  // fireworks are a thing of the night: they begin once the town lights are mostly on and fade with them toward dawn
  // (daytime.js uLights); by day there is not one dot (12-11: they were going off over the sea at two in the afternoon)
  const dark = DAY_UNIFORMS.uLights.value;
  if (dark > .5 && eventOn(spotById('nagaoka'), S.season) && !seasonTransition.active && t - lastBurst > 1.3 && bursts.length < 4) { lastBurst = t; burst(dist); }
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i], p = b.p.geometry.attributes.particlePosition.array; b.life += dt;
    b.vel.forEach((v, j) => { v.y -= dt * 2.2 * b.f; v.multiplyScalar(1 - dt * 1.2); p[j * 3] += v.x * dt; p[j * 3 + 1] += v.y * dt; p[j * 3 + 2] += v.z * dt; });
    b.p.geometry.attributes.particlePosition.needsUpdate = true; b.p.material.opacity = Math.max(0, 1 - b.life / 1.8) * dark; b.p.visible = dark > .01;
    if (b.life > 1.8) { scene.remove(b.p); b.p.geometry.dispose(); b.p.material.dispose(); bursts.splice(i, 1); }
  }
}
