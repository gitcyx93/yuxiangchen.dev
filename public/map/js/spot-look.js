// The places' landmark models under the same colours as the map's houses (b3-spots, 12-09). The builders
// (spotmodels.js, sight-models.js, spotmodels-extra.js, the area packs, arrival-models.js, landscape-models.js) still
// name their colours by the old toy hex: what a colour is for (white plaster, deep timber, grey tile, a torii's red, a
// shrine's copper, stone) is read from that hex, and the colour drawn is the design's (js/assets/core/look.js
// albedo.house and albedo.spot). A colour with no role of its own keeps its hue but loses the toy look: less saturated,
// never paper-white nor ink-black (DESIGN.md 「三、颜色」: 饱和度比照片低一档、亮度高一档; 深的只有瓦和杉).
// What other code reads by the old hex (sight-near.js: what is a wall, stone, paving; site-ground.js: what is lawn and
// water) keeps reading it: materials remember it (userData.toyHex, keyHex), and lawn and water keep their colour.
// ?spotlook=toy draws the old colours, for comparison.
import * as THREE from 'three';
import { LOOK } from './assets/core/look.js';

export const SPOT_LOOK_ON = new URLSearchParams(globalThis.location?.search || '').get('spotlook') !== 'toy';
const H = LOOK.albedo.house, S = LOOK.albedo.spot;
const hexOf = (lin, k = 1) => new THREE.Color().setRGB(lin[0] * k, lin[1] * k, lin[2] * k).getHex();

// role → the toy colours that meant it (gathered from the builders, 12-09)
const ROLES = [
  [hexOf(H.plaster), [0xf6f1e7, 0xefe6d2, 0xf0e6d2, 0xf3ead8, 0xf2ede4, 0xf4f6f7, 0xf6f3ec, 0xf3efe6, 0xf5f1ea, 0xeef0f0, 0xf6f7f8, 0xe2ded6, 0xf4f1e6, 0xf6f6f3, 0xeeebe3, 0xebe7dc, 0xece7db, 0xf0e9d9, 0xe5e2d6]],
  [hexOf(H.plaster, .94), [0xe9dcc4, 0xe8dfcc, 0xe5dac3, 0xe9e2d5]],
  [hexOf(S.woodAged), [0x8a5a3b, 0x9a6a45, 0x8a6a48, 0x7c563b, 0x785a3f, 0xb58a55, 0x6b4a32, 0xaa895f]],
  [hexOf(H.woodDeep), [0x5b3e2b, 0x5d4532, 0x4c3b30]],
  [hexOf(S.woodBlack), [0x2f3336, 0x2b2b2b, 0x2c2c2c, 0x222222, 0x26221f, 0x2a2624, 0x3b3632, 0x333333, 0x1d1f24, 0x222831]],
  [hexOf(H.tile), [0x46525e, 0x5a6672, 0x5f6b78, 0x5d6a76, 0x4a5a6a, 0x5d6268, 0x3d4852]],
  [hexOf(H.tile, .8), [0x3d4650, 0x41494b, 0x2a3442]],
  [hexOf(H.tile, .86), [0x4a3f3a, 0x5b4a3e, 0x4a4038]],
  [hexOf(S.copper), [0x5f9c8a, 0x5e9f86]],
  [hexOf(S.vermilion), [0xd8402f, 0xe0383b, 0xd8452f, 0xe2483d, 0xdf5144, 0xc9473b]],
  [hexOf(S.vermilionShade), [0xb32e2e, 0xa82f24, 0x8a3b2e, 0x9c4a36]],
  [hexOf(S.stone), [0x9a9488, 0xb9b2a6, 0x9a948a, 0xa39a88, 0xb7b1a1, 0xb9b4a6, 0xa39d92, 0xc4bfb5]],
  [hexOf(S.stoneShade), [0x8d877b, 0x7d776c, 0x6b665c, 0x8d7a64]],
  [hexOf(S.rock, 1.12), [0xb7814f]], // (Sado Kinzan's split mountain: the bare rock warm, not orange)
  [hexOf(S.rock), [0x9a8a78, 0x8f8576, 0x8d8178, 0x7d7465, 0x9c9586, 0x918d80, 0xa89f8e, 0x8a8478]],
  [hexOf(S.concrete), [0xd8d4cb, 0xcfc8b6, 0xc9c4ba, 0xd4cfbd, 0xe3dfd2]],
  [hexOf(H.gravel), [0xe3ccb0, 0xd9d2c3, 0xd4cbbb]],
  [hexOf(S.sand), [0xf0dcae, 0xeedfae]],
  [hexOf(S.gold), [0xe7b64d, 0xffd23f, 0xf2c84b, 0xe6aa36]],
  [hexOf(H.glassSky), [0x6aafc7, 0x9fd2ea, 0x9cc9e8, 0x65838a, 0x64828b]],
];
const ROLE = new Map(ROLES.flatMap(([to, from]) => from.map(f => [f, to])));
// kept as they are: the land's lawn (laid as the land's own colour, site-ground.js), water (written into the map's
// water), the shine of a lantern, white steam and snow, a cherry in flower (sight-near.js reads it)
const KEEP = new Set([0x9cc97a, 0x8bb45c, 0x9cc46c, 0x36aa99, 0xbfe3f2, 0x9fd8c8, 0xfff1c4, 0xffffff, 0xf4f7fa, 0xf4f6f8, 0xf4b6c8, 0xd9602b]);

const hsl = {}, c = new THREE.Color(), cache = new Map();
// A toy colour → the design's: its role's if it has one, else its own hue, quieter.
export function spotTone(hex) {
  if (!SPOT_LOOK_ON || typeof hex !== 'number' || KEEP.has(hex)) return hex;
  if (cache.has(hex)) return cache.get(hex);
  let out = ROLE.get(hex);
  if (out === undefined) {
    c.setHex(hex).getHSL(hsl, THREE.SRGBColorSpace);
    // (a bright toy colour loses most; a muted one, already near the design's, little)
    const s = hsl.s * (hsl.s > .55 ? .45 : hsl.s > .3 ? .62 : .85), l = Math.min(.84, Math.max(.16, hsl.l > .6 ? hsl.l * .97 : hsl.l));
    out = c.setHSL(hsl.h, s, l, THREE.SRGBColorSpace).getHex();
  }
  cache.set(hex, out); return out;
}
// the colour a material was given by its builder (its role), whatever it is drawn in
export const keyHex = m => m?.userData?.toyHex ?? m?.color?.getHex();
