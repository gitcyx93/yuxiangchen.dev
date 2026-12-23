// Water redone (12-16, 重做水; 主人：「水，你做的是什么呀？」，他认可研究库里的水). One way for the sea, the rivers, the lakes and
// the ponds: you see the bed through the water, the water takes the light away with depth (shallow clear, deep dark),
// the bank is wet mud running under the water, and nothing white is painted on. Rules from the art lab's
// study-water/rules.json (原 = read or measured there; 编 = ours, for a map seen from far above). The lab's ported
// shader (webgpu/water/pass.mjs) is not used: we only follow its rules (docs/art-baseline/README.md, rule 2).
//
//   colour = (1 − F)·[ T·bed + (1 − T)·medium ] + F·sky + sun
//   T      = exp(−σ·(h + ℓ + .7))                       原 「水面｜透过池底的比例」, h depth, ℓ the refracted path to the bed
//   F      = .04 + .96·(1 − N·V)^5                      原 「水面｜看角分配」
//   sun    = sun light · min(30, GGX) · shadow           原 「水面｜主光亮点」
// `medium` is ours (编): the lab's pools are shallow enough that T never reaches zero; the open sea and a 5 m river
// are not, and with no light scattered back they would read black. It is the colour the water itself turns where the bed
// is gone, the game palette's deep water (.pdl/game/tokens.json water-deep #124759), lit by the same light as the bed.
// ?waterlook=0: the water as it was before (kept for side-by-side checks).
import * as THREE from 'three';
import { GROUND_BLEND } from './ground-blend.js';

const ask = new URLSearchParams(globalThis.location?.search || '').get('waterlook');
const lin = hex => new THREE.Color(hex).toArray(); // sRGB hex → linear (three's colour management)
const mudWet = GROUND_BLEND.bank.colour.map(v => v * .75); // the bank's mud at the waterline, a quarter darker 原 「岸底｜湿泥暗带」

const sandWet = [.58, .478, .324].map(v => v * .75);
export const WATER_LOOK = {
  on: ask !== '0',
  sigma: [.595, .374, .306],   // 原 「水面｜吸收系数」, per metre, linear RGB: red goes first, blue last
  extra: .7,                   // 原 the + .7 m in T
  f0: .04,                     // 原 calm water seen straight down reflects 4 %
  ior: 1.33,                   // (for ℓ: the view ray bends into the water)
  // what lies under the water (linear albedo). Inland: gravel and sand with some of the bank's mud in it (the lab's
  // bed is the lit ground itself, 原; the bank's mud alone, .13, left only a dark rim to see, 12-16 r2). The
  // sea: the beach's own sand (map-surface-nodes.js beachNodes, the mean of its two model sands) carried on under the
  // water, a quarter darker as wet (原 .75); rocky shores: wet grey rock (编); a place model's pool: pale concrete (编).
  bed: { inland: sandWet.map((v, i) => v * .7 + mudWet[i] * .3), sand: sandWet, rock: [.07, .07, .065], pool: [.42, .45, .42] },
  // the land side of the waterline (the lab's grass → mud → wet mud, 原 .75): `wet` water cells (100 m) out from the
  // edge the ground darkens toward the wet mud, broken up by noise so it is never an even outline. The lab's band is
  // ~5 % of a pond's width; ours is drawn wider so it is a few pixels from the foothill view (编).
  wet: { width: .22, mud: mudWet, grain: .08 },
  // the water's own colour where the bed is gone (编, see above). Inland water a little greyer and greener than the
  // sea: Niigata's rivers and lagoons carry silt (编; #1d4c45 read emerald against winter's bare land, 12-16 r4); the
  // sea the token itself (.pdl game tokens water-deep), as the coastal water over the shelf.
  // open: the open sea past the shelf (12-16 round 2: from the county view the sea was one flat grey-teal, the shelf
  // unreadable). The bed is gone a few metres down anywhere, so what tells shelf from deep sea is the water itself:
  // over the shelf the rivers' silt and the plankton scatter light back, greener and a little lighter; the open sea is
  // clear water that only absorbs, dark and blue (the ocean optics' coastal and open-water types). The token darkened
  // by .85 and turned toward the hue of the sky token (#80b3db), a step more saturated (12-16 r5: at .85 alone it read slate grey from the county view): clear water is blue as the sky over it. 编 from the tokens.
  medium: { sea: lin(0x124759), open: lin(0x0b2d5a), inland: lin(0x21474d), melt: lin(0x6a7e74) },
  // where the coastal water gives way to the open sea: map units from land (bent by the sea field's baked warp, so the
  // edge is not a copy of the coast). Off Niigata the 100 m line lies 10–20 km out and the shelf breaks at about 30 km
  // (1 unit ≈ 2.8 km); the Sado strait between is deeper than the shelf, so its middle is already partly open water.
  shelf: [.8, 8],
  // from afar (a pixel `far` map units and more, 12–33 m) a river is a line a few pixels wide that mixes bank, shallows
  // and channel; drawn as its channel and the sea's colour there, so rivers and the sea read as one water from the
  // county view (12-16 r4: the shallows' sand made the rivers olive lines lost in the woods). 编. From .0045 (12 m a
  // pixel) the Nagaoka view (8, 11–28 m a pixel) was mostly this, its Shinano the sea's dark blue with no bed, a deep
  // shadow down winter's pale plain (12-16 r8, the owner); from 28 m a pixel the county view still is all of it.
  far: [.01, .025],
  // how deep (metres). Rivers: a bowl across the channel, deepest mid-stream, `river.k` × the half width (drawn,
  // widened: water-distance.js), between river.min and river.max. Lakes and ponds: shelving from the shore at `slope`,
  // no deeper than `max`. 编, set so the clear margin is a band you can see from the foothill view, not a hairline.
  river: { k: .016, min: 1, max: 5 },   // (the bowl eased in, smoothstep: the shallows along each bank are wide)
  // winter's rivers: the snow holds the rain, so the rivers run low from December to the thaw (the snow country's
  // low-water season), and clear, with little silt and cold water; both let more of the bed through, taken together as
  // this share of the depth the light crosses (编). At full depth the Shinano was dark teal from bank to bank against
  // winter's pale ground, a shadow laid over the picture (12-16 r8, the owner); at .5 the middle was still twice as dark
  // as the banks; at .35 the bed shows along the banks and a little down the middle.
  winterRiver: .35,
  lake: { slope: .02, max: 3 },   // the plain's lagoons are shallow (Fukushimagata ~1 m, Toyanogata ~1 m)
  pond: { slope: .02, max: 1.1 },
  city: 5,                        // Niigata's harbour and river mouth (the city's own water mask, city-water.js)
  // a place model's water (spotmodels.js: garden ponds, pools, model rivers, coves), metres: one depth a kind (编)
  model: { lake: .9, pool: .8, river: 1.5, sea: 2.5 },
  // the sea, from the water's edge out (map units, 1 = 2.8 km): `slope` metres a unit, and two sand bars along the
  // shore at `bars` (centre, half width, height in metres), broken up along the shore by noise. 编 (Niigata's beaches
  // shelve gently and have two or three longshore bars a few hundred metres out).
  sea: { slope: 30, bars: [[.045, .018, 1.1], [.11, .03, 1.4]],
    // the waves' lean (map-surface-nodes.js seaTilt, the old sea's own), damped: at full lean their crests lit up as
    // streaks across the whole sea, the brush marks the owner disliked (12-16 r3)
    wave: .35 },
  // the sun's highlight: its spread, sharp close in, broadened where a pixel covers many waves (編; the lab's width
  // comes from the lens, ours from the pixel). The lab's lobe is GGX (原); ours is Beckmann, the lobe of facets whose
  // slopes fall in a bell (the sea's, as Cox and Munk measured from the sun's glitter, 1954): GGX's long tail, faint as
  // it is, tinted half the sea at dusk from the county view, a mauve veil, wherever the sky behind it is dark (12-16 r6;
  // r5 had narrowed GGX from .32 to .16 and .07, and the tail stayed). Far: .03, calmer than the calmest sea Cox and
  // Munk measured (.08: slope variance .003 → √(2·.003)); at .08 the path toward the sun was a quarter of the county
  // view wide, and the owner asks for a narrow one (12-16 r6). 编, for the picture. clamp 30 原.
  // glint: how bright the highlight is against the map's lit ground before `soft` rolls it off (the game's exposure,
  // which the map does not have). At 1 the dusk path sat at `soft` across its whole width, a flat block of colour; at
  // .05 it is bright down the middle and fades at the sides, and the noon sparkle close in still reaches `soft`. 编
  // soft: the game shows its HDR through a tone curve; the map has none, so a glint the sun's full strength times 30
  // came out as a flat white sheet (dusk, 12-16 r5: with the sun low over the sea, half the sea lies in its mirror
  // direction, so it is the true place of the glare, only far too bright to show anything else). The highlight is rolled
  // off toward the sun's own colour at brightness `soft` (c·x / (c + x) on its brightness): linear while faint, a sheen
  // over the water's colour at most, so the shelf and the coast still read through it. 编
  rough: [.05, .015], peak: 30, glint: .05, soft: .25, // (.35 at glint 1 laid a mauve veil over half the sea at dusk, 12-16 r5)
  // the inland ripples (inland-water-nodes.js lakeTiltNode, the old water's own) leaned this much more: they only
  // nudged a flat colour before; now they are what moves the sky and the sun on the water (编)
  ripple: 2.5,
  // the far glitter (water-look-nodes.js waterSurface): where a pixel covers many waves (px over `far`, map units) the
  // highlight is taken on one facet a cell instead of on the smooth lobe, so the path toward the sun is grains, not a
  // soft oval (the owner: 「像一块污渍，不像水面上的光」, 12-16 r7). cell: the cell's size, times the camera's height,
  // rounded up to a power of two (a few pixels a grain). lean: the facets' slope spread, one axis (Cox and Munk's calm
  // sea, √.003/√2 ≈ .04, 原; a little more so the path runs out toward the eye, 编). spin: how fast a facet turns
  // (radians a second, 编: a grain lights for about a second). pale: the glint mixed this far toward white (编: the
  // owner asked for less colour in it).
  grain: { far: [.002, .01], cell: .002, lean: [.04, .012], spin: 1.2, pale: .35 },
};
// every frame (water-light.js): the light a level, unshadowed surface gets, per unit albedo (what the bed and the
// medium are multiplied by on the unlit sea), and the sun's light for its highlight.
export const WATER_LOOK_UNIFORMS = {
  uBedLight: { value: new THREE.Color(1, 1, 1) },
  uSunLight: { value: new THREE.Color(1, 1, 1) },
  // the season's own water (water.js waterSeason): the rivers' tones by season (greens.js GREENS.water, #275; winter's
  // share no tone) taken relative to summer's, since summer is the season the media above were set in. The light does
  // the rest: the hemisphere's sky light by season (season-air.js) and the sun reach the bed and the medium through
  // uBedLight. The old winter table (water.js WATER_WINTER) is not used here.
  uWaterTone: { value: new THREE.Color(1, 1, 1) },
};
export function setWaterTone(rgb) { WATER_LOOK_UNIFORMS.uWaterTone.value.setRGB(...rgb); }
const sunPart = new THREE.Color(), skyPart = new THREE.Color(), up = new THREE.Vector3();
export function updateWaterLook(sun, hemi) {
  up.copy(sun.position).sub(sun.target.position).normalize();
  sunPart.copy(sun.color).multiplyScalar(sun.intensity);
  WATER_LOOK_UNIFORMS.uSunLight.value.copy(sunPart);
  WATER_LOOK_UNIFORMS.uBedLight.value.copy(sunPart).multiplyScalar(Math.max(up.y, 0))
    .add(skyPart.copy(hemi.color).multiplyScalar(hemi.intensity)).multiplyScalar(1 / Math.PI);
}
