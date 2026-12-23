import { fadeNodes } from './map-material-nodes.js';
// Dithered fade: things appear and disappear in place, at full size, by filling in (or thinning out) a fine
// pattern of pixels — the way games hide detail changing, instead of stretching or popping. No transparency, so no
// sorting cost. Each object carries a fade 0..1; instanced meshes may also give every instance its own delay
// (attribute aDelay, 0..0.6), so the houses and trees of one block don't all arrive at the same moment.
// A fading object gets its own copy of each material (sharing the colour, so seasonal tints still apply):
// a shared material would keep one fade value for every object drawn with it.
// A close-up's pieces may also carry a hole (FADE_HOLE): while the place's own model is still drawn bigger than life it
// covers part of its neighbourhood, so whatever stands under it stays hidden until the model has come down past it.
// The hole is the model's own outline: up to four flat boxes (one per part) inside a circle, all in the model's own
// space (uHoleInv takes map → model, uHoleK is its scale); merged houses and lanes carry their own middle and size
// (attribute aHome: x, z, radius), instanced trees use their own position and uHoleTree. Their shadows go with them.
import * as THREE from 'three';
import { CITY_VIEW_REGION, CITY_VIEW_UNIFORMS } from './city-view.js';
import { CITY_REGION_UNIFORMS } from './city-regions.js';
import { CITY_LANDMARK_UNIFORMS } from './city-landmark.js';
import { PIXELS, HOUSE_SIZE, PLACE_HOLES } from './show-law.js';
import { STAGE_ENTRY, RISE_BACK } from './motion-law.js';
import { NEAR_SCENE_GLSL } from './near-scenes.js';
const patched = new WeakSet();
// map-wide houses and trees are drawn icon-sized from afar and shrink toward a truer size up close (main.js sets this),
// each about its own base, so they match the close-ups they stand beside
export const SHRINK = { value: 1 };
export const CITY_DISTANCE = { value: 85 };
// A house with a close-up form (near-houses.js) is drawn in both forms; each instance shows one of them by its own
// distance from the camera: the close-up form nearer than uNearRange.x, the plain one beyond uNearRange.y. Between the
// two they change places pixel by pixel: every pixel of the pattern shows the one or the other (FADE_INVERSE: the
// plain form takes exactly the pixels the close-up form leaves), so there is never a hole and never both at once, and
// the change is done within the middle of the range (SWAP_BAND). A place's two forms do the same (sight-near.js).
// (The eye is a uniform of its own: in the shadow pass the camera is the sun.)
export const SWAP_BAND = Object.freeze([.3, .7]);
export const NEAR_SWAP = { uNearEye: { value: new THREE.Vector3() }, uNearRange: { value: new THREE.Vector2(-2, -1) } };

const cityRegion = CITY_VIEW_REGION;
const cityViewVertex = `
#ifdef CITY_VIEW
uniform float uCityViewStrength, uCityHouseScaleY, uCityTreeScale, uCityViewPixelScale, uCityViewProportions, uHouseTypify;
uniform vec3 uCityViewCameraPosition, uCityViewForward;
uniform vec3 uPlaceHoles[${PLACE_HOLES}];
uniform float uCityLandmarkBlend;
uniform vec4 uCityLandmarkBoxes[3];
#ifdef CITY_VIEW_DETAIL
attribute float aCityDetailHeight;
#endif
vec3 cityViewOrigin() {
  #ifdef USE_INSTANCING
    return (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
  #else
    return modelMatrix[3].xyz;
  #endif
}
float cityViewWeight(vec3 origin) {
  vec2 delta = (origin.xz - vec2(${cityRegion.x.toFixed(8)}, ${cityRegion.z.toFixed(8)}))
    / vec2(${cityRegion.radiusX.toFixed(8)}, ${cityRegion.radiusZ.toFixed(8)});
  return uCityViewStrength * (1. - smoothstep(1., ${(1 + cityRegion.feather).toFixed(8)}, length(delta)));
}
float cityLandmarkClearance(vec2 origin) {
  float gap = 1e5;
  for (int i = 0; i < 3; i++) {
    vec4 box = uCityLandmarkBoxes[i];
    gap = min(gap, length(max(max(box.xy - origin, origin - box.zw), 0.)));
  }
  return mix(1., smoothstep(.015, .085, gap), smoothstep(0., .35, uCityLandmarkBlend));
}
#endif
`;
const cityViewStart = `
#ifdef CITY_VIEW
  vec3 cvOrigin = cityViewOrigin();
  float cvWeight = cityViewWeight(cvOrigin);
  vec3 cvScale = vec3(1.);
  #ifdef CITY_VIEW_HOUSE
    cvScale.y = mix(1., uCityHouseScaleY, cvWeight);
    #ifdef CITY_REGION_MEMBER
      cvScale.y = mix(cvScale.y, 1., aCityRegion);
    #endif
    cvScale *= uHouseTypify; // fewer, larger houses between the full town and the patch (scale-law.js houseTypify)
  #endif
  #ifdef CITY_VIEW_TREE
    #ifdef FADE_SHRINK
      cvScale = vec3(mix(uShrink, uCityTreeScale, cvWeight * uCityViewProportions) / max(.001, uShrink));
    #else
      cvScale = vec3(mix(1., uCityTreeScale, cvWeight));
    #endif
  #endif
#endif
`;

export function fadeMat(m, fade = { value: 1 },objectFade=false) {
  if (patched.has(m)) return m; patched.add(m);
  m.userData.fade = fade; const hole = m.userData.hole;
  const prev = m.onBeforeCompile, previousKey = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    fadeNodes(sh,{rise:RISE_BACK,veil:STAGE_ENTRY.veil,swap:SWAP_BAND,region:cityRegion,mark:PIXELS.mark,houseSize:HOUSE_SIZE,holeCount:PLACE_HOLES,objectFade});
    sh.uniforms.uFade = fade; sh.uniforms.uShrink = SHRINK; sh.uniforms.uCityDistance = CITY_DISTANCE; if (hole) Object.assign(sh.uniforms, hole);
    Object.assign(sh.uniforms, CITY_VIEW_UNIFORMS);
    Object.assign(sh.uniforms, CITY_REGION_UNIFORMS);
    Object.assign(sh.uniforms, CITY_LANDMARK_UNIFORMS);
    Object.assign(sh.uniforms, NEAR_SWAP);
    // (a house that a widened railway or road reaches sinks into the ground over a short stretch of zoom and is then
    // gone: it used to thin out through a wide band, and stood half there as a dotted ghost)
    sh.vertexShader = NEAR_SCENE_GLSL + 'uniform float uFade, uShrink, uCityDistance; uniform vec4 uSceneClear; uniform vec3 uSceneEdge;\nuniform vec3 uNearEye; uniform vec2 uNearRange;\n#ifdef FADE_CITY\nattribute float aCityLimit;\n#endif\n#ifdef FADE_HOLE\nuniform mat4 uHoleInv;\nuniform vec4 uHoleBox[ 4 ];\nuniform vec3 uHoleC;\nuniform float uHoleK, uHoleTree;\n#endif\nattribute float aDelay;\nattribute vec3 aHome;\nvarying float vVis;\n#if defined( FADE_RISE ) && ! defined( USE_INSTANCING )\nattribute float aBase;\n#endif\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n#ifdef FADE_SHRINK\n transformed *= uShrink;\n#endif\n#ifdef USE_INSTANCING\n vVis = clamp( ( uFade * 1.6 - aDelay ) / .4, 0.0, 1.0 );\n#else\n vVis = uFade;\n#endif\n#ifdef FADE_CITY\n float cityStand = 1. - smoothstep(aCityLimit * .95, aCityLimit, uCityDistance);\n transformed.y *= cityStand;\n vVis *= step(.02, cityStand);\n#endif' +
      '\n#if defined( NEAR_SWAP ) && defined( USE_INSTANCING )\n vec3 nearO = ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz;\n float nearK = nearStep( 1. - smoothstep( uNearRange.x, uNearRange.y, distance( nearO, uNearEye ) ), nearO.xz ) * nearSceneKeep( nearO.xz );\n#ifdef NEAR_SWAP_FINE\n vVis *= smoothstep( ' + SWAP_BAND[0].toFixed(2) + ', ' + SWAP_BAND[1].toFixed(2) + ', nearK );\n#else\n vVis *= 1. - smoothstep( ' + SWAP_BAND[0].toFixed(2) + ', ' + SWAP_BAND[1].toFixed(2) + ', nearK );\n#endif\n#endif' +
      // a thing that rises out of the ground as it arrives (motion-law.js STAGE_ENTRY): its fade is how far along it is
      `\n#ifdef FADE_RISE\n float riseX = uFade * uFade * ( 3. - 2. * uFade ) - 1.;\n float riseH = 1. + ${(RISE_BACK + 1).toFixed(6)} * riseX * riseX * riseX + ${RISE_BACK.toFixed(6)} * riseX * riseX;\n` +
      `#ifdef USE_INSTANCING\n transformed.y *= riseH;\n#else\n transformed.y = aBase + ( transformed.y - aBase ) * riseH;\n#endif\n vVis = smoothstep( 0., ${STAGE_ENTRY.veil.toFixed(3)}, uFade );\n#endif` +
      // a close-up thing of the ground (grass, street furniture, the water's edge) is drawn only in a close-up scene (near-scenes.js)
      '\n#ifdef NEAR_SCENE\n#ifdef USE_INSTANCING\n vVis *= nearSceneKeep( ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xz );\n#else\n vVis *= nearScene( ( modelMatrix * vec4( transformed, 1. ) ).xz );\n#endif\n#endif' +
      // where a close-up scene stands (city-view.js uSceneClear) the map's own small things are not drawn, only the scene's
      '\n#ifndef SCENE_OWN\n#ifdef USE_INSTANCING\n vec4 scw = modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. );\n#else\n vec4 scw = modelMatrix * vec4( transformed, 1. );\n#endif\n' +
      ' if ( uSceneClear.z > 0. && length( scw.xz - uSceneClear.xy ) < uSceneClear.z && dot( scw.xz, uSceneEdge.xy ) <= uSceneEdge.z ) vVis = 0.;\n#endif' +
      '\n#ifdef FADE_HOLE\n#ifdef USE_INSTANCING\n vec4 hw = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); float hr = uHoleTree;\n#else\n vec4 hw = modelMatrix * vec4( aHome.x, 0.0, aHome.y, 1.0 ); float hr = aHome.z;\n#endif\n' +
      ' vec2 hl = ( uHoleInv * hw ).xz; float hd = 1e5;\n for ( int i = 0; i < 4; i ++ ) hd = min( hd, length( max( max( uHoleBox[ i ].xy - hl, hl - uHoleBox[ i ].zw ), 0.0 ) ) );\n' +
      ' hd = max( hd, length( hl - uHoleC.xy ) - uHoleC.z );\n vVis *= smoothstep( 0.0, 0.012, hd * uHoleK - hr );\n#endif');
    sh.vertexShader = `
      uniform float uCityRegionDetail;
      #ifdef CITY_REGION_MEMBER
      attribute float aCityRegion;
      varying float vCityRegion;
      #endif
    ` + cityViewVertex + sh.vertexShader
      .replace('void main() {', 'void main() {\n' + cityViewStart)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n#ifdef CITY_VIEW\n objectNormal /= cvScale;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef CITY_VIEW\n transformed *= cvScale;\n#endif\n#ifdef CITY_REGION_MEMBER\n vCityRegion = aCityRegion;\n#endif')
      .replace('#include <project_vertex>', `
        #if defined(CITY_VIEW_HOUSE) || defined(CITY_VIEW_TREE)
          vVis *= cityLandmarkClearance(cvOrigin.xz);
        #endif
        #ifdef CITY_VIEW_HOUSE
          // a house too small on screen to be a mark is not drawn: the town's ground colour stands for it (show-law.js)
          float housePixels = ${HOUSE_SIZE.toFixed(4)} * uCityViewPixelScale / max(.01, dot(cvOrigin - uCityViewCameraPosition, uCityViewForward));
          vVis *= smoothstep(${PIXELS.mark[0].toFixed(1)}, ${PIXELS.mark[1].toFixed(1)}, housePixels);
          // a house under a place's model, as large as that model is drawn now, is not drawn (show-law.js)
          for (int i = 0; i < ${PLACE_HOLES}; i++) {
            vec3 hole = uPlaceHoles[i];
            if (hole.z > 0.) vVis *= step(.03, length(cvOrigin.xz - hole.xy) - hole.z); // there or not: a soft edge left a ring of half-drawn, dotted houses
          }
          // of the larger houses one in uHouseTypify² is kept, the same ones for a house's walls and its roof
          float houseKeep = 1. / (uHouseTypify * uHouseTypify), houseLot = fract(sin(dot(cvOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);
          vVis *= 1. - smoothstep(houseKeep - .03, houseKeep + .03, houseLot) * step(1.001, uHouseTypify);
        #endif
        #ifdef CITY_VIEW_DETAIL
          float cvDepth = max(.01, dot(cvOrigin - uCityViewCameraPosition, uCityViewForward));
          float cvPixels = aCityDetailHeight * cvScale.y * uCityViewPixelScale / cvDepth;
          float cvDetail = cvWeight;
          #ifdef CITY_REGION_MEMBER
            cvDetail = mix(cvDetail, uCityRegionDetail, aCityRegion);
          #endif
          vVis *= cvDetail * smoothstep(6., 16., cvPixels);
        #endif
        #include <project_vertex>
        #ifdef NEAR_SWAP_FINE
          if (vVis <= 0.) gl_Position = vec4(2., 2., 2., 1.); // not there: no triangles to fill
        #endif`);
    sh.fragmentShader = `varying float vVis;
      #ifdef CITY_REGION_MEMBER
        varying float vCityRegion;
        uniform float uCityRegionDistrict;
      #endif
      ` + sh.fragmentShader.replace('void main() {',
      `void main() {
  float coverage = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  #ifdef FADE_INVERSE
    if (vVis < 1.0 && coverage < 1.0 - vVis) discard; // (the pixels its other form leaves)
  #else
    if (vVis < 1.0 && coverage >= vVis) discard;
  #endif
  #ifdef CITY_REGION_MEMBER
    if (vCityRegion > .5) {
      #ifdef CITY_REGION_COARSE
        if (coverage < uCityRegionDistrict) discard;
      #else
        if (coverage >= uCityRegionDistrict) discard;
      #endif
    }
  #endif`);
  };
  m.customProgramCacheKey = () => 'fade:city-regions:marks:typify:holes:rise:near:inverse:scene:' + (objectFade?'object:':'') + previousKey;
  m.needsUpdate = true;
  return m;
}
const flags = (c, o) => {
  const role = o.userData.cityViewRole || c.userData.cityViewRole;
  const regionalRole = o.userData.cityRegionalRole || c.userData.cityRegionalRole;
  const detail = !!o.geometry?.attributes.aCityDetailHeight;
  // (glass in walls that the native house layer draws, part-house-panes.js: that layer clears no house out of a landmark's
  // or a scene's way, so its glass must not go either, or the walls stand with empty windows)
  const nativeWalls = !!o.userData.nativeWalls;
  if (role) o.userData.cityViewRole = role;
  if (regionalRole) o.userData.cityRegionalRole = regionalRole;
  c.defines = { ...c.defines,
    ...(o.userData.shrink && { FADE_SHRINK: '' }),
    ...(o.userData.hole && { FADE_HOLE: '' }),
    ...(o.userData.rise && { FADE_RISE: '' }),
    ...(o.userData.nearSwap && { NEAR_SWAP: '' }),
    ...((o.userData.sceneOwn || nativeWalls) && { SCENE_OWN: '' }),
    ...(o.userData.nearSwap === 'fine' && { NEAR_SWAP_FINE: '' }),
    ...(o.userData.nearScene && { NEAR_SCENE: '' }),
    ...((o.userData.nearSwap === 'plain' || o.userData.fadeInverse) && { FADE_INVERSE: '' }),
    ...(o.geometry?.attributes.aCityLimit && { FADE_CITY: '' }),
    ...(o.geometry?.attributes.aCityRegion && { CITY_REGION_MEMBER: '' }),
    ...(regionalRole === 'coarse' && { CITY_REGION_COARSE: '' }),
    ...((role || detail) && !nativeWalls && { CITY_VIEW: '' }),
    ...(role === 'house' && !nativeWalls && { CITY_VIEW_HOUSE: '' }),
    ...(role === 'tree' && { CITY_VIEW_TREE: '' }),
    ...(detail && { CITY_VIEW_DETAIL: '' }) };
  c.userData.hole = o.userData.hole;
  // The house shader only lifts its height slightly; its culling envelope includes that lift.
  if (role === 'house' && !o.userData.cityViewBounds) {
    if (o.isInstancedMesh) {
      if (!o.boundingSphere) o.computeBoundingSphere();
      if (o.boundingSphere) o.boundingSphere.radius += .1 * (o.boundingSphere.radius + Math.abs(o.boundingSphere.center.y));
    }
    o.userData.cityViewBounds = true;
  }
  return c;
};
const fadeSources = new WeakMap();
export const plainPlaceFadeSource = material => fadeSources.get(material);
const own = (m, o, objectFade=false) => { const c = m.clone(); c.color = m.color; c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; fadeMat(flags(c, o),undefined,objectFade);
  if (!objectFade && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && Object.keys(c.defines ?? {}).every(k=>['STANDARD','FADE_RISE','FADE_INVERSE'].includes(k)) && !c.userData.hole) {
    fadeSources.set(c, {source:m, version:c.version, compile:c.onBeforeCompile});
  }
  return c; }; // keeps any shader patch (water.js)
const SHARE_HOUSE_MATERIALS = !!globalThis.location && new URLSearchParams(location.search).get('housematerials') !== 'off';
const staticFades = new WeakMap(), staticDepths = new WeakMap(), tileFades=new WeakMap();
function staticFade(m,o,objectFade=false) {
  const map=objectFade?tileFades:staticFades;
  const made = own(m,o,objectFade); // computes the correct per-mesh culling envelope, too
  const key = JSON.stringify(made.defines);
  let variants = map.get(m);
  if (!variants) map.set(m,variants=new Map());
  if (!variants.has(key)) variants.set(key, made);
  else made.dispose();
  return variants.get(key);
}
// Ordinary pieces of one landmark have one fade clock. Share one converted
// material per source *within that group*, not across landmarks. Stock Three
// still separates geometry layouts, and each mesh still supplies its matrix.
const landmarkFades = new WeakMap(), landmarkOwners = new WeakMap(), landmarkDepths = new WeakMap();
function canShareLandmarkFade(o, m, owned = null) {
  const u = o.userData, a = o.geometry?.attributes;
  const ownDepth = !o.customDepthMaterial || (owned?.rise && o.customDepthMaterial === landmarkDepths.get(o.material));
  return m?.isMaterial && !m.isNodeMaterial && !m.transparent && !o.isInstancedMesh && !o.isBatchedMesh && !o.isSkinnedMesh &&
    ownDepth && !o.customDistanceMaterial && u.seasonWeight === undefined && !u.hole && !u.shrink &&
    !u.nearSwap && !u.nearScene && !u.sceneOwn && !u.fadeInverse && !u.cityViewRole && !u.cityRegionalRole &&
    !m.userData.cityViewRole && !m.userData.cityRegionalRole && !a?.aCityLimit && !a?.aCityRegion && !a?.aCityDetailHeight;
}
function landmarkFade(root, source, mesh) {
  let buckets = landmarkFades.get(root);
  if (!buckets) landmarkFades.set(root, buckets = [new WeakMap(), new WeakMap()]);
  const materials = buckets[mesh.userData.rise ? 1 : 0];
  let material = materials.get(source);
  if (!material) materials.set(source, material = own(source, mesh));
  landmarkOwners.set(mesh, { root, source, rise: !!mesh.userData.rise });
  return material;
}
export function setLandmarkFade(root, v) { setFade(root, v, root); }

// Permanent tiles use one material per shader variant. Any later request to
// change fade/season clones back to private materials before writing uniforms.
export function setFade(obj, v, landmark = null) {
  obj.visible = v > 0 && (obj.userData.seasonWeight ?? 1) > 0;
  obj.traverse(o => {
    if (!o.isMesh) return;
    const owned = landmarkOwners.get(o);
    const sourceMaterial = o.userData.fixedFadeSource || owned?.source || o.material;
    const shareLandmark = landmark && canShareLandmarkFade(o, sourceMaterial, owned);
    if (owned && (!shareLandmark || owned.root !== landmark || owned.rise !== !!o.userData.rise)) {
      o.material = owned.source; delete o.userData.fade; landmarkOwners.delete(o);
      if (owned.rise) o.customDepthMaterial = null;
    }
    const share = SHARE_HOUSE_MATERIALS && v === 1 && o.isInstancedMesh && o.userData.tier === 'always' &&
      sourceMaterial?.userData?.cityViewRole === 'house' && o.userData.seasonWeight === undefined && !o.userData.hole;
    if (o.userData.fixedFadeSource && !share) {
      o.material = o.userData.fixedFadeSource; delete o.userData.fixedFadeSource; delete o.userData.fade;
    }
    if (o.userData.fade === undefined) {
      if (share) { o.userData.fixedFadeSource = o.material; o.material = staticFade(o.material, o); }
      else if (o.userData.tileObjectFade) o.material=staticFade(o.material,o,true);
      else if (shareLandmark) o.material = landmarkFade(landmark, sourceMaterial, o);
      else o.material = Array.isArray(o.material) ? o.material.map(m => own(m, o)) : own(o.material, o);
      o.userData.shadow ??= o.castShadow;
      // the shadow follows too: thinned with the fade, cut by the hole, shrunk with SHRINK (else it is cast at full size)
      const source = [o.material].flat()[0];
      if (o.userData.hole || o.userData.shrink || o.userData.rise || o.userData.nearScene || o.geometry?.attributes.aCityLimit || o.userData.cityViewRole || o.geometry?.attributes.aCityDetailHeight) {
        let depth = share ? staticDepths.get(source) : shareLandmark ? landmarkDepths.get(source) : null;
        if (!depth) {
          depth = fadeMat(flags(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), o),source.userData.fade,!!o.userData.tileObjectFade);
          if (share) staticDepths.set(source, depth);
          else if (shareLandmark) landmarkDepths.set(source, depth);
        }
        o.customDepthMaterial = depth;
      }
    }
    o.userData.fade = v; const visible = v * (o.userData.seasonWeight ?? 1);
    if(o.userData.tileObjectFade)o.userData.tileFadeDraw=visible;
    else (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.userData.fade.value = visible; });
    o.castShadow = o.userData.shadow && visible > .6;
  });
  obj.userData.fade = v;
}


// Everything in obj rises out of the ground under it as it fades in, and sinks into it as it fades out (the vertex
// shader above; motion-law.js STAGE_ENTRY). groundY(x, z) is the ground's height on the map. Call before its first setFade.
const riseAt = new THREE.Vector3();
export function riseFromGround(obj, groundY) {
  obj.updateWorldMatrix(true, true);
  obj.traverse(o => {
    if (!o.isMesh) return;
    for (let p = o; p && p !== obj; p = p.parent) if (p.userData.anim) return; // a moving part keeps its own motion
    o.userData.rise = true; if (o.isInstancedMesh) return; // an instance rises from its own foot
    const position = o.geometry.attributes.position, base = new Float32Array(position.count), e = o.matrixWorld.elements, tall = Math.hypot(e[4], e[5], e[6]) || 1;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i); riseAt.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      base[i] = Math.min(y, y - (riseAt.y - groundY(riseAt.x, riseAt.z)) / tall); // (what hangs below the ground stays where it is)
    }
    o.geometry = o.geometry.clone(); o.geometry.setAttribute('aBase', new THREE.BufferAttribute(base, 1));
  });
}

// Seasonal presence multiplies the distance fade; it never scales the map-space positions inside a tile.
export function setSeasonWeight(obj, value) {
  value = Math.max(0, Math.min(1, value));
  if (Math.abs((obj.userData.seasonWeight ?? 1) - value) < .0001) return;
  obj.traverse(o => { o.userData.seasonWeight = value; });
  setFade(obj, obj.userData.fade ?? 0);
}
