// The sky's existing algorithms expressed in TSL. These materials work with both
// WebGPURenderer and WebGLRenderer + WebGLNodesHandler; no scene singleton is imported.
import { MeshBasicNodeMaterial, BackSide, CustomBlending, OneFactor, OneMinusSrcAlphaFactor } from 'three/webgpu';
import { Fn, If, Loop, float, vec2, vec3, vec4, positionLocal, reference, normalize, dot, cross,
  exp, max, min, pow, acos, clamp, fwidth, smoothstep, mix, length, step, sqrt, distance,
  fract, floor } from 'three/tsl';

// Keep daytime.js's { value } objects, including replacement values, live without
// copying uniforms or rebuilding the graph when the hour/season changes.
function bindings(uniforms) {
  return Object.fromEntries(Object.entries(uniforms).map(([name, object]) => {
    const v = object.value, type = v?.isColor ? 'color' : v?.isVector3 ? 'vec3' : v?.isVector2 ? 'vec2' : 'float';
    return [name, reference('value', type, object)];
  }));
}

function skyMaterial(fragmentNode) {
  return new MeshBasicNodeMaterial({
    fragmentNode, side: BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    // The fragment already computes the same premultiplied glow as the GLSL sky.
    // Do not premultiply it a second time in NodeMaterial.setupOutput().
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  });
}

export function createSkyDomeNodeMaterial(uniforms) {
  const u = bindings(uniforms);
  const fragmentNode = Fn(() => {
    const d = normalize(positionLocal), c = vec3(0).toVar(), a = float(0).toVar();
    // the sky itself (12-16, redo-sky), when a view shows it (daytime.js: uSky 1, else 0 and the shell is the sun and
    // the moon alone): the far air's colour at the horizon, so the hazed land and sea run into it with no edge, turning
    // to the sky's blue within a few degrees and staying there (study-look: level with the eye the sky is already
    // almost all the upper colour). uSkyTop is the light the picture pass turns into the season's sky (film-look.js).
    // Opaque: what is behind it (the page) is never seen through.
    If(u.uSky.greaterThan(0), () => {
      const up = exp(max(d.y, 0).negate().div(.075)).oneMinus();
      const toSun = max(dot(d, u.uSunDir), 0);
      // the sky a little brighter toward the sun, low down (the study's sun-side sky light)
      const sky = mix(u.uSkyHorizon, u.uSkyTop, up).mul(pow(toSun, 4).mul(up.oneMinus().mul(.5).add(.5)).mul(.18).add(1));
      c.assign(sky.mul(u.uSky)); a.assign(u.uSky);
    });

    const toward = dot(normalize(d.xz.add(vec2(1e-5))), u.uHorizonDir).mul(.5).add(.5);
    const low = exp(max(d.y, 0).negate().div(.075));
    const horizon = u.uHorizon.mul(low).mul(toward.mul(.25).add(pow(toward, 6).mul(.75)));
    c.addAssign(horizon); a.addAssign(max(horizon.r, max(horizon.g, horizon.b)).mul(.8));

    const sa = acos(clamp(dot(d, u.uSunDir), -1, 1)), sw = fwidth(sa).add(1e-5);
    const glow = exp(sa.negate().div(u.uSunSize.mul(1.5))).mul(.5)
      .add(exp(sa.negate().div(u.uSunSize.mul(6))).mul(.2));
    const disc = smoothstep(u.uSunSize.sub(sw), u.uSunSize.add(sw), sa).oneMinus();
    const face = mix(u.uSunColour, min(u.uSunColour.mul(1.12).add(.08), vec3(1)),
      smoothstep(0, u.uSunSize, sa).oneMinus());
    c.assign(mix(c.add(u.uSunGlow.mul(glow).mul(u.uSun)), face, disc.mul(u.uSun)));
    a.assign(mix(min(a.add(glow.mul(u.uSun).mul(.85)), 1), 1, disc.mul(u.uSun)));

    const right = normalize(cross(vec3(0, 1, 0), u.uMoonDir)), up = cross(u.uMoonDir, right);
    const p = vec2(dot(d, right), dot(d, up)).div(u.uMoonSize);
    const r = length(p), mw = fwidth(r).add(1e-5), ahead = step(0, dot(d, u.uMoonDir));
    const ma = acos(clamp(dot(d, u.uMoonDir), -1, 1));
    const halo = u.uMoonHalo.mul(exp(ma.negate().div(u.uMoonSize.mul(2.2))).mul(.3)
      .add(exp(ma.negate().div(u.uMoonSize.mul(7))).mul(.12)));
    c.addAssign(vec3(.78, .85, 1).mul(halo)); a.assign(min(a.add(halo.mul(.8)), 1));
    const ball = smoothstep(mw.oneMinus(), mw.add(1), r).oneMinus().mul(ahead).mul(u.uMoon);
    If(ball.greaterThan(0), () => {
      const n = p.x.mul(right).add(p.y.mul(up)).sub(sqrt(max(r.mul(r).oneMinus(), 0)).mul(u.uMoonDir));
      const lit = smoothstep(-.03, .05, dot(n, u.uMoonLight));
      const seas = max(
        max(smoothstep(.24, .32, distance(p, vec2(-.33, .33))).oneMinus(),
          smoothstep(.15, .22, distance(p, vec2(.4, .07))).oneMinus()),
        max(smoothstep(.18, .25, distance(p, vec2(-.13, -.4))).oneMinus(),
          smoothstep(.08, .14, distance(p, vec2(.27, .6))).oneMinus()));
      const bright = mix(vec3(.97, .95, .88), vec3(.84, .83, .79), seas)
        .mul(sqrt(max(r.mul(r).oneMinus(), 0)).mul(.1).add(.9));
      const dark = mix(vec3(.2, .25, .42), vec3(.16, .2, .36), seas);
      const ka = mix(u.uEarthshine, 1, lit).mul(ball);
      c.assign(mix(c, mix(dark, bright, lit), ka)); a.assign(mix(a, 1, ka));
    });
    return vec4(c, clamp(a, 0, 1));
  })();
  return skyMaterial(fragmentNode);
}

const skyHash = Fn(([p]) => {
  const q = fract(vec3(p.xyx).mul(vec3(.1031, .1030, .0973))).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
}).setLayout({ name: 'niigataSkyHash', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
const skyNoise = Fn(([p]) => {
  const i = floor(p), f = fract(p).toVar();
  f.assign(f.mul(f).mul(float(3).sub(f.mul(2))));
  return mix(mix(skyHash(i), skyHash(i.add(vec2(1, 0))), f.x),
    mix(skyHash(i.add(vec2(0, 1))), skyHash(i.add(vec2(1, 1))), f.x), f.y);
}).setLayout({ name: 'niigataSkyNoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
const skyFbm = Fn(([p0]) => {
  const p = p0.toVar(), a = float(0).toVar(), w = float(.5).toVar();
  // Reusable typed functions keep these two five-octave evaluations compact.
  Loop(5, () => {
    a.addAssign(skyNoise(p).mul(w)); p.assign(p.mul(2.03).add(3.1)); w.mulAssign(.5);
  });
  return a;
}).setLayout({ name: 'niigataSkyFbm', type: 'float', inputs: [{ name: 'p0', type: 'vec2' }] });

export function createSkyBackdropNodeMaterial(uniforms) {
  const u = bindings(uniforms);
  const fragmentNode = Fn(() => {
    const d = normalize(positionLocal), h = d.y;
    const c = mix(u.uHorizon, u.uTop, pow(smoothstep(-.01, .55, h), .75)).toVar();
    const s = max(dot(d, u.uSunDir), 0);
    c.addAssign(u.uSunGlow.mul(pow(s, 5).mul(.07)).mul(smoothstep(0, .5, h).oneMinus()));
    If(h.greaterThan(0).and(u.uClouds.greaterThan(0)), () => {
      const uv = d.xz.div(h.add(.12)).mul(1.4);
      const n = skyFbm(uv.add(vec2(4.1, 1.7)));
      const m = smoothstep(.52, .8, n).mul(smoothstep(.02, .16, h))
        .mul(smoothstep(.5, .9, h).oneMinus());
      const lit = clamp(skyFbm(uv.add(normalize(u.uSunDir.xz.add(1e-4)).mul(.08)).add(vec2(4.1, 1.7)))
        .sub(n).mul(-6).add(.6).add(s.mul(.3)), 0, 1);
      const cloud = mix(mix(u.uHorizon, u.uTop, .3).mul(.94),
        mix(u.uHorizon, vec3(1), .6).mul(mix(vec3(1), u.uSunGlow, .15)).mul(1.04), lit);
      c.assign(mix(c, cloud, m.mul(.8).mul(u.uClouds)));
    });
    return vec4(c.mul(u.uAmount), u.uAmount);
  })();
  return skyMaterial(fragmentNode);
}
