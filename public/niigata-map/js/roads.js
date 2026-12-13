import { ART } from './art.js';
import { seasonTransition } from './season-blend.js';
import { releaseAfterUpload } from './release.js';
import * as THREE from 'three';
import { scene, camera, P, SURF } from './scene.js';
import { D } from './data.js';
import { S } from './state.js';
import { heightAtXZ } from './relief.js';
import { buildRoadNetwork } from './road-network.js';
import { OWN_ROAD_SCENES } from './near-scenes.js';
import { NEAR_SWAP } from './fade.js';
import { buildRoadGeometry, iterateRoadGeometry } from './road-geometry.js';
import { progressiveBuilds, enqueueSceneBuild } from './scene-builds.js';
import { nameLayer } from './far-layers.js';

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
export const roadReport = () => ({ ...network.stats, ...geometryStats, tiles: groups.length, tilesWaiting: later.size,
  routes: network.routes.length, expressways: network.routes.filter(r => r.kind === 'expressway').length,
  national: network.routes.filter(r => r.kind === 'national').length });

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
export const ROAD_NEAR = Object.freeze({ near: [9, 3.6], asphalt: { expressway: 0xa5a39b, national: 0x9a9890, local: 0xc4bfae, lane: 0xa3a199 }, dust: 0xb9ae93, moss: 0xa3a37f, concrete: 0xbab7ac, metre: .0085 });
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
        roadMat=mix(roadMat,${glsl(N.dust)},smoothstep(.6+.24*fine,1.02,across)*${local ? '.7' : '.55'});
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
  const summer = { surface: paving, apron: paving, shoulder: 0xc3bca2, bed: 0xa4a18f, stone: 0xa4a18f, rail: 0xd5d1c1, dark: 0x25302e };
  const winter = { surface: winterPaving, apron: winterPaving, shoulder: 0xd8dcd6, bed: 0xa6ada9, stone: 0xa6ada9, rail: 0xd5d9d2, dark: 0x25302e };
  const m = new THREE.MeshStandardMaterial({ color: summer[part], roughness: .96, metalness: 0,
    side: part === 'surface' ? THREE.FrontSide : THREE.DoubleSide,
    transparent: false, opacity: 1, depthWrite: true,
    polygonOffset: true, polygonOffsetFactor: surface ? -3 : -2, polygonOffsetUnits: surface ? -3 : -2 });
  m.userData.roadColors = [new THREE.Color(summer[part]), new THREE.Color(winter[part])];
  m.color.copy(m.userData.roadColors[0]).lerp(m.userData.roadColors[1], seasonTransition.parts.roads[3]);
  m.onBeforeCompile = shader => {
    shader.uniforms.uNearEye = NEAR_SWAP.uNearEye; shader.uniforms.uNearRange = NEAR_SWAP.uNearRange;
    shader.uniforms.uRoadEye = eye; shader.uniforms.uRoadKeep = keep; shader.uniforms.uRoadGlow = glow; shader.uniforms.uRoadSnow = ROAD_SNOW;
    shader.uniforms.uRoadVillage = villageTex; shader.uniforms.uRoadVillageGrid = villageGrid;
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
      centre=divider;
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
  scene.add(group); groups.push(group); updateRoadGroup(group); nameLayer(group, 'routes');
}
export function buildRoads({ onFootprint } = {}) {
  network = buildRoadNetwork(D.transport || {}, { project: P, heightAt: heightAtXZ, baseY: SURF, sharp: (x, z) => OWN_ROAD_SCENES.some(s => Math.hypot(x - s.center[0], z - s.center[1]) < s.radius) });
  geometryOptions = { heightAt: heightAtXZ, baseY: SURF };
  const built = buildRoadGeometry(network, { ...geometryOptions, onFootprint, collectBounds: !wholeAtOnce, wanted: wholeAtOnce ? null : kind => !LATER_KINDS.has(kind) });
  geometryStats = built.stats; later = built.later;
  built.tiles.forEach(addTile);
  for (const [key, tile] of later) {
    if (tile.bounds.isEmpty()) { later.delete(key); continue; }
    const routes = network.routes.filter(route => tile.routes.has(route));
    const work = iterateRoadGeometry(network, { ...geometryOptions, routes, wanted: (kind, k) => k === key, collectLater: false });
    enqueueSceneBuild(tile.bounds.getBoundingSphere(new THREE.Sphere()), () => {
      try {
        const result = work.next(); if (!result.done) return false;
        result.value.tiles.forEach(addTile);
      } catch (error) { later.delete(key); throw error; }
      later.delete(key);
    }, () => ({ maxDistance: glow.value > .01 && tile.kind !== 'local' ? Infinity : ROAD_SHOW[tile.kind][0] + LATER_MARGIN }));
  }
  console.info('roads:', roadReport());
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
  for (const [key, t] of tiles) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.position, 3)); g.setAttribute('aRoadCoord', new THREE.Float32BufferAttribute(t.coord, 2));
    g.setAttribute('aRoadPaint', new THREE.Float32BufferAttribute(t.paint, 1)); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    addTile({ key: 'lane:' + key, kind: 'lane', surface: g });
  }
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
  villageTex.value = tex; villageGrid.value.set(x0, z0, w * C, hgt * C);
}
const ROAD_SNOW = { value: 0 }; // how much snow lies on the roads (their own stretch of the season's arrival)
export function updateRoads({ dim = 0, highlight = 0 } = {}) {
  eye.value.copy(camera.position); keep.value = 1 - .72 * dim; glow.value = highlight;
  // the roads whiten with the land around them, at their own time in the season's arrival (motion-law.js SEASON_ARRIVAL)
  for (const m of roadMaterials) m.color.copy(m.userData.roadColors[0]).lerp(m.userData.roadColors[1], seasonTransition.parts.roads[3]);
  ROAD_SNOW.value = seasonTransition.parts.roads[3];
  groups.forEach(updateRoadGroup);
}
function updateRoadGroup(group) {
  const bounds = group.userData.bounds, distance = camera.position.distanceTo(bounds.center) - bounds.radius;
  group.visible = distance < ROAD_SHOW[group.userData.roadClass][0] || (glow.value > .01 && group.userData.roadClass !== 'local');
  for (const mesh of group.children) {
    const part = mesh.userData.part;
    if (['stone', 'rail', 'dark', 'apron'].includes(part)) mesh.visible = distance < WITHIN.roadFurniture;
    mesh.castShadow = part !== 'dark' && distance < WITHIN.roadFurniture;
  }
}
