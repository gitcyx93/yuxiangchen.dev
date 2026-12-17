// The far view (?far=1; user 12-10: "远景按你建议来，A 做底叠 C 和 D", then "不能像示意图那么随便").
// From the whole-county view the map is read as a map: which part is plain, which is mountain, where the towns are.
// Nothing here picks a new colour. The model's palette already has a law (palettes.js, PALETTES.model): woods the
// darkest, rice the brightest, towns their own tone, the strongest colour kept for the landmarks and labels. Up close
// that law is carried by the detail painted over each kind of land; from afar the detail is smaller than a pixel and
// averages every kind toward one olive. So past FAR_VIEW.range the ground, the fields and the woods drop the detail
// and show the palette's own colour for their kind, a step lighter (plain) or darker (woods) so the law reads at a
// glance. Light, shadow, haze and grade are the map's own and untouched (docs/art-baseline: one light, one set of
// colours at every distance; nothing from a filter). Off (the default), no material is touched.
// The landmarks stood up from afar: spotmodels.js (FAR_VIEW.stand). The names: labels.js (FAR_VIEW.names).
import { Color } from 'three';
import { ART } from './art.js';
import { FAR_DETAIL, FAR_GEAR } from './far-detail.js';
import { cameraPosition, positionWorld, smoothstep, mix, vec3, uniform } from 'three/tsl';

const query = new URLSearchParams(globalThis.location?.search || '');
const lin = hex => { const c = new Color(hex); return vec3(c.r, c.g, c.b); };
export const FAR_VIEW = {
  on: query.has('far') ? query.get('far') !== '0' : ART.model, // (12-11, user: merged into the map; on with the miniature model, ?far=0 off)
  // [not at all within this distance from the camera, fully beyond this one], per point on the ground: the far view's
  // gear, one span for every switch to the far drawing (far-detail.js FAR_GEAR). The ground blend (ground-blend line,
  // GROUND_BLEND.far = [20, 48]) is whole within 20 and gone by 48: this takes over across its fade.
  range: FAR_GEAR.ground,
  // what is left out and what is larger from afar (far-detail.js; ?farstyle=old: as before 12-11)
  detail: FAR_DETAIL,
  // how much of the plain colour replaces the land's own from afar
  strength: .92, trees: .85, fields: .92,
  // the steps in lightness that make the palette's law read from afar (ours, by eye on the whole-county view)
  step: { plain: 1.16, wood: .7 },
  // autumn: how much of the woods' own turned colour the far hills keep (all of it and the hills are as light as the
  // gold plain again; none and autumn is only in the fields)
  autumn: .55,
  // winter: the palette's woods and slopes are as white as its rice, so the law has nothing to stand on. The wooded
  // hills take the design language's far mountain (.pdl/game/tokens.json color.mountain #7E92A4) by this share, and
  // their tops its snow (color.snow #F4F5F2).
  winter: { mountain: 0x7e92a4, snow: 0xf4f5f2, share: .72, tops: [2.2, 4.6] },
  // winter with little snow (the winter line's ?snow=, not on this branch): 1 is full snow, 0 none. The winter line
  // sets FAR_VIEW.snow.value from its own amount when the two are merged; the winter share above is scaled by it.
  snow: uniform(1),
  // The landmarks stood up from afar (owner 12-12, of sketch C in far-view/sketches.html: 「地标立起来的效果，我要做的是
  // 这个。在远景的时候，把这个地标立起来」; 12-11: 「让整个画面永远都不会空…把景点拖出来，又不需要让景点在那里不停地缩放」).
  // From afar the few places a destination is best known by stand as in sketch C: the place's own model, grown and
  // whole, on a warm white oval drawn flat on the screen under it, its name on a small tag under the oval; the map's
  // flag over it is not shown (the tag says it once). Coming closer the oval fades and draws in while the model settles
  // back to its size on the ground: no step, nothing swapped. How large it stands is the far view's growth
  // (far-detail.js FAR_DETAIL.models, by the distance from the camera to the model), which goes to the standing places
  // only. spotmodels.js standWeight, layPlates; labels.js (the tag); css/map.css .pin.ondisc.
  // ?disc=0: off (the places shown and grown as before 12-12, each with its flag).
  stand: {
    on: query.get('disc') !== '0',
    // Everything below is sketch C's, read off the code that drew it (owner 12-12: 「做个一模一样的」), not off its
    // picture: /Volumes/T7/niigata-projects/far-view/tools/compose.cjs line 16
    //   c: { quiet: .45, marks: { scale: 1.9, base: true, tag: true, tiers: 1, gap: 80 } }
    // and compose-page.js lines 120-153 (`pill`, `if (opt.marks)`), on a 1280x800 view in screen pixels.
    // which: the S and A tiers (`tiers: 1`), by tier then the map's order, each one closer on screen than `gap` px to
    // one already kept stepping back; the rest are not drawn from afar (the B ones come in at `lesserUntil`).
    tiers: ['S', 'A'], gap: 80, lesserUntil: 50,
    // a place cut into the land stands by one piece of it: Yahiko, GALA and Naeba by their landmark (the model the map
    // drew there before), these by the piece named here (arrival-models.js, landscape-models.js feature names).
    // Hoshi's terraces are the land itself (`lies`): its plate and tag are laid the same way under its buildings, which
    // are not lifted or grown.
    pieces: { myoko: 'highland-lodge-anchor', kiyotsu: 'tunnel-view' }, lies: ['hoshi'],
    // the model: 1.9 times its own size in this view (far-detail.js FAR_DETAIL.models.grow), whole and upright, its foot
    // `foot` of the plate's half height below the plate's middle (the sketch drew it at foot + ry * .25).
    // the plate, an oval flat on the screen: half width `width` of the grown model's width on screen, held to
    // `least`..`most` px, half height `flat` of that; filled `fill`, its shadow `shadow` blurred `blur` px and `drop` px
    // down; a line inside it (`inset` px in, across and down), the S tier's `gold` `goldWidth` px wide, the rest `line`
    // `lineWidth` px.
    plate: { foot: .25, width: .56, least: 16, most: 60, flat: .4, fill: 'rgba(255,252,243,.95)',
      shadow: 'rgba(30,45,35,.45)', blur: 10, drop: 3, inset: [2.5, 2], gold: '#e2a019', goldWidth: 2.2,
      line: 'rgba(120,110,90,.55)', lineWidth: 1.2 },
    // the name: a round-ended tag `below` px under the plate's lower edge (centre to centre), its word `size` px in the
    // page's --fun at weight 400 (S 15, A 13; css/map.css .pin.ondisc), as tall as `tall` times that and `wide` times
    // it wider than the word; the S tier's word has a gold star before it. ink: the sketch's word colour by season
    // (compose-page.js PAL .ink). names: the sketch's shortenings of the Chinese names.
    tag: { below: 13, size: { S: 15, A: 13 }, tall: 1.75, wide: 1.2,
      ink: { summer: '#2b3a2e', winter: '#2e3b48', autumn: '#3a2f25', spring: '#2b3a2e' },
      names: [[/^新潟市水族馆.*$/, '新潟水族馆'], [/大烟花大会$/, '烟花'], [/^史迹/, ''], [/^道之驿 Marine Dream /, '能生·']] },
  },
  // The names (labels.js, css/map.css .city.region and .city.major): shown from this zoom level outward. regions: the
  // four parts the county is spoken of in, each at the middle of its lowland (Sado's on the sea off its south-west shore:
  // on the island it lay over the gold mine and the island's own flag). major: the cities set a size larger.
  names: { from: 38,
    regions: [
      { name: { zh: '下越', en: 'Kaetsu', ja: '下越' }, lonlat: [139.36, 38.0] },
      { name: { zh: '中越', en: 'Chuetsu', ja: '中越' }, lonlat: [138.93, 37.33] },
      { name: { zh: '上越', en: 'Joetsu', ja: '上越' }, lonlat: [138.33, 37.07] },
      { name: { zh: '佐渡', en: 'Sado', ja: '佐渡' }, lonlat: [138.08, 37.84] }],
    major: ['新潟市', '長岡市', '上越市'] }
};

// 0 near, 1 far, for a point in the world
export const farWeight = (world = positionWorld) =>
  smoothstep(FAR_VIEW.range[0], FAR_VIEW.range[1], cameraPosition.distance(world));
export const farMix = (colour, zone, amount, world = positionWorld) => mix(colour, zone, farWeight(world).mul(amount));
// the plain: the palette's rice colour for the season, a step lighter
export const farPlain = rice => rice.mul(FAR_VIEW.step.plain);
// the wooded hills: the palette's mountain colour, a step darker; in winter toward the far mountain, snow on the tops.
// winter: the winter weight at the point (0..1); height: the ground's height there
export function farWood(mountain, winter, height) {
  const W = FAR_VIEW.winter, cold = mix(lin(W.mountain), lin(W.snow), smoothstep(W.tops[0], W.tops[1], height));
  return mix(mountain.mul(FAR_VIEW.step.wood), cold, winter.mul(FAR_VIEW.snow).mul(W.share));
}
