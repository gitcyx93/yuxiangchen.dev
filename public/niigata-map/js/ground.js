import { setGroundNodes } from './map-surface-nodes.js';
import { groundColourCache } from './ground-cache.js';
// The ground is painted from the land-use grid instead of being covered in boxes:
// rice paddies, towns, forest and lakes each get their own colour on the land's top face (and on the relief, relief.js),
// with a clean, narrow edge between them (after GPT's version), so the map reads like a printed map rather than a blur.
//   · a mask, one pixel per 1 km cell: how much of each kind is here — red paddy, green forest, blue town, alpha 1 − water.
//     Sampled smoothly and cut at the middle, so cell edges come out as rounded outlines, not 1 km squares
//   · the ground carries broad, continuous colours; fields.js supplies the thin cultivation strips
//   · the relief's slopes turn to the season's mountain colour, more so toward the tops, which get snow in winter and early spring
// Colours still ease with the season like every other tinted material.
import { LITE } from './quality.js';
import { ART, MODEL_NIGHT } from './art.js';
import * as THREE from 'three';
import { P, KX, K, SURF, tcol, renderer, controls, camera, scene } from './scene.js';
import { D } from './data.js';
import { DAY_UNIFORMS } from './daytime.js';
import { SHORE_GLSL, shoreUniforms, APRON } from './shore.js';
import { topMat, padMats, MAIN, SADO, AWA, DETAIL_RINGS } from './world.js';
import { W100, WATER100_GLSL, RIVER_FLOW_GLSL, CELL } from './water-map.js';
import { WATER_GLSL, waterUniforms } from './water.js';
import { G100 } from './lu100.js';
import { detailTexture, farReliefTexture } from './relief.js';
import { FAR_DETAIL } from './far-detail.js';
import { terrainUniforms, TERRAIN_GLSL } from './terrain-detail.js';
import { seasonUniforms, seasonPalette, SEASON_GLSL, windUniforms, WIND_GLSL } from './season-blend.js';
import { woodUniforms, WOOD_GLSL } from './mountain.js';
import { TREE_FORM_UNIFORMS } from './tree-lod.js';
import { CITY_VIEW_UNIFORMS } from './city-view.js';
import { FIELD_NEAR } from './field-display.js';
import { NEAR_SCENE_GLSL } from './near-scenes.js';
import { SCALE_TUNING, FIXED_HOUSE } from './scale-law.js';
import { PIXELS, HOUSE_SIZE, TOWN_ROOFS, TOWN_ROOF_SHARE, TREE_SIZE, TREE_THINNING, RICE_WAVE } from './show-law.js';
import { PAPER, PAPER_GLSL } from './paper.js';
import { GROUND_DETAIL, GROUND_DETAIL_GLSL, groundDetailUniforms, LITE_RELIEF } from './ground-detail.js';
import { updateGroundWear } from './ground-wear.js';
import { syncGrassSeason } from './grass-carpet-nodes.js';

export const groundCols = { forest: tcol(0xa4ad62), town: tcol(0xd9d3c6), slope: tcol(0xc98a4b), autumn: tcol(0x000000) }; // autumn: white in autumn, black otherwise (seasons.js), so it eases in
// snow line, in map units above the land's top face (seasons.js sets it; out of reach when there is no snow)
export const SNOW_LINE = { value: 99 };
// how strongly the mountains' small folds bend the light, and how much bare rock shows (plants, 11-06)
export const MOUNTAIN = { lean: { value: .45 }, rock: { value: .8 } };
export const SEASON_SNOW_LINES = { value: new THREE.Vector4(1.45, 99, 99, .6) };
// painted light (after Astra's independent prototype, 11-02): the lit ground's brightness is cut into a few bands,
// the shade side leans cool and the sun side warm, and woods and slopes get broad light and dark masses a few km
// across instead of fine dapples, so from afar the land reads as one painting. 1 = on, 0 = the earlier smooth light.
// The dev panel (P) switches it; ?paint=0 in the address starts with it off.
// (the model, art.js: the ground takes the map's real light and shadows like everything standing on it)
// The model's open ground as a grass carpet (the shader below, at nearGrass). drift: how many broad colour drifts to a
// map unit (two sizes); deep / dry: what the grass colour is multiplied by in the lush and in the sun-bleached drifts;
// tuft: a tuft's size in map units and how much lighter or darker one is; blade: the pixel-sized speckle, and the
// pixel sizes (map units) between which it fades out, so from afar the land is one quiet colour. ?grass=0 to compare.
// village…: close up (a pixel smaller than villageNear, map units) a village's ground goes this far toward earth and grass.
// (the numbers live in grass-carpet.js, which imports nothing, so the shader modules can read them)
import { GRASS_CARPET } from './grass-carpet.js';
export { GRASS_CARPET };
// (the light scene in the miniature art takes the model's real light too, not the bird's-eye map's painted bands: those lift
// the shade and flatten the colours toward yellow, user 11-26)
export const PAINT = { value: ART.mini || new URLSearchParams(location.search).get('paint') === '0' ? 0 : 1 };
// how much paddy / forest / town / water each land-use code stands for
const KIND = { r: [1, 0, 0, 0], a: [.32, 0, 0, 0], v: [.8, 0, .45, 0], h: [.3, 0, .8, 0], H: [0, 0, 1, 0], f: [0, 1, 0, 0], w: [0, 0, 0, 1] };

// The 100 m classes stay distinct: full red is rice, low red is other farmland;
// low blue marks bare/open ground below the threshold for the town colour.
// Roads and other built-up land keep a quiet hard surface, without invented lanes.
const KIND100 = { 1: [1, 0, 0], 2: [.32, 0, 0], 3: [0, 1, 0], 4: [0, 0, .3], 5: [0, 0, 1], 6: [0, 0, .62], 7: [0, 0, .4], 8: [0, 0, .62] };
function maskTexture() {
  if (G100.cls) {
    const canvas = document.createElement('canvas'); canvas.width = G100.cols; canvas.height = G100.rows;
    const cg = canvas.getContext('2d'), img = cg.createImageData(G100.cols, G100.rows);
    for (let i = 0; i < G100.cls.length; i++) { const [p, f, t] = KIND100[G100.cls[i]] || [0, 0, 0]; img.data[i * 4] = p * 255; img.data[i * 4 + 1] = f * 255; img.data[i * 4 + 2] = t * 255; img.data[i * 4 + 3] = 255; }
    if (G100.city) {
      const c = G100.city;
      for (let r = 0; r < c.rows; r++) for (let x = 0; x < c.cols; x++) {
        const i = ((r + c.r0) * G100.cols + x + c.c0) * 4;
        img.data[i + 3] = 255 - c.coverage[r * c.cols + x];
      }
    }
    cg.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.NoColorSpace;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = Math.min(8, (renderer.getMaxAnisotropy?.() ?? renderer.capabilities.getMaxAnisotropy()));
    const [x0, z0] = P(G100.west, G100.north);
    return { tex, grid: new THREE.Vector4(x0, z0, G100.cols * G100.cellLon * KX, G100.rows * G100.cellLat * K) };
  }
  const G = D.landuse, rows = G.rows.length, cols = Math.max(...G.rows.map(r => r.length));
  const canvas = document.createElement('canvas'); canvas.width = cols; canvas.height = rows;
  const cg = canvas.getContext('2d'), img = cg.createImageData(cols, rows);
  G.rows.forEach((row, r) => {
    for (let c = 0; c < cols; c++) {
      const [p, f, t, w] = KIND[row[c]] || [0, 0, 0, 0], i = (r * cols + c) * 4;
      img.data[i] = p * 255; img.data[i + 1] = f * 255; img.data[i + 2] = t * 255; img.data[i + 3] = (1 - w) * 255;
    }
  });
  cg.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(8, (renderer.getMaxAnisotropy?.() ?? renderer.capabilities.getMaxAnisotropy()));
  const [x0, z0] = P(G.west, G.north);
  return { tex, grid: new THREE.Vector4(x0, z0, cols * G.cellLon * KX, rows * G.cellLat * K) };
}

// R keeps the county outline. G carries its colour a little beyond it, fading over
// the outer foothills before meeting the quiet grey terrain.
let prefMask;
// Beyond the border the land is a printed paper map: paper.js (PAPER, paperAt)
// The light scene's woods (no trees drawn on them): how much of their colour is laid on the ground, how much of the
// season's colour they keep (the crowns' light and shade come from ground-detail.js)
const LITE_WOODS = Object.freeze({ strength: .75, colour: .85, soil: .55 }); // (soil: how much of the bare land's colour shows)
export function prefTexture() {
  if (prefMask) return prefMask;
  const [w, e, s, n] = D.land.box, [x0, z0] = P(w, n), [x1, z1] = P(e, s), ppu = 4;
  const W = Math.ceil((x1 - x0) * ppu), H = Math.ceil((z1 - z0) * ppu);
  const a = document.createElement('canvas'); a.width = W; a.height = H; const g = a.getContext('2d');
  // one path per ring, each filled on its own: Aizu shares Niigata's border, and in one path its opposite winding
  // would cut a hole where the two touch
  const outlines = DETAIL_RINGS().map(ring => { const o = new Path2D();
    ring.forEach(([lo, la], i) => { const [x, z] = P(lo, la), u = (x - x0) * ppu, v = (z - z0) * ppu; i ? o.lineTo(u, v) : o.moveTo(u, v); });
    o.closePath(); return o; });
  // the rings drawn sharp onto their own canvas, then blurred as one, so there is no seam where two rings meet
  const union = (lineWidth = 0) => {
    const u = document.createElement('canvas'); u.width = W; u.height = H; const ug = u.getContext('2d');
    ug.fillStyle = ug.strokeStyle = '#fff'; ug.lineWidth = lineWidth; ug.lineJoin = 'round';
    outlines.forEach(o => { ug.fill(o); if (lineWidth) ug.stroke(o); }); return u;
  };
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.filter = 'blur(1.6px)'; g.drawImage(union(1), 0, 0); // (a hairline closes the seam between rings)
  const boundary = g.getImageData(0, 0, W, H);
  g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.filter = `blur(${ppu}px)`; g.drawImage(union(ppu * 3), 0, 0);
  const paint = g.getImageData(0, 0, W, H);
  // B: a wide falloff out from the border (about 2.5 units each way), for the land beyond (PAPER)
  g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.filter = `blur(${ppu * 2.5}px)`; g.drawImage(union(), 0, 0);
  const wide = g.getImageData(0, 0, W, H);
  for (let i = 0; i < boundary.data.length; i += 4) { boundary.data[i + 1] = paint.data[i]; boundary.data[i + 2] = wide.data[i]; }
  g.filter = 'none'; g.putImageData(boundary, 0, 0);
  const tex = new THREE.CanvasTexture(a); tex.colorSpace = THREE.NoColorSpace; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  tex.flipY = false; // canvas rows run north to south, as the shader reads them (flipped, half of Niigata was grey)
  return prefMask = { tex, grid: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) };
}

// Where people have built: a soft map of the houses actually standing (houses.js fills it once they are placed).
// Close up, the ground is the town's colour only around them and eases out into the land beyond, as in a city
// builder; the land-use map's hard-edged pale block stays for the overview, where it stands for the houses not drawn.
const SETTLED = (() => {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = LITE ? 1 : 2048;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.NoColorSpace; tex.flipY = false;
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  return { canvas, tex, grid: new THREE.Vector4(0, 0, 1, 1) };
})();
// what the lamps' light on the ground needs, for the close-up ground drawn over the map's (near-surface.js)
export const NIGHT_POOL_UNIFORMS = { uSettled: { value: SETTLED.tex }, uSettledGrid: { value: SETTLED.grid }, uLights: DAY_UNIFORMS.uLights };
export function paintSettled(houses) {
  const [w, e, s, n] = D.land.box, [x0, z0] = P(w, n), [x1, z1] = P(e, s), { canvas } = SETTLED, g = canvas.getContext('2d');
  SETTLED.grid.set(x0, z0, x1 - x0, z1 - z0);
  const kx = canvas.width / (x1 - x0), kz = canvas.height / (z1 - z0);
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'lighter';
  for (const h of houses) {
    const u = (h.x - x0) * kx, v = (h.z - z0) * kz, r = (.1 + (h.r || .05) * 1.6) * Math.max(kx, kz);
    const shade = g.createRadialGradient(u, v, 0, u, v, r);
    shade.addColorStop(0, 'rgba(255,255,255,.55)'); shade.addColorStop(.45, 'rgba(255,255,255,.3)'); shade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = shade; g.fillRect(u - r, v - r, r * 2, r * 2);
  }
  SETTLED.tex.needsUpdate = true;
}

export function buildGround() {
  const mask = maskTexture(), pref = prefTexture(), det = detailTexture();
  const cb = G100.city?.bounds || [0, 0, 0, 0];
  const U = {
    uWater100:{value:W100.tex},uWater100Flow:{value:W100.flow},uWater100Along:{value:W100.along},uWater100Grid:{value:W100.grid}, // rivers and lakes (water-map.js)
    uCityBounds: { value: new THREE.Vector4(...cb) }, uCityOn: { value: G100.city ? 1 : 0 },
    ...seasonUniforms, ...windUniforms, uSeasonSnowLines: SEASON_SNOW_LINES,
    uSeasonTop: { value: seasonPalette(topMat) }, uSeasonPad: { value: seasonPalette(padMats[1]) },
    uSeasonForest: { value: seasonPalette(groundCols.forest) }, uSeasonTown: { value: seasonPalette(groundCols.town) },
    uSeasonSlope: { value: seasonPalette(groundCols.slope) }, uSeasonAutumn: { value: seasonPalette(groundCols.autumn) },
    uMask: { value: mask.tex }, uGrid: { value: mask.grid }, uSnowLine: SNOW_LINE,
    uPad: { value: padMats[1].color }, uForest: { value: groundCols.forest.color }, uTown: { value: groundCols.town.color },
    uSlope: { value: groundCols.slope.color }, uPref: { value: pref.tex }, uPrefGrid: { value: pref.grid }, uPaint: PAINT, uAutumn: { value: groundCols.autumn.color }, ...shoreUniforms(), ...waterUniforms(),
    // the mountains' small ridges and gullies, and their bare rock (relief.js detailTexture; none without the finer data)
    ...(() => { const far = FAR_DETAIL.on ? farReliefTexture(FAR_DETAIL.large.near, FAR_DETAIL.large.wide) : null; // (the far view's lighting, map-surface-nodes.js)
      return far ? { uFarRelief: { value: far.tex }, uFarReliefGrid: { value: far.grid }, uFarReliefScale: { value: far.scale }, uFarReliefWide: { value: far.wideScale }, uFarSun: DAY_UNIFORMS.uLightDir } : {}; })(),
    uDetail: { value: det ? det.tex : null }, uDetailGrid: { value: det ? det.grid : new THREE.Vector4(0, 0, 1, 1) }, uDetailOn: { value: det ? 1 : 0 }, uDetailLean: MOUNTAIN.lean, uRock: MOUNTAIN.rock,
    // the pilot's woods as the ground sees them (mountain.js): under the trees close by, their colour from afar
    ...woodUniforms(), uTreeTypify: TREE_FORM_UNIFORMS.uTreeTypify, ...terrainUniforms(),
    uHouseTypify: CITY_VIEW_UNIFORMS.uHouseTypify, uShowFocal: CITY_VIEW_UNIFORMS.uCityViewPixelScale, // CSS pixels per map unit at depth 1 (show-law.js)
    uSettled: { value: SETTLED.tex }, uSettledGrid: { value: SETTLED.grid },
    uLights: DAY_UNIFORMS.uLights, // towns glow at night (daytime.js)
    uWoodsNight: DAY_UNIFORMS.uWoodsNight, // the woods' own share of the dark night (map-surface-nodes.js; daytime.js)
    uPaperLight: DAY_UNIFORMS.uPaperLight, // the paper beyond the border by day and by night (daytime.js)
    uFieldNear: FIELD_NEAR, // (in a close-up scene the open ground takes the close-up grass's colour as the camera comes: near-scenes.js)
    // (the light scene's ground detail, ground-detail.js, its crowns lit by the scene's own sun)
    ...(LITE ? { ...groundDetailUniforms(), uCrownSun: DAY_UNIFORMS.uLightDir, uCrownDirect: DAY_UNIFORMS.uDirect,
      uLiteRelief: LITE_RELIEF.tex, uLiteReliefGrid: LITE_RELIEF.grid, uLiteRidge: LITE_RELIEF.ridge, uLiteTop: LITE_RELIEF.top, uLiteReliefBlend: LITE_RELIEF.blend } : {}) // (the baked relief: ground-detail.js)
  };
  if (topMat.isNodeMaterial) {
    const options = { surf: SURF, woods: LITE_WOODS, grass: GRASS_CARPET, model: ART.model, stands: ART.model && !LITE };
    U.uTopColour = { value: topMat.color };
    setGroundNodes(topMat, U, options);
    topMat.needsUpdate = true;
    // where the grass gives way round the camera (ground-wear.js), repainted as the view moves
    if (ART.model && !LITE && typeof requestAnimationFrame !== 'undefined') {
      const updateColour = groundColourCache(scene, camera, renderer, topMat, U, options);
      const tick = () => {
        syncGrassSeason(); updateGroundWear(controls, camera);
        updateColour?.();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    return;
  }
  topMat.defaultAttributeValues = { ...topMat.defaultAttributeValues, aRelief: [0], aRidge: [0], aTerrainMacro: [0,0,0,0] };
  topMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    // aRelief: the relief's height without its valleys (relief.js), so slope colours follow the mountain, not each spur; 0 on flat land
    sh.vertexShader = 'attribute float aRelief, aRidge; attribute vec4 aTerrainMacro;\nuniform float uTerrainGeometry, uTerrainDistance;\nvarying vec3 vGround;\nvarying float vRelief, vRidge;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n float terrainOverview = uTerrainGeometry * smoothstep(28.,55.,uTerrainDistance) * step(.001,length(aTerrainMacro.xyz));\n objectNormal = mix(objectNormal,aTerrainMacro.xyz,terrainOverview);')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n vGround = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vRelief = aRelief; vRidge = mix(aRidge,aTerrainMacro.w*8.,terrainOverview);');
    sh.fragmentShader = `uniform float uShowFocal, uHouseTypify, uTreeTypify; uniform vec4 uFieldNear;
${PAPER_GLSL}
${LITE ? GROUND_DETAIL_GLSL : ''}
${NEAR_SCENE_GLSL}
varying vec3 vGround; varying float vRelief, vRidge;
${SEASON_GLSL}
${WIND_GLSL}
uniform vec4 uSeasonSnowLines;
uniform vec3 uSeasonTop[4], uSeasonPad[4], uSeasonForest[4], uSeasonTown[4], uSeasonSlope[4], uSeasonAutumn[4];
${SHORE_GLSL}
${WOOD_GLSL}
uniform sampler2D uWoods; uniform vec4 uWoodsGrid;
uniform sampler2D uMask,uPref,uSettled; uniform vec4 uGrid,uPrefGrid,uSettledGrid;
${WATER100_GLSL}
uniform vec4 uCityBounds; uniform float uCityOn;
float cityWeight(vec2 p, vec4 b) {
  float edge=min(min(p.x-b.x,b.z-p.x),min(p.y-b.y,b.w-p.y));
  return uCityOn*smoothstep(0.,.14,edge);
}
// The city's own water is read only inside its bounds. Explicit gradients keep the
// mipmapped alpha and its edge filter defined in that per-pixel branch and in reflections.
float sourceWaterGrad( vec2 uv, vec2 dx, vec2 dy ) {
  vec2 d = .32 / vec2( textureSize( uMask, 0 ) );
  float a = textureGrad( uMask, uv, dx, dy ).a * .5;
  a += ( textureGrad( uMask, uv + vec2( d.x, 0. ), dx, dy ).a + textureGrad( uMask, uv - vec2( d.x, 0. ), dx, dy ).a
    + textureGrad( uMask, uv + vec2( 0., d.y ), dx, dy ).a + textureGrad( uMask, uv - vec2( 0., d.y ), dx, dy ).a ) * .125;
  return 1. - a;
}
float sourceWaterCoverage( vec2 uv, vec2 dx, vec2 dy ) {
  float water = sourceWaterGrad( uv, dx, dy );
  float aa = max( ( abs( sourceWaterGrad( uv + dx, dx, dy ) - water ) + abs( sourceWaterGrad( uv + dy, dx, dy ) - water ) ) * .7, .012 );
  return smoothstep( .47 - aa, .47 + aa, water );
}
float prefAt(vec2 p) { return smoothstep(.02,.92,texture2D(uPref,(p-uPrefGrid.xy)/uPrefGrid.zw).g); } uniform float uPaint; uniform vec3 uAutumn;
 uniform float uSnowLine, uLights; uniform vec3 uPad, uForest, uTown, uSlope;
// a clean edge at v = edge, about a pixel wide whatever the zoom
float cut( float v, float edge ) { float aa = max( fwidth( v ) * .7, .012 ); return smoothstep( edge - aa, edge + aa, v ); }
// smooth value noise
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
// how much a pattern of this size (map units) can show: 1 once it is several pixels across, 0 while it would only shimmer
uniform sampler2D uDetail; uniform vec4 uDetailGrid; uniform float uDetailOn, uDetailLean, uRock;
vec2 groundPixelSpan;
// (x, z): the small slope of the ground, -1..1; y... z: how steep (0..1); 0 off the data
vec3 detailAt( vec2 p ) {
  if ( uDetailOn < .5 ) return vec3( 0. );
  vec2 uv = ( p - uDetailGrid.xy ) / uDetailGrid.zw;
  if ( uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1. ) return vec3( 0. );
  vec3 t = texture2D( uDetail, uv ).rgb; return vec3( t.r * 2. - 1., t.g * 2. - 1., t.b );
}
float shows( float size ) { return 1.0 - smoothstep( .12, .35, length( groundPixelSpan ) / size ); }
${TERRAIN_GLSL}
// what covers the ground here: paddy, forest, town, water (0..1 each), from the 1 km land-use mask with its edges
// frayed by noise, so up close they wander like real field and wood edges
float groundSD=9., groundLake=0., groundBank=0., groundHalfW=0., groundCrops=0., groundBare=0., groundPaddyRaw=0., groundBuilt=0.;
vec2 landuseUV( vec2 p ) {
  vec2 warp = ( vec2( vnoise( p * 9.0 ), vnoise( p * 9.0 + 17.0 ) ) - .5 ) * .035 + ( vec2( vnoise( p * 40.0 ), vnoise( p * 40.0 + 5.0 ) ) - .5 ) * .014;
  vec2 g = ( p + warp - uGrid.xy ) / uGrid.zw; g.y = 1.0 - g.y;              // canvas row 0 is the north edge
  return g;
}
vec4 kinds( vec2 p, vec2 mapDx, vec2 mapDy ) {
  vec4 m = texture2D( uMask, landuseUV( p ) ); groundPaddyRaw = m.r;
  vec3 cover = vec3( cut( m.r, .48 ), cut( m.g, .48 ), cut( m.b, .55 ) );
  groundCrops = cut(m.r,.12) * (1. - cover.r);
  groundBare = cut(m.b,.12) * (1. - cover.b);
  groundBuilt = smoothstep(.65, .8, m.b); // built land only: road and other hard-surface classes peak at .62
  // rivers and lakes (water-map.js): the 100 m network, smooth banks, anti-aliased so thin streams fade, not flicker
  vec3 wv=water100(p); groundLake=wv.y; groundHalfW=wv.z;
  // a wide river's bed between the levees is grassy bank along each side (河川敷), the water in the middle; lakes and
  // narrow streams are water to the edge
  groundBank=waterBankInset(wv.z,wv.y);
  groundSD=wv.x;
  float water=cut(-groundSD,0.);
  groundBank*=cut(-wv.x+groundBank,0.);
  // in Niigata city its own refined water (city-water.js: banks and harbour edges fitted to the city's blocks)
  { float cw=cityWeight(p, uCityBounds); if(cw>0.){ vec2 waterUV=(p-uGrid.xy)/uGrid.zw;waterUV.y=1.-waterUV.y;
    vec2 dx=mapDx/uGrid.zw,dy=mapDy/uGrid.zw;dx.y=-dx.y;dy.y=-dy.y;
    water=mix(water,sourceWaterCoverage(waterUV,dx,dy),cw); groundBank*=1.-cw; } }
  // Surface classes blend with the same outer wash as the terrain; no second
  // hard threshold at the county line. Rivers still reach their real mouths.
  float detail = smoothstep(0., .3, prefAt(p));
  return vec4(cover * detail, water * detail);
}
// Reflection rays run inside a per-pixel branch. Their mip choice and edge filtering must use explicit
// gradients: implicit texture derivatives and cut()/fwidth() are undefined there. Keep this sampler pure,
// so probing the far bank cannot replace the current pixel's lake class, river width or signed distance.
vec4 reflectionKinds( vec2 p, vec2 mapDx, vec2 mapDy ) {
  // Finite differences include the land-use warp and its north-to-south UV flip.
  vec2 uv = landuseUV( p ), dx = landuseUV( p + mapDx ) - uv, dy = landuseUV( p + mapDy ) - uv;
  vec3 m = textureGrad( uMask, uv, dx, dy ).rgb;
  vec3 mx = textureGrad( uMask, uv + dx, dx, dy ).rgb, my = textureGrad( uMask, uv + dy, dx, dy ).rgb;
  vec3 aa = max( ( abs( mx - m ) + abs( my - m ) ) * .7, vec3( .012 ) ), edge = vec3( .48, .48, .55 );
  vec3 cover = smoothstep( edge - aa, edge + aa, m );
  // water100 is a non-mipmapped distance field in 100 m cells; this width is in the same units.
  float waterAA = max( length( abs( mapDx ) + abs( mapDy ) ) / ${CELL.toFixed(4)} * .7, .012 );
  float water = smoothstep( -waterAA, waterAA, -water100( p ).x );
  float city = cityWeight( p, uCityBounds );
  if ( city > 0. ) {
    uv = ( p - uGrid.xy ) / uGrid.zw; uv.y = 1. - uv.y;
    dx = mapDx / uGrid.zw; dx.y = -dx.y; dy = mapDy / uGrid.zw; dy.y = -dy.y;
    water = mix( water, sourceWaterCoverage( uv, dx, dy ), city );
  }
  float pref = smoothstep(.02, .92, textureLod(uPref, (p - uPrefGrid.xy) / uPrefGrid.zw, 0.).g);
  float detail = smoothstep(0., .3, pref);
  return vec4(cover * detail, water * detail);
}
// the woods' crowns and the grass's tussocks, as a height to catch the light (and to shade by)
float crownsAt( vec2 p ) { return vnoise( p * 55.0 ) * .65 + vnoise( p * 140.0 ) * .35; }
${WATER_GLSL}
${RIVER_FLOW_GLSL}
` + sh.fragmentShader.replace('void main() {', `void main() {
  vec2 groundDx = dFdx( vGround.xz ), groundDy = dFdy( vGround.xz );
  groundPixelSpan = abs( groundDx ) + abs( groundDy );
  waterDx = groundDx; waterDy = groundDy;
  vec4 season = seasonAt(vGround);
  vec3 padColour = uPad, forestColour = uForest, townColour = uTown, slopeColour = uSlope, autumnColour = uAutumn;
  if (uSeasonActive > .5) {
    padColour = seasonMix(uSeasonPad, season); forestColour = seasonMix(uSeasonForest, season);
    townColour = seasonMix(uSeasonTown, season); slopeColour = seasonMix(uSeasonSlope, season);
    autumnColour = seasonMix(uSeasonAutumn, season);
  }
  // the lakes and rivers on the ground, once per pixel: what kind of ground, which way the river runs, the water's ripples
  waterPixelSize = length( groundPixelSpan );
  vec4 waterKinds = kinds( vGround.xz, groundDx, groundDy );
  float wSD = groundSD, groundRiver = 1. - smoothstep( .3, .7, groundLake );
  // DEM10B supplies unique real folds, not a repeated rock/noise tile. Suppress
  // plains, water, towns and the outside-county plaster; fade by ORBIT distance,
  // so every pixel is exactly the old overview once the camera reaches 55.
  vec2 terrainSlope; vec4 terrainForm;
  terrainRead(vGround.xz, groundDx, groundDy, terrainSlope, terrainForm);
  float terrainWeight = terrainWeightAt(vGround.xz) * smoothstep(.18, .65, vRelief)
    * (1. - waterKinds.w) * (1. - waterKinds.z) * smoothstep(.85, .99, prefAt(vGround.xz));
  float terrainMaterial = terrainWeight * uTerrainMaterials;
  float terrainCliff = smoothstep(.16, .72, terrainForm.b) * (.45 + .55 * max(terrainForm.r, smoothstep(2., 4.5, vRelief)));
  float terrainScree = terrainForm.r * smoothstep(.04, .24, terrainForm.b)
    * (1. - smoothstep(.38, .72, terrainForm.b)) * smoothstep(1.3, 3.3, vRelief);
  // The river mask and bank edge differ per pixel; take stroke derivatives before those branches.
  float groundRiverHalfWidth = groundHalfW + .8 - waterBankInset( groundHalfW, groundLake );
  float groundRiverStroke = riverStrokes( vGround.xz, -wSD, groundRiverHalfWidth );
  // the water's ripples, only where there is water
  vec3 groundWaterSlope = vec3( 0. );
  if ( waterKinds.w > 0. ) groundWaterSlope = lakeSlope( vGround.xz ) * ( 1. - groundRiver ); // lakes: wind ripples and wakes; rivers are calm and run with white strokes (user 11-07)
`).replace('#include <color_fragment>', `#include <color_fragment>
  if (uSeasonActive > .5) diffuseColor.rgb = seasonMix(uSeasonTop, season);
  {
    // Broad colour masses describe the land use. The actual field surfaces and
    // building groups carry the local detail, rather than a second printed grid.
    vec2 p = vGround.xz;
    float prefK = prefAt( p );
    // beyond the border: a plain white model of the terrain, like a plaster relief map (user 11-06), with contour lines
    // (a fixed width on the ground, filtered so that from afar they keep the same overall tone instead of flickering)
    vec3 plaster;
    {
      float hm = max( 0., vGround.y - ${(SURF - .02).toFixed(3)} ), x = hm / .45, fw = max( fwidth( x ), 1e-4 ), f = fract( x ), dl = min( f, 1. - f );
      float lw = .09, line = mix( clamp( ( lw * .5 - dl ) / fw + .5, 0., 1. ), lw, smoothstep( .25, .6, fw ) ) * smoothstep( .2, .4, hm );
      plaster = vec3( .6, .62, .64 ) * ( 1. - .16 * line );
      // and veiled in haze, as if out of focus, so it sits back behind Niigata (user 11-06: the white stood out)
      #ifdef USE_FOG
      plaster = mix( plaster, fogColor, .22 );
      #endif
      // (user 11-19: the white stood between the guests and the places a trip visits outside Niigata) it takes half of
      // the season's own land colour, greyed, so it reads as land that is simply not filled in, not as a white sheet
      vec3 land = diffuseColor.rgb; land = mix( land, vec3( dot( land, vec3( .3, .59, .11 ) ) ), .55 );
      plaster = mix( plaster, land * .8 + .12, .5 );
    }
    if ( prefK < .01 ) { diffuseColor.rgb = plaster; } else {
    vec4 kd = waterKinds; float pad = kd.x, forest = kd.y, town = kd.z, water = kd.w;
    // Grass and exposed soil vary over broad areas, with terrain doing the
    // shading. Other crops and bare land retain their source classes; they are
    // neither paved blocks nor extra flooded rice paddies.
    float meadow = vnoise(p * 1.25) * .65 + vnoise(p * 3.2 + 17.) * .35;
    vec3 c = diffuseColor.rgb * (1. + (meadow - .5) * ${ART.model ? '.16' : LITE ? '.025' : '.06'}); // (the model: see MODEL_GROUND) (the light scene: its open land varies with the terrain below, not with a noise, user 11-26)
    vec3 soil = mix(townColour * vec3(.86,.81,.68), diffuseColor.rgb, .12);
    ${LITE ? `vec3 cn = canopyAt( p ), fd = fieldsAt( p ); // (the light scene's ground detail, ground-detail.js: also over the dry fields' earth)
    soil *= 1. + fd.x * ${(GROUND_DETAIL.fields.strength * 2).toFixed(2)} * fd.z * vec3( 1.06, 1., .82 ); soil *= 1. + fd.y * ${GROUND_DETAIL.fields.bund.toFixed(2)} * fd.z;
    c *= 1. + fd.x * ${(GROUND_DETAIL.fields.strength * 2 * GROUND_DETAIL.fields.open).toFixed(2)} * fd.z * vec3( 1.05, 1., .86 ); // (and fainter over the open grass)` : ''}
    soil = mix(soil, diffuseColor.rgb, season.w * .88);
    float exposed = max(groundBare * .6, groundCrops * .28) * (.75 + .25 * vnoise(p * .8 + 9.))${ART.model ? ' * (1. - .7 * (season.x + season.y))' : ''}${LITE ? ` * ${LITE_WOODS.soil.toFixed(2)}` : ''}; // (the light scene: no fields are drawn over its bare and cropped land, so the soil showed as hard orange patches) // (the model, 11-25: in spring and summer crops and bare land are mostly green, not straw)
    c = mix(c, soil, exposed * (1. - max(pad,forest)));
    // A continuous seasonal field underneath the draped strips. No separate
    // staggered plots, planting grid or artificial irrigation lines are printed here.
    vec3 paddy = padColour * (.985 + (vnoise(p * 1.1 + 5.) - .5) * .035);
    ${ART.model ? `// The model (art.js): from the middle distance the land keeps the unevenness the close view has (grass, earth and
    // crop in patches), as soft variation a few hundred metres and a kilometre or so across, lighter and darker and a
    // little toward green or straw. It fades out where a patch would be under a few pixels, so the overview stays calm.
    { float patchPx = .35 / max( waterPixelSize, 1e-5 ), seen = smoothstep( 3., 9., patchPx );
      float fine = vnoise( p * 5.3 + 31. ), mid = vnoise( p * 1.9 + 13. );
      paddy *= 1. + seen * ( ( fine - .5 ) * .14 + ( mid - .5 ) * .12 );
      paddy = mix( paddy, paddy * vec3( .93, 1.02, .86 ), seen * smoothstep( .55, .8, mid ) * .5 );
      c *= 1. + seen * ( fine - .5 ) * .1; }` : ''}
    paddy *= 1. + ${RICE_WAVE.light.toFixed(3)} * windSway( vGround.xz ) * ( season.y + season.z ); // the rice in the wind (show-law.js)
    // woods: crowns seen from above, dappled light and shade
    float crowns = crownsAt( p );
    vec3 wood = forestColour;
    // Roof clusters and the transport network explain a town. Its ground stays
    // a warm, quiet surface instead of repeating tiny blocks across every settlement.
    vec3 street = townColour * (.985 + (vnoise(p * 1.1 + 23.) - .5) * .025);
    // the town's ground takes the colour of the houses that are not drawn: those left out where fewer, larger ones stand
    // for them, and all of them where a house is too small on screen to be drawn at all (show-law.js)
    // (?scale=fixed, scale-law.js: the houses keep their close size, so they are that much smaller on screen)
    float housePixels = ${(HOUSE_SIZE * (SCALE_TUNING.fixed ? FIXED_HOUSE : 1)).toFixed(4)} * uShowFocal / max(.01, abs(vViewPosition.z));
    vec3 townRoofs = vec3(${new THREE.Color(TOWN_ROOFS).toArray().map(n => n.toFixed(4)).join(',')});
    ${ART.model || LITE ? `// The model (art.js), and the light scene, which draws no houses at all (user 11-27: its towns had no colour): a town from above. Where its houses are too small to draw, the ground does not turn one flat
    // colour: it is a mosaic of roofs in the houses' own roof colours (houses.js ROOF_COLOURS), each lit on one pitch
    // and shaded on the other, with the streets between the blocks as paler lines. Each level gives way to its average
    // once it is under a couple of pixels (roofs, then blocks), so nothing shimmers and from the whole county a town
    // is a quiet slate patch, darker than the rice around it.
    { const float LOT = .026, BLOCK = .17;
      vec2 warp = vec2( vnoise( p * 2.1 + 3. ), vnoise( p * 2.1 + 40. ) ) - .5, tp = p + warp * .05;
      float lotPx = LOT / max( waterPixelSize, 1e-5 ), blockPx = BLOCK / max( waterPixelSize, 1e-5 );
      vec2 lot = tp / LOT, id = floor( lot ), f = fract( lot ); float h = hash( id ), h2 = hash( id + 17.3 );
      vec3 roof = h < .58 ? vec3( .18, .19, .21 ) : h < .78 ? vec3( .25, .13, .095 ) : h < .9 ? vec3( .085, .15, .25 ) : vec3( .16, .055, .04 );
      roof *= .82 + .36 * h2;
      vec2 half_ = vec2( .3 + .14 * h2, .3 + .14 * fract( h2 * 7.3 ) ), d = abs( f - .5 );
      float aa = clamp( 1.2 / lotPx, .02, .3 ), on = ( 1. - smoothstep( half_.x - aa, half_.x + aa, d.x ) ) * ( 1. - smoothstep( half_.y - aa, half_.y + aa, d.y ) );
      float pitch = ( h2 > .5 ? f.x : f.y ) < .5 ? 1.18 : .8;
      vec3 yard = street * .9, mean = mix( yard, vec3( .1, .105, .12 ), .88 ); // (mostly roof: from afar a town is the darker, cooler patch)
      vec3 fine = mix( yard, roof * pitch, on * step( .12, fract( h * 5.7 ) ) );
      vec3 town_ = mix( mean, fine, smoothstep( 1.6, 4., lotPx ) );
      vec2 bf = abs( fract( tp / BLOCK + .5 * vec2( vnoise( p * .7 ), vnoise( p * .7 + 9. ) ) ) - .5 );
      float lane = ( 1. - smoothstep( .03, .07, min( bf.x, bf.y ) ) ) * smoothstep( 1.5, 5., blockPx );
      townRoofs = mix( town_, street * 1.04, lane * .7 ); }` : ''}
    street = mix(street, townRoofs, ${LITE ? '1.' : `${ART.model ? "1." : TOWN_ROOF_SHARE.toFixed(2)} * (1. - smoothstep(${PIXELS.mark[0].toFixed(1)}, ${PIXELS.mark[1].toFixed(1)}, housePixels) / (uHouseTypify * uHouseTypify))`});
    ${ART.model ? 'street *= 1. + smoothstep( 3., 9., .35 / max( waterPixelSize, 1e-5 ) ) * ( vnoise( p * 5.3 + 31. ) - .5 ) * .1; // (the model: a town\'s ground is uneven like the fields\', above)' : ''}
    ${LITE ? `// (the light scene: the ground's own detail, ground-detail.js — where woods meet open land the crowns decide which
    // shows, so the edge follows them; the paddies are fields with bunds)
    float woodEdge = mix( forest, smoothstep( .4, .6, forest + ( cn.y - .4 ) * .6 ), cn.z );
    paddy *= 1. + fd.x * ${(GROUND_DETAIL.fields.strength * 2).toFixed(2)} * fd.z * vec3( 1.06, 1., .82 ); paddy *= 1. + fd.y * ${GROUND_DETAIL.fields.bund.toFixed(2)} * fd.z;
    c = mix( c, wood, woodEdge );` : 'c = mix( c, wood, forest );'}
    c = mix( c, paddy, pad );
    // ---- open land is not one colour (user 11-12: outside the towns the ground was a sheet with a fill) ----
    // What stands on the land marks the land around it, the way a city builder's terrain does: ground darkens and
    // greens toward the woods and the mountain's foot, freshens toward water and is wet and dark at the bank, and the
    // farmland between the raised paddies is the darker earth of tracks and ditches, so the paddies read as set into
    // it. All of it soft and broad, taken from the same maps that place the woods and rivers; nothing is printed.
    ${LITE ? `// (the light scene, user 11-26: the separate washes below — toward the woods, toward the water, and a kilometre-wide
    // noise — each laid its own patch, so the ground looked blotchy. Here they are one wetness, and every part of it has
    // a reason on the land: low ground in the valleys, by the water and in the lee of the woods is wetter, so darker and
    // greener; spurs and the slopes that face the sun (south, +z) are drier, so lighter and warmer. On the plain only the
    // water and the woods vary it; what noise is left is a faint drift, so no patch stands without a cause.)
    vec3 upN = normalize( mix( normalize( ( vec4( vNormal, 0. ) * viewMatrix ).xyz ), liteNormal, liteReliefWeight ) ); // (the baked relief's, where it has one)
    float hillK = smoothstep( .02, .25, vRelief ), sunSide = clamp( upN.z * 3., -1., 1. ) * hillK;
    float valley = ( 1. - smoothstep( -.14, .04, vRidge ) ) * hillK, spur = smoothstep( -.02, .16, vRidge ) * hillK;` : ''}
    { float open = (1. - forest) * (1. - water);
      float woodsNear = max(texture2D(uMask, landuseUV(p), 3.2).g, .8 * texture2D(uMask, landuseUV(p), 4.6).g);
      ${LITE ? `float nearWater = 1. - smoothstep( 0., 5., wSD ), bank = ( 1. - smoothstep( 0., .7, wSD ) ) * open;
      float wet = clamp( .3 + .4 * smoothstep( .08, .7, woodsNear ) + .3 * nearWater + .3 * valley - .3 * spur - .22 * sunSide
        + ( vnoise( p * .5 + 2. ) - .5 ) * .1, 0., 1. );
      c = mix( c, c * mix( vec3( 1.05, 1.01, .88 ), vec3( .79, .93, .75 ), wet ), open );
      c *= 1. - .2 * bank;` : `float lee = smoothstep(.08, .7, woodsNear) * open;
      c = mix(c, c * vec3(.74, .9, .7), .75 * lee);
      float damp = (1. - smoothstep(0., 5., wSD)) * open, bank = (1. - smoothstep(0., .7, wSD)) * open;
      c = mix(c, c * vec3(.8, .97, .78), .55 * damp);
      c *= 1. - .2 * bank;
      float broad = vnoise(p * .33 + 2.) * .6 + vnoise(p * .9 + 11.) * .4;   // some kilometres across: drier here, lusher there
      c = mix(c * vec3(1.04, 1.0, .9), c * vec3(.9, 1.0, .9), smoothstep(.25, .75, broad));`}
      c = mix(c, c * vec3(.8, .86, .72), pad * (1. - town)); }
    // close up the town's ground follows the houses that stand (uSettled) and eases into the land around them;
    // from afar it is the land-use map's block, which stands for the houses not drawn
    { float drawn = ${LITE ? '0.' : `smoothstep(${PIXELS.mark[0].toFixed(1)}, ${PIXELS.mark[1].toFixed(1)}, housePixels)`}; // (the light scene draws no houses: its towns keep their ground)
      float settled = smoothstep(.1, .62, texture2D(uSettled, (p - uSettledGrid.xy) / uSettledGrid.zw).r);
      float townShare = mix(town, max(settled, town * .22), drawn);
      ${ART.model || LITE ? `// The model (and the light scene): from afar a town keeps a size the eye can find. Its patch is read from a coarser level of the
      // land-use map the further out the camera is, so it spreads a little and closes its gaps into one mass (a town
      // of a few pixels would otherwise be lost among the paddies), and no house needs to be drawn larger for it.
      { float farK = smoothstep( .008, .025, waterPixelSize );
        float wide = smoothstep( .06, .24, texture2D( uMask, landuseUV( p ), 1. + 3. * farK ).b );
        townShare = max( townShare, wide * farK * ( 1. - water ) ); }` : ''}
      c = mix( c, street, townShare ); }
    // water: its own colour here, its shading at the end (below)
    // a wide river's grassy bank (河川敷): the season's open ground, a little fresher, mown smooth
    c = mix( c, diffuseColor.rgb * vec3( .98, 1.04, .94 ), min( 1., groundBank * 4. ) * ( 1. - water ) );
    c = mix( c, uLakeDeep, water );
    // along the coast (shore.js): a pale beach along sandy shores, the wood floor under the pine belt
    { vec3 s = shoreAt( p ); float sand = smoothstep( .6, .85, s.y ) * s.z;
      // the dunes' grass comes up over the land's edge a little, so the beach and the land meet without a seam
      float beach = smoothstep( -.06, -.03, s.x ) * step( .01, apronAt( p ) );
      c = mix( c, sandAt( p, s.x - apronAt( p ), waterPixelSize ), sand * beach * ( 1. - water ) ); } // (not over a river's mouth)
    // up the slopes: the season's mountain colour from the foothills, stronger toward the tops; snow on the tops in its season
    float h = vRelief;
    // the mountains painted as forest (art-v2, 11-05, after the reference maps): ridges catch a light, warm green, valleys
    // sink into a deep cool green, so each range reads by its ridgelines instead of by speckles
    float ridge = smoothstep( -.10, .14, vRidge );
    vec3 mtn = mix( forestColour * vec3( .62, .78, .86 ), slopeColour * vec3( 1.06, 1.08, .97 ), ridge );
    mtn = mix( vec3( dot( mtn, vec3( .299, .587, .114 ) ) ), mtn, .82 ); // quieter than a lawn (user 11-05: oversaturated)
    c = mix( c, mtn, smoothstep( .03, .35, h ) );
    // bare rock where the real ground is steepest (plants, after Zelda's cliffs): a warm grey, on the high, steep faces
    // most, a little in the steep gorges lower down; never on the plain
    float steep = detailAt( vGround.xz ).z;
    // (map heights: about 1.8 at 500 m, 3.1 at 1,000 m, 4.3 at 1,500 m, relief.js demShape) Niigata's mountains are wooded
    // up to about 1,500 m: rock shows above that, and only a trace in the steepest gorges lower down
    float rock = uRock * steep * ( .12 * smoothstep( 2.2, 3.2, h ) + .88 * smoothstep( 3.6, 4.8, h ) );
    c = mix( c, vec3( .6, .56, .5 ), rock );
    // Valley paddies without a raised parcel are painted on this same surface.
    // Source-mask interpolation supplies the soft edge, not a floating overlay.
    float valleyPaddy = smoothstep(.38, .72, groundPaddyRaw) * (1. - water) * (1. - town) * smoothstep(.04, .2, h); // (on the plain the farmland keeps its earth, above)
    c = mix(c, paddy, valleyPaddy);
    // a ragged snow line: it creeps down the gullies and stops short on the spurs, fading over a band, not a hard edge
    float rag = .18 * sin( vGround.x * 7.0 + sin( vGround.z * 5.0 ) * 2.0 ) * sin( vGround.z * 6.0 - vGround.x * 2.0 );
    // the woods' dappled crowns stay visible on the slopes too
    c *= 1.0 + ( crowns - .5 ) * .4 * ( 1.0 - uPaint * .7 ) * shows( .012 ) * max( forest, smoothstep( .05, .4, h ) );
    // autumn hillsides: the woods' ground warms a little where more trees turn (the same smooth pattern as trees.js
    // autumnTurn), as a soft wash, no dabs or km-wide blotches (user 11-04: they read as patches; ground texture is
    // superfluous, user 11-01). The colour of autumn is carried by the trees.
    {
      vec2 q = vGround.xz;
      ${LITE ? `// (the light scene, user 11-26: the waves above repeated every few km as regular blotches. Here the warmth follows
      // the land and never repeats: the leaves turn first up high, on the spurs and on the sunny slopes, and the valleys
      // and the shaded side stay greener longer; a faint noise only keeps neighbouring slopes from matching exactly)
      float patchA = .25 + .8 * ( ridge - .5 ) * hillK + .4 * sunSide + .5 * smoothstep( .5, 2.6, h ) - .2 * valley + ( vnoise( q * .6 + 3. ) - .5 ) * .3;`
      : 'float patchA = sin( q.x * .9 + sin( q.y * .7 ) * 1.5 ) * cos( q.y * .8 - q.x * .3 ) + ( h > .6 ? .5 : h > .15 ? .2 : -.15 );'}
      float many = smoothstep( -.7, .9, patchA );
      c = mix( c, vec3( .86, .55, .24 ), .22 * many * max( forest, smoothstep( .05, .4, h ) ) * ( 1.0 - water ) * autumnColour.r );
    }
    float snow = smoothstep(uSnowLine - .25, uSnowLine + .35, h + rag);
    if (uSeasonActive > .5) {
      // Blend snow coverage, not the 'no snow' sentinel height of 99.
      snow = dot(season, smoothstep(uSeasonSnowLines - .25, uSeasonSnowLines + .35, vec4(h + rag)));
    }
    snow *= 1. - .6 * rock; // snow does not hold on the cliffs
    // Keep snow on the real spurs and gentler catchments; let steep rock cut
    // through the blanket. No invented summer/autumn snow above the snow line.
    snow *= 1. - terrainMaterial * terrainCliff * .88;
    c = mix( c, vec3( .95, .97, .98 ), snow );
    // the pilot's woods (mountain.js): close by, the floor between the trees lies in their shade; where fewer trees are
    // drawn, or none because a tree would be too small to see (show-law.js), the ground takes on their colour, so the
    // wood stays where it was: one flat colour, lit by the slope it lies on
    { vec2 wu = ( vGround.xz - uWoodsGrid.xy ) / uWoodsGrid.zw;
      if ( wu.x > 0. && wu.y > 0. && wu.x < 1. && wu.y < 1. ) {
        // (the light scene: no trees stand on its woods, so their colour is the whole of them; laid at full strength, with a
        // steep edge and the season's full colour, they read as patches of paint, user 11-26. There the colour is a little
        // quieter and the crowns' light and shade, ground-detail.js, give it the look of woods)
        vec4 wd = texture2D( uWoods, wu ); float cover = ${LITE ? `smoothstep( .0, .85, wd.r ) * ${LITE_WOODS.strength.toFixed(2)}` : 'smoothstep( .05, .6, wd.r )'};
        ${LITE ? 'crownConifer = 1. - wd.g; // (the crowns\' kind, ground-detail.js; wd.g: 0 conifer .. 1 broadleaf, as woodColour reads it)' : ''}
        float treePixels = ${TREE_SIZE.toFixed(3)} * uShowFocal / max( .01, abs( vViewPosition.z ) );
        // (the light scene draws no trees, so its woods are always their colour, never the shade under trees: quality.js)
        float gone = ${LITE ? '1.' : `1. - smoothstep( ${PIXELS.mark[0].toFixed(1)}, ${PIXELS.mark[1].toFixed(1)}, treePixels ) * pow( uTreeTypify, ${(2 - TREE_THINNING).toFixed(1)} )`};
        vec3 can = woodColour( wd.g, wd.b, season );
        ${LITE ? `can = mix( vec3( dot( can, vec3( .2126, .7152, .0722 ) ) ), can, ${LITE_WOODS.colour.toFixed(2)} );` : ''}
        // in winter the snow shows between the trees and through the bare broadleaves
        can = mix( can, vec3( .93, .95, .97 ), season.w * .55 * wd.g );
        // In the overview the canopy wash gives way to the painted mountain.
        float overview = smoothstep( 55., 100., distance( cameraPosition, vGround ) );
        c = mix( c, can * mix( .6, .92, gone ), cover * mix( .8, 1., gone ) * ( 1. - season.w * .7 * ( 1. - gone ) ) * ( 1. - .75 * overview ) );
        // above the trees: alpine grass and scrub, the season's colour (not lawn green), under the snow and rock
        // (darker and broken into patches: one even light colour up there read as a glowing cloth, user 11-07)
        // (linear values: about #66764a spring, #5b6b45 summer, #7a5a3a autumn, as shown on screen)
        vec3 alpine = vec3( .133, .18, .07 ) * season.x + vec3( .105, .147, .06 ) * season.y + vec3( .195, .1, .043 ) * season.z + vec3( .8, .8, .82 ) * season.w;
        float patchy = vnoise( vGround.xz * 7. ) * .6 + vnoise( vGround.xz * 23. + 4. ) * .4;
        alpine *= .78 + .36 * patchy;
        alpine = mix( alpine, vec3( .2, .19, .18 ), smoothstep( .25, .7, steep ) * .6 ); // rock showing on the steeper ground
        c = mix( c, alpine * ( 1. - .25 * rock ), smoothstep( .05, .6, wd.a ) * ( 1. - cover * .7 ) * ( 1. - snow ) * ( 1. - .6 * overview ) ); // (wd.a: alpine, as the trees judged it)
      } }
    ${LITE ? `// (the light scene: the crowns' light and shade over all wooded ground — the woods, and the mountains' slopes, which are
    // wooded up to about 1,500 m — not under snow, rock, water or town: ground-detail.js)
    // (the tree line, user 11-26: not one even ramp from the foot to mid-slope; the woods close in just above the plain,
    // leave the valley paddies open, and thin out from about 1,300 m to 1,600 m — map 3.6 to 4.6 — sooner on the steep
    // faces and exposed spurs, later up the sheltered gullies)
    { float wooded = max( woodEdge, smoothstep( .04, .14, h ) * ( 1. - valleyPaddy ) * ( 1. - smoothstep( 3.6, 4.6, h + 1.1 * steep + .5 * ( ridge - .5 ) ) ) * ( 1. - rock ) ) * ( 1. - snow * .8 ) * ( 1. - water ) * ( 1. - town );
      // (with a hue: the shade between crowns cools and greens, the lit crowns warm — darkening alone turned the woods
      // a muddy grey-brown, user 11-26)
      c = crownColour( c, wooded ); }` : ''}
    // Material follows the real slope / drainage, AFTER the woods wash. Otherwise
    // that wash paints over every cliff again. No small repeated speckles: scree
    // reads as a broad, slightly lighter apron along the actual gullies.
    vec3 rockFace = mix(vec3(.225, .235, .23), vec3(.38, .335, .27), terrainForm.g);
    rockFace = mix(rockFace, vec3(.29, .32, .35), season.w * .55);
    vec3 scree = mix(rockFace * 1.3, slopeColour, .25);
    c = mix(c, scree, terrainMaterial * terrainScree * .55 * (1. - snow));
    c = mix(c, rockFace, terrainMaterial * terrainCliff * .86 * (1. - snow));
    // the summer and spring ground sits back a step in saturation and brightness, so houses and trees stand out
    // on it instead of the other way round (user 11-12)
    // in a close-up scene, as its fine paint comes in (fields.js FIELD_PAINT), open ground takes the colour the close-up
    // grass gives it (near-ground.js; measured in the Nagaoka pilot: the plain ground #8d9673 under a lawn of #87a043),
    // so the grass grows on a ground of its own colour and does not turn the land a different green as it comes
    float nearGrass = ${ART.model ? '1.' : 'uFieldNear.z * nearRural( vGround.xz )'} * (1. - water) * (1. - forest) * (1. - ${ART.model ? '1.' : '.5'} * town) * (1. - season.w);
    c *= mix(vec3(1.), ${ART.model ? 'vec3(.78, .96, .66)' : 'vec3(.92, 1.02, .64)'}, nearGrass * (season.x + season.y + .6 * season.z)); // (the model, 11-25: under its warm lamp open ground is a deeper, less yellow grass green)
    ${ART.model && new URLSearchParams(globalThis.location?.search || '').get('grass') !== '0' ? `{ // The grass carpet (docs/art-baseline/tiny-glade-replica, "草地": from afar the grass is a carpet of points about
      // a pixel each, every one its own colour, over a broad tint; one kind of grass, the variety is all in the colour).
      // Open ground is no longer one flat paint: broad drifts, tufts a few pixels across, blades at pixel size.
      vec2 gq = vGround.xz; float px = max( length( groundDx ), length( groundDy ) ); // map units under one pixel
      float green = (season.x + season.y + .6 * season.z);
      // Close up, a village's own ground is earth under grass, not pale street colour: where the tufts of the close-up
      // lawn stand (near-ground.js) the ground under them takes a dark grass-earth, so the lawn has depth between its
      // blades and bare sand does not show through. From afar a settlement keeps its own colour (map-rules 3).
      { float village = uFieldNear.w * nearRural( gq ) * groundBuilt;
        float under = village * town * (1. - water) * (1. - season.w) * green * ( 1. - smoothstep( ${GRASS_CARPET.villageNear[0].toFixed(4)}, ${GRASS_CARPET.villageNear[1].toFixed(4)}, px ) );
        float worn = vnoise( gq * 180. ) * .6 + vnoise( gq * 520. + 7. ) * .4; // worn through to earth in patches
        c = mix( c, mix( vec3( ${GRASS_CARPET.villageEarth.join(', ')} ), vec3( ${GRASS_CARPET.villageGrass.join(', ')} ), smoothstep( .3, .62, worn ) ), under * ${GRASS_CARPET.village.toFixed(2)} ); }
      float grown = nearGrass * green;
      if ( grown > 0. ) {
        float drift = vnoise( gq * ${GRASS_CARPET.drift[0].toFixed(1)} + 51. ) * .6 + vnoise( gq * ${GRASS_CARPET.drift[1].toFixed(1)} + 7. ) * .4;
        vec3 carpet = c * mix( vec3( ${GRASS_CARPET.deep.join(', ')} ), vec3( ${GRASS_CARPET.dry.join(', ')} ), smoothstep( .25, .75, drift ) );
        // tufts: gone once one is smaller than a pixel, so the far view stays quiet (map-rules 3)
        float tuftShow = 1. - smoothstep( .4, 1.5, px / ${GRASS_CARPET.tuft.toFixed(4)} );
        vec2 tq = gq / ${GRASS_CARPET.tuft.toFixed(4)}; tq += ( vec2( vnoise( tq * .37 ), vnoise( tq * .37 + 19. ) ) - .5 ) * 2.;
        float tuft = vnoise( tq ) * .6 + vnoise( tq * 2.7 + 3. ) * .4;
        carpet *= 1. + ( tuft - .5 ) * ${GRASS_CARPET.tuftLight.toFixed(2)} * tuftShow;
        carpet = mix( carpet, carpet * vec3( 1.25, 1.12, .7 ), smoothstep( .62, .85, tuft ) * .5 * tuftShow ); // the tall tips catch the light, yellower
        // blades: a speckle at whichever size is one pixel now (two neighbouring sizes blended, so zooming does not pop)
        float lod = log2( max( px, 1e-6 ) * 1.6 ), l0 = floor( lod );
        float blade = mix( hash( floor( gq / exp2( l0 ) ) ), hash( floor( gq / exp2( l0 + 1. ) ) ), lod - l0 );
        carpet *= 1. + ( blade - .5 ) * ${GRASS_CARPET.blade.toFixed(2)} * ( 1. - smoothstep( ${GRASS_CARPET.bladeGone[0].toFixed(4)}, ${GRASS_CARPET.bladeGone[1].toFixed(4)}, px ) );
        c = mix( c, carpet, grown );
      } }` : ''}
    { float quiet = (season.y + .6 * season.x) * (1. - water) * (1. - .5 * forest) * .3 * (1. - nearGrass);
      c = mix(c, vec3(dot(c, vec3(.299, .587, .114))), quiet) * (1. - .12 * quiet); }
    diffuseColor.rgb = mix( plaster, c, prefK );
  } }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  ${LITE ? '// (the light scene: the whole grid\'s shape, baked, in place of its coarse mesh\'s normal: ground-detail.js LITE_RELIEF)\n  if ( liteReliefWeight > 0. ) normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( liteNormal, 0. ) ).xyz ), liteReliefWeight ) );' : ''}
  {
    // Only the forest canopy adds fine bumps. Open land keeps the real terrain's
    // normal, so its quiet colour does not hide another layer of tiny ground noise.
    float sz = shows( .012 );
    ${LITE ? `// (the light scene: its crowns, ground-detail.js, lit by the sun as they stand; they take the place of these bumps)
    crownLight( normal, diffuseColor.rgb );` : ''}
    if ( ${LITE ? 'false' : 'sz > 0.0'} ) {
      vec2 q = vGround.xz; vec4 kd = waterKinds; float e = .0015;
      float amt = kd.y * .006 * sz;
      float h0 = crownsAt( q );
      vec3 lean = vec3( -( crownsAt( q + vec2( e, 0.0 ) ) - h0 ), 0.0, -( crownsAt( q + vec2( 0.0, e ) ) - h0 ) ) / e * amt;
      normal = normalize( normal + ( viewMatrix * vec4( lean, 0.0 ) ).xyz );
    }
    // the mountains' small ridges and gullies bend the light (plants, after Zelda: the slopes show their folds)
    { vec3 d = detailAt( vGround.xz ); float w = uDetailLean * smoothstep( .02, .2, vRelief );
      vec2 lean = d.xy * w * (1. - terrainWeight) * mix(1., .3, uTerrainGeometry) + terrainSlope * terrainWeight * uTerrainStrength;
      ${LITE && new URLSearchParams(globalThis.location?.search || '').get('literelief') === 'normal' ? 'lean *= 1. - liteReliefWeight;' : ''}
      if ( w > 0. || terrainWeight > 0. ) normal = normalize( normal + ( viewMatrix * vec4( -lean.x, 0.0, -lean.y, 0.0 ) ).xyz ); }
    // lakes and rivers ripple (water.js), and are glossy enough to catch the sun
    float lk = waterKinds.w;
    if ( lk > 0.0 ) normal = normalize( normal + ( viewMatrix * vec4( groundWaterSlope * lk, 0.0 ) ).xyz );
  }`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix( roughnessFactor, .16, waterKinds.w );`).replace('#include <opaque_fragment>', `
  if ( uPaint > 0.5 ) {
    // how lit this spot is, relative to its own colour (shadow maps included)
    vec3 alb = max( diffuseColor.rgb, vec3( .002 ) );
    float lit = dot( outgoingLight, vec3( .299, .587, .114 ) ) / dot( alb, vec3( .299, .587, .114 ) ), litPlain = lit;
    vec4 kd = waterKinds;
    float wooded = max( kd.y, smoothstep( .05, .4, vRelief ) ) * ( 1.0 - kd.w );
    // broad masses on woods and slopes: groups of trees in light and in shade, a few km across, in a few steps
    float mass = vnoise( vGround.xz * .45 ) * .65 + vnoise( vGround.xz * 1.3 + 7.0 ) * .35;
    // (on the mountains themselves the ridges and valleys do this, so the masses stay faint there)
    lit += ( floor( mass * 4.0 ) / 4.0 - .375 ) * .22 * wooded * ( 1.0 - smoothstep( .05, .3, vRelief ) );
    lit *= 1.0 + clamp( vRidge * 1.6, -.35, .25 ) * smoothstep( .02, .2, vRelief );
    // cut into bands with a crisp but anti-aliased edge between them
    float n = 5.0, x = lit * n, aa = clamp( fwidth( x ) * .8, .04, .5 );
    float band = ( floor( x ) + smoothstep( .5 - aa, .5 + aa, fract( x ) ) ) / n;
    band = mix( band, lit, smoothstep( .03, .25, vRelief ) ); // on the mountains the light runs smoothly: steps there read as breaks (user 11-05)
    // shade leans cool and blue-green, sun leans warm, as on the bird's-eye maps
    vec3 tint = mix( vec3( .78, .9, 1.0 ), vec3( 1.04, 1.0, .93 ), smoothstep( .35, 1.0, band ) );
    outgoingLight = alb * band * tint;
    // the white model beyond the border keeps plain, soft light: no painted bands, a gentle shade, like plaster in daylight
    outgoingLight = mix( outgoingLight, alb * ( litPlain * .4 + .6 * uDayLight ), 1. - prefAt( vGround.xz ) ); // (its fixed part dims with the day, daytime.js)
  }
  // towns at night: the warm glow of their streets and windows, in patches, so from afar each town is a cluster of
  // light (the night grade keeps warm, bright colour)
  if ( uLights > 0. ) {
    float tw = waterKinds.z * ( 1. - waterKinds.w ), n = vnoise( vGround.xz * 7. ) * .6 + vnoise( vGround.xz * 23. + 5. ) * .4;
    ${ ART.model && MODEL_NIGHT.on ? (L => `// (the model's night, art.js MODEL_NIGHT.pool: the light lies where the houses stand, as map-surface-nodes.js draws it)
    float lit = smoothstep( ${ L.range[0] }, ${ L.range[1].toFixed(1) }, texture2D( uSettled, ( vGround.xz - uSettledGrid.xy ) / uSettledGrid.zw ).r );
    float farK = 1. + ${ (L.farGain - 1).toFixed(2) } * smoothstep( ${ L.farPx[0] }, ${ L.farPx[1] }, max( length( groundDx ), length( groundDy ) ) );
    vec2 lampCell = vGround.xz / ${ L.near.cell }; float lampHash = fract( sin( dot( floor( lampCell ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
    float ring = 1. - smoothstep( 0., ${ (L.near.ring * .5).toFixed(3) }, length( fract( lampCell ) - .5 - ( vec2( lampHash, fract( lampHash * 7.31 ) ) - .5 ) * .4 ) );
    float nearK = mix( 1., ring * ring * ${ L.near.gain.toFixed(2) } + ${ L.near.base }, 1. - smoothstep( ${ L.near.px[0] }, ${ L.near.px[1] }, max( length( groundDx ), length( groundDy ) ) ) );
    outgoingLight += vec3( ${ L.colour.map(v => v.toFixed(3)).join(', ') } ) * uLights * ( 1. - waterKinds.w ) * max( lit * lit * ${ L.gain } * farK * nearK, tw * ${ L.far } );`)(MODEL_NIGHT.pool)
    : 'outgoingLight += vec3( 1., .5, .17 ) * uLights * tw * ( .04 + 1.7 * smoothstep( .6, .86, n ) );' }
  }
  // Broad hollow occlusion / crest light survives the painted-light pass. Baked
  // horizon visibility is intentionally gentle; this is not black dirt in seams.
  outgoingLight *= mix(1., terrainForm.a * (1. - .13 * terrainForm.r) * (1. + .07 * terrainForm.g), terrainMaterial);
  // lakes and rivers: the water's own shading (water.js), deeper away from the banks
  {
    float lk = waterKinds.w;
    if ( lk > 0. ) {
      // deeper away from the banks (cells of 100 m); the banks a paler, shallower band
      float inward = -wSD;
      riverBank = 1. - smoothstep( .0, 1.3, inward );
      // running water: a few bright glints drifting along near the banks, only once they are big enough to see
      float seen = 1. - smoothstep( .004, .012, waterPixelSize );
      riverGlint = ( 1. - smoothstep( .0, .12, abs( inward - .45 ) ) ) * smoothstep( .6, .85, wNoise( vGround.xz * 70. + vec2( uWaterT + uRiverRun ) * vec2( .35, .2 ) ) ) * seen;
      vec3 lakeBody = mix( uLakeDeep, uLakeShallow, ( 1. - smoothstep( .0, 3.5, inward ) ) * .75 );
      vec3 riverBody = mix( uRiverDeep, uRiverShallow, riverBank * .7 );
      vec3 waterColour = groundRiver > .99 ? shadeWater(vGround, groundWaterSlope, riverBody, 2.) : mix(shadeWater(vGround, groundWaterSlope, lakeBody, 1.), shadeWater(vGround, groundWaterSlope, riverBody, 2.), groundRiver);
      // a lake mirrors its far bank (user 11-07: the beautiful lakes reflect the trees around them). Looking across the
      // water, what stands on the bank beyond shows upside down in it, nearest the bank, shaken a little by the
      // ripples: walk away from the camera across the water until the bank, and take its colour — woods dark green,
      // towns their roofs — fading out toward the middle. More of it the flatter you look; none from high above.
      if ( groundLake > .3 && uSeaZoom < 60. ) {
        vec3 vv = normalize( cameraPosition - vGround );
        vec2 away = -normalize( vv.xz + vec2( 1e-5 ) ), q = vGround.xz + groundWaterSlope.xz * .6;
        float hit = 0.; vec3 bank = vec3( 0. );
        for ( int i = 1; i <= 10; i++ ) {
          float sd = float( i ) * .024; vec4 kb = reflectionKinds( q + away * sd, groundDx, groundDy );
          float land = ( 1. - kb.w ) * ( 1. - hit );
          vec3 col = mix( mix( uForest * .6, uForest * .45, kb.y ), uTown * .55, kb.z ); // reflections come out darker than what they show
          float fall = pow( 1. - float( i - 1 ) / 10., 1.5 ) * .55; // each step a little: soft, not a hard band
          bank += col * land * fall; hit += land * fall;
          if ( hit > .95 ) break;
        }
        float look = smoothstep( .1, .6, 1. - vv.y ) * ( 1. - smoothstep( 35., 60., uSeaZoom ) );
        waterColour = mix( waterColour, bank / max( hit, 1e-3 ), clamp( hit, 0., 1. ) * .85 * look * smoothstep( .3, .7, groundLake ) );
      }
      // from the middle distance out, rivers run with white strokes (water-map.js riverStrokes); up close the running
      // ripples and the light take over
      if ( groundRiver > 0. ) {
        float wide = smoothstep( 1.2, 2.6, 2. * groundRiverHalfWidth * ${CELL.toFixed(4)} / max( waterPixelSize, 1e-5 ) ); // a few pixels across
        float st = groundRiverStroke * wide * groundRiver;
        waterColour = mix( waterColour, vec3( .94, .98, 1. ), st * .85 );
      }
      outgoingLight = mix( outgoingLight, waterColour * uDayLight + skyPath( vGround, groundWaterSlope ), lk ); // the water lights itself; the time of day tints it; the sun's or moon's path
    }
  }
  // ---- beyond the border: a printed paper map (paper.js) ----
  {
    float R = texture2D( uPref, ( vGround.xz - uPrefGrid.xy ) / uPrefGrid.zw ).r;
    float paperK = 1. - smoothstep( .38, .62, R );
    if ( paperK > 0. ) {
      vec3 paper = paperAt( vGround.y - ${SURF.toFixed(3)}, ( vec4( normal, 0. ) * viewMatrix ).xyz, vGround.xz );
      // lakes stay blue on the map
      paper = mix( paper, PAPER_WATER, waterKinds.w );
      // the prefecture's border as a printed boundary line, on the paper's side
      float bl = clamp( 1.2 - abs( R - .5 ) / max( fwidth( R ), 1e-4 ), 0., 1. );
      paper = mix( paper, PAPER_BORDER, bl * .85 );
      // lit flat, as paper on a table: only the day's light, the same at every slope
      outgoingLight = mix( outgoingLight, paper * ${PAPER.light.toFixed(2)} * uDayLight, max( paperK, bl ) );
    }
  }
  #include <opaque_fragment>`);
    // The paper map beyond the border (above) stays crisp: the distance haze touches it only lightly.
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `vec3 beforeAir = gl_FragColor.rgb;
  #include <fog_fragment>
  {
    float paperK = 1. - smoothstep( .38, .62, texture2D( uPref, ( vGround.xz - uPrefGrid.xy ) / uPrefGrid.zw ).r );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, beforeAir, paperK * ${PAPER.clearOfAir.toFixed(2)} );
  }`);
    // (the light scene: height and ridge from the baked relief too, so the mountains' colours follow the whole grid's shape)
    if (LITE) {
      sh.fragmentShader = sh.fragmentShader.replace(/\bvRelief\b/g, 'gRelief').replace(/\bvRidge\b/g, 'gRidge')
        .replace('varying float gRelief, gRidge;', `varying float vRelief, vRidge;
uniform sampler2D uLiteRelief; uniform vec4 uLiteReliefGrid; uniform float uLiteRidge, uLiteTop, uLiteReliefBlend;
vec4 liteRel; vec3 liteNormal; float gRelief, gRidge, liteReliefWeight;`)
        .replace('void main() {', `void main() {
  { vec2 ruv = ( vGround.xz - uLiteReliefGrid.xy ) / uLiteReliefGrid.zw;
    // Geographic endpoints correspond to pixel centres, not texture edges.
    vec2 rs = vec2( textureSize( uLiteRelief, 0 ) );
    vec2 uv = ( ruv * ( rs - 1. ) + .5 ) / rs;
    vec2 dx = dFdx( uv ), dy = dFdy( uv );
    liteRel = uLiteReliefBlend > 0. && all( greaterThanEqual( ruv, vec2(0.) ) ) && all( lessThanEqual( ruv, vec2(1.) ) ) ? textureGrad( uLiteRelief, uv, dx, dy ) : vec4( 0. );
    liteReliefWeight = uLiteReliefBlend * smoothstep( .5 / 255., 1. / 255., liteRel.a );
    liteNormal = vec3( liteRel.r * 2. - 1., 0., liteRel.g * 2. - 1. ); liteNormal.y = sqrt( max( 0., 1. - dot( liteNormal.xz, liteNormal.xz ) ) );
    // A=1 also marks valid flat land, not 8/255 units of terrain height.
    float reliefHeight = liteRel.a <= 1. / 255. + 1e-6 ? 0. : liteRel.a * uLiteTop;
    gRelief = mix( vRelief, reliefHeight, liteReliefWeight ); gRidge = mix( vRidge, ( liteRel.b - .5 ) * uLiteRidge, liteReliefWeight ); }`);
      if (!sh.fragmentShader.includes('vec4 liteRel;')) throw new Error('ground.js: lite relief hook failed');
    }
  };
  topMat.needsUpdate = true;
}
