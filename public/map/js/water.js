import { liveWaterQuality } from './quality.js';
import { inlandWaterNodes } from './inland-water-nodes.js';
import { seaSurfaceNode } from './map-surface-nodes.js';
import { texture } from 'three/tsl';
// Map water: the sea, raised ponds and coves, rivers in the place models — and the lakes and rivers painted on the
// ground (ground.js), which share this GLSL. Each kind has its own look (water-sea.js, water-lake.js, water-river.js).
// Every water surface is lit the same way (water-light.js): the sky mirrored in it and the sun's glints on its moving
// surface. No reflection pass.
import { ART } from './art.js';
import { GREENS } from './greens.js';
import { seasonRow } from './season-air.js';
import { SHORE_GLSL, shoreUniforms, riverUniforms, FOOT } from './shore.js';
import { WATER100_GLSL } from './water-map.js';
import { signedDistance } from './shore-distance.js';
import * as THREE from 'three';
import { P } from './scene.js';
import { SNOW_AMOUNT, SNOW_LOOK, FROZEN_LAKE } from './snow-cover.js';
import { cityCoastGLSL } from './city-coast.js';
import { SEA_WIND, SEA_WIND_DIR, SEA_COLOURS, SEA_ZOOM, SEA_SHARED_GLSL, SEA_SURFACE_GLSL } from './water-sea.js';
import { LAKE_UNIFORMS, LAKE_SURFACE_GLSL } from './water-lake.js';
import { RIVER_SURFACE_GLSL } from './water-river.js';
import { WATER_LIGHT, WATER_LIGHT_GLSL } from './water-light.js';
import { WATER_LOOK, WATER_LOOK_UNIFORMS, setWaterTone } from './water-look.js';
// where the mist over the Pacific begins and is full (map x of these longitudes): east of the Ou mountains
const FAR_SEA = [P(140.35, 0)[0], P(140.8, 0)[0]];

const SEA_WAVE_BANDS={value:6};
export function updateWaterQuality(){SEA_WAVE_BANDS.value=[2,4,6][liveWaterQuality()];}
export const WATER_T = { value: 0 }; // seconds, set every frame (world.js animateWorld)
// while the snow melts (seasons.js): how strongly, 0..1, and how far the rivers have run ahead of the clock, seconds
export const MELT = { value: 0 }, MELT_RUN = { value: 0 };
// the water colours (palettes.js may change them)
export const TYPE_UNIFORMS = Object.fromEntries(Object.entries({
  uSeaDeep:0x347f98, uSeaShallow:0x7bc1ba,
  uLakeDeep:0x4e978c, uLakeShallow:0x96c6ad,
  uRiverDeep:0x588e9a, uRiverShallow:0x9cc9c1
}).map(([key,hex])=>[key,{value:new THREE.Color(hex)}]));
// SKETCH (winter redo, 水线): winter's rivers and lakes, darker and colder than the rest of the year. The palette's
// colours (palettes.js) stay the base; winter draws them toward a cold slate, by `k` at most and by more as the snow
// deepens (snow-cover.js SNOW_AMOUNT; `least` of that already in early December, when the rivers run cold before the
// snow lies). Ours (编): Tiny Glade's winter freezes its water outright (niigata-art-lab-seasons study-water/rules.json
// 「冬冰」), which Niigata's rivers and plain lagoons do not; so there is no measured colour to take. ?waterwinter=0 (or
// ?snowlook=0): as before. dark: the lightness kept; sat: the colour kept; hue: the cold slate's hue (0..1, .56 a grey blue).
// 12-10 (real-page shots, shot-live.sh): k .7 / dark .74 left the river only ~7% darker against the snow; now .8 / .6.
const waterAsk = new URLSearchParams(globalThis.location?.search || '').get('waterwinter');
export const WATER_WINTER = { on: waterAsk !== '0' && SNOW_LOOK.on, k: .8, least: .55, dark: .6, sat: .5, hue: .56 };
const WATER_BASE = {}, WINTER_KEYS = ['uLakeDeep', 'uLakeShallow', 'uRiverDeep', 'uRiverShallow'], hsl = {}, cold = new THREE.Color();
// the scheme's water colours (seasons.js setPalette), kept as the base the season works from
export function setWaterPalette(hexes) { for (const [k, hex] of Object.entries(hexes)) { TYPE_UNIFORMS[k].value.setHex(hex); WATER_BASE[k] = TYPE_UNIFORMS[k].value.clone(); } }
// weights: the season's mixture now, spring, summer, autumn, winter (seasons.js, with the sea and the rivers' own colours)
const riverTone = new THREE.Color(), RIVER_TONES = [...GREENS.water, [1, 1, 1]], toneNow = [1, 1, 1];
const LOOK_TONES = [...GREENS.water, [1, 1, 1]], lookTone = [1, 1, 1];
export function waterSeason(weights) {
  // (重做水, water-look.js) the season's water relative to summer's
  if (WATER_LOOK.on) setWaterTone(seasonRow(LOOK_TONES, weights, lookTone).map((v, i) => v / GREENS.water[1][i]));
  if (!WATER_WINTER.on && !GREENS.on) return;
  const W = WATER_WINTER, winter = weights[3], k = W.on ? winter * W.k * (W.least + (1 - W.least) * SNOW_AMOUNT) : 0;
  // (summer line 12-11, greens.js) outside winter the rivers and lakes a step darker and bluer, each season by its own
  // tone (12-15: spring's, summer's and autumn's were one); winter's share of the mixture is no tone, as before
  if (GREENS.on) riverTone.setRGB(...seasonRow(RIVER_TONES, weights, toneNow));
  for (const key of WINTER_KEYS) { const base = WATER_BASE[key]; if (!base) continue;
    base.getHSL(hsl); cold.setHSL(W.hue, hsl.s * W.sat, hsl.l * W.dark); TYPE_UNIFORMS[key].value.copy(base);
    if (GREENS.on) TYPE_UNIFORMS[key].value.multiply(riverTone);
    TYPE_UNIFORMS[key].value.lerp(cold, k); }
}
// a lake high in the mountains lies under snow in deep winter (map-surface-nodes.js groundWaterLight): from `high[0]` to
// `high[1]` above the land's top (map height: Yuzawa's valley, ~350 m, stands at about .8, Okutadami at 2.4), never the
// plain's lagoons; as the snow deepens (amount from `amount[0]` to `amount[1]`: they freeze after the snow has come); a
// ring `ring` map units wide of grey ice at the shore (编: Tiny Glade's 「冬冰」 lays its snow just over the ice, so ice shows only where the snow thins).
export { FROZEN_LAKE }; // (in snow-cover.js: the ground's shader reads it, and must not load this file — it loads the scene)
// every uniform the water GLSL reads
export const waterUniforms = () => ({ ...TYPE_UNIFORMS, ...SEA_COLOURS, ...LAKE_UNIFORMS, uWaterT: WATER_T, uSeaWaveBands:SEA_WAVE_BANDS, uMelt: MELT, uRiverRun: MELT_RUN, uSeaWind: SEA_WIND, uSeaWindDir: SEA_WIND_DIR, uSeaZoom: SEA_ZOOM, ...WATER_LIGHT, ...WATER_LOOK_UNIFORMS });
// GLSL shared by every water surface. shadeWater's type: 0 sea, 1 lake (and pools), 2 river
export const WATER_GLSL = `
uniform float uWaterT, uMelt, uRiverRun, uSeaWaveBands;
float wHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float wNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( wHash( i ), wHash( i + vec2( 1, 0 ) ), f.x ), mix( wHash( i + vec2( 0, 1 ) ), wHash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
uniform vec3 uSeaDeep, uSeaShallow, uLakeDeep, uLakeShallow, uRiverDeep, uRiverShallow;
float waterPixelSize;
vec2 waterDx, waterDy;
float waterExposure=1.;
// Smooth random field and its analytic gradient, rather than a tiled normal-map image.
vec3 waterField(vec2 p) {
  vec2 i=floor(p), f=fract(p), u=f*f*f*(f*(f*6.-15.)+10.);
  vec2 du=30.*f*f*(f*(f-2.)+1.);
  float a=wHash(i), b=wHash(i+vec2(1.,0.)), c=wHash(i+vec2(0.,1.)), d=wHash(i+vec2(1.));
  float crossTerm=a-b-c+d;
  return vec3(a+(b-a)*u.x+(c-a)*u.y+crossTerm*u.x*u.y,
    du.x*((b-a)+crossTerm*u.y),du.y*((c-a)+crossTerm*u.x));
}
${SEA_SHARED_GLSL}${SEA_SURFACE_GLSL}${LAKE_SURFACE_GLSL}${RIVER_SURFACE_GLSL}${WATER_LIGHT_GLSL}
// each kind its own body colour and marks, then the light: the sea shows the sky half as much as a calm lake
vec3 shadeWater(vec3 position,vec3 slope,vec3 body,float type) {
  if(type<.5) return waterLit(position,slope,shadeSea(position,slope,body),.5,260.);
  if(type<1.5) return waterLit(position,slope,shadeLake(position,slope,body),.85,700.);
  return waterLit(position,slope,shadeRiver(position,slope,body),.6,320.);
}
`;

// The sea field, baked once at start so the sea's shader reads one texel instead of working these out per pixel
// (user 11-06: watch the cost). Over the whole region the camera can see, ~560 m a pixel, filtered:
//   R  how far from land (map units); beyond the box the sea counts as open sea
//   G  how exposed to the wind (land upwind, to the north-west, shelters it): 0.2 sheltered … 1 open
//   B  how far the colour bands are pushed out or in here (smooth noise), so they are not copies of the coastline
//   A  broad light and dark patches on the water, a few km across
const FIELD_BOX = [-82, -72, 98, 78], FIELD_PX = 5; // x0, z0, x1, z1 (map units), pixels a unit
export const SEA_FIELD = { tex: null, grid: new THREE.Vector4() };
// smooth value noise for the bake (any smooth noise will do: it is baked, nothing has to match it)
const nHash = (i, j) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); };
const smooth = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10);
  const a = nHash(i, j), b = nHash(i + 1, j), c = nHash(i, j + 1), d = nHash(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
function seaField(rings) {
  const [x0, z0, x1, z1] = FIELD_BOX, W = Math.round((x1 - x0) * FIELD_PX), H = Math.round((z1 - z0) * FIELD_PX);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff';
  g.setTransform(FIELD_PX, 0, 0, FIELD_PX, -x0 * FIELD_PX, -z0 * FIELD_PX);
  rings.forEach(r => { g.beginPath(); r.forEach(([lon, lat], i) => { const [x, z] = P(lon, lat); i ? g.lineTo(x, z) : g.moveTo(x, z); }); g.closePath(); g.fill(); });
  const px = g.getImageData(0, 0, W, H).data, land = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) land[i] = px[i * 4] > 127 ? 1 : 0;
  const dist = signedDistance(land, W, H, FIELD_PX); // map units, + out to sea
  for (let i = 0; i < W * H; i++) dist[i] = Math.max(0, dist[i]);
  const at = (x, y) => { x = Math.min(W - 1, Math.max(0, Math.round(x))); y = Math.min(H - 1, Math.max(0, Math.round(y))); return dist[y * W + x]; };
  const out = new Uint16Array(W * H * 4), hf = THREE.DataUtils.toHalfFloat;
  const wx = -SEA_WIND_DIR.value.x * FIELD_PX, wz = -SEA_WIND_DIR.value.y * FIELD_PX; // a map unit upwind, in pixels (the map's wind, season-blend.js)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, mx = x0 + (x + .5) / FIELD_PX, mz = z0 + (y + .5) / FIELD_PX;
    let shelter = 0;
    for (let k = 1; k <= 6; k++) { const reach = k * .7, d = at(x + wx * reach, y + wz * reach), l = 1 - Math.min(1, d / .5); shelter = Math.max(shelter, l * l * (3 - 2 * l) * Math.exp(-reach * .22)); }
    const rx = .8 * mx - .6 * mz, rz = .6 * mx + .8 * mz, qx = .6 * mx + .8 * mz, qz = -.8 * mx + .6 * mz;
    const n1 = smooth(rx * .045 + 3, rz * .045 + 1), n2 = smooth(qx * .16 + 9, qz * .16 + 4), n3 = smooth(rz * .11 + 1, rx * .11 + 7);
    const e = Math.max(0, dist[i] - .35), grow = Math.min(1, Math.max(0, (e - .4) / 1.6));
    out[i * 4] = hf(dist[i]); out[i * 4 + 1] = hf(.2 + .8 * (1 - shelter));
    out[i * 4 + 2] = hf(e * (n1 - .5) * .6 + (n2 - .5) * .4 * grow * grow * (3 - 2 * grow)); out[i * 4 + 3] = hf(n3);
  }
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.colorSpace = THREE.NoColorSpace; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  SEA_FIELD.tex = tex; SEA_FIELD.grid.set(x0, z0, x1 - x0, z1 - z0);
}
// Beyond the square the map began as, the sea still knows how far the land is: a coarse distance to Japan's coast over
// the whole board (tabletop.js fills it in the model art; until then, and in the classic art, it says "open sea").
export const JAPAN_SEA = { tex: texture(new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat)), grid: { value: new THREE.Vector4(0, 0, 1, 1) }, reach: 20 };
JAPAN_SEA.tex.value.needsUpdate = true;
export const SEA_FIELD_GLSL = `uniform sampler2D uSeaField, uJapanSea; uniform vec4 uSeaGrid, uJapanGrid; float seaInBox = 1.;
vec4 seaFieldAt(vec2 p) { vec2 uv = (p - uSeaGrid.xy) / uSeaGrid.zw;
  // (the field covers only the square the map began as; past it the sea goes on in Japan's own coarser field. In the
  // miniature art, the light scene too, the shallows ease out over the square's last few percent into it: a hard cut
  // left a straight seam where two sets of colour bands met, user 11-26)
  float inBox = ${typeof ART !== 'undefined' && ART.mini ? 'smoothstep(0., .07, uv.x) * smoothstep(0., .07, 1. - uv.x) * smoothstep(0., .07, uv.y) * smoothstep(0., .07, 1. - uv.y)' : 'step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.)'};
  seaInBox = inBox;
  float jd = texture2D(uJapanSea, clamp((p - uJapanGrid.xy) / uJapanGrid.zw, 0., 1.)).r;
  vec4 open = vec4(jd > .995 ? 40. : jd * ${JAPAN_SEA.reach.toFixed(1)}, 1., 0., .5);
  return mix(open, texture2D(uSeaField, clamp(uv, 0., 1.)), inBox); }
`;
function header(sh) {
  Object.assign(sh.uniforms,waterUniforms());
  sh.vertexShader='varying vec3 vWater;\n'+sh.vertexShader
    .replace('#include <fog_vertex>','#include <fog_vertex>\n vWater=(modelMatrix*vec4(transformed,1.)).xyz;');
  sh.fragmentShader='varying vec3 vWater;\n'+WATER_GLSL+'\n'+sh.fragmentShader.replace('void main() {', 'void main() {\n waterDx=dFdx(vWater.xz); waterDy=dFdy(vWater.xz); waterPixelSize=length(abs(waterDx)+abs(waterDy));');
}
// the sea (user 11-06, the water redone): its colour from how far it is from land — pale turquoise shallows, the
// bright blue of the shelf, deep blue offshore (as on the coastline references) — then, at the coast, the crisp
// shore field's beaches, surf, river mouths and rocks (shore.js). Whitecaps in water-sea.js.
// What is drawn depends on how far the camera is (uSeaZoom, the camera's distance; a uniform, so the branches cost
// nothing): from afar only the colours and a surf line; the beach breakers, river mouths and rocks from 45 in; the
// whitecaps from 110 in. A plain material: the sea's own shading replaces the lighting, so none is worked out.
// Drawn after the land (renderOrder), so the sea hidden under the land is never shaded.
export function seaWater(mat,rings) {
  seaField(rings);
  if (mat.isNodeMaterial) {
    mat.colorNode = seaSurfaceNode({ ...waterUniforms(), ...shoreUniforms(), uSeaField: { value: SEA_FIELD.tex }, uSeaGrid: { value: SEA_FIELD.grid } }, FOOT, ART.mini ? JAPAN_SEA : null);
    return;
  }
  mat.onBeforeCompile=sh=>{
    header(sh);sh.uniforms.uSeaField={value:SEA_FIELD.tex};sh.uniforms.uSeaGrid={value:SEA_FIELD.grid};sh.uniforms.uJapanSea=JAPAN_SEA.tex;sh.uniforms.uJapanGrid=JAPAN_SEA.grid;Object.assign(sh.uniforms,shoreUniforms());
    Object.assign(sh.uniforms,riverUniforms());
    sh.fragmentShader=SEA_FIELD_GLSL+cityCoastGLSL(P)+'\n'+SHORE_GLSL+'\n'+WATER100_GLSL+'\n'+sh.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
      vec2 p=vWater.xz;
      vec4 sf=seaFieldAt(p);
      seaFar=sf.x; waterExposure=sf.y; seaTone=sf.w;
      float near=(1.-smoothstep(.8,1.1,seaFar))*seaInBox;            // the crisp shore field matters only near the coast, and exists only in the square
      vec3 s=near>0.?shoreAt(p):vec3(1.,0.,0.); float k=s.z*near;
      float apron=k>0.?apronAt(p):0., city=k>0.?cityCoastAt(p):0.;      // (city: Niigata's corrected harbour coast, city-coast.js)
      float fine=k>0.?waterEdge(s.x,apron)+.325*city*(1.-smoothstep(.005,.02,apron)):0.; // from the water's edge, crisp (shore strip)
      float e=mix(seaFar-${FOOT.toFixed(2)},fine,k);                   // from the water's edge, everywhere
      seaEdge=e;
      diffuseColor.rgb=seaRamp(e,sf.z);
      // a river running out across the beach into the sea (water-map.js; user 11-07): its water, and no surf over it
      float riverOut=0.; if(e<1.){ float rsd=water100(p).x; riverOut=(1.-smoothstep(-.3,.3,rsd))*(1.-smoothstep(.3,.9,e)); }
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(uRiverDeep,uSeaNear,smoothstep(.0,.6,e)),riverOut);
      if(e<.5){ float wob=(wNoise(p*9.+vec2(uWaterT*.05,0.))-.5)*.024; // a gentle, irregular wander (a regular sine read as teeth)
        // beyond the crisp field (the coasts outside Niigata, and every coast from afar): a plain surf line
        float plain=uSeaZoom>45.?1.:1.-k;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.98,1.),plain*(1.-smoothstep(.03,.08,e+wob))*smoothstep(-.05,.0,e)*.8*(1.-riverOut));
        if(k>0.&&uSeaZoom<=45.){ float d=fine;
        // every beach: a few lines of breakers rolling in (refs), more and whiter when the wind is up (winter)
        float bap=apronAt(p)*k;
        if(bap>0.){ float ph=d/.075+uWaterT*.28+(wNoise(p*9.)-.5)*.6, f=fract(ph);
          float crest=smoothstep(.87,.97,f)*smoothstep(.35,.6,wNoise(p*30.+floor(ph)*7.));
          float reach=.12+.14*uSeaWind, zone=smoothstep(.0,.025,d)*(1.-smoothstep(reach,reach+.08,d));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.97,.99,1.),crest*zone*bap*(.5+.5*uSeaWind)); }
        float show=showAt(p)*s.y*k; // the showcase beach (shore.js): clear water, breakers rolling in
        if(show>0.){ vec4 ss=showSea(p,d,uShoreT,waterPixelSize); diffuseColor.rgb=mix(diffuseColor.rgb,ss.rgb,show*smoothstep(-.02,.0,d)); }
        // river mouths (shore.js mouthAt): muddy water fanning out, the surf line open across the channel, foam where they meet
        vec3 mo=mouthAt(p,uWaterT); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.6,.5),mo.x*.42*k);
        float surf=(1.-smoothstep(.05,.075,d+wob))*(1.-mo.x)*(1.-show*.7)*mix(1.,smoothstep(-.025,.005,d+wob),city);
        float line2=(1.-smoothstep(.014,.026,abs(d-.15-wob*1.5)))*smoothstep(.3,.7,wNoise(p*7.+vec2(0.,uWaterT*.08)))*s.y;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.98,.99,1.),k*clamp(surf+line2*.45*(1.-mo.x)+mo.y*.8,0.,1.)*(1.-riverOut*.85));
        // rocky shores: the wave-cut platform and the surf bursting on it (shore.js rockSea)
        vec4 rs=rockSea(p,d,1.-smoothstep(.3,.6,s.y),uWaterT); diffuseColor.rgb=mix(diffuseColor.rgb,rs.rgb,rs.a*k); } }
      // from afar a flat, clear colour with drifting strokes (user 11-07: cartoon far, real near); the waves and the
      // light on them come in as the camera comes close
      diffuseColor.rgb=shadeSea(vWater,vec3(0.),diffuseColor.rgb);
      float nearSea=1.-smoothstep(14.,30.,uSeaZoom);
      if(nearSea>0.) diffuseColor.rgb=mix(diffuseColor.rgb,waterLit(vWater,seaSlope(p)*.25,diffuseColor.rgb,.5,260.),nearSea); // a gentle swell only nudges the light
      diffuseColor.rgb*=uDayLight; // the time of day (daytime.js): the sea lights itself, so it takes the day's light here
      diffuseColor.rgb+=skyPath(vWater,vec3(0.)); // the sun's or moon's path on the water
      // the far side of Honshu (the Pacific) lies under mist, like the land beyond the border (user 11-06)
      #ifdef USE_FOG
      { float farSea=smoothstep(${FAR_SEA[0].toFixed(2)},${FAR_SEA[1].toFixed(2)},p.x+(wNoise(p*.35)-.5)*2.5);
        diffuseColor.rgb=mix(diffuseColor.rgb,fogColor,farSea*${typeof ART !== 'undefined' && ART.mini ? '0.' : '.88'}); } // (the miniature art, the light scene too: no mist, the Pacific is the same sea)
      #endif`);
  };
  mat.customProgramCacheKey=()=>'illustrated-sea-v3';mat.needsUpdate=true;
}
// the place models' water: 'lake' (raised ponds), 'pool' (lake water, river colour), 'river', 'sea' (coves)
export function inlandWater(mat,type='lake') {
  const ocean=type==='sea', running=type==='river', clearPool=type==='pool';
  const colour=ocean?'mix(uSeaDeep,uSeaShallow,.30)':running||clearPool?'uRiverDeep':'uLakeDeep';
  const kind=ocean?'0.':running?'2.':'1.';
  mat.roughness=ocean?.22:running?.24:.16;
  mat.onBeforeCompile=sh=>{
    header(sh);
    inlandWaterNodes(sh,type);
    if(ocean)sh.fragmentShader=sh.fragmentShader.replace('waterPixelSize=length(abs(waterDx)+abs(waterDy));','waterPixelSize=length(abs(waterDx)+abs(waterDy)); waterExposure=.25;');
    // a model's river flows along its local Z axis, turned with the model
    if(running){
      sh.vertexShader='varying vec2 vModelFlow,vModelDir;\n'+sh.vertexShader.replace('vWater=(modelMatrix*vec4(transformed,1.)).xyz;','vWater=(modelMatrix*vec4(transformed,1.)).xyz; vModelFlow=transformed.zx; vModelDir=(modelMatrix*vec4(0.,0.,1.,0.)).xz;');
      sh.fragmentShader='varying vec2 vModelFlow,vModelDir;\n'+sh.fragmentShader;
    }
    const slope=running?'riverSlope(vWater,vModelFlow,normalize(vModelDir))':ocean?'seaSlope(vWater.xz)':'lakeSlope(vWater.xz)';
    sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      diffuseColor.rgb=${colour};`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec3 surfaceSlope=${slope};
      normal=normalize(normal+(viewMatrix*vec4(surfaceSlope,0.)).xyz);`)
      .replace('#include <opaque_fragment>',`outgoingLight=shadeWater(vWater,surfaceSlope,diffuseColor.rgb,${kind})*uDayLight+skyPath(vWater,surfaceSlope);
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey=()=>`water-${type}`;mat.needsUpdate=true;return mat;
}
