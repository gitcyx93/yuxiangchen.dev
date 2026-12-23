// What an asset may know about the place it is built in. Assets import only three and js/assets/, and read the
// rest from this context, so one asset builds the same way on the stage page (app/stage/) and in the map.
// The map passes its own shared quantities (season-blend.js WIND and SNOW_LIES, its unit, its ground height);
// the stage passes the defaults below. The shapes match the map's, so the same uniforms can be handed over as is.
import * as THREE from 'three';
import { LOOK } from './look.js';

// Small deterministic random source: same seed, same asset.
export function rng(seed = 1) {
  let a = seed | 0;
  const next = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.jit = s => (next() * 2 - 1) * s;
  next.pick = list => list[Math.floor(next() * list.length)];
  return next;
}

// A numeric mask remains valid: it thins and shortens the grass together. An object
// separates removal probability, height multiplier and local planting density (1–2).
const clamp = x => Math.max(0, Math.min(1, x));
export function grassCover(mask) {
  if (typeof mask === 'number') { const remove = clamp(mask); return { remove, height: 1 - remove, density: 1 }; }
  return { remove: clamp(mask.remove ?? 0), height: clamp(mask.height ?? 1), density: 1 + clamp((mask.density ?? 1) - 1) };
}

export const SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);

// seed:    the asset's variant
// unit:    scene units per metre (the stage builds in metres; the map passes its own)
// season:  one of SEASONS, for what an asset grows or drops (the colours blend in the material)
// snow:    { value: 0 … 1 } how much snow lies; a shared uniform, read every frame
// wind:    { strength, direction, time } uniforms, as season-blend.js WIND
// heightAt(x, z): ground height under a point, in scene units
// panes:   the light the art lab's windows take (core/pane.js paneLight), only for its houses
// keepOff(x, z): scene-unit coordinates. Return 0 (default, normal meadow) … 1 (bare), or
// { remove, height, density } as above. Grass tests removal at each individual blade root.
// gain:    { value } what LOOK.albedo colours are multiplied by here: 1 under the stage's light, more where the
//          light is weaker than the reference's sun (the map: about 2; see docs/art-baseline/README.md)
export function makeContext(o = {}) {
  return Object.freeze({
    seed: o.seed ?? 1,
    unit: o.unit ?? 1,
    season: SEASONS.includes(o.season) ? o.season : 'summer',
    snow: o.snow ?? { value: 0 },
    wind: o.wind ?? { strength: { value: .65 }, direction: { value: new THREE.Vector2(.71, .71) }, time: { value: 0 } },
    heightAt: o.heightAt ?? (() => 0),
    gain: o.gain ?? { value: 1 },
    keepOff: o.keepOff ?? (() => 0),
    look: o.look ?? LOOK,
    panes: o.panes ?? null,
  });
}
