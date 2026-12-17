// The ground's blend (feat/ground-blend, 12-10): one shared ground under the paddies, woods and open land, a foothill
// that is a band and not a line, and quieter material colours that leave the warmth to the light. A sketch still, so
// off unless the page is opened with ?blend=1 (the ground as before stays, to compare). Imports nothing, so the ground's
// nodes and the trees' placement can both read it.
// Where the numbers come from: the art lab (niigata-art-lab, README「对地图有用的结论」and study-ground/rules.json),
// marked 原 (read from the game), 测 (measured), 编 (ours). The game's scene is ~130 m; the map is ~300 km, a unit 2.8 km.
// Lengths are converted by their share of the picture, not metre for metre: the game's 1.31 m path edge 测 in a view
// ~50 m across is 2.6 % of the view; at the foothill view (7 units across, 20 km) that is ~500 m, about five mask cells.
import { ART } from './art.js';
const param = new URLSearchParams(globalThis.location?.search).get('blend');
const num = (key, fallback) => { const v = parseFloat(new URLSearchParams(globalThis.location?.search).get(key)); return Number.isFinite(v) ? v : fallback; };
// (12-11, user: merged into the map) on by default where the miniature model is the picture; ?blend=0 turns it off,
// ?blend=1 asks for it outright (as before, whatever the art)
export const GROUND_BLEND = Object.freeze({ on: param != null ? param !== '0' : ART.model,
  // the shared ground: the grass carpet's own colour and broad patches (grass-carpet.js, the lab's leaf albedo 原 and
  // 128 m world tint 原) everywhere, kept this much of its colour and its light (编: how far the material is drawn
  // toward grey and down, so the lamp gives the warmth; ?gsat= ?ggain= to try). Set against the reference with one ruler
  // (ground-blend/REPORT-ref.md): the game's lit grass on screen has HSV saturation .51–.55 测; under the map's lamp
  // .9 here came out at .61–.67, so .72. Autumn's own ground in the game is far greyer (albedo (.087,.081,.041) 原, a
  // third less saturated than summer's), and ours at .9 came out at .66–.74: `fall` is the share kept in autumn.
  sat: num('gsat', .72), fall: num('gfall', .5), gain: num('ggain', .95),
  // how far from the camera (map units; --look's distance is about the camera's) the blend holds in full and where it
  // has handed the land back to the stock colours: full to 20 (the foothill view is 7, a town's 12), gone by 48 (the
  // county view is 60). 编; ?gfar0= ?gfar1= to try. The native ground (land-shaders.js groundFS) reads the same two.
  far: [num('gfar0', 20), num('gfar1', 48)],
  // land the land-use map calls paddy but no field block stands on (verges, tracks, gaps): the shared ground with this
  // share of the season's rice colour (编; the blocks themselves carry the rice)
  rice: num('grice', .18),
  // under trees the same ground in their shade: darker and greyer, a step toward green, never teal (the game: shade
  // halves the chroma and turns the grass ~15° greener 测; there is no woodland ground colour 原). The numbers 编.
  floor: [.78, .84, .86],
  // the native ground has no map of where trees stand: this share of that shade on every hill (编)
  nativeWoods: .6,
  // unplanted: how much of that shade land mapped as woods keeps where no trees stand on it (编); scrub: on a treeless
  // slope, low growth in patches of these two sizes (units: ~330 and ~110 m, 编) darker and greener than the grass by scrubTone (编)
  unplanted: .35, scrub: [.12, .04], scrubTone: [.6, .7, .58],
  // on a slope the same ground again, lusher and darker in the valleys, drier on the ridges: the carpet's own deep and
  // dry drifts (grass-carpet.js deep, dry 编), led by the terrain (the lab: the ground's colour follows the land, the
  // rock follows the slope, altitude alone draws no line 原)
  valley: [.74, .86, .76], ridge: [1.08, 1.04, .84],
  // the woods' edge: the land-use mask (100 m cells) spread over `reach` map units, then covered or not by a height that
  // noise and the ridges give, with the game's weighting for earth under grass (study-ground「让土按微地形露出」原, and
  // its smoothstep .2–.65 原). reach 编 (see the conversion above); grain: the height's three sizes in units (编: about
  // 900, 250 and 75 m, the few-hundred-metre and kilometre drifts the brief asks for); lean: how far a ridge pushes the
  // woods out and a valley draws them back (编)
  reach: num('greach', .3), grain: [.32, .09, .027], lean: .55,
  // keep: the height moves the edge between this share of the spread mask and one minus it; soft: the edge's own softness (编)
  keep: .06, soft: .1,
  // a village's ground: this much packed earth over the shared ground (编), and how much of the mapped town area stays
  // covered whatever the height says (the yards under the houses)
  village: .55, yard: .6,
  // bare and cropped soil: darker earth (the lab's earths are dark 原: wood .068, tile .06; ours stays a soil, 编) that
  // shows through the grass by the same weighting, not as a flat patch
  soil: .72, soilGrain: [.12, .03],
  // ---- round 2: every edge a band, both sides answering the same line (the lab: study-ground, study-water) ----
  // a river's or lake's bank, from the land to the water: a belt of reeds and rank grass, bare mud, the mud's wet edge,
  // then water you see the bed through. The game: grass gives way to mud, the mud is a quarter darker at the waterline
  // (C = .75 × mud 原), the water is clearer at the bank and there is no white foam line 原; the mud's albedo
  // (.129,.084,.050) 原, here times the library's gain of 2 like the grass (grass-carpet.js). Widths in water cells
  // (100 m): the game's mud is ~.7–.8 m 测 beside a pond 10–20 m across, about 5 % of the water's width and 1–2 % of
  // the view; a river here is 2–6 cells wide and the foothill view 20 km, which gives .1–.3 cells by the first rule and
  // 2–4 by the second. Taken between the two (编); `bar` noise makes it a gravel bar in places and nothing at all in others, where the
  // grass comes down to the wet edge (never an even outline). The colour is the game's mud drawn toward grey like the ground (编). The band fades
  // out where it would be under a pixel (the county view), leaving the reed belt's darker green to carry the bank.
  bank: { mud: num('gmud', .5), wet: .16, reed: 1.8, colour: [.17, .15, .115], grain: [.02, .006], bar: .22,
    reedTone: [.6, .78, .52], reedGrain: .05, clear: num('gclear', .55) },
  // a road's edge (ground-wear.js paints it, the grass carpet reads it): the lab's path shows coarse earth first, the
  // grass beside it pressed low before it is cleared, and the band has a width — its 10–90 % is 1.31 m 测 beside a path
  // 2–3 m wide, about half the path's width on each side. Kept as that proportion of the road as the map draws it (the
  // map's roads are drawn far wider than life, so a band in real metres would be a hairline): earth out to `earth` half
  // widths past the edge, pressed grass to `verge`; `soft` (map units) is the blur that lets the noise fray it.
  // a house's foot (ground-wear.js b: yard, a: the short grass round it): how strongly each shows on ground that is
  // not the grass carpet's. The lab: a wall's foot only presses the grass and leaves a thin bare line, no colour band 原;
  // the gravel yard is the map's own design (grass-carpet.js wear.gravel). 编
  // apron: the plot's shaded step #8f8a6e (house-models.js SHADE) as a linear colour 原, taken by the ground where the
  // wear map's yard channel is above apronAt (right against the plot) 编
  house: { verge: 1.2, yard: 1.1, apron: [.274, .254, .156], apronAt: [.55, .92] },
  // a village's edge (round 3): between the packed earth and the fields or open land, a belt where the spread town
  // mask is between reach[0] and reach[1], darker and greener by `tone` in patches of `grain` units (~170 and ~55 m),
  // as strong as `amount`; underTrees: how much of the earth gives way where trees stand. All 编 (the lab has no
  // village; the rule is the brief's: a band with a third thing in it, uneven)
  fringe: { reach: [.02, .45], grain: [.06, .02], tone: [.56, .74, .48], amount: 2.4, base: .45, underTrees: .7 },
  // a place's lawn and laid lawn patches (spotmodels.js): they take the land's own colour, which the blended ground no
  // longer is — the land's colour drawn toward grey by `sat`, at `gain`, times this tone toward the shared ground's
  // olive (编, by eye beside the ground). Keyed by the stock lawn colour still, so the seasons and site-ground.js know it.
  lawnTone: [.93, .92, .72],
  road: { earth: num('groad', .8), verge: 2.4, soft: .004, press: [1.13, 1.07, .8], pressK: 1.1 },
  // a field block's edge. The block is a polygon with a bund drawn round it at one width; the land outside did nothing.
  // Now the land answers it (the lab: both sides react to one line, and the thing between is one of the ground's own
  // materials, cut up by height, never a stroke): right beside a block the bund's own turf runs out onto the land in a
  // frayed band (`rim`, map units, the blur's radius; `turf` its tone over the shared ground), and among blocks the land
  // takes a share of the crop's colour (`share`), so a stretch of fields reads as one piece and frays at its outer
  // side instead of being tiles laid on another colour. 编, by eye against the bund as drawn.
  field: { rim: num('grim', .006), among: .03, turf: [1.22, 1.15, .84], share: num('gshare', .4),
    // the bund itself (native-map/land-shaders.js): `bundRun` the two lengths (map units) of the noise that says how
    // far across the land's grass comes; `bundReach` [scale, offset] of that noise — with these about a third of a
    // bund's length is untouched, a third half taken, a third taken right across; `bundTooth` the fine noise that
    // cuts the edge up; `bundTurf` how much of the turf tone the grass on it wears. 编
    // the far field's floor (native-map/land-shaders.js fieldFS): its tone over what it was, and how much of its sky
    // mirror is left. 编, by eye on the page's own frame (tools/real.sh)
    plate: [.74, .8, .7], mirror: .35,
    // in autumn the ripe field keeps its gold: the summer numbers left grey-beige tiles beside golden near fields. 编
    plateFall: [.95, .9, .78], plateFallSat: .9,
    // taper: a ridge's two ends differ in width by up to this share of it, each way (fields.js lay(); 编)
    // crest: a ridge's and a track's height over the paddy, as a share of the stock (they stood like a tray's wall close
    // up); side: how much of a ridge's sloping side takes the land's grass over its clay (field-bank.wgsl.js). 编
    crest: .55, side: .65,
    taper: .7, lean: .5, // lean: each ridge's side slope differs from the stock by up to this share (编)
    bundRun: [.05, .017], bundReach: [2.6, .75], bundTooth: [.004, .0013], bundTurf: num('gbund', .25) },
  // the county's edge against the paper: `far` is how far out the land may run (the border mask's wide channel: .5 on
  // the outline, ~.42 half a unit out, ~.34 a unit out), `grain` the noise that pushes it in and out (map units, three
  // sizes), `tooth` the finer noise the paper shows through by (the same height rule as soil through grass), `cover` how much
  // of the paper it hides there, `line` what is left of the printed outline's strength. 编:
  // the lab has no map edge; the rule kept is the same one — a band with a width that follows a noise, not a stroke.
  // board (art review 12-11): from afar (the far view's gear, far-detail.js FAR_GEAR.edge, by the distance from the
  // camera) the frayed band is not drawn (thinned over the paper it read as a
  // dirty olive ring round the whole county, grey-yellow round the snow): the land ends on its outline like a board laid
  // on the paper, and throws a narrow warm shadow on it. length: the shadow's, [per zoom level, least, most] in map
  // units (about 7 px from 30 out); contact: the thin shade all round, [width in the wide mask's units, share];
  // colour: what the paper is multiplied by in full shade (a warm umber, never grey); strength: of the whole. 编
  edge: { far: num('gedge', .34), grain: [1.6, .45, .12], tooth: [.07, .017], cover: .9, line: .35,
    board: { length: [.006, .12, .55], contact: [.05, .45], colour: [.62, .5, .38], strength: .55 } } });
