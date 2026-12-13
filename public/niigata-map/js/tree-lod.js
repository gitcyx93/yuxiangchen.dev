// Geometry / octahedral-atlas transition. Complementary screen-door coverage
// avoids transparent sorting, double-dark crowns and per-tree popping.
import * as THREE from 'three';
import { TREE_SHAPE_GLSL, TREE_LOD, treeDetailScale, TREE_CLOSE_VS, TREE_CLOSE_FS, TREE_CHERRY_GLSL } from './nature-species.js';
import { PIXELS, TREE_THINNING, TREE_LOT, markKind } from './show-law.js';
import { CITY_VIEW_UNIFORMS } from './city-view.js';
export { TREE_LOD };
// The form a tree is drawn in (show-law.js rule 1, as the houses in fade.js). A tree too small on screen to be a mark is
// not drawn: the ground's wood colour stands for it. Between every tree and none, each tree left is drawn uTreeTypify
// times its size (scale-law.js treeTypify) and the others step out one by one, each at its own zoom level.
// Returns how much of the tree is drawn: 0 none, 1 all of it, between the two a thinning pattern of pixels.
// uCloseRange: where the close form takes over from the downloaded one (nature-species.js TREE_CLOSE; near-trees.js sets it)
export const TREE_FORM_UNIFORMS = { uCloseRange: { value: new THREE.Vector2(0, 0) }, uTreeTypify: { value: 1 }, uShowFocal: CITY_VIEW_UNIFORMS.uCityViewPixelScale, uViewForward: CITY_VIEW_UNIFORMS.uCityViewForward, uSceneClear: CITY_VIEW_UNIFORMS.uSceneClear, uSceneEdge: CITY_VIEW_UNIFORMS.uSceneEdge };
export const TREE_FORM_GLSL = `
uniform float uTreeTypify, uShowFocal; uniform vec3 uViewForward; uniform vec4 uSceneClear; uniform vec3 uSceneEdge;
float treeShown( vec3 p, vec3 eye, float size, float tone ) {
  if ( uSceneClear.z > 0. && tone < 100. && length( p.xz - uSceneClear.xy ) < uSceneClear.z && dot( p.xz, uSceneEdge.xy ) <= uSceneEdge.z ) return 0.; // (city-view.js uSceneClear; the scene's own trees carry 100 more)
  float pixels = size * uShowFocal / max( .01, dot( p - eye, uViewForward ) );
  float lot = fract( tone * ${TREE_LOT.toFixed(2)} );
  float kept = 1. - smoothstep( pow( uTreeTypify, ${(-TREE_THINNING * 1.15).toFixed(2)} ), pow( uTreeTypify, ${(-TREE_THINNING * .85).toFixed(2)} ) + 1e-4, lot );
  return smoothstep( ${PIXELS.mark[0].toFixed(1)}, ${PIXELS.mark[1].toFixed(1)}, pixels ) * kept;
}
`;
export const LOD_GLSL = `
${TREE_SHAPE_GLSL}
uniform vec3 uViewPos;
uniform float uNearEnabled;
float nearTree( vec3 p, float size ) { return uNearEnabled * ( 1. - smoothstep( ${TREE_LOD.start.toFixed(1)}, ${TREE_LOD.end.toFixed(1)}, distance( uViewPos, p ) / treeDetailScale(size) ) ); }
float lodNoise() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) ); }
`;
const ATTRS = `
${TREE_SHAPE_GLSL}
attribute vec3 aPos, aNrm; attribute vec4 aInfo; attribute float aLow;
uniform float uShrink, uLowGrow; uniform vec3 uViewPos;
varying vec4 vInfo; varying vec3 vNrm, vWorld; varying float vYaw, vShown;
varying vec3 vMeshNormal, vData; varying float vClose;
${TREE_FORM_GLSL}
${TREE_CLOSE_VS}
`;
const TRANSFORM = `
float size = aInfo.x * mix( 1., uShrink * uLowGrow, aLow );
vShown = treeShown( aPos, uViewPos, size, aInfo.z ); vClose = treeClose( aPos, uViewPos, size ); size *= uTreeTypify;
float yaw = fract( aInfo.z * 13.7 ) * 6.2832, c = cos( yaw ), s = sin( yaw );
vec3 stretched = position * treeShape(aInfo.z);
vec3 world = aPos + vec3( c * stretched.x + s * stretched.z, stretched.y, -s * stretched.x + c * stretched.z ) * size;
vInfo = aInfo; vNrm = aNrm; vWorld = aPos; vYaw = yaw;
vMeshNormal = normal; vData = color;
vec4 mvPosition = viewMatrix * vec4( world, 1. );
gl_Position = projectionMatrix * mvPosition;
`;
const NEAR_VS = `
${ATTRS}
attribute vec3 color;
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
${TRANSFORM}
vec4 worldPosition = vec4( world, 1. );
vec3 shapeNormal = normalize(normal / treeShape(aInfo.z));
vec3 transformedNormal = normalMatrix * vec3( c * shapeNormal.x + s * shapeNormal.z, shapeNormal.y, -s * shapeNormal.x + c * shapeNormal.z );
#include <shadowmap_vertex>
#include <fog_vertex>
}`;
const SHADOW_FS = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
`;
export function nearMaterial(atlas, fragment, impostorSampleGLSL, seasonGLSL) {
  const sampling = `varying vec3 vMeshNormal, vData;${TREE_CLOSE_FS}
void impostorSample( out vec4 ic, out vec3 n ) { ic = vec4( vData, 1. ); n = normalize( vMeshNormal ); }`;
  const fs = fragment.replace(impostorSampleGLSL, sampling)
    .replace('void main() {', SHADOW_FS + '\nvoid main() {')
    .replace('if ( lodNoise() < nearTree( vWorld, vInfo.x ) ) discard;', 'if ( lodNoise() >= nearTree( vWorld, vInfo.x ) ) discard;\n  if ( closeNoise() < vClose ) discard; // the close form stands here instead (near-trees.js)')
    .replace('float lum = dot( base,', TREE_CHERRY_GLSL + '  float lum = dot( base,')
    // Inject before the output, not by matching its old colour expression: main
    // now multiplies by uDayLight. Preserve day tint and receive real shadows.
    .replace('gl_FragColor = vec4(', 'col *= mix(1., mix(.64, 1., getShadowMask()), uDirect);\n  gl_FragColor = vec4(');
  const material = new THREE.ShaderMaterial({
    vertexShader: NEAR_VS, fragmentShader: fs, defines: { ...atlas.defines },
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...atlas.uniforms },
    lights: true, fog: true, alphaToCoverage: true,
  });
  // Real branch/crown geometry casts shadows; leaf loss and LOD coverage also
  // apply in the sun pass (using the real view position, never the shadow camera).
  const depth = new THREE.ShaderMaterial({
    vertexShader: `${ATTRS}\nattribute vec3 color;\nvoid main() { ${TRANSFORM} }`,
    fragmentShader: `#include <packing>\n${LOD_GLSL}\n${seasonGLSL}
      varying vec4 vInfo; varying vec3 vWorld, vData; varying float vShown;${TREE_CLOSE_FS}
      float formNoise() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ) + vec2( 17., 5. ), vec2( .06711056, .00583715 ) ) ) ); }
      void main() {
        if ( formNoise() >= vShown || closeNoise() < vClose ) discard;
        float alpha = 1. - vInfo.y * seasonAt( vWorld ).w * .55 * step( .5, vData.b );
        ${atlas.defines.SCRUB !== undefined ? 'alpha *= 1. - seasonAt( vWorld ).w * .75;' : ''}
        if ( lodNoise() >= nearTree( vWorld, vInfo.x ) * alpha ) discard;
        gl_FragColor = packDepthToRGBA( gl_FragCoord.z );
      }`, uniforms: material.uniforms,
  });
  material.userData.depth = depth;
  return material;
}
const batches = [];
// near-trees.js: added(scene, mesh) for every batch of near trees, updated(camera) once their instances are chosen
export const NEAR_TREE_HOOKS = { added: null, updated: null };
export function addNearTrees(scene, source, geometry, material) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = geometry.index;
  for (const [name, attr] of Object.entries(geometry.attributes)) g.setAttribute(name, attr);
  for (const name of ['aPos', 'aNrm', 'aInfo', 'aLow']) {
    const attr = source.geometry.attributes[name];
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(attr.array.length), attr.itemSize).setUsage(THREE.DynamicDrawUsage));
  }
  g.instanceCount = source.geometry.instanceCount;
  g.boundingBox = source.geometry.boundingBox.clone(); g.boundingSphere = source.geometry.boundingSphere.clone();
  const mesh = markKind(new THREE.Mesh(g, material), 'tree');
  mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = material.userData.depth;
  mesh.userData.pilotWoods = true; mesh.userData.pilotNear = true; mesh.userData.aloft = false;
  mesh.userData.source = source.geometry;
  mesh.visible = false; scene.add(mesh); batches.push(mesh);
  NEAR_TREE_HOOKS.added?.(scene, mesh);
}
const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), last = new THREE.Matrix4().makeScale(0, 0, 0);
const treeSphere = new THREE.Sphere();
let lastEnabled = '';
export function updateNearTrees(camera) {
  camera.updateMatrixWorld();
  matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const enabled = batches.map(m => m.material.uniforms.uNearEnabled.value).join('');
  if (matrix.equals(last) && enabled === lastEnabled) return;
  lastEnabled = enabled;
  last.copy(matrix); frustum.setFromProjectionMatrix(matrix);
  for (const mesh of batches) {
    const sphere = mesh.geometry.boundingSphere;
    mesh.visible = mesh.material.uniforms.uNearEnabled.value > 0 && camera.position.distanceTo(sphere.center) - sphere.radius < TREE_LOD.end * 1.2 && frustum.intersectsSphere(sphere);
    if (!mesh.visible) continue;
    const source = mesh.userData.source, pos = source.attributes.aPos, info = source.attributes.aInfo;
    let count = 0;
    for (let i = 0; i < source.instanceCount; i++) {
      treeSphere.center.fromBufferAttribute(pos, i); treeSphere.center.y += info.getX(i) * .5;
      // Include a margin for trees just offscreen that cast shadows into view.
      treeSphere.radius = Math.max(.35, info.getX(i) * 2);
      if (camera.position.distanceTo(treeSphere.center) > TREE_LOD.end * treeDetailScale(info.getX(i)) + treeSphere.radius || !frustum.intersectsSphere(treeSphere)) continue;
      for (const name of ['aPos', 'aNrm', 'aInfo', 'aLow']) {
        const src = source.attributes[name], dst = mesh.geometry.attributes[name], n = src.itemSize;
        for (let k = 0; k < n; k++) dst.array[count * n + k] = src.array[i * n + k];
      }
      count++;
    }
    mesh.geometry.instanceCount = count; mesh.visible = count > 0;
    for (const name of ['aPos', 'aNrm', 'aInfo', 'aLow']) mesh.geometry.attributes[name].needsUpdate = true;
  }
  NEAR_TREE_HOOKS.updated?.(camera);
}
export const nearTreeStats = () => ({ batches: batches.length, activeBatches: batches.filter(m => m.visible).length,
  activeInstances: batches.reduce((n, m) => n + (m.visible ? m.geometry.instanceCount : 0), 0) });
