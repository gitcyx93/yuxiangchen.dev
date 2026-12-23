// Silhouette families, not botanical labels. Pure data shared with the asset
// preparer and tests. Full Kenney originals retain the branches and crown tiers.
import { NEAR_SCENE_GLSL } from './near-scenes.js';
import { ART } from './art.js';
export const NATURE_SPECS = Object.freeze([
  { file: 'tree_pineRoundA', kind: 0, weight: .42 },
  { file: 'tree_pineTallA_detailed', kind: 0, weight: .34 },
  { file: 'tree_pineRoundD', kind: 0, weight: .24 },
  { file: 'tree_default', kind: 1, weight: .14 },
  { file: 'tree_detailed', kind: 1, weight: .12 },
  { file: 'tree_oak', kind: 1, weight: .32 },
  { file: 'tree_small', kind: 1, weight: .1 },
  { file: 'tree_plateau', kind: 1, weight: .18 },
  { file: 'tree_thin', kind: 1, weight: .14 },
  { file: 'tree_pineSmallA', kind: 0, scrub: true, weight: 1 }
].map(Object.freeze));
export const ROCK_FILES = Object.freeze(['rock_largeA', 'rock_largeC', 'rock_tallB']);
export const TREE_ATLAS = Object.freeze({ size: 576, sprites: 12 }); // 48 px per view, for mid/far only.
export const TREE_TILE = 8;
// A .11-unit tree is only about 10–20 screen pixels at 10 units in the review
// viewport. Restore branches in the foreground, not on tiny background crowns.
import { QUALITY_BUILD } from './quality.js';
export const TREE_LOD = Object.freeze({ start: 6*QUALITY_BUILD.vegetationLod, end: 10*QUALITY_BUILD.vegetationLod });
export const treeDetailScale = size => Math.max(.2, Math.min(1.2, size / .11));
const families = [0, 1].map(kind => NATURE_SPECS.map((entry, index) => ({ ...entry, index })).filter(e => !e.scrub && e.kind === kind));
const scrubIndex = NATURE_SPECS.findIndex(entry => entry.scrub);

export function speciesAt({ x, z, kind, atlas, tone = 0 }) {
  if (atlas === 2 || tone >= 4) return scrubIndex;
  if (tone >= 2) return kind < .5 ? scrubIndex : NATURE_SPECS.findIndex(entry => entry.file === 'tree_small');
  // Independent of tone, yaw, autumn band and placement RNG. Nearby groves
  // favour one silhouette, but never replace the conifer/broadleaf land cover.
  const ix = Math.floor(x * 97), iz = Math.floor(z * 97);
  const hash = (a, b) => {
    let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const grove = hash(Math.floor(x * 1.6), Math.floor(z * 1.6));
  let pick = hash(ix, iz) < .3 ? grove : hash(ix + 799, iz - 361);
  const candidates = families[kind < .5 ? 0 : 1];
  for (const entry of candidates) { pick -= entry.weight; if (pick < 0) return entry.index; }
  return candidates.at(-1).index;
}

// Same bounded crown stretch in geometry, atlas view selection and shadow pass.
// Height / trunk root stay unchanged; no extra per-tree random draws or buffers.
export const TREE_SHAPE_GLSL = `
float treeDetailScale(float size) { return clamp(size / .11, .2, 1.2); }
vec3 treeShape(float tone) {
  return vec3(.86 + .28 * fract(tone * 37.19 + .17), 1., .86 + .28 * fract(tone * 71.73 + .63));
}
`;

// The close form (near-trees.js): a tree this near the camera (map units, the tree's own distance, as the houses in
// near-site.js) is drawn as a soft, layered tree of its own kind instead of the downloaded low-poly one. All there
// nearer than swap[0], none beyond swap[1]; between the two one form fills in as the other thins out, pixel by pixel.
// pixels: and only a tree this tall on screen (docs/map-rules.md: about 20 pixels and up carry detail), none below the
// first, all above the second. most: how many trees are drawn so at once: in a dense wood the range draws in to the nearest.
// The model (art.js): the close form is the map's tree wherever a tree is tall enough on screen to show it, not only in
// a close-up scene — from the middle distance a tree is the close tree's few-clump tier (near-trees.js 'far'), so the
// middle-distance tree is the close one with its detail taken off, and the two cannot differ in shape, colour or light.
export const TREE_CLOSE = Object.freeze(ART.model ? { swap: [7, 9.5], pixels: [18, 26], most: 8000 } : { swap: [2.6, 3.8], pixels: [18, 26], most: 1000 });
export const TREE_CLOSE_VS = `${NEAR_SCENE_GLSL}
uniform vec2 uCloseRange; // (0, 0): no close form. (uShowFocal: tree-lod.js TREE_FORM_GLSL, declared before this)
float treeClose( vec3 p, vec3 eye, float size ) {
  float d = distance( p, eye );
  // (only in a close-up scene: near-scenes.js)
  return uCloseRange.y > 0. ? nearStep( 1. - smoothstep( uCloseRange.x, uCloseRange.y, d ), p.xz ) * ${ART.model ? '1.' : 'nearSceneKeep( p.xz )'} * smoothstep( ${TREE_CLOSE.pixels[0].toFixed(1)}, ${TREE_CLOSE.pixels[1].toFixed(1)}, size * uShowFocal / max( d, .01 ) ) : 0.;
}
`;
export const TREE_CLOSE_FS = `
varying float vClose;
float closeNoise() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ) + vec2( 31., 11. ), vec2( .06711056, .00583715 ) ) ) ); }
`;
// Mountain cherries (yamazakura): some of the round-crowned trees are pink in spring, in both forms drawn as geometry.
export const TREE_CHERRY_GLSL = `
#ifdef TREE_CHERRY
  base = mix( base, vec3( 1.2, .72, .86 ) * ( .93 + .14 * fract( tone * 5. ) ) * sunk, step( fract( tone * 91.7 ), .45 ) * leaf * sw.x );
#endif
`;
