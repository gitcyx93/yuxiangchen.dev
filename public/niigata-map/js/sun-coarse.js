import { FloatType, NearestFilter, RGFormat } from 'three';
import { StorageTexture } from 'three/webgpu';
import { uniform } from 'three/tsl';

// A coarse picture of the sun's depth map, so that a point wholly in the light (or wholly in shadow) is known from one
// read instead of the soft shadow's 12 searches and 16 compares (map-sun-pcf.js). Built on the GPU each time the depth map
// is drawn (map-sun-shadow.js), only round the part redrawn when only a part was.
//   · blocks of CELL×CELL depth texels; a coarse texel holds the least and the greatest depth over its own block and the
//     k blocks round it each way (a square), k = ceil(R / CELL) for R the filter's widest reach in depth texels round its
//     point: the compare taps' disk, one texel for the hardware's 2×2 filter, one for rounding, one to spare (the texel size
//     changes with the zoom: the map's covered size moves in steps, scene.js). Any point of a block then has all R round
//     it within the square, and at most CELL - 1 texels more;
//   · a point whose depth lies before all of them (less EPS) is lit by every compare tap the filter could take: 1; one
//     beyond all of them (more EPS) is shadowed by every tap: 0. Both exactly what the 16 taps give. The rest as before.
//   · the native map's short kernel (native-map/shaders.js houseSun) reaches under five texels, never more than k ≥ 2
//     blocks: it reads the same map.
export const SUN_COARSE = {
  on: new URLSearchParams(globalThis.location?.search || '').get('suncoarse') !== '0',
  texture: null, size: 0, built: false, k: 0,
  // (the soft filter's widest reach in map units and its radius scale: map-sun-pcf.js sets them)
  reach: 0, scale: 1,
  // (the block in depth texels, 0 while the coarse map is not valid; the coarse map's side)
  cell: uniform(0), side: uniform(1, 'int'),
  stats: { builds: 0, parts: 0, texels: 0, reads: 0 },
};
export const CELL = 4, EPS = 2e-6, MAX_K = 16;

const sideOf = size => Math.ceil(size / CELL);
// the coarse map for a depth map of `size` texels a side
export function coarseTexture(size) {
  if (SUN_COARSE.texture && SUN_COARSE.size === size) return SUN_COARSE.texture;
  SUN_COARSE.texture?.dispose();
  const n = sideOf(size), t = new StorageTexture(n, n);
  t.type = FloatType; t.format = RGFormat; t.magFilter = t.minFilter = NearestFilter; t.generateMipmaps = false;
  t.name = 'map-sun/coarse';
  SUN_COARSE.texture = t; SUN_COARSE.size = size; SUN_COARSE.gpu = null;
  return t;
}
// k for a depth map covering `span` map units across `size` texels, given the soft filter's widest reach (map units) and its
// radius scale; 0 when it passes MAX_K.
export function coarseReach(span, size, reach = SUN_COARSE.reach, scale = SUN_COARSE.scale) {
  // (the filter's width never goes under minTexels, 1.6, texels: 2 here)
  const texel = span / size, texels = Math.max(reach / texel, 2) * Math.max(1, scale) + 3, k = Math.ceil(texels / CELL);
  return k <= MAX_K ? Math.max(k, 2) : 0;
}

const WGSL = /* wgsl */`
struct Part { origin: vec2u, count: vec2u, cell: u32, k: i32, axis: u32, pad: u32 }
@group(0) @binding(0) var<uniform> part: Part;
@group(1) @binding(0) var depth: texture_depth_2d;
@group(1) @binding(1) var raw: texture_storage_2d<rg32float, write>;
// least and greatest depth over each block of CELL×CELL depth texels
@compute @workgroup_size(8, 8) fn block(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= part.count.x || id.y >= part.count.y) { return; }
  let c = part.origin + id.xy;
  let last = textureDimensions(depth) - 1u;
  var lo = 1e30;
  var hi = -1e30;
  for (var y = 0u; y < part.cell; y++) { for (var x = 0u; x < part.cell; x++) {
    let d = textureLoad(depth, vec2i(min(c * part.cell + vec2u(x, y), last)), 0);
    lo = min(lo, d); hi = max(hi, d);
  } }
  textureStore(raw, c, vec4f(lo, hi, 0.0, 0.0));
}
@group(1) @binding(2) var src: texture_2d<f32>;
@group(1) @binding(3) var dst: texture_storage_2d<rg32float, write>;
// the same over k blocks each way along one axis (x, then y)
@compute @workgroup_size(8, 8) fn widen(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= part.count.x || id.y >= part.count.y) { return; }
  let c = vec2i(part.origin + id.xy);
  let last = vec2i(textureDimensions(src)) - 1;
  let step = select(vec2i(0, 1), vec2i(1, 0), part.axis == 0u);
  var lo = 1e30;
  var hi = -1e30;
  for (var i = -part.k; i <= part.k; i++) {
    let m = textureLoad(src, clamp(c + step * i, vec2i(0), last), 0).xy;
    lo = min(lo, m.x); hi = max(hi, m.y);
  }
  textureStore(dst, vec2u(c), vec4f(lo, hi, 0.0, 0.0));
}`;

// The GPU side, for one depth map and one coarse map. `rect`: the depth texels [x0, y0, x1, y1) that changed, or null for
// all; k: the blocks to widen by (coarseReach).
export function buildCoarse(renderer, depthTexture, rect, k) {
  const backend = renderer.backend, device = backend?.device, coarseTex = SUN_COARSE.texture;
  const depth = depthTexture && backend.get(depthTexture)?.texture;
  if (typeof device?.createComputePipeline !== 'function' || typeof renderer.initTexture !== 'function' || !coarseTex || !depth ||
      depth.width !== SUN_COARSE.size || !(k > 0)) return false;
  if (!backend.get(coarseTex)?.texture) renderer.initTexture(coarseTex);
  const coarse = backend.get(coarseTex)?.texture;
  if (!coarse) return false;
  let g = SUN_COARSE.gpu;
  if (!g || g.device !== device || g.coarse !== coarse || g.depth !== depth) {
    g?.raw.destroy(); g?.wide.destroy();
    const n = sideOf(depth.width), module = device.createShaderModule({ label: 'map-sun/coarse', code: WGSL });
    const pipe = entryPoint => device.createComputePipeline({ label: 'map-sun/coarse-' + entryPoint, layout: 'auto', compute: { module, entryPoint } });
    const texture = label => device.createTexture({ label, format: 'rg32float', size: [n, n], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    const raw = texture('map-sun/coarse-blocks'), wide = texture('map-sun/coarse-wide-x'), block = pipe('block'), widen = pipe('widen');
    const parts = [0, 1, 2].map(i => device.createBuffer({ label: 'map-sun/coarse-part' + i, size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    const groups = (pipeline, i, entries) => [device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: parts[i] } }] }),
      device.createBindGroup({ layout: pipeline.getBindGroupLayout(1), entries })];
    g = SUN_COARSE.gpu = { device, coarse, depth, raw, wide, n, parts, block, widen, k: 0,
      blockGroups: groups(block, 0, [{ binding: 0, resource: depth.createView({ aspect: 'depth-only' }) }, { binding: 1, resource: raw.createView() }]),
      xGroups: groups(widen, 1, [{ binding: 2, resource: raw.createView() }, { binding: 3, resource: wide.createView() }]),
      yGroups: groups(widen, 2, [{ binding: 2, resource: wide.createView() }, { binding: 3, resource: coarse.createView() }]) };
  }
  // (new textures hold nothing yet; another k changes every coarse texel)
  const n = g.n, whole = !rect || !g.k || g.k !== k;
  g.k = k;
  // the blocks the change reaches, then those it reaches once widened along x, then along y
  let [x0, y0, x1, y1] = whole ? [0, 0, depth.width, depth.width] : rect;
  x0 = Math.max(0, Math.floor(x0 / CELL)); y0 = Math.max(0, Math.floor(y0 / CELL));
  x1 = Math.min(n, Math.ceil(x1 / CELL)); y1 = Math.min(n, Math.ceil(y1 / CELL));
  if (x1 <= x0 || y1 <= y0) return true;
  const wx0 = Math.max(0, x0 - k), wx1 = Math.min(n, x1 + k), wy0 = Math.max(0, y0 - k), wy1 = Math.min(n, y1 + k);
  const write = (i, a, b, c, d, axis) => device.queue.writeBuffer(g.parts[i], 0, new Uint32Array([a, b, c - a, d - b, CELL, k, axis, 0]));
  const encoder = device.createCommandEncoder({ label: 'map-sun/coarse' }), pass = encoder.beginComputePass({ label: 'map-sun/coarse' });
  const run = (pipeline, [a, b], cx, cy) => { pass.setPipeline(pipeline); pass.setBindGroup(0, a); pass.setBindGroup(1, b); pass.dispatchWorkgroups(Math.ceil(cx / 8), Math.ceil(cy / 8)); };
  write(0, x0, y0, x1, y1, 0); run(g.block, g.blockGroups, x1 - x0, y1 - y0);
  write(1, wx0, y0, wx1, y1, 0); run(g.widen, g.xGroups, wx1 - wx0, y1 - y0);
  write(2, wx0, wy0, wx1, wy1, 1); run(g.widen, g.yGroups, wx1 - wx0, wy1 - wy0);
  pass.end(); device.queue.submit([encoder.finish()]);
  const st = SUN_COARSE.stats, texels = (x1 - x0) * (y1 - y0) * CELL * CELL;
  st.builds++; if (!whole) st.parts++; st.texels += texels;
  st.reads += texels + (2 * k + 1) * ((wx1 - wx0) * (y1 - y0) + (wx1 - wx0) * (wy1 - wy0));
  return true;
}
// For the native map's receivers (native-map/sun.js): the coarse map and how to read it ([cell, 0, side, depth side]) while the
// coarse map follows the depth map of `size` texels a side, else none.
export function nativeCoarse(backend, size) {
  const t = SUN_COARSE.built && SUN_COARSE.size === size && SUN_COARSE.texture && backend.get(SUN_COARSE.texture)?.texture;
  return t ? { texture: t, values: [CELL, 0, sideOf(size), size] } : { texture: null, values: null };
}
