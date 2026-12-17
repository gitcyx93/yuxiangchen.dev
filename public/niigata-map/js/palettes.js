import { ART_MUTE } from './art.js';
// Colour schemes to compare (switched in the dev panel, perf.js; remembered per browser). Colours only: land, woods,
// fields, sea and sky per season, the evergreens, the cliffs, the water, and whether far things fade into haze.
//   · now: the current colours (seasons.js LOOK, after the two art passes and Codex's water)
//   · original: the colours from before the art passes (up to 10-30), with the bright sea of that time
//   · storybook: a new scheme for a tourist map: a light, soft background (pale greens, cream, bright clear sea), so
//     the landmarks — full colour and bigger — are what you see first; seasons stay clear but never shout
export const PALETTES = {
  now: { name: '现在' },
  original: {
    name: '原版',
    look: {
      spring: { top: 0xb0dc84, forest: 0x8cc46e, town: 0xddd6c8, sakura: 0xf7b6ca, trees: [0xa6da72, 0x67b45e], stay: 0x67b45e, mtn: [0x86c57a, 0x78b86e, 0x96cf86], pad: [0x9fd6e8, 0xb5e0ec, 0x8fcfe0, 0xa8dbe9], sea: 0x52b3e3, sky: ['#bfe3f7', '#f3f9ec'] },
      summer: { top: 0x74b45c, forest: 0x6aaa58, town: 0xd6d0c2, sakura: 0x4f9a50, trees: [0x3c8f4a, 0x2f7d3e], stay: 0x2f7d3e, mtn: [0x5aa85a, 0x4c9a50, 0x66b462], pad: [0x9fd45a, 0x97cf50, 0xa8da64, 0x9bd156], sea: 0x36a5e2, sky: ['#86ccf4', '#e6f6fd'] },
      autumn: { top: 0x9cc46c, forest: 0xa4ad62, town: 0xd9d3c6, sakura: 0xd0783e, trees: [0xe2702b, 0xe8a93a], red: 0xd8352a, stay: 0x6a9a50, mtn: [0xc98a4b, 0xb5733d, 0xd39b55], pad: [0xf0c64a, 0xe8b93c, 0xf5d063, 0xe2ae35], sea: 0x47a6d6, sky: ['#a9d3ec', '#fbefe0'] },
      winter: { top: 0xf2f6f9, forest: 0xe1e9ed, town: 0xe6eaed, sakura: 0xe6ecf0, trees: [0xe8f0f5, 0x4f7f63], stay: 0xe8f0f5, mtn: [0xe4edf3, 0xd8e4ec, 0xf0f5f8], pad: [0xf1f5f8, 0xe9eff3, 0xf4f7fa, 0xedf2f6], sea: 0x3f8fc0, sky: ['#b7cddd', '#eef3f7'] }
    },
    evergreen: { spring: [0x4a8a52, 0x3d7a4c], summer: [0x356f40, 0x2f6640], autumn: [0x3f6f45, 0x37653f], winter: [0x6a8f7c, 0x5f8774] },
    cliff: 0xf2dcae, haze: false,
    water: { uSeaDeep: 0x2f9fda, uSeaShallow: 0x7fd6ee, uLakeDeep: 0x3f9fc8, uLakeShallow: 0x92d4e6, uRiverDeep: 0x4aa6cc, uRiverShallow: 0x9ad6e6 }
  },
  // Each kind of land has its own colour, the same idea every season: woods the darkest and coolest (the background),
  // rice the brightest and most saturated (water-blue in spring, vivid yellow-green in summer, gold in autumn, snow
  // white in winter), towns warm (peach and terracotta), open ground a pale straw. Checked so that, season by season,
  // rice / woods / town / open ground differ in lightness or in hue enough to tell apart from the county view.
  storybook: {
    name: '绘本',
    look: {
      spring: { top: 0xd9e6a8, forest: 0x5f9a72, town: 0xf3d6bd, sakura: 0xffc0d4, trees: [0x9fd27e, 0x6aa86a], stay: 0x6aa86a, mtn: [0x8fbb88, 0x84b07e, 0x9cc494], pad: [0x8ed2ee, 0xa4dcf3, 0x80cbea, 0x98d6f0], sea: 0x5cc4ec, sky: ['#c8ecfb', '#fbfbef'] },
      summer: { top: 0xcfdc96, forest: 0x3f8a5c, town: 0xf0cfb2, sakura: 0x5ea85c, trees: [0x5fae5a, 0x4c9a52], stay: 0x4c9a52, mtn: [0x6fa874, 0x649c6a, 0x7cb47e], pad: [0xbde83e, 0xb4e236, 0xc6ee4c, 0xb8e43a], sea: 0x3fb6ec, sky: ['#9ad8f8', '#f0fbff'] },
      autumn: { top: 0xe0d6a4, forest: 0x7e8a58, town: 0xf2d0b4, sakura: 0xe08a4a, trees: [0xf08a3a, 0xf6c84a], red: 0xe85a3a, stay: 0x6e9a58, mtn: [0xc89a70, 0xbc8e64, 0xd2a87c], pad: [0xf7c62e, 0xf2bc26, 0xfad040, 0xefb520], sea: 0x4ab4e4, sky: ['#b4def4', '#fff4e4'] },
      winter: { top: 0xeef2f5, forest: 0x7d9a8e, town: 0xe6d4c8, sakura: 0xeef4f8, trees: [0xe6eef2, 0x5f8a74], stay: 0xe6eef2, mtn: [0xe6eef4, 0xdce6ee, 0xf2f6f9], pad: [0xffffff, 0xfbfdff, 0xffffff, 0xfdfeff], sea: 0x4aa6d8, sky: ['#c4dcea', '#f4f8fb'] }
    },
    evergreen: { spring: [0x3f7f56, 0x387450], summer: [0x2f7048, 0x2a6644], autumn: [0x3a6e4c, 0x336446], winter: [0x5c8270, 0x557a68] },
    cliff: 0xf4e3bd, haze: false,
    water: { uSeaDeep: 0x38aee6, uSeaShallow: 0x9fe4f0, uLakeDeep: 0x5cbfd8, uLakeShallow: 0xa8e2ea, uRiverDeep: 0x62b8d8, uRiverShallow: 0xa4dcea }
  },
  // Sampled from twelve generated bird's-eye pictures (no longer the art target, user 11-19; after
  // Yoshida Hatsusaburō's Showa sightseeing maps): clear cyan sea, rice that rules the plains (pale water-blue in spring,
  // yellow-green in summer, gold in autumn, snow in winter), round teal-green woods, warm cream roads and towns.
  birdseye: {
    name: '鸟瞰图',
    look: {
      spring: { top: 0xa8d468, forest: 0x3f9468, town: 0xd8e2b8, sakura: 0xf6c4d4, trees: [0x7cbe5c, 0x3a9064], stay: 0x3a9064, mtn: [0x66ac5c, 0x4c9c64, 0x86c460], pad: [0x8fd2f2, 0x9ad8f4, 0x84cbee, 0xa4dcf6], sea: 0x139ae2, sky: ['#bfe6fa', '#f4fbff'] },
      summer: { top: 0x9cc84e, forest: 0x308962, town: 0xdadfae, sakura: 0x58b04c, trees: [0x5ea255, 0x308962], stay: 0x308962, mtn: [0x5ea255, 0x3f9060, 0x78b452], pad: [0xd8e84a, 0xcce040, 0xe0ec5a, 0xd2e446], sea: 0x078fd6, sky: ['#8fd4fa', '#eefaff'] },
      autumn: { top: 0x9aa452, forest: 0x4e8a66, town: 0xe4d6a6, sakura: 0xf4822f, trees: [0xf4822f, 0xf3ce41], red: 0xda3429, stay: 0x3f674e, mtn: [0x568f6e, 0x4a805f, 0x6c9a62], pad: [0xf4ca40, 0xf0c238, 0xf8d050, 0xecbe34], sea: 0x0e94db, sky: ['#a8dcf6', '#fff6e8'] },
      winter: { top: 0xf2f4f5, forest: 0xd6e0e4, town: 0xeceef0, sakura: 0xeef2f4, trees: [0xf0f4f6, 0x2f6a50], stay: 0xf0f4f6, mtn: [0xeef2f6, 0xe4eaf0, 0xf6f8fa], pad: [0xf8fafb, 0xf2f5f7, 0xfbfcfd, 0xf4f7f9], sea: 0x0a82ce, sky: ['#c0d8ea', '#f2f6fa'] }
    },
    evergreen: { spring: [0x2a7a58, 0x24704f], summer: [0x1f694a, 0x1c6046], autumn: [0x3f674e, 0x37604a], winter: [0x2f6a50, 0x2a624a] },
    cliff: 0xe7d299, haze: true,
    water: { uSeaDeep: 0x0a90d8, uSeaShallow: 0x5cc8ec, uLakeDeep: 0x2b8cc0, uLakeShallow: 0x7cc4c8, uRiverDeep: 0x2a84b8, uRiverShallow: 0x86c4c0 } // rivers and lakes a shade deeper than the shelf sea, never brighter (user 11-06)
  }
};
// The model (art.js): the whole map is one tabletop model, so its far colours are the close view's. Not picked by hand:
// the bird's-eye scheme with its colour drawn in toward grey by a share per kind (lightness kept, so woods stay the
// darkest, rice the brightest and towns the palest), and the water left at the map's own quiet teal (water.js), which
// is what a river is close up. The strongest colour is kept for the landmarks and labels standing on the model.
// Open ground is not here: in the model it takes the close view's grass colour everywhere (ground.js nearGrass).
const mute = (hex, keep, scale = ART_MUTE) => { keep = 1 - (1 - keep) * scale; const r = hex >> 16 & 255, g = hex >> 8 & 255, b = hex & 255, y = .299 * r + .587 * g + .114 * b, m = v => Math.round(y + (v - y) * keep); return m(r) << 16 | m(g) << 8 | m(b); };
const muteCss = (css, keep) => '#' + mute(parseInt(css.slice(1), 16), keep).toString(16).padStart(6, '0');
// the plain's rice a step darker (in grey it stood at 173 of 255 where the close paddies stand at 144; snow keeps its white)
const PAD_LIGHT = .86, shade = (hex, k) => ((hex >> 16 & 255) * k) << 16 | ((hex >> 8 & 255) * k) << 8 | (hex & 255) * k;
const MODEL_KEEP = { top: .8, forest: .72, town: .9, sakura: .85, trees: .78, stay: .78, red: .8, mtn: .72, pad: .7, sea: .5, sky: .7 };
// Under the model's warm lamp (art.js, 11-25) the open ground's lime went to pale straw: outside winter it keeps this much
// of its red, green and blue, which leaves a deeper grass green a step darker than the rice beside it.
// (town: the ground between a village's houses, which was the palest thing on the plain: packed earth with grass in it)
const MODEL_TONE = { top: [.74, .9, .74], town: [.8, .82, .7] };
const tone = (hex, k, season) => { const t = season !== 'winter' && MODEL_TONE[k]; return t ? Math.round((hex >> 16 & 255) * t[0]) << 16 | Math.round((hex >> 8 & 255) * t[1]) << 8 | Math.round((hex & 255) * t[2]) : hex; };
// (summer rice: the same leaf green the close paddies have — scenes/hoshitoge.js, fields.js MODEL_FIELD.green — not straw)
const padTone = (hex, k, season) => k === 'pad' && season === 'summer' ? Math.round((hex >> 16 & 255) * .74) << 16 | Math.round((hex >> 8 & 255) * .96) << 8 | Math.round((hex & 255) * .8) : hex;
PALETTES.model = {
  name: '模型',
  look: Object.fromEntries(Object.entries(PALETTES.birdseye.look).map(([season, look]) => [season, Object.fromEntries(Object.entries(look).map(([k, v]) =>
    [k, k === 'sky' ? v.map(c => muteCss(c, MODEL_KEEP.sky)) : Array.isArray(v) ? v.map(c => padTone(shade(mute(c, MODEL_KEEP[k]), k === 'pad' && season !== 'winter' ? PAD_LIGHT : 1), k, season)) : tone(mute(v, MODEL_KEEP[k]), k, season)]))])),
  evergreen: Object.fromEntries(Object.entries(PALETTES.birdseye.evergreen).map(([season, v]) => [season, v.map(c => mute(c, .8))])),
  cliff: mute(PALETTES.birdseye.cliff, .7), haze: true,
  // a step darker than the map's own water (water.js): in grey the rivers were as light as the rice around them (162
  // against 173 of 255 at the Nagaoka pilot), where the close view's water is the darker of the two (131 against 144)
  water: { uSeaDeep: 0x2f7288, uSeaShallow: 0x6fb0aa, uLakeDeep: 0x437f78, uLakeShallow: 0x86b49e, uRiverDeep: 0x467684, uRiverShallow: 0x86b2ac }
};
// the same for the sea's own four colours (water-sea.js), deeper in toward grey: a model's sea is a quiet sheet
// (keep: greens.js GREENS.sea.keep takes it further outside winter)
export const modelSea = (hex, keep = .42) => mute(hex, keep, 1);

