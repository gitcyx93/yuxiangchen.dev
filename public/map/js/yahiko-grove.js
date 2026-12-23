// New map-scale implementation. No game mesh, image, shader, or recorded game parameters are loaded here.
// Stand centres, colour and light survive a change of view. Only branch geometry gets cheaper.
import { canopySamples } from './assets/parts/canopy-samples.js';
import { SHRINE } from './yahiko.js';
import { rng } from './assets/core/context.js';
import { heightAtXZ } from './relief.js';
import { QUALITY_BUILD } from './quality.js';
import { waterNear } from './water-map.js';
import { treeGround, takeRoadsideTrees, yardSlot } from './tree-ground.js';
import { visitSightTrees } from './near-trees.js';
import { forestRoadClear } from './forest-road.js';
import { orderCrownPrefix } from './grove-order.js';
import { shoreAt } from './shore.js';
import { onLand, nearRiver } from './world.js';
import { luAt, LU } from './lu100.js';
import { snowCover, snowCoverAt, SNOW_SPACE, SNOW_PARTIAL } from './snow-cover.js';
import * as T from 'three';
import { IndirectStorageBufferAttribute, MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraWorldMatrix,
  positionGeometry,
  vec2,
  vec3,
  uv,
  varying,
  texture,
  uniform,
  normalize,
  smoothstep,
  dot,
  mix,
  max,
  sin,
  float,
  pow,
  atan,
  fract,
  fwidth,
  Fn,
  If,
} from 'three/tsl';
import { seasonWeights, WIND, SNOW_LIES, BLOOM } from './season-blend.js';
import { PARCELS } from './fields.js';
import { DAY_UNIFORMS } from './daytime.js';
import { cloudSunlightAt } from './cloud-shade-node.js';
import { sun, camera, controls, scene, renderer, SURF, P, lonOf, latOf } from './scene.js';
const inputs = [],
  batches = [], live = [],
  B = 1.36;
let data, cluster, sheet;
const sunVec = uniform(new T.Vector3(-0.7, 0.55, -0.3)),
  clock = uniform(0),
  cherry = uniform(0),
  fall = uniform(0),
  snow = uniform(0),
  winter = uniform(0), spring = uniform(0), crownShare = uniform(1),
  gustScale = uniform(0),
  light = uniform(new T.Vector3(1, 1, 1)),
  daylight = uniform(new T.Color(1, 1, 1));
const HORIZON = 31,
  SHARE = 0.46;
// Winter where no snow lies (the old forest's snowless winter, snow-cover.js
// WINTER_TREE / forest-nodes.js TREE_BARE): the share of [evergreen, broadleaf]
// crowns kept, and a leafless broadleaf's fan of twigs. `fork`: where on the
// trunk the twigs start (crown units), `spokes` around the round, each `width`
// of a turn; `colour` linear grey-brown twigs; `shade` the bare tree's shadow
// radius² on its card (was .144/.207, a full disc). By eye against the main line.
const BARE_KEEP = [0.5, 0.42],
  TWIG = { fork: 0.3, spokes: 13, width: 0.12, colour: [0.2, 0.172, 0.145], shade: 0.03 },
  // An evergreen on snowless land: a deep green, not the blue-green it takes under snow.
  NEEDLE = [0.026, 0.056, 0.03];
export const groveStats = {
  shoreRejected: 0,
  roadRejected: 0,
  houseRejected: 0,
  laneRejected: 0,
  roadside: 0,
  garden:0, reseated:0, windbreak:0,
  coastPines: 0,
  sources: 0,
  trees: 0,
  excluded: 0,
  fieldConflicts: 0,
  templates: 8,
  method: '枝端聚簇',
  near: 0,
  middle: 0,
  far: 0,
};
const hash = (x) => x - Math.floor(x),
  sat = (x) => Math.min(1, Math.max(0, x));
const info = groveStats;
function pic(a, n) {
  const t = new T.DataTexture(a, n, n, T.RGBAFormat);
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
// Per tree: world foot and scale, linear albedo and lot, orientation/width/season. Per spray: centre, outward normal and wing.
function material(flat, horizon = false) {
  const m = new MeshBasicNodeMaterial({ side: T.DoubleSide, alphaToCoverage: QUALITY_BUILD.aaSamples>1, transparent: false, fog: true });
  const foot = attribute('rootH', 'vec4'),
    tone = attribute('treeDye', 'vec4'),
    spin = attribute('turnGap', 'vec4'),
    wing = attribute('lobe', 'vec4'),
    actual = attribute('shellN', 'vec3');
  // WebGPU allows sixteen varyings: share one for the tint and its lot, and one
  // for the species and the snow lying at the root.
  // Flat crowns share two outlines, not eight. Pack the atlas cell above
  // the season flag (-1/0/1) to stay within the eight vertex-buffer slots.
  const packed = flat && !horizon && QUALITY_BUILD.aaSamples <= 1;
  const tile = packed ? spin.w.add(1).mul(.25).floor() : null;
  const toneV = varying(tone),
    kindSnow = varying(vec2(packed ? spin.w.sub(tile.mul(4)) : spin.w, snowCover(foot.xyz)));
  const x = cameraWorldMatrix.element(0).xyz,
    y = cameraWorldMatrix.element(1).xyz,
    v = cameraWorldMatrix.element(2).xyz;
  const rotate = (p) => vec3(p.x.mul(spin.x).sub(p.z.mul(spin.y)), p.y, p.x.mul(spin.y).add(p.z.mul(spin.x)));
  const gust = sin(foot.x.mul(5.2).add(foot.z.mul(3.7)).add(clock.mul(1.4)))
    .mul(0.007)
    .add(sin(clock.add(tone.w.mul(6.28))).mul(0.003));
  const base = rotate(positionGeometry.mul(vec3(spin.z, 1, spin.z)));
  // 0..1: open the first 92 clusters. 1..2: part them to reveal the 123 finer tips.
  // The far batch has no opening animation. Reuse that vertex-buffer slot
  // for its slope normal and lot; WebGPU guarantees only eight slots.
  const ridge = horizon ? attribute('ridgeLot', 'vec4') : null;
  const stage = horizon ? ridge.w : attribute('openingStage', 'float');
  const openingStage = horizon ? float(0) : stage;
  const eyeDepth = dot(cameraWorldMatrix.element(3).xyz.sub(foot.xyz), v);
  // Shear each distant silhouette along its own growing direction. Keep the trunk fixed.
  const lean = smoothstep(5, 19, eyeDepth).mul(spin.y).mul(0.24);
  let off, N, thick, ink, branch, depth, sunspot;
  if (flat) {
    const origin = packed ? vec2(fract(tile.mul(.25)), tile.mul(.25).floor().mul(.25)) : max(wing.zw, vec2(0));
    const at = varying(origin.add(vec2(0, v.y.greaterThan(tone.w.mul(0.11).add(0.741)).select(0.5, 0)))),
      shape = texture(sheet, uv().mul(0.247).add(0.0015).add(at));
    const stretch = wing.x.mul(spin.z).mul(wing.y.mul(lean).add(1));
    off = x
      .mul(stretch.add(wing.y.mul(lean)))
      .add(y.mul(wing.y))
      .mul(openingStage.oneMinus());
    const straight = shape.rgb.div(max(shape.a, 0.05)),
      nx = straight.r.mul(2).sub(1),
      ny = straight.g.mul(2).sub(1),
      nz = max(float(0.035), float(1).sub(nx.mul(nx)).sub(ny.mul(ny))).sqrt();
    branch = varying(wing.w).lessThan(0).select(1, 0);
    N = normalize(mix(x.mul(nx).add(y.mul(ny)).add(v.mul(nz)), varying(rotate(actual)), branch));
    thick = straight.b;
    ink = mix(smoothstep(0.21, 0.7, shape.a), float(1), branch);
    depth = straight.b.mul(0.75).add(uv().y.mul(0.28));
    sunspot = uv().y;
  } else {
    const face = rotate(actual),
      a = dot(face, v),
      scale = smoothstep(-0.4, 0.2, a).mul(0.42).add(0.58),
      split = openingStage.sub(1).clamp(),
      size = wing.w
        .lessThan(0)
        .select(1, scale.mul(wing.w.greaterThan(1.5).select(split, mix(1, 0.72, split))).mul(openingStage.clamp()));
    off = x.mul(wing.x).add(y.mul(wing.y)).mul(size);
    const sample = texture(cluster, uv()),
      norm = varying(face),
      cursor = uv().sub(0.5);
    branch = varying(wing.w).lessThan(0).select(1, 0);
    N = normalize(norm.add(x.mul(cursor.x.mul(0.58))).add(y.mul(cursor.y.mul(0.58))));
    thick = sample.g.mul(0.56).add(0.22);
    ink = mix(sample.r, float(1), branch);
    depth = varying(wing.z);
    sunspot = varying(positionGeometry.y);
  }
  const bend = vec3(gust, 0, gust.mul(0.5)).mul(base.y.mul(base.y)).mul(gustScale);
  // A leafless broadleaf on snowless land (as the old forest drew it, snow-cover.js
  // WINTER_TREE.branch): of its crown only twigs fanning out from the fork stay.
  // The fan is measured on screen from the fork, so every tier draws the same tree.
  const fork = base.add(off).sub(vec3(0, TWIG.fork, 0)),
    fan = varying(vec2(dot(fork, x), dot(fork, y))),
    // How far the fan turns across a pixel, from the derivatives of its varying:
    // derivatives must be taken outside the per-fragment branch below.
    twigs = (blur) => {
      const turn = atan(fan.x, fan.y).mul(TWIG.spokes / 6.2832).add(toneV.w.mul(7.3));
      return smoothstep(max(float(TWIG.width), blur), 0, fract(turn).sub(0.5).abs());
    };
  let size = foot.w;
  if (horizon) {
    // In the distance one wider canopy takes the place of neighbouring smaller ones.
    // Depth is measured from the eye, so the far side of a long slope is not cut at once.
    const span = smoothstep(HORIZON, 76, eyeDepth);
    const alpine = smoothstep(.95,1.8,foot.y);
    // Winter keeps the far crowns of snowless land (the same shares as the near
    // batches below). On snow they still leave, so the white ridges stay clean.
    const kept = mix(float(BARE_KEEP[0]), float(BARE_KEEP[1]), spin.w.greaterThan(-0.5).select(1, 0)).mul(snowCover(foot.xyz).oneMinus());
    const retain = crownShare.mul(spring.mul(alpine).oneMinus()).mul(winter.mul(kept.oneMinus()).oneMinus());
    const share = mix(SHARE,.11,span).mul(retain);
    const shown = share.sub(stage).div(.065).clamp().mul(eyeDepth.greaterThanEqual(HORIZON).select(1,0));
    size = size.mul(shown).mul(retain.mul(.54).add(.46));
  }
  m.positionNode = foot.xyz.add(base.add(off).add(bend).mul(size));
  // Shadow silhouette is independent of the coloured, camera-opened spray.
  const circle = uv().sub(0.5),
    d2 = dot(circle, circle);
  m.castShadowPositionNode = foot.xyz.add(
    base
      .add(off.mul(flat ? 0.83 : 0.69))
      .add(bend)
      .mul(foot.w),
  );
  const leafless = kindSnow.x.greaterThan(-0.5).select(1, 0).mul(winter).mul(kindSnow.y.oneMinus());
  m.maskShadowNode = branch.greaterThan(0.5).or(d2.lessThan(mix(flat ? 0.144 : 0.207, TWIG.shade, leafless)));
  // The scientific comparisons in study-vegetation distinguish the actual pore from a screen-space handoff.
  // Tiny edge samples never write; canopy interior retains its own shadow colour rather than alternating screens.
  const dye = toneV.xyz,
    V = max(dot(N, v), 0),
    ndl = dot(N, sunVec),
    wrap = smoothstep(-0.2, 1, ndl).mul(0.64).add(0.16);
  const rim = pow(V.oneMinus(), 4).mul(0.5).add(0.2),
    back = max(float(0), dot(v, sunVec).mul(-0.75));
  const opening = smoothstep(0.31, 0.95, depth),
    inner = mix(0.62, 1.1, opening),
    sky = dot(N, vec3(0, 1, 0))
      .mul(0.2)
      .add(0.83);
  // The clouds' drifting shade takes its share of the sunbeam (cloud-shade.js), not of the sky's light: the crowns take no
  // shadow map, and without it the shade darkened only the ground between them, a dirty speckle (12-17). Read at the
  // tree's root (rootH, already carried to the fragment for the altitude below: no new varying, where they are scarce),
  // so a crown is shaded whole. WebGPU only (WGSL).
  const cloudSun = Fn(([], builder) => builder.renderer.backend?.isWebGPUBackend ? cloudSunlightAt(foot.xz) : float(1))();
  const beam = wrap.mul(light).mul(vec3(1.43, 1.22, 0.88)).mul(cloudSun),
    lit = vec3(0.33, 0.46, 0.66).mul(sky).add(beam);
  const edge = vec3(1, 0.87, 0.47).mul(rim).mul(thick.oneMinus()).mul(back.add(0.29)).mul(0.74);
  const tip = flat ? thick.mul(0.82).add(N.y.mul(0.19)) : thick;
  const species = kindSnow.x;
  const bloom = max(species, 0)
    .mul(cherry)
    .mul(smoothstep(0.24, 0.53, sunspot))
    .mul(smoothstep(0.24, 0.51, tip));
  const scattered = mix(vec3(0.83, 0.91, 0.9), vec3(1.13, 1.08, 0.99), smoothstep(0.18, 0.86, thick));
  const deciduous = species.greaterThan(-0.5).select(1, 0);
  // The front descends from the ridge, not a uniform orange filter.
  const altitude = foot.y.add(tone.w.sub(.5).mul(.38));
  const copper = mix(vec3(.37,.08,.024),vec3(.53,.253,.044),tone.w);
  const footColour = mix(vec3(.102,.176,.055),copper,smoothstep(.07,.86,altitude));
  const ridgeColour = mix(vec3(.32,.045,.032),vec3(.102,.038,.083),smoothstep(1.52,3.55,altitude));
  const colour = mix(dye,varying(mix(footColour,ridgeColour,smoothstep(.76,1.88,altitude))),fall.mul(deciduous));
  // Read the same inland/height snow line as the ground. A coastal grove must not
  // carry a full load of snow in early winter when the adjacent paddies are bare.
  const lies = kindSnow.y, open = lies.oneMinus();
  // Let the underside of an evergreen read through the snow. A deciduous
  // crown holds only small patches on its exposed upper branch tips.
  const load = smoothstep(0.39, 0.92, N.y.mul(0.58).add(thick.mul(0.43)))
    .mul(snow).mul(lies).mul(mix(.88,.68,deciduous));
  const dormant = mix(colour,mix(mix(vec3(.048,.091,.082),vec3(...NEEDLE),open),mix(vec3(.122,.087,.071),vec3(...TWIG.colour),open),deciduous),winter);
  const coated = mix(dormant, vec3(.57,.65,.7), load);
  const surface = mix(coated, vec3(0.754, 0.356, 0.406), bloom)
    .mul(lit.add(edge))
    .mul(inner)
    .mul(scattered);
  const air = smoothstep(8, 41, foot.xyz.distance(cameraWorldMatrix.element(3).xyz));
  const foliage = mix(
    mix(surface, vec3(0.076, 0.119, 0.132), ndl.mul(-0.28).add(0.09).clamp(0, 0.24)),
    vec3(0.123, 0.186, 0.164),
    air.mul(0.43),
  );
  const wood = vec3(0.124, 0.064, 0.029).mul(lit).mul(0.9);
  let toneLight = daylight;
  if (horizon) {
    // Preserve the lee side of the ridge under the smaller autumn crowns.
    const side = dot(ridge.xyz, sunVec).mul(0.51).add(0.71).clamp(0.53, 1.14);
    toneLight = daylight.mul(varying(mix(1, side, smoothstep(HORIZON, 49, eyeDepth))));
  }
  m.colorNode = mix(foliage, wood, branch).mul(toneLight);
  const thin = smoothstep(0.25, 0.75, thick).mul(0.43).add(0.47);
  // Only a winter broadleaf's crown pays for the fan; every other fragment skips it.
  const bareCrown = deciduous.mul(winter).mul(branch.oneMinus());
  m.opacityNode = Fn(() => {
    // Texture reads and derivatives stay in uniform control flow.
    const coverage = ink.toVar(), sparse = thin.mul(.59).toVar(), cut = float(1).toVar();
    const blur = fwidth(fan).length().div(max(fan.length(), 1e-4)).mul(TWIG.spokes / 6.2832 * 0.9).toVar();
    If(bareCrown.greaterThan(0), () => {
      const spoke = float(1).toVar();
      If(open.greaterThan(0), () => { spoke.assign(twigs(blur)); });
      cut.assign(mix(1, mix(sparse, spoke, open), bareCrown));
    });
    return coverage.mul(cut);
  })();
  m.alphaTest = 0.43;
  // Single-sample survivors are opaque. Leaving a fractional coverage in
  // the empty target would make the film divide edge colours by that alpha.
  if (m.alphaToCoverage) {
    m.blending = T.CustomBlending;
    m.blendSrc = T.OneFactor;
    m.blendDst = T.ZeroFactor;
    m.blendSrcAlpha = T.OneMinusDstAlphaFactor;
    m.blendDstAlpha = T.OneFactor;
  }
  return m;
}
const corners = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
function form(id, n, crownOnly) {
  const g = new T.InstancedBufferGeometry(),
    pos = [],
    offset = [],
    normal = [],
    st = [],
    index = [];
  const tree = data.forms[id],
    cedar = tree.type === 'sugi';
  function quad(positions, ns, shifts) {
    const ii = pos.length / 3;
    for (let j = 0; j < 4; j++) {
      pos.push(...positions[j]);
      normal.push(...ns[j]);
      offset.push(...shifts[j]);
      st.push((corners[j][0] + 1) / 2, (corners[j][1] + 1) / 2);
    }
    index.push(ii, ii + 1, ii + 2, ii, ii + 2, ii + 3);
  }
  if (!n) {
    quad(
      corners.map(() => [0, 0.57, 0]),
      corners.map(() => [0, 1, 0]),
      corners.map(([a, b]) => [a * (cedar ? 0.41 : 0.66), b * 0.62, (id % 4) * 0.25, (id >> 2) * 0.25]),
    );
  } else {
    for (const [i, [px, py, pz, nx, ny, nz, r, roll, open]] of tree.cards.slice(0, n).entries()) {
      const fine = i >= 92;
      const len = r * (cedar ? (fine ? 0.082 : 0.114) : fine ? 0.118 : 0.164),
        s = Math.sin(roll) * len,
        c = Math.cos(roll) * len;
      quad(
        corners.map(() => [px, py, pz]),
        corners.map(() => [nx, ny, nz]),
        corners.map(([a, b]) => [a * c - b * s, b * c + a * s, open, fine ? 2 : 1]),
      );
    }
  }
  const straight = n ? index.slice() : null;
  if (!crownOnly && (n || !cedar)) {
    let prior, start;
    // Coarse trunk ring from the growth generator, with actual root and fork coordinates.
    for (const [px, py, pz, tx, ty, tz, r, s] of n ? tree.stems : [[0, -0.04, 0, 0.025, 0.59, 0.01, 0.033, 0.011]]) {
      if (py > 0.4 && n < 150) continue;
      const sides = n > 150 ? 5 : 3;
      // Retain both ends of every root flare. The small form spans its
      // intermediate bends directly, never touching the trunk or leaf cards.
      const joins = prior && ty < py && px === prior[0] && py === prior[1] && pz === prior[2];
      if (joins) straight.length -= sides * 6;
      else start = pos.length / 3;
      prior = ty < py ? [tx, ty, tz] : null;
      for (let j = 0; j < sides; j++) {
        const a = (j * Math.PI * 2) / sides,
          b = ((j + 1) * Math.PI * 2) / sides;
        const A = [Math.sin(a), 0, Math.cos(a)],
          C = [Math.sin(b), 0, Math.cos(b)];
        const u = start + j * 4, v = pos.length / 3;
        if (straight) straight.push(u, u + 1, v + 2, u, v + 2, v + 3);
        quad(
          [
            [px + r * A[0], py, pz + r * A[2]],
            [px + r * C[0], py, pz + r * C[2]],
            [tx + s * C[0], ty, tz + s * C[2]],
            [tx + s * A[0], ty, tz + s * A[2]],
          ],
          [A, C, C, A],
          corners.map(() => [0, 0, 0.5, -1]),
        );
      }
    }
  }
  for (const [k, a, n] of [
    ['position', pos, 3],
    ['shellN', normal, 3],
    ['uv', st, 2],
    ['lobe', offset, 4],
  ])
    g.setAttribute(k, new T.Float32BufferAttribute(a, n));
  if (straight && straight.length < index.length && renderer.backend?.device?.features?.has('indirect-first-instance')) {
    g.setDrawRange(0, index.length);
    g.setIndex(index.concat(straight));
  } else g.setIndex(index);
  return g;
}
let materials;
function addBatch(type, level, fixedCount = 0) {
  // Distant stands cast one continuous shade in the survey texture. No visible
  // trunk remains between those crowns; do not submit its geometry or shadow.
  const remote = level >= 3;
  const count = [0, 92, 215, 0, 0][level];
  const pooled = !count && !fixedCount && QUALITY_BUILD.aaSamples <= 1;
  // Keyaki 7 originally followed the cedars. Keep it after them, including
  // where two opaque cards have exactly the same depth on a flat slope.
  const template = type === 7 ? 7 : data.forms[type].type === 'sugi' ? 4 : 0;
  if (pooled && type !== template) return batches[level * 8 + template];
  const capacity = [18000, 5500, 1000, 52000, fixedCount][level] * (pooled && !template ? 4 : pooled && template === 4 ? 3 : 1);
  const geo = form(type, count, remote);
  const attrs = ['rootH', 'treeDye', 'turnGap'].map((k) => {
    const buf = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    // r186 treats DynamicDrawUsage as dirty on every draw. After the shadow
    // pass consumed our dirty range it uploaded the entire pool for colour.
    // Versioned uploads update the live prefix exactly once, including on pans.
    buf.name = `grove:${type}:${level}:${k}`;
    geo.setAttribute(k, buf);
    return buf;
  });
  const channels = fixedCount ? 4 : 1;
  const stage = new T.InstancedBufferAttribute(new Float32Array(capacity * channels), channels);
  stage.name = `grove:${type}:${level}:stage`;
  geo.setAttribute(fixedCount ? 'ridgeLot' : 'openingStage', stage);
  attrs.push(stage);
  geo.instanceCount = 0;
  geo.boundingSphere = new T.Sphere(new T.Vector3(), 200);
  const m = new T.Mesh(geo, materials[fixedCount ? 2 : +!!count]);
  m.name = '林冠 · ' + data.forms[type].type + ' · ' + count;
  m.userData.layer = 'forest';
  m.userData.kind = 'tree';
  m.frustumCulled = false;
  m.castShadow = !remote;
  m.receiveShadow = false;
  m.visible = false;
  // Alpha-test writes solid colour and depth, never a translucent veil. Let
  // those leaves reject the hidden hillside before its full lighting pass.
  m.renderOrder = QUALITY_BUILD.aaSamples>1 ? 2 : -2;
  scene.add(m);
  const split = !fixedCount && renderer.backend?.device?.features?.has('indirect-first-instance');
  if (split) groveRanges(m);
  const batch = { geo, m, attrs, capacity, n: 0, data: attrs.map((a) => a.array), split, pooled, shadowForm: geo.drawRange.count < geo.index.count };
  if (!fixedCount) live.push(batch);
  return batch;
}
// Actual laid paddy boundaries. Preserve trees just outside each field.
let plotCells;
function inCrop(x, z) {
  if (!plotCells) {
    plotCells = new Map();
    for (const { q } of PARCELS) {
      let xs = q.map((p) => Math.floor(p[0] * 4)),
        zs = q.map((p) => Math.floor(p[1] * 4));
      for (let j = Math.min(...zs); j <= Math.max(...zs); j++)
        for (let i = Math.min(...xs); i <= Math.max(...xs); i++) {
          const k = i + j * 2048;
          if (!plotCells.has(k)) plotCells.set(k, []);
          plotCells.get(k).push(q);
        }
    }
  }
  const list = plotCells.get(Math.floor(x * 4) + Math.floor(z * 4) * 2048);
  if (!list) return false;
  for (const q of list) {
    let ok = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const a = q[i],
        b = q[j];
      if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) ok = !ok;
    }
    if (ok) return true;
  }
  return false;
}
// The baked forest has a broad clearance for the old, oversize emblem. Fill only its
// rear and western arcs, behind the nine temple trees.
function precinctTrees(sx, sz) {
  const trees = [],
    rand = rng(441);
  function place(x, z, h, kind) {
    const X = sx + x,
      Z = sz + z;
    if (inCrop(X, Z) || waterNear(X, Z, 0.026)) return;
    trees.push({
      x: X,
      z: Z,
      y: SURF + heightAtXZ(X, Z),
      size: h,
      kind,
      tone: rand(),
      band: 0.26,
      nrm: { y: 1 },
      yard: true,
      precinct: true,
    });
  }
  for (let j = -15; j <= 6; j++)
    for (let i = -13; i <= 5; i++) {
      const x = (i + rand.jit(0.47)) * 0.083,
        z = (j + rand.jit(0.47)) * 0.081;
      if ((x > -0.38 && z > -0.36) || (z > 0.34 && x > -0.58) || (x < -0.89 && z < -0.94) || (x > 0.21 && z < -0.77)) continue;
      const pine = rand() < 0.46;
      place(x, z, (pine ? 0.158 : 0.119) + rand() * 0.091, pine ? 0 : 1);
    }
  for (const [x, z] of [
    [-0.53, 0.42],
    [-0.5, 0.32],
    [-0.46, 0.18],
    [0.42, -0.23],
    [0.44, -0.08],
    [0.38, 0.04],
    [0.34, 0.15],
  ])
    place(x, z, 0.17 + rand() * 0.06, 0);
  // In plan a steep face is a thin strip. Space the understorey along the surface
  // instead: a rise of three plan steps needs three rows of crowns, not one.
  const shrub = rng(75341);
  for (let i = 0; i < 17; i++) {
    const x = -0.97 + i * 0.058;
    let lastY = heightAtXZ(sx + x, sz - 1.36),
      advance = shrub() * 0.062;
    for (let j = 1; j <= 115; j++) {
      const z = -1.36 + j * 0.012,
        y = heightAtXZ(sx + x, sz + z),
        rise = Math.abs(y - lastY);
      lastY = y;
      advance += Math.hypot(0.012, rise);
      if (advance < 0.071) continue;
      advance = shrub.jit(0.012);
      if (rise < 0.007 || y < 0.075 || (z > -0.34 && x > -0.37)) continue;
      const h = 0.095 + shrub() * 0.088;
      place(x + shrub.jit(0.021), z + shrub.jit(0.007), h, shrub() < 0.18 ? 0 : 1);
    }
  }
  // Restore the wooded shoulder south of the old symbol's clearing, not its
  // riverside road. The same ground reservation pass applies to these trees.
  const spur = rng(3811);
  for (let j = 0; j < 20; j++)
    for (let i = 0; i < 15; i++) {
      const x = -1.46 + (i + spur.jit(0.47)) * 0.073,
        z = 0.53 + (j + spur.jit(0.47)) * 0.076;
      const y = heightAtXZ(sx + x, sz + z);
      if (y < 0.087 + spur() * 0.046 || luAt(sx + x, sz + z) !== LU.FOREST) continue;
      place(x, z, 0.112 + spur() * 0.074, spur() < 0.27 ? 0 : 1);
    }
  // A broken cherry walk from the little station to the stairs. The opening at
  // the bend and the axis through the gate must stay clear, even with full blooms.
  for (const [x, z, h] of [
    [-0.37, 0.476, 0.121],
    [-0.289, 0.437, 0.137],
    [-0.194, 0.392, 0.108],
    [-0.138, 0.532, 0.113],
    [0.142, 0.468, 0.125],
    [0.255, 0.511, 0.112],
    [0.317, 0.479, 0.093],
    [0.537, 0.431, 0.119],
    [0.458, 0.197, 0.116],
    [0.535, 0.165, 0.094],
    [-0.437, 0.667, 0.128],
    [-0.543, 0.642, 0.105],
  ])
    place(x, z, h, 2);
  return trees;
}
// Shore distances are signed (+ out to sea). The apron extends .04 inland;
// keep an extra radius of room so a canopy does not overhang the beach.
function dryRoot(x, z, h, belt) {
  const lu = luAt(x, z);
  if (lu === LU.BEACH || lu === LU.WATER || !onLand(lonOf(x), latOf(z))) return false;
  const shore = shoreAt(x, z);
  if (shore && shore.d > -0.04 - Math.min(0.135, 0.023 + h * 0.38)) return false;
  if (shore && shore.d > -0.36 && !belt && lu !== LU.FOREST && !shore.pine) return false;
  return !waterNear(x, z, Math.max(0.012, h * 0.21));
}
// Enumerate final roots, independent of visibility, season, tree LOD and the camera.
export function visitGroveRoots(visit, visitLocal) {
  for (const cell of inputs) {
    const a = cell.rows;
    for (let i = 0; i < a.length; i += 16) visit(a[i], a[i + 2], a[i + 3], a[i + 14]);
  }
  if (visitLocal) {
    const a = local.rows;
    for (let i = 0; i < a.length; i += 16) visitLocal(a[i], a[i + 2], a[i + 3], a[i + 14]);
  }
}
let plantedPrecinct = false;
export function plant(tiles, packed, site, clearRoad, river, belt = false) {
  const [sx, sz] = P(...SHRINE);
  if (!materials) {
    data = canopySamples();
    cluster = pic(data.mask, 256);
    sheet = pic(data.atlas, 1024);
    materials = [material(true), material(false), material(true, true)];
    // These batches share one renderOrder and one map-centred bounding sphere.
    // Three breaks equal-depth ties by object id: create near sprays before
    // their far cards once, without moving any other group or sorting per frame.
    // Keep the original order for blended MSAA edges, and the original slots
    // for species selection, capacity spill and the overlapping opening proxy.
    const levels=QUALITY_BUILD.aaSamples>1 ? [0,1,2,3] : [2,1,0,3];
    for(const level of levels)for(let j=0;j<8;j++)batches[level*8+j]=addBatch(j,level);
  }
  if (!packed && !belt && !plantedPrecinct) {
    plantedPrecinct = true;
    tiles.set('precinct', precinctTrees(sx, sz));
    tiles.set('roadside', takeRoadsideTrees());
  }
  const grid = new Map(),occupied=new Map();
  // Keep the real house exclusion. When a plot calls for a tree under an
  // overhang, fit it alongside the wall, not on top of the roof or lane.
  function fitYard(t) {
    const key=(x,z)=>Math.floor(x*50)+Math.floor(z*50)*16384;
    const free=(x,z)=>{
      if(treeGround.conflict(x,z))return false;
      const lu=luAt(x,z);
      if(lu===LU.ROAD||lu===LU.RAIL||!clearRoad(x,z,.004)||inCrop(x,z))return false;
      if(!dryRoot(x,z,t.size,false)||river(x,z,Math.max(.006,t.size*.21))||site(x,z,.01))return false;
      const k=key(x,z);
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const p of occupied.get(k+i+j*16384)||[])
        if((x-p.x)**2+(z-p.z)**2<.011**2)return false;
      return true;
    };
    const pos=yardSlot(Math.fround(t.x),Math.fround(t.z),t.turn,free);
    if(!pos)return false;
    if(Math.hypot(t.x-pos[0],t.z-pos[1])>.001){
      info.reseated++;t.x=pos[0];t.z=pos[1];t.y=SURF+heightAtXZ(t.x,t.z)-t.size*.022;
    }
    const k=key(t.x,t.z);if(!occupied.has(k))occupied.set(k,[]);occupied.get(k).push(t);
    return true;
  }
  for (const list of tiles.values())
    for (const i of list) {
      if(!packed && i.turn!==undefined && !fitYard(i)){
        info.sources++;info.excluded++;info.houseRejected++;continue;
      }
      const a = packed,
        x = a ? a[i] : i.x,
        z = a ? a[i + 2] : i.z,
        y = a ? a[i + 1] : i.y,
        h = a ? a[i + 3] : i.size,
        kind = a ? a[i + 4] : i.kind,
        lot = a ? a[i + 5] : i.tone,
        low = a ? a[i + 10] : i.low || 0,
        band = a ? a[i + 6] : i.band,
        ny = a ? a[i + 8] : i.nrm.y,
        yard = !a && !!i.yard;
      const dx = x - sx,
        dz = z - sz;
      ++info.sources;
      // Use exactly the same precision as the GPU instance buffers for boundary tests.
      const rx = Math.fround(x),
        rz = Math.fround(z);
      if (!dryRoot(rx, rz, h, belt) || river(rx, rz, Math.max(0.006, h * 0.21))) {
        info.excluded++;
        info.shoreRejected++;
        continue;
      }
      if ((low > 0.1 || belt) && inCrop(x, z)) {
        info.excluded++;
        info.fieldConflicts++;
        continue;
      }
      const lu = luAt(rx, rz);
      if (lu === LU.ROAD || lu === LU.RAIL || !clearRoad(rx, rz, yard ? 0.004 : Math.max(0.005, h * 0.21))) {
        info.excluded++;
        info.roadRejected++;
        continue;
      }
      const blocked = treeGround.conflict(rx, rz);
      if (blocked) {
        info.excluded++;
        info[blocked + 'Rejected']++;
        continue;
      }
      if ((a || !i.precinct) && site(x, z, 0.01)) {
        info.excluded++;
        continue;
      }
      let tx = Math.floor(x / B),
        tz = Math.floor(z / B),
        key = tx + tz * 256,
        cell = grid.get(key);
      if (!cell) {
        cell = { x: (tx + 0.5) * B, z: (tz + 0.5) * B, max: -100, min: 100, rows: [], slopes: [] };
        grid.set(key, cell);
      }
      if(!a && i.turn!==undefined){info.garden++;if(i.windbreak)info.windbreak++;}
      if (belt) info.coastPines++;
      if (!a && i.planted) info.roadside++;
      const foot = belt || (Math.abs(dx) < 1.65 && dz > -4.45 && dz < 2.42) ? SURF + heightAtXZ(x, z) - h * 0.04 : y;
      cell.max = Math.max(cell.max, foot + h * 1.6);
      cell.min = Math.min(cell.min, foot);
      const seed = hash(lot * 59.79 + 3.251),
        choice = hash(lot * 47.53 + 0.121),
        turn = lot * 32.71,
        patch =
          0.5 + 0.24 * Math.sin(3.9 * x + 1.82 * z) + 0.16 * Math.cos(7.4 * z - 2.37 * x) + 0.08 * Math.sin(13.71 * x + 5.24 * z),
        pine = kind < 0.5 && lot < 4,
        blossom = yard ? kind === 2 || !!i.cherry : !pine && lot < 1.01 && hash(lot * 91.7) < 0.037,
        type = pine && !belt ? 4 + Math.floor(3 * choice) : blossom ? 3 : [0, 1, 2, 7][Math.floor(4 * choice)],
        shade = a ? sat((a[i + 7] * -0.66 + a[i + 8] * 0.64 + a[i + 9] * -0.35) * 0.82 + 0.18) : 0.72,
        q = sat(patch * 0.98 + seed * 0.24 - band * 0.36 - 0.08),
        gain = (0.93 + 0.16 * hash(11.1 * lot)) * (0.7 + 0.3 * ny) * (0.75 + shade * 0.44),
        R = pine ? 0.042 + 0.065 * q : 0.053 + 0.137 * q,
        G = pine ? 0.113 + 0.104 * q : 0.157 + 0.151 * q,
        Bc = pine ? 0.092 + 0.023 * q : 0.095 + 0.01 * (1 - q);
      const stand = !yard && lu === LU.FOREST;
      if (stand) cell.slopes.push(a ? a[i + 7] : i.nrm.x || 0, ny, a ? a[i + 9] : i.nrm.z || 0);
      cell.rows.push(
        x,
        foot,
        z,
        h,
        low,
        seed,
        type,
        Math.cos(turn),
        Math.sin(turn),
        (belt ? 1.02 : 0.87) + choice * 0.22,
        R * gain,
        G * gain,
        Bc * gain,
        pine ? -1 : +blossom,
        stand ? 2 : +yard,
        hash(lot * 22.16 + 0.188),
      );
    }
  for (const cell of grid.values()) {
    const h = (cell.max - cell.min) * 0.5;
    cell.sphere = new T.Sphere(new T.Vector3(cell.x, cell.min + h, cell.z), Math.sqrt(B * B * 0.5 + h * h) + 0.66);
    cell.rows = Float32Array.from(cell.rows);
    cell.slopes = Int8Array.from(cell.slopes, (n) => Math.round(Math.max(-1, Math.min(1, n)) * 127));
    cell.previous = new Uint8Array(cell.rows.length / 16);
    inputs.push(cell);
  }
  info.cells = inputs.length;
  // Only forest stands enter this buffer. Yard, shore and site trees arrive
  // later but never contribute. Prepare while the layout is already resident.
  if (!distant && !belt && inputs.length) distant = distantBatches();
}
// Keep the eight families in source order. A padded footprint stays resident
// through small pans; changing light or wind does not repack the county.
let distant;
const ridgeCells = [], ridgeView = new T.Frustum(), ridgeDepth = new T.Plane();
const ridgePad = .75;
const ridgeRoom = new Float64Array(ridgeView.planes.length);
let ridgeExtent = 0, ridgeShare = -1;
function distantBatches() {
  const sizes = new Uint32Array(8);
  for (const cell of inputs) {
    const a = cell.rows;
    let height = 0;
    for (let i = 0; i < a.length; i += 16) if (a[i + 14] === 2 && a[i + 15] < SHARE) {
      sizes[a[i + 6]]++;
      height = Math.max(height, a[i + 3]);
    }
    if (!height) continue;
    const radius = cell.sphere.radius + 3 * height;
    ridgeExtent = Math.max(ridgeExtent, cell.sphere.center.length() + radius);
    ridgeCells.push({ cell, radius });
  }
  return Array.from(sizes, (n, id) => (n ? addBatch(id, 4, n) : null));
}
// This bounds the change in signed distance for every point in the forest,
// including a change of lens, not just a horizontal translation.
function shifted(a, b, room) {
  return Math.abs(a.constant - b.constant) + ridgeExtent * a.normal.distanceTo(b.normal) >= room;
}
const eyePlane = new T.Plane();
function selectRidge(e, region) {
  const share = Math.ceil(region * 8) * SHARE / 8;
  eyePlane.setComponents(e[3], e[7], e[11], e[15] - HORIZON);
  if (share === ridgeShare && !shifted(eyePlane, ridgeDepth, ridgePad) &&
      !frustum.planes.some((plane, i) => shifted(plane, ridgeView.planes[i], ridgeRoom[i]))) return;
  // A rejected cell cannot enter until its separating plane crosses the gap
  // to its sphere. Reuse that slack without widening the selection. Cap it so
  // that even a shrinking frustum sheds old cells; the per-tree depth has no slack.
  ridgeRoom.fill(2 * ridgePad);
  ridgeShare = share;
  ridgeView.copy(frustum);
  ridgeDepth.copy(eyePlane);
  for (const b of distant) if (b) b.n = 0;
  for (const { cell, radius } of ridgeCells) {
    const { center } = cell.sphere;
    if (eyePlane.distanceToPoint(center) < -radius - ridgePad ||
        frustum.planes.some((plane, j) => {
          const gap = -plane.distanceToPoint(center) - radius;
          if (!(gap > ridgePad)) return false;
          ridgeRoom[j] = Math.min(ridgeRoom[j], gap);
          return true;
        })) continue;
    const { rows: a, slopes } = cell;
    for (let i = 0, j = -3; i < a.length; i += 16) {
      if (a[i + 14] !== 2) continue;
      j += 3;
      if (a[i + 15] >= SHARE || a[i + 15] > share + .00001) continue;
      const depth = e[3] * a[i] + e[7] * a[i + 1] + e[11] * a[i + 2] + e[15];
      if (depth < HORIZON - ridgePad - .001) continue;
      const b = distant[a[i + 6]],
        n = b.n++,
        k = n * 4,
        [root, dye, spin, lot] = b.data;
      root[k] = a[i];
      root[k + 1] = a[i + 1];
      root[k + 2] = a[i + 2];
      root[k + 3] = a[i + 3] * 1.06 * 1.49;
      dye[k] = a[i + 10];
      dye[k + 1] = a[i + 11];
      dye[k + 2] = a[i + 12];
      dye[k + 3] = a[i + 5];
      spin[k] = a[i + 7];
      spin[k + 1] = a[i + 8];
      spin[k + 2] = a[i + 9] * 1.22;
      spin[k + 3] = a[i + 13];
      lot[k] = slopes[j] / 127;
      lot[k + 1] = slopes[j + 1] / 127;
      lot[k + 2] = slopes[j + 2] / 127;
      lot[k + 3] = a[i + 15];
    }
  }
  for (const b of distant) if (b) {
    b.geo.instanceCount = b.n;
    if (!b.n) continue;
    for (const attr of b.attrs) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, b.n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
const vp = new T.Matrix4(),
  frustum = new T.Frustum();
// One pose stream: camera-only, shared, sun-only, then the safety tail.
// A second camera or a moved light can still request the original full set.
const groveLight = new T.Frustum(), groveLightMatrix = new T.Matrix4();
const groveSun = new T.Vector3(), groveTarget = new T.Vector3(), groveProjection = new T.Matrix4();
function sameGroveLight() {
  return sun.position.equals(groveSun) && sun.target.position.equals(groveTarget) &&
    sun.shadow.camera.projectionMatrix.equals(groveProjection);
}
function groveRanges(mesh) {
  const geo = mesh.geometry, args = new Uint32Array(15);
  for (let i = 0; i < args.length; i += 5) args[i] = Math.min(geo.index.count, geo.drawRange.count);
  geo.setIndirect(new IndirectStorageBufferAttribute(args, 5));
  mesh.onBeforeRender = (r, s, cam) => {
    const light = cam === sun.shadow.camera && sameGroveLight();
    const at = cam === camera ? 0 : light ? 5 : 10;
    geo.indirectOffset = args[at + 1] ? at * 4 : [];
  };
  mesh.onAfterShadow = () => { geo.indirectOffset = 0; };
}
function groveLightView() {
  const cam = sun.shadow.camera;
  groveSun.copy(sun.position);
  groveTarget.copy(sun.target.position);
  groveProjection.copy(cam.projectionMatrix);
  groveLightMatrix.lookAt(groveSun, groveTarget, cam.up).setPosition(groveSun).invert().premultiply(groveProjection);
  groveLight.setFromProjectionMatrix(groveLightMatrix, cam.coordinateSystem, cam.reversedDepth);
}
let groups = new Uint8Array(), order = new Uint32Array(), scratch = new Float32Array();
const groupStarts = new Uint32Array(4), crown = new T.Sphere();
function startGroups(b) {
  if (groups.length < b.n) {
    groups = new Uint8Array(b.capacity);
    order = new Uint32Array(b.capacity);
    scratch = new Float32Array(b.capacity * 4);
  }
  groupStarts.fill(0);
}
function orderSpecies(b) {
  startGroups(b);
  const spin = b.data[2];
  for (let i = 0; i < b.n; i++) {
    const family = ((spin[i * 4 + 3] + 1) >> 2) & 3;
    groups[i] = family;
    groupStarts[family]++;
  }
  applyGroups(b);
}
function splitGrove(b) {
  const { n, data, geo, m } = b, root = data[0];
  startGroups(b);
  for (let i = 0; i < n; i++) {
    const j = i * 4, h = root[j + 3];
    crown.center.set(root[j], root[j + 1] + .55 * h, root[j + 2]);
    // Covers the widest leaning card, branch tips and wind in either view.
    crown.radius = 1.55 * h + .001;
    const visible = frustum.intersectsSphere(crown), lit = m.castShadow && groveLight.intersectsSphere(crown);
    const group = visible ? +lit : lit ? 2 : 3;
    groups[i] = group;
    groupStarts[group]++;
  }
  const shared = groupStarts[1], main = shared + groupStarts[0], shadow = shared + groupStarts[2];
  const args = geo.indirect.array;
  if (args[1] !== main || args[6] !== shadow || args[9] !== groupStarts[0] || args[11] !== n) {
    args[1] = main; args[6] = shadow; args[9] = groupStarts[0]; args[11] = n;
    geo.indirect.needsUpdate = true;
  }
  applyGroups(b);
}
function applyGroups({ n, data }) {
  if (groupStarts.includes(n)) return;
  groupStarts[3] = n - groupStarts[3]; groupStarts[2] = groupStarts[0] + groupStarts[1];
  groupStarts[1] = groupStarts[0]; groupStarts[0] = 0;
  for (let i = 0; i < n; i++) order[groupStarts[groups[i]]++] = i;
  for (const a of data) {
    const stride = a === data[3] ? 1 : 4;
    for (let i = 0; i < n; i++) {
      const at = order[i] * stride;
      for (let j = 0; j < stride; j++) scratch[i * stride + j] = a[at + j];
    }
    a.set(scratch.subarray(0, n * stride));
  }
}
function updateGroveShadow(b) {
  const { geo, data, n } = b, root = data[0], args = geo.indirect.array, e = vp.elements;
  const main = args[1], start = args[9], end = start + args[6];
  let cameraSize = 0, lightSize = 0;
  for (let i = 0; i < end || i < main; i++) {
    const k = i * 4, h = root[k + 3];
    if (i < main) {
      const depth = e[3] * root[k] + e[7] * root[k+1] + e[11] * root[k+2] + e[15];
      cameraSize = Math.max(cameraSize, h / Math.max(.001, depth - h));
    }
    if (i >= start && i < end) lightSize = Math.max(lightSize, h);
  }
  const full = geo.drawRange.count, small = geo.index.count - full;
  // Bends on the eight models deviate by less than .02 tree heights.
  const simple = cameraSize * innerHeight * camera.projectionMatrix.elements[5] * .01 < (args[2] ? 2.5 : 2);
  const shade = lightSize * sun.shadow.mapSize.y * groveProjection.elements[5] * .01 < (args[7] ? 2.5 : 2);
  if (!!args[2] !== simple || !!args[7] !== shade) {
    args[0] = simple ? small : full; args[2] = simple ? full : 0;
    args[5] = shade ? small : full; args[7] = shade ? full : 0;
    geo.indirect.needsUpdate = true;
  }
}
// Local marks are not fixed forest roots: a site can settle and move while the
// camera is stationary. Re-evaluate after placement, then use the normal batches.
const local = { rows: [], previous: [] };
function localTree(p, h, file, tone) {
  const x = Math.fround(p.x),
    z = Math.fround(p.z),
    lu = luAt(x, z);
  if (
    h <= 0 ||
    lu === LU.ROAD ||
    lu === LU.RAIL ||
    !dryRoot(x, z, h, false) ||
    nearRiver(x, z, 0.006) ||
    !forestRoadClear(x, z, 0.003) ||
    treeGround.conflict(x, z)
  ) {
    info.localBlocked++;
    return;
  }
  const seed = hash(tone),
    spin = seed * 31,
    pine = file.includes('pine'),
    bloom = file === 'tree_default';
  const type = pine ? 4 + Math.floor(seed * 3) : bloom ? 3 : Math.floor(seed * 3);
  local.rows.push(
    x,
    p.y,
    z,
    h,
    0,
    seed,
    type,
    Math.cos(spin),
    Math.sin(spin),
    0.94 + seed * 0.14,
    pine ? 0.074 : 0.113,
    pine ? 0.17 : 0.206,
    0.093,
    pine ? -1 : +bloom,
    1,
    0.2,
  );
}
// Snow cover at each root, as the crowns' shader reads it (snowCoverAt). Fixed
// once the county's snow space is known; computed for a cell when first seen.
let snowStamp = '';
function liesOf(cell) {
  const stamp = SNOW_SPACE.inland.join(',') + ':' + SNOW_SPACE.surface;
  if (stamp !== snowStamp) {
    snowStamp = stamp;
    for (const c of inputs) c.lies = null;
  }
  const a = cell.rows;
  // Local marks move with their sites: never keep theirs.
  if (cell !== local && cell.lies) return cell.lies;
  const out = new Float32Array(a.length >> 4);
  for (let i = 0; i < a.length; i += 16) out[i >> 4] = snowCoverAt(a[i], a[i + 1], a[i + 2]);
  if (cell !== local) cell.lies = out;
  return out;
}
let last = '';
export function updateGrove() {
  if (!materials) return;
  const dir = sun.userData.dir || sun.position;
  sunVec.value.copy(dir).normalize();
  clock.value = WIND.time.value;
  const sky = DAY_UNIFORMS.uWoodsDay.value;
  daylight.value.setRGB(Math.min(sky.r, 1), Math.min(sky.g, 1), Math.min(sky.b, 1));
  cherry.value = seasonWeights[0] * BLOOM.value;
  fall.value = seasonWeights[2];
  snow.value = seasonWeights[3] * SNOW_LIES.value;
  spring.value=seasonWeights[0]; winter.value=seasonWeights[3];
  gustScale.value = WIND.strength.value;
  light.value.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(Math.min(1.12, sun.intensity / Math.PI));
  camera.updateMatrixWorld(true);
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const e = vp.elements,
    d = camera.position.distanceTo(controls.target),
    key = e.join(',') + '#' + d + '#' + innerHeight + ':' + spring.value + ':' + winter.value;
  const region = 1-T.MathUtils.smoothstep(d,27,42);
  crownShare.value=region;
  if(!region){
    if(last!=='paint'){
      for(const b of live)b.m.visible=false;
      if(distant)for(const b of distant)if(b)b.m.visible=false;
      Object.assign(info,{trees:0,near:0,middle:0,far:0,horizonCandidates:0,local:0,localBlocked:0,overflow:0});
      last='paint';
    }
    return;
  }
  local.rows.length = 0;
  info.localBlocked = 0;
  if (d < HORIZON) visitSightTrees(camera.position, localTree);
  info.local = local.rows.length / 16;
  const stamp = info.local ? key + '#' + local.rows.join(',') : key;
  if (stamp === last && (!sun.castShadow || sameGroveLight())) return;
  last = stamp;
  frustum.setFromProjectionMatrix(vp, camera.coordinateSystem, camera.reversedDepth);
  groveLightView();
  const focal = innerHeight * 0.5 * camera.projectionMatrix.elements[5],
    shrink = Math.min(1, Math.max(0.2, Math.sqrt(d / 30))) * 0.98;
  for (const b of live) b.n = 0;
  let counts = [0, 0, 0],
    overflow = 0;
  let beyond = false;
  for (let index = info.local ? -1 : 0; index < inputs.length; index++) {
    const cell = index < 0 ? local : inputs[index];
    if (index >= 0) {
      if (!frustum.intersectsSphere(cell.sphere)) continue;
      const { center: p, radius } = cell.sphere,
        centreDepth = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15];
      if (centreDepth + radius >= HORIZON) beyond = true;
      if (centreDepth - radius >= HORIZON) continue;
    }
    const a = cell.rows, snowed = winter.value ? liesOf(cell) : null;
    for (let i = 0; i < a.length; i += 16) {
      const x = a[i],
        y = a[i + 1],
        z = a[i + 2],
        depth = e[3] * x + e[7] * y + e[11] * z + e[15];
      if (depth <= 0.06 || depth >= HORIZON) continue;
      const mx = e[0] * x + e[4] * y + e[8] * z + e[12],
        my = e[1] * x + e[5] * y + e[9] * z + e[13];
      if (Math.abs(mx) > depth * 1.22 + 0.15 || Math.abs(my) > depth * 1.24 + 0.26) continue;
      const raw = a[i + 3],
        seed = a[i + 5],
        type = a[i + 6],
        yard = a[i + 14] === 1,
        stand = a[i + 14] === 2,
        lot = a[i + 15];
      // Scale up the supporting crowns *before* thinning, and retain a full canopy
      // across the far slope. Edge and yard trees never grow into the adjacent meadow.
      const broadening = stand ? sat((depth - 8) / 16) : 0;
      const typ = stand ? 1 + 0.49 * broadening : Math.max(1, Math.min(1.25, depth / 18));
      const cold = winter.value * T.MathUtils.smoothstep(depth,2,11);
      const evergreen = a[i+13]<0;
      // Snowless land keeps its wood (BARE_KEEP) out to the far batch. Under
      // snow the crowns still thin with distance and leave the ridges white.
      const open = snowed ? 1 - snowed[i >> 4] : 0;
      const bare = 1-cold*((evergreen ? .71 : .98)*(1-open)+(1-BARE_KEEP[+!evergreen])*open);
      const thaw = 1-spring.value*T.MathUtils.smoothstep(y,.95,1.8);
      const retain = region*thaw*bare*(1-winter.value*(1-open)*T.MathUtils.smoothstep(depth,17,HORIZON));
      const flower = spring.value * (a[i+13]>0 ? 1 : 0);
      const keep = retain*(stand
        ? 1 - (1 - SHARE) * sat((depth - 14) / 15)
        : (1 - sat((depth - 15 - flower*5) / (HORIZON - 15 - flower*5))) ** 1.4 / (typ * typ));
      if (lot > keep) continue;
      const emerge = sat((keep-lot)/.065 + sat((17-depth)/2)*sat(1-(1-retain)*40));
      const height =
          raw * (.46+.54*region*thaw) * (1-cold*(evergreen?.16-.08*open:.42-.6*open)) *
          (1 + a[i + 4] * (shrink - 1) * (stand ? 0.48 : 1)) *
          typ *
          (yard ? 1+.22*sat((.073-raw)/.036) : 1.06) * (1 + flower * .15 * sat((depth-4)/7)) *
          (1 - 0.14 * sat((depth - 11) / 16) * (1 - broadening)) *
          (1 - a[i + 4] * 0.16 * (1 - broadening)) *
          emerge,
        pixels = (height * focal) / depth;
      if (pixels < 1.8 || depth < height * 1.4) continue;
      const prev = cell.previous[i >> 4];
      const first = pixels - (43 + seed * 24),
        second = pixels - (108 + seed * 32);
      const level = second > (prev === 2 ? -5 : 0) ? 2 : first > (prev > 0 ? -3 : 0) ? 1 : 0;
      cell.previous[i >> 4] = level;
      const remote = stand && level === 0 && depth > 12 + seed * 5;
      let b = batches[type + (remote ? 3 : level) * 8],
        tier = level;
      while (b.n >= b.capacity && tier > 0) {
        b = batches[type + 8 * --tier];
        overflow++;
      }
      if (b.n >= b.capacity) {
        overflow++;
        continue;
      }
      const k = b.n++ * 4,
        U = b.data[0],
        C = b.data[1],
        J = b.data[2];
      counts[tier]++;
      U[k] = x;
      U[k + 1] = y;
      U[k + 2] = z;
      U[k + 3] = height;
      C[k] = a[i + 10];
      C[k + 1] = a[i + 11];
      C[k + 2] = a[i + 12];
      C[k + 3] = seed;
      J[k] = a[i + 7];
      J[k + 1] = a[i + 8];
      J[k + 2] = a[i + 9] * (1 + 0.22 * broadening + (yard ? .21 * flower : 0));
      J[k + 3] = a[i + 13] + (b.pooled ? 4 * type : 0);
      b.data[3][k >> 2] = tier === 2 ? 1 + sat(second / 27) : tier === 1 ? sat(first / 15) : 0;
      // Retract one solid silhouette behind emerging sprays, never stipple the screen.
      if (tier === 1 && first < 15) {
        const proxy = batches[type];
        if (proxy.n >= proxy.capacity) {
          overflow++;
          continue;
        }
        const j = proxy.n++;
        for (let slot = 0; slot < 3; slot++) for (let c = 0; c < 4; c++) proxy.data[slot][4 * j + c] = b.data[slot][k + c];
        if (proxy.pooled) proxy.data[2][4 * j + 3] += 4 * type;
        proxy.data[3][j] = sat((first - 3) / 12);
      }
    }
  }
  for (const b of live) {
    if (b.pooled && b.n) orderSpecies(b);
    b.geo.instanceCount = b.n;
    b.m.visible = b.n > 0;
    if (!b.n) continue;
    const mat=b.m.material;
    if(!mat.transparent&&mat.depthWrite&&mat.depthTest&&!mat.alphaToCoverage&&!mat.polygonOffset&&
        (mat.blending===T.NormalBlending||mat.blending===T.NoBlending))orderCrownPrefix(b.data,b.n,e);
    for (const attr of b.attrs) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, b.n * attr.itemSize);
      attr.needsUpdate = true;
    }
    if (b.split) splitGrove(b);
    if (b.shadowForm) updateGroveShadow(b);
  }
  // A full snow cover leaves no far crown standing (see `kept` in material()).
  beyond = beyond && (winter.value < 1 || SNOW_PARTIAL);
  if (!distant) beyond=false;
  if (beyond) selectRidge(e, region);
  if (distant) for (const b of distant) if (b) b.m.visible = beyond && b.n > 0;
  info.horizonCandidates = beyond ? distant.reduce((n, b) => n + (b?.n || 0), 0) : 0;
  Object.assign(info, { trees: counts[0] + counts[1] + counts[2], near: counts[2], middle: counts[1], far: counts[0], overflow });
}
