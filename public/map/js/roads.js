import { roadNodes } from './map-material-nodes.js';
import { ART } from './art.js';
import { SNOW_LOOK } from './snow-cover.js';
import { seasonTransition } from './season-blend.js';
import { releaseAfterUpload } from './release.js';
import * as THREE from 'three';
import { freezeMapStaticMatrices } from './static-matrices.js';
import { scene, camera, renderer, hemi, mapDistanceHaze, invalidateShadows, roadBoundsMayAffectShadow, P, SURF } from './scene.js';
import { D } from './data.js';
import { S } from './state.js';
import { heightAtXZ } from './relief.js';
import { buildRoadNetwork } from './road-network.js';
import { OWN_ROAD_SCENES } from './near-scenes.js';
import { NEAR_SWAP } from './fade.js';
import { buildRoadGeometry, discardUploadedRanges, iterateRoadGeometry, visibleIndex } from './road-geometry.js';
import { progressiveBuilds, enqueueSceneBuild } from './scene-builds.js';
import { nameLayer } from './far-layers.js';
import { roadHighlightGain, readRouteLight, readRoadLamps, ROAD_NEAR as SHARED_ROAD_NEAR } from './route-look.js';
// (the houses' map and the night's share: the lamps on the road)
import { NIGHT_POOL_UNIFORMS } from './ground.js';
import { registerNativeRoutes } from './native-map/routes.js';
import { packVillageMask, writeRoutePaint, writeRouteStyle } from './native-map/route-pack.js';
import { ROAD_PAINT, paintRoads, updateRoadPaint } from './road-paint.js';
export const ROAD_NEAR = SHARED_ROAD_NEAR;

import { WITHIN, markKind } from './show-law.js';
// lane: a village's own lanes (village-layout.js), shown only from close by
export const ROAD_SHOW = { expressway: WITHIN.expressway, national: WITHIN.nationalRoad, local: WITHIN.localRoad, lane: [6, 4] };
const eye = { value: new THREE.Vector3() }, keep = { value: 1 }, glow = { value: 0 };
// Where a through road runs through a village (village-layout.js) it has no centre line: a map of those places, set
// when the villages are laid (setVillageRoads); 0 everywhere until then
const villageTex = { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1) }, villageGrid = { value: new THREE.Vector4(0, 0, 1, 1) };
villageTex.value.needsUpdate = true;
const roadMaterials = [], groups = [];
let network = { routes: [], junctions: [], stats: {} }, geometryStats = {};
export const getRoadPaths = () => network.routes;
// the villages' lanes, as routes (points with x, y, z, halfWidth, s): settle.js lays them after the roads (addLanes)
const lanes = [];
export const getLanePaths = () => lanes;
export const roadReport = () => ({ ...network.stats, ...geometryStats, tiles: groups.length + roadCells.length, tilesWaiting: later.size,
  routes: network.routes.length, expressways: network.routes.filter(r => r.kind === 'expressway').length,
  national: network.routes.filter(r => r.kind === 'national').length });
// (for measuring) the triangles each road page draws now, by kind:part — those of its visible cells
// (the native pass's own choice, line 413: a visible cell, its furniture only near; and, given a frustum, in view).
// shadow: the sun's depth pass instead (pages that have one, cells that cast; the camera's frustum, not the sun's)
export const roadDrawnReport = (frustum = null, shadow = false) => { const out = {};
  for (const [key, page] of roadPages) {
    if (shadow ? !page.passes.some(p => p.shadow) : page.depthOnly) continue;
    for (const p of page.pieces)
      if (pieceShown(page, p) && (!shadow || p.cell.casts) && (!frustum || frustum.intersectsSphere(p.sphere))) out[key] = (out[key] || 0) + p.indices.length / 3;
  }
  return out; };

function visibilityShader(kind, detail) {
  const [far, near] = ROAD_SHOW[kind];
  return `float roadDistance=distance(uRoadEye,vRoadWorld);
    float roadVisibility=1.-smoothstep(${near.toFixed(1)},${far.toFixed(1)},roadDistance);
    ${kind === 'local' ? '' : `roadVisibility=max(roadVisibility,uRoadGlow*${kind === 'expressway' ? '.95' : '.6'});`}
    ${detail ? `roadVisibility*=1.-smoothstep(${WITHIN.roadMarkings[1].toFixed(1)},${WITHIN.roadMarkings[0].toFixed(1)},roadDistance);` : ''}
    roadVisibility*=uRoadKeep;${OWN_ROADS}`;
}
// A scene that lays its own roads (near-scenes.js ownRoads): close up, the map's road gives way to them pixel by pixel,
// by the same rule and pattern as the scene's pieces come in (fade.js NEAR_SWAP: they take the pixels below their share)
const OWN_ROADS = OWN_ROAD_SCENES.length ? `
    { float roadOwn = 0., roadNearK = smoothstep(.3, .7, 1. - smoothstep(uNearRange.x, uNearRange.y, distance(vRoadWorld, uNearEye)));
      ${OWN_ROAD_SCENES.map(s => `if (length(vRoadWorld.xz - vec2(${s.center[0].toFixed(5)}, ${s.center[1].toFixed(5)})) < ${s.radius.toFixed(5)}) roadOwn = roadNearK;`).join(' ')}
      if (roadOwn > 0. && fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))) < roadOwn) discard; }` : '';
const ROAD_NEAR_HEAD = 'uniform vec3 uNearEye; uniform vec2 uNearRange;\n';

function shadowMaterial(kind, part) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = shader => {
    roadNodes(shader,{kind,detail:true,surface:false,range:ROAD_SHOW[kind],markings:WITHIN.roadMarkings,owners:OWN_ROAD_SCENES});
    Object.assign(shader.uniforms, { uRoadEye: eye, uRoadKeep: keep, uRoadGlow: glow, uNearEye: NEAR_SWAP.uNearEye, uNearRange: NEAR_SWAP.uNearRange });
    shader.vertexShader = 'varying vec3 vRoadWorld;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoadWorld=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = ROAD_NEAR_HEAD + 'uniform vec3 uRoadEye; uniform float uRoadKeep,uRoadGlow; varying vec3 vRoadWorld;\n' + shader.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
      ${visibilityShader(kind, true)}
      if(roadVisibility<.012 || fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=roadVisibility) discard;`);
  };
  m.customProgramCacheKey = () => `niigata-road-shadow-v3:${kind}:${part}`;
  return m;
}

// Up close a road is a material, not a ribbon of one colour (from afar it stays the pale line of the map):
//   · expressways and national roads: asphalt, grey with broad lighter and darker patches, the wheels' paths a little
//     polished, dust and wear toward the edges, white lines;
//   · local roads (lanes, farm tracks): pale concrete and gravel, no lines, two worn tracks and a duller middle.
// near: within how far of the camera the material shows (map units, far end first).
const LANE_SPAN = 1.32; // (a lane's drawn strip reaches a little past its edge, worn to dust: aRoadCoord.x beyond 1)
const glsl = hex => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
const ROAD_NOISE_GLSL = `float roadHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float roadNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(roadHash(i),roadHash(i+vec2(1.,0.)),f.x),mix(roadHash(i+vec2(0.,1.)),roadHash(i+vec2(1.,1.)),f.x),f.y); }
  // how far to the border between two cells of a scattered net: where a crack runs
  float roadCell(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=9., d2=9.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); float d=length(g+vec2(roadHash(i+g),roadHash(i+g+31.7))-f); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; }
    return d2-d1; }
`;
function nearSurface(kind, surface) {
  const N = ROAD_NEAR, local = kind === 'local' || kind === 'lane';
  return `float roadNear=1.-smoothstep(${N.near[1].toFixed(1)},${N.near[0].toFixed(1)},roadDistance);
      if(roadNear>.003){
        vec2 rw=vRoadWorld.xz; float broad=roadNoise(rw*46.), fine=roadNoise(rw*190.+7.3);
        float px=max(fwidth(rw.x),fwidth(rw.y)), grain=(roadHash(floor(rw*1100.))-.5)*(1.-smoothstep(.0004,.0013,px));
        vec3 roadMat=${glsl(N.asphalt[kind])}*(${local ? '.94+.1' : '.9+.17'}*broad+.05*(fine-.5)+${local ? '.11' : '.05'}*grain);
        ${surface ? `float across=abs(vRoadCoord.x);
        ${local ? `float track=1.-smoothstep(.1,.24,abs(across-.48));
        roadMat=mix(roadMat,${glsl(N.moss)},(1.-smoothstep(.04,.2+.14*fine,across))*(.25+.35*broad));
        roadMat*=1.+.07*track;`
        : `float track=max(1.-smoothstep(.07,.17,abs(across-.28)),1.-smoothstep(.07,.17,abs(across-.64)));
        roadMat*=1.+.06*track*(.5+.5*fine);
        roadMat*=1.-.1*smoothstep(.62,.75,roadNoise(vec2(vRoadCoord.y*9.,floor(vRoadCoord.x+1.))+3.1))*(1.-smoothstep(.0,.12,abs(across-.45)-.3));`}
        roadMat=mix(roadMat,${glsl(N.dust)},smoothstep(.6+.24*fine,1.02,across)*${local ? '.7' : kind === 'expressway' ? '0.' : '.55'});
        ${kind !== 'expressway' ? `// worn asphalt (after app/pilots/piecewise/road.js, in the map's metres): mended patches, darker, a tar seam
        // round each; cracks wandering through stretches of it; in a village the 消雪パイプ down the middle, a strip of
        // concrete, and the rust its well water has left in fans down the camber
        { float M=${N.metre}, alongM=vRoadCoord.y/M, pxm=px/M; vec2 rm=rw/M;
          vec2 pc=vec2(alongM/6.,vRoadCoord.x+1.), ci=floor(pc), cf=fract(pc);
          vec2 lo=vec2(.1+.3*roadHash(ci+1.1),.08+.25*roadHash(ci+2.2)), hi=vec2(.5+.45*roadHash(ci+4.4),.55+.4*roadHash(ci+5.5));
          vec2 dq=min(cf-lo,hi-cf)*vec2(6.,1.6); float pd=min(dq.x,dq.y)+(roadNoise(rm*8.)-.5)*.04;
          float isP=step(${kind === 'local' ? '.8' : '.7'},roadHash(ci+3.3))*(1.-smoothstep(.82,.96,across)), inP=isP*smoothstep(0.,.03+pxm,pd);
          roadMat=mix(roadMat,roadMat*vec3(.76,.76,.79),inP);
          roadMat*=1.-.42*isP*(1.-smoothstep(0.,.05+pxm,abs(pd)));
          vec2 cp=rm*1.1+(vec2(roadNoise(rm*1.9),roadNoise(rm*1.9+5.))-.5)*.7;
          float crack=(1.-smoothstep(.008,.022+pxm,roadCell(cp)/1.1))*smoothstep(.55,.66,roadNoise(rm*.11+9.))*smoothstep(.3,.5,roadNoise(rm*.8+3.))*(1.-inP)*(1.-smoothstep(.2,.5,pxm));
          roadMat*=1.-.3*crack;
          ${kind === 'local' ? '' : `float village=${kind === 'lane' ? '1.' : 'texture2D(uRoadVillage,(vRoadWorld.xz-uRoadVillageGrid.xy)/uRoadVillageGrid.zw).r*smoothstep(.3,.8,vRoadPaint)'}; // (not on a junction's cap: no paint there either)
          float pipe=${kind === 'lane' ? '.09' : '.045'}, band=(1.-smoothstep(pipe,pipe*1.25,across))*village;
          roadMat=mix(roadMat,${glsl(N.concrete)}*(.9+.14*fine)*(1.-.3*(1.-smoothstep(0.,.02,abs(fract(alongM/3.)-.5)*3.))),band);
          float sn=abs(fract(alongM/1.5+.5)-.5)*1.5, streak=roadNoise(vec2(alongM*5.,across*2.+3.))*(.6+.4*roadNoise(vec2(alongM*19.,1.)));
          float fan=exp(-across*1.7)*(.35+.65*streak)*(.6+.4*exp(-sn*2.))*(.65+.6*roadNoise(rm*.1+4.));
          roadMat=mix(roadMat,roadMat*vec3(1.2,.86,.58),clamp(fan*1.45,0.,1.)*.8*village);
          roadMat*=1.-.55*band*(1.-smoothstep(.05,.09+pxm,length(vec2(sn,across*1.2))));`}
          ${kind === 'lane' ? `// a lane has no kerb: its sheet of asphalt ends in a broken edge, grit lying along it
          roadMat*=1.-.16*smoothstep(.86,1.,across);
          if(across>mix(${LANE_SPAN.toFixed(2)}+1.,1.06+(roadNoise(rm*1.5)-.5)*.3+(roadNoise(rm*6.)-.5)*.1,roadNear)) discard;` : ''} }` : ''}` : ''}
        diffuseColor.rgb=mix(diffuseColor.rgb,roadMat,roadNear);
      }`;
}
function material(kind, part) {
  const surface = part === 'surface', detail = ['stone', 'rail', 'dark', 'apron'].includes(part);
  // (the model, art.js: a road is the colour of its close-up paving at every distance, not a pale ribbon)
  const paving = typeof ART !== 'undefined' && ART.model ? ROAD_NEAR.asphalt[kind] ?? ROAD_NEAR.asphalt.local : kind === 'expressway' ? 0xf0ede3 : 0xe0dbca;
  const winterPaving = kind === 'expressway' ? 0x6f6c68 : 0x7a7671;
  // (redo-road 3, the model) an expressway's verge and embankment are grass, not a pale shoulder: the grass carpet's own
  // summer colour (grass-carpet.js albedo.summer, linear .2/.306/.076 → #7C974E), in winter the bare slope's (seasons.js
  // BARE.slope #85827A) where no snow lies; its walls and bridge sides a plain concrete grey without the warm cast (#9A9A94)
  const grassy = kind === 'expressway' && typeof ART !== 'undefined' && ART.model;
  const summer = { surface: paving, apron: paving, shoulder: grassy ? 0x7c974e : 0xc3bca2, bed: grassy ? 0x9a9a94 : 0xa4a18f, stone: 0xa4a18f, rail: 0xd5d1c1, dark: 0x25302e };
  const winter = { surface: winterPaving, apron: winterPaving, shoulder: 0xd8dcd6, bed: 0xa6ada9, stone: 0xa6ada9, rail: 0xd5d9d2, dark: 0x25302e };
  // (地面线 12-10) the snowy parts' winter colours where no snow lies (snow-cover.js): a dry grey-brown verge and gravel,
  // the rail its own grey; the paving keeps its wet winter grey either way (编, by the ground's bare colours, seasons.js BARE)
  const bare = { shoulder: grassy ? 0x85827a : 0x958f7e, bed: 0x9a978c, stone: 0x9a978c, rail: 0xc9c6bb }[part];
  const m = new THREE.MeshStandardMaterial({ color: summer[part], roughness: .96, metalness: 0,
    side: part === 'surface' ? THREE.FrontSide : THREE.DoubleSide,
    transparent: false, opacity: 1, depthWrite: true,
    polygonOffset: true, polygonOffsetFactor: surface ? -3 : -2, polygonOffsetUnits: surface ? -3 : -2 });
  m.userData.roadColors = [new THREE.Color(summer[part]), new THREE.Color(winter[part])];
  if (SNOW_LOOK.on && bare !== undefined) m.userData.roadBare = new THREE.Color(bare);
  m.color.copy(m.userData.roadColors[0]).lerp(m.userData.roadColors[1], seasonTransition.parts.roads[3]);
  m.onBeforeCompile = shader => {
    roadNodes(shader,{kind,detail,surface,range:ROAD_SHOW[kind],markings:WITHIN.roadMarkings,owners:OWN_ROAD_SCENES});
    shader.uniforms.uNearEye = NEAR_SWAP.uNearEye; shader.uniforms.uNearRange = NEAR_SWAP.uNearRange;
    shader.uniforms.uRoadEye = eye; shader.uniforms.uRoadKeep = keep; shader.uniforms.uRoadGlow = glow; shader.uniforms.uRoadSnow = ROAD_SNOW;
    if (m.userData.roadBare) shader.uniforms.uRoadBare = { value: m.userData.roadBare };
    shader.uniforms.uRoadVillage = villageTex; shader.uniforms.uRoadVillageGrid = villageGrid;
    if (surface || part === 'apron') Object.assign(shader.uniforms, NIGHT_POOL_UNIFORMS); // (the lamps on the road, roadNodes)
    shader.vertexShader = 'attribute vec2 aRoadCoord; attribute float aRoadPaint; varying vec2 vRoadCoord; varying float vRoadPaint; varying vec3 vRoadWorld;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoadCoord=aRoadCoord; vRoadPaint=aRoadPaint; vRoadWorld=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = ROAD_NEAR_HEAD + 'uniform sampler2D uRoadVillage; uniform vec4 uRoadVillageGrid; uniform vec3 uRoadEye; uniform float uRoadKeep,uRoadGlow,uRoadSnow; varying vec2 vRoadCoord; varying float vRoadPaint; varying vec3 vRoadWorld;\n' + ROAD_NOISE_GLSL + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      ${visibilityShader(kind, detail)}
      if(roadVisibility<.012 || fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=roadVisibility) discard;
      ${surface || part === 'apron' ? nearSurface(kind, surface) : ''}
      ${surface ? `
      float detailWeight=(1.-smoothstep(17.,31.,roadDistance))*vRoadPaint;
      float crossAA=max(fwidth(vRoadCoord.x),.012);
      float laneEdge=1.-smoothstep(.017-crossAA,.017+crossAA,abs(abs(vRoadCoord.x)-.88));
      float phase=abs(fract(vRoadCoord.y/.12)-.5);
      float dashAA=min(.26,fwidth(vRoadCoord.y/.12));
      float dash=1.-smoothstep(.27-dashAA,.27+dashAA,phase);
      float centre=1.-smoothstep(.025-crossAA,.025+crossAA,abs(vRoadCoord.x));
      ${kind === 'expressway' ? `
      float median=1.-smoothstep(.055-crossAA,.055+crossAA,abs(vRoadCoord.x));
      float divider=1.-smoothstep(.016-crossAA,.016+crossAA,abs(abs(vRoadCoord.x)-.105));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.29,.25),median*detailWeight*.48);
      centre=max(divider,(1.-smoothstep(.012-crossAA,.012+crossAA,abs(abs(vRoadCoord.x)-.49)))*dash);
      ` : kind === 'local' ? 'centre*=dash*(1.-roadNear); laneEdge*=1.-roadNear;' : `centre*=dash*(1.-texture2D(uRoadVillage,(vRoadWorld.xz-uRoadVillageGrid.xy)/uRoadVillageGrid.zw).r); laneEdge*=1.-.45*texture2D(uRoadVillage,(vRoadWorld.xz-uRoadVillageGrid.xy)/uRoadVillageGrid.zw).r;`}
      float paint=max(laneEdge*.78,centre*.85)*detailWeight;
      paint*=mix(1.,smoothstep(.22,.6,roadNoise(vRoadWorld.xz*vec2(140.,820.))*.55+roadNoise(vRoadWorld.xz*2300.)*.45),roadNear*.85);
      float coverage=1.-smoothstep(.14,.65,crossAA);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.88,.79),paint*coverage);
      // up close in winter the road is packed snow with the wheels' dark tracks in it (two a side), not bare asphalt
      { float wheel=abs(vRoadCoord.x), rut=max(1.-smoothstep(.07,.12,abs(wheel-.28)),1.-smoothstep(.07,.12,abs(wheel-.64)));
        float patchy=.75+.25*sin(vRoadCoord.y*37.+sin(vRoadCoord.y*11.)*2.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.95,.97),(1.-rut*.85)*patchy*uRoadSnow*(1.-smoothstep(9.,16.,roadDistance))*coverage); }
      ` : ''}
    `);
  };
  m.customProgramCacheKey = () => `niigata-road-v7:${kind}:${part}`;
  roadMaterials.push(m); return m;
}

// The expressways are made at startup. The national roads show only within WITHIN.nationalRoad of the camera —
// never from the home view — and are four fifths of the road triangles, so each of their tiles is made when the
// camera first comes near it (user 11-12: build things when they are close), a few milliseconds a frame. When a
// trip lights the roads up across the whole map, the rest are made then. Tool pictures that take one fixed
// frame, and the road review, make everything at once so that frame is complete.
const LATER_KINDS = new Set(['national', 'local']), LATER_MARGIN = 8;
const wholeAtOnce = !progressiveBuilds;
const mats = new Map(), depthMats = new Map();
let later = new Map(), geometryOptions = null;
const roadParts = ['shoulder', 'bed', 'stone', 'surface', 'rail', 'dark', 'apron', 'strip'];
const roadOrder = part => part === 'surface' ? 2.04 : part === 'dark' ? 2.06 : 2.02;
const roadFurniture = part => ['stone', 'rail', 'dark', 'apron'].includes(part);
const roadPages = new Map(), roadCells = [];
// Native atlas generation: only changes to topology, backing attributes or
// the village mask require repacking. The draw spans read their live cells.
let roadRevision = 0;
const batchRoads = () => renderer.isWebGPURenderer && !renderer.backend?.isWebGLBackend;
// The ordinary roads' stretches on the ground are painted into it (road-paint.js), on WebGPU in the model's art; their
// bridges and tunnels' mouths, and the expressways, are still built here.
const painted = route => ROAD_PAINT.on && batchRoads() && route.kind !== 'expressway';

function sharedRoadDepth(renderer,kind,part){
  return renderer.shadowMap?.type===THREE.PCFShadowMap && (kind==='national'||kind==='expressway') &&
    ['shoulder','bed','stone','rail','apron'].includes(part);
}
// (redo-road 4) an expressway in two forms, by the same distance as its kerbs and rails (WITHIN.roadFurniture, a cell's
// `furniture`): close in the whole model, embankment, walls and four-row paving; from afar its paving as one band
// (road-geometry.js strip), coloured as the paving is from afar, without shadow (it casts only close in, roadCasts).
// From 34 out the embankment and walls are under a pixel and the paving 2 px wide: the full model drew ~190 000
// triangles at zoom 33 and ~340 000 at 62 for what reads as a grey line.
// (?roadlod=0: the whole model at every distance, to compare)
const ROAD_LOD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('roadlod') === '0'
  ? { near: new Set(), far: new Set(['expressway:strip']), off: true }
  : { near: new Set(['expressway:shoulder', 'expressway:bed', 'expressway:surface']), far: new Set(['expressway:strip']) };
const pieceShown = (page, piece) => piece.cell.visible && (!page.furniture || piece.cell.furniture) &&
  (!page.near || piece.cell.furniture) && (!page.far || (!piece.cell.furniture && !ROAD_LOD.off));

// Native route packets also depend on geometry and the village mask. The
// index selectors only need a rescan when an existing cell changes eligibility;
// each pass tracks its own append-only piece count and frustum.
let roadVisibilityRevision = 0;
function roadPage(kind, part, key, depthOnly=false) {
  if (roadPages.has(key)) return roadPages.get(key);
  // The r186 stock PCF pass uses only positions for these opaque double-sided
  // sources. Road colour nodes and WebGL custom depth materials stay separate.
  if (!mats.has(key)) mats.set(key, depthOnly ? new THREE.MeshStandardMaterial({side:THREE.DoubleSide}) : material(kind, part));
  const root = new THREE.Group(); root.name = `roads-${key}-batch`;
  root.matrixAutoUpdate = root.matrixWorldAutoUpdate = false;
  markKind(root, 'road'); root.userData.roadClass = kind;
  const isShadow = () => scene.overrideMaterial?.isShadowPassMaterial === true;
  const pieces = [], passes = [];
  function meshForPass(shadow) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.get(key));
    mesh.name = depthOnly ? `road-shared-depth-${kind}` : `road-${part}-${kind}`; mesh.userData.part = part;
    mesh.castShadow = shadow; mesh.receiveShadow = !shadow;
    if (shadow && !depthOnly) {
      if (!depthMats.has(key)) depthMats.set(key, shadowMaterial(kind, part));
      mesh.customDepthMaterial = depthMats.get(key);
    }
    mesh.renderOrder = roadOrder(part);
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
    const pass = { mesh, shadow, select: null };
    mesh.intersectsFrustum = frustum => shadow === isShadow() && pass.select(frustum, roadVisibilityRevision);
    // Audit immutable pieces, not the GPU page's backing-array version: an
    // append or reallocation outside the light doesn't change old depth.
    if (shadow) mesh.roadDepthPieces = frustum => pieces.filter(piece =>
      piece.indices.length >= 3 && pieceShown(roadPages.get(key), piece) && piece.cell.casts && frustum.intersectsSphere(piece.sphere));
    root.add(mesh); passes.push(pass);
  }
  if(!depthOnly)meshForPass(false);
  if(depthOnly || (part !== 'dark' && !sharedRoadDepth(renderer,kind,part)))meshForPass(true);
  scene.add(root); nameLayer(root, 'routes'); freezeMapStaticMatrices(root, true);
  const page = { pieces, passes, depthOnly, furniture: roadFurniture(part), near: ROAD_LOD.near.has(key), far: ROAD_LOD.far.has(key), attributes: {}, vertices: 0, indices: 0, indexCapacity: 0 };
  roadPages.set(key, page);
  return page;
}

function reserveRoadPage(page, source, vertices, indices) {
  if (vertices <= (page.attributes.position?.count ?? 0) && indices <= page.indexCapacity) return false;
  const attrs = {};
  for (const [name, a] of Object.entries(source.attributes)) {
    if(page.depthOnly && name!=='position')continue;
    const attr = new THREE.BufferAttribute(new Float32Array(vertices * a.itemSize), a.itemSize);
    if (page.attributes[name]) attr.array.set(page.attributes[name].array.subarray(0, page.vertices * a.itemSize));
    attrs[name] = attr;
  }
  page.attributes = attrs; page.indexCapacity = indices;
  for (const pass of page.passes) {
    // Both streams share their vertex page. Resize together so no surviving
    // pass refers to retired GPU attributes after disposal.
    pass.mesh.geometry.dispose();
    const g = pass.mesh.geometry = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(attrs)) g.setAttribute(name, a);
    pass.select = visibleIndex(g, indices, page.pieces, piece => pieceShown(page, piece) && (!pass.shadow || piece.cell.casts), renderer, true, true);
    g.index.name = `map/${pass.mesh.name}/${pass.shadow ? 'shadow' : 'colour'}`;
  }
  return true;
}

function roadCellAffectsShadow(cell) {
  return cell.depthPieces.some(({ mesh, sphere }) => mesh.castShadow && mesh.visible && mesh.material.visible &&
    mesh.parent.visible && scene.visible && roadBoundsMayAffectShadow(sphere, mesh.layers.mask));
}

function addRoadTiles(tiles, { queued = false } = {}) {
  if (!batchRoads()) { tiles.forEach(addTile); return tiles.length ? 'unknown' : 'none'; }
  const additions = new Map(), newCells = [];
  function add(page,g,cell){
    let added=additions.get(page);
    if(!added)additions.set(page,added={parts:[],vertices:0,indices:0});
    const count=g.attributes.position.count;
    added.parts.push({g,cell});added.vertices+=count;added.indices+=g.index?.count??count;
  }
  for (const tile of tiles) {
    const box = new THREE.Box3();
    const cell = { kind: tile.kind, bounds: new THREE.Sphere(), visible: false, furniture: false, casts: false, depthPieces: [] };
    for (const part of roadParts) {
      const g = tile[part]; if (!g) continue;
      const page = part === 'strip' ? roadPage(tile.kind, 'surface', `${tile.kind}:strip`) : roadPage(tile.kind, part, `${tile.kind}:${part}`);
      add(page,g,cell);
      if(part!=='strip'&&sharedRoadDepth(renderer,tile.kind,part))add(roadPage(tile.kind,'bed',`${tile.kind}:shared-depth`,true),g,cell);
      box.union(g.boundingBox);
    }
    if (box.isEmpty()) continue;
    box.getBoundingSphere(cell.bounds);
    updateRoadCell(cell); roadCells.push(cell); newCells.push(cell);
  }
  for (const [page, added] of additions) {
    const vertices = page.vertices + added.vertices, indices = page.indices + added.indices;
    // Initial builds reserve an exact page. Streamed tiles append without
    // moving any existing segment, with amortized capacity growth.
    const reallocated = reserveRoadPage(page, added.parts[0].g,
      Math.max(vertices, (page.attributes.position?.count ?? 0) * (vertices > (page.attributes.position?.count ?? 0) ? 2 : 1)),
      Math.max(indices, page.indexCapacity * (indices > page.indexCapacity ? 2 : 1)));
    for (const [name, a] of Object.entries(page.attributes)) {
      let offset = page.vertices * a.itemSize;
      for (const { g } of added.parts) {
        const src = g.attributes[name].array;
        a.array.set(src, offset); offset += src.length;
      }
      // A new page includes the copied prefix; an existing page only appends.
      discardUploadedRanges(a, renderer);
      const start = reallocated ? 0 : page.vertices * a.itemSize;
      const pending = a.updateRanges[a.updateRanges.length - 1];
      if (pending && pending.start + pending.count === start) pending.count = offset - pending.start;
      else a.addUpdateRange(start, offset - start);
      a.needsUpdate = true;
    }
    for (const { g, cell } of added.parts) {
      const raw = g.index?.array;
      const idx = new Uint32Array(raw?.length??g.attributes.position.count);
      for (let i = 0; i < idx.length; i++) idx[i] = page.vertices + (raw ? raw[i] : i);
      page.pieces.push({ indices: idx, sphere: g.boundingSphere, cell });
      const depth = page.passes[page.depthOnly?0:1];
      if (depth && idx.length >= 3) cell.depthPieces.push({ mesh: depth.mesh, sphere: g.boundingSphere });
      page.vertices += g.attributes.position.count;
    }
    page.indices = indices;
  }
  if (additions.size) roadRevision++;
  const shadowChanged = newCells.some(cell => cell.visible && cell.casts && roadCellAffectsShadow(cell));
  if (shadowChanged && !queued) invalidateShadows();
  return shadowChanged ? 'changed' : 'none';
}

function addTile(tile) {
  const group = new THREE.Group(); group.name = `roads-${tile.key}`;
  const bounds = new THREE.Box3();
  markKind(group, 'road'); group.userData.roadClass = tile.kind;
  group.matrixAutoUpdate = group.matrixWorldAutoUpdate = false;
  for (const part of ['shoulder', 'bed', 'stone', 'surface', 'rail', 'dark', 'apron']) {
    if (!tile[part]) continue;
    const key = `${tile.kind}:${part}`;
    if (!mats.has(key)) mats.set(key, material(tile.kind, part));
    const mesh = new THREE.Mesh(tile[part], mats.get(key)); mesh.name = `road-${part}-${tile.kind}`;
    releaseAfterUpload(tile[part]);
    mesh.receiveShadow = true; mesh.castShadow = part !== 'dark';
    if (mesh.castShadow) {
      if (!depthMats.has(key)) depthMats.set(key, shadowMaterial(tile.kind, part));
      mesh.customDepthMaterial = depthMats.get(key);
    }
    mesh.renderOrder = part === 'surface' ? 2.04 : part === 'dark' ? 2.06 : 2.02;
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; group.add(mesh);
    mesh.userData.part = part; bounds.union(tile[part].boundingBox);
  }
  if (!group.children.length) return;
  group.userData.bounds = bounds.getBoundingSphere(new THREE.Sphere());
  scene.add(group); groups.push(group); updateRoadGroup(group); nameLayer(group, 'routes'); freezeMapStaticMatrices(group, true);
}
// Surface pages have an independent atlas budget; depth casters never enter either adapter.
let packedMaskSource,packedMask;
// (nightroad 12-12) the houses' map (ground.js SETTLED) for the lamps on the native road surfaces, as one red channel
// at a quarter of its size: its soft discs are a few hundred metres across, so 512² keeps them. Repacked when it is
// repainted (its texture's version is part of the native revision).
const HOUSE_MAP_SIZE = 512;
let packedHousesVersion = -1, packedHouses;
const housesVersion = () => NIGHT_POOL_UNIFORMS.uSettled.value.version;
function packHouseMap() {
  const tex = NIGHT_POOL_UNIFORMS.uSettled.value, grid = NIGHT_POOL_UNIFORMS.uSettledGrid.value;
  if (packedHousesVersion === tex.version) return packedHouses;
  const c = document.createElement('canvas'); c.width = c.height = HOUSE_MAP_SIZE;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(tex.image, 0, 0, HOUSE_MAP_SIZE, HOUSE_MAP_SIZE);
  const data = g.getImageData(0, 0, HOUSE_MAP_SIZE, HOUSE_MAP_SIZE).data, red = new Uint8Array(HOUSE_MAP_SIZE * HOUSE_MAP_SIZE);
  for (let i = 0; i < red.length; i++) red[i] = data[i * 4];
  packedHousesVersion = tex.version;
  return packedHouses = { red, width: HOUSE_MAP_SIZE, height: HOUSE_MAP_SIZE, grid: [grid.x, grid.y, grid.z, grid.w] };
}
function installNativeRoadPages() {
  for(const procedural of [false,true])registerNativeRoutes(scene,procedural?'road-surfaces':'road-strips',{
    revision:()=>roadRevision+(procedural?housesVersion():0),
    ordinary:()=>{
      const p=NEAR_SWAP.uNearEye.value,range=NEAR_SWAP.uNearRange.value;
      return OWN_ROAD_SCENES.some(({center,radius})=>Math.hypot(p.x-center[0],p.z-center[1])<range.y+radius)
        ? 'near-road-owner' : null;
    },
    readAir:out=>{readRouteLight(out,hemi,scene.fog,mapDistanceHaze);if(procedural)readRoadLamps(out,NIGHT_POOL_UNIFORMS.uLights.value);},
    candidates:()=>{
      const rows=[],rejected={};
      for(const [key,page] of roadPages){
        if(page.depthOnly)continue;
        const [kind,part]=key.split(':');
        const surface=part==='surface';if((surface||part==='apron')!==procedural)continue;
        const {mesh}=page.passes[0],root=mesh.parent,{geometry,material}=mesh;
        const [far,near]=ROAD_SHOW[kind],[markFar,markNear]=WITHIN.roadMarkings;
        rows.push({mesh,position:page.attributes.position,normal:page.attributes.normal,count:page.vertices,bias:material.polygonOffsetUnits,
          surface,coord:page.attributes.aRoadCoord,paint:page.attributes.aRoadPaint,
          pieces:page.pieces.map(piece=>({indices:piece.indices,bounds:piece.sphere,
            visible:()=>pieceShown(page,piece)})),
          valid:()=>mesh.parent===root&&root.parent===scene&&mesh.geometry===geometry&&mesh.material===material,
          enabled:()=>scene.visible&&root.visible&&mesh.visible&&material.visible&&(mesh.layers.mask&1)!==0,
          style:(out,at)=>{
            writeRouteStyle(out,at,material.color,{road:true,near,far,keep:keep.value,boost:roadHighlightGain(kind)*glow.value,
              detail:page.furniture,markNear,markFar,bare:material.userData.roadBare,winter:ROAD_SNOW.value});
            if(procedural)writeRoutePaint(out,at,kind,part,ROAD_SNOW.value);
          },
        });
      }
      if(procedural&&rows.length&&packedMaskSource!==villageTex.value){
        packedMask=packVillageMask(villageTex.value.image,villageGrid.value);packedMaskSource=villageTex.value;
      }
      return {rows,rejected,village:procedural?packedMask:undefined,settled:procedural&&rows.length?packHouseMap():undefined};
    },
  });
}
export function buildRoads({ onFootprint } = {}) {
  network = buildRoadNetwork(D.transport || {}, { project: P, heightAt: heightAtXZ, baseY: SURF, sharp: (x, z) => OWN_ROAD_SCENES.some(s => Math.hypot(x - s.center[0], z - s.center[1]) < s.radius) });
  geometryOptions = { heightAt: heightAtXZ, baseY: SURF, painted };
  const built = buildRoadGeometry(network, { ...geometryOptions, onFootprint, collectBounds: !wholeAtOnce, wanted: wholeAtOnce ? null : kind => !LATER_KINDS.has(kind) });
  geometryStats = built.stats; later = built.later;
  addRoadTiles(built.tiles);
  for (const [key, tile] of later) {
    if (tile.bounds.isEmpty()) { later.delete(key); continue; }
    const work = iterateRoadGeometry(network, { ...geometryOptions, deferredTile: tile, wanted: (kind, k) => k === key, collectLater: false });
    enqueueSceneBuild(tile.bounds.getBoundingSphere(new THREE.Sphere()), () => {
      try {
        const result = work.next();
        if (!result.done) return { done: false, shadowImpact: 'none' };
        const shadowImpact = addRoadTiles(result.value.tiles, { queued: true });
        later.delete(key);
        return { shadowImpact };
      } catch (error) { later.delete(key); throw error; }
    }, () => ({ maxDistance: glow.value > .01 && tile.kind !== 'local' ? Infinity : ROAD_SHOW[tile.kind][0] + LATER_MARGIN }));
  }
  if (ROAD_PAINT.on && batchRoads()) paintRoads(scene, network.routes, { heightAt: heightAtXZ, baseY: SURF, show: ROAD_SHOW, painted, night: NIGHT_POOL_UNIFORMS, now: wholeAtOnce });
  console.info('roads:', roadReport());
  installNativeRoadPages();
  return network;
}
// ---------- the villages' lanes (village-layout.js, laid by settle.js after the roads) ----------
// A lane is one car wide, unmarked, pale concrete and gravel, its edges worn to dust and grass; it lies on the ground
// (no bed of its own) and fades in with the close view (ROAD_SHOW.lane). Each comes into getLanePaths as a route, so the
// close-up ground (near-surface.js) gives it a verge and the plots their ways in.
const LANE_TILE = 2; // (the drawn strip reaches a little past the lane's edge, worn to dust: aRoadCoord.x beyond 1)
export function addLanes(list, { heightAt = heightAtXZ, baseY = SURF, houses = [] } = {}) {
  const tiles = new Map();
  for (const lane of list) {
    const h = lane.half, src = lane.points, pts = [];
    // every .008 along it, with a frame
    for (let i = 1; i < src.length; i++) { const a = src[i - 1], b = src[i], l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(l / .008));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); }
    let s = 0;
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l; p.nx = -p.tz; p.nz = p.tx; p.s = s; p.halfWidth = h; p.structure = 'surface'; p.crossSlope = 0;
      p.y = baseY + Math.max(heightAt(p.x, p.z), heightAt(p.x + p.nx * h, p.z + p.nz * h), heightAt(p.x - p.nx * h, p.z - p.nz * h)) + .0035; });
    lanes.push({ id: lane.id, kind: 'lane', halfWidth: h, points: pts, length: s });
    if (painted(lanes.at(-1))) continue; // (painted with the roads, below)
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], key = Math.floor(a.x / LANE_TILE) + ',' + Math.floor(a.z / LANE_TILE);
      const t = tiles.get(key) || tiles.set(key, { position: [], coord: [], paint: [] }).get(key);
      const at = (p, side) => { const w = h * Math.abs(side), x = p.x + p.nx * w * Math.sign(side), z = p.z + p.nz * w * Math.sign(side);
        return [x, Math.abs(side) > 1 ? Math.min(p.y - .0012, baseY + heightAt(x, z) + .0004) : p.y - .0009 * side * side, z]; };
      const across = [-LANE_SPAN, -1, -.5, 0, .5, 1, LANE_SPAN];
      for (let k = 1; k < across.length; k++) {
        const u0 = across[k - 1], u1 = across[k], p00 = at(a, u0), p01 = at(a, u1), p10 = at(b, u0), p11 = at(b, u1);
        t.position.push(...p00, ...p01, ...p10, ...p01, ...p11, ...p10); // (counter-clockwise seen from above)
        t.coord.push(u0, a.s, u1, a.s, u0, b.s, u1, a.s, u1, b.s, u0, b.s);
        for (let q = 0; q < 6; q++) t.paint.push(0);
      }
    }
  }
  const batched = [];
  for (const [key, t] of tiles) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.position, 3)); g.setAttribute('aRoadCoord', new THREE.Float32BufferAttribute(t.coord, 2));
    g.setAttribute('aRoadPaint', new THREE.Float32BufferAttribute(t.paint, 1)); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    const tile = { key: 'lane:' + key, kind: 'lane', surface: g };
    if (batchRoads()) batched.push(tile); else addTile(tile);
  }
  if (batched.length) addRoadTiles(batched);
  if (ROAD_PAINT.on && batchRoads()) paintRoads(scene, lanes.slice(lanes.length - list.length), { heightAt, baseY, show: ROAD_SHOW, painted, night: NIGHT_POOL_UNIFORMS, now: wholeAtOnce });
  setVillageRoads(houses.length ? houses.map(h => ({ x: h.x, z: h.z })) : list.flatMap(l => l.points));
  console.info('roads: lanes', list.length, 'in', tiles.size, 'tiles');
}
// the centre-line mask: round every village house, out to a little beyond (a village's through road loses its centre
// line where it runs between the houses)
function setVillageRoads(points) {
  if (!points.length) return;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of points) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
  const C = .04, R = .26; x0 -= R; z0 -= R; x1 += R; z1 += R;
  const w = Math.ceil((x1 - x0) / C), hgt = Math.ceil((z1 - z0) / C), data = new Uint8Array(w * hgt * 4), r = Math.ceil(R / C);
  for (const p of points) { const ci = Math.floor((p.x - x0) / C), cj = Math.floor((p.z - z0) / C);
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (i < 0 || j < 0 || i >= w || j >= hgt) continue;
      const d = Math.hypot(i - ci, j - cj) * C, v = Math.round(255 * Math.max(0, Math.min(1, (R - d) / (R * .4)))), o = (j * w + i) * 4; if (v > data[o]) data[o] = v; } }
  const tex = new THREE.DataTexture(data, w, hgt); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  villageTex.value = tex; villageGrid.value.set(x0, z0, w * C, hgt * C); roadRevision++;
}
const ROAD_SNOW = { value: 0 }; // how much snow lies on the roads (their own stretch of the season's arrival)
export const roadWinter = () => ROAD_SNOW.value; // (the painted railways take the same: rail-paint.js)
let lastCellCount = -1, blendedMaterials = 0;
// ROAD_SHOW is exported and its range arrays can be tuned in place.
const lastCellRanges = Object.create(null);
export function updateRoads({ dim = 0, highlight = 0 } = {}) {
  // Batched cells are append-only with fixed world bounds. Their distance
  // gates depend on eye position and the highlight threshold, not orientation.
  let sameCellView = lastCellCount >= 0 && eye.value.equals(camera.position) &&
    (glow.value > .01) === (highlight > .01);
  for (const kind in ROAD_SHOW) {
    const range = ROAD_SHOW[kind][0];
    if (lastCellRanges[kind] !== range) {
      lastCellRanges[kind] = range;
      sameCellView = false;
    }
  }
  eye.value.copy(camera.position); keep.value = 1 - .72 * dim; glow.value = highlight;
  // the roads whiten with the land around them, at their own time in the season's arrival (motion-law.js SEASON_ARRIVAL)
  // Materials are appended during streaming. Revisit the whole list only
  // when the blend changes; otherwise catch up any new entries once.
  const snow = seasonTransition.parts.roads[3];
  if (snow !== ROAD_SNOW.value) blendedMaterials = 0;
  for (; blendedMaterials < roadMaterials.length; blendedMaterials++) {
    const m = roadMaterials[blendedMaterials];
    m.color.copy(m.userData.roadColors[0]).lerp(m.userData.roadColors[1], snow);
  }
  ROAD_SNOW.value = snow;
  updateRoadPaint(camera, { show: ROAD_SHOW, winter: snow, dim, glow: highlight, height: renderer.domElement?.clientHeight || globalThis.innerHeight || 800 });
  groups.forEach(updateRoadGroup);
  // Keep uniforms, non-batched meshes and the per-pass frustum selection live.
  const start = sameCellView ? lastCellCount : 0;
  lastCellCount = roadCells.length;
  if (start === lastCellCount) return;
  let changed = false, shadowChanged = false;
  for (let i = start; i < lastCellCount; i++) {
    const cell = roadCells[i];
    const before = cell.visible && cell.casts;
    changed = updateRoadCell(cell) || changed;
    // The piece doesn't move: the same world bound covers old depth on
    // removal and new depth on insertion. Colour-only changes just reindex.
    shadowChanged ||= before !== (cell.visible && cell.casts) && roadCellAffectsShadow(cell);
  }
  // A camera crossing changes visibility, not the vertices. Both stock
  // passes reselect their own indices; makeRouteFrame refreshes the native
  // indirect counts via piece.cell without dropping the resident atlas.
  if (changed) roadVisibilityRevision++;
  if (shadowChanged) invalidateShadows();
}
function updateRoadCell(cell) {
  const distance = camera.position.distanceTo(cell.bounds.center) - cell.bounds.radius;
  const visible = distance < ROAD_SHOW[cell.kind][0] || (glow.value > .01 && cell.kind !== 'local');
  const furniture = distance < WITHIN.roadFurniture, casts = furniture && roadCasts(cell.kind, distance);
  const changed = visible !== cell.visible || furniture !== cell.furniture || casts !== cell.casts;
  cell.visible = visible; cell.furniture = furniture; cell.casts = casts;
  return changed;
}
// An ordinary road casts its shadow only where it is drawn whole (ROAD_SHOW's nearer number): a shadow laid before the
// road has dithered in would show as a dark line with no road. Expressways and lanes as before.
const roadCasts = (kind, distance) => (kind !== 'national' && kind !== 'local') || distance < ROAD_SHOW[kind][1];
function updateRoadGroup(group) {
  const bounds = group.userData.bounds, distance = camera.position.distanceTo(bounds.center) - bounds.radius;
  group.visible = distance < ROAD_SHOW[group.userData.roadClass][0] || (glow.value > .01 && group.userData.roadClass !== 'local');
  const furniture = distance < WITHIN.roadFurniture;
  for (const mesh of group.children) {
    const part = mesh.userData.part;
    if (part === 'stone' || part === 'rail' || part === 'dark' || part === 'apron') mesh.visible = furniture;
    mesh.castShadow = part !== 'dark' && furniture && roadCasts(group.userData.roadClass, distance);
  }
}
