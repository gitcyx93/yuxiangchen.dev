// What is drawn, and in which form. One place, beside js/scale-law.js (how big). The reasons, the sources and the
// rules that cannot be written as numbers are in docs/map-rules.md: look up the part you need.
//
// Three rules serve every kind of thing. Each is asked per thing, from where the camera stands, so a low view that
// holds near ground and far ground at once draws each part in the form that suits it:
//   1. Form follows the size on screen, in CSS pixels: a thing too small to read steps down a form.
//   2. Each kind has one fixed order, the most spread-out first. What is shown from afar is always among what is
//      shown closer, so the things you steer by stay put while you zoom.
//   3. Where things are drawn over each other on screen, the later one in that order steps back.
// A kind that needs something else gets its own line in the tables below, not a rule of its own elsewhere.
import { smooth } from './scale-law.js';
import { FAR_GEAR } from './far-detail.js';

// ---------- what each drawn thing is ----------
// One name for the kind of a thing, however and whenever it was built (instanced, merged, baked, one mesh or a group):
// userData.kind, set with markKind on the object, or on its material where one material draws every thing of the kind.
// Anything that treats a kind alike (an animation, a season effect, a check) asks kindOf / ofKind, never a name, a
// material or the file that built it. What a kind shares is when and how (the timings and curves below); each form of
// it still has its own drawing. A kind is added here when something first needs to ask for it.
export const KINDS = Object.freeze(['tree', 'field', 'house', 'road']);
export function markKind(target, kind) {
  if (!KINDS.includes(kind)) throw new RangeError(`Unknown kind: ${kind}`);
  target.userData.kind = kind; return target;
}
// The kind of a drawn object: its own, else its material's, else that of the group it is in.
export function kindOf(object) {
  for (let o = object; o; o = o.parent) {
    const kind = o.userData?.kind ?? [o.material].flat().find(m => m?.userData?.kind)?.userData.kind;
    if (kind) return kind;
  }
  return null;
}
// Every drawn mesh of a kind under root (a scene or a group).
export function ofKind(root, kind) {
  const found = []; root.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine) && kindOf(o) === kind) found.push(o); });
  return found;
}

// ---------- rule 1: form by size on screen ----------
// focal: the screen's height in CSS pixels over 2·tan(half the field of view); depth: how far in front of the camera.
export const pixelsOf = (size, depth, focal) => size * focal / Math.max(.01, depth);
// [gone below, fully there above]. Measured minimums for screen maps (Ledermann 2022, TU Wien): a mark needs about
// 0.5 mm to be seen as a mark (3 px) and 1.25 mm plus a quarter to be recognised for what it is (10 px). Detail inside
// a thing needs each part to be a mark of its own; this map's trees and city details were already tuned to 15–25 px.
export const PIXELS = Object.freeze({ mark: [2, 4], shape: [8, 12], detail: [16, 24] });
export const formShown = (pixels, [gone, full]) => smooth(pixels, gone, full);
// A house is about this wide. Below a mark's size houses are not drawn one by one: the town's ground colour stands for them.
export const HOUSE_SIZE = .104;
// That colour, where the houses are not drawn: the streets' own mixed with the roofs' (the mean of the four roof
// colours in houses.js), three parts roofs to one of street, so a town from afar is one patch that stands out from the fields.
export const TOWN_ROOFS = 0x85605c, TOWN_ROOF_SHARE = .75;
// A mountain tree is about this tall. Below a mark's size trees are not drawn one by one: the ground's wood colour, lit
// by the slope it lies on, stands for them. Between every tree and none, the woods are fewer, larger trees
// (scale-law.js treeTypify): of the trees, one in treeTypify^TREE_THINNING is kept. At 2 the crowns would cover as much
// ground as before, one mass of larger grains; at 4 the kept trees come to stand apart (about a tree's height and a
// quarter between them at the largest), single trees on the wood colour, as woods are drawn on an illustrated map.
export const TREE_SIZE = .11, TREE_THINNING = 6;
export const treeKeptShare = typify => Math.pow(typify, -TREE_THINNING);
// Which ones: each tree has a fixed lot (0..1, from its own tone), so those kept from afar are among those kept closer.
export const TREE_LOT = 37.31;
export const treeLot = tone => { const n = tone * TREE_LOT; return n - Math.floor(n); };
// How much of the ground the drawn crowns still cover, of what all the trees covered.
export const treeCover = typify => treeKeptShare(typify) * typify * typify;
// What rides on a line is drawn once the line itself is wide enough to be a railway and not a line on a map.
// (The line meant here is the one its trains fit, scale-law.js shinkansenScale: from afar the drawn line keeps a thin
// width of its own and says nothing about the trains. RIDERS was PIXELS.shape, 8–12 px, set when that line was 2.3
// houses wide; at one house wide (12-11) the same test hid the trains from zoom level 12 outward, though a train there
// is still 6 px wide and a hundred long. 4–6 px: whole inside about 22, gone by about 38.)
export const RIDERS = Object.freeze([4, 6]);
export const ridersShown = linePixels => formShown(linePixels, RIDERS);

// ---------- rule 2: one fixed order ----------
// The order: the given first ones, then always the one farthest from all those before it, so any number of them is
// spread over the map and empty parts fill first. Points are { x, z }; returns each point's rank.
export function spreadRanks(points, first = []) {
  const rank = new Array(points.length).fill(-1), nearest = points.map(() => Infinity); let n = 0;
  const take = i => { rank[i] = n++; points.forEach((p, j) => { nearest[j] = Math.min(nearest[j], Math.hypot(p.x - points[i].x, p.z - points[i].z)); }); };
  first.forEach(take);
  while (n < points.length) { let best = -1; points.forEach((_, j) => { if (rank[j] < 0 && (best < 0 || nearest[j] > nearest[best])) best = j; }); take(best); }
  return rank;
}

// ---------- rule 3: room on screen ----------
// Each thing is { rank, x, y, radius (all on screen), crowded (last answer), pinned (the selected one), away (not in view) }.
// outline (optional): a function giving the model's outline on screen, for a close view.
// Centres closer than `hide` of the two radii together are too close; a thing returns once there is `show` of it.
export const CROWDING = Object.freeze({ hide: .45, show: .52 });
// Seen close (the view and both places within `within` of the camera, `leave` times that until it lets go), one place
// hides another only where the two models themselves meet on screen: the rings are wider than what is drawn, and
// Shibata Castle went from beside Shimizu-en, its empty moat left behind. One already hidden returns once they are `gap` pixels apart.
export const CLOSE_NEIGHBOURS = Object.freeze({ within: 16, leave: 1.08, gap: 1 });
// The gap in pixels between two outlines on screen (the outermost points of each model, [x, y]); below 0 they meet. The
// widest gap along any line's normal is the answer; the sides of both outlines are among the lines tried.
export function outlineGap(a, b) {
  let gap = -Infinity;
  for (const P of [a, b]) for (let i = 0; i < P.length; i++) for (let j = 0; j < i; j++) {
    const nx = P[i][1] - P[j][1], ny = P[j][0] - P[i][0], l = Math.hypot(nx, ny); if (l < 1e-6) continue;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of a) { const d = (x * nx + y * ny) / l; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const [x, y] of b) { const d = (x * nx + y * ny) / l; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    gap = Math.max(gap, b0 - a1, a0 - b1);
  }
  return gap;
}
export function crowdedOut(things) {
  const rank = t => t.pinned ? -1 : t.rank;
  const order = things.map((_, i) => i).filter(i => !things[i].away).sort((a, b) => rank(things[a]) - rank(things[b]) || a - b), kept = [], out = new Set();
  for (const i of order) {
    const t = things[i], room = t.crowded ? CROWDING.show : CROWDING.hide;
    if (!t.pinned && kept.some(q => {
      const dx = t.x - q.x, dy = t.y - q.y;
      // A tall exhibit and its name can overlap on a diagonal even when the two ground circles clear.
      if (t.exhibit && q.exhibit && Math.hypot(dx / (t.exhibit.x + q.exhibit.x), dy / (t.exhibit.y + q.exhibit.y)) < 1) return true;
      return Math.hypot(dx, dy) < room * (t.radius + q.radius)
        && !(t.outline && q.outline && outlineGap(t.outline(), q.outline()) >= (t.crowded ? CLOSE_NEIGHBOURS.gap : 0));
    })) out.add(i); else kept.push(t);
  }
  return out;
}
// A place may still carry a reachable limit of its own in data/spots.json (showWithin).
export const REACH = 85; // the farthest zoom level of the map (render-policy.js VIEW.maxDistance)
// What a destination is known by is seen from everywhere. Every other sight comes in at WITHIN.sight, where the view
// holds about one destination: from afar the map shows where to go, close up what is there.
export function spotVisibleUntil(spot) {
  if (spot.signature) return spot.lesserUntil ?? Infinity; // (a lesser one, while the best-known stand from afar: spotmodels.js stands)
  const requested = Number(spot.showWithin), own = Number.isFinite(requested) && requested > 0 && requested <= REACH ? requested : Infinity;
  return Math.min(own, WITHIN.sight);
}

// The three Niigata city symbols change between their two arrangements (scale-law.js CITY_GROUP) in one step: grouped
// once the fold weight passes foldAbove (zoom 9 on the way out), apart again below unfoldBelow (zoom 8 on the way in).
// (Until 12-11 they were .88 and .75, zoom 15 and 12.5: between the two the city looked different by the way one had
// come, and from 9 to 14 on the way out the tower and the market were lost among the blocks. The owner wants the
// landmarks at a glance, so both ways now show the group from 9 outward; the one zoom level between the two is what
// a wheel's back-and-forth needs so the change does not flicker. The weight is smooth(ln z, ln 5.5, ln 19): .348 at
// 9, .219 at 8.)
export const CITY_GROUP_SWITCH = Object.freeze({ foldAbove: .34, unfoldBelow: .22 });
// ---------- room between places (displacement) ----------
// Two places closer than their models are wide cannot both be drawn where they are. The lesser one is moved straight
// away from the other, once, when the map is built, until both fit at the distance where sights are looked at; what a
// destination is known by and what is fixed to the ground never move. A place keeps to the land and to its side of a
// river, and moves no further than the room it needs: one that still does not fit steps back as before (rule 3).
// room: the gap between two centres as a share of their two full radii together (docs/map-rules.md, section 5).
export const PLACE_ROOM = .26;
// ---------- a place's flag ----------
// The flag stands in for the model while the model is too small to say what it is, and steps back as the model takes
// over. Asked per place, from the model's height on screen (rule 1), so every distance and every tilt gets what suits
// it and no bands of zoom are needed:
//   flag  icon and name     the model is smaller than the flag's own icon would be: the icon tells what it is
//   name  the name alone    the model is larger than the icon: a picture of it beside it says nothing more
//   none  nothing           the model fills a good part of the view: it is what you are looking at, and it is tapped
// [back to the earlier form below, on to the next form above], in CSS pixels, so a place at the edge does not flicker.
export const FLAG_FORMS = Object.freeze({ name: [44, 54], none: [240, 280] }); // none: about a third of the view's height
export function flagForm(pixels, previous = 'flag') {
  if (pixels > FLAG_FORMS.none[previous === 'none' ? 0 : 1]) return 'none';
  return pixels > FLAG_FORMS.name[previous === 'flag' ? 1 : 0] ? 'name' : 'flag';
}
// From beyond WITHIN.sight a destination's flag carries the destination's name: from afar the question is which part
// of the prefecture to go to, close up which place.
// A place's model is drawn larger than life from afar and stands over the houses around it then. Houses are built up
// to the model's own size up close; whichever of them the model covers at this zoom level are not drawn. The model's
// footprint is this share of its selection ring (the ring is spotRadius·.85, the footprint spotRadius·.5: world.js).
// These slots are for ordinary POI models, not full-scene cutouts.
export const PLACE_FOOTPRINT_OF_RING = .5 / .85, PLACE_HOLES = 40;

// ---------- the kinds still shown by zoom level ----------
// [starts to show, fully shown]; a single number is a plain limit. These move to rules 1 and 2 kind by kind.
export const WITHIN = Object.freeze({
  // lines on the ground
  // The railways are the tourist map's main thread: from afar a painted railway is a thin dark line about 1.5 px wide
  // (rail-paint.js), so the trunk lines stay whole out past the county view and the whole-prefecture view (overview 58,
  // render-policy.js VIEW maxDistance 85) and the branch lines come in nearer (redo-road 3; until 12-16 [70, 45] and
  // [45, 28], set for the raised ribbons, which faded out by the county view). Their trains keep the old range
  // (transport.js TRAINS_SHOW): from afar the railway is a line, not its riders.
  railTrunk: [120, 88], railBranch: [70, 45], hubStation: [45, 30], railBridgeTrunk: 60, railBridgeBranch: 40,
  // The ordinary roads (national, local) are not drawn from afar (the owner, 12-16: "道路这个事情远景本来就不应该能看得见
  // 吧"). They come in, dithered, as their asphalt reads as a road: by the same 3 px as a tree (docs/map-rules.md 3,
  // far-detail.js GEAR), at the audit's focal length (far-layers.js, 1080 CSS px at 32°, 1883 px per unit at depth 1):
  // gone where it is under 2 px wide, whole from 3 px. National .021 wide (road-network.js DEFAULT_WIDTH, model) → 19.8
  // and 13.2; local .014 → 13.2 and 8.8. (Until 12-16 [43, 23] and [16, 9]: from 43 a national road was a pale hairline
  // of under a pixel.) Their bridges go with them; the expressways, railways and the named bridges keep theirs.
  expressway: [72, 38], nationalRoad: [20, 13], localRoad: [13, 9], roadLegacy: [38, 24],
  roadMarkings: [34, 19], roadFurniture: 34,
  // things standing on the map
  landmark: 70, sight: 26, lighthouse: 60, crane: 70, harbour: 60, fishingBoat: 60,
  houses: 40, closeLayer: 8, beach: 22, houseShadow: 70, riverStones: 28, fieldTiles: 60,
  // names
  stationNameTrunk: 40, stationNameLocal: 13, placeInfo: 1, regionTag: [95, 28], cityName: 155, cityNameLean: 100,
});
// Rivers from afar: only the trunk rivers (the Shinano, the Agano and the like). The mountain streams are a cell or two
// wide (100 m cells, water-map.js): beyond about 60 they are under a pixel and a half and read as cracks in the hills.
// beyond: the distances from the camera over which a stream draws in (the far view's gear, far-detail.js FAR_GEAR, with
// the hills' plain colours); trunk: half-widths in cells, [gone below, kept whole above]
// (1.6 is where a river gets its grassy bank, water-distance.js); close: how far the banks come in, cells. Lakes stay.
// pond (redesign 12-12; the far review 12-11: "秋天距离 83 山里还看得到零星的蓝点"): the still water that is not a
// named lake and is small — fewer cells than `cells` (100 m each) and round, its area under `round` times the disc of its
// widest half-width — draws in with the streams (water-map.js marks it at start-up in the raster's spare alpha). Those
// were the dots: ten pieces of 13 to 114 cells as wide as a trunk river (the other 306 such pieces are narrow and went with the streams already). Okutadami (about 600 cells), the plain's named
// lakes (tools/build_water.py LAKES) and the river pieces (long, not round) stay; and only in the hills (`hills`: the
// ground's relief height, aRelief, over which it counts as hill, as the far view's light uses it, map-surface-nodes.js):
// the plain's small round lakes near Niigata (130 cells and so) are the plain's own and read at 60.
export const FAR_RIVERS = Object.freeze({ beyond: FAR_GEAR.rivers, trunk: [1.5, 2.4], close: 5, pond: Object.freeze({ cells: 200, round: 4, hills: Object.freeze([.18, .65]) }) });
// The same model in two forms, crossfading: the plain one from afar, the fuller one closer.
export const MODEL_FORMS = Object.freeze({ plainBeyond: 26, fullWithin: 32 });
// How many of the shore pines and groves stand (details.js, the 'woods' tier): all of them up close, a fifth from afar.
export const woodsDetail = z => .2 + .8 * (1 - smooth(z, 30, 75));
// The pale ridges between paddies melt into the paddies from afar.
export const paddyRidgeMelt = z => .5 * smooth(z, 25, 70);
// The rice in the wind (summer and autumn): where a gust bends the stalks over they show their paler side, so bands of
// light travel downwind across the plain's rice colour (ground.js) and the paddies drawn on it (fields.js), as one
// (season-blend.js windSway). light: how much lighter and darker, at a gale.
export const RICE_WAVE = Object.freeze({ light: .18 });
// Up close the rice stands up (the full-detail form of rule 1; fields.js): rows of plants with a height, seedlings in the
// water in spring, full in summer, gold in autumn, gone under the snow; they lean with the same wind. within: the zoom
// level they are drawn inside (as close as the houses' own details); tall: a full plant, in map units (a fifth of a
// house); rows: plants to a map unit; layers: how many slices the height is drawn in; lean: how far the tips go over
// in a gale, of the height.
// (tall was .03, a fifth of a house, and rows 62: the plant is the town's now, field-detail-nodes.js TOWN — .83 m of rice at
// the size the map's rows already had, a twelfth of a house, planted .0045 × .0027 apart; `rows` and `lean` are only read
// by the old WebGL shader. layers was 8: at .0125 the slices of a summer plant lay 7 pixels apart from the close view's edge.)
export const RICE_PLANTS = Object.freeze({ within: 9, tall: .0125, rows: 62, lean: .9 });
// Clouds clear away as you come down to the ground.
export const cloudsShown = z => smooth(z, 9, 16);
// Around a mountain attraction: its road, its facilities and its small things come in at these distances to the site.
export const SITE_DETAIL = Object.freeze({ road: [14.2, 11], small: [11.5, 9], facilities: [13.2, 9.6] });
export const siteDetailShown = (distance, stage = 'facilities') => { const [far, near] = SITE_DETAIL[stage] || SITE_DETAIL.facilities; return 1 - smooth(distance, near, far); };
// A place with a close-up of its own unfolds between its near distance and this one, unless its pack says otherwise.
export const AREA_FAR = 20;
export const shown = (z, [far, near]) => 1 - smooth(z, near, far);
