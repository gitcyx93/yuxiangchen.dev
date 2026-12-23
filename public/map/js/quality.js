// The scene profile controls what gets built, independently of optional rendering effects.
import './software-gpu.js';
import { ART } from './art.js';
import { applyPerfQuality, loadPerfQuality, readPerfPreset, rememberAutoTier, validQualityMode } from './perf-switches.js';
import { graphicsBuildOverrides, graphicsOverride } from './graphics-options.js';
export { QUALITY_OPTIONS } from './perf-switches.js';
const KEY = 'nm-quality', MODE = 'nm-scene-profile', NAMES = ['sharp', 'shadows', 'terrain'];
const query = new URLSearchParams(globalThis.location?.search), asked = query.get('quality');
const TIERS = ['ultra','high','medium','low'];
export const QUALITY_PRESETS = Object.freeze({
  ultra: Object.freeze({renderScale:1,dprCap:2,mirrorScale:1,skyDirs:8,skySteps:4,shadowRadius:1,shadowTaps:16,shadowSearch:12,
    forestLevels:Object.freeze([0,1,2]),riceLayers:16,treeTrunk:5,treeCone:6,treeEgg:1,treeBroad:'dodecahedron',treeCrownFaces:20,shadowSize:4096}),
  high: Object.freeze({renderScale:1,mirrorScale:1,skyDirs:8,skySteps:4,shadowRadius:1,shadowTaps:16,shadowSearch:12,
    forestLevels:Object.freeze([0,1,2]),riceLayers:16,treeTrunk:5,treeCone:6,treeEgg:1,treeBroad:'dodecahedron',treeCrownFaces:20,shadowSize:4096}),
  medium: Object.freeze({renderScale:1,mirrorScale:.5,skyDirs:6,skySteps:3,shadowRadius:.9,shadowTaps:10,shadowSearch:8,
    forestLevels:Object.freeze([0,2]),riceLayers:8,treeTrunk:4,treeCone:5,treeEgg:0,treeBroad:'dodecahedron',treeCrownFaces:8,shadowSize:2048}),
  low: Object.freeze({renderScale:1,mirrorScale:0,aaSamples:0,dof:0,bloom:0,skyDirs:4,skySteps:2,shadowRadius:.75,shadowTaps:5,shadowSearch:4,
    forestLevels:Object.freeze([1]),riceLayers:4,treeTrunk:3,treeCone:4,treeEgg:0,treeBroad:'icosahedron',treeCrownFaces:8,shadowSize:1024}),
});
const reference = !!globalThis.NIIGATA_SCENE_RECIPE || query.has('clean');
const tool = reference || ['review','dev','perf','bakeForest','bakeTerrain','bakeFields'].some(k => query.has(k));
let profile, saved = {};
try { profile = localStorage.getItem(MODE); saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* defaults work without storage */ }
const {preference,remembered}=loadPerfQuality(), explicit=readPerfPreset(query);
export const QUALITY_MODE = explicit ?? (tool || asked==='high' ? 'high' : validQualityMode(preference) ? preference : 'auto');
export const AUTO_QUALITY = !tool && QUALITY_MODE==='auto';
const liteAsked = asked==='lite' || asked==='low' || asked==='software';
// The software tier. A rasteriser on the CPU (software-gpu.js names it) runs the light scene's shaders at a frame or
// two a second however few pixels it is given, so there the light scene is also drawn simplified (software-scene.js),
// at half the window's size, with no calibration (its result, never remembered, would hold a later graphics card on
// "low"). It applies itself only where nothing was chosen: automatic quality, the light scene, no tool page, no preset.
// ?quality=software asks for it on any machine; ?software=off never. Not a preset: it is not in the panel's list.
export const SOFTWARE_GRAPHICS = !tool && !explicit && !ART.model && asked!=='high' && asked!=='full' && query.get('software')!=='off' &&
  (asked==='software' || (AUTO_QUALITY && !!globalThis.NIIGATA_SOFTWARE_GPU && (liteAsked || profile!=='full')));
// renderScale × the dynamic resolution's floor is the fewest pixels it draws: .35 of the window's width, 448 × 280 in a
// 1280 × 800 window. Measured on SwiftShader with four cores, the simplified scene is dragged at 13 to 16 frames a
// second at 640 × 400 and costs 45 ms a frame at the floor; what is left is triangles, not pixels. fps: what the
// dynamic resolution holds; idleAfter / idleFps: with nothing moving, it draws this rarely (main.js).
export const SOFTWARE_TIER = Object.freeze({renderScale:.5,dynamicMin:.7,fps:12,idleAfter:1500,idleFps:2});
const screenPixels = globalThis.innerWidth * globalThis.innerHeight * Math.min(2, globalThis.devicePixelRatio) ** 2;
const largeScreen = screenPixels >= 3840 * 2160;
// On a 4K or larger view automatic quality never goes under `high`, however busy the machine was when it was timed
// (user 12-23). What is remembered stays as measured, so a smaller window still gets it; what was remembered before
// this rule is raised as it is read. A software rasteriser is not raised: it is remembered under its own name, since
// on some machines only the renderer, long after this point, can tell what it is.
const SOFTWARE_RESULT = 'software';
const floorAuto = (tier, software = !!globalThis.NIIGATA_SOFTWARE_GPU) =>
  AUTO_QUALITY && largeScreen && !software && (tier==='low' || tier==='medium') ? 'high' : tier;
const measured = remembered===SOFTWARE_RESULT ? 'low' : TIERS.includes(remembered) ? floorAuto(remembered) : null;
export const QUALITY_BUILD_TIER = SOFTWARE_GRAPHICS ? 'low' : QUALITY_MODE!=='auto' ? QUALITY_MODE : AUTO_QUALITY&&measured || 'high';
// Choose the pipeline at startup. A 4K or larger model view keeps its native pixels;
// a preset with AA off or a manual choice still wins.
const defaultAA = ART.model && largeScreen ? 'fxaa' : 4;
const defaults={shadowDistance:1,occlusion:.5,dof:1,bloom:1,vegetationDensity:1,vegetationLod:1,viewDistance:1,aaSamples:defaultAA,fpsCap:0,dprCap:0};
// Opt-in only: this experiment trades tree detail, shadows and MSAA for
// speed. Pick it before building the pipelines; never infer it from size alone.
export const LARGE_AUTO_MAP = query.get('largeMapLite') === '1' && AUTO_QUALITY && ART.model && !SOFTWARE_GRAPHICS &&
  screenPixels >= 10_000_000;
const largeDefaults = LARGE_AUTO_MAP ? { aaSamples: 0, shadowSize: 1024, vegetationLod: .6 } : {};
const custom={...largeDefaults,...graphicsBuildOverrides()},base=QUALITY_PRESETS[QUALITY_BUILD_TIER];
// (8192 is a choice in the panel, not the default on large screens: at 5K, 12-23, thin and contact shadows came out a
// little crisper, but the 16 taps' steps showed more in the wide soft edges, for about 400 MB. It filters as `high` does.)
const shadow=Object.values(QUALITY_PRESETS).find(tier=>tier.shadowSize===Math.min(4096,custom.shadowSize))??base;
const requestedAA=custom.aaSamples??base.aaSamples??defaults.aaSamples;
export const QUALITY_BUILD=Object.freeze({...defaults,...base,...custom,aaSamples:requestedAA===4?4:0,shadowRadius:shadow.shadowRadius,
  shadowTaps:shadow.shadowTaps,shadowSearch:shadow.shadowSearch});
// Each view supplies its unscaled far plane; never multiply camera.far twice.
export const mapViewFar=baseFar=>baseFar*QUALITY_BUILD.viewDistance;
let liveTier=QUALITY_BUILD_TIER;
export const liveQuality = () => QUALITY_PRESETS[liveTier];
export const liveRenderScale=()=>graphicsOverride('renderScale')??(SOFTWARE_GRAPHICS?SOFTWARE_TIER.renderScale:liveQuality().renderScale);
const detailLevel=()=>({low:0,medium:1,high:2,ultra:2})[liveTier];
export const liveWaterQuality=()=>graphicsOverride('waterQuality')??detailLevel();
export const liveTrafficDensity=()=>graphicsOverride('trafficDensity')??[.35,.65,1][detailLevel()];
export const liveMirrorScale=()=>graphicsOverride('mirrorScale')??[0,.5,1][liveWaterQuality()];
export const liveFrameCap=()=>graphicsOverride('fpsCap')??0;
export const liveDprCap=()=>graphicsOverride('dprCap')??(SOFTWARE_GRAPHICS||LARGE_AUTO_MAP?1:liveQuality().dprCap??0);
// The picture keeps the screen's pixels (user 12-13); giving up pixels for the frame rate (dynamic-resolution.js) is
// switched on in the graphics panel. Only the software tier does it unasked.
export const liveDynamicRes=()=>graphicsOverride('dynamicRes')??(SOFTWARE_GRAPHICS?SOFTWARE_TIER.fps:0);
export const liveOcclusion=()=>graphicsOverride('occlusion')??QUALITY_BUILD.occlusion;
export const liveShadowDistance=()=>graphicsOverride('shadowDistance')??QUALITY_BUILD.shadowDistance;
export const liveAA=()=>graphicsOverride('aaSamples')??requestedAA;
// The lite scene draws straight to the window with no picture pass: no FXAA there, and MSAA only when asked for.
export const LITE_MSAA=custom.aaSamples===4;
export const liveDof=()=>graphicsOverride('dof')??liveQuality().dof??1;
export const liveBloom=()=>graphicsOverride('bloom')??liveQuality().bloom??1;
export const qualityReport = () => ({mode:QUALITY_MODE,liveTier,buildTier:QUALITY_BUILD_TIER,software:SOFTWARE_GRAPHICS,...QUALITY_BUILD,
  renderScale:liveRenderScale(),mirrorScale:liveMirrorScale(),fpsCap:liveFrameCap(),dprCap:liveDprCap(),dynamicRes:liveDynamicRes(),occlusion:liveOcclusion(),shadowDistance:liveShadowDistance(),aaSamples:LITE?(LITE_MSAA?4:0):liveAA(),dof:liveDof(),bloom:liveBloom(),waterQuality:liveWaterQuality(),trafficDensity:liveTrafficDensity(),autoCalibrating:automaticQualityPending()});
// (the model art needs the whole scene and its shadows: art.js)
export const LITE = !ART.model && (liteAsked || (!tool && asked !== 'high' && asked !== 'full' && !explicit && profile !== 'full'));
export const QUALITY = Object.freeze(Object.fromEntries(NAMES.map(name => [name, !LITE && (name==='shadows'&&custom.shadowSize!==undefined?custom.shadowSize>0:
  reference || asked === 'high' || saved[name] === true || (ART.model && name === 'shadows'))])));
export const QUALITY_NAMES = NAMES;
export const setQualityPreset=applyPerfQuality;

// Observe one continuous startup window, not idle/background or cap delays.
export function makeQualityPace() {
  let settled=false,last=null,ms=0,samples=[],crawl=0;
  const reset=()=>{last=null;ms=0;samples=[];};
  return { sample(now,paused=false,gpu='unknown',cap=0){
    if(settled)return null;
    if(paused||!Number.isFinite(now)){reset();crawl=0;return null;}
    const gap=last===null?0:now-last;last=now;
    // One long gap is a stall (a build, a tab switch). Four in a row are the pace itself: a machine that draws a few
    // frames a second never produced a shorter gap, stayed "calibrating" for good and kept the high tier.
    if(gap>250&&gap<=5000){reset();last=now;if(++crawl<4)return null;settled=true;return 'low';}
    if(gap>0)crawl=0;
    if(!(gap>0&&gap<=250)){reset();last=now;return null;}
    ms+=gap;samples.push(gap);
    if(ms<3000||samples.length<20)return null;
    settled=true;samples.sort((a,b)=>a-b);
    const elapsed=samples[Math.floor(samples.length*.65)],pace=cap?Math.max(0,elapsed-1000/cap)+16.7:elapsed;
    if(gpu==='software'||pace>35)return 'low';
    if(pace>23)return 'medium';
    if(pace<18&&gpu==='discrete'&&!cap)return 'ultra';
    return 'high';
  }};
}
let autoPending=AUTO_QUALITY&&!SOFTWARE_GRAPHICS&&!measured;
const pace=makeQualityPace();
export const automaticQualityPending=()=>autoPending;
export function advanceAutomaticQuality(now,paused,gpu) {
  if(!autoPending)return false;
  const next=pace.sample(now,paused,gpu,liveFrameCap());
  if(!next)return false;
  const software=gpu==='software';
  autoPending=false;liveTier=floorAuto(next,software);rememberAutoTier(software?SOFTWARE_RESULT:next);
  return true;
}
export function graphicsGPUHint(renderer){
  const info=renderer.backend?.device?.adapterInfo??renderer.backend?.adapter?.info;
  // (WebGL has no adapter to ask: software-gpu.js read the renderer's name before the map started)
  if(info?.isFallbackAdapter||/swiftshader|llvmpipe|software/i.test(`${info?.device} ${info?.description} ${info?.architecture}`)||(!info&&globalThis.NIIGATA_SOFTWARE_GPU))return 'software';
  if(/nvidia|radeon rx|geforce/i.test(`${info?.vendor} ${info?.description}`))return 'discrete';
  return 'unknown';
}
export function setSceneProfile(full) {
  const url = new URL(location.href);
  // Explicit model-art URLs otherwise override the persisted lite profile on reload.
  if (!full) url.searchParams.delete('art');
  url.searchParams.delete('preset');
  try { localStorage.setItem(MODE, full ? 'full' : 'lite'); url.searchParams.delete('quality'); }
  catch { url.searchParams.set('quality', full ? 'full' : 'lite'); }
  if (url.href === location.href) location.reload(); else location.replace(url.href);
}
export function setQuality(name, on) {
  if (LITE || !NAMES.includes(name)) return;
  try { localStorage.setItem(KEY, JSON.stringify({ ...QUALITY, [name]: !!on })); } catch { return; }
  if (asked === 'high') setSceneProfile(true); else location.reload();
}
