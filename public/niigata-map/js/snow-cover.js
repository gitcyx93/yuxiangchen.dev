// SKETCH (winter redo). Where the winter's snow lies, for everything that carries snow: one rule, by place.
// amount 0 (early December: only the high mountains) … 1 (deep winter: everywhere, the look before this file, unchanged
// and still the default). Snow comes first to high ground and far from the sea, last to the coast, in ragged drifts.
// ?snow=0…1 for now; later the date sets it. With amount 1 nothing here adds a node to any material.
import { Color, Vector3 } from 'three';
import { ART } from './art.js';
import { dot, float, floor, fract, length, mix, positionWorld, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl';
// (value noise on a hash that keeps its precision at the map's coordinates, as grass-carpet-nodes.js)
const hash = p => { const a = fract(vec3(p.x, p.y, p.x).mul(.1031)), b = a.add(dot(a, vec3(a.y, a.z, a.x).add(33.33))); return fract(b.x.add(b.y).mul(b.z)); };
const noise = p => { const i = floor(p), f = fract(p), u = f.mul(f).mul(vec2(3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(1)), u.x), u.y); };
// (12-11, user: "12 月上旬新潟还没下雪") without ?snow= the date sets the amount, where the miniature model is the picture:
// early December only the mountains are white, the plain fills in toward the new year, deep winter from mid January.
// Outside December–February (the winter chosen by hand in another month) it is the deep winter, as before. By eye, 编.
export function snowAmountOn(date) {
  const m = date.getMonth(), d = date.getDate(), ramp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
  if (m === 11) return d <= 25 ? ramp(.3, .7, (d - 1) / 24) : ramp(.7, .85, (d - 25) / 6);
  if (m === 0) return ramp(.85, 1, (d - 1) / 9);
  if (m === 1) return d <= 20 ? 1 : ramp(1, .8, (d - 20) / 8);
  return 1;
}
const snowAsk = new URLSearchParams(globalThis.location?.search || '').get('snow'), asked = parseFloat(snowAsk ?? '');
export const SNOW_AMOUNT = Math.min(1, Math.max(0, Number.isFinite(asked) ? asked : ART.model ? +snowAmountOn(new Date()).toFixed(2) : 1));
export const SNOW_PARTIAL = SNOW_AMOUNT < 1;
// inland: [x, z, offset], 0 at the coast … 1 about 60 km from the sea (seasons.js sets it from the map); surface: the land's top
export const SNOW_SPACE = { inland: [0, 0, 0], surface: 0 };
// (art-review 12-11, winter line; user 12-10: 「现在山脚那个跟平原接壤是硬切的」「这边也是大块饱和一样的颜色」) the land of
// a winter with little snow. Before, the snow stopped on one contour 0.12 of the index wide (about 55 m of height) that
// lay along the foot of the hills, and the snowless land under it was one flat colour, because the ground's blend
// (ground-blend.js) stood down for the whole snow season. Now, ?winterland=0 for the land as it was:
//   · the snow comes in over a band (SNOW_RULE.band, upward from the line only, so nothing that was bare is snowed on):
//     thin and broken on the lower slopes (`patch`, two sizes of ragged patches), whole further up;
//   · the ground's blend carries on wherever no snow lies, on a winter ground of its own (`grass`: withered grass, the
//     grass carpet's broad patches over it), so the plain has the carpet's drifts, the woods' edge, the banks, the
//     verges and the villages' belts again, and the hills rise out of the same ground;
//   · `reed`, `fringe`: what a bank's reed belt and a village's belt of rank grass come to in winter (tawny, not green);
//   · `far`: from afar the plain keeps this share of the broad patches, and the far view's winter hills (far-view.js)
//     are cold only where snow lies — within `farTo` map units of the camera ([whole, gone]; the far view proper, 60 and
//     out, is the far line's and is left as it is);
//   · `farTree`: a bare broadleaf from afar (forest-nodes.js): how much of its own light and shade it keeps where the
//     far view would paint it one flat colour (grey discs on the snow), `farDrop` the share of them left out there, and
//     `through` how far its colour goes to the snow's under it (TREE_BARE_LOOK.through before).
// Colours linear, by eye under the model's lamp on the whole-page picture, 编; the game has no snowless winter to read.
const WINTER_LAND_ON = new URLSearchParams(globalThis.location?.search || '').get('winterland') !== '0';
// The winter's far view (t29d 12-11: from afar the winter was the least readable of the four seasons — the wooded
// hills a neutral grey 152/153/153, 13 from the plain and 7 from the towns). WINTER_FAR, the far view's winter column
// (applied in ground-blend-nodes.js winterFarWood, map-surface-nodes.js, forest-nodes.js):
//   low / share: the far wooded hills where snow lies are a cool white from their foot (was the far mountain's
//     blue-grey #7E92A4 up to 2.2 high, so lit and shaded together averaged grey); the tops still FAR_VIEW.winter.snow;
//   bare: where no snow lies, a warm withered brown; conifer: how much of its own dark green a far conifer keeps;
//   town / wall / tile / spreadTo: the towns' far mass — under snow white roofs between dark walls, from afar one
//     blue-grey block (`town`); without snow a deeper tile colour; and in winter the mass covers the whole built-up area
//     (the mask's wide reading from .03, not .06) so it stands as a block;
//   massWall / massTile: the towns' far blocks (town-mass.js): in winter their walls darker by this, and without snow
//     their tops a deeper tile, so white tops stand on dark walls and a bare town is darker than the withered plain;
//   rim: the snowy hills at the county's edge take a band of shadow (this much of the snow's own shade colour) so the
//     white hills end on the pale paper with a line. The paper itself is not touched.
// These tables, like everything below that reads WINTER_LAND_ON, are null with ?winterland=0 (the winter ground off).
export const WINTER_FAR = WINTER_LAND_ON ? { low: 0xc9d6e5, share: .9, bare: 0x7f6c57, conifer: .75, massWall: .5, massTile: .78,
  town: [.27, .31, .4], wall: [.11, .115, .135], tile: [.075, .08, .095], spreadTo: [.03, .16], rim: 1 } : null;
// WINTER_READ, the winter read from afar:
//   calm: the far snowy hills were the noisiest of the four seasons (their lightness ±44 against the summer's ±36; hiding
//     every tree changed nothing, so it is the white ground itself: lit white against shaded). From afar the snow's own
//     colour is [toward the sun, away from it] of what it was, so the two sides draw nearer and the hills keep their form;
//   grid: a town under snow from afar — the ground between the white-topped blocks is the cleared roads and the dark
//     walls, one warm dark grey (the roofs stay white: snow country); bareGrid: how far that goes without snow;
//   steam: a hot spring's steam in winter — [height, size, opacity] times what it is in the other seasons.
export const WINTER_READ = WINTER_LAND_ON ? { calm: [.68, 1.3], grid: [.13, .12, .11], bareGrid: .45, gridFrom: [.01, .08], steam: [1.8, 1.5, 1.6] } : null;
// 0 on a face turned from the snow's sun, 1 on one turned toward it
export const snowFacing = N => smoothstep(-.3, .5, dot(N, snowSun()));
// WINTER_MERGE, the leafless woods on snow from afar. In deep winter, from 20 to 60 out, the snowy hills were strewn
// with grey lumpy discs: the woods' broadleaves in their picture and low-poly forms, grown for the far view and painted
// the far hills' colour, each a disc on the white. Now a wood's broadleaf standing on snow (`lies`: [from, whole] of the
// cover) is left out in the picture form, and in the other forms but the close one from [this far, wholly by this far]
// from the camera (`from`): the leafless wood goes into the snow's own light and shade. The yards' and the villages'
// trees stay.
export const WINTER_MERGE = WINTER_LAND_ON ? { from: [12, 22], lies: [.3, .7] } : null;
// (12-11, the user's verdicts through t29d) the far view follows the snow at every distance: farTo is
// out of reach now (it was [52, 64], the far view proper left alone), so the snowless hills are not painted the snowy
// far mountain and the middle view runs into the far one without a seam. `grass` lighter and warmer ([.25, .262, .236]
// before: the plain went from one tan to a grey-brown mud, "更沉"; a visit is bright). `onSnow`: the trees on snowy
// ground — the snow takes to a crown as soon as any lies ([from, whole] of the cover), and of the woods' broadleaves
// this share is left out in every form but the close one (forest-nodes.js), so a snowy hill
// reads as snow with a few lit twig crowns, not a quilt of grey balls.
export const WINTER_LAND = Object.freeze({ on: WINTER_LAND_ON, grass: [.37, .34, .25], reed: [.86, .78, .6], fringe: [.8, .8, .68],
  far: .7, farTo: [1e5, 2e5], farTree: .8, farDrop: .5, through: .7, onSnow: { crown: [0, .3], drop: .7 } });
// (band: how far above the line the snow is whole; patch: the ragged patches' strength at about 800 m and 130 m. Off, the
// band is the edge and there are no patches: the rule as it was.)
export const SNOW_RULE = { inland: .5, height: .9, drift: .16, grain: .06, edge: .06, none: 1.15, all: -.35, deep: .45, thin: .5,
  band: WINTER_LAND_ON ? 1 : .06, patch: WINTER_LAND_ON ? [.12, .08] : [0, 0] };
// (below `early` the line climbs to `first`: in early December only the high mountains, about 1,000 m and up, are white)
export const SNOW_EARLY = { early: .45, first: 2.5, slope: 2.6 };
export const earlyLine = (line, first, amount = SNOW_AMOUNT) => { const E = SNOW_EARLY.early; return amount >= E ? line(amount) : first + (line(E) - first) * amount / E; };
const snowLine = () => earlyLine(a => SNOW_RULE.none + (SNOW_RULE.all - SNOW_RULE.none) * a, SNOW_EARLY.first);
function snowIndex(p) {
  const R = SNOW_RULE, [ax, az, a0] = SNOW_SPACE.inland, q = p.xz;
  const inland = dot(q, vec2(ax, az)).add(a0).clamp();
  const up = p.y.sub(SNOW_SPACE.surface).max(0);
  const drift = noise(q.mul(.45)).mul(.6).add(noise(q.mul(1.6).add(7)).mul(.4)).sub(.5).mul(2);
  const grain = noise(q.mul(8).add(3)).sub(.5).mul(2);
  const index = inland.mul(R.inland).add(up.mul(R.height)).add(drift.mul(R.drift)).add(grain.mul(R.grain));
  if (!R.patch[0] && !R.patch[1]) return index;
  return index.add(noise(q.mul(3.5).add(19)).sub(.5).mul(2 * R.patch[0])).add(noise(q.mul(22).add(11)).sub(.5).mul(2 * R.patch[1]));
}
export function snowCover(p = positionWorld) {
  if (!SNOW_PARTIAL) return float(1);
  const line = snowLine();
  return smoothstep(line - SNOW_RULE.edge, line + SNOW_RULE.band, snowIndex(p));
}
// the same at a point, in plain numbers (for what is coloured once, on the CPU: a place's lawn, spotmodels.js). Single
// precision where the shader's hash needs it, so the two agree to the eye.
export function snowCoverAt(x, y, z) {
  if (!SNOW_PARTIAL) return 1;
  const f = Math.fround, fr = v => f(v - Math.floor(v)), R = SNOW_RULE, [ax, az, a0] = SNOW_SPACE.inland;
  const hash = (px, py) => { const a = [fr(f(px * .1031)), fr(f(py * .1031)), fr(f(px * .1031))], d = f(a[0] * (a[1] + 33.33) + a[1] * (a[2] + 33.33) + a[2] * (a[0] + 33.33));
    return fr(f((a[0] + d + a[1] + d) * (a[2] + d))); };
  const noise = (px, py) => { const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1); return a + (b - a) * ux + (c + (d - c) * ux - a - (b - a) * ux) * uy; };
  const inland = Math.min(1, Math.max(0, x * ax + z * az + a0)), up = Math.max(0, y - SNOW_SPACE.surface);
  const index = inland * R.inland + up * R.height + (noise(x * .45, z * .45) * .6 + noise(x * 1.6 + 7, z * 1.6 + 7) * .4 - .5) * 2 * R.drift + (noise(x * 8 + 3, z * 8 + 3) - .5) * 2 * R.grain
    + (noise(x * 3.5 + 19, z * 3.5 + 19) - .5) * 2 * R.patch[0] + (noise(x * 22 + 11, z * 22 + 11) - .5) * 2 * R.patch[1];
  const line = snowLine(), t = Math.min(1, Math.max(0, (index - (line - R.edge)) / (R.band + R.edge)));
  return t * t * (3 - 2 * t);
}
// how deep it lies there, for the snow that has a thickness (roof caps, the paddies' snow, the things' snow): `thin`
// of its depth where it has just come to lie, its full depth `deep` further into the snow (higher, further inland)
export function snowDepth(p = positionWorld) {
  if (!SNOW_PARTIAL) return float(1);
  const line = snowLine(), index = snowIndex(p).toVar(), R = SNOW_RULE;
  return smoothstep(line - R.edge, line + R.band, index).mul(smoothstep(line, line + R.deep, index).mul(1 - R.thin).add(R.thin));
}
// the colour a season palette (four colours) shows in winter where no snow lies
export const bare = (colours, hex) => { if (SNOW_PARTIAL) colours.bare = new Color(hex); return colours; };
// (地面线 12-10) the same rule for the native map's layers (look-wgsl/snow-cover.wgsl.js): its two rows, read each frame
// (seasons.js sets SNOW_SPACE once the map is known)
export const snowCoverRows = () => [[...SNOW_SPACE.inland, SNOW_SPACE.surface], [snowLine(), SNOW_PARTIAL ? 1 : 0, 0, 0]];
// the winter colours where no snow lies, by name, for the native layers (seasons.js BARE, fields.js; hex)
export const SNOW_BARE = {};
export const bareRgb = (key, fallback = 0x9a9480) => new Color(SNOW_BARE[key] ?? fallback).toArray();

// SKETCH (winter redo, the snow's look). The snow's own colour, one rule for everything that carries snow: a neutral
// white where it faces the light, a cool blue-grey where it is turned from it — in the material only; the map's light,
// sky and grade are not touched here (light-redo). ?snowlook=0 gives the snow as it was.
// Sources (niigata-art-lab-seasons): the snow is one neutral albedo, lit like anything else (study-assets/rules.json
// 「积雪后底色」 snowColor = mix(C, vec3(.7), w), 原); its colours on the page are lit #F3F2EE, turned away #C8D1DB
// (scene-desc/DESIGN.md 三、颜色). `lit` is the lit colour's brightness as a neutral, `shade` the two colours' ratio.
// 估 (ours): `wrap`, how far round from the light it turns cool; `up`, the fall to the cool colour on faces that do not
// face the sky (the snow's own sides: a cap's edge, a drift's flank).
// `cool` (?snowcool=1, off by default; user 12-10: the snow's cool colour is the light's, light-redo, the snow's material
// stays a neutral white): the blue-grey turned from the light below. Kept as a switch to compare once the lines merge.
// Off, the snow is `lit` on every face, and where a material fakes its own light on the snow (forest-nodes.js) the side
// turned away is a neutral grey as bright as `shade` (SNOW_SHADE_GREY).
const snowParams = new URLSearchParams(globalThis.location?.search || '');
export const SNOW_LOOK = { on: snowParams.get('snowlook') !== '0', cool: snowParams.get('snowcool') === '1', lit: parseFloat(snowParams.get('snowlit') ?? '.86'), shade: [.645, .718, .829],
  wrap: [-.35, .35], up: [.25, .8, .45], sun: null };
export const SNOW_SHADE_GREY = .2126 * SNOW_LOOK.shade[0] + .7152 * SNOW_LOOK.shade[1] + .0722 * SNOW_LOOK.shade[2];
const snowSun = () => uniform(new Vector3(-74, 54, 14).normalize()).onRenderUpdate((_, n) => { if (SNOW_LOOK.sun) n.value.copy(SNOW_LOOK.sun); });
// the snow's colour on a face with the world normal N; `was` is what it had before (kept with ?snowlook=0)
export function snowTone(N, was) {
  if (!SNOW_LOOK.on) return was;
  if (!SNOW_LOOK.cool) return vec3(SNOW_LOOK.lit);
  const L = SNOW_LOOK, facing = smoothstep(L.wrap[0], L.wrap[1], dot(N, snowSun())).mul(smoothstep(L.up[0], L.up[1], N.y).mul(L.up[2]).add(1 - L.up[2]));
  return mix(vec3(...L.shade).mul(L.lit), vec3(L.lit), facing);
}

// (地面线 12-10, ?snowlook) the winter's broadleaves, one rule for every kind of tree on the map (forest-nodes.js, the
// yards' soft crowns and the single trees in map-material-nodes.js): half keep a crown, half stand bare, by each tree's
// own lot (niigata-art-lab-seasons study-vegetation/rules.json 「冬档可编辑树的有冠/裸枝」 38 / 38, 测, one save); snow
// lies on what faces up, mix(C, snow, smoothstep(0, 1, N.y)) on a crown (「冬冠积雪」, 原), only on the tops of the twigs
// of a bare one (`twigSnow` of it above N.y `twigUp`, as the forest's bare trees had it). `twig`: a bare crown's colour,
// linear, a grey-brown mass of twigs, not the pale net it was (that read as snow where none lay); `leaf`: a kept
// crown's withered leaves, linear; `holes`: how much of a bare soft crown is left out (.72 before: a stipple of dots).
// Colours and `holes` by eye under the model's lamp, 编.
// (winter line 12-11, WINTER_LAND; user: the plain's bare trees are grey-brown lumps) `ribs`: a bare soft crown is cut
// into this many limbs fanning out from its trunk, as a bare tree shows from above, `gap` the share of the round left
// open between them, `twist` how far they wind with height (radians a crown unit); where a limb would be under about a
// pixel the crown closes again (no stipple). `twig` a step warmer and lighter with it ([.25, .235, .22] before: with
// the crown opened the ground shows through, and the cool grey read as smoke). 编, by eye.
export const WINTER_TREE = { crowned: .5, twig: WINTER_LAND_ON ? [.3, .265, .23] : [.25, .235, .22], leaf: [.24, .19, .14], twigUp: [.7, .95], twigSnow: .18, holes: .35,
  ribs: 6, gap: .42, twist: 1.6,
  // `branch`: a leafless tree shows branches, not a ball: no triangle is added. 编, by eye.
  // (the trees of the villages, trees.js / settle.js, and the woods' low form share that geometry; each vertex of a lump
  // now carries its lump's middle, aLump, the wood its own place.) Where no snow lies on it a leafless tree's lumps are
  // drawn in to twigs (bareSpindle below): each lump `thin` of its width, `long` of its length along the line from the
  // trunk to its middle, and moved `back` of that line toward the trunk so it meets the limbs; `rise`: where on the trunk that line starts (of the lump's height: low, so the twigs rise as a
  // zelkova's do and do not droop like a palm's). `gap`, `keep`: the yards' soft crowns (map-material-nodes.js kitLeafNodes)
  // open this much between their limbs, and stay this open when small.
  // `spokes`, `spoke`: the picture form's leafless tree (forest-nodes.js), of its lumps only this many spokes from the
  // foot, each this share of the round. (the close form's far tiers: a bare cluster past the size where its net of twigs aliases was a filled disc of twig
  // colour, TREE_BARE_LOOK.ball. Now a fan of `fan` twigs from the card's foot, spread `spread` radians each way, each
  // at least `px` pixels wide, on `share` of the clusters.)
  branch: WINTER_LAND_ON && SNOW_PARTIAL ? { thin: .17, long: 1.5, back: .2, rise: .35, gap: .78, keep: .6, spokes: 13, spoke: .11, foot: .25, fan: 5, spread: 1.05, px: 1.3, width: .03, share: .6 } : null };
// P a vertex of a low-poly tree (one unit tall, root at the origin), c its lump's middle (aLump), k 0…1 how far
export function bareSpindle(P, c, k) {
  const B = WINTER_TREE.branch, o = P.sub(c), v = c.sub(vec3(0, c.y.mul(B.rise), 0)), L = length(v).max(1e-4), d = v.div(L), along = dot(o, d);
  const twig = c.add(d.mul(along.mul(B.long).sub(L.mul(B.back)))).add(o.sub(d.mul(along)).mul(B.thin));
  return mix(P, twig, k.mul(step(1e-5, length(o))));
}
// a tree's lot from where it stands: below `crowned` it stands bare
export const treeLot = origin => hash(floor(origin.xz.mul(4000)));

// (水线) a high lake under snow, read by the ground's shader (map-surface-nodes.js groundWaterLight) and re-exported by
// water.js. It lives here so the shader module does not load water.js, which loads the scene. ?waterwinter=0 turns it
// off with the rest of the winter water, as before.
export const FROZEN_LAKE = { on: snowParams.get('waterwinter') !== '0' && SNOW_LOOK.on, high: [1.1, 1.5], amount: [.35, .75], ring: .25, ice: [.5, .58, .64], snow: .88 };
