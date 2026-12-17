// Spring, summer and autumn from the middle distance out (art-review 12-11, summer line; ?greens=0 for the map as it was).
// User 12-11: 「目前的四季几乎只改了颜色……远看的话画面不好看，就比如夏天啊，春天就是一片绿」; 12-10: 「我要一眼清晰明了地
// 看到地标、景点，包括哪块是哪块」「这边也是大块饱和一样的颜色」.
// Measured before (whole-page shots, time 14, land classes from the 100 m land-use grid; art-review/summer/REPORT.md):
//   summer, 45 away: rice 179/188/116 (hue 67°, saturation 38, value 74), woods 122/145/91 (85°, 37, 57) — 18° of hue
//   and no saturation between them, the two kept apart by value alone; autumn: rice 40°, woods 49°; spring from 100
//   out: flooded rice 170/183/167, woods 168/179/150, one pale sheet. The sea's saturation rose to 44 from afar, and
//   its shallows (#7fb9b7 on a shelf of #4e85a1) drew a bright ring round every coast.
// What this does, and nothing else: each kind of land gets its own place in hue, value and saturation by a tone over
// the colour it already has (so the light, the shade and every detail painted on it stay), in broad patches a kilometre
// or more across; a paddy is one of a few kinds per season; the sea is quieter. Nothing within `range[0]` of the camera
// is touched (the near view), nothing in winter (the winter line's), nothing at night beyond what the day's colours are.
// The kinds are kept apart in saturation on purpose, not only in hue and value (12-15; the design language's rule that
// the large areas of ground are not all equally saturated, .pdl/game/DIALECT.md 6): in spring and summer the rice is
// the most saturated, open land stands in the middle, the woods' middle belt and the hills under it are the quietest;
// autumn is apart by its own colours. Before, the four were one saturation in spring and in summer (HSL saturation of
// the toned albedo: rice .33 / .40, woods .28 / .34, hills .34 / .36, open land .35 / .37; .07 and .06 from the most
// to the least, against autumn's .54); now .27 in both (rice .46 / .50, woods .19 / .22, hills .26 / .25, open land as
// it was). Those tones (`bands.mid`, `fields`) are computed, each colour's hue and lightness held and its saturation
// alone moved; they have not been seen on a picture yet. (Those numbers are each kind's own colour under its tone.
// Past the far view's range, far-view.js, the open land is the palette's own colour a step lighter and stands at
// about .5, close under the field blocks' .54 / .57, with the hills at .27 / .26: `open` is as it was.)
// The places in hue are the design language's (.pdl/game/tokens.json color): woods toward grass-base #29541F (a deep,
// cool green, hue 109°), open land toward grass-dry #D6C26B (a sun-bleached olive), high ground a step toward the far
// mountain #7E92A4; the rice keeps the palette's own lime, the brightest green. The numbers are tones over linear
// albedo, set by eye on the whole-page picture under the model's lamp, 编.
// Shared: Three's nodes read this table through greens-nodes.js; the native layers (fields, terrain, forest) do not
// draw these three kinds at present (the whole-page shots report them not drawn) and read the same table when they do.
import { ART } from './art.js';
import { FAR_GEAR } from './far-detail.js';
const ask = new URLSearchParams(globalThis.location?.search || '').get('greens');
const num = (key, fallback) => { const v = parseFloat(new URLSearchParams(globalThis.location?.search || '').get(key)); return Number.isFinite(v) ? v : fallback; };
// each tone: [spring, summer, autumn] × [r, g, b]; winter is always 1
export const GREENS = Object.freeze({ on: ask != null ? ask !== '0' : ART.model,
  // [none within this distance from the camera, whole beyond this one] (map units, per point). The fields' fine paint
  // (fields.js FIELD_PAINT.within) is gone by 22; the near view is 5.
  range: [9, 22],
  // the field blocks' kinds come in sooner (a paddy is a plain colour sooner than a wood is): whole at 13, so a town's
  // view (12–14) has them; as a tone over the paddy's own colour, so the fine paint that is still drawn there stays
  fieldRange: [6, 13],
  // The woods by height (round 2, coordinator 12-11 after the far review: 「山还是一整块同一个绿」; the far review measured
  // the high woods 113/137/85 and the low woods 113/139/88, one colour on 78% of the county). Three belts, on the trees
  // and on the wooded ground alike, each its own hue and not only its own lightness:
  //   summer: low hills a warm yellow-green, the middle a deep green, the heights a cool grey-green toward rock
  //   spring: low hills in new leaf (and wild cherry in pale pink clumps, `bloom`), the middle green, the heights
  //           cold and grey under the last snow (the snow itself is seasons.js LOOK.spring.snow)
  //   autumn: the leaves turn from the top down: the heights already brown, the middle red-orange, the low hills green
  // rise: [low→middle, middle→high] in map units above the plain (the woods' area in thirds: a third lies under .93,
  // two thirds under 1.71); wobble: how far a broad noise pushes the belts' edges up and down, so none is a contour line.
  // Each tone [spring, summer, autumn, winter]: winter null is "as it is" and the winter line's to fill.
  // (12-15, saturation: spring's and summer's middle belt was [.26, .54, .6] and [.25, .53, .77]. The same hue and
  // lightness with a quarter to a third less saturation, on the hills' ground and on the wash under the trees: one
  // tone over both, so each keeps its hue to about 2° half-way up a slope, while a valley's leans up to 7° bluer and
  // a ridge's up to 8° yellower than before. Computed, not seen.)
  bands: { rise: [[.65, 1.15], [1.55, 2.25]], wobble: [.9, .3],
    low: [[1.7, 1.7, .8], [1.5, 1.32, .7], [.55, .94, .65], null],
    mid: [[.33, .47, .63], [.34, .44, .72], [1.7, .78, .68], null],
    high: [[.76, .8, 1.41], [1.15, .95, 1.95], [.8, .64, 1.5], null],
    // (round 3, coordinator 12-11: autumn's middle 「太艳、像铁锈」→ persimmon and tea; the heights 「炭黑色、像烧过」→ a warm
    // deep brown with a little grey-violet, the hills after leaf fall; summer's heights 「偏青、有点塑料感」→ a greyer
    // blue-green, both edges wider.) turn: the tone on the edge between the low hills and the middle, strongest half-way
    // across it: in autumn the yellow of leaves on the turn, so green does not meet red in one line
    turn: [null, null, [1.5, 1.38, .7], null] },
  // a cedar stand in any belt: a step darker and cooler than the broadleaves round it
  conifer: [.9, .94, 1.04],
  // spring's wild cherry on the low hills: clumps (size, map units; `at` the noise's threshold) in this colour by `share`
  bloom: { size: .4, at: [.6, .72], colour: [.95, .55, .62], share: .75 },
  // the woods' broad patches inside a belt: two sizes of noise (map units, a unit 2.8 km), each between `deep` and `light`
  woodPatch: { size: [1.7, .5], deep: [[.88, .94, .94], [.88, .94, .94], [.88, .94, .94]], light: [[1.08, 1.05, .92], [1.08, 1.05, .92], [1.08, 1.05, .92]] },
  // valleys and ridges on a slope (the ground blend's own pair, ground-blend.js valley / ridge, from afar too)
  fold: { valley: [.82, .9, .9], ridge: [1.1, 1.06, .9] },
  // open land that is neither rice nor woods (river flats, verges, dunes, waste): the palette's own open-land colour
  // from afar (far-view painted it the rice's), with this tone: drier and a step down, so the rice is the brighter
  open: [[.98, .94, .78], [1, .93, .74], [.96, .9, .76]],
  // the land the map calls paddy, between and under the field blocks
  rice: [[1, 1, 1.04], [1, 1, .94], [1.03, 1, .9]],
  // the plain's broad patches (river flats lusher, old dunes drier)
  plainPatch: { size: [1.3, .37], deep: [[.9, .96, .9], [.9, .96, .9], [.9, .96, .9]], light: [[1.07, 1.03, .9], [1.07, 1.03, .9], [1.07, 1.03, .9]] },
  // the field blocks: what kind of field each of a season's six tints is (fields.js PALETTE, in tintAt's order: a block
  // is mostly one kind, its neighbours a step along; 3 and 4 are the tints the near view never floods), as a tone over
  // the paddy's own colour, so the palette's own run from light to deep and whatever is painted on the paddy stay.
  //   spring: water standing before planting (two), just planted (a green cast), rice a few weeks in (two), just planted
  //   summer: early rice already paling, the main crop (two), soy beans on drained land (two: deeper and bluer), late rice
  //   autumn: ripe gold (two), a late variety still green-gold, soy turned brown (two), pale gold
  // (12-15, saturation: spring's and summer's kinds keep the hue and lightness they had and are more saturated, each
  // by .6 of the way from its own saturation to .58, so none passes summer's early rice, which stays as it was; spring
  // was [1, 1, 1], [1, 1, 1], [.92, 1.04, .9], [.8, 1.02, .72], [.84, 1.04, .76], [.95, 1.03, .92], summer after its
  // first [.94, .98, .82], [.86, .98, .9], [.6, .88, 1.3], [.7, .95, 1.4], [1, 1.06, .8]. Computed, not seen.)
  fields: {
    spring: [[.83, 1.12, 1.13], [.82, 1.11, 1.13], [.68, 1.24, 1.07], [.59, 1.23, .73], [.7, 1.21, .59], [.71, 1.28, .64]],
    summer: [[1.12, 1.02, .8], [.97, 1.05, .71], [.88, 1.1, .7], [.48, 1.13, .79], [.52, 1.26, .8], [.98, 1.23, .55]],
    autumn: [[1, 1, 1], [1, .98, .9], [.8, 1.02, .9], [.74, .74, .86], [.8, .8, .9], [1.25, 1.2, 1]] },
  // and by a paddy's own number (field-detail-nodes.js TOWN.fallow, TOWN.cut — the near view's own states, which the
  // fine paint drew only close up): reaped early in autumn (`stubble`, a pale straw; user 11-01: brown stubble read as
  // dull), left to the weeds in every season (`weeds`). Colours, shown where the fine paint is not drawn.
  stubble: [.56, .5, .34], weeds: [[.3, .36, .16], [.24, .33, .13], [.4, .34, .16]], state: num('gstate', 1),
  // Towns from afar (round 2; the far review: 「城镇是碎点，不成块；新潟市不像最大的城」, a town's L* 59 beside the
  // woods' 54). Past `range` (camera distance: the far view's gear, far-detail.js FAR_GEAR) the built-up land is one pale block in a warm tile grey, lighter than the
  // rice and the woods by 15 L* or more; `blur` is the mip of the land-use mask the block is cut from and `at` its
  // threshold, so a hamlet's few cells average away and a block's size is the town's own built-up area (Niigata the
  // largest, then Nagaoka and Joetsu: the land-use grid's, nothing drawn by hand). colour: [spring, summer, autumn,
  // winter]; winter null is "as it is" and the winter line's to fill.
  town: { range: FAR_GEAR.town, blur: num('gtownblur', 2.5), at: [num('gtownat', .06), num('gtownat', .06) + .1], share: num('gtown', .94),
    // (redesign 12-12; the far review 12-11: "一格一格的方块边，像马赛克，不像手工的块") the block was cut from one
    // sample of the blurred mask, whose cells at that level are 2^blur land-use cells (about 570 m) and showed as steps
    // along the threshold; it is cut from four, `feather` of such a cell apart on the diagonals, so the edge follows a
    // rounded outline. 0: one sample, as before (?gtownfeather=0)
    feather: num('gtownfeather', .6),
    // the houses standing on it (the native house layer, native-map/shaders.js) take the block's colour by this much, so
    // a town is light and shade on one pale block and not dark roofs on it
    houses: num('gtownhouses', .9),
    colour: [[.8, .73, .63], [.8, .73, .63], [.8, .71, .6], null],
    // (round 3) winter's column is the winter line's own numbers and switch (snow-cover.js WINTER_READ: grid the colour,
    // bareGrid its share where no snow lies), read into this one structure by greens-nodes.js townBlock; in winter the
    // houses keep their white roofs (housesIn 0)
    housesIn: [1, 1, 1, 0],
    // winter's own threshold (winter line 12-11, after its deep-winter check at 40, 60, 100: with the threshold above
    // the dark grid was thin lines at 60): over the whole built-up area. Its span is every season's, the far view's gear
    // (far-detail.js FAR_GEAR; winter had its own, [30, 45], until 12-12)
    winter: { at: [.01, .08] } },
  // the sea, outside winter: `keep` is how much of the bird's-eye map's colour stays (palettes.js modelSea keeps .42),
  // `near` how far the shallows' colour is drawn to the shelf's (the bright lip on the coasts), `shelf` how far the
  // shelf's is drawn to the deep sea's (round 2: the pale halo several kilometres wide round Sado and the mainland from
  // 60 away was the shelf, not the shallows), `dark` a step down in all four
  sea: { keep: num('gseakeep', .28), near: num('gseanear', .85), shelf: num('gseashelf', .62), dark: .97 },
  // rivers and lakes outside winter: a step darker and bluer, so a river is a line on the plain and not a paler paddy.
  // [spring, summer, autumn] × [r, g, b] (water.js mixes them by the season's weights; winter's share is no tone).
  // Summer's is the one all three had until 12-15. Spring: cold meltwater, a step bluer but no lighter (the paddies
  // beside it are flooded and pale: the river stays the darker line). Autumn: low, clear water under a clear sky, a
  // step deeper and warmer. Spring's and autumn's are reasoned from summer's and not yet seen on a picture.
  water: [[.66, .88, 1.1], [.7, .88, 1.04], [.74, .86, .96]] });
export const GREEN_SEASONS = ['spring', 'summer', 'autumn'];
