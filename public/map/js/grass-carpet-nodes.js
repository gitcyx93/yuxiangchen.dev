// The open ground's grass, WebGPU (map-surface-nodes.js setGroundNodes; numbers in ground.js GRASS_CARPET, with
// where each comes from). One kind of grass, drawn on the ground itself at every distance:
//   · its own colour, the same everywhere for a season, in broad patches about 128 m across (shared by world position,
//     so the close-up tufts, near-ground.js, take the same patch where they stand: grassTint below);
//   · close up, clumps 1–2.8 m across, most short and a few tall, each lighter and yellower toward its top, with deep
//     green between them; once a clump is only a few pixels they give way to their average colour, so nothing shimmers;
//   · the pixel-sized speckle of the far view (ground.js `blade`), about one point a pixel;
//   · where it gives way (ground-wear.js): earth at a road's edge, a short worn verge beside roads and paddies, a gravel
//     yard round a house and short grass at its foot. Water banks go to wet earth.
// Lit like the ground, by the terrain's normal (the lab: grass takes its diffuse light from the ground below, which is
// why a lawn is calm from afar); the clumps' height is in their colour, not in a normal.
import { float, max, min, mix, smoothstep, texture, vec2, vec3, vec4, fract, sin, dot, floor, pow, step } from 'three/tsl';
import { GRASS_CARPET as G } from './grass-carpet.js';
import { GROUND_WEAR } from './ground-wear.js';
import { Vector4 } from 'three';
import { Fn,If,wgslFn } from 'three/tsl';
import { fixedLookTable } from './webgpu-uniform-uploads.js';
import { GRASS_LOOK } from './look-wgsl/tables.js';
import { MAP_GRASS_NOISE_WGSL,MAP_GRASS_TINT_WGSL } from './look-wgsl/grass.wgsl.js';
const sharedGrass=wgslFn(MAP_GRASS_TINT_WGSL,[wgslFn(MAP_GRASS_NOISE_WGSL)]);
const grassLook=fixedLookTable(GRASS_LOOK);
import { seasonUniforms } from './season-blend.js';
// The season field for the ground on WebGPU (12-09). Measured with a debug view: map-material-nodes.js seasonAt read
// all zero in the ground's material (no season at all, so the grass carpet, weighted by the green seasons, never
// showed); a toVar() of the field read zero too. Not fully explained; what was measured to work is this: four anchors
// copied from JS once a frame (ground.js) into plain numbers set by onRenderUpdate, the field mixed as seasonAt mixes it.
const ANCHORS = [0, 1, 2, 3].map(() => ({ value: new Vector4() }));
export const syncGrassSeason = () => { const w = seasonUniforms.uSeasonWeights.value; ANCHORS.forEach((a, i) => a.value.fromArray(w, 4 * i)); };
export function groundSeasonAt(U, p) {
  const [a0, a1, a2, a3] = ANCHORS.map(a => vec4(...['x', 'y', 'z', 'w'].map(k => uniform(0).setGroup(renderGroup).onRenderUpdate(() => a.value[k])))); // (one number each: a held Vector4 was measured not to reach this material; numbers set by onRenderUpdate do)
  const axis = live(U, 'uSeasonAxis', 'vec3'), height = live(U, 'uSeasonHeight', 'vec2');
  const along = dot(p.xz, axis.xy).add(axis.z).clamp(), up = p.y.sub(height.x).mul(height.y).clamp();
  return live(U, 'uSeasonActive').lessThan(.5).select(a0, mix(mix(a0, a1, along), mix(a2, a3, along), up));
}

// (a hash that keeps its precision at the map's large coordinates in metres: sin() of a big number does not)
const grain = p => { const a = fract(vec3(p.x, p.y, p.x).mul(.1031)), b = a.add(dot(a, vec3(a.y, a.z, a.x).add(33.33))); return fract(b.x.add(b.y).mul(b.z)); };
const noise = p => {
  const i = floor(p), f = fract(p), u = f.mul(f).mul(vec2(3).sub(f.mul(2)));
  return mix(mix(grain(i), grain(i.add(vec2(1, 0))), u.x), mix(grain(i.add(vec2(0, 1))), grain(i.add(1)), u.x), u.y);
};
const srgb = c => vec3(...c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }));

// the season's grass colour (linear albedo) times the broad patch at map position p (map units)
export function grassTint(season, p) {
  return Fn(([],builder)=>{
    if(builder.renderer.backend?.isWebGPUBackend)return sharedGrass(season,p,...[0,1,2,3,4].map(i=>grassLook.element(i).xyz),grassLook.element(5));
    return grassTintGL(season,p);
  })();
}
function grassTintGL(season,p) {
  const sum = max(season.x.add(season.y).add(season.z), .001), A = G.albedo;
  const albedo = vec3(...A.spring).mul(season.x).add(vec3(...A.summer).mul(season.y)).add(vec3(...A.autumn).mul(season.z)).div(sum);
  const q = p.div(G.metre);
  const drift = noise(q.div(G.patch[0]).add(51)).mul(.62).add(noise(q.div(G.patch[1]).add(7)).mul(.38));
  return albedo.mul(mix(vec3(...G.deep), vec3(...G.dry), smoothstep(.22, .78, drift)));
}

// the average a clump cell comes to (the clumps' colour where they are too small to draw); measured once, below
export { grassMean } from './grass-carpet-mean.js';
import { grassMean } from './grass-carpet-mean.js';

// base: the ground's colour so far; open: how much of it is open grass (0 under woods, towns, water, snow);
// px: map units under one pixel; season: the season weights; bank: 0..1 toward a river's or lake's edge
export function grassCarpet({ base, p, px, season, open, bank, wear = groundWearAt(p), tint = grassTint(season, p) }) {
  const W = G.wear, m = G.metre;
  const wg = wear.toVar();
  const verge = max(wg.r, wg.a.mul(.9)), trodden = wg.g, yard = wg.b;
  const q = p.div(m);
  // Screen derivatives and the filtered wear sample stay outside the branch.
  // When both fades are zero the nine clumps reduce to the constant mean.
  const carpet = Fn(() => {
    const pixel = px.toVar(), press = verge.mul(.82).oneMinus().toVar();
    const show = smoothstep(...G.clumpShow, float(G.clump.cell * m).div(max(pixel, 1e-7))).toVar();
    const fine = smoothstep(1.5, 4, float(.3 * m).div(max(pixel, 1e-7))).toVar();
    const mean = vec3(grassMean()), result = tint.mul(mean).toVar();
    If(show.notEqual(0).or(fine.notEqual(0)), () => {
      const { clump, cover, t } = grassClumps(q, press);
      result.assign(tint.mul(mix(mean, clump, show)));
      const fineK = fine.mul(cover).toVar();
      If(fineK.notEqual(0), () => {
        const fineGrain = noise(q.div(.3).add(vec2(t.mul(3)))).mul(.55).add(noise(q.div(.11).add(9)).mul(.45));
        result.mulAssign(mix(vec3(1), mix(vec3(.5, .56, .62), vec3(1.3, 1.22, .86), smoothstep(.25, .75, fineGrain)), fineK));
      });
    });
    const speckle = smoothstep(...G.bladeGone, pixel).oneMinus().toVar();
    If(speckle.notEqual(0), () => {
      const lod = max(pixel, 1e-6).mul(1.6).log2(), scale = lod.floor().exp2();
      const blade = mix(grain(p.div(scale).floor()), grain(p.div(scale.mul(2)).floor()), lod.fract());
      result.mulAssign(blade.sub(.5).mul(G.blade).mul(speckle).add(1));
    });
    result.assign(mix(result, result.mul(vec3(1.08, 1.02, .86)), verge.mul(.6)));
    // Fray alone adds at most .25 or .2, below either material's onset.
    If(trodden.notEqual(0).or(yard.notEqual(0)), () => {
      const fray = noise(q.div(1.3)).mul(.6).add(noise(q.div(.4).add(3)).mul(.4));
      const earthK = smoothstep(.35, .75, trodden.add(fray.sub(.5).mul(.5)));
      const soil = srgb(W.soil).mul(fray.mul(.18).add(.82)).mul(.86);
      result.assign(mix(result, soil, earthK));
      const pebble = grain(floor(q.div(.18))).sub(.5).mul(smoothstep(.04 * m, .12 * m, pixel).oneMinus()).mul(.16);
      const gravel = srgb(W.gravel).mul(fray.mul(.12).add(.9).add(pebble));
      result.assign(mix(result, gravel, smoothstep(.3, .7, yard.add(fray.sub(.5).mul(.4)))));
    });
    return result;
  })();
  const grass = mix(carpet, vec3(.13, .11, .075), bank.mul(.6));
  return mix(base, grass, open);
}

function grassClumps(q, press) {
  const C = G.clump, cq = q.div(C.cell), id = floor(cq), f = fract(cq);
  let top = float(0), cover = float(0);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const c = id.add(vec2(a, b));
    const centre = vec2(a, b).add(vec2(grain(c), grain(c.add(vec2(17.3, 5.1)))));
    const size = grain(c.add(vec2(3.7, 11.9))).mul(C.size[1] - C.size[0]).add(C.size[0]), r5 = grain(c.add(vec2(5.5, 7.7)));
    const H = grain(c.add(vec2(9.1, 2.3))).mul(C.height[1] - C.height[0]).add(C.height[0]).mul(r5).mul(r5);
    const d = f.sub(centre).length().div(size.mul(.5 / C.cell)), dome = pow(d.oneMinus().clamp(), .6);
    top = max(top, H.mul(dome)); cover = max(cover, d.oneMinus().div(.25).clamp());
  }
  // pressed low along the verges and at a house's foot: the clumps lose their height, not their place
  const t = top.div(C.height[1]).mul(press).clamp();
  const k = pow(t, .7).mul(1 - G.root).add(G.root);
  const clump = mix(vec3(...G.floor), vec3(k).mul(mix(vec3(1), vec3(...G.tip), t)), cover.mul(press.mul(.5).add(.5)));
  return { clump, cover, t };
}
// (ground-blend round 2) the wear texture alone, for ground that is not the carpet's (the paddies' land, the woods' floor)
export function groundWearAt(p) {
  const uv = p.sub(uniformXY()).div(uniformZW());
  const edge = min(min(uv.x, uv.x.oneMinus()), min(uv.y, uv.y.oneMinus()));
  return texture(GROUND_WEAR.tex, uv.clamp(0, 1)).mul(smoothstep(0, .06, edge)).mul(uniformOn());
}
// The same wear, read only where it can show: outside the camera's patch (and while it is off) its weight is exactly
// 0. The texture has no mipmaps, so the explicit level-0 read inside the per-pixel branch is the same read.
export function groundWearWhere(p) {
  return Fn(() => {
    const uv = p.sub(uniformXY()).div(uniformZW()).toVar(), on = uniformOn();
    const edge = min(min(uv.x, uv.x.oneMinus()), min(uv.y, uv.y.oneMinus())).toVar(), out = vec4(0).toVar();
    If(edge.greaterThan(0).and(on.greaterThan(0)), () => {
      out.assign(texture(GROUND_WEAR.tex, uv.clamp(0, 1)).level(0).mul(smoothstep(0, .06, edge)).mul(on));
    });
    return out;
  })();
}
export function groundFieldsAt(p) {
  const uv = p.sub(uniformXY()).div(uniformZW());
  const edge = min(min(uv.x, uv.x.oneMinus()), min(uv.y, uv.y.oneMinus()));
  return texture(GROUND_WEAR.fields, uv.clamp(0, 1)).mul(smoothstep(0, .06, edge)).mul(uniformOn());
}
// the street lamps' rings (ground-wear.js, the fields texture's b) and how far the painted patch reaches here: outside
// it (and while it is not painted) the ground keeps the town's even sheet of light
export function groundLampsAt(p) {
  const uv = p.sub(uniformXY()).div(uniformZW());
  const edge = min(min(uv.x, uv.x.oneMinus()), min(uv.y, uv.y.oneMinus()));
  return vec2(texture(GROUND_WEAR.fields, uv.clamp(0, 1)).b, smoothstep(0, .06, edge).mul(uniformOn()));
}
// GROUND_WEAR's uniforms as nodes (kept here so the ground's material reads the live values)
import { uniform, renderGroup } from 'three/tsl';
let xy, zw, on;
const gridPart = k => uniform(0).setGroup(renderGroup).onRenderUpdate(() => GROUND_WEAR.grid.value[k]);
function uniformXY() { return xy ||= vec2(gridPart('x'), gridPart('y')); }
function uniformZW() { return zw ||= vec2(gridPart('z'), gridPart('w')); }
function uniformOn() { return on ||= uniform(0).setGroup(renderGroup).onRenderUpdate(() => GROUND_WEAR.on.value); }

// The close-up tufts' material on WebGPU (near-models.js grassMaterial; near-ground.js lays them). Before (12-09) it
// took a flat season colour that replaced each tuft's own tone, and every tuft in a square swayed together (it read the
// mesh's origin). Now:
//   · colour: the carpet's own grass (grassTint) at the tuft's root, so close tufts and the ground beside them are one
//     patch, times the blade's root-to-tip shading and the tuft's tone; white and pressed down under snow;
//   · wind: one 10 m noise grid moving across the land (shared, the art lab's 原), each tuft bending by its height
//     squared, so the roots stay put and the tips move most (原).
import { positionLocal, diffuseColor, uv } from 'three/tsl';
import { instanceOrigin, live, seasonAt } from './map-material-nodes.js';
export function nearGrassNodes(sh, U) {
  sh.mapNodes?.('position', (u, b) => {
    const origin = instanceOrigin(b), q = origin.xz.div(G.metre), dir = live(u, 'uWindDir', 'vec2'), t = live(u, 'uWindT'), strength = live(u, 'uWind');
    const cell = q.sub(dir.mul(t).mul(3.2)).div(10), gust = noise(cell).mul(.7).add(noise(cell.mul(2.3).add(5)).mul(.3)).sub(.35);
    const top = uv().y, w = seasonAt(u, origin).w;
    const bend = gust.mul(strength).add(strength.mul(.25)).mul(top.mul(top)).mul(.34 * U).mul(w.oneMinus());
    positionLocal.addAssign(vec3(dir.x.mul(bend), w.mul(top).mul(-.62 * U), dir.y.mul(bend)));
  });
  sh.mapNodes?.('colour', (u, b) => {
    const origin = instanceOrigin(b), season = seasonAt(u, origin);
    const grass = grassTint(season, origin.xz).mul(1.35);
    diffuseColor.rgb.assign(mix(diffuseColor.rgb.mul(grass), vec3(.86, .89, .9), season.w));
  });
}
