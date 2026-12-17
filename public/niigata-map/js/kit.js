// Astra's Blender kit (assets/kit, see its README): villages, town blocks, houses, trees, shrines, harbours, landmarks,
// each in two levels of detail. Every file is split into one geometry per material, so many copies can be drawn as
// instanced meshes (details.js instanceByTile). The models' colours are in their vertex colours; the code adds:
//   · leaves: the vertex colour gives only light and shade, the colour itself comes from the season (seasons.js),
//     so a tree can turn red in autumn instead of a muddy green-times-orange
//   · roofs: snow in winter (ROOF_SNOW)
// The kit's own square ground plates are left out: the map's ground is under them.
import { kitTintNodes, kitLeafNodes, harvestNodes } from './map-material-nodes.js';
import { LOOK } from './assets/core/look.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tcol } from './scene.js';
import { fetchResource, resourceFailure, resourceRecovered, withDeadline } from './resource-loader.js';
import { registerCodeScenes } from './codekit.js';
import { markKind } from './show-law.js';
import { hasaScene, bambooScene } from './near-flora.js';
import { SEASON_GLSL, seasonUniforms, seasonPalette } from './season-blend.js';

// models are made in metres at true size; on the map they are drawn bigger, so a house can be seen from the region view.
// Trees more so than houses (as the map's own trees always were), so a wood still reads as a wood.
export const KIT_SCALE = { house: .014, tree: .045 };
export const ROOF_SNOW = { value: 0 }, ROOF_SNOW_FULL = LOOK.houseShade.snowFull; // FULL: its value in the middle of winter (seasons.js)
// the leaves of the trees around houses and shrines (seasons.js sets the colour)
export const YARD_LEAF = tcol(0x5f8a4f);

const base = name => new THREE.MeshStandardMaterial({ name, vertexColors: true, flatShading: true, roughness: .85, side: THREE.DoubleSide });
const MATS = {};
// the county view's town symbols: bright, warm roofs and light walls, so a town reads as a town from afar
const FAR_TINT = { roof: [.86, .42, .3, .7], wall: [.98, .95, .88, .5], wood: [.8, .62, .45, .4] };
function farMaterial(name) {
  const key = 'far-' + name; if (MATS[key]) return MATS[key];
  const m = MATS[key] = base(name), t = FAR_TINT[name];
  if (t) {
    m.onBeforeCompile = sh => { kitTintNodes(sh,t); sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${t.slice(0, 3).join(', ')} ), ${t[3]} );`); };
    m.customProgramCacheKey = () => key;
  }
  return m;
}
// roofs, as on the bird's-eye maps: red-brown or slate grey (settle.js chooses), over white walls
const ROOFS = { slate: [.29, .33, .4, .55], red: [.66, .29, .2, .62] };
function material(name, leafColor, roof = 'slate') {
  if (leafColor === 'far') return name === 'leaf' ? leafMaterial(YARD_LEAF.color) : farMaterial(name);
  if (name === 'leaf') return leafMaterial(leafColor || YARD_LEAF.color);
  const id = name === 'roof' ? 'roof-' + roof : name;
  if (MATS[id]) return MATS[id];
  const m = MATS[id] = base(name);
  if (name === 'wall') {
    m.onBeforeCompile = sh => { kitTintNodes(sh,[.97,.96,.93,.6]); sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .97, .96, .93 ), .6 );'); };
    m.customProgramCacheKey = () => 'kit-wall';
  }
  if (name === 'roof') {
    m.onBeforeCompile = sh => {
      kitTintNodes(sh,ROOFS[roof],true);
      sh.uniforms.uRoofSnow = ROOF_SNOW;
      sh.fragmentShader = 'uniform float uRoofSnow;\n' + sh.fragmentShader.replace('#include <color_fragment>',
        `#include <color_fragment>\n diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${ROOFS[roof].slice(0, 3).join(', ')} ), ${ROOFS[roof][3]} );\n diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .93, .95, .97 ), uRoofSnow );`);
    };
    m.customProgramCacheKey = () => 'kit-' + id;
  }
  return m;
}
const leafMats = new Map();
const cityTreeMats = new WeakMap();
function cityTreeMaterial(source) {
  if (cityTreeMats.has(source)) return cityTreeMats.get(source);
  const m = source.clone();
  m.color = source.color;
  m.onBeforeCompile = source.onBeforeCompile;
  m.customProgramCacheKey = source.customProgramCacheKey;
  m.userData.cityViewRole = 'tree'; markKind(m, 'tree');
  cityTreeMats.set(source, m);
  return m;
}
export function leafMaterial(color) {
  if (leafMats.has(color)) return leafMats.get(color);
  const m = base('leaf'); m.color = color; // shared Color: the season's colour arrives without touching the material
  m.onBeforeCompile = sh => {
    kitLeafNodes(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>',
      '#if defined( USE_COLOR )\n diffuseColor.rgb *= dot( vColor.rgb, vec3( .299, .587, .114 ) ) * 2.9;\n#endif');
  };
  m.customProgramCacheKey = () => 'kit-leaf';
  leafMats.set(color, m); return m;
}
// Leaves of a crown modelled as soft round masses (near-flora.js): lit smoothly, and of a tree that sheds them, so
// they take their own colour from the season where the tree stands, not the evergreen yard colour: fresh in spring,
// green in summer, yellow in autumn; in winter the crown is bare, a thin net of pale twigs you can see through.
// The vertex colour is light and shade only.
const SOFT_LEAF_DEFAULT = [0xa6cf60, 0x7fb24e, 0xd4b248, 0xb3aa9c];
const softLeafMats = new Map();
function softLeafMaterial(colours = SOFT_LEAF_DEFAULT) {
  const key = colours.join(',');
  if (softLeafMats.has(key)) return softLeafMats.get(key);
  const m = new THREE.MeshStandardMaterial({ name: 'leaf', vertexColors: true, roughness: .85, side: THREE.DoubleSide }), palette = { value: seasonPalette(m, colours) };
  m.onBeforeCompile = sh => {
    kitLeafNodes(sh,true);
    Object.assign(sh.uniforms, seasonUniforms, { uSoftLeaf: palette });
    sh.vertexShader = `varying vec4 vLeafSeason; varying vec3 vLeafAt;\n${SEASON_GLSL}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vLeafAt = position;
  #ifdef USE_INSTANCING
    vLeafSeason = seasonAt( ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz );
  #else
    vLeafSeason = seasonAt( modelMatrix[3].xyz );
  #endif`);
    sh.fragmentShader = `varying vec4 vLeafSeason; varying vec3 vLeafAt; uniform vec3 uSoftLeaf[4];\n${SEASON_GLSL}\n` + sh.fragmentShader.replace('#include <color_fragment>',
      `{ vec3 twig = floor( vLeafAt * vec3( 9., 2.5, 9. ) ); if ( fract( sin( dot( twig, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) < vLeafSeason.w * .72 ) discard; }
  diffuseColor.rgb = seasonMix( uSoftLeaf, vLeafSeason ) * dot( vColor.rgb, vec3( .299, .587, .114 ) ) * 2.9;`);
  };
  m.customProgramCacheKey = () => 'kit-leaf-soft-season:' + key;
  softLeafMats.set(key, m); return m;
}

// What is put up only for the harvest (the poles and rice sheaves of a hasa-gi row, near-flora.js): drawn in autumn,
// gone, pixel by pixel, as the season turns.
let harvest;
function harvestMaterial() {
  if (harvest) return harvest;
  const m = harvest = base('wood'); m.flatShading = false;
  m.userData.harvestOnly = true;
  m.onBeforeCompile = sh => {
    harvestNodes(sh);
    Object.assign(sh.uniforms, seasonUniforms);
    sh.vertexShader = `varying float vHarvest;\n${SEASON_GLSL}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vHarvest = seasonAt( ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz ).z;
  #else
    vHarvest = seasonAt( modelMatrix[3].xyz ).z;
  #endif`);
    sh.fragmentShader = 'varying float vHarvest;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  if ( fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) ) >= smoothstep( .35, .65, vHarvest ) ) discard;`);
  };
  m.customProgramCacheKey = () => 'kit-harvest'; return m;
}

const hasaIndices = new WeakMap();
// At map scale keep just the crown's outline in twelve directions. Closer
// in, keep the outermost point in each small volume instead: averaging these
// points would thin the tree shadows on the paddies. Both reuse real vertices.
function crownShadow(p, step, indices) {
  const v = new THREE.Vector3(), corners = [];
  if (step >= 1) {
    const hull = new THREE.IcosahedronGeometry(), dirs = hull.attributes.position, axis = new THREE.Vector3();
    for (let j = 0; j < dirs.count; j++) {
      axis.fromBufferAttribute(dirs, j);
      let best = -Infinity, i = 0;
      for (let k = 0; k < p.count; k++) {
        const dot = v.fromBufferAttribute(p, k).dot(axis);
        if (dot > best) { best = dot; i = k; }
      }
      corners.push({ i });
    }
    hull.dispose();
  } else {
    const centre = new THREE.Box3().setFromBufferAttribute(p).getCenter(new THREE.Vector3()), cells = new Map();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const r = v.distanceToSquared(centre), key = v.divideScalar(step).round().toArray().join(',');
      let cell = cells.get(key);
      if (!cell) cells.set(key, cell = { r, i });
      else if (r > cell.r) { cell.r = r; cell.i = i; }
      corners.push(cell);
    }
  }
  const faces = new Set();
  for (let i = 0; i < corners.length; i += 3) {
    const a = corners[i].i, b = corners[i+1].i, c = corners[i+2].i;
    if (a === b || b === c || c === a) continue;
    const key = [a, b, c].sort((x, y) => x - y).join(',');
    if (!faces.has(key)) { faces.add(key); indices.push(a, b, c); }
  }
}
export function hasaMarkIndex(geo, mat, shadowStep = 0) {
  if (mat.name !== 'wood' && !(shadowStep && mat.name === 'leaf')) return null;
  if (hasaIndices.has(geo)) return hasaIndices.get(geo);
  const p = geo.attributes.position, indices = Array.from({ length: p.count }, (_, i) => i);
  if (mat.name === 'leaf') crownShadow(p, shadowStep, indices);
  else {
    // Keep the long faces of branches, poles and rice, not tiny caps and knots.
    const face = new THREE.Triangle(), minArea = shadowStep || mat.userData.harvestOnly ? .02 : .05;
    for (let i = 0; i < p.count; i += 3) {
      if (face.setFromAttributeAndIndices(p, i, i+1, i+2).getArea() > minArea) indices.push(i, i+1, i+2);
    }
  }
  if (indices.length === p.count || indices.length >= p.count * 2) return null;
  const index = new THREE.Uint16BufferAttribute(indices, 1);
  hasaIndices.set(geo, index);
  return index;
}

// Keep each landmark's chosen model and LOD here: loading and spotmodels.js use the same declaration.
export const KIT_LANDMARK = {}; // every place model is drawn in code now (GALA since 11-06)
// settle.js draws yard trees, bamboo, shrines, hasa and harbours at both map distances (the last three from codekit.js).
// Woods and houses are generated in code; the other kit assets remain available in the catalog.
export const KIT_USAGE = [
  ...['cedar', 'beech'].flatMap(kind => [...'abc'].map(v => ({ asset: `tree_${kind}_${v}`, lods: [0, 1] }))),
  ...Object.values(KIT_LANDMARK).map(({ asset, lod }) => ({ asset, lods: [lod] }))
];

// KIT[asset] = { lod0: [{ name, geo }], lod1: [...], size: [x, y, z] in metres }
export const KIT = {};
export async function loadKit() {
  registerCodeScenes(KIT); // code scenery remains available even if the optional kit catalogue fails
  KIT.scene_hasa_a = hasaScene(); // the rows of hasa-gi in their close-view form (near-flora.js), same name and footprint
  [...'abc'].forEach((v, i) => { KIT['tree_bamboo_' + v] = bambooScene(31 + i * 17); }); // the farmyards' bamboo, drawn in code (near-flora.js)
  const catalog = await fetchResource('assets/kit/catalog.json', { optional: true, fallback: [] });
  if (!Array.isArray(catalog)) { resourceFailure('assets/kit/catalog.json', 'Expected an asset catalogue'); return; }
  const loader = new GLTFLoader(), required = new Set(KIT_USAGE.flatMap(({ asset, lods }) => lods.map(lod => `${asset}:${lod}`)));
  await Promise.all(catalog.filter(c => required.has(`${c.asset}:${c.lod}`)).map(async c => {
    const resource = 'assets/kit/' + c.file + (globalThis.KIT_JSON ? '.json' : '');
    try {
    // (the online preview can't serve .glb files: it carries each one as base64 in a .glb.json and sets KIT_JSON)
    const bytes = globalThis.KIT_JSON
      ? Uint8Array.from(atob((await fetchResource(resource)).glb), ch => ch.charCodeAt(0)).buffer
      : await fetchResource(resource, { type: 'buffer' });
    const gltf = await withDeadline(() => loader.parseAsync(bytes, '')), parts = new Map();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
      if (!o.isMesh || o.material.name === 'ground') return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
      (parts.get(o.material.name) || parts.set(o.material.name, []).get(o.material.name)).push(g);
    });
    if (!parts.size) throw new Error('Model contains no usable geometry');
    const a = KIT[c.asset] = KIT[c.asset] || {};
    a['lod' + c.lod] = [...parts].map(([name, gs]) => ({ name, geo: gs.length > 1 ? mergeGeometries(gs) : gs[0] }));
    if (c.lod === 0) { const b = new THREE.Box3().setFromObject(gltf.scene); a.size = b.getSize(new THREE.Vector3()).toArray(); }
    resourceRecovered(resource);
    } catch (error) { resourceFailure(resource, error); }
  }));
}
// the pieces of one asset at one level of detail, each with the material to draw it with
export function kitParts(asset, lod = 0, leafColor, roof) {
  // Reuse the other LOD or a sibling tree when just one decorative file fails.
  // Code-built scenery and the landmark constructors remain available if all kit
  // files are missing; we do not make an unrelated map layer depend on this kit.
  const own = KIT[asset], sibling = asset.startsWith('tree_') && Object.entries(KIT)
    .find(([name]) => name.startsWith(asset.replace(/_[abc]$/, '_')))?.[1];
  const parts = own?.['lod' + lod] || own?.lod0 || own?.lod1 || sibling?.['lod' + lod] || sibling?.lod0 || sibling?.lod1 || [];
  return parts.map(p => {
    const mat = p.autumn ? harvestMaterial() : p.soft && (leafColor !== 'far' || p.leafPalette) ? softLeafMaterial(p.leafPalette) : material(p.name, leafColor, roof);
    return { geo: p.geo, mat: asset.startsWith('tree_') ? cityTreeMaterial(mat) : mat };
  });
}
