// Art direction (the miniature model is the default since 11-25; docs/map-rules.md 3.5): 'model' draws the whole map as one tabletop model under one light —
// the close view's sun and sky, real light and shadow on the ground, the close view's colours at every distance, soft
// (not faceted) trees — where 'classic' keeps the painted bird's-eye map with a separate close view.
// ?art=model / ?art=classic picks one and remembers it; setArt() switches and reloads (most of it is compiled in).
// No scene or DOM state: quality.js, scene.js, ground.js, daytime.js, seasons.js and the tree materials read from here.
import { MODEL_CAMERA_DISTANCE } from './camera-pose.js';
import { readPerfPreset } from './perf-switches.js';
const KEY = 'nm-art', query = new URLSearchParams(globalThis.location?.search || ''), asked = query.get('art');
let saved = null, profile = null;
try { saved = localStorage.getItem(KEY); profile = localStorage.getItem('nm-scene-profile'); } catch { /* the address alone decides */ }
const tool = !!globalThis.NIIGATA_SCENE_RECIPE || query.has('clean'); // (fixed-frame tools keep the classic picture unless the address asks)
// A light launch must stay light, even when the browser previously saved the model art.
// Keep that preference dormant so switching back to full scene can restore it.
const quality = query.get('quality');
const requestedLite = quality === 'lite' || quality === 'low' || quality === 'software'; // (quality.js: the software tier is the light scene)
// The miniature model is the map's own look now (user 11-25), no longer a comparison to switch on:
//   · the whole scene (full profile: quality.js) is the model unless the viewer chose the classic map (the setting, or
//     ?art=classic); ?art=model asks for it outright, as before;
//   · the light scene (the first visit's default, and ?quality=lite) cannot carry the model's shadows and picture pass,
//     so it takes what costs nothing: the model's colours and its lamp (`mini`: seasons.js, daytime.js);
//   · fixed-frame tools keep the classic picture unless the address asks, so their recorded frames stay comparable.
const classic = asked === 'classic' || (asked !== 'model' && saved === 'classic');
const inspect = ['review', 'dev', 'perf', 'bakeForest', 'bakeTerrain', 'bakeFields'].some(key => query.has(key));
const fullScene = quality === 'high' || quality === 'full' || !!readPerfPreset(query) || profile === 'full' || inspect;
const mini = asked === 'model' || (!classic && !tool);
const model = mini && !requestedLite && (asked === 'model' || fullScene);
export const ART = Object.freeze({ model, mini });
if (asked === 'model' || asked === 'classic') try { localStorage.setItem(KEY, asked); } catch { /* not remembered */ }
if (ART.model) globalThis.document?.documentElement.classList.add('art-model'); // (css/map.css: the labels as paper tags)
export function setArt(enabled, lite) {
  const url = new URL(location.href), id = enabled ? 'model' : 'classic';
  // A direct ?art=model link can select full quality on its own. Keep that scene when editing its look.
  if (!lite && asked === 'model' && !quality && !fullScene) url.searchParams.set('quality', 'full');
  try {
    localStorage.setItem(KEY, id);
    if (tool) url.searchParams.set('art', id);
    else url.searchParams.delete('art');
  } catch {
    url.searchParams.set('art', id);
    if (lite && !requestedLite) url.searchParams.set('quality', 'lite');
  }
  if (url.href === location.href) location.reload(); else location.replace(url.href);
}
// The model's light: what the close view had (scene.js NEAR_TONE until 11-19), now at every distance. The sun carries
// more of the light and is a little warm, the sky less and cool, and what faces down takes the ground's warm bounce.
// How warm the model's picture is: 1 as first set on 11-25, 0 without the extra warmth (the sun and the bounce as before that
// day, the grade's tint neutral). The warmth is laid on twice, in the light and again in the grade (MINI below), each
// taking about a sixth of the blue; together the whole picture leans orange. ?warm=0…1 to compare.
export const WARM = (() => { const v = parseFloat(query.get('warm')); return Number.isFinite(v) ? Math.max(0, Math.min(1.5, v)) : .4; })(); // (.4 since 11-25: at 1 the whole picture read as too warm, user)
const warmly = (plain, warm) => plain.map((v, i) => +(v + (warm[i] - v) * WARM).toFixed(4));
// Shared sRGB albedo for the unmetalled farm tracks between paddy blocks.
export const FARM_TRACK_ALBEDO = 0xb8a88a;
// Landscape tree palette shaping, shared between WebGPU submission paths.
export const TREE_LOOK = Object.freeze({ hue: [[.84, 1, 1.18], [1.04, 1.02, .94]], shade: [.28, .48, .56], sun: [1.3, 1.42, 1.3], warm: [.04, .028, 0],
  foliage: { spring: [.46, .42, .37], summer: [.70, .70, .66] },
  wrap: [-.2, 1], gain: 1.9, conifer: .85, sat: .74, bark: [[.42, .31, .22], [.52, .44, .33], [.46, .3, .2]], furrows: [9, .3],
  grove: { scale: [2.3, 6.1], light: .2, hue: .08 }, slope: .8, farInside: [.3, 1.1], other: { gain: 1.2, sat: .82, shade: [.43, .56, .56], sun: [1.2, 1.1, .84] } });
// The light as one design (12-09, tg-light; the numbers' sources are in docs/art-baseline, 「光和调色」):
//   · sun : sky ≈ 7 : 1 (the study: the sun about seven times the sky). sunGain and skyGain are set so a flat field in
//     the afternoon sun (35° up) is exactly as bright as under the light before (11-25), since every colour on the map was
//     chosen under that light (docs/art-baseline: raising only the sun burns them all out); what changes is the shade,
//     about a third darker, so lit : shade on the ground goes from about 3.6 : 1 to 5 : 1 and a sunlit wall to about 6 : 1.
//   · all the light that is not the sun is tilted warm by `indirect` (the study's indirect tint, (1, .80, .49)): the sky's
//     share as well as the bounce, so the shade is lit warm and never blue — using the plain blue sky for the shade is
//     the known trap (walls in shade go cold grey).
//   · ground: what faces down takes the sunlit ground's light. The season's ground colour is green grass; its bounce is
//     taken `groundGrey` of the way to grey before the warm tilt, so the shade side of a wall reads red > green > blue
//     and not olive. bounce: as bright as the sky's share (sunlit ground of albedo about .2 throws back about that).
// sun: the sun's colour multiplier (with WARM). 12-09 (b2-look): the sun is a step less orange. With the day's own sun
//   colour (daytime.js, about (1, .80, .58) at 35°) the old multiplier made it red : blue about 2.6, where the study measured
//   1.91 for summer's key light (14:29); now about 1.88. That orange was what turned the lit grass yellow-brown and the
//   whole picture olive (a neutral grey wall in the sun came out 167/133/89). The ends are moved so WARM .4 lands at
//   (1.02, 1, .94); ?warm= still compares.
//   sunGain / skyGain (12-09, b2-look): the sky's share .48 → .36, the sun's re-solved (1.535 → 1.675) so a flat field in
//   the afternoon sun stays exactly as bright as before: only the shade goes down, lit : shade on the ground 5 : 1 → 6.7 : 1
//   (tools/grade-chips.mjs), so with the brighter film (cozy-lens.js LENS.agxExposure) the shade stays as deep as it was
//   on screen while the lit land is lifted.
//   · winter: the study's winter is cool not by a blue grade but by a less warm sun (red : blue about 1.35 against 1.91
//     in summer) and a thick ground mist; snow under the summer's warm light and warm shade went beige. So with the
//     season's winter share the sun's colour and the indirect tint move to these (sun red : blue about 1.4).
// The shade on the real lights (12-09, b5-shadow; the hemisphere light, daytime.js): what is above takes `shade.sky`,
// what faces sideways or down takes the bounce `shade.bounce`. Measured on the map before: a white plaster wall turned
// from the sun came out 120/103/67 (tools: art-tasks B5-SHADOW2), a yellow-brown, from the indirect tilt (1, .8, .49) on
// both the sky and a bounce of greyed grass ×2.75 — on the CPU (grade-chips' film) the plaster albedo under that light
// gives 125/107/67, so it is the light, not the grade. The target picture's shaded white walls are a pale, near-neutral
// grey (about 200–215 and only a tenth less blue than red, sampled), and its shade on grass a little cooler than its
// sunlit grass. So: the sky's share keeps the plain sky's blue in part (tint over the plain sky colour), and its gain is
// set so the shade on the map keeps its depth (tries: holding the luminance of a grey, then the green channel on the CPU,
// both left the darkest quarter of summer n05 lighter and bluer on the map, 63/67/41 → 64/72/52; .66 brings it back);
// the bounce is the ground's brightness with no colour of its own, a touch cool, and stronger, so a wall in shade reads a
// pale grey-white (the plaster's own cream is kept, about 170/167/160 on the CPU against 125/107/67 before; the
// target's shaded walls sample about 200–215, its walls in shade lit about as much again by the ground; at 7.3 the map's
// came out 120/118/113, measured, too dark. A lit wall barely moves, 243 against 241, the curve's shoulder). The study's indirect warmth (`indirect`)
// stays what the self-lit shaders (MODEL_TINT, the woods' and the cards' shade) are measured against.
//   sky: tint, gain (× skyGain) · bounce: tint, gain (× skyGain, on the ground colour's luminance alone)
const SHADE = Object.freeze({ sky: Object.freeze({ tint: [.975, .911, .9], gain: .66 }), bounce: Object.freeze({ tint: [.95, 1, 1.1], gain: 12 }) });
export const MODEL_LIGHT = Object.freeze({ sun: warmly([.95, 1, 1.04], [1.12, 1, .78]), sunGain: 1.675, skyGain: .36,
  indirect: [1, .8, .49], groundGrey: .6, bounce: 2.75, winter: Object.freeze({ sun: [.96, 1, 1.18], indirect: [1, .95, .9] }), shade: SHADE });
// The model's night (12-11, art-review night): the same model on the same table after the room's light is turned down.
// Measured before (winter, four views, whole-page shots): the picture's mean was 79–114 / 97–132 / 135–167, one blue-violet,
// and the blue was laid on twice — in the lights (a moon of 168/188/255, a sky light of 90/114/196) and again in the
// night grade (darks × (.84, .92, 1.1), a fifth of the colour taken out), the way the day's warmth once was (WARM above).
// Here the night's lights are a pale, slightly cool moon and a slate sky, what faces down takes a dim warm bounce (the
// lit windows and streets), and the grade keeps the model's own colours; the warmth is the lamps' (the houses' windows,
// LOOK.houseShade.lamp, and the light they throw on the ground, `pool`). All of it comes in with the night's share and
// is nothing by day. ?night=old keeps the night as it was, to compare.
//   moon / sky / ground: the direct light's, the sky light's and the bounce's colour (sRGB) · day: what the self-lit
//   shaders (sea, far woods, clouds) are multiplied by · moonGain: the moon's strength against the map's
//   grade: keep = how much colour the dark tones keep, tint and gain = what they are multiplied by (map-post-nodes.js nightTint)
//   paper: the unpainted paper around the model at night, against the day tint — the sheet the model stands on falls
//     back into the dim of the room, so the model is the brightest thing on the table (it was the brightest: 164/177/204)
//   pool: the lamps' light on the ground. It lies where the houses actually stand (ground.js SETTLED, a soft disc per
//     house) rather than in noise patches: colour, strength, [from, to] of the houses' share where it comes in; far: the
//     land-use town block's own even glow, for the overview, where the houses are not drawn one by one
//   deep: the night is dark (the owner's decision, 12-11, relayed by art-review: "用更暗的那版" — in the bright night
//     the land was about as bright as by day and did not read as night; darker, the windows and the villages' warm
//     light are the brightest things in the picture). The land itself goes down — `light` times the moon, the sky light
//     and the self-lit shaders' share, the grade's lift taken out (`gradeGain`) — while the lamps keep their strength:
//     the model on the table with its own small lights on. This replaces "night is told by colour, not by darkness"
//     (user 11-07) for the model art; that bright night stays behind ?night=bright, and ?night=old is the first night.
//   places: lamps where people are at night besides the houses — the big stations (the hubs, where lines meet) and the
//     ferry ports — as warm points (place-lights.js): colour, and each kind's size. Not every station: 414 of them as
//     points of a fixed least size were a string of dots along every line in the overview.
export const MODEL_NIGHT = Object.freeze({ on: query.get('night') !== 'old', deepOn: query.get('night') !== 'bright',
  // (deep.paper: what the paper round the county is multiplied by in the dark night, against the land's own dimming — a
  // little cooler and a stop under the land, so the county's outline reads at a glance; deep.dusk: the sun's elevation
  // over which the land goes dark, [from, to] in degrees — it starts once the dusk's colour has come and ends well after
  // the lamps are on (daylight-model.js turns the night's colour and the lamps between +1° and −7°), so an evening is
  // warm, then blue with its lamps lit, then dark, over about as long as the bright night's dusk took to turn)
  // (deep.woods: the woods' own share of the dark, against `light` — 12-12: in a summer or autumn night the inland
  // county line through the mountain woods read only by colour, its grey hardly apart from the paper beyond; the woods
  // (their trees and the ground under them, DAY_UNIFORMS.uWoodsNight) are this many times the rest of the dark land.
  // Not in winter: under snow the hills were already twice the paper's grey, and lifted they glowed. Measured on
  // greyscale whole-page shots, the opening view and zoom 45: summer +0.3 → +12…16 grey levels, autumn +6 → +19…20)
  deep: Object.freeze({ light: .46, gradeGain: 1, paper: [.66, .72, .86], dusk: [-13, -1], woods: 1.8 }),
  // fireworks: the seasonal bursts over Nagaoka (seasons.js). They were built in map units whatever the zoom: 9–14 units
  // up and 5 across, some 12 km of sky, so from the overview they hung over the sea off Niigata, larger than the city.
  // size: their scale against those numbers at `far` map units of camera distance and beyond, down to `least` of that
  // close in; count: dots a burst
  fireworks: Object.freeze({ size: .25, far: 45, least: .3, count: 45 }),
  places: Object.freeze({ colour: [1.35, .98, .5], hub: 1.5, port: 1.5, platform: 1.1, tower: 1.1, bridge: .8, quay: 1.1, porthole: .7, beacon: 1.2, lift: .16,
    bridgeLong: .12, bridgeStep: .09 }),
  // far: the lit windows of the blocks that stand for a town from afar (town-mass.js; look-wgsl mapHouseFarWindows): a
  //   pane's cell in map units (wide, high), the pane's share of it, the share lit above the ground storey and on it, and
  //   the lamp's strength (its colour is the houses' lamp).
  far: Object.freeze({ cell: [.034, .03], pane: .5, lit: .5, low: .12, gain: 1.8 }),
  moon: 0xd2d8ea, sky: 0x6a7aaa, ground: 0x5a4c44, day: 0x98a0b8, moonGain: .9,
  grade: Object.freeze({ keep: .94, tint: [.94, .97, 1.06], gain: 1.2 }),
  paper: [.16, .18, .23],
  // (pool.farGain: from afar the windows are too small to draw, so their light is given to the ground under the houses:
  // the pool is this many times stronger once a pixel covers `farPx` map units — a town is a warm cluster in the overview)
  // (pool.near: close in — a pixel under `px` map units — the light is no longer one sheet over the town's ground but
  // rings under street lamps, `gain` times the sheet's strength at a lamp's foot and `base` of the sheet left between
  // them. 12-12: the lamps stand beside the roads (ground-wear.js paints them from the road and lane paths): one every
  // `step` map units along a road, on its sides by turns, `kerb` units out from the road's edge, and one at each end
  // of a road (where roads meet), each a ring `reach` units in radius; a lamp along the way is 1/`junction` of one at a
  // crossing. Where rings overlap the brighter one counts, they do not add up (added, a town's rings ran together
  // into the old sheet). The road's own strip is drawn over the ground, so a ring centred on the road was not seen:
  // from the kerb about half of it lies on the ground. step .06 ≈ 165 m, reach .028 ≈ 80 m (the old rings' size);
  // as before they lie only where houses stand (the sheet). The road surfaces take it too (pool.road).
  // `cell` and `ring` are the WebGL fallback's, which still scatters its rings one a cell (it is frozen, art-baseline).)
  // (pool.road: the same lamps' light on the road surface itself (12-12, redesign nightroad; it was a dark band with
  // the lamps' rings beside it). Close in the road takes the ground's pool where it is — the same colour, the houses'
  // share (`range`), the rings under each lamp (`near`: step, reach, kerb, junction, gain at the foot, base between)
  // — times `gain`: the lamps hang over the carriageway, so it is lit more than the verge. Once a pixel is an eighth to
  // a quarter of `step` (`blend`) the rings give way to a steady line, `line` times the ground's own glow there (and
  // its far gain):
  // from afar a lit street, its lamps and their light run together, stands out of the town's even glow as a line. No
  // light where no houses stand, so a town's streets join into warm lines and a country road is dark between its
  // hamlets' few pools. Shared function look-wgsl/road-lamps.wgsl.js, numbers route-look.js roadLampRows, for both the
  // Three road material and the native route pass. Set by eye on Nagaoka at 2.5 and 5, summer 21:00: at gain 1.5
  // the pools were not seen, at 4 faint, at 8 warm spots with no white; 6 between. `peak`: the rings' level is eased
  // toward it (level × peak / (level + peak)), so a lamp's foot and a crossing's pad stay warm and do not go white —
  // at gain 6 a junction's pad was nearly white in Niigata at 2.5. `blend`: [from, to] of a pixel against `step` over
  // which the rings give way to the line — at [.2, .5] a town's streets 14 away were still sparse dots, five pixels apart.)
  pool: Object.freeze({ colour: [1, .5, .17], gain: .15, range: [.06, 1], far: .035, farGain: 3.2, farPx: [.014, .05],
    near: Object.freeze({ px: [.0035, .008], gain: 2.6, base: .12, step: .06, reach: .028, kerb: .004, junction: 1.4, cell: .07, ring: .8 }),
    road: Object.freeze({ gain: 6, line: 5, peak: 5, blend: [.08, .25] }) }),
  // the houses' lit windows (LOOK.houseShade.lamp is colour and strength, lampRules.z the share of panes left dark): at
  // the map's 1.1 and a third dark a town from 14 away showed a few sparks on dark blocks; more panes lit and brighter
  lamp: Object.freeze({ gain: 2.4, dark: .2 }),
  // street: the streets' and shopfronts' light on the houses' walls, in the lamps' colour, as a share of the wall's own
  // paint (look-wgsl/house.wgsl.js mapHouseStreet): a town's blocks are lit from below among themselves
  street: .45,
  // (streetWall: that light is the lamps' at the wall's foot and not the whole wall's — it fades over `reach` map units
  // above the house's foot, about a storey, to `high` of itself; above that a wall is the night's, like its roof)
  streetWall: Object.freeze({ reach: .035, high: .1 }) });
export const houseStreet = () => ART.model && MODEL_NIGHT.on ? MODEL_NIGHT.street : 0;
// the houses' window light for this art: [lamp, lampRules] (house-look-nodes.js and native-map/house-look-buffer.js share it)
export const houseLamp = look => ART.model && MODEL_NIGHT.on
  ? [[...look.lamp.slice(0, 3), MODEL_NIGHT.lamp.gain], [look.lampRules[0], look.lampRules[1], MODEL_NIGHT.lamp.dark, look.lampRules[3]]]
  : [look.lamp, look.lampRules];
// the night grade of the bird's-eye map (and of ?night=old)
export const MAP_NIGHT_GRADE = Object.freeze({ keep: .78, tint: [.84, .92, 1.1], gain: 1.3 });
// (tools/grade-chips.mjs prints what this light and the grade below make of grey, ochre and leaf chips, lit and in shade)
// For shaders that light themselves and do not take the scene's lights (the woods' impostors, the tree cards, painted
// ground): what to multiply their own sunlit and shade colours by so they follow this light rather than the one they
// were tuned under (11-25: a neutral-blue sky in the shade). Each is the new light over the old on a field facing up in
// the afternoon sun (35°), per channel; lit keeps its brightness, shade carries the new light's darker shade too.
export const MODEL_TINT = (() => {
  const s = Math.sin(35 * Math.PI / 180), sunBase = [1, .799, .578], skyBase = [.708, .823, 1], lum = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  const light = (sun, sunGain, sky, skyGain) => { const shade = skyBase.map((v, i) => v * sky[i] * .62 * skyGain);
    return { shade, lit: shade.map((v, i) => v + sunBase[i] * sun[i] * 1.05 * sunGain * s) }; };
  const was = light(MODEL_LIGHT.sun, 1.38, [.96, .97, 1.06], .56), now = light(MODEL_LIGHT.sun, MODEL_LIGHT.sunGain, MODEL_LIGHT.indirect, MODEL_LIGHT.skyGain);
  const ratio = (a, b, keep) => { const r = a.map((v, i) => v / b[i]), k = keep ? lum(b) / lum(a) : 1; return r.map(v => +(v * k).toFixed(3)); };
  return Object.freeze({ lit: ratio(now.lit, was.lit, true), shade: ratio(now.shade, was.shade, false) });
})();

// The miniature grade, one for every distance (cozy-lens.js FilmPass): the picture is a painted model on a table under
// a low warm lamp. Since 12-09 the warmth is the light's (MODEL_LIGHT: warm sun, warm shade) and the grade only finishes
// it, kept as quiet as the study's (saturation 1.02, contrast 1.05: what AgX takes out is given back, little more).
// shade / lit: what the dark and the bright tones are multiplied by (a touch warm; until 12-09 these carried the
// picture's warmth, with a cool sky in the shade); loud / quiet: colours stronger than a painted model's are drawn in
// (chroma from loud[0], by `quiet` at loud[1]), so a toy-red gate or a lime field sits with the rest; olive: how far
// greens lean to yellow; teal: how far blues lean to green. rich: quiet colours (fields, walls, roofs) are given this
// much more colour first; calm: then leaf greens give this share of their colour back; depth: a further S-curve.
// 12-09 (b2-look), what had made the picture a grey olive, step by step on the chips and the shots: the orange sun (above)
// gave the lit grass more red than green; then two saturation boosts on top of each other (LENS.colour 1.3 × rich 1.22,
// about 1.6× where the study's finish is 1.02) made that yellow-brown strong; then `calm` took the colour back out of the
// greens only and `olive` (.55 × WARM) pushed what green was left to yellow — so the greens ended up the dullest colour
// on the map. Now: rich 1.22 → 1.08 (with LENS.colour 1.3 → 1.15, about 1.24× together), calm .15 → 0, olive back to
// .3 × WARM; depth .35 → .55 so the brighter film (LENS.agxExposure 1.5 → 1.85) keeps its darks; quiet .42 → .25, so
// with the smaller boost the landmarks' toy reds keep about the colour they had (they are meant to be the loudest).
export const MINI = Object.freeze({ shade: warmly([1, 1, 1], [1.025, 1, .95]), lit: warmly([1, 1, 1], [1.05, 1, .925]), loud: [.5, .95], quiet: .25, olive: +(.3 * Math.min(1, WARM)).toFixed(3), teal: .25, rich: 1.08, calm: 0, depth: .55,
  // deep: water is a darker sheet than the land around it (poured resin, not blue paint); snow: how far near-white is
  // drawn back to white, so snow and sand under the warm lamp do not go cream. (12-09, b2-look: deep .3 → .15 and teal
  // .42 → .25: with less colour in the grade the sea and the rivers had gone darker and greener each round; now the far
  // sea is a step lighter and bluer than before tg-light rather than darker.)
  deep: .15, snow: .7 });

// The grade itself, as GLSL (display-linear colour in and out). One text for both pictures: the whole scene applies it in
// its picture pass (cozy-lens.js FilmPass); the light scene has no picture pass, so its materials apply it themselves
// where they apply the tone curve (scene.js) — the same colours for one more sum per pixel, no extra screen-sized pass.
const n = v => v.toFixed(2);
export const MINI_GLSL = /* glsl */`
vec3 miniSplit( vec3 film ) { // shade and lit tones both warm
  return film * mix( vec3( ${MINI.shade.join(', ')} ), vec3( ${MINI.lit.join(', ')} ), smoothstep( .04, .5, dot( film, vec3( .2126, .7152, .0722 ) ) ) ); }
vec3 miniGrade( vec3 film ) {
  float mx = max( film.r, max( film.g, film.b ) ), mn = min( film.r, min( film.g, film.b ) ), chroma = ( mx - mn ) / max( mx, 1e-4 ), ml = dot( film, vec3( .2126, .7152, .0722 ) );
  film = max( mix( vec3( ml ), film, ${n(MINI.rich)} * ( 1. - ${n(MINI.quiet)} * smoothstep( ${n(MINI.loud[0])}, ${n(MINI.loud[1])}, chroma ) ) ), 0. );
  film = mix( film, film * film * ( 3. - 2. * film ), ${n(MINI.depth)} );
  float green = clamp( ( film.g - max( film.r, film.b ) ) * 5., 0., 1. ), cyan = clamp( ( film.g - film.r ) * 6., 0., 1. ), blue = clamp( ( film.b - max( film.r, film.g ) ) * 5., 0., 1. ) * cyan; // (cyan: water and sky blues, not a flower's violet)
  float bg = ( film.b - film.g ) * ${n(MINI.teal)} * blue, leafy = clamp( ( film.g - max( film.r, film.b ) ) * 8., 0., 1. );
  film = mix( film, vec3( dot( film, vec3( .2126, .7152, .0722 ) ) ), leafy * ${n(MINI.calm)} ); // (leaf greens calmed: MINI.calm)
  film.r += green * ( film.g - film.r ) * ${n(MINI.olive)};
  film.g += bg; film.b -= bg;
  float water = clamp( ( film.b - film.r ) * 3., 0., 1. ) * clamp( ( film.b - film.g * .85 ) * 8., 0., 1. ) * cyan;
  film *= 1. - water * ${n(MINI.deep)} * vec3( 1., .9, 1.1 );
  mx = max( film.r, max( film.g, film.b ) ); mn = min( film.r, min( film.g, film.b ) );
  float white = smoothstep( .3, .6, mn ) * ( 1. - smoothstep( .35, .7, ( mx - mn ) / max( mx, 1e-4 ) ) );
  return mix( film, mx * vec3( 1., .985, .95 ), white * ${n(MINI.snow)} ); }`;

// How far the model's land colours are drawn in toward grey (palettes.js MODEL_KEEP, fields.js MODEL_FIELD): 1 is the
// full share written there, 0 leaves the bird's-eye colours. With the close view's tone curve at every distance
// (near-houses.js) half is enough: compared in the Nagaoka pilot, autumn, at 0, .5 and 1. ?artmute=0…1 to compare.
export const ART_MUTE = (() => { const v = parseFloat(query.get('artmute')); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : .5; })();

// the tabletop (tabletop.js): how far out the camera goes in the model art — the whole board of Japan in view
export const MODEL_FARTHEST = MODEL_CAMERA_DISTANCE;
