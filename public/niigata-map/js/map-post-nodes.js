// Display transforms operate on straight colour, then restore canvas coverage.
// The shared full-screen materials also run in the WebGL EffectComposer.
import { NoBlending, SRGBColorSpace, Vector2 } from 'three';
import { MeshBasicNodeMaterial, QuadMesh } from 'three/webgpu';
import { Fn, If, acesFilmicToneMapping, agxToneMapping, dot, fract, max, min,
  mix, neutralToneMapping, screenCoordinate, sin, smoothstep, sqrt, texture,
  uniform, uv, vec2, vec3, vec4, workingToColorSpace } from 'three/tsl';
import { ART, MINI, MODEL_NIGHT, MAP_NIGHT_GRADE } from './art.js';
const NIGHT_GRADE = ART.model && MODEL_NIGHT.on ? (MODEL_NIGHT.deepOn ? { ...MODEL_NIGHT.grade, gain: MODEL_NIGHT.deep.gradeGain } : MODEL_NIGHT.grade) : MAP_NIGHT_GRADE; // (art.js: the model's night keeps its colours)
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const luma = rgb => dot(rgb, vec3(.2126, .7152, .0722));
export const bottomLeftUV = topLeft => topLeft.flipY();
const inputUV = () => bottomLeftUV(uv());
export function encodeMapColour(input, mode) {
  const coverage = input.a;
  const straight = vec4(input.rgb.div(max(coverage, .0001)), coverage);
  const display = workingToColorSpace(straight, SRGBColorSpace);
  const output = workingToColorSpace(straight);
  return mode.equal(0).select(input, vec4(mode.equal(2).select(display.rgb, output.rgb).mul(coverage), coverage));
}

export class MapColourPass extends Pass {
  constructor(makeFragment, uniforms) {
    super();
    this.uniforms = { tDiffuse: texture(null, inputUV()), ...uniforms };
    this.material = new MeshBasicNodeMaterial({
      fragmentNode: Fn(() => makeFragment(this.uniforms))(),
      depthWrite: false, depthTest: false, fog: false, toneMapped: false, blending: NoBlending
    });
    this.quad = new FullScreenQuad(this.material);
    this.nativeQuad = new QuadMesh(this.material);
    // The shared fragments expect the same bottom-left UVs as the effect composer.
    // QuadMesh supplies its own clip-space vertices and top-left UVs by default.
    this.nativeQuad.geometry = this.nativeQuad.geometry.clone();
    const coords=this.nativeQuad.geometry.getAttribute('uv');
    for(let i=0;i<coords.count;i++)coords.setY(i,1-coords.getY(i));
  }
  render(renderer, write, read) {
    this.uniforms.tDiffuse.value = read.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    (renderer.isWebGPURenderer ? this.nativeQuad : this.quad).render(renderer);
  }
  dispose() { this.nativeQuad.geometry.dispose(); this.quad.dispose(); this.material.dispose(); }
}

// WebGL's r186 UniformsGroup uploads scalar numbers as float bits. Modes
// 0/1/2 are exact floats; an int UBO would read the wrong selector.
const encodingMode = () => uniform(0, 'float');

export function nightTint(c, amount) {
  const l = luma(c);
  const moonlight = mix(vec3(l), c, NIGHT_GRADE.keep).mul(vec3(...NIGHT_GRADE.tint)).mul(NIGHT_GRADE.gain);
  return mix(c, mix(moonlight, c, smoothstep(.32, .62, l)), amount);
}

export function tintPremultiplied(t, amount) {
  const c = t.a.greaterThan(0).select(t.rgb.div(max(t.a, 1e-8)), t.rgb);
  return vec4(nightTint(c, amount).mul(t.a), t.a);
}

// rays: the directions the lights' glow is gathered from, three reads each (0: no glow; night-grade.js, for a software renderer)
export function nightColourPass(rays = 8) {
  return new MapColourPass(({ tDiffuse, uAmount, uTexel, uOutput }) => {
    const t = tDiffuse.toVar(), c = t.a.greaterThan(0).select(t.rgb.div(max(t.a, 1e-8)), t.rgb);
    const night = nightTint(c, uAmount);
    const glow = vec3(0).toVar();
    const bright = (angle, radius) => {
      const offset = vec2(Math.cos(angle), Math.sin(angle)).mul(uTexel).mul(radius);
      const sample = tDiffuse.sample(inputUV().add(offset)).rgb.toVar();
      return sample.mul(smoothstep(.5, .95, luma(sample)));
    };
    // The composer can still need this pass for daytime output. Gate only
    // the halo taps, with a uniform condition so texture derivatives are valid.
    if (rays > 0) If(uAmount.notEqual(0), () => {
      for (let i = 0; i < rays; i++) {
        const a = i * .7854;
        glow.addAssign(bright(a, 2.5).mul(.5).add(bright(a + .3927, 6.5).mul(.32)).add(bright(a, 13).mul(.18)));
      }
      glow.mulAssign(uAmount.mul(.1));
    });
    return encodeMapColour(vec4(night.mul(t.a).add(glow), min(t.a.add(luma(glow)), 1)), uOutput);
  }, { uAmount: uniform(0), uTexel: uniform(new Vector2(1, 1)), uOutput: encodingMode() });
}

// Display-linear miniature grade shared by the direct tone curve and the film pass.
// Keep this order in step with MINI_GLSL, including the water and snow corrections.
function miniGrade(rgb) {
  const c = rgb.toVar();
  const chroma = () => {
    const hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
    return hi.sub(lo).div(max(hi, .0001));
  };
  const retention = smoothstep(...MINI.loud, chroma()).mul(MINI.quiet).oneMinus().mul(MINI.rich);
  c.assign(max(mix(vec3(luma(c)), c, retention), 0));
  c.assign(mix(c, c.mul(c).mul(vec3(3).sub(c.mul(2))), MINI.depth));
  const green = c.g.sub(max(c.r, c.b)).mul(5).saturate().toVar();
  const cyan = c.g.sub(c.r).mul(6).saturate().toVar();
  const blue = c.b.sub(max(c.r, c.g)).mul(5).saturate().mul(cyan);
  const shift = c.b.sub(c.g).mul(MINI.teal).mul(blue).toVar();
  // MINI is frozen: omit the leaf mask and luminance mix at zero strength.
  if (MINI.calm !== 0) {
    const leafy = c.g.sub(max(c.r, c.b)).mul(8).saturate();
    c.assign(mix(c, vec3(luma(c)), leafy.mul(MINI.calm)));
  }
  c.assign(vec3(c.r.add(green.mul(c.g.sub(c.r)).mul(MINI.olive)), c.g.add(shift), c.b.sub(shift)));
  const water = c.b.sub(c.r).mul(3).saturate().mul(c.b.sub(c.g.mul(.85)).mul(8).saturate()).mul(cyan);
  c.mulAssign(vec3(1).sub(vec3(1, .9, 1.1).mul(water).mul(MINI.deep)));
  const hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
  const white = smoothstep(.3, .6, lo).mul(smoothstep(.35, .7, chroma()).oneMinus());
  return mix(c, vec3(1, .985, .95).mul(hi), white.mul(MINI.snow));
}

function filmGrade(input, contrast, colour, split, mini) {
  const c = input.toVar();
  c.assign(mix(c, c.mul(c).mul(vec3(3).sub(c.mul(2))), contrast));
  const luminance = luma(c).toVar();
  c.assign(max(mix(vec3(luminance), c, colour), 0));
  const shade = mix(vec3(.97, .99, 1.05), vec3(...MINI.shade), mini);
  const lit = mix(vec3(1.03, 1, .95), vec3(...MINI.lit), mini);
  c.mulAssign(mix(vec3(1), mix(shade, lit, smoothstep(.04, .5, luminance)), split));
  return mix(c, miniGrade(c), mini);
}

export function makeLiteToneMapping(lens) {
  // Like LITE_FILM_GLSL, the direct curve is fixed when the map starts.
  const { agxExposure, contrast, colour, split } = lens;
  return Fn(([rgb, exposure]) => filmGrade(
    agxToneMapping(max(rgb, 0), exposure.mul(agxExposure / 1.08)), contrast, colour, split, 1
  ));
}

export function filmColourPass({ source, finish } = {}) {
  const defaults = { amount: 0, look: 0, expN: 1, expF: 1, sat: 1, vig: 0, grain: 0,
    time: 0, agx: 1, contrast: 0, colour: 1, split: 0, mini: 0 };
  const uniforms = Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, uniform(value)]));
  uniforms.outputEncoding = encodingMode();
  return new MapColourPass(u => {
    const t = (source ? source(u.tDiffuse, inputUV()) : u.tDiffuse).toVar();
    const c = max(t.rgb, 0).div(max(t.a, .0001)), l = luma(c);
    const exposed = max(mix(vec3(l), c, u.sat), 0);
    const tone = u.agx.greaterThan(.5).select(agxToneMapping(exposed, u.expF), acesFilmicToneMapping(exposed, u.expF));
    const film = filmGrade(tone, u.contrast, u.colour, u.split, u.mini).toVar();
    const vignette = u.vig.mul(u.look).toVar();
    If(vignette.notEqual(0), () => {
      const radius = inputUV().sub(.5).mul(vec2(1,.85)).length().mul(1.25);
      film.mulAssign(mix(1, smoothstep(.25,.95,radius).oneMinus(), vignette));
    });
    const noise = fract(sin(dot(screenCoordinate.xy.add(fract(u.time).mul(311)), vec2(12.9898,78.233))).mul(43758.5453));
    film.addAssign(noise.sub(.5).mul(u.grain).mul(u.look).mul(.16).mul(sqrt(l).add(.15)));
    // Full lens and lite miniature frames give the neutral curve zero weight.
    const mapped = max(film, 0).toVar();
    If(u.amount.notEqual(1), () => {
      mapped.assign(mix(neutralToneMapping(c, u.expN), mapped, u.amount));
    });
    const graded = vec4(mapped.mul(t.a), t.a).toVar();
    return encodeMapColour(finish ? finish(graded) : graded, u.outputEncoding);
  }, uniforms);
}
