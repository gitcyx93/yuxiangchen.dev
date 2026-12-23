// A point cloud drawn as instanced quads, so its diameter also works on WebGPU
// (native point primitives there are always one pixel). Each cloud owns its
// geometry; the same layout works with WebGLRenderer's WebGLNodesHandler.
// No scene or browser globals: the factories are also used by the GPU checks.
import * as THREE from 'three';
import { PointsNodeMaterial } from 'three/webgpu';
import { SNOW_LOOK, SNOW_SHADE_GREY } from './snow-cover.js';
import { WIND } from './season-blend.js';
import { Fn, attribute, reference, uniform, fract, cameraPosition, vec3, vec4, uv, sin, cos, exp, mix, min, clamp,
  smoothstep, step, modelViewMatrix, modelWorldMatrix, screenDPR, texture, workingToColorSpace } from 'three/tsl';

function cloud(positions, material, attributes = {}, dynamic = false) {
  if (!(positions instanceof Float32Array)) positions = new Float32Array(positions);
  if (positions.length % 3) throw new Error('Particle positions must contain complete xyz triples.');
  const count = positions.length / 3, geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0
  ], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  const position = new THREE.InstancedBufferAttribute(positions, 3);
  if (dynamic) position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('particlePosition', position);
  for (const [name, values] of Object.entries(attributes)) {
    if (values.length !== positions.length) throw new Error(`${name} must have one xyz triple per particle.`);
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(
      values instanceof Float32Array ? values : new Float32Array(values), 3));
  }
  geometry.instanceCount = count;
  material.positionNode = attribute('particlePosition', 'vec3');
  // A Sprite's .count is ignored by the legacy renderer. A mesh carrying
  // InstancedBufferGeometry submits all the quads on both renderers instead.
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

const ref = value => reference('value', 'float', value);
const premultiplied = {
  transparent: true, depthWrite: false, fog: false, toneMapped: false, alphaToCoverage: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  sizeAttenuation: false
};

// The snow and firework texture remains shared and externally owned. Position
// updates go to geometry.attributes.particlePosition; instanceCount limits the
// number drawn. color / opacity / size remain normal mutable material fields.
export function createDotParticles({ positions, map = null, color = 0xffffff, size = .5,
  blending = THREE.NormalBlending, haze = null } = {}) {
  const material = new PointsNodeMaterial({ map, color, size, sizeAttenuation: true,
    blending, transparent: true, depthWrite: false, alphaToCoverage: false });
  const tint = reference('color', 'color', material), alpha = reference('opacity', 'float', material);
  const texel = map ? texture(map, uv()) : vec4(1);
  material.fragmentNode = Fn(builder => {
    let rgba = vec4(tint, alpha).mul(texel);
    // WebGLNodesHandler's default output callback also converts offscreen
    // targets. The map's night composer needs linear input instead. Match the
    // old PointsMaterial order explicitly: tone -> output encoding -> haze.
    // WebGPURenderer performs output conversion on the composed image itself.
    const renderer = builder.renderer;
    if (renderer.isWebGLRenderer) {
      const target = renderer.getRenderTarget(), output = target === null || target.isXRRenderTarget === true;
      if (output && material.toneMapped) rgba = rgba.toneMapping(renderer.toneMapping);
      rgba = workingToColorSpace(rgba, output ? target?.texture.colorSpace || renderer.outputColorSpace : THREE.ColorManagement.workingColorSpace);
    }
    return rgba;
  })();
  if (haze) {
    // Every corner of a billboard measures haze at its particle's centre, as
    // the old point primitive did, not at the shared unit-quad coordinates.
    const centre = vec4(attribute('particlePosition', 'vec3'), 1);
    const world = modelWorldMatrix.mul(centre).xyz.toVarying();
    const depth = modelViewMatrix.mul(centre).z.negate().toVarying();
    material.setupFog = (builder, output) => builder.fogNode ? haze(output, world, depth) : output;
  }
  return cloud(positions, material, {}, true);
}

export function createSeaLightParticles({ positions, looks, colour = [1.3, 1.16, .86],
  uniforms = { uT: { value: 0 }, uOn: { value: 0 }, uScale: { value: 1 } } } = {}) {
  const material = new PointsNodeMaterial(premultiplied);
  material.uniforms = uniforms;
  const look = attribute('particleLook', 'vec3'), position = attribute('particlePosition', 'vec3');
  const depth = modelViewMatrix.mul(vec4(position, 1)).z.negate();
  // PointsNodeMaterial applies screenDPR itself. uScale is the legacy physical
  // pixel ratio, so divide once here rather than doubling it on retina screens.
  material.sizeNode = clamp(look.x.mul(170).div(depth), 3.2, 12).mul(ref(uniforms.uScale)).div(screenDPR);
  const flicker = sin(ref(uniforms.uT).mul(look.z).mul(2).add(look.y)).mul(.2).add(.8).toVarying();
  const radius = uv().sub(.5).length().mul(2);
  const core = smoothstep(.18, .4, radius).oneMinus();
  const halo = smoothstep(.2, 1, radius).oneMinus().mul(.35);
  const intensity = min(core.add(halo).mul(flicker).mul(ref(uniforms.uOn)), 1);
  material.fragmentNode = vec4(vec3(...colour).mul(intensity), intensity);
  return cloud(positions, material, { particleLook: looks });
}

export function createStarParticles({ positions, colors, looks,
  uniforms = { uT: { value: 0 }, uOpacity: { value: 0 }, uScale: { value: 1 } } } = {}) {
  const material = new PointsNodeMaterial(premultiplied);
  material.uniforms = uniforms;
  const look = attribute('particleLook', 'vec3'), colour = attribute('particleColour', 'vec3');
  const twinkle = sin(ref(uniforms.uT).mul(look.z).add(look.y)).mul(.5).add(.5);
  const isBig = step(8, look.x).toVarying();
  const strength = mix(twinkle.mul(.45).add(.55), twinkle.mul(.2).add(.8), isBig).toVarying();
  material.sizeNode = look.x.mul(ref(uniforms.uScale)).mul(twinkle.mul(.15).add(.85)).div(screenDPR);
  const radius = uv().sub(.5).length().mul(2);
  const small = smoothstep(.2, 1, radius).oneMinus();
  const big = smoothstep(.14, .32, radius).oneMinus()
    .add(exp(radius.mul(-3.4)).mul(.3).mul(smoothstep(.7, 1, radius).oneMinus()));
  const intensity = mix(small, min(big, 1), isBig).mul(strength).mul(ref(uniforms.uOpacity));
  material.fragmentNode = vec4(colour.mul(intensity), intensity.mul(.9));
  return cloud(positions, material, { particleColour: colors, particleLook: looks });
}

export function townParticles(positions,random,uniforms,fireflies=false) {
  const m=new PointsNodeMaterial({transparent:true,depthWrite:false,fog:false,toneMapped:false,sizeAttenuation:false,
    blending:fireflies?THREE.AdditiveBlending:THREE.NormalBlending});
  const mesh=cloud(positions,m), p=attribute('particlePosition','vec3'), r=attribute('particleRandom','float');
  mesh.geometry.setAttribute('particleRandom',new THREE.InstancedBufferAttribute(random,1));
  m.uniforms=uniforms;
  const t=ref(uniforms.uTime),a=ref(uniforms.uAlpha),j=r.mul(.8).add(.6);
  const shifted=fireflies?p.add(vec3(sin(t.mul(.5).add(r.mul(30))).mul(1.4),sin(t.mul(.8).add(r.mul(50))).mul(.6),cos(t.mul(.4).add(r.mul(20))).mul(1.4))):
    vec3(p.x.add(sin(t.mul(r.add(.6)).add(r.mul(40))).mul(r.add(1.2))),
      p.y.sub(t.mul(ref(uniforms.uSpeed)).mul(j)).mod(34).sub(2),
      p.z.add(cos(t.mul(r.mul(.7).add(.5)).add(r.mul(17))).mul(r.add(1.2))));
  m.positionNode=shifted;
  const depth=modelViewMatrix.mul(vec4(shifted,1)).z.negate();
  m.sizeNode=(fireflies?ref(uniforms.uScale).mul(.2):ref(uniforms.uSize).mul(j).mul(ref(uniforms.uScale))).div(depth).div(screenDPR);
  const radius=uv().sub(.5).length(), radial=smoothstep(fireflies?.1:.25,.5,radius).oneMinus();
  const brightness=fireflies?sin(t.mul(r.mul(2).add(1.5)).add(r.mul(90))).mul(.5).add(.5):r.mul(.4).add(.8);
  const tint=fireflies?vec3(5,4.75,1.75):reference('value','color',uniforms.uCol).mul(ref(uniforms.uLight)).mul(brightness);
  m.fragmentNode=Fn(()=>{radius.greaterThan(.5).discard();return vec4(tint,a.mul(radial).mul(fireflies?brightness:1));})();
  return mesh;
}

// SKETCH (winter redo, the falling snow; ?snowlook=0 keeps the old dots, seasons.js). Tiny Glade's snow, scaled to the
// map: every flake's place worked out from its number and the clock, nothing kept from the frame before
// (niigata-art-lab-seasons study-life/rules.json 「雪片循环」, 读):
//   P = boxMin + B * fract((seed + T * v - boxMin) / B), v = 2q (along, down), q = mix(.3, 1.2, U)
// in a cube B on a side that follows the camera, ahead of it. The game's cube is 100 m, flakes fall .6–2.4 m/s and are
// .16 m across, and none is drawn within 15 m of the eye (「雪片尺寸与剔除」, 读); here B follows the camera's distance
// and the rest keeps those shares of B. Ours (编): the drift runs with the map's winter wind (north-west), not the game's
// -X; the cube's side steps by powers of two so a zoom does not reshuffle every flake each frame; flakes fade in and out
// at the cube's faces instead of popping. seeds: xyz in [0,1); looks: x = q.
// 12-10 second pass (主会话: up close the plain white discs read as polka dots), ours (编): a flake .12% of the cube, not
// the game's .16%; none nearer than 30–38% of the cube (the game's 15% left a few big ones right before the lens); each
// lit like a little ball, a darker side away from the light: with SNOW_LOOK.cool (?snowcool=1) the snow's cool blue-grey
// (snow-cover.js SNOW_LOOK.shade), else (default; 主会话 12-10: cool colour belongs to the light) a neutral grey as bright
// (SNOW_SHADE_GREY), as the ground's snow does;
// and the day's light on the whole (u.light: water-light.js uDayLight, so they dim at night like the water).
export function createSnowfall({ seeds, looks, haze = null } = {}) {
  const u = { boxMin: uniform(new THREE.Vector3()), box: uniform(64), t: uniform(0), opacity: uniform(1), tanHalf: uniform(.287),
    wind: uniform(WIND.direction.value), colour: uniform(new THREE.Color(.92, .92, .92)),
    shade: uniform(SNOW_LOOK.cool ? new THREE.Color(...SNOW_LOOK.shade) : new THREE.Color(SNOW_SHADE_GREY, SNOW_SHADE_GREY, SNOW_SHADE_GREY)), light: uniform(new THREE.Color(1, 1, 1)) };
  const material = new PointsNodeMaterial({ transparent: true, depthWrite: false, alphaToCoverage: false, sizeAttenuation: true });
  const seed = attribute('particlePosition', 'vec3'), look = attribute('particleLook', 'vec3');
  const fall = look.x.mul(2 / 100).mul(u.t);                                     // in cubes: the game's 2q m/s in a 100 m cube
  const blow = u.wind.normalize();                                                // the map's wind (season-blend.js), as a unit vector
  const moved = seed.add(vec3(blow.x.mul(fall), fall.negate(), blow.y.mul(fall)));
  const f = fract(moved.sub(u.boxMin.div(u.box))).toVar();
  const P = u.boxMin.add(f.mul(u.box));
  material.sizeNode = u.box.mul(.0012).div(u.tanHalf);                            // (the game: .16 m of a 100 m cube) as world size
  const edge = smoothstep(0, .06, f).mul(smoothstep(0, .06, f.oneMinus()));
  const near = smoothstep(.3, .38, cameraPosition.sub(P).length().div(u.box)); // (the game: none within 15 m of 100)
  const fade = edge.x.mul(edge.y).mul(edge.z).mul(near).toVarying();
  material.fragmentNode = Fn(() => {
    const q = uv().sub(.5).mul(2), r = q.length();
    r.greaterThan(1).discard();
    const ball = vec3(q, r.mul(r).oneMinus().max(0).sqrt());                       // the face of a little ball
    const lit = smoothstep(-.3, .7, ball.dot(vec3(-.35, .55, .76)));               // lit from above (on screen)
    const tone = mix(u.colour.mul(u.shade), u.colour, lit).mul(u.light);
    return vec4(tone, smoothstep(.76, 1, r).oneMinus().mul(fade).mul(u.opacity));
  })();
  if (haze) {
    const world = P.toVarying(), depth = modelViewMatrix.mul(vec4(P, 1)).z.negate().toVarying();
    material.setupFog = (builder, output) => builder.fogNode ? haze(output, world, depth) : output;
  }
  const mesh = cloud(seeds, material, { particleLook: looks });
  material.positionNode = P; // (after cloud(), which sets the plain one)
  return { mesh, u };
}
