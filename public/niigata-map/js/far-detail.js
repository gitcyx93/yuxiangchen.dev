// What the far view leaves out and what it makes larger (user 12-11, choosing between two samples of the far view:
// "选b" — "为远看而做": large plain faces, nothing under about 3 px, the landmarks larger still. docs/map-rules.md 3:
// "小于约 3 像素不单独画，并成一片颜色"; "拉远后近景的细节不能变成一片噪点").
// The numbers only, with no renderer in them: the Three forest (forest-nodes.js), the native forest
// (native-map/forest/forest-shaders.js) and the landmarks (spotmodels.js) read the same ones. FAR_VIEW.detail
// (far-view.js) is this table. ?farstyle=old: as it was before 12-11. Off with the far view itself (?far=0).
// The trunk rivers and the Shinkansen's portals are show-law.js (FAR_RIVERS, WITHIN.railPortal); the woods' colour by
// height and the towns' blocks are greens.js (GREENS.bands, GREENS.town).
import { ART } from './art.js';
const query = new URLSearchParams(globalThis.location?.search || '');
const far = query.has('far') ? query.get('far') !== '0' : ART.model; // (far-view.js FAR_VIEW.on, the same rule)
// The far view's gear (redesign 12-12; the far review 12-11 found six switches each in its own span and on two measures:
// trees 30–50 and the plain colours 30–50 by the distance from the camera, the towns' blocks 38–52 (winter 30–45) by the
// same, and the county's frayed edge 32–48, the streams 38–60 and the tunnel portals 46–60 by the whole view's zoom
// level. Pulled out, a view showed the near drawing beside the far one: the trees gone and the towns still in crumbs,
// the hills in plain blocks and the streams still cracking them; with the camera low, the switches by zoom level flipped
// the whole screen at once while those by distance passed as a band from back to front).
// One measure now: the distance from the camera to the point on the ground, or to the thing standing on it, so in a low
// view the far drawing begins at the back and comes forward as one band. [begins, done]; every one done by 50. Each
// line is a near thing and what stands for it from afar, and the two go in the same span, so no view has the one
// without the other:
//   ground  the plain colours of each kind of land and the hills' large light (far-view.js FAR_VIEW.range, large)
//   trees   the trees on the hills step out (forest-nodes.js, native forest) — while the woods take their plain colour
//   town    a town's houses and its ground become one pale block (greens.js GREENS.town, its houses greens-nodes.js
//           farHouse, the native houses house-look-buffer.js), every season — while the houses are still drawn
//   rivers  the streams narrower than a trunk river, and the ponds, draw in from their banks (show-law.js FAR_RIVERS)
//           — while the hills they crack turn to plain blocks
//   edge    the county's frayed edge is drawn in to its outline and the board's shadow comes out (ground-blend.js
//           GROUND_BLEND.edge.board) — while the land inside takes its plain colours
//   portals the Shinkansen's tunnel portals sink away (world.js) — the line in the hills is a line, like the streams
//   models  the landmarks grow (spotmodels.js; by the distance to each model) — as what is around them is made plain
// No order between them: each pair is the near and the far of one thing, and the pairs read together (a town in
// blocks beside hills still in trees was the mismatch). 30 is where a tree is about 3 px (docs/map-rules.md 3: "小于约
// 3 像素不单独画"), 50 where the last were 2 px and read as grain (far-detail trees, 12-11).
const GEAR = Object.freeze([30, 50]);
export const FAR_GEAR = Object.freeze({ ground: GEAR, trees: GEAR, town: GEAR, rivers: GEAR, edge: GEAR, portals: GEAR, models: GEAR });
export const FAR_DETAIL = Object.freeze({
  on: far && query.get('farstyle') !== 'old',
  // The trees on the hills: from 60 away a tree is 2 px and the thinned-out ones left standing were a grain over every
  // slope. Each tree steps out at its own lot across `range` (distance from the camera to the tree: the far view's own
  // range, FAR_VIEW.range, so the wooded ground has taken the woods' plain colour by the time the last tree is gone);
  // `over` a little past 1 so none is left at the far end. lot: the two numbers its lot is drawn from its tone with.
  trees: Object.freeze({ range: FAR_GEAR.trees, over: 1.02, lot: Object.freeze([53.77, .61]) }),
  // The places hard by the county's edge (art review 12-12: Okutadami, grown, lay half over the paper outside). Each
  // has its own `grow` in place of `models.grow` below (1: no larger than the map's own law), and `to`: the [lon, lat] its
  // model stands at from afar, far enough inside the county to keep its foot on it. It moves there across `range`.
  // The ski hills and the gorge are part of the terrain and take neither (they are not grown here at all).
  edge: Object.freeze({
    okutadami: Object.freeze({ grow: 1, to: Object.freeze([139.13, 37.22]) }),
    itoi: Object.freeze({ grow: 1, to: Object.freeze([137.9, 37.02]) }),
  }),
  // The landmarks: a standing place's model (far-view.js FAR_VIEW.stand; with the stand off, every place's) is this
  // much larger again than the map's own law has it (scale-law.js spotGrow, fineFarLift), coming in across `range` (the
  // distance from the camera to the model: FAR_GEAR); the plate it stands on and the tag under it come in on the same
  // weight. 1.9 is sketch C's (far-view/tools/compose.cjs marks.scale: each model 1.9 times its size in the picture of
  // the map's own law); it was 1.45 (the sample's 2.3 over the 1.6 it stood at) while every place grew.
  models: Object.freeze({ range: FAR_GEAR.models, grow: 1.9 }),
  // The one piece a place is known by, grown on its own from afar (owner 12-12, for Murakami, Ogi and Kiyotsu, which
  // could not be told from 45 away: 「模型不变，拉远时只把最有辨识度的那一件单独放大」). The model stays as it is; only
  // that piece grows about its own foot, on top of what the model as a whole does, across `range` (the view's zoom
  // level: from 14, where the model is seen whole and needs no help, to 45, where it has to be named without its tag).
  // `grow` is at most 3: the map's ceiling for a thing drawn larger than itself so it can still be read
  // (docs/map-rules.md 第 5 节 放大, and the few large houses and trees, HOUSE_TYPIFY_MAX, TREE_TYPIFY_MAX). Only
  // standing things grow; the ground a place lies on is the land's and does not (第 2 节「景点的地面属于地形」).
  // piece: for a place that is part of the land (Kiyotsu), which of its features (landscape-models.js feature names).
  // range: a place's own, in place of the one above.
  // offshore (Ogi): the tub sat in its cove under the shore's trees; grown, it goes out onto the open sea, along `toward`
  // ([x, z], map axes: Ogi is the island's south tip, the sea is south; a little east, off the ferry's line) until its near edge is `gap` past the shore:
  // `shore` (map units from its place in the cove to the open water's edge, measured on the picture at 14 and 30,
  // 12-12: about 1.3) + gap + its own half width as grown (`half`, in the piece's own units: the hull's radius).
  // So it clears the shore line at any size, where a fixed step (round 1: 1.5 of the model's units) left it half on
  // the sand at 30.
  // path (Kiyotsu): where the piece stands at each zoom level, [level, east, south] in map units from its own place,
  // on the ground there (the land's height under it, not a lift of its own). It also turns to face south (`face`).
  // rise (Kiyotsu): the zoom levels across which it comes up out of its niche onto the land; settle: [from, to, size],
  // the size it eases back to between those levels, as the model's own growth takes over (in place of `grow` from afar).
  signature: Object.freeze({
    range: Object.freeze([14, 45]),
    places: Object.freeze({
      murakami: Object.freeze({ grow: 2 }),                         // the row of hanging salted salmon (spotmodels.js murakami). (At 3 the rack stood taller than the town's hills from the opening view, 12-12; at 45 it read at 3, at 2 not yet seen)
      // one tub boat with its boatwoman. (At 3 it was the largest thing on the opening view, 142 px wide beside Sado
      // Kinzan's 67, coordinator 12-12: "要的是认得出，不是最抢眼". At 1.4 it is 66 px there, no larger than Kinzan.)
      // range: out on the water and full size by 26, so that at 30 it is clear of the shore.
      ogi: Object.freeze({ grow: 1.4, range: Object.freeze([14, 26]),
        offshore: Object.freeze({ toward: Object.freeze([.35, .94]), shore: 1.3, gap: .35, half: .45 }) }),
      // the tunnel's end: the water-mirror viewpoint in the gorge (landscape-models.js mirrorPortal). It is cut into the
      // gorge's west wall facing the river, and from 14 and 45 away the gorge's own rim stood between it and the camera
      // (12-12, a ray from the camera met the land .27 and .23 short of it). So it comes up out of its niche and stands on
      // the rim, and from afar it moves along the gorge to stand over the tunnel's own line by the place's coordinate.
      // rise: across these zoom levels it comes straight up out of its niche, from the niche's floor to standing on the
      // land under it (eased out: half way up by 6.5, so that from 6 it shows over the rim, where at home in the wall it
      // is hidden; r2 12-12: round 2 put it on the bank at once, a jump of the gorge's depth between 5 and 6, then a dark
      // box hanging on the cliff to 10). It grows and turns to face south (`face`) across `range`, at the same time.
      // path: where it stands, [level, east, south] in map units from its niche: by 10 on the west rim just behind the
      // niche (.35 west: its grown plan wholly on the bank, the wall's top is .255 from the river and it .185); from 14 to
      // 40 north along the west bank, down the gorge as the tunnel runs (about 10 degrees off the gorge's line), to
      // (-.5, -.05) from the place's coordinate: 1.39 km off it, by the tunnel's entrance (scenic-terrain.js makeKiyotsu).
      // Round 2 stood it 2.5 km west, on another slope, to clear GALA; the brief (r2 12-12) is as near as it can and along
      // the gorge. Not nearer: from 30 out GALA's grown model reaches west to the gorge, the last mast of its gondola by
      // the river, and at (-.25, 0) (.69 km) the piece's corner touched that mast's top at 45, the cable running from it
      // down to the hall: it read as the gondola's top station. At (-.5, -.05) there are 9 px between them at 45.
      // GALA is also told apart by height and size: the rim it stands on is higher than GALA's valley (its foot 2.1,
      // GALA's 1.75: it stands above the hall on the screen), and it settles (`settle`) to 1.8 by 45 as the model as a
      // whole grows on (scale-law.js siteEmphasis): 25 px wide at 45 to the hall's 37, a dark upright block beside a
      // pale long one. (At 2.5 all the way it was 35 px, the hall's width.)
      // grow 2.5: 52 px wide at 14 (round 2, accepted).
      kiyotsu: Object.freeze({ grow: 2.5, settle: Object.freeze([14, 45, 1.8]), piece: 'tunnel-view', face: true,
        range: Object.freeze([5, 14]), rise: Object.freeze([5, 10]),
        path: Object.freeze([[5, 0, 0], [10, -.35, .02], [14, -.35, .02], [40, -.70, -.69]].map(Object.freeze)) }),
    }),
  }),
  // The hills' large light and shade from afar (FAR_GEAR.ground's range, by farWeight): one table, a column a season
  // [spring, summer, autumn, winter]. Two ways, both by the land's large form — the height field smoothed (relief.js
  // farReliefTexture: made at start-up from the elevation already loaded, no data file), over about `near` metres for
  // the first and `wide` for the second:
  // swap  (coordinator 12-11, after "山的明暗碎纹压不掉，来自地形网格本身") how much of the ground's lighting is taken from
  //       the form smoothed over `near` in place of the mesh's own normal, so a range is a few lit faces and shaded ones,
  //       not creases (the rest stays the mesh's, so a main ridge keeps its edge). steep: the smoothed slopes are this much
  //       steeper, since smoothing flattens them. shadow: how much of the shadow the hills throw on themselves is taken
  //       off there (with the lighting alone the woods' lightness still varied by ±38, the creases being cast shadows as
  //       much as shading); on the hills only, so what a landmark or a cloud throws on the plain stays.
  //       Not in winter (coordinator 12-11: "雪山变灰变软，像蒙了一层雾"; the snow is read by its creases).
  // tone  (redesign 12-12; coordinator: "冬天的远山也要有受光面、背光面的大块，同时雪的细褶还在") the normal is not
  //       swapped, so the mesh's creases and their shadows stay; the form smoothed over `wide` (the ranges, not the
  //       ridges: at 1500 m it fell on every spur, blots 30–60 px wide at 83) only tones the ground's colour, by how far its
  //       face leans toward the light or away from it compared with level ground; on the hills, not on towns or water,
  //       and in winter only where the snow lies. lean: the lean (in the dot of the face with the light) at which a face is
  //       wholly lit or wholly shaded; lit / shade: what a wholly lit face's colour and a wholly shaded one's are multiplied
  //       by (1: no tone). Winter: lit back to white (the snow's lit colour #F3F2EE), shade the snow's own turned-away
  //       colour, the cool blue-grey #C8D1DB (= snow-cover.js SNOW_LOOK.shade; both measured in the lab's snow,
  //       scene-desc DESIGN.md; .pdl/game tokens.json color.mountain #7E92A4 is the same cool side); by eye at 60, 83, 100.
  // Spring, summer and autumn keep the swap (r2 12-12, tried with the tone in place of it, as winter: with the mesh's
  // creases back the wooded ranges read as crumpled — the fine variation on the hills up by about a sixth at 83 — and
  // not as blocks; calming the creases toward level and toning by the form only made the swap again by another road,
  // flatter). ?farlarge=0: the far view without either, to compare.
  large: Object.freeze({ on: query.get('farlarge') !== '0', near: 1500, wide: 4000,
    swap: Object.freeze({ share: Object.freeze([.85, .85, .85, 0]), shadow: Object.freeze([.6, .6, .6, 0]), steep: .55 }),
    tone: Object.freeze({ steep: 1, lean: .1,
      lit: Object.freeze([[1, 1, 1], [1, 1, 1], [1, 1, 1], [1.3, 1.3, 1.3]].map(Object.freeze)),
      shade: Object.freeze([[1, 1, 1], [1, 1, 1], [1, 1, 1], [.645, .718, .829]].map(Object.freeze)) }) }),
});
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// how much larger a landmark's model stands this far from the camera: 1 up close
export const farModelGrow = (dist, id) => FAR_DETAIL.on ? 1 + ((FAR_DETAIL.edge[id]?.grow ?? FAR_DETAIL.models.grow) - 1) * smooth(dist, ...FAR_DETAIL.models.range) : 1;
// how much larger a place's own piece (signature.places) stands at this zoom level, over the rest of its model: 1 up close
// (a place with `settle` [from, to, size] eases from its full size back to that size between those levels)
export const farSignatureGrow = (dist, id) => { const p = FAR_DETAIL.on && FAR_DETAIL.signature.places[id]; if (!p) return 1;
  const k = 1 + (p.grow - 1) * smooth(dist, ...(p.range || FAR_DETAIL.signature.range));
  return p.settle ? k + (p.settle[2] - p.grow) * smooth(dist, p.settle[0], p.settle[1]) : k; };
// how far up out of its niche a place's own piece has come (signature `rise`): 0 at home, 1 standing on the land.
// Eased out, so it is soon over the rim (1 for a place with no niche)
export const farSignatureRise = (dist, id) => { const r = FAR_DETAIL.on && FAR_DETAIL.signature.places[id]?.rise; if (!r) return 1;
  const t = Math.min(1, Math.max(0, (dist - r[0]) / (r[1] - r[0]))); return 1 - (1 - t) * (1 - t); };
// how far along its growth a place's own piece is: 0 up close, 1 fully grown (for its shift)
export const farSignatureShare = (dist, id) => FAR_DETAIL.on && FAR_DETAIL.signature.places[id] ? smooth(dist, ...(FAR_DETAIL.signature.places[id].range || FAR_DETAIL.signature.range)) : 0;
// where a place by the county's edge stands from afar: null for the rest, else [lon, lat, how far along (0 at home, 1 there)]
export const farModelPlace = (dist, id) => { const e = FAR_DETAIL.on && FAR_DETAIL.edge[id]; return e ? [...e.to, smooth(dist, ...FAR_DETAIL.models.range)] : null; };
// where a place's own piece stands at this zoom level, from its own place: [east, south] in map units (signature `path`)
export const farSignatureAt = (dist, id) => { const path = FAR_DETAIL.on && FAR_DETAIL.signature.places[id]?.path; if (!path) return [0, 0];
  let i = 1; while (i < path.length - 1 && dist > path[i][0]) i++;
  const a = path[i - 1], b = path[i], t = smooth(dist, a[0], b[0]); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
// whether a tree of this tone has stepped out, `d` from the camera (the shaders' rule, in plain numbers for the tests)
export const farTreeGone = (tone, d) => { if (!FAR_DETAIL.on) return false; const T = FAR_DETAIL.trees, lot = tone * T.lot[0] + T.lot[1];
  return lot - Math.floor(lot) < smooth(d, ...T.range) * T.over; };
