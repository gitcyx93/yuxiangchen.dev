// The water's one look (water-look.js has the rules and the numbers): the bed seen through the water, taken away
// with depth into the water's own colour, the sky over it as you look across it, the sun's highlight on the ripples.
// The sea (an unlit sheet: its bed is lit here by the scene's sun and sky) and the rivers, lakes and ponds the ground
// draws (whose bed is the ground itself, lit and shadowed like the rest of the land, 原 「用受光的地形当池底」) share it.
import { Fn, If, cameraPosition, dot, exp, float, max, min, mix, normalWorld, normalize, positionWorld, smoothstep, sqrt, vec2, vec3 } from 'three/tsl';
import { live } from './map-material-nodes.js';
import { WATER_LOOK as W } from './water-look.js';
import { FROZEN_LAKE, SNOW_AMOUNT, snowTone } from './snow-cover.js';

const v3 = a => vec3(...a);
const lum = c => dot(c, vec3(.2126, .7152, .0722));
const hash = p => p.dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract();
const noise = p => { const i = p.floor(), f = p.fract(), u = f.mul(f).mul(vec2(3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(1)), u.x), u.y); };

// what is left of the bed's light after `depth` metres of water, seen along `view` (toward the eye): down to the bed
// and, bent by the water, back up to the surface (h + ℓ), plus the lab's .7 m
export function transmit(depth, view) {
  const sin2 = view.y.mul(view.y).oneMinus().div(W.ior * W.ior);
  const path = depth.add(depth.div(sqrt(max(sin2.oneMinus(), .04)))).add(W.extra);
  return exp(v3(W.sigma).negate().mul(path));
}

// under: the light coming up through the surface (bed and medium, already mixed by T); tilt: the surface's lean;
// px: map units a pixel (broadens the highlight where many ripples share a pixel); shadow: 0–1, the sun's reach here
export function waterSurface(U, under, tilt, px, shadow) {
  const col = k => live(U, k, 'color');
  const view = cameraPosition.sub(positionWorld).normalize();
  const n = normalize(vec3(tilt.x, 1, tilt.y)), nv = max(dot(n, view), .001);
  const F = nv.oneMinus().pow(5).mul(1 - W.f0).add(W.f0);
  const r = view.negate().reflect(n);
  const sky = mix(col('uSkyHorizon'), col('uSkyTop'), smoothstep(-.05, .55, r.y)).mul(col('uDayLight'));
  const L = live(U, 'uSunDir', 'vec3'), h = normalize(L.add(view));
  // far out the waves are finer than a pixel (seaTilt and the ripples fade there) and the sun on them is grains: a
  // facet here and there leans just so. Each cell of the sea gets one facet, its lean drawn from the slopes' bell
  // (Box–Muller) and turning slowly so the grains come and go; the sun's lobe is taken on it, the sky's is not.
  const G = W.grain, far = smoothstep(...G.far, px);
  const size = cameraPosition.y.mul(G.cell).max(1e-4).log2().ceil().exp2(); // one size for the frame: still on a pan
  const q = positionWorld.xz.div(size), id = q.floor(), off = q.fract().sub(.5);
  const turn = hash(id).mul(2 * Math.PI).add(live(U, 'uWaterT').mul(hash(id.add(17.3)).mul(2).sub(1).mul(G.spin)));
  const lean = hash(id.add(41.7)).max(1e-4).log().mul(-2).sqrt().mul(far);
  // the lean spread along the sun's bearing and narrow across it: a path out toward the sun, not a round field (编)
  const sunward = vec2(L.x, L.z).normalize(), across = vec2(sunward.y.negate(), sunward.x);
  const facet = sunward.mul(turn.cos().mul(G.lean[0])).add(across.mul(turn.sin().mul(G.lean[1]))).mul(lean), speck = mix(1, smoothstep(.5, .15, off.length()), far);
  const m = normalize(vec3(tilt.x.add(facet.x), 1, tilt.y.add(facet.y)));
  const nl = max(dot(m, L), 0), nh = max(dot(m, h), 0);
  const a = mix(W.rough[0], W.rough[1], smoothstep(.0006, .012, px)), a2 = a.mul(a);
  // Beckmann (water-look.js rough): exp(−tan²θ / α²) / (π α² cos⁴θ)
  const c2 = nh.mul(nh).max(1e-4), lobe = c2.sub(1).div(a2.mul(c2)).exp().div(a2.mul(c2).mul(c2).mul(Math.PI));
  const fh = max(dot(h, view), 0).oneMinus().pow(5).mul(1 - W.f0).add(W.f0);
  const light = col('uSunLight'), k = min(W.peak, lobe.mul(fh).div(nv.mul(nl.max(.001)).mul(4))).mul(nl).mul(shadow);
  const bright = lum(light).max(1e-4), s = k.mul(bright).mul(W.glint);
  const tint = mix(light.div(bright), vec3(1), G.pale); // the glint paler than the sun's own colour (编)
  const sun = W.soft ? tint.mul(s.mul(W.soft).div(s.add(W.soft))) : light.mul(k);
  return mix(under, sky, F).add(sun.mul(speck));
}

// ---------------------------------------------------------------- the ground's rivers, lakes and ponds
// how deep the water is (metres): inward from the drawn edge (water cells of 100 m), the channel's drawn half width
// (cells), lake (0..1) and pond (0..1) from the water survey (map-surface-nodes.js waterDistanceNode)
function inlandDepth(inward, halfWidth, lake, pond) {
  const R = W.river, x = inward.div(max(halfWidth, .5)).clamp();
  const river = halfWidth.mul(100 * R.k).clamp(R.min, R.max).mul(smoothstep(0, 1, x));
  const metres = inward.mul(100);
  const still = mix(metres.mul(W.lake.slope).min(W.lake.max), metres.mul(W.pond.slope).min(W.pond.max), pond);
  return mix(river, still, max(lake, pond)).max(0);
}
// the bed's albedo, for the ground to paint under the water (map-surface-nodes.js, the ground's colour)
export const inlandBed = () => v3(W.bed.inland);

// ground: the lit ground here (the bed, as the ground drew it), data: waterDistanceNode, water: the water's share
export function groundWaterLook(U, { p, water, data, ground, surf, winter, lies, tiltOf }) {
  return Fn(() => {
    const col = k => live(U, k, 'color'), t = live(U, 'uWaterT');
    const px = p.fwidth().length().toVar(); // (before the branch)
    // the lit face's lean toward the sun (below): the ground's normal is built from derivatives and filtered reads, so
    // it is first taken here, before any per-pixel branch
    const L = live(U, 'uSunDir', 'vec3'), facing = max(dot(normalWorld, L), 0).toVar();
    const output = ground.toVar();
    // the land side: grass to wet mud over the last few metres before the water (no water drawn there)
    const Wt = W.wet;
    If(water.lessThan(1).and(data.sd.lessThan(Wt.width)), () => {
      const fray = noise(p.div(Wt.grain * .036)).mul(.6).add(noise(p.div(Wt.grain * .012)).mul(.4));
      const wet = smoothstep(0, Wt.width, data.sd.add(fray.sub(.5).mul(Wt.width * .8))).oneMinus().mul(water.oneMinus());
      output.assign(mix(ground, ground.mul(v3(Wt.mud).div(lum(v3(Wt.mud))).mul(.75 * .5)), wet.mul(.8)));
    });
    If(water.greaterThan(0), () => {
      const inward = data.sd.negate().max(0), lake = smoothstep(.3, .7, data.lake);
      // (Niigata's own harbour and river mouth come from the city's water mask, outside the survey's water: one depth)
      const low = mix(1, W.winterRiver, winter.mul(max(lake, data.pond).oneMinus())); // (winter's low water: rivers only)
      const depth = mix(inlandDepth(inward, data.width.add(.8).sub(data.inset), lake, data.pond).mul(low), W.city, smoothstep(0, .6, data.sd));
      const far = smoothstep(...W.far, px);
      const view = cameraPosition.sub(positionWorld).normalize(), T = transmit(depth, view).mul(far.oneMinus());
      // the ground under the water is the bed's albedo times its light: the water's own colour takes the same light
      const bed = v3(W.bed.inland), medium = mix(mix(v3(W.medium.inland), v3(W.medium.sea), far).mul(live(U, 'uWaterTone', 'color')), v3(W.medium.melt), live(U, 'uMelt').mul(.6));
      // The ground under the water is lit along its own slope: where the bed's mesh tilts (a step in the bed, the bank's
      // fall) its light jumps, and the flat water above it showed that as a seam across the river (Nagaoka, winter's low
      // sun most; 12-16 r8, the integration line's cause.png). The water is flat: its light is the ground's taken back to
      // a level face, divided by what the sun and sky give the bed's own face and times what they give a level one. What
      // the sun did not reach (a tree's, a bridge's shadow) is not in either and stays.
      const sunL = col('uSunLight').mul(1 / Math.PI), flat = col('uBedLight');
      const tilted = flat.add(sunL.mul(facing.sub(max(L.y, 0))));
      const level = lum(flat).div(lum(tilted).max(lum(flat).mul(.25)));
      const light = ground.div(bed).mul(level).toVar('waterBedLight');
      const under = mix(medium.mul(light), ground.mul(level), T);
      const shadow = smoothstep(.3, .75, lum(light).div(max(lum(col('uBedLight')), .001)));
      let shown = waterSurface(U, under, tiltOf(px).mul(W.ripple), px, shadow);
      if (FROZEN_LAKE.on && SNOW_AMOUNT > FROZEN_LAKE.amount[0]) { // (winter redo, 水线: a high lake under snow; snow-cover.js FROZEN_LAKE)
        const F = FROZEN_LAKE, high = smoothstep(F.high[0], F.high[1], positionWorld.y.sub(surf));
        const frozen = lake.mul(high).mul(winter).mul(lies).mul(smoothstep(...F.amount, SNOW_AMOUNT));
        const iced = mix(vec3(...F.ice), snowTone(vec3(0, 1, 0), vec3(F.snow)), smoothstep(0, F.ring, inward));
        shown = mix(shown, iced.mul(col('uDayLight')), frozen);
      }
      output.assign(mix(output, shown, water));
    });
    return output;
  })();
}

// ---------------------------------------------------------------- the sea
// e: map units from the water's edge; sand: the shore's sandiness (1 sand, 0 rock; 1 where unknown); riverOut: a
// river running out over the beach; tiltOf(px): the waves' lean; k: 1 where the crisp shore field is (bars there only)
// riverSd: the water survey's distance (cells) where a river crosses the beach into the sea (9: none near)
export function seaLook(U, { p, e, warp, sand, riverOut, riverSd, k, tiltOf }) {
  return Fn(() => {
    const col = k2 => live(U, k2, 'color');
    const px = p.fwidth().length().toVar();
    const S = W.sea, out = e.max(0);
    // the shelf, and the bars along the shore broken up along it (rips between them)
    let depth = out.mul(S.slope);
    for (const [at, half, height] of S.bars) {
      const along = noise(p.mul(14).add(at * 50)).mul(.9).add(noise(p.mul(41).add(at * 90)).mul(.4)).sub(.15).clamp();
      const ridge = out.sub(at).div(half), bump = ridge.mul(ridge).negate().exp();
      depth = depth.sub(bump.mul(along).mul(height).mul(k));
    }
    // where a river runs out over the beach the sea sheet shows through the beach's gap: that is the river's channel,
    // as deep as the river is there (the same bowl as inland), not a sea a few centimetres deep over sand
    const channel = smoothstep(-.3, .3, riverSd).oneMinus();
    const riverDepth = riverSd.negate().max(0).mul(100 * W.river.k * 2).clamp(W.river.min, W.river.max);
    depth = max(depth.max(.05), riverDepth.mul(channel)).toVar('seaDepth');
    const view = cameraPosition.sub(positionWorld).normalize(), T = transmit(depth, view);
    const light = col('uBedLight');
    const river = max(riverOut, channel);
    const bed = mix(mix(v3(W.bed.rock), v3(W.bed.sand), smoothstep(.3, .6, sand)), v3(W.bed.inland), river);
    // the coastal water over the shelf, the open sea's past it (the warp: water.js seaField's baked noise)
    const sea = mix(v3(W.medium.sea), v3(W.medium.open), smoothstep(...W.shelf, e.add(warp)));
    const medium = mix(sea, v3(W.medium.inland).mul(col('uWaterTone')), river);
    const under = mix(medium, bed, T).mul(light);
    return waterSurface(U, under, tiltOf(px).mul(S.wave), px, float(1));
  })();
}
