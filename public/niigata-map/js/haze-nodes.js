// The map's aerial perspective as TSL, with no scene/renderer singleton.
// Keep the distance and four geographic edge fades in step with scene.js's
// legacy fog ShaderChunk while the rest of the map is migrated in stages.
import { Color } from 'three';
import { Fn, exp, reference, smoothstep, max, mix, vec3, vec4, workingToColorSpace } from 'three/tsl';

// The model's air is two layers (12-09, tg-light; the study: 'distant air and a ground-hugging mist; first pull near and
// far apart, then colour'): the far air (the fog's own near/far, as before) and a mist lying low over the land, thinning
// fast with height, that takes the sunlit land's warm light (daytime.js sets its colour from the sky's horizon). It begins
// with the far air but rises faster (its own curve, not the air's .55 cap), so the plain a few km off sits in a soft warm
// layer while the ridges above stand clear; what you look at keeps its colours (v1 began at .55× the air's start and
// laid a grey veil over the place in view).
//   base: the land's top face (scene.js SURF); height: how fast it thins, map units (1/e every `height` above base);
//   amount: how much at most; start, end: × the far air's near and far, where it comes in.
export const MIST = { colour: { value: new Color(0xf6e6cc) }, base: { value: .06 }, height: { value: .12 }, amount: { value: .22 },
  start: { value: 1 }, end: { value: 1.1 } };
// How much mist by season (12-09, b2-look; daytime.js sets MIST.amount, MIST.start and the colour's warmth from the
// season's weights; the numbers are season-air.js SEASON_AIR.mist, one for each of the four seasons). The study measured
// the ground mist at about 0.0025 in spring, summer and autumn and about 0.241 in winter (14:29, near a hundredfold), and
// at a winter dawn about 44% of the light getting through 130 m and more of it. So outside winter the mist stays the faint
// layer it was (summer .22: at most a few steps of colour on the far plain, kept so the far plain still reads deeper than
// the ridges), and in winter it is the thing that makes the cold: up to .55 of the far low land, about the study's 44%
// let through; and in winter it begins nearer (start .55: × the far air's near, which lies at 1.6× the distance to
// what you look at up close, scene.js MODEL_HAZE), so a little of it lies just behind the place in view as well, as the
// study's 10–25 m let about 90% through. The numbers are set by eye against those measurements, not taken from the game.
// (12-15: spring and autumn are a step either side of summer's, spring's haze and autumn's clear air; ours, not the
// study's, which measured the three alike. The table is in season-air.js, which has no imports, so a test can read it.)
export const HAZE_DESATURATION = .3;

export function createMapHaze({ fog, project, world, distanceMax = 1, edgeHaze = true, mist = false }) {
  const [x0, z0] = project(world[0], world[3]), [x1, z1] = project(world[1], world[2]);
  const [, kagaZ] = project(0, 36.45), [akitaX] = project(140, 0), [, ofunatoZ] = project(0, 38.95);
  const colour = reference('color', 'color', fog), near = reference('near', 'float', fog), far = reference('far', 'float', fog);
  const fogColour = Fn(builder => {
    const renderer = builder.renderer;
    // WebGLMaterials.refreshFogUniforms uploads fog in the current unlit
    // output space: encoded for the canvas/XR, linear for composer targets.
    // The old fog chunk runs after output encoding, so using the raw linear
    // Color here would darken fully fogged particles only on the canvas.
    if (renderer.isWebGLRenderer) {
      const target = renderer.getRenderTarget();
      if (target === null) return workingToColorSpace(vec4(colour, 1), renderer.outputColorSpace).rgb;
      if (target.isXRRenderTarget === true) return workingToColorSpace(vec4(colour, 1), target.texture.colorSpace).rgb;
    }
    return colour;
  })();
  // The GLSL chunk writes these constants with toFixed(2). A reversed
  // smoothstep is undefined in WGSL, so express those ramps with oneMinus.
  const ramp = (a, b, value) => {
    a = Number(a.toFixed(2)); b = Number(b.toFixed(2));
    return a < b ? smoothstep(a, b, value) : smoothstep(b, a, value).oneMinus();
  };
  return (rgba, positionWorld, viewDepth) => {
    const p = positionWorld.xz;
    const south = ramp(z1 - 16, z1 - 2, p.y);
    const west = ramp(x0 + 16, x0 + 2, p.x).mul(ramp(kagaZ - 6, kagaZ, p.y));
    const north = ramp(z0 + 16, z0 + 2, p.y).mul(ramp(akitaX - 6, akitaX, p.x));
    const east = ramp(x1 - 16, x1 - 2, p.x).mul(ramp(ofunatoZ + 6, ofunatoZ, p.y));
    const distance = smoothstep(near, far, viewDepth).mul(distanceMax);
    const factor = edgeHaze ? max(distance, max(max(south, west), max(north, east))) : distance;
    const grey = vec3(rgba.rgb.dot(vec3(.2126, .7152, .0722)));
    const desaturated = mix(rgba.rgb, grey, factor.mul(HAZE_DESATURATION));
    const aired = mix(desaturated, fogColour, factor);
    if (!mist) return vec4(aired, rgba.a);
    // the low mist: first how far (pulled apart from the far air: it comes in sooner), then how low, then its colour
    const r = name => reference('value', 'float', MIST[name]);
    const low = exp(max(positionWorld.y.sub(r('base')), 0).div(r('height')).negate());
    const along = smoothstep(near.mul(r('start')), far.mul(r('end')), viewDepth);
    const misted = along.mul(low).mul(r('amount')).mul(factor.oneMinus());
    return vec4(mix(aired, reference('value', 'color', MIST.colour), misted), rgba.a);
  };
}
