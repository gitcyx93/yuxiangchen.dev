// Lite ground uses the same procedural texture tiles and scale thresholds as the GLSL shader.
import { GROUND_DETAIL, DETAIL_TURNS } from './ground-detail.js';
import { dot, float, fwidth, max, mix, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { live } from './map-material-nodes.js';
import { paperNoise } from './paper-nodes.js';

function tileSample(p, size, k) {
  const [cos, sin] = DETAIL_TURNS[k], q = p.div(size * 1.7);
  const warp = vec2(paperNoise(q.add(3.1 * k)), paperNoise(q.add(7.7 + k))).sub(.5).mul(size * GROUND_DETAIL.warp);
  const point = p.add(warp);
  return vec2(dot(point, vec2(cos, -sin)), dot(point, vec2(sin, cos))).div(size).add(.37 * k);
}

function scales(p, layer) {
  return Array.from({ length: layer.scales }, (_, k) => {
    const size = layer.tile * 4 ** k;
    return { size, uv: tileSample(p, size, k) };
  });
}

function weights(tiles, feature, px) {
  const pixels = tiles.map(({ size }) => float(size * feature).div(px));
  const seen = pixels.map(n => smoothstep(...GROUND_DETAIL.featurePx, n));
  const influence = seen.map((n, k) => k ? n.mul(seen[k - 1].mul(.75).oneMinus()) : n);
  const total = max(.0001, influence.reduce((a, b) => a.add(b)));
  return { pixels, influence, total, seen: seen.reduce((a, b) => max(a, b)) };
}

function crowns(U, tiles, layer, px, name, feature, mean) {
  const { pixels, influence, total, seen } = weights(tiles, feature, px);
  let height = float(0), tone = float(0), variation = float(0), slope = vec2(0);
  for (const [k, { uv }] of tiles.entries()) {
    const v = texture(U[name].value, uv), w = influence[k], own = v.a.sub(.5);
    height = height.add(v.g.mul(w));
    variation = variation.add(own.mul(w));
    tone = tone.add(v.g.sub(mean).mul(layer.shade).add(own.mul(layer.own)).mul(w));
    const [cos, sin] = DETAIL_TURNS[k], gradient = v.rb.sub(.5);
    const world = vec2(dot(gradient, vec2(cos, sin)), dot(gradient, vec2(-sin, cos)));
    slope = slope.add(world.mul(w).mul(layer.leanScale[k]).mul(smoothstep(...layer.leanPx, pixels[k])));
  }
  const norm = max(total, 1);
  return { surface: vec4(tone.div(norm), height.div(total), variation.div(norm), seen), slope: slope.div(norm) };
}

export function liteGroundNodes(U, p, conifer) {
  const canopy = GROUND_DETAIL.canopy, fields = GROUND_DETAIL.fields;
  const px = max(fwidth(p).length(), .000001);
  const canopyTiles = scales(p, canopy), means = live(U, 'uCrownMean', 'vec2');
  const broad = crowns(U, canopyTiles, canopy, px, 'uCanopy', canopy.broad.feature, means.x);
  const fir = crowns(U, canopyTiles, canopy, px, 'uConifers', canopy.conifer.feature, means.y);
  const fieldTiles = scales(p, fields), w = weights(fieldTiles, fields.feature, px);
  let field = vec2(0);
  for (const [k, { uv }] of fieldTiles.entries()) {
    field = field.add(texture(U.uFields.value, uv).rg.sub(vec2(.5, 0)).mul(w.influence[k]));
  }
  return { crowns: mix(broad.surface, fir.surface, conifer), edge: mix(broad.surface, fir.surface, .35),
    slope: mix(broad.slope, fir.slope, conifer), fields: vec3(field.x.div(max(1, w.total)), field.y.div(w.total), w.seen) };
}

export function liteReliefNodes(U, p) {
  const grid = live(U, 'uLiteReliefGrid', 'vec4'), st = p.sub(grid.xy).div(grid.zw);
  // This texture is replaced asynchronously when the PNG is decoded. Its pixel centres span the map endpoints.
  const tex = texture(U.uLiteRelief.value);
  tex.onRenderUpdate(() => U.uLiteRelief.value);
  const size = vec2(tex.size()), uv = st.mul(size.sub(1)).add(.5).div(size);
  const sample = tex.sample(uv);
  const inside = st.greaterThanEqual(0).all().and(st.lessThanEqual(1).all());
  const weight = live(U, 'uLiteReliefBlend').mul(inside.select(smoothstep(.5 / 255, 1 / 255, sample.a), 0));
  const slope = sample.rg.mul(2).sub(1);
  return { weight, normal: vec3(slope.x, max(0, slope.dot(slope).oneMinus()).sqrt(), slope.y),
    height: sample.a.lessThanEqual(1 / 255 + .000001).select(0, sample.a.mul(live(U, 'uLiteTop'))),
    ridge: sample.b.sub(.5).mul(live(U, 'uLiteRidge')) };
}
