// Entry point: load the content, build the scene, wire everything up, run the frame loop.
import * as THREE from 'three';
import { renderer, scene, camera, controls, updateShadow, invalidateShadows, markMovingCaster, updateHaze, updateMapLens, resize, adaptResolution, updateMotionResolution, holdResolutionPace, LIVE_PACING, HOME_TGT, SURF, P, C0, K, KX, lonOf, latOf, sun } from './scene.js';
import { loadData, loadLaterData, SPOTS, D } from './data.js';
import { S, $ } from './state.js';
import { buildWorldBase, buildWorldRoutes, animateWorld, riverLines, nearRiver, nearRail, nearSpot, inPref, isUnderRidge, nearModel } from './world.js';
import { buildDetails, updateDetails, cleared, CLEAR } from './details.js';
import { plantShorePines } from './shore.js';
import { buildSpotModels, animateSpots, swans } from './spotmodels.js';
import { buildGround, paintSettled } from './ground.js';
import { loadLiteRelief, updateLiteReliefBlend } from './ground-detail.js';
import { fetchResource, resourceFailure } from './resource-loader.js';
import { initAreas, updateAreas } from './areas.js';
import { SHRINK, CITY_DISTANCE } from './fade.js';
import { houseScale, houseTypify, treeTypify } from './scale-law.js';
import { buildTownMass, updateTownMass } from './town-mass.js';
import { buildTabletop, updateTabletop } from './tabletop.js';
import { TREE_FORM_UNIFORMS } from './tree-lod.js';
import { MOTION, motionFrame, movingNow } from './motion-law.js';
import { prepareCity, cityReport, cityHouses } from './city.js';
import { HOUSES_DRAWN, updateMidHouses } from './houses.js';
import { buildCityDetails } from './city-details.js';
import { CITY_VIEW, CITY_VIEW_ENABLED, CITY_VIEW_UNIFORMS, updateCityView } from './city-view.js';
import { CITY_LANDMARK, registerNiigataCity, updateNiigataCity, objectPose } from './city-landmark.js';
import { updateCityRegion } from './city-regions.js';
import { initCityViewReview } from './city-view-review.js';
import { seasonOfMonth, animateSeason, initPalette } from './seasons.js';
import { startIconWork, iconsAfterStart } from './icons.js';
import { QUALITY, LITE, qualityReport, liveFrameCap, automaticQualityPending, SOFTWARE_GRAPHICS, SOFTWARE_TIER } from './quality.js';
import { makeFrameCap } from './graphics-options.js';
import { updateClouds } from './cloud-cards.js';
import { buildBeyond, updateBeyond } from './beyond.js';
import { initCamera, updateCamera, flyTo } from './camera.js';
import { initCameraSystem, openingStartPose } from './camera-system.js';
import { applyCameraPose } from './camera.js';
import { nameLayer, layerNames, showLayer, shadowLayer, updateFarLayers, FAR, FAR_SHADOWS } from './far-layers.js';
import { loadStage, plainOpening, showPicture, holdPush, pushRate, releasePush, endLoading, connectOpening } from './loading.js';
import { mountCameraPanel } from './camera-panel.js';
import { initLabels, layoutLabels } from './labels.js';
import { initUI, renderUI, applyOpts } from './ui.js';
import { initPerfPanel } from './perf-panel.js';
import { perfBegin, perfEnd, perfStage, perfRenderBegin, initPerfTools, isPerformanceRecording } from './perf.js';
import { initPreviewTools } from './dev-preview.js';
import { updateLakeWakes } from './water-lake.js';
import { layMapFields as buildFields, updateFields, FIELD_HOOKS, loadFieldCache } from './fields.js';
import { loadLu100 } from './lu100.js';
import { loadWater100 } from './water-map.js';
import { loadKit } from './kit.js';
import { buildSettle } from './settle.js';
import { loadPartHouses } from './part-houses.js';
import { buildMountainPilot, updateMountainPilot, loadLiteWoods } from './mountain.js';
import { loadNatureModels } from './nature-models.js';
import { layNatureWater } from './nature-sights.js';
import { installNatureTrees } from './trees.js';
import { closeTreeStats, bindTreeViewFocus } from './near-trees.js';
import { mountTrees3dReview } from './trees3d-review.js';
import { buildTraffic, animateTraffic, trafficItems } from './traffic.js';
import { initDev } from './devtools.js';
import { wantsYahikoVisit } from './art-scene-state.js';
import { updateVillageProps, noteTrack } from './village-props.js';
import { buildSeasonThings, updateSeasonThings } from './season-things-layer.js';
import { buildWaterBanks } from './water-banks.js';
import { updateTransport } from './transport.js';
import { roadReport } from './roads.js';
import { initRoute, updateRoute } from './route.js';
import { chosenTrip, loadTrip, tripStart, initTripMode, updateTripMode, tripCamera } from './trip-mode.js';
import { initSharedView } from './share.js';
import { heightAtXZ, loadDem, loadDetail } from './relief.js';
import { loadTerrainDetail } from './terrain-detail.js';
import { loadFineSurface, surfaceCacheKey } from './fine-surface.js';
import { loadForestCache } from './forest-cache.js';
import { fetchStartupRasters, loadStartupRasters } from './startup-rasters.js';
import { bindRenderLifecycle, createIdlePace } from './render-lifecycle.js';
import { initSound, updateSound, SOUND } from './sound.js';
import { isOverview } from './render-policy.js';
import { updateDaytime, DAY, DAY_STATE, setHour } from './daytime.js';
import { mapPostReport, renderMap } from './night-grade.js';
import { softwareSceneBusy, softwareSceneReport } from './software-scene.js';
import { mountDaytimeReview } from './daytime-review.js';
import { updateSceneBuilds, flushSceneBuilds, sceneBuildReport } from './scene-builds.js';
import { houseNodeShareEnabled, installHouseNodeSharing } from './webgpu-house-node-sharing.js';
import { installMainColorStage } from './main-color-stage.js';
import { installMapAhead } from './map-ahead.js';
import { ART } from './art.js';

// Small User Timing markers distinguish module/network, geometry and shader startup costs.
performance.mark('niigata:modules');
bindTreeViewFocus(controls.target);
// Fetch the optional fixed rasters alongside the map/model data; stale or unavailable data uses the original code.
const rasterAbort = new AbortController();
const rasterRequest = fetchStartupRasters({ signal: rasterAbort.signal });
let startupRasters = null;
// These loaders only populate their own data. The land's own data comes first (the shore's trees with it); the houses and the forest are not
// part of the first picture, so they are fetched behind it and awaited only when their part of the map is built.
await loadStage('data');
// The mountains' fine folds are shading only and may arrive at any time: tool pictures wait for them, a visit
// fetches them once the map is in use, and only if that quality is switched on (quality.js).
const toolPicture = !!globalThis.NIIGATA_SCENE_RECIPE || new URLSearchParams(location.search).has('clean');
const surfaceReady = loadFineSurface();
const firstData = Promise.all([loadData(), loadLu100(), loadWater100(), loadDem(), loadDetail(), surfaceReady, loadNatureModels(), toolPicture ? loadTerrainDetail() : null]);
// Ordinary visits need not wait for a visual-only resource. Tool captures do.
const liteRelief = LITE && new URLSearchParams(location.search).get('literelief') !== '0'
  ? loadLiteRelief(path => fetchResource(path, { optional: true }), path => fetchResource(path, { type: 'buffer', optional: true }), P,
      async () => { await surfaceReady; return surfaceCacheKey(); }).catch(e => resourceFailure('data/relief-lite.png', e))
  : Promise.resolve();
// Start the roads, models and fields ahead of use. The forest streams are
// deferred to their own stage: their deadlines must not start while cold
// startup I/O, early software frames and the previous builders are in flight.
const laterData = loadLaterData(), laterKit = loadKit(), laterFields = LITE ? Promise.resolve() : loadFieldCache(),
  laterParts = LITE ? null : loadPartHouses(); // (the art lab's buildings: reports its own failure, the plain ones stand then)
for (const later of [laterKit, laterFields, laterData]) later.catch(() => {}); // reported where it is awaited
await firstData;
if (toolPicture) await liteRelief;
// a planned trip for guests (?trip=<id>, chosen in the settings panel, or window.NIIGATA_TRIP in a packaged preview; ?trip=none: the plain map): its language and season are set before anything is drawn (js/trip-mode.js)
const tripId = chosenTrip(location.search, globalThis.NIIGATA_TRIP), tripData = tripId ? await loadTrip(tripId) : null, tripSeason = tripStart(tripData);
// The optional cache may use the required download window, then only its bounded decode/wait budget.
try {
  startupRasters = await loadStartupRasters(rasterRequest, { rings: D.land.rings, box: D.land.box, P, C0, K, KX }, { signal: rasterAbort.signal });
} finally { rasterAbort.abort(); }
performance.mark(startupRasters ? 'niigata:rasters:hit' : 'niigata:rasters:fallback');
performance.mark('niigata:data');
// The scene is built in parts, with a painted frame between them (loading.js). The sea, the land and its painted
// ground come first: on a plain visit that picture takes over from the poster, from where the opening flight
// starts, and the roads, fields, trees and houses fade in over it as they are built.
const startSeason = globalThis.NIIGATA_SCENE_RECIPE?.season || tripSeason || seasonOfMonth(new Date().getMonth() + 1);
const earlyPicture = plainOpening();
const houseNodes = installHouseNodeSharing({ renderer, scene, camera, sun: sun.shadow, enabled: houseNodeShareEnabled(location.search),
  warmSun: new URLSearchParams(location.search).get('houseSunWarmup')!=='off' });
const mainWarmStats=installMainColorStage({renderer,scene,camera,enabled:houseNodeShareEnabled(location.search)&&
  new URLSearchParams(location.search).get('mainWarmup')!=='off'});
// Placement precedes the forest's courtyard trees and the ground's settlement paint. Meshes enter the shared
// view-priority queue, so landing the opening flight no longer triggers one large house build.
function buildHouses() { buildSettle(); paintSettled(HOUSES_DRAWN); buildCityDetails(cityHouses()); nameLayer(scene, 'houses'); }
// A still of what has been built so far. The frame loop does not run yet, so this sets only what a far view needs.
async function drawEarlyPicture() {
  if (!earlyPicture) return;
  const dist = camera.position.distanceTo(controls.target);
  CITY_DISTANCE.value = dist; SHRINK.value = houseScale(dist);
  CITY_VIEW_UNIFORMS.uHouseTypify.value = houseTypify(dist); TREE_FORM_UNIFORMS.uTreeTypify.value = treeTypify(dist);
  if (LITE) updateLiteReliefBlend(performance.now(), toolPicture || !performance.getEntriesByName('niigata:early-frame').length);
  updateDaytime(0); updateShadow(dist, { rebuilt: true }); updateHaze(dist); renderMap();
  if (!performance.getEntriesByName('niigata:early-frame').length) performance.mark('niigata:early-frame'); // tools/build-posters.cjs takes the poster here
  await showPicture(renderer.domElement);
}
await loadStage('terrain');
installNatureTrees();
layNatureWater();
buildWorldBase(startupRasters); buildBeyond();
buildGround();performance.mark('niigata:ground'); nameLayer(scene, 'terrain');
if (earlyPicture) { resize(); initPalette(startSeason); applyCameraPose(openingStartPose()); }
await drawEarlyPicture();
await loadStage('roads');
await laterData;
buildWorldRoutes();performance.mark('niigata:world'); nameLayer(scene, 'routes');
await drawEarlyPicture();
await loadStage('fields');
await laterKit;
buildSpotModels();performance.mark('niigata:models'); nameLayer(scene, 'places');
FIELD_HOOKS.edge = noteTrack;
await laterFields.catch(() => {}); if (!LITE) buildFields();performance.mark('niigata:fields'); nameLayer(scene, 'fields');
await drawEarlyPicture();
await loadStage('towns');
await laterParts;
// each part gets its name as it is built: far-layers.js leaves out the ones that cannot be seen from afar
if (!LITE) { buildDetails(); nameLayer(scene, 'details'); }
buildTraffic(); nameLayer(scene, 'traffic');
if (!LITE) { prepareCity(); buildHouses(); if (typeof buildSeasonThings === 'function') { buildSeasonThings(); nameLayer(scene, 'details'); } }
if (typeof buildTabletop === 'function') void buildTabletop(); // (the model art: the board, the table and the rest of Japan, tabletop.js)
if (typeof buildTownMass === 'function') buildTownMass(); // (the model art: towns keep a volume from afar, town-mass.js)
if (!LITE) { await loadForestCache(); buildMountainPilot(); nameLayer(scene, 'forest'); }
plantShorePines((x, z, r) => nearModel(x, z, r) || CLEAR.some(([a, b, c]) => Math.hypot(x - a, z - b) < c + r)); nameLayer(scene, 'pines'); performance.mark('niigata:details'); // pines after the models and landmarks
const waterBanks=LITE ? null : buildWaterBanks({
  THREE,scene,grid:D.landuse,project:P,riverLines,nearRiver,surface:SURF,
  eligible:(x,z,pad)=>inPref(lonOf(x),latOf(z))&&!nearRail(x,z)&&!nearSpot(x,z,pad)&&!isUnderRidge(x,z)&&heightAtXZ(x,z)<.005&&!cleared(x,z)
});
nameLayer(scene, 'banks'); performance.mark('niigata:banks');
export function updateSurfaceDetails(dt,dist,time){waterBanks?.update(dt,dist,S.season);}
const cityMarket = SPOTS.find(s => s.id === 'piabandai');
registerNiigataCity({
  station: trafficItems().stations.find(g => g.userData.stationName === '新潟'),
  market: cityMarket?.model,
  tokiMesse: trafficItems().marks.find(g => g.name === 'tokiMesse'),
  surfaceAt: (x, z) => SURF + heightAtXZ(x, z), enabled: CITY_VIEW_ENABLED
});
function updateCityLandmark(dt) {
  updateNiigataCity(camera, CITY_VIEW, { dt,
    expanded: S.current?.id === 'piabandai' || S.selectedPlaceId === 'spot:piabandai' || S.selectedPlaceId === 'station:新潟' });
  updateCityRegion(camera, { enabled: CITY_LANDMARK.active });
  const market = CITY_LANDMARK.active && objectPose('market');
  if (market && cityMarket) { cityMarket.top.copy(market.labelPosition); cityMarket.radius = market.radius; }
}
await drawEarlyPicture();
await loadStage('finish');
swans.traverse(o => { if (o.castShadow) markMovingCaster(o, { preserveVisible: true }); });
if (ART.model && !LITE && !SOFTWARE_GRAPHICS) installMapAhead(renderer,scene,camera,controls,sun);
initLabels(); initAreas(); initCamera(); initRoute();
const artScene = !LITE && wantsYahikoVisit(location.search) ? await import('./scene-switch.js') : null;
artScene?.openYahikoVisit();
const renderView = artScene?.renderView ?? renderMap;
addEventListener('resize', resize); resize();

// After the early picture the camera stays where that picture was taken; the stage goes on being pushed in
// (loading.js) until the flight takes over from what is on screen (renderFrame).
if (!earlyPicture) { camera.position.set(0, 190, 40); controls.target.copy(HOME_TGT); }
// Restore the actual view and appearance before UI listeners take their first model pictures.
initPalette(startSeason);
const dev = initPreviewTools();
iconsAfterStart(earlyPicture);
initUI(); renderUI(); applyOpts(); initPerfPanel(); initSound();
if (tripData) initTripMode(tripData);
const shared = initSharedView();
const cityViewRestored = initCityViewReview({ restored: dev.restored || shared.restored });
const cameraSystem = initCameraSystem({ restored: dev.restored || shared.restored || cityViewRestored, preview: dev.preview, openingFromHere: earlyPicture });
mountCameraPanel(cameraSystem);

renderer.info.autoReset = false;
const timer = new THREE.Timer(), labelsEl = $('labels');
let firstFrame=true, liveFrames = 0, mapTime = 0, paced = 1;
const opening = connectOpening(cameraSystem, { enabled: earlyPicture, onEnter() {
  startIconWork(); if (QUALITY.terrain && !toolPicture) void loadTerrainDetail();
} });
// the panels' own transitions and animations (css/map.css) keep the same pace as the map
function paceInterface() {
  if (MOTION.speed === 1 && paced === 1) return;
  paced = MOTION.speed; for (const a of document.getAnimations()) a.playbackRate = paced;
}
performance.mark('niigata:ready');
timer.connect(document);
// Five seconds after the last touch, with the view holding still, the map draws at most 30 frames a second instead of every
// display refresh. ?clean and ?perf skip idle rest, not the live GPU queue limit.
const idleQueue = !SOFTWARE_GRAPHICS && new URLSearchParams(location.search).get('gpuPace') !== 'off' && renderer.backend?.device?.queue;
const idlePace = createIdlePace({ ...(SOFTWARE_GRAPHICS && { idleAfter: SOFTWARE_TIER.idleAfter, idleFps: SOFTWARE_TIER.idleFps }), enabled: LIVE_PACING && new URLSearchParams(location.search).get('idle') !== 'off',
  limitActive: !!idleQueue?.onSubmittedWorkDone && !globalThis.NIIGATA_SCENE_RECIPE,
});
const viewAt = new THREE.Vector3(), viewTurn = new THREE.Quaternion(), frameCap=makeFrameCap();
const captureFps = globalThis.__NIIGATA_CAPTURE_FPS__; // opt-in for continuous Playwright pictures only
for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) addEventListener(type, idlePace.note, { passive: true, capture: true });
function renderFrame(now) {
  // The opening never stands still. The first live frame is drawn from where the early picture was taken, under the
  // stage's push, and takes the cost of everything built since. On the second, a quick one, the flight starts from
  // exactly as far in as the push has come and at the push's speed, and the stage is let go in the same frame.
  if (earlyPicture && liveFrames < 2 && ++liveFrames === 2) {
    const pushed = holdPush();
    if (!cameraSystem.carryOn(pushed, pushRate(pushed))) { camera.position.sub(controls.target).divideScalar(pushed).add(controls.target); controls.update(); }
    releasePush(); opening.ready();
  }
  renderer.info.reset(); perfBegin(now); motionFrame();
  // the step is never negative: a clock that steps back would run camera flights backwards
  // the map's time runs at MOTION.speed against real time (motion-law.js): every change below slows down with it
  timer.update(now); const elapsed = Math.max(0, timer.getDelta()) * MOTION.speed, dt = Math.min(elapsed, .05);
  mapTime += elapsed; paceInterface();
  cameraSystem.update(elapsed);
  const t = S.freezeT ?? mapTime; S.lastT = t; S.frame++; // freezeT: a still map for pictures (devtools.js)
  if (S.tripMode) tripCamera(elapsed); // a guest trip moves the view first; the map's camera then keeps it off the ground
  const dist = updateCamera(dt);
  artScene?.updateSceneSwitch(dt, dist, t, elapsed);
  CITY_DISTANCE.value = dist; updateMidHouses(dist);
  updateCityView({ distance: dist,
    polarAngle: Math.acos(THREE.MathUtils.clamp((camera.position.y - controls.target.y) / dist, -1, 1)),
    targetX: controls.target.x, targetZ: controls.target.z, viewportHeight: innerHeight, fov: camera.fov,
    cameraPosition: camera.position, cameraTarget: controls.target });
  // Traffic landmarks and their placement envelopes use this frame's distance,
  // including the first frame after a camera jump.
  SHRINK.value = houseScale(dist); CITY_VIEW_UNIFORMS.uHouseTypify.value = houseTypify(dist); TREE_FORM_UNIFORMS.uTreeTypify.value = treeTypify(dist);
  animateSeason(dt, t, dist); updateClouds(dt, dist, t); animateWorld(t, dist);
  if (!S.tripMode) animateTraffic(t, dist); // a guest trip puts the traffic away (trip-mode.js)
  updateTransport(t, dist); animateSpots(dt, t, dist); updateBeyond();
  updateCityLandmark(dt);
  updateLakeWakes(swans);
  perfStage('动画');
  if (!LITE) { updateDetails(dt, t, dist); updateFields(dist); updateVillageProps(dist); if (typeof updateSeasonThings === 'function') updateSeasonThings(dist); } if (typeof updateTownMass === 'function') updateTownMass(dist); if (typeof updateTabletop === 'function') updateTabletop(dist);
  updateAreas(dt, dist);
  updateSurfaceDetails(dt,dist,t);
  updateFarLayers(dist, { polarAngle: CITY_VIEW.polarAngle, fov: camera.fov, viewportHeight: innerHeight, cameraMask: camera.layers.mask });
  if (LITE) updateLiteReliefBlend(now, toolPicture || (firstFrame && !earlyPicture));
  updateDaytime(dt); updateShadow(dist); updateHaze(dist); updateMapLens(dist);
  if (updateSceneBuilds(camera).shadowImpact !== 'none') invalidateShadows();
  if (!LITE) updateMountainPilot();
  perfStage('细节与视距');
  document.body.classList.toggle('farview', dist > 30); // the legend notes that the far view is a schematic
  const far = isOverview(dist, innerWidth); // overview: names only on the big flags
  if (far !== labelsEl.classList.contains('far')) { labelsEl.classList.toggle('far', far); SPOTS.forEach(s => s._w = 0); }
  layoutLabels(dist, t); updateRoute(dist); updateTripMode(dist, elapsed); updateSound(dt, t, dist);
  perfStage('标签与界面');
  perfRenderBegin(); renderView(); perfStage('渲染提交'); perfEnd(now);
  if(firstFrame){performance.mark('niigata:first-frame');firstFrame=false;if(LITE)void loadLiteWoods();if(!earlyPicture){startIconWork();if(QUALITY.terrain&&!toolPicture)void loadTerrainDetail();}}
  adaptResolution(now);
}
bindRenderLifecycle({ renderer, renderFrame: pacedFrame, document, window, beforeResume: () => { idlePace.note(); timer.reset(); resize(); } });
function pacedFrame(now) {
  // (the software tier's rest is deep, so whatever is still being built, changed or redrawn for the ground holds it off)
  if (SOFTWARE_GRAPHICS && (sceneBuildReport().pending > 0 || movingNow().length > 0 || softwareSceneBusy())) idlePace.note();
  // a flight, a guest trip or a recording moves the view with no hand on it: those count as activity too
  // OrbitControls round-trips through spherical coordinates. Ignore roundoff,
  // comparing to the last significant change so slow motion still accumulates.
  const moved = viewAt.distanceToSquared(camera.position) > 1e-18 || 1 - Math.abs(viewTurn.dot(camera.quaternion)) > 1e-14;
  if (S.tripMode || isPerformanceRecording() || moved) idlePace.note();
  const calibrating=automaticQualityPending();
  const cap = liveFrameCap(), capture = !calibrating && captureFps && (!cap || captureFps < cap);
  if (!frameCap.due(now, capture ? captureFps : cap)) return;
  if (!calibrating&&!idlePace.due(now)) return;
  if (moved) { viewAt.copy(camera.position); viewTurn.copy(camera.quaternion); }
  frameCap.rendered(now);
  if (capture || (!calibrating && idlePace.idle)) holdResolutionPace();
  updateMotionResolution(now, moved);
  renderFrame(now);
  if (idleQueue && !calibrating) idlePace.submitted(idleQueue);
}

// Runtime diagnostics for the browser console
window.niigataMap = { ...(artScene && { sceneSwitch: artScene.sceneSwitchReport }), houseNodeStats: houseNodes?.stats, houseSunWarmStats: houseNodes?.warmStats, mainWarmStats, quality:qualityReport, nearTrees: closeTreeStats, layers: { names: layerNames, show: showLayer, shadows: shadowLayer, far: FAR, farShadows: FAR_SHADOWS }, S, SPOTS, scene, camera, controls, flyTo, THREE, shared, cameras: cameraSystem, agent: dev, dev, city: cityReport, roads: roadReport, builds: sceneBuildReport, cityView: CITY_VIEW, cityLandmark: CITY_LANDMARK, sound: SOUND, day: DAY, dayState: DAY_STATE, time: setHour,
  // for tests: run the distance-driven updates a few seconds' worth at once, as if the view had been still
  settle() { if (flushSceneBuilds().shadowImpact !== 'none') invalidateShadows(); const d = camera.position.distanceTo(controls.target); for (let i = 0; i < 80; i++) { animateSpots(.05, 0, d); updateCityLandmark(.05); if (!LITE) updateDetails(.05, 0, d); updateAreas(.05, d); } } };
window.niigataMap.postReport = mapPostReport;
window.niigataMap.softwareScene = softwareSceneReport;
window.niigataMap.qualityReport = qualityReport; // (quality() under the function's own name, which tools/cloud-check.cjs asks for first)
if (!earlyPicture) endLoading({ immediate: true }); // tools and restored views get their controls at once
initDev();
initPerfTools(dev);
mountDaytimeReview();
if (new URLSearchParams(location.search).get('review') === 'terrain') {
  (await import('./terrain-review.js')).initTerrainReview();
}
mountTrees3dReview();
if (new URLSearchParams(location.search).get('review') === 'forest') {
  (await import('./forest-review.js')).mountForestReview();
}
if (new URLSearchParams(location.search).get('review') === 'roads') {
  (await import('./road-review.js')).mountRoadReview();
}

