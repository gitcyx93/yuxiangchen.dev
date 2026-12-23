// Three kinds of low-poly tree, so forests aren't all the same cone:
//   · cedar (sugi): tall and narrow in two tiers — the mountain slopes
//   · broadleaf (beech and friends): a lumpy crown of four clumps on a trunk — hills and lowland woods; these turn colour in autumn
//   · black pine: an umbrella crown on a leaning trunk — the pine belts along Niigata's sandy coast
// Each is one merged shape with a darker trunk (vertex colours), so a whole forest of one kind is a single draw.
import { snowyTreeNodes } from './map-material-nodes.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tmat } from './scene.js';
import { SEASON_GLSL, seasonUniforms, seasonPalette , SNOW_LIES } from './season-blend.js';
import { NATURE } from './nature-models.js';
import { markKind } from './show-law.js';
import { ART } from './art.js';
import { QUALITY_BUILD } from './quality.js';
import { landmarkCrown } from './assets/parts/landmark-crown.js';
// (the model, art.js: the single trees of the plain, the parks and the sights are lit as soft crowns like the woods', nature-models.js roundCrown)
const FACETS = !ART.model;

function part(g, shade, x = 0, y = 0, z = 0, sy = 1) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.scale(1, sy, 1); g.translate(x, y, z);
  const c = new Float32Array(g.attributes.position.count * 3).fill(shade); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const {treeTrunk,treeCone,treeEgg,treeBroad}=QUALITY_BUILD;
const BroadGeometry=treeBroad==='dodecahedron'?THREE.DodecahedronGeometry:THREE.IcosahedronGeometry;
const TRUNK = .38; // trunks are the crown colour at 38%: dark, and still following the season
export const TREE = {
  cedar: mergeGeometries([part(new THREE.CylinderGeometry(.035, .05, .2, treeTrunk), TRUNK, 0, .1), part(new THREE.ConeGeometry(.21, .42, treeCone), 1, 0, .36),
    part(new THREE.ConeGeometry(.15, .36, treeCone), .92, 0, .62)]),
  // clumps at different heights and shades, inside the same crown size as before (after GPT's version)
  broad: mergeGeometries([part(new THREE.CylinderGeometry(.035, .05, .29, treeTrunk), TRUNK, 0, .145),
    ...[[-.09, .40, 0, .15, 1], [.09, .47, .025, .16, .94], [0, .58, -.025, .13, 1.04], [.01, .40, -.10, .12, .85]]
      .map(([x, y, z, r, shade]) => part(new BroadGeometry(r, 0), shade, x, y, z, .88))]),
  // one smooth egg-shaped crown on a thin dark trunk (from Codex's illustrated Sado trial, codex/water-study sado-study.js):
  // read as a soft blob from afar, so a wood of them looks like a picture-book grove
  egg: mergeGeometries([part(new THREE.CylinderGeometry(.022, .03, .3, treeTrunk), TRUNK * .8, 0, .15), part(new THREE.IcosahedronGeometry(.15, treeEgg), 1, 0, .44, 0, 1.45),
    part(new THREE.IcosahedronGeometry(.1, treeEgg), .9, .05, .36, .06, 1.2)]),
  // the crown sits on the trunk's top, flattened into an umbrella (part's last argument squashes it)
  pine: mergeGeometries([part(new THREE.CylinderGeometry(.03, .045, .42, treeTrunk), TRUNK, .02, .21), part(new THREE.IcosahedronGeometry(.24, 0), 1, .04, .46, 0, .5),
    part(new THREE.IcosahedronGeometry(.15, 0), .9, -.07, .4, .03, .55)])
};
// Ornament/coastal callers also use the same downloaded silhouettes. Main
// forests go through mountain.js's cached instancing, not these legacy sizes.
export function installNatureTrees() {
  // Local props remain in their owning landmark's transform. Their silhouettes
  // come from the very same sampled branch tips as the county instances.
  if (ART.model) {
    for(const [key,id,h,w] of [['cedar',4,.72,.174],['broad',1,.6,.26],['egg',0,.6,.195],['pine',7,.5,.245]]) {
      const skirt=key==='cedar'?.22:.33;
      const leaves=landmarkCrown(id).clone();
      leaves.scale(w,h*(1-skirt)*.5,w);leaves.translate(0,h*(1+skirt)*.5,0);
      const trunk=part(new THREE.CylinderGeometry(.013,.021,h*.52,5),TRUNK,0,h*.26);
      TREE[key].dispose();TREE[key]=mergeGeometries([trunk,leaves]);
    }
    TREE.crown?.dispose();TREE.crown=landmarkCrown(1).clone().scale(.2,.34,.2);
    return;
  }
  for (const [key,file,height] of [['cedar','tree_pineTallA_detailed',.72],['broad','tree_oak',.6],['egg','tree_detailed',.6],['pine','tree_plateau',.5]]) {
    const source=NATURE.find(e=>e.file===file)?.geometry;if(!source)continue;
    const g=source.clone();g.scale(height,height,height);
    const lump=g.attributes.aLump;if(lump)for(let i=0;i<lump.array.length;i++)lump.array[i]*=height;
    const c=g.attributes.color;for(let i=0;i<c.count;i++){const shade=c.getZ(i)>.5?.85+.15*c.getX(i):TRUNK;c.setXYZ(i,shade,shade,shade);}
    TREE[key].dispose();TREE[key]=g;
  }
  // The pale-trunk landmark grove keeps its trunks, but uses the same lobed
  // foliage instead of an old stretched ball.
  const src=TREE.egg,p=[],n=[],c=[];
  for(let i=0;i<src.attributes.position.count;i+=3){
    if(src.attributes.color.getZ(i)<.5)continue;
    for(let k=i;k<i+3;k++){for(const [name,out] of [['position',p],['normal',n],['color',c]]){const a=src.attributes[name];out.push(a.getX(k),a.getY(k),a.getZ(k));}}
  }
  const crown=new THREE.BufferGeometry();crown.setAttribute('position',new THREE.Float32BufferAttribute(p,3));crown.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));crown.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  crown.computeBoundingBox();const centre=crown.boundingBox.getCenter(new THREE.Vector3()),size=crown.boundingBox.getSize(new THREE.Vector3());
  crown.translate(-centre.x,-centre.y,-centre.z);crown.scale(.4/size.x,.68/size.y,.4/size.z);TREE.crown?.dispose();TREE.crown=crown;
}
const treeMaterialCache=new WeakMap();
export function natureTreeMaterial(source){
  if(!treeMaterialCache.has(source)){const m=source.clone();m.color=source.color;m.vertexColors=true;m.onBeforeCompile=source.onBeforeCompile;m.customProgramCacheKey=source.customProgramCacheKey;treeMaterialCache.set(source,m);}
  return treeMaterialCache.get(source);
}
// evergreens keep their colour through the year (a little frosted in winter); broadleaf trees use the seasonal treeMats
// winter: snow lies on the faces of the crowns that look up, the rest keeps its colour, so a snowy wood is dark green
// (or bare grey-brown) under white caps, as on the bird's-eye maps, not frosted all over (art-v2, 11-05)
export const TREE_SNOW = { value: 0 };
// Snow with a thickness on a tree (the rule of houses.js SNOW_CAP): under its load the crown spreads (wide) and hangs
// lower (sag), by the winter where the tree stands and by how much snow still lies.
export const TREE_LOAD = Object.freeze({ wide: .16, sag: .08 });
const snowy = (m, palettes = [seasonPalette(m)]) => {
  m.userData.cityViewRole = 'tree'; markKind(m, 'tree');
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.call(m);
  // The colours stay shared with the source materials when fade.js clones this material.
  const colours = { value: palettes.flat() }, indexed = palettes.length > 1;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    snowyTreeNodes(sh,TREE_LOAD,palettes.length,!!m.userData.decid); // (地面线 12-10: decid, a broadleaf that sheds)
    Object.assign(sh.uniforms, seasonUniforms, { uTreeColours: colours, uSnowLies: SNOW_LIES });
    sh.vertexShader = `${SEASON_GLSL}\nuniform float uSnowLies;\nvarying vec4 vTreeSeason;\n${indexed ? 'attribute float aLeaf; varying float vLeaf;\n' : ''}` +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 treeOrigin = ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz;
  #else
    vec3 treeOrigin = modelMatrix[3].xyz;
  #endif
  vTreeSeason = seasonAt( treeOrigin );
  { float treeLoad = vTreeSeason.w * uSnowLies; transformed.xz *= 1. + ${TREE_LOAD.wide.toFixed(3)} * treeLoad; transformed.y *= 1. - ${TREE_LOAD.sag.toFixed(3)} * treeLoad; }
  ${indexed ? 'vLeaf = aLeaf;' : ''}`);
    sh.fragmentShader = `uniform vec3 uTreeColours[${palettes.length * 4}];\nvarying vec4 vTreeSeason;\n${indexed ? 'varying float vLeaf;\n' : ''}` + sh.fragmentShader
      .replace('#include <color_fragment>', `int treeColour = ${indexed ? 'int( vLeaf + .5 ) * 4' : '0'};
  diffuseColor.rgb = uTreeColours[treeColour] * vTreeSeason.x + uTreeColours[treeColour + 1] * vTreeSeason.y
    + uTreeColours[treeColour + 2] * vTreeSeason.z + uTreeColours[treeColour + 3] * vTreeSeason.w;
  #include <color_fragment>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  float snowUp = dot( normal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .95, .97, 1.0 ), .9 * vTreeSeason.w * smoothstep( .3, .65, snowUp ) );`);
  };
  m.customProgramCacheKey = () => 'tree-season-load-' + palettes.length + (m.userData.decid ? '-decid' : '') + ':' + key; return m;
};
export const cedarMat = snowy(tmat(0x3f7a4a, { flatShading: FACETS, vertexColors: true }));
export const pineMat = snowy(tmat(0x356b45, { flatShading: FACETS, vertexColors: true }));
export const EVERGREEN = { spring: [0x538858, 0x487a53], summer: [0x43734a, 0x3b6847], autumn: [0x4e7652, 0x456c4b], winter: [0x2f5a40, 0x2c5440] };
// broadleaf trees: [0] turn orange in autumn, [1] yellow, [2] stay green, [3] red (seasons.js); which one a tree gets
// depends on where it stands (autumnTurn)
const bm = hex => { const m = tmat(hex, { flatShading: FACETS, vertexColors: true }); m.userData.decid = hex !== 0x6d8a4a; return snowy(m); }; // (decid: all but the one that stays green)
export const broadMats = [bm(0xe2702b), bm(0xe8a93a), bm(0x6d8a4a), bm(0xd23a26)];
// The woods (settle.js) are drawn with one material: each tree carries which of these colours it takes (aLeaf: 0 cedar,
// 1 pine, 2… broadMats), so a tile's trees of one shape are one draw however many colours they come in. The colours are
// these materials' four-season palettes, shared with the individually drawn trees.
export const LEAF_MATS = [cedarMat, pineMat, ...broadMats];
export const leafMat = snowy(new THREE.MeshStandardMaterial({ roughness: .9, flatShading: FACETS, vertexColors: true }), LEAF_MATS.map(m => seasonPalette(m)));
// Autumn has to read at a glance (more turned trees up the mountains, fewer on the plain and coast), but in smooth
// gradations with each tree its own colour, not in whole hillsides of one hue (user 11-04: that read as patches).
// Cedars and pines stay green.
// (art-v2, 11-05: on the low hills and the plain fewer broadleaf trees turn, so the colour there is a few trees mixed
// into the green wood, not a row of big red balls; the full colour is up in the mountains)
// x, z: map position; h: the ground's height above the plain (relief.js); r: a random number. Returns the broadMats index.
export function autumnTurn(x, z, h, r) {
  // how many broadleaf trees have turned changes smoothly over the hillsides (more up the mountains), never in
  // hard-edged zones; each tree takes its own red, orange or gold, so a hillside is mixed, as on the references
  // (user 11-04: the map read as patches)
  const patch = Math.sin(x * .9 + Math.sin(z * .7) * 1.5) * Math.cos(z * .8 - x * .3) + (h > .6 ? .5 : h > .15 ? .2 : -.15);
  if (r >= (.4 + .45 * THREE.MathUtils.smoothstep(patch, -.7, .7)) * (h > .6 ? 1 : h > .15 ? .75 : .4)) return 2;
  const own = (Math.sin(x * 127.1 + z * 311.7) * 43758.5453) % 1, hue = Math.sin(x * .5 - z * .6 + Math.cos(x * .3) * 2) * .35 + (Math.abs(own) * 2 - 1);
  return hue > .35 ? 3 : hue < -.4 ? 1 : 0;
}
